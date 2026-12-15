import 'package:flutter/material.dart';

import 'data.dart';
import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

/// What is due now, what comes next, and past receipts.
/// Paying is one sheet with the full amount (charge included) before UPI.
class FeesPage extends StatelessWidget {
  const FeesPage({super.key, required this.repo, required this.child});
  final ParentRepository repo;
  final Child child;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return FutureBuilder(
      key: ValueKey(child.id),
      future: Future.wait([repo.dues(child.id), repo.receipts(child.id)]),
      builder: (context, snap) {
        if (!snap.hasData) return const Center(child: CircularProgressIndicator());
        final dues = snap.data![0] as List<FeeItem>;
        final receipts = snap.data![1] as List<Receipt>;
        final now = dues.isEmpty ? null : dues.first;
        final later = dues.skip(1).toList();

        return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          Text(s.dueNow, style: t.titleLarge),
          const SizedBox(height: 10),
          if (now == null)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Row(children: [
                  const ToneIcon(Icons.check, bg: Brand.leaf50, fg: Brand.leaf),
                  const SizedBox(width: 12),
                  Text(s.allPaid, style: t.titleMedium),
                ]),
              ),
            )
          else
            Card(
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(now.label, style: t.bodyLarge!.copyWith(color: Brand.slate)),
                  const SizedBox(height: 2),
                  Text(rupees(now.paise), style: t.displaySmall),
                  const SizedBox(height: 4),
                  Text(s.dueOn('', shortDate(context, now.due)).trim(), style: t.bodyMedium!.copyWith(color: Brand.saffronInk, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    onPressed: () => _pay(context, now),
                    icon: const Icon(Icons.lock_outline, size: 20),
                    label: Text(s.payWithUpi),
                  ),
                ]),
              ),
            ),
          if (later.isNotEmpty) ...[
            const SizedBox(height: 22),
            Text(s.upcoming, style: t.titleLarge),
            const SizedBox(height: 10),
            for (final f in later)
              _Line(title: f.label, sub: shortDate(context, f.due), amount: rupees(f.paise)),
          ],
          const SizedBox(height: 22),
          Text(s.receipts, style: t.titleLarge),
          const SizedBox(height: 10),
          for (final r in receipts)
            _Line(title: r.label, sub: '${shortDate(context, r.paidOn)}, ${r.method}, ${r.number}', amount: rupees(r.paise), icon: Icons.receipt_long_outlined),
        ]);
      },
    );
  }

  void _pay(BuildContext context, FeeItem item) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: Colors.white,
      builder: (_) => _PaySheet(item: item, charge: repo.convenienceFee(item.paise)),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.title, required this.sub, required this.amount, this.icon = Icons.event_outlined});
  final String title, sub, amount;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(children: [
            ToneIcon(icon, bg: Brand.indigo50, fg: Brand.indigo, size: 38),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: t.titleMedium),
                Text(sub, style: t.bodySmall!.copyWith(color: Brand.slate)),
              ]),
            ),
            Text(amount, style: t.titleMedium!.copyWith(fontWeight: FontWeight.w700)),
          ]),
        ),
      ),
    );
  }
}

enum _PayState { review, pending, paid }

/// Review → pending → paid. Pending is its own state so a slow bank never
/// looks like a failure and parents don't pay twice.
class _PaySheet extends StatefulWidget {
  const _PaySheet({required this.item, required this.charge});
  final FeeItem item;
  final int charge;

  @override
  State<_PaySheet> createState() => _PaySheetState();
}

class _PaySheetState extends State<_PaySheet> {
  _PayState _state = _PayState.review;

  Future<void> _start() async {
    // Sample mode: simulates the Razorpay round trip. No money moves.
    setState(() => _state = _PayState.pending);
    await Future.delayed(const Duration(seconds: 2));
    if (mounted) setState(() => _state = _PayState.paid);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final total = widget.item.paise + widget.charge;

    Widget body = switch (_state) {
      _PayState.review => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(widget.item.label, style: t.headlineSmall),
          const SizedBox(height: 16),
          _kv(context, s.feeAmount, rupees(widget.item.paise)),
          _kv(context, s.convenienceFee, rupees(widget.charge)),
          const Divider(height: 24),
          _kv(context, s.total, rupees(total), strong: true),
          const SizedBox(height: 20),
          FilledButton.icon(onPressed: _start, icon: const Icon(Icons.lock_outline, size: 20), label: Text('${s.pay} ${rupees(total)}')),
        ]),
      _PayState.pending => Column(mainAxisSize: MainAxisSize.min, children: [
          const SizedBox(height: 8),
          const SizedBox(width: 48, height: 48, child: CircularProgressIndicator(strokeWidth: 4, color: Brand.saffron)),
          const SizedBox(height: 18),
          Text(s.pending, style: t.headlineSmall, textAlign: TextAlign.center),
          const SizedBox(height: 8),
          Text(s.pendingHelp, style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5), textAlign: TextAlign.center),
          const SizedBox(height: 12),
        ]),
      _PayState.paid => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Center(child: ToneIcon(Icons.check, bg: Brand.leaf50, fg: Brand.leaf, size: 64)),
          const SizedBox(height: 14),
          Text('${s.paid} ${rupees(total)}', style: t.headlineSmall, textAlign: TextAlign.center),
          const SizedBox(height: 6),
          Text(s.receiptSent, style: t.bodyLarge!.copyWith(color: Brand.slate), textAlign: TextAlign.center),
          const SizedBox(height: 20),
          FilledButton(onPressed: () => Navigator.pop(context), child: Text(s.done)),
        ]),
    };

    return SafeArea(
      child: Padding(padding: const EdgeInsets.fromLTRB(24, 0, 24, 20), child: body),
    );
  }

  Widget _kv(BuildContext context, String k, String v, {bool strong = false}) {
    final t = Theme.of(context).textTheme;
    final style = strong ? t.titleLarge : t.bodyLarge;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(children: [Expanded(child: Text(k, style: style!.copyWith(color: strong ? Brand.ink : Brand.slate))), Text(v, style: style)]),
    );
  }
}
