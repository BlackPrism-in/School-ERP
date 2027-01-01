/// What a teacher works with, read live from the school's EduNova API, with
/// today's classes kept on the phone so attendance works without a signal.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'api.dart';
import 'data.dart';

String isoDate(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// The API sends the holiday and the school as `{name}`, or null.
String? _nameOf(Map<String, dynamic> j, String key) => (j[key] as Map<String, dynamic>?)?['name'] as String?;

/// The statuses a teacher can give. Names match the API.
enum Attend {
  present('present'),
  absent('absent'),
  late('late'),
  halfDay('half_day'),
  leave('leave'),
  excused('excused');

  const Attend(this.wire);
  final String wire;
  static Attend? parse(Object? s) => values.where((v) => v.wire == s).firstOrNull;
}

class TeacherClass {
  const TeacherClass({required this.id, required this.name, required this.students, required this.marked, required this.present, required this.absent});
  final String id;
  final String name;
  final int students, marked, present, absent;
  bool get done => students > 0 && marked >= students;

  static TeacherClass fromJson(Map<String, dynamic> c, {bool fresh = true}) => TeacherClass(
        id: c['sectionId'] as String,
        name: '${c['className']} ${c['sectionName']}',
        students: c['students'] as int,
        marked: fresh ? c['marked'] as int : 0,
        present: fresh ? c['present'] as int : 0,
        absent: fresh ? c['absent'] as int : 0,
      );
}

class TeacherDay {
  const TeacherDay({required this.date, required this.school, required this.classes, this.holiday, this.offline = false, this.drafts = const []});
  final String date;
  final String school;
  final String? holiday;
  final List<TeacherClass> classes;
  final bool offline;
  final List<RegisterDraft> drafts;

  RegisterDraft? draftFor(String sectionId) => drafts.where((d) => d.sectionId == sectionId && d.date == date).firstOrNull;
}

class RegisterStudent {
  const RegisterStudent({required this.enrolmentId, required this.name, this.rollNo, this.status, this.locked = false});
  final String enrolmentId;
  final String name;
  final String? rollNo;
  final Attend? status;

  /// Settled too long ago for a teacher to change; the office can correct it.
  final bool locked;
}

class Register {
  const Register({required this.sectionId, required this.className, required this.date, required this.students, this.version, this.holiday, this.offline = false, this.draft});
  final String sectionId;
  final String className;
  final String date;
  final List<RegisterStudent> students;
  final String? version;
  final String? holiday;
  final bool offline;
  final RegisterDraft? draft;
}

/// A register marked on this phone that the school does not have yet.
class RegisterDraft {
  const RegisterDraft({required this.sectionId, required this.className, required this.date, required this.marks, this.baseVersion, this.problem});
  final String sectionId;
  final String className;
  final String date;
  final Map<String, Attend> marks;
  final String? baseVersion;

  /// Why the school refused it. Null while it is only waiting for a signal.
  final String? problem;

  /// What the class card shows while this waits, counted as the school counts.
  int get present => marks.values.where((m) => m == Attend.present || m == Attend.late).length;
  int get absent => marks.values.where((m) => m == Attend.absent).length;

  String get key => '$sectionId|$date';

  RegisterDraft copyWith({String? Function()? baseVersion, String? problem}) => RegisterDraft(
        sectionId: sectionId,
        className: className,
        date: date,
        marks: marks,
        baseVersion: baseVersion == null ? this.baseVersion : baseVersion(),
        problem: problem,
      );

  Map<String, dynamic> toJson() => {
        'sectionId': sectionId,
        'className': className,
        'date': date,
        'baseVersion': baseVersion,
        'problem': problem,
        'marks': {for (final e in marks.entries) e.key: e.value.wire},
      };

  static RegisterDraft fromJson(Map<String, dynamic> j) => RegisterDraft(
        sectionId: j['sectionId'] as String,
        className: j['className'] as String,
        date: j['date'] as String,
        baseVersion: j['baseVersion'] as String?,
        problem: j['problem'] as String?,
        marks: {
          for (final e in (j['marks'] as Map<String, dynamic>).entries) e.key: Attend.parse(e.value) ?? Attend.present,
        },
      );
}

enum Sent { delivered, waiting }

class Paper {
  const Paper({required this.id, required this.sectionId, required this.subject, required this.className, required this.exam, required this.total, required this.left});
  final String id;
  final String sectionId;
  final String subject;
  final String className;
  final String exam;
  final int total, left;
}

/// Mark components in the order the API names them.
const markParts = ['theory', 'practical', 'objective'];

class MarkRow {
  const MarkRow({required this.enrolmentId, required this.name, this.rollNo, this.absent = false, this.entered = false, this.marks = const {}});
  final String enrolmentId;
  final String name;
  final String? rollNo;
  final bool absent;

  /// Already has a saved mark, so it cannot go back to blank.
  final bool entered;
  final Map<String, num> marks;
}

class MarkSheet {
  const MarkSheet({required this.canEnter, required this.maxima, required this.rows});
  final bool canEnter;

  /// Only the components this paper uses.
  final Map<String, num> maxima;
  final List<MarkRow> rows;
}

/// A class and subject this teacher may set homework for.
class HomeworkTarget {
  const HomeworkTarget({required this.sectionId, required this.subjectId, required this.className, required this.subject});
  final String sectionId, subjectId, className, subject;
}

class TeacherHomework {
  const TeacherHomework({required this.id, required this.title, required this.body, required this.subject, required this.className, required this.due, this.setBy = '', this.canEdit = false, this.files = const [], this.seen = 0, this.students = 0});
  final String id, title, body, subject, className, setBy;
  final DateTime due;
  final bool canEdit;
  final List<Attachment> files;
  final int seen, students;
}

class TeacherHomeworkList {
  const TeacherHomeworkList({required this.today, required this.items});
  final DateTime today;
  final List<TeacherHomework> items;
}

enum LeaveStatus { pending, approved, rejected, cancelled }

class Leave {
  const Leave({required this.id, required this.from, required this.to, required this.reason, required this.status, this.note});
  final String id, reason;
  final DateTime from, to;
  final LeaveStatus status;
  final String? note;
}

class LeaveList {
  const LeaveList({required this.canAsk, required this.today, required this.items});

  /// False until the office links this sign-in to a staff record.
  final bool canAsk;
  final DateTime today;
  final List<Leave> items;

  /// The server's own rule: not answered yet, or approved but not started.
  bool canCancel(Leave l) => l.status == LeaveStatus.pending || (l.status == LeaveStatus.approved && l.from.isAfter(today));
}

abstract class TeacherRepository implements NoticeSource {
  Future<TeacherDay> day();
  Future<Register> register(String sectionId, String date);
  Future<Sent> sendRegister(RegisterDraft draft, {bool overwrite = false});
  Future<void> discardDraft(RegisterDraft draft);

  /// Tries every waiting register again. True when the list changed.
  Future<bool> flush();
  Future<int> waiting();

  Future<List<Paper>> papers();
  Future<MarkSheet> sheet(Paper paper);
  Future<void> saveMarks(Paper paper, List<MarkRow> rows);

  Future<void> sendNotice({required String sectionId, required String title, required String body});
  Future<void> removeNotice(String id);

  /// This teacher's own periods, then any cover they have been given.
  Future<Week> week();

  Future<List<HomeworkTarget>> homeworkTargets();
  Future<TeacherHomeworkList> homework();

  /// Creates it, or changes [id]. Answers with its id.
  Future<String> saveHomework({String? id, required HomeworkTarget? target, required String title, required String body, DateTime? due});
  Future<void> removeHomework(String id);
  Future<Attachment> addFile(String homeworkId, String name, Uint8List bytes, String type);
  Future<void> removeFile(String fileId);
  Future<Uri> fileLink(String fileId);

  Future<LeaveList> leave();
  Future<void> askLeave({required DateTime from, required DateTime to, required String reason});
  Future<void> cancelLeave(String id);
}

class ApiTeacherRepository implements TeacherRepository {
  ApiTeacherRepository(this.api, {FlutterSecureStorage? storage, DateTime Function()? now})
      : _store = storage ?? const FlutterSecureStorage(),
        _now = now ?? DateTime.now;

  final Api api;
  final FlutterSecureStorage _store;
  final DateTime Function() _now;

  // Class lists and drafts name children, so they live in the same encrypted
  // storage as the session and are wiped with it (Api.forget).
  static const _dayKey = '${Api.dataPrefix}day';
  static const _weekKey = '${Api.dataPrefix}week';
  static const _draftsKey = '${Api.dataPrefix}drafts';
  static String _registerKey(String id) => '${Api.dataPrefix}register_$id';

  Future<Map<String, dynamic>?> _read(String key) async {
    final raw = await _store.read(key: key);
    return raw == null ? null : jsonDecode(raw) as Map<String, dynamic>;
  }

  // One change at a time, or two saves together would each write back the
  // list the other had not seen.
  Future<void> _lock = Future.value();
  Future<T> _exclusive<T>(Future<T> Function() action) {
    final run = _lock.then((_) => action());
    _lock = run.then((_) {}, onError: (_) {});
    return run;
  }

  Future<List<RegisterDraft>> _drafts() async {
    final j = await _read(_draftsKey);
    return [for (final d in (j?['drafts'] as List? ?? const [])) RegisterDraft.fromJson(d as Map<String, dynamic>)];
  }

  Future<void> _putDraft(RegisterDraft d) => _exclusive(() async => _write([...(await _drafts()).where((x) => x.key != d.key), d]));
  Future<void> _dropDraft(RegisterDraft d) => _exclusive(() async => _write((await _drafts()).where((x) => x.key != d.key).toList()));

  /// Swaps or removes the draft that was just sent, unless the teacher has
  /// saved a newer one for the same class while it was on its way.
  Future<void> _settle(RegisterDraft sent, [RegisterDraft? now]) => _exclusive(() async {
        final same = jsonEncode(sent.toJson());
        await _write([
          for (final x in await _drafts())
            if (x.key != sent.key || jsonEncode(x.toJson()) != same) x else ?now,
        ]);
      });
  Future<void> _write(List<RegisterDraft> all) => all.isEmpty
      ? _store.delete(key: _draftsKey)
      : _store.write(key: _draftsKey, value: jsonEncode({'drafts': [for (final d in all) d.toJson()]}));

  @override
  Future<TeacherDay> day() async {
    Map<String, dynamic> j;
    var offline = false;
    try {
      j = await api.get('/dashboard/summary');
      await _store.write(key: _dayKey, value: jsonEncode(j));
      unawaited(_keepRegisters(j));
    } on ApiException catch (e) {
      final saved = e.offline ? await _read(_dayKey) : null;
      if (saved == null) rethrow;
      j = saved;
      offline = true;
    }
    final date = offline ? isoDate(_now()) : j['today'] as String;
    // Yesterday's counts say nothing about today.
    final fresh = j['today'] == date;
    return TeacherDay(
      date: date,
      school: _nameOf(j, 'school') ?? '',
      holiday: fresh ? _nameOf(j, 'holiday') : null,
      classes: [for (final c in (j['classes'] as List).cast<Map<String, dynamic>>()) TeacherClass.fromJson(c, fresh: fresh)],
      offline: offline,
      drafts: await _drafts(),
    );
  }

  /// Fetches today's class lists ahead of time, so a register opens even if
  /// the signal is gone by the time the teacher reaches the room.
  Future<void> _keepRegisters(Map<String, dynamic> day) async {
    for (final c in (day['classes'] as List).cast<Map<String, dynamic>>()) {
      try {
        await _fetchRegister(c['sectionId'] as String, day['today'] as String);
      } on ApiException {
        return;
      }
    }
  }

  Future<Map<String, dynamic>> _fetchRegister(String sectionId, String date) async {
    final j = await api.get('/attendance/register?sectionId=$sectionId&date=$date');
    await _store.write(key: _registerKey(sectionId), value: jsonEncode(j));
    return j;
  }

  @override
  Future<Register> register(String sectionId, String date) async {
    Map<String, dynamic> j;
    var offline = false;
    try {
      j = await _fetchRegister(sectionId, date);
    } on ApiException catch (e) {
      final saved = e.offline ? await _read(_registerKey(sectionId)) : null;
      if (saved == null) rethrow;
      j = saved;
      offline = true;
    }
    final sameDay = j['date'] == date;
    final section = j['section'] as Map<String, dynamic>;
    final canCorrect = j['canCorrect'] as bool? ?? false;
    return Register(
      sectionId: sectionId,
      className: '${section['className']} ${section['name']}',
      date: date,
      version: sameDay ? (j['version'] as String?) : null,
      holiday: sameDay ? _nameOf(j, 'holiday') : null,
      offline: offline,
      draft: (await _drafts()).where((d) => d.sectionId == sectionId && d.date == date).firstOrNull,
      students: [
        for (final s in (j['students'] as List).cast<Map<String, dynamic>>())
          RegisterStudent(
            enrolmentId: s['enrolmentId'] as String,
            name: s['name'] as String,
            rollNo: s['rollNo'] as String?,
            status: sameDay ? Attend.parse(s['status']) : null,
            locked: sameDay && (s['needsCorrection'] as bool? ?? false) && !canCorrect,
          ),
      ],
    );
  }

  Future<void> _post(RegisterDraft d, {bool overwrite = false}) => api.post('/attendance/register', {
        'sectionId': d.sectionId,
        'date': d.date,
        'entries': [for (final e in d.marks.entries) {'enrolmentId': e.key, 'status': e.value.wire}],
        if (!overwrite) 'baseVersion': d.baseVersion,
      });

  @override
  Future<Sent> sendRegister(RegisterDraft draft, {bool overwrite = false}) async {
    // Saved before sending: if the app is closed mid-request nothing is lost.
    await _putDraft(draft);
    try {
      await _post(draft, overwrite: overwrite);
      await _dropDraft(draft);
      return Sent.delivered;
    } on ApiException catch (e) {
      if (e.tryLater) return Sent.waiting;
      // The school refused it. The teacher is looking at the reason now, and
      // it stays on Today until they send it again or drop it.
      if (!e.signedOut) await _putDraft(draft.copyWith(problem: e.message));
      rethrow;
    }
  }

  @override
  Future<void> discardDraft(RegisterDraft draft) => _dropDraft(draft);

  Future<bool>? _flushing;

  @override
  Future<bool> flush() => _flushing ??= _flush().whenComplete(() => _flushing = null);

  Future<bool> _flush() async {
    var changed = false;
    for (final d in await _drafts()) {
      if (d.problem != null) continue;
      try {
        await _post(d);
        await _settle(d);
        changed = true;
      } on ApiException catch (e) {
        // No signal, or signed out: keep everything for next time.
        if (e.tryLater || e.signedOut) return changed;
        await _settle(d, d.copyWith(problem: e.message));
        changed = true;
      }
    }
    return changed;
  }

  @override
  Future<int> waiting() async => (await _drafts()).length;

  @override
  Future<List<Paper>> papers() async {
    final j = await api.get('/teacher/papers');
    return [
      for (final p in (j['data'] as List).cast<Map<String, dynamic>>())
        Paper(
          id: p['examSubjectId'] as String,
          sectionId: p['sectionId'] as String,
          subject: p['subjectName'] as String,
          className: '${p['className']} ${p['sectionName']}',
          exam: p['examName'] as String,
          total: p['total'] as int,
          left: p['left'] as int,
        ),
    ];
  }

  @override
  Future<MarkSheet> sheet(Paper paper) async {
    final j = await api.get('/exams/subjects/${paper.id}/marks?sectionId=${paper.sectionId}');
    final maxima = j['maxima'] as Map<String, dynamic>;
    return MarkSheet(
      canEnter: j['canEnter'] as bool,
      maxima: {for (final p in markParts) if ((maxima[p] as num) > 0) p: maxima[p] as num},
      rows: [
        for (final s in (j['students'] as List).cast<Map<String, dynamic>>())
          MarkRow(
            enrolmentId: s['enrolmentId'] as String,
            name: s['name'] as String,
            rollNo: s['rollNo'] as String?,
            absent: s['isAbsent'] as bool? ?? false,
            entered: s['markId'] != null,
            // Postgres numerics may arrive as text.
            marks: {for (final p in markParts) if (num.tryParse('${s['${p}Marks']}') case final num v) p: v},
          ),
      ],
    );
  }

  @override
  Future<void> saveMarks(Paper paper, List<MarkRow> rows) => api.post('/exams/subjects/${paper.id}/marks', {
        'sectionId': paper.sectionId,
        'entries': [
          for (final r in rows)
            {
              'enrolmentId': r.enrolmentId,
              'isAbsent': r.absent,
              if (!r.absent)
                for (final p in markParts) '${p}Marks': r.marks[p],
            },
        ],
      });

  @override
  Future<List<Notice>> notices() => ApiRepository(api).notices();
  @override
  Future<Notice> notice(String id) => ApiRepository(api).notice(id);

  /// Saved but not yet published, when the signal dropped between the two.
  String? _unpublished;

  @override
  Future<void> sendNotice({required String sectionId, required String title, required String body}) async {
    final input = {
      'title': title,
      'body': body,
      'audiences': [
        {'type': 'section', 'sectionId': sectionId},
      ],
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

  @override
  Future<Week> week() async {
    Map<String, dynamic> j;
    var offline = false;
    try {
      j = await api.get('/timetable/mine');
      await _store.write(key: _weekKey, value: jsonEncode(j));
    } on ApiException catch (e) {
      final saved = e.offline ? await _read(_weekKey) : null;
      if (saved == null) rethrow;
      j = saved;
      offline = true;
    }
    Lesson lesson(Map<String, dynamic> e, {DateTime? date}) => Lesson(
          weekday: date?.weekday ?? e['weekday'] as int,
          period: e['periodName'] as String,
          start: e['startTime'] as String,
          end: e['endTime'] as String,
          title: '${e['className']} ${e['sectionName']}',
          sub: e['subjectName'] as String,
          date: date,
          insteadOf: e['insteadOf'] as String?,
        );
    return Week(today: dateOf(offline ? isoDate(_now()) : j['today'] as String), lessons: [
      for (final e in (j['entries'] as List).cast<Map<String, dynamic>>()) lesson(e),
      for (final c in (j['covers'] as List).cast<Map<String, dynamic>>()) lesson(c, date: dateOf(c['date'] as String)),
    ]);
  }

  @override
  Future<List<HomeworkTarget>> homeworkTargets() async => [
        for (final o in ((await api.get('/homework/options'))['data'] as List).cast<Map<String, dynamic>>())
          HomeworkTarget(
            sectionId: o['sectionId'] as String,
            subjectId: o['subjectId'] as String,
            className: '${o['className']} ${o['sectionName']}',
            subject: o['subjectName'] as String,
          ),
      ];

  @override
  Future<TeacherHomeworkList> homework() async {
    final j = await api.get('/homework');
    return TeacherHomeworkList(today: dateOf(j['today'] as String), items: [
      for (final h in (j['data'] as List).cast<Map<String, dynamic>>())
        TeacherHomework(
          id: h['id'] as String,
          title: h['title'] as String,
          body: h['body'] as String? ?? '',
          subject: h['subjectName'] as String,
          className: '${h['className']} ${h['sectionName']}',
          due: dateOf(h['dueDate'] as String),
          setBy: h['createdBy'] as String? ?? '',
          canEdit: h['canEdit'] as bool? ?? false,
          files: Attachment.list(h['files']),
          seen: h['seenCount'] as int,
          students: h['studentCount'] as int,
        ),
    ]);
  }

  @override
  Future<String> saveHomework({String? id, required HomeworkTarget? target, required String title, required String body, DateTime? due}) async {
    final input = {'title': title, 'body': body, if (due != null) 'dueDate': isoDate(due)};
    if (id != null) {
      await api.patch('/homework/$id', input);
      return id;
    }
    final row = await api.post('/homework', {...input, 'sectionId': target!.sectionId, 'subjectId': target.subjectId});
    return row['id'] as String;
  }

  @override
  Future<void> removeHomework(String id) => api.delete('/homework/$id');

  @override
  Future<Attachment> addFile(String homeworkId, String name, Uint8List bytes, String type) async {
    final j = await api.upload('/homework/$homeworkId/files?name=${Uri.encodeQueryComponent(name)}', bytes, type);
    return Attachment(id: j['id'] as String, name: j['name'] as String);
  }

  @override
  Future<void> removeFile(String fileId) => api.delete('/files/$fileId');
  @override
  Future<Uri> fileLink(String fileId) => openLink(api, fileId);

  @override
  Future<LeaveList> leave() async {
    final j = await api.get('/leave/mine');
    return LeaveList(canAsk: j['canAsk'] as bool, today: dateOf(j['today'] as String), items: [
      for (final l in (j['data'] as List).cast<Map<String, dynamic>>())
        Leave(
          id: l['id'] as String,
          from: dateOf(l['fromDate'] as String),
          to: dateOf(l['toDate'] as String),
          reason: l['reason'] as String,
          status: LeaveStatus.values.byName(l['status'] as String),
          note: l['decisionNote'] as String?,
        ),
    ]);
  }

  @override
  Future<void> askLeave({required DateTime from, required DateTime to, required String reason}) =>
      api.post('/leave', {'fromDate': isoDate(from), 'toDate': isoDate(to), 'reason': reason});
  @override
  Future<void> cancelLeave(String id) => api.post('/leave/$id/cancel');
}
