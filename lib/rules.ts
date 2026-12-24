import { addDays, clock, istToday, weekday, type Lang, type Slot } from './clock.ts';

export const INTENTS = ['reschedule', 'wants_it', 'address', 'prepaid', 'return', 'not_ordered', 'yes', 'no', 'stop', 'abuse',
  'promise', 'off_topic', 'question', 'human', 'delivered', 'unclear'] as const;
export type Intent = (typeof INTENTS)[number];

export interface Reading {
  intent: Intent;
  /** null when the message carries no language, such as "ok" or "400021" */
  language: Lang | null;
  date: string | null;
  slot: Slot | 'any' | null;
  /** asked for a discount, refund or free delivery, even alongside something else */
  asksPromise: boolean;
}

/** Word match that also works for Hindi and Tamil, where \b does not. */
const words = (list: string) =>
  new RegExp(`(?<![\\p{L}\\p{M}])(?:${list.replaceAll('\\p{L}*', '[\\p{L}\\p{M}]*')})(?![\\p{L}\\p{M}])`, 'iu');
const tokens = (t: string) => t.toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

const YES = new Set('yes yeah yep yup ya ok okay okk sure correct right confirm confirmed done fine perfect great ahead works good haan han haa ha haanji hanji sahi theek thik bilkul pakka हाँ हां हान हा ओके सही ठीक बिल्कुल पक्का ஆம் ஆமா ஆமாம் சரி சரிதான் aama aamaa aam seri sari'.split(' '));
const NO = new Set('no nope nah wrong incorrect nahi nahin nai na galat नहीं नही गलत இல்லை தவறு illai illa'.split(' '));
const SOFT = new Set('please pls sir madam ma am it is that s its hai he h ji bhai bhaiya the this go do kar karo do dijiye you all thats thank thanks thankyou है जी कर दो दीजिए यह ये அது தான் நன்றி'.split(' '));

/** Whole-message yes or no. Needs no AI. */
export function plainAnswer(text: string): 'yes' | 'no' | null {
  const t = tokens(text);
  if (!t.length || t.length > 6) return null;
  const yes = t.some((w) => YES.has(w)) || t.every((w) => w === 'ji' || w === 'जी'), no = t.some((w) => NO.has(w));
  if (yes === no || !t.every((w) => YES.has(w) || NO.has(w) || SOFT.has(w))) return null;
  return yes ? 'yes' : 'no';
}

const STOP_ALONE = /^\W*(?:please\s+)?(?:stop|unsubscribe|opt[\s-]?out|stop please|स्टॉप|ஸ்டாப்|रोकें|बंद करो|நிறுத்து|நிறுத்துங்கள்)\W*$/iu;
const STOP_MESSAGES = [
  /\b(?:stop|quit)\s+(?:messaging|texting|sending|contacting|msging|the messages?|these messages?|all messages?)\b/i,
  /\b(?:don'?t|do not|never)\s+(?:message|text|msg|contact|send me (?:any )?(?:more )?(?:messages?|msgs?|texts?))\b/i,
  /\b(?:unsubscribe|opt me out|opt out|remove (?:me|my number)|take (?:me|my number) off)\b/i,
  /\bno more (?:messages?|msgs?|texts?)\b/i,
  /\b(?:never|don'?t|do not|stop)\s+writ(?:e|ing) to me\b|\b(?:delete|lose) my number\b|\b(?:don'?t|do not) want to hear from you\b|\b(?:don'?t|do not) want (?:any |your |these |more )*(?:messages?|msgs?|texts?)\b/i,
  /(?:message|msg|sms|मैसेज|मेसेज|संदेश)\p{L}*\s*(?:nahi+n?|नहीं|नही)\s*(?:chahiye|चाहिए)/iu,
  // Speech to text mixes scripts, for example "Stop मुझे message मत भेजो".
  /(?:message|msg|sms|मैसेज|मेसेज|संदेश)\p{L}*\s*(?:mat|मत|na|न|band|बंद|stop|स्टॉप)\s*(?:bhej|kar|भेज|कर)/iu,
  /(?:message|msg|sms|मैसेज|मेसेज|संदेश)\s*(?:bhejna|karna|भेजना|करना)\s*(?:band|बंद|stop|स्टॉप)/iu,
  /\b(?:message|msg|messages|msgs)\s+(?:mat|band|bandh|na)\s+(?:karo|kar do|karna|kijiye|bhejo|bhejna|bhejiye)\b/i,
  /\b(?:bhejna|message karna|msg karna|messages?)\s+(?:stop|band|bandh)\s+(?:karo|kar do|kariye|kijiye)\b/i,
  /(?:मैसेज|संदेश|मेसेज)\s*(?:मत|बंद|न)\s*(?:कर|भेज)/u,
  /(?:message|செய்தி|மெசேஜ்|மெசேஜ)[\p{L}\p{M}]*\s*(?:அனுப்ப\s*வேண்டாம்|அனுப்பாதீ\p{L}*[\p{L}\p{M}]*|அனுப்பாதே|அனுப்ப\s*கூடாது|நிறுத்து)/u,
];
/** Legal rule, so it is code and runs before anything else. "Stop wasting my time" is anger, not an opt-out. */
export const isStop = (text: string) => STOP_ALONE.test(text) || STOP_MESSAGES.some((r) => r.test(text));

export const PROMISE = words(String.raw`discounts?|refund\w*|cash\s?back|money back|free(?: delivery| shipping)?|coupon|waive\w*|compensat\w+|\d+\s?% ?(?:off)?|knock (?:off )?(?:rs\.? ?|₹)?\d+(?: off)?|(?:rs\.?|₹)?\s?\d+\s?(?:rs|rupees|rupaye|bucks|रुपये)?\s?(?:off|less|kam|कम)(?![\p{L}\p{M}])|sasta|paise (?:wapas|kam)|kam kar\w*|कम कर\p{L}*|छूट|डिस्काउंट|रिफंड|पैसे वापस|मुफ्त|मुफ़्त|தள்ளுபடி\p{L}*|இலவச\p{L}*|பணத்தை?\s*திரும்ப\p{L}*|ரீஃபண்ட்`);
const NOT_ORDERED = /(?:never|didn'?t|did not|haven'?t|not)\s+(?:\w+\s+)?(?:order(?:ed)?|placed?)\b|not my (?:order|parcel)|order\s+(?:hi\s+|ही\s+)?(?:nahi|nahin|nai|नहीं|नही)|(?:ऑर्डर|आर्डर)\s*(?:ही\s*)?(?:नहीं|नही)|(?:mangwaya|mangaya|म[ँं]गवाया|म[ँं]गाया)\s*(?:hi\s*|ही\s*)?(?:nahi|nahin|नहीं|नही)|(?:ஆர்டர்)\s*(?:\p{L}+\s*)?(?:செய்யவில்லை|பண்ணல\p{L}*|போடல\p{L}*|(?:போடவே?|செய்யவே)\s*இல்லை)/iu;
const RETURN = words(String.raw`cancel\w*|return(?: it)?|send (?:it )?back|take (?:it )?back|(?:don'?t|do not|no longer) (?:want|need|send|deliver)|not interested|not needed|not taking it|no need|wapas|vapas|nahi+ (?:chahiye|lena)|nahin lena|nahin chahiye|mat bhej\w*|radd|रद्द|वापस|(?:नहीं|नही) (?:चाहिए|लेना)|वापिस|कैंसिल|कैंसल|தேவையில்லை|தேவை இல்லை|வேண்டாம்|ரத்து\p{L}*|திருப்பி\p{L}*|கேன்சல்`);
const PREPAID = words(String.raw`upi|online|prepaid|(?:pay(?:ment)? )?link|gpay|google pay|phone ?pe|paytm|(?:debit |credit |by )card|card se|net ?banking|pay now|ऑनलाइन|यूपीआई|लिंक|फ़ोन ?पे|फोन ?पे|फ़ोन ?पे|गूगल ?पे|जीपे|पेटीएम|कार्ड|ஆன்லைன\p{L}*|ஆன்லைனில்|யுபிஐ|லிங்க்|ஜிபே\p{L}*|போன்பே\p{L}*`);
const DELIVERED = words(String.raw`already (?:received|delivered|got)(?! (?:the same|one|another|two|a ))|(?:received|got) (?:it|the parcel|my order)|mil (?:gaya|chuka)|मिल (?:गया|चुका)|கிடைத்துவிட்டது|வந்துவிட்டது`);
const HUMAN = words(String.raw`human|real person|agent|customer care|call me|talk to|speak to|baat kar\w*|insaan|बात कर\p{L}*|பேச வேண்டும்|மனிதர்`);
// "Bewakoof" is one of the brands, so it is not on this list.
const ABUSE = words(String.raw`idiots?|useless|worst|go to hell|stupid|fools?|rubbish|nonsense|shut up|bloody|fuck\w*|shit|bastards?|scammers?|bekaar|bekar|bakwas|pagal|ghatiya|chor|chutiy\w*|harami\w*|nikamm\w*|nalayak|saale|saala|kutt\w+|dimaag mat|dimag mat|बेकार|बकवास|पागल|घटिया|चोर|परेशान मत|दिमाग मत|निकम्म\p{L}*|பயனற்ற\p{L}*|முட்டாள்\p{L}*|தொல்லை\p{L}*`);
const OFF_TOPIC = words(String.raw`cricket|world cup|match|score|ipl|weather|mausam|will it rain|barish hogi|बारिश होगी|joke|movie|song|politics|election|modi|who won|prime minister|president|capital of|homework|poem|recipe|मैच|क्रिकेट|मौसम|गाना|चुटकुला|மேட்ச்|கிரிக்கெட்|வானிலை|பாட்டு`);
/** Shopping questions, such as "recommend a good phone". A phone number is not one. */
const SHOPPING = /(?:recommend|suggest|best|good|accha|achha|badhiya|अच्छा|बढ़िया|நல்ல)\s.{0,20}(?:phone|mobile|laptop|tv|movie|restaurant|hotel|bike|फोन|फ़ोन|मोबाइल|போன்|மொபைல்)(?!\s*(?:number|no\b))|\bbook\s+(?:me\s+)?(?:an?\s+)?(?:cab|taxi|flight|train|ticket|hotel|table)\b/iu;
const QUESTION = words(String.raw`who (?:are|is)|which (?:order|parcel|item|product)|what (?:is|order|item|parcel)|how much|kaun (?:sa|ho|hai)|kitna|kitne|kya hai|कौन सा|कौन|कितना|कितने|क्या है|எவ்வளவு|எந்த|யார்|என்ன`);
const ADDRESS = words(String.raw`address|adress|pata|location|पता|पते|முகவரி\p{L}*`);
const WANTS = words(String.raw`want it|need it|i want|send it|deliver it|bring it|chahiye|bhej do|चाहिए|भेज (?:दो|दीजिए)|வேண்டும்|அனுப்புங்கள்`);

const DAY_WORDS: [RegExp, number][] = [
  [words(String.raw`(?:in|after)\s+(?:two|2) days|(?:two|2) days later|(?:do|2) din (?:ke )?baad|(?:दो|2) दिन (?:के )?बाद|(?:இரண்டு|2) நாள்?\p{L}*\s*(?:கழித்து|பிறகு)`), 2],
  [words(String.raw`(?:in|after)\s+(?:three|3) days|(?:three|3) days later|(?:teen|3) din (?:ke )?baad|(?:तीन|3) दिन (?:के )?बाद|(?:மூன்று|3) நாள்?\p{L}*\s*(?:கழித்து|பிறகு)`), 3],
  [words(String.raw`day after tom\w+|day after|overmorrow|parso\w*|परसों|नरसों|நாளை\s*மறுநாள்|நாளை\s*மறுதினம்|naa?lai\s+maru\w+`), 2],
  [words(String.raw`tomm?orr?ow|tmrw|tmr|kal|कल|நாளை\p{L}*|naa?lai\w*`), 1],
  [words(String.raw`today|tonight|aaj|आज|இன்று|இன்னைக்கு|innai\w*`), 0],
];
const WEEKDAYS = [
  String.raw`sun(?:day)?|raviva+r|itwaar|रविवार|इतवार|ஞாயிறு\p{L}*`, String.raw`mon(?:day)?|somwaa?r|somvaa?r|सोमवार|திங்கள்\p{L}*|திங்கட்\p{L}*`,
  String.raw`tue(?:s|sday)?|mangalwaa?r|mangalvaa?r|मंगलवार|செவ்வாய்\p{L}*`, String.raw`wed(?:nesday)?|budhwaa?r|budhvaa?r|बुधवार|புதன்\p{L}*`,
  String.raw`thu(?:rs|rsday)?|guruwaa?r|guruvaa?r|गुरुवार|வியாழன்\p{L}*|வியாழக்\p{L}*`, String.raw`fri(?:day)?|shukrawaa?r|shukravaa?r|शुक्रवार|வெள்ளி\p{L}*`,
  String.raw`sat(?:urday)?|shaniwaa?r|shanivaa?r|शनिवार|சனி\p{L}*`,
].map(words);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const NOT_BEFORE = String.raw`(?:not|except|till|until|travell?ing|away|busy|out of (?:town|station)|not (?:at )?home)\s+(?:on\s+|for\s+)?`;
const NOT_AFTER = String.raw`\s*(?:ko\s+|को\s+|to\s+|तो\s+)?(?:is\s+)?(?:possible\s+)?(?:not|no|nahi+|nahin|नहीं|नही|வேண்டாம்|முடியாது|இல்லை|(?:doesn'?t|does not|won'?t|will not)\s+(?:suit|work))(?![\p{L}\p{M}])(?!\s+(?:problem|issue|worries))`;
const ORDINAL = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)(?![\p{L}\d])(?!\s*(?:floor|main|cross|street|road|block|phase|sector|avenue|lane))|(?<!\d)(\d{1,2})\s*(?:tareekh|tarikh|तारीख|தேதி|ஆம் தேதி)/iu;

/** Every delivery day the message names, leaving out days it rejects, as in "not tomorrow, day after". */
export function datesIn(text: string): string[] {
  const found = new Set<string>();
  let rest = text;
  for (const re of [...DAY_WORDS.map(([r]) => r), ...WEEKDAYS]) {
    rest = rest.replace(new RegExp(NOT_BEFORE + re.source, 'giu'), ' ').replace(new RegExp(re.source + NOT_AFTER, 'giu'), ' ');
  }
  for (const [re, n] of DAY_WORDS) {
    if (re.test(rest)) found.add(addDays(istToday(), n));
    rest = rest.replace(new RegExp(re.source, 'giu'), ' ');
  }
  WEEKDAYS.forEach((re, day) => {
    if (re.test(rest)) found.add(addDays(istToday(), (day - weekday(istToday()) + 7) % 7 || 7));
  });
  const dm = rest.match(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*/i);
  if (dm) {
    const now = clock.now();
    const month = MONTHS.indexOf(dm[2].toLowerCase());
    const year = now.getUTCFullYear() + (month < now.getUTCMonth() - 6 ? 1 : 0);
    const d = new Date(Date.UTC(year, month, Number(dm[1])));
    if (d.getUTCMonth() === month) found.add(d.toISOString().slice(0, 10));
  }
  const day = !dm && rest.match(ORDINAL);
  if (day) { // "the 23rd" means the next 23rd
    const n = Number(day[1] ?? day[2]);
    for (let i = 0; i < 31; i++) if (Number(addDays(istToday(), i).slice(8)) === n) { found.add(addDays(istToday(), i)); break; }
  }
  return [...found];
}
/** Returns a date only when exactly one is meant. */
export const findDate = (text: string): string | null => { const all = datesIn(text); return all.length === 1 ? all[0] : null; };

const SLOT_WORDS: [RegExp, Slot | 'any'][] = [
  [words(String.raw`any ?time(?!\s+(?:after|before|between))|whole day|all day|any slot|kabhi bhi|pura din|कभी भी|पूरे दिन|எப்போது வேண்டுமானாலும்|எப்ப வேணாலும்`), 'any'],
  [words(String.raw`mornings?|before noon|first half|forenoon|subah|savere|सुबह|सवेरे|காலை\p{L}*|kaalai\w*`), 'morning'],
  [words(String.raw`afternoons?|(?<!before )noon|lunch\s?time|lunch|second half|dopahar|dupahar|dopeher|दोपहर|மதியம்|மதிய\p{L}*|பிற்பகல்|madhiyam`), 'afternoon'],
  [words(String.raw`evenings?|after (?:office|work)(?: hours)?|office ke baad|shaa?m|nights?|tonight|raat|शाम|रात|மாலை\p{L}*|சாயங்கால\p{L}*|சாயந்தர\p{L}*|சாயந்திர\p{L}*|இரவு|maalai\w*|saaya\w+`), 'evening'],
];
export function findSlot(text: string): Slot | 'any' | null {
  const found = new Set(SLOT_WORDS.filter(([re]) => re.test(text)).map(([, s]) => s));
  if (found.size === 1) return [...found][0];
  if (found.size) return null;
  // "after 6" has no unit, so it only counts right after these words and never in front of a house or a date.
  const m = text.match(/(?<!\d)(\d{1,2})(?::\d\d)?\s*(am|pm|baje|bje|बजे|o'?clock|மணி)/iu)
    ?? text.match(/\b(?:after|around|by|before)\s+(\d{1,2})()(?![\d/:-]|\s*(?:(?:st|nd|rd|th)\b|days?|weeks?|hours?|minutes?|mins?|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|(?!(?:that|on|in|today|tomorrow|please|is|would|works?)\b)[A-Z]))/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (h > 23) return null;
  if (/pm/i.test(m[2]) && h < 12) h += 12;
  else if (!/am/i.test(m[2]) && h < 8) h += 12; // "5 baje" for a delivery means 5 pm
  return h < 12 ? 'morning' : h < 16 ? 'afternoon' : 'evening';
}

const HINGLISH = words(String.raw`hai|hain|nahi+|nahin|kar|karo|kya|mera|mujhe|main|mai|haan|kal|parso|aaj|bhej\w*|chahiye|galat|sahi|theek|thik|ghar|paas|bhaiya?|yaar|wapas|kyun|kaun|tum|aap|toh|lunga|lungi|raha|rahi|subah|dopahar|shaa?m|ke|ko|se|mat|abhi|baad|baje|maine|hoon|hun|aana|jao`);
const TANGLISH = words(String.raw`naa?lai\w*|venum|vendam|illai|aama|seri|enna|anup+\w*|panunga|pannunga|kaalai\w*|maalai\w*|madhiyam|mugavari|naan|inga|vaanga`);
const ENGLISH = words(String.raw`the|is|my|i|please|deliver|tomorrow|want|it|not|you|what|yes|address|order|send|can|in|at|evening|morning|afternoon`);
export function findLanguage(text: string): Lang | null {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (TANGLISH.test(text)) return 'ta';
  if (HINGLISH.test(text)) return 'hinglish';
  // One bare word such as STOP, OK or a pincode does not tell us the language.
  return tokens(text).length > 1 && ENGLISH.test(text) ? 'en' : null;
}

/** The full rule-based reader. Used when the AI is off, slow or down. */
export function readWithRules(text: string): Reading {
  const date = findDate(text), slot = findSlot(text), plain = plainAnswer(text);
  const asksPromise = PROMISE.test(text);
  const intent: Intent =
    isStop(text) ? 'stop'
    : plain ? plain
    : DELIVERED.test(text) ? 'delivered'
    : NOT_ORDERED.test(text) ? 'not_ordered'
    : OFF_TOPIC.test(text) || (SHOPPING.test(text) && !date && !slot) ? 'off_topic'
    : date && !RETURN.test(text) ? 'reschedule'
    : asksPromise ? 'promise'
    : RETURN.test(text) ? 'return'
    : ABUSE.test(text) ? 'abuse'
    : PREPAID.test(text) ? 'prepaid'
    : slot ? 'reschedule'
    : HUMAN.test(text) ? 'human'
    : ADDRESS.test(text) ? 'address'
    : QUESTION.test(text) ? 'question'
    : WANTS.test(text) ? 'wants_it'
    : 'unclear';
  return { intent, language: findLanguage(text), date, slot, asksPromise };
}
