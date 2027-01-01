import 'dart:async';

import 'package:flutter/material.dart';

import 'api.dart';
import 'data.dart';
import 'l10n.dart';
import 'outside.dart';
import 'theme.dart';
import 'widgets.dart';

/// What is due now, what comes next, and past receipts, straight from the
/// school's ledger. Where the school takes online payment the bills can be
/// ticked and paid with Razorpay; the school's server decides the amount and
/// says whether it was paid. Otherwise it says plainly to pay at the office.
class FeesPage extends StatefulWidget {
  const FeesPage({super.key, required this.repo, required this.child, required this.school, this.checkout = razorpayCheckout, this.onPaid});
  final ParentRepository repo;
  final Child child;
  final String school;
  final Checkout checkout;
  final VoidCallback? onPaid;

  @override
  State<FeesPage> createState() => _FeesPageState();
}

class _FeesPageState extends State<FeesPage> with WidgetsBindingObserver {
  int _version = 0;
  Set<String> _chosen = {};
  bool _busy = false;

  /// The last payment tried here, and whether its window was closed early.
  PayState? _last;
  bool _closed = false;
  String? _problem;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Back from a bank or UPI app.
    final last = _last;
    if (state == AppLifecycleState.resumed && !_busy && last != null && last.status == PayStatus.pending) _check(last.id);
  }

  Future<Fees> _load() async {
    final fees = await widget.repo.fees(widget.child.id);
    // What is due is ticked to begin with; the rest can be paid early.
    _chosen = {for (final f in fees.dueNow) f.id};
    return fees;
  }

  void _settle(PayState state, {required bool closed, int tries = 10}) {
    if (!mounted) return;
    final paid = state.status == PayStatus.paid;
    setState(() {
      _last = state;
      _closed = closed && !paid;
      if (paid) _version++;
    });
    if (paid) widget.onPaid?.call();
    // The bank can take a few seconds to tell Razorpay.
    if (state.status == PayStatus.pending && !closed && tries > 0) {
      _timer = Timer(const Duration(seconds: 3), () async {
        var next = state;
        try {
          next = await widget.repo.payment(state.id);
        } on ApiException {
          // Ask again in a moment.
        }
        _settle(next, closed: false, tries: tries - 1);
      });
    }
  }

  Future<void> _check(String id) async {
    setState(() => _busy = true);
    try {
      _settle(await widget.repo.payment(id), closed: true);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pay() async {
    final s = S.of(context);
    _timer?.cancel();
    setState(() {
      _busy = true;
      _last = null;
      _closed = false;
      _problem = null;
    });
    PayOrder? order;
    try {
      order = await widget.repo.pay(widget.child.id, _chosen.toList());
      final answer = await widget.checkout(order, school: widget.school, description: s.schoolFeesFor(widget.child.name));
      if (answer != null) {
        _settle(await widget.repo.confirmPayment(order.id, answer), closed: false);
      } else {
        // Closed the window. A UPI payment may have gone through all the same.
        _settle(await widget.repo.payment(order.id), closed: true);
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        if (e.code == 'fees_changed') _version++;
        if (order != null && e.offline) {
          // It may well have been paid: never just offer to pay again.
          _last = PayState(id: order.id, status: PayStatus.pending, paise: order.totalPaise);
          _closed = true;
        } else {
          _problem = e.message;
        }
      });
    } catch (_) {
      if (mounted) setState(() => _problem = s.windowFailed);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final last = _last;
    return Loader<Fees>(
      key: ValueKey(_version),
      load: _load,
      builder: (context, fees) {
        final bills = [...fees.dueNow, ...fees.upcoming];
        final sum = bills.where((b) => _chosen.contains(b.id)).fold(0, (n, b) => n + b.paise);
        final online = fees.onlinePayment && bills.isNotEmpty;
        Widget bill(FeeItem f, {required bool due}) => _Bill(
              bill: f,
              due: due,
              ticked: online ? _chosen.contains(f.id) : null,
              onTick: _busy ? null : (on) => setState(() => on ? _chosen.add(f.id) : _chosen.remove(f.id)),
            );
        final list = ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          if (last?.status == PayStatus.paid)
            _Notice(icon: Icons.check_circle, fg: Brand.leaf, bg: Brand.leaf50, text: s.paidWith(rupees(last!.paise), last.receipt ?? '')),
          if (last?.status == PayStatus.pending && !_closed) _Notice(icon: Icons.hourglass_top, fg: Brand.indigo, bg: Brand.indigo50, text: s.bankWait),
          if (last != null && last.status != PayStatus.paid && (_closed || last.status == PayStatus.failed))
            _Notice(
              icon: Icons.info_outline,
              fg: Brand.saffronInk,
              bg: Brand.saffron50,
              text: '${last.message ?? s.notFinished} ${s.moneyLeft}',
              action: TextButton(onPressed: _busy ? null : () => _check(last.id), child: Text(s.checkAgain)),
            ),
          if (_problem != null) _Notice(icon: Icons.error_outline, fg: Brand.rose, bg: Brand.rose50, text: _problem!),
          Text(s.dueNow, style: t.titleLarge),
          const SizedBox(height: 10),
          if (fees.dueNow.isEmpty)
            Panel(children: [
              Row(children: [
                const ToneIcon(Icons.check, bg: Brand.leaf50, fg: Brand.leaf),
                const SizedBox(width: 12),
                Expanded(child: Text(s.allPaid, style: t.titleMedium)),
              ]),
            ])
          else
            for (final f in fees.dueNow) bill(f, due: true),
          if (fees.dueNow.isNotEmpty && !online)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: Brand.indigo50, borderRadius: BorderRadius.circular(16)),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Icon(Icons.storefront_outlined, color: Brand.indigo),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.payAtOffice, style: t.titleSmall),
                    const SizedBox(height: 2),
                    Text(s.payAtOfficeHelp, style: t.bodyMedium!.copyWith(color: Brand.slate, height: 1.4)),
                  ]),
                ),
              ]),
            ),
          if (fees.upcoming.isNotEmpty) ...[
            const SizedBox(height: 22),
            Text(s.upcoming, style: t.titleLarge),
            const SizedBox(height: 10),
            for (final f in fees.upcoming) bill(f, due: false),
          ],
          const SizedBox(height: 22),
          Text(s.receipts, style: t.titleLarge),
          const SizedBox(height: 10),
          if (fees.receipts.isEmpty) Text(s.noReceipts, style: t.bodyMedium!.copyWith(color: Brand.slate)),
          for (final r in fees.receipts)
            _Line(
              title: r.number,
              sub: '${shortDate(context, r.paidOn)}, ${_method(s, r.method)}',
              amount: rupees(r.paise),
            ),
        ]);
        if (!online) return list;
        return Column(children: [
          Expanded(child: list),
          Container(
            color: Colors.white,
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (fees.testMode) Text(s.testMode, style: t.bodySmall!.copyWith(color: Brand.saffronInk, fontWeight: FontWeight.w700)),
              if (fees.convenienceFee > 0) Text(s.convenience(rupees(fees.convenienceFee)), style: t.bodySmall!.copyWith(color: Brand.slate)),
              if (fees.testMode || fees.convenienceFee > 0) const SizedBox(height: 10),
              FilledButton(
                onPressed: _busy || sum == 0 ? null : _pay,
                child: Text(_busy ? s.payingNow : sum == 0 ? s.chooseFee : s.payAmount(rupees(sum + fees.convenienceFee))),
              ),
            ]),
          ),
        ]);
      },
    );
  }

  static String _method(S s, String m) => switch (m) {
        'cash' => s.cash,
        'upi' => 'UPI',
        'card' => s.card,
        'cheque' => s.cheque,
        'bank_transfer' => s.bankTransfer,
        _ => s.online,
      };
}

class _Notice extends StatelessWidget {
  const _Notice({required this.icon, required this.fg, required this.bg, required this.text, this.action});
  final IconData icon;
  final Color fg, bg;
  final String text;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Semantics(
        liveRegion: true,
        child: Container(
          margin: const EdgeInsets.only(bottom: 16),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(16)),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(icon, color: fg),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text, style: Theme.of(context).textTheme.bodyMedium!.copyWith(color: fg, fontWeight: FontWeight.w600, height: 1.45)),
                ?action,
              ]),
            ),
          ]),
        ),
      );
}

class _Bill extends StatelessWidget {
  const _Bill({required this.bill, required this.due, required this.ticked, required this.onTick});
  final FeeItem bill;
  final bool due;

  /// Null where the school does not take online payment.
  final bool? ticked;
  final ValueChanged<bool>? onTick;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final tick = ticked;
    final text = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(bill.label, style: t.titleMedium),
      Text((bill.late ? s.wasDue : s.dueBy)(shortDate(context, bill.due)), style: t.bodySmall!.copyWith(color: due ? Brand.saffronInk : Brand.slate, fontWeight: due ? FontWeight.w600 : null)),
      if (bill.finePaise > 0) Text(s.withFine(rupees(bill.finePaise)), style: t.bodySmall!.copyWith(color: Brand.slate)),
    ]);
    final amount = Text(rupees(bill.paise), style: due ? t.headlineSmall : t.titleMedium!.copyWith(fontWeight: FontWeight.w700));
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: tick == null
            ? Padding(padding: const EdgeInsets.all(16), child: Row(children: [Expanded(child: text), const SizedBox(width: 12), amount]))
            : CheckboxListTile(
                value: tick,
                onChanged: onTick == null ? null : (v) => onTick!(v ?? false),
                controlAffinity: ListTileControlAffinity.leading,
                contentPadding: const EdgeInsets.fromLTRB(8, 8, 16, 8),
                title: Row(children: [Expanded(child: text), const SizedBox(width: 12), amount]),
              ),
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.title, required this.sub, required this.amount});
  final String title, sub, amount;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(children: [
            const ToneIcon(Icons.receipt_long_outlined, bg: Brand.indigo50, fg: Brand.indigo, size: 38),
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
