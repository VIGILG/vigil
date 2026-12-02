CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE states (
    code text PRIMARY KEY,
    name text NOT NULL UNIQUE,
    source_name text NOT NULL,
    source_version text,
    imported_at timestamptz NOT NULL DEFAULT now(),
    is_demo boolean NOT NULL DEFAULT false
);

CREATE TABLE lgas (
    code text PRIMARY KEY,
    state_code text NOT NULL REFERENCES states(code),
    name text NOT NULL,
    is_demo boolean NOT NULL DEFAULT false,
    UNIQUE (state_code, name),
    UNIQUE (state_code, code)
);

CREATE TABLE wards (
    code text PRIMARY KEY,
    lga_code text NOT NULL REFERENCES lgas(code),
    name text NOT NULL,
    is_demo boolean NOT NULL DEFAULT false,
    UNIQUE (lga_code, name),
    UNIQUE (lga_code, code)
);

CREATE TABLE polling_units (
    code text PRIMARY KEY,
    ward_code text NOT NULL REFERENCES wards(code),
    name text NOT NULL,
    registered_voters integer NOT NULL CHECK (registered_voters >= 0),
    location geography(Point, 4326),
    is_demo boolean NOT NULL DEFAULT false,
    UNIQUE (ward_code, name)
);

CREATE INDEX polling_units_location_gix ON polling_units USING gist (location);

CREATE TABLE observers (
    id text PRIMARY KEY,
    phone_lookup_hmac bytea UNIQUE,
    session_token_hash bytea UNIQUE,
    active boolean NOT NULL DEFAULT true,
    trust_status text NOT NULL DEFAULT 'UNVERIFIED_PUBLIC'
        CHECK (trust_status IN ('UNVERIFIED_PUBLIC', 'TOKEN_AUTHENTICATED', 'VERIFIED')),
    proximity_opt_in boolean NOT NULL DEFAULT false,
    last_location geography(Point, 4326),
    location_updated_at timestamptz,
    CHECK (phone_lookup_hmac IS NULL OR octet_length(phone_lookup_hmac) = 32)
);

CREATE INDEX observers_location_gix ON observers USING gist (last_location)
    WHERE active AND proximity_opt_in;

CREATE TABLE pu_results (
    id text PRIMARY KEY,
    election_id text NOT NULL,
    polling_unit_code text NOT NULL REFERENCES polling_units(code),
    observer_id text NOT NULL REFERENCES observers(id),
    registered_voters integer NOT NULL CHECK (registered_voters >= 0),
    accredited_voters integer NOT NULL CHECK (accredited_voters >= 0),
    valid_votes integer NOT NULL CHECK (valid_votes >= 0),
    rejected_votes integer NOT NULL CHECK (rejected_votes >= 0),
    tally_lines jsonb NOT NULL,
    payload_sha256 bytea NOT NULL CHECK (octet_length(payload_sha256) = 32),
    review_status text NOT NULL DEFAULT 'received_unverified'
        CHECK (review_status IN ('received_unverified', 'disputed', 'reviewed', 'rejected')),
    received_at timestamptz NOT NULL DEFAULT now(),
    CHECK (accredited_voters <= registered_voters),
    CHECK (valid_votes + rejected_votes <= accredited_voters)
);

CREATE INDEX pu_results_compare_idx
    ON pu_results (election_id, polling_unit_code, received_at);

CREATE TABLE security_alerts (
    id text PRIMARY KEY,
    kind text NOT NULL CHECK (
        kind IN ('sos', 'overvote', 'collation_mismatch', 'protocol_error')
    ),
    severity text NOT NULL CHECK (severity IN ('info', 'warning', 'high', 'critical')),
    source_observer_id text REFERENCES observers(id),
    polling_unit_code text REFERENCES polling_units(code),
    description text NOT NULL,
    location geography(Point, 4326),
    created_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'acknowledged', 'closed')),
    auth_status text NOT NULL DEFAULT 'UNVERIFIED_PUBLIC'
        CHECK (auth_status IN ('UNVERIFIED_PUBLIC', 'TOKEN_AUTHENTICATED'))
);

CREATE INDEX security_alerts_location_gix ON security_alerts USING gist (location);

CREATE TABLE security_alert_recipients (
    alert_id text NOT NULL REFERENCES security_alerts(id),
    observer_id text NOT NULL REFERENCES observers(id),
    distance_km numeric(5, 1) NOT NULL CHECK (distance_km BETWEEN 8 AND 15),
    queued_at timestamptz NOT NULL DEFAULT now(),
    delivered_at timestamptz,
    acknowledged_at timestamptz,
    PRIMARY KEY (alert_id, observer_id)
);
