import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'alerts.dart';
import 'api.dart';
import 'data.dart';
import 'l10n.dart';
import 'more.dart';
import 'notices.dart';
import 'principal_data.dart';
import 'staff.dart';
import 'teacher.dart' show NoteBanner;
import 'teacher_data.dart';
import 'teacher_leave.dart' show leaveDays, leaveTag;
import 'theme.dart';
import 'widgets.dart';

/// The principal's side: how today is going, leave to answer, notices, more.
class PrincipalShell extends StatefulWidget {
  const PrincipalShell({super.key, required this.repo, required this.name, required this.onLanguage, required this.onSignOut, this.switches = const [], this.tapped});
  final PrincipalRepository repo;

  /// An alert that was tapped, to open the page it is about.
  final ValueNotifier<Alert?>? tapped;
  final String name;
  final VoidCallback onLanguage;
  final VoidCallback onSignOut;

  /// The other sides of the app this person has.
  final List<(String, VoidCallback)> switches;

  @override
  State<PrincipalShell> createState() => _PrincipalShellState();
}

class _PrincipalShellState extends State<PrincipalShell> with WidgetsBindingObserver {
  int _tab = 0;
  int _version = 0;
  DateTime _loaded = DateTime.now();
  SchoolDay? _last;

  /// Leave requests nobody has answered, shown on the tab.
  final _waiting = ValueNotifier(0);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.tapped?.addListener(_follow);
    WidgetsBinding.instance.addPostFrameCallback((_) => _follow());
  }

  @override
  void dispose() {
    widget.tapped?.removeListener(_follow);
    WidgetsBinding.instance.removeObserver(this);
    _waiting.dispose();
    super.dispose();
  }

  /// "Not marked yet" must not be this morning's list when they look again.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && DateTime.now().difference(_loaded) > const Duration(minutes: 2)) setState(() => _version++);
  }

  void _follow() {
    final alert = widget.tapped?.value;
    // One about a child belongs to the parent side.
    if (!mounted || alert == null || alert.forParent) return;
    widget.tapped!.value = null;
    Navigator.of(context).popUntil((r) => r.isFirst);
    setState(() {
      _tab = alert.kind.startsWith('leave_') ? 1 : alert.kind == 'notice' ? 2 : 0;
      _version++;
    });
  }

  Future<SchoolDay> _day() async {
    final day = await widget.repo.day();
    _last = day;
    _loaded = DateTime.now();
    if (mounted) _waiting.value = day.leaveWaiting;
    return day;
  }

  Future<List<StaffLeave>> _requests() async {
    final all = await widget.repo.requests();
    _loaded = DateTime.now();
    if (mounted) _waiting.value = all.where((r) => r.leave.status == LeaveStatus.pending).length;
    return all;
  }

  Future<void> _staff() async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StaffRegisterPage(repo: widget.repo)));
    if (mounted) setState(() => _version++);
  }

  Future<bool> _write() async {
    SchoolDay? day = _last;
    try {
      day ??= await _day();
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
      return false;
    }
    if (!mounted) return false;
    final classes = [for (final c in day.classes) NoticeTarget.section(c.id, c.name)];
    return await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => WriteNoticePage(repo: widget.repo, classes: classes, wholeSchool: true))) ?? false;
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final page = switch (_tab) {
      0 => _SchoolToday(key: ValueKey('day$_version'), name: widget.name, load: _day, onLeave: () => setState(() => _tab = 1), onStaff: _staff),
      1 => _Requests(key: ValueKey('leave$_version'), repo: widget.repo, load: _requests, onAnswered: () => setState(() => _version++)),
      2 => NoticesPage(repo: widget.repo, onWrite: _write),
      _ => MorePage(school: _last?.school ?? '', onLanguage: widget.onLanguage, onSignOut: widget.onSignOut, switches: widget.switches),
    };
    Widget leaveIcon(Icon icon) => ValueListenableBuilder(
          valueListenable: _waiting,
          builder: (_, n, _) => Badge(isLabelVisible: n > 0, label: Text('$n'), backgroundColor: Brand.rose, child: icon),
        );
    return Scaffold(
      body: SafeArea(bottom: false, child: Padding(padding: EdgeInsets.only(top: _tab == 0 ? 0 : 12), child: page)),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: [
          NavigationDestination(icon: const Icon(Icons.wb_sunny_outlined), selectedIcon: const Icon(Icons.wb_sunny, color: Brand.indigo), label: s.today),
          NavigationDestination(icon: leaveIcon(const Icon(Icons.beach_access_outlined)), selectedIcon: leaveIcon(const Icon(Icons.beach_access, color: Brand.indigo)), label: s.leaveTab),
          NavigationDestination(icon: const Icon(Icons.campaign_outlined), selectedIcon: const Icon(Icons.campaign, color: Brand.indigo), label: s.notices),
          NavigationDestination(icon: const Icon(Icons.menu), selectedIcon: const Icon(Icons.menu, color: Brand.indigo), label: s.more),
        ],
      ),
    );
  }
}

class _SchoolToday extends StatelessWidget {
  const _SchoolToday({super.key, required this.name, required this.load, required this.onLeave, required this.onStaff});
  final String name;
  final Future<SchoolDay> Function() load;
  final VoidCallback onLeave, onStaff;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final lang = Localizations.localeOf(context).languageCode;
    final quiet = t.bodyMedium!.copyWith(color: Brand.slate);
    return Loader<SchoolDay>(
      load: load,
      builder: (context, day) {
        final unmarked = day.unmarked, marked = day.marked, money = day.money;
        // On a holiday nobody is asked to mark, so nothing is missing.
        final school = day.holiday == null && day.classes.isNotEmpty;
        return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 16, 16, 24), children: [
          Text(DateFormat('EEEE, d MMMM', lang).format(day.date), style: t.bodyLarge!.copyWith(color: Brand.slate)),
          Text(name, style: t.headlineMedium),
          const SizedBox(height: 14),
          if (day.holiday != null) NoteBanner(icon: Icons.beach_access, text: s.holidayToday(day.holiday!)),
          if (day.leaveWaiting > 0) ...[
            Card(
              child: ListTile(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                leading: const ToneIcon(Icons.beach_access_outlined, bg: Brand.saffron50, fg: Brand.saffronInk),
                title: Text(s.requestsWaiting(day.leaveWaiting), style: t.titleMedium),
                trailing: const Icon(Icons.chevron_right),
                onTap: onLeave,
              ),
            ),
            const SizedBox(height: 12),
          ],
          if (school) ...[
            Panel(title: s.attendance, children: [
              const SizedBox(height: 6),
              Row(children: [
                Expanded(child: _Figure(value: '${day.present}', label: s.present, color: Brand.leaf)),
                Expanded(child: _Figure(value: '${day.absent}', label: s.absent, color: day.absent > 0 ? Brand.rose : Brand.ink)),
              ]),
              const SizedBox(height: 14),
              ExcludeSemantics(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: LinearProgressIndicator(value: marked.length / day.classes.length, minHeight: 10, backgroundColor: Brand.line, color: Brand.leaf),
                ),
              ),
              const SizedBox(height: 8),
              Text(unmarked.isEmpty ? s.allMarked : s.classesMarked(marked.length, day.classes.length), style: t.bodyLarge),
              if (unmarked.isNotEmpty) ...[
                const Divider(height: 28),
                Text(s.notMarked, style: t.titleMedium!.copyWith(color: Brand.saffronInk)),
                for (final c in unmarked) _Line(c.name, c.marked == 0 ? s.studentCount(c.students) : s.partMarked(c.marked, c.students)),
              ],
              if (marked.isNotEmpty)
                Theme(
                  data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                  child: ExpansionTile(
                    tilePadding: EdgeInsets.zero,
                    title: Text(s.markedClasses, style: t.titleMedium),
                    children: [for (final c in marked) _Line(c.name, s.presentAbsent(c.present, c.absent))],
                  ),
                ),
            ]),
            const SizedBox(height: 12),
          ],
          if (day.staff case final staff?) ...[
            Panel(title: s.staff, children: [
              const SizedBox(height: 6),
              if (staff.marked == 0)
                Text(s.notMarked, style: t.titleMedium!.copyWith(color: Brand.saffronInk))
              else
                Row(children: [
                  Expanded(child: _Figure(value: '${staff.present}', label: s.staffIn, color: Brand.leaf)),
                  Expanded(child: _Figure(value: '${staff.absent.length + staff.onLeave.length}', label: s.staffAway, color: staff.absent.isEmpty ? Brand.ink : Brand.rose)),
                ]),
              if (staff.absent.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text('${s.absent}: ${staff.absent.join(', ')}', style: t.bodyLarge)),
              if (staff.onLeave.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text('${s.onLeave}: ${staff.onLeave.join(', ')}', style: t.bodyLarge)),
              if (staff.marked > 0 && staff.marked < staff.total) Padding(padding: const EdgeInsets.only(top: 10), child: Text(s.staffLeft(staff.total - staff.marked), style: quiet)),
              const SizedBox(height: 14),
              staff.marked < staff.total
                  ? FilledButton(onPressed: onStaff, child: Text(s.markStaff))
                  : OutlinedButton(onPressed: onStaff, child: Text(s.seeOrChange)),
            ]),
            const SizedBox(height: 12),
          ],
          if (day.cover.isNotEmpty) ...[
            Panel(title: s.coverNeeded, children: [
              for (final c in day.cover)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${DateFormat('EEE, d MMM', lang).format(c.date)}: ${s.periodCount(c.periods)}', style: t.titleMedium),
                    Text(s.awayNames(c.away), style: quiet),
                  ]),
                ),
              const SizedBox(height: 10),
              Text(s.coverOnWebsite, style: quiet),
            ]),
            const SizedBox(height: 12),
          ],
          if (money != null)
            Panel(title: s.fees, children: [
              const SizedBox(height: 6),
              _Figure(value: rupees(money.collected), label: s.collectedToday(money.payments), color: Brand.leaf),
              const Divider(height: 28),
              _Line(s.stillDue, rupees(money.due)),
              _Line(s.overdueStudents, '${money.overdueStudents}', alert: money.overdueStudents > 0),
            ]),
        ]);
      },
    );
  }
}

/// A number worth seeing from arm's length, and what it counts.
class _Figure extends StatelessWidget {
  const _Figure({required this.value, required this.label, required this.color});
  final String value, label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return MergeSemantics(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(value, style: t.headlineLarge!.copyWith(color: color, fontWeight: FontWeight.w700, height: 1.1)),
        Text(label, style: t.bodyMedium!.copyWith(color: Brand.slate)),
      ]),
    );
  }
}

/// A name on the left and what is known about it on the right.
class _Line extends StatelessWidget {
  const _Line(this.name, this.value, {this.alert = false});
  final String name, value;
  final bool alert;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return MergeSemantics(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 7),
        // Large text puts the value under the name rather than cutting it.
        child: Wrap(alignment: WrapAlignment.spaceBetween, spacing: 12, children: [
          Text(name, style: t.bodyLarge),
          Text(value, style: t.bodyLarge!.copyWith(color: alert ? Brand.rose : Brand.slate, fontWeight: alert ? FontWeight.w700 : null)),
        ]),
      ),
    );
  }
}

/// Leave the staff have asked for, each with its answer or the two buttons.
class _Requests extends StatelessWidget {
  const _Requests({super.key, required this.repo, required this.load, required this.onAnswered});
  final PrincipalRepository repo;
  final Future<List<StaffLeave>> Function() load;
  final VoidCallback onAnswered;

  Future<void> _answer(BuildContext context, StaffLeave r, {required bool approve}) async {
    final s = S.of(context);
    String? note;
    if (approve) {
      if (!await confirm(context, title: s.approveFor(r.name), body: '${leaveDays(context, r.leave)}\n${r.leave.reason}', yes: s.approve)) return;
    } else {
      note = await showModalBottomSheet<String>(
        context: context,
        backgroundColor: Colors.white,
        showDragHandle: true,
        isScrollControlled: true,
        builder: (_) => _WhyNot(name: r.name),
      );
      if (note == null) return;
    }
    if (!context.mounted) return;
    try {
      final coverFrom = await repo.decide(r.leave.id, approve: approve, note: note);
      if (!context.mounted) return;
      say(context, !approve ? s.turnedDown : coverFrom == null ? s.leaveApproved : s.approvedNeedsCover(shortDate(context, coverFrom)));
    } on ApiException catch (e) {
      if (context.mounted) say(context, e.message);
    }
    // Also after a refusal: someone else may have answered it first.
    onAnswered();
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Loader<List<StaffLeave>>(
      load: load,
      builder: (context, all) {
        final waiting = [for (final r in all) if (r.leave.status == LeaveStatus.pending) r];
        final answered = [for (final r in all) if (r.leave.status != LeaveStatus.pending) r];
        Widget card(StaffLeave r) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Panel(
                title: r.name,
                trailing: leaveTag(s, r.leave.status),
                children: [
                  if (r.job.isNotEmpty) Text(r.job, style: t.bodyMedium!.copyWith(color: Brand.slate)),
                  const SizedBox(height: 8),
                  Text(leaveDays(context, r.leave), style: t.titleMedium),
                  Text(r.leave.reason, style: t.bodyLarge!.copyWith(color: Brand.slate)),
                  if (r.leave.note?.isNotEmpty ?? false) Text(s.officeSays(r.leave.note!), style: t.bodyMedium),
                  if (r.leave.status == LeaveStatus.pending) ...[
                    const SizedBox(height: 14),
                    FilledButton(onPressed: () => _answer(context, r, approve: true), child: Text(s.approve)),
                    const SizedBox(height: 10),
                    OutlinedButton(onPressed: () => _answer(context, r, approve: false), child: Text(s.turnDown)),
                  ],
                ],
              ),
            );
        return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          Text(s.staffLeave, style: t.headlineMedium),
          const SizedBox(height: 12),
          if (waiting.isEmpty)
            Padding(padding: const EdgeInsets.only(bottom: 20), child: Text(s.noRequests, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5))),
          for (final r in waiting) card(r),
          if (answered.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(s.answeredBefore, style: t.titleLarge),
            const SizedBox(height: 8),
            for (final r in answered) card(r),
          ],
        ]);
      },
    );
  }
}

/// Turning leave down needs a reason: it is what the person is shown.
class _WhyNot extends StatefulWidget {
  const _WhyNot({required this.name});
  final String name;

  @override
  State<_WhyNot> createState() => _WhyNotState();
}

class _WhyNotState extends State<_WhyNot> {
  final _why = TextEditingController();

  @override
  void dispose() {
    _why.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(24, 0, 24, 16 + MediaQuery.viewInsetsOf(context).bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(s.turnDownFor(widget.name), style: t.headlineSmall),
          const SizedBox(height: 8),
          Text(s.turnDownHelp, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)),
          const SizedBox(height: 16),
          TextField(
            controller: _why,
            autofocus: true,
            minLines: 2,
            maxLines: 5,
            maxLength: 300,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(labelText: s.reason, alignLabelWithHint: true),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 12),
          FilledButton(onPressed: _why.text.trim().length >= 3 ? () => Navigator.of(context).pop(_why.text.trim()) : null, child: Text(s.turnDown)),
          const SizedBox(height: 10),
          OutlinedButton(onPressed: () => Navigator.of(context).pop(), child: Text(s.cancel)),
        ]),
      ),
    );
  }
}
