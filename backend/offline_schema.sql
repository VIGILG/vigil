PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS states (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    source_name TEXT NOT NULL,
    source_version TEXT,
    imported_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1))
);

CREATE TABLE IF NOT EXISTS lgas (
    code TEXT PRIMARY KEY,
    state_code TEXT NOT NULL REFERENCES states(code),
    name TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
    UNIQUE (state_code, name)
);

CREATE TABLE IF NOT EXISTS wards (
    code TEXT PRIMARY KEY,
    lga_code TEXT NOT NULL REFERENCES lgas(code),
    name TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
    UNIQUE (lga_code, name)
);

CREATE TABLE IF NOT EXISTS polling_units (
    code TEXT PRIMARY KEY,
    ward_code TEXT NOT NULL REFERENCES wards(code),
    name TEXT NOT NULL,
    registered_voters INTEGER NOT NULL DEFAULT 0 CHECK (registered_voters >= 0),
    latitude REAL CHECK (latitude BETWEEN -90 AND 90),
    longitude REAL CHECK (longitude BETWEEN -180 AND 180),
    is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
    UNIQUE (ward_code, name),
    CHECK ((latitude IS NULL) = (longitude IS NULL))
);

CREATE TABLE IF NOT EXISTS observers (
    id TEXT PRIMARY KEY,
    phone_lookup_hmac TEXT UNIQUE CHECK (
        phone_lookup_hmac IS NULL OR length(phone_lookup_hmac) = 64
    ),
    session_token_hash TEXT UNIQUE CHECK (
        session_token_hash IS NULL OR length(session_token_hash) = 64
    ),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    trust_status TEXT NOT NULL DEFAULT 'UNVERIFIED_PUBLIC'
        CHECK (trust_status IN ('UNVERIFIED_PUBLIC', 'TOKEN_AUTHENTICATED', 'VERIFIED')),
    proximity_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (proximity_opt_in IN (0, 1)),
    latitude REAL CHECK (latitude BETWEEN -90 AND 90),
    longitude REAL CHECK (longitude BETWEEN -180 AND 180),
    location_updated_at TEXT,
    CHECK ((latitude IS NULL) = (longitude IS NULL))
);

CREATE TABLE IF NOT EXISTS pu_results (
    id TEXT PRIMARY KEY,
    election_id TEXT NOT NULL,
    polling_unit_code TEXT NOT NULL REFERENCES polling_units(code),
    observer_id TEXT NOT NULL REFERENCES observers(id),
    registered_voters INTEGER NOT NULL CHECK (registered_voters >= 0),
    accredited_voters INTEGER NOT NULL CHECK (accredited_voters >= 0),
    valid_votes INTEGER NOT NULL CHECK (valid_votes >= 0),
    rejected_votes INTEGER NOT NULL CHECK (rejected_votes >= 0),
    tally_lines_json TEXT NOT NULL,
    payload_sha256 TEXT NOT NULL CHECK (length(payload_sha256) = 64),
    review_status TEXT NOT NULL DEFAULT 'received_unverified'
        CHECK (review_status IN ('received_unverified', 'disputed', 'reviewed', 'rejected')),
    received_at TEXT NOT NULL,
    CHECK (accredited_voters <= registered_voters),
    CHECK (valid_votes + rejected_votes <= accredited_voters)
);

CREATE INDEX IF NOT EXISTS pu_results_compare_idx
    ON pu_results (election_id, polling_unit_code, received_at);

CREATE TABLE IF NOT EXISTS security_alerts (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (
        kind IN ('sos', 'overvote', 'collation_mismatch', 'protocol_error')
    ),
    severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'high', 'critical')),
    source_observer_id TEXT REFERENCES observers(id),
    polling_unit_code TEXT REFERENCES polling_units(code),
    description TEXT NOT NULL,
    latitude REAL CHECK (latitude BETWEEN -90 AND 90),
    longitude REAL CHECK (longitude BETWEEN -180 AND 180),
    created_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'acknowledged', 'closed')),
    auth_status TEXT NOT NULL DEFAULT 'UNVERIFIED_PUBLIC'
        CHECK (auth_status IN ('UNVERIFIED_PUBLIC', 'TOKEN_AUTHENTICATED')),
    CHECK ((latitude IS NULL) = (longitude IS NULL))
);

CREATE TABLE IF NOT EXISTS security_alert_recipients (
    alert_id TEXT NOT NULL REFERENCES security_alerts(id),
    observer_id TEXT NOT NULL REFERENCES observers(id),
    distance_km REAL NOT NULL CHECK (distance_km >= 8 AND distance_km <= 15),
    queued_at TEXT NOT NULL,
    delivered_at TEXT,
    acknowledged_at TEXT,
    PRIMARY KEY (alert_id, observer_id)
);

CREATE TABLE IF NOT EXISTS offline_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    synced_at TEXT,
    UNIQUE (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS offline_outbox_pending_idx
    ON offline_outbox (created_at) WHERE synced_at IS NULL;

CREATE TABLE IF NOT EXISTS sms_fragments (
    message_id TEXT NOT NULL,
    sender_lookup_hmac TEXT NOT NULL,
    part_number INTEGER NOT NULL CHECK (part_number >= 0),
    total_parts INTEGER NOT NULL CHECK (total_parts BETWEEN 1 AND 12),
    packet_type TEXT NOT NULL CHECK (packet_type IN ('R', 'S')),
    chunk TEXT NOT NULL,
    received_at TEXT NOT NULL,
    PRIMARY KEY (message_id, sender_lookup_hmac, part_number),
    CHECK (part_number < total_parts)
);

CREATE TABLE IF NOT EXISTS audit_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL,
    entity_id TEXT,
    payload_sha256 TEXT,
    detail TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_rate_limits (
    scope TEXT NOT NULL,
    client_key TEXT NOT NULL,
    window_start INTEGER NOT NULL,
    request_count INTEGER NOT NULL CHECK (request_count >= 0),
    PRIMARY KEY (scope, client_key, window_start)
);

CREATE TABLE IF NOT EXISTS news_posts (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    post_type TEXT NOT NULL CHECK (post_type IN ('text', 'image', 'video')),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    source_url TEXT,
    source_domain TEXT,
    source_sha256 TEXT CHECK (
        source_sha256 IS NULL OR length(source_sha256) = 64
    ),
    media_url TEXT,
    content_sha256 TEXT NOT NULL CHECK (length(content_sha256) = 64),
    domain_reputation TEXT NOT NULL DEFAULT 'UNRATED',
    claim_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
    created_at TEXT NOT NULL,
    CHECK (source_url IS NOT NULL OR source_sha256 IS NOT NULL),
    CHECK ((post_type = 'text') OR media_url IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS news_posts_created_idx
    ON news_posts (created_at DESC);

CREATE INDEX IF NOT EXISTS news_posts_creator_idx
    ON news_posts (creator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS news_metrics (
    event_id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL REFERENCES news_posts(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click', 'watch_time')),
    watch_seconds INTEGER NOT NULL DEFAULT 0 CHECK (watch_seconds BETWEEN 0 AND 30),
    created_at TEXT NOT NULL,
    CHECK (
        (event_type = 'watch_time' AND watch_seconds BETWEEN 1 AND 30)
        OR (event_type != 'watch_time' AND watch_seconds = 0)
    )
);

CREATE INDEX IF NOT EXISTS news_metrics_post_idx
    ON news_metrics (post_id, event_type);

CREATE TABLE IF NOT EXISTS news_community_votes (
    vote_id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL REFERENCES news_posts(id) ON DELETE CASCADE,
    vote_type TEXT NOT NULL CHECK (
        vote_type IN ('supports_source', 'disputes_claim', 'needs_review')
    ),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS news_votes_post_idx
    ON news_community_votes (post_id, vote_type);
