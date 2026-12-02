"""Privacy-limited SOS proximity matching and notification queueing."""

from __future__ import annotations

import math
import sqlite3

try:
    from .audit_engine import create_security_alert, utc_now
    from .sms_protocol import SosPacket
except ImportError:
    from audit_engine import create_security_alert, utc_now
    from sms_protocol import SosPacket

EARTH_RADIUS_KM = 6371.0088
MIN_WARNING_DISTANCE_KM = 8.0
MAX_WARNING_DISTANCE_KM = 15.0


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance using the Haversine formula."""
    for latitude in (lat1, lat2):
        if not -90 <= latitude <= 90:
            raise ValueError("Latitude must be between -90 and 90 degrees")
    for longitude in (lon1, lon2):
        if not -180 <= longitude <= 180:
            raise ValueError("Longitude must be between -180 and 180 degrees")
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    hav = (
        math.sin(delta_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2
    )
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(min(1.0, hav)))


def find_nearby_observers(
    connection: sqlite3.Connection,
    latitude: float,
    longitude: float,
    source_observer_id: str,
) -> list[tuple[str, float]]:
    """Return opted-in observers in the configured 8–15 km band."""
    observers = connection.execute(
        """SELECT id, latitude, longitude
           FROM observers
           WHERE active = 1 AND proximity_opt_in = 1
             AND latitude IS NOT NULL AND longitude IS NOT NULL
             AND id != ?""",
        (source_observer_id,),
    ).fetchall()
    matches = []
    for observer in observers:
        distance = haversine_km(
            latitude, longitude, observer["latitude"], observer["longitude"]
        )
        if MIN_WARNING_DISTANCE_KM <= distance <= MAX_WARNING_DISTANCE_KM:
            matches.append((observer["id"], distance))
    return matches


def queue_sos_warning(
    connection: sqlite3.Connection,
    packet: SosPacket,
    pu_code: str | None = None,
) -> dict[str, object]:
    existing = connection.execute(
        "SELECT id FROM security_alerts WHERE id = ?", (packet.alert_id,)
    ).fetchone()
    if existing:
        count = connection.execute(
            "SELECT COUNT(*) FROM security_alert_recipients WHERE alert_id = ?",
            (packet.alert_id,),
        ).fetchone()[0]
        return {
            "status": "duplicate",
            "alert_id": packet.alert_id,
            "recipient_count": int(count),
        }

    severity = {
        "low": "info",
        "medium": "warning",
        "high": "high",
        "critical": "critical",
    }[packet.severity]
    has_location = packet.latitude is not None and packet.longitude is not None
    location_context = (pu_code or "GENERAL-GPS").strip() or "GENERAL-GPS"
    polling_unit = connection.execute(
        "SELECT code FROM polling_units WHERE code = ?", (location_context,)
    ).fetchone()
    linked_pu_code = polling_unit["code"] if polling_unit else None
    create_security_alert(
        connection,
        kind="sos",
        severity=severity,
        source_observer_id=packet.observer_id,
        polling_unit_code=linked_pu_code,
        description=(
            f"{packet.threat_type}; severity={packet.severity}; context={location_context}; location is access-restricted"
            if has_location
            else f"{packet.threat_type}; severity={packet.severity}; context={location_context}; location not shared"
        ),
        latitude=packet.latitude,
        longitude=packet.longitude,
        alert_id=packet.alert_id,
    )
    if not has_location:
        return {
            "status": "queued",
            "alert_id": packet.alert_id,
            "recipient_count": 0,
            "distance_band_km": [MIN_WARNING_DISTANCE_KM, MAX_WARNING_DISTANCE_KM],
        }
    recipients = find_nearby_observers(
        connection, packet.latitude, packet.longitude, packet.observer_id
    )
    now = utc_now()
    connection.executemany(
        """INSERT INTO security_alert_recipients
           (alert_id, observer_id, distance_km, queued_at)
           VALUES (?, ?, ?, ?)""",
        [
            (packet.alert_id, observer_id, round(distance, 1), now)
            for observer_id, distance in recipients
        ],
    )
    # Exact coordinates and the identity of nearby observers never leave this service.
    # Recipient rows are queued for an authenticated delivery/sync channel.
    return {
        "status": "queued",
        "alert_id": packet.alert_id,
        "recipient_count": len(recipients),
        "distance_band_km": [MIN_WARNING_DISTANCE_KM, MAX_WARNING_DISTANCE_KM],
    }
