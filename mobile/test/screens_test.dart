// Renders each screen to test/goldens/*.png at a 360x780 phone size so the
// design can be reviewed without a device. Regenerate with:
//   flutter test --run-skipped --update-goldens --tags screens
@Tags(['screens'])
library;

import 'dart:io';

import 'package:edunova/api.dart';
import 'package:edunova/home.dart';
import 'package:edunova/l10n.dart';
import 'package:edunova/onboarding.dart';
import 'package:edunova/principal.dart';
import 'package:edunova/teacher.dart';
import 'package:edunova/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';

import 'fake_principal.dart';
import 'fake_repository.dart';
import 'fake_teacher.dart';

Future<void> _loadIcons() async {
  final sdk = Platform.environment['FLUTTER_ROOT'] ?? '/Users/sandydev/Dev/flutter';
  final f = File('$sdk/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf');
  if (!f.existsSync()) return;
  final loader = FontLoader('MaterialIcons')..addFont(Future.value(ByteData.view(f.readAsBytesSync().buffer)));
  await loader.load();
}

Widget _app(Locale locale, Widget home) => MaterialApp(
      debugShowCheckedModeBanner: false,
      locale: locale,
      supportedLocales: S.supported,
      localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
      theme: buildTheme(locale),
      home: home,
    );

void main() {
  setUpAll(() async {
    GoogleFonts.config.allowRuntimeFetching = false;
    await initLanguages();
    await _loadIcons();
  });

  Future<void> shoot(WidgetTester tester, String name, Locale locale, Widget home, {Future<void> Function()? act}) async {
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(locale, home));
    await tester.runAsync(() async {
      await GoogleFonts.pendingFonts();
      await Future<void>.delayed(const Duration(milliseconds: 50));
    });
    await tester.pumpAndSettle();
    if (act != null) await act();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/$name.png'));
  }

  for (final code in ['en', 'bn']) {
    testWidgets('language $code', (t) => shoot(t, '01-language-$code', Locale(code), LanguageScreen(current: Locale(code), onPick: (_) {}, onContinue: () {})));
    testWidgets('sign in $code', (t) => shoot(t, '02-signin-$code', Locale(code), SignInScreen(api: Api(), onSignedIn: () {})));
    testWidgets('today $code', (t) => shoot(t, '03-today-$code', Locale(code), HomeShell(repo: FakeRepository(), onLanguage: () {}, onSignOut: () {})));
  }

  testWidgets('notices', (t) => shoot(t, '04-notices-en', const Locale('en'), HomeShell(repo: FakeRepository(), onLanguage: () {}, onSignOut: () {}), act: () async {
        await t.tap(find.text('Notices').last);
        await t.pumpAndSettle();
      }));
  testWidgets('fees', (t) => shoot(t, '05-fees-en', const Locale('en'), HomeShell(repo: FakeRepository(), onLanguage: () {}, onSignOut: () {}), act: () async {
        await t.tap(find.text('Fees').last);
        await t.pumpAndSettle();
      }));
  testWidgets('no children linked', (t) => shoot(t, '06-no-children-en', const Locale('en'), HomeShell(repo: FakeRepository(kids: false), onLanguage: () {}, onSignOut: () {})));
  testWidgets('today hindi', (t) => shoot(t, '07-today-hi', const Locale('hi'), HomeShell(repo: FakeRepository(), onLanguage: () {}, onSignOut: () {})));

  Widget teacher() => TeacherShell(repo: FakeTeacher(), name: 'Maya Thomas', onLanguage: () {}, onSignOut: () {});
  for (final code in ['en', 'bn']) {
    testWidgets('teacher classes $code', (t) => shoot(t, '10-teacher-classes-$code', Locale(code), teacher()));
  }
  testWidgets('teacher register', (t) => shoot(t, '11-teacher-register-en', const Locale('en'), teacher(), act: () async {
        await t.tap(find.text('Mark attendance'));
        await t.pumpAndSettle();
        await t.tap(find.text('2. Bikram Tamang'));
        await t.pumpAndSettle();
      }));
  testWidgets('teacher marks', (t) => shoot(t, '12-teacher-marks-en', const Locale('en'), teacher(), act: () async {
        await t.tap(find.text('Marks'));
        await t.pumpAndSettle();
        await t.tap(find.text('Mathematics, Class 5 A'));
        await t.pumpAndSettle();
      }));
  testWidgets('teacher writes a notice', (t) => shoot(t, '13-teacher-notice-en', const Locale('en'), teacher(), act: () async {
        await t.tap(find.text('Notices'));
        await t.pumpAndSettle();
        await t.tap(find.text('Write a notice'));
        await t.pumpAndSettle();
      }));

  Widget parent() => HomeShell(repo: FakeRepository(online: true), onLanguage: () {}, onSignOut: () {});
  Future<void> open(WidgetTester t, String text) async {
    await t.ensureVisible(find.text(text).last);
    await t.pumpAndSettle();
    await t.tap(find.text(text).last);
    await t.pumpAndSettle();
  }

  for (final (name, steps) in [
    ('08-homework-en', ['Homework']),
    ('08-timetable-en', ['Timetable']),
    ('08-results-en', ['Results']),
    ('09-pay-online-en', ['Fees']),
  ]) {
    testWidgets(name, (t) => shoot(t, name, const Locale('en'), parent(), act: () async {
          for (final step in steps) {
            await open(t, step);
          }
        }));
  }
  for (final (name, steps) in [
    ('14-teacher-homework-en', ['Homework']),
    ('14-teacher-set-homework-en', ['Homework', 'Set homework']),
    ('15-teacher-more-en', ['More']),
    ('15-teacher-timetable-en', ['More', 'Timetable']),
    ('15-teacher-leave-en', ['More', 'My leave']),
    ('15-teacher-attendance-en', ['More', 'My attendance']),
    ('15-teacher-plans-en', ['More', 'Lesson plans']),
    ('15-teacher-plan-form-en', ['More', 'Lesson plans', 'Change']),
  ]) {
    testWidgets(name, (t) => shoot(t, name, const Locale('en'), teacher(), act: () async {
          for (final step in steps) {
            await open(t, step);
          }
        }));
  }

  Widget principal() => PrincipalShell(repo: FakePrincipal(), name: 'Nisha Rai', onLanguage: () {}, onSignOut: () {});
  for (final (name, steps) in [
    ('16-principal-today-en', <String>[]),
    ('16-principal-today-bn', <String>[]),
    ('16-principal-staff-en', ['Mark staff attendance']),
    ('16-principal-plans-en', ['1 lesson plan to read']),
    ('17-principal-leave-en', ['Leave']),
    ('17-principal-turn-down-en', ['Leave', 'Turn down']),
    ('18-principal-notice-en', ['Notices', 'Write a notice', 'One class']),
  ]) {
    testWidgets(name, (t) => shoot(t, name, Locale(name.substring(name.length - 2)), principal(), act: () async {
          for (final step in steps) {
            await open(t, step);
          }
        }));
  }
}
