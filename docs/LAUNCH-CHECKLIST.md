# EduNova launch checklist

Live at https://schooldemo.blackprism.in. Last updated 2 Jan 2027.
`[x]` done and checked · `[ ]` open. The engineering plan stays in [MASTER-PLAN.md](MASTER-PLAN.md).

## How people sign in

| Who | How | Account made by |
|---|---|---|
| Super admin (owner) | WhatsApp code to their number. Email + password stays as a fallback, plus an authenticator code once two-factor is on. | Set up with the school |
| Principal, teacher, accountant | WhatsApp code to the number on their account | Admin, under Staff |
| Parent | WhatsApp code to the number on the student's record. The account is created on first sign-in; siblings share one parent. | Comes with the student record or CSV import |
| Student | Uses the parent's sign-in for now | — |

- A code is 6 digits, lasts 5 minutes, allows 5 tries and works once. You can request one every 30 seconds, up to 5 an hour.
- Asking for a code gives the same answer whether or not the number is known, so the page can't be used to find out who studies there.
- Two-factor still applies: WhatsApp replaces the password, not the authenticator.
- A temporary password from the admin stops working once its owner signs in by WhatsApp.
- You stay signed in until you sign out. Only a session left unused for 90 days lapses. Sign-out, disabling an account and a password change end a session at once.
- This long sign-in is for the live demo. It is one setting for the whole server (`SESSION_TTL_HOURS`), so decide the rule for real schools before the first one joins (see Phase 2).

## Done on 16 Dec 2026

- [x] Session cookie now renews with the session. Before, everyone was signed out 12 hours after signing in.
- [x] Sign-out now really deletes the cookie. Before, it was cleared without its domain, so the browser kept it.
- [x] Sessions last until sign-out, with a 90-day unused lapse.
- [x] Published demo passwords removed. `docs/GO-LIVE-TODAY.md` and the demo seed script are deleted, and every Greenwood demo account is disabled with no password.
- [x] Greenwood demo school archived (`greenwood-archived`): no logins and no sessions, never served. Its payment and audit records can't be deleted by design, so it's archived instead.
- [x] New school "EduNova Demo School, Siliguri" on `schooldemo`, empty, with the owner as super admin (email + WhatsApp number).
- [x] WhatsApp sign-in in the API and the website, covered by tests and checked end to end on a local copy.
- [x] Parent phone numbers saved in one format (+91XXXXXXXXXX), from forms and CSV import alike.
- [x] Live screen check as principal: all 11 screens load with no errors, and the session cookie can't be read by page scripts.
- [x] Tests: API 227/227, website 28/28; typecheck, lint and build clean.

## Phase 1: Before showing it to a school

- [ ] **WhatsApp Business on Meta:**
  - [ ] Verify BlackPrism in Meta Business Manager.
  - [x] Add a phone number to WhatsApp Business.
  - [ ] "edunova_login" authentication template approved by Meta (submitted, in review). Then set `WHATSAPP_TEMPLATE` to `edunova_login` in render.yaml. Until then codes go out on Meta's approved `login_code` template.
  - [x] `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` in Render, `WHATSAPP_DRIVER=cloud` in render.yaml.
- [x] Owner turned on two-factor on the Security page.
- [ ] Owner has the recovery codes saved (the Security page can download them or make new ones).
- [x] Demo school set up: principal, accountant, teacher, one parent, Class 1 A and B, two test students, a timetable lesson and a ₹10 test bill.
- [ ] Each of those people signs in once with their own WhatsApp code, then every role is tested on the website and the phone.
  - [x] Accountant and parent looked at on the live website, 2 Jan 2027: every page in their menu opens, office pages are refused, and the fee totals agree on both sides.
  - [ ] Parent and accountant on a phone.
- [x] Store recovery codes scrambled (hashed) instead of as readable text in the database (A7).
- [ ] Owner sets a password through "Forgot password" (email), as the way in when WhatsApp is down.
- [x] Two-factor is required for super admin and admin: the API refuses everything else until it is on.
- [x] Recovery codes work with WhatsApp sign-in, and wrong authenticator codes are limited to five.
- [x] "Sign out everywhere" button on the Security page.
- [x] Staff form: mobile number is the main field and the login; email is optional.
- [x] Student page no longer says "Not enrolled" while the class is still loading.
- [x] "Class" rather than "Grade" for class names.
- [x] The link in the password-reset email opens a working page.
- [x] The strict sign-in limit no longer counts page loads, so a school's shared Wi-Fi does not sign people out.
- [x] Missing files return 404 on the website.
- [ ] Put the API and the database in the same region: Render is in Singapore, Supabase in Mumbai. The dashboard now takes about 0.5 s (was 2 s).
- [ ] Delete the stale `api.schooldemo` DNS record and the old EduNova project in the other Vercel account.

## Found while testing the principal and teacher (1 Jan 2027)

Tested on the live demo school: the principal on the website, the teacher on an Android phone. All 337 API tests also pass. Order below is the order to fix them in.

**A. Fix first: someone can get stuck or locked out**

Built and tested on 1 Jan 2027. Live since 2 Jan 2027: server `31486db` and migration 0020, checked on the live site.

- [x] **A1 Reopen an exam.** After "Close entry" the website has no way back, so one missing mark blocks the exam. The API already allows it; the button is missing.
- [x] **A2 No empty exams.** Refuse to open marks or publish when an exam has no papers, warn on "Close entry" when marks are missing, and allow deleting an exam that has no marks.
- [x] **A3 Ask before Publish and Lock.** One click does it today, families see the results, and it can't be undone.
- [x] **A4 The principal can mark themselves as left** and lose their own login. Refuse it for yourself, for the owner, and for the last principal.
- [x] **A5 Clearing a student detail doesn't save.** An emptied City came back after saving.
- [x] **A6 Absent students get a rank and grade E.** Show "Absent" with no rank or grade.
- [x] **A7 Recovery codes** stored hashed, and check whether `trustProxy: true` lets someone get round the sign-in limits. Both done, and the change history no longer copies login details.
- [ ] **A8 Renew two-factor.** "Change authenticator app" is live (2 Jan 2027). Still to do: everyone with two-factor uses it once, which also gives new recovery codes.
- [x] **A9 The right day before 5:30 am.** The server used the UTC date, so from midnight to 5:30 am in India it refused today's attendance and put the daybook on yesterday.

**B. Speed**

- [ ] **B1 API and database in the same region.** Render has no Mumbai region and the database is there. Choice: move the API to a small server in Mumbai (AWS Lightsail, about $7 a month, which also settles B3), or stay on Render.
- [x] **B2 Fewer database trips per request.** From 21 on average to 7; the dashboard from 29 to 6. Measured live on 2 Jan 2027: dashboard 2.0 s to 0.5 s, lists 1.3 s to 0.5 s. A test keeps it that way. No Redis needed: it would have to remember who is signed in, so a blocked account would keep working for a while.
- [ ] **B3 A server that never sleeps** before any school demo. Done for the demo: a timer in Supabase calls the health check every 10 minutes from 5:30 am to 11:30 pm, so Render's free server stays awake (one server fits in the 750 free hours a month). A real school needs paid hosting. Script: `supabase/demo/keep-awake.sql`.

**C. Everyday polish**

- [x] **C1** Approving leave opens the first day that needs cover. The Cover page lists every such day, and the dashboard shows the next week's classes with nobody to take them.
- [x] **C2** Turning leave down needs a reason, which the teacher sees.
- [x] **C3** A closed exam hides the add-paper form and offers "See marks" instead of "Enter marks". The mark sheet lists only that class's sections.
- [x] **C4** Class counts in School setup are for this year only.
- [x] **C5** The register says "Loading classes" while it loads.
- [x] **C6** Office tables and menus use readable text (tables were 10 px, now 15 px), "Principal" replaces "Administrator", and the menu lists only what works.
- [x] **C7** In the app, a class waiting to send shows what was marked on the phone.
- [x] **C8** In Bengali, Hindi and Nepali the app uses the digits 0 to 9 everywhere and says "সকাল 9:30" instead of "AM". A native speaker should confirm the wording.

**D. To match competitors, in this order**

- [x] **D1 Report cards and admit cards as PDFs**, printed for a whole class or one student (R2-1). Built; it needs the server update. Papers now have a date and time, and School setup has the address and the grade scale. Parents can print their own child's report card.
  - [ ] One card for the whole year, adding the terms up by weight. Ask the first school for its own layout before building this.
- [x] **D2 Principal on the phone** (R2-6), 2 Jan 2027. Needs the new app, not a server update. In all four languages:
  - Today: present and absent, which classes are not marked yet, classes with nobody to take them, fees collected today and still due.
  - Leave: approve, or turn down with a reason. The tab shows how many are waiting, and a leave alert opens it.
  - Notices: to everyone, all parents, all teachers or one class, and take one down.
  - Signing in asks for the authenticator code after the WhatsApp code, or a recovery code. Without two-step sign-in set up, the app says to do that on the website first.
  - Someone with more than one role (a principal who teaches, or has a child at the school) switches sides in More.
  - Arranging cover is still on the website only.
- [x] **D3 Fee instalments, late fines, defaulter list and reminders** (R1-FEE-1 to 4). Live since 2 Jan 2027, with migration 0022.
  - A fee plan can be split into up to 12 payments, each with its own amount and due date.
  - Late fine per school: fixed, or per day with a maximum, with extra days allowed. It is worked out live, stops the day the fee is paid, and comes back if a cheque bounces. The office can waive it with a reason.
  - "Who hasn't paid": by class, to print, open in Excel or remind. The reminder is shown before it is sent, families can be left out, and the list shows which ones arrived. Reminders only go out once `FIREBASE_SERVICE_ACCOUNT` is in Render.
  - Last year's dues can now be collected, and parents see them, after a student moves up.
  - Fixed: the first bill and the first receipt of a school's second year would have failed, because numbering started again from 00001. New numbers carry the year, like `RCT/2027-28/00001`. A school that already has receipts keeps its old style until its next year.
  - Concessions and corrections: live since 2 Jan 2027.
    - The school names its concessions: a percentage of each bill, or a fixed amount for the year. The office gives one to a student, on all fees or one, with a reason. Fee setup lists everyone who has one.
    - A fee plan can be corrected after it is saved, and bills sent by mistake can be taken back from a class or a student, with a reason.
    - The effect on bills is shown before anything is saved. A bill with any money paid on it never changes.
    - Fixed: a fixed concession on all fees came off every kind of fee and every plan. Now it comes off once for the year.
    - Concessions are for one school year and are given again after students move up. Parents are not alerted when a bill changes.
- [x] **D4 Alerts that arrive** (R1-MSG-1 to 3, R1-NOT-1). Live since 2 Jan 2027, with migration 0023.
  - "Alerts sent" in the menu: for any day, who was not reached and their phone number, absences first. It also names absent children whose parents have no sign-in. Each notice has its own "Who got it", for teachers too.
  - Quiet hours, 9 pm to 7 am unless the school changes them. Absences, payments, leave, cover and urgent notices still go at once.
  - WhatsApp for parents without the app. Only BlackPrism can switch it on, because BlackPrism pays, and there is a daily limit. The principal chooses which alerts and the language (English, Bengali or Hindi; Meta has no Nepali).
  - A parent who replies STOP gets no more, and the office can switch it off for a parent on the student's page.
  - No SMS for now: Indian SMS needs its own registration (DLT), and WhatsApp covers the same parents.
  - [ ] `FIREBASE_SERVICE_ACCOUNT` in Render, for alerts in the app.
  - [ ] Meta approves the messages in `docs/WHATSAPP-TEMPLATES.md`. Start with the two about absence, in English.
  - [ ] A Bengali and a Hindi speaker check those versions first.
  - [ ] `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN` in Render, then the webhook `https://edunova-api-5sio.onrender.com/webhooks/whatsapp` in the EduNova app at Meta, subscribed to `messages`.
  - [ ] Meta finishes BlackPrism's business verification (in review on 2 Jan 2027). Until then: 250 different people a day, sign-in codes included.
  - [ ] Parents agree to WhatsApp messages on the admission form.
- [x] **D5 Staff attendance** (R3-2). Live since 2 Jan 2027.
  - The office marks each day on the website, or today from the principal's app. Approved leave is filled in.
  - A teacher marked absent shows up under "Classes with nobody to take them", and is not offered as cover. One who comes in after all gets their classes back.
  - Leave approved afterwards turns the days already marked absent into leave.
  - A month sheet with days worked, for Excel. A half day counts as half. A mark older than 48 hours changes only with a reason.
  - Everyone sees their own month, on the website and in the app.
  - Nobody checks themselves in: without a place or a fingerprint it proves nothing. That comes with biometric devices (R4-6).
- [ ] **D5b Payroll** (R3-3). Waiting for an accountant to sign off:
  - [ ] Which staff are under PF, ESI, professional tax and TDS, and at what rates.
  - [ ] The salary parts the school pays (basic, DA, HRA, others) and how a day's pay is worked out for absence.
  - [ ] Which leave is paid, and how many days a year.
  - [ ] A payslip and a salary sheet the school uses today, to match.
- [x] **D6 Marks from Excel**, and Excel student import (R1-IMP-1). Live since 2 Jan 2027.
  - Marks: a teacher gets the class as an Excel sheet, or uses their own list, and the marks fill in on the screen. Nothing is kept until they press Save marks.
  - A sheet made for another exam, subject or class is refused. A row whose roll number and name don't match is left out and listed.
  - Students: an `.xlsx` or CSV file as the school keeps it, with its columns matched on screen. Every mistake is listed with its row, and the file can be downloaded with the mistakes marked.
  - Brothers and sisters share one parent. A mobile number that belongs to someone with another name is pointed out before anything is saved.
  - The file is read on the person's own computer and is not stored.
  - Old dues and fee plans from Excel: live since 2 Jan 2027. Open Fees, Fee setup.
    - Old dues: one row for each student with the admission number and the amount. Each becomes an ordinary bill, so it is collected, reminded about and shown to the parent. Concessions and late fines leave it alone.
    - Fee plans: the school's own chart, one row for each class and one column for each fee. A class that pays in parts has a row for each payment. Nobody is billed until the office bills the class.
    - Every mistake is listed with its row, the total is shown to compare with the school's own, and all of it is saved or none. The same dues or plan cannot come in twice. A file of old dues can be taken back, except what families have started paying.
    - An amount paid in advance is pointed out and left out: EduNova does not keep advances.
- [x] **D7 Lesson plans** the teacher writes and the principal reviews (new). Live since 2 Jan 2027, with migration 0024.
  - One plan for each subject in each class, week by week: what they will learn, and how. The same plan can go to several classes at once.
  - The principal approves it or asks for a change in writing. The teacher gets an alert, changes it and sends it again.
  - A plan that was changed after the principal opened it can't be approved unread.
  - The principal also sees which classes have no plan for the week. Drafts stay private to the teachers of that subject.
  - On the website and in the app. Parents and students don't see plans.
  - Not yet: files on a plan, and marking what was really taught.
- [x] **D8 Certificates and ID cards** (R2-4). Transfer and bonafide certificates with their own numbers, a register, and student ID cards with a photo. Live since 2 Jan 2027, with migration 0025.
  - Only the principal's office can issue one. It can't be edited afterwards, only cancelled with a reason, and the number is not used again.
  - Unpaid fees are shown before issuing but never stop a transfer certificate and are not printed on it (RTE Act 2009, section 5).
  - The school should compare the printout with its own form: the CBSE and West Bengal layouts could not be confirmed from official pages. Extra lines can be added for anything missing.
  - The school fills in its board, affiliation number and UDISE code once, in School setup.
  - Later: staff ID cards, parents asking for a certificate from the app.
- [x] **Government records** (R2-5). UDISE+, APAAR and CBSE. Live since 2 Jan 2027, with migration 0026.
  - None of the three takes a file made by other software, so EduNova gives the answers in the form's order with its codes. UDISE+ is typed on its own pages (its "import" moves one student at a time). CBSE takes only the Excel file a school downloads after signing in, for Classes 9 and 11; Classes 10 and 12 are typed.
  - The office sees which students have gaps, class by class, and fills them in one by one or all at once in Excel, with lists to pick from in the cells. The file is checked first and saved whole or not at all.
  - An end-of-year list with each student's result, marks and days attended, for the "Progression" page of UDISE+.
  - A CBSE list for Classes 9 to 12 that points out short forms, titles and repeated names before they are printed on a certificate.
  - Aadhaar numbers are not stored. Disability details are for the office only, and each time they are read or downloaded is recorded.
  - It follows the official 2025-26 form, the newest found. Compare it with the 2026-27 form when a school has it. The list is in `api/src/modules/government/fields.ts`.
  - [ ] Banglar Shiksha: no official format could be found. Needs a sample from a school's own sign-in.
  - [ ] Ask a school for CBSE's Class 9 and 11 Excel file, so EduNova can fill that exact file.
  - Left out: the parts for government and aided schools (4.3) and vocational courses (4.4).
- [x] **D9 A screen showing who changed what.** Live since 2 Jan 2027, with migration 0027.
  - "Change history" in the menu for the principal and super admin: who, when, and what it was before and after. Also a "History" button on each student's page.
  - One press of Save is one line. A register of forty children opens up to show each child.
  - It can be narrowed to a subject (fees, marks, attendance and so on), a person or a day. Sign-ins and opened private details have their own lists.
  - Kept from now on too: parents' numbers, fee plans, exam papers' full marks, grades, notices, school details and payment reversals. Changes to these before migration 0027 were not recorded.
  - Passwords and sign-in secrets are never in it. Medical notes and disability details are said to have changed, without showing them.
  - Checked with 440,000 entries, about a year of a 2,000-student school: a page takes about 0.01 seconds on a laptop.
  - Later: in the app, and a copy for Excel.

## Phase 2: Pilot school

- [x] **Mobile app on live data:**
  - [x] Parent data API: children, attendance, notices, fees, receipts.
  - [x] App sign-in through `/auth/otp/request` and `/auth/otp/verify` with `client: "app"` and a bearer token.
  - [x] Sample data and the sample banner are gone; `mobile/lib/data.dart` now reads the live API.
  - [ ] Try it on a phone as a real parent (needs a parent in the demo school).
- [x] **Teacher side of the app** ([design](TEACHER-MODULE.md)):
  - [x] Classes, attendance (also with no signal), marks, class notices, switch to "my children".
  - [x] Server rules: teachers write only to their own classes and enter marks only for their own subject; a family sees only its own child's results.
  - [x] Tested end to end in the iPhone simulator on a local server.
  - [x] Tried on an Android phone as a real teacher, on the live school: attendance (also with no signal), homework, marks, notices, timetable, leave, languages.
  - [ ] Native speakers check the Bengali, Hindi and Nepali wording.
- [x] Separate dashboards per role. Teacher: own classes, today's registers, marks still to enter. Accountant: daybook and dues. Principal: reports and unmarked classes, not data entry.
- [x] **Office setup on the website:** staff details and teaching assignments, class teachers, parents on a student, fee types and plans, billing a class, periods, office phone, next school year and moving classes up.
- [x] **Homework, timetable, cover and staff leave** on the website and in the app.
- [x] **Parents:** homework, timetable, results, "Call the school office", and their own pages on the website.
- [ ] **Online fee payment with Razorpay** (built: the server makes the order, Razorpay's message confirms it, one receipt for each payment):
  - [x] Tested against a stand-in for Razorpay; the real payment window opens under the site's security rules.
  - [x] Database changes 0017 and 0018 applied and the API deployed.
  - [x] `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in Render: test keys, 2 Jan 2027. Live keys come with Phase 3.
  - [x] Webhook in Razorpay (test mode) to `https://edunova-api-5sio.onrender.com/webhooks/razorpay` for `payment.captured`, `payment.failed` and `order.paid`.
  - [x] Online payment switched on under Fee setup, in test mode.
  - [ ] The school's linked account (`acc_…`) entered under Fee setup. Only needed for live payments.
  - [x] Pay once in test mode on the website: ₹10 on 2 Jan 2027, one receipt, and the server accepted Razorpay's message.
  - [ ] Pay once in test mode on a phone.
  - [x] A fee receipt that can be printed or saved as a PDF, for the office (two copies on one A4 sheet) and for parents on the website. Needs the next API deploy.
  - [ ] The same receipt in the phone app, which still shows only the number, date and amount.
- [ ] Decide how long people stay signed in at real schools, and make it a per-school setting if it differs from the demo.
- [x] Supabase's own web API can no longer reach any table (database change 0019).
- [ ] **Phone alerts with Firebase** (built: absence, homework, notices, results, fees, leave, cover):
  - [ ] `FIREBASE_SERVICE_ACCOUNT` in Render. Google's rule "Disable service account key creation" (`iam.managed.disableServiceAccountKeyCreation`) blocks making the key; the company's Google administrator must turn it off for the EduNova project, make the key, then turn it back on.
  - [x] `google-services.json` in `mobile/android/app/` and a new Android build installed. The file is not kept in this public repository.
  - [ ] See an absence alert arrive on a real phone.
  - [ ] iPhone alerts need an Apple developer account.
- [x] Privacy, terms, refund and contact pages, which Razorpay requires.
- [ ] Have a lawyer read those pages before a paying school signs.
- [x] Fix `npm audit` findings: none left in the API; 4 moderate ones remain in the website's development tools.
- [x] Uptime check every hour (`.github/workflows/keep-alive.yml`); GitHub emails when it fails.
- [x] Backup script that proves the backup restores: `scripts/backup-and-verify.sh`, tested on a local database.
- [ ] Run that script on the live database (needs its password), then weekly.
- [ ] Error tracking (needs a Sentry account).
- [ ] Remove the `smoke-school` and `other-school` test tenants (needs a yes).

## Phase 3: Public launch

- [ ] Paid Render instance, so the API never sleeps.
- [ ] Google Play: developer account, signed release, listing, data-safety form.
- [ ] Apple: organisation enrolment with the D-U-N-S number, TestFlight, App Store review.
- [ ] Razorpay live mode after a real ₹1 payment and refund test.
- [x] Load test: about 1,000 parents paying in the same hour. Done 2 Jan 2027 on a copy, with a stand-in for Razorpay and the real 60 ms between server and database. In every run that finished, each payment had one receipt, with no gaps and no wrong balances.
  - 1,000 spread over an hour: works, about 7 s of waiting per parent on the free server.
  - 100 in one minute: works but slow, about 6 s of waiting, and up to 30 s on the free server's small processor.
  - 1,000 in one minute: fails as hosted today. With the server beside the database: about 1 s each. So B1 comes before the first big fee day.
  - Fixed on the way: fewer trips to the database per payment, and the request limit now counts each person, not everyone on one Wi-Fi or phone network. Live since 2 Jan 2027.
- [x] Sign-in limit: WhatsApp-code sign-in now allows 60 requests in 5 minutes for one address, about 30 people (was 10, about 5 people). Password sign-in stays at 10. Each number still gets 5 codes an hour, and 5 wrong tries end a code. Live since 2 Jan 2027.
- [x] Load test: the 8:30 register, mark entry and results day. Done 2 Jan 2027 on a copy with 1,200 children, 40 classes and 40 teachers. Every child was marked once as the teacher marked them, no absence alert was repeated, and every parent saw only their own child. Times below are for the free server, then with the server beside the database.
  - 40 teachers in one minute, two classes each: saving a class takes about 1.3 s, then 0.1 s.
  - 40 teachers saving marks in one minute: about 1 s. Not measured beside the database.
  - Results, 100 parents in one minute: about 1.4 s of waiting each. 200: about 4 s. 300: about 24 s.
  - Results, 1,000 parents in one minute: too many as hosted today, even with a faster processor. Beside the database: about 0.1 s each. So B1 also comes before the first big results day.
  - Until then: publish one class at a time, some minutes apart.
  - Fixed on the way: a whole class is saved in one trip to the database, not one per child, and sending alerts to a whole school no longer holds up the people using it. Live since 2 Jan 2027.

## Phase 4: Grow

- [ ] Onboard a second school with no code changes.
- [x] Principal reports: fee collection and attendance trends. Live since 2 Jan 2027. Open Trends in the menu. The accountant sees the fees half.
- [ ] Student sign-in for older classes, if schools want it.
