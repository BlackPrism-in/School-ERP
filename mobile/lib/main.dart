import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:google_fonts/google_fonts.dart';

import 'alerts.dart';
import 'api.dart';
import 'data.dart';
import 'home.dart';
import 'l10n.dart';
import 'onboarding.dart';
import 'principal.dart';
import 'principal_data.dart';
import 'teacher.dart';
import 'teacher_data.dart';
import 'theme.dart';
import 'widgets.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Fonts ship inside the app (assets/google_fonts): no download on a weak network.
  GoogleFonts.config.allowRuntimeFetching = false;
  await initLanguages();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(statusBarColor: Colors.transparent));
  runApp(const EduNovaApp());
}

enum _Stage { starting, language, signIn, home }

/// One person can have several: a principal who teaches, a teacher whose own
/// child is at the school. The first they have is where the app opens.
enum _Side { principal, teacher, parent }

class EduNovaApp extends StatefulWidget {
  const EduNovaApp({super.key, this.api, this.alerts});

  /// Given by tests; the real ones otherwise.
  final Api? api;
  final Alerts? alerts;

  @override
  State<EduNovaApp> createState() => _EduNovaAppState();
}

class _EduNovaAppState extends State<EduNovaApp> {
  Locale _locale = const Locale('en');
  _Stage _stage = _Stage.starting;
  late final Api _api = widget.api ?? Api();
  late final ParentRepository _repo = ApiRepository(_api);
  late final TeacherRepository _teacher = ApiTeacherRepository(_api);
  late final PrincipalRepository _principal = ApiPrincipalRepository(_api);

  late final Alerts _alerts = widget.alerts ?? Alerts(_api);

  /// The tapped alert, handed to the side it belongs to.
  final _toOpen = ValueNotifier<Alert?>(null);
  final _messenger = GlobalKey<ScaffoldMessengerState>();
  Me? _me;

  /// The side they switched to, if they have.
  _Side? _picked;
  int _tries = 0;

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
    _toOpen.dispose();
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

  static List<_Side> _sidesOf(Me me) => [
        if (me.isPrincipal) _Side.principal,
        if (me.isTeacher) _Side.teacher,
        if (me.isParent) _Side.parent,
      ];

  _Side? _sideOf(Me me) => _picked ?? _sidesOf(me).firstOrNull;

  /// An alert opens the side it is about: a child, their own classes, or
  /// leave to answer.
  void _pickSide() {
    final alert = _alerts.tapped.value, me = _me;
    if (alert == null || me == null) return;
    final sides = _sidesOf(me), now = _sideOf(me);
    final wanted = alert.forParent
        ? _Side.parent
        : switch (alert.kind) {
            'leave_requested' || 'plans_sent' => _Side.principal,
            'leave_approved' || 'leave_rejected' || 'cover' || 'plan_returned' => _Side.teacher,
            // Staff notices and the like: anywhere but the parent side.
            _ => now == _Side.parent ? sides.firstOrNull : now,
          };
    _alerts.tapped.value = null;
    if (wanted == now || !sides.contains(wanted)) {
      _toOpen.value = alert;
      return;
    }
    if (!mounted) return;
    setState(() => _picked = wanted);
    // Once the new side is there, or the one being left would answer it.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _toOpen.value = alert;
    });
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
      _picked = null;
      _stage = _Stage.signIn;
    });
  }

  Widget _home() {
    void language() => setState(() => _stage = _Stage.language);
    return Scaffold(
      body: Loader<Me>(
        key: ValueKey(_tries),
        load: _loadMe,
        refreshable: false,
        builder: (context, me) {
          final s = S.of(context);
          if (me.needsTwoStep) {
            return ExplainPage(title: s.twoStepFirst, body: s.twoStepFirstHelp, action: s.signOut, onAction: _signOut, onRetry: () => setState(() => _tries++));
          }
          final now = _sideOf(me);
          final switches = [
            for (final side in _sidesOf(me))
              if (side != now)
                (
                  switch (side) { _Side.principal => s.principalView, _Side.teacher => s.teacherView, _Side.parent => s.parentView },
                  () => setState(() => _picked = side),
                ),
          ];
          Future<void> signOut() async {
            if (!me.isTeacher || await mayDropUnsent(context, _teacher)) await _signOut();
          }

          switch (now) {
            case _Side.principal:
              return PrincipalShell(repo: _principal, name: me.name, onLanguage: language, onSignOut: signOut, tapped: _toOpen, switches: switches);
            case _Side.teacher:
              // It asks about unsent attendance itself.
              return TeacherShell(repo: _teacher, name: me.name, onLanguage: language, onSignOut: _signOut, tapped: _toOpen, switches: switches);
            case _Side.parent:
              return HomeShell(repo: _repo, tapped: _toOpen, onLanguage: language, onSignOut: signOut, switches: switches);
            case null:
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
