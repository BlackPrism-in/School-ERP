import 'package:flutter/material.dart';

import 'api.dart';
import 'data.dart';
import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Every notice, newest first, searchable. Unread ones carry a saffron dot.
class NoticesPage extends StatefulWidget {
  const NoticesPage({super.key, required this.repo, this.scope = '', this.onWrite});
  final NoticeSource repo;

  /// Reloads when this changes, such as another child being picked.
  final String scope;

  /// Teachers and the principal can write one. Resolves to true when a notice was sent.
  final Future<bool> Function()? onWrite;

  @override
  State<NoticesPage> createState() => _NoticesPageState();
}

class _NoticesPageState extends State<NoticesPage> {
  String _q = '';
  // Opened this visit: the server has marked them read, so drop the dot now.
  final Set<String> _opened = {};
  int _version = 0;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final list = Loader<List<Notice>>(
      key: ValueKey('${widget.scope}#$_version'),
      load: widget.repo.notices,
      builder: (context, all) {
        final q = _q.trim().toLowerCase();
        final list = all
            .where((n) => q.isEmpty || n.title.toLowerCase().contains(q) || n.body.toLowerCase().contains(q))
            .toList();
        return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          TextField(
            decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: s.searchNotices),
            onChanged: (v) => setState(() => _q = v),
          ),
          const SizedBox(height: 12),
          if (list.isEmpty)
            Padding(padding: const EdgeInsets.all(24), child: Text(all.isEmpty ? s.noNotices : s.noResults, textAlign: TextAlign.center, style: t.bodyLarge!.copyWith(color: Brand.slate))),
          for (final n in list)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Card(
                child: InkWell(
                  borderRadius: BorderRadius.circular(20),
                  onTap: () async {
                    setState(() => _opened.add(n.id));
                    final removed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => _NoticeDetail(repo: widget.repo, notice: n)));
                    if (removed == true && mounted) setState(() => _version++);
                  },
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      ToneIcon(n.urgent ? Icons.priority_high : Icons.campaign_outlined,
                          bg: n.urgent ? Brand.rose50 : Brand.indigo50, fg: n.urgent ? Brand.rose : Brand.indigo),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            if (!n.read && !_opened.contains(n.id))
                              Container(width: 9, height: 9, margin: const EdgeInsets.only(right: 8), decoration: const BoxDecoration(color: Brand.saffron, shape: BoxShape.circle)),
                            Expanded(child: Text(n.title, style: t.titleMedium!.copyWith(fontWeight: n.read || _opened.contains(n.id) ? FontWeight.w500 : FontWeight.w700))),
                          ]),
                          const SizedBox(height: 4),
                          Text(n.body, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.bodyMedium!.copyWith(color: Brand.slate)),
                          const SizedBox(height: 6),
                          Text('${n.from}, ${shortDate(context, n.date)}', style: t.bodySmall!.copyWith(color: Brand.slate)),
                        ]),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
        ]);
      },
    );
    final write = widget.onWrite;
    if (write == null) return list;
    return Column(children: [
      Expanded(child: list),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: FilledButton.icon(
          onPressed: () async {
            if (await write() && mounted) setState(() => _version++);
          },
          icon: const Icon(Icons.edit_outlined),
          label: Text(s.writeNotice),
        ),
      ),
    ]);
  }
}

/// Opens with the excerpt at once, then the full text (which marks it read).
class _NoticeDetail extends StatefulWidget {
  const _NoticeDetail({required this.repo, required this.notice});
  final NoticeSource repo;
  final Notice notice;

  @override
  State<_NoticeDetail> createState() => _NoticeDetailState();
}

class _NoticeDetailState extends State<_NoticeDetail> {
  late final Future<Notice> _full = widget.repo.notice(widget.notice.id);

  Future<void> _remove(NoticeWriter repo) async {
    final s = S.of(context);
    if (!await confirm(context, title: s.removeNotice, body: s.removeHelp, yes: s.removeNotice)) return;
    try {
      await repo.removeNotice(widget.notice.id);
      if (mounted) Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final repo = widget.repo;
    return Scaffold(
      appBar: AppBar(),
      body: FutureBuilder<Notice>(
        future: _full,
        builder: (context, snap) {
          final n = snap.data ?? widget.notice;
          return ListView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 32), children: [
            Text(n.title, style: t.headlineSmall),
            const SizedBox(height: 6),
            Text('${n.from}, ${shortDate(context, n.date)}', style: t.bodyMedium!.copyWith(color: Brand.slate)),
            const SizedBox(height: 20),
            Text(n.body, style: t.bodyLarge!.copyWith(height: 1.6, fontSize: 17)),
            if (!snap.hasData && !snap.hasError) const Padding(padding: EdgeInsets.all(16), child: LinearProgressIndicator()),
            if (n.canEdit && repo is NoticeWriter) ...[
              const SizedBox(height: 32),
              OutlinedButton(onPressed: () => _remove(repo), child: Text(s.removeNotice)),
            ],
          ]);
        },
      ),
    );
  }
}

class WriteNoticePage extends StatefulWidget {
  const WriteNoticePage({super.key, required this.repo, required this.classes, this.wholeSchool = false});
  final NoticeWriter repo;
  final List<NoticeTarget> classes;

  /// Offers everyone, all parents and all teachers before single classes.
  final bool wholeSchool;

  @override
  State<WriteNoticePage> createState() => _WriteNoticePageState();
}

class _WriteNoticePageState extends State<WriteNoticePage> {
  static const _groups = [NoticeTarget(NoticeTo.everyone), NoticeTarget(NoticeTo.parents), NoticeTarget(NoticeTo.teachers)];

  final _title = TextEditingController();
  final _body = TextEditingController();
  late bool _oneClass = !widget.wholeSchool;
  late NoticeTarget? _to = _oneClass && widget.classes.length == 1 ? widget.classes.first : null;
  bool _busy = false;

  bool get _ready => _to != null && _title.text.trim().isNotEmpty && _body.text.trim().isNotEmpty;

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  static String _label(S s, NoticeTarget t) => switch (t.to) {
        NoticeTo.everyone => s.everyone,
        NoticeTo.parents => s.allParents,
        NoticeTo.teachers => s.allTeachers,
        NoticeTo.section => t.name,
      };

  static String _question(S s, NoticeTarget t) => switch (t.to) {
        NoticeTo.everyone => s.sendToEveryone,
        NoticeTo.parents => s.sendToParents,
        NoticeTo.teachers => s.sendToTeachers,
        NoticeTo.section => s.sendNoticeTo(t.name),
      };

  Future<void> _send() async {
    final s = S.of(context);
    FocusScope.of(context).unfocus();
    if (!await confirm(context, title: _question(s, _to!), body: _title.text.trim(), yes: s.send)) return;
    if (!mounted) return;
    setState(() => _busy = true);
    try {
      await widget.repo.sendNotice(to: _to!, title: _title.text.trim(), body: _body.text.trim());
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
    Widget chip(String label, bool selected, VoidCallback pick) => ChoiceChip(
          label: Text(label),
          selected: selected,
          materialTapTargetSize: MaterialTapTargetSize.padded,
          onSelected: (_) => setState(pick),
        );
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
              if (widget.wholeSchool) ...[
                Text(s.noticeWho, style: t.titleMedium),
                const SizedBox(height: 8),
                Wrap(spacing: 10, runSpacing: 4, children: [
                  for (final g in _groups)
                    chip(_label(s, g), _to?.to == g.to, () {
                      _to = g;
                      _oneClass = false;
                    }),
                  if (widget.classes.isNotEmpty)
                    chip(s.oneClass, _oneClass, () {
                      if (!_oneClass) _to = null;
                      _oneClass = true;
                    }),
                ]),
                const SizedBox(height: 16),
              ],
              if (_oneClass) ...[
                Text(s.noticeFor, style: t.titleMedium),
                const SizedBox(height: 8),
                Wrap(spacing: 10, runSpacing: 4, children: [
                  for (final c in widget.classes) chip(c.name, _to?.id == c.id, () => _to = c),
                ]),
                const SizedBox(height: 16),
              ],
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
