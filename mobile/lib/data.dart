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

/// A calendar date from the API (YYYY-MM-DD).
DateTime dateOf(String s) {
  final p = s.split('-').map(int.parse).toList();
  return DateTime(p[0], p[1], p[2]);
}

/// A file on a piece of homework.
class Attachment {
  const Attachment({required this.id, required this.name});
  final String id;
  final String name;
  bool get isPdf => name.toLowerCase().endsWith('.pdf');

  static List<Attachment> list(Object? files) => [
        for (final f in (files as List? ?? const []).cast<Map<String, dynamic>>()) Attachment(id: f['id'] as String, name: f['name'] as String),
      ];
}

/// One period in a week. [weekday] is 1 for Monday, as in [DateTime.weekday].
class Lesson {
  const Lesson({required this.weekday, required this.period, required this.start, required this.end, required this.title, this.sub = '', this.date, this.insteadOf});
  final int weekday;
  final String period;

  /// "09:30", the school's own time.
  final String start, end;
  final String title, sub;

  /// Set when this is cover for a colleague on one day only.
  final DateTime? date;
  final String? insteadOf;
}

class Week {
  const Week({required this.today, required this.lessons});
  final DateTime today;
  final List<Lesson> lessons;
}

class ChildHomework {
  const ChildHomework({required this.id, required this.title, required this.body, required this.subject, required this.due, this.setBy = '', this.seen = false, this.files = const []});
  final String id, title, body, subject, setBy;
  final DateTime due;
  final bool seen;
  final List<Attachment> files;

  static ChildHomework fromJson(Map<String, dynamic> j) => ChildHomework(
        id: j['id'] as String,
        title: j['title'] as String,
        body: j['body'] as String? ?? '',
        subject: j['subjectName'] as String,
        due: dateOf(j['dueDate'] as String),
        setBy: j['setBy'] as String? ?? '',
        seen: j['seen'] as bool? ?? false,
        files: Attachment.list(j['files']),
      );
}

class HomeworkList {
  const HomeworkList({required this.today, required this.items});
  final DateTime today;
  final List<ChildHomework> items;
}

class SubjectMark {
  const SubjectMark({required this.name, required this.max, this.obtained, this.pass, this.absent = false});
  final String name;
  final num max;
  final num? obtained, pass;
  final bool absent;
  bool get failed => absent || (obtained != null && pass != null && obtained! < pass!);
}

class ExamResult {
  const ExamResult({required this.id, required this.name, required this.year, required this.obtained, required this.max, this.percentage, this.grade, this.outcome, this.subjects = const []});
  final String id, name, year;
  final num obtained, max;
  final num? percentage;
  final String? grade;

  /// pass, fail, compartment or absent.
  final String? outcome;
  final List<SubjectMark> subjects;
}

class Child {
  const Child({required this.id, required this.name, required this.className});
  final String id;
  final String name;
  final String className;
  String get initials => name.split(' ').where((p) => p.isNotEmpty).take(2).map((p) => p[0]).join().toUpperCase();
}

class Family {
  const Family({required this.school, required this.children, this.officePhone});
  final String school;
  final String? officePhone;
  final List<Child> children;
}

class TodayAttendance {
  const TodayAttendance({required this.mark, this.markedAt, this.teacher});
  final Mark mark;
  final DateTime? markedAt;
  final String? teacher;
}

class FeeItem {
  const FeeItem({required this.id, required this.label, required this.paise, required this.due, this.late = false, this.finePaise = 0});
  final String id;
  final String label;
  final int paise;
  final DateTime due;

  /// Past its due date, by the school's own calendar.
  final bool late;

  /// The late fine already inside [paise].
  final int finePaise;
}

class TodaySummary {
  const TodaySummary({required this.attendance, required this.week, required this.nextDue, required this.today, this.homework = const []});
  final DateTime today;

  /// Still to be handed in.
  final List<ChildHomework> homework;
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
  const Fees({required this.dueNow, required this.upcoming, required this.receipts, required this.onlinePayment, this.convenienceFee = 0, this.testMode = false});
  final List<FeeItem> dueNow;
  final List<FeeItem> upcoming;
  final List<Receipt> receipts;
  final bool onlinePayment;

  /// Paise, added once to each online payment.
  final int convenienceFee;
  final bool testMode;
}

/// An order the school's server opened with Razorpay. The amount is decided
/// there; the app only passes it on.
class PayOrder {
  const PayOrder({required this.id, required this.orderId, required this.keyId, required this.totalPaise});
  final String id, orderId, keyId;
  final int totalPaise;
}

/// Razorpay's signed answer, which the school's server checks.
class PayAnswer {
  const PayAnswer({required this.paymentId, required this.signature});
  final String paymentId, signature;
}

enum PayStatus { paid, pending, failed }

class PayState {
  const PayState({required this.id, required this.status, required this.paise, this.receipt, this.message});
  final String id;
  final PayStatus status;
  final int paise;
  final String? receipt, message;
}

/// Anything that has a notice feed: parents and teachers read the same one.
abstract class NoticeSource {
  Future<List<Notice>> notices();
  Future<Notice> notice(String id);
}

/// Who a notice goes to.
enum NoticeTo { everyone, parents, teachers, section }

class NoticeTarget {
  const NoticeTarget(this.to) : id = null, name = '';
  const NoticeTarget.section(String this.id, this.name) : to = NoticeTo.section;
  final NoticeTo to;
  final String? id;

  /// The class, as people say it. Empty for the groups.
  final String name;

  Map<String, String> get audience => switch (to) {
        NoticeTo.everyone => {'type': 'everyone'},
        NoticeTo.parents => {'type': 'role', 'roleKey': 'guardian'},
        NoticeTo.teachers => {'type': 'role', 'roleKey': 'teacher'},
        NoticeTo.section => {'type': 'section', 'sectionId': id!},
      };
}

/// Someone who can also write them: teachers and the principal.
abstract class NoticeWriter implements NoticeSource {
  Future<void> sendNotice({required NoticeTarget to, required String title, required String body});
  Future<void> removeNotice(String id);
}

/// Writing over the school's API, the same for everyone who may.
mixin ApiNoticeWriter implements NoticeWriter {
  Api get api;

  /// Saved but not yet published, when the signal dropped between the two.
  String? _unpublished;

  @override
  Future<Notice> notice(String id) => ApiRepository(api).notice(id);

  @override
  Future<void> sendNotice({required NoticeTarget to, required String title, required String body}) async {
    final input = {
      'title': title,
      'body': body,
      'audiences': [to.audience],
    };
    final saved = _unpublished;
    if (saved == null) {
      _unpublished = (await api.post('/notices', input))['id'] as String;
    } else {
      await api.patch('/notices/$saved', input);
    }
    await api.post('/notices/$_unpublished/publish');
    _unpublished = null;
  }

  @override
  Future<void> removeNotice(String id) => api.delete('/notices/$id');
}

abstract class ParentRepository implements NoticeSource {
  Future<Family> family();
  Future<TodaySummary> today(String childId);
  Future<Fees> fees(String childId);

  Future<HomeworkList> homework(String childId);
  Future<void> markSeen(String childId, String homeworkId);
  Future<Week> timetable(String childId);
  Future<List<ExamResult>> results(String childId);

  /// A link that opens the file without signing in, for five minutes.
  Future<Uri> fileLink(String fileId);

  Future<PayOrder> pay(String childId, List<String> invoiceIds);
  Future<PayState> confirmPayment(String id, PayAnswer answer);
  Future<PayState> payment(String id);
}

/// Shared by the parent and teacher sides.
Future<Uri> openLink(Api api, String fileId) async => Uri.parse('${Api.baseUrl}${(await api.post('/files/$fileId/link'))['path']}');

class ApiRepository implements ParentRepository {
  ApiRepository(this.api);
  final Api api;

  @override
  Future<Family> family() async {
    final j = await api.get('/parent/children');
    final kids = (j['children'] as List).cast<Map<String, dynamic>>();
    return Family(
      school: j['school'] as String? ?? '',
      officePhone: j['officePhone'] as String?,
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
      for (final w in (j['week'] as List).cast<Map<String, dynamic>>()) dateOf(w['date'] as String): _mark(w['status'] as String?),
    };
    final monday = dateOf(j['weekStart'] as String);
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
      today: dateOf(j['today'] as String? ?? j['weekStart'] as String),
      homework: [for (final h in (j['homework'] as List? ?? const []).cast<Map<String, dynamic>>()) ChildHomework.fromJson(h)],
    );
  }

  FeeItem _fee(Map<String, dynamic> f) => FeeItem(
        id: (f['invoiceId'] ?? f['invoiceNo']) as String,
        label: (f['title'] as String?) ?? f['invoiceNo'] as String,
        paise: _paise(f['balance']),
        due: dateOf(f['dueDate'] as String),
        late: f['late'] as bool? ?? false,
        finePaise: f['fine'] == null ? 0 : _paise(f['fine']),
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

  /// [sentOnly] leaves out drafts, which the office is also shown.
  @override
  Future<List<Notice>> notices({bool sentOnly = false}) async {
    final j = await api.get('/notices?pageSize=50${sentOnly ? '&status=published' : ''}');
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
            paidOn: dateOf(r['paidOn'] as String),
            method: r['method'] as String,
          ),
      ],
      onlinePayment: j['onlinePayment'] as bool? ?? false,
      convenienceFee: _paise(j['convenienceFee']),
      testMode: j['testMode'] as bool? ?? false,
    );
  }

  @override
  Future<HomeworkList> homework(String childId) async {
    final j = await api.get('/parent/children/$childId/homework');
    return HomeworkList(
      today: dateOf(j['today'] as String),
      items: [for (final h in (j['data'] as List).cast<Map<String, dynamic>>()) ChildHomework.fromJson(h)],
    );
  }

  @override
  Future<void> markSeen(String childId, String homeworkId) => api.post('/parent/children/$childId/homework/$homeworkId/seen');

  @override
  Future<Week> timetable(String childId) async {
    final j = await api.get('/parent/children/$childId/timetable');
    return Week(today: dateOf(j['today'] as String), lessons: [
      for (final e in (j['data'] as List).cast<Map<String, dynamic>>())
        Lesson(
          weekday: e['weekday'] as int,
          period: e['periodName'] as String,
          start: e['startTime'] as String,
          end: e['endTime'] as String,
          title: e['subjectName'] as String,
          sub: e['staffName'] as String? ?? '',
        ),
    ]);
  }

  @override
  Future<List<ExamResult>> results(String childId) async {
    final j = await api.get('/parent/children/$childId/results');
    return [
      for (final r in (j['data'] as List).cast<Map<String, dynamic>>())
        ExamResult(
          id: r['examId'] as String,
          name: r['name'] as String,
          year: r['sessionName'] as String,
          obtained: r['obtained'] as num,
          max: r['maxMarks'] as num,
          percentage: r['percentage'] as num?,
          grade: r['grade'] as String?,
          outcome: r['outcome'] as String?,
          subjects: [
            for (final m in (r['subjects'] as List).cast<Map<String, dynamic>>())
              SubjectMark(
                name: m['name'] as String,
                max: m['maxMarks'] as num,
                obtained: m['obtained'] as num?,
                pass: m['passMarks'] as num?,
                absent: m['absent'] as bool? ?? false,
              ),
          ],
        ),
    ];
  }

  @override
  Future<Uri> fileLink(String fileId) => openLink(api, fileId);

  @override
  Future<PayOrder> pay(String childId, List<String> invoiceIds) async {
    final j = await api.post('/parent/children/$childId/pay', {'invoiceIds': invoiceIds});
    return PayOrder(id: j['id'] as String, orderId: j['orderId'] as String, keyId: j['keyId'] as String, totalPaise: j['totalPaise'] as int);
  }

  PayState _pay(Map<String, dynamic> j) => PayState(
        id: j['id'] as String,
        status: switch (j['status']) { 'paid' => PayStatus.paid, 'failed' => PayStatus.failed, _ => PayStatus.pending },
        paise: _paise(j['amount']),
        receipt: j['receiptNo'] as String?,
        message: j['message'] as String?,
      );

  @override
  Future<PayState> confirmPayment(String id, PayAnswer answer) async =>
      _pay(await api.post('/parent/payments/$id/confirm', {'paymentId': answer.paymentId, 'signature': answer.signature}));

  @override
  Future<PayState> payment(String id) async => _pay(await api.get('/parent/payments/$id'));
}
