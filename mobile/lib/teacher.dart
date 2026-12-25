import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'api.dart';
import 'l10n.dart';
import 'more.dart';
import 'notices.dart';
import 'teacher_data.dart';
import 'teacher_marks.dart';
import 'teacher_register.dart';
import 'theme.dart';
import 'widgets.dart';

/// Signing out wipes the phone's copy, so attendance that has not been sent
/// yet needs a yes first.
Future<bool> mayDropUnsent(BuildContext context, TeacherRepository repo) async {
  final s = S.of(context);
  if (await repo.waiting() == 0) return true;
  if (!context.mounted) return false;
  return confirm(context, title: s.unsentTitle, body: s.unsentHelp, yes: s.signOut);
}

/// The teacher's side: today's classes, marks, notices, more.
class TeacherShell extends StatefulWidget {
  const TeacherShell({super.key, required this.repo, required this.name, required this.onLanguage, required this.onSignOut, this.onParentView});
  final TeacherRepository repo;
  final String name;
  final VoidCallback onLanguage;
  final VoidCallback onSignOut;
  final VoidCallback? onParentView;

  @override
  State<TeacherShell> createState() => _TeacherShellState();
}

class _TeacherShellState extends State<TeacherShell> with WidgetsBindingObserver {
  int _tab = 0;
  int _version = 0;
  String _school = '';
  Timer? _retry;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Unsent registers go out on their own once there is a signal. With none
    // waiting this only reads the phone, so it costs nothing.
    _retry = Timer.periodic(const Duration(seconds: 30), (_) => _flush());
    _flush();
  }

  @override
  void dispose() {
    _retry?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _flush();
  }

  Future<void> _flush() async {
    if (await widget.repo.flush() && mounted) setState(() => _version++);
  }

  Future<TeacherDay> _day() async {
    final day = await widget.repo.day();
    _school = day.school;
    return day;
  }

  Future<void> _open(String sectionId, String date) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RegisterPage(repo: widget.repo, sectionId: sectionId, date: date)));
    if (mounted) setState(() => _version++);
  }

  Future<bool> _write() async {
    final TeacherDay day;
    try {
      day = await widget.repo.day();
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
      return false;
    }
    if (!mounted) return false;
    if (day.classes.isEmpty) {
      say(context, S.of(context).noClassesHelp);
      return false;
    }
    return await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => WriteNoticePage(repo: widget.repo, classes: day.classes))) ?? false;
  }

  Future<void> _signOut() async {
    if (await mayDropUnsent(context, widget.repo)) widget.onSignOut();
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final page = switch (_tab) {
      0 => _TodayPage(key: ValueKey(_version), name: widget.name, load: _day, onOpen: _open),
      1 => PapersPage(repo: widget.repo),
      2 => NoticesPage(repo: widget.repo, onWrite: _write),
      _ => MorePage(school: _school, onLanguage: widget.onLanguage, onSignOut: _signOut, switchLabel: s.parentView, onSwitch: widget.onParentView),
    };
    return Scaffold(
      body: SafeArea(bottom: false, child: Padding(padding: EdgeInsets.only(top: _tab == 0 ? 0 : 12), child: page)),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: [
          NavigationDestination(icon: const Icon(Icons.fact_check_outlined), selectedIcon: const Icon(Icons.fact_check, color: Brand.indigo), label: s.classesTab),
          NavigationDestination(icon: const Icon(Icons.edit_note), selectedIcon: const Icon(Icons.edit_note, color: Brand.indigo), label: s.marksTab),
          NavigationDestination(icon: const Icon(Icons.campaign_outlined), selectedIcon: const Icon(Icons.campaign, color: Brand.indigo), label: s.notices),
          NavigationDestination(icon: const Icon(Icons.menu), selectedIcon: const Icon(Icons.menu, color: Brand.indigo), label: s.more),
        ],
      ),
    );
  }
}

class _TodayPage extends StatelessWidget {
  const _TodayPage({super.key, required this.name, required this.load, required this.onOpen});
  final String name;
  final Future<TeacherDay> Function() load;
  final void Function(String sectionId, String date) onOpen;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final lang = Localizations.localeOf(context).languageCode;
    return Loader<TeacherDay>(
      load: load,
      builder: (context, day) {
        final older = day.drafts.where((d) => d.date != day.date).toList();
        return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 16, 16, 24), children: [
          Text(DateFormat('EEEE, d MMMM', lang).format(DateTime.parse(day.date)), style: t.bodyLarge!.copyWith(color: Brand.slate)),
          Text(name, style: t.headlineMedium),
          const SizedBox(height: 14),
          if (day.offline) NoteBanner(icon: Icons.wifi_off, text: s.offlineBanner),
          if (day.holiday != null) NoteBanner(icon: Icons.beach_access, text: s.holidayToday(day.holiday!)),
          for (final d in older) ...[
            _DraftCard(draft: d, onOpen: () => onOpen(d.sectionId, d.date)),
            const SizedBox(height: 12),
          ],
          if (day.classes.isEmpty)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(s.noClasses, style: t.titleLarge),
                  const SizedBox(height: 6),
                  Text(s.noClassesHelp, style: t.bodyLarge!.copyWith(color: Brand.slate)),
                ]),
              ),
            ),
          for (final c in day.classes) ...[
            _ClassCard(cls: c, draft: day.draftFor(c.id), holiday: day.holiday != null, onOpen: () => onOpen(c.id, day.date)),
            const SizedBox(height: 12),
          ],
        ]);
      },
    );
  }
}

/// A short message across the top of a page.
class NoteBanner extends StatelessWidget {
  const NoteBanner({super.key, required this.icon, required this.text, this.fg = Brand.saffronInk, this.bg = Brand.saffron50});
  final IconData icon;
  final String text;
  final Color fg, bg;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(16)),
        child: Row(children: [
          Icon(icon, color: fg, size: 22),
          const SizedBox(width: 12),
          Expanded(child: Text(text, style: Theme.of(context).textTheme.bodyMedium!.copyWith(color: fg, fontWeight: FontWeight.w600))),
        ]),
      );
}

class _DraftNote extends StatelessWidget {
  const _DraftNote(this.draft);
  final RegisterDraft draft;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final bad = draft.problem != null;
    final fg = bad ? Brand.rose : Brand.saffronInk;
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Icon(bad ? Icons.error_outline : Icons.schedule_send, size: 20, color: fg),
      const SizedBox(width: 8),
      Expanded(child: Text(bad ? s.needsCheck : s.waitingToSend, style: Theme.of(context).textTheme.bodyMedium!.copyWith(color: fg, fontWeight: FontWeight.w600))),
    ]);
  }
}

class _DraftCard extends StatelessWidget {
  const _DraftCard({required this.draft, required this.onOpen});
  final RegisterDraft draft;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) => Card(
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onOpen,
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${draft.className}, ${shortDate(context, DateTime.parse(draft.date))}', style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 6),
              _DraftNote(draft),
            ]),
          ),
        ),
      );
}

class _ClassCard extends StatelessWidget {
  const _ClassCard({required this.cls, required this.draft, required this.holiday, required this.onOpen});
  final TeacherClass cls;
  final RegisterDraft? draft;
  final bool holiday;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final settled = draft == null && (cls.done || holiday || cls.students == 0);
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: cls.students == 0 ? null : onOpen,
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(cls.name, style: t.titleLarge),
                  Text(
                    cls.students == 0
                        ? s.noStudents
                        : cls.marked == 0
                            ? s.studentCount(cls.students)
                            : s.presentAbsent(cls.present, cls.absent),
                    style: t.bodyMedium!.copyWith(color: Brand.slate),
                  ),
                ]),
              ),
              if (draft == null && cls.done)
                Semantics(
                  label: s.attendanceDone,
                  child: const ToneIcon(Icons.check, bg: Brand.leaf50, fg: Brand.leaf),
                ),
              if (settled && cls.students > 0) const Icon(Icons.chevron_right, color: Brand.slate),
            ]),
            if (draft != null) ...[const SizedBox(height: 10), _DraftNote(draft!)],
            if (!settled && draft == null) ...[
              const SizedBox(height: 14),
              FilledButton(onPressed: onOpen, child: Text(cls.marked == 0 ? s.markRegister : s.finishRegister)),
            ],
          ]),
        ),
      ),
    );
  }
}

class WriteNoticePage extends StatefulWidget {
  const WriteNoticePage({super.key, required this.repo, required this.classes});
  final TeacherRepository repo;
  final List<TeacherClass> classes;

  @override
  State<WriteNoticePage> createState() => _WriteNoticePageState();
}

class _WriteNoticePageState extends State<WriteNoticePage> {
  final _title = TextEditingController();
  final _body = TextEditingController();
  late TeacherClass? _to = widget.classes.length == 1 ? widget.classes.first : null;
  bool _busy = false;

  bool get _ready => _to != null && _title.text.trim().isNotEmpty && _body.text.trim().isNotEmpty;

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final s = S.of(context);
    FocusScope.of(context).unfocus();
    if (!await confirm(context, title: s.sendNoticeTo(_to!.name), body: _title.text.trim(), yes: s.send)) return;
    if (!mounted) return;
    setState(() => _busy = true);
    try {
      await widget.repo.sendNotice(sectionId: _to!.id, title: _title.text.trim(), body: _body.text.trim());
      if (!mounted) return;
      say(context, s.noticeSent);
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
    final t = Theme.of(context).textTheme;
    return PopScope(
      canPop: _busy || (_title.text.isEmpty && _body.text.isEmpty),
      onPopInvokedWithResult: (popped, _) async {
        if (popped) return;
        final nav = Navigator.of(context);
        if (await confirm(context, title: s.unsavedTitle, body: s.unsavedHelp, yes: s.leave, no: s.stay)) nav.pop(false);
      },
      child: Scaffold(
        appBar: AppBar(title: Text(s.writeNotice)),
        // The button is part of the body so it rises above the keyboard.
        body: Column(children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          Text(s.noticeFor, style: t.titleMedium),
          const SizedBox(height: 8),
          Wrap(spacing: 10, runSpacing: 4, children: [
            for (final c in widget.classes)
              ChoiceChip(
                label: Text(c.name),
                selected: _to?.id == c.id,
                materialTapTargetSize: MaterialTapTargetSize.padded,
                onSelected: (_) => setState(() => _to = c),
              ),
          ]),
          const SizedBox(height: 16),
          TextField(controller: _title, maxLength: 200, textCapitalization: TextCapitalization.sentences, decoration: InputDecoration(labelText: s.noticeTitle), onChanged: (_) => setState(() {})),
          const SizedBox(height: 8),
          TextField(controller: _body, minLines: 5, maxLines: 12, textCapitalization: TextCapitalization.sentences, decoration: InputDecoration(labelText: s.noticeBody, alignLabelWithHint: true), onChanged: (_) => setState(() {})),
            ]),
          ),
          SafeArea(
            top: false,
            minimum: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: FilledButton(onPressed: _ready && !_busy ? _send : null, child: Text(s.send)),
          ),
        ]),
      ),
    );
  }
}
