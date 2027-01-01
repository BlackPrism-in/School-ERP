import 'package:edunova/api.dart';
import 'package:edunova/data.dart';

/// Fixed answers for widget tests and screenshots. Lives only under test/.
class FakeRepository implements ParentRepository {
  FakeRepository({this.kids = true, this.online = false});
  final bool kids, online;

  /// What the server answers next: to a signed payment, and to "was it paid?".
  PayStatus confirms = PayStatus.paid, checks = PayStatus.pending;
  ApiException? refuse, refuseConfirm;
  bool paid = false;
  final List<String> notes = [];

  static final _monday = DateTime(2026, 12, 14);

  @override
  Future<Family> family() async => Family(school: 'Test School', officePhone: '0353 250 1234', children: [
        if (kids) const Child(id: 'c1', name: 'Asha Roy', className: 'Class 5 A'),
        if (kids) const Child(id: 'c2', name: 'Rohan Roy', className: 'Class 2 B'),
      ]);

  @override
  Future<TodaySummary> today(String childId) async => TodaySummary(
        today: DateTime(2026, 12, 16),
        homework: [_homework.first],
        attendance: TodayAttendance(mark: Mark.present, markedAt: DateTime(2026, 12, 16, 9, 5), teacher: 'Class teacher'),
        week: {
          for (var i = 0; i < 6; i++) _monday.add(Duration(days: i)): [Mark.present, Mark.late, Mark.present, Mark.none, Mark.none, Mark.none][i],
        },
        nextDue: FeeItem(id: 'INV-1', label: 'Term 3 tuition', paise: 650000, due: DateTime(2026, 12, 31)),
      );

  @override
  Future<List<Notice>> notices() async => [
        Notice(id: 'n1', title: 'Winter break', body: 'School is closed from 25 December to 1 January.', from: 'Office', date: DateTime(2026, 12, 15)),
        Notice(id: 'n2', title: 'Sports day', body: 'Sports day is on 10 January.', from: 'Office', date: DateTime(2026, 12, 10), read: true),
      ];

  @override
  Future<Notice> notice(String id) async => (await notices()).firstWhere((n) => n.id == id);

  @override
  Future<Fees> fees(String childId) async => Fees(
        dueNow: [if (!paid) FeeItem(id: 'INV-1', label: 'Term 3 tuition', paise: 650000, due: DateTime(2026, 12, 31), finePaise: 5000)],
        upcoming: [FeeItem(id: 'INV-2', label: 'Term 4 tuition', paise: 650000, due: DateTime(2027, 3, 31))],
        receipts: [Receipt(number: 'RCPT-0001', paise: 650000, paidOn: DateTime(2026, 9, 28), method: 'cash')],
        onlinePayment: online,
        convenienceFee: online ? 2000 : 0,
        testMode: online,
      );

  static final _homework = [
    ChildHomework(id: 'h1', title: 'Exercise 4.2, questions 1 to 10', body: 'Show your working.', subject: 'Mathematics', due: DateTime(2026, 12, 17), setBy: 'Maya Thomas', files: const [Attachment(id: 'f1', name: 'worksheet.pdf')]),
    ChildHomework(id: 'h2', title: 'Learn the poem', body: '', subject: 'English', due: DateTime(2026, 12, 14), setBy: 'Anil Roy', seen: true),
  ];

  @override
  Future<HomeworkList> homework(String childId) async => HomeworkList(today: DateTime(2026, 12, 16), items: _homework);
  @override
  Future<void> markSeen(String childId, String homeworkId) async => notes.add('seen $childId $homeworkId');

  @override
  Future<Week> timetable(String childId) async => Week(today: DateTime(2026, 12, 16), lessons: const [
        Lesson(weekday: 3, period: 'Period 2', start: '10:00', end: '10:45', title: 'English', sub: 'Anil Roy'),
        Lesson(weekday: 3, period: 'Period 1', start: '09:15', end: '10:00', title: 'Mathematics', sub: 'Maya Thomas'),
        Lesson(weekday: 4, period: 'Period 1', start: '09:15', end: '10:00', title: 'Science'),
      ]);

  @override
  Future<List<ExamResult>> results(String childId) async => const [
        ExamResult(id: 'x1', name: 'Term 2', year: '2026-27', obtained: 149.5, max: 200, percentage: 74.75, grade: 'B1', outcome: 'pass', subjects: [
          SubjectMark(name: 'English', obtained: 88, max: 100, pass: 33),
          SubjectMark(name: 'Mathematics', obtained: 61.5, max: 100, pass: 33),
        ]),
      ];

  @override
  Future<Uri> fileLink(String fileId) async => Uri.parse('https://school.test/files/open/$fileId');

  @override
  Future<PayOrder> pay(String childId, List<String> invoiceIds) async {
    notes.add('pay $childId ${invoiceIds.join(' ')}');
    final r = refuse;
    refuse = null;
    if (r != null) throw r;
    return const PayOrder(id: 'p1', orderId: 'order_1', keyId: 'rzp_test_x', totalPaise: 652000);
  }

  PayState _state(PayStatus s) {
    paid = paid || s == PayStatus.paid;
    return PayState(id: 'p1', status: s, paise: 650000, receipt: s == PayStatus.paid ? 'RCPT-0002' : null);
  }

  @override
  Future<PayState> confirmPayment(String id, PayAnswer answer) async {
    notes.add('confirm $id ${answer.paymentId} ${answer.signature}');
    final r = refuseConfirm;
    refuseConfirm = null;
    if (r != null) throw r;
    return _state(confirms);
  }

  @override
  Future<PayState> payment(String id) async => _state(checks);
}
