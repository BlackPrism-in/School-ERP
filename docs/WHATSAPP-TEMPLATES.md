# WhatsApp messages for Meta to approve

EduNova sends these to parents when the app can't reach their phone. Each one
must be approved by Meta first. Until then that message fails with "Meta has
not approved this message yet" and nothing else is affected.

The wording comes from `api/src/modules/alerts/whatsapp-messages.ts`, and a test
checks that the two match. Changing a word means asking Meta again.

## How to add one

1. Open WhatsApp Manager > Manage templates, with the **BlackPrism** account chosen.
2. Press Create template. Choose the category **Utility**, then the default type.
3. Type the name and choose the language exactly as written below.
4. Paste the body. Leave the header, footer and buttons empty.
5. Fill in the samples in the order given, and submit.
6. For the other two languages, open the same template and add a language.

Start with `edunova_absent` and `edunova_attendance_corrected` in English. Those are
the two that matter most, and the only two switched on to begin with.

Have someone who speaks Bengali and Hindi read those versions before they are
submitted. They are first drafts.

## edunova_absent

A child is marked absent today. Samples: {{1}} Riya, {{2}} Green Valley School.

English (en)

```text
Attendance: {{1}} is marked absent today at {{2}}. If your child should be at school, please call the office. Reply STOP to stop these messages.
```

Bengali (bn)

```text
উপস্থিতি: {{1}} আজ {{2}}-এ অনুপস্থিত। আপনার সন্তানের স্কুলে থাকার কথা হলে অফিসে ফোন করুন। এই বার্তা বন্ধ করতে STOP লিখে উত্তর দিন।
```

Hindi (hi)

```text
उपस्थिति: {{1}} आज {{2}} में अनुपस्थित है। यदि आपके बच्चे को स्कूल में होना चाहिए, तो कृपया ऑफिस को कॉल करें। ये संदेश बंद करने के लिए STOP लिखकर जवाब दें।
```

## edunova_attendance_corrected

That absence was a mistake. Samples: {{1}} Riya, {{2}} Green Valley School.

English (en)

```text
Attendance correction: {{1}} is at school today. The earlier absence at {{2}} was marked by mistake. Reply STOP to stop these messages.
```

Bengali (bn)

```text
উপস্থিতি সংশোধন: {{1}} আজ স্কুলে আছে। {{2}}-এ আগে ভুল করে অনুপস্থিত লেখা হয়েছিল। এই বার্তা বন্ধ করতে STOP লিখে উত্তর দিন।
```

Hindi (hi)

```text
उपस्थिति में सुधार: {{1}} आज स्कूल में है। {{2}} में पहले गलती से अनुपस्थित लिखा गया था। ये संदेश बंद करने के लिए STOP लिखकर जवाब दें।
```

## edunova_fee_due

A new fee bill. Samples: {{1}} Riya, {{2}} Green Valley School.

English (en)

```text
There is a new fee for {{1}} at {{2}}. Open the EduNova app or website to see the amount and the due date. Reply STOP to stop these messages.
```

Bengali (bn)

```text
নতুন ফি: {{1}}, {{2}}। টাকার পরিমাণ ও শেষ তারিখ EduNova অ্যাপ বা ওয়েবসাইটে দেখুন। এই বার্তা বন্ধ করতে STOP লিখে উত্তর দিন।
```

Hindi (hi)

```text
नई फीस: {{1}}, {{2}}। राशि और अंतिम तिथि EduNova ऐप या वेबसाइट पर देखें। ये संदेश बंद करने के लिए STOP लिखकर जवाब दें।
```

## edunova_fee_reminder

The office presses Remind. Samples: {{1}} Riya, {{2}} Green Valley School.

English (en)

```text
Fee reminder: a fee for {{1}} at {{2}} is due. Open the EduNova app or website to see it. If you have already paid, please ignore this message. Reply STOP to stop these messages.
```

Bengali (bn)

```text
ফি মনে করিয়ে দেওয়া: {{1}}, {{2}}-এর একটি ফি বাকি আছে। EduNova অ্যাপ বা ওয়েবসাইটে দেখুন। আগেই দিয়ে থাকলে এই বার্তা উপেক্ষা করুন। এই বার্তা বন্ধ করতে STOP লিখে উত্তর দিন।
```

Hindi (hi)

```text
फीस की याद: {{1}}, {{2}} की एक फीस बाकी है। EduNova ऐप या वेबसाइट पर देखें। यदि आप भुगतान कर चुके हैं, तो इस संदेश को अनदेखा करें। ये संदेश बंद करने के लिए STOP लिखकर जवाब दें।
```

## edunova_fee_received

A payment is taken. Samples: {{1}} Riya, {{2}} Green Valley School, {{3}} 1,500.00, {{4}} R-0042.

English (en)

```text
Payment received for {{1}} at {{2}}: ₹{{3}}, receipt {{4}}. Thank you. Reply STOP to stop these messages.
```

Bengali (bn)

```text
ফি জমা হয়েছে: {{1}}, {{2}}। ₹{{3}}, রসিদ {{4}}। ধন্যবাদ। এই বার্তা বন্ধ করতে STOP লিখে উত্তর দিন।
```

Hindi (hi)

```text
फीस मिल गई: {{1}}, {{2}}। ₹{{3}}, रसीद {{4}}। धन्यवाद। ये संदेश बंद करने के लिए STOP लिखकर जवाब दें।
```

## edunova_results

Exam results are published. Samples: {{1}} Riya, {{2}} Green Valley School, {{3}} Half-yearly exam.

English (en)

```text
Exam results are ready for {{1}} at {{2}}: {{3}}. Open the EduNova app or website to see them. Reply STOP to stop these messages.
```

Bengali (bn)

```text
পরীক্ষার ফল প্রকাশিত: {{1}}, {{2}}, {{3}}। EduNova অ্যাপ বা ওয়েবসাইটে দেখুন। এই বার্তা বন্ধ করতে STOP লিখে উত্তর দিন।
```

Hindi (hi)

```text
परीक्षा का परिणाम आ गया: {{1}}, {{2}}, {{3}}। EduNova ऐप या वेबसाइट पर देखें। ये संदेश बंद करने के लिए STOP लिखकर जवाब दें।
```

## edunova_notice

A notice is published. Samples: {{1}} Green Valley School, {{2}} School closed on Friday.

English (en)

```text
There is a new notice from {{1}}: {{2}}. Open the EduNova app or website to read it. Reply STOP to stop these messages.
```

Bengali (bn)

```text
স্কুলের নতুন নোটিস: {{1}}, {{2}}। EduNova অ্যাপ বা ওয়েবসাইটে পড়ুন। এই বার্তা বন্ধ করতে STOP লিখে উত্তর দিন।
```

Hindi (hi)

```text
स्कूल की नई सूचना: {{1}}, {{2}}। EduNova ऐप या वेबसाइट पर पढ़ें। ये संदेश बंद करने के लिए STOP लिखकर जवाब दें।
```
