import 'piano_note.dart';

class NoteVariant {
  const NoteVariant({
    required this.id,
    required this.separator,
    required this.reader,
    required this.notes,
  });

  final String id;
  final String separator;
  final String reader;
  final List<PianoNote> notes;

  factory NoteVariant.fromJson(Map<String, dynamic> json) {
    return NoteVariant(
      id: json['id'] as String? ?? '',
      separator: json['separator'] as String? ?? '',
      reader: json['reader'] as String? ?? '',
      notes: _noteList(json['notes']),
    );
  }
}

List<PianoNote> _noteList(Object? raw) {
  final notes = <PianoNote>[];
  if (raw is List) {
    for (final item in raw) {
      if (item is Map<String, dynamic>) {
        notes.add(PianoNote.fromJson(item));
      } else if (item is Map) {
        notes.add(PianoNote.fromJson(Map<String, dynamic>.from(item)));
      }
    }
  }
  return notes;
}

/// One separated part from POST /v1/separated-notes.
class StemNotes {
  const StemNotes({
    required this.id,
    required this.loudnessDb,
    required this.empty,
    required this.clipped,
    required this.notes,
    this.variants = const [],
  });

  final String id;
  final double? loudnessDb;
  final bool empty;
  final bool clipped;
  final List<PianoNote> notes;
  final List<NoteVariant> variants;

  /// Notes of one neural-net pairing, or the default list when it is missing.
  StemNotes withVariant(String? variantId) {
    if (variantId == null) return this;
    for (final variant in variants) {
      if (variant.id == variantId && variant.notes.isNotEmpty) {
        return StemNotes(
          id: id,
          loudnessDb: loudnessDb,
          empty: empty,
          clipped: clipped,
          notes: variant.notes,
          variants: variants,
        );
      }
    }
    return this;
  }

  /// Drums and quiet parts cannot be played or chosen.
  bool get playable => id != 'drums' && !empty && notes.isNotEmpty;

  factory StemNotes.fromJson(Map<String, dynamic> json) {
    final rawVariants = json['variants'];
    final variants = <NoteVariant>[];
    if (rawVariants is List) {
      for (final item in rawVariants) {
        if (item is Map<String, dynamic>) {
          variants.add(NoteVariant.fromJson(item));
        } else if (item is Map) {
          variants.add(NoteVariant.fromJson(Map<String, dynamic>.from(item)));
        }
      }
    }
    return StemNotes(
      id: json['id'] as String? ?? '',
      loudnessDb: (json['loudness_db'] as num?)?.toDouble(),
      empty: json['empty'] == true,
      clipped: json['clipped'] == true,
      notes: _noteList(json['notes']),
      variants: variants,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'loudness_db': loudnessDb,
    'empty': empty,
    'clipped': clipped,
    'notes': [
      for (final note in notes)
        {
          'midi': note.midi,
          'name': note.name,
          'start': note.start,
          'end': note.end,
          'velocity': note.velocity,
        },
    ],
    'variants': [
      for (final variant in variants)
        {
          'id': variant.id,
          'separator': variant.separator,
          'reader': variant.reader,
          'notes': [
            for (final note in variant.notes)
              {
                'midi': note.midi,
                'name': note.name,
                'start': note.start,
                'end': note.end,
                'velocity': note.velocity,
              },
          ],
        },
    ],
  };
}

/// Piano if it has notes, otherwise the part with the most notes.
String? defaultStemId(List<StemNotes> stems) {
  final playable = stems.where((stem) => stem.playable).toList();
  if (playable.isEmpty) return null;
  for (final stem in playable) {
    if (stem.id == 'piano') return stem.id;
  }
  playable.sort((a, b) => b.notes.length.compareTo(a.notes.length));
  return playable.first.id;
}

StemNotes? stemById(List<StemNotes> stems, String? id) {
  if (id == null) return null;
  for (final stem in stems) {
    if (stem.id == id) return stem;
  }
  return null;
}
