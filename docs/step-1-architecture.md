# Step 1 — Architecture and database design

This is a nonpartisan election-observation and parallel-tabulation design. It records reports and evidence for independent analysis; it does not replace INEC, certify official results, or establish that a report is true merely because it is signed or matches another report.

## Important limits and operating assumptions

- No software can guarantee that news or election reports are “fake-news free,” tamper-proof, or correct in an absolute sense. This design makes changes detectable, records provenance, and exposes disagreements for human review.
- A digital signature proves that a key signed particular bytes. It does not prove that the photo depicts the claimed polling unit, that the device clock/GPS is honest, or that the signer is an authorized observer. Use independent evidence, documented review, and explicit uncertainty.
- Use a random app-generated device identifier and a key stored in the platform keystore. Do not collect hardware serial numbers or IMEIs. They are sensitive, restricted on modern phones, and unnecessary for device binding.
- GPS must be permission-based and its reported accuracy recorded; never silently collect location. A monotonic elapsed-time reading is useful only within a boot session. Keep the device-reported capture time as untrusted metadata and record server receipt time separately.
- Obtain legal review and required permissions before deployment in Nigeria or another jurisdiction. Minimize personal data, define retention and access rules, and do not publish observer phone numbers, precise observer locations, or unredacted evidence.
- The Nigerian geographic hierarchy is data, not a hard-coded assumption. Import a dated, licensed authoritative dataset and validate its codes/counts with INEC before an election. The database preserves the import's provenance.

## Architecture

```mermaid
flowchart TD
    subgraph Field["Field device (Android-first; offline capable)"]
        UI["Observer app / accessible web UI"]
        DB["Encrypted local SQLite\ngeography + drafts + evidence metadata"]
        CAP["Capture and validation\nmanual entry + optional offline OCR"]
        KEYS["Platform keystore\nper-device signing key"]
        OUT["Durable outbox\nretry + idempotency"]
        UI --> CAP
        CAP --> DB
        CAP --> KEYS
        DB --> OUT
    end

    subgraph Transport["Store-and-forward transports"]
        NET["HTTPS delta sync\nwhen a connection is available"]
        SMS["SMS relay\ncompact signed envelope; protocol defined in Step 2"]
        MESH["Bluetooth / Wi-Fi Direct courier\nsigned envelope; protocol defined in Step 2"]
    end

    subgraph Service["Central service (when deployed and legally approved)"]
        API["Authenticated ingestion API"]
        QUEUE["Idempotent ingestion queue"]
        PG["PostgreSQL\nnormalized reports + audit"]
        OBJ["Evidence object store\nencrypted, hash-addressed, access controlled"]
        REVIEW["Independent review / consensus\nnever hash-match alone"]
        COLLATE["Collation comparison\nward / LGA announced figures"]
        DASH["Public dashboard\naggregated, redacted, caveated"]
        API --> QUEUE --> PG
        API --> OBJ
        PG --> REVIEW --> COLLATE --> DASH
    end

    OUT --> NET --> API
    OUT --> SMS --> API
    OUT --> MESH --> NET
    API -->|"signed acknowledgement / delta"| OUT
```

### Trust boundaries and controls

1. **Capture:** Validate numeric bounds locally, retain manual input and OCR suggestion separately, and require the observer to resolve any disagreement. Preserve the original image hash; any crop or redaction is a new derivative with its own hash and parent reference.
2. **Offline custody:** Persist a report before showing success. Sign a canonical report digest with the enrolled device key. Queue retries are idempotent; a retry must not create another submission.
3. **Transport:** Treat every channel as untrusted and potentially delayed, duplicated, reordered, or observed. Verify signatures and envelope integrity on receipt. SMS and mesh transport details, limits, and error detection are a separate Step 2.
4. **Ingestion:** Authenticate the user/device, authorize their election assignment, enforce schema/range rules, and retain server receipt time. Never overwrite a submission; a correction is a new linked revision.
5. **Review:** Keep individual reports distinct. A review records who compared which submissions and what evidence supported the decision. “Verified” is a review outcome under a stated policy, not a cryptographic fact or official result.
6. **Publication:** Publish aggregate, redacted results with source counts, coverage, review status, timestamps, and uncertainty. Separate observed reports from official declarations and visibly disclose discrepancies.

## Relational schema

The SQL files are complete initial schemas for the central PostgreSQL service and field-device SQLite database:

- [PostgreSQL schema](../database/postgres.sql)
- [SQLite schema](../database/sqlite.sql)

The schemas cover:

| Area | Tables | Purpose |
|---|---|---|
| Geography | `geography_imports`, `states`, `lgas`, `wards`, `polling_units` | Hierarchy keyed by imported source codes, with provenance and registered-voter snapshot |
| Election definition | `elections`, `contests`, `choices` | Contest and candidate/option definitions, versioned per election |
| Identity and access | `app_users`, `roles`, `user_roles`, `devices`, `election_assignments`, `auth_challenges` | Minimal user identity, role grants, enrolled public keys, assignments, and expiring OTP challenge digests |
| Field reports | `submissions`, `submission_contest_totals`, `tally_lines`, `evidence_files` | Immutable report revisions, per-contest metrics, choice totals, and content hashes |
| Review and collation | `review_cases`, `review_members`, `collation_observations`, `collation_tally_lines` | Human review evidence and separately recorded ward/LGA announced figures |
| Audit and delivery | `audit_events`, `transport_envelopes`, `sync_outbox` | Per-device tamper-evident audit chain, transport-neutral envelopes, and durable offline retries |

### Key data rules

- Identifiers and codes are imported from an authoritative source; the application must not invent missing polling units or assume fixed national totals.
- `submissions` are append-only. `revision` and `supersedes_submission_id` model corrections without erasing the original.
- The database enforces nonnegative counts and the local form-level rule `valid_votes + rejected_votes <= accredited_voters`, plus `accredited_voters <= registered_voters_snapshot`. Each contest total stores an accredited-voter value constrained to match the parent submission. The service must additionally check every value against the authoritative polling-unit register and compare the sum of tally lines to the reported valid-vote total.
- Row-level/cross-row rules are also checked in the API because ordinary SQL `CHECK` constraints cannot safely aggregate child rows.
- A review case can include reports from multiple independent assigned observers. Matching hashes or numbers are a signal for review, not sufficient evidence by themselves.
- Evidence is stored outside the relational database in encrypted storage; the database stores its content hash, metadata, and controlled object key. Do not store public object URLs.
- Audit chains are per device and signed. Central systems should restrict audit-table writes to a dedicated ingestion role, periodically anchor signed chain heads in independently controlled storage, and monitor gaps. Database permissions and backups are part of the trust model.
- SQLite is not a secure vault by itself. Protect the device with OS encryption, app-level access controls, keystore-backed keys, and a documented lost-device/revocation process.

### Deliberately deferred to Step 2

Exact JSON/binary canonicalization, signing input, compression, SMS length budget, checksum, fragmentation/reassembly, replay protection, and mesh handoff format are protocol decisions. They must be specified and tested together rather than guessed inside the database design.
