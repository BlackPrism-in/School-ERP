import 'package:flutter/material.dart';

import 'data.dart';
import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

/// What is due now, what comes next, and past receipts, straight from the
/// school's ledger. Online payment arrives with Razorpay; until then the app
/// says plainly to pay at the office instead of showing a button that fails.
class FeesPage extends StatelessWidget {
  const FeesPage({super.key, required this.repo, required this.child});
  final ParentRepository repo;
  final Child child;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Loader<Fees>(
      key: ValueKey(child.id),
      load: () => repo.fees(child.id),
      builder: (context, fees) {
        return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          Text(s.dueNow, style: t.titleLarge),
          const SizedBox(height: 10),
          if (fees.dueNow.isEmpty)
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
            for (final now in fees.dueNow)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(now.label, style: t.bodyLarge!.copyWith(color: Brand.slate)),
                    const SizedBox(height: 2),
                    Text(rupees(now.paise), style: t.displaySmall),
                    const SizedBox(height: 4),
                    Text(s.dueOn('', shortDate(context, now.due)).trim(),
                        style: t.bodyMedium!.copyWith(color: Brand.saffronInk, fontWeight: FontWeight.w600)),
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: Brand.snow, borderRadius: BorderRadius.circular(14)),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        const Icon(Icons.storefront_outlined, color: Brand.indigo),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(s.payAtOffice, style: t.titleSmall),
                            const SizedBox(height: 2),
                            Text(s.payAtOfficeHelp, style: t.bodySmall!.copyWith(color: Brand.slate, height: 1.4)),
                          ]),
                        ),
                      ]),
                    ),
                  ]),
                ),
              ),
          if (fees.upcoming.isNotEmpty) ...[
            const SizedBox(height: 22),
            Text(s.upcoming, style: t.titleLarge),
            const SizedBox(height: 10),
            for (final f in fees.upcoming) _Line(title: f.label, sub: shortDate(context, f.due), amount: rupees(f.paise)),
          ],
          const SizedBox(height: 22),
          Text(s.receipts, style: t.titleLarge),
          const SizedBox(height: 10),
          if (fees.receipts.isEmpty)
            Text(s.noReceipts, style: t.bodyMedium!.copyWith(color: Brand.slate)),
          for (final r in fees.receipts)
            _Line(
              title: r.number,
              sub: '${shortDate(context, r.paidOn)}, ${_method(r.method)}',
              amount: rupees(r.paise),
              icon: Icons.receipt_long_outlined,
            ),
        ]);
      },
    );
  }

  static String _method(String m) => switch (m) {
        'cash' => 'Cash',
        'upi' => 'UPI',
        'card' => 'Card',
        'cheque' => 'Cheque',
        'bank_transfer' => 'Bank transfer',
        _ => 'Online',
      };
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
