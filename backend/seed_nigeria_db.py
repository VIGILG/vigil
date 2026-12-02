"""Create the local offline database and import a provenance-labelled hierarchy CSV.

CSV columns:
state_code,state_name,lga_code,lga_name,ward_code,ward_name,
polling_unit_code,polling_unit_name,registered_voters,latitude,longitude

Every row represents one polling unit. The same parent rows may repeat.
"""

from __future__ import annotations

import argparse
import csv
import logging
import hashlib
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT / "nigeria_electoral_offline.db"
SCHEMA_FILE = ROOT / "offline_schema.sql"
LOG = logging.getLogger("vigil.seed")

NIGERIAN_STATES = (
    ("NG-AB", "Abia"), ("NG-AD", "Adamawa"), ("NG-AK", "Akwa Ibom"),
    ("NG-AN", "Anambra"), ("NG-BA", "Bauchi"), ("NG-BY", "Bayelsa"),
    ("NG-BE", "Benue"), ("NG-BO", "Borno"), ("NG-CR", "Cross River"),
    ("NG-DE", "Delta"), ("NG-EB", "Ebonyi"), ("NG-ED", "Edo"),
    ("NG-EK", "Ekiti"), ("NG-EN", "Enugu"), ("NG-FC", "Federal Capital Territory"),
    ("NG-GO", "Gombe"), ("NG-IM", "Imo"), ("NG-JI", "Jigawa"),
    ("NG-KD", "Kaduna"), ("NG-KN", "Kano"), ("NG-KT", "Katsina"),
    ("NG-KE", "Kebbi"), ("NG-KO", "Kogi"), ("NG-KW", "Kwara"),
    ("NG-LA", "Lagos"), ("NG-NA", "Nasarawa"), ("NG-NI", "Niger"),
    ("NG-OG", "Ogun"), ("NG-ON", "Ondo"), ("NG-OS", "Osun"),
    ("NG-OY", "Oyo"), ("NG-PL", "Plateau"), ("NG-RI", "Rivers"),
    ("NG-SO", "Sokoto"), ("NG-TA", "Taraba"), ("NG-YO", "Yobe"),
    ("NG-ZA", "Zamfara"),
)

DEMO_GEOGRAPHY = (
    {
        "state_code": "NG-LA",
        "lga_code": "DEMO-LGA-01",
        "lga_name": "DEMO ONLY — Sample LGA North",
        "ward_code": "DEMO-WARD-01",
        "ward_name": "DEMO ONLY — Sample Ward A",
        "polling_unit_code": "DEMO-PU-0001",
        "polling_unit_name": "DEMO ONLY — Sample Polling Unit 1",
    },
    {
        "state_code": "NG-LA",
        "lga_code": "DEMO-LGA-01",
        "lga_name": "DEMO ONLY — Sample LGA North",
        "ward_code": "DEMO-WARD-02",
        "ward_name": "DEMO ONLY — Sample Ward B",
        "polling_unit_code": "DEMO-PU-0002",
        "polling_unit_name": "DEMO ONLY — Sample Polling Unit 2",
    },
    {
        "state_code": "NG-FC",
        "lga_code": "DEMO-LGA-02",
        "lga_name": "DEMO ONLY — Sample FCT Area",
        "ward_code": "DEMO-WARD-03",
        "ward_name": "DEMO ONLY — Sample Ward C",
        "polling_unit_code": "DEMO-PU-0003",
        "polling_unit_name": "DEMO ONLY — Sample Polling Unit 3",
    },
)

CSV_COLUMNS = {
    "state_code", "state_name", "lga_code", "lga_name", "ward_code",
    "ward_name", "polling_unit_code", "polling_unit_name",
    "registered_voters", "latitude", "longitude",
}


class ClosingConnection(sqlite3.Connection):
    def __exit__(self, exc_type: Any, exc_value: Any, traceback: Any) -> bool:
        try:
            return bool(super().__exit__(exc_type, exc_value, traceback))
        finally:
            self.close()


def connect_database(path: str | Path = DEFAULT_DB) -> sqlite3.Connection:
    connection = sqlite3.connect(str(path), timeout=15, factory=ClosingConnection)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 15000")
    return connection


def initialize_database(path: str | Path = DEFAULT_DB) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    schema = SCHEMA_FILE.read_text(encoding="utf-8")
    with connect_database(path) as connection:
        connection.executescript(schema)
        _migrate_demo_columns(connection)


def _migrate_demo_columns(connection: sqlite3.Connection) -> None:
    for table in ("states", "lgas", "wards", "polling_units"):
        columns = {
            row["name"] for row in connection.execute(f"PRAGMA table_info({table})")
        }
        if "is_demo" not in columns:
            connection.execute(
                f"ALTER TABLE {table} ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0 "
                "CHECK (is_demo IN (0, 1))"
            )
    observer_columns = {
        row["name"] for row in connection.execute("PRAGMA table_info(observers)")
    }
    if "session_token_hash" not in observer_columns:
        connection.execute(
            "ALTER TABLE observers ADD COLUMN session_token_hash TEXT"
        )
        connection.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS observers_session_token_idx "
            "ON observers(session_token_hash) WHERE session_token_hash IS NOT NULL"
        )
    if "trust_status" not in observer_columns:
        connection.execute(
            "ALTER TABLE observers ADD COLUMN trust_status TEXT "
            "NOT NULL DEFAULT 'UNVERIFIED_PUBLIC'"
        )
    alert_columns = {
        row["name"] for row in connection.execute("PRAGMA table_info(security_alerts)")
    }
    if "auth_status" not in alert_columns:
        connection.execute(
            "ALTER TABLE security_alerts ADD COLUMN auth_status TEXT "
            "NOT NULL DEFAULT 'UNVERIFIED_PUBLIC'"
        )


def _parse_optional_coordinate(value: str, minimum: float, maximum: float, field: str) -> float | None:
    value = value.strip()
    if not value:
        return None
    try:
        number = float(value)
    except ValueError as exc:
        raise ValueError(f"{field} must be a number") from exc
    if not minimum <= number <= maximum:
        raise ValueError(f"{field} must be between {minimum} and {maximum}")
    return number


def _required(row: dict[str, str], field: str, line_number: int) -> str:
    value = row.get(field, "").strip()
    if not value:
        raise ValueError(f"CSV line {line_number}: {field} is required")
    return value


def seed_states(
    connection: sqlite3.Connection,
    source_name: str = "Bundled Nigeria state and FCT names",
    source_version: str = "prototype-v1",
) -> None:
    imported_at = datetime.now(timezone.utc).isoformat()
    connection.executemany(
        """INSERT INTO states (code, name, source_name, source_version, imported_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(code) DO UPDATE SET name = excluded.name""",
        [
            (code, name, source_name, source_version, imported_at)
            for code, name in NIGERIAN_STATES
        ],
    )


def seed_demo_geography(connection: sqlite3.Connection) -> None:
    """Insert conspicuously synthetic locations so UI flows can be exercised safely."""
    for item in DEMO_GEOGRAPHY:
        connection.execute(
            """INSERT INTO lgas (code, state_code, name, is_demo)
               VALUES (?, ?, ?, 1)
               ON CONFLICT(code) DO NOTHING""",
            (item["lga_code"], item["state_code"], item["lga_name"]),
        )
        connection.execute(
            """INSERT INTO wards (code, lga_code, name, is_demo)
               VALUES (?, ?, ?, 1)
               ON CONFLICT(code) DO NOTHING""",
            (item["ward_code"], item["lga_code"], item["ward_name"]),
        )
        connection.execute(
            """INSERT INTO polling_units
               (code, ward_code, name, registered_voters, is_demo)
               VALUES (?, ?, ?, 1000, 1)
               ON CONFLICT(code) DO NOTHING""",
            (item["polling_unit_code"], item["ward_code"], item["polling_unit_name"]),
        )


def import_geography_csv(
    connection: sqlite3.Connection,
    csv_path: str | Path,
    source_name: str,
    source_version: str | None,
) -> int:
    imported_at = datetime.now(timezone.utc).isoformat()
    count = 0
    known_states = {code: name for code, name in NIGERIAN_STATES}
    with Path(csv_path).open("r", encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames is None or not CSV_COLUMNS.issubset(set(reader.fieldnames)):
            missing = sorted(CSV_COLUMNS - set(reader.fieldnames or []))
            raise ValueError(f"Geography CSV is missing required columns: {', '.join(missing)}")
        for line_number, row in enumerate(reader, start=2):
            state_code = _required(row, "state_code", line_number)
            state_name = _required(row, "state_name", line_number)
            lga_code = _required(row, "lga_code", line_number)
            lga_name = _required(row, "lga_name", line_number)
            ward_code = _required(row, "ward_code", line_number)
            ward_name = _required(row, "ward_name", line_number)
            pu_code = _required(row, "polling_unit_code", line_number)
            pu_name = _required(row, "polling_unit_name", line_number)
            try:
                registered = int(_required(row, "registered_voters", line_number))
            except ValueError as exc:
                raise ValueError(f"CSV line {line_number}: registered_voters must be an integer") from exc
            if registered < 0:
                raise ValueError(f"CSV line {line_number}: registered_voters cannot be negative")
            latitude = _parse_optional_coordinate(row.get("latitude", ""), -90, 90, "latitude")
            longitude = _parse_optional_coordinate(row.get("longitude", ""), -180, 180, "longitude")
            if (latitude is None) != (longitude is None):
                raise ValueError(f"CSV line {line_number}: latitude and longitude must both be present or both blank")
            if state_code not in known_states or known_states[state_code].casefold() != state_name.casefold():
                raise ValueError(f"CSV line {line_number}: state code/name is not in the 37-state seed")

            try:
                connection.execute(
                    """INSERT INTO states (code, name, source_name, source_version, imported_at)
                       VALUES (?, ?, ?, ?, ?)
                       ON CONFLICT(code) DO UPDATE SET
                           source_name = excluded.source_name,
                           source_version = excluded.source_version,
                           imported_at = excluded.imported_at""",
                    (state_code, state_name, source_name, source_version, imported_at),
                )
                connection.execute(
                    """INSERT INTO lgas (code, state_code, name, is_demo) VALUES (?, ?, ?, 0)
                       ON CONFLICT(code) DO NOTHING""",
                    (lga_code, state_code, lga_name),
                )
                existing_lga = connection.execute(
                    "SELECT state_code, name FROM lgas WHERE code = ?", (lga_code,)
                ).fetchone()
                if existing_lga["state_code"] != state_code or existing_lga["name"] != lga_name:
                    raise ValueError(f"CSV line {line_number}: conflicting LGA code {lga_code}")
                connection.execute(
                    """INSERT INTO wards (code, lga_code, name, is_demo) VALUES (?, ?, ?, 0)
                       ON CONFLICT(code) DO NOTHING""",
                    (ward_code, lga_code, ward_name),
                )
                existing_ward = connection.execute(
                    "SELECT lga_code, name FROM wards WHERE code = ?", (ward_code,)
                ).fetchone()
                if existing_ward["lga_code"] != lga_code or existing_ward["name"] != ward_name:
                    raise ValueError(f"CSV line {line_number}: conflicting ward code {ward_code}")
                connection.execute(
                    """INSERT INTO polling_units
                       (code, ward_code, name, registered_voters, latitude, longitude, is_demo)
                       VALUES (?, ?, ?, ?, ?, ?, 0)
                       ON CONFLICT(code) DO UPDATE SET
                           ward_code = excluded.ward_code,
                           name = excluded.name,
                           registered_voters = excluded.registered_voters,
                           latitude = excluded.latitude,
                           longitude = excluded.longitude,
                           is_demo = 0""",
                    (pu_code, ward_code, pu_name, registered, latitude, longitude),
                )
            except sqlite3.IntegrityError as exc:
                raise ValueError(f"CSV line {line_number}: geography conflicts with existing codes: {exc}") from exc
            count += 1
    return count


def seed_database(
    path: str | Path = DEFAULT_DB,
    geography_csv: str | Path | None = None,
    source_name: str | None = None,
    source_version: str | None = None,
) -> dict[str, int]:
    if geography_csv and not source_name:
        raise ValueError("--source-name is required when importing geography")
    initialize_database(path)
    with connect_database(path) as connection:
        seed_states(connection)
        seed_demo_geography(connection)
        imported_pus = 0
        if geography_csv:
            imported_pus = import_geography_csv(
                connection, geography_csv, source_name or "", source_version
            )
        counts = {
            table: int(connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0])
            for table in ("states", "lgas", "wards", "polling_units")
        }
        counts["imported_polling_units"] = imported_pus
    return counts


def enroll_observer(path: str | Path, observer_id: str) -> str:
    if not observer_id or len(observer_id) > 64:
        raise ValueError("Observer ID must contain 1 to 64 characters")
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    initialize_database(path)
    with connect_database(path) as connection:
        connection.execute(
            """INSERT INTO observers (id, session_token_hash, active, trust_status)
               VALUES (?, ?, 1, 'TOKEN_AUTHENTICATED')
               ON CONFLICT(id) DO UPDATE SET
                   session_token_hash = excluded.session_token_hash,
                   active = 1,
                   trust_status = 'TOKEN_AUTHENTICATED'""",
            (observer_id, token_hash),
        )
    return token


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=str(DEFAULT_DB), help="SQLite database output path")
    parser.add_argument("--geography-csv", help="Authoritative hierarchy CSV; see module docstring")
    parser.add_argument("--source-name", help="Required provenance label for the supplied CSV")
    parser.add_argument("--source-version", help="Dataset edition/date, if available")
    parser.add_argument("--enroll-observer", help="Create/rotate one observer session token and print it once")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    counts = seed_database(args.db, args.geography_csv, args.source_name, args.source_version)
    LOG.info(
        "Seeded %d states, %d LGAs, %d wards, %d polling units",
        counts["states"], counts["lgas"], counts["wards"], counts["polling_units"],
    )
    if not args.geography_csv:
        LOG.warning(
            "No LGA/Ward/Polling Unit source file was supplied; those tables are empty. "
            "Do not use the database for operational location validation."
        )
    if args.enroll_observer:
        token = enroll_observer(args.db, args.enroll_observer)
        print(f"One-time observer token for {args.enroll_observer}: {token}")


if __name__ == "__main__":
    main()
