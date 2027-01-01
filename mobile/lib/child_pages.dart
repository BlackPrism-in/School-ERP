/// A child's homework, timetable and results, opened from Today.
library;

import 'package:flutter/material.dart';

import 'api.dart';
import 'data.dart';
import 'l10n.dart';
import 'outside.dart';
import 'theme.dart';
import 'week.dart';
import 'widgets.dart';

/// The child's name under the title, so a parent of two knows whose it is.
AppBar childBar(BuildContext context, String title, Child child) => AppBar(
      title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title),
        Text('${child.name}, ${child.className}', style: Theme.of(context).textTheme.bodySmall!.copyWith(color: Brand.slate)),
      ]),
      toolbarHeight: 68,
    );

class ChildHomeworkPage extends StatelessWidget {
  const ChildHomeworkPage({super.key, required this.repo, required this.child});
  final ParentRepository repo;
  final Child child;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: childBar(context, s.homework, child),
      body: Loader<HomeworkList>(
        load: () => repo.homework(child.id),
        builder: (context, list) {
          final toDo = list.items.where((h) => !h.due.isBefore(list.today)).toList()..sort((a, b) => a.due.compareTo(b.due));
          final earlier = list.items.where((h) => h.due.isBefore(list.today)).toList()..sort((a, b) => b.due.compareTo(a.due));
          return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
            if (toDo.isEmpty)
              Padding(padding: const EdgeInsets.symmetric(vertical: 16), child: Text(s.noHomework, style: t.bodyLarge!.copyWith(color: Brand.slate))),
            for (final h in toDo) _HomeworkCard(key: ValueKey(h.id), repo: repo, child: child, homework: h, today: list.today),
            if (earlier.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(s.homeworkEarlier, style: t.titleLarge),
              const SizedBox(height: 10),
              for (final h in earlier) _HomeworkCard(key: ValueKey(h.id), repo: repo, child: child, homework: h, today: list.today),
            ],
          ]);
        },
      ),
    );
  }
}

class _HomeworkCard extends StatefulWidget {
  const _HomeworkCard({super.key, required this.repo, required this.child, required this.homework, required this.today});
  final ParentRepository repo;
  final Child child;
  final ChildHomework homework;
  final DateTime today;

  @override
  State<_HomeworkCard> createState() => _HomeworkCardState();
}

class _HomeworkCardState extends State<_HomeworkCard> {
  late bool _seen = widget.homework.seen;
  bool _busy = false;

  Future<void> _mark() async {
    setState(() => _busy = true);
    try {
      await widget.repo.markSeen(widget.child.id, widget.homework.id);
      if (mounted) setState(() => _seen = true);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final h = widget.homework;
    final past = h.due.isBefore(widget.today);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Panel(children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Text(h.subject, style: t.bodyMedium!.copyWith(color: Brand.slate))),
          const SizedBox(width: 8),
          Tag(
            text: dueLabel(context, h.due, widget.today),
            fg: past ? Brand.slate : Brand.saffronInk,
            bg: past ? Brand.snow : Brand.saffron50,
          ),
        ]),
        const SizedBox(height: 4),
        Text(h.title, style: t.titleLarge),
        if (h.body.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(h.body, style: t.bodyLarge!.copyWith(height: 1.5))),
        FileLinks(files: h.files, link: widget.repo.fileLink),
        if (h.setBy.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(s.setBy(h.setBy), style: t.bodySmall!.copyWith(color: Brand.slate))),
        if (_seen)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Row(children: [
              const Icon(Icons.check_circle, size: 20, color: Brand.leaf),
              const SizedBox(width: 8),
              Text(s.seen, style: t.titleSmall!.copyWith(color: Brand.leaf)),
            ]),
          )
        else if (!past)
          Padding(
            padding: const EdgeInsets.only(top: 14),
            child: OutlinedButton.icon(onPressed: _busy ? null : _mark, icon: const Icon(Icons.check), label: Text(s.markSeen)),
          ),
      ]),
    );
  }
}

class ChildTimetablePage extends StatelessWidget {
  const ChildTimetablePage({super.key, required this.repo, required this.child});
  final ParentRepository repo;
  final Child child;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: childBar(context, S.of(context).timetable, child),
        body: Loader<Week>(load: () => repo.timetable(child.id), builder: (_, week) => WeekView(week: week)),
      );
}

class ChildResultsPage extends StatelessWidget {
  const ChildResultsPage({super.key, required this.repo, required this.child});
  final ParentRepository repo;
  final Child child;

  /// 88 rather than 88.0, but 61.5 as it is.
  static String _n(num v) => v == v.roundToDouble() ? '${v.round()}' : '$v';

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: childBar(context, s.results, child),
      body: Loader<List<ExamResult>>(
        load: () => repo.results(child.id),
        builder: (context, results) => ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
          if (results.isEmpty)
            Padding(padding: const EdgeInsets.symmetric(vertical: 16), child: Text(s.noResultsYet, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5))),
          for (final r in results)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Panel(
                title: r.name,
                trailing: switch (r.outcome) {
                  'pass' => Tag(text: s.passed, fg: Brand.leaf, bg: Brand.leaf50),
                  'fail' => Tag(text: s.notPassed, fg: Brand.rose, bg: Brand.rose50),
                  'compartment' => Tag(text: s.compartment, fg: Brand.saffronInk, bg: Brand.saffron50),
                  'absent' => Tag(text: s.absent, fg: Brand.slate, bg: Brand.snow),
                  _ => null,
                },
                children: [
                  Text(r.year, style: t.bodySmall!.copyWith(color: Brand.slate)),
                  const SizedBox(height: 8),
                  Wrap(spacing: 10, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    Text(s.marksOf(_n(r.obtained), _n(r.max)), style: t.headlineSmall),
                    Text([if (r.percentage != null) '${_n(r.percentage!)}%', ?r.grade].join(', '), style: t.titleMedium!.copyWith(color: Brand.slate)),
                  ]),
                  const Divider(height: 28, color: Brand.line),
                  for (final m in r.subjects)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 7),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(m.name, style: t.titleMedium),
                            if (m.failed && !m.absent) Text(s.belowPass, style: t.bodySmall!.copyWith(color: Brand.rose)),
                          ]),
                        ),
                        const SizedBox(width: 12),
                        Text(
                          m.absent ? s.absent : m.obtained == null ? '–' : s.marksOf(_n(m.obtained!), _n(m.max)),
                          style: t.titleMedium!.copyWith(color: m.failed ? Brand.rose : Brand.ink),
                        ),
                      ]),
                    ),
                ],
              ),
            ),
        ]),
      ),
    );
  }
}
