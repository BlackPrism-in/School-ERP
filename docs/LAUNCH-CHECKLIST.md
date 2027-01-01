# EduNova launch checklist

Live at https://schooldemo.blackprism.in. Last updated 1 Jan 2027.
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
- [ ] Store recovery codes scrambled (hashed) instead of as readable text in the database.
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
- [ ] Put the API and the database in the same region: Render is in Singapore, Supabase in Mumbai, and the dashboard takes about 2 s.
- [ ] Delete the stale `api.schooldemo` DNS record and the old EduNova project in the other Vercel account.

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
  - [ ] Try it on an Android phone as a real teacher (needs a teacher in the demo school).
  - [ ] Native speakers check the Bengali, Hindi and Nepali wording.
- [x] Separate dashboards per role. Teacher: own classes, today's registers, marks still to enter. Accountant: daybook and dues. Principal: reports and unmarked classes, not data entry.
- [x] **Office setup on the website:** staff details and teaching assignments, class teachers, parents on a student, fee types and plans, billing a class, periods, office phone, next school year and moving classes up.
- [x] **Homework, timetable, cover and staff leave** on the website and in the app.
- [x] **Parents:** homework, timetable, results, "Call the school office", and their own pages on the website.
- [ ] **Online fee payment with Razorpay** (built: the server makes the order, Razorpay's message confirms it, one receipt for each payment):
  - [x] Tested against a stand-in for Razorpay; the real payment window opens under the site's security rules.
  - [x] Database changes 0017 and 0018 applied and the API deployed.
  - [ ] `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in Render, test keys first.
  - [ ] Webhook in Razorpay to `https://edunova-api-5sio.onrender.com/webhooks/razorpay` for `payment.captured`, `payment.failed` and `order.paid`.
  - [ ] The school's linked account (`acc_…`) entered under Fee setup, and online payment switched on.
  - [ ] Pay once in test mode on the website and once on a phone.
- [ ] Decide how long people stay signed in at real schools, and make it a per-school setting if it differs from the demo.
- [x] Supabase's own web API can no longer reach any table (database change 0019).
- [ ] **Phone alerts with Firebase** (built: absence, homework, notices, results, fees, leave, cover):
  - [ ] `FIREBASE_SERVICE_ACCOUNT` in Render.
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
- [ ] Load test: about 1,000 parents paying in the same hour.

## Phase 4: Grow

- [ ] Onboard a second school with no code changes.
- [ ] Principal reports: fee collection and attendance trends.
- [ ] Student sign-in for older classes, if schools want it.
