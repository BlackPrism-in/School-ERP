import type { AlertKind } from './messages.js'

/**
 * The WhatsApp messages, word for word as submitted to Meta. Meta must approve
 * each one, named edunova_<kind>, before it can be sent; a change here needs a
 * new approval. docs/WHATSAPP-TEMPLATES.md lists them for copying.
 *
 * Meta's rules: no variable first or last, and no Nepali. The Bengali and
 * Hindi wording is a first draft, like the app's.
 */
export const WHATSAPP_LANGUAGES = ['en', 'bn', 'hi'] as const
export type WhatsAppLanguage = (typeof WHATSAPP_LANGUAGES)[number]

type Message = {
  /** What goes in {{1}}, {{2}} and so on. */
  values: (p: Record<string, string>, school: string) => string[]
  body: Record<WhatsAppLanguage, string>
}

const STOP = {
  en: 'Reply STOP to stop these messages.',
  bn: 'এই বার্তা বন্ধ করতে STOP লিখে উত্তর দিন।',
  hi: 'ये संदेश बंद करने के लिए STOP लिखकर जवाब दें।',
}
const say = (en: string, bn: string, hi: string) => ({ en: `${en} ${STOP.en}`, bn: `${bn} ${STOP.bn}`, hi: `${hi} ${STOP.hi}` })

export const WHATSAPP_MESSAGES = {
  absent: {
    values: (p, school) => [p.child!, school],
    body: say(
      'Attendance: {{1}} is marked absent today at {{2}}. If your child should be at school, please call the office.',
      'উপস্থিতি: {{1}} আজ {{2}}-এ অনুপস্থিত। আপনার সন্তানের স্কুলে থাকার কথা হলে অফিসে ফোন করুন।',
      'उपस्थिति: {{1}} आज {{2}} में अनुपस्थित है। यदि आपके बच्चे को स्कूल में होना चाहिए, तो कृपया ऑफिस को कॉल करें।',
    ),
  },
  attendance_corrected: {
    values: (p, school) => [p.child!, school],
    body: say(
      'Attendance correction: {{1}} is at school today. The earlier absence at {{2}} was marked by mistake.',
      'উপস্থিতি সংশোধন: {{1}} আজ স্কুলে আছে। {{2}}-এ আগে ভুল করে অনুপস্থিত লেখা হয়েছিল।',
      'उपस्थिति में सुधार: {{1}} आज स्कूल में है। {{2}} में पहले गलती से अनुपस्थित लिखा गया था।',
    ),
  },
  fee_due: {
    values: (p, school) => [p.child!, school],
    body: say(
      'There is a new fee for {{1}} at {{2}}. Open the EduNova app or website to see the amount and the due date.',
      'নতুন ফি: {{1}}, {{2}}। টাকার পরিমাণ ও শেষ তারিখ EduNova অ্যাপ বা ওয়েবসাইটে দেখুন।',
      'नई फीस: {{1}}, {{2}}। राशि और अंतिम तिथि EduNova ऐप या वेबसाइट पर देखें।',
    ),
  },
  fee_reminder: {
    values: (p, school) => [p.child!, school],
    body: say(
      'Fee reminder: a fee for {{1}} at {{2}} is due. Open the EduNova app or website to see it. If you have already paid, please ignore this message.',
      'ফি মনে করিয়ে দেওয়া: {{1}}, {{2}}-এর একটি ফি বাকি আছে। EduNova অ্যাপ বা ওয়েবসাইটে দেখুন। আগেই দিয়ে থাকলে এই বার্তা উপেক্ষা করুন।',
      'फीस की याद: {{1}}, {{2}} की एक फीस बाकी है। EduNova ऐप या वेबसाइट पर देखें। यदि आप भुगतान कर चुके हैं, तो इस संदेश को अनदेखा करें।',
    ),
  },
  fee_received: {
    values: (p, school) => [p.child!, school, p.amount!, p.receiptNo!],
    body: say(
      'Payment received for {{1}} at {{2}}: ₹{{3}}, receipt {{4}}. Thank you.',
      'ফি জমা হয়েছে: {{1}}, {{2}}। ₹{{3}}, রসিদ {{4}}। ধন্যবাদ।',
      'फीस मिल गई: {{1}}, {{2}}। ₹{{3}}, रसीद {{4}}। धन्यवाद।',
    ),
  },
  results: {
    values: (p, school) => [p.child!, school, p.exam!],
    body: say(
      'Exam results are ready for {{1}} at {{2}}: {{3}}. Open the EduNova app or website to see them.',
      'পরীক্ষার ফল প্রকাশিত: {{1}}, {{2}}, {{3}}। EduNova অ্যাপ বা ওয়েবসাইটে দেখুন।',
      'परीक्षा का परिणाम आ गया: {{1}}, {{2}}, {{3}}। EduNova ऐप या वेबसाइट पर देखें।',
    ),
  },
  notice: {
    values: (p, school) => [school, p.title!],
    body: say(
      'There is a new notice from {{1}}: {{2}}. Open the EduNova app or website to read it.',
      'স্কুলের নতুন নোটিস: {{1}}, {{2}}। EduNova অ্যাপ বা ওয়েবসাইটে পড়ুন।',
      'स्कूल की नई सूचना: {{1}}, {{2}}। EduNova ऐप या वेबसाइट पर पढ़ें।',
    ),
  },
} satisfies Partial<Record<AlertKind, Message>>

export type WhatsAppKind = keyof typeof WHATSAPP_MESSAGES
export const WHATSAPP_KINDS = Object.keys(WHATSAPP_MESSAGES) as WhatsAppKind[]

/** What to hand Meta for one alert, or null for a kind that never goes by WhatsApp. */
export function whatsAppTemplate(kind: string, params: Record<string, string>, school: string): { name: string; values: string[] } | null {
  const message = (WHATSAPP_MESSAGES as Record<string, Message>)[kind]
  if (!message) return null
  // A line break or a run of spaces inside a value gets the message refused.
  const tidy = (v: string | undefined) => (v ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || '-'
  return { name: `edunova_${kind}`, values: message.values(params, school).map(tidy) }
}

/** The message as the parent reads it, for showing in the office. */
export function whatsAppPreview(kind: string, language: WhatsAppLanguage, params: Record<string, string>, school: string): string | null {
  const template = whatsAppTemplate(kind, params, school)
  if (!template) return null
  return (WHATSAPP_MESSAGES as Record<string, Message>)[kind]!.body[language].replace(/\{\{(\d)\}\}/g, (_, n: string) => template.values[Number(n) - 1]!)
}
