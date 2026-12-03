"""VIGIL FastAPI entry point with PostgreSQL and automatic local SQLite storage."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import asyncio
import base64
import email.utils
import threading
import time
import xml.etree.ElementTree as ET
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request as UrlRequest, build_opener

from fastapi import APIRouter, FastAPI, Header, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

try:
    from .audit_engine import (
        create_security_alert,
        record_audit,
        record_result,
        record_sos,
        sha256_hex,
    )
    from .seed_nigeria_db import (
        DEFAULT_DB,
        connect_database,
        initialize_database,
        seed_demo_geography,
        seed_states,
        storage_backend,
    )
    from .sms_protocol import (
        ProtocolError,
        ResultPacket,
        SosPacket,
        decode_frames,
        parse_frame,
    )
    from .threat_broadcaster import queue_sos_warning
except ImportError:
    from audit_engine import (
        create_security_alert,
        record_audit,
        record_result,
        record_sos,
        sha256_hex,
    )
    from seed_nigeria_db import (
        DEFAULT_DB, connect_database,
        initialize_database, seed_demo_geography,
        seed_states, storage_backend,
    )
    from sms_protocol import ProtocolError, ResultPacket, SosPacket, decode_frames, parse_frame
    from threat_broadcaster import queue_sos_warning

API_PREFIX = "/api/v1"
DATABASE_PATH = Path(os.environ.get("VIGIL_DB_PATH", str(DEFAULT_DB))).resolve()
WEBHOOK_TOKEN = os.environ.get("VIGIL_SMS_WEBHOOK_TOKEN", "")
ALERT_TOKEN = os.environ.get("VIGIL_ALERT_TOKEN", "")
OBSERVER_LOOKUP_KEY = os.environ.get("VIGIL_OBSERVER_LOOKUP_KEY", "")
NEWS_ADMIN_TOKEN = os.environ.get("VIGIL_NEWS_ADMIN_TOKEN", "")
RATE_LIMIT_WINDOW_SECONDS = 60
SOS_PUBLIC_LIMIT_PER_WINDOW = 3
PHONE_PATTERN = re.compile(r"^\+[1-9][0-9]{6,14}$")
MAX_SENDER_LENGTH = 24
FRAGMENT_TTL_HOURS = 48
MAX_PENDING_MESSAGES_PER_SENDER = 50
MAX_PENDING_MESSAGES_GLOBAL = 1000
PARTY_CODES = ("APC", "LP", "PDP", "NDC", "ADC", "APM", "PRP", "SDP", "OTH")
RSS_CACHE_SECONDS = 300
RSS_MAX_BYTES = 2 * 1024 * 1024
RSS_ITEM_LIMIT = 12
JOURNALISM_MEDIA_MAX_BYTES = 8 * 1024 * 1024
JOURNALISM_CREDIT_PER_PUBLISHED_REPORT = 1
COUNTRY_DATA_PATH = Path(__file__).resolve().parent.parent / "countries.json"
COUNTRY_CODES = frozenset(json.loads(COUNTRY_DATA_PATH.read_text(encoding="utf-8"))["codes"])
PSEPHOLOGY_TURNOUT_WEIGHTS = {
    "REGISTERED_VOTER": 0.65,
    "LIKELY_VOTER": 0.85,
}
PSEPHOLOGY_PARTIES = frozenset(PARTY_CODES)
_RATE_LIMIT_HASH_KEY = secrets.token_bytes(32)
RSS_SOURCES = (
    {
        "name": "BBC Africa",
        "feed_url": "https://feeds.bbci.co.uk/news/world/africa/rss.xml",
        "hosts": {"feeds.bbci.co.uk", "bbc.com", "bbc.co.uk"},
        "region": "africa",
        "country_codes": [],
    },
    {
        "name": "BBC World",
        "feed_url": "https://feeds.bbci.co.uk/news/world/rss.xml",
        "hosts": {"feeds.bbci.co.uk", "bbc.com", "bbc.co.uk"},
        "region": "global",
        "country_codes": [],
    },
    {
        "name": "Al Jazeera",
        "feed_url": "https://www.aljazeera.com/xml/rss/all.xml",
        "hosts": {"aljazeera.com", "www.aljazeera.com"},
        "region": "global",
        "country_codes": [],
    },
    {
        "name": "France 24",
        "feed_url": "https://www.france24.com/en/rss",
        "hosts": {"france24.com", "www.france24.com"},
        "region": "europe",
        "country_codes": ["FR"],
    },
    {
        "name": "Deutsche Welle",
        "feed_url": "https://rss.dw.com/rdf/rss-en-all",
        "hosts": {"dw.com", "www.dw.com", "rss.dw.com"},
        "region": "europe",
        "country_codes": ["DE"],
    },
    {
        "name": "Premium Times",
        "feed_url": "https://www.premiumtimesng.com/feed",
        "hosts": {"premiumtimesng.com", "www.premiumtimesng.com"},
        "region": "africa",
        "country_codes": ["NG"],
    },
    {
        "name": "Channels TV",
        "feed_url": "https://www.channelstv.com/feed/",
        "hosts": {"channelstv.com", "www.channelstv.com"},
        "region": "africa",
        "country_codes": ["NG"],
    },
    {
        "name": "Punch Nigeria",
        "feed_url": "https://punchng.com/feed/",
        "hosts": {"punchng.com", "www.punchng.com", "rss.punchng.com"},
        "region": "africa",
        "country_codes": ["NG"],
    },
)
_RSS_CACHE: dict[str, Any] = {"expires_at": 0.0, "payload": None}
_RSS_CACHE_LOCK = threading.Lock()


class SmsWebhookBody(BaseModel):
    sender: str = Field(min_length=8, max_length=MAX_SENDER_LENGTH)
    message: str = Field(min_length=1, max_length=160)


class SosAlertBody(BaseModel):
    alert_id: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._-]+$")
    observer_id: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9._-]+$")
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    severity: int = Field(ge=1, le=5)
    captured_at_ms: int = Field(ge=0)
    threat_type: Literal[
        "kidnapping_abduction", "bandit_armed_gang", "highway_ambush_roadblock",
        "ballot_snatching", "voter_intimidation", "violent_attack", "vote_buying",
        "armed_gang", "intimidation", "roadblock",
    ] = "intimidation"
    pu_code: str = Field(default="GENERAL-GPS", min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")


class ResultSubmission(BaseModel):
    submission_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    election_id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    polling_unit_code: str = Field(min_length=1, max_length=64)
    observer_id: str = Field(min_length=1, max_length=64)
    accredited_voters: int = Field(ge=0, le=10_000_000)
    valid_votes: int = Field(ge=0, le=10_000_000)
    rejected_votes: int = Field(ge=0, le=10_000_000)
    tallies: dict[str, int]
    photo_sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    captured_at: str
    record_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class NewsPostSubmission(BaseModel):
    creator_id: str = Field(min_length=2, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    post_type: Literal["text", "image", "video"]
    title: str = Field(min_length=1, max_length=160)
    content: str = Field(min_length=1, max_length=10_000)
    source_url: str | None = Field(default=None, max_length=2048)
    source_sha256: str | None = Field(default=None, pattern=r"^[0-9a-fA-F]{64}$")
    media_url: str | None = Field(default=None, max_length=2048)


class NewsMetricSubmission(BaseModel):
    event_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    event_type: Literal["impression", "click", "watch_time"]
    watch_seconds: int = Field(default=0, ge=0, le=30)


class NewsVoteSubmission(BaseModel):
    vote_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    vote_type: Literal["supports_source", "disputes_claim", "needs_review"]


class ContributorRegistration(BaseModel):
    display_name: str = Field(min_length=2, max_length=80)
    country_code: str = Field(pattern=r"^[A-Za-z]{2}$")
    email_or_contact_hash: str | None = Field(default=None, pattern=r"^[0-9a-fA-F]{64}$")


class CitizenReportSubmission(BaseModel):
    contributor_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    rights_confirmed: bool
    metadata_consent: bool
    location_consent: bool = False
    category: Literal["GOOD_DEED", "CORRUPTION_INJUSTICE", "CIVIC_SERVICE", "PUBLIC_SAFETY"]
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(min_length=5, max_length=10_000)
    country_name: str = Field(min_length=2, max_length=100)
    country_code: str = Field(min_length=2, max_length=2, pattern=r"^[A-Za-z]{2}$")
    location_label: str | None = Field(default=None, max_length=200)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    captured_at: str = Field(min_length=10, max_length=64)
    media_type: Literal["photo", "video", "text"]
    media_content_type: str | None = Field(default=None, max_length=100)
    media_data_base64: str | None = Field(
        default=None,
        max_length=((JOURNALISM_MEDIA_MAX_BYTES + 2) // 3) * 4,
    )
    device_metadata: dict[str, Any] = Field(default_factory=dict)


class ContributorModeration(BaseModel):
    action: Literal["WARN", "SUSPEND", "BAN", "RESTORE"]
    reason: str = Field(min_length=3, max_length=1000)
    restore_revenue_eligibility: bool = False


class CitizenReportReview(BaseModel):
    moderation_status: Literal[
        "VERIFIED_PUBLISHED", "REJECTED_FORGERY", "REJECTED_COPYRIGHT"
    ]
    reviewer_note: str = Field(min_length=3, max_length=2000)
    contributor_action: Literal["WARN", "SUSPEND", "BAN"] | None = None


class PsephologyPollSubmission(BaseModel):
    preference: str = Field(min_length=1, max_length=80)
    consent_confirmed: bool
    location_consent_confirmed: bool = False
    voter_status: Literal["REGISTERED_VOTER", "LIKELY_VOTER", "OBSERVER"]
    state_code: str | None = Field(default=None, min_length=2, max_length=32)
    lga_code: str | None = Field(default=None, min_length=2, max_length=64)


NEWS_ESTIMATOR_RATES = {
    "impression_usd": Decimal("0.0015"),
    "click_usd": Decimal("0.02"),
    "watch_second_usd": Decimal("0.00005"),
}
NEWS_CREATOR_SHARE = Decimal("0.25")


def _token_observer(authorization: str | None) -> tuple[str, str] | None:
    if not authorization:
        return None
    scheme, separator, token = authorization.partition(" ")
    if not separator or scheme.lower() != "bearer" or not token or len(token) > 512:
        raise HTTPException(status_code=401, detail="Invalid bearer session token")
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    with connect_database(DATABASE_PATH) as connection:
        observer = connection.execute(
            """SELECT id, trust_status FROM observers
               WHERE session_token_hash = ? AND active = 1""",
            (token_hash,),
        ).fetchone()
    if not observer:
        raise HTTPException(status_code=401, detail="Unknown or inactive observer token")
    return observer["id"], observer["trust_status"]


def _public_observer(connection, claimed_id: str | None = None) -> str:
    observer_id = (
        f"public-{hashlib.sha256(claimed_id.encode('utf-8')).hexdigest()[:24]}"
        if claimed_id
        else "UNVERIFIED_PUBLIC"
    )
    connection.execute(
        """INSERT INTO observers (id, active, trust_status)
           VALUES (?, 1, 'UNVERIFIED_PUBLIC')
           ON CONFLICT(id) DO NOTHING""",
        (observer_id,),
    )
    return observer_id


def _record_hash_payload(submission: ResultSubmission, registered_voters: int) -> dict[str, object]:
    return {
        "submission_id": submission.submission_id,
        "election_id": submission.election_id,
        "polling_unit_code": submission.polling_unit_code,
        "observer_id": submission.observer_id,
        "registered_voters": registered_voters,
        "accredited_voters": submission.accredited_voters,
        "valid_votes": submission.valid_votes,
        "rejected_votes": submission.rejected_votes,
        "tallies": dict(sorted(submission.tallies.items())),
        "photo_sha256": submission.photo_sha256,
        "latitude": submission.latitude,
        "longitude": submission.longitude,
        "captured_at": submission.captured_at,
    }


def _validate_news_url(value: str | None, field: str, required: bool = False) -> str | None:
    if value is None:
        if required:
            raise HTTPException(status_code=422, detail=f"{field} is required")
        return None
    try:
        parsed = urlsplit(value.strip())
        hostname = parsed.hostname
        valid_port = parsed.port is None or 1 <= parsed.port <= 65535
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=f"{field} is not a valid URL") from exc
    if (
        parsed.scheme != "https"
        or not hostname
        or not valid_port
        or parsed.username is not None
        or parsed.password is not None
        or any(ord(char) < 32 for char in value)
    ):
        raise HTTPException(
            status_code=422,
            detail=f"{field} must be a public HTTPS URL without embedded credentials",
        )
    return value.strip()


def _news_post_view(connection: Any, post_id: str) -> dict[str, object] | None:
    post = connection.execute(
        """SELECT id, creator_id, post_type, title, content, source_url,
                  source_domain, source_sha256, media_url, content_sha256,
                  domain_reputation, claim_status, created_at
           FROM news_posts WHERE id = ?""",
        (post_id,),
    ).fetchone()
    if not post:
        return None
    metrics = connection.execute(
        """SELECT
              SUM(CASE WHEN event_type = 'impression' THEN 1 ELSE 0 END) AS impressions,
              SUM(CASE WHEN event_type = 'click' THEN 1 ELSE 0 END) AS clicks,
              SUM(CASE WHEN event_type = 'watch_time' THEN watch_seconds ELSE 0 END) AS watch_seconds
           FROM news_metrics WHERE post_id = ?""",
        (post_id,),
    ).fetchone()
    votes = connection.execute(
        """SELECT vote_type, COUNT(*) AS vote_count
           FROM news_community_votes WHERE post_id = ? GROUP BY vote_type""",
        (post_id,),
    ).fetchall()
    return {
        **dict(post),
        "metrics": {
            "impressions": int(metrics["impressions"] or 0),
            "clicks": int(metrics["clicks"] or 0),
            "watch_seconds": int(metrics["watch_seconds"] or 0),
        },
        "reward_points": _news_reward_points({
            "impressions": int(metrics["impressions"] or 0),
            "clicks": int(metrics["clicks"] or 0),
            "watch_seconds": int(metrics["watch_seconds"] or 0),
        }),
        "community_votes": {
            "supports_source": 0,
            "disputes_claim": 0,
            "needs_review": 0,
            **{row["vote_type"]: int(row["vote_count"]) for row in votes},
        },
    }


def _allow_public_sos(connection, client_key: str) -> bool:
    return _allow_rate(
        connection, "public_sos", client_key, SOS_PUBLIC_LIMIT_PER_WINDOW
    )


def _allow_rate(connection, scope: str, client_key: str, limit: int) -> bool:
    now = int(datetime.now(timezone.utc).timestamp())
    window_start = now - (now % RATE_LIMIT_WINDOW_SECONDS)
    connection.execute(
        "DELETE FROM api_rate_limits WHERE window_start < ?",
        (window_start - RATE_LIMIT_WINDOW_SECONDS * 2,),
    )
    row = connection.execute(
        """SELECT request_count FROM api_rate_limits
           WHERE scope = ? AND client_key = ? AND window_start = ?""",
        (scope, client_key, window_start),
    ).fetchone()
    if row and row["request_count"] >= limit:
        return False
    connection.execute(
        """INSERT INTO api_rate_limits (scope, client_key, window_start, request_count)
           VALUES (?, ?, ?, 1)
           ON CONFLICT(scope, client_key, window_start)
           DO UPDATE SET request_count = request_count + 1""",
        (scope, client_key, window_start),
    )
    return True


def normalize_phone(value: str) -> str:
    # Gateways commonly add spaces or punctuation; preserve leading + only.
    normalized = re.sub(r"[ ()-]", "", value)
    if not PHONE_PATTERN.fullmatch(normalized):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="sender must be an E.164 phone number",
        )
    return normalized


def sender_digest(sender: str) -> str:
    if not OBSERVER_LOOKUP_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Observer lookup key is not configured",
        )
    return hmac.new(
        OBSERVER_LOOKUP_KEY.encode("utf-8"),
        normalize_phone(sender).encode("ascii"),
        hashlib.sha256,
    ).hexdigest()


def require_token(configured_token: str, supplied: str | None, label: str) -> None:
    if not configured_token:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{label} authentication is not configured",
        )
    if supplied is None or not hmac.compare_digest(configured_token, supplied):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid {label} credential",
        )


def _privacy_rate_key(request: Request, scope: str) -> str:
    client_address = request.client.host if request.client else "unknown-client"
    window = int(datetime.now(timezone.utc).timestamp()) // RATE_LIMIT_WINDOW_SECONDS
    material = f"{scope}:{window}:{client_address}".encode("utf-8")
    return hmac.new(_RATE_LIMIT_HASH_KEY, material, hashlib.sha256).hexdigest()


def _enforce_public_limit(scope: str, request: Request, limit: int = 8) -> None:
    with connect_database(DATABASE_PATH) as connection:
        if not _allow_rate(connection, scope, _privacy_rate_key(request, scope), limit):
            raise HTTPException(status_code=429, detail="Submission rate limit exceeded")


def _apply_contributor_action(
    connection: Any,
    contributor_id: str,
    action: str,
    reason: str,
    *,
    report_id: str | None = None,
    admin_note: str | None = None,
    restore_revenue_eligibility: bool = False,
) -> None:
    contributor = connection.execute(
        "SELECT account_status, warning_count, moderation_note FROM contributors WHERE contributor_id = ?",
        (contributor_id,),
    ).fetchone()
    if not contributor:
        raise HTTPException(status_code=404, detail="Contributor not found")
    now = datetime.now(timezone.utc).isoformat()
    status_value = contributor["account_status"]
    warning_count = int(contributor["warning_count"])
    revenue_eligible = None
    if action == "WARN":
        warning_count += 1
        if status_value not in {"SUSPENDED", "PERMANENTLY_BANNED"}:
            status_value = "WARNED"
    elif action == "SUSPEND":
        status_value = "SUSPENDED"
    elif action == "BAN":
        status_value = "PERMANENTLY_BANNED"
        revenue_eligible = 0
    elif action == "RESTORE":
        status_value = "ACTIVE"
        if restore_revenue_eligibility:
            revenue_eligible = 1
    else:
        raise ValueError(f"Unsupported contributor action: {action}")
    prior_note = contributor["moderation_note"] or ""
    note = f"{prior_note}\n{now} {action}: {reason}".strip()[-4000:]
    if revenue_eligible is None:
        connection.execute(
            """UPDATE contributors SET account_status = ?, warning_count = ?,
               moderation_note = ? WHERE contributor_id = ?""",
            (status_value, warning_count, note, contributor_id),
        )
    else:
        connection.execute(
            """UPDATE contributors SET account_status = ?, warning_count = ?,
               moderation_note = ?, revenue_sharing_eligible = ?
               WHERE contributor_id = ?""",
            (status_value, warning_count, note, revenue_eligible, contributor_id),
        )
    connection.execute(
        """INSERT INTO contributor_moderation_events
           (contributor_id, report_id, action, reason, admin_note, created_at)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (contributor_id, report_id, action, reason, admin_note, now),
    )


def _journalism_report_view(
    report: Any,
    *,
    include_private: bool = False,
) -> dict[str, Any]:
    result: dict[str, Any] = {
        "report_id": report["report_id"],
        "display_name": report["display_name"],
        "category": report["category"],
        "title": report["title"],
        "description": report["description"],
        "country_name": report["country_name"],
        "country_code": report["country_code"],
        "location_label": report["location_label"],
        "captured_at": report["captured_at"],
        "media_type": report["media_type"],
        "media_url": report["media_url"],
        "media_sha256": report["media_sha256"],
        "report_sha256": report["report_sha256"],
        "moderation_status": report["moderation_status"],
        "created_at": report["created_at"],
        "published_at": report["published_at"],
        "capture_mode": json.loads(report["device_metadata_json"]).get("capture_mode", "UNVERIFIED_UPLOAD"),
    }
    if include_private:
        result.update({
            "contributor_id": report["contributor_id"],
            "latitude": report["latitude"],
            "longitude": report["longitude"],
            "media_content_type": report["media_content_type"],
            "device_metadata": json.loads(report["device_metadata_json"]),
            "reviewer_note": report["reviewer_note"],
        })
    return result


def _journalism_select() -> str:
    return """SELECT r.report_id, r.contributor_id, c.display_name, r.category,
                     r.title, r.description, r.country_name, r.country_code,
                     r.location_label,
                     r.latitude, r.longitude, r.captured_at, r.media_type, r.media_url,
                     r.media_content_type, r.media_sha256, r.report_sha256,
                     r.device_metadata_json, r.moderation_status, r.reviewer_note,
                     r.created_at, r.published_at
              FROM citizen_reports r
              JOIN contributors c ON c.contributor_id = r.contributor_id"""


def _store_fragment(frame_text: str, sender_hash: str) -> list[str] | None:
    frame = parse_frame(frame_text)
    now = datetime.now(timezone.utc)
    expiry = (now - timedelta(hours=FRAGMENT_TTL_HOURS)).isoformat()
    with connect_database(DATABASE_PATH) as connection:
        connection.execute("DELETE FROM sms_fragments WHERE received_at < ?", (expiry,))
        existing = connection.execute(
            """SELECT chunk, total_parts, packet_type FROM sms_fragments
               WHERE message_id = ? AND sender_lookup_hmac = ? AND part_number = ?""",
            (frame.message_id, sender_hash, frame.part_number),
        ).fetchone()
        if not existing:
            sender_pending = connection.execute(
                """SELECT COUNT(DISTINCT message_id) FROM sms_fragments
                       WHERE sender_lookup_hmac = ?""",
                (sender_hash,),
            ).fetchone()[0]
            global_pending = connection.execute(
                "SELECT COUNT(DISTINCT message_id || sender_lookup_hmac) FROM sms_fragments"
            ).fetchone()[0]
            if sender_pending >= MAX_PENDING_MESSAGES_PER_SENDER:
                raise ProtocolError("Too many pending multipart messages for sender")
            if global_pending >= MAX_PENDING_MESSAGES_GLOBAL:
                raise ProtocolError("SMS reassembly capacity is temporarily full")
        if existing and (
            existing["chunk"] != frame.chunk
            or existing["total_parts"] != frame.total_parts
            or existing["packet_type"] != frame.packet_type
        ):
            connection.execute(
                "DELETE FROM sms_fragments WHERE message_id = ? AND sender_lookup_hmac = ?",
                (frame.message_id, sender_hash),
            )
            record_audit(
                connection, "sms_conflicting_duplicate_part", frame.message_id,
                None, "Conflicting multipart SMS segment; assembly discarded",
            )
            connection.commit()
            raise ProtocolError("Conflicting duplicate SMS part; assembly discarded")
        connection.execute(
            """INSERT INTO sms_fragments
               (message_id, sender_lookup_hmac, part_number, total_parts, packet_type, chunk, received_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(message_id, sender_lookup_hmac, part_number) DO NOTHING""",
            (
                frame.message_id, sender_hash, frame.part_number, frame.total_parts,
                frame.packet_type, frame.chunk, now.isoformat(),
            ),
        )
        rows = connection.execute(
            """SELECT part_number, total_parts, packet_type, chunk FROM sms_fragments
               WHERE message_id = ? AND sender_lookup_hmac = ?
               ORDER BY part_number""",
            (frame.message_id, sender_hash),
        ).fetchall()
        if len(rows) < frame.total_parts:
            return None
        if len(rows) != frame.total_parts:
            raise ProtocolError("SMS assembly contains an invalid number of parts")
        frames = [
            f"{row['packet_type']}|{frame.message_id}|{row['part_number']:02d}/"
            f"{row['total_parts']:02d}|"
            f"{_frame_crc(row['chunk'])}|{row['chunk']}"
            for row in rows
        ]
        return frames


def _frame_crc(chunk: str) -> str:
    try:
        from .sms_protocol import crc16_ccitt_false
    except ImportError:
        from sms_protocol import crc16_ccitt_false
    return f"{crc16_ccitt_false(chunk.encode('ascii')):04X}"


def _delete_fragments(message_id: str, sender_hash: str) -> None:
    with connect_database(DATABASE_PATH) as connection:
        connection.execute(
            "DELETE FROM sms_fragments WHERE message_id = ? AND sender_lookup_hmac = ?",
            (message_id, sender_hash),
        )


def _process_decoded_packet(
    packet: ResultPacket | SosPacket, sender_hash: str, raw_payload: bytes
) -> dict[str, object]:
    payload_hash = sha256_hex(raw_payload)
    if isinstance(packet, ResultPacket):
        return record_result(str(DATABASE_PATH), packet, sender_hash, payload_hash)
    return record_sos(str(DATABASE_PATH), packet, sender_hash, payload_hash)


router = APIRouter(prefix=API_PREFIX)


@router.get("/geography")
async def geography(
    state_code: str | None = Query(default=None, max_length=32),
    lga_code: str | None = Query(default=None, max_length=64),
    ward_code: str | None = Query(default=None, max_length=64),
) -> dict[str, object]:
    with connect_database(DATABASE_PATH) as connection:
        states = connection.execute(
            "SELECT code, name, is_demo FROM states ORDER BY name"
        ).fetchall()
        lgas = []
        wards = []
        polling_units = []
        if state_code:
            lgas = connection.execute(
                """SELECT code, name, is_demo FROM lgas
                   WHERE state_code = ? AND is_demo = 0 ORDER BY name""",
                (state_code,),
            ).fetchall()
        if lga_code:
            wards = connection.execute(
                """SELECT code, name, is_demo FROM wards
                   WHERE lga_code = ? ORDER BY name""",
                (lga_code,),
            ).fetchall()
        if ward_code:
            polling_units = connection.execute(
                """SELECT code, name, registered_voters, is_demo
                   FROM polling_units WHERE ward_code = ? ORDER BY name""",
                (ward_code,),
            ).fetchall()
        return {
            "dataset_notice": (
                "The 774 bundled LGA names come from a public reference dataset and are not an "
                "INEC-certified boundary source. Every generated ward and polling unit is synthetic "
                "DEMO ONLY data and must not be used for operational reporting."
            ),
            "states": [dict(row) for row in states],
            "lgas": [dict(row) for row in lgas],
            "wards": [dict(row) for row in wards],
            "polling_units": [dict(row) for row in polling_units],
        }


@router.post("/results")
async def submit_result(
    submission: ResultSubmission,
    request: Request,
    authorization: str | None = Header(default=None),
) -> dict[str, object]:
    authenticated_observer = _token_observer(authorization)
    if not authenticated_observer:
        client_key = request.client.host if request.client else "unknown-client"
        with connect_database(DATABASE_PATH) as connection:
            if not _allow_rate(
                connection, "public_result", client_key, limit=20
            ):
                raise HTTPException(status_code=429, detail="Public result intake rate limit exceeded")
    if authenticated_observer and submission.observer_id != authenticated_observer[0]:
        raise HTTPException(status_code=403, detail="Submission observer does not match session token")
    if (submission.latitude is None) != (submission.longitude is None):
        raise HTTPException(status_code=422, detail="Latitude and longitude must both be present or both omitted")
    if not submission.tallies or len(submission.tallies) > 64:
        raise HTTPException(status_code=422, detail="Provide between 1 and 64 party tally values")
    for party, value in submission.tallies.items():
        if party not in PARTY_CODES or not isinstance(value, int) or isinstance(value, bool) or value < 0:
            raise HTTPException(status_code=422, detail="Party tally keys or values are invalid")

    with connect_database(DATABASE_PATH) as connection:
        polling_unit = connection.execute(
            """SELECT registered_voters, is_demo FROM polling_units
               WHERE code = ?""",
            (submission.polling_unit_code,),
        ).fetchone()
        if not polling_unit:
            raise HTTPException(status_code=422, detail="Unknown polling unit; refresh the geography dataset")
        canonical = json.dumps(
            _record_hash_payload(submission, polling_unit["registered_voters"]),
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
        )
        expected_hash = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
        if not hmac.compare_digest(expected_hash, submission.record_sha256):
            raise HTTPException(status_code=400, detail="Record SHA-256 does not match submitted fields")

        observer_id = (
            authenticated_observer[0]
            if authenticated_observer
            else _public_observer(connection, submission.observer_id)
        )
        violations = []
        if submission.accredited_voters > polling_unit["registered_voters"]:
            violations.append("accredited_voters_exceeds_registered_voters")
        if submission.valid_votes + submission.rejected_votes > submission.accredited_voters:
            violations.append("valid_plus_rejected_exceeds_accredited")
        if sum(submission.tallies.values()) != submission.valid_votes:
            violations.append("party_tallies_do_not_equal_valid_votes")
        if violations:
            alert_id = secrets.token_hex(16)
            create_security_alert(
                connection,
                kind="collation_mismatch" if "party_tallies_do_not_equal_valid_votes" in violations else "overvote",
                severity="warning" if "party_tallies_do_not_equal_valid_votes" in violations else "high",
                source_observer_id=observer_id,
                polling_unit_code=submission.polling_unit_code,
                description=";".join(violations),
                alert_id=alert_id,
            )
            record_audit(
                connection, "web_result_flagged", submission.submission_id,
                expected_hash, json.dumps({"violations": violations}, sort_keys=True),
            )
            return {
                "status": "flagged",
                "trust_status": "UNVERIFIED_PUBLIC" if not authenticated_observer else authenticated_observer[1],
                "submission_id": submission.submission_id,
                "alert_id": alert_id,
                "violations": violations,
            }

        duplicate = connection.execute(
            "SELECT payload_sha256 FROM pu_results WHERE id = ?",
            (submission.submission_id,),
        ).fetchone()
        if duplicate:
            if duplicate["payload_sha256"] == expected_hash:
                return {
                    "status": "duplicate",
                    "submission_id": submission.submission_id,
                    "trust_status": "UNVERIFIED_PUBLIC" if not authenticated_observer else authenticated_observer[1],
                }
            raise HTTPException(status_code=409, detail="Submission ID already exists with different content")

        tally_lines_json = json.dumps(
            submission.tallies, sort_keys=True, separators=(",", ":")
        )
        independent_reports = connection.execute(
            """SELECT observer_id, registered_voters, accredited_voters,
                      valid_votes, rejected_votes, tally_lines_json
               FROM pu_results
               WHERE election_id = ? AND polling_unit_code = ?""",
            (submission.election_id, submission.polling_unit_code),
        ).fetchall()
        disputed = any(
            row["observer_id"] != observer_id
            and (
                row["registered_voters"] != polling_unit["registered_voters"]
                or row["accredited_voters"] != submission.accredited_voters
                or row["valid_votes"] != submission.valid_votes
                or row["rejected_votes"] != submission.rejected_votes
                or row["tally_lines_json"] != tally_lines_json
            )
            for row in independent_reports
        )
        review_status = "disputed" if disputed else "received_unverified"
        connection.execute(
            """INSERT INTO pu_results
               (id, election_id, polling_unit_code, observer_id, registered_voters,
                accredited_voters, valid_votes, rejected_votes, tally_lines_json,
                payload_sha256, review_status, received_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                submission.submission_id, submission.election_id,
                submission.polling_unit_code, observer_id,
                polling_unit["registered_voters"], submission.accredited_voters,
                submission.valid_votes, submission.rejected_votes,
                tally_lines_json,
                expected_hash, review_status, datetime.now(timezone.utc).isoformat(),
            ),
        )
        trust_status = (
            "UNVERIFIED_PUBLIC"
            if not authenticated_observer
            else authenticated_observer[1]
        )
        if disputed:
            create_security_alert(
                connection,
                kind="collation_mismatch",
                severity="warning",
                source_observer_id=observer_id,
                polling_unit_code=submission.polling_unit_code,
                description="Independent observer reports for this polling unit disagree",
            )
        record_audit(
            connection,
            "web_result_disputed" if disputed else "web_result_received_unverified",
            submission.submission_id,
            expected_hash,
            f"trust_status={trust_status}; demo_geography={bool(polling_unit['is_demo'])}",
        )
        connection.execute(
            """INSERT INTO offline_outbox (entity_type, entity_id, payload_json, created_at)
               VALUES ('pu_result', ?, ?, ?)
               ON CONFLICT(entity_type, entity_id) DO NOTHING""",
            (
                submission.submission_id,
                json.dumps({
                    "record_sha256": expected_hash,
                    "trust_status": trust_status,
                    "review_status": review_status,
                }),
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        return {
            "status": review_status,
            "trust_status": trust_status,
            "submission_id": submission.submission_id,
            "record_sha256": expected_hash,
            "demo_geography": bool(polling_unit["is_demo"]),
        }


@router.get("/dashboard")
async def dashboard(
    election_id: str = Query(default="DEMO-ELECTION", min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._-]+$"),
) -> dict[str, object]:
    with connect_database(DATABASE_PATH) as connection:
        totals = connection.execute(
            """SELECT COUNT(*) AS submission_count,
                      COALESCE(SUM(accredited_voters), 0) AS accredited_voters,
                      COALESCE(SUM(valid_votes), 0) AS valid_votes,
                      COALESCE(SUM(rejected_votes), 0) AS rejected_votes,
                      COUNT(DISTINCT polling_unit_code) AS polling_units_reporting
               FROM pu_results WHERE election_id = ?""",
            (election_id,),
        ).fetchone()
        tally_rows = connection.execute(
            """SELECT tally_lines_json FROM pu_results
               WHERE election_id = ? ORDER BY received_at DESC LIMIT 10000""",
            (election_id,),
        ).fetchall()
        party_totals: dict[str, int] = {party: 0 for party in PARTY_CODES}
        for row in tally_rows:
            for party, count in json.loads(row["tally_lines_json"]).items():
                party_totals[party] = party_totals.get(party, 0) + int(count)
        alerts = connection.execute(
            """SELECT id, kind, severity, description, created_at, status, auth_status,
                      polling_unit_code, latitude, longitude
               FROM security_alerts WHERE status != 'closed'
               ORDER BY created_at DESC LIMIT 100"""
        ).fetchall()
        active_threat_alerts = []
        for row in alerts:
            if row["kind"] != "sos":
                continue
            alert = dict(row)
            alert_description = row["description"]
            if alert_description.startswith("Observer SOS received ("):
                threat_type = alert_description[len("Observer SOS received ("):].split(",", 1)[0]
            else:
                threat_type = alert_description.split(";", 1)[0]
            alert["threat_type"] = threat_type
            recipient_stats = connection.execute(
                """SELECT COUNT(*) AS recipient_count,
                          MIN(distance_km) AS min_distance_km,
                          MAX(distance_km) AS max_distance_km
                   FROM security_alert_recipients WHERE alert_id = ?""",
                (row["id"],),
            ).fetchone()
            alert["recipient_count"] = int(recipient_stats["recipient_count"] or 0)
            alert["distance_band_km"] = (
                [round(recipient_stats["min_distance_km"], 1), round(recipient_stats["max_distance_km"], 1)]
                if recipient_stats["recipient_count"]
                else None
            )
            # Dashboard locations are approximate; exact coordinates stay out of public API responses.
            alert["latitude"] = round(row["latitude"], 3) if row["latitude"] is not None else None
            alert["longitude"] = round(row["longitude"], 3) if row["longitude"] is not None else None
            active_threat_alerts.append(alert)
        return {
            "election_id": election_id,
            "dataset_notice": "Observed totals may include unverified or disputed submissions and are not official results.",
            "totals": dict(totals),
            "party_totals": party_totals,
            "flagged_anomalies": [
                {
                    key: value
                    for key, value in dict(row).items()
                    if key not in {"latitude", "longitude"}
                }
                for row in alerts
                if row["kind"] in {"overvote", "collation_mismatch", "protocol_error"}
            ],
            "active_threat_alerts": active_threat_alerts,
        }


@router.post("/webhooks/sms")
async def incoming_sms(
    body: SmsWebhookBody,
    x_vigil_gateway_token: str | None = Header(default=None),
) -> dict[str, object]:
    require_token(WEBHOOK_TOKEN, x_vigil_gateway_token, "SMS gateway")
    sender_hash = sender_digest(body.sender)
    try:
        frame = parse_frame(body.message)
        frames = _store_fragment(body.message, sender_hash)
        if frames is None:
            return {
                "status": "partial",
                "message_id": frame.message_id,
                "received_part": frame.part_number,
                "total_parts": frame.total_parts,
            }
        packet = decode_frames(frames)
        raw_payload = packet.raw.encode("ascii")
        result = _process_decoded_packet(packet, sender_hash, raw_payload)
        _delete_fragments(frame.message_id, sender_hash)
        return result
    except ProtocolError as exc:
        with connect_database(DATABASE_PATH) as connection:
            record_audit(
                connection, "sms_protocol_rejected", None, None,
                f"Protocol rejection: {exc}",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.post("/security/sos-alert")
async def sos_alert(
    body: SosAlertBody,
    request: Request,
    authorization: str | None = Header(default=None),
) -> dict[str, object]:
    if (body.latitude is None) != (body.longitude is None):
        raise HTTPException(status_code=422, detail="Latitude and longitude must both be present or both omitted")
    authenticated_observer = _token_observer(authorization)
    client_key = request.client.host if request.client else "unknown-client"
    if not authenticated_observer:
        with connect_database(DATABASE_PATH) as connection:
            if not _allow_public_sos(connection, client_key):
                raise HTTPException(status_code=429, detail="Public SOS rate limit exceeded")
    packet = SosPacket(
        body.alert_id,
        body.observer_id,
        body.latitude,
        body.longitude,
        body.threat_type,
        ("low", "medium", "high", "high", "critical")[body.severity - 1],
        body.captured_at_ms,
        "",
    )
    lat_e6 = round(body.latitude * 1_000_000) if body.latitude is not None else -90_000_001
    lon_e6 = round(body.longitude * 1_000_000) if body.longitude is not None else -180_000_001
    raw = (
        f"S|2|{body.alert_id}|{body.observer_id}|"
        f"{lat_e6}|{lon_e6}|{body.threat_type}|"
        f"{body.severity}|{body.captured_at_ms}"
    )
    payload_hash = sha256_hex(raw)
    with connect_database(DATABASE_PATH) as connection:
        if authenticated_observer and body.observer_id != authenticated_observer[0]:
            raise HTTPException(status_code=403, detail="SOS observer does not match session token")
        observer_id = authenticated_observer[0] if authenticated_observer else _public_observer(connection)
        auth_status = "TOKEN_AUTHENTICATED" if authenticated_observer else "UNVERIFIED_PUBLIC"
        severity_name = {
            "low": "info",
            "medium": "warning",
            "high": "high",
            "critical": "critical",
        }[packet.severity]
        if authenticated_observer and body.latitude is not None and body.longitude is not None:
            result = queue_sos_warning(connection, packet, body.pu_code)
            connection.execute(
                """UPDATE security_alerts
                   SET auth_status = ?, description = ?
                   WHERE id = ?""",
                (
                    auth_status,
                    f"{body.threat_type}; severity={body.severity}; context={body.pu_code}; source={auth_status}",
                    body.alert_id,
                ),
            )
        else:
            if authenticated_observer:
                inserted = connection.execute(
                    """INSERT INTO security_alerts
                       (id, kind, severity, source_observer_id, description,
                        created_at, auth_status)
                       VALUES (?, 'sos', ?, ?, ?, ?, ?)
                       ON CONFLICT(id) DO NOTHING""",
                    (
                        body.alert_id, packet.severity, observer_id,
                        f"{body.threat_type}; severity={body.severity}; context={body.pu_code}; location not shared",
                        datetime.now(timezone.utc).isoformat(), auth_status,
                    ),
                )
                if inserted.rowcount == 0:
                    return {"status": "duplicate", "alert_id": body.alert_id, "auth_status": auth_status}
            else:
                inserted = connection.execute(
                    """INSERT INTO security_alerts
                       (id, kind, severity, source_observer_id, description, latitude,
                        longitude, created_at, auth_status)
                       VALUES (?, 'sos', ?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(id) DO NOTHING""",
                    (
                        body.alert_id, severity_name, observer_id,
                        f"{body.threat_type}; severity={body.severity}; context={body.pu_code}; source={auth_status}",
                        body.latitude, body.longitude,
                        datetime.now(timezone.utc).isoformat(), auth_status,
                    ),
                )
                if inserted.rowcount == 0:
                    return {"status": "duplicate", "alert_id": body.alert_id, "auth_status": auth_status}
            result = {"recipient_count": 0}
        record_audit(
            connection, "sos_api_received", body.alert_id, payload_hash,
            f"auth_status={auth_status}; threat_type={body.threat_type}",
        )
        return {
            "status": "queued_for_review",
            "auth_status": auth_status,
            "alert_id": body.alert_id,
            "pu_code": body.pu_code,
            "recipient_count": result["recipient_count"],
            "dispatch_status": "not_configured",
        }


news_router = APIRouter(prefix=f"{API_PREFIX}/news")


def _xml_local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].casefold()


def _parse_rss_time(value: str | None) -> str | None:
    if not value:
        return None
    try:
        published = email.utils.parsedate_to_datetime(value)
        if published.tzinfo is None:
            published = published.replace(tzinfo=timezone.utc)
        return published.astimezone(timezone.utc).isoformat()
    except (TypeError, ValueError, OverflowError):
        try:
            published = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
        if published.tzinfo is None:
            published = published.replace(tzinfo=timezone.utc)
        return published.astimezone(timezone.utc).isoformat()


def _publisher_host_allowed(host: str | None, source: dict[str, Any]) -> bool:
    hostname = (host or "").casefold()
    return any(
        hostname == domain or hostname.endswith(f".{domain}")
        for domain in source["hosts"]
    )


def _fetch_rss_source(source: dict[str, Any]) -> dict[str, Any]:
    class PublisherRedirectHandler(HTTPRedirectHandler):
        def redirect_request(self, request, response, code, message, headers, new_url):
            try:
                target = urlsplit(new_url)
            except ValueError as exc:
                raise ValueError("Feed redirect URL is invalid") from exc
            if (
                target.scheme != "https"
                or not _publisher_host_allowed(target.hostname, source)
                or target.username is not None
                or target.password is not None
            ):
                raise ValueError("Feed redirected outside its trusted publisher domain")
            return super().redirect_request(
                request, response, code, message, headers, new_url
            )

    request = UrlRequest(
        source["feed_url"],
        headers={
            "User-Agent": "VIGIL-News-Feed/1.0 (+https://vigil-global.vercel.app)",
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml",
        },
    )
    opener = build_opener(PublisherRedirectHandler())
    with opener.open(request, timeout=8) as response:
        final_host = urlsplit(response.geturl()).hostname
        if not _publisher_host_allowed(final_host, source):
            raise ValueError("Feed redirected outside its trusted publisher domain")
        content = response.read(RSS_MAX_BYTES + 1)
    if len(content) > RSS_MAX_BYTES:
        raise ValueError("Feed exceeded the 2 MiB response limit")
    if b"<!DOCTYPE" in content.upper() or b"<!ENTITY" in content.upper():
        raise ValueError("Feed contains a prohibited DTD or entity declaration")
    root = ET.fromstring(content)
    headlines: list[dict[str, Any]] = []
    for item in root.iter():
        if _xml_local_name(item.tag) not in {"item", "entry"}:
            continue
        fields = {_xml_local_name(child.tag): child for child in item}
        title_node = fields.get("title")
        title = "".join(title_node.itertext()).strip() if title_node is not None else ""
        link_node = fields.get("link")
        link_value = ""
        if link_node is not None:
            link_value = (link_node.attrib.get("href") or "".join(link_node.itertext())).strip()
            if link_node.attrib.get("rel", "alternate").casefold() not in {"alternate", ""}:
                link_value = ""
        link = urljoin(source["feed_url"], link_value)
        try:
            parsed_link = urlsplit(link)
        except ValueError:
            continue
        if (
            not title
            or parsed_link.scheme != "https"
            or not _publisher_host_allowed(parsed_link.hostname, source)
            or parsed_link.username is not None
            or parsed_link.password is not None
        ):
            continue
        date_node = next(
            (fields[name] for name in ("pubdate", "published", "updated", "date") if name in fields),
            None,
        )
        publication_time = (
            _parse_rss_time("".join(date_node.itertext()).strip())
            if date_node is not None
            else None
        )
        headlines.append({
            "source": source["name"],
            "region": source["region"],
            "country_codes": source["country_codes"],
            "title": title[:300],
            "publication_time": publication_time,
            "url": link,
        })
        if len(headlines) >= RSS_ITEM_LIMIT:
            break
    return {
        "name": source["name"],
        "region": source["region"],
        "country_codes": source["country_codes"],
        "headlines": headlines,
        "error": None,
    }


async def _load_verified_feeds() -> dict[str, Any]:
    now = time.monotonic()
    with _RSS_CACHE_LOCK:
        cached = _RSS_CACHE["payload"]
        if cached is not None and _RSS_CACHE["expires_at"] > now:
            return cached
    results = await asyncio.gather(
        *(asyncio.to_thread(_fetch_rss_source, source) for source in RSS_SOURCES),
        return_exceptions=True,
    )
    source_results: list[dict[str, Any]] = []
    errors: list[dict[str, str]] = []
    for source, result in zip(RSS_SOURCES, results):
        if isinstance(result, Exception):
            source_results.append({
                "name": source["name"],
                "region": source["region"],
                "country_codes": source["country_codes"],
                "headlines": [],
                "error": str(result)[:240],
            })
            errors.append({"source": source["name"], "message": str(result)[:240]})
        else:
            source_results.append(result)
    headlines = [
        headline
        for result in source_results
        for headline in result["headlines"]
    ]
    headlines.sort(
        key=lambda item: item["publication_time"] or "",
        reverse=True,
    )
    payload = {
        "headlines": headlines,
        "sources": source_results,
        "filters": {
            "regions": sorted({source["region"] for source in RSS_SOURCES}),
            "country_codes": sorted({
                code for source in RSS_SOURCES for code in source["country_codes"]
            }),
        },
        "source_errors": errors,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "cache_seconds": RSS_CACHE_SECONDS,
        "notice": (
            "Headlines are supplied by the named publishers. Inclusion is not independent "
            "fact-checking or a guarantee that every article is accurate."
        ),
    }
    with _RSS_CACHE_LOCK:
        _RSS_CACHE["payload"] = payload
        _RSS_CACHE["expires_at"] = time.monotonic() + (
            RSS_CACHE_SECONDS if headlines else 60
        )
    return payload


@news_router.get("/verified-feeds")
async def verified_news_feeds(
    region: str | None = Query(default=None, max_length=32),
    country_code: str | None = Query(default=None, min_length=2, max_length=2),
) -> dict[str, Any]:
    if region and region.casefold() not in {source["region"] for source in RSS_SOURCES}:
        raise HTTPException(status_code=422, detail="Unknown news region filter")
    if country_code and country_code.upper() not in COUNTRY_CODES:
        raise HTTPException(status_code=422, detail="Unknown ISO 3166-1 country code")
    payload = await _load_verified_feeds()
    region_filter = region.casefold() if region else None
    country_filter = country_code.upper() if country_code else None
    sources = [
        source for source in payload["sources"]
        if (not region_filter or source["region"] in {region_filter, "global"})
        and (
            not country_filter
            or country_filter in source["country_codes"]
            or source["region"] == "global"
        )
    ]
    source_names = {source["name"] for source in sources}
    return {
        **payload,
        "sources": sources,
        "headlines": [
            headline for headline in payload["headlines"]
            if headline["source"] in source_names
        ],
        "selected_filter": {"region": region_filter, "country_code": country_filter},
    }


journalism_router = APIRouter(prefix=f"{API_PREFIX}/journalism")


@journalism_router.post("/contributors", status_code=201)
async def register_contributor(
    registration: ContributorRegistration,
    request: Request,
) -> dict[str, Any]:
    _enforce_public_limit("journalism_registration", request, limit=5)
    if registration.country_code.upper() not in COUNTRY_CODES:
        raise HTTPException(status_code=422, detail="country_code must be a supported ISO 3166-1 alpha-2 code")
    display_name = registration.display_name.strip()
    if len(display_name) < 2:
        raise HTTPException(status_code=422, detail="Display name must contain at least two characters")
    contact_hash = (
        registration.email_or_contact_hash.lower()
        if registration.email_or_contact_hash
        else None
    )
    contributor_id = f"contrib_{secrets.token_urlsafe(18)}"
    now = datetime.now(timezone.utc).isoformat()
    with connect_database(DATABASE_PATH) as connection:
        if contact_hash and connection.execute(
            "SELECT contributor_id FROM contributors WHERE email_or_contact_hash = ?",
            (contact_hash,),
        ).fetchone():
            raise HTTPException(
                status_code=409,
                detail="A contributor account with this contact hash already exists",
            )
        connection.execute(
            """INSERT INTO contributors
               (contributor_id, display_name, country_code, email_or_contact_hash, created_at)
               VALUES (?, ?, ?, ?, ?)""",
            (
                contributor_id,
                display_name,
                registration.country_code.upper(),
                contact_hash,
                now,
            ),
        )
        connection.execute(
            """INSERT INTO contributor_moderation_events
               (contributor_id, action, reason, created_at)
               VALUES (?, 'REGISTER', 'Contributor self-registration', ?)""",
            (contributor_id, now),
        )
        return {
            "contributor_id": contributor_id,
            "display_name": display_name,
            "country_code": registration.country_code.upper(),
            "account_status": "ACTIVE",
            "warning_count": 0,
            "love_bank_credits": 0,
            "notice": "Keep this Contributor ID private; account recovery is not available in this prototype.",
        }


@journalism_router.get("/contributors/{contributor_id}")
async def contributor_profile(contributor_id: str) -> dict[str, Any]:
    with connect_database(DATABASE_PATH) as connection:
        contributor = connection.execute(
            """SELECT contributor_id, display_name, country_code, account_status,
                      warning_count, love_bank_credits, created_at
               FROM contributors WHERE contributor_id = ?""",
            (contributor_id,),
        ).fetchone()
    if not contributor:
        raise HTTPException(status_code=404, detail="Contributor not found")
    return dict(contributor)


@journalism_router.post("/submit", status_code=201)
async def submit_citizen_report(
    submission: CitizenReportSubmission,
    request: Request,
) -> dict[str, Any]:
    _enforce_public_limit("journalism_submit", request, limit=6)
    if not submission.rights_confirmed or not submission.metadata_consent:
        raise HTTPException(
            status_code=422,
            detail="Confirm content rights and metadata disclosure before submitting",
        )
    country_code = submission.country_code.upper()
    if country_code not in COUNTRY_CODES:
        raise HTTPException(status_code=422, detail="country_code must be a supported ISO 3166-1 alpha-2 code")
    try:
        captured_at = datetime.fromisoformat(submission.captured_at.replace("Z", "+00:00"))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="captured_at must be an ISO-8601 timestamp") from exc
    if captured_at.tzinfo is None:
        raise HTTPException(status_code=422, detail="captured_at must include a timezone")
    if (submission.latitude is None) != (submission.longitude is None):
        raise HTTPException(status_code=422, detail="Latitude and longitude must both be provided or omitted")
    if submission.latitude is not None and not submission.location_consent:
        raise HTTPException(status_code=422, detail="Explicit location consent is required to include GPS coordinates")
    if len(json.dumps(submission.device_metadata, ensure_ascii=False)) > 12_000:
        raise HTTPException(status_code=413, detail="Capture metadata exceeds 12 KB")
    media_bytes: bytes | None = None
    media_hash: str | None = None
    media_content_type: str | None = None
    if submission.media_type == "text":
        if submission.media_data_base64 or submission.media_content_type:
            raise HTTPException(status_code=422, detail="Text reports cannot include uploaded media")
    else:
        if not submission.media_data_base64 or not submission.media_content_type:
            raise HTTPException(status_code=422, detail="Photo and video reports need uploaded media")
        try:
            media_bytes = base64.b64decode(submission.media_data_base64, validate=True)
        except (ValueError, base64.binascii.Error) as exc:
            raise HTTPException(status_code=422, detail="Uploaded media must be valid Base64") from exc
        if not media_bytes or len(media_bytes) > JOURNALISM_MEDIA_MAX_BYTES:
            raise HTTPException(status_code=413, detail="Media must be between 1 byte and 8 MiB")
        media_content_type = submission.media_content_type.casefold()
        allowed_types = {
            "photo": {"image/jpeg", "image/png", "image/webp", "image/gif"},
            "video": {"video/mp4", "video/webm", "video/quicktime"},
        }
        if media_content_type not in allowed_types[submission.media_type]:
            raise HTTPException(status_code=415, detail="Unsupported uploaded media content type")
        media_hash = hashlib.sha256(media_bytes).hexdigest()

    now = datetime.now(timezone.utc).isoformat()
    report_id = secrets.token_hex(16)
    metadata = dict(submission.device_metadata)
    metadata["user_consents"] = {
        "content_rights": submission.rights_confirmed,
        "metadata_disclosure": submission.metadata_consent,
        "gps_location": submission.location_consent,
    }
    metadata["server_capture_metadata"] = {
        "server_received_at": now,
        "user_agent": request.headers.get("user-agent", "")[:300],
        "capture_mode": "browser_file_upload" if media_bytes else "text_entry",
    }
    fingerprint_fields = {
        "report_id": report_id,
        "contributor_id": submission.contributor_id,
        "category": submission.category,
        "title": submission.title.strip(),
        "description": submission.description.strip(),
        "country_name": submission.country_name.strip(),
        "country_code": country_code,
        "location_label": submission.location_label.strip() if submission.location_label else None,
        "latitude": submission.latitude,
        "longitude": submission.longitude,
        "captured_at": captured_at.astimezone(timezone.utc).isoformat(),
        "media_type": submission.media_type,
        "media_content_type": media_content_type,
        "media_sha256": media_hash,
        "device_metadata": metadata,
    }
    report_hash = hashlib.sha256(
        json.dumps(
            fingerprint_fields,
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
        ).encode("utf-8")
    ).hexdigest()
    with connect_database(DATABASE_PATH) as connection:
        contributor = connection.execute(
            """SELECT account_status FROM contributors
               WHERE contributor_id = ?""",
            (submission.contributor_id,),
        ).fetchone()
        if not contributor:
            raise HTTPException(status_code=404, detail="Register as a contributor before submitting a report")
        if contributor["account_status"] in {"SUSPENDED", "PERMANENTLY_BANNED"}:
            raise HTTPException(status_code=403, detail="This contributor account cannot submit reports")
        connection.execute(
            """INSERT INTO citizen_reports
               (report_id, contributor_id, category, title, description, country_name, country_code,
                location_label, latitude, longitude, captured_at, media_type, media_content_type,
                media_data, media_sha256, report_sha256, device_metadata_json,
                moderation_status, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)""",
            (
                report_id,
                submission.contributor_id,
                submission.category,
                submission.title.strip(),
                submission.description.strip(),
                submission.country_name.strip(),
                country_code,
                submission.location_label.strip() if submission.location_label else None,
                submission.latitude,
                submission.longitude,
                captured_at.astimezone(timezone.utc).isoformat(),
                submission.media_type,
                media_content_type,
                media_bytes,
                media_hash,
                report_hash,
                json.dumps(metadata, sort_keys=True, separators=(",", ":"), ensure_ascii=False),
                now,
            ),
        )
        return {
            "report_id": report_id,
            "moderation_status": "PENDING",
            "media_sha256": media_hash,
            "report_sha256": report_hash,
            "created_at": now,
            "notice": "Submitted for human review; nothing is published until an administrator verifies it.",
        }


@journalism_router.get("/published")
async def published_citizen_reports(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=10_000),
    country_code: str | None = Query(default=None, min_length=2, max_length=2),
) -> dict[str, Any]:
    if country_code and country_code.upper() not in COUNTRY_CODES:
        raise HTTPException(status_code=422, detail="Unknown ISO 3166-1 country code")
    where = " WHERE r.moderation_status = 'VERIFIED_PUBLISHED'"
    parameters: list[Any] = []
    if country_code:
        where += " AND r.country_code = ?"
        parameters.append(country_code.upper())
    parameters.extend((limit, offset))
    with connect_database(DATABASE_PATH) as connection:
        rows = connection.execute(
            _journalism_select()
            + where
            + """ ORDER BY r.published_at DESC, r.report_id DESC LIMIT ? OFFSET ?""",
            parameters,
        ).fetchall()
    return {
        "reports": [
            _journalism_report_view(row)
            for row in rows
        ],
        "limit": limit,
        "offset": offset,
        "country_code": country_code.upper() if country_code else None,
        "notice": "Only human-reviewed reports marked VERIFIED_PUBLISHED appear here.",
    }


@journalism_router.get("/media/{report_id}")
async def citizen_report_media(
    report_id: str,
    x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
) -> Response:
    is_admin = False
    if x_admin_token:
        require_token(NEWS_ADMIN_TOKEN, x_admin_token, "News admin")
        is_admin = True
    with connect_database(DATABASE_PATH) as connection:
        report = connection.execute(
            """SELECT media_data, media_content_type, moderation_status
               FROM citizen_reports WHERE report_id = ?""",
            (report_id,),
        ).fetchone()
    if not report or (report["moderation_status"] != "VERIFIED_PUBLISHED" and not is_admin):
        raise HTTPException(status_code=404, detail="Report media not found")
    if not report["media_data"] or report["media_content_type"] not in {
        "image/jpeg", "image/png", "image/webp", "image/gif",
        "video/mp4", "video/webm", "video/quicktime",
    }:
        raise HTTPException(status_code=404, detail="Report media not found")
    return Response(
        content=bytes(report["media_data"]),
        media_type=report["media_content_type"],
        headers={
            "Cache-Control": "private, no-store" if is_admin else "public, max-age=300",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
        },
    )


admin_router = APIRouter(prefix=f"{API_PREFIX}/admin")


@admin_router.post("/contributors/{contributor_id}/moderate")
async def moderate_contributor(
    contributor_id: str,
    moderation: ContributorModeration,
    x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
) -> dict[str, Any]:
    require_token(NEWS_ADMIN_TOKEN, x_admin_token, "News admin")
    if moderation.action != "RESTORE" and moderation.restore_revenue_eligibility:
        raise HTTPException(status_code=422, detail="Revenue eligibility can only be changed during RESTORE")
    with connect_database(DATABASE_PATH) as connection:
        _apply_contributor_action(
            connection,
            contributor_id,
            moderation.action,
            moderation.reason.strip(),
            restore_revenue_eligibility=moderation.restore_revenue_eligibility,
        )
        contributor = connection.execute(
            """SELECT contributor_id, account_status, warning_count,
                      love_bank_credits, revenue_sharing_eligible
               FROM contributors WHERE contributor_id = ?""",
            (contributor_id,),
        ).fetchone()
        return dict(contributor)


@admin_router.get("/journalism/pending")
async def pending_citizen_reports(
    limit: int = Query(default=50, ge=1, le=100),
    x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
) -> dict[str, Any]:
    require_token(NEWS_ADMIN_TOKEN, x_admin_token, "News admin")
    with connect_database(DATABASE_PATH) as connection:
        rows = connection.execute(
            _journalism_select()
            + """ WHERE r.moderation_status = 'PENDING'
                ORDER BY r.created_at ASC, r.report_id ASC LIMIT ?""",
            (limit,),
        ).fetchall()
    return {
        "reports": [
            _journalism_report_view(row, include_private=True)
            for row in rows
        ],
    }


@admin_router.post("/journalism/{report_id}/review")
async def review_citizen_report(
    report_id: str,
    review: CitizenReportReview,
    x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
) -> dict[str, Any]:
    require_token(NEWS_ADMIN_TOKEN, x_admin_token, "News admin")
    reviewer_note = review.reviewer_note.strip()
    if not reviewer_note:
        raise HTTPException(status_code=422, detail="A reviewer note is required")
    if review.moderation_status == "VERIFIED_PUBLISHED" and review.contributor_action:
        raise HTTPException(status_code=422, detail="Contributor sanctions cannot accompany publication")
    contributor_action = review.contributor_action
    if review.moderation_status == "REJECTED_FORGERY" and contributor_action is None:
        contributor_action = "WARN"
    with connect_database(DATABASE_PATH) as connection:
        report = connection.execute(
            """SELECT report_id, contributor_id, moderation_status, report_sha256,
                      media_type, title, description, media_data
               FROM citizen_reports WHERE report_id = ?""",
            (report_id,),
        ).fetchone()
        if not report:
            raise HTTPException(status_code=404, detail="Citizen report not found")
        if report["moderation_status"] != "PENDING":
            raise HTTPException(status_code=409, detail="Only pending reports can be reviewed")
        contributor = connection.execute(
            """SELECT account_status FROM contributors WHERE contributor_id = ?""",
            (report["contributor_id"],),
        ).fetchone()
        if (
            review.moderation_status == "VERIFIED_PUBLISHED"
            and contributor["account_status"] in {"SUSPENDED", "PERMANENTLY_BANNED"}
        ):
            raise HTTPException(status_code=409, detail="A suspended or banned contributor cannot publish new reports")

        published_at = datetime.now(timezone.utc).isoformat() if (
            review.moderation_status == "VERIFIED_PUBLISHED"
        ) else None
        update = connection.execute(
            """UPDATE citizen_reports
               SET moderation_status = ?, reviewer_note = ?, published_at = ?
               WHERE report_id = ? AND moderation_status = 'PENDING'""",
            (review.moderation_status, reviewer_note, published_at, report_id),
        )
        if update.rowcount != 1:
            raise HTTPException(status_code=409, detail="Report was already reviewed")

        if review.moderation_status == "VERIFIED_PUBLISHED":
            public_creator_id = f"citizen-{report_id[:12]}"
            content_canonical = json.dumps(
                {
                    "creator_id": public_creator_id,
                    "post_type": report["media_type"] if report["media_type"] != "photo" else "image",
                    "title": report["title"],
                    "content": report["description"],
                    "source_url": None,
                    "source_domain": None,
                    "source_sha256": report["report_sha256"],
                    "media_url": (
                        f"{API_PREFIX}/journalism/media/{report_id}"
                        if report["media_data"] is not None
                        else None
                    ),
                },
                sort_keys=True,
                separators=(",", ":"),
                ensure_ascii=False,
            )
            post_type = "image" if report["media_type"] == "photo" else report["media_type"]
            media_url = (
                f"{API_PREFIX}/journalism/media/{report_id}"
                if report["media_data"] is not None
                else None
            )
            connection.execute(
                """INSERT INTO news_posts
                   (id, creator_id, post_type, title, content, source_url, source_domain,
                    source_sha256, media_url, content_sha256, domain_reputation,
                    claim_status, created_at)
                   VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, 'HUMAN_REVIEWED',
                           'VERIFIED_PUBLISHED', ?)""",
                (
                    report_id,
                    public_creator_id,
                    post_type,
                    report["title"],
                    report["description"],
                    report["report_sha256"],
                    media_url,
                    hashlib.sha256(content_canonical.encode("utf-8")).hexdigest(),
                    published_at,
                ),
            )
            connection.execute(
                """INSERT INTO contributor_credit_events
                   (event_id, contributor_id, report_id, credit_delta, reason, created_at)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (
                    secrets.token_hex(16),
                    report["contributor_id"],
                    report_id,
                    JOURNALISM_CREDIT_PER_PUBLISHED_REPORT,
                    "Human-reviewed report published",
                    published_at,
                ),
            )
            connection.execute(
                """UPDATE contributors SET love_bank_credits = love_bank_credits + ?
                   WHERE contributor_id = ?""",
                (JOURNALISM_CREDIT_PER_PUBLISHED_REPORT, report["contributor_id"]),
            )
            connection.execute(
                """INSERT INTO contributor_moderation_events
                   (contributor_id, report_id, action, reason, admin_note, created_at)
                   VALUES (?, ?, 'PUBLISH', ?, ?, ?)""",
                (report["contributor_id"], report_id, reviewer_note, reviewer_note, published_at),
            )
        else:
            connection.execute(
                """INSERT INTO contributor_moderation_events
                   (contributor_id, report_id, action, reason, admin_note, created_at)
                   VALUES (?, ?, 'REJECT', ?, ?, ?)""",
                (
                    report["contributor_id"],
                    report_id,
                    review.moderation_status,
                    reviewer_note,
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            if contributor_action:
                _apply_contributor_action(
                    connection,
                    report["contributor_id"],
                    contributor_action,
                    reviewer_note,
                    report_id=report_id,
                    admin_note=review.moderation_status,
                )
        return {
            "report_id": report_id,
            "moderation_status": review.moderation_status,
            "contributor_action": contributor_action,
            "love_bank_credits_awarded": (
                JOURNALISM_CREDIT_PER_PUBLISHED_REPORT
                if review.moderation_status == "VERIFIED_PUBLISHED"
                else 0
            ),
            "notice": "Publishing credits are fixed engagement points for approved reports, not a payment or ad-click reward.",
        }


psephology_router = APIRouter(prefix=f"{API_PREFIX}/psephology")


@psephology_router.post("/poll", status_code=201)
async def submit_psephology_poll(
    submission: PsephologyPollSubmission,
    request: Request,
) -> dict[str, Any]:
    _enforce_public_limit("psephology_poll", request, limit=12)
    if not submission.consent_confirmed:
        raise HTTPException(status_code=422, detail="Confirm the voluntary survey notice before submitting")
    preference = submission.preference.strip()
    if preference.casefold() == "undecided":
        preference = "UNDECIDED"
    elif preference.upper() in PSEPHOLOGY_PARTIES:
        preference = preference.upper()
    if len(preference) < 1:
        raise HTTPException(status_code=422, detail="Select a preference or mark yourself undecided")
    if (submission.state_code is None) != (submission.lga_code is None):
        raise HTTPException(status_code=422, detail="State and LGA must either both be selected or both omitted")
    if submission.state_code and not submission.location_consent_confirmed:
        raise HTTPException(status_code=422, detail="Explicit consent is required to include state and LGA")
    with connect_database(DATABASE_PATH) as connection:
        if submission.state_code:
            valid_lga = connection.execute(
                "SELECT 1 FROM lgas WHERE code = ? AND state_code = ? AND is_demo = 0",
                (submission.lga_code, submission.state_code),
            ).fetchone()
            if not valid_lga:
                raise HTTPException(status_code=422, detail="Select a valid state and LGA")
        poll_id = secrets.token_hex(16)
        now = datetime.now(timezone.utc).isoformat()
        connection.execute(
            """INSERT INTO psephology_polls
               (poll_id, preference, voter_status, state_code, lga_code,
                location_consent_confirmed, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                poll_id,
                preference,
                submission.voter_status,
                submission.state_code,
                submission.lga_code,
                int(submission.location_consent_confirmed),
                now,
            ),
        )
    return {
        "status": "recorded_anonymous_voluntary_response",
        "poll_id": poll_id,
        "notice": "No name, voter ID, or contact details were stored. This is not a scientific election poll.",
    }


@psephology_router.get("/summary")
async def psephology_summary(
    state_code: str | None = Query(default=None, max_length=32),
    lga_code: str | None = Query(default=None, max_length=64),
) -> dict[str, Any]:
    if lga_code and not state_code:
        raise HTTPException(status_code=422, detail="A state_code is required when filtering by LGA")
    where: list[str] = []
    parameters: list[str] = []
    if state_code:
        where.append("state_code = ?")
        parameters.append(state_code)
    if lga_code:
        where.append("lga_code = ?")
        parameters.append(lga_code)
    query = "SELECT preference, voter_status FROM psephology_polls"
    if where:
        query += " WHERE " + " AND ".join(where)
    with connect_database(DATABASE_PATH) as connection:
        rows = connection.execute(query, parameters).fetchall()

    voter_rows = [row for row in rows if row["voter_status"] != "OBSERVER"]
    preference_counts: dict[str, int] = {}
    status_counts = {
        "REGISTERED_VOTER": 0,
        "LIKELY_VOTER": 0,
        "OBSERVER": 0,
    }
    weighted_counts: dict[str, float] = {}
    undecided_count = 0
    weighted_undecided = 0.0
    for row in rows:
        status_counts[row["voter_status"]] += 1
    for row in voter_rows:
        preference = row["preference"]
        preference_counts[preference] = preference_counts.get(preference, 0) + 1
        weight = PSEPHOLOGY_TURNOUT_WEIGHTS[row["voter_status"]]
        if preference == "UNDECIDED":
            undecided_count += 1
            weighted_undecided += weight
        else:
            weighted_counts[preference] = weighted_counts.get(preference, 0.0) + weight

    voter_count = len(voter_rows)
    raw_shares = {
        preference: round(count * 100 / voter_count, 2)
        for preference, count in sorted(preference_counts.items())
    } if voter_count else {}
    decided_total = sum(count for preference, count in preference_counts.items() if preference != "UNDECIDED")
    undecided_estimates: dict[str, Any] = {}
    if decided_total:
        for preference, count in sorted(preference_counts.items()):
            if preference == "UNDECIDED":
                continue
            allocated = undecided_count * count / decided_total
            undecided_estimates[preference] = {
                "observed_count": count,
                "allocated_undecided_count_estimate": round(allocated, 2),
                "share_after_proportional_allocation_percent": round(
                    (count + allocated) * 100 / voter_count, 2
                ),
            }

    weighted_total = sum(weighted_counts.values()) + weighted_undecided
    turnout_adjusted: dict[str, Any] = {}
    if weighted_counts and weighted_total:
        decided_weighted = sum(weighted_counts.values())
        for preference, weighted_count in sorted(weighted_counts.items()):
            allocation = (
                weighted_undecided * weighted_count / decided_weighted
                if decided_weighted
                else 0.0
            )
            turnout_adjusted[preference] = {
                "weighted_vote_estimate": round(weighted_count + allocation, 2),
                "share_percent": round((weighted_count + allocation) * 100 / weighted_total, 2),
            }
    return {
        "scope": {"state_code": state_code, "lga_code": lga_code},
        "response_count": len(rows),
        "voter_response_count": voter_count,
        "observer_response_count": status_counts["OBSERVER"],
        "voter_status_counts": status_counts,
        "raw_preference_counts": dict(sorted(preference_counts.items())),
        "raw_shares_percent": raw_shares,
        "undecided_allocation_estimates": undecided_estimates,
        "turnout_adjusted_projection": {
            "shares": turnout_adjusted,
            "turnout_weighted_respondent_estimate": round(weighted_total, 2),
            "assumed_turnout_weights": dict(PSEPHOLOGY_TURNOUT_WEIGHTS),
        },
        "model": (
            "Educational descriptive model only. Raw shares include undecided voter responses. "
            "Undecideds are proportionally allocated to decided preferences; turnout projection "
            "weights self-reported LIKELY_VOTER responses at 0.85 and REGISTERED_VOTER responses "
            "at 0.65. OBSERVER responses are excluded. These assumptions are illustrative, not "
            "calibrated forecasts or official results."
        ),
        "limitations": (
            "Voluntary online responses are self-selected, may be duplicated, and are not a "
            "representative probability sample. No personal voter file, identity, or demographic "
            "data is collected."
        ),
    }


@news_router.get("/posts")
async def list_news_posts(
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=10_000),
) -> dict[str, object]:
    with connect_database(DATABASE_PATH) as connection:
        rows = connection.execute(
            """SELECT id FROM news_posts
               ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?""",
            (limit, offset),
        ).fetchall()
        return {
            "posts": [
                _news_post_view(connection, row["id"])
                for row in rows
            ],
            "limit": limit,
            "offset": offset,
            "claim_notice": "Source links, hashes, and community votes support review but do not prove a claim true.",
        }


@news_router.post("/posts", status_code=201)
async def create_news_post(
    submission: NewsPostSubmission,
    request: Request,
) -> dict[str, object]:
    client_key = request.client.host if request.client else "unknown-client"
    with connect_database(DATABASE_PATH) as connection:
        if not _allow_rate(connection, "news_posts", client_key, limit=10):
            raise HTTPException(status_code=429, detail="News posting rate limit exceeded")
    title = submission.title.strip()
    content = submission.content.strip()
    if not title or not content:
        raise HTTPException(status_code=422, detail="Post title and content cannot be blank")
    source_url = _validate_news_url(submission.source_url, "source_url")
    media_url = _validate_news_url(
        submission.media_url,
        "media_url",
        required=submission.post_type in {"image", "video"},
    )
    source_sha256 = (
        submission.source_sha256.lower()
        if submission.source_sha256
        else None
    )
    if not source_url and not source_sha256:
        raise HTTPException(
            status_code=422,
            detail="Provide a primary source HTTPS URL or a 64-character SHA-256 source hash",
        )
    source_domain = urlsplit(source_url).hostname.lower() if source_url else None
    canonical = json.dumps(
        {
            "creator_id": submission.creator_id,
            "post_type": submission.post_type,
            "title": title,
            "content": content,
            "source_url": source_url,
            "source_domain": source_domain,
            "source_sha256": source_sha256,
            "media_url": media_url,
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    content_sha256 = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    post_id = secrets.token_hex(16)
    with connect_database(DATABASE_PATH) as connection:
        connection.execute(
            """INSERT INTO news_posts
               (id, creator_id, post_type, title, content, source_url, source_domain,
                source_sha256, media_url, content_sha256, domain_reputation,
                claim_status, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'UNRATED', 'UNVERIFIED', ?)""",
            (
                post_id,
                submission.creator_id,
                submission.post_type,
                title,
                content,
                source_url,
                source_domain,
                source_sha256,
                media_url,
                content_sha256,
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        post = _news_post_view(connection, post_id)
        if post is None:
            raise RuntimeError("News post was not available after insertion")
        return post


@news_router.post("/posts/{post_id}/metrics")
async def record_news_metric(
    post_id: str,
    metric: NewsMetricSubmission,
    request: Request,
) -> dict[str, object]:
    if metric.event_type == "watch_time" and metric.watch_seconds < 1:
        raise HTTPException(status_code=422, detail="watch_time events require 1 to 30 seconds")
    if metric.event_type != "watch_time" and metric.watch_seconds != 0:
        raise HTTPException(status_code=422, detail="Only watch_time events may include seconds")
    client_key = request.client.host if request.client else "unknown-client"
    with connect_database(DATABASE_PATH) as connection:
        if not _allow_rate(connection, "news_metrics", client_key, limit=120):
            raise HTTPException(status_code=429, detail="News metrics rate limit exceeded")
        if not connection.execute(
            "SELECT 1 FROM news_posts WHERE id = ?", (post_id,)
        ).fetchone():
            raise HTTPException(status_code=404, detail="News post not found")
        existing = connection.execute(
            "SELECT post_id, event_type, watch_seconds FROM news_metrics WHERE event_id = ?",
            (metric.event_id,),
        ).fetchone()
        if existing:
            if (
                existing["post_id"] == post_id
                and existing["event_type"] == metric.event_type
                and existing["watch_seconds"] == metric.watch_seconds
            ):
                return {"status": "duplicate", "event_id": metric.event_id}
            raise HTTPException(status_code=409, detail="Metrics event ID was already used")
        connection.execute(
            """INSERT INTO news_metrics
               (event_id, post_id, event_type, watch_seconds, created_at)
               VALUES (?, ?, ?, ?, ?)""",
            (
                metric.event_id,
                post_id,
                metric.event_type,
                metric.watch_seconds,
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        return {"status": "recorded_demo_metric", "event_id": metric.event_id}


@news_router.post("/posts/{post_id}/votes")
async def record_news_vote(
    post_id: str,
    vote: NewsVoteSubmission,
    request: Request,
) -> dict[str, object]:
    client_key = request.client.host if request.client else "unknown-client"
    with connect_database(DATABASE_PATH) as connection:
        if not _allow_rate(connection, "news_votes", client_key, limit=20):
            raise HTTPException(status_code=429, detail="Community fact-check vote rate limit exceeded")
        if not connection.execute(
            "SELECT 1 FROM news_posts WHERE id = ?", (post_id,)
        ).fetchone():
            raise HTTPException(status_code=404, detail="News post not found")
        existing = connection.execute(
            "SELECT post_id, vote_type FROM news_community_votes WHERE vote_id = ?",
            (vote.vote_id,),
        ).fetchone()
        if existing:
            if existing["post_id"] == post_id and existing["vote_type"] == vote.vote_type:
                return {"status": "duplicate", "vote_id": vote.vote_id}
            raise HTTPException(status_code=409, detail="Vote ID was already used")
        connection.execute(
            """INSERT INTO news_community_votes (vote_id, post_id, vote_type, created_at)
               VALUES (?, ?, ?, ?)""",
            (
                vote.vote_id,
                post_id,
                vote.vote_type,
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        return {"status": "recorded_unverified_vote", "vote_id": vote.vote_id}


@news_router.get("/earnings")
async def news_earnings(
    creator_id: str = Query(min_length=2, max_length=64, pattern=r"^[A-Za-z0-9._-]+$"),
    limit: int = Query(default=100, ge=1, le=500),
    x_admin_token: str | None = Header(default=None, alias="X-Admin-Token"),
) -> dict[str, object]:
    require_token(NEWS_ADMIN_TOKEN, x_admin_token, "News admin")
    with connect_database(DATABASE_PATH) as connection:
        contributor = connection.execute(
            """SELECT account_status, revenue_sharing_eligible
               FROM contributors WHERE contributor_id = ?""",
            (creator_id,),
        ).fetchone()
        revenue_eligible = not (
            contributor and not contributor["revenue_sharing_eligible"]
        )
        totals = connection.execute(
            """SELECT
                  SUM(CASE WHEN m.event_type = 'impression' THEN 1 ELSE 0 END) AS impressions,
                  SUM(CASE WHEN m.event_type = 'click' THEN 1 ELSE 0 END) AS clicks,
                  SUM(CASE WHEN m.event_type = 'watch_time' THEN m.watch_seconds ELSE 0 END) AS watch_seconds
               FROM news_posts p
               LEFT JOIN news_metrics m ON m.post_id = p.id
               WHERE p.creator_id = ?""",
            (creator_id,),
        ).fetchone()
        post_rows = connection.execute(
            """SELECT id FROM news_posts WHERE creator_id = ?
               ORDER BY created_at DESC, id DESC LIMIT ?""",
            (creator_id, limit),
        ).fetchall()
        per_post: list[dict[str, object]] = []
        for row in post_rows:
            post = _news_post_view(connection, row["id"])
            if post is None:
                continue
            gross, creator_share, platform_share = _news_revenue(post["metrics"])
            if not revenue_eligible:
                creator_share = 0.0
                platform_share = gross
            per_post.append({
                "post_id": post["id"],
                "title": post["title"],
                "metrics": post["metrics"],
                "estimated_gross_usd": gross,
                "estimated_creator_share_usd": creator_share,
                "estimated_platform_share_usd": platform_share,
            })
        metric_totals = {
            "impressions": int(totals["impressions"] or 0),
            "clicks": int(totals["clicks"] or 0),
            "watch_seconds": int(totals["watch_seconds"] or 0),
        }
        gross, creator_share, platform_share = _news_revenue(metric_totals)
        if not revenue_eligible:
            creator_share = 0.0
            platform_share = gross
        return {
            "creator_id": creator_id,
            "revenue_sharing_eligible": revenue_eligible,
            "metrics": metric_totals,
            "estimated_gross_usd": gross,
            "creator_share_percent": 25,
            "estimated_creator_share_usd": creator_share,
            "platform_share_percent": 75,
            "estimated_platform_share_usd": platform_share,
            "estimator_rates_usd": {
                "per_1000_impressions": 1.50,
                "per_click": 0.02,
                "per_watch_second": 0.00005,
            },
            "ledger_notice": (
                "Prototype estimate only. Events are public, unverified client metrics; "
                "no ad network is connected and these figures are not payable earnings. "
                "Permanently banned contributors have revenue sharing frozen."
            ),
            "posts": per_post,
        }


@news_router.get("/rewards")
async def news_rewards(
    creator_id: str = Query(min_length=2, max_length=64, pattern=r"^[A-Za-z0-9._-]+$"),
    limit: int = Query(default=100, ge=1, le=500),
) -> dict[str, object]:
    with connect_database(DATABASE_PATH) as connection:
        totals = connection.execute(
            """SELECT
                  SUM(CASE WHEN m.event_type = 'impression' THEN 1 ELSE 0 END) AS impressions,
                  SUM(CASE WHEN m.event_type = 'click' THEN 1 ELSE 0 END) AS clicks,
                  SUM(CASE WHEN m.event_type = 'watch_time' THEN m.watch_seconds ELSE 0 END) AS watch_seconds
               FROM news_posts p
               LEFT JOIN news_metrics m ON m.post_id = p.id
               WHERE p.creator_id = ?""",
            (creator_id,),
        ).fetchone()
        post_rows = connection.execute(
            """SELECT id FROM news_posts WHERE creator_id = ?
               ORDER BY created_at DESC, id DESC LIMIT ?""",
            (creator_id, limit),
        ).fetchall()
        per_post: list[dict[str, object]] = []
        for row in post_rows:
            post = _news_post_view(connection, row["id"])
            if post is None:
                continue
            per_post.append({
                "post_id": post["id"],
                "title": post["title"],
                "metrics": post["metrics"],
                "reward_points": post["reward_points"],
            })
        metric_totals = {
            "impressions": int(totals["impressions"] or 0),
            "clicks": int(totals["clicks"] or 0),
            "watch_seconds": int(totals["watch_seconds"] or 0),
        }
        return {
            "creator_id": creator_id,
            "metrics": metric_totals,
            "reward_points": _news_reward_points(metric_totals),
            "notice": (
                "Points are based on recorded, unverified engagement events. "
                "They are a prototype indicator, not cash, redeemable value, or a guaranteed bonus."
            ),
            "posts": per_post,
        }


def _news_reward_points(metrics: dict[str, int]) -> int:
    return metrics["impressions"] + metrics["clicks"] * 5 + metrics["watch_seconds"]


def _news_revenue(metrics: dict[str, int]) -> tuple[float, float, float]:
    gross = (
        Decimal(metrics["impressions"]) * NEWS_ESTIMATOR_RATES["impression_usd"]
        + Decimal(metrics["clicks"]) * NEWS_ESTIMATOR_RATES["click_usd"]
        + Decimal(metrics["watch_seconds"]) * NEWS_ESTIMATOR_RATES["watch_second_usd"]
    )
    creator_share = gross * NEWS_CREATOR_SHARE
    platform_share = gross - creator_share
    quantum = Decimal("0.000001")
    return tuple(
        float(amount.quantize(quantum, rounding=ROUND_HALF_UP))
        for amount in (gross, creator_share, platform_share)
    )


@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_database(DATABASE_PATH)
    with connect_database(DATABASE_PATH) as connection:
        seed_states(connection)
        full_csv = Path(__file__).resolve().parent / "data" / "nigeria_polling_units.csv"
        if full_csv.exists():
            real_count = int(connection.execute("SELECT COUNT(*) FROM polling_units WHERE is_demo = 0").fetchone()[0])
            if real_count < 100000:
                import csv
                from datetime import datetime, timezone
                now_iso = datetime.now(timezone.utc).isoformat()
                connection.execute("DELETE FROM polling_units")
                connection.execute("DELETE FROM wards")
                connection.execute("DELETE FROM lgas")
                lgas_seen, wards_seen, pu_rows = {}, {}, []
                with full_csv.open("r", encoding="utf-8-sig", newline="") as f:
                    for r in csv.DictReader(f):
                        lgas_seen[r["lga_code"]] = (r["lga_code"], r["state_code"], r["lga_name"], 0)
                        wards_seen[r["ward_code"]] = (r["ward_code"], r["lga_code"], r["ward_name"], 0)
                        lat = float(r["latitude"]) if r.get("latitude") else None
                        lng = float(r["longitude"]) if r.get("longitude") else None
                        pu_rows.append((r["polling_unit_code"], r["ward_code"], r["polling_unit_name"], int(r.get("registered_voters") or 0), lat, lng, 0))
                connection.executemany("INSERT INTO lgas (code, state_code, name, is_demo) VALUES (?, ?, ?, ?) ON CONFLICT(code) DO NOTHING", list(lgas_seen.values()))
                connection.executemany("INSERT INTO wards (code, lga_code, name, is_demo) VALUES (?, ?, ?, ?) ON CONFLICT(code) DO NOTHING", list(wards_seen.values()))
                for i in range(0, len(pu_rows), 10000):
                    connection.executemany("INSERT INTO polling_units (code, ward_code, name, registered_voters, latitude, longitude, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(code) DO NOTHING", pu_rows[i:i+10000])
        else:
            seed_demo_geography(connection)
    yield


app = FastAPI(
    title="VIGIL Election Monitoring API",
    description=(
        "Offline-first report intake. CRC and SHA-256 do not authenticate a sender; "
        "all received results remain unverified pending independent review."
    ),
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "X-Admin-Token",
        "X-Vigil-Gateway-Token",
    ],
)
app.include_router(router)
app.include_router(news_router)
app.include_router(journalism_router)
app.include_router(admin_router)
app.include_router(psephology_router)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "storage": storage_backend()}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, reload=False)
