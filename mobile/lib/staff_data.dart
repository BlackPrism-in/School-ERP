/// Staff attendance, as the office marks it and as each person sees their own.
library;

import 'data.dart';
import 'teacher_data.dart' show Attend;

class StaffPerson {
  const StaffPerson({required this.id, required this.name, this.job = '', this.status, this.onLeave = false});
  final String id, name, job;
  final Attend? status;

  /// Leave was approved for this day.
  final bool onLeave;

  /// What the phone starts from: what is saved, else approved leave, else here.
  Attend get starts => status ?? (onLeave ? Attend.leave : Attend.present);
}

class StaffRegister {
  const StaffRegister({required this.date, this.holiday, required this.people});
  final String date;
  final String? holiday;
  final List<StaffPerson> people;

  factory StaffRegister.fromJson(Map<String, dynamic> j) => StaffRegister(
        date: j['date'] as String,
        holiday: j['holiday'] as String?,
        people: [
          for (final p in (j['data'] as List).cast<Map<String, dynamic>>())
            StaffPerson(
              id: p['staffId'] as String,
              name: p['name'] as String,
              job: p['designation'] as String? ?? '',
              status: Attend.parse(p['status']),
              onLeave: p['onLeave'] as bool,
            ),
        ],
      );
}

class MyDay {
  const MyDay({required this.date, required this.status, this.arrived, this.leftAt, this.note});
  final DateTime date;
  final Attend status;

  /// "09:40", when the office noted it.
  final String? arrived, leftAt;
  final String? note;
}

class MyMonth {
  const MyMonth({required this.onStaff, required this.month, required this.thisMonth, required this.worked, required this.days});

  /// False when the sign-in is not linked to a staff record.
  final bool onStaff;
  final DateTime month, thisMonth;

  /// Half days count as half.
  final double worked;

  /// Latest first.
  final List<MyDay> days;
  int count(Attend a) => days.where((d) => d.status == a).length;

  factory MyMonth.fromJson(Map<String, dynamic> j) => MyMonth(
        onStaff: j['onStaff'] as bool,
        month: dateOf('${j['month']}-01'),
        thisMonth: dateOf('${(j['today'] as String).substring(0, 7)}-01'),
        worked: (j['worked'] as num).toDouble(),
        days: [
          for (final d in (j['data'] as List).cast<Map<String, dynamic>>())
            if (Attend.parse(d['status']) case final status?)
              MyDay(date: dateOf(d['date'] as String), status: status, arrived: d['checkIn'] as String?, leftAt: d['checkOut'] as String?, note: d['note'] as String?),
        ],
      );
}
