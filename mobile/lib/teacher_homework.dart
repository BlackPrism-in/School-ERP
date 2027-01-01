import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';

import 'api.dart';
import 'data.dart';
import 'l10n.dart';
import 'outside.dart';
import 'teacher_data.dart';
import 'theme.dart';
import 'widgets.dart';

/// Homework this teacher can see: what is still due, then what has passed.
class TeacherHomeworkPage extends StatefulWidget {
  const TeacherHomeworkPage({super.key, required this.repo});
  final TeacherRepository repo;

  @override
  State<TeacherHomeworkPage> createState() => _TeacherHomeworkPageState();
}

class _TeacherHomeworkPageState extends State<TeacherHomeworkPage> {
  int _version = 0;
  bool _opening = false;
  DateTime? _today;

  Future<TeacherHomeworkList> _load() async {
    final list = await widget.repo.homework();
    _today = list.today;
    return list;
  }

  Future<void> _write() async {
    final s = S.of(context);
    setState(() => _opening = true);
    final List<HomeworkTarget> targets;
    final DateTime today;
    try {
      targets = await widget.repo.homeworkTargets();
      today = _today ?? (await widget.repo.homework()).today;
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
      return;
    } finally {
      if (mounted) setState(() => _opening = false);
    }
    if (!mounted) return;
    if (targets.isEmpty) return say(context, s.noSubjects);
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => HomeworkForm(repo: widget.repo, targets: targets, today: today)));
    if (changed == true && mounted) setState(() => _version++);
  }

  Future<void> _open(TeacherHomework h, DateTime today) async {
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => _HomeworkDetail(repo: widget.repo, homework: h, today: today)));
    if (changed == true && mounted) setState(() => _version++);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    return Column(children: [
      Expanded(
        child: Loader<TeacherHomeworkList>(
          key: ValueKey(_version),
          load: _load,
          builder: (context, list) {
            final due = list.items.where((h) => !h.due.isBefore(list.today)).toList()..sort((a, b) => a.due.compareTo(b.due));
            final past = list.items.where((h) => h.due.isBefore(list.today)).toList();
            Widget card(TeacherHomework h) => _Card(homework: h, today: list.today, onOpen: () => _open(h, list.today));
            return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
              Text(s.homework, style: t.headlineMedium),
              const SizedBox(height: 12),
              if (due.isEmpty) Padding(padding: const EdgeInsets.only(bottom: 16), child: Text(s.noHomework, style: t.bodyLarge!.copyWith(color: Brand.slate))),
              for (final h in due) card(h),
              if (past.isNotEmpty) ...[
                const SizedBox(height: 12),
                Text(s.homeworkEarlier, style: t.titleLarge),
                const SizedBox(height: 10),
                for (final h in past) card(h),
              ],
            ]);
          },
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: FilledButton.icon(onPressed: _opening ? null : _write, icon: const Icon(Icons.edit_outlined), label: Text(s.setHomework)),
      ),
    ]);
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.homework, required this.today, required this.onOpen});
  final TeacherHomework homework;
  final DateTime today;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final h = homework;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Card(
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onOpen,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(h.title, style: t.titleMedium),
                  const SizedBox(height: 2),
                  Text('${h.subject}, ${h.className}', style: t.bodyMedium!.copyWith(color: Brand.slate)),
                  const SizedBox(height: 6),
                  Text('${dueLabel(context, h.due, today)}. ${s.seenBy(h.seen, h.students)}', style: t.bodySmall!.copyWith(color: Brand.slate)),
                ]),
              ),
              if (h.files.isNotEmpty) const Padding(padding: EdgeInsets.only(left: 8), child: Icon(Icons.attach_file, size: 20, color: Brand.slate)),
              const Icon(Icons.chevron_right, color: Brand.slate),
            ]),
          ),
        ),
      ),
    );
  }
}

class _HomeworkDetail extends StatelessWidget {
  const _HomeworkDetail({required this.repo, required this.homework, required this.today});
  final TeacherRepository repo;
  final TeacherHomework homework;
  final DateTime today;

  Future<void> _remove(BuildContext context) async {
    final s = S.of(context);
    if (!await confirm(context, title: s.takeDownHomework, body: s.familiesLoseIt, yes: s.takeDown)) return;
    try {
      await repo.removeHomework(homework.id);
      if (context.mounted) Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (context.mounted) say(context, e.message);
    }
  }

  Future<void> _edit(BuildContext context) async {
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => HomeworkForm(repo: repo, targets: const [], today: today, editing: homework)));
    if (changed == true && context.mounted) Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final h = homework;
    return Scaffold(
      appBar: AppBar(),
      body: ListView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 32), children: [
        Text(h.title, style: t.headlineSmall),
        const SizedBox(height: 6),
        Text('${h.subject}, ${h.className}', style: t.bodyLarge!.copyWith(color: Brand.slate)),
        Text('${dueLabel(context, h.due, today)}. ${s.seenBy(h.seen, h.students)}', style: t.bodyLarge!.copyWith(color: Brand.slate)),
        if (h.setBy.isNotEmpty) Text(s.setBy(h.setBy), style: t.bodyMedium!.copyWith(color: Brand.slate)),
        if (h.body.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 18), child: Text(h.body, style: t.bodyLarge!.copyWith(height: 1.6, fontSize: 17))),
        const SizedBox(height: 8),
        FileLinks(files: h.files, link: repo.fileLink),
        if (h.canEdit) ...[
          const SizedBox(height: 32),
          FilledButton(onPressed: () => _edit(context), child: Text(s.change)),
          const SizedBox(height: 10),
          OutlinedButton(
            style: OutlinedButton.styleFrom(foregroundColor: Brand.rose),
            onPressed: () => _remove(context),
            child: Text(s.takeDown),
          ),
        ],
      ]),
    );
  }
}

/// A photo picked on this phone, not sent yet.
class _Photo {
  _Photo(this.name, this.bytes, this.type);
  final String name;
  final Uint8List bytes;
  final String type;
}

/// The server accepts these two photo types; the first bytes say which it is.
String? photoType(Uint8List b) {
  if (b.length > 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return 'image/jpeg';
  if (b.length > 4 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return 'image/png';
  return null;
}

const _maxFiles = 3;
const _maxBytes = 4 * 1024 * 1024;

/// Replaced in tests.
@visibleForTesting
Future<Uint8List?> Function(ImageSource) pickPhoto = (source) async {
  // Small enough for a weak signal, still sharp enough to read a textbook page.
  final file = await ImagePicker().pickImage(source: source, maxWidth: 1800, maxHeight: 1800, imageQuality: 80);
  return file?.readAsBytes();
};

class HomeworkForm extends StatefulWidget {
  const HomeworkForm({super.key, required this.repo, required this.targets, required this.today, this.editing});
  final TeacherRepository repo;
  final List<HomeworkTarget> targets;
  final DateTime today;
  final TeacherHomework? editing;

  @override
  State<HomeworkForm> createState() => _HomeworkFormState();
}

class _HomeworkFormState extends State<HomeworkForm> {
  late final _title = TextEditingController(text: widget.editing?.title);
  late final _body = TextEditingController(text: widget.editing?.body);
  late HomeworkTarget? _to = widget.targets.length == 1 ? widget.targets.first : null;
  late DateTime _due = widget.editing?.due ?? _nextDay(widget.today);
  late final List<Attachment> _kept = [...?widget.editing?.files];
  final List<Attachment> _dropped = [];
  final List<_Photo> _photos = [];
  bool _busy = false;
  bool _touched = false;

  /// Set once the school has it, so trying a photo again never sends it twice.
  late String? _id = widget.editing?.id;
  bool _saved = false;

  static DateTime _nextDay(DateTime d) => DateTime(d.year, d.month, d.day + (d.weekday == DateTime.saturday ? 2 : 1));

  bool get _ready => (_to != null || _id != null) && _title.text.trim().isNotEmpty;

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final old = widget.editing?.due;
    final first = old != null && old.isBefore(widget.today) ? old : widget.today;
    final d = await showDatePicker(context: context, initialDate: _due, firstDate: first, lastDate: DateTime(widget.today.year + 1, widget.today.month, widget.today.day));
    if (d == null) return;
    setState(() {
      _due = d;
      _touched = true;
    });
  }

  Future<void> _addPhoto() async {
    final s = S.of(context);
    FocusScope.of(context).unfocus();
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      backgroundColor: Colors.white,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: Text(s.takePhoto), onTap: () => Navigator.of(context).pop(ImageSource.camera)),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: Text(s.pickPhoto), onTap: () => Navigator.of(context).pop(ImageSource.gallery)),
          const SizedBox(height: 12),
        ]),
      ),
    );
    if (source == null) return;
    Uint8List? bytes;
    String? type;
    try {
      bytes = await pickPhoto(source);
      if (bytes == null) return; // Closed without choosing.
      type = photoType(bytes);
    } catch (_) {
      // No camera, or permission refused.
    }
    if (!mounted) return;
    if (bytes == null || type == null || bytes.length > _maxBytes) return say(context, s.photoFailed);
    final n = _kept.length + _photos.length + 1;
    setState(() {
      _photos.add(_Photo('photo-$n.${type == 'image/png' ? 'png' : 'jpg'}', bytes!, type!));
      _touched = true;
    });
  }

  Future<void> _send() async {
    final s = S.of(context);
    FocusScope.of(context).unfocus();
    final editing = widget.editing;
    setState(() => _busy = true);
    try {
      _id = await widget.repo.saveHomework(
        id: _id,
        target: _to,
        title: _title.text.trim(),
        body: _body.text.trim(),
        // An old date stays valid as long as it is not touched.
        due: editing != null && DateUtils.isSameDay(editing.due, _due) ? null : _due,
      );
      _saved = true;
      while (_dropped.isNotEmpty) {
        await widget.repo.removeFile(_dropped.first.id);
        _dropped.removeAt(0);
      }
    } on ApiException catch (e) {
      if (mounted) {
        say(context, e.message);
        setState(() => _busy = false);
      }
      return;
    }
    try {
      while (_photos.isNotEmpty) {
        final p = _photos.first;
        _kept.add(await widget.repo.addFile(_id!, p.name, p.bytes, p.type));
        _photos.removeAt(0);
      }
    } on ApiException {
      if (mounted) {
        say(context, s.photoNotSent);
        setState(() => _busy = false);
      }
      return;
    }
    if (!mounted) return;
    say(context, editing == null ? s.homeworkSent : s.changesSaved);
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final t = Theme.of(context).textTheme;
    final lang = Localizations.localeOf(context).languageCode;
    final editing = widget.editing;
    // Already with the school, only a photo is missing.
    final sentWithoutPhoto = editing == null && _id != null;
    return PopScope(
      canPop: !_busy && !_touched,
      onPopInvokedWithResult: (popped, _) async {
        if (popped || _busy) return;
        final nav = Navigator.of(context);
        if (await confirm(context, title: s.unsavedTitle, body: s.unsavedHelp, yes: s.leave, no: s.stay)) nav.pop(_saved);
      },
      child: Scaffold(
        appBar: AppBar(title: Text(editing == null ? s.setHomework : s.editHomework)),
        body: Column(children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
              if (editing != null)
                Text('${editing.subject}, ${editing.className}', style: t.titleMedium)
              else ...[
                Text(s.noticeFor, style: t.titleMedium),
                const SizedBox(height: 8),
                Wrap(spacing: 10, runSpacing: 4, children: [
                  for (final o in widget.targets)
                    ChoiceChip(
                      label: Text('${o.className}, ${o.subject}'),
                      selected: identical(_to, o),
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: _id != null ? null : (_) => setState(() => _to = o),
                    ),
                ]),
              ],
              const SizedBox(height: 16),
              TextField(
                controller: _title,
                maxLength: 200,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(labelText: s.whatToDo),
                onChanged: (_) => setState(() => _touched = true),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _body,
                minLines: 3,
                maxLines: 10,
                maxLength: 5000,
                buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(labelText: s.details, alignLabelWithHint: true),
                onChanged: (_) => setState(() => _touched = true),
              ),
              const SizedBox(height: 16),
              DateField(label: s.dueDate, text: DateFormat('EEEE, d MMMM', lang).format(_due), onTap: _pickDate),
              const SizedBox(height: 16),
              for (final f in _kept)
                _FileRow(
                  name: f.name,
                  onRemove: _busy || sentWithoutPhoto
                      ? null
                      : () => setState(() {
                            _kept.remove(f);
                            _dropped.add(f);
                            _touched = true;
                          }),
                ),
              for (final p in _photos)
                _FileRow(name: p.name, photo: p.bytes, onRemove: _busy ? null : () => setState(() => _photos.remove(p))),
              if (_kept.length + _photos.length < _maxFiles)
                OutlinedButton.icon(onPressed: _busy ? null : _addPhoto, icon: const Icon(Icons.add_a_photo_outlined), label: Text(s.addPhoto)),
            ]),
          ),
          SafeArea(
            top: false,
            minimum: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: FilledButton(onPressed: _ready && !_busy ? _send : null, child: Text(editing == null ? s.sendToFamilies : s.saveChanges)),
          ),
        ]),
      ),
    );
  }
}

/// A date that opens the phone's calendar.
class DateField extends StatelessWidget {
  const DateField({super.key, required this.label, required this.text, required this.onTap});
  final String label, text;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onTap,
          child: InputDecorator(
            decoration: InputDecoration(labelText: label, suffixIcon: const Icon(Icons.calendar_today_outlined, size: 20)),
            child: Text(text, style: Theme.of(context).textTheme.bodyLarge),
          ),
        ),
      );
}

class _FileRow extends StatelessWidget {
  const _FileRow({required this.name, this.photo, required this.onRemove});
  final String name;
  final Uint8List? photo;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: photo == null
                ? const ToneIcon(Icons.attach_file, bg: Brand.indigo50, fg: Brand.indigo, size: 56)
                : Image.memory(photo!, width: 56, height: 56, fit: BoxFit.cover, excludeFromSemantics: true, errorBuilder: (_, _, _) => const ToneIcon(Icons.image_outlined, bg: Brand.indigo50, fg: Brand.indigo, size: 56)),
          ),
          const SizedBox(width: 12),
          Expanded(child: Text(name, overflow: TextOverflow.ellipsis)),
          IconButton(tooltip: S.of(context).removePhoto, onPressed: onRemove, icon: const Icon(Icons.close)),
        ]),
      );
}
