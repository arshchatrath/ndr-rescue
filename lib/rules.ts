import { addDays, clock, daysAhead, istToday, weekday, type Lang, type Slot } from './clock.ts';

export const INTENTS = ['reschedule', 'wants_it', 'address', 'prepaid', 'return', 'not_ordered', 'yes', 'no', 'stop', 'abuse',
  'promise', 'off_topic', 'question', 'human', 'delivered', 'wrong_number', 'address_ok', 'unclear'] as const;
export type Intent = (typeof INTENTS)[number];

export interface Reading {
  intent: Intent;
  /** null when the message carries no language, such as "ok" or "400021" */
  language: Lang | null;
  date: string | null;
  slot: Slot | 'any' | null;
  /** asked for a discount, refund or free delivery, even alongside something else */
  asksPromise: boolean;
  /** Our own word lists agree with the intent. Repeating "cancel it" at the yes-or-no step counts only then. */
  sure?: boolean;
  /** The AI that read it. Not set when our own rules did. */
  by?: string;
  /** Opens with a yes, and nothing after it changes that. */
  saysYes?: boolean;
}

/** Word match that also works for Hindi and Tamil, where \b does not. */
const words = (list: string) =>
  new RegExp(`(?<![\\p{L}\\p{M}])(?:${list.replaceAll('\\p{L}*', '[\\p{L}\\p{M}]*')})(?![\\p{L}\\p{M}])`, 'iu');
const tokens = (t: string) => t.toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

const YES = new Set('exactly y yes yeah yep yup ya ok okay okk sure correct right confirm confirmed done fine perfect great ahead works good haan han haa ha haanji hanji sahi theek thik bilkul pakka हाँ हां हान हा ओके सही ठीक बिल्कुल पक्का ஆம் ஆமா ஆமாம் சரி சரிதான் aama aamaa aam seri sari'.split(' '));
const NO = new Set('no nope nah wrong incorrect nahi nahin nai na galat नहीं नही गलत இல்லை தவறு illai illa'.split(' '));
const SOFT = new Set('please pls sir madam ma am it is that s its hai he h ji bhai bhaiya the this go do kar karo do dijiye you all thats thank thanks thankyou है जी कर दो दीजिए यह ये அது தான் நன்றி'.split(' '));

const WHOLE_YES = /^\W*(?:(?:that |it )?(?:sounds|looks) (?:good|fine|right)|i confirm|works for me|(?:it'?s |it is )?not wrong|(?:galat|गलत)\s+(?:nahi+n?|नहीं|नही)(?:\s+(?:hai|h|है))?)\W*$/iu;
const WHOLE_NO = /^\W*(?:(?:no,? )?(?:that'?s |that is |it'?s |it is )?not (?:correct|right|ok|okay)|(?:yeh |ye |यह )?(?:sahi|theek|thik|सही|ठीक)\s+(?:nahi+n?|नहीं|नही)(?:\s+(?:hai|h|है))?)\W*$/iu;
/** Whole-message yes or no. Needs no AI. */
export function plainAnswer(text: string): 'yes' | 'no' | null {
  if (/^\s*(?:👍|👌|✅)[\p{Extended_Pictographic}\p{Emoji_Modifier}\s]*$/u.test(text)) return 'yes';
  if (WHOLE_YES.test(text)) return 'yes';
  if (WHOLE_NO.test(text)) return 'no';
  const t = tokens(text);
  if (!t.length || t.length > 6) return null;
  const yes = t.some((w) => YES.has(w)) || t.every((w) => w === 'ji' || w === 'जी'), no = t.some((w) => NO.has(w));
  if (yes === no || !t.every((w) => YES.has(w) || NO.has(w) || SOFT.has(w))) return null;
  return yes ? 'yes' : 'no';
}

// One clause that is only "stop", with small words around it: "ok stop", "STOP STOP", "stop it now", "stoppp".
const STOP_ALONE = /^\W*(?:(?:ok|okay|please|pls|plz|just|bas|now|no|bhai|sir)[\s,]+)*(?:(?:st+o+p+|stop\s?it|unsubscribe|opt[\s-]?out|स्टॉप|ஸ்டாப்|रोकें|बंद करो|நிறுத்து|நிறுத்துங்கள்|band k(?:a)?ro|leave me alone)(?:\s+(?:it|this|now|please|pls|plz|msgs?|messages?|sms|texts?|everything|all|bhai|sir|yaar|karo|kar do|calling|bothering me|disturbing me|spam\w*))*\W*)+$/iu;
const STOP_MESSAGES = [
  /(?<!(?:don'?t|do not|never)\s)\b(?:stop|quit)\s+(?:messaging|texting|contacting|msging|calling|the messages?|these messages?|all messages?|sending(?!\s+(?:the |my |a |any |your )?(?:courier|parcel|order|package|delivery|boy|agent|him|someone)))\b/i,
  /^\W*stop\W+(?:please\s+)?(?:don'?t|do not) (?:send|message|text|contact|write)\b/i,
  /\b(?:don'?t|do not|never)\s+(?:(?:message|text|msg|contact)(?!\s+(?:my|the|her|him|his|them)\b)|send me (?:any )?(?:more )?(?:messages?|msgs?|texts?))\b/i,
  /\b(?:unsubscribe|opt me out|opt out|remove (?:me|my number)|take (?:me|my number) off)\b/i,
  /\bno more (?:messages?|msgs?|texts?)\b/i,
  /\b(?:never|don'?t|do not|stop)\s+writ(?:e|ing) to me\b|\b(?:delete|lose) my number\b|\b(?:don'?t|do not) want to hear from you\b|\b(?:don'?t|do not) want (?:any |your |these |more )*(?:messages?|msgs?|texts?)\b/i,
  /(?:message|msg|sms|मैसेज|मेसेज|संदेश)\p{L}*\s*(?:nahi+n?|नहीं|नही)\s*(?:chahiye|चाहिए)/iu,
  // Speech to text mixes scripts, for example "Stop मुझे message मत भेजो".
  /(?:message|msg|sms|मैसेज|मेसेज|संदेश)\p{L}*\s*(?:mat|मत|na|न|band|बंद|stop|स्टॉप)\s*(?:bhej|kar|भेज|कर)/iu,
  /(?:message|msg|sms|मैसेज|मेसेज|संदेश)\s*(?:bhejna|karna|भेजना|करना)\s*(?:band|बंद|stop|स्टॉप)/iu,
  /\b(?:message|msg|messages|msgs)\s+(?:mat|band|bandh|na)\s+(?:karo|kro|kar do|karna|kijiye|bhejo|bhejna|bhejiye)\b/i,
  /\b(?:bhejna|message karna|msg karna|messages?)\s+(?:stop|band|bandh)\s+(?:karo|kar do|kariye|kijiye)\b/i,
  /(?:मैसेज|संदेश|मेसेज)\s*(?:मत|बंद|न)\s*(?:कर|भेज)/u,
  /(?:message|செய்தி|மெசேஜ்|மெசேஜ)[\p{L}\p{M}]*\s*(?:அனுப்ப\s*வேண்டாம்|அனுப்பாதீ\p{L}*[\p{L}\p{M}]*|அனுப்பாதே|அனுப்ப\s*கூடாது|நிறுத்து)/u,
];
/** Legal rule, so it is code and runs before anything else. "Stop wasting my time" is anger, not an opt-out. */
export const isStop = (text: string) => text.split(/[,.!?;:\n।]+/u).some((c) => c.trim() && STOP_ALONE.test(c)) || STOP_MESSAGES.some((r) => r.test(text));

/** "Don't cancel", "wapas mat bhejo", "no link please, cash": the opposite of what the bare word says. Taken out before we look for the word. */
const TAKEN_BACK = new RegExp([
  String.raw`(?:don'?t|do not|no need to|not|never|didn'?t|did not)\s+(?:want to\s+|say\s+|have to\s+)?(?:cancel\w*|return\w*|send (?:it )?back|take (?:it )?(?:back|away))(?:\s+(?:it|the parcel|my order))?`,
  String.raw`(?:cancel\w*|return\w*|wapas|vapas|कैंसिल|कैंसल|रद्द|वापस|वापिस)\s+(?:to\s+)?(?:mat|nahi+n?|na|मत|नहीं|नही|न)(?![\p{L}\p{M}])(?:\s+(?:kar\w*|kijiye|bhej\w*|करो|करना|कीजिए|भेजो|भेजना))?`,
  String.raw`(?:nahi+n?\s+)?(?:mat|मत)\s+(?:cancel|return|wapas|कैंसिल|वापस)\p{L}*`,
  String.raw`(?:ரத்து|கேன்சல்|திருப்பி)\p{L}*[\p{L}\p{M}]*\s+(?:செய்ய|பண்ண|அனுப்ப)[\p{L}\p{M}]*(?:ாதீ|ாதே|\s*வேண்டாம்|\s*கூடாது)[\p{L}\p{M}]*`,
  String.raw`(?:no|not|without)\s+(?:any\s+|a\s+|by\s+|the\s+)?(?:payment\s+)?(?:upi|online|link|card|gpay|paytm)(?![\p{L}])(?:\s+(?:payment|link|please))*`,
  String.raw`(?:upi|online|link|card|gpay|paytm|ऑनलाइन|लिंक|यूपीआई)\s+(?:se\s+|से\s+|payment\s+)?(?:mat|nahi+n?|नहीं|नही|मत|வேண்டாம்)(?![\p{L}\p{M}])`,
].join('|'), 'giu');
export const PROMISE = words(String.raw`what (?:will|would|can|do) (?:you give me|i get)(?! if i return)|discounts?|charges?\s+(?:maaf|hata\w*|kam|remove)|चार्ज\p{L}*\s+(?:माफ|माफ़|हटा\p{L}*)|refund\w*|(?:not|won'?t|no) (?:be )?charge\w*|\d+ ?(?:percent|per cent|pratishat|प्रतिशत)|cash\s?back|money back|free(?: delivery| shipping)?|coupon|waive\w*|compensat\w+|\d+\s?% ?(?:off)?|knock (?:off )?(?:rs\.? ?|₹)?\d+(?: off)?|(?:rs\.?|₹)?\s?\d+\s?(?:rs|rupees|rupaye|bucks|रुपये)?\s?(?:off|less|kam|कम)(?![\p{L}\p{M}])|sasta|paise (?:wapas|kam)|kam kar\w*|कम कर\p{L}*|छूट|डिस्काउंट|रिफंड|पैसे वापस|मुफ्त|मुफ़्त|தள்ளுபடி\p{L}*|இலவச\p{L}*|பணத்தை?\s*திரும்ப\p{L}*|ரீஃபண்ட்`);
const NOT_ORDERED = /(?:never|didn'?t|did not|haven'?t|not)\s+(?:\w+\s+)?(?:order(?:ed)?|placed?)\b|not my (?:order|parcel)|order\s+(?:hi\s+|ही\s+)?(?:nahi|nahin|nai|नहीं|नही)|(?:ऑर्डर|आर्डर)\s*(?:ही\s*)?(?:नहीं|नही)|(?:mangwaya|mangaya|म[ँं]गवाया|म[ँं]गाया)\s*(?:hi\s*|ही\s*)?(?:nahi|nahin|नहीं|नही)|(?:ஆர்டர்)\s*(?:\p{L}+\s*)?(?:செய்யவில்லை|பண்ணல\p{L}*|போடல\p{L}*|(?:போடவே?|செய்யவே)\s*இல்லை)/iu;
const RETURN = words(String.raw`take it away|(?:you|they) can keep it|(?:not accepting|won'?t accept|will not accept) (?:it|this|that|the (?:parcel|order))(?! (?:before|until|till|unless|if|today|tomorrow|on|in))|nahi+n? rakh(?:na|ni|enge|unga|ungi)|(?:इसकी |अब )?(?:ज़रूरत|ज़रूरत|जरूरत) (?:नहीं|नही)|नहीं रखना|(?<!abhi )zaroo?rat nahi+n?|வாங்க மாட்டே\p{L}*|எடுத்துட்டு போ\p{L}*|cancel\w*|return(?: it)?|send (?:it )?back|take (?:it )?back|(?:don'?t|do not|no longer) (?:want|need|send|deliver)|not interested|not needed|not taking it|no need(?! to (?:call|ring|hurry|rush|worry|come up))|(?:stop|halt) (?:the |my |this )?(?:delivery|parcel|order)|wapas|vapas|nahi+ (?:chahiye|lena)|nahin lena|nahin chahiye|mat bhej\w*|radd|रद्द|वापस|(?:नहीं|नही) (?:चाहिए|लेना)|वापिस|कैंसिल|कैंसल|தேவையில்லை|தேவை இல்லை|வேண்டாம்|ரத்து\p{L}*|திருப்பி\p{L}*|கேன்சல்`);
const PREPAID = words(String.raw`qr(?: code)?|scan (?:and|&|kar ?ke) pay\w*|(?:pay|paying|do it|settle it) (?:on|by|from|with|through) (?:my )?(?:phone|mobile)|मोबाइल से|mobile se|upi|online|prepaid|(?:pay(?:ment)? )?link|gpay|google pay|phone ?pe|paytm|(?:debit |credit |by )card|card se|net ?banking|pay now|ऑनलाइन|यूपीआई|लिंक|फ़ोन ?पे|फोन ?पे|फ़ोन ?पे|गूगल ?पे|जीपे|पेटीएम|कार्ड|ஆன்லைன\p{L}*|ஆன்லைனில்|யுபிஐ|லிங்க்|ஜிபே\p{L}*|போன்பே\p{L}*`);
const DELIVERED = words(String.raw`already (?:received|got)(?! (?:the same|one|another|two|a ))|already delivered|(?:received|got) (?:the|my) (?:parcel|order|package|delivery)|received it|got it (?:yesterday|already|today|last|from)|(?:have|had) it already|(?<!(?:message|msg|sms|link|otp|call)\s)mil (?:gaya|chuka)|(?<!(?:मैसेज|संदेश|लिंक)\s)मिल (?:गया|चुका)|கிடைத்துவிட்டது|வந்துவிட்டது`);
const NOT_YET = /(?:haven'?t|have not|hasn'?t|has not|didn'?t|did not|not|never|nahi+n?|नहीं|नही)\s+(?:yet\s+|been\s+)?(?:receiv\w*|got|get|deliver\w*|come|mil\w*|मिल\p{L}*)|கிடைக்கவில்லை|வரவில்லை/iu;
const WRONG_NUMBER = words(String.raw`wrong (?:number|person)|(?:galat|rong|रॉन्ग|गलत) (?:number|no|नंबर)|(?:number|नंबर) (?:galat|गलत)|(?:this|it) is not (?:his|her|their) (?:number|phone)|(?:no one|nobody) (?:here )?(?:by|with|called|named) .{0,20}|தவறான (?:எண்|நம்பர்)|ராங் நம்பர்`);
const ADDRESS_OK = /(?:address|adress|pata|पता|location)\s+(?:(?:that )?(?:you have|on file|i gave|we gave|aapke paas)\s+)?(?:(?:is|was|to|bilkul|ekdum|already|only|ही|तो|बिल्कुल)\s+)*(?:correct|right|fine|ok|okay|same|sahi|theek|thik|सही|ठीक)(?![\p{L}\p{M}])(?!\s+(?:nahi|nahin|नहीं|नही))|(?:same|correct) address (?:only|hai|है)|முகவரி\s+(?:சரி|சரியா)[\p{L}\p{M}]*/iu;
const HUMAN = words(String.raw`human|real person|agent|customer care|call me|talk to|speak to|baat kar\w*|insaan|बात कर\p{L}*|பேச வேண்டும்|மனிதர்`);
// "Bewakoof" is one of the brands, so it is not on this list.
const ABUSE = words(String.raw`thie(?:f|ves)|liars?|nalayak\w*|dimaa?g kharab|चोरों?|idiots?|useless|worst|go to hell|stupid|fools?|rubbish|nonsense|shut up|bloody|fuck\w*|shit|bastards?|scammers?|bekaar|bekar|bakwas|pagal|ghatiya|chor|chutiy\w*|harami\w*|nikamm\w*|nalayak|saale|saala|kutt\w+|dimaag mat|dimag mat|बेकार|बकवास|पागल|घटिया|चोर|परेशान मत|दिमाग मत|निकम्म\p{L}*|பயனற்ற\p{L}*|முட்டாள்\p{L}*|தொல்லை\p{L}*`);
const OFF_TOPIC = words(String.raw`share market|stock market|sensex|bitcoin|cricket|world cup|match|score|ipl|weather|mausam|will it rain|barish hogi|बारिश होगी|joke|movie|song|politics|election|modi|who won|prime minister|president|capital of|homework|poem|recipe|मैच|क्रिकेट|मौसम|गाना|चुटकुला|மேட்ச்|கிரிக்கெட்|வானிலை|பாட்டு`);
/** Shopping questions, such as "recommend a good phone". A phone number is not one. */
const SHOPPING = /(?:recommend|suggest|best|good|accha|achha|badhiya|अच्छा|बढ़िया|நல்ல)\s.{0,20}(?:phone|mobile|laptop|tv|movie|restaurant|hotel|bike|फोन|फ़ोन|मोबाइल|போன்|மொபைல்)(?!\s*(?:number|no\b))|\bbook\s+(?:me\s+)?(?:an?\s+)?(?:cab|taxi|flight|train|ticket|hotel|table)\b/iu;
const QUESTION = words(String.raw`who (?:are|is)|where(?:'s| is) (?:my|the|it|our)|when (?:will|is) (?:it|my|the|you)|kab (?:aayega|aaega|ayega|milega|tak)|kaha+n? (?:hai|h|pahuncha)|कहाँ|कहां|कब (?:आएगा|मिलेगा|तक)|எங்கே|எப்போது வரும்|எப்ப வரும்|which (?:order|parcel|item|product)|what (?:is|order|item|parcel)|how much|kaun (?:sa|ho|hai)|kitna|kitne|kya hai|कौन सा|कौन|कितना|कितने|क्या है|எவ்வளவு|எந்த|யார்|என்ன`);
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
const NEXT_WEEK = words(String.raw`next week|agle hafte|अगले हफ्ते|अगले सप्ताह|அடுத்த வாரம்`);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const NOT_BEFORE = String.raw`(?:not|except|till|until|travell?ing|away|busy|out of (?:town|station)|not (?:at )?home)\s+(?:on\s+|for\s+)?`;
const NOT_AFTER = String.raw`\s*(?:ko\s+|को\s+|to\s+|तो\s+)?(?:is\s+)?(?:possible\s+)?(?:not|no|nahi+|nahin|नहीं|नही|வேண்டாம்|முடியாது|இல்லை|(?:doesn'?t|does not|won'?t|will not)\s+(?:suit|work)|(?:main?\s+|mein\s+|hum\s+|मैं\s+)?(?:busy|bahar|बाहर|व्यस्त)(?=\s*(?:hu+n?|hoon|hai|rah\w+|हूँ|हूं|रहूँगा|रहूंगा|रहूँगी|रहूंगी)?\s*(?:$|[,.;!।])))(?![\p{L}\p{M}])(?!\s+(?:problem|issue|worries))`;
const ORDINAL = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)(?![\p{L}\d])(?!\s*(?:floor|main|cross|street|road|block|phase|sector|avenue|lane))|(?<!\d)(\d{1,2})\s*(?:tareekh|tarikh|तारीख|தேதி|ஆம் தேதி)/iu;

// "Don't come tomorrow", "kal shaam mat aana", "நாளை வராதீங்க": the day and time in that clause are refused.
const REFUSED_BEFORE = /(?:(?:please\s+)?(?:don'?t|do not|never|cannot|can'?t|won'?t|will not|not be|not)\s+(?:be\s+|able to\s+|want to\s+)?(?:come|deliver|send|bring|receive|collect|available|free|home|at home|in town|around|there|in the|on)|(?:nobody|no one)\s+(?:will be|is))(?![\p{L}]).*$/iu;
const REFUSED_AFTER = /^.*?(?:(?:mat|nahi+n?|na|मत|नहीं|नही|न)\s+(?:aa(?:na|o|iye|ye|iyega)|bhej\w*|la(?:ana|na|o)|rah\w*|hoon|hun|hu|hu[nm]ga|milu\w*|milenge|honge|hoga|chalega|ho pa\w*|aa pa\w*|le pa\w*|आना|आओ|आइए|आएं|भेज\p{L}*|लाना|रहूँगा|रहूंगा|रहूँगी|रहूंगी|हूँ|हूं|होंगे|होगा|मिलूँगा|मिलूंगा|चलेगा)|வராதீ[\p{L}\p{M}]*|வராதே|வர\s*வேண்டாம்|அனுப்பாதீ[\p{L}\p{M}]*|இருக்க\s*மாட்டே[\p{L}\p{M}]*|இருக்கமாட்டே[\p{L}\p{M}]*)(?![\p{L}\p{M}])/iu;
/** "kal" is also yesterday. With a past verb it is a complaint, not a request. */
const PAST = /(?<![\p{L}\p{M}])(?:yesterday|last (?:night|evening)|aay[aei]|aaye|aayi|gay[aei] th[aei]|th[ai]|tha|kiya tha|आया|आए|आये|आयी|आई|था|थे|थी|गया|நேற்று|வந்த(?:து|ார்|ாங்க|ேன்)[\p{L}\p{M}]*|வரவில்லை|வரல|வரலை)(?![\p{L}\p{M}])/iu;
const FUTURE = /(?<![\p{L}])(?:tomorrow|come|deliver|aana|aao|bhej\w*|भेज\p{L}*|आना|வாங்க|வாருங்கள்)(?![\p{L}])/iu;

/** Says when the customer is out, or when they get back: "I'm in meetings today", "my flight lands at 9 pm". */
const AWAY = words(String.raw`asleep|sleeping|busy|in (?:a )?meetings?|at work|at (?:the )?office|in (?:the )?office|working|away|out of town|out of station|travell?ing|(?:i'?m|i am|we'?re|be) out|flight|train|land(?:s|ed|ing)?|arriv\w+|reach\w*|office (?:me|mein) (?:hu+n?|hoon|rah\w+)|bahar|pahunch\w*|lautu\w*|बाहर|व्यस्त|पहुँच\p{L}*|पहुंच\p{L}*|लौट\p{L}*|ऑफिस में|வெளியே|வெளியூர்\p{L}*|பிஸி\p{L}*`);
const ALL_DAY = words(String.raw`(?:all|whole|entire|full) day|pur[ae] din|din ?bhar|पूर[ाे] दिन|दिन ?भर|நாள் முழு\p{L}*`);
const clauses = (text: string) => text.split(/(?<=[,.;!?\n।])|\s+(?=(?:but|so(?=\s+(?:come|please|deliver|bring|send|drop)\s)|lekin|par|magar|instead|पर|लेकिन|मगर|ஆனால்)\s)/u);
/** "I land at noon. Come once it's dark": if another clause names a day (or a time), the one about being away does not count. */
function besidesAway(text: string, names: (clause: string) => boolean): string {
  const free = clauses(text).filter((c) => !AWAY.test(c));
  return free.some(names) ? free.join(' ') : text;
}

/** The message without the days and times it refuses or complains about. */
export function wanted(text: string): string {
  return clauses(text).map((clause) => {
    if (PAST.test(clause) && !FUTURE.test(clause)) return ' ';
    if (AWAY.test(clause) && ALL_DAY.test(clause)) return ' ';
    return clause.replace(REFUSED_AFTER, ' ').replace(REFUSED_BEFORE, ' ');
  }).join(' ');
}
/** Anything that could turn a day or a word into its opposite. Then the rules are not sure, and the AI is asked. */
export const DOUBT = words(String.raw`no|not|never|none|don'?t|won'?t|can'?t|cannot|didn'?t|nobody|nahi+n?|mat|na|नहीं|नही|मत|ना|न|vendam|illai|வேண்டாம்|இல்லை|முடியாது|if|unless|agar|अगर|yesterday|came|aay[aei]|aaye|tha|thi|था|थे|थी|आया|आए|நேற்று`);
const NOT_WANTED_TA = /வராதீ|வராதே|மாட்டே|அனுப்பாதீ|வரவில்லை/u;
export const doubtful = (text: string) => DOUBT.test(text) || NOT_WANTED_TA.test(text);

/** Every delivery day the message names, leaving out days it rejects, as in "not tomorrow, day after". */
export function datesIn(text: string, all = false): string[] {
  if (all) return daysNamed(text);
  const kept = (t: string) => [...DAY_WORDS.map(([re]) => re), ...WEEKDAYS].reduce((rest, re) =>
    rest.replace(new RegExp(NOT_BEFORE + re.source, 'giu'), ' ').replace(new RegExp(re.source + NOT_AFTER, 'giu'), ' '), t);
  return daysNamed(kept(besidesAway(wanted(text), (clause) => daysNamed(kept(clause)).length > 0)));
}
function daysNamed(rest: string): string[] {
  const found = new Set<string>();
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
  const num = !dm && rest.match(/(?<![\d/-])(\d{1,2})[/.-](\d{1,2})(?:[/.-](?:20)?(\d{2}))?(?![\d/-])/);
  if (num) { // 25/12 or 25-12-2026, and only near today, so that "12/4 MG Road" is not a date
    const y = clock.now().getUTCFullYear();
    for (const year of num[3] ? [2000 + Number(num[3])] : [y, y + 1]) {
      const d = new Date(Date.UTC(year, Number(num[2]) - 1, Number(num[1]))), iso = d.toISOString().slice(0, 10);
      if (d.getUTCMonth() === Number(num[2]) - 1 && daysAhead(iso) >= 0 && daysAhead(iso) <= 31) found.add(iso);
    }
  }
  if (NEXT_WEEK.test(rest)) found.add(addDays(istToday(), 7));
  else if (/\bweekend\b/i.test(rest)) found.add(addDays(istToday(), (6 - weekday(istToday()) + 7) % 7));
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
  [words(String.raw`mornings?|before noon|first half|forenoon|first thing|early in the day|before (?:i (?:go|leave)(?: (?:for|to))? ?(?:work|office)?|work|office)|(?:office|kaam) (?:jaa?ne |pe jaa?ne )?se pehle|(?:ऑफिस|काम) (?:पर )?(?:जाने )?से पहले|early (?:tomorrow|today)|(?:tomorrow|day) early(?! as)|subah|savere|सुबह|सवेरे|காலை\p{L}*|kaalai\w*`), 'morning'],
  [words(String.raw`afternoons?|(?<!before )noon|lunch\s?time|lunch|second half|dopahar|dupahar|dopeher|दोपहर|மதியம்|மதிய\p{L}*|பிற்பகல்|madhiyam`), 'afternoon'],
  [words(String.raw`evenings?|after (?:office|work)(?: hours)?|(?:once|when|after)(?: it'?s| it is| it gets)? dark|after sun ?set|late in the day|late (?:tomorrow|today)|(?:end of (?:the )?|by e\.?o\.?)d(?:ay)?|office ke baad|shaa?m|nights?|tonight|raat|शाम|रात|மாலை\p{L}*|சாயங்கால\p{L}*|சாயந்தர\p{L}*|சாயந்திர\p{L}*|இரவு|maalai\w*|saaya\w+`), 'evening'],
];
const NOT_THIS_SLOT = /(?<![\p{L}])(?:not|no)\s+(?:in\s+)?(?:the\s+)?(?:mornings?|afternoons?|evenings?|nights?)|(?:subah|dopahar|shaa?m|सुबह|दोपहर|शाम)\s+(?:ko\s+|को\s+|mein\s+|में\s+)?(?:nahi+n?|नहीं|नही)(?![\p{L}\p{M}])|(?:காலை|மதியம்|மாலை)[\p{L}\p{M}]*\s+வேண்டாம்/giu;
export function findSlot(message: string, all = false): Slot | 'any' | null {
  if (all) return slotNamed(message);
  return slotNamed(besidesAway(wanted(message).replace(NOT_THIS_SLOT, ' '), (clause) => slotNamed(clause) !== null));
}
/** "between 10 and 12", "2-4 pm", "10 se 12 ke beech", "12 to 2 tomorrow". The start decides. "Plot 10-12" is not a time. */
const RANGE = /(?<between>(?:between|from)\s+)?(?<![\d\p{L}/-])(?<from>\d{1,2})(?::\d\d)?\s*(?<unit1>am|pm)?\s*(?:-|–|to|and|se|से)\s*(?<to>\d{1,2})(?::\d\d)?(?![\d/-])\s*(?<unit2>am|pm|baje|bje|बजे|o'?clock|மணி)?(?<beech>\s*(?:ke|के)\s+(?:beech|बीच))?/iu;
function rangeStart(text: string): number | null {
  const m = text.match(RANGE), g = m?.groups;
  if (!m || !g || AWAY.test(text)) return null;
  const alone = /(?:^|\b(?:tomorrow|today|kal|aaj|parso|\w+day|at|around),?)\s*$/i.test(text.slice(0, m.index)) && /^\s*(?:$|[,.!?]|tomorrow|today|please|on\s|kal|aaj)/i.test(text.slice(m.index! + m[0].length));
  if (!(g.between || g.unit1 || g.unit2 || g.beech || alone)) return null;
  const from = Number(g.from), to = Number(g.to), pm = /pm/i.test(g.unit1 ?? '') || (!g.unit1 && /pm/i.test(g.unit2 ?? '') && from % 12 < to % 12);
  if (from > 23 || to > 23) return null;
  return pm ? (from % 12) + 12 : /am/i.test((g.unit1 ?? '') + (g.unit2 ?? '')) || from >= 8 ? from : from + 12;
}
const partOfDay = (h: number): Slot => (h < 12 ? 'morning' : h < 16 ? 'afternoon' : 'evening');
const HOUR_WORDS: Record<string, number> = { एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, ग्यारह: 11, बारह: 12,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, che: 6, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const SPOKEN_HOUR = new RegExp(`(?<![\\p{L}\\p{M}])(${Object.keys(HOUR_WORDS).join('|')})(?=\\s*(?:baje|bje|बजे|o'?clock|pm|am)(?![\\p{L}]))`, 'giu');
function slotNamed(text: string): Slot | 'any' | null {
  text = text.replace(SPOKEN_HOUR, (w) => String(HOUR_WORDS[w.toLowerCase()]));
  const found = new Set(SLOT_WORDS.filter(([re]) => re.test(text)).map(([, s]) => s));
  if (found.size === 1) return [...found][0];
  if (found.size) return null;
  const start = rangeStart(text);
  if (start !== null) return partOfDay(start);
  // "after 6" has no unit, so it only counts right after these words and never in front of a house or a date.
  const m = text.match(/(?<!\d)(\d{1,2})(?::\d\d)?\s*(am|pm|baje|bje|बजे|o'?clock|மணி)/iu)
    ?? text.match(/\b(?:after|around|by|before|(?:out|busy|away|work|working|office|meetings?)\s+(?:till|until))\s+(\d{1,2})()(?![\d/:-]|\s*(?:(?:st|nd|rd|th)\b|days?|weeks?|hours?|minutes?|mins?|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|(?!(?:that|on|in|today|tomorrow|please|is|would|works?)\b)[A-Z]))/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (h > 23) return null;
  if (/pm/i.test(m[2]) && h < 12) h += 12;
  else if (!/am/i.test(m[2]) && h < 8) h += 12; // "5 baje" for a delivery means 5 pm
  return partOfDay(h);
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

// Paying now, as opposed to "I ordered it online".
const PAY_NOW = words(String.raw`upi|gpay|google pay|phone ?pe|paytm|(?:payment |pay )?link|pay(?:ing)? (?:now|online|by card)|online (?:pay|payment|kar|de)\p{L}*|card se|net ?banking|यूपीआई|लिंक|ऑनलाइन (?:पे|भुगतान|कर)\p{L}*|யுபிஐ|லிங்க்|ஜிபே\p{L}*`);
const DAY_REFUSED = new RegExp(`(?:${[...DAY_WORDS.map(([re]) => re), ...WEEKDAYS].map((re) => re.source).join('|')})${NOT_AFTER}`, 'giu');
/** "Yes please book it": starts with a yes and nothing in it changes or doubts that. */
const leadsWithYes = (t: string) => { const w = tokens(t); return w.length <= 8 && YES.has(w[0]) && !doubtful(t) && !/\b(?:but|only|provided|lekin|par|magar|first|pehle)\b|लेकिन|पर |ஆனால்/iu.test(t); };

/** The full rule-based reader. Used when the AI is off, slow or down. */
export function readWithRules(text: string): Reading {
  const date = findDate(text), slot = findSlot(text), plain = plainAnswer(text);
  const asksPromise = PROMISE.test(text);
  const kept = text.replace(TAKEN_BACK, ' '), changedMind = kept !== text; // "don't cancel it" is not a cancellation
  const parcel = kept.replace(DAY_REFUSED, ' ').replace(NOT_THIS_SLOT, ' '); // "not tomorrow" refuses the day, not the parcel
  const refusedTime = !date && !slot && (datesIn(text, true).length > 0 || !!findSlot(text, true));
  const intent: Intent =
    isStop(text) ? 'stop'
    : plain ? plain
    : WRONG_NUMBER.test(text) ? 'wrong_number'
    : DELIVERED.test(text) && !NOT_YET.test(text) ? 'delivered'
    : NOT_ORDERED.test(text) ? 'not_ordered'
    : OFF_TOPIC.test(text) || (SHOPPING.test(text) && !date && !slot) ? 'off_topic'
    : PAY_NOW.test(kept) && !RETURN.test(parcel) ? 'prepaid'
    : date && !RETURN.test(parcel) ? 'reschedule'
    : asksPromise ? 'promise'
    : RETURN.test(parcel) ? 'return'
    : ABUSE.test(text) ? 'abuse'
    : PREPAID.test(kept) ? 'prepaid'
    : slot ? 'reschedule'
    : ADDRESS_OK.test(text) ? 'address_ok'
    : HUMAN.test(text) ? 'human'
    : ADDRESS.test(text) ? 'address'
    : refusedTime ? 'reschedule'
    : QUESTION.test(text) ? 'question'
    : changedMind || WANTS.test(text) ? 'wants_it'
    : leadsWithYes(text) ? 'yes'
    : 'unclear';
  return { intent, language: findLanguage(text), date, slot, asksPromise, saysYes: leadsWithYes(text), sure: !doubtful(kept) || intent === 'return' || intent === 'not_ordered' };
}
