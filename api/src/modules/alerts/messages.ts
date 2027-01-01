/**
 * What an alert says, in the language chosen in the app. These appear on lock
 * screens and pass through Google, so they name the child's first name at
 * most: no marks, no reasons.
 *
 * The Bengali, Hindi and Nepali wording is a first draft, like the app's.
 */
export type Locale = 'en' | 'bn' | 'hi' | 'ne'
type Text = { title: string; body: string }
type Params = Record<string, string>

const MESSAGES = {
  absent: {
    en: { title: '{child} is marked absent today', body: 'If {child} should be at school, please call the office.' },
    bn: { title: '{child} আজ অনুপস্থিত', body: '{child}-এর স্কুলে থাকার কথা হলে অফিসে ফোন করুন।' },
    hi: { title: '{child} आज अनुपस्थित है', body: 'यदि {child} को स्कूल में होना चाहिए, तो कृपया ऑफिस को कॉल करें।' },
    ne: { title: '{child} आज अनुपस्थित छ', body: '{child} विद्यालयमा हुनुपर्ने हो भने कार्यालयमा फोन गर्नुहोस्।' },
  },
  attendance_corrected: {
    en: { title: 'Correction: {child} is at school', body: 'The earlier absence was marked by mistake.' },
    bn: { title: 'সংশোধন: {child} স্কুলে আছে', body: 'আগে ভুল করে অনুপস্থিত লেখা হয়েছিল।' },
    hi: { title: 'सुधार: {child} स्कूल में है', body: 'पहले गलती से अनुपस्थित लिखा गया था।' },
    ne: { title: 'सच्याइएको: {child} विद्यालयमा छ', body: 'पहिले भूलवश अनुपस्थित लेखिएको थियो।' },
  },
  homework: {
    en: { title: 'Homework for {child}: {subject}', body: '{title}' },
    bn: { title: '{child}-এর বাড়ির কাজ: {subject}', body: '{title}' },
    hi: { title: '{child} का होमवर्क: {subject}', body: '{title}' },
    ne: { title: '{child} को गृहकार्य: {subject}', body: '{title}' },
  },
  notice: {
    en: { title: 'Notice from school', body: '{title}' },
    bn: { title: 'স্কুলের নোটিস', body: '{title}' },
    hi: { title: 'स्कूल की सूचना', body: '{title}' },
    ne: { title: 'विद्यालयको सूचना', body: '{title}' },
  },
  results: {
    en: { title: "{child}'s results are out", body: '{exam}: open the app to see them.' },
    bn: { title: '{child}-এর ফল প্রকাশিত', body: '{exam}: অ্যাপে দেখুন।' },
    hi: { title: '{child} का परिणाम आ गया', body: '{exam}: ऐप में देखें।' },
    ne: { title: '{child} को नतिजा आयो', body: '{exam}: एपमा हेर्नुहोस्।' },
  },
  fee_due: {
    en: { title: 'New fee for {child}', body: 'Open the app to see the amount and the due date.' },
    bn: { title: '{child}-এর নতুন ফি', body: 'টাকার পরিমাণ ও শেষ তারিখ অ্যাপে দেখুন।' },
    hi: { title: '{child} की नई फीस', body: 'राशि और अंतिम तिथि ऐप में देखें।' },
    ne: { title: '{child} को नयाँ शुल्क', body: 'रकम र अन्तिम मिति एपमा हेर्नुहोस्।' },
  },
  fee_reminder: {
    en: { title: 'Fee reminder for {child}', body: 'A fee is due. Open the app to see it.' },
    bn: { title: '{child}-এর ফি মনে করিয়ে দেওয়া', body: 'একটি ফি বাকি আছে। অ্যাপে দেখুন।' },
    hi: { title: '{child} की फीस की याद', body: 'एक फीस बाकी है। ऐप में देखें।' },
    ne: { title: '{child} को शुल्क सम्झना', body: 'शुल्क तिर्न बाँकी छ। एपमा हेर्नुहोस्।' },
  },
  fee_received: {
    en: { title: 'Payment received for {child}', body: '₹{amount}, receipt {receiptNo}' },
    bn: { title: '{child}-এর ফি জমা হয়েছে', body: '₹{amount}, রসিদ {receiptNo}' },
    hi: { title: '{child} की फीस मिल गई', body: '₹{amount}, रसीद {receiptNo}' },
    ne: { title: '{child} को शुल्क प्राप्त भयो', body: '₹{amount}, रसिद {receiptNo}' },
  },
  leave_requested: {
    en: { title: '{name} asked for leave', body: '{dates}' },
    bn: { title: '{name} ছুটি চেয়েছেন', body: '{dates}' },
    hi: { title: '{name} ने छुट्टी मांगी', body: '{dates}' },
    ne: { title: '{name} ले बिदा माग्नुभयो', body: '{dates}' },
  },
  leave_approved: {
    en: { title: 'Your leave is approved', body: '{dates}' },
    bn: { title: 'আপনার ছুটি মঞ্জুর হয়েছে', body: '{dates}' },
    hi: { title: 'आपकी छुट्टी मंज़ूर हो गई', body: '{dates}' },
    ne: { title: 'तपाईंको बिदा स्वीकृत भयो', body: '{dates}' },
  },
  leave_rejected: {
    en: { title: 'Your leave was not approved', body: '{dates}. Open the app for details.' },
    bn: { title: 'আপনার ছুটি মঞ্জুর হয়নি', body: '{dates}। বিস্তারিত অ্যাপে দেখুন।' },
    hi: { title: 'आपकी छुट्टी मंज़ूर नहीं हुई', body: '{dates}। विवरण ऐप में देखें।' },
    ne: { title: 'तपाईंको बिदा स्वीकृत भएन', body: '{dates}। विवरण एपमा हेर्नुहोस्।' },
  },
  plans_sent: {
    en: { title: '{name} sent lesson plans', body: 'For the week of {week}.' },
    bn: { title: '{name} পাঠ পরিকল্পনা পাঠিয়েছেন', body: '{week} থেকে শুরু সপ্তাহের জন্য।' },
    hi: { title: '{name} ने पाठ योजना भेजी', body: '{week} से शुरू होने वाले सप्ताह के लिए।' },
    ne: { title: '{name} ले पाठ योजना पठाउनुभयो', body: '{week} देखि सुरु हुने हप्ताका लागि।' },
  },
  plan_returned: {
    en: { title: 'Please change a lesson plan', body: '{class}, {subject}. Open the app to see why.' },
    bn: { title: 'একটি পাঠ পরিকল্পনা বদলাতে হবে', body: '{class}, {subject}। কারণ অ্যাপে দেখুন।' },
    hi: { title: 'एक पाठ योजना बदलनी है', body: '{class}, {subject}। कारण ऐप में देखें।' },
    ne: { title: 'एउटा पाठ योजना परिवर्तन गर्नुपर्छ', body: '{class}, {subject}। कारण एपमा हेर्नुहोस्।' },
  },
  cover: {
    en: { title: 'You are covering {class}', body: '{date}, {period}: {subject}' },
    bn: { title: 'আপনি {class}-এর ক্লাস নেবেন', body: '{date}, {period}: {subject}' },
    hi: { title: 'आप {class} की कक्षा लेंगे', body: '{date}, {period}: {subject}' },
    ne: { title: 'तपाईंले {class} को कक्षा लिनुहुनेछ', body: '{date}, {period}: {subject}' },
  },
} satisfies Record<string, Record<Locale, Text>>

export type AlertKind = keyof typeof MESSAGES

export function renderAlert(kind: string, params: Params, locale: Locale): Text | null {
  const text = (MESSAGES as Record<string, Record<Locale, Text>>)[kind]?.[locale]
  if (!text) return null
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, key: string) => params[key] ?? '').slice(0, 200)
  return { title: fill(text.title), body: fill(text.body) }
}
