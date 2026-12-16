import 'package:edunova/data.dart';
import 'package:edunova/api.dart';
import 'package:edunova/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('rupees uses Indian grouping and paise', () {
    expect(rupees(650000), '₹6,500');
    expect(rupees(54600000), '₹5,46,000');
    expect(rupees(1250), '₹12.50');
  });

  test('child initials', () {
    expect(const Child(id: 'x', name: 'Aarav Sharma', className: '5 B').initials, 'AS');
  });

  group('live API', () {
    late List<http.Request> sent;
    late Api api;
    late ApiRepository repo;

    setUp(() {
      FlutterSecureStorage.setMockInitialValues({});
      sent = [];
      api = Api(client: MockClient((req) async {
        sent.add(req);
        return switch (req.url.path) {
          '/api/auth/otp/verify' => http.Response('{"user":{},"token":"abcdefghijklmnopqrstuvwxyz012345"}', 200),
          '/api/parent/children' => http.Response(
              '{"school":"S","children":[{"studentId":"s1","firstName":"Asha","lastName":"Roy","className":"Class 5","sectionName":"A"}]}', 200),
          '/api/parent/children/s1/fees' => http.Response(
              '{"dueNow":[{"invoiceNo":"INV-1","title":"Term 3","dueDate":"2026-12-31","balance":6500.5}],"upcoming":[],"receipts":[],"onlinePayment":false}', 200),
          '/api/parent/children/s1/today' => http.Response(
              '{"weekStart":"2026-12-14","attendance":null,"week":[{"date":"2026-12-14","status":"half_day"}],"nextDue":null}', 200),
          _ => http.Response('{"error":{"code":"unauthorized","message":"Sign in again"}}', 401),
        };
      }));
      repo = ApiRepository(api);
    });

    test('signs in with a WhatsApp code and sends the token after', () async {
      expect(await api.restore(), isFalse);
      await api.verifyCode('9876543210', '123456');
      expect(sent.single.body, contains('"client":"app"'));
      final family = await repo.family();
      expect(family.children.single.name, 'Asha Roy');
      expect(family.children.single.className, 'Class 5 A');
      expect(sent.last.headers['authorization'], 'Bearer abcdefghijklmnopqrstuvwxyz012345');
      expect(await Api(client: MockClient((_) async => http.Response('{}', 200))).restore(), isTrue);
    });

    test('maps fees to paise and the week to six days', () async {
      final fees = await repo.fees('s1');
      expect(fees.dueNow.single.paise, 650050);
      expect(fees.onlinePayment, isFalse);
      final today = await repo.today('s1');
      expect(today.week.length, 6);
      expect(today.week[DateTime(2026, 12, 14)], Mark.halfDay);
      expect(today.attendance.mark, Mark.none);
    });

    test('a 401 drops the saved session and signs out', () async {
      await api.verifyCode('9876543210', '123456');
      var signedOut = false;
      api.onSignedOut = () => signedOut = true;
      await expectLater(api.get('/somewhere'), throwsA(isA<ApiException>()));
      expect(signedOut, isTrue);
      expect(await api.restore(), isFalse);
    });
  });
}
