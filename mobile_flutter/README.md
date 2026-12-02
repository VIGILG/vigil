# Flutter evidence service integration

This folder preserves the native-mobile evidence capture module for a later Flutter Android app. It is not imported by the browser PWA and does not change the election web app.

## What the service does

`lib/services/tamper_proof_evidence_service.dart` captures one still image from an initialized `CameraController`, stores the image in the app documents directory, calculates a streaming SHA-256 digest for the image, captures optional GPS through the device location provider, and saves the canonical result record, evidence metadata, and hashes in a local SQLite database. It records a session-relative monotonic elapsed time (not a device-wide clock). A GPS timeout is recorded explicitly and does not prevent photo capture. `pendingSeals()` returns locally stored records for a later sync layer; `recordUploadReceipt()` records that a server receipt was received.

GPS can work without mobile data when the device can acquire a satellite fix, but availability and accuracy depend on hardware, permissions, and environment. If the user declines location or location services are unavailable, the service records that status and does not invent coordinates.

## Add to a Flutter Android project

1. Copy `lib/services/tamper_proof_evidence_service.dart` into the app's `lib/services/` directory.
2. Add compatible maintained package versions to the app's `pubspec.yaml` and run `flutter pub get`:

   ```yaml
   dependencies:
     camera: ^0.11.0+2
     crypto: ^3.0.6
     geolocator: ^13.0.2
     path: ^1.9.1
     path_provider: ^2.1.5
     sqflite: ^2.4.1
   ```

3. Add Android permissions in `android/app/src/main/AndroidManifest.xml`, before the `<application>` element:

   ```xml
   <uses-permission android:name="android.permission.CAMERA" />
   <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
   <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
   ```

4. Discover a camera, create and initialize its `CameraController`, then pass it and the result form values to `captureAndSeal`:

   ```dart
   final evidenceService = TamperProofEvidenceService();
   await evidenceService.initialize();
   final seal = await evidenceService.captureAndSeal(
     camera: cameraController,
     resultRecord: {
       'polling_unit_code': pollingUnitCode,
       'accredited_voters': accreditedVoters,
       'valid_votes': validVotes,
       'rejected_votes': rejectedVotes,
       'party_totals': partyTotals,
     },
     includeLocation: locationConsent,
   );
   ```

5. Keep the controller lifecycle in the UI (`dispose()` it when the screen closes), close the evidence service when the app/service owner is disposed, and sync `pendingSeals()` only through the future authenticated API module. A receipt records transport acknowledgement only; it is not proof that the report was verified.

## Security limits

The SHA-256 values identify the bytes and canonical record observed by this client; they are not a digital signature, encryption, or proof of who captured the image, when, or where. A local attacker who can rewrite the image and database can replace both data and hashes. Do not describe this as tamper-proof. Production integrity needs device-held signing keys, trusted enrollment, server-side signature verification, secure key lifecycle, independent review, and privacy/security testing. Exact GPS and result photos are sensitive: request consent, minimize retention, and avoid logging them.
