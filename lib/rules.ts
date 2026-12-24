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

const YES = new Set('yes yeah yep yup ya ok okay okk sure correct right confirm confirmed done fine perfect great ahead haan han haa ha haanji hanji sahi theek thik bilkul pakka हाँ हां हा सही ठीक बिल्कुल पक्का ஆம் ஆமா ஆமாம் சரி சரிதான் aama aamaa aam seri sari'.split(' '));
const NO = new Set('no nope nah wrong incorrect nahi nahin nai na galat नहीं नही गलत இல்லை தவறு illai illa'.split(' '));
const SOFT = new Set('please pls sir madam ma am it is that s its hai he h ji bhai bhaiya the this go do kar karo do dijiye you all thats thank thanks thankyou है जी कर दो दीजिए यह ये அது தான் நன்றி'.split(' '));

/** Whole-message yes or no. Needs no AI. */
export function plainAnswer(text: string): 'yes' | 'no' | null {
  const t = tokens(text);
  if (!t.length || t.length > 6) return null;
  const yes = t.some((w) => YES.has(w)), no = t.some((w) => NO.has(w));
  if (yes === no || !t.every((w) => YES.has(w) || NO.has(w) || SOFT.has(w))) return null;
  return yes ? 'yes' : 'no';
}

const STOP_ALONE = /^\W*(?:please\s+)?(?:stop|unsubscribe|opt[\s-]?out|stop please|रोकें|बंद करो|நிறுத்து|நிறுத்துங்கள்)\W*$/iu;
const STOP_MESSAGES = [
  /\b(?:stop|quit)\s+(?:messaging|texting|sending|contacting|msging|the messages?|these messages?|all messages?)\b/i,
  /\b(?:don'?t|do not|never)\s+(?:message|text|msg|contact|send me (?:any )?(?:more )?(?:messages?|msgs?|texts?))\b/i,
  /\b(?:unsubscribe|opt me out|opt out|remove (?:me|my number))\b/i,
  /\b(?:message|msg|messages|msgs)\s+(?:mat|band|bandh|na)\s+(?:karo|kar do|karna|kijiye|bhejo|bhejna|bhejiye)\b/i,
  /\b(?:bhejna|message karna|msg karna|messages?)\s+(?:stop|band|bandh)\s+(?:karo|kar do|kariye|kijiye)\b/i,
  /(?:मैसेज|संदेश|मेसेज)\s*(?:मत|बंद|न)\s*(?:कर|भेज)/u,
  /(?:செய்தி|மெசேஜ்|மெசேஜ)\p{L}*\s*(?:அனுப்ப\s*வேண்டாம்|அனுப்பாதீர்கள்|அனுப்பாதே|நிறுத்து)/u,
];
/** Legal rule, so it is code and runs before anything else. "Stop wasting my time" is anger, not an opt-out. */
export const isStop = (text: string) => STOP_ALONE.test(text) || STOP_MESSAGES.some((r) => r.test(text));

export const PROMISE = words(String.raw`discounts?|refund\w*|cash\s?back|money back|free(?: delivery| shipping)?|coupon|waive\w*|compensat\w+|\d+\s?% ?(?:off)?|sasta|paise (?:wapas|kam)|kam kar\w*|छूट|डिस्काउंट|रिफंड|पैसे वापस|मुफ्त|मुफ़्त|தள்ளுபடி\p{L}*|இலவச\p{L}*|பணத்தை?\s*திரும்ப\p{L}*|ரீஃபண்ட்`);
const NOT_ORDERED = /(?:never|didn'?t|did not|haven'?t|not)\s+(?:\w+\s+)?(?:order(?:ed)?|placed?)\b|not my (?:order|parcel)|order\s+(?:hi\s+)?(?:nahi|nahin|nai)|(?:ऑर्डर|आर्डर)\s*(?:ही\s*)?(?:नहीं|नही)|(?:ஆர்டர்)\s*(?:\p{L}+\s*)?(?:செய்யவில்லை|பண்ணல\p{L}*)/iu;
const RETURN = words(String.raw`cancel\w*|return(?: it)?|send (?:it )?back|take (?:it )?back|(?:don'?t|do not|no longer) (?:want|need)|not interested|not needed|wapas|vapas|nahi+ chahiye|nahin chahiye|mat bhej\w*|radd|रद्द|वापस|(?:नहीं|नही) चाहिए|वापिस|வேண்டாம்|ரத்து\p{L}*|திருப்பி\p{L}*|கேன்சல்`);
const PREPAID = words(String.raw`upi|online|prepaid|pay(?:ment)? link|link (?:bhej\w*|send)|gpay|google pay|phone ?pe|paytm|(?:debit |credit |by )card|card se|net ?banking|pay now|ऑनलाइन|यूपीआई|लिंक|ஆன்லைன\p{L}*|ஆன்லைனில்|யுபிஐ|லிங்க்`);
const DELIVERED = words(String.raw`already (?:received|delivered|got)|(?:received|got) (?:it|the parcel|my order)|mil (?:gaya|chuka)|मिल (?:गया|चुका)|கிடைத்துவிட்டது|வந்துவிட்டது`);
const HUMAN = words(String.raw`human|real person|agent|customer care|call me|talk to|speak to|baat kar\w*|insaan|बात कर\p{L}*|பேச வேண்டும்|மனிதர்`);
// "Bewakoof" is one of the brands, so it is not on this list.
const ABUSE = words(String.raw`idiots?|useless|worst|go to hell|stupid|fools?|rubbish|nonsense|shut up|bloody|fuck\w*|shit|bastards?|scammers?|bekaar|bekar|bakwas|pagal|ghatiya|chor|chutiy\w*|harami\w*|saale|saala|kutt\w+|dimaag mat|dimag mat|बेकार|बकवास|पागल|घटिया|चोर|परेशान मत|दिमाग मत|பயனற்ற\p{L}*|முட்டாள்\p{L}*|தொல்லை\p{L}*`);
const OFF_TOPIC = words(String.raw`cricket|match|score|ipl|weather|mausam|joke|movie|song|politics|election|modi|who won|homework|poem|recipe|मैच|क्रिकेट|मौसम|गाना|चुटकुला|மேட்ச்|கிரிக்கெட்|வானிலை|பாட்டு`);
const QUESTION = words(String.raw`who (?:are|is)|which (?:order|parcel|item|product)|what (?:is|order|item|parcel)|how much|kaun (?:sa|ho|hai)|kitna|kitne|kya hai|कौन सा|कौन|कितना|कितने|क्या है|எவ்வளவு|எந்த|யார்|என்ன`);
const ADDRESS = words(String.raw`address|adress|pata|location|पता|पते|முகவரி\p{L}*`);
const WANTS = words(String.raw`want it|need it|i want|send it|deliver it|bring it|chahiye|bhej do|चाहिए|भेज (?:दो|दीजिए)|வேண்டும்|அனுப்புங்கள்`);

const DAY_WORDS: [RegExp, number][] = [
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

/** Returns a date only when exactly one is meant. "Not tomorrow, day after" is left to the AI. */
export function findDate(text: string): string | null {
  const found = new Set<string>();
  let rest = text;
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
  return found.size === 1 ? [...found][0] : null;
}

const SLOT_WORDS: [RegExp, Slot | 'any'][] = [
  [words(String.raw`any ?time|whole day|all day|any slot|kabhi bhi|pura din|कभी भी|पूरे दिन|எப்போது வேண்டுமானாலும்|எப்ப வேணாலும்`), 'any'],
  [words(String.raw`mornings?|subah|savere|सुबह|सवेरे|காலை\p{L}*|kaalai\w*`), 'morning'],
  [words(String.raw`afternoons?|noon|dopahar|dupahar|dopeher|दोपहर|மதியம்|மதிய\p{L}*|பிற்பகல்|madhiyam`), 'afternoon'],
  [words(String.raw`evenings?|shaa?m|nights?|tonight|raat|शाम|रात|மாலை\p{L}*|இரவு|maalai\w*`), 'evening'],
];
export function findSlot(text: string): Slot | 'any' | null {
  const found = new Set(SLOT_WORDS.filter(([re]) => re.test(text)).map(([, s]) => s));
  if (found.size === 1) return [...found][0];
  if (found.size) return null;
  const m = text.match(/(?<!\d)(\d{1,2})(?::\d\d)?\s*(am|pm|baje|bje|बजे|o'?clock|மணி)/iu);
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
    : OFF_TOPIC.test(text) ? 'off_topic'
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
