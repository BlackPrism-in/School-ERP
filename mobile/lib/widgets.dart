import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'l10n.dart';
import 'theme.dart';

/// ₹ with Indian digit grouping, from paise. Display only.
String rupees(int paise) {
  final f = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: paise % 100 == 0 ? 0 : 2);
  return f.format(paise / 100);
}

String shortDate(BuildContext context, DateTime d) =>
    DateFormat('d MMM', Localizations.localeOf(context).languageCode).format(d);

/// The brand line: an indigo sky over the Kanchenjunga ridge, sun in saffron.
class RidgeHeader extends StatelessWidget {
  const RidgeHeader({super.key, this.height = 44});
  final double height;

  @override
  Widget build(BuildContext context) {
    // At the top of a screen the sky runs up behind the status bar, so the
    // peaks and sun sit below the clock and battery icons. Inside a card
    // (below a SafeArea) the top padding is zero and nothing changes.
    final top = MediaQuery.paddingOf(context).top;
    return Column(mainAxisSize: MainAxisSize.min, children: [
      if (top > 0) Container(height: top, color: Brand.indigo),
      SizedBox(height: height, width: double.infinity, child: CustomPaint(painter: _RidgePainter())),
    ]);
  }
}

class _RidgePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    // Points as fractions of a 320 x 40 design.
    const pts = [
      [320, 30], [276, 38], [230, 24], [196, 31], [150, 12], [128, 19], [104, 8], [62, 30], [40, 22], [0, 34],
    ];
    final path = Path()
      ..moveTo(0, 0)
      ..lineTo(w, 0);
    for (final p in pts) {
      path.lineTo(p[0] / 320 * w, p[1] / 40 * h);
    }
    path.close();
    canvas.drawPath(path, Paint()..color = Brand.indigo);
    canvas.drawCircle(Offset(262 / 320 * w, 13 / 40 * h), 6 / 40 * h, Paint()..color = Brand.saffron);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Loads [future] and shows a spinner, then [builder], or a plain message
/// with a retry button when the network fails. Pull down to refresh.
class Loader<T> extends StatefulWidget {
  const Loader({super.key, required this.load, required this.builder, this.refreshable = true});
  final Future<T> Function() load;
  /// Off for a Loader that wraps other Loaders, so one pull refreshes one list.
  final bool refreshable;
  final Widget Function(BuildContext context, T data) builder;

  @override
  State<Loader<T>> createState() => _LoaderState<T>();
}

class _LoaderState<T> extends State<Loader<T>> {
  late Future<T> _future = widget.load();

  Future<void> _reload() async {
    final f = widget.load();
    setState(() => _future = f);
    await f.catchError((_) => null as T);
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<T>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError) {
            final s = S.of(context);
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.wifi_off, size: 40, color: Brand.slate),
                  const SizedBox(height: 12),
                  Text(snap.error is Exception ? snap.error.toString() : s.loadFailed,
                      textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyLarge),
                  const SizedBox(height: 16),
                  FilledButton(onPressed: _reload, child: Text(s.retry)),
                ]),
              ),
            );
          }
          final child = widget.builder(context, snap.data as T);
          return widget.refreshable ? RefreshIndicator(onRefresh: _reload, child: child) : child;
        },
      );
}

/// A rounded icon tile in one of the brand meaning colours.
class ToneIcon extends StatelessWidget {
  const ToneIcon(this.icon, {super.key, required this.bg, required this.fg, this.size = 40});
  final IconData icon;
  final Color bg, fg;
  final double size;

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(size * 0.32)),
        child: Icon(icon, color: fg, size: size * 0.5),
      );
}

/// "Due tomorrow", counted from the school's own date.
String dueLabel(BuildContext context, DateTime due, DateTime today) {
  final s = S.of(context);
  // In UTC, so a clock change cannot make a day 23 hours long.
  int n(DateTime d) => DateTime.utc(d.year, d.month, d.day).millisecondsSinceEpoch ~/ Duration.millisecondsPerDay;
  final days = n(due) - n(today);
  final on = shortDate(context, due);
  return switch (days) { 0 => s.dueToday, 1 => s.dueTomorrow, < 0 => s.wasDue(on), _ => s.dueBy(on) };
}

/// A white card with a heading.
class Panel extends StatelessWidget {
  const Panel({super.key, this.title, this.trailing, required this.children});
  final String? title;
  final Widget? trailing;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (title != null)
              Row(children: [
                Expanded(child: Text(title!, style: Theme.of(context).textTheme.titleLarge)),
                ?trailing,
              ]),
            ...children,
          ]),
        ),
      );
}

/// A small coloured label.
class Tag extends StatelessWidget {
  const Tag({super.key, required this.text, required this.fg, required this.bg});
  final String text;
  final Color fg, bg;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        // Beside a title it wraps rather than pushing the title off the screen.
        constraints: const BoxConstraints(maxWidth: 170),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20)),
        child: Text(text, style: Theme.of(context).textTheme.bodySmall!.copyWith(color: fg, fontWeight: FontWeight.w700)),
      );
}

void say(BuildContext context, String message) => ScaffoldMessenger.of(context)
  ..hideCurrentSnackBar()
  ..showSnackBar(SnackBar(
    content: Text(message),
    behavior: SnackBarBehavior.floating,
    // Clear of the button at the bottom, so it can be pressed again at once.
    margin: const EdgeInsets.fromLTRB(16, 0, 16, 112),
  ));

/// A question with one clear action. False when dismissed.
Future<bool> confirm(BuildContext context, {required String title, required String body, required String yes, String? no}) async =>
    await choose(context, title: title, body: body, yes: yes, no: no) ?? false;

/// As [confirm], but null when closed without picking either answer.
Future<bool?> choose(BuildContext context, {required String title, required String body, required String yes, String? no}) =>
    showModalBottomSheet<bool>(
      context: context,
      backgroundColor: Colors.white,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (context) {
        final t = Theme.of(context).textTheme;
        return SafeArea(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.8),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 16),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(title, style: t.headlineSmall),
                const SizedBox(height: 8),
                Flexible(child: SingleChildScrollView(child: Text(body, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)))),
                const SizedBox(height: 20),
                FilledButton(onPressed: () => Navigator.of(context).pop(true), child: Text(yes)),
                const SizedBox(height: 10),
                OutlinedButton(onPressed: () => Navigator.of(context).pop(false), child: Text(no ?? S.of(context).cancel)),
              ]),
            ),
          ),
        );
      },
    );

/// Saying no needs a reason: it is what the other person is shown. Null when closed.
Future<String?> askWhy(BuildContext context, {required String title, required String help, required String label, required String yes, int maxLength = 300}) =>
    showModalBottomSheet<String>(
      context: context,
      backgroundColor: Colors.white,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (_) => _Why(title: title, help: help, label: label, yes: yes, maxLength: maxLength),
    );

class _Why extends StatefulWidget {
  const _Why({required this.title, required this.help, required this.label, required this.yes, required this.maxLength});
  final String title, help, label, yes;
  final int maxLength;

  @override
  State<_Why> createState() => _WhyState();
}

class _WhyState extends State<_Why> {
  final _why = TextEditingController();

  @override
  void dispose() {
    _why.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final why = _why.text.trim();
    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(24, 0, 24, 16 + MediaQuery.viewInsetsOf(context).bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(widget.title, style: t.headlineSmall),
          const SizedBox(height: 8),
          Text(widget.help, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)),
          const SizedBox(height: 16),
          TextField(
            controller: _why,
            autofocus: true,
            minLines: 2,
            maxLines: 5,
            maxLength: widget.maxLength,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(labelText: widget.label, alignLabelWithHint: true),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 12),
          FilledButton(onPressed: why.length >= 3 ? () => Navigator.of(context).pop(why) : null, child: Text(widget.yes)),
          const SizedBox(height: 10),
          OutlinedButton(onPressed: () => Navigator.of(context).pop(), child: Text(S.of(context).cancel)),
        ]),
      ),
    );
  }
}

/// A page that only explains why there is nothing to show.
class ExplainPage extends StatelessWidget {
  const ExplainPage({super.key, required this.title, required this.body, required this.action, required this.onAction, this.onRetry});
  final String title, body, action;
  final VoidCallback onAction;

  /// For something they can put right elsewhere and come back from.
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      body: Column(children: [
        const RidgeHeader(height: 90),
        Expanded(
          child: ListView(padding: const EdgeInsets.all(24), children: [
            Text(title, style: t.headlineSmall),
            const SizedBox(height: 10),
            Text(body, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)),
          ]),
        ),
        SafeArea(
          top: false,
          minimum: const EdgeInsets.fromLTRB(24, 0, 24, 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (onRetry != null) ...[FilledButton(onPressed: onRetry, child: Text(S.of(context).retry)), const SizedBox(height: 10)],
            OutlinedButton(onPressed: onAction, child: Text(action)),
          ]),
        ),
      ]),
    );
  }
}
