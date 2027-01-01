import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'api.dart';
import 'l10n.dart';
import 'teacher_data.dart';
import 'teacher_homework.dart' show DateField;
import 'theme.dart';
import 'widgets.dart';

/// Leave this teacher has asked for, and the office's answer.
class LeavePage extends StatefulWidget {
  const LeavePage({super.key, required this.repo});
  final TeacherRepository repo;

  @override
  State<LeavePage> createState() => _LeavePageState();
}

class _LeavePageState extends State<LeavePage> {
  int _version = 0;

  Future<void> _ask(DateTime today) async {
    final sent = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => _AskLeave(repo: widget.repo, today: today)));
    if (sent == true && mounted) setState(() => _version++);
  }

  Future<void> _cancel(Leave l) async {
    final s = S.of(context);
    if (!await confirm(context, title: s.cancelLeave, body: _range(context, l), yes: s.cancelLeave, no: s.keepLeave)) return;
    try {
      await widget.repo.cancelLeave(l.id);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
    if (mounted) setState(() => _version++);
  }

  static String _range(BuildContext context, Leave l) =>
      DateUtils.isSameDay(l.from, l.to) ? shortDate(context, l.from) : '${shortDate(context, l.from)} – ${shortDate(context, l.to)}';

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text(s.myLeave)),
      body: Loader<LeaveList>(
        key: ValueKey(_version),
        load: widget.repo.leave,
        builder: (context, list) => Column(children: [
          Expanded(
            child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
              if (list.items.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text(list.canAsk ? s.noLeave : s.leaveNotLinked, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)),
                ),
              for (final l in list.items)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Panel(
                    title: _range(context, l),
                    trailing: switch (l.status) {
                      LeaveStatus.pending => Tag(text: s.leaveWaiting, fg: Brand.saffronInk, bg: Brand.saffron50),
                      LeaveStatus.approved => Tag(text: s.leaveApproved, fg: Brand.leaf, bg: Brand.leaf50),
                      LeaveStatus.rejected => Tag(text: s.leaveRejected, fg: Brand.rose, bg: Brand.rose50),
                      LeaveStatus.cancelled => Tag(text: s.leaveCancelled, fg: Brand.slate, bg: Brand.snow),
                    },
                    children: [
                      const SizedBox(height: 4),
                      Text(l.reason, style: t.bodyLarge!.copyWith(color: Brand.slate)),
                      if (l.note != null && l.note!.isNotEmpty) Text(s.officeSays(l.note!), style: t.bodyMedium),
                      if (list.canCancel(l))
                        Padding(padding: const EdgeInsets.only(top: 12), child: OutlinedButton(onPressed: () => _cancel(l), child: Text(s.cancelLeave))),
                    ],
                  ),
                ),
            ]),
          ),
          if (list.canAsk)
            SafeArea(
              top: false,
              minimum: const EdgeInsets.fromLTRB(16, 8, 16, 12),
              child: FilledButton(onPressed: () => _ask(list.today), child: Text(s.askLeave)),
            ),
        ]),
      ),
    );
  }
}

class _AskLeave extends StatefulWidget {
  const _AskLeave({required this.repo, required this.today});
  final TeacherRepository repo;
  final DateTime today;

  @override
  State<_AskLeave> createState() => _AskLeaveState();
}

class _AskLeaveState extends State<_AskLeave> {
  final _reason = TextEditingController();
  late DateTime _from = widget.today;
  late DateTime _to = widget.today;
  bool _busy = false;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _pick({required bool first}) async {
    final t = widget.today;
    final d = await showDatePicker(
      context: context,
      initialDate: first ? _from : _to,
      // The office takes a sick day reported up to a week later.
      firstDate: first ? DateTime(t.year, t.month, t.day - 7) : _from,
      lastDate: DateTime(t.year + 1, t.month, t.day),
    );
    if (d == null) return;
    setState(() {
      if (first) {
        _from = d;
        if (_to.isBefore(d)) _to = d;
      } else {
        _to = d;
      }
    });
  }

  Future<void> _send() async {
    final s = S.of(context);
    FocusScope.of(context).unfocus();
    setState(() => _busy = true);
    try {
      await widget.repo.askLeave(from: _from, to: _to, reason: _reason.text.trim());
      if (!mounted) return;
      say(context, s.leaveSent);
      Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final lang = Localizations.localeOf(context).languageCode;
    String day(DateTime d) => DateFormat('EEEE, d MMMM', lang).format(d);
    return Scaffold(
      appBar: AppBar(title: Text(s.askLeave)),
      body: Column(children: [
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
            DateField(label: s.firstDay, text: day(_from), onTap: () => _pick(first: true)),
            const SizedBox(height: 16),
            DateField(label: s.lastDay, text: day(_to), onTap: () => _pick(first: false)),
            const SizedBox(height: 16),
            TextField(
              controller: _reason,
              minLines: 2,
              maxLines: 5,
              maxLength: 500,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(labelText: s.reason, alignLabelWithHint: true),
              onChanged: (_) => setState(() {}),
            ),
          ]),
        ),
        SafeArea(
          top: false,
          minimum: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          child: FilledButton(onPressed: _busy || _reason.text.trim().length < 3 ? null : _send, child: Text(s.sendRequest)),
        ),
      ]),
    );
  }
}
