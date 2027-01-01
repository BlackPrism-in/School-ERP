import 'package:edunova/alerts.dart';
import 'package:edunova/api.dart';
import 'package:edunova/data.dart';
import 'package:edunova/home.dart';
import 'package:edunova/l10n.dart';
import 'package:edunova/outside.dart';
import 'package:edunova/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'fake_repository.dart';

void main() {
  late FakeRepository repo;
  late List<Uri> opened;
  PayAnswer? answer;
  Object? breaks;

  setUpAll(() async {
    GoogleFonts.config.allowRuntimeFetching = false;
    await initializeDateFormatting();
  });
  setUp(() {
    repo = FakeRepository(online: true);
    opened = [];
    breaks = null;
    answer = const PayAnswer(paymentId: 'pay_1', signature: 'sig');
    final before = launchOutside;
    launchOutside = (uri) async {
      opened.add(uri);
      return true;
    };
    addTearDown(() => launchOutside = before);
  });

  Future<void> start(WidgetTester t, {Locale locale = const Locale('en'), double textScale = 1, ValueNotifier<Alert?>? tapped}) async {
    t.view.physicalSize = const Size(1080, 2340);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(
      locale: locale,
      supportedLocales: S.supported,
      localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
      theme: buildTheme(locale),
      builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
      home: HomeShell(
        repo: repo,
        tapped: tapped,
        onLanguage: () {},
        onSignOut: () {},
        checkout: (order, {required school, required description}) async {
          repo.notes.add('window ${order.orderId} $description');
          if (breaks != null) throw breaks!;
          return answer;
        },
      ),
    ));
    await t.pumpAndSettle();
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.ensureVisible(f);
    await t.pumpAndSettle();
    await t.tap(f);
    await t.pumpAndSettle();
  }

  testWidgets('homework: seen from Today, marked as seen, and its file opens', (t) async {
    await start(t);
    expect(find.text('Mathematics. Due tomorrow'), findsOneWidget);
    await tap(t, find.text('Exercise 4.2, questions 1 to 10'));
    expect(find.text('Show your working.'), findsOneWidget);
    await tap(t, find.text('We have seen this'));
    expect(repo.notes, ['seen c1 h1']);
    expect(find.text('We have seen this'), findsNothing);
    await tap(t, find.text('worksheet.pdf'));
    expect('${opened.single}', 'https://school.test/files/open/f1');
  });

  testWidgets('timetable opens on today, in time order, and other days can be picked', (t) async {
    await start(t);
    await tap(t, find.text('Timetable'));
    expect(t.getTopLeft(find.text('Mathematics')).dy, lessThan(t.getTopLeft(find.text('English')).dy));
    await tap(t, find.text('Thu'));
    expect(find.text('Science'), findsOneWidget);
    expect(find.text('English'), findsNothing);
    await tap(t, find.text('Fri'));
    expect(find.text('No periods on this day.'), findsOneWidget);
  });

  testWidgets('results show marks out of the total', (t) async {
    await start(t);
    await tap(t, find.text('Results'));
    expect(find.text('149.5 of 200'), findsOneWidget);
    expect(find.text('74.75%, B1'), findsOneWidget);
    expect(find.text('61.5 of 100'), findsOneWidget);
    expect(find.text('Passed'), findsOneWidget);
  });

  testWidgets('calls the school office', (t) async {
    await start(t);
    await tap(t, find.text('More'));
    await tap(t, find.text('Call the school office'));
    expect('${opened.single}', 'tel:03532501234');
  });

  group('paying online', () {
    Future<void> fees(WidgetTester t) async {
      await start(t);
      await tap(t, find.text('Fees').last);
    }

    testWidgets('pays what is ticked and shows the receipt', (t) async {
      await fees(t);
      expect(find.text('Pay ₹6,520'), findsOneWidget);
      await tap(t, find.text('Term 4 tuition'));
      expect(find.text('Pay ₹13,020'), findsOneWidget);
      await tap(t, find.text('Term 4 tuition'));
      await tap(t, find.text('Pay ₹6,520'));
      expect(repo.notes, ['pay c1 INV-1', 'window order_1 School fees for Asha Roy', 'confirm p1 pay_1 sig']);
      expect(find.text('₹6,500 paid. Receipt RCPT-0002.'), findsOneWidget);
      expect(find.text('Term 3 tuition'), findsNothing);
      // Nothing is ticked now, so nothing can be paid twice.
      expect(find.text('Choose a fee to pay'), findsOneWidget);
    });

    testWidgets('a slow bank: waits, then shows it paid without another tap', (t) async {
      repo.confirms = PayStatus.pending;
      await fees(t);
      await tap(t, find.text('Pay ₹6,520'));
      expect(find.textContaining('Waiting for the bank'), findsOneWidget);
      repo.checks = PayStatus.paid;
      await t.pump(const Duration(seconds: 3));
      await t.pumpAndSettle();
      expect(find.textContaining('Receipt RCPT-0002'), findsOneWidget);
    });

    testWidgets('closing the window asks the school whether it was paid', (t) async {
      answer = null;
      await fees(t);
      await tap(t, find.text('Pay ₹6,520'));
      expect(find.textContaining('If money left your account'), findsOneWidget);
      repo.checks = PayStatus.paid;
      await tap(t, find.text('Check again'));
      expect(find.textContaining('Receipt RCPT-0002'), findsOneWidget);
    });

    testWidgets('losing the signal after paying never says it failed', (t) async {
      repo.refuseConfirm = const ApiException('network', 'No connection.');
      await fees(t);
      await tap(t, find.text('Pay ₹6,520'));
      expect(find.textContaining('If money left your account'), findsOneWidget);
      expect(find.text('No connection.'), findsNothing);
      repo.checks = PayStatus.paid;
      await tap(t, find.text('Check again'));
      expect(find.textContaining('Receipt RCPT-0002'), findsOneWidget);
    });

    testWidgets('a refusal, or a window that will not open, says why', (t) async {
      repo.refuse = const ApiException('gateway_refused', 'Please pay at the school office.');
      await fees(t);
      await tap(t, find.text('Pay ₹6,520'));
      expect(find.text('Please pay at the school office.'), findsOneWidget);
      breaks = StateError('x');
      await tap(t, find.text('Pay ₹6,520'));
      expect(find.textContaining('payment window could not open'), findsOneWidget);
    });

    testWidgets('a school without online payment sends parents to the office', (t) async {
      repo = FakeRepository();
      await fees(t);
      expect(find.text('Pay at the school office'), findsOneWidget);
      expect(find.byType(Checkbox), findsNothing);
      expect(find.textContaining('Pay ₹'), findsNothing);
    });
  });

  testWidgets('a tapped alert opens the right page for the right child', (t) async {
    final tapped = ValueNotifier<Alert?>(Alert.from({'kind': 'homework', 'studentId': 'c2'}));
    await start(t, tapped: tapped);
    expect(find.text('Rohan Roy, Class 2 B'), findsOneWidget);
    expect(find.text('Show your working.'), findsOneWidget);
    expect(tapped.value, isNull);

    tapped.value = const Alert(kind: 'fee_due', studentId: 'c1');
    await t.pumpAndSettle();
    await tap(t, find.textContaining('Pay ₹'));
    expect(repo.notes.first, 'pay c1 INV-1');
  });

  for (final code in ['en', 'bn', 'hi', 'ne']) {
    testWidgets('fits a phone with large text in $code', (t) async {
      final s = S(code);
      await start(t, locale: Locale(code), textScale: 1.5);
      for (final page in [s.timetable, s.results, s.homework]) {
        await t.scrollUntilVisible(find.text(page), 200, scrollable: find.byType(Scrollable).last);
        await tap(t, find.text(page).last);
        await tap(t, find.byType(BackButton));
      }
      await tap(t, find.text(s.fees).last);
      await tap(t, find.text(s.more));
      expect(t.takeException(), isNull);
    });
  }
}
