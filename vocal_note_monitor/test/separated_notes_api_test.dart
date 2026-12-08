import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vocal_note_monitor/l10n/app_localizations_en.dart';
import 'package:vocal_note_monitor/l10n/ui_text.dart';
import 'package:vocal_note_monitor/services/separated_notes_api.dart';

void main() {
  test('pass line, then the notes line once all ten are finished', () {
    final text = AppLocalizationsEn();
    expect(readingLabel(text, 0, 10), '0 of 10 done');
    expect(readingLabel(text, 2, 10), '2 of 10 done');
    expect(readingLabel(text, 10, 10), 'Reading notes…');
    expect(readingLabel(text, 10, 10, variantsDone: 2, variantsTotal: 6), '2 of 6 variants');
    expect(readingLabel(text, 10, 10, variantsDone: 6, variantsTotal: 6), 'Reading notes…');
  });

  test('the queue reports each finished pass, then six tracks', () async {
    final file = File('${Directory.systemTemp.path}/musnote-pass.mp3')..writeAsStringSync('audio');
    var polls = 0;
    final seen = <int>[];
    final client = MockClient((request) async {
      if (request.method == 'POST') {
        return http.Response(
          jsonEncode({'id': 'job1', 'passes_total': 10, 'passes_done': 0}),
          202,
        );
      }
      polls += 1;
      if (polls == 1) {
        return http.Response(
          jsonEncode({
            'state': 'running',
            'passes_total': 10,
            'passes_done': 1,
            'stems': null,
          }),
          200,
        );
      }
      return http.Response(
        jsonEncode({
          'state': 'done',
          'passes_total': 10,
          'passes_done': 10,
          'stems': [
            for (final id in ['vocals', 'piano', 'guitar', 'bass', 'other', 'drums'])
              {'id': id, 'loudness_db': -20.0, 'empty': id == 'drums', 'clipped': false, 'notes': []},
          ],
        }),
        200,
      );
    });
    final api = SeparatedNotesApi(
      client: client,
      baseUrl: 'https://api.musnote.com',
      pollEvery: Duration.zero,
    );
    final stems = await api.separatedNotes(
      file,
      onPasses: (done, total) async {
        expect(total, 10);
        seen.add(done);
      },
    );
    expect(seen, [0, 1, 10]);
    expect(stems, hasLength(6));
    api.close();
    file.deleteSync();
  });

  test('one missed status poll does not drop the job', () async {
    final file = File('${Directory.systemTemp.path}/musnote-retry.mp3')..writeAsStringSync('audio');
    var polls = 0;
    final client = MockClient((request) async {
      if (request.method == 'POST') {
        return http.Response(
          jsonEncode({'id': 'job1', 'passes_total': 10, 'passes_done': 0}),
          202,
        );
      }
      polls += 1;
      if (polls == 1) {
        throw const SocketException('offline');
      }
      return http.Response(
        jsonEncode({
          'state': 'done',
          'passes_total': 10,
          'passes_done': 10,
          'stems': [
            for (final id in ['vocals', 'piano', 'guitar', 'bass', 'other', 'drums'])
              {'id': id, 'loudness_db': -20.0, 'empty': false, 'clipped': false, 'notes': []},
          ],
        }),
        200,
      );
    });
    final api = SeparatedNotesApi(
      client: client,
      baseUrl: 'https://api.musnote.com',
      pollEvery: Duration.zero,
    );
    final stems = await api.separatedNotes(file);
    expect(stems, hasLength(6));
    expect(polls, 2);
    api.close();
    file.deleteSync();
  });

  test('a full queue is its own error', () async {
    final file = File('${Directory.systemTemp.path}/musnote-full.mp3')..writeAsStringSync('audio');
    final client = MockClient((request) async {
      return http.Response(
        jsonEncode({'error': 'full', 'error_code': 'queue_full'}),
        429,
      );
    });
    final api = SeparatedNotesApi(client: client, baseUrl: 'https://api.musnote.com');
    await expectLater(
      api.separatedNotes(file),
      throwsA(
        isA<SeparatedNotesException>().having((error) => error.message, 'message', 'queueFull'),
      ),
    );
    api.close();
    file.deleteSync();
  });
}
