# EduNova launch checklist

Live at https://schooldemo.blackprism.in. Last updated 16 Dec 2026.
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
  - [ ] Add a phone number to WhatsApp Business.
  - [ ] Create the "edunova_login" authentication template: copy-code button, 5-minute expiry.
  - [ ] Put `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` in Render, then set `WHATSAPP_DRIVER=cloud`.
  - Until then, WhatsApp sign-in shows "not switched on yet" and moves to email + password.
- [ ] Owner sets a password through "Forgot password" (email) and turns on two-factor on the Security page.
- [ ] Make two-factor truly required for super admin and admin. Today it is a reminder banner only.
- [ ] Add a "Sign out everywhere" button for people who sign in only by WhatsApp and so never change a password.
- [ ] Staff form: make the mobile number the main field, with email optional.
- [ ] Fix the student page saying "Not enrolled in the current session" while showing the class.
- [ ] Use "Class" rather than "Grade" for Indian schools.
- [ ] Put the API and the database in the same region: Render is in Singapore, Supabase in Mumbai, and the dashboard takes about 2 s.
- [ ] Narrow the website's catch-all rewrite so missing files return 404.
- [ ] Delete the stale `api.schooldemo` DNS record and the old EduNova project in the other Vercel account.

## Phase 2: Pilot school

- [ ] **Mobile app on live data:**
  - [ ] Parent data API: children, attendance, notices, fees, receipts.
  - [ ] App sign-in through `/auth/otp/request` and `/auth/otp/verify` with `client: "app"` and a bearer token.
  - [ ] Delete `mobile/lib/data.dart` and the sample banner.
- [ ] Separate dashboards per role. Teacher: own classes, attendance, marks. Accountant: fee counter and dues. Principal: reports, not data entry.
- [ ] Razorpay: finish KYC (board resolution), then test mode with linked accounts and webhook-confirmed, paid-once fees.
- [ ] Privacy, terms, refund and contact pages, which Razorpay requires.
- [ ] Fix `npm audit` findings (21, including 1 critical).
- [ ] Error tracking, uptime alerts, and a tested database restore.
- [ ] Remove the `smoke-school` and `other-school` test tenants (needs a yes).

## Phase 3: Public launch

- [ ] Paid Render instance, so the API never sleeps.
- [ ] Google Play: developer account, signed release, listing, data-safety form.
- [ ] Apple: organisation enrolment with the D-U-N-S number, TestFlight, App Store review.
- [ ] Firebase push notifications for notices and fee reminders.
- [ ] Razorpay live mode after a real ₹1 payment and refund test.
- [ ] Load test: about 1,000 parents paying in the same hour.

## Phase 4: Grow

- [ ] Onboard a second school with no code changes.
- [ ] Principal reports: fee collection and attendance trends.
- [ ] Student sign-in for older classes, if schools want it.
