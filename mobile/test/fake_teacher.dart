import 'package:edunova/api.dart';
import 'package:edunova/data.dart';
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
  Future<void> sendNotice({required String sectionId, required String title, required String body}) async => notes.add('$sectionId: $title');
  @override
  Future<void> removeNotice(String id) async => notes.add('removed $id');
}
