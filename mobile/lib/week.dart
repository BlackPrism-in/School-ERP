import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'data.dart';
import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

/// "09:30" as the phone's language writes it.
String clock(BuildContext context, String time) {
  final p = time.split(':').map(int.parse).toList();
  return DateFormat.jm(Localizations.localeOf(context).languageCode).format(DateTime(2000, 1, 1, p[0], p[1]));
}

/// One period: when, what, and for cover, whose place is being taken.
class LessonTile extends StatelessWidget {
  const LessonTile(this.lesson, {super.key, this.showDate = false});
  final Lesson lesson;
  final bool showDate;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final l = lesson;
    final cover = l.date != null;
    final when = [if (showDate && cover) shortDate(context, l.date!), clock(context, l.start), '– ${clock(context, l.end)}'];
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(
          width: 92,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final (i, w) in when.indexed)
              Text(w, style: i == when.length - 1 ? t.bodySmall!.copyWith(color: Brand.slate) : t.titleSmall),
          ]),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(l.title, style: t.titleMedium),
            Text([l.period, if (l.sub.isNotEmpty) l.sub].join(', '), style: t.bodyMedium!.copyWith(color: Brand.slate)),
            if (cover)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Tag(text: l.insteadOf == null ? s.coverForYou : s.coverFor(l.insteadOf!), fg: Brand.saffronInk, bg: Brand.saffron50),
              ),
          ]),
        ),
      ]),
    );
  }
}

/// What someone has on [day]: the weekly periods plus any cover that day.
List<Lesson> lessonsOn(Week week, DateTime day) => [
      for (final l in week.lessons)
        if (l.date == null ? l.weekday == day.weekday : DateUtils.isSameDay(l.date, day)) l,
    ]..sort((a, b) => a.start.compareTo(b.start));

/// A week, one day at a time, opening on today.
class WeekView extends StatefulWidget {
  const WeekView({super.key, required this.week});
  final Week week;

  @override
  State<WeekView> createState() => _WeekViewState();
}

class _WeekViewState extends State<WeekView> {
  late final List<DateTime> _days;
  late DateTime _day;

  @override
  void initState() {
    super.initState();
    final today = widget.week.today;
    // On a Sunday with nothing on, the coming week is the useful one.
    final sunday = widget.week.lessons.any((l) => l.weekday == 7 && l.date == null);
    final start = today.weekday == 7 && !sunday ? DateTime(today.year, today.month, today.day + 1) : DateTime(today.year, today.month, today.day - today.weekday + 1);
    _days = [for (var i = 0; i < (sunday ? 7 : 6); i++) DateTime(start.year, start.month, start.day + i)];
    _day = _days.firstWhere((d) => DateUtils.isSameDay(d, today), orElse: () => _days.first);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final lang = Localizations.localeOf(context).languageCode;
    final covers = [
      for (final l in widget.week.lessons)
        if (l.date != null && !l.date!.isBefore(widget.week.today)) l,
    ]..sort((a, b) => a.date!.compareTo(b.date!));
    if (widget.week.lessons.isEmpty) {
      return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(24), children: [
        Text(s.noTimetable, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)),
      ]);
    }
    final lessons = lessonsOn(widget.week, _day);
    return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
      if (covers.isNotEmpty) ...[
        Panel(title: s.coverForYou, children: [for (final c in covers) LessonTile(c, showDate: true)]),
        const SizedBox(height: 16),
      ],
      Row(children: [
        for (final d in _days)
          Expanded(
            child: Semantics(
              button: true,
              selected: d == _day,
              label: DateFormat('EEEE', lang).format(d),
              excludeSemantics: true,
              onTap: () => setState(() => _day = d),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 3),
                child: Material(
                  color: d == _day ? Brand.indigo : Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => setState(() => _day = d),
                    child: Container(
                      height: 52,
                      alignment: Alignment.center,
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      // Short day names stay on one line at any text size.
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(DateFormat('E', lang).format(d), style: t.titleSmall!.copyWith(color: d == _day ? Colors.white : Brand.ink)),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
      ]),
      const SizedBox(height: 14),
      Panel(title: DateFormat('EEEE, d MMMM', lang).format(_day), children: [
        if (lessons.isEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(s.noLessons, style: t.bodyLarge!.copyWith(color: Brand.slate))),
        for (final l in lessons) LessonTile(l),
      ]),
    ]);
  }
}
