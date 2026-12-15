/// Data the parent app shows. Screens depend only on [ParentRepository];
/// [SampleRepository] stands in until the guardian API (R1-API-2) and
/// WhatsApp OTP sign-in (R1-AUTH-2) exist, then an API-backed repository
/// replaces it without touching the screens.
library;

enum Mark { present, absent, late, holiday, none }

class Child {
  const Child({required this.id, required this.name, required this.className});
  final String id;
  final String name;
  final String className;
  String get initials => name.split(' ').where((p) => p.isNotEmpty).take(2).map((p) => p[0]).join();
}

class TodayAttendance {
  const TodayAttendance({required this.mark, this.time, this.teacher});
  final Mark mark;
  final String? time;
  final String? teacher;
}

class Notice {
  const Notice({required this.id, required this.title, required this.body, required this.from, required this.date, this.read = false, this.urgent = false});
  final String id;
  final String title;
  final String body;
  final String from;
  final DateTime date;
  final bool read;
  final bool urgent;
}

/// Money is held in paise (integers). Never doubles.
class FeeItem {
  const FeeItem({required this.id, required this.label, required this.paise, required this.due});
  final String id;
  final String label;
  final int paise;
  final DateTime due;
}

class Receipt {
  const Receipt({required this.number, required this.label, required this.paise, required this.paidOn, required this.method});
  final String number;
  final String label;
  final int paise;
  final DateTime paidOn;
  final String method;
}

abstract class ParentRepository {
  bool get isSample;
  Future<List<Child>> children();
  Future<TodayAttendance> today(String childId);
  Future<Map<DateTime, Mark>> week(String childId);
  Future<List<Notice>> notices(String childId);
  Future<List<FeeItem>> dues(String childId);
  Future<List<Receipt>> receipts(String childId);
  /// Convenience charge shown before paying, in paise.
  int convenienceFee(int paise);
}

class SampleRepository implements ParentRepository {
  @override
  bool get isSample => true;

  static final _now = DateTime.now();
  static DateTime _d(int offset) => DateTime(_now.year, _now.month, _now.day).add(Duration(days: offset));

  @override
  Future<List<Child>> children() async => const [
        Child(id: 'c1', name: 'Aarav Sharma', className: 'Class 5 B'),
        Child(id: 'c2', name: 'Diya Sharma', className: 'Class 2 A'),
      ];

  @override
  Future<TodayAttendance> today(String childId) async => childId == 'c1'
      ? const TodayAttendance(mark: Mark.present, time: '9:04 am', teacher: 'Ms. Rai')
      : const TodayAttendance(mark: Mark.none);

  @override
  Future<Map<DateTime, Mark>> week(String childId) async {
    final monday = _d(-(_now.weekday - 1));
    final marks = [Mark.present, Mark.present, Mark.late, Mark.present, Mark.absent, Mark.holiday];
    return {
      for (var i = 0; i < 6; i++)
        monday.add(Duration(days: i)): monday.add(Duration(days: i)).isAfter(_d(0)) ? Mark.none : (childId == 'c1' ? marks[i] : Mark.present),
    };
  }

  @override
  Future<List<Notice>> notices(String childId) async => [
        Notice(id: 'n1', title: 'Winter break from 24 December', body: 'School closes on 23 December after the last period and reopens on 2 January. The library stays open on 27 and 30 December from 10 am to 1 pm.', from: 'Principal', date: _d(0)),
        Notice(id: 'n2', title: 'Term 1 report cards on Saturday', body: 'Parents of classes 1 to 8 can collect report cards from the class teacher between 9 am and 12 noon on Saturday.', from: 'Exams office', date: _d(-2), read: true),
        Notice(id: 'n3', title: 'Annual sports day: house colours', body: 'Children should wear their house T-shirt on 19 December. Sports day starts at 8:30 am on the main ground.', from: 'Sports department', date: _d(-5), read: true),
        Notice(id: 'n4', title: 'Bus route 3 timing change', body: 'From Monday, route 3 leaves Pradhan Nagar at 7:10 am instead of 7:20 am.', from: 'Transport desk', date: _d(-9), read: true, urgent: true),
      ];

  @override
  Future<List<FeeItem>> dues(String childId) async => childId == 'c1'
      ? [
          FeeItem(id: 'f1', label: 'Term 2 tuition', paise: 650000, due: _d(26)),
          FeeItem(id: 'f2', label: 'Term 3 tuition', paise: 650000, due: _d(96)),
        ]
      : [];

  @override
  Future<List<Receipt>> receipts(String childId) async => [
        Receipt(number: 'RCT/2026-27/000142', label: 'Term 1 tuition', paise: 650000, paidOn: _d(-150), method: 'UPI'),
        Receipt(number: 'RCT/2026-27/000031', label: 'Admission and annual charges', paise: 420000, paidOn: _d(-250), method: 'Cash'),
      ];

  @override
  int convenienceFee(int paise) => 1200; // ₹12, the disclosed per-payment charge
}
