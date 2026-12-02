"""SQLite persistence, vote validation, anomaly detection, and audit records."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import uuid
from datetime import datetime, timezone

try:
    from .seed_nigeria_db import connect_database
    from .sms_protocol import ResultPacket, SosPacket
except ImportError:
    from seed_nigeria_db import connect_database
    from sms_protocol import ResultPacket, SosPacket


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def sha256_hex(data: bytes | str) -> str:
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def record_audit(
    connection: sqlite3.Connection,
    event_type: str,
    entity_id: str | None,
    payload_sha256: str | None,
    detail: str,
) -> None:
    connection.execute(
        """INSERT INTO audit_events
           (event_type, entity_id, payload_sha256, detail, created_at)
           VALUES (?, ?, ?, ?, ?)""",
        (event_type, entity_id, payload_sha256, detail, utc_now()),
    )


def create_security_alert(
    connection: sqlite3.Connection,
    *,
    kind: str,
    severity: str,
    source_observer_id: str | None,
    polling_unit_code: str | None,
    description: str,
    latitude: float | None = None,
    longitude: float | None = None,
    alert_id: str | None = None,
) -> str:
    alert_id = alert_id or uuid.uuid4().hex
    connection.execute(
        """INSERT INTO security_alerts
           (id, kind, severity, source_observer_id, polling_unit_code, description,
            latitude, longitude, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            alert_id, kind, severity, source_observer_id, polling_unit_code,
            description, latitude, longitude, utc_now(),
        ),
    )
    return alert_id


def _observer_matches_sender(
    connection: sqlite3.Connection, observer_id: str, sender_sha256: str
) -> bool:
    row = connection.execute(
        "SELECT phone_lookup_hmac, active FROM observers WHERE id = ?", (observer_id,)
    ).fetchone()
    return bool(row and row["active"] and row["phone_lookup_hmac"] == sender_sha256)


def record_result(
    database_path: str,
    packet: ResultPacket,
    sender_sha256: str,
    payload_sha256: str,
) -> dict[str, object]:
    with connect_database(database_path) as connection:
        if not _observer_matches_sender(connection, packet.observer_id, sender_sha256):
            record_audit(
                connection, "sms_observer_rejected", packet.report_id, payload_sha256,
                "Observer ID does not match an active enrolled sender",
            )
            return {"status": "rejected", "reason": "sender_not_enrolled"}

        polling_unit = connection.execute(
            "SELECT registered_voters FROM polling_units WHERE code = ?",
            (packet.polling_unit_code,),
        ).fetchone()
        if not polling_unit:
            record_audit(
                connection, "result_unknown_polling_unit", packet.report_id, payload_sha256,
                "Polling unit code is absent from the imported geography dataset",
            )
            return {"status": "rejected", "reason": "unknown_polling_unit"}

        violations: list[str] = []
        if packet.accredited_voters > packet.registered_voters:
            violations.append("accredited_voters_exceeds_reported_registered_voters")
        if packet.registered_voters != polling_unit["registered_voters"]:
            violations.append("reported_registered_voters_does_not_match_geography_snapshot")
        if packet.accredited_voters > polling_unit["registered_voters"]:
            violations.append("accredited_voters_exceeds_geography_snapshot")
        if packet.valid_votes + packet.rejected_votes > packet.accredited_voters:
            violations.append("valid_plus_rejected_exceeds_accredited")
        if sum(packet.tallies.values()) != packet.valid_votes:
            violations.append("choice_tallies_do_not_equal_valid_votes")

        if violations:
            alert_kind = (
                "collation_mismatch"
                if violations == ["choice_tallies_do_not_equal_valid_votes"]
                else "overvote"
            )
            alert_id = create_security_alert(
                connection,
                kind=alert_kind,
                severity="warning" if alert_kind == "collation_mismatch" else "high",
                source_observer_id=packet.observer_id,
                polling_unit_code=packet.polling_unit_code,
                description=";".join(violations),
            )
            record_audit(
                connection, "result_math_rejected", packet.report_id, payload_sha256,
                json.dumps({"alert_id": alert_id, "violations": violations}, sort_keys=True),
            )
            return {
                "status": "flagged",
                "reason": "invalid_vote_math",
                "alert_id": alert_id,
                "violations": violations,
            }

        duplicate = connection.execute(
            "SELECT id, payload_sha256 FROM pu_results WHERE id = ?", (packet.report_id,)
        ).fetchone()
        if duplicate:
            if duplicate["payload_sha256"] == payload_sha256:
                return {"status": "duplicate", "report_id": packet.report_id}
            record_audit(
                connection, "result_id_conflict", packet.report_id, payload_sha256,
                "A report ID was received with different packet content",
            )
            return {"status": "rejected", "reason": "report_id_conflict"}

        existing = connection.execute(
            """SELECT id, observer_id, registered_voters, accredited_voters, valid_votes,
                      rejected_votes, tally_lines_json
               FROM pu_results
               WHERE election_id = ? AND polling_unit_code = ?""",
            (packet.election_id, packet.polling_unit_code),
        ).fetchall()
        new_tallies = json.dumps(packet.tallies, sort_keys=True, separators=(",", ":"))
        mismatch = any(
            row["observer_id"] != packet.observer_id
            and (
                row["registered_voters"] != packet.registered_voters
                or row["accredited_voters"] != packet.accredited_voters
                or row["valid_votes"] != packet.valid_votes
                or row["rejected_votes"] != packet.rejected_votes
                or row["tally_lines_json"] != new_tallies
            )
            for row in existing
        )
        review_status = "disputed" if mismatch else "received_unverified"
        connection.execute(
            """INSERT INTO pu_results
               (id, election_id, polling_unit_code, observer_id, registered_voters,
                accredited_voters, valid_votes, rejected_votes, tally_lines_json,
                payload_sha256, review_status, received_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                packet.report_id, packet.election_id, packet.polling_unit_code,
                packet.observer_id, packet.registered_voters, packet.accredited_voters,
                packet.valid_votes, packet.rejected_votes, new_tallies,
                payload_sha256, review_status, utc_now(),
            ),
        )
        if mismatch:
            alert_id = create_security_alert(
                connection,
                kind="collation_mismatch",
                severity="warning",
                source_observer_id=packet.observer_id,
                polling_unit_code=packet.polling_unit_code,
                description="Independent reports for this polling unit disagree",
            )
            record_audit(
                connection, "result_disputed", packet.report_id, payload_sha256,
                f"Existing report count: {len(existing)}; alert: {alert_id}",
            )
        else:
            record_audit(
                connection, "result_received_unverified", packet.report_id,
                payload_sha256, "CRC-valid SMS; sender mapping checked; not cryptographically signed",
            )
        connection.execute(
            """INSERT INTO offline_outbox
               (entity_type, entity_id, payload_json, created_at)
               VALUES ('pu_result', ?, ?, ?)
               ON CONFLICT(entity_type, entity_id) DO NOTHING""",
            (
                packet.report_id,
                json.dumps({"payload_sha256": payload_sha256, "review_status": review_status}),
                utc_now(),
            ),
        )
        return {
            "status": review_status,
            "report_id": packet.report_id,
            "payload_sha256": payload_sha256,
            "comparison_count": len(existing),
        }


def record_sos(
    database_path: str,
    packet: SosPacket,
    sender_sha256: str,
    payload_sha256: str,
) -> dict[str, object]:
    with connect_database(database_path) as connection:
        if not _observer_matches_sender(connection, packet.observer_id, sender_sha256):
            record_audit(
                connection, "sos_observer_rejected", packet.alert_id, payload_sha256,
                "SOS observer ID does not match an active enrolled sender",
            )
            return {"status": "rejected", "reason": "sender_not_enrolled"}
        try:
            from .threat_broadcaster import queue_sos_warning
        except ImportError:
            from threat_broadcaster import queue_sos_warning

        result = queue_sos_warning(connection, packet)
        record_audit(
            connection, "sos_received_and_queued", packet.alert_id, payload_sha256,
            json.dumps(
                {
                    "recipient_count": result["recipient_count"],
                    "threat_type": packet.threat_type,
                    "severity": packet.severity,
                },
                sort_keys=True,
            ),
        )
        connection.execute(
            """INSERT INTO offline_outbox
               (entity_type, entity_id, payload_json, created_at)
               VALUES ('security_alert', ?, ?, ?)
               ON CONFLICT(entity_type, entity_id) DO NOTHING""",
            (
                packet.alert_id,
                json.dumps(
                    {
                        "severity": packet.severity,
                        "threat_type": packet.threat_type,
                        "recipient_count": result["recipient_count"],
                        "status": "queued_for_authorized_delivery",
                    },
                    sort_keys=True,
                ),
                utc_now(),
            ),
        )
        return result
