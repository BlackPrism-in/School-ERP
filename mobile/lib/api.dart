import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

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

  final http.Client _http;
  final FlutterSecureStorage _store;
  String? _token;

  /// Called when the server says the session is gone, so the app can return
  /// to the sign-in screen.
  void Function()? onSignedOut;

  Future<bool> restore() async {
    _token = await _store.read(key: _tokenKey);
    return _token != null;
  }

  Future<void> requestCode(String phone) async {
    await _send('POST', '/auth/otp/request', {'phone': phone});
  }

  Future<void> verifyCode(String phone, String code) async {
    final body = await _send('POST', '/auth/otp/verify', {'phone': phone, 'code': code, 'client': 'app'});
    _token = body['token'] as String;
    await _store.write(key: _tokenKey, value: _token);
  }

  Future<void> signOut() async {
    try {
      if (_token != null) await _send('POST', '/auth/logout', null);
    } catch (_) {
      // Signing out locally must work even with no network.
    }
    _token = null;
    await _store.delete(key: _tokenKey);
  }

  Future<Map<String, dynamic>> get(String path) => _send('GET', path, null);
  Future<Map<String, dynamic>> post(String path, [Object? body]) => _send('POST', path, body);

  Future<Map<String, dynamic>> _send(String method, String path, Object? body) async {
    final uri = Uri.parse('$baseUrl$path');
    final headers = {
      'accept': 'application/json',
      if (body != null) 'content-type': 'application/json',
      if (_token != null) 'authorization': 'Bearer $_token',
    };
    final http.Response res;
    try {
      res = await (method == 'GET'
              ? _http.get(uri, headers: headers)
              : _http.post(uri, headers: headers, body: body == null ? null : jsonEncode(body)))
          .timeout(const Duration(seconds: 60)); // the free server can take ~50 s to wake
    } catch (_) {
      throw const ApiException('network', 'No connection. Check your internet and try again.');
    }
    final decoded = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300) return decoded;

    final err = (decoded['error'] as Map<String, dynamic>?) ?? const {};
    final code = err['code'] as String? ?? 'http_${res.statusCode}';
    if (res.statusCode == 401 && _token != null && path != '/auth/logout') {
      _token = null;
      await _store.delete(key: _tokenKey);
      onSignedOut?.call();
    }
    throw ApiException(code, err['message'] as String? ?? 'Something went wrong. Please try again.');
  }
}

class ApiException implements Exception {
  const ApiException(this.code, this.message);
  final String code;
  final String message;
  @override
  String toString() => message;
}
