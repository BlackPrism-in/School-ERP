import 'package:flutter/widgets.dart';

/// App strings in English, Bengali, Hindi and Nepali.
///
/// First-draft translations: every non-English string must be checked by a
/// native speaker (ideally a parent at the pilot school) before release.
class S {
  S(this.code);
  final String code;

  static const supported = [Locale('en'), Locale('bn'), Locale('hi'), Locale('ne')];

  /// Each language named in its own script, so a parent can find theirs
  /// without reading English.
  static const nativeNames = {'en': 'English', 'bn': 'বাংলা', 'hi': 'हिन्दी', 'ne': 'नेपाली'};

  static S of(BuildContext context) => S(Localizations.localeOf(context).languageCode);

  String _t(Map<String, String> m) => m[code] ?? m['en']!;

  String get chooseLanguage => _t({'en': 'Choose your language', 'bn': 'আপনার ভাষা বেছে নিন', 'hi': 'अपनी भाषा चुनें', 'ne': 'आफ्नो भाषा छान्नुहोस्'});
  String get continueLabel => _t({'en': 'Continue', 'bn': 'এগিয়ে যান', 'hi': 'आगे बढ़ें', 'ne': 'अगाडि बढ्नुहोस्'});
  String get changeLater => _t({'en': 'You can change this later in More.', 'bn': 'পরে "আরও" থেকে বদলাতে পারবেন।', 'hi': 'इसे बाद में "और" में बदल सकते हैं।', 'ne': 'यसलाई पछि "थप" मा बदल्न सकिन्छ।'});

  String get signInTitle => _t({'en': 'Sign in with your phone', 'bn': 'ফোন নম্বর দিয়ে লগইন করুন', 'hi': 'फ़ोन नंबर से साइन इन करें', 'ne': 'फोन नम्बरबाट साइन इन गर्नुहोस्'});
  String get signInHelp => _t({'en': 'Use the number you gave the school. We’ll send a code on WhatsApp. No password needed.', 'bn': 'স্কুলে যে নম্বর দিয়েছেন সেটি দিন। হোয়াটসঅ্যাপে কোড পাঠাব। পাসওয়ার্ড লাগবে না।', 'hi': 'वही नंबर डालें जो स्कूल में दिया है। हम व्हाट्सऐप पर कोड भेजेंगे। पासवर्ड की ज़रूरत नहीं।', 'ne': 'विद्यालयलाई दिएको नम्बर हाल्नुहोस्। ह्वाट्सएपमा कोड पठाउनेछौं। पासवर्ड चाहिँदैन।'});
  String get phoneLabel => _t({'en': 'Phone number', 'bn': 'ফোন নম্বর', 'hi': 'फ़ोन नंबर', 'ne': 'फोन नम्बर'});
  String get sendCode => _t({'en': 'Send code on WhatsApp', 'bn': 'হোয়াটসঅ্যাপে কোড পাঠান', 'hi': 'व्हाट्सऐप पर कोड भेजें', 'ne': 'ह्वाट्सएपमा कोड पठाउनुहोस्'});
  String get enterCode => _t({'en': 'Enter the 6-digit code', 'bn': '৬ সংখ্যার কোডটি লিখুন', 'hi': '6 अंकों का कोड डालें', 'ne': '६ अङ्कको कोड लेख्नुहोस्'});
  String codeSentTo(String phone) => _t({'en': 'Sent on WhatsApp to $phone', 'bn': '$phone নম্বরে হোয়াটসঅ্যাপে পাঠানো হয়েছে', 'hi': '$phone पर व्हाट्सऐप से भेजा गया', 'ne': '$phone मा ह्वाट्सएपबाट पठाइयो'});
  String get verify => _t({'en': 'Sign in', 'bn': 'লগইন করুন', 'hi': 'साइन इन करें', 'ne': 'साइन इन गर्नुहोस्'});
  String get wrongNumber => _t({'en': 'Change number', 'bn': 'নম্বর বদলান', 'hi': 'नंबर बदलें', 'ne': 'नम्बर बदल्नुहोस्'});
  String get phoneInvalid => _t({'en': 'Enter a 10-digit mobile number.', 'bn': '১০ সংখ্যার মোবাইল নম্বর দিন।', 'hi': '10 अंकों का मोबाइल नंबर डालें।', 'ne': '१० अङ्कको मोबाइल नम्बर हाल्नुहोस्।'});

  String get today => _t({'en': 'Today', 'bn': 'আজ', 'hi': 'आज', 'ne': 'आज'});
  String get notices => _t({'en': 'Notices', 'bn': 'নোটিস', 'hi': 'सूचनाएँ', 'ne': 'सूचनाहरू'});
  String get fees => _t({'en': 'Fees', 'bn': 'ফি', 'hi': 'फ़ीस', 'ne': 'शुल्क'});
  String get more => _t({'en': 'More', 'bn': 'আরও', 'hi': 'और', 'ne': 'थप'});

  String get present => _t({'en': 'Present', 'bn': 'উপস্থিত', 'hi': 'उपस्थित', 'ne': 'उपस्थित'});
  String get absent => _t({'en': 'Absent', 'bn': 'অনুপস্থিত', 'hi': 'अनुपस्थित', 'ne': 'अनुपस्थित'});
  String get late => _t({'en': 'Late', 'bn': 'দেরিতে', 'hi': 'देर से', 'ne': 'ढिलो'});
  String get holiday => _t({'en': 'Holiday', 'bn': 'ছুটি', 'hi': 'छुट्टी', 'ne': 'बिदा'});
  String get notMarked => _t({'en': 'Not marked yet', 'bn': 'এখনও হাজিরা নেওয়া হয়নি', 'hi': 'अभी हाज़िरी नहीं लगी', 'ne': 'हाजिरी अझै लिइएको छैन'});
  String markedBy(String time, String teacher) => _t({'en': 'Marked $time by $teacher', 'bn': '$time-এ $teacher হাজিরা নিয়েছেন', 'hi': '$time बजे $teacher ने हाज़िरी ली', 'ne': '$time मा $teacher ले हाजिरी लिनुभयो'});
  String get thisWeek => _t({'en': 'This week', 'bn': 'এই সপ্তাহ', 'hi': 'इस हफ़्ते', 'ne': 'यो हप्ता'});
  String get newNotice => _t({'en': 'New notice', 'bn': 'নতুন নোটিস', 'hi': 'नई सूचना', 'ne': 'नयाँ सूचना'});
  String dueOn(String amount, String date) => _t({'en': '$amount due on $date', 'bn': '$date-এর মধ্যে $amount বাকি', 'hi': '$date तक $amount बाकी', 'ne': '$date सम्म $amount बाँकी'});
  String get pay => _t({'en': 'Pay', 'bn': 'পেমেন্ট', 'hi': 'भुगतान', 'ne': 'तिर्नुहोस्'});
  String get allPaid => _t({'en': 'All fees paid', 'bn': 'সব ফি জমা হয়েছে', 'hi': 'सारी फ़ीस जमा है', 'ne': 'सबै शुल्क तिरिसकियो'});

  String get searchNotices => _t({'en': 'Search notices', 'bn': 'নোটিস খুঁজুন', 'hi': 'सूचनाएँ खोजें', 'ne': 'सूचना खोज्नुहोस्'});
  String get noResults => _t({'en': 'No notice matches that. Try a shorter word.', 'bn': 'কিছু পাওয়া যায়নি। ছোট শব্দ দিয়ে চেষ্টা করুন।', 'hi': 'कुछ नहीं मिला। छोटा शब्द आज़माएँ।', 'ne': 'केही भेटिएन। छोटो शब्द प्रयोग गर्नुहोस्।'});

  String get dueNow => _t({'en': 'To pay now', 'bn': 'এখন দিতে হবে', 'hi': 'अभी भुगतान करें', 'ne': 'अहिले तिर्नुपर्ने'});
  String get upcoming => _t({'en': 'Coming up', 'bn': 'আসন্ন', 'hi': 'आगे', 'ne': 'आगामी'});
  String get receipts => _t({'en': 'Receipts', 'bn': 'রসিদ', 'hi': 'रसीदें', 'ne': 'रसिदहरू'});
  String get payWithUpi => _t({'en': 'Pay with UPI', 'bn': 'UPI দিয়ে পেমেন্ট করুন', 'hi': 'UPI से भुगतान करें', 'ne': 'UPI बाट तिर्नुहोस्'});
  String get feeAmount => _t({'en': 'Fee', 'bn': 'ফি', 'hi': 'फ़ीस', 'ne': 'शुल्क'});
  String get convenienceFee => _t({'en': 'Online payment charge', 'bn': 'অনলাইন পেমেন্ট চার্জ', 'hi': 'ऑनलाइन भुगतान शुल्क', 'ne': 'अनलाइन भुक्तानी शुल्क'});
  String get total => _t({'en': 'You pay', 'bn': 'মোট দেবেন', 'hi': 'कुल भुगतान', 'ne': 'जम्मा तिर्ने'});
  String get pending => _t({'en': 'Waiting for your bank', 'bn': 'ব্যাংকের নিশ্চিতকরণের অপেক্ষা', 'hi': 'बैंक की पुष्टि का इंतज़ार', 'ne': 'बैंकको पुष्टिको पर्खाइ'});
  String get pendingHelp => _t({'en': 'If money left your account, it is safe. We’ll confirm within a few minutes. Don’t pay again.', 'bn': 'টাকা কাটা গেলে তা নিরাপদ। কয়েক মিনিটে নিশ্চিত করব। আবার পেমেন্ট করবেন না।', 'hi': 'अगर पैसा कट गया है तो वह सुरक्षित है। कुछ मिनट में पुष्टि होगी। दोबारा भुगतान न करें।', 'ne': 'पैसा काटिएको छ भने सुरक्षित छ। केही मिनेटमा पुष्टि हुन्छ। फेरि नतिर्नुहोस्।'});
  String get paid => _t({'en': 'Paid', 'bn': 'জমা হয়েছে', 'hi': 'भुगतान हो गया', 'ne': 'तिरियो'});
  String get receiptSent => _t({'en': 'Receipt sent on WhatsApp', 'bn': 'রসিদ হোয়াটসঅ্যাপে পাঠানো হয়েছে', 'hi': 'रसीद व्हाट्सऐप पर भेजी गई', 'ne': 'रसिद ह्वाट्सएपमा पठाइयो'});
  String get done => _t({'en': 'Done', 'bn': 'ঠিক আছে', 'hi': 'ठीक है', 'ne': 'ठिक छ'});

  String get language => _t({'en': 'Language', 'bn': 'ভাষা', 'hi': 'भाषा', 'ne': 'भाषा'});
  String get callOffice => _t({'en': 'Call the school office', 'bn': 'স্কুল অফিসে ফোন করুন', 'hi': 'स्कूल ऑफ़िस को कॉल करें', 'ne': 'विद्यालय कार्यालयमा फोन गर्नुहोस्'});
  String get signOut => _t({'en': 'Sign out', 'bn': 'লগআউট', 'hi': 'साइन आउट', 'ne': 'साइन आउट'});
  String get attendance => _t({'en': 'Attendance', 'bn': 'হাজিরা', 'hi': 'हाज़िरी', 'ne': 'हाजिरी'});
  String get sample => _t({'en': 'Sample data. Live school data from April 2027.', 'bn': 'নমুনা তথ্য। এপ্রিল ২০২৭ থেকে আসল তথ্য।', 'hi': 'नमूना डेटा। असली डेटा अप्रैल 2027 से।', 'ne': 'नमुना डाटा। वास्तविक डाटा अप्रिल २०२७ देखि।'});
}
