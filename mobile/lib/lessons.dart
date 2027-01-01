import 'package:flutter/material.dart';

import 'api.dart';
import 'l10n.dart';
import 'lessons_data.dart';
import 'theme.dart';
import 'widgets.dart';

Tag _tag(String text, PlanStatus? status) {
  final (fg, bg) = switch (status) {
    PlanStatus.sent => (Brand.saffronInk, Brand.saffron50),
    PlanStatus.approved => (Brand.leaf, Brand.leaf50),
    PlanStatus.returned => (Brand.rose, Brand.rose50),
    _ => (Brand.slate, Brand.snow),
  };
  return Tag(text: text, fg: fg, bg: bg);
}

DateTime _plus(DateTime d, int days) => DateTime(d.year, d.month, d.day + days);

/// The week being looked at, with the one before and after a tap away.
class _WeekBar extends StatelessWidget {
  const _WeekBar({required this.week, required this.thisWeek, required this.onPick});
  final DateTime week, thisWeek;
  final ValueChanged<DateTime> onPick;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final name = DateUtils.isSameDay(week, thisWeek)
        ? s.thisWeek
        : DateUtils.isSameDay(week, _plus(thisWeek, 7))
            ? s.nextWeek
            : DateUtils.isSameDay(week, _plus(thisWeek, -7))
                ? s.lastWeek
                : null;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(children: [
        IconButton(tooltip: s.weekBefore, onPressed: () => onPick(_plus(week, -7)), icon: const Icon(Icons.chevron_left)),
        Expanded(
          child: Column(children: [
            if (name != null) Text(name, style: t.titleLarge, textAlign: TextAlign.center),
            Text('${shortDate(context, week)} – ${shortDate(context, _plus(week, 5))}', style: name == null ? t.titleLarge : t.bodyMedium!.copyWith(color: Brand.slate), textAlign: TextAlign.center),
          ]),
        ),
        IconButton(tooltip: s.weekAfter, onPressed: () => onPick(_plus(week, 7)), icon: const Icon(Icons.chevron_right)),
      ]),
    );
  }
}

/// The plan as it is read: what, how, and what the principal asked for.
class _PlanText extends StatelessWidget {
  const _PlanText(this.plan);
  final LessonPlan plan;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SizedBox(height: 8),
      Text(plan.topic, style: t.titleMedium),
      if (plan.how.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(plan.how, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5))),
      if (plan.note != null && plan.status != PlanStatus.approved)
        Padding(padding: const EdgeInsets.only(top: 8), child: Text(s.principalSays(plan.note!), style: t.bodyLarge!.copyWith(color: Brand.rose, height: 1.5))),
    ]);
  }
}

// ------------------------------------------------------------------ teacher

/// Every subject this teacher has in every class, and its plan for the week.
class MyPlansPage extends StatefulWidget {
  const MyPlansPage({super.key, required this.repo});
  final PlanWriter repo;

  @override
  State<MyPlansPage> createState() => _MyPlansPageState();
}

class _MyPlansPageState extends State<MyPlansPage> {
  int _version = 0;

  /// Null for this week, which the school knows and the phone may not.
  DateTime? _week;

  Future<void> _write(PlanWeek page, PlanRow row) async {
    final others = row.plan != null
        ? const <PlanRow>[]
        : [for (final r in page.rows) if (r.subjectId == row.subjectId && r.sectionId != row.sectionId && r.plan == null) r];
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => _PlanForm(repo: widget.repo, week: page.week, row: row, others: others)));
    if (changed == true && mounted) setState(() => _version++);
  }

  Future<void> _takeBack(LessonPlan plan) async {
    try {
      await widget.repo.takeBackPlan(plan.id);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
    // Also after a refusal: the principal may just have answered.
    if (mounted) setState(() => _version++);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final quiet = t.bodyMedium!.copyWith(color: Brand.slate);
    String label(PlanStatus status) => switch (status) {
          PlanStatus.draft => s.planDraft,
          PlanStatus.sent => s.planSent,
          PlanStatus.approved => s.leaveApproved,
          PlanStatus.returned => s.planReturned,
        };
    return Scaffold(
      appBar: AppBar(title: Text(s.lessonPlans)),
      body: Loader<PlanWeek>(
        key: ValueKey((_version, _week)),
        load: () => widget.repo.plans(_week),
        builder: (context, page) => ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          if (page.rows.isEmpty)
            Text(s.noPlanSubjects, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5))
          else
            _WeekBar(week: page.week, thisWeek: page.thisWeek, onPick: (w) => setState(() => _week = w)),
          for (final r in page.rows)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Panel(
                title: '${r.className}, ${r.subject}',
                trailing: r.plan == null ? null : _tag(label(r.plan!.status), r.plan!.status),
                children: [
                  if (r.periods > 0) Text(s.periodsWeekly(r.periods), style: quiet),
                  if (r.plan case final plan?) ...[
                    _PlanText(plan),
                    if (plan.open) ...[
                      const SizedBox(height: 14),
                      FilledButton(onPressed: () => _write(page, r), child: Text(plan.status == PlanStatus.returned ? s.change : s.open)),
                    ],
                    if (plan.status == PlanStatus.sent) ...[
                      const SizedBox(height: 14),
                      OutlinedButton(onPressed: () => _takeBack(plan), child: Text(s.takeBack)),
                    ],
                  ] else ...[
                    if (r.before != null) Text(s.planBefore(r.before!), style: quiet),
                    const SizedBox(height: 14),
                    if (page.canWrite) FilledButton(onPressed: () => _write(page, r), child: Text(s.writePlan)) else Text(s.noPlan, style: quiet),
                  ],
                ],
              ),
            ),
        ]),
      ),
    );
  }
}

class _PlanForm extends StatefulWidget {
  const _PlanForm({required this.repo, required this.week, required this.row, required this.others});
  final PlanWriter repo;
  final DateTime week;
  final PlanRow row;

  /// Classes that learn the same and have no plan yet.
  final List<PlanRow> others;

  @override
  State<_PlanForm> createState() => _PlanFormState();
}

class _PlanFormState extends State<_PlanForm> {
  late final _topic = TextEditingController(text: widget.row.plan?.topic);
  late final _how = TextEditingController(text: widget.row.plan?.how);
  final Set<String> _also = {};
  bool _busy = false;
  bool _touched = false;

  @override
  void dispose() {
    _topic.dispose();
    _how.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() job, String done) async {
    FocusScope.of(context).unfocus();
    setState(() => _busy = true);
    try {
      await job();
      if (!mounted) return;
      say(context, done);
      Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save({required bool send}) {
    final s = S.of(context);
    final topic = _topic.text.trim(), how = _how.text.trim(), plan = widget.row.plan;
    return _run(
      () => plan != null
          ? widget.repo.changePlan(plan.id, topic: topic, how: how, send: send)
          : widget.repo.writePlan(week: widget.week, subjectId: widget.row.subjectId, sectionIds: [widget.row.sectionId, ..._also], topic: topic, how: how, send: send),
      send ? s.planIsSent : s.draftSaved,
    );
  }

  Future<void> _delete() async {
    final s = S.of(context);
    if (!await confirm(context, title: s.deletePlan, body: widget.row.plan!.topic, yes: s.delete)) return;
    if (mounted) await _run(() => widget.repo.removePlan(widget.row.plan!.id), s.planDeleted);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final r = widget.row, note = r.plan?.note;
    final ready = !_busy && _topic.text.trim().isNotEmpty;
    return PopScope(
      canPop: !_busy && !_touched,
      onPopInvokedWithResult: (popped, _) async {
        if (popped || _busy) return;
        final nav = Navigator.of(context);
        if (await confirm(context, title: s.unsavedTitle, body: s.unsavedHelp, yes: s.leave, no: s.stay)) nav.pop(false);
      },
      child: Scaffold(
        appBar: AppBar(title: Text(s.lessonPlan), actions: [
          if (r.plan != null) IconButton(tooltip: s.deletePlan, onPressed: _busy ? null : _delete, icon: const Icon(Icons.delete_outline)),
        ]),
        body: Column(children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
              Text('${r.className}, ${r.subject}', style: t.titleMedium),
              Text('${shortDate(context, widget.week)} – ${shortDate(context, _plus(widget.week, 5))}', style: t.bodyMedium!.copyWith(color: Brand.slate)),
              if (r.before != null) Text(s.planBefore(r.before!), style: t.bodyMedium!.copyWith(color: Brand.slate)),
              if (note != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(s.principalSays(note), style: t.bodyLarge!.copyWith(color: Brand.rose, height: 1.5))),
              const SizedBox(height: 20),
              TextField(
                controller: _topic,
                maxLength: 200,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(labelText: s.planTopic),
                onChanged: (_) => setState(() => _touched = true),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _how,
                minLines: 4,
                maxLines: 12,
                maxLength: 3000,
                buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(labelText: s.planHow, alignLabelWithHint: true),
                onChanged: (_) => setState(() => _touched = true),
              ),
              if (widget.others.isNotEmpty) ...[
                const SizedBox(height: 20),
                Text(s.samePlanFor, style: t.titleMedium),
                const SizedBox(height: 8),
                Wrap(spacing: 10, runSpacing: 4, children: [
                  for (final o in widget.others)
                    FilterChip(
                      label: Text(o.className),
                      selected: _also.contains(o.sectionId),
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: (on) => setState(() => on ? _also.add(o.sectionId) : _also.remove(o.sectionId)),
                    ),
                ]),
              ],
            ]),
          ),
          SafeArea(
            top: false,
            minimum: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              FilledButton(onPressed: ready ? () => _save(send: true) : null, child: Text(s.sendToPrincipal)),
              const SizedBox(height: 10),
              OutlinedButton(onPressed: ready ? () => _save(send: false) : null, child: Text(s.saveDraft)),
            ]),
          ),
        ]),
      ),
    );
  }
}

// ---------------------------------------------------------------- principal

/// Plans to answer first, then every class and whether its plan came.
class SchoolPlansPage extends StatefulWidget {
  const SchoolPlansPage({super.key, required this.repo});
  final PlanReviewer repo;

  @override
  State<SchoolPlansPage> createState() => _SchoolPlansPageState();
}

class _SchoolPlansPageState extends State<SchoolPlansPage> {
  int _version = 0;
  DateTime? _week;

  Future<void> _answer(PlanRow row, {required bool approve}) async {
    final s = S.of(context);
    String? note;
    if (!approve) {
      note = await askWhy(context, title: s.askChangeFor('${row.className}, ${row.subject}'), help: s.askChangeHelp, label: s.whatToChange, yes: s.sendBack, maxLength: 500);
      if (note == null) return;
    }
    try {
      await widget.repo.answerPlan(row.plan!, note: note);
      if (mounted) say(context, approve ? s.leaveApproved : s.sentBack);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
    // Also after a refusal: the teacher may have changed it meanwhile.
    if (mounted) setState(() => _version++);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final quiet = t.bodyMedium!.copyWith(color: Brand.slate);
    return Scaffold(
      appBar: AppBar(title: Text(s.lessonPlans)),
      body: Loader<PlanWeek>(
        key: ValueKey((_version, _week)),
        load: () => widget.repo.schoolPlans(_week),
        builder: (context, page) {
          final sent = page.rows.where((r) => r.plan != null).length;
          return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
            if (page.waiting.isEmpty) Padding(padding: const EdgeInsets.only(bottom: 16), child: Text(s.noPlansWaiting, style: t.bodyLarge!.copyWith(color: Brand.slate))),
            for (final r in page.waiting)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Panel(title: '${r.className}, ${r.subject}', children: [
                  Text('${r.plan!.by}, ${shortDate(context, r.plan!.week)} – ${shortDate(context, _plus(r.plan!.week, 5))}', style: quiet),
                  _PlanText(r.plan!),
                  const SizedBox(height: 14),
                  FilledButton(onPressed: () => _answer(r, approve: true), child: Text(s.approve)),
                  const SizedBox(height: 10),
                  OutlinedButton(onPressed: () => _answer(r, approve: false), child: Text(s.askChange)),
                ]),
              ),
            const SizedBox(height: 8),
            _WeekBar(week: page.week, thisWeek: page.thisWeek, onPick: (w) => setState(() => _week = w)),
            if (page.rows.isNotEmpty)
              Panel(title: s.plansCame(sent, page.rows.length), children: [
                for (final r in page.rows) ...[
                  const Divider(height: 24),
                  MergeSemantics(
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${r.className}, ${r.subject}', style: t.titleMedium),
                          Text(r.teachers, style: quiet),
                          if (r.plan != null) Text(r.plan!.topic, style: t.bodyLarge),
                        ]),
                      ),
                      const SizedBox(width: 12),
                      _tag(
                        switch (r.plan?.status) {
                          PlanStatus.sent => s.leaveWaiting,
                          PlanStatus.approved => s.leaveApproved,
                          PlanStatus.returned => s.planSentBack,
                          _ => s.planNotSent,
                        },
                        r.plan?.status,
                      ),
                    ]),
                  ),
                ],
              ]),
          ]);
        },
      ),
    );
  }
}
