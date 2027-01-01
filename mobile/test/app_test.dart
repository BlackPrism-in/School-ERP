import 'dart:typed_data';

import 'package:edunova/data.dart';
import 'package:edunova/teacher_data.dart';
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
              '{"dueNow":[{"invoiceNo":"INV-1","title":"Term 3","dueDate":"2026-12-31","late":true,"balance":6500.5,"fine":50.5}],"upcoming":[],"receipts":[],"onlinePayment":false}', 200),
          '/api/parent/children/s1/today' => http.Response(
              '{"weekStart":"2026-12-14","attendance":null,"week":[{"date":"2026-12-14","status":"half_day"}],"nextDue":null}', 200),
          '/api/parent/children/s1/pay' => http.Response('{"id":"p1","orderId":"order_1","keyId":"rzp_test_1","totalPaise":652050}', 200),
          '/api/parent/payments/p1/confirm' => http.Response('{"id":"p1","status":"paid","amount":6500.5,"receiptNo":"RCT/1","message":null}', 200),
          '/api/parent/payments/p1' => http.Response('{"id":"p1","status":"created","amount":6500.5,"receiptNo":null,"message":null}', 200),
          '/api/homework/h1/files' => http.Response('{"id":"f1","name":"page 1.png"}', 201),
          '/api/files/f1/link' => http.Response('{"path":"/files/f1?key=abc"}', 200),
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
      expect(fees.dueNow.single.late, isTrue);
      expect(fees.dueNow.single.finePaise, 5050);
      expect(fees.onlinePayment, isFalse);
      final today = await repo.today('s1');
      expect(today.week.length, 6);
      expect(today.week[DateTime(2026, 12, 14)], Mark.halfDay);
      expect(today.attendance.mark, Mark.none);
    });

    test('pays the chosen bills and believes only the server', () async {
      final order = await repo.pay('s1', ['i1', 'i2']);
      expect(sent.last.body, '{"invoiceIds":["i1","i2"]}');
      expect((order.orderId, order.totalPaise), ('order_1', 652050));
      // Anything that is not clearly paid or failed is still being checked.
      expect((await repo.payment('p1')).status, PayStatus.pending);
      final paid = await repo.confirmPayment('p1', const PayAnswer(paymentId: 'pay_1', signature: 'sig'));
      expect(sent.last.body, '{"paymentId":"pay_1","signature":"sig"}');
      expect((paid.status, paid.paise, paid.receipt), (PayStatus.paid, 650050, 'RCT/1'));
    });

    test('sends a homework photo as it is and opens it by link', () async {
      final teacher = ApiTeacherRepository(api);
      final file = await teacher.addFile('h1', 'page 1.png', Uint8List.fromList([1, 2, 3]), 'image/png');
      expect(sent.last.headers['content-type'], 'image/png');
      expect(sent.last.bodyBytes, [1, 2, 3]);
      expect(sent.last.url.queryParameters['name'], 'page 1.png');
      expect((await teacher.fileLink(file.id)).path, '/api/files/f1');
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
