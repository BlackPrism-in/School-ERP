import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'alerts.dart';
import 'api.dart';
import 'data.dart';
import 'home.dart';
import 'l10n.dart';
import 'onboarding.dart';
import 'teacher.dart';
import 'teacher_data.dart';
import 'theme.dart';
import 'widgets.dart';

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
  late final TeacherRepository _teacher = ApiTeacherRepository(_api);

  late final Alerts _alerts = Alerts(_api);
  final _messenger = GlobalKey<ScaffoldMessengerState>();
  Me? _me;

  /// A teacher whose own child is at the school can switch between the two.
  bool _asParent = false;

  @override
  void initState() {
    super.initState();
    // The server ended the session (signed out elsewhere, account disabled).
    _api.onSignedOut = () => setState(() => _stage = _Stage.signIn);
    _alerts
      ..onArrive = _showAlert
      ..tapped.addListener(_pickSide);
    _start();
  }

  @override
  void dispose() {
    _alerts.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    final (signedIn, language, _) = await (_api.restore(), _api.language(), _alerts.init()).wait;
    if (!mounted) return;
    setState(() {
      if (language != null) _locale = Locale(language);
      // Signed in until they sign out: a saved session goes straight home.
      _stage = signedIn ? _Stage.home : _Stage.language;
    });
  }

  Future<Me> _loadMe() async {
    final me = _me = await _api.me();
    _pickSide();
    _alerts.start(_locale.languageCode);
    return me;
  }

  /// An alert about a child opens the parent side, even for a teacher.
  void _pickSide() {
    final alert = _alerts.tapped.value, me = _me;
    if (alert == null || me == null || !me.isTeacher || !me.isParent || alert.forParent == _asParent) return;
    if (mounted) setState(() => _asParent = alert.forParent);
  }

  /// One that comes in while the app is open: show it, and offer to open it.
  void _showAlert(Alert a) {
    if (_stage != _Stage.home || a.title.isEmpty) return;
    _messenger.currentState
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text('${a.title}\n${a.body}', maxLines: 4, overflow: TextOverflow.ellipsis),
        behavior: SnackBarBehavior.floating,
        duration: const Duration(seconds: 8),
        action: SnackBarAction(label: S(_locale.languageCode).open, textColor: Brand.saffron, onPressed: () => _alerts.tapped.value = a),
      ));
  }

  void _setLanguage(Locale l) {
    setState(() => _locale = l);
    _api.saveLanguage(l.languageCode);
  }

  Future<void> _signOut() async {
    await _alerts.stop();
    await _api.signOut();
    _me = null;
    setState(() {
      _asParent = false;
      _stage = _Stage.signIn;
    });
  }

  Widget _home() {
    void language() => setState(() => _stage = _Stage.language);
    return Scaffold(
      body: Loader<Me>(
        load: _loadMe,
        refreshable: false,
        builder: (context, me) {
          final s = S.of(context);
          if (me.isTeacher && !_asParent) {
            return TeacherShell(
              repo: _teacher,
              name: me.name,
              onLanguage: language,
              onSignOut: _signOut,
              tapped: _alerts.tapped,
              onParentView: me.isParent ? () => setState(() => _asParent = true) : null,
            );
          }
          if (me.isParent) {
            return HomeShell(
              repo: _repo,
              tapped: _alerts.tapped,
              onLanguage: language,
              onSignOut: () async {
                if (!me.isTeacher || await mayDropUnsent(context, _teacher)) await _signOut();
              },
              onTeacherView: me.isTeacher ? () => setState(() => _asParent = false) : null,
            );
          }
          return ExplainPage(title: s.websiteOnly, body: s.websiteOnlyHelp, action: s.signOut, onAction: _signOut);
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'EduNova',
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: _messenger,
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
            onPick: _setLanguage,
            // Also reached from More, already signed in.
            onContinue: () => setState(() => _stage = _api.signedIn ? _Stage.home : _Stage.signIn),
          ),
        _Stage.signIn => SignInScreen(api: _api, onSignedIn: () => setState(() => _stage = _Stage.home)),
        _Stage.home => _home(),
      },
    );
  }
}
