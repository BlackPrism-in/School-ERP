import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

/// First screen: pick a language, each option written in its own script.
class LanguageScreen extends StatelessWidget {
  const LanguageScreen({super.key, required this.current, required this.onPick, required this.onContinue});
  final Locale current;
  final ValueChanged<Locale> onPick;
  final VoidCallback onContinue;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Scaffold(
      body: Column(children: [
        const RidgeHeader(height: 120),
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(24, 8, 24, 24), children: [
            Text('EduNova', style: t.titleLarge!.copyWith(color: Brand.indigo)),
            const SizedBox(height: 8),
            Text(s.chooseLanguage, style: t.headlineMedium),
            const SizedBox(height: 20),
            for (final l in S.supported)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: _LanguageTile(
                  code: l.languageCode,
                  label: S.nativeNames[l.languageCode]!,
                  selected: l.languageCode == current.languageCode,
                  onTap: () => onPick(l),
                ),
              ),
            const SizedBox(height: 4),
            Text(s.changeLater, style: t.bodyMedium!.copyWith(color: Brand.slate)),
          ]),
        ),
        SafeArea(
          top: false,
          minimum: const EdgeInsets.fromLTRB(24, 0, 24, 16),
          child: FilledButton(onPressed: onContinue, child: Text(s.continueLabel)),
        ),
      ]),
    );
  }
}

class _LanguageTile extends StatelessWidget {
  const _LanguageTile({required this.code, required this.label, required this.selected, required this.onTap});
  final String code;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        selected: selected,
        button: true,
        child: Material(
          color: selected ? Brand.indigo50 : Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: BorderSide(color: selected ? Brand.indigo : Brand.line, width: 2),
          ),
          child: InkWell(
            borderRadius: BorderRadius.circular(18),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 18),
              child: Row(children: [
                Expanded(
                    child: Text(label,
                        style: scriptHeading(code, Theme.of(context).textTheme.titleLarge!.copyWith(fontSize: 22, fontWeight: FontWeight.w700, color: Brand.ink))),
                  ),
                Icon(selected ? Icons.radio_button_checked : Icons.radio_button_off, color: selected ? Brand.indigo : Brand.slate),
              ]),
            ),
          ),
        ),
      );
}

/// Phone number, then a WhatsApp code. No password to remember.
class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key, required this.onSignedIn});
  final VoidCallback onSignedIn;

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  bool _codeSent = false;
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  void _send() {
    final digits = _phone.text.replaceAll(RegExp(r'\D'), '');
    if (digits.length != 10) {
      setState(() => _error = S.of(context).phoneInvalid);
      return;
    }
    // Sample mode: no message is sent. The OTP API (R1-AUTH-2) replaces this.
    setState(() {
      _error = null;
      _codeSent = true;
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final phone = _phone.text.replaceAll(RegExp(r'\D'), '');
    return Scaffold(
      body: Column(children: [
        const RidgeHeader(height: 90),
        const SampleBanner(),
        Expanded(
          child: ListView(padding: const EdgeInsets.all(24), children: [
            Text(_codeSent ? s.enterCode : s.signInTitle, style: t.headlineMedium),
            const SizedBox(height: 10),
            Text(_codeSent ? s.codeSentTo('+91 ${phone.substring(0, 5)} ${phone.substring(5)}') : s.signInHelp,
                style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)),
            const SizedBox(height: 24),
            if (!_codeSent)
              TextField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                autofillHints: const [AutofillHints.telephoneNumberNational],
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                style: t.titleLarge!.copyWith(letterSpacing: 1.5),
                decoration: InputDecoration(
                  labelText: s.phoneLabel,
                  prefixText: '+91  ',
                  errorText: _error,
                ),
                onSubmitted: (_) => _send(),
              )
            else ...[
              TextField(
                controller: _code,
                keyboardType: TextInputType.number,
                autofillHints: const [AutofillHints.oneTimeCode],
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                textAlign: TextAlign.center,
                style: t.headlineMedium!.copyWith(letterSpacing: 12),
                decoration: const InputDecoration(hintText: '••••••'),
                onChanged: (v) => setState(() {}),
              ),
              TextButton(onPressed: () => setState(() => _codeSent = false), child: Text(s.wrongNumber)),
            ],
          ]),
        ),
        SafeArea(
          top: false,
          minimum: const EdgeInsets.fromLTRB(24, 0, 24, 16),
          child: _codeSent
              ? FilledButton(onPressed: _code.text.length == 6 ? widget.onSignedIn : null, child: Text(s.verify))
              : FilledButton.icon(onPressed: _send, icon: const Icon(Icons.chat_outlined), label: Text(s.sendCode)),
        ),
      ]),
    );
  }
}
