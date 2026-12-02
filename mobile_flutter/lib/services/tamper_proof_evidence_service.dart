import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:camera/camera.dart';
import 'package:crypto/crypto.dart';
import 'package:geolocator/geolocator.dart';
import 'package:path/path.dart' as path;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';

class EvidenceSeal {
  const EvidenceSeal({
    required this.id,
    required this.photoPath,
    required this.photoSha256,
    required this.recordSha256,
    required this.capturedAtUtc,
    required this.sessionElapsedMilliseconds,
    required this.latitude,
    required this.longitude,
    required this.locationAccuracyMeters,
    required this.locationStatus,
    required this.record,
    required this.uploadStatus,
  });

  final String id;
  final String photoPath;
  final String photoSha256;
  final String recordSha256;
  final String capturedAtUtc;
  final int sessionElapsedMilliseconds;
  final double? latitude;
  final double? longitude;
  final double? locationAccuracyMeters;
  final String locationStatus;
  final Map<String, Object?> record;
  final String uploadStatus;

  Map<String, Object?> toMap() => {
        'id': id,
        'photoPath': photoPath,
        'photoSha256': photoSha256,
        'recordSha256': recordSha256,
        'capturedAtUtc': capturedAtUtc,
        'sessionElapsedMilliseconds': sessionElapsedMilliseconds,
        'latitude': latitude,
        'longitude': longitude,
        'locationAccuracyMeters': locationAccuracyMeters,
        'locationStatus': locationStatus,
        'record': record,
        'uploadStatus': uploadStatus,
      };
}

class TamperProofEvidenceService {
  TamperProofEvidenceService() {
    _sessionClock.start();
  }

  static const int _databaseVersion = 1;
  static const String _databaseName = 'vigil_evidence.db';
  final Stopwatch _sessionClock = Stopwatch();
  Database? _database;

  Future<void> initialize() async {
    if (_database != null) return;
    final directory = await getApplicationDocumentsDirectory();
    final databasePath = path.join(directory.path, _databaseName);
    _database = await openDatabase(
      databasePath,
      version: _databaseVersion,
      onCreate: (database, version) async {
        await database.execute('''
          CREATE TABLE evidence_seals (
            id TEXT PRIMARY KEY,
            photo_path TEXT NOT NULL,
            photo_sha256 TEXT NOT NULL,
            record_sha256 TEXT NOT NULL,
            captured_at_utc TEXT NOT NULL,
            session_elapsed_ms INTEGER NOT NULL,
            latitude REAL,
            longitude REAL,
            location_accuracy_m REAL,
            location_status TEXT NOT NULL,
            record_json TEXT NOT NULL,
            upload_status TEXT NOT NULL DEFAULT 'pending'
          )
        ''');
        await database.execute(
          'CREATE INDEX evidence_pending_idx ON evidence_seals(upload_status, captured_at_utc)',
        );
      },
    );
  }

  Future<EvidenceSeal> captureAndSeal({
    required CameraController camera,
    required Map<String, Object?> resultRecord,
    bool includeLocation = true,
  }) async {
    await initialize();
    if (!camera.value.isInitialized) {
      throw StateError('The camera must be initialized before capturing evidence.');
    }

    final id = _newId();
    final location = includeLocation
        ? await _captureLocation()
        : const _LocationCapture(status: 'not_shared');

    final photo = await camera.takePicture();
    final capturedAt = DateTime.now().toUtc();
    final sessionElapsedMilliseconds = _sessionClock.elapsedMilliseconds;
    final appDirectory = await getApplicationDocumentsDirectory();
    final evidenceDirectory = Directory(path.join(appDirectory.path, 'vigil_evidence'));
    await evidenceDirectory.create(recursive: true);
    final photoPath = path.join(evidenceDirectory.path, '$id.jpg');
    final savedPhoto = await File(photo.path).copy(photoPath);
    final photoSha256 = await _hashFile(savedPhoto);

    final sealedRecord = <String, Object?>{
      'schema_version': 1,
      'submission_id': id,
      'captured_at_utc': capturedAt.toIso8601String(),
      'session_elapsed_milliseconds': sessionElapsedMilliseconds,
      'photo_sha256': photoSha256,
      'location': location.latitude == null
          ? null
          : {
              'latitude': location.latitude,
              'longitude': location.longitude,
              'accuracy_meters': location.accuracyMeters,
            },
      'location_status': location.status,
      'result': resultRecord,
    };
    final canonicalJson = jsonEncode(_canonicalize(sealedRecord));
    final recordSha256 = sha256.convert(utf8.encode(canonicalJson)).toString();

    final seal = EvidenceSeal(
      id: id,
      photoPath: savedPhoto.path,
      photoSha256: photoSha256,
      recordSha256: recordSha256,
      capturedAtUtc: capturedAt.toIso8601String(),
      sessionElapsedMilliseconds: sessionElapsedMilliseconds,
      latitude: location.latitude,
      longitude: location.longitude,
      locationAccuracyMeters: location.accuracyMeters,
      locationStatus: location.status,
      record: sealedRecord,
      uploadStatus: 'pending',
    );

    await _database!.insert('evidence_seals', {
      'id': seal.id,
      'photo_path': seal.photoPath,
      'photo_sha256': seal.photoSha256,
      'record_sha256': seal.recordSha256,
      'captured_at_utc': seal.capturedAtUtc,
      'session_elapsed_ms': seal.sessionElapsedMilliseconds,
      'latitude': seal.latitude,
      'longitude': seal.longitude,
      'location_accuracy_m': seal.locationAccuracyMeters,
      'location_status': seal.locationStatus,
      'record_json': canonicalJson,
      'upload_status': seal.uploadStatus,
    });
    return seal;
  }

  Future<List<EvidenceSeal>> pendingSeals() async {
    await initialize();
    final rows = await _database!.query(
      'evidence_seals',
      where: "upload_status = 'pending'",
      orderBy: 'captured_at_utc ASC',
    );
    return rows.map(_fromRow).toList(growable: false);
  }

  Future<void> recordUploadReceipt({
    required String evidenceId,
    required String receiptId,
  }) async {
    await initialize();
    if (receiptId.trim().isEmpty || receiptId.length > 200) {
      throw ArgumentError.value(receiptId, 'receiptId', 'Must contain 1–200 characters.');
    }
    final changed = await _database!.update(
      'evidence_seals',
      {'upload_status': 'submitted:$receiptId'},
      where: 'id = ?',
      whereArgs: [evidenceId],
    );
    if (changed != 1) {
      throw StateError('No local evidence record found for $evidenceId.');
    }
  }

  Future<void> close() async {
    final database = _database;
    _database = null;
    await database?.close();
  }

  Future<_LocationCapture> _captureLocation() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      return const _LocationCapture(status: 'location_services_disabled');
    }
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied) {
      return const _LocationCapture(status: 'permission_denied');
    }
    if (permission == LocationPermission.deniedForever) {
      return const _LocationCapture(status: 'permission_denied_forever');
    }
    late final Position position;
    try {
      position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 15),
        ),
      );
    } on TimeoutException {
      return const _LocationCapture(status: 'location_timeout');
    }
    return _LocationCapture(
      latitude: position.latitude,
      longitude: position.longitude,
      accuracyMeters: position.accuracy,
      status: 'captured',
    );
  }

  Future<String> _hashFile(File file) async {
    final digest = await sha256.bind(file.openRead()).first;
    return digest.toString();
  }

  EvidenceSeal _fromRow(Map<String, Object?> row) {
    return EvidenceSeal(
      id: row['id']! as String,
      photoPath: row['photo_path']! as String,
      photoSha256: row['photo_sha256']! as String,
      recordSha256: row['record_sha256']! as String,
      capturedAtUtc: row['captured_at_utc']! as String,
      sessionElapsedMilliseconds: row['session_elapsed_ms']! as int,
      latitude: (row['latitude'] as num?)?.toDouble(),
      longitude: (row['longitude'] as num?)?.toDouble(),
      locationAccuracyMeters: (row['location_accuracy_m'] as num?)?.toDouble(),
      locationStatus: row['location_status']! as String,
      record: jsonDecode(row['record_json']! as String) as Map<String, Object?>,
      uploadStatus: row['upload_status']! as String,
    );
  }

  String _newId() {
    final random = Random.secure();
    final bytes = List<int>.generate(16, (_) => random.nextInt(256));
    return bytes.map((byte) => byte.toRadixString(16).padLeft(2, '0')).join();
  }

  Object? _canonicalize(Object? value) {
    if (value is Map) {
      final entries = value.entries.toList()
        ..sort((left, right) => left.key.toString().compareTo(right.key.toString()));
      final canonical = <String, Object?>{};
      for (final entry in entries) {
        final key = entry.key.toString();
        if (canonical.containsKey(key)) {
          throw ArgumentError('Evidence record contains duplicate canonical map keys.');
        }
        canonical[key] = _canonicalize(entry.value);
      }
      return canonical;
    }
    if (value is List) {
      return value.map(_canonicalize).toList(growable: false);
    }
    if (value is DateTime) return value.toUtc().toIso8601String();
    if (value is double && !value.isFinite) {
      throw ArgumentError('Evidence record cannot contain a non-finite number.');
    }
    if (value == null || value is String || value is num || value is bool) {
      return value;
    }
    throw ArgumentError('Unsupported evidence record value: ${value.runtimeType}');
  }
}

class _LocationCapture {
  const _LocationCapture({
    this.latitude,
    this.longitude,
    this.accuracyMeters,
    required this.status,
  });

  final double? latitude;
  final double? longitude;
  final double? accuracyMeters;
  final String status;
}
