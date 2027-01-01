import 'package:flutter/widgets.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';
import 'package:intl/number_symbols.dart';
import 'package:intl/number_symbols_data.dart';

/// Dates in the app's languages, all with the digits 0 to 9. Phone numbers,
/// receipts, marks and class names come from the school written that way, and
/// two kinds of digit on one page are hard to read.
Future<void> initLanguages() async {
  await initializeDateFormatting();
  for (final code in ['bn', 'ne']) {
    DateFormat.useNativeDigitsByDefaultFor(code, false);
    numberFormatSymbols[code] = _plainDigits(numberFormatSymbols[code] as NumberSymbols);
  }
}

NumberSymbols _plainDigits(NumberSymbols n) => NumberSymbols(
      NAME: n.NAME,
      DECIMAL_SEP: n.DECIMAL_SEP,
      GROUP_SEP: n.GROUP_SEP,
      PERCENT: n.PERCENT,
      ZERO_DIGIT: '0',
      PLUS_SIGN: n.PLUS_SIGN,
      MINUS_SIGN: n.MINUS_SIGN,
      EXP_SYMBOL: n.EXP_SYMBOL,
      PERMILL: n.PERMILL,
      INFINITY: n.INFINITY,
      NAN: n.NAN,
      DECIMAL_PATTERN: n.DECIMAL_PATTERN,
      SCIENTIFIC_PATTERN: n.SCIENTIFIC_PATTERN,
      PERCENT_PATTERN: n.PERCENT_PATTERN,
      CURRENCY_PATTERN: n.CURRENCY_PATTERN,
      DEF_CURRENCY_CODE: n.DEF_CURRENCY_CODE,
    );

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

  /// "9:30 AM", or as people say it: "সকাল 9:30", "सुबह 9:30", "बिहान 9:30".
  String time(DateTime t) {
    if (code == 'en') return DateFormat.jm('en').format(t);
    final part = switch (t.hour) {
      >= 4 && < 12 => _t({'en': '', 'bn': 'সকাল', 'hi': 'सुबह', 'ne': 'बिहान'}),
      >= 12 && < 16 => _t({'en': '', 'bn': 'দুপুর', 'hi': 'दोपहर', 'ne': 'दिउँसो'}),
      >= 16 && < 18 => _t({'en': '', 'bn': 'বিকেল', 'hi': 'शाम', 'ne': 'दिउँसो'}),
      >= 18 && < 20 => _t({'en': '', 'bn': 'সন্ধ্যা', 'hi': 'शाम', 'ne': 'साँझ'}),
      _ => _t({'en': '', 'bn': 'রাত', 'hi': 'रात', 'ne': 'राति'}),
    };
    return '$part ${DateFormat('h:mm', 'en').format(t)}';
  }

  String get chooseLanguage => _t({'en': 'Choose your language', 'bn': 'আপনার ভাষা বেছে নিন', 'hi': 'अपनी भाषा चुनें', 'ne': 'आफ्नो भाषा छान्नुहोस्'});
  String get continueLabel => _t({'en': 'Continue', 'bn': 'এগিয়ে যান', 'hi': 'आगे बढ़ें', 'ne': 'अगाडि बढ्नुहोस्'});
  String get changeLater => _t({'en': 'You can change this later in More.', 'bn': 'পরে "আরও" থেকে বদলাতে পারবেন।', 'hi': 'इसे बाद में "और" में बदल सकते हैं।', 'ne': 'यसलाई पछि "थप" मा बदल्न सकिन्छ।'});

  String get signInTitle => _t({'en': 'Sign in with your phone', 'bn': 'ফোন নম্বর দিয়ে লগইন করুন', 'hi': 'फ़ोन नंबर से साइन इन करें', 'ne': 'फोन नम्बरबाट साइन इन गर्नुहोस्'});
  String get signInHelp => _t({'en': 'Use the number you gave the school. We’ll send a code on WhatsApp. No password needed.', 'bn': 'স্কুলে যে নম্বর দিয়েছেন সেটি দিন। হোয়াটসঅ্যাপে কোড পাঠাব। পাসওয়ার্ড লাগবে না।', 'hi': 'वही नंबर डालें जो स्कूल में दिया है। हम व्हाट्सऐप पर कोड भेजेंगे। पासवर्ड की ज़रूरत नहीं।', 'ne': 'विद्यालयलाई दिएको नम्बर हाल्नुहोस्। ह्वाट्सएपमा कोड पठाउनेछौं। पासवर्ड चाहिँदैन।'});
  String get phoneLabel => _t({'en': 'Phone number', 'bn': 'ফোন নম্বর', 'hi': 'फ़ोन नंबर', 'ne': 'फोन नम्बर'});
  String get sendCode => _t({'en': 'Send code on WhatsApp', 'bn': 'হোয়াটসঅ্যাপে কোড পাঠান', 'hi': 'व्हाट्सऐप पर कोड भेजें', 'ne': 'ह्वाट्सएपमा कोड पठाउनुहोस्'});
  String get enterCode => _t({'en': 'Enter the 6-digit code', 'bn': '6 সংখ্যার কোডটি লিখুন', 'hi': '6 अंकों का कोड डालें', 'ne': '6 अङ्कको कोड लेख्नुहोस्'});
  String codeSentTo(String phone) => _t({'en': 'Sent on WhatsApp to $phone', 'bn': '$phone নম্বরে হোয়াটসঅ্যাপে পাঠানো হয়েছে', 'hi': '$phone पर व्हाट्सऐप से भेजा गया', 'ne': '$phone मा ह्वाट्सएपबाट पठाइयो'});
  String get verify => _t({'en': 'Sign in', 'bn': 'লগইন করুন', 'hi': 'साइन इन करें', 'ne': 'साइन इन गर्नुहोस्'});
  String get wrongNumber => _t({'en': 'Change number', 'bn': 'নম্বর বদলান', 'hi': 'नंबर बदलें', 'ne': 'नम्बर बदल्नुहोस्'});
  String get phoneInvalid => _t({'en': 'Enter a 10-digit mobile number.', 'bn': '10 সংখ্যার মোবাইল নম্বর দিন।', 'hi': '10 अंकों का मोबाइल नंबर डालें।', 'ne': '10 अङ्कको मोबाइल नम्बर हाल्नुहोस्।'});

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
  String wasDueOn(String amount, String date) => _t({'en': '$amount was due on $date', 'bn': '$amount, $date-এর মধ্যে দেওয়ার কথা ছিল', 'hi': '$amount, $date तक देना था', 'ne': '$amount, $date सम्म तिर्नुपर्ने थियो'});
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
  String get payAtOfficeHelp => _t({'en': 'Your receipt appears here as soon as the office records it.', 'bn': 'অফিস জমা নিলেই রসিদ এখানে দেখা যাবে।', 'hi': 'ऑफ़िस में दर्ज होते ही रसीद यहाँ दिखेगी।', 'ne': 'कार्यालयले दर्ता गर्नेबित्तिकै रसिद यहाँ देखिन्छ।'});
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
  String get removeHelp => _t({'en': 'The people it was sent to will no longer see it.', 'bn': 'যাঁদের পাঠানো হয়েছিল তাঁরা আর দেখতে পাবেন না।', 'hi': 'जिन्हें भेजी गई थी वे इसे अब नहीं देख पाएँगे।', 'ne': 'जसलाई पठाइएको थियो उहाँहरूले अब देख्नुहुने छैन।'});
  String get parentView => _t({'en': 'Switch to my children', 'bn': 'আমার সন্তানদের দেখুন', 'hi': 'मेरे बच्चों पर जाएँ', 'ne': 'मेरा बच्चाहरू हेर्नुहोस्'});
  String get teacherView => _t({'en': 'Switch to my classes', 'bn': 'আমার ক্লাস দেখুন', 'hi': 'मेरी कक्षाओं पर जाएँ', 'ne': 'मेरा कक्षाहरू हेर्नुहोस्'});
  String get websiteOnly => _t({'en': 'Your account works on the website', 'bn': 'আপনার অ্যাকাউন্ট ওয়েবসাইটে চলে', 'hi': 'आपका खाता वेबसाइट पर चलता है', 'ne': 'तपाईंको खाता वेबसाइटमा चल्छ'});
  String get websiteOnlyHelp => _t({'en': 'This app is for parents, teachers and the principal. Office staff and students sign in on the school’s EduNova website.', 'bn': 'এই অ্যাপ অভিভাবক, শিক্ষক ও প্রধান শিক্ষকের জন্য। অফিসের কর্মী ও ছাত্রছাত্রীরা স্কুলের EduNova ওয়েবসাইটে লগইন করুন।', 'hi': 'यह ऐप माता-पिता, शिक्षकों और प्रिंसिपल के लिए है। ऑफ़िस स्टाफ़ और छात्र स्कूल की EduNova वेबसाइट पर साइन इन करें।', 'ne': 'यो एप अभिभावक, शिक्षक र प्रधानाध्यापकका लागि हो। कार्यालयका कर्मचारी र विद्यार्थीले विद्यालयको EduNova वेबसाइटमा साइन इन गर्नुहोस्।'});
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

  // ---- Homework, timetable, results, online payment, leave
  String get homework => _t({'en': 'Homework', 'bn': 'হোমওয়ার্ক', 'hi': 'होमवर्क', 'ne': 'गृहकार्य'});
  String get timetable => _t({'en': 'Timetable', 'bn': 'রুটিন', 'hi': 'समय सारणी', 'ne': 'समय तालिका'});
  String get results => _t({'en': 'Results', 'bn': 'ফলাফল', 'hi': 'परीक्षा परिणाम', 'ne': 'नतिजा'});
  String get homeworkToDo => _t({'en': 'Homework to do', 'bn': 'করার হোমওয়ার্ক', 'hi': 'करने का होमवर्क', 'ne': 'गर्नुपर्ने गृहकार्य'});
  String get homeworkEarlier => _t({'en': 'Earlier', 'bn': 'আগের', 'hi': 'पहले का', 'ne': 'पहिलेको'});
  String get noHomework => _t({'en': 'No homework right now.', 'bn': 'এখন কোনো হোমওয়ার্ক নেই।', 'hi': 'अभी कोई होमवर्क नहीं है।', 'ne': 'अहिले कुनै गृहकार्य छैन।'});
  String get markSeen => _t({'en': 'We have seen this', 'bn': 'আমরা দেখেছি', 'hi': 'हमने देख लिया', 'ne': 'हामीले हेर्यौँ'});
  String get seen => _t({'en': 'Seen', 'bn': 'দেখা হয়েছে', 'hi': 'देख लिया', 'ne': 'हेरियो'});
  String get dueToday => _t({'en': 'Due today', 'bn': 'আজ জমা', 'hi': 'आज जमा करना है', 'ne': 'आज बुझाउने'});
  String get dueTomorrow => _t({'en': 'Due tomorrow', 'bn': 'কাল জমা', 'hi': 'कल जमा करना है', 'ne': 'भोलि बुझाउने'});
  String get fileFailed => _t({'en': 'The file could not be opened. Try again.', 'bn': 'ফাইল খোলা যায়নি। আবার চেষ্টা করুন।', 'hi': 'फ़ाइल नहीं खुली। फिर से कोशिश करें।', 'ne': 'फाइल खुलेन। फेरि प्रयास गर्नुहोस्।'});
  String get noLessons => _t({'en': 'No periods on this day.', 'bn': 'এই দিনে কোনো পিরিয়ড নেই।', 'hi': 'इस दिन कोई पीरियड नहीं है।', 'ne': 'यो दिन कुनै पिरियड छैन।'});
  String get noTimetable => _t({'en': 'The timetable is not ready yet. The school office fills it in.', 'bn': 'রুটিন এখনও তৈরি হয়নি। স্কুল অফিস এটি পূরণ করে।', 'hi': 'समय सारणी अभी तैयार नहीं है। स्कूल ऑफ़िस इसे भरता है।', 'ne': 'समय तालिका अझै तयार छैन। विद्यालय कार्यालयले यो भर्छ।'});
  String get todaysPeriods => _t({'en': 'Your periods today', 'bn': 'আজ আপনার পিরিয়ড', 'hi': 'आज आपके पीरियड', 'ne': 'आज तपाईंका पिरियड'});
  String get coverForYou => _t({'en': 'Cover for you to take', 'bn': 'আপনাকে যে বদলি ক্লাস নিতে হবে', 'hi': 'दूसरे शिक्षक की जगह आपकी कक्षाएँ', 'ne': 'तपाईंले लिनुपर्ने सट्टा कक्षा'});
  String get noResultsYet => _t({'en': 'No results yet. They appear here when the school publishes them.', 'bn': 'এখনও ফল নেই। স্কুল প্রকাশ করলে এখানে দেখা যাবে।', 'hi': 'अभी कोई परिणाम नहीं। स्कूल जारी करेगा तो यहाँ दिखेगा।', 'ne': 'अहिलेसम्म नतिजा छैन। विद्यालयले प्रकाशित गरेपछि यहाँ देखिन्छ।'});
  String get passed => _t({'en': 'Passed', 'bn': 'উত্তীর্ণ', 'hi': 'उत्तीर्ण', 'ne': 'उत्तीर्ण'});
  String get notPassed => _t({'en': 'Did not pass', 'bn': 'উত্তীর্ণ হয়নি', 'hi': 'उत्तीर्ण नहीं', 'ne': 'उत्तीर्ण भएन'});
  String get compartment => _t({'en': 'Compartment', 'bn': 'কম্পার্টমেন্ট', 'hi': 'कंपार्टमेंट', 'ne': 'पूरक परीक्षा'});
  String get belowPass => _t({'en': 'Below pass marks', 'bn': 'পাস নম্বরের কম', 'hi': 'पास अंक से कम', 'ne': 'उत्तीर्णाङ्कभन्दा कम'});
  String get callFailed => _t({'en': 'This phone could not start the call.', 'bn': 'এই ফোন থেকে কল করা গেল না।', 'hi': 'इस फ़ोन से कॉल नहीं लगी।', 'ne': 'यो फोनबाट कल गर्न सकिएन।'});
  String get testMode => _t({'en': 'Test mode: no real money is taken.', 'bn': 'পরীক্ষামূলক: আসল টাকা কাটা হবে না।', 'hi': 'टेस्ट मोड: असली पैसा नहीं कटेगा।', 'ne': 'परीक्षण मोड: वास्तविक पैसा काटिँदैन।'});
  String get chooseFee => _t({'en': 'Choose a fee to pay', 'bn': 'কোন ফি দেবেন বেছে নিন', 'hi': 'कौन सी फ़ीस भरनी है चुनें', 'ne': 'तिर्ने शुल्क छान्नुहोस्'});
  String get payingNow => _t({'en': 'Waiting for the payment', 'bn': 'পেমেন্টের অপেক্ষা', 'hi': 'भुगतान का इंतज़ार', 'ne': 'भुक्तानीको प्रतीक्षा'});
  String get bankWait => _t({'en': 'Waiting for the bank to confirm. You can leave this page. The receipt shows here once it does.', 'bn': 'ব্যাংকের নিশ্চয়তার অপেক্ষা। আপনি এই পাতা ছেড়ে যেতে পারেন। নিশ্চিত হলে রসিদ এখানে দেখা যাবে।', 'hi': 'बैंक की पुष्टि का इंतज़ार है। आप यह पेज छोड़ सकते हैं। पुष्टि होते ही रसीद यहाँ दिखेगी।', 'ne': 'बैंकको पुष्टिको प्रतीक्षा हुँदैछ। तपाईं यो पृष्ठ छोड्न सक्नुहुन्छ। पुष्टि भएपछि रसिद यहाँ देखिन्छ।'});
  String get notFinished => _t({'en': 'The payment was not finished.', 'bn': 'পেমেন্ট শেষ হয়নি।', 'hi': 'भुगतान पूरा नहीं हुआ।', 'ne': 'भुक्तानी पूरा भएन।'});
  String get moneyLeft => _t({'en': 'If money left your account, check again in a few minutes.', 'bn': 'টাকা কেটে থাকলে কয়েক মিনিট পরে আবার দেখুন।', 'hi': 'अगर पैसा कट गया है तो कुछ मिनट बाद फिर जाँचें।', 'ne': 'पैसा काटिएको छ भने केही मिनेटपछि फेरि जाँच्नुहोस्।'});
  String get checkAgain => _t({'en': 'Check again', 'bn': 'আবার দেখুন', 'hi': 'फिर जाँचें', 'ne': 'फेरि जाँच्नुहोस्'});
  String get windowFailed => _t({'en': 'The payment window could not open. Check your internet and try again.', 'bn': 'পেমেন্টের পাতা খোলেনি। ইন্টারনেট দেখে আবার চেষ্টা করুন।', 'hi': 'भुगतान की विंडो नहीं खुली। इंटरनेट जाँचकर फिर कोशिश करें।', 'ne': 'भुक्तानी विन्डो खुलेन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।'});
  String get cash => _t({'en': 'Cash', 'bn': 'নগদ', 'hi': 'नकद', 'ne': 'नगद'});
  String get card => _t({'en': 'Card', 'bn': 'কার্ড', 'hi': 'कार्ड', 'ne': 'कार्ड'});
  String get cheque => _t({'en': 'Cheque', 'bn': 'চেক', 'hi': 'चेक', 'ne': 'चेक'});
  String get bankTransfer => _t({'en': 'Bank transfer', 'bn': 'ব্যাংক ট্রান্সফার', 'hi': 'बैंक ट्रांसफ़र', 'ne': 'बैंक ट्रान्सफर'});
  String get online => _t({'en': 'Online', 'bn': 'অনলাইন', 'hi': 'ऑनलाइन', 'ne': 'अनलाइन'});
  String get setHomework => _t({'en': 'Set homework', 'bn': 'হোমওয়ার্ক দিন', 'hi': 'होमवर्क दें', 'ne': 'गृहकार्य दिनुहोस्'});
  String get editHomework => _t({'en': 'Change homework', 'bn': 'হোমওয়ার্ক বদলান', 'hi': 'होमवर्क बदलें', 'ne': 'गृहकार्य परिवर्तन गर्नुहोस्'});
  String get whatToDo => _t({'en': 'What to do', 'bn': 'কী করতে হবে', 'hi': 'क्या करना है', 'ne': 'के गर्ने'});
  String get details => _t({'en': 'Details (if needed)', 'bn': 'বিস্তারিত (দরকার হলে)', 'hi': 'विवरण (ज़रूरत हो तो)', 'ne': 'विवरण (आवश्यक भए)'});
  String get dueDate => _t({'en': 'Due date', 'bn': 'জমার তারিখ', 'hi': 'जमा करने की तारीख', 'ne': 'बुझाउने मिति'});
  String get addPhoto => _t({'en': 'Add a photo', 'bn': 'ছবি যোগ করুন', 'hi': 'फ़ोटो जोड़ें', 'ne': 'फोटो थप्नुहोस्'});
  String get takePhoto => _t({'en': 'Take a photo', 'bn': 'ছবি তুলুন', 'hi': 'फ़ोटो खींचें', 'ne': 'फोटो खिच्नुहोस्'});
  String get pickPhoto => _t({'en': 'Choose from this phone', 'bn': 'ফোন থেকে বেছে নিন', 'hi': 'फ़ोन से चुनें', 'ne': 'फोनबाट छान्नुहोस्'});
  String get photo => _t({'en': 'Photo', 'bn': 'ছবি', 'hi': 'फ़ोटो', 'ne': 'फोटो'});
  String get removePhoto => _t({'en': 'Remove photo', 'bn': 'ছবি সরান', 'hi': 'फ़ोटो हटाएँ', 'ne': 'फोटो हटाउनुहोस्'});
  String get photoFailed => _t({'en': 'The photo could not be used. Try another one.', 'bn': 'ছবিটি নেওয়া গেল না। অন্য একটি দিন।', 'hi': 'यह फ़ोटो नहीं ली जा सकी। दूसरी चुनें।', 'ne': 'यो फोटो लिन सकिएन। अर्को छान्नुहोस्।'});
  String get photoNotSent => _t({'en': 'The homework is sent, but a photo is not. Press the button to try the photo again.', 'bn': 'হোমওয়ার্ক পাঠানো হয়েছে, কিন্তু ছবি যায়নি। ছবি আবার পাঠাতে বোতাম টিপুন।', 'hi': 'होमवर्क भेज दिया गया, पर फ़ोटो नहीं गई। फ़ोटो फिर भेजने के लिए बटन दबाएँ।', 'ne': 'गृहकार्य पठाइयो, तर फोटो गएन। फोटो फेरि पठाउन बटन थिच्नुहोस्।'});
  String get sendToFamilies => _t({'en': 'Send to families', 'bn': 'অভিভাবকদের পাঠান', 'hi': 'परिवारों को भेजें', 'ne': 'परिवारलाई पठाउनुहोस्'});
  String get saveChanges => _t({'en': 'Save changes', 'bn': 'বদল সেভ করুন', 'hi': 'बदलाव सहेजें', 'ne': 'परिवर्तन सेभ गर्नुहोस्'});
  String get homeworkSent => _t({'en': 'Homework sent', 'bn': 'হোমওয়ার্ক পাঠানো হয়েছে', 'hi': 'होमवर्क भेजा गया', 'ne': 'गृहकार्य पठाइयो'});
  String get changesSaved => _t({'en': 'Changes saved', 'bn': 'বদল সেভ হয়েছে', 'hi': 'बदलाव सहेजे गए', 'ne': 'परिवर्तन सेभ भयो'});
  String get takeDown => _t({'en': 'Take down', 'bn': 'সরান', 'hi': 'हटाएँ', 'ne': 'हटाउनुहोस्'});
  String get takeDownHomework => _t({'en': 'Take down this homework?', 'bn': 'এই হোমওয়ার্ক সরাবেন?', 'hi': 'यह होमवर्क हटाएँ?', 'ne': 'यो गृहकार्य हटाउने?'});
  String get familiesLoseIt => _t({'en': 'Families will no longer see it.', 'bn': 'অভিভাবকরা আর এটি দেখতে পাবেন না।', 'hi': 'परिवार इसे नहीं देख पाएँगे।', 'ne': 'परिवारले अब यो देख्ने छैनन्।'});
  String get noSubjects => _t({'en': 'You have no subjects to set homework for. Ask the school office to add them.', 'bn': 'হোমওয়ার্ক দেওয়ার মতো কোনো বিষয় আপনার নামে নেই। স্কুল অফিসকে যোগ করতে বলুন।', 'hi': 'आपके नाम कोई विषय नहीं है जिसका होमवर्क दे सकें। स्कूल ऑफ़िस से जोड़ने को कहें।', 'ne': 'गृहकार्य दिन मिल्ने विषय तपाईंको नाममा छैन। विद्यालय कार्यालयलाई थप्न भन्नुहोस्।'});
  String get change => _t({'en': 'Change', 'bn': 'বদলান', 'hi': 'बदलें', 'ne': 'परिवर्तन'});
  String get myLeave => _t({'en': 'My leave', 'bn': 'আমার ছুটি', 'hi': 'मेरी छुट्टी', 'ne': 'मेरो बिदा'});
  String get askLeave => _t({'en': 'Ask for leave', 'bn': 'ছুটি চান', 'hi': 'छुट्टी माँगें', 'ne': 'बिदा माग्नुहोस्'});
  String get firstDay => _t({'en': 'First day', 'bn': 'প্রথম দিন', 'hi': 'पहला दिन', 'ne': 'पहिलो दिन'});
  String get lastDay => _t({'en': 'Last day', 'bn': 'শেষ দিন', 'hi': 'आखिरी दिन', 'ne': 'अन्तिम दिन'});
  String get reason => _t({'en': 'Reason', 'bn': 'কারণ', 'hi': 'कारण', 'ne': 'कारण'});
  String get sendRequest => _t({'en': 'Send request', 'bn': 'আবেদন পাঠান', 'hi': 'अनुरोध भेजें', 'ne': 'अनुरोध पठाउनुहोस्'});
  String get leaveSent => _t({'en': 'Request sent to the office', 'bn': 'আবেদন অফিসে পাঠানো হয়েছে', 'hi': 'अनुरोध ऑफ़िस को भेजा गया', 'ne': 'अनुरोध कार्यालयमा पठाइयो'});
  String get noLeave => _t({'en': 'You have not asked for leave this year.', 'bn': 'এ বছর আপনি ছুটি চাননি।', 'hi': 'आपने इस साल छुट्टी नहीं माँगी।', 'ne': 'तपाईंले यो वर्ष बिदा माग्नुभएको छैन।'});
  String get leaveNotLinked => _t({'en': 'Your sign-in is not linked to a staff record yet. Ask the school office.', 'bn': 'আপনার লগইন এখনও কর্মীর তথ্যের সঙ্গে যুক্ত নয়। স্কুল অফিসকে বলুন।', 'hi': 'आपका लॉगिन अभी स्टाफ़ रिकॉर्ड से नहीं जुड़ा है। स्कूल ऑफ़िस से कहें।', 'ne': 'तपाईंको लगइन अझै कर्मचारी विवरणसँग जोडिएको छैन। विद्यालय कार्यालयलाई भन्नुहोस्।'});
  String get leaveWaiting => _t({'en': 'Waiting', 'bn': 'অপেক্ষায়', 'hi': 'इंतज़ार में', 'ne': 'प्रतीक्षामा'});
  String get leaveApproved => _t({'en': 'Approved', 'bn': 'অনুমোদিত', 'hi': 'मंज़ूर', 'ne': 'स्वीकृत'});
  String get leaveRejected => _t({'en': 'Not approved', 'bn': 'অনুমোদিত নয়', 'hi': 'मंज़ूर नहीं', 'ne': 'स्वीकृत भएन'});
  String get leaveCancelled => _t({'en': 'Cancelled', 'bn': 'বাতিল করা হয়েছে', 'hi': 'रद्द की गई', 'ne': 'रद्द गरियो'});
  String get cancelLeave => _t({'en': 'Cancel this leave', 'bn': 'এই ছুটি বাতিল করুন', 'hi': 'यह छुट्टी रद्द करें', 'ne': 'यो बिदा रद्द गर्नुहोस्'});
  String get keepLeave => _t({'en': 'Keep it', 'bn': 'রাখুন', 'hi': 'रहने दें', 'ne': 'राख्नुहोस्'});
  String get open => _t({'en': 'Open', 'bn': 'খুলুন', 'hi': 'खोलें', 'ne': 'खोल्नुहोस्'});
  String dueBy(String date) => _t({'en': 'Due $date', 'bn': '$date-এর মধ্যে জমা', 'hi': '$date तक जमा करना है', 'ne': '$date सम्म बुझाउने'});
  String wasDue(String date) => _t({'en': 'Was due $date', 'bn': '$date-এ জমা দেওয়ার কথা ছিল', 'hi': '$date को जमा करना था', 'ne': '$date मा बुझाउनुपर्ने थियो'});
  String withFine(String amount) => _t({'en': 'Includes $amount late fine', 'bn': '$amount বিলম্ব জরিমানা সহ', 'hi': '$amount विलंब शुल्क सहित', 'ne': '$amount विलम्ब शुल्क सहित'});
  String setBy(String name) => _t({'en': 'Set by $name', 'bn': 'দিয়েছেন $name', 'hi': '$name ने दिया', 'ne': '$name ले दिनुभयो'});
  String homeworkCount(int n) => _t({'en': '$n pieces of homework', 'bn': '$nটি হোমওয়ার্ক', 'hi': '$n होमवर्क', 'ne': '$n वटा गृहकार्य'});
  String seenBy(int seen, int all) => _t({'en': 'Seen by $seen of $all families', 'bn': '$all-এর মধ্যে $seen পরিবার দেখেছে', 'hi': '$all में से $seen परिवारों ने देखा', 'ne': '$all मध्ये $seen परिवारले हेरे'});
  String coverFor(String name) => _t({'en': 'Cover for $name', 'bn': '$name-এর বদলে', 'hi': '$name की जगह', 'ne': '$name को सट्टा'});
  String marksOf(String got, String max) => _t({'en': '$got of $max', 'bn': '$max-এ $got', 'hi': '$max में से $got', 'ne': '$max मध्ये $got'});
  String callNumber(String phone) => _t({'en': 'Call $phone', 'bn': '$phone নম্বরে ফোন করুন', 'hi': '$phone पर कॉल करें', 'ne': '$phone मा फोन गर्नुहोस्'});
  String convenience(String amount) => _t({'en': 'A convenience fee of $amount is added for paying online.', 'bn': 'অনলাইনে দিলে $amount সুবিধা ফি যোগ হয়।', 'hi': 'ऑनलाइन भुगतान पर $amount सुविधा शुल्क जुड़ता है।', 'ne': 'अनलाइन तिर्दा $amount सुविधा शुल्क थपिन्छ।'});
  String payAmount(String amount) => _t({'en': 'Pay $amount', 'bn': '$amount দিন', 'hi': '$amount भुगतान करें', 'ne': '$amount तिर्नुहोस्'});
  String paidWith(String amount, String receipt) => _t({'en': '$amount paid. Receipt $receipt.', 'bn': '$amount জমা হয়েছে। রসিদ $receipt।', 'hi': '$amount जमा हो गया। रसीद $receipt।', 'ne': '$amount तिरियो। रसिद $receipt।'});
  String schoolFeesFor(String name) => _t({'en': 'School fees for $name', 'bn': '$name-এর স্কুল ফি', 'hi': '$name की स्कूल फ़ीस', 'ne': '$name को विद्यालय शुल्क'});
  String officeSays(String note) => _t({'en': 'Office: $note', 'bn': 'অফিস: $note', 'hi': 'ऑफ़िस: $note', 'ne': 'कार्यालय: $note'});

  // ---- Signing in with an authenticator app as well
  String get appCodeTitle => _t({'en': 'Enter your app code', 'bn': 'অ্যাপের কোড লিখুন', 'hi': 'ऐप का कोड डालें', 'ne': 'एपको कोड लेख्नुहोस्'});
  String get appCodeHelp => _t({'en': 'Open your authenticator app and enter the 6-digit code for EduNova.', 'bn': 'আপনার অথেনটিকেটর অ্যাপ খুলে EduNova-র 6 সংখ্যার কোডটি লিখুন।', 'hi': 'अपना ऑथेंटिकेटर ऐप खोलें और EduNova का 6 अंकों का कोड डालें।', 'ne': 'आफ्नो अथेन्टिकेटर एप खोलेर EduNova को 6 अङ्कको कोड लेख्नुहोस्।'});
  String get appCodeWrong => _t({'en': 'That code was not accepted. Wait for the next one in the app and try it.', 'bn': 'কোডটি মেলেনি। অ্যাপে পরের কোড এলে সেটি দিন।', 'hi': 'यह कोड नहीं चला। ऐप में अगला कोड आने पर वह डालें।', 'ne': 'यो कोड मिलेन। एपमा अर्को कोड आएपछि त्यो हाल्नुहोस्।'});
  String get useRecovery => _t({'en': 'Use a recovery code', 'bn': 'রিকভারি কোড দিন', 'hi': 'रिकवरी कोड डालें', 'ne': 'रिकभरी कोड प्रयोग गर्नुहोस्'});
  String get useAppCode => _t({'en': 'Use the app code', 'bn': 'অ্যাপের কোড দিন', 'hi': 'ऐप का कोड डालें', 'ne': 'एपको कोड प्रयोग गर्नुहोस्'});
  String get recoveryTitle => _t({'en': 'Enter a recovery code', 'bn': 'রিকভারি কোড লিখুন', 'hi': 'रिकवरी कोड लिखें', 'ne': 'रिकभरी कोड लेख्नुहोस्'});
  String get recoveryHelp => _t({'en': 'Use one of the codes you saved when you turned on two-step sign-in. Each works once.', 'bn': 'দুই ধাপের লগইন চালু করার সময় যে কোডগুলো রেখেছিলেন, তার একটি দিন। প্রতিটি একবারই চলে।', 'hi': 'दो-चरण साइन इन चालू करते समय सहेजे कोड में से एक डालें। हर कोड एक बार चलता है।', 'ne': 'दुई चरणको साइन इन सुरु गर्दा राखेका कोडमध्ये एउटा हाल्नुहोस्। हरेक कोड एक पटक मात्र चल्छ।'});
  String get recoveryWrong => _t({'en': 'That recovery code was not accepted. Each one works only once.', 'bn': 'এই রিকভারি কোড চলেনি। প্রতিটি একবারই চলে।', 'hi': 'यह रिकवरी कोड नहीं चला। हर कोड एक ही बार चलता है।', 'ne': 'यो रिकभरी कोड चलेन। हरेक कोड एक पटक मात्र चल्छ।'});
  String get twoStepFirst => _t({'en': 'First, turn on two-step sign-in', 'bn': 'আগে দুই ধাপের লগইন চালু করুন', 'hi': 'पहले दो-चरण साइन इन चालू करें', 'ne': 'पहिले दुई चरणको साइन इन सुरु गर्नुहोस्'});
  String get twoStepFirstHelp => _t({'en': 'Your account can see every child’s record, so it needs a second code. Sign in on the EduNova website, follow the steps there, then come back and try again.', 'bn': 'আপনার অ্যাকাউন্টে সব ছাত্রছাত্রীর তথ্য দেখা যায়, তাই দ্বিতীয় একটি কোড দরকার। EduNova ওয়েবসাইটে লগইন করে সেখানকার ধাপগুলো শেষ করুন, তারপর এখানে আবার চেষ্টা করুন।', 'hi': 'आपके खाते से हर बच्चे का रिकॉर्ड दिखता है, इसलिए दूसरा कोड ज़रूरी है। EduNova वेबसाइट पर साइन इन करके वहाँ के चरण पूरे करें, फिर यहाँ दोबारा कोशिश करें।', 'ne': 'तपाईंको खाताबाट सबै बच्चाको विवरण देखिन्छ, त्यसैले दोस्रो कोड चाहिन्छ। EduNova वेबसाइटमा साइन इन गरी त्यहाँका चरण पूरा गर्नुहोस्, अनि यहाँ फेरि प्रयास गर्नुहोस्।'});

  // ---- The principal
  String get principalView => _t({'en': 'Switch to the whole school', 'bn': 'পুরো স্কুল দেখুন', 'hi': 'पूरे स्कूल पर जाएँ', 'ne': 'पूरै विद्यालय हेर्नुहोस्'});
  String get allMarked => _t({'en': 'Every class is marked.', 'bn': 'সব ক্লাসের হাজিরা নেওয়া হয়েছে।', 'hi': 'सभी कक्षाओं की हाज़िरी लग गई है।', 'ne': 'सबै कक्षाको हाजिरी लिइयो।'});
  String get markedClasses => _t({'en': 'Marked classes', 'bn': 'হাজিরা নেওয়া ক্লাস', 'hi': 'जिन कक्षाओं की हाज़िरी लगी', 'ne': 'हाजिरी लिइएका कक्षा'});
  String get coverNeeded => _t({'en': 'Classes with nobody to take them', 'bn': 'যে ক্লাস নেওয়ার কেউ নেই', 'hi': 'जिन कक्षाओं के लिए कोई शिक्षक नहीं', 'ne': 'लिने शिक्षक नभएका कक्षा'});
  String get coverOnWebsite => _t({'en': 'Arrange cover on the EduNova website.', 'bn': 'EduNova ওয়েবসাইটে বদলি শিক্ষক ঠিক করুন।', 'hi': 'EduNova वेबसाइट पर दूसरा शिक्षक तय करें।', 'ne': 'EduNova वेबसाइटमा सट्टा शिक्षक मिलाउनुहोस्।'});
  String get stillDue => _t({'en': 'Still due', 'bn': 'এখনও বাকি', 'hi': 'अभी बाकी', 'ne': 'अझै बाँकी'});
  String get overdueStudents => _t({'en': 'Students past the due date', 'bn': 'তারিখ পেরোনো ছাত্রছাত্রী', 'hi': 'तारीख निकल चुके छात्र', 'ne': 'म्याद नाघेका विद्यार्थी'});
  String get leaveTab => _t({'en': 'Leave', 'bn': 'ছুটি', 'hi': 'छुट्टी', 'ne': 'बिदा'});
  String get staffLeave => _t({'en': 'Staff leave', 'bn': 'কর্মীদের ছুটি', 'hi': 'स्टाफ़ की छुट्टी', 'ne': 'कर्मचारीको बिदा'});
  String get noRequests => _t({'en': 'Nobody is waiting for an answer.', 'bn': 'উত্তরের অপেক্ষায় কেউ নেই।', 'hi': 'कोई जवाब के इंतज़ार में नहीं है।', 'ne': 'जवाफको प्रतीक्षामा कोही छैन।'});
  String get answeredBefore => _t({'en': 'Answered', 'bn': 'উত্তর দেওয়া হয়েছে', 'hi': 'जवाब दिए जा चुके', 'ne': 'जवाफ दिइएका'});
  String get approve => _t({'en': 'Approve', 'bn': 'অনুমোদন করুন', 'hi': 'मंज़ूर करें', 'ne': 'स्वीकृत गर्नुहोस्'});
  String get turnDown => _t({'en': 'Turn down', 'bn': 'নামঞ্জুর করুন', 'hi': 'नामंज़ूर करें', 'ne': 'अस्वीकृत गर्नुहोस्'});
  String get turnedDown => _t({'en': 'Turned down. They can see your reason.', 'bn': 'নামঞ্জুর হয়েছে। তাঁরা কারণটি দেখতে পাবেন।', 'hi': 'नामंज़ूर किया गया। वे आपका कारण देख सकते हैं।', 'ne': 'अस्वीकृत गरियो। उहाँले कारण देख्न सक्नुहुन्छ।'});
  String get turnDownHelp => _t({'en': 'Say why. They will see what you write.', 'bn': 'কারণ লিখুন। তাঁরা এটি দেখতে পাবেন।', 'hi': 'कारण बताएँ। वे इसे देखेंगे।', 'ne': 'कारण लेख्नुहोस्। उहाँले यो देख्नुहुनेछ।'});
  String get noticeWho => _t({'en': 'Who is it for?', 'bn': 'কাদের জন্য?', 'hi': 'किसके लिए है?', 'ne': 'कसका लागि हो?'});
  String get everyone => _t({'en': 'Everyone', 'bn': 'সবাই', 'hi': 'सभी', 'ne': 'सबै'});
  String get allParents => _t({'en': 'All parents', 'bn': 'সব অভিভাবক', 'hi': 'सभी माता-पिता', 'ne': 'सबै अभिभावक'});
  String get allTeachers => _t({'en': 'All teachers', 'bn': 'সব শিক্ষক', 'hi': 'सभी शिक्षक', 'ne': 'सबै शिक्षक'});
  String get oneClass => _t({'en': 'One class', 'bn': 'একটি ক্লাস', 'hi': 'एक कक्षा', 'ne': 'एउटा कक्षा'});
  String get sendToEveryone => _t({'en': 'Send this to everyone at the school?', 'bn': 'স্কুলের সবাইকে পাঠাবেন?', 'hi': 'स्कूल में सभी को भेजें?', 'ne': 'विद्यालयका सबैलाई पठाउने?'});
  String get sendToParents => _t({'en': 'Send this to all parents?', 'bn': 'সব অভিভাবককে পাঠাবেন?', 'hi': 'सभी माता-पिता को भेजें?', 'ne': 'सबै अभिभावकलाई पठाउने?'});
  String get sendToTeachers => _t({'en': 'Send this to all teachers?', 'bn': 'সব শিক্ষককে পাঠাবেন?', 'hi': 'सभी शिक्षकों को भेजें?', 'ne': 'सबै शिक्षकलाई पठाउने?'});
  String classesMarked(int done, int all) => _t({'en': '$done of $all classes marked', 'bn': '$allটি ক্লাসের মধ্যে $doneটির হাজিরা নেওয়া হয়েছে', 'hi': '$all में से $done कक्षाओं की हाज़िरी लगी', 'ne': '$all मध्ये $done कक्षाको हाजिरी लिइयो'});
  String partMarked(int done, int all) => _t({'en': '$done of $all students marked', 'bn': '$all জনের মধ্যে $done জনের নেওয়া হয়েছে', 'hi': '$all में से $done छात्रों की लगी', 'ne': '$all मध्ये $done विद्यार्थीको लिइयो'});
  String periodCount(int n) => _t({'en': n == 1 ? '1 period' : '$n periods', 'bn': '$nটি পিরিয়ড', 'hi': '$n पीरियड', 'ne': '$n पिरियड'});
  String awayNames(String names) => _t({'en': 'Away: $names', 'bn': 'আসবেন না: $names', 'hi': 'नहीं आएँगे: $names', 'ne': 'आउनुहुन्न: $names'});

  // ---- Staff attendance
  String get staff => _t({'en': 'Staff', 'bn': 'কর্মী', 'hi': 'स्टाफ़', 'ne': 'कर्मचारी'});
  String get staffAttendance => _t({'en': 'Staff attendance', 'bn': 'কর্মীদের হাজিরা', 'hi': 'स्टाफ़ की हाज़िरी', 'ne': 'कर्मचारीको हाजिरी'});
  String get staffIn => _t({'en': 'At school', 'bn': 'স্কুলে আছেন', 'hi': 'स्कूल में हैं', 'ne': 'विद्यालयमा'});
  String get staffAway => _t({'en': 'Away', 'bn': 'আসেননি', 'hi': 'नहीं आए', 'ne': 'आउनुभएन'});
  String get markStaff => _t({'en': 'Mark staff attendance', 'bn': 'কর্মীদের হাজিরা নিন', 'hi': 'स्टाफ़ की हाज़िरी लगाएँ', 'ne': 'कर्मचारीको हाजिरी लिनुहोस्'});
  String get seeOrChange => _t({'en': 'See or change', 'bn': 'দেখুন বা বদলান', 'hi': 'देखें या बदलें', 'ne': 'हेर्नुहोस् वा बदल्नुहोस्'});
  String get tapAway => _t({'en': 'Everyone starts as present. Tap whoever is not here.', 'bn': 'সবাই উপস্থিত ধরা আছে। যিনি আসেননি তাঁর নামে চাপ দিন।', 'hi': 'सभी उपस्थित माने गए हैं। जो नहीं आए उन पर टैप करें।', 'ne': 'सबै उपस्थित मानिएका छन्। जो आउनुभएन उहाँमा थिच्नुहोस्।'});
  String get saveStaffQuestion => _t({'en': 'Save staff attendance?', 'bn': 'কর্মীদের হাজিরা সেভ করবেন?', 'hi': 'स्टाफ़ की हाज़िरी सहेजें?', 'ne': 'कर्मचारीको हाजिरी सेभ गर्ने?'});
  String get staffSeeTheirs => _t({'en': 'Each person can see their own attendance.', 'bn': 'প্রত্যেকে নিজের হাজিরা দেখতে পাবেন।', 'hi': 'हर व्यक्ति अपनी हाज़िरी देख सकता है।', 'ne': 'हरेकले आफ्नो हाजिरी हेर्न सक्नुहुन्छ।'});
  String get save => _t({'en': 'Save', 'bn': 'সেভ করুন', 'hi': 'सहेजें', 'ne': 'सेभ गर्नुहोस्'});
  String get saved => _t({'en': 'Saved', 'bn': 'সেভ হয়েছে', 'hi': 'सहेजा गया', 'ne': 'सेभ भयो'});
  String get nobodyOnStaff => _t({'en': 'No staff yet. Add them on the EduNova website.', 'bn': 'এখনও কোনো কর্মী নেই। EduNova ওয়েবসাইটে যোগ করুন।', 'hi': 'अभी कोई स्टाफ़ नहीं है। EduNova वेबसाइट पर जोड़ें।', 'ne': 'अझै कर्मचारी छैनन्। EduNova वेबसाइटमा थप्नुहोस्।'});
  String get myAttendance => _t({'en': 'My attendance', 'bn': 'আমার হাজিরা', 'hi': 'मेरी हाज़िरी', 'ne': 'मेरो हाजिरी'});
  String get officeMarks => _t({'en': 'The school office marks this. Speak to them if a day is wrong.', 'bn': 'স্কুল অফিস এটি লেখে। কোনো দিন ভুল থাকলে অফিসকে বলুন।', 'hi': 'यह स्कूल ऑफ़िस लगाता है। कोई दिन गलत हो तो ऑफ़िस से कहें।', 'ne': 'यो विद्यालय कार्यालयले राख्छ। कुनै दिन गलत भए कार्यालयलाई भन्नुहोस्।'});
  String get nothingMarked => _t({'en': 'Nothing marked for you in this month.', 'bn': 'এই মাসে আপনার কোনো হাজিরা লেখা নেই।', 'hi': 'इस महीने आपकी कोई हाज़िरी नहीं लगी है।', 'ne': 'यो महिना तपाईंको हाजिरी राखिएको छैन।'});
  String get monthBefore => _t({'en': 'Month before', 'bn': 'আগের মাস', 'hi': 'पिछला महीना', 'ne': 'अघिल्लो महिना'});
  String get monthAfter => _t({'en': 'Month after', 'bn': 'পরের মাস', 'hi': 'अगला महीना', 'ne': 'अर्को महिना'});
  String daysWorked(String n) => _t({'en': n == '1' ? '1 day worked' : '$n days worked', 'bn': '$n দিন কাজ করেছেন', 'hi': '$n दिन काम किया', 'ne': '$n दिन काम गर्नुभयो'});
  String staffLeft(int n) => _t({'en': '$n still to mark', 'bn': '$n জনের হাজিরা বাকি', 'hi': '$n लोगों की हाज़िरी बाकी', 'ne': '$n जनाको हाजिरी बाँकी'});
  String savedNeedsCover(int n) => _t({'en': n == 1 ? 'Saved. 1 period today has no teacher.' : 'Saved. $n periods today have no teacher.', 'bn': 'সেভ হয়েছে। আজ $nটি পিরিয়ডে শিক্ষক নেই।', 'hi': 'सहेजा गया। आज $n पीरियड में शिक्षक नहीं हैं।', 'ne': 'सेभ भयो। आज $n पिरियडमा शिक्षक हुनुहुन्न।'});
  String arrivedAt(String time) => _t({'en': 'Arrived $time', 'bn': 'এসেছেন $time', 'hi': 'आए $time', 'ne': 'आउनुभएको $time'});
  String leftAt(String time) => _t({'en': 'Left $time', 'bn': 'গেছেন $time', 'hi': 'गए $time', 'ne': 'जानुभएको $time'});
  String collectedToday(int n) => _t({'en': n == 1 ? 'collected today from 1 payment' : 'collected today from $n payments', 'bn': 'আজ জমা হয়েছে, $nটি পেমেন্ট', 'hi': 'आज जमा हुए, $n भुगतान', 'ne': 'आज जम्मा भयो, $n भुक्तानी'});
  String requestsWaiting(int n) => _t({'en': n == 1 ? '1 leave request is waiting' : '$n leave requests are waiting', 'bn': '$nটি ছুটির আবেদন অপেক্ষায়', 'hi': 'छुट्टी के $n अनुरोध इंतज़ार में', 'ne': 'बिदाका $n अनुरोध प्रतीक्षामा'});
  String approveFor(String name) => _t({'en': 'Approve leave for $name?', 'bn': '$name-এর ছুটি অনুমোদন করবেন?', 'hi': '$name की छुट्टी मंज़ूर करें?', 'ne': '$name को बिदा स्वीकृत गर्ने?'});
  String turnDownFor(String name) => _t({'en': 'Turn down leave for $name?', 'bn': '$name-এর ছুটি নামঞ্জুর করবেন?', 'hi': '$name की छुट्टी नामंज़ूर करें?', 'ne': '$name को बिदा अस्वीकृत गर्ने?'});
  String approvedNeedsCover(String date) => _t({'en': 'Approved. Their classes need cover from $date. Arrange it on the website.', 'bn': 'অনুমোদিত। $date থেকে তাঁদের ক্লাসে বদলি শিক্ষক লাগবে। ওয়েবসাইটে ঠিক করুন।', 'hi': 'मंज़ूर। $date से उनकी कक्षाओं के लिए दूसरा शिक्षक चाहिए। वेबसाइट पर तय करें।', 'ne': 'स्वीकृत। $date देखि उहाँका कक्षामा सट्टा शिक्षक चाहिन्छ। वेबसाइटमा मिलाउनुहोस्।'});

  // ---- Lesson plans
  String get lessonPlans => _t({'en': 'Lesson plans', 'bn': 'পাঠ পরিকল্পনা', 'hi': 'पाठ योजनाएँ', 'ne': 'पाठ योजनाहरू'});
  String get lessonPlan => _t({'en': 'Lesson plan', 'bn': 'পাঠ পরিকল্পনা', 'hi': 'पाठ योजना', 'ne': 'पाठ योजना'});
  String get nextWeek => _t({'en': 'Next week', 'bn': 'পরের সপ্তাহ', 'hi': 'अगले सप्ताह', 'ne': 'अर्को हप्ता'});
  String get lastWeek => _t({'en': 'Last week', 'bn': 'গত সপ্তাহ', 'hi': 'पिछले सप्ताह', 'ne': 'गएको हप्ता'});
  String get weekBefore => _t({'en': 'Week before', 'bn': 'আগের সপ্তাহে যান', 'hi': 'एक सप्ताह पीछे', 'ne': 'एक हप्ता अघि'});
  String get weekAfter => _t({'en': 'Week after', 'bn': 'পরের সপ্তাহে যান', 'hi': 'एक सप्ताह आगे', 'ne': 'एक हप्ता पछि'});
  String get writePlan => _t({'en': 'Write plan', 'bn': 'পরিকল্পনা লিখুন', 'hi': 'योजना लिखें', 'ne': 'योजना लेख्नुहोस्'});
  String get noPlan => _t({'en': 'No plan was written.', 'bn': 'কোনো পরিকল্পনা লেখা হয়নি।', 'hi': 'कोई योजना नहीं लिखी गई।', 'ne': 'कुनै योजना लेखिएन।'});
  String get planDraft => _t({'en': 'Draft', 'bn': 'খসড়া', 'hi': 'ड्राफ़्ट', 'ne': 'मस्यौदा'});
  String get planSent => _t({'en': 'With the principal', 'bn': 'প্রধান শিক্ষকের কাছে', 'hi': 'प्रधानाचार्य के पास', 'ne': 'प्रधानाध्यापककहाँ'});
  String get planReturned => _t({'en': 'Please change', 'bn': 'বদলাতে হবে', 'hi': 'बदलाव करें', 'ne': 'परिवर्तन गर्नुहोस्'});
  String get planTopic => _t({'en': 'What they will learn', 'bn': 'তারা কী শিখবে', 'hi': 'वे क्या सीखेंगे', 'ne': 'उनीहरूले के सिक्नेछन्'});
  String get planHow => _t({'en': 'How you will teach it (optional)', 'bn': 'কীভাবে পড়াবেন (ঐচ্ছিক)', 'hi': 'कैसे पढ़ाएँगे (वैकल्पिक)', 'ne': 'कसरी पढाउनुहुनेछ (ऐच्छिक)'});
  String get samePlanFor => _t({'en': 'Use the same plan for', 'bn': 'একই পরিকল্পনা আর কোন ক্লাসে', 'hi': 'यही योजना और किस कक्षा के लिए', 'ne': 'यही योजना अरू कुन कक्षामा'});
  String get sendToPrincipal => _t({'en': 'Send to the principal', 'bn': 'প্রধান শিক্ষককে পাঠান', 'hi': 'प्रधानाचार्य को भेजें', 'ne': 'प्रधानाध्यापकलाई पठाउनुहोस्'});
  String get saveDraft => _t({'en': 'Save draft', 'bn': 'খসড়া সেভ করুন', 'hi': 'ड्राफ़्ट सहेजें', 'ne': 'मस्यौदा सेभ गर्नुहोस्'});
  String get planIsSent => _t({'en': 'Sent to the principal', 'bn': 'প্রধান শিক্ষককে পাঠানো হয়েছে', 'hi': 'प्रधानाचार्य को भेज दी गई', 'ne': 'प्रधानाध्यापकलाई पठाइयो'});
  String get draftSaved => _t({'en': 'Draft saved. The principal sees it once you send it.', 'bn': 'খসড়া সেভ হয়েছে। পাঠালে তবেই প্রধান শিক্ষক দেখতে পাবেন।', 'hi': 'ड्राफ़्ट सहेजा गया। भेजने के बाद ही प्रधानाचार्य इसे देखेंगे।', 'ne': 'मस्यौदा सेभ भयो। पठाएपछि मात्र प्रधानाध्यापकले देख्नुहुनेछ।'});
  String get takeBack => _t({'en': 'Take back', 'bn': 'ফেরত নিন', 'hi': 'वापस लें', 'ne': 'फिर्ता लिनुहोस्'});
  String get delete => _t({'en': 'Delete', 'bn': 'মুছুন', 'hi': 'हटाएँ', 'ne': 'मेटाउनुहोस्'});
  String get deletePlan => _t({'en': 'Delete this plan', 'bn': 'এই পরিকল্পনা মুছুন', 'hi': 'यह योजना हटाएँ', 'ne': 'यो योजना मेटाउनुहोस्'});
  String get planDeleted => _t({'en': 'Plan deleted', 'bn': 'পরিকল্পনা মোছা হয়েছে', 'hi': 'योजना हटा दी गई', 'ne': 'योजना मेटाइयो'});
  String get noPlanSubjects => _t({'en': 'You have no class and subject yet. Ask the school office to add them.', 'bn': 'আপনার এখনও কোনো ক্লাস ও বিষয় নেই। স্কুল অফিসকে যোগ করতে বলুন।', 'hi': 'आपकी अभी कोई कक्षा और विषय नहीं है। स्कूल ऑफ़िस से जोड़ने को कहें।', 'ne': 'तपाईंको अहिलेसम्म कुनै कक्षा र विषय छैन। विद्यालय कार्यालयलाई थप्न भन्नुहोस्।'});
  String get noPlansWaiting => _t({'en': 'No plans are waiting for your answer.', 'bn': 'আপনার উত্তরের অপেক্ষায় কোনো পরিকল্পনা নেই।', 'hi': 'आपके जवाब के इंतज़ार में कोई योजना नहीं है।', 'ne': 'तपाईंको जवाफको प्रतीक्षामा कुनै योजना छैन।'});
  String get askChange => _t({'en': 'Ask for a change', 'bn': 'বদলাতে বলুন', 'hi': 'बदलने को कहें', 'ne': 'परिवर्तन गर्न भन्नुहोस्'});
  String get askChangeHelp => _t({'en': 'The teacher will see what you write.', 'bn': 'আপনি যা লিখবেন শিক্ষক তা দেখতে পাবেন।', 'hi': 'आप जो लिखेंगे, शिक्षक उसे देखेंगे।', 'ne': 'तपाईंले लेखेको कुरा शिक्षकले देख्नुहुनेछ।'});
  String get whatToChange => _t({'en': 'What should change', 'bn': 'কী বদলাতে হবে', 'hi': 'क्या बदलना है', 'ne': 'के परिवर्तन गर्ने'});
  String get sendBack => _t({'en': 'Send back', 'bn': 'ফেরত পাঠান', 'hi': 'वापस भेजें', 'ne': 'फिर्ता पठाउनुहोस्'});
  String get sentBack => _t({'en': 'Sent back to the teacher', 'bn': 'শিক্ষকের কাছে ফেরত পাঠানো হয়েছে', 'hi': 'शिक्षक को वापस भेज दी गई', 'ne': 'शिक्षकलाई फिर्ता पठाइयो'});
  String get planSentBack => _t({'en': 'Sent back', 'bn': 'ফেরত পাঠানো', 'hi': 'वापस भेजी गई', 'ne': 'फिर्ता पठाइएको'});
  String get planNotSent => _t({'en': 'Not sent', 'bn': 'পাঠানো হয়নি', 'hi': 'नहीं भेजी गई', 'ne': 'पठाइएको छैन'});
  String principalSays(String note) => _t({'en': 'Principal: $note', 'bn': 'প্রধান শিক্ষক: $note', 'hi': 'प्रधानाचार्य: $note', 'ne': 'प्रधानाध्यापक: $note'});
  String planBefore(String topic) => _t({'en': 'Plan before this: $topic', 'bn': 'আগের পরিকল্পনা: $topic', 'hi': 'पिछली योजना: $topic', 'ne': 'अघिल्लो योजना: $topic'});
  String periodsWeekly(int n) => _t({'en': n == 1 ? '1 period a week' : '$n periods a week', 'bn': 'সপ্তাহে $nটি পিরিয়ড', 'hi': 'सप्ताह में $n पीरियड', 'ne': 'हप्तामा $n पिरियड'});
  String askChangeFor(String plan) => _t({'en': 'Change the plan for $plan?', 'bn': '$plan: পরিকল্পনা বদলাতে বলবেন?', 'hi': '$plan: योजना बदलने को कहें?', 'ne': '$plan: योजना परिवर्तन गर्न भन्ने?'});
  String plansCame(int sent, int all) => _t({'en': '$sent of $all plans sent', 'bn': '$allটির মধ্যে $sentটি পরিকল্পনা এসেছে', 'hi': '$all में से $sent योजनाएँ आईं', 'ne': '$all मध्ये $sent योजना आए'});
  String plansWaiting(int n) => _t({'en': n == 1 ? '1 lesson plan to read' : '$n lesson plans to read', 'bn': '$nটি পাঠ পরিকল্পনা পড়ার অপেক্ষায়', 'hi': '$n पाठ योजनाएँ पढ़नी हैं', 'ne': '$n पाठ योजना पढ्न बाँकी'});
}
