import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'api.dart';
import 'l10n.dart';
import 'teacher.dart';
import 'teacher_data.dart';
import 'theme.dart';
import 'widgets.dart';

String _n(num v) => v == v.roundToDouble() ? v.toInt().toString() : v.toString();

/// Papers this teacher owns in exams that are open for marks.
class PapersPage extends StatefulWidget {
  const PapersPage({super.key, required this.repo});
  final TeacherRepository repo;

  @override
  State<PapersPage> createState() => _PapersPageState();
}

class _PapersPageState extends State<PapersPage> {
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Loader<List<Paper>>(
      key: ValueKey(_version),
      load: widget.repo.papers,
      builder: (context, papers) => ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
        Text(papers.isEmpty ? s.noPapers : s.marksTab, style: t.headlineMedium),
        const SizedBox(height: 10),
        if (papers.isEmpty) Text(s.noPapersHelp, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)),
        for (final p in papers)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Card(
              child: InkWell(
                borderRadius: BorderRadius.circular(20),
                onTap: () async {
                  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => MarkSheetPage(repo: widget.repo, paper: p)));
                  if (mounted) setState(() => _version++);
                },
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Row(children: [
                    ToneIcon(p.left == 0 ? Icons.check : Icons.edit_note, bg: p.left == 0 ? Brand.leaf50 : Brand.saffron50, fg: p.left == 0 ? Brand.leaf : Brand.saffronInk),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${p.subject}, ${p.className}', style: t.titleLarge),
                        Text(p.exam, style: t.bodyMedium!.copyWith(color: Brand.slate)),
                        Text(p.left == 0 ? s.allEntered : s.marksLeft(p.left, p.total), style: t.bodyMedium!.copyWith(fontWeight: FontWeight.w600)),
                      ]),
                    ),
                    const Icon(Icons.chevron_right, color: Brand.slate),
                  ]),
                ),
              ),
            ),
          ),
      ]),
    );
  }
}

class MarkSheetPage extends StatelessWidget {
  const MarkSheetPage({super.key, required this.repo, required this.paper});
  final TeacherRepository repo;
  final Paper paper;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(paper.exam)),
        body: Loader<MarkSheet>(
          load: () => repo.sheet(paper),
          refreshable: false,
          builder: (context, sheet) => _MarkForm(repo: repo, paper: paper, sheet: sheet),
        ),
      );
}

class _MarkForm extends StatefulWidget {
  const _MarkForm({required this.repo, required this.paper, required this.sheet});
  final TeacherRepository repo;
  final Paper paper;
  final MarkSheet sheet;

  @override
  State<_MarkForm> createState() => _MarkFormState();
}

class _MarkFormState extends State<_MarkForm> {
  late final Map<String, Map<String, TextEditingController>> _fields = {
    for (final r in widget.sheet.rows)
      r.enrolmentId: {
        for (final p in widget.sheet.maxima.keys) p: TextEditingController(text: r.marks[p] == null ? '' : _n(r.marks[p]!)),
      },
  };
  late final Set<String> _absent = {for (final r in widget.sheet.rows) if (r.absent) r.enrolmentId};
  bool _dirty = false;
  bool _busy = false;
  bool _tried = false;

  @override
  void dispose() {
    for (final f in _fields.values) {
      for (final c in f.values) {
        c.dispose();
      }
    }
    super.dispose();
  }

  void _edited() => setState(() => _dirty = true);

  String? _tooHigh(String id, String part) {
    final v = num.tryParse(_fields[id]![part]!.text);
    final max = widget.sheet.maxima[part]!;
    return v != null && v > max ? S.of(context).atMost(_n(max)) : null;
  }

  bool _blank(String id) => _fields[id]!.values.every((c) => c.text.isEmpty);

  /// A saved mark cannot be emptied, and half an answer is a slip: either
  /// every part of the paper has a mark or none has.
  bool _incomplete(MarkRow r) {
    if (_absent.contains(r.enrolmentId)) return false;
    final parts = _fields[r.enrolmentId]!.values;
    return _blank(r.enrolmentId) ? r.entered : parts.any((c) => num.tryParse(c.text) == null);
  }

  Future<void> _save() async {
    final s = S.of(context);
    FocusScope.of(context).unfocus();
    setState(() => _tried = true);
    final rows = widget.sheet.rows;
    if (rows.any((r) => _incomplete(r) || widget.sheet.maxima.keys.any((p) => !_absent.contains(r.enrolmentId) && _tooHigh(r.enrolmentId, p) != null))) {
      say(context, s.markMissing);
      return;
    }
    final entries = [
      for (final r in rows)
        if (_absent.contains(r.enrolmentId) || !_blank(r.enrolmentId))
          MarkRow(
            enrolmentId: r.enrolmentId,
            name: r.name,
            absent: _absent.contains(r.enrolmentId),
            marks: {for (final e in _fields[r.enrolmentId]!.entries) if (num.tryParse(e.value.text) case final num v) e.key: v},
          ),
    ];
    if (entries.isEmpty) return;
    setState(() => _busy = true);
    try {
      await widget.repo.saveMarks(widget.paper, entries);
      if (!mounted) return;
      say(context, s.marksSaved);
      setState(() => _dirty = false);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) Navigator.of(context).pop();
      });
    } on ApiException catch (e) {
      // Everything typed stays on screen for another try.
      if (mounted) say(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final sheet = widget.sheet;
    String part(String p) => switch (p) { 'practical' => s.practical, 'objective' => s.objective, _ => s.theory };
    return PopScope(
      canPop: !_dirty,
      onPopInvokedWithResult: (popped, _) async {
        if (popped) return;
        final nav = Navigator.of(context);
        if (await confirm(context, title: s.unsavedTitle, body: s.unsavedHelp, yes: s.leave, no: s.stay)) {
          setState(() => _dirty = false);
          WidgetsBinding.instance.addPostFrameCallback((_) => nav.pop());
        }
      },
      child: Column(children: [
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 16), children: [
            Text('${widget.paper.subject}, ${widget.paper.className}', style: t.headlineMedium),
            const SizedBox(height: 10),
            if (!sheet.canEnter) NoteBanner(icon: Icons.lock_outline, text: s.viewOnly),
            for (final r in sheet.rows)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text(r.rollNo == null ? r.name : '${r.rollNo}. ${r.name}', style: t.titleMedium)),
                        FilterChip(
                          label: Text(s.absent),
                          selected: _absent.contains(r.enrolmentId),
                          selectedColor: Brand.rose50,
                          materialTapTargetSize: MaterialTapTargetSize.padded,
                          onSelected: !sheet.canEnter || _busy
                              ? null
                              : (on) {
                                  on ? _absent.add(r.enrolmentId) : _absent.remove(r.enrolmentId);
                                  _edited();
                                },
                        ),
                      ]),
                      if (!_absent.contains(r.enrolmentId)) ...[
                        const SizedBox(height: 10),
                        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          for (final (i, p) in sheet.maxima.keys.indexed) ...[
                            if (i > 0) const SizedBox(width: 10),
                            Expanded(
                              child: TextField(
                                key: ValueKey('${r.enrolmentId}-$p'),
                                controller: _fields[r.enrolmentId]![p],
                                enabled: sheet.canEnter && !_busy,
                                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                textInputAction: TextInputAction.next,
                                inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'^\d{0,4}(\.\d{0,2})?'))],
                                decoration: InputDecoration(
                                  labelText: part(p),
                                  // Keeps "/ 80" in view while the box is empty.
                                  floatingLabelBehavior: FloatingLabelBehavior.always,
                                  suffixText: '/ ${_n(sheet.maxima[p]!)}',
                                  errorText: _tooHigh(r.enrolmentId, p),
                                ),
                                onChanged: (_) => _edited(),
                              ),
                            ),
                          ],
                        ]),
                        if (_tried && _incomplete(r))
                          Padding(padding: const EdgeInsets.only(top: 8), child: Text(s.markMissing, style: t.bodyMedium!.copyWith(color: Brand.rose, fontWeight: FontWeight.w600))),
                      ],
                    ]),
                  ),
                ),
              ),
          ]),
        ),
        if (sheet.canEnter)
          Material(
            color: Colors.white,
            child: SafeArea(
              top: false,
              minimum: const EdgeInsets.fromLTRB(16, 12, 16, 12),
              child: FilledButton(
                onPressed: _dirty && !_busy ? _save : null,
                child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 3)) : Text(s.saveMarks),
              ),
            ),
          ),
      ]),
    );
  }
}
