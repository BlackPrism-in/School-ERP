import 'package:edunova/data.dart';

/// Fixed answers for widget tests and screenshots. Lives only under test/.
class FakeRepository implements ParentRepository {
  FakeRepository({this.kids = true});
  final bool kids;

  static final _monday = DateTime(2026, 12, 14);

  @override
  Future<Family> family() async => Family(school: 'Test School', children: [
        if (kids) const Child(id: 'c1', name: 'Asha Roy', className: 'Class 5 A'),
        if (kids) const Child(id: 'c2', name: 'Rohan Roy', className: 'Class 2 B'),
      ]);

  @override
  Future<TodaySummary> today(String childId) async => TodaySummary(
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
        dueNow: [FeeItem(id: 'INV-1', label: 'Term 3 tuition', paise: 650000, due: DateTime(2026, 12, 31))],
        upcoming: [FeeItem(id: 'INV-2', label: 'Term 4 tuition', paise: 650000, due: DateTime(2027, 3, 31))],
        receipts: [Receipt(number: 'RCPT-0001', paise: 650000, paidOn: DateTime(2026, 9, 28), method: 'cash')],
        onlinePayment: false,
      );
}
