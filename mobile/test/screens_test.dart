// Renders each screen to test/goldens/*.png at a 360x780 phone size so the
// design can be reviewed without a device. Regenerate with:
//   flutter test --run-skipped --update-goldens --tags screens
@Tags(['screens'])
library;

import 'dart:io';

import 'package:edunova/data.dart';
import 'package:edunova/home.dart';
import 'package:edunova/l10n.dart';
import 'package:edunova/onboarding.dart';
import 'package:edunova/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/date_symbol_data_local.dart';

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
    await initializeDateFormatting();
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
    testWidgets('sign in $code', (t) => shoot(t, '02-signin-$code', Locale(code), SignInScreen(onSignedIn: () {})));
    testWidgets('today $code', (t) => shoot(t, '03-today-$code', Locale(code), HomeShell(repo: SampleRepository(), onLanguage: () {}, onSignOut: () {})));
  }

  testWidgets('notices', (t) => shoot(t, '04-notices-en', const Locale('en'), HomeShell(repo: SampleRepository(), onLanguage: () {}, onSignOut: () {}), act: () async {
        await t.tap(find.text('Notices').last);
        await t.pumpAndSettle();
      }));
  testWidgets('fees', (t) => shoot(t, '05-fees-en', const Locale('en'), HomeShell(repo: SampleRepository(), onLanguage: () {}, onSignOut: () {}), act: () async {
        await t.tap(find.text('Fees').last);
        await t.pumpAndSettle();
      }));
  testWidgets('pay sheet', (t) => shoot(t, '06-pay-en', const Locale('en'), HomeShell(repo: SampleRepository(), onLanguage: () {}, onSignOut: () {}), act: () async {
        await t.tap(find.text('Fees').last);
        await t.pumpAndSettle();
        await t.tap(find.text('Pay with UPI'));
        await t.pumpAndSettle();
      }));
  testWidgets('today hindi', (t) => shoot(t, '07-today-hi', const Locale('hi'), HomeShell(repo: SampleRepository(), onLanguage: () {}, onSignOut: () {})));
}
