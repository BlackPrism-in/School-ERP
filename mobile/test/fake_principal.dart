import 'package:edunova/api.dart';
import 'package:edunova/data.dart';
import 'package:edunova/lessons_data.dart';
import 'package:edunova/principal_data.dart';
import 'package:edunova/staff_data.dart';
import 'package:edunova/teacher_data.dart';

/// Fixed answers for widget tests and screenshots. Lives only under test/.
class FakePrincipal implements PrincipalRepository {
  String? holiday;
  bool allMarked = false;
  bool seesMoney = true;
  DateTime? coverFrom = DateTime(2027, 1, 4);

  /// Set to make the next answer fail with this.
  ApiException? refuse;
  final List<String> notes = [];
  final Map<String, LeaveStatus> answered = {};

  List<StaffLeave> get _leave => [
        StaffLeave(
            name: 'Maya Thomas',
            job: 'Teacher',
            leave: Leave(id: 'l1', from: DateTime(2027, 1, 4), to: DateTime(2027, 1, 5), reason: 'Family wedding in Kalimpong', status: answered['l1'] ?? LeaveStatus.pending)),
        StaffLeave(
            name: 'Anil Roy',
            job: 'Teacher',
            leave: Leave(id: 'l2', from: DateTime(2026, 12, 14), to: DateTime(2026, 12, 14), reason: 'Exam duty elsewhere', status: LeaveStatus.rejected, note: 'We need you that day')),
      ];

  @override
  Future<SchoolDay> day() async => SchoolDay(
        date: DateTime(2026, 12, 28),
        school: 'Test School',
        holiday: holiday,
        classes: [
          const TeacherClass(id: 's1', name: 'Class 5 A', students: 30, marked: 30, present: 28, absent: 2),
          const TeacherClass(id: 's2', name: 'Class 5 B', students: 32, marked: 32, present: 31, absent: 1),
          TeacherClass(id: 's3', name: 'Class 6 A', students: 31, marked: allMarked ? 31 : 12, present: allMarked ? 31 : 12, absent: 0),
          TeacherClass(id: 's4', name: 'Class 7 A', students: 28, marked: allMarked ? 28 : 0, present: allMarked ? 28 : 0, absent: 0),
        ],
        cover: [CoverGap(date: DateTime(2026, 12, 29), periods: 2, away: 'Anil Roy')],
        money: seesMoney ? const MoneyToday(collected: 1250050, payments: 3, due: 54600000, overdueStudents: 14) : null,
        leaveWaiting: _leave.where((l) => l.leave.status == LeaveStatus.pending).length,
        plansWaiting: waitingPlans.length,
        // A holiday for everyone is one for the staff too.
        staff: holiday == null ? staff : null,
      );

  StaffToday? staff = const StaffToday(total: 3, marked: 0, present: 0, onLeave: ['Maya Thomas']);
  Map<String, Attend> staffMarks = {};
  int coverPeriods = 0;

  @override
  Future<StaffRegister> staffRegister() async => StaffRegister(date: '2026-12-28', people: [
        StaffPerson(id: 'p1', name: 'Anil Roy', job: 'Teacher', status: staffMarks['p1']),
        StaffPerson(id: 'p2', name: 'Maya Thomas', job: 'Teacher', status: staffMarks['p2'], onLeave: true),
        StaffPerson(id: 'p3', name: 'Ratan Das', job: 'Clerk', status: staffMarks['p3']),
      ]);

  @override
  Future<int> saveStaff(StaffRegister register, Map<String, Attend> changed) async {
    final r = refuse;
    refuse = null;
    if (r != null) throw r;
    staffMarks.addAll(changed);
    notes.add('staff ${register.date}: ${changed.entries.map((e) => '${e.key} ${e.value.wire}').join(', ')}');
    return coverPeriods;
  }

  @override
  Future<List<StaffLeave>> requests() async => _leave;

  @override
  Future<DateTime?> decide(String id, {required bool approve, String? note}) async {
    final r = refuse;
    refuse = null;
    if (r != null) throw r;
    answered[id] = approve ? LeaveStatus.approved : LeaveStatus.rejected;
    notes.add('${approve ? 'approved' : 'turned down'} $id${note == null ? '' : ': $note'}');
    return approve ? coverFrom : null;
  }

  @override
  Future<List<Notice>> notices() async => [
        Notice(id: 'n1', title: 'School closed on Friday', body: 'Because of the municipal election.', from: 'Principal', date: DateTime(2026, 12, 27), read: true, canEdit: true, urgent: true),
      ];
  @override
  Future<Notice> notice(String id) async => (await notices()).first;
  @override
  Future<void> sendNotice({required NoticeTarget to, required String title, required String body}) async => notes.add('${to.id ?? to.to.name}: $title');
  @override
  Future<void> removeNotice(String id) async => notes.add('removed $id');

  List<LessonPlan> waitingPlans = [
    LessonPlan(id: 'p1', week: DateTime(2027, 1, 4), topic: 'Fractions', how: 'Pages 40 to 44', status: PlanStatus.sent, version: 2, by: 'Maya Thomas'),
  ];

  @override
  Future<PlanWeek> schoolPlans([DateTime? week]) async => PlanWeek(
        week: week ?? DateTime(2026, 12, 28),
        thisWeek: DateTime(2026, 12, 28),
        waiting: [for (final p in waitingPlans) PlanRow(sectionId: 's1', subjectId: 'maths', className: 'Class 5 A', subject: 'Maths', plan: p)],
        rows: [
          PlanRow(sectionId: 's1', subjectId: 'maths', className: 'Class 5 A', subject: 'Maths', teachers: 'Maya Thomas', plan: LessonPlan(id: 'p0', week: DateTime(2026, 12, 28), topic: 'Long division', status: PlanStatus.approved)),
          const PlanRow(sectionId: 's2', subjectId: 'science', className: 'Class 5 B', subject: 'Science', teachers: 'Anil Roy'),
        ],
      );

  @override
  Future<void> answerPlan(LessonPlan plan, {String? note}) async {
    final r = refuse;
    refuse = null;
    if (r != null) throw r;
    waitingPlans = [];
    notes.add('plan ${plan.id} v${plan.version}: ${note ?? 'approved'}');
  }
}
