import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'data.dart';
import 'fees.dart';
import 'l10n.dart';
import 'more.dart';
import 'notices.dart';
import 'theme.dart';
import 'widgets.dart';

/// Four tabs, each one word plus an icon. The selected child is shared by all.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key, required this.repo, required this.onLanguage, required this.onSignOut});
  final ParentRepository repo;
  final VoidCallback onLanguage;
  final VoidCallback onSignOut;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tab = 0;
  int _child = 0;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    return Loader<Family>(
      load: widget.repo.family,
      refreshable: false,
      builder: (context, family) {
        if (family.children.isEmpty) return _NoChildren(onSignOut: widget.onSignOut);
        final child = family.children[_child.clamp(0, family.children.length - 1)];
        final pages = [
          TodayPage(repo: widget.repo, child: child, onOpenFees: () => setState(() => _tab = 2), onOpenNotices: () => setState(() => _tab = 1)),
          NoticesPage(repo: widget.repo, child: child),
          FeesPage(repo: widget.repo, child: child),
          MorePage(school: family.school, onLanguage: widget.onLanguage, onSignOut: widget.onSignOut),
        ];
        return Scaffold(
          body: SafeArea(
            bottom: false,
            child: Column(children: [
              if (_tab != 3) _ChildSwitcher(children: family.children, selected: _child, onSelect: (i) => setState(() => _child = i)),
              Expanded(child: pages[_tab]),
            ]),
          ),
          bottomNavigationBar: NavigationBar(
            selectedIndex: _tab,
            onDestinationSelected: (i) => setState(() => _tab = i),
            destinations: [
              NavigationDestination(icon: const Icon(Icons.wb_sunny_outlined), selectedIcon: const Icon(Icons.wb_sunny, color: Brand.indigo), label: s.today),
              NavigationDestination(icon: const Icon(Icons.campaign_outlined), selectedIcon: const Icon(Icons.campaign, color: Brand.indigo), label: s.notices),
              NavigationDestination(icon: const Icon(Icons.currency_rupee), selectedIcon: const Icon(Icons.currency_rupee, color: Brand.indigo), label: s.fees),
              NavigationDestination(icon: const Icon(Icons.menu), selectedIcon: const Icon(Icons.menu, color: Brand.indigo), label: s.more),
            ],
          ),
        );
      },
    );
  }
}

/// Signed in, but the school has not put this number on any child's record.
class _NoChildren extends StatelessWidget {
  const _NoChildren({required this.onSignOut});
  final VoidCallback onSignOut;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Scaffold(
      body: Column(children: [
        const RidgeHeader(height: 90),
        Expanded(
          child: ListView(padding: const EdgeInsets.all(24), children: [
            Text(s.noChildren, style: t.headlineSmall),
            const SizedBox(height: 10),
            Text(s.noChildrenHelp, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)),
          ]),
        ),
        SafeArea(
          top: false,
          minimum: const EdgeInsets.fromLTRB(24, 0, 24, 16),
          child: OutlinedButton(onPressed: onSignOut, child: Text(s.signOut)),
        ),
      ]),
    );
  }
}

/// Siblings as big tappable chips. No menus, no logging out to switch.
class _ChildSwitcher extends StatelessWidget {
  const _ChildSwitcher({required this.children, required this.selected, required this.onSelect});
  final List<Child> children;
  final int selected;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return SizedBox(
      height: 76,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
        itemCount: children.length,
        separatorBuilder: (_, _) => const SizedBox(width: 10),
        itemBuilder: (context, i) {
          final c = children[i];
          final on = i == selected;
          return Semantics(
            selected: on,
            button: true,
            label: '${c.name}, ${c.className}',
            child: Material(
              color: on ? Colors.white : Colors.transparent,
              shape: StadiumBorder(side: BorderSide(color: on ? Brand.indigo : Brand.line, width: 2)),
              child: InkWell(
                customBorder: const StadiumBorder(),
                onTap: () => onSelect(i),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(6, 6, 16, 6),
                  child: Row(children: [
                    CircleAvatar(
                      radius: 20,
                      backgroundColor: on ? Brand.saffron50 : Brand.indigo50,
                      child: Text(c.initials, style: t.titleSmall!.copyWith(color: on ? Brand.saffronInk : Brand.indigo, fontWeight: FontWeight.w700)),
                    ),
                    const SizedBox(width: 10),
                    Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(c.name.split(' ').first, style: t.titleMedium),
                      Text(c.className, style: t.bodySmall!.copyWith(color: Brand.slate)),
                    ]),
                  ]),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

/// The one-glance card: attendance, newest notice, next fee.
class TodayPage extends StatelessWidget {
  const TodayPage({super.key, required this.repo, required this.child, required this.onOpenFees, required this.onOpenNotices});
  final ParentRepository repo;
  final Child child;
  final VoidCallback onOpenFees;
  final VoidCallback onOpenNotices;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final lang = Localizations.localeOf(context).languageCode;

    return Loader<List<Object>>(
      key: ValueKey(child.id),
      load: () => Future.wait<Object>([repo.today(child.id), repo.notices()]),
      builder: (context, data) {
        final summary = data[0] as TodaySummary;
        final notices = data[1] as List<Notice>;
        final att = summary.attendance;
        final week = summary.week;
        final newest = notices.isEmpty ? null : notices.first;
        final next = summary.nextDue;

        return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          Card(
            clipBehavior: Clip.antiAlias,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const RidgeHeader(height: 46),
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 6, 18, 18),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(DateFormat('EEEE, d MMMM', lang).format(DateTime.now()), style: t.bodyMedium!.copyWith(color: Brand.slate)),
                  Text(s.today, style: t.headlineMedium),
                  const SizedBox(height: 12),
                  _Row(
                    icon: switch (att.mark) {
                      Mark.none => Icons.schedule,
                      Mark.absent => Icons.close,
                      Mark.leave || Mark.holiday => Icons.beach_access,
                      _ => Icons.check,
                    },
                    bg: att.mark == Mark.absent ? Brand.rose50 : (att.mark == Mark.none ? Brand.snow : Brand.leaf50),
                    fg: att.mark == Mark.absent ? Brand.rose : (att.mark == Mark.none ? Brand.slate : Brand.leaf),
                    title: markLabel(s, att.mark),
                    subtitle: att.markedAt != null
                        ? s.markedBy(DateFormat.jm(lang).format(att.markedAt!), att.teacher ?? '')
                        : null,
                  ),
                  if (newest != null)
                    _Row(
                      icon: Icons.campaign_outlined,
                      bg: Brand.indigo50,
                      fg: Brand.indigo,
                      title: newest.title,
                      subtitle: '${newest.read ? '' : '${s.newNotice} · '}${newest.from}',
                      onTap: onOpenNotices,
                    ),
                  _Row(
                    icon: Icons.currency_rupee,
                    bg: Brand.saffron50,
                    fg: Brand.saffronInk,
                    title: next == null ? s.allPaid : s.dueOn(rupees(next.paise), shortDate(context, next.due)),
                    subtitle: next?.label,
                    trailing: next == null
                        ? null
                        : FilledButton(
                            onPressed: onOpenFees,
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(80, 44),
                              backgroundColor: Brand.saffron,
                              foregroundColor: Brand.ink,
                            ),
                            child: Text(s.fees),
                          ),
                  ),
                ]),
              ),
            ]),
          ),
          const SizedBox(height: 20),
          Text(s.thisWeek, style: t.titleLarge),
          const SizedBox(height: 10),
          _WeekStrip(week: week),
        ]);
      },
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.icon, required this.bg, required this.fg, required this.title, this.subtitle, this.trailing, this.onTap});
  final IconData icon;
  final Color bg, fg;
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Material(
        color: Brand.snow,
        borderRadius: BorderRadius.circular(16),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 64),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Row(children: [
                ToneIcon(icon, bg: bg, fg: fg),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: t.titleMedium),
                    if (subtitle != null && subtitle!.isNotEmpty) Text(subtitle!, style: t.bodySmall!.copyWith(color: Brand.slate)),
                  ]),
                ),
                if (trailing != null) ...[const SizedBox(width: 8), trailing!],
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _WeekStrip extends StatelessWidget {
  const _WeekStrip({required this.week});
  final Map<DateTime, Mark> week;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final lang = Localizations.localeOf(context).languageCode;
    return Row(
      children: [
        for (final e in week.entries)
          Expanded(
            child: Semantics(
              label: '${DateFormat('EEEE', lang).format(e.key)}: ${markLabel(s, e.value)}',
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: 3),
                padding: const EdgeInsets.symmetric(vertical: 12),
                decoration: BoxDecoration(
                  color: switch (e.value) {
                    Mark.present => Brand.leaf50,
                    Mark.late || Mark.halfDay => Brand.saffron50,
                    Mark.absent => Brand.rose50,
                    _ => Colors.white,
                  },
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Brand.line),
                ),
                child: Column(children: [
                  Text(DateFormat('E', lang).format(e.key), style: t.bodySmall!.copyWith(color: Brand.slate)),
                  const SizedBox(height: 6),
                  Icon(
                    switch (e.value) {
                      Mark.present => Icons.check_circle,
                      Mark.late || Mark.halfDay => Icons.watch_later,
                      Mark.absent => Icons.cancel,
                      Mark.leave || Mark.holiday => Icons.beach_access,
                      Mark.none => Icons.remove,
                    },
                    size: 22,
                    color: switch (e.value) {
                      Mark.present => Brand.leaf,
                      Mark.late || Mark.halfDay => Brand.saffronInk,
                      Mark.absent => Brand.rose,
                      _ => Brand.slate,
                    },
                  ),
                ]),
              ),
            ),
          ),
      ],
    );
  }
}

String markLabel(S s, Mark m) => switch (m) {
      Mark.present => s.present,
      Mark.absent => s.absent,
      Mark.late => s.late,
      Mark.halfDay => s.halfDay,
      Mark.leave => s.onLeave,
      Mark.holiday => s.holiday,
      Mark.none => s.notMarked,
    };
