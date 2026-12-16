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

/// Shown on every screen while the app runs on sample data, so nobody
/// mistakes it for a real child's record.
class SampleBanner extends StatelessWidget {
  const SampleBanner({super.key});

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        color: Brand.saffron50,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Row(children: [
          const Icon(Icons.info_outline, size: 18, color: Brand.saffronInk),
          const SizedBox(width: 8),
          Expanded(
            child: Text(S.of(context).sample,
                style: Theme.of(context).textTheme.bodySmall!.copyWith(color: Brand.saffronInk, fontWeight: FontWeight.w600)),
          ),
        ]),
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
