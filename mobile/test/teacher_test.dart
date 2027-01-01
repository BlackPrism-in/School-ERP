import 'dart:async';
import 'dart:convert';

import 'package:edunova/api.dart';
import 'package:edunova/data.dart';
import 'package:edunova/lessons_data.dart';
import 'package:edunova/teacher_data.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

/// A tiny school that behaves like the API: one class, versions, conflicts.
class FakeSchool {
  bool online = true;
  bool loseReply = false;
  bool broken = false;
  Future<void>? hold;
  String user = 'u1';
  Map<String, String> marks = {};
  int saves = 0;
  final List<http.Request> sent = [];

  String? get version => marks.isEmpty ? null : 'v$saves';

  Future<http.Response> handle(http.Request req) async {
    if (!online) throw http.ClientException('no network');
    sent.add(req);
    if (broken) return http.Response('{"error":{"code":"internal","message":"Oops"}}', 500);
    http.Response ok(Object body) => http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    switch ('${req.method} ${req.url.path}') {
      case 'GET /api/auth/me':
        return ok({'id': user, 'displayName': 'Maya', 'roles': ['teacher', 'guardian']});
      case 'GET /api/dashboard/summary':
        return ok({
          'today': '2026-12-28',
          'school': {'name': 'Test School'},
          'holiday': null,
          'classes': [
            {'sectionId': 's1', 'className': 'Class 5', 'sectionName': 'A', 'students': 2, 'marked': marks.length, 'present': 0, 'absent': 0},
          ],
        });
      case 'GET /api/attendance/register':
        return ok({
          'section': {'className': 'Class 5', 'name': 'A'},
          'date': req.url.queryParameters['date'],
          'version': version,
          'holiday': null,
          'canCorrect': false,
          'students': [
            for (final id in ['e1', 'e2']) {'enrolmentId': id, 'name': id, 'rollNo': null, 'status': marks[id], 'needsCorrection': false},
          ],
        });
      case 'POST /api/attendance/register':
        await hold;
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        final incoming = {for (final e in body['entries'] as List) e['enrolmentId'] as String: e['status'] as String};
        final differs = incoming.entries.any((e) => marks[e.key] != e.value);
        if (body.containsKey('baseVersion') && differs && body['baseVersion'] != version) {
          return http.Response('{"error":{"code":"register_changed","message":"Someone else changed this register"}}', 409);
        }
        if (differs) {
          marks.addAll(incoming);
          saves++;
        }
        if (loseReply) throw http.ClientException('connection closed');
        return ok({'saved': 2});
    }
    return http.Response('{"error":{"code":"not_found","message":"No"}}', 404);
  }
}

void main() {
  late FakeSchool school;
  late Api api;
  late ApiTeacherRepository repo;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    school = FakeSchool();
    api = Api(client: MockClient((r) => school.handle(r)));
    repo = ApiTeacherRepository(api, now: () => DateTime(2026, 12, 28, 9));
  });

  Future<RegisterDraft> open({String e2 = 'absent'}) async {
    final r = await repo.register('s1', '2026-12-28');
    return RegisterDraft(sectionId: 's1', className: r.className, date: r.date, baseVersion: r.version, marks: {'e1': Attend.present, 'e2': Attend.parse(e2)!});
  }

  test('opens the day and the register with no signal, from what was kept', () async {
    await repo.day();
    await pumpEventQueue();
    school.online = false;

    final day = await repo.day();
    expect(day.offline, isTrue);
    expect(day.classes.single.name, 'Class 5 A');
    expect(day.school, 'Test School');
    final r = await repo.register('s1', '2026-12-28');
    expect(r.offline, isTrue);
    expect(r.students, hasLength(2));
  });

  test('kept data from yesterday gives the names but not yesterday’s marks', () async {
    school.marks = {'e1': 'present', 'e2': 'absent'};
    await repo.day();
    await pumpEventQueue();
    school.online = false;

    final tomorrow = ApiTeacherRepository(api, now: () => DateTime(2026, 12, 29, 9));
    final day = await tomorrow.day();
    expect(day.date, '2026-12-29');
    expect(day.classes.single.marked, 0);
    final r = await tomorrow.register('s1', '2026-12-29');
    expect(r.version, isNull);
    expect(r.students.every((s) => s.status == null), isTrue);
  });

  test('a register marked offline waits, survives a restart, then sends once', () async {
    final draft = await open();
    school.online = false;
    expect(await repo.sendRegister(draft), Sent.waiting);
    expect((await repo.day().catchError((_) => const TeacherDay(date: '', school: '', classes: []))).classes, isEmpty);

    final restarted = ApiTeacherRepository(api);
    expect(await restarted.waiting(), 1);
    expect(await restarted.flush(), isFalse);

    school.online = true;
    expect(await restarted.flush(), isTrue);
    expect(school.marks, {'e1': 'present', 'e2': 'absent'});
    expect(await restarted.waiting(), 0);
    expect(school.saves, 1);
  });

  test('a lost reply does not turn into a clash with yourself', () async {
    final draft = await open();
    school.loseReply = true;
    expect(await repo.sendRegister(draft), Sent.waiting);
    school.loseReply = false;
    expect(await repo.flush(), isTrue);
    expect(await repo.waiting(), 0);
    expect(school.saves, 1);
  });

  test('a clash is kept for the teacher to decide, never forced through', () async {
    final draft = await open();
    school.online = false;
    await repo.sendRegister(draft);
    school
      ..online = true
      ..marks = {'e1': 'late', 'e2': 'late'}
      ..saves = 1;

    expect(await repo.flush(), isTrue);
    expect(school.marks['e2'], 'late');
    final waiting = (await repo.register('s1', '2026-12-28')).draft!;
    expect(waiting.problem, contains('Someone else'));
    // It is not retried on its own.
    final before = school.sent.length;
    expect(await repo.flush(), isFalse);
    expect(school.sent.length, before);

    expect(await repo.sendRegister(waiting, overwrite: true), Sent.delivered);
    expect(school.marks['e2'], 'absent');
    expect(await repo.waiting(), 0);
  });

  test('a newer edit is not lost when an older send finishes late', () async {
    final draft = await open();
    school.online = false;
    await repo.sendRegister(draft);
    school.online = true;
    final hold = Completer<void>();
    school.hold = hold.future;
    final flushing = repo.flush();
    await pumpEventQueue();
    school.online = false;
    final newer = await open(e2: 'late');
    await repo.sendRegister(newer);
    school.online = true;
    hold.complete();
    await flushing;
    expect((await repo.register('s1', '2026-12-28')).draft?.marks['e2'], Attend.late);
  });

  test('a server fault is tried again, not shown as refused', () async {
    final draft = await open();
    school.broken = true;
    expect(await repo.sendRegister(draft), Sent.waiting);
    expect(await repo.flush(), isFalse);
    school.broken = false;
    expect(await repo.flush(), isTrue);
    expect(school.marks['e2'], 'absent');
  });

  test('two registers saved together are both kept', () async {
    school.online = false;
    RegisterDraft d(String id) => RegisterDraft(sectionId: id, className: id, date: '2026-12-28', marks: const {'e1': Attend.present});
    await Future.wait([repo.sendRegister(d('s1')), repo.sendRegister(d('s2'))]);
    expect(await repo.waiting(), 2);
  });

  test('signing out, or someone else signing in, wipes class lists and drafts', () async {
    await api.me();
    await repo.day();
    await pumpEventQueue();
    school.online = false;
    await repo.sendRegister(const RegisterDraft(sectionId: 's1', className: 'x', date: '2026-12-28', marks: {'e1': Attend.present}));
    school.online = true;
    school.user = 'u2';
    await api.me();
    expect(await repo.waiting(), 0);
    expect((await const FlutterSecureStorage().readAll()).keys.where((k) => k.startsWith(Api.dataPrefix)), isEmpty);

    await repo.day();
    await pumpEventQueue();
    await api.signOut();
    expect(await const FlutterSecureStorage().readAll(), isEmpty);
  });

  test('knows a teacher who is also a parent, with or without a signal', () async {
    final me = await api.me();
    expect((me.isTeacher, me.isParent), (true, true));
    school.online = false;
    expect((await api.me()).name, 'Maya');
  });

  test('a gateway error page counts as no signal, not a crash', () async {
    final broken = Api(client: MockClient((_) async => http.Response('<html>502</html>', 502)));
    await expectLater(broken.get('/x'), throwsA(isA<ApiException>().having((e) => e.offline, 'offline', isTrue)));
  });

  test('a half-sent notice is finished, not sent twice', () async {
    final calls = <String>[];
    var fail = true;
    final a = Api(client: MockClient((r) async {
      calls.add('${r.method} ${r.url.path}');
      if (r.url.path.endsWith('/publish') && fail) throw http.ClientException('gone');
      return http.Response('{"id":"n1"}', 200);
    }));
    final t = ApiTeacherRepository(a);
    Future<void> send() => t.sendNotice(to: const NoticeTarget.section('s1', 'Class 5 A'), title: 'T', body: 'B');
    await expectLater(send(), throwsA(isA<ApiException>()));
    fail = false;
    await send();
    expect(calls, ['POST /api/notices', 'POST /api/notices/n1/publish', 'PATCH /api/notices/n1', 'POST /api/notices/n1/publish']);
  });

  test('reads marks that arrive as text and hides unused parts', () async {
    final a = Api(client: MockClient((_) async => http.Response(
        jsonEncode({
          'canEnter': true,
          'maxima': {'theory': 80, 'practical': 20, 'objective': 0, 'total': 100, 'pass': 33},
          'students': [
            {'enrolmentId': 'e1', 'name': 'A', 'rollNo': '1', 'markId': 'm', 'isAbsent': false, 'theoryMarks': '61.50', 'practicalMarks': null},
          ],
        }),
        200)));
    final sheet = await ApiTeacherRepository(a).sheet(const Paper(id: 'p', sectionId: 's', subject: 'M', className: 'C', exam: 'T', total: 1, left: 0));
    expect(sheet.maxima.keys, ['theory', 'practical']);
    expect(sheet.rows.single.marks, {'theory': 61.5});
  });

  test('lesson plans: one for several classes, changed, taken back, deleted', () async {
    final calls = <String>[];
    final writer = _Plans(Api(client: MockClient((req) async {
      calls.add('${req.method} ${req.url.path}${req.url.hasQuery ? '?${req.url.query}' : ''} ${req.body}'.trim());
      return http.Response(
          req.method == 'GET'
              ? '{"today":"2026-12-28","week":"2026-12-28","thisWeek":"2026-12-28","canWrite":true,"data":[{"sectionId":"a","subjectId":"m","className":"Class 5","sectionName":"A","subjectName":"Maths","periods":5,"before":{"weekStart":"2026-12-21","topic":"Division"},"plan":{"id":"p1","weekStart":"2026-12-28","topic":"Fractions","how":"","status":"returned","version":1,"note":"Add a test","writtenBy":"Maya","reviewedBy":"Nisha"}}]}'
              : '{}',
          200);
    })));
    final page = await writer.plans();
    final row = page.rows.single;
    expect((page.canWrite, row.className, row.periods, row.before, row.plan!.open, row.plan!.note), (true, 'Class 5 A', 5, 'Division', true, 'Add a test'));
    await writer.writePlan(week: page.week, subjectId: 'm', sectionIds: ['a', 'b'], topic: 'T', how: 'H', send: true);
    await writer.changePlan('p1', topic: 'T', how: '', send: false);
    await writer.takeBackPlan('p1');
    await writer.removePlan('p1');
    expect(calls, [
      'GET /api/lesson-plans/mine',
      'POST /api/lesson-plans {"week":"2026-12-28","subjectId":"m","sectionIds":["a","b"],"topic":"T","how":"H","send":true}',
      'PATCH /api/lesson-plans/p1 {"topic":"T","how":"","send":false}',
      'POST /api/lesson-plans/p1/take-back',
      'DELETE /api/lesson-plans/p1',
    ]);
  });
}

class _Plans with ApiPlanWriter {
  _Plans(this.api);
  @override
  final Api api;
}
