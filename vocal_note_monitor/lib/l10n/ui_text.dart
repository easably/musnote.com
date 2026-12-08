import 'package:flutter/widgets.dart';

import '../models/recording.dart';
import '../models/stem_notes.dart';
import 'app_localizations.dart';

AppLocalizations t(BuildContext context) => AppLocalizations.of(context);

String stemName(AppLocalizations l, String id) {
  switch (id) {
    case 'vocals':
      return l.stemVocals;
    case 'piano':
      return l.stemPiano;
    case 'guitar':
      return l.stemGuitar;
    case 'bass':
      return l.stemBass;
    case 'other':
      return l.stemOther;
    case 'drums':
      return l.stemDrums;
    default:
      return id;
  }
}

String stemQuiet(AppLocalizations l, StemNotes stem) {
  if (stem.id == 'drums') return l.quietDrums;
  return l.quietSilent;
}

String sourceName(AppLocalizations l, RecordingSource source) {
  switch (source) {
    case RecordingSource.mic:
      return l.sourceMic;
    case RecordingSource.file:
      return l.sourceFile;
  }
}

String? knownError(AppLocalizations l, String code) {
  switch (code) {
    case 'type':
      return l.errType;
    case 'tooBig':
      return l.errTooBig;
    case 'empty':
      return l.errEmpty;
    case 'network':
      return l.errNetwork;
    case 'read':
      return l.errRead;
    case 'bad':
      return l.errBad;
    case 'stems':
      return l.errStems;
    case 'queueFull':
      return l.errQueue;
    default:
      return null;
  }
}

String shownError(AppLocalizations l, String code) => knownError(l, code) ?? code;

/// While a pass is still running, say how many of the ten are finished.
/// After that, say how many note variants are finished. Then the notes line.
String readingLabel(
  AppLocalizations l,
  int? done,
  int? total, {
  int? variantsDone,
  int? variantsTotal,
}) {
  if (done != null && total != null && total > 0 && done < total) {
    return l.passesDone(done, total);
  }
  if (variantsDone != null && variantsTotal != null && variantsTotal > 0 && variantsDone < variantsTotal) {
    return l.variantsDone(variantsDone, variantsTotal);
  }
  return l.reading;
}

String variantName(AppLocalizations l, String id) {
  switch (id) {
    case 'demucs-basic':
      return l.variantDemucsBasic;
    case 'demucs-transkun':
      return l.variantDemucsTranskun;
    case 'demucs-bytedance':
      return l.variantDemucsBytedance;
    case 'roformer-basic':
      return l.variantRoformerBasic;
    case 'roformer-transkun':
      return l.variantRoformerTranskun;
    case 'roformer-bytedance':
      return l.variantRoformerBytedance;
    default:
      return id;
  }
}
