import type { Lang, Slot } from './clock.ts';
import { PROMISE } from './rules.ts';

// Every sentence the bot can say. The AI never writes to customers, so it can never promise anything.
// {x} is filled from our own data.
type Text = Record<Lang, string>;

export const REPLIES = {
  hello: {
    en: 'Hi {name}, this is Dellivery about your {brand} order ({item}).',
    hinglish: 'Hi {name}, main Dellivery se, aapke {brand} order ({item}) ke baare mein.',
    hi: 'नमस्ते {name}, यह Dellivery है, आपके {brand} ऑर्डर ({item}) के बारे में।',
    ta: 'வணக்கம் {name}, உங்கள் {brand} ஆர்டர் ({item}) குறித்து Dellivery-யிலிருந்து.',
  },
  open_unreachable: {
    en: 'We tried to deliver it but could not reach you. Do you still want it? Tell me a day and time: morning, afternoon or evening.',
    hinglish: 'Humne delivery try ki, par aapse baat nahi ho payi. Kya aapko parcel chahiye? Din aur time batayein: subah, dopahar ya shaam.',
    hi: 'हमने डिलीवरी की कोशिश की, पर आपसे संपर्क नहीं हो पाया। क्या आपको पार्सल चाहिए? दिन और समय बताइए: सुबह, दोपहर या शाम।',
    ta: 'டெலிவரி செய்ய முயன்றோம், ஆனால் உங்களைத் தொடர்பு கொள்ள முடியவில்லை. பார்சல் வேண்டுமா? நாளும் நேரமும் சொல்லுங்கள்: காலை, மதியம் அல்லது மாலை.',
  },
  open_address: {
    en: 'The courier could not find your address. Please send the house number and street, a landmark, and the 6-digit pincode.',
    hinglish: 'Courier ko aapka address nahi mila. Please ghar ka number aur gali, ek landmark, aur 6 digit ka pincode bhejein.',
    hi: 'कूरियर को आपका पता नहीं मिला। कृपया मकान नंबर और गली, एक लैंडमार्क, और 6 अंकों का पिनकोड भेजिए।',
    ta: 'கூரியரால் உங்கள் முகவரியைக் கண்டுபிடிக்க முடியவில்லை. வீட்டு எண் மற்றும் தெரு, ஒரு அடையாளம், 6 இலக்க பின்கோடு அனுப்புங்கள்.',
  },
  open_cod: {
    en: 'The cash was not ready when the courier came. Would you like to pay online instead? If you prefer cash, tell me a day and time.',
    hinglish: 'Courier aaya tab cash ready nahi tha. Kya aap online pay karna chahenge? Cash dena ho to din aur time bata dein.',
    hi: 'कूरियर आया तब नकद तैयार नहीं था। क्या आप ऑनलाइन भुगतान करना चाहेंगे? नकद देना हो तो दिन और समय बता दीजिए।',
    ta: 'கூரியர் வந்தபோது பணம் தயாராக இல்லை. ஆன்லைனில் செலுத்த விரும்புகிறீர்களா? பணமாகத் தர விரும்பினால் நாளும் நேரமும் சொல்லுங்கள்.',
  },
  open_refused: {
    en: 'The courier told us the parcel was not accepted. Do you still want it? If something went wrong, tell me and I will help.',
    hinglish: 'Courier ne bataya ki parcel liya nahi gaya. Kya aapko parcel chahiye? Koi dikkat hui ho to batayein, main help karunga.',
    hi: 'कूरियर ने बताया कि पार्सल लिया नहीं गया। क्या आपको पार्सल चाहिए? कोई दिक्कत हुई हो तो बताइए, मैं मदद करूँगा।',
    ta: 'பார்சல் ஏற்கப்படவில்லை என்று கூரியர் தெரிவித்தார். பார்சல் வேண்டுமா? ஏதாவது பிரச்சினை என்றால் சொல்லுங்கள், உதவுகிறேன்.',
  },
  open_future: {
    en: 'You asked the courier to come later. Which day and time suits you: morning, afternoon or evening?',
    hinglish: 'Aapne courier ko baad mein aane ko kaha tha. Kaunsa din aur time theek rahega: subah, dopahar ya shaam?',
    hi: 'आपने कूरियर को बाद में आने को कहा था। कौन सा दिन और समय ठीक रहेगा: सुबह, दोपहर या शाम?',
    ta: 'கூரியரைப் பிறகு வரச் சொன்னீர்கள். எந்த நாள், நேரம் வசதி: காலை, மதியம் அல்லது மாலை?',
  },
  reminder: {
    en: 'A gentle reminder about your {brand} parcel. Reply here and I will arrange it. If we do not hear from you, our team will follow up.',
    hinglish: 'Aapke {brand} parcel ke liye ek reminder. Yahan reply karein, main arrange kar dunga. Jawab na mile to hamari team aapse baat karegi.',
    hi: 'आपके {brand} पार्सल के लिए एक रिमाइंडर। यहाँ जवाब दीजिए, मैं व्यवस्था कर दूँगा। जवाब न मिलने पर हमारी टीम आपसे बात करेगी।',
    ta: 'உங்கள் {brand} பார்சல் பற்றிய ஒரு நினைவூட்டல். இங்கே பதில் அனுப்பினால் ஏற்பாடு செய்கிறேன். பதில் இல்லையென்றால் எங்கள் குழு தொடர்பு கொள்ளும்.',
  },
  ask_day: {
    en: 'Which day suits you? We deliver within the next 3 days, except Sunday.',
    hinglish: 'Kaunsa din theek rahega? Hum agle 3 din mein deliver karte hain, Sunday chhodkar.',
    hi: 'कौन सा दिन ठीक रहेगा? हम अगले 3 दिनों में डिलीवरी करते हैं, रविवार छोड़कर।',
    ta: 'எந்த நாள் வசதி? ஞாயிறு தவிர அடுத்த 3 நாட்களுக்குள் டெலிவரி செய்கிறோம்.',
  },
  ask_slot: {
    en: '{day} it is. Morning, afternoon or evening?',
    hinglish: '{day}, theek hai. Subah, dopahar ya shaam?',
    hi: '{day}, ठीक है। सुबह, दोपहर या शाम?',
    ta: '{day}, சரி. காலை, மதியம் அல்லது மாலை?',
  },
  ask_line1: {
    en: 'Please send your house number and street.',
    hinglish: 'Please apna ghar ka number aur gali bhejein.',
    hi: 'कृपया अपना मकान नंबर और गली भेजिए।',
    ta: 'உங்கள் வீட்டு எண்ணையும் தெருவையும் அனுப்புங்கள்.',
  },
  ask_landmark: {
    en: 'Thanks. Is there a landmark nearby, such as a shop, temple or school?',
    hinglish: 'Thanks. Paas mein koi landmark hai, jaise dukaan, mandir ya school?',
    hi: 'धन्यवाद। पास में कोई लैंडमार्क है, जैसे दुकान, मंदिर या स्कूल?',
    ta: 'நன்றி. அருகில் அடையாளம் ஏதாவது உள்ளதா, கடை, கோவில் அல்லது பள்ளி போல?',
  },
  ask_pincode: {
    en: 'What is the 6-digit pincode?',
    hinglish: '6 digit ka pincode kya hai?',
    hi: '6 अंकों का पिनकोड क्या है?',
    ta: '6 இலக்க பின்கோடு என்ன?',
  },
  bad_pincode: {
    en: '{pincode} does not look right. A pincode has 6 digits. Could you check it and send it again?',
    hinglish: '{pincode} sahi nahi lag raha. Pincode 6 digit ka hota hai. Ek baar check karke dobara bhejein?',
    hi: '{pincode} सही नहीं लग रहा। पिनकोड 6 अंकों का होता है। एक बार देखकर दोबारा भेजिए।',
    ta: '{pincode} சரியாகத் தெரியவில்லை. பின்கோடு 6 இலக்கங்கள் கொண்டது. சரிபார்த்து மீண்டும் அனுப்புங்கள்.',
  },
  pin_unserviceable: {
    en: 'We do not deliver to {pincode}. Could you check the pincode, or send an address with a different one?',
    hinglish: 'Hum {pincode} par deliver nahi karte. Pincode check karein, ya kisi aur pincode ka address bhejein?',
    hi: 'हम {pincode} पर डिलीवरी नहीं करते। पिनकोड देख लीजिए, या किसी दूसरे पिनकोड का पता भेजिए।',
    ta: '{pincode} பகுதிக்கு நாங்கள் டெலிவரி செய்வதில்லை. பின்கோட்டைச் சரிபாருங்கள், அல்லது வேறு பின்கோடு உள்ள முகவரி அனுப்புங்கள்.',
  },
  confirm_reattempt: {
    en: 'So we deliver on {day}, in the {slot}. Is that correct?',
    hinglish: 'To delivery {day} ko, {slot} mein. Sahi hai?',
    hi: 'तो डिलीवरी {day} को, {slot} में। सही है?',
    ta: '{day}, {slot} டெலிவரி செய்கிறோம். சரியா?',
  },
  sunday: {
    en: 'We do not deliver on Sunday. How about {day}, in the {slot}? Is that OK?',
    hinglish: 'Sunday ko delivery nahi hoti. {day} ko {slot} mein chalega?',
    hi: 'रविवार को डिलीवरी नहीं होती। {day} को {slot} में ठीक रहेगा?',
    ta: 'ஞாயிறு அன்று டெலிவரி இல்லை. {day}, {slot} சரியா?',
  },
  past: {
    en: 'That time has already passed for today. How about {day}, in the {slot}? Is that OK?',
    hinglish: 'Woh time nikal chuka hai. {day} ko {slot} mein chalega?',
    hi: 'वह समय निकल चुका है। {day} को {slot} में ठीक रहेगा?',
    ta: 'அந்த நேரம் கடந்துவிட்டது. {day}, {slot} சரியா?',
  },
  too_far: {
    en: 'We can only book up to 3 days ahead. The latest I can do is {day}, in the {slot}. Is that OK?',
    hinglish: 'Hum sirf 3 din aage tak book kar sakte hain. Sabse late {day} ko {slot} mein ho sakta hai. Chalega?',
    hi: 'हम केवल 3 दिन आगे तक बुक कर सकते हैं। सबसे देर में {day} को {slot} में हो सकता है। ठीक रहेगा?',
    ta: '3 நாட்கள் வரை மட்டுமே முன்பதிவு செய்ய முடியும். கடைசியாக {day}, {slot} முடியும். சரியா?',
  },
  confirm_address: {
    en: 'Your new address is: {address}. Is that correct?',
    hinglish: 'Aapka naya address: {address}. Sahi hai?',
    hi: 'आपका नया पता: {address}। सही है?',
    ta: 'உங்கள் புதிய முகவரி: {address}. சரியா?',
  },
  confirm_prepaid: {
    en: 'I will switch this order from cash to online payment of Rs {amount}. You will get a payment link. Shall I go ahead?',
    hinglish: 'Main is order ko cash se online payment (Rs {amount}) mein badal dunga. Aapko payment link milega. Kar doon?',
    hi: 'मैं इस ऑर्डर को नकद से ऑनलाइन भुगतान (₹{amount}) में बदल दूँगा। आपको पेमेंट लिंक मिलेगा। कर दूँ?',
    ta: 'இந்த ஆர்டரை ஆன்லைன் கட்டணத்திற்கு (₹{amount}) மாற்றுகிறேன். கட்டண லிங்க் வரும். மாற்றலாமா?',
  },
  confirm_rto: {
    en: 'I will send the parcel back to {brand} and cancel this delivery. Is that correct?',
    hinglish: 'Main parcel {brand} ko wapas bhej dunga aur delivery cancel kar dunga. Sahi hai?',
    hi: 'मैं पार्सल {brand} को वापस भेज दूँगा और यह डिलीवरी रद्द कर दूँगा। सही है?',
    ta: 'பார்சலை {brand}-க்குத் திருப்பி அனுப்பி, இந்த டெலிவரியை ரத்து செய்கிறேன். சரியா?',
  },
  confirm_not_ordered: {
    en: 'Sorry about that. Sometimes a family member places the order. If nobody at home ordered it, I will send it back to {brand}. Is that correct?',
    hinglish: 'Maaf kijiye. Kabhi kabhi ghar mein kisi aur ne order kiya hota hai. Agar kisi ne nahi kiya, to main ise {brand} ko wapas bhej dunga. Sahi hai?',
    hi: 'माफ़ कीजिए। कभी-कभी घर में किसी और ने ऑर्डर किया होता है। अगर किसी ने नहीं किया, तो मैं इसे {brand} को वापस भेज दूँगा। सही है?',
    ta: 'மன்னிக்கவும். சில நேரம் வீட்டில் வேறு யாராவது ஆர்டர் செய்திருக்கலாம். யாரும் செய்யவில்லை என்றால் {brand}-க்குத் திருப்பி அனுப்புகிறேன். சரியா?',
  },
  done_reattempt: {
    en: 'Booked. The courier will come on {day}, in the {slot}. Please keep your phone on.',
    hinglish: 'Book ho gaya. Courier {day} ko {slot} mein aayega. Phone on rakhiyega.',
    hi: 'बुक हो गया। कूरियर {day} को {slot} में आएगा। कृपया फ़ोन चालू रखिए।',
    ta: 'பதிவு செய்யப்பட்டது. கூரியர் {day}, {slot} வருவார். போனை ஆன் செய்து வையுங்கள்.',
  },
  done_address: {
    en: 'Your address is updated.',
    hinglish: 'Aapka address update ho gaya.',
    hi: 'आपका पता अपडेट हो गया।',
    ta: 'உங்கள் முகவரி புதுப்பிக்கப்பட்டது.',
  },
  done_prepaid: {
    en: 'Done. The order is now prepaid, and the payment link is on its way to you.',
    hinglish: 'Ho gaya. Order ab prepaid hai, aur payment link aapko bheja ja raha hai.',
    hi: 'हो गया। ऑर्डर अब प्रीपेड है, और पेमेंट लिंक आपको भेजा जा रहा है।',
    ta: 'முடிந்தது. ஆர்டர் இப்போது ப்ரீபெய்ட், கட்டண லிங்க் உங்களுக்கு அனுப்பப்படுகிறது.',
  },
  done_rto: {
    en: 'Done. The parcel will go back to {brand}. You do not need to do anything.',
    hinglish: 'Ho gaya. Parcel {brand} ko wapas jayega. Aapko kuch karne ki zaroorat nahi.',
    hi: 'हो गया। पार्सल {brand} को वापस जाएगा। आपको कुछ करने की ज़रूरत नहीं है।',
    ta: 'முடிந்தது. பார்சல் {brand}-க்குத் திரும்பச் செல்லும். நீங்கள் எதுவும் செய்ய வேண்டாம்.',
  },
  followup_day: {
    en: 'Which day should the courier come: morning, afternoon or evening?',
    hinglish: 'Courier kis din aaye, subah, dopahar ya shaam?',
    hi: 'कूरियर किस दिन आए, सुबह, दोपहर या शाम?',
    ta: 'கூரியர் எந்த நாள் வர வேண்டும், காலை, மதியம் அல்லது மாலை?',
  },
  stopped: {
    en: 'Understood. You will not get any more messages from us.',
    hinglish: 'Theek hai. Ab aapko hamari taraf se koi message nahi aayega.',
    hi: 'ठीक है। अब आपको हमारी ओर से कोई संदेश नहीं आएगा।',
    ta: 'புரிந்தது. இனி எங்களிடமிருந்து உங்களுக்குச் செய்தி வராது.',
  },
  abuse_close: {
    en: 'I am sorry for the trouble. I will leave it here. If you need help with this parcel, our team is at {contact}.',
    hinglish: 'Aapko hui pareshani ke liye maaf kijiye. Main yahin rukta hoon. Parcel ke liye madad chahiye ho to hamari team: {contact}.',
    hi: 'आपको हुई परेशानी के लिए माफ़ कीजिए। मैं यहीं रुकता हूँ। पार्सल के लिए मदद चाहिए हो तो हमारी टीम: {contact}।',
    ta: 'சிரமத்திற்கு மன்னிக்கவும். இத்துடன் நிறுத்துகிறேன். பார்சல் குறித்து உதவி வேண்டுமானால் எங்கள் குழு: {contact}.',
  },
  no_promise: {
    en: 'I cannot offer discounts or refunds. I can have the parcel delivered again or sent back. Which would you like?',
    hinglish: 'Main discount ya refund nahi de sakta. Parcel dobara deliver karwa sakta hoon ya wapas bhej sakta hoon. Aap kya chahenge?',
    hi: 'मैं छूट या रिफंड नहीं दे सकता। पार्सल दोबारा डिलीवर करवा सकता हूँ या वापस भेज सकता हूँ। आप क्या चाहेंगे?',
    ta: 'தள்ளுபடி அல்லது ரீஃபண்ட் என்னால் தர முடியாது. பார்சலை மீண்டும் டெலிவரி செய்யலாம் அல்லது திருப்பி அனுப்பலாம். எது வேண்டும்?',
  },
  no_promise_short: {
    en: 'I cannot offer discounts or refunds, but I can help with the delivery.',
    hinglish: 'Main discount ya refund nahi de sakta, par delivery mein madad kar sakta hoon.',
    hi: 'मैं छूट या रिफंड नहीं दे सकता, पर डिलीवरी में मदद कर सकता हूँ।',
    ta: 'தள்ளுபடி அல்லது ரீஃபண்ட் என்னால் தர முடியாது, ஆனால் டெலிவரிக்கு உதவ முடியும்.',
  },
  redirect: {
    en: 'I can only help with your parcel.',
    hinglish: 'Main sirf aapke parcel mein madad kar sakta hoon.',
    hi: 'मैं केवल आपके पार्सल में मदद कर सकता हूँ।',
    ta: 'உங்கள் பார்சல் குறித்து மட்டுமே என்னால் உதவ முடியும்.',
  },
  order_info: {
    en: 'This is Dellivery, the courier for your {brand} order: {item}, Rs {amount}, {payment}.',
    hinglish: 'Main Dellivery se hoon, aapke {brand} order ka courier: {item}, Rs {amount}, {payment}.',
    hi: 'यह Dellivery है, आपके {brand} ऑर्डर का कूरियर: {item}, ₹{amount}, {payment}।',
    ta: 'இது Dellivery, உங்கள் {brand} ஆர்டரின் கூரியர்: {item}, ₹{amount}, {payment}.',
  },
  not_understood: {
    en: 'Sorry, I did not get that.',
    hinglish: 'Maaf kijiye, main samajh nahi paya.',
    hi: 'माफ़ कीजिए, मैं समझ नहीं पाया।',
    ta: 'மன்னிக்கவும், எனக்குப் புரியவில்லை.',
  },
  ask_choice: {
    en: 'Would you like the parcel delivered again, or sent back?',
    hinglish: 'Parcel dobara deliver karwana hai, ya wapas bhejna hai?',
    hi: 'पार्सल दोबारा डिलीवर करवाना है, या वापस भेजना है?',
    ta: 'பார்சலை மீண்டும் டெலிவரி செய்யவா, அல்லது திருப்பி அனுப்பவா?',
  },
  ops_handover: {
    en: 'I am passing this to a person on our team. They will reply to you here.',
    hinglish: 'Main ise hamari team ke ek member ko de raha hoon. Woh aapko yahin reply karenge.',
    hi: 'मैं इसे हमारी टीम के एक सदस्य को दे रहा हूँ। वे आपको यहीं जवाब देंगे।',
    ta: 'இதை எங்கள் குழுவில் ஒருவரிடம் ஒப்படைக்கிறேன். அவர் இங்கேயே பதில் அளிப்பார்.',
  },
  where_now: {
    en: 'The last delivery attempt did not work, so your parcel is still with us.',
    hinglish: 'Pichli delivery nahi ho payi, isliye aapka parcel abhi hamare paas hai.',
    hi: 'पिछली डिलीवरी नहीं हो पाई, इसलिए आपका पार्सल अभी हमारे पास है।',
    ta: 'கடந்த முறை டெலிவரி செய்ய முடியவில்லை, அதனால் உங்கள் பார்சல் இன்னும் எங்களிடம் உள்ளது.',
  },
  wrong_number: {
    en: 'Sorry for the trouble. Please ignore our messages about this parcel. We will not send more to this number.',
    hinglish: 'Takleef ke liye maaf kijiye. Is parcel ke messages ko ignore kar dijiye. Is number par aur message nahi aayenge.',
    hi: 'तकलीफ़ के लिए माफ़ कीजिए। इस पार्सल के संदेशों को अनदेखा कर दीजिए। इस नंबर पर और संदेश नहीं आएँगे।',
    ta: 'சிரமத்திற்கு மன்னிக்கவும். இந்தப் பார்சல் பற்றிய செய்திகளைப் பொருட்படுத்த வேண்டாம். இந்த எண்ணுக்கு இனி செய்தி வராது.',
  },
  ops_wait: {
    en: 'Our team has your message and will reply here.',
    hinglish: 'Aapka message hamari team ko mil gaya hai, woh yahin reply karenge.',
    hi: 'आपका संदेश हमारी टीम को मिल गया है, वे यहीं जवाब देंगे।',
    ta: 'உங்கள் செய்தி எங்கள் குழுவுக்குக் கிடைத்தது, இங்கேயே பதில் அளிப்பார்கள்.',
  },
  pending: {
    en: 'I am still confirming this with the courier system. I will message you here once it is done.',
    hinglish: 'Main courier system se confirm kar raha hoon. Ho jaane par yahin message karunga.',
    hi: 'मैं कूरियर सिस्टम से पुष्टि कर रहा हूँ। हो जाने पर यहीं संदेश भेजूँगा।',
    ta: 'கூரியர் அமைப்பில் உறுதிப்படுத்திக் கொண்டிருக்கிறேன். முடிந்ததும் இங்கே தெரிவிக்கிறேன்.',
  },
  all_set: {
    en: 'You are all set. Thank you.',
    hinglish: 'Sab ho gaya hai. Dhanyavaad.',
    hi: 'सब हो गया है। धन्यवाद।',
    ta: 'எல்லாம் முடிந்தது. நன்றி.',
  },
  already_booked: {
    en: 'This is already booked, so I cannot change it myself. I am passing it to a person on our team, who will reply here.',
    hinglish: 'Yeh pehle se book hai, isliye main khud nahi badal sakta. Main ise hamari team ko de raha hoon, woh yahin reply karenge.',
    hi: 'यह पहले से बुक है, इसलिए मैं खुद नहीं बदल सकता। मैं इसे हमारी टीम को दे रहा हूँ, वे यहीं जवाब देंगे।',
    ta: 'இது ஏற்கனவே பதிவாகிவிட்டது, என்னால் மாற்ற முடியாது. எங்கள் குழுவிடம் ஒப்படைக்கிறேன், அவர்கள் இங்கேயே பதில் அளிப்பார்கள்.',
  },
  not_heard: {
    en: 'Sorry, I could not hear that. Could you say it once more?',
    hinglish: 'Maaf kijiye, awaaz nahi aayi. Ek baar phir bolenge?',
    hi: 'माफ़ कीजिए, आवाज़ नहीं आई। एक बार फिर बोलेंगे?',
    ta: 'மன்னிக்கவும், சரியாகக் கேட்கவில்லை. மீண்டும் ஒருமுறை சொல்லுங்கள்.',
  },
  call_hello: {
    en: 'Hello {name}, this is an automated call from Dellivery about your {brand} order.',
    hinglish: 'Namaste {name}, yeh Dellivery ki taraf se ek automated call hai, aapke {brand} order ke baare mein.',
    hi: 'नमस्ते {name}, यह Dellivery की ओर से एक ऑटोमेटेड कॉल है, आपके {brand} ऑर्डर के बारे में।',
    ta: 'வணக்கம் {name}, உங்கள் {brand} ஆர்டர் குறித்து Dellivery-யிலிருந்து ஒரு தானியங்கி அழைப்பு.',
  },
} satisfies Record<string, Text>;

export type ReplyKey = keyof typeof REPLIES;
export type Tone = 'friendly' | 'formal';

/** Used instead of the sentence above when a brand chooses the formal tone. Same facts, same questions. */
export const FORMAL: Partial<Record<ReplyKey, Text>> = {
  hello: {
    en: 'Hello {name}. This is Dellivery, regarding your {brand} order ({item}).',
    hinglish: 'Namaste {name} ji. Main Dellivery se, aapke {brand} order ({item}) ke sambandh mein.',
    hi: 'नमस्कार {name} जी। यह Dellivery है, आपके {brand} ऑर्डर ({item}) के संबंध में।',
    ta: 'வணக்கம் {name} அவர்களே. உங்கள் {brand} ஆர்டர் ({item}) தொடர்பாக Dellivery-யிலிருந்து.',
  },
  call_hello: {
    en: 'Good day {name}. This is an automated call from Dellivery, regarding your {brand} order.',
    hinglish: 'Namaste {name} ji. Yeh Dellivery ki taraf se ek automated call hai, aapke {brand} order ke sambandh mein.',
    hi: 'नमस्कार {name} जी। यह Dellivery की ओर से एक ऑटोमेटेड कॉल है, आपके {brand} ऑर्डर के संबंध में।',
    ta: 'வணக்கம் {name} அவர்களே. உங்கள் {brand} ஆர்டர் தொடர்பாக Dellivery-யிலிருந்து ஒரு தானியங்கி அழைப்பு.',
  },
  reminder: {
    en: 'This is a reminder regarding your {brand} parcel. Kindly reply here so that we can arrange the delivery. Otherwise our team will contact you.',
    hinglish: 'Aapke {brand} parcel ke sambandh mein yeh ek reminder hai. Kripya yahan reply karein taaki hum delivery arrange kar sakein. Anyatha hamari team aapse sampark karegi.',
    hi: 'आपके {brand} पार्सल के संबंध में यह एक रिमाइंडर है। कृपया यहाँ उत्तर दें ताकि हम डिलीवरी की व्यवस्था कर सकें। अन्यथा हमारी टीम आपसे संपर्क करेगी।',
    ta: 'உங்கள் {brand} பார்சல் தொடர்பான நினைவூட்டல் இது. டெலிவரியை ஏற்பாடு செய்ய தயவுசெய்து இங்கே பதில் அளிக்கவும். இல்லையெனில் எங்கள் குழு உங்களைத் தொடர்பு கொள்ளும்.',
  },
  ask_day: {
    en: 'Kindly let us know which day would be convenient. We deliver within the next 3 days, except Sunday.',
    hinglish: 'Kripya batayein kaunsa din suvidhajanak rahega. Hum agle 3 din mein deliver karte hain, Sunday chhodkar.',
    hi: 'कृपया बताएँ कौन सा दिन सुविधाजनक रहेगा। हम अगले 3 दिनों में डिलीवरी करते हैं, रविवार छोड़कर।',
    ta: 'எந்த நாள் வசதியாக இருக்கும் என்று தயவுசெய்து தெரிவிக்கவும். ஞாயிறு தவிர அடுத்த 3 நாட்களுக்குள் டெலிவரி செய்கிறோம்.',
  },
  ask_slot: {
    en: 'Noted, {day}. Would you prefer morning, afternoon or evening?',
    hinglish: 'Ji, {day}. Aap subah, dopahar ya shaam, kaunsa samay chahenge?',
    hi: 'जी, {day}। आप सुबह, दोपहर या शाम, कौन सा समय चाहेंगे?',
    ta: '{day}, குறித்துக்கொண்டோம். காலை, மதியம் அல்லது மாலை, எந்த நேரம் வசதியாக இருக்கும்?',
  },
  ask_line1: {
    en: 'Kindly share your house number and street.',
    hinglish: 'Kripya apna makaan number aur gali ka naam batayein.',
    hi: 'कृपया अपना मकान नंबर और गली का नाम बताएँ।',
    ta: 'தயவுசெய்து உங்கள் வீட்டு எண்ணையும் தெருவின் பெயரையும் தெரிவிக்கவும்.',
  },
  ask_landmark: {
    en: 'Thank you. Kindly share a nearby landmark, such as a shop, temple or school.',
    hinglish: 'Dhanyavaad. Kripya paas ka koi landmark batayein, jaise dukaan, mandir ya school.',
    hi: 'धन्यवाद। कृपया पास का कोई लैंडमार्क बताएँ, जैसे दुकान, मंदिर या स्कूल।',
    ta: 'நன்றி. அருகிலுள்ள கடை, கோவில் அல்லது பள்ளி போன்ற ஒரு அடையாளத்தைத் தயவுசெய்து தெரிவிக்கவும்.',
  },
  ask_pincode: {
    en: 'Kindly share the 6-digit pincode.',
    hinglish: 'Kripya 6 digit ka pincode batayein.',
    hi: 'कृपया 6 अंकों का पिनकोड बताएँ।',
    ta: 'தயவுசெய்து 6 இலக்க பின்கோட்டைத் தெரிவிக்கவும்.',
  },
  confirm_reattempt: {
    en: 'Your delivery would be scheduled for {day}, in the {slot}. Kindly confirm if this is correct.',
    hinglish: 'Aapki delivery {day} ko {slot} mein nirdharit ki jayegi. Kripya pushti karein, kya yeh sahi hai?',
    hi: 'आपकी डिलीवरी {day} को {slot} में निर्धारित की जाएगी। कृपया पुष्टि करें, क्या यह सही है?',
    ta: 'உங்கள் டெலிவரி {day}, {slot} திட்டமிடப்படும். இது சரியா என்று தயவுசெய்து உறுதிப்படுத்தவும்.',
  },
  confirm_address: {
    en: 'Your new address has been noted as: {address}. Kindly confirm if this is correct.',
    hinglish: 'Aapka naya address: {address}. Kripya pushti karein, kya yeh sahi hai?',
    hi: 'आपका नया पता: {address}। कृपया पुष्टि करें, क्या यह सही है?',
    ta: 'உங்கள் புதிய முகவரி: {address}. இது சரியா என்று தயவுசெய்து உறுதிப்படுத்தவும்.',
  },
  confirm_prepaid: {
    en: 'This order would be changed from cash to online payment of Rs {amount}, and a payment link would be sent to you. May we proceed?',
    hinglish: 'Is order ko cash se online payment (Rs {amount}) mein badla jayega aur aapko payment link bheja jayega. Kya hum aage badhein?',
    hi: 'इस ऑर्डर को नकद से ऑनलाइन भुगतान (₹{amount}) में बदला जाएगा और आपको पेमेंट लिंक भेजा जाएगा। क्या हम आगे बढ़ें?',
    ta: 'இந்த ஆர்டர் ஆன்லைன் கட்டணத்திற்கு (₹{amount}) மாற்றப்பட்டு, கட்டண லிங்க் உங்களுக்கு அனுப்பப்படும். தொடரலாமா?',
  },
  confirm_rto: {
    en: 'The parcel would be returned to {brand} and this delivery cancelled. Kindly confirm if this is correct.',
    hinglish: 'Parcel {brand} ko wapas bheja jayega aur yeh delivery cancel ki jayegi. Kripya pushti karein, kya yeh sahi hai?',
    hi: 'पार्सल {brand} को वापस भेजा जाएगा और यह डिलीवरी रद्द की जाएगी। कृपया पुष्टि करें, क्या यह सही है?',
    ta: 'பார்சல் {brand}-க்குத் திருப்பி அனுப்பப்பட்டு, இந்த டெலிவரி ரத்து செய்யப்படும். இது சரியா என்று தயவுசெய்து உறுதிப்படுத்தவும்.',
  },
  done_reattempt: {
    en: 'Your delivery is confirmed for {day}, in the {slot}. Kindly keep your phone reachable.',
    hinglish: 'Aapki delivery {day} ko {slot} mein confirm ho gayi hai. Kripya apna phone chalu rakhein.',
    hi: 'आपकी डिलीवरी {day} को {slot} में सुनिश्चित हो गई है। कृपया अपना फ़ोन चालू रखें।',
    ta: 'உங்கள் டெலிவரி {day}, {slot} உறுதி செய்யப்பட்டது. தயவுசெய்து உங்கள் போனை ஆன் செய்து வைக்கவும்.',
  },
  done_address: {
    en: 'Your address has been updated. Thank you.',
    hinglish: 'Aapka address update kar diya gaya hai. Dhanyavaad.',
    hi: 'आपका पता अपडेट कर दिया गया है। धन्यवाद।',
    ta: 'உங்கள் முகவரி புதுப்பிக்கப்பட்டுள்ளது. நன்றி.',
  },
  done_prepaid: {
    en: 'The order has been changed to prepaid, and the payment link is being sent to you. Thank you.',
    hinglish: 'Order ko prepaid kar diya gaya hai, aur payment link aapko bheja ja raha hai. Dhanyavaad.',
    hi: 'ऑर्डर को प्रीपेड कर दिया गया है, और पेमेंट लिंक आपको भेजा जा रहा है। धन्यवाद।',
    ta: 'ஆர்டர் ப்ரீபெய்டாக மாற்றப்பட்டது, கட்டண லிங்க் உங்களுக்கு அனுப்பப்படுகிறது. நன்றி.',
  },
  done_rto: {
    en: 'The parcel is being returned to {brand}. No further action is needed from you. Thank you.',
    hinglish: 'Parcel {brand} ko wapas bheja ja raha hai. Aapko aur kuch karne ki avashyakta nahi hai. Dhanyavaad.',
    hi: 'पार्सल {brand} को वापस भेजा जा रहा है। आपको और कुछ करने की आवश्यकता नहीं है। धन्यवाद।',
    ta: 'பார்சல் {brand}-க்குத் திருப்பி அனுப்பப்படுகிறது. நீங்கள் வேறு எதுவும் செய்யத் தேவையில்லை. நன்றி.',
  },
  followup_day: {
    en: 'Kindly let us know which day and time would suit you: morning, afternoon or evening.',
    hinglish: 'Kripya batayein courier kis din aur kis samay aaye: subah, dopahar ya shaam.',
    hi: 'कृपया बताएँ कूरियर किस दिन और किस समय आए: सुबह, दोपहर या शाम।',
    ta: 'கூரியர் எந்த நாள், எந்த நேரம் வர வேண்டும் என்று தயவுசெய்து தெரிவிக்கவும்: காலை, மதியம் அல்லது மாலை.',
  },
  ask_choice: {
    en: 'Would you prefer that we deliver the parcel again, or return it?',
    hinglish: 'Aap parcel dobara deliver karwana chahenge, ya wapas bhejna chahenge?',
    hi: 'आप पार्सल दोबारा डिलीवर करवाना चाहेंगे, या वापस भेजना चाहेंगे?',
    ta: 'பார்சலை மீண்டும் டெலிவரி செய்ய விரும்புகிறீர்களா, அல்லது திருப்பி அனுப்ப விரும்புகிறீர்களா?',
  },
  not_understood: {
    en: 'We apologise, we could not understand that.',
    hinglish: 'Kshama kijiye, hum aapki baat samajh nahi paye.',
    hi: 'क्षमा कीजिए, हम आपकी बात समझ नहीं पाए।',
    ta: 'மன்னிக்கவும், எங்களுக்குப் புரியவில்லை.',
  },
  redirect: {
    en: 'We are able to help only with your parcel.',
    hinglish: 'Hum keval aapke parcel ke sambandh mein sahayata kar sakte hain.',
    hi: 'हम केवल आपके पार्सल के संबंध में सहायता कर सकते हैं।',
    ta: 'உங்கள் பார்சல் தொடர்பாக மட்டுமே எங்களால் உதவ முடியும்.',
  },
  all_set: {
    en: 'Everything is in order. Thank you for your time.',
    hinglish: 'Sab kuch ho gaya hai. Aapke samay ke liye dhanyavaad.',
    hi: 'सब कुछ हो गया है। आपके समय के लिए धन्यवाद।',
    ta: 'எல்லாம் முடிந்தது. உங்கள் நேரத்திற்கு நன்றி.',
  },
};

export const SLOT_NAME: Record<Slot, Text> = {
  morning: { en: 'morning', hinglish: 'subah', hi: 'सुबह', ta: 'காலை' },
  afternoon: { en: 'afternoon', hinglish: 'dopahar', hi: 'दोपहर', ta: 'மதியம்' },
  evening: { en: 'evening', hinglish: 'shaam', hi: 'शाम', ta: 'மாலை' },
};
export const PAYMENT_NAME: Record<'cod' | 'online', Text> = {
  cod: { en: 'cash on delivery', hinglish: 'cash on delivery', hi: 'कैश ऑन डिलीवरी', ta: 'டெலிவரியின்போது பணம்' },
  online: { en: 'online payment', hinglish: 'online payment', hi: 'ऑनलाइन भुगतान', ta: 'ஆன்லைன் கட்டணம்' },
};

export function render(key: ReplyKey, lang: Lang, vars: Record<string, string>, tone: Tone = 'friendly') {
  return ((tone === 'formal' && FORMAL[key]) || REPLIES[key])[lang].replace(/\{(\w+)\}/g, (_, k) => {
    if (!(k in vars)) throw new Error(`Reply ${key} needs ${k}`);
    return vars[k];
  });
}

const REFUSING = /(?:cannot|can'?t|unable|not able|no discount|nahi|नहीं|முடியாது|இல்லை)/iu;
/** People can promise things too. Last year someone on the desk offered 10% off, so desk messages pass through this. */
const OFFER = /\b(?:i|we)(?:'ll| will| can| shall| would| am going to| are going to)\b|\byou(?:'ll| will| can) (?:get|have)\b|\b(?:milega|milegi|denge|dunga|dungi|de do|kar denge)\b|मिलेगा|मिलेगी|देंगे|दूँगा|दूंगा|தருவோம்|தருகிறோம்|கிடைக்கும்/iu;
export const breaksPromiseRule = (text: string) => text.split(/[.!?\n।]+/u).some((sentence) => PROMISE.test(sentence)
  && (!REFUSING.test(sentence) || sentence.split(/[,;]|\s(?:but|lekin|par|पर|लेकिन|ஆனால்)\s/iu).some((part) => PROMISE.test(part) && OFFER.test(part) && !REFUSING.test(part))));
