import 'dart:typed_data';

import 'package:edunova/api.dart';
import 'package:edunova/data.dart';
import 'package:edunova/lessons_data.dart';
import 'package:edunova/staff_data.dart';
import 'package:edunova/teacher_data.dart';

/// Fixed answers for widget tests and screenshots. Lives only under test/.
class FakeTeacher implements TeacherRepository {
  static const today = '2026-12-28';
  static const _names = ['Asha Roy', 'Bikram Tamang', 'Chandni Das', 'Dev Sarkar', 'Farhan Ali', 'Gita Subba'];

  /// Set to make the next send fail with this.
  ApiException? refuse;
  bool offline = false;
  RegisterDraft? draft;
  final List<(RegisterDraft, bool)> sent = [];
  final List<MarkRow> savedMarks = [];
  final List<String> notes = [];
  bool noTimetable = false;
  ApiException? refuseFile;

  @override
  Future<TeacherDay> day() async => TeacherDay(
        date: today,
        school: 'Test School',
        offline: offline,
        drafts: [?draft],
        classes: const [
          TeacherClass(id: 's1', name: 'Class 5 A', students: 6, marked: 0, present: 0, absent: 0),
          TeacherClass(id: 's2', name: 'Class 6 B', students: 31, marked: 31, present: 29, absent: 2),
        ],
      );

  @override
  Future<Register> register(String sectionId, String date) async => Register(
        sectionId: sectionId,
        className: 'Class 5 A',
        date: date,
        offline: offline,
        draft: draft,
        students: [for (final (i, n) in _names.indexed) RegisterStudent(enrolmentId: 'e$i', name: n, rollNo: '${i + 1}')],
      );

  @override
  Future<Sent> sendRegister(RegisterDraft d, {bool overwrite = false}) async {
    sent.add((d, overwrite));
    final r = refuse;
    refuse = null;
    if (r != null) {
      draft = d.copyWith(problem: r.message);
      throw r;
    }
    draft = offline ? d : null;
    return offline ? Sent.waiting : Sent.delivered;
  }

  @override
  Future<void> discardDraft(RegisterDraft d) async => draft = null;
  @override
  Future<bool> flush() async => false;
  @override
  Future<int> waiting() async => draft == null ? 0 : 1;

  @override
  Future<List<Paper>> papers() async => const [
        Paper(id: 'p1', sectionId: 's1', subject: 'Mathematics', className: 'Class 5 A', exam: 'Term 2', total: 6, left: 4),
        Paper(id: 'p2', sectionId: 's2', subject: 'Mathematics', className: 'Class 6 B', exam: 'Term 2', total: 31, left: 0),
      ];

  @override
  Future<MarkSheet> sheet(Paper paper) async => MarkSheet(canEnter: true, maxima: const {'theory': 80, 'practical': 20}, rows: [
        const MarkRow(enrolmentId: 'e0', name: 'Asha Roy', rollNo: '1', entered: true, marks: {'theory': 61.5, 'practical': 18}),
        const MarkRow(enrolmentId: 'e1', name: 'Bikram Tamang', rollNo: '2', entered: true, absent: true),
        const MarkRow(enrolmentId: 'e2', name: 'Chandni Das', rollNo: '3'),
      ]);

  @override
  Future<void> saveMarks(Paper paper, List<MarkRow> rows) async => savedMarks.addAll(rows);

  @override
  Future<List<Notice>> notices() async => [
        Notice(id: 'n1', title: 'Bring your atlas', body: 'Maps tomorrow.', from: 'Maya Thomas', date: DateTime(2026, 12, 27), read: true, canEdit: true),
        Notice(id: 'n2', title: 'Staff meeting', body: 'Friday at 4 pm.', from: 'Office', date: DateTime(2026, 12, 26)),
      ];
  @override
  Future<Notice> notice(String id) async => (await notices()).firstWhere((n) => n.id == id);
  @override
  Future<void> sendNotice({required NoticeTarget to, required String title, required String body}) async => notes.add('${to.id}: $title');
  @override
  Future<void> removeNotice(String id) async => notes.add('removed $id');

  static final _today = DateTime(2026, 12, 28);

  @override
  Future<Week> week() async {
    if (noTimetable) throw const ApiException('not_found', 'No.');
    return Week(today: _today, lessons: [
      const Lesson(weekday: 1, period: 'Period 1', start: '09:15', end: '10:00', title: 'Class 5 A', sub: 'Mathematics'),
      const Lesson(weekday: 2, period: 'Period 3', start: '11:00', end: '11:45', title: 'Class 6 B', sub: 'Mathematics'),
      Lesson(weekday: 1, period: 'Period 4', start: '12:00', end: '12:45', title: 'Class 7 A', sub: 'English', date: _today, insteadOf: 'Anil Roy'),
    ]);
  }

  @override
  Future<List<HomeworkTarget>> homeworkTargets() async => const [
        HomeworkTarget(sectionId: 's1', subjectId: 'm', className: 'Class 5 A', subject: 'Mathematics'),
        HomeworkTarget(sectionId: 's2', subjectId: 'm', className: 'Class 6 B', subject: 'Mathematics'),
      ];
  @override
  Future<TeacherHomeworkList> homework() async => TeacherHomeworkList(today: _today, items: [
        TeacherHomework(id: 'h1', title: 'Exercise 4.2, questions 1 to 10', body: 'Show your working.', subject: 'Mathematics', className: 'Class 5 A', due: DateTime(2026, 12, 29), setBy: 'Maya Thomas', canEdit: true, files: const [Attachment(id: 'f1', name: 'worksheet.pdf')], seen: 4, students: 6),
        TeacherHomework(id: 'h2', title: 'Learn the poem', body: '', subject: 'English', className: 'Class 5 A', due: DateTime(2026, 12, 21), setBy: 'Anil Roy', seen: 6, students: 6),
      ]);
  @override
  Future<String> saveHomework({String? id, required HomeworkTarget? target, required String title, required String body, DateTime? due}) async {
    notes.add('homework ${id ?? target!.sectionId}: $title, ${due == null ? 'same date' : isoDate(due)}');
    return id ?? 'new';
  }

  @override
  Future<void> removeHomework(String id) async => notes.add('took down $id');
  @override
  Future<Attachment> addFile(String homeworkId, String name, Uint8List bytes, String type) async {
    final r = refuseFile;
    refuseFile = null;
    if (r != null) throw r;
    notes.add('file $homeworkId $name $type');
    return Attachment(id: 'f9', name: name);
  }

  @override
  Future<void> removeFile(String fileId) async => notes.add('removed file $fileId');
  @override
  Future<Uri> fileLink(String fileId) async => Uri.parse('https://school.test/files/open/$fileId');

  @override
  Future<LeaveList> leave() async => LeaveList(canAsk: true, today: _today, items: [
        Leave(id: 'l1', from: DateTime(2027, 1, 4), to: DateTime(2027, 1, 5), reason: 'Family wedding', status: LeaveStatus.pending),
        Leave(id: 'l2', from: DateTime(2026, 11, 2), to: DateTime(2026, 11, 2), reason: 'Fever', status: LeaveStatus.approved, note: 'Get well soon'),
      ]);
  @override
  Future<void> askLeave({required DateTime from, required DateTime to, required String reason}) async => notes.add('leave ${isoDate(from)} ${isoDate(to)}: $reason');
  @override
  Future<void> cancelLeave(String id) async => notes.add('cancelled $id');

  bool onStaff = true;
  @override
  Future<MyMonth> myAttendance([DateTime? month]) async {
    final m = month ?? DateTime(2026, 12);
    return MyMonth(
      onStaff: onStaff,
      month: m,
      thisMonth: DateTime(2026, 12),
      worked: m.month == 12 ? 2.5 : 0,
      days: [
        if (m.month == 12) ...[
          MyDay(date: DateTime(2026, 12, 11), status: Attend.halfDay, leftAt: '12:30', note: 'Doctor'),
          MyDay(date: DateTime(2026, 12, 10), status: Attend.late, arrived: '09:40'),
          MyDay(date: DateTime(2026, 12, 9), status: Attend.absent),
          MyDay(date: DateTime(2026, 12, 8), status: Attend.present),
        ],
      ],
    );
  }

  final Map<String, LessonPlan?> plan = {
    's1': LessonPlan(id: 'p1', week: DateTime(2026, 12, 28), topic: 'Fractions', how: 'Pages 40 to 44', status: PlanStatus.returned, note: 'Add a short test', by: 'Maya Thomas'),
  };

  @override
  Future<PlanWeek> plans([DateTime? week]) async => PlanWeek(
        week: week ?? DateTime(2026, 12, 28),
        thisWeek: DateTime(2026, 12, 28),
        canWrite: week == null || !week.isBefore(DateTime(2026, 12, 28)),
        rows: [
          for (final (id, name) in [('s1', 'Class 5 A'), ('s2', 'Class 5 B'), ('s3', 'Class 6 B')])
            PlanRow(sectionId: id, subjectId: 'maths', className: name, subject: 'Maths', periods: 5, before: 'Long division', plan: week == null ? plan[id] : null),
        ],
      );

  @override
  Future<void> writePlan({required DateTime week, required String subjectId, required List<String> sectionIds, required String topic, required String how, required bool send}) async {
    for (final id in sectionIds) {
      plan[id] = LessonPlan(id: 'new $id', week: week, topic: topic, how: how, status: send ? PlanStatus.sent : PlanStatus.draft);
    }
    notes.add('plan ${isoDate(week)} ${sectionIds.join('+')} ${send ? 'sent' : 'draft'}: $topic');
  }

  @override
  Future<void> changePlan(String id, {required String topic, required String how, required bool send}) async => notes.add('changed $id ${send ? 'sent' : 'draft'}: $topic, $how');

  @override
  Future<void> takeBackPlan(String id) async {
    final r = refuse;
    refuse = null;
    if (r != null) throw r;
    notes.add('took back $id');
  }

  @override
  Future<void> removePlan(String id) async => notes.add('deleted $id');
}
