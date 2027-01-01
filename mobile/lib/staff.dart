import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'api.dart';
import 'l10n.dart';
import 'principal_data.dart';
import 'staff_data.dart';
import 'teacher.dart' show NoteBanner;
import 'teacher_data.dart';
import 'teacher_register.dart' show AttendRow, attendLabel;
import 'theme.dart';
import 'widgets.dart';

/// Today's staff register. Everyone starts present; tap whoever is not.
class StaffRegisterPage extends StatelessWidget {
  const StaffRegisterPage({super.key, required this.repo});
  final PrincipalRepository repo;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(S.of(context).staffAttendance)),
        body: Loader<StaffRegister>(load: repo.staffRegister, refreshable: false, builder: (_, r) => _StaffSheet(repo: repo, register: r)),
      );
}

class _StaffSheet extends StatefulWidget {
  const _StaffSheet({required this.repo, required this.register});
  final PrincipalRepository repo;
  final StaffRegister register;

  @override
  State<_StaffSheet> createState() => _StaffSheetState();
}

class _StaffSheetState extends State<_StaffSheet> {
  StaffRegister get r => widget.register;
  late final Map<String, Attend> _marks = {for (final p in r.people) p.id: p.starts};
  bool _busy = false;
  bool _touched = false;
  bool _left = false;

  Map<String, Attend> get _changed => {for (final p in r.people) if (p.status != _marks[p.id]) p.id: _marks[p.id]!};

  Future<void> _save() async {
    final s = S.of(context);
    final away = [for (final p in r.people) if (_marks[p.id] != Attend.present) '${p.name}: ${attendLabel(s, _marks[p.id]!)}'];
    final ok = await confirm(context,
        title: s.saveStaffQuestion, body: '${away.isEmpty ? s.nobodyAbsent : away.join('\n')}\n\n${s.staffSeeTheirs}', yes: s.save);
    if (!ok || !mounted) return;
    setState(() => _busy = true);
    try {
      final periods = await widget.repo.saveStaff(r, _changed);
      if (!mounted) return;
      say(context, periods == 0 ? s.saved : s.savedNeedsCover(periods));
      _left = true;
      Navigator.of(context).pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      if (!e.signedOut) say(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    if (r.holiday != null) return Padding(padding: const EdgeInsets.all(16), child: NoteBanner(icon: Icons.beach_access, text: s.holidayToday(r.holiday!)));
    if (r.people.isEmpty) return Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(s.nobodyOnStaff, style: t.bodyLarge, textAlign: TextAlign.center)));
    final came = _marks.values.where((m) => m != Attend.absent && m != Attend.leave).length;
    final lang = Localizations.localeOf(context).languageCode;
    return PopScope(
      canPop: _left || !_touched || _busy,
      onPopInvokedWithResult: (popped, _) async {
        if (popped) return;
        final nav = Navigator.of(context);
        if (await confirm(context, title: s.unsavedTitle, body: s.unsavedHelp, yes: s.leave, no: s.stay)) {
          setState(() => _left = true);
          WidgetsBinding.instance.addPostFrameCallback((_) => nav.pop());
        }
      },
      child: Column(children: [
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 16), children: [
            Text(DateFormat('EEEE, d MMMM', lang).format(DateTime.parse(r.date)), style: t.titleLarge),
            if (r.people.every((p) => p.status == null)) Text(s.tapAway, style: t.bodyLarge!.copyWith(color: Brand.slate)),
            const SizedBox(height: 12),
            for (final p in r.people)
              AttendRow(
                name: p.name,
                status: _marks[p.id]!,
                choices: const [Attend.present, Attend.late, Attend.halfDay, Attend.absent, Attend.leave],
                onChanged: _busy
                    ? null
                    : (a) => setState(() {
                          _marks[p.id] = a;
                          _touched = true;
                        }),
              ),
          ]),
        ),
        Material(
          color: Colors.white,
          child: SafeArea(
            top: false,
            minimum: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('${s.staffIn}: $came, ${s.staffAway}: ${r.people.length - came}', style: t.titleMedium, textAlign: TextAlign.center),
              const SizedBox(height: 10),
              FilledButton(
                onPressed: _busy || _changed.isEmpty ? null : _save,
                child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 3)) : Text(_changed.isEmpty ? s.saved : s.save),
              ),
            ]),
          ),
        ),
      ]),
    );
  }
}

/// Someone's own attendance, a month at a time.
class MyAttendancePage extends StatefulWidget {
  const MyAttendancePage({super.key, required this.load});
  final Future<MyMonth> Function([DateTime? month]) load;

  @override
  State<MyAttendancePage> createState() => _MyAttendancePageState();
}

class _MyAttendancePageState extends State<MyAttendancePage> {
  /// Null for this month, which the school knows and the phone may not.
  DateTime? _month;

  Tag _tag(S s, Attend a, [int? n]) {
    final (fg, bg) = switch (a) {
      Attend.present => (Brand.leaf, Brand.leaf50),
      Attend.absent => (Brand.rose, Brand.rose50),
      Attend.late || Attend.halfDay => (Brand.saffronInk, Brand.saffron50),
      _ => (Brand.indigo, Brand.indigo50),
    };
    return Tag(text: n == null ? attendLabel(s, a) : '${attendLabel(s, a)}: $n', fg: fg, bg: bg);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final lang = Localizations.localeOf(context).languageCode;
    final quiet = t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5);
    String at(String hm) => s.time(DateTime(2000, 1, 1, int.parse(hm.substring(0, 2)), int.parse(hm.substring(3, 5))));
    return Scaffold(
      appBar: AppBar(title: Text(s.myAttendance)),
      body: Loader<MyMonth>(
        key: ValueKey(_month),
        load: () => widget.load(_month),
        builder: (context, m) => ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          if (!m.onStaff)
            Text(s.leaveNotLinked, style: quiet)
          else ...[
            Row(children: [
              IconButton(tooltip: s.monthBefore, onPressed: () => setState(() => _month = DateTime(m.month.year, m.month.month - 1)), icon: const Icon(Icons.chevron_left)),
              Expanded(child: Text(DateFormat.yMMMM(lang).format(m.month), style: t.titleLarge, textAlign: TextAlign.center)),
              IconButton(
                tooltip: s.monthAfter,
                onPressed: m.month.isBefore(m.thisMonth) ? () => setState(() => _month = DateTime(m.month.year, m.month.month + 1)) : null,
                icon: const Icon(Icons.chevron_right),
              ),
            ]),
            const SizedBox(height: 8),
            if (m.days.isEmpty)
              Text(s.nothingMarked, style: quiet)
            else ...[
              Panel(title: s.daysWorked(m.worked % 1 == 0 ? '${m.worked.round()}' : '${m.worked}'), children: [
                const SizedBox(height: 10),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final a in Attend.values)
                    if (m.count(a) > 0) _tag(s, a, m.count(a)),
                ]),
              ]),
              const SizedBox(height: 12),
              Panel(children: [
                for (final (i, d) in m.days.indexed) ...[
                  if (i > 0) const Divider(height: 20),
                  Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(shortDate(context, d.date), style: t.titleMedium),
                        if (d.arrived != null) Text(s.arrivedAt(at(d.arrived!)), style: t.bodyMedium),
                        if (d.leftAt != null) Text(s.leftAt(at(d.leftAt!)), style: t.bodyMedium),
                        if (d.note?.isNotEmpty ?? false) Text(s.officeSays(d.note!), style: t.bodyMedium),
                      ]),
                    ),
                    const SizedBox(width: 12),
                    _tag(s, d.status),
                  ]),
                ],
              ]),
            ],
            const SizedBox(height: 16),
            Text(s.officeMarks, style: quiet),
          ],
        ]),
      ),
    );
  }
}
