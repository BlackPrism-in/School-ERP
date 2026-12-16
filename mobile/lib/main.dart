import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'api.dart';
import 'data.dart';
import 'home.dart';
import 'l10n.dart';
import 'onboarding.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Fonts ship inside the app (assets/google_fonts): no download on a weak network.
  GoogleFonts.config.allowRuntimeFetching = false;
  await initializeDateFormatting();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(statusBarColor: Colors.transparent));
  runApp(const EduNovaApp());
}

enum _Stage { starting, language, signIn, home }

class EduNovaApp extends StatefulWidget {
  const EduNovaApp({super.key});

  @override
  State<EduNovaApp> createState() => _EduNovaAppState();
}

class _EduNovaAppState extends State<EduNovaApp> {
  Locale _locale = const Locale('en');
  _Stage _stage = _Stage.starting;
  final Api _api = Api();
  late final ParentRepository _repo = ApiRepository(_api);

  @override
  void initState() {
    super.initState();
    // The server ended the session (signed out elsewhere, account disabled).
    _api.onSignedOut = () => setState(() => _stage = _Stage.signIn);
    // Signed in until they sign out: a saved session goes straight home.
    _api.restore().then((signedIn) => setState(() => _stage = signedIn ? _Stage.home : _Stage.language));
  }

  Future<void> _signOut() async {
    await _api.signOut();
    setState(() => _stage = _Stage.signIn);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'EduNova',
      debugShowCheckedModeBanner: false,
      locale: _locale,
      supportedLocales: S.supported,
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: buildTheme(_locale),
      home: switch (_stage) {
        _Stage.starting => const Scaffold(body: Center(child: CircularProgressIndicator())),
        _Stage.language => LanguageScreen(
            current: _locale,
            onPick: (l) => setState(() => _locale = l),
            onContinue: () => setState(() => _stage = _Stage.signIn),
          ),
        _Stage.signIn => SignInScreen(api: _api, onSignedIn: () => setState(() => _stage = _Stage.home)),
        _Stage.home => HomeShell(
            repo: _repo,
            onLanguage: () => setState(() => _stage = _Stage.language),
            onSignOut: _signOut,
          ),
      },
    );
  }
}
