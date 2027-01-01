import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'api.dart';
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
  const SignInScreen({super.key, required this.api, required this.onSignedIn});
  final Api api;
  final VoidCallback onSignedIn;

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  final _second = TextEditingController();
  bool _codeSent = false;

  /// The WhatsApp code was right and this account also has an authenticator.
  bool _askSecond = false;
  bool _recovery = false;
  bool _busy = false;
  String? _error;

  String get _digits => _phone.text.replaceAll(RegExp(r'\D'), '');

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    _second.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() async {
    if (!RegExp(r'^[6-9]\d{9}$').hasMatch(_digits)) {
      setState(() => _error = S.of(context).phoneInvalid);
      return;
    }
    await _run(() async {
      await widget.api.requestCode(_digits);
      _code.clear();
      setState(() => _codeSent = true);
    });
  }

  Future<void> _verify() => _run(() async {
        final s = S.of(context);
        try {
          await widget.api.verifyCode(_digits, _code.text, second: _askSecond ? _second.text.trim() : null);
        } on ApiException catch (e) {
          if (!mounted) return;
          if (e.code == 'mfa_required') {
            setState(() {
              if (_askSecond) _error = _recovery ? s.recoveryWrong : s.appCodeWrong;
              _second.clear();
              _askSecond = true;
            });
            return;
          }
          // Too many tries, or too long ago: the WhatsApp code is used up.
          if (_askSecond && e.code == 'invalid_code') _backToCode();
          rethrow;
        }
        widget.onSignedIn();
      });

  void _backToCode() => setState(() {
        _askSecond = _recovery = false;
        _code.clear();
        _second.clear();
        _error = null;
      });

  bool get _secondReady => _recovery ? _second.text.trim().length >= 8 : _second.text.length == 6;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final phone = _digits.padRight(10);
    return Scaffold(
      body: Column(children: [
        const RidgeHeader(height: 90),
        Expanded(
          child: ListView(padding: const EdgeInsets.all(24), children: [
            Text(_askSecond ? (_recovery ? s.recoveryTitle : s.appCodeTitle) : _codeSent ? s.enterCode : s.signInTitle, style: t.headlineMedium),
            const SizedBox(height: 10),
            Text(_askSecond ? (_recovery ? s.recoveryHelp : s.appCodeHelp) : _codeSent ? s.codeSentTo('+91 ${phone.substring(0, 5)} ${phone.substring(5)}') : s.signInHelp,
                style: t.bodyLarge!.copyWith(color: Brand.slate, height: 1.5)),
            const SizedBox(height: 24),
            if (_askSecond) ...[
              TextField(
                // A fresh field for each kind, so the keyboard changes with it.
                key: ValueKey(_recovery),
                controller: _second,
                autofocus: true,
                autocorrect: false,
                enableSuggestions: false,
                keyboardType: _recovery ? TextInputType.text : TextInputType.number,
                textCapitalization: _recovery ? TextCapitalization.characters : TextCapitalization.none,
                inputFormatters: [if (!_recovery) FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(_recovery ? 40 : 6)],
                textAlign: TextAlign.center,
                style: _recovery ? t.titleLarge!.copyWith(letterSpacing: 1.5) : t.headlineMedium!.copyWith(letterSpacing: 12),
                decoration: InputDecoration(hintText: _recovery ? null : '••••••', errorText: _error, errorMaxLines: 3),
                onChanged: (_) => setState(() {}),
                onSubmitted: (_) => _secondReady ? _verify() : null,
              ),
              // A Wrap: the longer languages need two lines on a narrow phone.
              Wrap(alignment: WrapAlignment.spaceBetween, children: [
                TextButton(
                    onPressed: _busy ? null : () => setState(() {
                          _recovery = !_recovery;
                          _second.clear();
                          _error = null;
                        }),
                    child: Text(_recovery ? s.useAppCode : s.useRecovery)),
                TextButton(
                    onPressed: _busy ? null : () {
                      _backToCode();
                      setState(() => _codeSent = false);
                    },
                    child: Text(s.wrongNumber)),
              ]),
            ] else if (!_codeSent)
              TextField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                autofillHints: const [AutofillHints.telephoneNumberNational],
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                style: t.titleLarge!.copyWith(letterSpacing: 1.5),
                decoration: InputDecoration(labelText: s.phoneLabel, prefixText: '+91  ', errorText: _error),
                onSubmitted: (_) => _send(),
              )
            else ...[
              TextField(
                controller: _code,
                autofocus: true,
                keyboardType: TextInputType.number,
                autofillHints: const [AutofillHints.oneTimeCode],
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                textAlign: TextAlign.center,
                style: t.headlineMedium!.copyWith(letterSpacing: 12),
                decoration: InputDecoration(hintText: '••••••', errorText: _error),
                onChanged: (v) => setState(() {}),
                onSubmitted: (_) => _code.text.length == 6 ? _verify() : null,
              ),
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                TextButton(
                    onPressed: _busy ? null : () => setState(() {
                          _codeSent = false;
                          _error = null;
                        }),
                    child: Text(s.wrongNumber)),
                TextButton(onPressed: _busy ? null : _send, child: Text(s.resendCode)),
              ]),
            ],
          ]),
        ),
        SafeArea(
          top: false,
          minimum: const EdgeInsets.fromLTRB(24, 0, 24, 16),
          child: _busy
              ? const SizedBox(height: 56, child: Center(child: CircularProgressIndicator()))
              : _codeSent
                  ? FilledButton(onPressed: (_askSecond ? _secondReady : _code.text.length == 6) ? _verify : null, child: Text(s.verify))
                  : FilledButton.icon(onPressed: _send, icon: const Icon(Icons.chat_outlined), label: Text(s.sendCode)),
        ),
      ]),
    );
  }
}
