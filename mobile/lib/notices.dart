import 'package:flutter/material.dart';

import 'data.dart';
import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Every notice, newest first, searchable. Unread ones carry a saffron dot.
class NoticesPage extends StatefulWidget {
  const NoticesPage({super.key, required this.repo, required this.child});
  final ParentRepository repo;
  final Child child;

  @override
  State<NoticesPage> createState() => _NoticesPageState();
}

class _NoticesPageState extends State<NoticesPage> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return FutureBuilder(
      key: ValueKey(widget.child.id),
      future: widget.repo.notices(widget.child.id),
      builder: (context, snap) {
        if (!snap.hasData) return const Center(child: CircularProgressIndicator());
        final q = _q.trim().toLowerCase();
        final list = snap.data!
            .where((n) => q.isEmpty || n.title.toLowerCase().contains(q) || n.body.toLowerCase().contains(q))
            .toList();
        return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          TextField(
            decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: s.searchNotices),
            onChanged: (v) => setState(() => _q = v),
          ),
          const SizedBox(height: 12),
          if (list.isEmpty)
            Padding(padding: const EdgeInsets.all(24), child: Text(s.noResults, textAlign: TextAlign.center, style: t.bodyLarge!.copyWith(color: Brand.slate))),
          for (final n in list)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Card(
                child: InkWell(
                  borderRadius: BorderRadius.circular(20),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => _NoticeDetail(notice: n))),
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      ToneIcon(n.urgent ? Icons.priority_high : Icons.campaign_outlined,
                          bg: n.urgent ? Brand.rose50 : Brand.indigo50, fg: n.urgent ? Brand.rose : Brand.indigo),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            if (!n.read)
                              Container(width: 9, height: 9, margin: const EdgeInsets.only(right: 8), decoration: const BoxDecoration(color: Brand.saffron, shape: BoxShape.circle)),
                            Expanded(child: Text(n.title, style: t.titleMedium!.copyWith(fontWeight: n.read ? FontWeight.w500 : FontWeight.w700))),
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
  }
}

class _NoticeDetail extends StatelessWidget {
  const _NoticeDetail({required this.notice});
  final Notice notice;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(),
      body: ListView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 32), children: [
        Text(notice.title, style: t.headlineSmall),
        const SizedBox(height: 6),
        Text('${notice.from}, ${shortDate(context, notice.date)}', style: t.bodyMedium!.copyWith(color: Brand.slate)),
        const SizedBox(height: 20),
        Text(notice.body, style: t.bodyLarge!.copyWith(height: 1.6, fontSize: 17)),
      ]),
    );
  }
}
