/// What a principal looks after from the phone, read live from the school's
/// EduNova API. Nothing is kept on the phone: old figures would mislead.
library;

import 'dart:async';

import 'api.dart';
import 'data.dart';
import 'lessons_data.dart';
import 'staff_data.dart';
import 'teacher_data.dart';

/// A day with classes nobody is taking, because someone is on leave.
class CoverGap {
  const CoverGap({required this.date, required this.periods, required this.away});
  final DateTime date;
  final int periods;

  /// Who is away, as names.
  final String away;
}

class MoneyToday {
  const MoneyToday({required this.collected, required this.payments, required this.due, required this.overdueStudents});

  /// In paise, like every amount in the app.
  final int collected, due;
  final int payments, overdueStudents;
}

/// Who on the staff is in today.
class StaffToday {
  const StaffToday({required this.total, required this.marked, required this.present, this.absent = const [], this.onLeave = const []});
  final int total, marked, present;

  /// Names. Approved leave counts before anyone is marked.
  final List<String> absent, onLeave;
}

class SchoolDay {
  const SchoolDay({required this.date, required this.school, this.holiday, this.classes = const [], this.cover = const [], this.money, this.leaveWaiting = 0, this.plansWaiting = 0, this.staff});
  final DateTime date;
  final String school;
  final String? holiday;

  /// Every class that has students.
  final List<TeacherClass> classes;
  final List<CoverGap> cover;

  /// Null for someone who may not see the school's fees.
  final MoneyToday? money;
  final int leaveWaiting;

  /// Lesson plans nobody has answered.
  final int plansWaiting;

  /// Null on a staff holiday.
  final StaffToday? staff;

  List<TeacherClass> get unmarked => [for (final c in classes) if (!c.done) c];
  List<TeacherClass> get marked => [for (final c in classes) if (c.done) c];
  int get present => classes.fold(0, (n, c) => n + c.present);
  int get absent => classes.fold(0, (n, c) => n + c.absent);
}

/// Leave someone on the staff has asked for.
class StaffLeave {
  const StaffLeave({required this.leave, required this.name, this.job = ''});
  final Leave leave;
  final String name, job;
}

abstract class PrincipalRepository implements NoticeWriter, PlanReviewer {
  Future<SchoolDay> day();

  /// Today's staff register.
  Future<StaffRegister> staffRegister();

  /// Answers with how many of today's periods have no teacher now.
  Future<int> saveStaff(StaffRegister register, Map<String, Attend> changed);

  /// Those waiting first, then the latest answered.
  Future<List<StaffLeave>> requests();

  /// Answers with the first day their classes need someone, if any do.
  Future<DateTime?> decide(String id, {required bool approve, String? note});
}

class ApiPrincipalRepository with ApiNoticeWriter, ApiPlanReviewer implements PrincipalRepository {
  ApiPrincipalRepository(this.api);
  @override
  final Api api;

  /// The API sends school-wide totals as text, such as "1250.50".
  static int _paise(Object? amount) => (double.parse(amount as String) * 100).round();

  @override
  Future<SchoolDay> day() async {
    final (j, leave) = await (api.get('/dashboard/summary'), api.get('/leave?status=pending')).wait
        // Both go to the same server, so the first failure speaks for both.
        .onError<ParallelWaitError<Object?, (AsyncError?, AsyncError?)>>((e, _) => throw (e.errors.$1 ?? e.errors.$2)!.error);
    final fees = j['fees'] as Map<String, dynamic>?;
    final staff = j['staffToday'] as Map<String, dynamic>?;
    List<String> away({required bool leave}) => [
          for (final a in (staff?['away'] as List? ?? const []).cast<Map<String, dynamic>>())
            if (a['leave'] == leave) a['name'] as String,
        ];
    return SchoolDay(
      date: dateOf(j['today'] as String),
      school: (j['school'] as Map<String, dynamic>?)?['name'] as String? ?? '',
      holiday: (j['holiday'] as Map<String, dynamic>?)?['name'] as String?,
      classes: [
        for (final c in (j['classes'] as List).cast<Map<String, dynamic>>())
          if (c['students'] as int > 0) TeacherClass.fromJson(c),
      ],
      cover: [
        for (final c in (j['coverNeeded'] as List? ?? const []).cast<Map<String, dynamic>>())
          CoverGap(date: dateOf(c['date'] as String), periods: c['periods'] as int, away: c['away'] as String),
      ],
      money: fees == null
          ? null
          : MoneyToday(
              collected: _paise(fees['collectedToday']),
              payments: fees['paymentsToday'] as int,
              due: _paise(fees['outstanding']),
              overdueStudents: fees['overdueStudents'] as int,
            ),
      leaveWaiting: (leave['data'] as List).length,
      plansWaiting: j['plansWaiting'] as int? ?? 0,
      staff: staff == null || staff['holiday'] == true || staff['total'] == 0
          ? null
          : StaffToday(
              total: staff['total'] as int,
              marked: staff['marked'] as int,
              present: staff['present'] as int,
              absent: away(leave: false),
              onLeave: away(leave: true),
            ),
    );
  }

  @override
  Future<StaffRegister> staffRegister() async => StaffRegister.fromJson(await api.get('/staff-attendance'));

  @override
  Future<int> saveStaff(StaffRegister register, Map<String, Attend> changed) async {
    final j = await api.put('/staff-attendance', {
      'date': register.date,
      'entries': [for (final MapEntry(:key, :value) in changed.entries) {'staffId': key, 'status': value.wire}],
    });
    return j['coverPeriods'] as int;
  }

  @override
  Future<List<StaffLeave>> requests() async {
    final j = await api.get('/leave');
    return [
      for (final l in (j['data'] as List).cast<Map<String, dynamic>>())
        StaffLeave(leave: Leave.fromJson(l), name: l['staffName'] as String, job: l['designation'] as String? ?? ''),
    ];
  }

  @override
  Future<DateTime?> decide(String id, {required bool approve, String? note}) async {
    final j = await api.post('/leave/$id/decide', {'approve': approve, 'note': ?note});
    final from = j['coverFrom'] as String?;
    return from == null ? null : dateOf(from);
  }

  @override
  Future<List<Notice>> notices() => ApiRepository(api).notices(sentOnly: true);
}
