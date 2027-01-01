/// Handing things to other apps on the phone: a file to the viewer, a number
/// to the dialler, a payment to Razorpay.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import 'data.dart';
import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

/// Replaced in tests.
@visibleForTesting
Future<bool> Function(Uri) launchOutside = (uri) => launchUrl(uri, mode: LaunchMode.externalApplication);

Future<void> callPhone(BuildContext context, String phone) async {
  final s = S.of(context);
  var ok = false;
  try {
    ok = await launchOutside(Uri(scheme: 'tel', path: phone.replaceAll(RegExp(r'[^0-9+]'), '')));
  } catch (_) {
    // A tablet with no dialler.
  }
  if (!ok && context.mounted) say(context, s.callFailed);
}

/// The files on a piece of homework, each opened by the phone's own viewer.
class FileLinks extends StatefulWidget {
  const FileLinks({super.key, required this.files, required this.link});
  final List<Attachment> files;
  final Future<Uri> Function(String fileId) link;

  @override
  State<FileLinks> createState() => _FileLinksState();
}

class _FileLinksState extends State<FileLinks> {
  String? _opening;

  Future<void> _open(Attachment f) async {
    final s = S.of(context);
    setState(() => _opening = f.id);
    var ok = false;
    try {
      ok = await launchOutside(await widget.link(f.id));
    } catch (_) {
      // No signal, or nothing on the phone can open it.
    }
    if (!mounted) return;
    setState(() => _opening = null);
    if (!ok) say(context, s.fileFailed);
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final f in widget.files)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(minimumSize: const Size(0, 48), padding: const EdgeInsets.symmetric(horizontal: 16), side: const BorderSide(color: Brand.line)),
              onPressed: _opening == null ? () => _open(f) : null,
              icon: _opening == f.id
                  ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                  : Icon(f.isPdf ? Icons.picture_as_pdf_outlined : Icons.image_outlined, size: 20),
              label: Text(f.name, overflow: TextOverflow.ellipsis),
            ),
          ),
      ]);
}

/// Opens the payment window. Null when it was closed without a signed answer,
/// which does not prove that nothing was paid: ask the school's server.
typedef Checkout = Future<PayAnswer?> Function(PayOrder order, {required String school, required String description});

Future<PayAnswer?> razorpayCheckout(PayOrder order, {required String school, required String description}) async {
  final razorpay = Razorpay();
  final done = Completer<PayAnswer?>();
  void finish([PayAnswer? answer]) => done.isCompleted ? null : done.complete(answer);
  void fail(Object e) => done.isCompleted ? null : done.completeError(e);

  razorpay.on(Razorpay.EVENT_PAYMENT_SUCCESS, (PaymentSuccessResponse r) {
    final id = r.paymentId, signature = r.signature;
    finish(id == null || signature == null ? null : PayAnswer(paymentId: id, signature: signature));
  });
  razorpay.on(Razorpay.EVENT_PAYMENT_ERROR, (PaymentFailureResponse r) {
    // These mean the window never opened. Anything else is a payment that was
    // cancelled or refused, and the server knows which.
    const broken = {Razorpay.INVALID_OPTIONS, Razorpay.TLS_ERROR, Razorpay.INCOMPATIBLE_PLUGIN};
    broken.contains(r.code) ? fail(StateError('payment window')) : finish();
  });
  razorpay.on(Razorpay.EVENT_EXTERNAL_WALLET, (ExternalWalletResponse _) => finish());

  try {
    runZonedGuarded(
      () => razorpay.open({
        'key': order.keyId,
        'order_id': order.orderId,
        'amount': order.totalPaise,
        'currency': 'INR',
        'name': school,
        'description': description,
        'theme': {'color': '#2E3A8C'},
      }),
      (e, _) => fail(e),
    );
    return await done.future;
  } finally {
    razorpay.clear();
  }
}
