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

CREATE TABLE IF NOT EXISTS contributors (
    contributor_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    country_code TEXT NOT NULL CHECK (length(country_code) = 2),
    email_or_contact_hash TEXT UNIQUE CHECK (
        email_or_contact_hash IS NULL OR length(email_or_contact_hash) = 64
    ),
    account_status TEXT NOT NULL DEFAULT 'ACTIVE'
        CHECK (account_status IN ('ACTIVE', 'WARNED', 'SUSPENDED', 'PERMANENTLY_BANNED')),
    warning_count INTEGER NOT NULL DEFAULT 0 CHECK (warning_count >= 0),
    moderation_note TEXT,
    love_bank_credits INTEGER NOT NULL DEFAULT 0 CHECK (love_bank_credits >= 0),
    revenue_sharing_eligible INTEGER NOT NULL DEFAULT 1
        CHECK (revenue_sharing_eligible IN (0, 1)),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS contributors_status_idx
    ON contributors (account_status, created_at DESC);

CREATE TABLE IF NOT EXISTS citizen_reports (
    report_id TEXT PRIMARY KEY,
    contributor_id TEXT NOT NULL REFERENCES contributors(contributor_id),
    category TEXT NOT NULL CHECK (
        category IN ('GOOD_DEED', 'CORRUPTION_INJUSTICE', 'CIVIC_SERVICE', 'PUBLIC_SAFETY')
    ),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    country_name TEXT NOT NULL,
    country_code TEXT NOT NULL DEFAULT 'NG' CHECK (length(country_code) = 2),
    location_label TEXT,
    latitude REAL CHECK (latitude BETWEEN -90 AND 90),
    longitude REAL CHECK (longitude BETWEEN -180 AND 180),
    captured_at TEXT NOT NULL,
    media_type TEXT NOT NULL CHECK (media_type IN ('photo', 'video', 'text')),
    media_url TEXT,
    media_content_type TEXT,
    media_data BLOB,
    media_sha256 TEXT CHECK (media_sha256 IS NULL OR length(media_sha256) = 64),
    report_sha256 TEXT NOT NULL CHECK (length(report_sha256) = 64),
    device_metadata_json TEXT NOT NULL,
    moderation_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (moderation_status IN (
            'PENDING', 'VERIFIED_PUBLISHED', 'REJECTED_FORGERY', 'REJECTED_COPYRIGHT'
        )),
    reviewer_note TEXT,
    created_at TEXT NOT NULL,
    published_at TEXT,
    CHECK ((latitude IS NULL) = (longitude IS NULL)),
    CHECK (
        (media_type = 'text' AND media_data IS NULL)
        OR (media_type IN ('photo', 'video') AND media_data IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS citizen_reports_pending_idx
    ON citizen_reports (moderation_status, created_at DESC);

CREATE INDEX IF NOT EXISTS citizen_reports_published_idx
    ON citizen_reports (published_at DESC, report_id);

CREATE INDEX IF NOT EXISTS citizen_reports_contributor_idx
    ON citizen_reports (contributor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS contributor_moderation_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contributor_id TEXT NOT NULL REFERENCES contributors(contributor_id),
    report_id TEXT REFERENCES citizen_reports(report_id),
    action TEXT NOT NULL CHECK (
        action IN ('REGISTER', 'WARN', 'SUSPEND', 'BAN', 'RESTORE', 'PUBLISH', 'REJECT')
    ),
    reason TEXT,
    admin_note TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS contributor_moderation_events_idx
    ON contributor_moderation_events (contributor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS contributor_credit_events (
    event_id TEXT PRIMARY KEY,
    contributor_id TEXT NOT NULL REFERENCES contributors(contributor_id),
    report_id TEXT NOT NULL UNIQUE REFERENCES citizen_reports(report_id),
    credit_delta INTEGER NOT NULL CHECK (credit_delta > 0),
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS contributor_credit_events_idx
    ON contributor_credit_events (contributor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS psephology_polls (
    poll_id TEXT PRIMARY KEY,
    preference TEXT NOT NULL,
    voter_status TEXT NOT NULL CHECK (
        voter_status IN ('REGISTERED_VOTER', 'LIKELY_VOTER', 'OBSERVER')
    ),
    state_code TEXT REFERENCES states(code),
    lga_code TEXT REFERENCES lgas(code),
    location_consent_confirmed INTEGER NOT NULL DEFAULT 0
        CHECK (location_consent_confirmed IN (0, 1)),
    created_at TEXT NOT NULL,
    CHECK (lga_code IS NULL OR state_code IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS psephology_polls_scope_idx
    ON psephology_polls (state_code, lga_code, created_at);
