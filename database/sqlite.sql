-- Initial offline-first SQLite schema for a field device.
-- Enable foreign keys on EVERY connection. IDs are application-generated UUID strings.

PRAGMA foreign_keys = ON;

CREATE TABLE geography_imports (
    id TEXT PRIMARY KEY,
    source_name TEXT NOT NULL,
    source_uri TEXT,
    source_version TEXT,
    imported_at TEXT NOT NULL,
    content_sha256 BLOB NOT NULL CHECK (length(content_sha256) = 32),
    licence_note TEXT
);

CREATE TABLE states (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    source_import_id TEXT REFERENCES geography_imports(id),
    CHECK (length(code) > 0)
);

CREATE TABLE lgas (
    code TEXT PRIMARY KEY,
    state_code TEXT NOT NULL REFERENCES states(code),
    name TEXT NOT NULL,
    source_import_id TEXT REFERENCES geography_imports(id),
    UNIQUE (state_code, code)
);

CREATE TABLE wards (
    code TEXT PRIMARY KEY,
    lga_code TEXT NOT NULL REFERENCES lgas(code),
    name TEXT NOT NULL,
    source_import_id TEXT REFERENCES geography_imports(id),
    UNIQUE (lga_code, code)
);

CREATE TABLE polling_units (
    code TEXT PRIMARY KEY,
    ward_code TEXT NOT NULL REFERENCES wards(code),
    name TEXT NOT NULL,
    registered_voters INTEGER CHECK (registered_voters IS NULL OR registered_voters >= 0),
    source_import_id TEXT REFERENCES geography_imports(id),
    UNIQUE (ward_code, code)
);

CREATE TABLE elections (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    jurisdiction TEXT NOT NULL,
    election_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'open', 'closed', 'archived')),
    source_uri TEXT,
    created_at TEXT NOT NULL,
    CHECK (length(jurisdiction) > 0)
);

CREATE TABLE contests (
    id TEXT PRIMARY KEY,
    election_id TEXT NOT NULL REFERENCES elections(id),
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    UNIQUE (election_id, code),
    UNIQUE (election_id, id)
);

CREATE TABLE choices (
    id TEXT PRIMARY KEY,
    contest_id TEXT NOT NULL REFERENCES contests(id),
    code TEXT NOT NULL,
    display_name TEXT NOT NULL,
    party_code TEXT,
    UNIQUE (contest_id, code),
    UNIQUE (contest_id, id)
);

CREATE TABLE app_users (
    id TEXT PRIMARY KEY,
    phone_e164_encrypted BLOB,
    phone_lookup_hash BLOB UNIQUE,
    display_name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
    created_at TEXT NOT NULL,
    CHECK (phone_lookup_hash IS NULL OR length(phone_lookup_hash) = 32)
);

CREATE TABLE roles (
    code TEXT PRIMARY KEY,
    description TEXT NOT NULL
);

CREATE TABLE user_roles (
    user_id TEXT NOT NULL REFERENCES app_users(id),
    role_code TEXT NOT NULL REFERENCES roles(code),
    granted_at TEXT NOT NULL,
    granted_by TEXT REFERENCES app_users(id),
    revoked_at TEXT,
    PRIMARY KEY (user_id, role_code),
    CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);

CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES app_users(id),
    public_key BLOB NOT NULL,
    key_algorithm TEXT NOT NULL,
    enrolled_at TEXT NOT NULL,
    revoked_at TEXT,
    last_seen_at TEXT,
    CHECK (length(public_key) > 0),
    CHECK (revoked_at IS NULL OR revoked_at >= enrolled_at)
);

CREATE TABLE election_assignments (
    id TEXT PRIMARY KEY,
    election_id TEXT NOT NULL REFERENCES elections(id),
    polling_unit_code TEXT NOT NULL REFERENCES polling_units(code),
    user_id TEXT NOT NULL REFERENCES app_users(id),
    assigned_by TEXT REFERENCES app_users(id),
    assigned_at TEXT NOT NULL,
    revoked_at TEXT,
    UNIQUE (election_id, polling_unit_code, user_id),
    CHECK (revoked_at IS NULL OR revoked_at >= assigned_at)
);

CREATE TABLE auth_challenges (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES app_users(id),
    device_id TEXT REFERENCES devices(id),
    challenge_digest BLOB NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    CHECK (length(challenge_digest) = 32),
    CHECK (expires_at > created_at),
    CHECK (consumed_at IS NULL OR consumed_at >= created_at)
);

CREATE TABLE submissions (
    id TEXT PRIMARY KEY,
    election_id TEXT NOT NULL REFERENCES elections(id),
    polling_unit_code TEXT NOT NULL REFERENCES polling_units(code),
    reporter_id TEXT NOT NULL REFERENCES app_users(id),
    device_id TEXT NOT NULL REFERENCES devices(id),
    revision INTEGER NOT NULL CHECK (revision >= 1),
    supersedes_submission_id TEXT REFERENCES submissions(id),
    client_nonce TEXT NOT NULL UNIQUE,
    captured_at_device TEXT,
    device_elapsed_ms INTEGER CHECK (device_elapsed_ms IS NULL OR device_elapsed_ms >= 0),
    boot_session_id TEXT,
    gps_latitude REAL CHECK (gps_latitude BETWEEN -90 AND 90),
    gps_longitude REAL CHECK (gps_longitude BETWEEN -180 AND 180),
    gps_accuracy_m REAL CHECK (gps_accuracy_m IS NULL OR gps_accuracy_m >= 0),
    registered_voters_snapshot INTEGER NOT NULL CHECK (registered_voters_snapshot >= 0),
    accredited_voters INTEGER NOT NULL CHECK (accredited_voters >= 0),
    captured_payload_sha256 BLOB NOT NULL CHECK (length(captured_payload_sha256) = 32),
    device_signature BLOB NOT NULL,
    server_received_at TEXT NOT NULL,
    UNIQUE (election_id, polling_unit_code, reporter_id, revision),
    UNIQUE (election_id, polling_unit_code, id),
    UNIQUE (id, accredited_voters),
    CHECK (accredited_voters <= registered_voters_snapshot),
    CHECK (revision = 1 OR supersedes_submission_id IS NOT NULL),
    CHECK ((gps_latitude IS NULL) = (gps_longitude IS NULL)),
    FOREIGN KEY (election_id, polling_unit_code, supersedes_submission_id)
        REFERENCES submissions(election_id, polling_unit_code, id)
);

CREATE TABLE submission_contest_totals (
    submission_id TEXT NOT NULL REFERENCES submissions(id),
    contest_id TEXT NOT NULL REFERENCES contests(id),
    accredited_voters INTEGER NOT NULL CHECK (accredited_voters >= 0),
    valid_votes INTEGER NOT NULL CHECK (valid_votes >= 0),
    rejected_votes INTEGER NOT NULL CHECK (rejected_votes >= 0),
    PRIMARY KEY (submission_id, contest_id),
    CHECK (valid_votes + rejected_votes <= accredited_voters),
    FOREIGN KEY (submission_id, accredited_voters)
        REFERENCES submissions(id, accredited_voters)
);

CREATE TABLE tally_lines (
    submission_id TEXT NOT NULL,
    contest_id TEXT NOT NULL,
    choice_id TEXT NOT NULL,
    votes INTEGER NOT NULL CHECK (votes >= 0),
    PRIMARY KEY (submission_id, contest_id, choice_id),
    FOREIGN KEY (submission_id, contest_id)
        REFERENCES submission_contest_totals(submission_id, contest_id),
    FOREIGN KEY (contest_id, choice_id)
        REFERENCES choices(contest_id, id)
);

CREATE TABLE evidence_files (
    id TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL REFERENCES submissions(id),
    parent_evidence_id TEXT REFERENCES evidence_files(id),
    object_key TEXT NOT NULL UNIQUE,
    media_type TEXT NOT NULL,
    byte_length INTEGER NOT NULL CHECK (byte_length >= 0),
    content_sha256 BLOB NOT NULL CHECK (length(content_sha256) = 32),
    evidence_kind TEXT NOT NULL CHECK (evidence_kind IN ('original', 'derivative', 'document')),
    captured_at_device TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE review_cases (
    id TEXT PRIMARY KEY,
    election_id TEXT NOT NULL REFERENCES elections(id),
    polling_unit_code TEXT NOT NULL REFERENCES polling_units(code),
    status TEXT NOT NULL CHECK (status IN ('pending', 'under_review', 'verified', 'disputed', 'rejected')),
    policy_version TEXT NOT NULL,
    opened_at TEXT NOT NULL,
    closed_at TEXT,
    outcome_note TEXT,
    UNIQUE (election_id, polling_unit_code, id),
    CHECK (closed_at IS NULL OR closed_at >= opened_at)
);

CREATE TABLE review_members (
    review_case_id TEXT NOT NULL REFERENCES review_cases(id),
    submission_id TEXT NOT NULL REFERENCES submissions(id),
    reviewer_id TEXT NOT NULL REFERENCES app_users(id),
    verdict TEXT NOT NULL CHECK (verdict IN ('supports', 'disagrees', 'needs_evidence')),
    rationale TEXT NOT NULL,
    reviewed_at TEXT NOT NULL,
    PRIMARY KEY (review_case_id, submission_id, reviewer_id)
);

CREATE TABLE collation_observations (
    id TEXT PRIMARY KEY,
    election_id TEXT NOT NULL REFERENCES elections(id),
    ward_code TEXT REFERENCES wards(code),
    lga_code TEXT REFERENCES lgas(code),
    observer_id TEXT NOT NULL REFERENCES app_users(id),
    device_id TEXT NOT NULL REFERENCES devices(id),
    source_form TEXT NOT NULL,
    captured_at_device TEXT,
    server_received_at TEXT NOT NULL,
    payload_sha256 BLOB NOT NULL CHECK (length(payload_sha256) = 32),
    device_signature BLOB NOT NULL,
    CHECK ((ward_code IS NULL) <> (lga_code IS NULL))
);

CREATE TABLE collation_tally_lines (
    observation_id TEXT NOT NULL REFERENCES collation_observations(id),
    contest_id TEXT NOT NULL REFERENCES contests(id),
    choice_id TEXT NOT NULL REFERENCES choices(id),
    votes INTEGER NOT NULL CHECK (votes >= 0),
    PRIMARY KEY (observation_id, contest_id, choice_id),
    FOREIGN KEY (contest_id, choice_id) REFERENCES choices(contest_id, id)
);

CREATE TABLE audit_events (
    id TEXT PRIMARY KEY,
    device_id TEXT REFERENCES devices(id),
    actor_id TEXT REFERENCES app_users(id),
    sequence_no INTEGER NOT NULL CHECK (sequence_no >= 1),
    occurred_at_device TEXT,
    received_at_server TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    previous_event_hash BLOB,
    event_hash BLOB NOT NULL CHECK (length(event_hash) = 32),
    device_signature BLOB,
    UNIQUE (device_id, sequence_no),
    CHECK (previous_event_hash IS NULL OR length(previous_event_hash) = 32)
);

CREATE TABLE transport_envelopes (
    id TEXT PRIMARY KEY,
    device_id TEXT REFERENCES devices(id),
    direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    channel TEXT NOT NULL CHECK (channel IN ('internet', 'sms', 'mesh')),
    idempotency_key TEXT NOT NULL UNIQUE,
    payload BLOB NOT NULL,
    payload_sha256 BLOB NOT NULL CHECK (length(payload_sha256) = 32),
    state TEXT NOT NULL CHECK (state IN ('queued', 'sent', 'received', 'accepted', 'rejected', 'failed')),
    created_at TEXT NOT NULL,
    last_attempt_at TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    error_code TEXT
);

CREATE TABLE sync_outbox (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL REFERENCES devices(id),
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    acknowledged_at TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    UNIQUE (device_id, entity_type, entity_id)
);

CREATE INDEX submissions_unit_time_idx
    ON submissions (election_id, polling_unit_code, server_received_at);
CREATE INDEX submissions_reporter_idx
    ON submissions (reporter_id, server_received_at);
CREATE INDEX evidence_submission_idx ON evidence_files (submission_id);
CREATE INDEX review_cases_status_idx ON review_cases (election_id, status);
CREATE INDEX collation_observations_election_idx
    ON collation_observations (election_id, server_received_at);
CREATE INDEX audit_events_device_sequence_idx ON audit_events (device_id, sequence_no);
CREATE INDEX sync_outbox_pending_idx ON sync_outbox (device_id, created_at)
    WHERE acknowledged_at IS NULL;

INSERT INTO roles (code, description) VALUES
    ('observer', 'May submit assigned polling-unit observations'),
    ('reviewer', 'May review reports within assigned scope'),
    ('collation_observer', 'May submit assigned collation observations'),
    ('administrator', 'May administer the deployment under dual-control procedures');
