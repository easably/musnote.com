import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../models/stem_notes.dart';

class SeparatedNotesException implements Exception {
  const SeparatedNotesException(this.message);

  final String message;
}

/// Upload one recording, then ask how many of the ten passes are finished.
///
/// Same host as the site. Override with `--dart-define=NOTES_API_BASE=https://…`.
class SeparatedNotesApi {
  SeparatedNotesApi({http.Client? client, String? baseUrl, this.pollEvery = const Duration(seconds: 1)})
    : _client = client ?? http.Client(),
      baseUrl = baseUrl ?? defaultBaseUrl;

  static const defaultBaseUrl = String.fromEnvironment(
    'NOTES_API_BASE',
    defaultValue: 'https://api.musnote.com',
  );

  static const maxBytes = 100 * 1024 * 1024;
  static const _waitLimit = Duration(minutes: 30);

  final http.Client _client;
  final String baseUrl;
  final Duration pollEvery;

  void close() => _client.close();

  Future<List<StemNotes>> separatedNotes(
    File file, {
    FutureOr<void> Function(int done, int total)? onPasses,
    FutureOr<void> Function(int done, int total)? onVariants,
  }) async {
    final length = await file.length();
    if (length == 0) {
      throw const SeparatedNotesException('empty');
    }
    if (length > maxBytes) {
      throw const SeparatedNotesException('tooBig');
    }

    final root = baseUrl.endsWith('/') ? baseUrl.substring(0, baseUrl.length - 1) : baseUrl;
    final request = http.MultipartRequest('POST', Uri.parse('$root/v1/jobs'));
    request.files.add(await http.MultipartFile.fromPath('file', file.path));

    final http.StreamedResponse streamed;
    try {
      streamed = await _client.send(request).timeout(const Duration(seconds: 180));
    } catch (_) {
      throw const SeparatedNotesException('network');
    }

    final createdBody = await streamed.stream.bytesToString();
    if (streamed.statusCode == 413) {
      throw const SeparatedNotesException('tooBig');
    }
    if (streamed.statusCode != 202) {
      throw SeparatedNotesException(_errorCode(createdBody));
    }
    final created = _object(createdBody);
    final jobId = created['id'];
    if (jobId is! String || jobId.isEmpty) {
      throw const SeparatedNotesException('bad');
    }
    await _report(onPasses, _count(created['passes_done'], 0), _count(created['passes_total'], 10));
    await _report(onVariants, _count(created['variants_done'], 0), _count(created['variants_total'], 0));

    final deadline = DateTime.now().add(_waitLimit);
    var missedPolls = 0;
    while (true) {
      if (DateTime.now().isAfter(deadline)) {
        throw const SeparatedNotesException('read');
      }
      final http.Response status;
      try {
        status = await _client
            .get(Uri.parse('$root/v1/jobs/$jobId'))
            .timeout(const Duration(seconds: 20));
        missedPolls = 0;
      } catch (_) {
        // One dropped poll must not throw away a job the server is still running.
        missedPolls += 1;
        if (missedPolls > 5) {
          throw const SeparatedNotesException('network');
        }
        await Future.delayed(pollEvery);
        continue;
      }
      if (status.statusCode == 404) {
        throw const SeparatedNotesException('read');
      }
      if (status.statusCode != 200) {
        throw SeparatedNotesException(_errorCode(status.body));
      }
      final view = _object(status.body);
      await _report(onPasses, _count(view['passes_done'], 0), _count(view['passes_total'], 10));
      await _report(onVariants, _count(view['variants_done'], 0), _count(view['variants_total'], 0));
      final state = view['state'];
      if (state == 'done') {
        return _stems(view['stems']);
      }
      if (state == 'error') {
        throw SeparatedNotesException(_errorCode(status.body));
      }
      if (state != 'queued' && state != 'running') {
        throw const SeparatedNotesException('bad');
      }
      await Future.delayed(pollEvery);
    }
  }

  Future<void> _report(
    FutureOr<void> Function(int done, int total)? onPasses,
    int done,
    int total,
  ) async {
    if (onPasses == null) return;
    await onPasses(done, total);
  }

  int _count(Object? value, int fallback) {
    if (value is num) return value.round();
    return fallback;
  }

  Map<String, dynamic> _object(String body) {
    final decoded = jsonDecode(body);
    if (decoded is Map<String, dynamic>) return decoded;
    if (decoded is Map) return Map<String, dynamic>.from(decoded);
    throw const SeparatedNotesException('bad');
  }

  List<StemNotes> _stems(Object? raw) {
    if (raw is! List || raw.length != 6) {
      throw const SeparatedNotesException('stems');
    }
    return [
      for (final item in raw)
        StemNotes.fromJson(
          item is Map<String, dynamic> ? item : Map<String, dynamic>.from(item as Map),
        ),
    ];
  }

  String _errorCode(String body) {
    try {
      final decoded = jsonDecode(body);
      if (decoded is! Map) return 'read';
      return switch (decoded['error_code']) {
        'empty' => 'empty',
        'too_large' => 'tooBig',
        'bad_type' => 'type',
        'queue_full' => 'queueFull',
        _ => 'read',
      };
    } catch (_) {
      return 'read';
    }
  }
}
