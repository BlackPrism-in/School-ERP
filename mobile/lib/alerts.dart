/// Phone alerts through Firebase: absence, homework, notices, results, fees.
///
/// The app runs without them. Firebase is only there when the build had the
/// school's google-services.json, and everything here does nothing otherwise.
library;

import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'api.dart';

/// An alert someone tapped, or one that arrived while the app was open.
class Alert {
  const Alert({required this.kind, this.studentId, this.title = '', this.body = ''});
  final String kind;
  final String? studentId;
  final String title, body;

  /// About one child, so it belongs to the parent side.
  bool get forParent => studentId != null;

  static Alert? from(Map<String, dynamic> data, {String? title, String? body}) {
    final kind = data['kind'];
    if (kind is! String) return null;
    return Alert(kind: kind, studentId: data['studentId'] as String?, title: title ?? '', body: body ?? '');
  }
}

class Alerts {
  Alerts(this.api);
  final Api api;

  /// The tapped alert waiting to be opened. Whoever opens it sets this to null.
  final ValueNotifier<Alert?> tapped = ValueNotifier(null);

  /// Called for an alert that arrives while the app is open.
  void Function(Alert)? onArrive;

  bool _ready = false;
  bool _watching = false;
  String? _phone;
  String _language = 'en';
  final List<StreamSubscription<Object?>> _subs = [];

  /// Call once at start. Never throws.
  Future<void> init() async {
    if (kIsWeb || !(Platform.isAndroid || Platform.isIOS)) return;
    try {
      await Firebase.initializeApp();
      _ready = true;
    } catch (_) {
      return; // Built without the Firebase file.
    }
    final fm = FirebaseMessaging.instance;
    _subs
      ..add(FirebaseMessaging.onMessageOpenedApp.listen((m) => tapped.value = _read(m)))
      ..add(FirebaseMessaging.onMessage.listen((m) {
        final a = _read(m);
        if (a != null) onArrive?.call(a);
      }))
      // Also fires at later starts, and whenever Firebase gives the phone a new ID.
      ..add(fm.onRegistered.listen((id) {
        _phone = id;
        if (_watching) unawaited(_register(id));
      }));
    try {
      final first = await fm.getInitialMessage();
      if (first != null) tapped.value = _read(first);
    } catch (_) {
      // The app opens on its usual page.
    }
  }

  static Alert? _read(RemoteMessage m) => Alert.from(m.data, title: m.notification?.title, body: m.notification?.body);

  /// This person is signed in and reads [language]. Asks the phone's permission
  /// the first time; a refusal is final until they change it in settings.
  Future<void> start(String language) async {
    _language = language;
    if (!_ready) return;
    _watching = true;
    try {
      await FirebaseMessaging.instance.requestPermission();
      final known = _phone;
      known == null ? await FirebaseMessaging.instance.register() : await _register(known);
    } catch (_) {
      // No signal or no Play services. It is tried again at the next start.
    }
  }

  Future<void> _register(String id) async {
    try {
      await api.put('/devices', {'token': id, 'platform': Platform.isIOS ? 'ios' : 'android', 'locale': _language});
    } on ApiException {
      // Tried again at the next start.
    }
  }

  /// Before signing out, while the session still works: this phone must not
  /// show the next person someone else's children.
  Future<void> stop() async {
    if (!_ready) return;
    _watching = false;
    tapped.value = null;
    try {
      await api.delete('/devices');
    } catch (_) {
      // Offline. Unregistering below stops delivery all the same.
    }
    try {
      await FirebaseMessaging.instance.unregister();
      _phone = null;
    } catch (_) {}
  }

  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    tapped.dispose();
  }
}
