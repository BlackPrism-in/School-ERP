import 'dart:convert';

import 'package:edunova/alerts.dart';
import 'package:edunova/api.dart';
import 'package:edunova/data.dart';
import 'package:edunova/l10n.dart';
import 'package:edunova/onboarding.dart';
import 'package:edunova/principal.dart';
import 'package:edunova/principal_data.dart';
import 'package:edunova/teacher_data.dart';
import 'package:edunova/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'fake_principal.dart';

void main() {
  late FakePrincipal repo;

  setUpAll(() async {
    GoogleFonts.config.allowRuntimeFetching = false;
    await initLanguages();
  });
  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    repo = FakePrincipal();
  });

  Future<void> show(WidgetTester t, Widget home, {Locale locale = const Locale('en'), double textScale = 1}) async {
    t.view.physicalSize = const Size(1080, 2340);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(
      locale: locale,
      supportedLocales: S.supported,
      localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
      theme: buildTheme(locale),
      builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
      home: home,
    ));
    await t.pumpAndSettle();
  }

  Future<void> start(WidgetTester t, {Locale locale = const Locale('en'), double textScale = 1, ValueNotifier<Alert?>? tapped, List<(String, VoidCallback)> switches = const []}) =>
      show(t, PrincipalShell(repo: repo, name: 'Nisha Rai', onLanguage: () {}, onSignOut: () {}, tapped: tapped, switches: switches), locale: locale, textScale: textScale);

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.ensureVisible(f);
    await t.pumpAndSettle();
    await t.tap(f);
    await t.pumpAndSettle();
  }

  testWidgets('today shows who is in, which classes are not marked, cover and money', (t) async {
    await start(t);
    expect(find.text('71'), findsOneWidget);
    expect(find.text('2 of 4 classes marked'), findsOneWidget);
    expect(find.text('Class 7 A'), findsOneWidget);
    expect(find.text('28 students'), findsOneWidget);
    expect(find.text('12 of 31 students marked'), findsOneWidget);
    expect(find.text('Class 5 A'), findsNothing);
    await tap(t, find.text('Marked classes'));
    expect(find.text('28 present, 2 absent'), findsOneWidget);

    await t.scrollUntilVisible(find.text('₹5,46,000'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('Away: Anil Roy'), findsOneWidget);
    expect(find.text('₹12,500.50'), findsOneWidget);
    expect(find.text('collected today from 3 payments'), findsOneWidget);
    expect(find.text('14'), findsOneWidget);
  });

  testWidgets('marks who on the staff is in, with approved leave filled in', (t) async {
    repo.coverPeriods = 2;
    await start(t);
    expect(find.text('On leave: Maya Thomas'), findsOneWidget);
    await tap(t, find.text('Mark staff attendance'));
    expect(find.text('At school: 2, Away: 1'), findsOneWidget);
    await tap(t, find.text('Anil Roy'));
    await tap(t, find.byTooltip('Other status').last);
    expect(find.text('Excused'), findsNothing);
    await tap(t, find.text('Late').last);
    await tap(t, find.text('Save'));
    expect(find.textContaining('Anil Roy: Absent\nMaya Thomas: On leave\nRatan Das: Late'), findsOneWidget);
    await tap(t, find.text('Save').last);
    expect(repo.notes, ['staff 2026-12-28: p1 absent, p2 leave, p3 late']);
    expect(find.text('Saved. 2 periods today have no teacher.'), findsOneWidget);
  });

  testWidgets('a staff register that cannot be saved stays as it was marked', (t) async {
    repo.refuse = const ApiException('network', 'No connection. Try again.');
    await start(t);
    await tap(t, find.text('Mark staff attendance'));
    await tap(t, find.text('Anil Roy'));
    await tap(t, find.text('Save'));
    await tap(t, find.text('Save').last);
    expect(find.text('No connection. Try again.'), findsOneWidget);
    expect(find.text('At school: 1, Away: 2'), findsOneWidget);
    // And it is not lost by a slip of the thumb.
    await t.pageBack();
    await t.pumpAndSettle();
    expect(find.text('Leave without saving?'), findsOneWidget);
  });

  testWidgets('once everyone is marked it shows who is in, and sends only what changes', (t) async {
    repo
      ..staff = const StaffToday(total: 3, marked: 3, present: 2, absent: ['Anil Roy'])
      ..staffMarks = {'p1': Attend.absent, 'p2': Attend.present, 'p3': Attend.present};
    await start(t);
    expect(find.text('Absent: Anil Roy'), findsOneWidget);
    await tap(t, find.text('See or change'));
    expect(find.text('Saved'), findsOneWidget);
    await tap(t, find.text('Anil Roy'));
    await tap(t, find.text('Save'));
    await tap(t, find.text('Save').last);
    expect(repo.notes, ['staff 2026-12-28: p1 present']);
  });

  testWidgets('a holiday asks nobody for attendance', (t) async {
    repo.holiday = 'Christmas';
    await start(t);
    expect(find.text('Today is a holiday: Christmas'), findsOneWidget);
    expect(find.text('Not marked yet'), findsNothing);
    expect(find.text('Fees'), findsOneWidget);
  });

  testWidgets('with every class marked it says so, and no fees for who may not see them', (t) async {
    repo
      ..allMarked = true
      ..staff = const StaffToday(total: 3, marked: 3, present: 3)
      ..seesMoney = false;
    await start(t);
    expect(find.text('Every class is marked.'), findsOneWidget);
    expect(find.text('Not marked yet'), findsNothing);
    expect(find.text('Fees'), findsNothing);
  });

  testWidgets('approves leave after showing the days, and says when cover is needed', (t) async {
    await start(t);
    expect(find.descendant(of: find.byType(Badge), matching: find.text('1')), findsOneWidget);
    await tap(t, find.text('1 leave request is waiting'));
    await tap(t, find.text('Approve'));
    expect(find.text('Approve leave for Maya Thomas?'), findsOneWidget);
    expect(find.text('4 Jan – 5 Jan\nFamily wedding in Kalimpong'), findsOneWidget);
    expect(repo.notes, isEmpty);
    await tap(t, find.text('Approve').last);
    expect(repo.notes, ['approved l1']);
    expect(find.text('Approved. Their classes need cover from 4 Jan. Arrange it on the website.'), findsOneWidget);
    expect(find.text('Nobody is waiting for an answer.'), findsOneWidget);
    expect(find.descendant(of: find.byType(Badge), matching: find.text('1')), findsNothing);
  });

  testWidgets('turning leave down needs a reason', (t) async {
    await start(t);
    await tap(t, find.text('Leave'));
    await tap(t, find.text('Turn down'));
    final button = find.widgetWithText(FilledButton, 'Turn down');
    expect(t.widget<FilledButton>(button).onPressed, isNull);
    await t.enterText(find.byType(TextField), '  no ');
    await t.pump();
    expect(t.widget<FilledButton>(button).onPressed, isNull);
    await t.enterText(find.byType(TextField), 'Board exams that week ');
    await t.pump();
    await tap(t, button);
    expect(repo.notes, ['turned down l1: Board exams that week']);
  });

  testWidgets('closing the reason sheet answers nothing', (t) async {
    await start(t);
    await tap(t, find.text('Leave'));
    await tap(t, find.text('Turn down'));
    await tap(t, find.text('Cancel'));
    expect(repo.notes, isEmpty);
    expect(find.text('Waiting'), findsOneWidget);
  });

  testWidgets('leave someone else answered first says so and reloads', (t) async {
    await start(t);
    await tap(t, find.text('Leave'));
    repo.refuse = const ApiException('leave_settled', 'This request has already been settled.');
    repo.answered['l1'] = LeaveStatus.approved;
    await tap(t, find.text('Approve'));
    await tap(t, find.text('Approve').last);
    expect(find.text('This request has already been settled.'), findsOneWidget);
    expect(find.text('Nobody is waiting for an answer.'), findsOneWidget);
  });

  testWidgets('writes a notice to all parents, or to one class', (t) async {
    await start(t);
    Future<void> write(List<String> who, String question) async {
      await tap(t, find.text('Write a notice'));
      await t.enterText(find.byType(TextField).first, 'Holiday');
      await t.enterText(find.byType(TextField).last, 'No school.');
      await t.pump();
      expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Send')).onPressed, isNull);
      for (final w in who) {
        await tap(t, find.text(w));
      }
      await tap(t, find.text('Send'));
      expect(find.text(question), findsOneWidget);
      await tap(t, find.text('Send').last);
    }

    await tap(t, find.text('Notices'));
    await write(['All parents'], 'Send this to all parents?');
    await write(['Everyone'], 'Send this to everyone at the school?');
    // A group picked first must not stay chosen behind "One class".
    await write(['All teachers', 'One class', 'Class 7 A'], 'Send this to parents and students of Class 7 A?');
    expect(repo.notes, ['parents: Holiday', 'everyone: Holiday', 's4: Holiday']);
  });

  testWidgets('"One class" alone is not enough to send', (t) async {
    await start(t);
    await tap(t, find.text('Notices'));
    await tap(t, find.text('Write a notice'));
    await t.enterText(find.byType(TextField).first, 'Holiday');
    await t.enterText(find.byType(TextField).last, 'No school.');
    await tap(t, find.text('Everyone'));
    await tap(t, find.text('One class'));
    expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Send')).onPressed, isNull);
  });

  testWidgets('takes a notice down', (t) async {
    await start(t);
    await tap(t, find.text('Notices'));
    await tap(t, find.text('School closed on Friday'));
    await tap(t, find.text('Take down this notice'));
    await tap(t, find.text('Take down this notice').last);
    expect(repo.notes, ['removed n1']);
  });

  testWidgets('a tapped leave alert opens the requests', (t) async {
    final tapped = ValueNotifier<Alert?>(const Alert(kind: 'leave_requested'));
    addTearDown(tapped.dispose);
    await start(t, tapped: tapped);
    expect(find.text('Staff leave'), findsOneWidget);
    expect(tapped.value, isNull);
  });

  testWidgets('reads a lesson plan from Today and approves it', (t) async {
    await start(t);
    await tap(t, find.text('1 lesson plan to read'));
    expect(find.text('Pages 40 to 44'), findsOneWidget);
    await tap(t, find.text('Approve'));
    expect(repo.notes, ['plan p1 v2: approved']);
    expect(find.text('No plans are waiting for your answer.'), findsOneWidget);
    await t.scrollUntilVisible(find.text('Not sent'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('1 of 2 plans sent'), findsOneWidget);
    await tap(t, find.byType(BackButton));
    expect(find.text('1 lesson plan to read'), findsNothing);
  });

  testWidgets('a tapped plan alert opens the plans; asking for a change needs words', (t) async {
    final tapped = ValueNotifier<Alert?>(const Alert(kind: 'plans_sent'));
    addTearDown(tapped.dispose);
    await start(t, tapped: tapped);
    await tap(t, find.text('Ask for a change'));
    expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Send back')).onPressed, isNull);
    await t.enterText(find.byType(TextField), 'Add a test');
    await t.pumpAndSettle();
    repo.refuse = const ApiException('plan_changed', 'The teacher has changed this plan since you opened it. Read it again.');
    await tap(t, find.text('Send back'));
    expect(find.textContaining('Read it again'), findsOneWidget);
    expect(repo.notes, isEmpty);
    await tap(t, find.text('Ask for a change'));
    await t.enterText(find.byType(TextField), 'Add a test');
    await t.pumpAndSettle();
    await tap(t, find.text('Send back'));
    expect(repo.notes, ['plan p1 v2: Add a test']);
  });

  testWidgets('More switches to the other sides of the app', (t) async {
    final went = <String>[];
    await start(t, switches: [('Switch to my classes', () => went.add('teacher')), ('Switch to my children', () => went.add('parent'))]);
    await tap(t, find.text('More'));
    await tap(t, find.text('Switch to my children'));
    expect(went, ['parent']);
  });

  for (final code in ['en', 'bn', 'hi', 'ne']) {
    testWidgets('$code: fits at twice the text size, with one kind of digit', (t) async {
      await start(t, locale: Locale(code), textScale: 2);
      final s = S(code);
      for (final tab in [s.today, s.leaveTab, s.notices, s.more]) {
        await t.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text(tab)));
        await t.pumpAndSettle();
        expect(t.takeException(), isNull, reason: tab);
        for (final w in t.widgetList<RichText>(find.byType(RichText))) {
          expect(w.text.toPlainText(), isNot(matches(RegExp('[০-৯०-९]'))));
        }
      }
      await t.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text(s.today)));
      await t.pumpAndSettle();
      await t.scrollUntilVisible(find.text(s.markStaff), 200, scrollable: find.byType(Scrollable).first);
      await tap(t, find.text(s.markStaff));
      await tap(t, find.text('Anil Roy'));
      expect(t.takeException(), isNull, reason: s.staffAttendance);
      await tap(t, find.text(s.save));
      expect(t.takeException(), isNull, reason: s.saveStaffQuestion);
    });

    testWidgets('$code: lesson plans fit at twice the text size, with one kind of digit', (t) async {
      final s = S(code);
      final tapped = ValueNotifier<Alert?>(const Alert(kind: 'plans_sent'));
      addTearDown(tapped.dispose);
      await start(t, locale: Locale(code), textScale: 2, tapped: tapped);
      expect(t.takeException(), isNull);
      for (final w in t.widgetList<RichText>(find.byType(RichText))) {
        expect(w.text.toPlainText(), isNot(matches(RegExp('[০-৯०-९]'))));
      }
      await t.scrollUntilVisible(find.text(s.planNotSent), 200, scrollable: find.byType(Scrollable).first);
      expect(t.takeException(), isNull);
    });
  }

  group('signing in with an authenticator', () {
    late List<Map<String, dynamic>> sent;
    late List<(int, String)> answers;
    late bool signedIn;

    Future<void> toCode(WidgetTester t) async {
      sent = [];
      signedIn = false;
      final api = Api(client: MockClient((req) async {
        if (req.url.path.endsWith('/request')) return http.Response('{}', 200);
        sent.add(jsonDecode(req.body) as Map<String, dynamic>);
        final (status, code) = answers.removeAt(0);
        return http.Response(status == 200 ? '{"token":"abcdefghijklmnopqrstuvwxyz012345"}' : '{"error":{"code":"$code","message":"That code is wrong or too old."}}', status);
      }));
      await show(t, SignInScreen(api: api, onSignedIn: () => signedIn = true));
      await t.enterText(find.byType(TextField), '9800000001');
      await tap(t, find.text('Send code on WhatsApp'));
      await t.enterText(find.byType(TextField), '123456');
      await t.pump();
      await tap(t, find.text('Sign in'));
    }

    testWidgets('asks for the app code, and says when it is wrong', (t) async {
      answers = [(401, 'mfa_required'), (401, 'mfa_required'), (200, '')];
      await toCode(t);
      expect(find.text('Enter your app code'), findsOneWidget);
      expect(find.textContaining('not accepted'), findsNothing);
      expect(sent.single.containsKey('totp'), isFalse);

      await t.enterText(find.byType(TextField), '111111');
      await t.pump();
      await tap(t, find.text('Sign in'));
      expect(find.textContaining('That code was not accepted'), findsOneWidget);
      expect(signedIn, isFalse);

      await t.enterText(find.byType(TextField), '222222');
      await t.pump();
      await tap(t, find.text('Sign in'));
      expect(signedIn, isTrue);
      expect(sent.last, {'phone': '9800000001', 'code': '123456', 'totp': '222222', 'client': 'app'});
    });

    testWidgets('takes a recovery code instead', (t) async {
      answers = [(401, 'mfa_required'), (200, '')];
      await toCode(t);
      await tap(t, find.text('Use a recovery code'));
      await t.enterText(find.byType(TextField), 'ABCD-2345-EFGH-6789');
      await t.pump();
      await tap(t, find.text('Sign in'));
      expect(sent.last['totp'], 'ABCD-2345-EFGH-6789');
      expect(signedIn, isTrue);
    });

    testWidgets('a used-up WhatsApp code goes back to ask for a new one', (t) async {
      answers = [(401, 'mfa_required'), (401, 'invalid_code')];
      await toCode(t);
      await t.enterText(find.byType(TextField), '111111');
      await t.pump();
      await tap(t, find.text('Sign in'));
      expect(find.text('Enter the 6-digit code'), findsOneWidget);
      expect(find.text('That code is wrong or too old.'), findsOneWidget);
      expect(find.text('Send a new code'), findsOneWidget);
    });
  });

  group('live API', () {
    late List<String> calls;
    late bool down;
    late ApiPrincipalRepository live;

    setUp(() {
      calls = [];
      down = false;
      live = ApiPrincipalRepository(Api(client: MockClient((req) async {
        calls.add('${req.method} ${req.url.path}${req.url.hasQuery ? '?${req.url.query}' : ''} ${req.body}'.trim());
        if (down) throw http.ClientException('no signal');
        return switch (req.url.path) {
          '/api/dashboard/summary' => http.Response(
              '{"today":"2026-12-28","school":{"name":"S"},"holiday":null,"classes":[{"sectionId":"a","className":"Class 5","sectionName":"A","students":3,"marked":2,"present":1,"absent":1},{"sectionId":"b","className":"Class 6","sectionName":"A","students":0,"marked":0,"present":0,"absent":0}],"coverNeeded":[{"date":"2026-12-29","periods":1,"away":"A Roy"}],"fees":{"collectedToday":"1250.50","paymentsToday":2,"outstanding":"0.00","overdueStudents":0}}', 200),
          '/api/leave' => http.Response(
              '{"today":"2026-12-28","data":[{"id":"l1","fromDate":"2027-01-04","toDate":"2027-01-05","reason":"Wedding","status":"pending","decisionNote":null,"staffName":"Maya Thomas","designation":null}]}', 200),
          '/api/staff-attendance' when req.method == 'PUT' => http.Response('{"saved":1,"coverPeriods":2}', 200),
          '/api/staff-attendance' => http.Response(
              '{"date":"2026-12-28","today":"2026-12-28","holiday":null,"data":[{"staffId":"p1","name":"Maya Thomas","employeeNo":"1","designation":null,"status":null,"onLeave":true}]}', 200),
          '/api/leave/l1/decide' => http.Response('{"id":"l1","status":"approved","coverFrom":"2027-01-04"}', 200),
          '/api/lesson-plans' => http.Response(
              '{"today":"2026-12-28","week":"2026-12-28","thisWeek":"2026-12-28","waiting":[{"id":"p1","weekStart":"2027-01-04","topic":"Fractions","how":"","status":"sent","version":3,"note":null,"writtenBy":"Maya Thomas","reviewedBy":null,"className":"Class 5","sectionName":"A","subjectName":"Maths"}],"data":[{"sectionId":"a","subjectId":"m","className":"Class 5","sectionName":"A","subjectName":"Maths","teachers":"Maya Thomas","plan":null}]}', 200),
          '/api/notices' when req.method == 'POST' => http.Response('{"id":"n1"}', 201),
          '/api/notices' => http.Response('{"data":[]}', 200),
          _ => http.Response('{}', 200),
        };
      })));
    });

    test('reads and saves the staff register', () async {
      expect((await live.day()).staff, isNull, reason: 'an older server does not send it');
      calls.clear();
      final r = await live.staffRegister();
      expect(r.people.single.starts, Attend.leave);
      expect(await live.saveStaff(r, {'p1': Attend.halfDay}), 2);
      expect(calls, ['GET /api/staff-attendance', 'PUT /api/staff-attendance {"date":"2026-12-28","entries":[{"staffId":"p1","status":"half_day"}]}']);
    });

    test('reads the day, leaving out classes with no students', () async {
      final day = await live.day();
      expect(day.classes.map((c) => c.name), ['Class 5 A']);
      expect(day.unmarked, hasLength(1));
      expect((day.money!.collected, day.money!.payments, day.leaveWaiting), (125050, 2, 1));
      expect(day.cover.single.away, 'A Roy');
    });

    test('with no signal the error is the plain one', () async {
      down = true;
      await expectLater(live.day(), throwsA(isA<ApiException>().having((e) => e.offline, 'offline', isTrue)));
    });

    test('reads lesson plans and answers the words that were read', () async {
      expect((await live.day()).plansWaiting, 0, reason: 'an older server does not send it');
      calls.clear();
      final page = await live.schoolPlans(DateTime(2026, 12, 28));
      expect((page.rows.single.plan, page.waiting.single.className), (null, 'Class 5 A'));
      final plan = page.waiting.single.plan!;
      expect((plan.week, plan.by), (DateTime(2027, 1, 4), 'Maya Thomas'));
      await live.answerPlan(plan);
      await live.answerPlan(plan, note: 'Add a test');
      expect(calls, [
        'GET /api/lesson-plans?week=2026-12-28',
        'POST /api/lesson-plans/p1/review {"approve":true,"version":3}',
        'POST /api/lesson-plans/p1/review {"approve":false,"version":3,"note":"Add a test"}',
      ]);
    });

    test('answers leave, and asks only for notices that were sent', () async {
      expect((await live.requests()).single.leave.status, LeaveStatus.pending);
      expect(await live.decide('l1', approve: true), DateTime(2027, 1, 4));
      await live.decide('l1', approve: false, note: 'No');
      await live.notices();
      await live.sendNotice(to: const NoticeTarget(NoticeTo.parents), title: 'T', body: 'B');
      expect(calls.skip(1), [
        'POST /api/leave/l1/decide {"approve":true}',
        'POST /api/leave/l1/decide {"approve":false,"note":"No"}',
        'GET /api/notices?pageSize=50&status=published',
        'POST /api/notices {"title":"T","body":"B","audiences":[{"type":"role","roleKey":"guardian"}]}',
        'POST /api/notices/n1/publish',
      ]);
    });
  });
}
