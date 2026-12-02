-- Initial PostgreSQL schema for the election-observation/PVT service.
-- Supply UUIDs in the application. Apply migrations with a restricted database role.

CREATE TABLE geography_imports (
    id uuid PRIMARY KEY,
    source_name text NOT NULL,
    source_uri text,
    source_version text,
    imported_at timestamptz NOT NULL,
    content_sha256 bytea NOT NULL CHECK (octet_length(content_sha256) = 32),
    licence_note text
);

CREATE TABLE states (
    code text PRIMARY KEY,
    name text NOT NULL,
    source_import_id uuid REFERENCES geography_imports(id),
    CHECK (length(code) > 0)
);

CREATE TABLE lgas (
    code text PRIMARY KEY,
    state_code text NOT NULL REFERENCES states(code),
    name text NOT NULL,
    source_import_id uuid REFERENCES geography_imports(id),
    UNIQUE (state_code, code)
);

CREATE TABLE wards (
    code text PRIMARY KEY,
    lga_code text NOT NULL REFERENCES lgas(code),
    name text NOT NULL,
    source_import_id uuid REFERENCES geography_imports(id),
    UNIQUE (lga_code, code)
);

CREATE TABLE polling_units (
    code text PRIMARY KEY,
    ward_code text NOT NULL REFERENCES wards(code),
    name text NOT NULL,
    registered_voters integer CHECK (registered_voters IS NULL OR registered_voters >= 0),
    source_import_id uuid REFERENCES geography_imports(id),
    UNIQUE (ward_code, code)
);

CREATE TABLE elections (
    id uuid PRIMARY KEY,
    name text NOT NULL,
    jurisdiction text NOT NULL,
    election_date date NOT NULL,
    status text NOT NULL CHECK (status IN ('draft', 'open', 'closed', 'archived')),
    source_uri text,
    created_at timestamptz NOT NULL,
    CHECK (length(jurisdiction) > 0)
);

CREATE TABLE contests (
    id uuid PRIMARY KEY,
    election_id uuid NOT NULL REFERENCES elections(id),
    code text NOT NULL,
    name text NOT NULL,
    UNIQUE (election_id, code),
    UNIQUE (election_id, id)
);

CREATE TABLE choices (
    id uuid PRIMARY KEY,
    contest_id uuid NOT NULL REFERENCES contests(id),
    code text NOT NULL,
    display_name text NOT NULL,
    party_code text,
    UNIQUE (contest_id, code),
    UNIQUE (contest_id, id)
);

CREATE TABLE app_users (
    id uuid PRIMARY KEY,
    phone_e164_encrypted bytea,
    phone_lookup_hash bytea UNIQUE,
    display_name text NOT NULL,
    status text NOT NULL CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
    created_at timestamptz NOT NULL,
    CHECK (phone_lookup_hash IS NULL OR octet_length(phone_lookup_hash) = 32)
);

CREATE TABLE roles (
    code text PRIMARY KEY,
    description text NOT NULL
);

CREATE TABLE user_roles (
    user_id uuid NOT NULL REFERENCES app_users(id),
    role_code text NOT NULL REFERENCES roles(code),
    granted_at timestamptz NOT NULL,
    granted_by uuid REFERENCES app_users(id),
    revoked_at timestamptz,
    PRIMARY KEY (user_id, role_code),
    CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);

CREATE TABLE devices (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES app_users(id),
    public_key bytea NOT NULL,
    key_algorithm text NOT NULL,
    enrolled_at timestamptz NOT NULL,
    revoked_at timestamptz,
    last_seen_at timestamptz,
    CHECK (octet_length(public_key) > 0),
    CHECK (revoked_at IS NULL OR revoked_at >= enrolled_at)
);

CREATE TABLE election_assignments (
    id uuid PRIMARY KEY,
    election_id uuid NOT NULL REFERENCES elections(id),
    polling_unit_code text NOT NULL REFERENCES polling_units(code),
    user_id uuid NOT NULL REFERENCES app_users(id),
    assigned_by uuid REFERENCES app_users(id),
    assigned_at timestamptz NOT NULL,
    revoked_at timestamptz,
    UNIQUE (election_id, polling_unit_code, user_id),
    CHECK (revoked_at IS NULL OR revoked_at >= assigned_at)
);

CREATE TABLE auth_challenges (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES app_users(id),
    device_id uuid REFERENCES devices(id),
    challenge_digest bytea NOT NULL,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    failed_attempts smallint NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    CHECK (octet_length(challenge_digest) = 32),
    CHECK (expires_at > created_at),
    CHECK (consumed_at IS NULL OR consumed_at >= created_at)
);

CREATE TABLE submissions (
    id uuid PRIMARY KEY,
    election_id uuid NOT NULL REFERENCES elections(id),
    polling_unit_code text NOT NULL REFERENCES polling_units(code),
    reporter_id uuid NOT NULL REFERENCES app_users(id),
    device_id uuid NOT NULL REFERENCES devices(id),
    revision integer NOT NULL CHECK (revision >= 1),
    supersedes_submission_id uuid REFERENCES submissions(id),
    client_nonce uuid NOT NULL UNIQUE,
    captured_at_device timestamptz,
    device_elapsed_ms bigint CHECK (device_elapsed_ms IS NULL OR device_elapsed_ms >= 0),
    boot_session_id uuid,
    gps_latitude numeric(9, 6) CHECK (gps_latitude BETWEEN -90 AND 90),
    gps_longitude numeric(9, 6) CHECK (gps_longitude BETWEEN -180 AND 180),
    gps_accuracy_m numeric(9, 2) CHECK (gps_accuracy_m IS NULL OR gps_accuracy_m >= 0),
    registered_voters_snapshot integer NOT NULL CHECK (registered_voters_snapshot >= 0),
    accredited_voters integer NOT NULL CHECK (accredited_voters >= 0),
    captured_payload_sha256 bytea NOT NULL CHECK (octet_length(captured_payload_sha256) = 32),
    device_signature bytea NOT NULL,
    server_received_at timestamptz NOT NULL,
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
    submission_id uuid NOT NULL REFERENCES submissions(id),
    contest_id uuid NOT NULL REFERENCES contests(id),
    accredited_voters integer NOT NULL CHECK (accredited_voters >= 0),
    valid_votes integer NOT NULL CHECK (valid_votes >= 0),
    rejected_votes integer NOT NULL CHECK (rejected_votes >= 0),
    PRIMARY KEY (submission_id, contest_id),
    CHECK (valid_votes + rejected_votes <= accredited_voters),
    FOREIGN KEY (submission_id, accredited_voters)
        REFERENCES submissions(id, accredited_voters)
);

CREATE TABLE tally_lines (
    submission_id uuid NOT NULL,
    contest_id uuid NOT NULL,
    choice_id uuid NOT NULL,
    votes integer NOT NULL CHECK (votes >= 0),
    PRIMARY KEY (submission_id, contest_id, choice_id),
    FOREIGN KEY (submission_id, contest_id)
        REFERENCES submission_contest_totals(submission_id, contest_id),
    FOREIGN KEY (contest_id, choice_id)
        REFERENCES choices(contest_id, id)
);

CREATE TABLE evidence_files (
    id uuid PRIMARY KEY,
    submission_id uuid NOT NULL REFERENCES submissions(id),
    parent_evidence_id uuid REFERENCES evidence_files(id),
    object_key text NOT NULL UNIQUE,
    media_type text NOT NULL,
    byte_length bigint NOT NULL CHECK (byte_length >= 0),
    content_sha256 bytea NOT NULL CHECK (octet_length(content_sha256) = 32),
    evidence_kind text NOT NULL CHECK (evidence_kind IN ('original', 'derivative', 'document')),
    captured_at_device timestamptz,
    created_at timestamptz NOT NULL
);

CREATE TABLE review_cases (
    id uuid PRIMARY KEY,
    election_id uuid NOT NULL REFERENCES elections(id),
    polling_unit_code text NOT NULL REFERENCES polling_units(code),
    status text NOT NULL CHECK (status IN ('pending', 'under_review', 'verified', 'disputed', 'rejected')),
    policy_version text NOT NULL,
    opened_at timestamptz NOT NULL,
    closed_at timestamptz,
    outcome_note text,
    UNIQUE (election_id, polling_unit_code, id),
    CHECK (closed_at IS NULL OR closed_at >= opened_at)
);

CREATE TABLE review_members (
    review_case_id uuid NOT NULL REFERENCES review_cases(id),
    submission_id uuid NOT NULL REFERENCES submissions(id),
    reviewer_id uuid NOT NULL REFERENCES app_users(id),
    verdict text NOT NULL CHECK (verdict IN ('supports', 'disagrees', 'needs_evidence')),
    rationale text NOT NULL,
    reviewed_at timestamptz NOT NULL,
    PRIMARY KEY (review_case_id, submission_id, reviewer_id)
);

CREATE TABLE collation_observations (
    id uuid PRIMARY KEY,
    election_id uuid NOT NULL REFERENCES elections(id),
    ward_code text REFERENCES wards(code),
    lga_code text REFERENCES lgas(code),
    observer_id uuid NOT NULL REFERENCES app_users(id),
    device_id uuid NOT NULL REFERENCES devices(id),
    source_form text NOT NULL,
    captured_at_device timestamptz,
    server_received_at timestamptz NOT NULL,
    payload_sha256 bytea NOT NULL CHECK (octet_length(payload_sha256) = 32),
    device_signature bytea NOT NULL,
    CHECK ((ward_code IS NULL) <> (lga_code IS NULL))
);

CREATE TABLE collation_tally_lines (
    observation_id uuid NOT NULL REFERENCES collation_observations(id),
    contest_id uuid NOT NULL REFERENCES contests(id),
    choice_id uuid NOT NULL REFERENCES choices(id),
    votes integer NOT NULL CHECK (votes >= 0),
    PRIMARY KEY (observation_id, contest_id, choice_id),
    FOREIGN KEY (contest_id, choice_id) REFERENCES choices(contest_id, id)
);

CREATE TABLE audit_events (
    id uuid PRIMARY KEY,
    device_id uuid REFERENCES devices(id),
    actor_id uuid REFERENCES app_users(id),
    sequence_no bigint NOT NULL CHECK (sequence_no >= 1),
    occurred_at_device timestamptz,
    received_at_server timestamptz NOT NULL,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id text NOT NULL,
    previous_event_hash bytea,
    event_hash bytea NOT NULL CHECK (octet_length(event_hash) = 32),
    device_signature bytea,
    UNIQUE (device_id, sequence_no),
    CHECK (previous_event_hash IS NULL OR octet_length(previous_event_hash) = 32)
);

CREATE TABLE transport_envelopes (
    id uuid PRIMARY KEY,
    device_id uuid REFERENCES devices(id),
    direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    channel text NOT NULL CHECK (channel IN ('internet', 'sms', 'mesh')),
    idempotency_key text NOT NULL UNIQUE,
    payload bytea NOT NULL,
    payload_sha256 bytea NOT NULL CHECK (octet_length(payload_sha256) = 32),
    state text NOT NULL CHECK (state IN ('queued', 'sent', 'received', 'accepted', 'rejected', 'failed')),
    created_at timestamptz NOT NULL,
    last_attempt_at timestamptz,
    attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    error_code text
);

CREATE TABLE sync_outbox (
    id uuid PRIMARY KEY,
    device_id uuid NOT NULL REFERENCES devices(id),
    entity_type text NOT NULL,
    entity_id text NOT NULL,
    created_at timestamptz NOT NULL,
    acknowledged_at timestamptz,
    attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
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

-- Seed the role vocabulary; grant actual roles only through audited administration.
INSERT INTO roles (code, description) VALUES
    ('observer', 'May submit assigned polling-unit observations'),
    ('reviewer', 'May review reports within assigned scope'),
    ('collation_observer', 'May submit assigned collation observations'),
    ('administrator', 'May administer the deployment under dual-control procedures');
