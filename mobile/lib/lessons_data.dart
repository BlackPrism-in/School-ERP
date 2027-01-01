/// Lesson plans: what each class will learn in a week, one for each subject.
library;

import 'api.dart';
import 'data.dart';
import 'teacher_data.dart' show isoDate;

enum PlanStatus { draft, sent, approved, returned }

class LessonPlan {
  const LessonPlan({required this.id, required this.week, required this.topic, this.how = '', required this.status, this.version = 1, this.note, this.by = ''});
  final String id, topic, how;

  /// A Monday.
  final DateTime week;
  final PlanStatus status;

  /// Goes back with the answer, so nobody approves words they have not read.
  final int version;

  /// What the principal asked for.
  final String? note;
  final String by;

  /// The teacher can still write in it.
  bool get open => status == PlanStatus.draft || status == PlanStatus.returned;

  static LessonPlan? fromJson(Map<String, dynamic>? j) => j == null
      ? null
      : LessonPlan(
          id: j['id'] as String,
          week: dateOf(j['weekStart'] as String),
          topic: j['topic'] as String,
          how: j['how'] as String,
          status: PlanStatus.values.byName(j['status'] as String),
          version: j['version'] as int,
          note: j['note'] as String?,
          by: j['writtenBy'] as String? ?? '',
        );
}

/// One subject in one class, and its plan for the week if there is one.
class PlanRow {
  const PlanRow({required this.sectionId, required this.subjectId, required this.className, required this.subject, this.periods = 0, this.before, this.teachers = '', this.plan});
  final String sectionId, subjectId, className, subject, teachers;

  /// Each week, from the timetable.
  final int periods;

  /// What the plan before this one was about.
  final String? before;
  final LessonPlan? plan;

  PlanRow.fromJson(Map<String, dynamic> j)
      : sectionId = j['sectionId'] as String? ?? '',
        subjectId = j['subjectId'] as String? ?? '',
        className = '${j['className']} ${j['sectionName']}',
        subject = j['subjectName'] as String,
        teachers = j['teachers'] as String? ?? '',
        periods = j['periods'] as int? ?? 0,
        before = (j['before'] as Map<String, dynamic>?)?['topic'] as String?,
        // Under "waiting" the plan is the row itself.
        plan = LessonPlan.fromJson(j.containsKey('plan') ? j['plan'] as Map<String, dynamic>? : j);
}

class PlanWeek {
  const PlanWeek({required this.week, required this.thisWeek, this.canWrite = false, this.rows = const [], this.waiting = const []});
  final DateTime week, thisWeek;
  final bool canWrite;
  final List<PlanRow> rows;

  /// For the principal: every plan to answer, whichever week it is for.
  final List<PlanRow> waiting;

  static List<PlanRow> _rows(Object? list) => [for (final r in (list as List? ?? const []).cast<Map<String, dynamic>>()) PlanRow.fromJson(r)];

  PlanWeek.fromJson(Map<String, dynamic> j)
      : week = dateOf(j['week'] as String),
        thisWeek = dateOf(j['thisWeek'] as String),
        canWrite = j['canWrite'] as bool? ?? false,
        rows = _rows(j['data']),
        waiting = _rows(j['waiting']);
}

String _week(DateTime? week) => week == null ? '' : '?week=${isoDate(week)}';

/// What a teacher does with plans.
abstract interface class PlanWriter {
  /// This week, unless asked for another.
  Future<PlanWeek> plans([DateTime? week]);
  Future<void> writePlan({required DateTime week, required String subjectId, required List<String> sectionIds, required String topic, required String how, required bool send});
  Future<void> changePlan(String id, {required String topic, required String how, required bool send});
  Future<void> takeBackPlan(String id);
  Future<void> removePlan(String id);
}

mixin ApiPlanWriter implements PlanWriter {
  Api get api;

  @override
  Future<PlanWeek> plans([DateTime? week]) async => PlanWeek.fromJson(await api.get('/lesson-plans/mine${_week(week)}'));

  @override
  Future<void> writePlan({required DateTime week, required String subjectId, required List<String> sectionIds, required String topic, required String how, required bool send}) =>
      api.post('/lesson-plans', {'week': isoDate(week), 'subjectId': subjectId, 'sectionIds': sectionIds, 'topic': topic, 'how': how, 'send': send});

  @override
  Future<void> changePlan(String id, {required String topic, required String how, required bool send}) => api.patch('/lesson-plans/$id', {'topic': topic, 'how': how, 'send': send});

  @override
  Future<void> takeBackPlan(String id) => api.post('/lesson-plans/$id/take-back');

  @override
  Future<void> removePlan(String id) => api.delete('/lesson-plans/$id');
}

/// What a principal does with them.
abstract interface class PlanReviewer {
  Future<PlanWeek> schoolPlans([DateTime? week]);

  /// A [note] asks for a change; without one the plan is approved.
  Future<void> answerPlan(LessonPlan plan, {String? note});
}

mixin ApiPlanReviewer implements PlanReviewer {
  Api get api;

  @override
  Future<PlanWeek> schoolPlans([DateTime? week]) async => PlanWeek.fromJson(await api.get('/lesson-plans${_week(week)}'));

  @override
  Future<void> answerPlan(LessonPlan plan, {String? note}) =>
      api.post('/lesson-plans/${plan.id}/review', {'approve': note == null, 'version': plan.version, 'note': ?note});
}
