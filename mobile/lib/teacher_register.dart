import 'package:flutter/material.dart';

import 'api.dart';
import 'l10n.dart';
import 'teacher.dart';
import 'teacher_data.dart';
import 'theme.dart';
import 'widgets.dart';

String attendLabel(S s, Attend a) => switch (a) {
      Attend.present => s.present,
      Attend.absent => s.absent,
      Attend.late => s.late,
      Attend.halfDay => s.halfDay,
      Attend.leave => s.onLeave,
      Attend.excused => s.excused,
    };

/// One class on one day. Everyone starts present; tap whoever is not.
class RegisterPage extends StatefulWidget {
  const RegisterPage({super.key, required this.repo, required this.sectionId, required this.date});
  final TeacherRepository repo;
  final String sectionId;
  final String date;

  @override
  State<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends State<RegisterPage> {
  int _version = 0;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text('${S.of(context).attendance}, ${shortDate(context, DateTime.parse(widget.date))}')),
        body: Loader<Register>(
          key: ValueKey(_version),
          load: () => widget.repo.register(widget.sectionId, widget.date),
          refreshable: false,
          builder: (context, r) => _Sheet(repo: widget.repo, register: r, onReload: () => setState(() => _version++)),
        ),
      );
}

class _Sheet extends StatefulWidget {
  const _Sheet({required this.repo, required this.register, required this.onReload});
  final TeacherRepository repo;
  final Register register;
  final VoidCallback onReload;

  @override
  State<_Sheet> createState() => _SheetState();
}

class _SheetState extends State<_Sheet> {
  Register get r => widget.register;
  late final Map<String, Attend> _marks = {
    for (final s in r.students) s.enrolmentId: (s.locked ? s.status : r.draft?.marks[s.enrolmentId] ?? s.status) ?? Attend.present,
  };
  bool _busy = false;
  bool _left = false;

  /// Something here the school does not have yet.
  bool get _unsent => r.draft != null || r.students.any((s) => s.status != _marks[s.enrolmentId]);

  /// The teacher tapped something, as opposed to the starting "present".
  bool _touched = false;

  void _set(String id, Attend a) => setState(() {
        _marks[id] = a;
        _touched = true;
      });

  Future<void> _submit() async {
    final s = S.of(context);
    final away = [
      for (final st in r.students)
        if (_marks[st.enrolmentId] != Attend.present) '${st.name}: ${attendLabel(s, _marks[st.enrolmentId]!)}',
    ];
    final ok = await confirm(
      context,
      title: s.sendFor(r.className),
      body: '${away.isEmpty ? s.nobodyAbsent : away.join('\n')}\n\n${s.parentsSee}',
      yes: s.sendAttendance,
    );
    if (ok) await _send();
  }

  Future<void> _send({bool overwrite = false}) async {
    if (!mounted) return;
    final s = S.of(context);
    setState(() => _busy = true);
    final draft = RegisterDraft(
      sectionId: r.sectionId,
      className: r.className,
      date: r.date,
      marks: Map.of(_marks),
      // A draft keeps the version it was started from, however often the
      // screen is reopened, so a change made since is still noticed.
      baseVersion: r.draft != null ? r.draft!.baseVersion : r.version,
    );
    try {
      final sent = await widget.repo.sendRegister(draft, overwrite: overwrite);
      if (!mounted) return;
      say(context, sent == Sent.delivered ? s.attendanceDone : s.waitingToSend);
      _left = true;
      Navigator.of(context).pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      if (e.code == 'register_changed') {
        await _resolve();
      } else if (!e.signedOut) {
        say(context, e.message);
      }
    }
  }

  /// Nothing is overwritten without the teacher choosing to.
  Future<void> _resolve() async {
    final s = S.of(context);
    final theirs = await choose(context, title: s.changedTitle, body: s.changedHelp, yes: s.useTheirs, no: s.sendMine);
    if (theirs == true) return _discard();
    if (theirs == false) return _send(overwrite: true);
    // Closed without answering: the draft is kept, marked as not sent.
    if (mounted) widget.onReload();
  }

  Future<void> _discard() async {
    final d = r.draft ?? RegisterDraft(sectionId: r.sectionId, className: r.className, date: r.date, marks: _marks);
    await widget.repo.discardDraft(d);
    if (mounted) widget.onReload();
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    if (r.students.isEmpty) return Center(child: Text(s.noStudents, style: t.bodyLarge));
    final closed = r.holiday != null;
    final present = _marks.values.where((m) => m == Attend.present || m == Attend.late).length;
    final absent = _marks.values.where((m) => m == Attend.absent).length;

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
            Text(r.className, style: t.headlineMedium),
            const SizedBox(height: 10),
            if (closed)
              NoteBanner(icon: Icons.beach_access, text: s.holidayToday(r.holiday!))
            else if (r.draft?.problem != null) ...[
              NoteBanner(icon: Icons.error_outline, text: r.draft!.problem!, fg: Brand.rose, bg: Brand.rose50),
              Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: _busy ? null : _discard, child: Text(s.discardMine))),
            ] else if (r.draft != null)
              NoteBanner(icon: Icons.schedule_send, text: s.waitingToSend)
            else if (r.offline)
              NoteBanner(icon: Icons.wifi_off, text: s.offlineBanner)
            else if (r.version == null)
              Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(s.tapAbsent, style: t.bodyLarge!.copyWith(color: Brand.slate))),
            for (final st in r.students)
              AttendRow(
                name: st.rollNo == null ? st.name : '${st.rollNo}. ${st.name}',
                note: st.locked ? s.lockedNote : null,
                status: _marks[st.enrolmentId]!,
                onChanged: closed || st.locked || _busy ? null : (a) => _set(st.enrolmentId, a),
              ),
          ]),
        ),
        if (!closed)
          Material(
            color: Colors.white,
            child: SafeArea(
              top: false,
              minimum: const EdgeInsets.fromLTRB(16, 12, 16, 12),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text(s.presentAbsent(present, absent), style: t.titleMedium),
                const SizedBox(height: 10),
                FilledButton(
                  onPressed: _busy || !_unsent ? null : _submit,
                  child: _busy
                      ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 3))
                      : Text(_unsent ? s.sendAttendance : s.nothingChanged),
                ),
              ]),
            ),
          ),
      ]),
    );
  }
}

/// One person on a register: tap for present or absent, the menu for the rest.
class AttendRow extends StatelessWidget {
  const AttendRow({super.key, required this.name, required this.status, required this.onChanged, this.note, this.choices = Attend.values});
  final String name;
  final Attend status;

  /// Said instead of the status, such as why it cannot be changed.
  final String? note;
  final List<Attend> choices;
  final ValueChanged<Attend>? onChanged;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final (bg, fg, icon) = switch (status) {
      Attend.present => (Brand.leaf50, Brand.leaf, Icons.check),
      Attend.absent => (Brand.rose50, Brand.rose, Icons.close),
      Attend.late || Attend.halfDay => (Brand.saffron50, Brand.saffronInk, Icons.watch_later_outlined),
      Attend.leave || Attend.excused => (Brand.indigo50, Brand.indigo, Icons.beach_access),
    };
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: status == Attend.present ? Colors.white : bg,
        borderRadius: BorderRadius.circular(16),
        child: Row(children: [
          Expanded(
            child: Semantics(
              button: onChanged != null,
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: onChanged == null ? null : () => onChanged!(status == Attend.present ? Attend.absent : Attend.present),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 64),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
                    child: Row(children: [
                      ToneIcon(icon, bg: status == Attend.present ? bg : Colors.white, fg: fg),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(name, style: t.titleMedium),
                          Text(note ?? attendLabel(s, status), style: t.bodyMedium!.copyWith(color: note != null ? Brand.slate : fg, fontWeight: FontWeight.w600)),
                        ]),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
          ),
          if (onChanged != null)
            PopupMenuButton<Attend>(
              tooltip: s.otherStatus,
              icon: const Icon(Icons.more_vert, color: Brand.slate),
              onSelected: onChanged,
              itemBuilder: (_) => [for (final a in choices) PopupMenuItem(value: a, child: Text(attendLabel(s, a)))],
            ),
        ]),
      ),
    );
  }
}
