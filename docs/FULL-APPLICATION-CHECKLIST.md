> **Superseded (15 Dec 2026):** the current plan and live checklist are in [MASTER-PLAN.md](MASTER-PLAN.md). This file is kept for history.

# EduNova / BlackPrism — full application checklist

_Baseline: 15 Dec 2026. Based on this repository, the two new research PDFs, and the Siliguri lead tracker. This is the execution checklist for an admin web app and parent/teacher apps on Android and iOS. A checked item means it exists in the current code; it does not mean it is production approved._

## Product judgment

The current MVP is a credible **school-office core**. It has a real API, PostgreSQL, tenant isolation, audit records, scoped roles, and database-backed fee/attendance/exam/notice workflows. Its strongest feature is that money and historical records are handled carefully. The web build works; it is not a static mockup.

It is **not yet the April 2027 product described in the competitor plan**. That plan's central parent experience—online payment, payment-status recovery, mobile access, delivery of notices, and receipts—is absent. Calling the current build "MVP complete" is accurate only for the older office-focused scope. Treat the new plan as a scope change, not a reason to rewrite the working core.

The target date is conditional. Do not promise an April launch until a pilot school, gateway contract, messaging provider, data sample, and mobile distribution accounts are in place. Start app-store preparation early; [Google Play testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465) can add a minimum testing period for new personal accounts, and [Apple requires app review](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/).

## Current baseline

| Area | Current status | Evidence / gap |
|---|---|---|
| Web admin | Built | Vue routes for school setup, students, staff, attendance, notices, exams, fees, dashboard |
| Backend and database | Built | Fastify API, 14 migrations, tenant RLS, audit, RBAC |
| Authentication | Built for web | Session cookies, password reset email path, TOTP; mobile token/session design is still needed |
| Students and guardians | Built for office | CRUD, enrolment, promotion, CSV import, guardian links and consent; no parent onboarding or child switcher |
| Fees | Built for manual collection | Structures, concessions, invoices, receipts, reversals, daybook, outstanding; one full-payment instalment only |
| Attendance | Built for daily web register | Corrections and reports; no mobile offline queue or parent absence alerts |
| Notices | Built in app | Targeting, publish, read receipts; no push, WhatsApp/SMS, delivery status, attachments or search |
| Exams | Built for marks and results | State machine and published snapshot; no report-card PDFs or board formats |
| Android / iOS | Not started | No mobile project in repo |
| Online payments | Not started | No gateway order/webhook/settlement/reconciliation flow |
| Tally export | Not started | No voucher export |
| Operations | Incomplete | CI exists, but current browser/accessibility checks and dependency audit fail |

Verification on 15 Dec 2026: frontend and API build and lint; 28 frontend tests, 208 API tests, and schema/tenant tests pass. Browser suite: 15 passed, 14 failed, 1 skipped. Thirteen failures are accessibility scans (mostly contrast; setup also has unnamed controls). The exam journey assertion expects an admission number that the result table does not display. `npm audit` reports 7 high and 1 critical finding in each package; severity counts are from the local dependency trees and need a dependency-by-dependency fix review. No production deployment, backup restore, payment settlement, or school UAT was verified by these checks.

## Platform and architecture decisions

- [ ] Keep Vue 3 for the admin web app and Fastify/PostgreSQL for the shared backend unless a measured limitation requires a change. The research PDF proposes React/NestJS, but replacing working systems would consume launch time without delivering a parent workflow.
- [ ] Build parent and teacher apps from shared Flutter packages, with distinct role-based navigation and release identities if schools want separate store listings. Flutter supports [Android and iOS deployment](https://docs.flutter.dev/reference/supported-platforms).
- [ ] Decide whether a responsive parent web portal is also required. Recommended: yes, for parents who cannot install an app and for payment links opened from messages.
- [ ] Define a versioned API contract shared by web and mobile; generate or validate clients against it. Add mobile-safe authentication, device registration, logout/revocation, and tenant selection without weakening current row scope.
- [ ] Keep school data in one backend and database; every new table, queue job, webhook, export, and storage object must carry tenant scope and audit attribution.
- [ ] Choose one payment gateway and one messaging provider after a pilot school confirms fees, settlement account, receipt rules, and message templates. Record vendor agreements and costs.
- [ ] Decide supported languages for launch (at least English; validate Bengali, Hindi and Nepali demand with pilot users), school branding, Android minimum version, iOS minimum version, and accessibility targets.

### Critical path for the first pilot

1. Confirm a pilot school and obtain its fee schedule, bank settlement details, sample student spreadsheet, Tally import sample and notice templates.
2. Stabilise the existing web app and choose gateway/messaging providers while designing the parent/teacher mobile flows.
3. Implement guardian login and billing read APIs, then gateway orders/webhooks and settlement reconciliation. Exercise money movement end to end before building convenience screens around it.
4. Build the Flutter parent payment/receipt path and teacher attendance/notice path for Android and iOS; add push and fallback delivery with observable status.
5. Import pilot data, run a complete parallel billing cycle, resolve differences, train staff, then submit mobile builds and open live access.

The gateway, school bank account, guardian identity rules and sample Tally file are external dependencies. If they arrive late, the launch date moves; receipt correctness and reconciliation do not become optional.

## Release 0 — make the existing core dependable

- [ ] Fix all browser journey failures and rerun the production-build Playwright suite.
- [ ] Fix WCAG AA findings on every current screen, including contrast, control names and form labels; keep axe checks in CI.
- [ ] Resolve high/critical dependency findings or document verified non-applicability with an approved exception; make the CI audit gate green.
- [ ] Add a real restoration exercise for automated, off-site backups; record recovery time and data-loss targets.
- [ ] Verify deployment settings, tenant role/RLS, email delivery, monitoring, alert routing, incident runbook, and staged rollback in a production-like environment.
- [x] Run a load test for fee deadlines, attendance marking and result publication; tune database pool and API limits from measurements. Done 2 Jan 2027; figures in `LAUNCH-CHECKLIST.md`. The targets are met only with the server beside the database (B1).
- [ ] Reconcile README, architecture, deployment and production-plan claims with the current code. In particular, CI now exists, email is wired, and staff attendance and leave work on the website and in the app.

## Release 1 — school-year launch: web, Android and iOS

### School setup and onboarding

- [x] School sessions, classes, sections, subjects, student/staff records, guardians, enrolment and promotion are backed by the API.
- [x] Student CSV dry run and all-or-nothing import exist.
- [ ] Add Excel (.xlsx) student, guardian and fee-structure import with column mapping, duplicate detection, error workbook, dry run, and before/after reconciliation signed by the school.
- [ ] Add guardian account invitation, identity verification, consent capture and withdrawal flow; test sibling linking and disputed guardianship.
- [ ] Add private document upload and permissioned download for student and school records, with retention rules.

### Fees and online payment

- [x] Manual billing, payment collection, receipts, reversals, daybook and outstanding report exist.
- [ ] Add multiple instalments, due-date rules, configurable fines and approved fee adjustments. Test partial payment and year/session rollover.
- [ ] Add parent bill, fee breakdown, dues and receipt history in the mobile apps and responsive web portal. One guardian can switch between all linked children.
- [ ] Create server-side gateway orders tied to an invoice and school-owned settlement account. Display any convenience fee before payment; settle funds directly to the school.
- [ ] Verify gateway callbacks and webhooks, store provider event IDs, handle duplicates and out-of-order events, and issue exactly one ERP receipt per successful payment. Gateway documentation calls for [signature verification and duplicate-event handling](https://razorpay.com/blog/payment-gateway-testing).
- [ ] Show pending/failed/succeeded/refunded states to parent and office. A failed browser redirect must not imply a failed payment.
- [ ] Reconcile gateway transactions, settlements, ERP receipts, reversals and bank credits daily; flag unresolved differences and give staff a resolution queue. Test failed-but-debited, duplicate webhook, timeout and refund cases.
- [ ] Add printable defaulter list, reminder rules, approval/preview, opt-out/consent handling, and delivery results.
- [ ] Export daily fee receipts and reversals as Tally-compatible vouchers; prove a round trip with the pilot accountant and prevent duplicate imports.

### Parent and teacher experience

- [ ] Parent Android app: secure sign-in, child switcher, dues/payment/receipts, notices, attendance, account help and language choice.
- [ ] Parent iOS app: same essential workflows and data as Android; validate gateway checkout and receipts on real devices.
- [ ] Teacher Android app: assigned classes, daily attendance, draft/publish class notices, delivery/read status, and correction request flow.
- [ ] Teacher iOS app: same essential workflows and data as Android.
- [ ] Allow a teacher to prepare attendance offline, then sync with conflict detection and explicit confirmation. Never silently overwrite a newer register.
- [ ] Add full-text notice search, attachments, read status, and accessible notification deep links.
- [ ] Deliver push messages plus configured WhatsApp/SMS fallback, with per-recipient attempt/delivery status and retries. Configure Android and iOS push separately; [FCM's Flutter setup](https://firebase.google.com/docs/cloud-messaging/flutter/get-started) describes the iOS APNs setup.
- [ ] Send receipts and absence notices through approved templates. Ensure consent, recipient verification, quiet hours, message cost visibility and a way to correct bad phone numbers.

### Launch acceptance gate

- [ ] Pilot school's full student list and fee structure import and reconcile within one working day.
- [ ] A parent completes a real low-value payment on Android and iOS; the correct school receives settlement, one receipt is issued, and a notification arrives within the agreed service target.
- [ ] Accountant imports a real daily Tally file and confirms totals against the ERP daybook and bank/gateway records.
- [ ] Office can see notice delivery/read results and resolve failed deliveries; measure the plan's 95%-within-5-minutes goal on pilot traffic.
- [ ] Pilot runs at least one full billing cycle in parallel with its existing process with zero unexplained fee differences and written school sign-off.
- [ ] Publish privacy terms, school processing agreement, support terms, retention/deletion process and incident contacts after professional review.
- [ ] Release Android through Play testing/production tracks and iOS through TestFlight/App Review; provide reviewer accounts and support contacts. Test on physical low-end Android and current iPhone devices.

## Release 2 — academics and compliance

- [x] Basic exam papers, bounded marks, publication state and result snapshots exist.
- [ ] Add grading/weighted term aggregation, report-card PDFs, admit cards and school-approved CBSE/ICSE/WBBSE layouts.
- [ ] Add homework/diary with attachments, teacher publishing, parent acknowledgement and search.
- [ ] Add timetable, substitutions, teacher/class conflict checks and mobile views.
- [ ] Add TC, bonafide and ID-card generation with templates, approval and audit trail.
- [ ] Build UDISE+, APAAR, CBSE and Banglar Shiksha exports only from current official specifications and school-validated samples; version each export format. (UDISE+, APAAR and CBSE done from the official forms; Banglar Shiksha waits for a school's sample.)
- [ ] Add principal analytics: collection trend, dues, attendance, academic outcomes and exportable drill-down, scoped by school/branch.

## Release 3 — admissions and operations

- [ ] Add admissions enquiry CRM, follow-ups, online application, document review, application payment and conversion into a student record.
- [x] Complete staff attendance, leave request/approval and staff self-service on web/mobile.
- [ ] Add payroll only after school-specific statutory and accounting requirements are signed off; reconcile payslips and exports with the accountant.
- [ ] Add transport routes/stops/riders/fees, then GPS and boarding alerts after choosing a hardware/provider contract.
- [ ] Add school website/CMS connected to approved notices and admissions; keep public content separate from private student data.

## Release 4 — wider feature parity, ordered by paying demand

- [ ] Library catalogue, loans, returns, fines and parent/student view.
- [ ] Inventory, assets, expenses and purchasing controls; export accounting entries to Tally.
- [ ] Hostel, infirmary, visitors and gate passes, each with role limits and sensitive-data audit.
- [ ] LMS: learning resources, quizzes, assignments and question bank, with storage and moderation limits.
- [ ] Gateway-backed autopay/credit instalments only after repayment, dispute and settlement rules are agreed with a regulated partner.
- [ ] Biometric/RFID device integration with consent, fallback attendance method and device failure handling.
- [ ] Multi-branch management, consolidated reports and branch-level permissions, proven through cross-branch isolation tests.

## Cross-platform definition of done for every feature

- [ ] A school user confirms the workflow and sample output before implementation.
- [ ] API validation, permissions, tenant isolation, audit, idempotency and migration/rollback are covered where relevant.
- [ ] Web, Android and iOS surfaces required for that feature are implemented; empty, loading, offline and error states are understandable.
- [ ] Tests cover money/marks edge cases, role misuse, sibling/tenant isolation, and a real device path where relevant.
- [ ] Accessibility, localisation, low-bandwidth behaviour and notification permission denial are checked.
- [ ] Support documentation, monitoring, operational runbook and commercial scope are updated.

## Commercial and delivery work

- [ ] Pick 1–2 pilot schools from the lead tracker after verifying contacts, current vendor, student count, board, fee workflow and willingness to run in parallel. The tracker is research, not validated pipeline; outreach statuses are blank.
- [ ] Interview office staff, accountant, teachers and parents separately. Capture actual fee receipts, Tally import examples, attendance registers, notices and board report cards before fixing designs.
- [ ] Replace the old pricing sheet and proposal exclusions. They currently treat gateway, messaging and mobile as separately quoted, while the new Core plan includes them. Decide one published package matrix and state gateway/message charges clearly.
- [ ] Assign owners and dependencies for gateway, messaging, Flutter, web/API, QA, design, school onboarding and support. Review progress weekly against the acceptance gates above.
- [ ] Re-estimate dates after the pilot's data and integrations are known. Keep release scope fixed for the April pilot; move optional features to later releases rather than reducing payment or privacy checks.
