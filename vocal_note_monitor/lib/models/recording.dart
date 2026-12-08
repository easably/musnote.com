import 'stem_notes.dart';

enum RecordingSource { mic, file }

enum RecordingStatus { raw, reading, ready }

class Recording {
  const Recording({
    required this.id,
    required this.name,
    required this.source,
    required this.duration,
    required this.createdAt,
    required this.status,
    required this.fileName,
    this.stems = const [],
    this.selectedStemId,
    this.error,
    this.passesDone,
    this.passesTotal,
    this.variantsDone,
    this.variantsTotal,
    this.selectedVariantId,
  });

  final String id;
  final String name;
  final RecordingSource source;
  final Duration duration;
  final DateTime createdAt;
  final RecordingStatus status;
  final String fileName;
  final List<StemNotes> stems;
  final String? selectedStemId;
  final String? error;
  final int? passesDone;
  final int? passesTotal;
  final int? variantsDone;
  final int? variantsTotal;
  final String? selectedVariantId;

  StemNotes? get selected {
    final current = stemById(stems, selectedStemId);
    final stem = current != null && current.playable ? current : stemById(stems, defaultStemId(stems));
    return stem?.withVariant(selectedVariantId);
  }

  bool get hasPlayableNotes => stems.any((stem) => stem.playable);

  Recording copyWith({
    String? name,
    RecordingStatus? status,
    Duration? duration,
    List<StemNotes>? stems,
    String? selectedStemId,
    String? error,
    bool clearError = false,
    int? passesDone,
    int? passesTotal,
    int? variantsDone,
    int? variantsTotal,
    String? selectedVariantId,
    bool clearPasses = false,
    bool clearVariant = false,
  }) {
    return Recording(
      id: id,
      name: name ?? this.name,
      source: source,
      duration: duration ?? this.duration,
      createdAt: createdAt,
      status: status ?? this.status,
      fileName: fileName,
      stems: stems ?? this.stems,
      selectedStemId: selectedStemId ?? this.selectedStemId,
      error: clearError ? null : (error ?? this.error),
      passesDone: clearPasses ? null : (passesDone ?? this.passesDone),
      passesTotal: clearPasses ? null : (passesTotal ?? this.passesTotal),
      variantsDone: clearPasses ? null : (variantsDone ?? this.variantsDone),
      variantsTotal: clearPasses ? null : (variantsTotal ?? this.variantsTotal),
      selectedVariantId: clearVariant ? null : (selectedVariantId ?? this.selectedVariantId),
    );
  }

  factory Recording.fromJson(Map<String, dynamic> json) {
    final rawStems = json['stems'];
    final stems = <StemNotes>[];
    if (rawStems is List) {
      for (final item in rawStems) {
        if (item is Map<String, dynamic>) {
          stems.add(StemNotes.fromJson(item));
        } else if (item is Map) {
          stems.add(StemNotes.fromJson(Map<String, dynamic>.from(item)));
        }
      }
    }
    return Recording(
      id: json['id'] as String,
      name: json['name'] as String? ?? 'audio',
      source: _sourceFromJson(json['source'] as String?),
      duration: Duration(milliseconds: (json['duration_ms'] as num?)?.round() ?? 0),
      createdAt: DateTime.parse(json['created_at'] as String),
      status: RecordingStatus.values.byName(json['status'] as String? ?? 'raw'),
      fileName: json['file_name'] as String? ?? 'audio.m4a',
      stems: stems,
      selectedStemId: json['selected_stem_id'] as String?,
      error: json['error'] as String?,
      passesDone: (json['passes_done'] as num?)?.round(),
      passesTotal: (json['passes_total'] as num?)?.round(),
      variantsDone: (json['variants_done'] as num?)?.round(),
      variantsTotal: (json['variants_total'] as num?)?.round(),
      selectedVariantId: json['selected_variant_id'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'source': source.name,
    'duration_ms': duration.inMilliseconds,
    'created_at': createdAt.toIso8601String(),
    'status': status.name,
    'file_name': fileName,
    'stems': [for (final stem in stems) stem.toJson()],
    'selected_stem_id': selectedStemId,
    'error': error,
    'passes_done': passesDone,
    'passes_total': passesTotal,
    'variants_done': variantsDone,
    'variants_total': variantsTotal,
    'selected_variant_id': selectedVariantId,
  };
}

/// Old saves stored "library" for the media library. Those open as a file.
RecordingSource _sourceFromJson(String? raw) {
  return switch (raw) {
    'mic' => RecordingSource.mic,
    _ => RecordingSource.file,
  };
}

String formatDuration(Duration duration) {
  final total = duration.inSeconds;
  final minutes = total ~/ 60;
  final seconds = total % 60;
  return '$minutes:${seconds.toString().padLeft(2, '0')}';
}

String formatRecordingDate(DateTime time) {
  final local = time.toLocal();
  String two(int value) => value.toString().padLeft(2, '0');
  return '${two(local.day)}.${two(local.month)}.${local.year}';
}

