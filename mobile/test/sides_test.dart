import 'dart:convert';

import 'package:edunova/alerts.dart';
import 'package:edunova/api.dart';
import 'package:edunova/l10n.dart';
import 'package:edunova/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// Which side of the app opens for whom, and where a tapped alert lands.
void main() {
  late List<String> roles;
  late bool needsTwoStep;
  late Alerts alerts;

  setUpAll(() async {
    GoogleFonts.config.allowRuntimeFetching = false;
    await initLanguages();
  });
  setUp(() => needsTwoStep = false);

  Future<void> open(WidgetTester t, List<String> as) async {
    roles = as;
    FlutterSecureStorage.setMockInitialValues({'edunova_session': 'abcdefghijklmnopqrstuvwxyz012345'});
    t.view.physicalSize = const Size(1080, 2340);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    final api = Api(client: MockClient((req) async => http.Response(
        jsonEncode(switch (req.url.path) {
          '/api/auth/me' => {'id': 'u1', 'displayName': 'Nisha Rai', 'roles': roles, 'mfaEnrolmentRequired': needsTwoStep},
          '/api/dashboard/summary' => {'today': '2026-12-28', 'school': {'name': 'S'}, 'classes': [], 'coverNeeded': [], 'marksToEnter': []},
          '/api/parent/children' => {
              'school': 'S',
              'children': [
                {'studentId': 's1', 'firstName': 'Asha', 'lastName': 'Rai', 'className': 'Class 5', 'sectionName': 'A'},
              ],
            },
          '/api/leave/mine' => {'canAsk': true, 'today': '2026-12-28', 'data': []},
          _ => {'data': []},
        }),
        200)));
    alerts = Alerts(api);
    await t.pumpWidget(EduNovaApp(api: api, alerts: alerts));
    await t.pumpAndSettle();
  }

  Finder tab(String label) => find.descendant(of: find.byType(NavigationBar), matching: find.text(label));

  testWidgets('the principal and the super admin see the whole school', (t) async {
    for (final role in ['admin', 'superadmin']) {
      await open(t, [role]);
      expect(tab('Leave'), findsOneWidget);
      expect(tab('Marks'), findsNothing);
      await t.pumpWidget(const SizedBox());
    }
  });

  testWidgets('an accountant is sent to the website', (t) async {
    await open(t, ['accountant']);
    expect(find.text('Your account works on the website'), findsOneWidget);
  });

  testWidgets('a principal who teaches and has a child here can reach all three', (t) async {
    await open(t, ['guardian', 'teacher', 'admin']);
    expect(tab('Leave'), findsOneWidget);
    await t.tap(tab('More'));
    await t.pumpAndSettle();
    expect(find.text('Switch to my children'), findsOneWidget);
    await t.tap(find.text('Switch to my classes'));
    await t.pumpAndSettle();
    expect(tab('Marks'), findsOneWidget);
    await t.tap(tab('More'));
    await t.pumpAndSettle();
    await t.tap(find.text('Switch to the whole school'));
    await t.pumpAndSettle();
    expect(tab('Leave'), findsOneWidget);
  });

  testWidgets('a tapped alert opens the right side and page', (t) async {
    await open(t, ['teacher', 'admin']);
    // About their own leave, so the teacher's side answers it.
    alerts.tapped.value = const Alert(kind: 'leave_approved');
    await t.pumpAndSettle();
    expect(find.text('My leave'), findsOneWidget);
    alerts.tapped.value = const Alert(kind: 'leave_requested');
    await t.pumpAndSettle();
    expect(find.text('Staff leave'), findsOneWidget);
    expect(find.text('My leave'), findsNothing);
  });

  testWidgets('until two-step sign-in is on it says what to do, and can try again', (t) async {
    needsTwoStep = true;
    await open(t, ['admin']);
    expect(find.text('First, turn on two-step sign-in'), findsOneWidget);
    needsTwoStep = false;
    await t.tap(find.text('Try again'));
    await t.pumpAndSettle();
    expect(tab('Leave'), findsOneWidget);
  });
}
