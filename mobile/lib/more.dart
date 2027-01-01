import 'package:flutter/material.dart';

import 'l10n.dart';
import 'outside.dart';
import 'theme.dart';
import 'widgets.dart';

class MorePage extends StatelessWidget {
  const MorePage({super.key, required this.school, required this.onLanguage, required this.onSignOut, this.switches = const [], this.officePhone, this.links = const []});
  /// Other pages reached from here.
  final List<(IconData, String, VoidCallback)> links;

  /// Null when the school has not given one.
  final String? officePhone;

  /// The other sides of the app this person has, such as their own children.
  final List<(String, VoidCallback)> switches;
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
      for (final (label, go) in switches) tile(Icons.swap_horiz, label, onTap: go, bg: Brand.saffron50, fg: Brand.saffronInk),
      for (final (icon, title, open) in links) tile(icon, title, onTap: open),
      tile(Icons.translate, s.language, sub: S.nativeNames[code], onTap: onLanguage),
      if (officePhone != null) tile(Icons.call_outlined, s.callOffice, sub: [if (school.isNotEmpty) school, officePhone].join(', '), onTap: () => callPhone(context, officePhone!), bg: Brand.leaf50, fg: Brand.leaf),
      tile(Icons.logout, s.signOut, onTap: onSignOut, bg: Brand.rose50, fg: Brand.rose),
    ]);
  }
}
