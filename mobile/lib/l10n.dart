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
  String get allPaid => _t({'en': 'All fees paid', 'bn': 'সব ফি জমা হয়েছে', 'hi': 'सारी फ़ीस जमा है', 'ne': 'सबै शुल्क तिरिसकियो'});

  String get searchNotices => _t({'en': 'Search notices', 'bn': 'নোটিস খুঁজুন', 'hi': 'सूचनाएँ खोजें', 'ne': 'सूचना खोज्नुहोस्'});
  String get noResults => _t({'en': 'No notice matches that. Try a shorter word.', 'bn': 'কিছু পাওয়া যায়নি। ছোট শব্দ দিয়ে চেষ্টা করুন।', 'hi': 'कुछ नहीं मिला। छोटा शब्द आज़माएँ।', 'ne': 'केही भेटिएन। छोटो शब्द प्रयोग गर्नुहोस्।'});

  String get dueNow => _t({'en': 'To pay now', 'bn': 'এখন দিতে হবে', 'hi': 'अभी भुगतान करें', 'ne': 'अहिले तिर्नुपर्ने'});
  String get upcoming => _t({'en': 'Coming up', 'bn': 'আসন্ন', 'hi': 'आगे', 'ne': 'आगामी'});
  String get receipts => _t({'en': 'Receipts', 'bn': 'রসিদ', 'hi': 'रसीदें', 'ne': 'रसिदहरू'});

  String get language => _t({'en': 'Language', 'bn': 'ভাষা', 'hi': 'भाषा', 'ne': 'भाषा'});
  String get callOffice => _t({'en': 'Call the school office', 'bn': 'স্কুল অফিসে ফোন করুন', 'hi': 'स्कूल ऑफ़िस को कॉल करें', 'ne': 'विद्यालय कार्यालयमा फोन गर्नुहोस्'});
  String get signOut => _t({'en': 'Sign out', 'bn': 'লগআউট', 'hi': 'साइन आउट', 'ne': 'साइन आउट'});
  String get attendance => _t({'en': 'Attendance', 'bn': 'হাজিরা', 'hi': 'हाज़िरी', 'ne': 'हाजिरी'});

  String get halfDay => _t({'en': 'Half day', 'bn': 'অর্ধ দিবস', 'hi': 'आधा दिन', 'ne': 'आधा दिन'});
  String get onLeave => _t({'en': 'On leave', 'bn': 'ছুটিতে', 'hi': 'छुट्टी पर', 'ne': 'बिदामा'});
  String get payAtOffice => _t({'en': 'Pay at the school office', 'bn': 'স্কুল অফিসে জমা দিন', 'hi': 'स्कूल ऑफ़िस में जमा करें', 'ne': 'विद्यालय कार्यालयमा तिर्नुहोस्'});
  String get payAtOfficeHelp => _t({'en': 'Online payment is coming soon. Your receipt appears here as soon as the office records it.', 'bn': 'অনলাইন পেমেন্ট শীঘ্রই আসছে। অফিস জমা নিলেই রসিদ এখানে দেখা যাবে।', 'hi': 'ऑनलाइन भुगतान जल्द आ रहा है। ऑफ़िस में जमा होते ही रसीद यहाँ दिखेगी।', 'ne': 'अनलाइन भुक्तानी छिट्टै आउँदैछ। कार्यालयमा तिर्नेबित्तिकै रसिद यहाँ देखिन्छ।'});
  String get noReceipts => _t({'en': 'No payments recorded yet.', 'bn': 'এখনও কোনো জমা নেই।', 'hi': 'अभी कोई भुगतान दर्ज नहीं।', 'ne': 'अहिलेसम्म कुनै भुक्तानी छैन।'});
  String get noNotices => _t({'en': 'No notices yet.', 'bn': 'এখনও কোনো নোটিস নেই।', 'hi': 'अभी कोई सूचना नहीं।', 'ne': 'अहिलेसम्म कुनै सूचना छैन।'});
  String get noChildren => _t({'en': 'No child is linked to this number yet', 'bn': 'এই নম্বরে এখনও কোনো সন্তান যুক্ত নেই', 'hi': 'इस नंबर से अभी कोई बच्चा नहीं जुड़ा', 'ne': 'यो नम्बरमा अझै कुनै बच्चा जोडिएको छैन'});
  String get noChildrenHelp => _t({'en': 'Ask the school office to add this number to your child’s record.', 'bn': 'স্কুল অফিসকে আপনার সন্তানের তথ্যে এই নম্বর যোগ করতে বলুন।', 'hi': 'स्कूल ऑफ़िस से यह नंबर बच्चे के रिकॉर्ड में जोड़ने को कहें।', 'ne': 'विद्यालय कार्यालयलाई यो नम्बर बच्चाको विवरणमा थप्न भन्नुहोस्।'});
  String get retry => _t({'en': 'Try again', 'bn': 'আবার চেষ্টা করুন', 'hi': 'फिर से कोशिश करें', 'ne': 'फेरि प्रयास गर्नुहोस्'});
  String get loadFailed => _t({'en': 'Could not load. Check your internet.', 'bn': 'লোড হয়নি। ইন্টারনেট দেখুন।', 'hi': 'लोड नहीं हुआ। इंटरनेट जाँचें।', 'ne': 'लोड भएन। इन्टरनेट जाँच्नुहोस्।'});
  String get resendCode => _t({'en': 'Send a new code', 'bn': 'নতুন কোড পাঠান', 'hi': 'नया कोड भेजें', 'ne': 'नयाँ कोड पठाउनुहोस्'});

  // ---- Teachers
  String get classesTab => _t({'en': 'Classes', 'bn': 'ক্লাস', 'hi': 'कक्षाएँ', 'ne': 'कक्षाहरू'});
  String get marksTab => _t({'en': 'Marks', 'bn': 'নম্বর', 'hi': 'अंक', 'ne': 'अङ्क'});
  String get noClasses => _t({'en': 'You have no classes yet', 'bn': 'আপনার এখনও কোনো ক্লাস নেই', 'hi': 'अभी आपकी कोई कक्षा नहीं है', 'ne': 'तपाईंको अझै कुनै कक्षा छैन'});
  String get noClassesHelp => _t({'en': 'Ask the school office to assign your classes.', 'bn': 'স্কুল অফিসকে আপনার ক্লাস যোগ করতে বলুন।', 'hi': 'स्कूल ऑफ़िस से अपनी कक्षाएँ जोड़ने को कहें।', 'ne': 'विद्यालय कार्यालयलाई तपाईंको कक्षा थप्न भन्नुहोस्।'});
  String get markRegister => _t({'en': 'Mark attendance', 'bn': 'হাজিরা নিন', 'hi': 'हाज़िरी लगाएँ', 'ne': 'हाजिरी लिनुहोस्'});
  String get finishRegister => _t({'en': 'Finish attendance', 'bn': 'হাজিরা শেষ করুন', 'hi': 'हाज़िरी पूरी करें', 'ne': 'हाजिरी पूरा गर्नुहोस्'});
  String get attendanceDone => _t({'en': 'Attendance sent', 'bn': 'হাজিরা পাঠানো হয়েছে', 'hi': 'हाज़िरी भेज दी गई', 'ne': 'हाजिरी पठाइयो'});
  String get waitingToSend => _t({'en': 'Saved on this phone. It will send when you have a signal.', 'bn': 'এই ফোনে রাখা আছে। নেটওয়ার্ক পেলে পাঠানো হবে।', 'hi': 'इस फ़ोन में सहेजा है। नेटवर्क मिलते ही भेजा जाएगा।', 'ne': 'यो फोनमा राखिएको छ। नेटवर्क आएपछि पठाइनेछ।'});
  String get needsCheck => _t({'en': 'Not sent. Open it to check.', 'bn': 'পাঠানো যায়নি। খুলে দেখুন।', 'hi': 'नहीं भेजा गया। खोलकर देखें।', 'ne': 'पठाइएन। खोलेर हेर्नुहोस्।'});
  String get offlineBanner => _t({'en': 'No signal. Showing what is saved on this phone.', 'bn': 'নেটওয়ার্ক নেই। ফোনে রাখা তথ্য দেখানো হচ্ছে।', 'hi': 'नेटवर्क नहीं है। फ़ोन में सहेजी जानकारी दिख रही है।', 'ne': 'नेटवर्क छैन। फोनमा राखिएको विवरण देखाइँदैछ।'});
  String get tapAbsent => _t({'en': 'Everyone starts as present. Tap a student who is absent.', 'bn': 'সবাই উপস্থিত ধরা আছে। অনুপস্থিত হলে নামে চাপ দিন।', 'hi': 'सब उपस्थित माने गए हैं। जो अनुपस्थित है उस पर टैप करें।', 'ne': 'सबै उपस्थित मानिएका छन्। अनुपस्थितलाई थिच्नुहोस्।'});
  String get otherStatus => _t({'en': 'Other status', 'bn': 'অন্য অবস্থা', 'hi': 'दूसरी स्थिति', 'ne': 'अन्य स्थिति'});
  String get excused => _t({'en': 'Excused', 'bn': 'অনুমতিসহ অনুপস্থিত', 'hi': 'अनुमति से अनुपस्थित', 'ne': 'अनुमतिसहित अनुपस्थित'});
  String get sendAttendance => _t({'en': 'Send attendance', 'bn': 'হাজিরা পাঠান', 'hi': 'हाज़िरी भेजें', 'ne': 'हाजिरी पठाउनुहोस्'});
  String get nothingChanged => _t({'en': 'Already sent', 'bn': 'আগেই পাঠানো হয়েছে', 'hi': 'पहले ही भेजा जा चुका', 'ne': 'पहिले नै पठाइएको'});
  String get nobodyAbsent => _t({'en': 'Nobody is absent.', 'bn': 'কেউ অনুপস্থিত নেই।', 'hi': 'कोई अनुपस्थित नहीं है।', 'ne': 'कोही अनुपस्थित छैन।'});
  String get parentsSee => _t({'en': 'Parents see this as soon as you send it.', 'bn': 'পাঠালেই অভিভাবকরা দেখতে পাবেন।', 'hi': 'भेजते ही माता-पिता इसे देख सकेंगे।', 'ne': 'पठाउनेबित्तिकै अभिभावकले देख्नुहुन्छ।'});
  String get cancel => _t({'en': 'Cancel', 'bn': 'বাতিল', 'hi': 'रद्द करें', 'ne': 'रद्द गर्नुहोस्'});
  String get changedTitle => _t({'en': 'Someone else changed this attendance', 'bn': 'অন্য কেউ এই হাজিরা বদলেছেন', 'hi': 'किसी और ने यह हाज़िरी बदली है', 'ne': 'अरू कसैले यो हाजिरी बदल्नुभयो'});
  String get changedHelp => _t({'en': 'Using theirs drops your changes. Sending yours replaces theirs.', 'bn': 'তাঁদেরটা রাখলে আপনার বদল মুছে যাবে। আপনারটা পাঠালে তাঁদেরটা বদলে যাবে।', 'hi': 'उनकी रखने पर आपके बदलाव हट जाएँगे। अपनी भेजने पर उनकी बदल जाएगी।', 'ne': 'उहाँको राखे तपाईंको परिवर्तन हट्छ। तपाईंको पठाए उहाँको बदलिन्छ।'});
  String get useTheirs => _t({'en': 'Use theirs', 'bn': 'তাঁদেরটা রাখুন', 'hi': 'उनकी रखें', 'ne': 'उहाँको राख्नुहोस्'});
  String get sendMine => _t({'en': 'Send mine', 'bn': 'আমারটা পাঠান', 'hi': 'मेरी भेजें', 'ne': 'मेरो पठाउनुहोस्'});
  String get discardMine => _t({'en': 'Remove from this phone', 'bn': 'ফোন থেকে মুছুন', 'hi': 'फ़ोन से हटाएँ', 'ne': 'फोनबाट हटाउनुहोस्'});
  String get lockedNote => _t({'en': 'Too old to change here. Ask the office.', 'bn': 'এখানে আর বদলানো যাবে না। অফিসকে বলুন।', 'hi': 'यहाँ नहीं बदल सकते। ऑफ़िस से कहें।', 'ne': 'यहाँ बदल्न मिल्दैन। कार्यालयलाई भन्नुहोस्।'});
  String get noStudents => _t({'en': 'No students in this class yet.', 'bn': 'এই ক্লাসে এখনও কোনো ছাত্রছাত্রী নেই।', 'hi': 'इस कक्षा में अभी कोई छात्र नहीं है।', 'ne': 'यो कक्षामा अझै विद्यार्थी छैनन्।'});
  String get noPapers => _t({'en': 'No exam is open for marks', 'bn': 'এখন কোনো পরীক্ষার নম্বর দেওয়ার নেই', 'hi': 'अभी किसी परीक्षा के अंक नहीं भरने हैं', 'ne': 'अहिले अङ्क हाल्न कुनै परीक्षा खुला छैन'});
  String get noPapersHelp => _t({'en': 'Your papers appear here when the school opens an exam for marks.', 'bn': 'স্কুল নম্বর দেওয়া শুরু করলে আপনার পেপার এখানে দেখা যাবে।', 'hi': 'स्कूल अंक भरना शुरू करेगा तो आपके पेपर यहाँ दिखेंगे।', 'ne': 'विद्यालयले अङ्क हाल्न खोलेपछि तपाईंका पेपर यहाँ देखिन्छन्।'});
  String get allEntered => _t({'en': 'All marks entered', 'bn': 'সব নম্বর দেওয়া হয়েছে', 'hi': 'सभी अंक भरे गए', 'ne': 'सबै अङ्क हालियो'});
  String get theory => _t({'en': 'Theory', 'bn': 'লিখিত', 'hi': 'लिखित', 'ne': 'लिखित'});
  String get practical => _t({'en': 'Practical', 'bn': 'ব্যবহারিক', 'hi': 'प्रायोगिक', 'ne': 'प्रयोगात्मक'});
  String get objective => _t({'en': 'Objective', 'bn': 'নৈর্ব্যক্তিক', 'hi': 'वस्तुनिष्ठ', 'ne': 'वस्तुगत'});
  String get saveMarks => _t({'en': 'Save marks', 'bn': 'নম্বর সেভ করুন', 'hi': 'अंक सहेजें', 'ne': 'अङ्क सेभ गर्नुहोस्'});
  String get marksSaved => _t({'en': 'Marks saved', 'bn': 'নম্বর সেভ হয়েছে', 'hi': 'अंक सहेजे गए', 'ne': 'अङ्क सेभ भयो'});
  String get markMissing => _t({'en': 'Enter a mark or tick absent', 'bn': 'নম্বর দিন বা অনুপস্থিত দিন', 'hi': 'अंक भरें या अनुपस्थित चुनें', 'ne': 'अङ्क हाल्नुहोस् वा अनुपस्थित छान्नुहोस्'});
  String get viewOnly => _t({'en': 'You can look at these marks but not change them.', 'bn': 'এই নম্বর দেখা যাবে, বদলানো যাবে না।', 'hi': 'ये अंक देख सकते हैं, बदल नहीं सकते।', 'ne': 'यी अङ्क हेर्न सकिन्छ, बदल्न सकिँदैन।'});
  String get unsavedTitle => _t({'en': 'Leave without saving?', 'bn': 'সেভ না করে বেরোবেন?', 'hi': 'बिना सहेजे बाहर जाएँ?', 'ne': 'सेभ नगरी बाहिर जाने?'});
  String get unsavedHelp => _t({'en': 'What you typed will be lost.', 'bn': 'যা লিখেছেন তা মুছে যাবে।', 'hi': 'आपने जो लिखा वह मिट जाएगा।', 'ne': 'तपाईंले लेखेको हराउनेछ।'});
  String get leave => _t({'en': 'Leave', 'bn': 'বেরোন', 'hi': 'बाहर जाएँ', 'ne': 'बाहिर जानुहोस्'});
  String get stay => _t({'en': 'Keep editing', 'bn': 'লিখতে থাকুন', 'hi': 'लिखते रहें', 'ne': 'लेखिरहनुहोस्'});
  String get writeNotice => _t({'en': 'Write a notice', 'bn': 'নোটিস লিখুন', 'hi': 'सूचना लिखें', 'ne': 'सूचना लेख्नुहोस्'});
  String get noticeFor => _t({'en': 'Which class?', 'bn': 'কোন ক্লাস?', 'hi': 'कौन सी कक्षा?', 'ne': 'कुन कक्षा?'});
  String get noticeTitle => _t({'en': 'Title', 'bn': 'শিরোনাম', 'hi': 'शीर्षक', 'ne': 'शीर्षक'});
  String get noticeBody => _t({'en': 'Message', 'bn': 'বার্তা', 'hi': 'संदेश', 'ne': 'सन्देश'});
  String get send => _t({'en': 'Send', 'bn': 'পাঠান', 'hi': 'भेजें', 'ne': 'पठाउनुहोस्'});
  String get noticeSent => _t({'en': 'Notice sent', 'bn': 'নোটিস পাঠানো হয়েছে', 'hi': 'सूचना भेजी गई', 'ne': 'सूचना पठाइयो'});
  String get removeNotice => _t({'en': 'Take down this notice', 'bn': 'এই নোটিস সরান', 'hi': 'यह सूचना हटाएँ', 'ne': 'यो सूचना हटाउनुहोस्'});
  String get removeHelp => _t({'en': 'Parents and students will no longer see it.', 'bn': 'অভিভাবক ও ছাত্রছাত্রীরা আর দেখতে পাবে না।', 'hi': 'माता-पिता और छात्र इसे नहीं देख पाएँगे।', 'ne': 'अभिभावक र विद्यार्थीले अब देख्ने छैनन्।'});
  String get parentView => _t({'en': 'Switch to my children', 'bn': 'আমার সন্তানদের দেখুন', 'hi': 'मेरे बच्चों पर जाएँ', 'ne': 'मेरा बच्चाहरू हेर्नुहोस्'});
  String get teacherView => _t({'en': 'Switch to my classes', 'bn': 'আমার ক্লাস দেখুন', 'hi': 'मेरी कक्षाओं पर जाएँ', 'ne': 'मेरा कक्षाहरू हेर्नुहोस्'});
  String get websiteOnly => _t({'en': 'Your account works on the website', 'bn': 'আপনার অ্যাকাউন্ট ওয়েবসাইটে চলে', 'hi': 'आपका खाता वेबसाइट पर चलता है', 'ne': 'तपाईंको खाता वेबसाइटमा चल्छ'});
  String get websiteOnlyHelp => _t({'en': 'This app is for parents and teachers. Office staff and students sign in on the school’s EduNova website.', 'bn': 'এই অ্যাপ অভিভাবক ও শিক্ষকদের জন্য। অফিসের কর্মী ও ছাত্রছাত্রীরা স্কুলের EduNova ওয়েবসাইটে লগইন করুন।', 'hi': 'यह ऐप माता-पिता और शिक्षकों के लिए है। ऑफ़िस स्टाफ़ और छात्र स्कूल की EduNova वेबसाइट पर साइन इन करें।', 'ne': 'यो एप अभिभावक र शिक्षकका लागि हो। कार्यालयका कर्मचारी र विद्यार्थीले विद्यालयको EduNova वेबसाइटमा साइन इन गर्नुहोस्।'});
  String get unsentTitle => _t({'en': 'Attendance has not been sent', 'bn': 'হাজিরা এখনও পাঠানো হয়নি', 'hi': 'हाज़िरी अभी नहीं भेजी गई', 'ne': 'हाजिरी अझै पठाइएको छैन'});
  String get unsentHelp => _t({'en': 'Signing out removes it from this phone. Find a signal and send it first.', 'bn': 'লগআউট করলে ফোন থেকে মুছে যাবে। আগে নেটওয়ার্ক পেয়ে পাঠান।', 'hi': 'साइन आउट करने पर यह फ़ोन से मिट जाएगी। पहले नेटवर्क में आकर भेजें।', 'ne': 'साइन आउट गरे फोनबाट हट्छ। पहिले नेटवर्कमा गएर पठाउनुहोस्।'});
  String studentCount(int n) => _t({'en': n == 1 ? '1 student' : '$n students', 'bn': '$n জন ছাত্রছাত্রী', 'hi': '$n छात्र', 'ne': '$n विद्यार्थी'});
  String presentAbsent(int p, int a) => _t({'en': '$p present, $a absent', 'bn': '$p উপস্থিত, $a অনুপস্থিত', 'hi': '$p उपस्थित, $a अनुपस्थित', 'ne': '$p उपस्थित, $a अनुपस्थित'});
  String holidayToday(String name) => _t({'en': 'Today is a holiday: $name', 'bn': 'আজ ছুটি: $name', 'hi': 'आज छुट्टी है: $name', 'ne': 'आज बिदा: $name'});
  String absentCount(int n) => _t({'en': '$n absent', 'bn': '$n জন অনুপস্থিত', 'hi': '$n अनुपस्थित', 'ne': '$n अनुपस्थित'});
  String sendFor(String c) => _t({'en': 'Send attendance for $c?', 'bn': '$c-এর হাজিরা পাঠাবেন?', 'hi': '$c की हाज़िरी भेजें?', 'ne': '$c को हाजिरी पठाउने?'});
  String marksLeft(int left, int total) => _t({'en': '$left of $total still to enter', 'bn': '$total-এর মধ্যে $left বাকি', 'hi': '$total में से $left बाकी', 'ne': '$total मध्ये $left बाँकी'});
  String atMost(String max) => _t({'en': 'At most $max', 'bn': 'সর্বোচ্চ $max', 'hi': 'अधिकतम $max', 'ne': 'बढीमा $max'});
  String sendNoticeTo(String c) => _t({'en': 'Send this to parents and students of $c?', 'bn': '$c-এর অভিভাবক ও ছাত্রছাত্রীদের পাঠাবেন?', 'hi': '$c के माता-पिता और छात्रों को भेजें?', 'ne': '$c का अभिभावक र विद्यार्थीलाई पठाउने?'});
}
