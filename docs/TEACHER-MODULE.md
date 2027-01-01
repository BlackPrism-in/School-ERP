# Teacher module: what it includes and how it works

Last updated: 1 January 2027

Teachers use EduNova for a few minutes at a time, on a phone, often with a weak signal. So the module is built
around four short jobs: mark attendance, set homework, enter marks, and send a notice to a class. Around those sit
the timetable, cover for absent colleagues, and leave.

## 1. What other school apps offer

From vendor pages and app store listings, read in December 2026. These are the vendors' own claims; we have not
used the products. A blank means we did not see it mentioned, not that it is missing.

| Feature | [Entab](https://entab.in/mobile-application.html) | [Teachmint](https://teachmint.com/homework-app) | [Fedena](https://fedena.com/feature-tour/employee-teacher-login) | [MyClassboard](https://myclassboard.com/blog/?p=2640) | [Edunext](https://apps.apple.com/us/app/id6443792390) | EduNova |
| --- | --- | --- | --- | --- | --- | --- |
| Attendance on the phone | Yes | Yes | Yes | Yes | | **Built** |
| Attendance with no signal | | | | | | **Built** |
| Marks entry | Yes | | | Yes | Yes | **Built** |
| Message to a class | | | | Yes | | **Built** (notices) |
| Homework or class diary | Yes | Yes | | Yes | Yes | **Built** |
| Timetable, next class | | | Yes | | | **Built** |
| Staff leave | Approvals | Yes | Yes | Yes | Yes | **Built** |
| Lesson plans | Yes | | | | | **Built** |
| Chat with parents | | | | Yes | | Not planned |

What we took from this:

- **Homework was the biggest gap.** Four of the five offer it, so it came next after attendance and marks.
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
| Set homework with a photo, see how many families have seen it, change it, take it down | Yes | Yes, also PDFs | Built |
| See my timetable, and the cover I have been given | Yes, also with no signal | Yes | Built |
| Ask for leave, and cancel it | Yes | Yes | Built |
| Get an alert about cover and leave answers | Yes | | Built, needs the Firebase keys |

## 3. Who is allowed to do what

The server checks every rule. Hiding a button in the app is only for convenience.

| Action | Rule |
| --- | --- |
| See students and registers | Classes they teach, or are class teacher of |
| Mark attendance | Same classes. After the edit window (48 hours by default) only the office can correct it |
| Set homework | Only the subjects they teach in that class. A class teacher can read everything set for their class |
| Write a lesson plan | Only the subjects they teach in that class, this week or up to 8 weeks ahead. Teachers who share a subject share its plan |
| Take a register as cover | Only that class, only that day |
| Decide leave, arrange cover | The office |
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
  teacher.dart           tabs: Classes, Homework, Marks, Notices, More
  teacher_register.dart  attendance          teacher_marks.dart  marks
  teacher_homework.dart  homework            teacher_leave.dart  leave
  week.dart              timetable, shared with parents
  outside.dart           files, phone calls, the Razorpay window
  alerts.dart            phone alerts through Firebase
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
| `GET /lesson-plans/mine`, `POST /lesson-plans`, `PATCH`, `DELETE /lesson-plans/:id`, `POST …/take-back` | The teacher's plans for a week |
| `GET /lesson-plans`, `POST /lesson-plans/:id/review` | The principal: what waits, who has sent one, and the answer |
| `GET /homework/options`, `GET`, `POST /homework`, `PATCH`, `DELETE /homework/:id` | Homework |
| `POST /homework/:id/files`, `POST /files/:id/link` | A photo or PDF, and a five-minute link to open it |
| `GET /timetable/mine` | My week and my cover |
| `GET /leave/mine`, `POST /leave`, `POST /leave/:id/cancel` | Leave |
| `PUT`, `DELETE /devices` | Turn phone alerts on and off |
| `GET`, `POST /notices`, `PATCH /notices/:id`, `POST /notices/:id/publish` | Class notices |

## 6. How the newer parts behave

**Homework.** The teacher picks class and subject, writes it, sets a due date, and can add up to three photos or PDFs
of 4 MB each. Parents see it under Today and tap "We have seen this". There is no online submission or grading: most
work here is on paper. The place, time and owner a phone hides inside a photo are removed when it arrives. If a photo fails to send, the homework is already with families and only the photo is retried.

**Timetable and cover.** The office fills in each class's week on the website. When leave is approved, the office sees
which periods have no teacher and picks someone who is free. That teacher can take that class's register for that day.

**Leave.** The teacher asks and the office answers. Waiting leave can be cancelled; approved leave can be cancelled
until the day before it starts.

**Alerts.** Written in the same database transaction as the event and sent afterwards, so none is lost if the server
restarts. They carry the phone owner's language. Signing out removes the phone.

### Not planned for now

Question banks, online classes, open chat, attendance for each period. We will add one when a paying
school asks for it.

## 7. Known limits

- The app marks today only. Earlier days are changed on the website.
- Homework, marks, notices, leave and lesson plans need a signal. Only attendance works without one.
- One class cannot have two subjects in the same period, such as a split language group.
- The app adds photos only. PDFs are added on the website.
- Attachments are kept in the database, which counts towards its size limit.
- The Bengali, Hindi and Nepali wording is a first draft and needs a native speaker's check.
- Teacher and parent screens were tested in the iPhone simulator against a local server, not yet on a real Android phone.
