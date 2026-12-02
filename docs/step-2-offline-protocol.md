# Step 2 — Offline result envelope and SMS transport

## What this protocol can and cannot promise

A complete election result with candidate totals, device signature, and public-key encryption cannot reliably fit in one 160-character SMS. The planned production design sends multiple independent ASCII SMS parts, each below 160 characters. A report that exceeds the strict size cap must use internet sync, a local device-to-device transfer, or a physical courier; the app must never silently omit totals or evidence to force a report into one SMS.

SMS remains a store-and-forward transport, not a trusted channel. In the planned design, the envelope body is encrypted, but the carrier/gateway can observe routing metadata, message timing, and part count. CRC detects accidental/transcription errors only; cryptographic verification is performed after reassembly.

## Current prototype wire format (not encrypted or authenticated)

The current Vanilla JavaScript and FastAPI prototype does **not** implement the CBOR, Ed25519, or HPKE design below. It uses this bounded development format, which must not carry sensitive or operational election data:

```text
R|1|report-id|election-id|polling-unit-code|observer-id|registered|accredited|valid|rejected|choice:count,...|CRC16
S|2|alert-id|observer-id|latitude-e6|longitude-e6|threat-type|severity|captured-at-ms|CRC16
```

`R` packets use logical version 1; `S` packets use version 2 so threat type and optional GPS are preserved. When GPS is not shared, the SOS coordinate pair is `-90000001|-180000001`, an out-of-range sentinel. The decoder accepts legacy version 1 SOS frames conservatively, treating `0|0` as no location. The logical CRC is CRC-16/CCITT-FALSE over the ASCII fields before the final checksum.

Each logical payload is split into 96-byte chunks and emitted as `R|<12-hex-message-id>|NN/NN|<CRC16>|<base64url-chunk>` (or `S|...`). The message ID is the first 12 lowercase hexadecimal characters of SHA-256 over the full logical payload. The per-frame CRC covers the ASCII Base64url chunk. The maximum is 12 parts; each generated frame is checked to be no longer than 160 characters. Send every part as a separate SMS. SHA-256 and CRC provide identification and error detection only—not encryption, signatures, or proof of sender identity. Public HTTP reports and SOS events remain explicitly unverified; the optional bearer token is verified by the API, and an SMS gateway credential authenticates only the gateway connection.

## Target cryptographic profile (planned, not implemented)

Use maintained, audited libraries implementing these standard algorithms; do not write cryptographic primitives:

- **Payload encoding:** deterministic CBOR per RFC 8949. Integer map keys below are used to keep the encoding compact. Map keys must be encoded in deterministic order. Reject duplicate keys, indefinite-length values, unknown critical versions, non-shortest integer encodings, and trailing bytes.
- **Observer signature:** Ed25519 over the deterministic CBOR encoding of the report map before adding key `15` (signature). The enrolled device public key verifies the signature.
- **Confidentiality:** HPKE base mode per RFC 9180 using `DHKEM(X25519, HKDF-SHA256)`, `HKDF-SHA256`, and `AES-128-GCM`, addressed to the election service's pinned public key. Set HPKE `info` to the exact ASCII bytes `VIGIL-PVT-SMS-v1`; use no application AAD. Generate a fresh HPKE encapsulation for every report envelope.
- **Key identifiers:** `device_key_id` and `server_key_id` are 8-byte opaque IDs, not user/device serial numbers. Provision keys during authenticated enrollment. Keep device signing private keys in the operating-system keystore and server private keys in a managed HSM/KMS. Key rotation and revocation require an authenticated update; offline reports signed with revoked/expired keys are quarantined for review, not silently trusted.
- **Randomness:** Generate report IDs and nonces with a cryptographically secure OS random source. Do not use wall-clock time, `Math.random()`, or GPS as a nonce.

The device signs first, then HPKE-encrypts the signed report. The service decrypts, finds the enrolled device key from its signed key identifier, verifies the signature, checks authorization and assignment, then validates the content. The service can decrypt but cannot create a valid observer signature without the observer's private key.

## Signed report payload

The decrypted plaintext is a deterministic CBOR map. Required keys are:

| Key | Type | Meaning |
|---:|---|---|
| 0 | unsigned integer | Protocol version; exactly `1` |
| 1 | 8-byte byte string | Enrolled `device_key_id` |
| 2 | 16-byte byte string | Random submission UUID |
| 3 | 16-byte byte string | Election UUID |
| 4 | UTF-8 text string | Authoritative polling-unit source code |
| 5 | unsigned integer | Revision, starting at `1` |
| 6 | 16-byte byte string | Random idempotency nonce |
| 7 | unsigned integer | Device capture time in Unix milliseconds; untrusted |
| 8 | unsigned integer or null | Monotonic elapsed milliseconds within boot session |
| 9 | 16-byte byte string or null | Random boot-session identifier |
| 10 | map or null | GPS: `{0: latitude_e7, 1: longitude_e7, 2: accuracy_cm}`; permission-based and optional |
| 11 | unsigned integer | Registered-voter snapshot |
| 12 | unsigned integer | Accredited voters |
| 13 | array | One item per contest: `{0: contest_code, 1: valid, 2: rejected, 3: choices}`; `choices` is an array of `{0: choice_code, 1: votes}` |
| 14 | array | Evidence references, each `{0: SHA-256 byte string (32 bytes), 1: media type, 2: byte length, 3: evidence kind}`; media type is bounded UTF-8 and evidence kind is `original`, `derivative`, or `document`; images themselves are not sent by SMS |
| 15 | 64-byte byte string | Ed25519 signature over the deterministic CBOR encoding of every defined field except key `15` |
| 16 | 16-byte byte string or null | Submission UUID being superseded; null for revision `1`, required for later revisions |

Coordinates use signed integer degrees multiplied by `10^7`; accuracy is a nonnegative integer in centimetres. If location permission is denied or unavailable, key `10` is null. A report's capture time is never treated as proof of when or where it was captured. A corrected report has a new submission UUID and revision and identifies the submission it supersedes; the original report is retained.

## Encrypted envelope

The HPKE output is encoded as deterministic CBOR map:

| Key | Type | Meaning |
|---:|---|---|
| 0 | unsigned integer | Envelope version; exactly `1` |
| 1 | 8-byte byte string | `server_key_id` used to select the pinned HPKE private key |
| 2 | byte string | HPKE encapsulated key (`enc`) |
| 3 | byte string | HPKE ciphertext, including the AEAD authentication tag |

Reject envelopes over **960 bytes** before SMS encoding. Send larger reports only over another authorized transport. This hard limit bounds airtime/cost and reassembly memory; it is not permission to truncate a report.

## SMS part format

The envelope bytes are split into consecutive chunks of at most **80 bytes**. Each chunk is encoded independently using unpadded Base64url (`A-Z`, `a-z`, `0-9`, `-`, `_`). Every SMS body has this exact ASCII form:

```text
V1/<message-id>/<part>/<total>/<crc16>/<chunk>
```

- `V1` is the frame-format version.
- `message-id` is the first 12 bytes of SHA-256 over the complete envelope, encoded as 24 lowercase hexadecimal characters.
- `part` is a two-digit, zero-based decimal index (`00` through `11`).
- `total` is a two-digit decimal count (`01` through `12`), identical in every part.
- `crc16` is four uppercase hexadecimal characters: CRC-16/CCITT-FALSE (`poly=0x1021`, `init=0xFFFF`, `xorout=0x0000`, `refin=false`, `refout=false`) over the ASCII bytes of `chunk`.
- `chunk` is the unpadded Base64url encoding of that part's bytes.

The maximum frame length is 146 ASCII/GSM-7 characters: 39 characters of framing plus at most 107 characters for an 80-byte chunk. Thus every part is one ordinary SMS segment, below the 160-character GSM-7 single-segment limit. Non-ASCII characters, padding `=`, malformed headers, invalid part counts, and frames longer than 146 characters are rejected. The receiver verifies CRC per part, orders by `part`, then verifies the complete-envelope message ID, HPKE authentication tag, payload schema, observer signature, and authorization.

### Reassembly and replay rules

1. Reassembly key is `(sender route, message-id)`. Treat sender route only as a rate-limit/routing hint; it is not identity proof.
2. Accept out-of-order parts and exact duplicates. A repeated part with different bytes invalidates and quarantines the whole assembly.
3. Enforce at most 12 parts and 960 assembled bytes; expire incomplete assemblies after 48 hours. Apply per-route and global rate limits before allocating storage.
4. Do not acknowledge a report as accepted until the entire envelope decrypts, the signature and schema validate, the user's role and election/polling-unit assignment are active, and server-side constraints pass.
5. Use the signed `submission_id` and `nonce` as idempotency keys. A byte-identical retry returns the prior acknowledgement and must not create another submission. A nonce reused with different signed content is rejected and audited.
6. If a validly signed report is mathematically invalid, preserve it as rejected/quarantined evidence with a reason; do not silently repair its totals.
7. Store only the minimum transport metadata needed for audit and abuse prevention. Restrict access to phone numbers, gateway logs, exact GPS, and raw evidence.

## Size and fallback behavior

At 80 bytes per part, the 960-byte envelope limit is at most 12 SMS messages per report. The real report size depends on contest/choice counts and identifiers; the client must measure the final encoded envelope before offering SMS. If it does not fit, show the measured size and explain that internet, mesh/courier transfer, or later synchronization is required. Never send partial totals as though they were complete.

SMS does not carry photographs. A media hash binds a later-uploaded or physically transferred image to the signed report, but the hash alone does not establish that the image is genuine or depicts the claimed form. Review the image independently when available.

## Interoperability and production gates

- Confirm the chosen SMS gateway preserves these ASCII characters exactly and does not append signatures, URLs, or other text. Test on each supported Nigerian network and gateway route.
- Use a maintained CBOR/HPKE/Ed25519 implementation with test vectors for both platforms. Do not ship until different supported devices produce and verify identical canonical report bytes.
- Test boundary values, malformed frames, duplicate and reordered segments, lost segments, message replay, key revocation, expired assignments, clock changes, app restarts, storage exhaustion, and gateway truncation.
- Use a published protocol version and migration policy. Never reinterpret old message bytes under a new version.
