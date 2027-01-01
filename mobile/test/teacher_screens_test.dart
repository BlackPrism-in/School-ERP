import 'dart:typed_data';

import 'package:edunova/api.dart';
import 'package:edunova/l10n.dart';
import 'package:edunova/lessons_data.dart';
import 'package:edunova/teacher.dart';
import 'package:edunova/teacher_data.dart';
import 'package:edunova/teacher_homework.dart';
import 'package:edunova/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';

import 'fake_teacher.dart';

void main() {
  late FakeTeacher repo;

  setUpAll(() async {
    GoogleFonts.config.allowRuntimeFetching = false;
    await initLanguages();
  });
  setUp(() => repo = FakeTeacher());

  Future<void> start(WidgetTester t, {VoidCallback? onSignOut, Locale locale = const Locale('en'), double textScale = 1}) async {
    t.view.physicalSize = const Size(1080, 2340);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(
      locale: locale,
      supportedLocales: S.supported,
      localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
      theme: buildTheme(locale),
      builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
      home: TeacherShell(repo: repo, name: 'Maya Thomas', onLanguage: () {}, onSignOut: onSignOut ?? () {}),
    ));
    await t.pumpAndSettle();
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.tap(f);
    await t.pumpAndSettle();
  }

  testWidgets('marks a register: tap who is absent, check the names, send', (t) async {
    await start(t);
    await tap(t, find.text('Mark attendance'));
    expect(find.text('6 present, 0 absent'), findsOneWidget);
    await tap(t, find.text('2. Bikram Tamang'));
    await tap(t, find.byTooltip('Other status').at(3));
    await tap(t, find.text('Late').last);
    expect(find.text('5 present, 1 absent'), findsOneWidget);

    await tap(t, find.text('Send attendance'));
    expect(find.textContaining('Bikram Tamang: Absent\nDev Sarkar: Late'), findsOneWidget);
    expect(repo.sent, isEmpty);
    await tap(t, find.text('Send attendance').last);

    final (draft, overwrite) = repo.sent.single;
    expect(overwrite, isFalse);
    expect(draft.marks['e1'], Attend.absent);
    expect(draft.marks['e3'], Attend.late);
    expect(draft.marks['e0'], Attend.present);
    expect(find.text('Attendance sent'), findsOneWidget);
    expect(find.text('Mark attendance'), findsOneWidget);
  });

  testWidgets('a class waiting to be sent shows what was marked here, not the old counts', (t) async {
    repo.draft = const RegisterDraft(sectionId: 's2', className: 'Class 6 B', date: FakeTeacher.today, marks: {'a': Attend.present, 'b': Attend.late, 'c': Attend.absent, 'd': Attend.leave});
    await start(t);
    expect(find.text('2 present, 1 absent'), findsOneWidget);
    expect(find.text('29 present, 2 absent'), findsNothing);
  });

  for (final (code, morning) in [('bn', 'সকাল 10:00'), ('hi', 'सुबह 10:00'), ('ne', 'बिहान 10:00')]) {
    testWidgets('$code: one kind of digit everywhere, and no English AM', (t) async {
      final s = S(code);
      void plain() {
        for (final w in t.widgetList<RichText>(find.byType(RichText))) {
          expect(w.text.toPlainText(), isNot(matches(RegExp('[০-৯०-९]|[AP]M|[ap]m'))));
        }
      }

      await start(t, locale: Locale(code));
      plain();
      await tap(t, find.byTooltip(s.timetable));
      plain();
      expect(find.textContaining(morning), findsWidgets);
      await tap(t, find.byType(BackButton));
      await tap(t, find.text(s.homework));
      await tap(t, find.text(s.setHomework));
      await t.scrollUntilVisible(find.text(s.dueDate), 200, scrollable: find.byType(Scrollable).first);
      await tap(t, find.text(s.dueDate));
      expect(find.byType(CalendarDatePicker), findsOneWidget);
      plain();
    });
  }

  test('the time of day in words', () {
    String at(String code, int h, [int m = 5]) => S(code).time(DateTime(2027, 1, 2, h, m));
    expect([for (final h in [0, 4, 11, 12, 15, 16, 18, 20]) at('bn', h)],
        ['রাত 12:05', 'সকাল 4:05', 'সকাল 11:05', 'দুপুর 12:05', 'দুপুর 3:05', 'বিকেল 4:05', 'সন্ধ্যা 6:05', 'রাত 8:05']);
    expect(at('hi', 17, 30), 'शाम 5:30');
    expect(at('ne', 13, 0), 'दिउँसो 1:00');
    expect(at('en', 9, 30), matches(RegExp(r'^9:30\sAM$')));
  });

  testWidgets('with no signal it says the register is only on this phone', (t) async {
    repo.offline = true;
    await start(t);
    expect(find.textContaining('No signal'), findsOneWidget);
    await tap(t, find.text('Mark attendance'));
    await tap(t, find.text('Send attendance'));
    await tap(t, find.text('Send attendance').last);
    expect(find.textContaining('Saved on this phone'), findsWidgets);
    expect(find.text('Attendance sent'), findsNothing);

    // Signing out would lose it, so that asks first.
    await tap(t, find.text('More'));
    await tap(t, find.text('Sign out'));
    expect(find.text('Attendance has not been sent'), findsOneWidget);
  });

  testWidgets('signing out from the parent side also asks about unsent attendance', (t) async {
    await start(t);
    final context = t.element(find.byType(TeacherShell));
    expect(await mayDropUnsent(context, repo), isTrue);
    repo.draft = const RegisterDraft(sectionId: 's1', className: 'Class 5 A', date: FakeTeacher.today, marks: {});
    if (!context.mounted) return;
    final answer = mayDropUnsent(context, repo);
    await t.pumpAndSettle();
    await tap(t, find.text('Cancel'));
    expect(await answer, isFalse);
  });

  group('when someone else changed the register', () {
    Future<void> clash(WidgetTester t) async {
      repo.refuse = const ApiException('register_changed', 'Someone else changed this register after you opened it.');
      await start(t);
      await tap(t, find.text('Mark attendance'));
      await tap(t, find.text('1. Asha Roy'));
      await tap(t, find.text('Send attendance'));
      await tap(t, find.text('Send attendance').last);
      expect(find.text('Someone else changed this attendance'), findsOneWidget);
    }

    testWidgets('"Send mine" replaces it', (t) async {
      await clash(t);
      await tap(t, find.text('Send mine'));
      expect(repo.sent.last.$2, isTrue);
      expect(repo.sent.last.$1.marks['e0'], Attend.absent);
    });

    testWidgets('"Use theirs" drops the draft', (t) async {
      await clash(t);
      await tap(t, find.text('Use theirs'));
      expect(repo.draft, isNull);
      expect(repo.sent, hasLength(1));
    });

    testWidgets('closing the question keeps the draft and sends nothing', (t) async {
      await clash(t);
      await t.tapAt(const Offset(180, 60));
      await t.pumpAndSettle();
      expect(repo.draft?.marks['e0'], Attend.absent);
      expect(repo.sent, hasLength(1));
      expect(find.textContaining('after you opened it'), findsOneWidget);
    });
  });

  testWidgets('leaving a half-marked register asks first', (t) async {
    await start(t);
    await tap(t, find.text('Mark attendance'));
    await tap(t, find.text('1. Asha Roy'));
    await tap(t, find.byType(BackButton));
    expect(find.text('Leave without saving?'), findsOneWidget);
    await tap(t, find.text('Keep editing'));
    expect(find.text('5 present, 1 absent'), findsOneWidget);
    await tap(t, find.byType(BackButton));
    await tap(t, find.text('Leave'));
    expect(find.text('Mark attendance'), findsOneWidget);
    expect(repo.sent, isEmpty);
  });

  testWidgets('enters marks, and stops a mark above the maximum or left half done', (t) async {
    await start(t);
    await tap(t, find.text('Marks'));
    await tap(t, find.text('Mathematics, Class 5 A'));
    final theory = find.byKey(const ValueKey('e2-theory'));
    final practical = find.byKey(const ValueKey('e2-practical'));

    await t.enterText(theory, '95');
    await t.pumpAndSettle();
    expect(find.text('At most 80'), findsOneWidget);
    await t.enterText(theory, '72');
    await tap(t, find.text('Save marks'));
    expect(repo.savedMarks, isEmpty);
    expect(find.text('Enter a mark or tick absent'), findsWidgets);

    await t.enterText(practical, '17.5');
    await tap(t, find.text('Save marks'));
    expect(repo.savedMarks.firstWhere((r) => r.enrolmentId == 'e2').marks, {'theory': 72, 'practical': 17.5});
    expect(repo.savedMarks.firstWhere((r) => r.enrolmentId == 'e1').absent, isTrue);
    expect(find.text('Marks saved'), findsOneWidget);
    expect(find.text('Mathematics, Class 5 A'), findsOneWidget);
  });

  testWidgets('writes a notice to one class and takes down only their own', (t) async {
    await start(t);
    await tap(t, find.text('Notices'));
    await tap(t, find.text('Write a notice'));
    await tap(t, find.text('Class 6 B'));
    await t.enterText(find.byType(TextField).first, 'Bring a pencil');
    await t.enterText(find.byType(TextField).last, 'For the drawing test.');
    await t.pumpAndSettle();
    t.view.viewInsets = const FakeViewPadding(bottom: 900); // the keyboard, 300 points
    await t.pumpAndSettle();
    expect(t.getBottomLeft(find.widgetWithText(FilledButton, 'Send')).dy, lessThanOrEqualTo(780 - 300));
    t.view.viewInsets = FakeViewPadding.zero;
    await t.pumpAndSettle();
    await tap(t, find.text('Send'));
    expect(find.text('Send this to parents and students of Class 6 B?'), findsOneWidget);
    expect(repo.notes, isEmpty);
    await tap(t, find.text('Send').last);
    expect(repo.notes, ['s2: Bring a pencil']);

    await tap(t, find.text('Staff meeting'));
    expect(find.text('Take down this notice'), findsNothing);
    await tap(t, find.byType(BackButton));
    await tap(t, find.text('Bring your atlas'));
    await tap(t, find.text('Take down this notice'));
    await tap(t, find.text('Take down this notice').last);
    expect(repo.notes.last, 'removed n1');
  });

  testWidgets('today lists the periods, cover included, and works without a timetable', (t) async {
    await start(t);
    expect(find.text('Your periods today'), findsOneWidget);
    expect(find.text('Cover for Anil Roy'), findsOneWidget);
    await tap(t, find.byTooltip('Timetable'));
    expect(find.text('Cover for you to take'), findsOneWidget);
    await tap(t, find.text('Tue'));
    expect(find.text('Class 6 B'), findsOneWidget);
  });

  testWidgets('a school with no timetable yet still opens the register', (t) async {
    repo.noTimetable = true;
    await start(t);
    expect(find.text('Your periods today'), findsNothing);
    expect(find.text('Mark attendance'), findsOneWidget);
  });

  group('homework', () {
    final jpg = Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0, 0, 0]);

    void photos(Uint8List? bytes) {
      final before = pickPhoto;
      pickPhoto = (_) async => bytes;
      addTearDown(() => pickPhoto = before);
    }

    Future<void> write(WidgetTester t) async {
      await start(t);
      await tap(t, find.text('Homework'));
      await tap(t, find.text('Set homework'));
      await tap(t, find.text('Class 6 B, Mathematics'));
      await t.enterText(find.byType(TextField).first, 'Exercise 5');
      await t.pumpAndSettle();
      await tap(t, find.text('Add a photo'));
      await tap(t, find.text('Take a photo'));
    }

    testWidgets('sets it for one class with a photo', (t) async {
      photos(jpg);
      await write(t);
      await tap(t, find.text('Send to families'));
      expect(repo.notes, ['homework s2: Exercise 5, 2026-12-29', 'file new photo-1.jpg image/jpeg']);
      expect(find.text('Homework sent'), findsOneWidget);
      expect(find.text('Set homework'), findsOneWidget);
    });

    testWidgets('a photo that did not go is tried again without a second homework', (t) async {
      photos(jpg);
      repo.refuseFile = const ApiException('network', 'No.');
      await write(t);
      await tap(t, find.text('Send to families'));
      expect(find.textContaining('a photo is not'), findsOneWidget);
      await tap(t, find.text('Send to families'));
      expect(repo.notes, ['homework s2: Exercise 5, 2026-12-29', 'homework new: Exercise 5, 2026-12-29', 'file new photo-1.jpg image/jpeg']);
    });

    testWidgets('refuses a picture the school cannot open', (t) async {
      photos(Uint8List.fromList([1, 2, 3, 4, 5]));
      await write(t);
      expect(find.textContaining('could not be used'), findsOneWidget);
      await tap(t, find.text('Send to families'));
      expect(repo.notes, ['homework s2: Exercise 5, 2026-12-29']);
    });

    testWidgets('changes and takes down only their own', (t) async {
      await start(t);
      await tap(t, find.text('Homework'));
      expect(find.textContaining('Seen by 4 of 6 families'), findsOneWidget);
      await tap(t, find.text('Learn the poem'));
      expect(find.text('Take down'), findsNothing);
      await t.pageBack();
      await t.pumpAndSettle();

      await tap(t, find.text('Exercise 4.2, questions 1 to 10'));
      await tap(t, find.text('Change'));
      await tap(t, find.byTooltip('Remove photo'));
      await tap(t, find.text('Save changes'));
      expect(repo.notes, ['homework h1: Exercise 4.2, questions 1 to 10, same date', 'removed file f1']);

      await tap(t, find.text('Exercise 4.2, questions 1 to 10'));
      await tap(t, find.text('Take down'));
      await tap(t, find.text('Take down').last);
      expect(repo.notes.last, 'took down h1');
    });
  });

  testWidgets('sees their own attendance, month by month', (t) async {
    await start(t);
    await tap(t, find.text('More'));
    await tap(t, find.text('My attendance'));
    expect(find.text('December 2026'), findsOneWidget);
    expect(find.text('2.5 days worked'), findsOneWidget);
    expect(find.textContaining(RegExp(r'^Arrived 9:40\sAM$')), findsOneWidget);
    expect(find.text('Office: Doctor'), findsOneWidget);
    await tap(t, find.byTooltip('Month before'));
    expect(find.text('November 2026'), findsOneWidget);
    expect(find.text('Nothing marked for you in this month.'), findsOneWidget);
    await tap(t, find.byTooltip('Month after'));
    expect(t.widget<IconButton>(find.ancestor(of: find.byIcon(Icons.chevron_right), matching: find.byType(IconButton))).onPressed, isNull);
  });

  testWidgets('asks for leave, and cancels only what can still be cancelled', (t) async {
    await start(t);
    await tap(t, find.text('More'));
    await tap(t, find.text('My leave'));
    expect(find.text('Waiting'), findsOneWidget);
    expect(find.text('Office: Get well soon'), findsOneWidget);
    await tap(t, find.text('Cancel this leave'));
    await tap(t, find.text('Cancel this leave').last);
    expect(repo.notes, ['cancelled l1']);

    await tap(t, find.text('Ask for leave'));
    await t.enterText(find.byType(TextField), 'Fever');
    await t.pumpAndSettle();
    await tap(t, find.text('Send request'));
    expect(repo.notes.last, 'leave 2026-12-28 2026-12-28: Fever');
  });

  Future<void> openPlans(WidgetTester t) async {
    await start(t);
    await tap(t, find.text('More'));
    await tap(t, find.text('Lesson plans'));
  }

  testWidgets('writes one lesson plan for two classes and sends it', (t) async {
    await openPlans(t);
    expect(find.text('This week'), findsOneWidget);
    await t.scrollUntilVisible(find.text('Write plan').first, 200, scrollable: find.byType(Scrollable).first);
    await tap(t, find.text('Write plan').first);
    expect(find.text('Plan before this: Long division'), findsOneWidget);
    // Class 5 A has a plan already, so it is not offered.
    expect(find.byType(FilterChip), findsOneWidget);
    expect(t.widget<FilledButton>(find.byType(FilledButton)).onPressed, isNull);
    await t.enterText(find.byType(TextField).first, 'Decimals');
    await t.pumpAndSettle();
    await tap(t, find.text('Class 6 B'));
    await tap(t, find.text('Send to the principal'));
    expect(repo.notes, ['plan 2026-12-28 s2+s3 sent: Decimals']);
    expect(find.text('Sent to the principal'), findsOneWidget);
  });

  testWidgets('changes a plan the principal sent back, or deletes it', (t) async {
    await openPlans(t);
    expect(find.text('Please change'), findsOneWidget);
    expect(find.text('Principal: Add a short test'), findsOneWidget);
    await tap(t, find.text('Change'));
    expect(find.byType(FilterChip), findsNothing);
    await t.enterText(find.byType(TextField).last, 'Pages 40 to 44, test on Friday');
    await t.pumpAndSettle();
    await tap(t, find.byType(BackButton));
    expect(find.text('Leave without saving?'), findsOneWidget);
    await tap(t, find.text('Keep editing'));
    await tap(t, find.text('Save draft'));
    expect(repo.notes, ['changed p1 draft: Fractions, Pages 40 to 44, test on Friday']);

    await tap(t, find.text('Change'));
    await tap(t, find.byTooltip('Delete this plan'));
    await tap(t, find.text('Delete'));
    expect(repo.notes.last, 'deleted p1');
  });

  testWidgets('takes a sent plan back, unless it was answered meanwhile', (t) async {
    repo.plan['s1'] = LessonPlan(id: 'p1', week: DateTime(2026, 12, 28), topic: 'Fractions', status: PlanStatus.sent);
    await openPlans(t);
    expect(find.text('With the principal'), findsOneWidget);
    repo.refuse = const ApiException('plan_answered', 'The principal has already answered this plan.');
    await tap(t, find.text('Take back'));
    expect(find.text('The principal has already answered this plan.'), findsOneWidget);
    await tap(t, find.text('Take back'));
    expect(repo.notes, ['took back p1']);
  });

  testWidgets('a week that has passed can only be read', (t) async {
    await openPlans(t);
    await tap(t, find.byTooltip('Week before'));
    expect(find.text('Last week'), findsOneWidget);
    expect(find.text('Write plan'), findsNothing);
    expect(find.text('No plan was written.'), findsWidgets);
  });

  for (final code in ['en', 'bn', 'hi', 'ne']) {
    testWidgets('lesson plans fit large text in $code, with one kind of digit', (t) async {
      final s = S(code);
      await start(t, locale: Locale(code), textScale: 2);
      await tap(t, find.text(s.more));
      await tap(t, find.text(s.lessonPlans));
      void check() {
        expect(t.takeException(), isNull);
        for (final w in t.widgetList<RichText>(find.byType(RichText))) {
          expect(w.text.toPlainText(), isNot(matches(RegExp('[০-৯०-९]'))));
        }
      }

      check();
      await t.ensureVisible(find.text(s.change));
      await tap(t, find.text(s.change));
      check();
    });

    testWidgets('their own attendance fits large text in $code, with one kind of digit', (t) async {
      final s = S(code);
      await start(t, locale: Locale(code), textScale: 2);
      await tap(t, find.text(s.more));
      await tap(t, find.text(s.myAttendance));
      expect(t.takeException(), isNull);
      for (final w in t.widgetList<RichText>(find.byType(RichText))) {
        expect(w.text.toPlainText(), isNot(matches(RegExp('[০-৯०-९]'))));
      }
    });

    testWidgets('fits a phone with large text in $code', (t) async {
      final s = S(code);
      await start(t, locale: Locale(code), textScale: 1.5);
      await tap(t, find.text(s.markRegister));
      await tap(t, find.text(s.sendAttendance));
      await tap(t, find.text(s.cancel));
      await tap(t, find.byType(BackButton));
      for (final tab in [s.marksTab, s.notices, s.more]) {
        await tap(t, find.text(tab).last);
      }
      for (final page in [s.timetable, s.myLeave]) {
        await tap(t, find.text(page));
        await tap(t, find.byType(BackButton));
      }
      await tap(t, find.text(s.homework).last);
      await tap(t, find.text(s.setHomework));
      expect(t.takeException(), isNull);
    });
  }
}
