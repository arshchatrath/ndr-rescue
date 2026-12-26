// Everything here runs on our own server. Its job: find addresses and phone numbers BEFORE any AI call.

export interface AddressParts {
  line1?: string;
  landmark?: string;
  pincode?: string;
  /** A number the customer meant as a pincode, but which is not 6 digits. */
  badPincode?: string;
}
export type Asked = 'line1' | 'landmark' | 'pincode' | string | null;

export const asciiDigits = (s: string) =>
  s.replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x966)).replace(/[௦-௯]/g, (c) => String(c.charCodeAt(0) - 0xbe6));

const PHONE = /(?<!\d)(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g;
// Landlines and any other long run of digits, but not a date.
const LONG_NUMBER = /(?<![\d-])(?!\d{1,2}[-/ ]\d{1,2}[-/ ](?:20)?\d{2}(?!\d))(?!20\d\d-\d\d-\d\d)\+?\d(?:[\s-]?\d){6,}(?!\d)/g;
const EMAIL_OR_UPI = /[\w.+-]+@[\w.-]+/g;
const PIN_WORD = String.raw`(?:pin\s*code|pin|zip|पिन\s*कोड|पिन|பின்\s*கோடு|பின்கோட்|பின்|அஞ்சல்\s*குறியீடு)`;
const JOIN = String.raw`\s*(?:number|no|is|hai|he|h|है|:|-|=)?\s*`;
const PIN_GOOD = /(?<!\d)([1-9]\d{2})[\s-]?(\d{3})(?!\d)/;
const PIN_BAD_NAMED = new RegExp(`${PIN_WORD}${JOIN}(\\d{2,5}|\\d{7,9})(?!\\d)`, 'iu');
const PIN_BAD_BARE = /(?<![\d-])(\d{5}|\d{7})(?!\d)/;
// Dates, times and prices, which are not house numbers.
const NOT_PLACES = /\b20\d\d-\d\d-\d\d\b|(?:₹|\brs\.?)\s*\d+|\d+\s*(?:baje|bje|बजे|மணி|o'?clock|[ap]m\b|rs\b|rupees?|rupaye|रुपये|ரூபாய்)/giu;

/** Numbers that belong to an order, a payment or an OTP. */
const NOT_PINCODES = /\b(?:(?:otp|order|awb|tracking|invoice|bill|docket|ticket|ref\w*)\s*(?:no|num|number|id|code|#)?\s*(?:is|was|hai|:|#)?|(?:paid|pay|price|cost|amount|worth)\s*(?:is|was|of|:)?)\s*#?\d{3,}\b/giu;
export const NAMES_PINCODE = new RegExp(PIN_WORD, 'iu');
/** "Only the pincode is wrong": the street we have on file stands. */
export const ONLY_PINCODE = new RegExp(`${PIN_WORD}(?![\\p{L}\\p{M}])[^,;\\n]{0,25}(?:wrong|incorrect|should|change|update|galat|गलत|தவற|தப்ப)|(?:wrong|incorrect|only|just|sirf|galat|गलत|सिर्फ)\\s+(?:the\\s+)?${PIN_WORD}(?![\\p{L}\\p{M}])`, 'iu');
const NO_IDEA = /^\W*(?:(?:mujhe |mereko )?(?:nahi+n? pata|pata nahi+n?|nahi+n? malum|malum nahi+n?)|(?:i )?(?:don'?t|do not|dunno|dont) ?(?:know|remember)?|no idea|not sure|idk|(?:मुझे )?(?:नहीं पता|पता नहीं|नही पता|पता नही)|தெரியாது|தெரியல|theriyathu|theriyala)(?:\s+(?:hai|yaar|bhai|है))?\W*$/iu;

// First three digits of the pincode, for the larger cities. The customer sees the city in the read-back before anything is saved.
const CITY_OF: Record<string, string> = {
  110: 'Delhi', 121: 'Faridabad', 122: 'Gurugram', 141: 'Ludhiana', 143: 'Amritsar', 160: 'Chandigarh', 208: 'Kanpur', 211: 'Prayagraj', 221: 'Varanasi',
  226: 'Lucknow', 248: 'Dehradun', 250: 'Meerut', 282: 'Agra', 302: 'Jaipur', 313: 'Udaipur', 324: 'Kota', 342: 'Jodhpur', 360: 'Rajkot',
  380: 'Ahmedabad', 390: 'Vadodara', 395: 'Surat', 400: 'Mumbai', 411: 'Pune', 422: 'Nashik', 440: 'Nagpur', 452: 'Indore', 462: 'Bhopal',
  492: 'Raipur', 500: 'Hyderabad', 520: 'Vijayawada', 530: 'Visakhapatnam', 560: 'Bengaluru', 570: 'Mysuru', 575: 'Mangaluru', 600: 'Chennai', 605: 'Puducherry',
  620: 'Tiruchirappalli', 625: 'Madurai', 636: 'Salem', 641: 'Coimbatore', 673: 'Kozhikode', 682: 'Kochi', 695: 'Thiruvananthapuram', 700: 'Kolkata', 751: 'Bhubaneswar',
  781: 'Guwahati', 800: 'Patna', 831: 'Jamshedpur', 834: 'Ranchi',
};
/** The city for a new pincode. Null when it is far from the address on file and we cannot name it. */
export function cityFor(pincode: string, onFile: { city: string; pincode?: string }): string | null {
  const area = pincode.slice(0, 3), old = String(onFile.pincode ?? '');
  if (old.startsWith(area)) return onFile.city;
  return CITY_OF[area] ?? (old.startsWith(pincode.slice(0, 2)) ? onFile.city : null);
}

/** "The flat is 21 not 12": the line we know, with that number changed. */
export function correctNumber(text: string, known?: string | null): string | null {
  const m = asciiDigits(text).match(/(?<!\d)(\d{1,4}[a-z]?)\s*,?\s*(?:not|nahi+n?|instead of|नहीं)\s+(\d{1,4}[a-z]?)(?![\d])/iu);
  const old = m && new RegExp(`(?<![\\p{L}\\d])${m[2]}(?![\\p{L}\\d])`, 'iu');
  return old && known && old.test(known) ? known.replace(old, m[1]) : null;
}

export const PLACE = /(?<![\p{L}])(?:flat|house|plot|door|h\.?\s?no|building|bldg|apartments?|apts?|tower|floor|wing|block|villa|society|residency|enclave|heights|sector|phase|nagar|colony|street|road|marg|lane|gali|cross|main|layout|vihar|puram|extension|chowk|bazaa?r|मकान|फ्लैट|घर नंबर|गली|नगर|कॉलोनी|सेक्टर|रोड|मार्ग|தெரு|நகர்|சாலை|வீடு எண்|பிளாட்)(?![\p{L}])/iu;
const TIMING = /(?<![\p{L}])(?:today|tomorrow|deliver\w*|send|come|bring|morning|afternoon|evening|aaj|kal|parso\w*|subah|dopahar|shaa?m|bhej\w*|aa ?jao|laao|please|thanks?|आज|कल|परसों|सुबह|दोपहर|शाम|भेज\p{L}*|இன்று|நாளை|காலை|மதியம்|மாலை|அனுப்பு\p{L}*)(?![\p{L}])/iu;

const LANDMARK_BEFORE = /(?<![\p{L}])(?:land\s?mark|लैंडमार्क|லேண்ட்மார்க்|அடையாளம்)\s*(?:is|hai|है|:|-)?\s*(?:near|opposite|behind)?\s*(\S.*)$/iu;
const LANDMARK_NEAR = /(?<![\p{L}])(?:near(?:\s+(?:to|by))?|nearby|next to|opposite(?:\s+to)?|opp|behind|beside|in front of|close to|adjacent to)\s+(\S.*)$/iu;
const LANDMARK_AFTER = /^(.+?)\s+(?:(?:ke|k)\s+(?:paas|pass|pas|saa?mne|peeche|piche|bagal)|के\s+(?:पास|सामने|पीछे|बगल))(?![\p{L}]).*$/iu;
const LANDMARK_AFTER_TA = /^(.+?)\s*(?:அருகில்|அருகே|பக்கத்தில்|எதிரில்|எதிரே|பின்புறம்).*$/u;
const NO_LANDMARK = /^\s*(?:no|none|nothing|nahi+|nahin|koi nahi+|na|नहीं|कोई नहीं|இல்லை)(?:\s+(?:landmark|hai|है|लैंडमार्क))*[.! ]*$/iu;

const FILLER = /^(?:(?:it'?s|it|is|my|the|new|correct|right|full|complete|actual|address|addr|sorry|pata|naya|mera|sahi|poora|pura|hai|yeh|ye|at|to|यह|ये|मेरा|पता|है|नया|सही|पूरा|முகவரி|என்|எனது|சரியான|புதிய|முழு)(?![\p{L}])[\s:,-]*)+/iu;
const TAIL = /[\s,.-]+(?:hai|he|h|है|please|pls|ஆகும்)?[\s,.-]*$/iu;
/** The last words of a line that name a house or an area, such as "14 Gandhi Nagar" or "गांधीनगर". */
const AREA_END = /(?:nagar|puram|colony|road|street|marg|lane|gali|sector \d+|नगर|कॉलोनी|रोड|मार्ग|गली|தெரு|நகர்|சாலை)$/iu;
/**
 * Speech has no commas: "house 14 gandhi nagar shiv mandir ke paas". The landmark is what follows the area name.
 * ponytail: without an area name we take the last two words. The customer hears it read back before it is saved.
 */
function splitSpoken(s: string): [string, string] {
  const w = s.split(/\s+/), end = w.findLastIndex((_, i) => AREA_END.test(w.slice(0, i + 1).join(' ')));
  const at = end >= 0 && end < w.length - 1 ? end + 1 : Math.max(0, w.length - 2);
  return /\d/.test(w.slice(0, at).join(' ')) ? [w.slice(0, at).join(' '), w.slice(at).join(' ')] : ['', s];
}
const tidy = (s: string) => s.replace(TAIL, '').replace(/^[\s,.:-]+/, '').trim();

/**
 * Splits one message into address parts, using rules only.
 * `asked` is the part we just asked for; then the whole answer is taken as that part.
 */
export function findAddress(input: string, asked: Asked = null): AddressParts {
  if (asked && NO_IDEA.test(input)) return asked === 'landmark' ? { landmark: '' } : {};
  let text = asciiDigits(input).replace(PHONE, ' ').replace(NOT_PINCODES, ' ').replace(NOT_PLACES, ' ');
  const out: AddressParts = {};

  const good = text.match(PIN_GOOD);
  if (good) {
    out.pincode = good[1] + good[2];
    text = text.replace(new RegExp(`(?:${PIN_WORD}${JOIN})?${good[0]}(?:\\s*(?:hai|है))?`, 'iu'), ' , ');
  } else {
    const bad = text.match(PIN_BAD_NAMED) ?? text.match(PIN_BAD_BARE) ?? (asked === 'pincode' ? text.match(/(\d{2,9})/) : null);
    if (bad) {
      out.badPincode = bad[1];
      text = text.replace(new RegExp(`(?:${PIN_WORD}${JOIN})?${bad[1]}(?:\\s*(?:hai|है))?`, 'iu'), ' , ');
    }
  }
  if (asked === 'landmark' && NO_LANDMARK.test(text)) return { ...out, landmark: '' };

  const parts = text
    .replace(/(?<![\p{L}])(opp|nr|no|apt|bldg|st|rd|dr)\.\s*/giu, '$1 ')
    .split(/[,;\n:]|\.\s+|\.$|।/u)
    .flatMap((p) => p.split(/\s+(?:and|aur|और)\s+(?=(?:the\s+)?(?:landmark|pin|near|deliver|send))/iu))
    .map((p) => p.trim())
    .filter(Boolean);

  const lines: string[] = [];
  for (const part of parts) {
    const after = part.match(LANDMARK_AFTER) ?? part.match(LANDMARK_AFTER_TA);
    const before = after ? null : part.match(LANDMARK_BEFORE) ?? part.match(LANDMARK_NEAR);
    if (out.landmark === undefined && after) {
      const [line, mark] = splitSpoken(after[1]);
      out.landmark = tidy(mark);
      if (line) lines.push(line);
    } else if (out.landmark === undefined && before) {
      if (/^(?:it|here|us|me|my (?:house|home|place))\b/i.test(before[1])) { // "there's a petrol pump next to it"
        out.landmark = tidy(part.slice(0, before.index).replace(/^.*?\b(?:there'?s|there is|is|have)\s+/i, '').replace(/^an?\s+/i, ''));
        continue;
      }
      out.landmark = tidy(before[1]);
      const left = part.slice(0, before.index).trim();
      if (left) lines.push(left);
    } else lines.push(part);
  }

  // The street line starts at the first piece with a house number, so "The address is wrong." is left out.
  const start = lines.findIndex((p) => /\d/.test(p) && !TIMING.test(p));
  if (start >= 0) {
    const kept = lines.slice(start).filter((p) => !TIMING.test(p));
    out.line1 = tidy(kept.join(', ').replace(FILLER, '')) || undefined;
    // A lone number such as "2" or "5 baje" is not an address.
    if (out.line1 && !PLACE.test(out.line1) && !/\d[\w/-]*[\s,]+\p{L}{3}|\p{L}-?\d/u.test(out.line1)) out.line1 = undefined;
  } else {
    const named = lines.filter((p) => PLACE.test(p) && !TIMING.test(p) && !/(?:missing|wrong|galat|incomplete|गलत|தவறு)/iu.test(p));
    if (named.length && (asked === 'line1' || named.length > 1)) out.line1 = tidy(named.join(', ').replace(FILLER, '')) || undefined;
  }
  if (asked === 'line1' && !out.line1 && lines.length) out.line1 = tidy(lines.join(', ').replace(FILLER, '')) || undefined;
  if (asked === 'landmark' && out.landmark === undefined && !out.line1 && lines.length) out.landmark = tidy(lines.join(', ')) || undefined;
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "B 12 Lotus Pride", "B-1204 Oberoi Splendor", "1204 Oberoi Splendor". Capitals keep "a 10 percent" out.
const FLAT = /(?<![\p{L}\d])(?:[A-Z]{1,2}[\s-]?\d{1,4}[A-Z]?|\p{L}{1,2}-\d{1,4})(?!\s*(?:am|pm)\b)[\s,]+\p{L}{3}|^\s*\d{1,5}[A-Za-z]?[,\s]+(?!(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Baje|Days?|Min|Hours?)\p{L}*)\p{Lu}\p{Ll}{2}/u;
const SAYS_NAME = /((?:my name is|name is|name:|this is|mera naam|naam|मेरा नाम|नाम|என் பெயர்|பெயர்)\s+)(?!(?:not|the|my|wrong|galat|it|your|our|for|very|too|so)\b)[\p{L}\p{M}.]{2,}(?:\s+\p{Lu}[\p{L}\p{M}.]+|(?<=[\u0900-\u0dff]\S*)\s+[\p{L}\p{M}]+)*/giu;
const NEAR_NAME = /(\b(?:I am|I'm|speaking to|ask for|call|contact|give (?:it )?to|hand (?:it )?(?:over )?to|main|mai)\s+)(?!(?:Dellivery|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Not|No|The)\b)\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+)*/gu;

/** Hides personal details. Used on every message sent to the AI. */
export function mask(input: string, known: { name?: string | null; address?: Record<string, any> | null } = {}): string {
  let t = asciiDigits(input).replace(PHONE, '[PHONE]').replace(LONG_NUMBER, '[PHONE]').replace(EMAIL_OR_UPI, '[CONTACT]').replace(SAYS_NAME, '$1[NAME]').replace(NEAR_NAME, '$1[NAME]');
  for (const word of [known.address?.line1, known.address?.landmark, known.name, ...(known.name?.split(/\s+/) ?? [])]) {
    if (word && String(word).length > 2) t = t.replace(new RegExp(`(?<![\\p{L}])${escape(String(word))}(?![\\p{L}])`, 'giu'), word === known.name || known.name?.includes(word) ? '[NAME]' : '[ADDRESS]');
  }
  t = t.replace(new RegExp(PIN_GOOD, 'g'), '[PINCODE]');
  // Any clause that looks like a place is hidden whole. Losing a little meaning is better than leaking an address.
  let inAddress = false;
  return t
    .split(/(?<=[,;.\n।])/u)
    .map((clause) => {
      const place = PLACE.test(clause) && /\d|(?:nagar|road|street|colony|sector|marg|layout|vihar|नगर|रोड|नगर|தெரு|நகர்)/iu.test(clause);
      const near = LANDMARK_NEAR.test(clause) || LANDMARK_AFTER.test(clause.trim()) || LANDMARK_AFTER_TA.test(clause.trim());
      // After a flat and a building come the area and the city: "B 12 Lotus Pride, Andheri East".
      const area = inAddress && !TIMING.test(clause) && /^\s*\p{Lu}/u.test(clause) && clause.trim().split(/\s+/).length <= 4;
      const hide = place || near || FLAT.test(clause) || area;
      inAddress = hide && !/[.\n।]$/.test(clause);
      return hide ? ` [ADDRESS]${clause.match(/[,;.\n।]$/)?.[0] ?? ''}` : clause;
    })
    .join('')
    .trim();
}
