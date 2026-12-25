import 'package:flutter/material.dart';

import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

class MorePage extends StatelessWidget {
  const MorePage({super.key, required this.school, required this.onLanguage, required this.onSignOut, this.switchLabel, this.onSwitch});
  final String? switchLabel;
  final VoidCallback? onSwitch;
  final String school;
  final VoidCallback onLanguage;
  final VoidCallback onSignOut;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final code = Localizations.localeOf(context).languageCode;
    Widget tile(IconData icon, String title, {String? sub, VoidCallback? onTap, Color fg = Brand.indigo, Color bg = Brand.indigo50}) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Card(
            child: ListTile(
              minVerticalPadding: 14,
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
              leading: ToneIcon(icon, bg: bg, fg: fg),
              title: Text(title, style: Theme.of(context).textTheme.titleMedium),
              subtitle: sub == null ? null : Text(sub),
              trailing: onTap == null ? null : const Icon(Icons.chevron_right),
              onTap: onTap,
            ),
          ),
        );

    return ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 24), children: [
      if (onSwitch != null) tile(Icons.swap_horiz, switchLabel!, onTap: onSwitch, bg: Brand.saffron50, fg: Brand.saffronInk),
      tile(Icons.translate, s.language, sub: S.nativeNames[code], onTap: onLanguage),
      tile(Icons.call_outlined, s.callOffice, sub: school, bg: Brand.leaf50, fg: Brand.leaf),
      tile(Icons.logout, s.signOut, onTap: onSignOut, bg: Brand.rose50, fg: Brand.rose),
    ]);
  }
}
