/// What the parent side shows, read live from the school's EduNova API.
/// Screens depend only on [ParentRepository].
library;

import 'api.dart';

enum Mark { present, absent, late, halfDay, leave, holiday, none }

Mark _mark(String? s) => switch (s) {
      'present' => Mark.present,
      'absent' => Mark.absent,
      'late' => Mark.late,
      'half_day' => Mark.halfDay,
      'leave' || 'excused' => Mark.leave,
      _ => Mark.none,
    };

/// Money arrives in rupees and is held in paise (integers). Never doubles.
int _paise(Object? rupees) => ((rupees as num? ?? 0) * 100).round();

DateTime _date(String s) {
  final p = s.split('-').map(int.parse).toList();
  return DateTime(p[0], p[1], p[2]);
}

class Child {
  const Child({required this.id, required this.name, required this.className});
  final String id;
  final String name;
  final String className;
  String get initials => name.split(' ').where((p) => p.isNotEmpty).take(2).map((p) => p[0]).join().toUpperCase();
}

class Family {
  const Family({required this.school, required this.children});
  final String school;
  final List<Child> children;
}

class TodayAttendance {
  const TodayAttendance({required this.mark, this.markedAt, this.teacher});
  final Mark mark;
  final DateTime? markedAt;
  final String? teacher;
}

class FeeItem {
  const FeeItem({required this.id, required this.label, required this.paise, required this.due});
  final String id;
  final String label;
  final int paise;
  final DateTime due;
}

class TodaySummary {
  const TodaySummary({required this.attendance, required this.week, required this.nextDue});
  final TodayAttendance attendance;
  final Map<DateTime, Mark> week;
  final FeeItem? nextDue;
}

class Notice {
  const Notice({required this.id, required this.title, required this.body, required this.from, required this.date, this.read = false, this.urgent = false, this.canEdit = false});
  final String id;
  final String title;
  final String body;
  final String from;
  final DateTime date;
  final bool read;
  final bool urgent;

  /// Written by this person, so they may take it down.
  final bool canEdit;
}

class Receipt {
  const Receipt({required this.number, required this.paise, required this.paidOn, required this.method});
  final String number;
  final int paise;
  final DateTime paidOn;
  final String method;
}

class Fees {
  const Fees({required this.dueNow, required this.upcoming, required this.receipts, required this.onlinePayment});
  final List<FeeItem> dueNow;
  final List<FeeItem> upcoming;
  final List<Receipt> receipts;
  final bool onlinePayment;
}

/// Anything that has a notice feed: parents and teachers read the same one.
abstract class NoticeSource {
  Future<List<Notice>> notices();
  Future<Notice> notice(String id);
}

abstract class ParentRepository implements NoticeSource {
  Future<Family> family();
  Future<TodaySummary> today(String childId);
  Future<Fees> fees(String childId);
}

class ApiRepository implements ParentRepository {
  ApiRepository(this.api);
  final Api api;

  @override
  Future<Family> family() async {
    final j = await api.get('/parent/children');
    final kids = (j['children'] as List).cast<Map<String, dynamic>>();
    return Family(
      school: j['school'] as String? ?? '',
      children: [
        for (final c in kids)
          Child(
            id: c['studentId'] as String,
            name: [c['firstName'], c['lastName']].whereType<String>().join(' '),
            className: [c['className'], c['sectionName']].whereType<String>().join(' '),
          ),
      ],
    );
  }

  @override
  Future<TodaySummary> today(String childId) async {
    final j = await api.get('/parent/children/$childId/today');
    final att = j['attendance'] as Map<String, dynamic>?;
    final marks = {
      for (final w in (j['week'] as List).cast<Map<String, dynamic>>()) _date(w['date'] as String): _mark(w['status'] as String?),
    };
    final monday = _date(j['weekStart'] as String);
    final due = j['nextDue'] as Map<String, dynamic>?;
    return TodaySummary(
      attendance: TodayAttendance(
        mark: _mark(att?['status'] as String?),
        markedAt: att == null ? null : DateTime.parse(att['markedAt'] as String).toLocal(),
        teacher: att?['markedBy'] as String?,
      ),
      // Monday to Saturday; days with nothing recorded show as not marked.
      week: {for (var i = 0; i < 6; i++) monday.add(Duration(days: i)): marks[monday.add(Duration(days: i))] ?? Mark.none},
      nextDue: due == null ? null : _fee(due),
    );
  }

  FeeItem _fee(Map<String, dynamic> f) => FeeItem(
        id: f['invoiceNo'] as String,
        label: (f['title'] as String?) ?? f['invoiceNo'] as String,
        paise: _paise(f['balance']),
        due: _date(f['dueDate'] as String),
      );

  Notice _notice(Map<String, dynamic> n) => Notice(
        id: n['id'] as String,
        title: n['title'] as String,
        body: (n['body'] ?? n['excerpt'] ?? '') as String,
        from: (n['createdBy'] as String?) ?? '',
        date: DateTime.parse(n['publishAt'] as String).toLocal(),
        read: n['read'] as bool? ?? true,
        canEdit: n['canEdit'] as bool? ?? false,
        urgent: n['priority'] == 'urgent' || n['priority'] == 'high',
      );

  @override
  Future<List<Notice>> notices() async {
    final j = await api.get('/notices?pageSize=50');
    return [for (final n in (j['data'] as List).cast<Map<String, dynamic>>()) _notice(n)];
  }

  /// Opening a notice marks it read on the server.
  @override
  Future<Notice> notice(String id) async => _notice(await api.get('/notices/$id'));

  @override
  Future<Fees> fees(String childId) async {
    final j = await api.get('/parent/children/$childId/fees');
    List<FeeItem> items(String k) => [for (final f in (j[k] as List).cast<Map<String, dynamic>>()) _fee(f)];
    return Fees(
      dueNow: items('dueNow'),
      upcoming: items('upcoming'),
      receipts: [
        for (final r in (j['receipts'] as List).cast<Map<String, dynamic>>())
          Receipt(
            number: r['receiptNo'] as String,
            paise: _paise(r['amount']),
            paidOn: _date(r['paidOn'] as String),
            method: r['method'] as String,
          ),
      ],
      onlinePayment: j['onlinePayment'] as bool? ?? false,
    );
  }
}
