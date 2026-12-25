# Teacher module: what it includes and how it works

Last updated: 25 December 2026

Teachers use EduNova for a few minutes at a time, on a phone, often with a weak signal. So the module is built
around four short jobs: mark attendance, enter marks, send a notice to a class, and (next) give homework.

## 1. What other school apps offer

From vendor pages and app store listings, read in December 2026. These are the vendors' own claims; we have not
used the products. A blank means we did not see it mentioned, not that it is missing.

| Feature | [Entab](https://entab.in/mobile-application.html) | [Teachmint](https://teachmint.com/homework-app) | [Fedena](https://fedena.com/feature-tour/employee-teacher-login) | [MyClassboard](https://myclassboard.com/blog/?p=2640) | [Edunext](https://apps.apple.com/us/app/id6443792390) | EduNova |
| --- | --- | --- | --- | --- | --- | --- |
| Attendance on the phone | Yes | Yes | Yes | Yes | | **Built** |
| Attendance with no signal | | | | | | **Built** |
| Marks entry | Yes | | | Yes | Yes | **Built** |
| Message to a class | | | | Yes | | **Built** (notices) |
| Homework or class diary | Yes | Yes | | Yes | Yes | Next |
| Timetable, next class | | | Yes | | | Planned |
| Staff leave | Approvals | Yes | Yes | Yes | Yes | Planned |
| Lesson plans | Yes | | | | | Later |
| Chat with parents | | | | Yes | | Not planned |

What we took from this:

- **Homework is the biggest gap.** Four of the five offer it, so it comes next.
- **Working without a signal is our advantage.** We found it claimed only by smaller products
  ([Schoolites](https://schoolites.com/school-attendance-software), [OnePlaceHQ](https://oneplace.pages.dev/in/school/)).
- **Teachers complain about being logged out and failing to log in** in government attendance apps
  ([Tribune](https://www.tribuneindia.com/news/punjab/real-time-attendance-app-marred-by-glitches/)). EduNova uses a
  WhatsApp code, no password, and keeps the teacher signed in until they sign out or stop using it for 90 days.
- **No open chat.** It brings messages at all hours and needs moderation. Class notices cover the need.

To watch: press reports say West Bengal plans face-recognition attendance in government and aided schools from
2 January 2027 ([Education Post](https://educationpost.in/news/education/schools/west-bengal-biometric-attendance-schools-january-2-2027)).
They do not mention private schools, and we have not found the official order.

## 2. What a teacher can do

| Job | App | Website | Status |
| --- | --- | --- | --- |
| See my classes today and what is left to do | Yes | Yes | Built |
| Mark attendance, today | Yes, also with no signal | Yes | Built |
| Change attendance within the school's edit window | Today's only | Yes | Built |
| Enter marks for my own subject | Yes | Yes | Built |
| Send a notice to one of my classes, and take it down | Yes | Yes | Built |
| Switch to "my children" if I am also a parent | Yes | | Built |
| Give homework | | | Release 2 |
| See my timetable and substitutions | | | Release 2 |
| Ask for leave | | | Release 3 |

## 3. Who is allowed to do what

The server checks every rule. Hiding a button in the app is only for convenience.

| Action | Rule |
| --- | --- |
| See students and registers | Classes they teach, or are class teacher of |
| Mark attendance | Same classes. After the edit window (48 hours by default) only the office can correct it |
| Enter marks | Only the subject they are assigned in that class, and only while the exam is open for marks |
| See exam results | Teachers: their classes. Parents: their own child. Office: everyone |
| Write a notice | Only to their own classes. School-wide notices are for the office |
| Edit or take down a notice | Only their own |

Access follows **teaching assignments**, which the office sets on the website. A teacher without one sees an
explanation, not an empty screen.

## 4. Attendance with no signal

1. On opening, the app saves today's classes and student lists on the phone.
2. Everyone starts as present. The teacher taps who is absent, checks the names, and sends.
3. The register is saved on the phone **before** it is sent, so closing the app loses nothing.
4. With no signal the class says "Saved on this phone". The app tries again every 30 seconds while open, and
   whenever it is opened again. It does not send while closed.
5. If someone changed the same register meanwhile, nothing is overwritten. The teacher chooses "Use theirs" or
   "Send mine".

How clashes are detected: the server gives each register a version. The app sends back the version it started
from; if it no longer matches, the server answers `register_changed`. Sending the same marks twice counts as
already saved, so a lost reply never looks like a clash.

Saved data sits in the phone's secure storage and is wiped on sign-out or when someone else signs in. Signing out
with an unsent register asks first.

Marks and notices need a signal. If saving fails, everything typed stays on the screen.

## 5. How it is built

```
Flutter app (one app: parent and teacher)
  main.dart              after sign-in, picks teacher or parent from the account's roles
  teacher.dart           tabs: Classes, Marks, Notices, More
  teacher_register.dart  attendance          teacher_marks.dart  marks
  teacher_data.dart      server calls, saved copies, unsent registers
        |  HTTPS, session token
Fastify API, checks role + class + subject on each request
        |
Postgres, each school separated by row-level security, every change audited
```

| Call | Used for |
| --- | --- |
| `GET /auth/me` | Roles, to pick the teacher or parent side |
| `GET /dashboard/summary` | Today's classes, counts, holiday |
| `GET`, `POST /attendance/register` | Read and save a register, with `version` / `baseVersion` |
| `GET /teacher/papers` | Papers this teacher still has to mark |
| `GET`, `POST /exams/subjects/:id/marks` | Mark sheet |
| `GET`, `POST /notices`, `PATCH /notices/:id`, `POST /notices/:id/publish` | Class notices |

## 6. What comes next

### Homework (Release 2, next)

- Teacher: pick class and subject, write it, set a due date, optionally attach a photo or PDF.
- Parent: sees it under Today and taps "Seen". The teacher sees how many families have seen it.
- New tables: `homework` (section, subject, title, body, due date, created by) and `homework_seen`
  (homework, enrolment, who, when). Files use the existing `document` table and need private storage first.
- Rule: same as marks, only the subject they teach in that class.
- No online submission or grading at first. Most work here is on paper.

### Timetable and substitutions (Release 2)

- `period` exists already. New: `timetable_entry` (section, weekday, period, subject, staff) and `substitution`
  (date, entry, covering staff).
- A substitute gets access to that class for that day only.
- Allows attendance per period; `attendance_record.period_id` is already there.

### Leave and staff attendance (Release 3)

- `leave_request` and `staff_attendance` exist already; they need API routes and screens.
- Approving leave shows the office which periods need cover.

### Not planned for now

Lesson plans, question banks, online classes, open chat. We will add one when a paying school asks for it.

## 7. Known limits

- The app marks today only. Earlier days are changed on the website.
- Parents see an absence in the app; the WhatsApp alert is not built yet.
- The Bengali, Hindi and Nepali wording is a first draft and needs a native speaker's check.
- Teacher screens were tested in the iPhone simulator against a local server, not yet on a real Android phone.
