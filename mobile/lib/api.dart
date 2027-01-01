import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

/// Who is signed in. Decides whether the app opens as a teacher or a parent.
class Me {
  const Me({required this.id, required this.name, required this.roles, this.needsTwoStep = false});
  final String id;
  final String name;
  final List<String> roles;

  /// The server answers nothing else until they have set up an authenticator.
  final bool needsTwoStep;

  /// The principal, or the school's super admin.
  bool get isPrincipal => roles.contains('admin') || roles.contains('superadmin');
  bool get isTeacher => roles.contains('teacher');
  bool get isParent => roles.contains('guardian');

  static Me fromJson(Map<String, dynamic> j) =>
      Me(id: j['id'] as String, name: j['displayName'] as String? ?? '', roles: (j['roles'] as List).cast<String>(), needsTwoStep: j['mfaEnrolmentRequired'] as bool? ?? false);
}

/// Talks to the EduNova API.
///
/// The session token lives in the phone's secure storage (Keychain on iOS,
/// Keystore-backed on Android) and goes out as a bearer header. Point a
/// build elsewhere with --dart-define=API_URL=http://10.0.2.2:3111
class Api {
  Api({http.Client? client, FlutterSecureStorage? storage})
      : _http = client ?? http.Client(),
        _store = storage ?? const FlutterSecureStorage();

  static const baseUrl = String.fromEnvironment('API_URL', defaultValue: 'https://schooldemo.blackprism.in/api');
  static const _tokenKey = 'edunova_session';
  static const _meKey = 'edunova_me';
  static const _languageKey = 'edunova_language';

  /// Everything saved for working offline starts with this.
  static const dataPrefix = 'edunova_data_';

  final http.Client _http;
  final FlutterSecureStorage _store;
  String? _token;

  /// Called when the server says the session is gone, so the app can return
  /// to the sign-in screen.
  void Function()? onSignedOut;

  bool get signedIn => _token != null;

  Future<bool> restore() async {
    _token = await _store.read(key: _tokenKey);
    return _token != null;
  }

  /// Kept through signing out: the phone's owner still reads the same language.
  Future<String?> language() => _store.read(key: _languageKey);
  Future<void> saveLanguage(String code) => _store.write(key: _languageKey, value: code);

  Future<void> requestCode(String phone) async {
    await _send('POST', '/auth/otp/request', {'phone': phone});
  }

  /// [second] is from the authenticator app, or a recovery code. Without it,
  /// whoever needs one is told so with `mfa_required` and [code] stays good.
  Future<void> verifyCode(String phone, String code, {String? second}) async {
    final body = await _send('POST', '/auth/otp/verify', {'phone': phone, 'code': code, 'totp': ?second, 'client': 'app'});
    _token = body['token'] as String;
    await _store.write(key: _tokenKey, value: _token);
  }

  /// Falls back to what was saved, so a teacher can open the app with no signal.
  Future<Me> me() async {
    final saved = await _store.read(key: _meKey);
    final before = saved == null ? null : Me.fromJson(jsonDecode(saved) as Map<String, dynamic>);
    try {
      final j = await _send('GET', '/auth/me', null);
      final now = Me.fromJson(j);
      // Someone else's class lists and unsent registers must not carry over.
      if (before != null && before.id != now.id) await _forget();
      await _store.write(key: _meKey, value: jsonEncode({'id': now.id, 'displayName': now.name, 'roles': now.roles}));
      return now;
    } on ApiException catch (e) {
      if (e.offline && before != null) return before;
      rethrow;
    }
  }

  Future<void> _forget() async {
    for (final key in (await _store.readAll()).keys.toList()) {
      if (key.startsWith(dataPrefix) || key == _meKey) await _store.delete(key: key);
    }
  }

  Future<void> signOut() async {
    try {
      if (_token != null) await _send('POST', '/auth/logout', null);
    } catch (_) {
      // Signing out locally must work even with no network.
    }
    _token = null;
    await _store.delete(key: _tokenKey);
    await _forget();
  }

  Future<Map<String, dynamic>> get(String path) => _send('GET', path, null);
  Future<Map<String, dynamic>> post(String path, [Object? body]) => _send('POST', path, body);
  Future<Map<String, dynamic>> put(String path, Object body) => _send('PUT', path, body);
  Future<Map<String, dynamic>> patch(String path, Object body) => _send('PATCH', path, body);
  Future<Map<String, dynamic>> delete(String path) => _send('DELETE', path, null);

  /// Sends a file as it is, with its own [type].
  Future<Map<String, dynamic>> upload(String path, Uint8List bytes, String type) => _send('POST', path, bytes, type: type);

  Future<Map<String, dynamic>> _send(String method, String path, Object? body, {String type = 'application/json'}) async {
    final uri = Uri.parse('$baseUrl$path');
    final headers = {
      'accept': 'application/json',
      if (body != null) 'content-type': type,
      if (_token != null) 'authorization': 'Bearer $_token',
    };
    final http.Response res;
    try {
      final request = http.Request(method, uri)..headers.addAll(headers);
      if (body is Uint8List) {
        request.bodyBytes = body;
      } else if (body != null) {
        request.body = jsonEncode(body);
      }
      res = await _http
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 60)); // the free server can take ~50 s to wake
    } catch (_) {
      throw const ApiException('network', 'No connection. Check your internet and try again.');
    }
    final Map<String, dynamic> decoded;
    try {
      decoded = res.body.isEmpty ? {} : jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {
      // A gateway page or a hotel-style Wi-Fi login, not our API.
      throw const ApiException('network', 'The school server is not answering. Try again in a minute.');
    }
    if (res.statusCode >= 200 && res.statusCode < 300) return decoded;

    final err = (decoded['error'] as Map<String, dynamic>?) ?? const {};
    final code = err['code'] as String? ?? 'http_${res.statusCode}';
    if (res.statusCode >= 500) {
      // The school's server is in trouble; nothing is wrong with the request.
      throw const ApiException('network', 'The school server is not answering. Try again in a minute.');
    }
    if (res.statusCode == 401 && _token != null && path != '/auth/logout') {
      _token = null;
      await _store.delete(key: _tokenKey);
      onSignedOut?.call();
      throw ApiException('signed_out', err['message'] as String? ?? 'Please sign in again.');
    }
    throw ApiException(code, err['message'] as String? ?? 'Something went wrong. Please try again.');
  }
}

class ApiException implements Exception {
  const ApiException(this.code, this.message);
  final String code;
  final String message;

  /// No answer from the school. It may or may not have arrived, so only
  /// repeat requests that are safe to send twice.
  bool get offline => code == 'network';

  /// Worth sending again by itself: no answer, or asked to slow down.
  bool get tryLater => offline || code == 'too_many_requests';

  bool get signedOut => code == 'signed_out';

  @override
  String toString() => message;
}
