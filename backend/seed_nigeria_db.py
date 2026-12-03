"""Create the local offline database and import a provenance-labelled hierarchy CSV.

CSV columns:
state_code,state_name,lga_code,lga_name,ward_code,ward_name,
polling_unit_code,polling_unit_name,registered_voters,latitude,longitude

Every row represents one polling unit. The same parent rows may repeat.
The bundled LGA names come from a pinned, MIT-licensed public dataset; generated
ward and polling-unit rows are synthetic and marked DEMO ONLY.
"""

from __future__ import annotations

import argparse
import csv
import logging
import hashlib
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT / "nigeria_electoral_offline.db"
SCHEMA_FILE = ROOT / "offline_schema.sql"
LGA_DATA_FILE = ROOT / "nigeria_lgas.csv"
LGA_DATA_SOURCE = (
    "xosasx/nigerian-local-government-areas "
    "(MIT; pinned commit 115524ab9a1c66109c3c6daea9577b0ee7fb1f76)"
)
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


class HybridRow(dict):
    def __getitem__(self, key: Any) -> Any:
        if isinstance(key, int):
            return tuple(self.values())[key]
        return super().__getitem__(key)


def _hybrid_row(cursor: Any) -> Any:
    if not cursor.description: return lambda values: values
    columns = [column.name for column in cursor.description]
    return lambda values: HybridRow(zip(columns, values))


def _qmark_to_format(query: str) -> str:
    output: list[str] = []
    quote: str | None = None
    index = 0
    while index < len(query):
        character = query[index]
        if quote:
            output.append(character)
            if character == quote:
                if index + 1 < len(query) and query[index + 1] == quote:
                    output.append(query[index + 1])
                    index += 1
                else:
                    quote = None
        elif character in {"'", '"'}:
            quote = character
            output.append(character)
        elif character == "?":
            output.append("%s")
        else:
            output.append(character)
        index += 1
    return "".join(output)


class PostgresConnection:
    def __init__(self, connection: Any):
        self._connection = connection

    def execute(self, query: str, parameters: Iterable[Any] = ()) -> Any:
        if not parameters: return self._connection.execute(query)
        return self._connection.execute(_qmark_to_format(query), parameters)

    def executemany(self, query: str, parameters: Iterable[Iterable[Any]]) -> Any:
        with self._connection.cursor() as cur:
            return cur.executemany(_qmark_to_format(query), parameters)

    def commit(self) -> None:
        self._connection.commit()

    def rollback(self) -> None:
        self._connection.rollback()

    def close(self) -> None:
        self._connection.close()

    def __enter__(self) -> PostgresConnection:
        return self

    def __exit__(self, exc_type: Any, exc_value: Any, traceback: Any) -> bool:
        try:
            if exc_type is None:
                self.commit()
            else:
                self.rollback()
        finally:
            self.close()
        return False


try:
    import psycopg

    INTEGRITY_ERRORS = (sqlite3.IntegrityError, psycopg.IntegrityError)
except ImportError:
    psycopg = None
    INTEGRITY_ERRORS = (sqlite3.IntegrityError,)


def postgres_database_url() -> str | None:
    value = os.environ.get("DATABASE_URL", "").strip()
    return value or None


def storage_backend() -> str:
    return "postgres" if postgres_database_url() else "sqlite"


def is_unique_violation(error: BaseException) -> bool:
    if getattr(error, "sqlstate", None) == "23505":
        return True
    return "UNIQUE constraint failed" in str(error)


def connect_database(path: str | Path = DEFAULT_DB) -> Any:
    database_url = postgres_database_url()
    if database_url:
        if psycopg is None:
            raise RuntimeError(
                "DATABASE_URL is set, but psycopg is unavailable. Install backend/requirements.txt."
            )
        if database_url.startswith("postgres://"):
            database_url = "postgresql://" + database_url[len("postgres://"):]
        if "sslmode=" not in database_url:
            separator = "&" if "?" in database_url else "?"
            database_url = f"{database_url}{separator}sslmode=require"
        return PostgresConnection(
            psycopg.connect(
                database_url,
                connect_timeout=10,
                row_factory=_hybrid_row, prepare_threshold=None,
            )
        )
    connection = sqlite3.connect(str(path), timeout=15, factory=ClosingConnection)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 15000")
    return connection


def initialize_database(path: str | Path = DEFAULT_DB) -> None:
    schema = SCHEMA_FILE.read_text(encoding="utf-8")
    if storage_backend() == "postgres":
        postgres_schema = schema.replace(
            "INTEGER PRIMARY KEY AUTOINCREMENT",
            "BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY",
        ).replace(" BLOB", " BYTEA")
        with connect_database(path) as connection:
            for statement in postgres_schema.split(";"):
                statement = statement.strip()
                if not statement or statement.upper().startswith("PRAGMA "):
                    continue
                connection.execute(statement)
            _migrate_demo_columns(connection, postgres=True)
        return
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with connect_database(path) as connection:
        connection.executescript(schema)
        _migrate_demo_columns(connection, postgres=False)


def _table_columns(connection: Any, table: str, postgres: bool) -> set[str]:
    if postgres:
        rows = connection.execute(
            """SELECT column_name FROM information_schema.columns
               WHERE table_schema = current_schema() AND table_name = ?""",
            (table,),
        ).fetchall()
        return {row["column_name"] for row in rows}
    return {
        row["name"] for row in connection.execute(f"PRAGMA table_info({table})")
    }


def _migrate_demo_columns(connection: Any, postgres: bool = False) -> None:
    for table in ("states", "lgas", "wards", "polling_units"):
        columns = _table_columns(connection, table, postgres)
        if "is_demo" not in columns:
            connection.execute(
                f"ALTER TABLE {table} ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0 "
                "CHECK (is_demo IN (0, 1))"
            )
    observer_columns = _table_columns(connection, "observers", postgres)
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
    poll_columns = _table_columns(connection, "psephology_polls", postgres)
    if "location_consent_confirmed" not in poll_columns:
        connection.execute(
            "ALTER TABLE psephology_polls ADD COLUMN location_consent_confirmed "
            "INTEGER NOT NULL DEFAULT 0 CHECK (location_consent_confirmed IN (0, 1))"
        )
    report_columns = _table_columns(connection, "citizen_reports", postgres)
    if "country_code" not in report_columns:
        connection.execute(
            "ALTER TABLE citizen_reports ADD COLUMN country_code "
            "TEXT NOT NULL DEFAULT 'NG' CHECK (length(country_code) = 2)"
        )
    alert_columns = _table_columns(connection, "security_alerts", postgres)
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
    connection: Any,
    source_name: str = LGA_DATA_SOURCE,
    source_version: str = "115524ab9a1c66109c3c6daea9577b0ee7fb1f76",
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


def seed_official_lgas(connection: Any) -> int:
    state_codes = {name: code for code, name in NIGERIAN_STATES}
    with LGA_DATA_FILE.open("r", encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    unique_state_names = {row["state_name"].strip() for row in rows}
    unique_lgas = {
        (row["state_name"].strip(), row["name"].strip())
        for row in rows
    }
    if len(rows) != 774 or len(unique_state_names) != 37 or len(unique_lgas) != 774:
        raise RuntimeError(
            "Bundled LGA dataset must contain 774 unique LGAs across all 37 states/FCT."
        )
    lga_rows = []
    for row in rows:
        state_name = row["state_name"].strip()
        state_code = state_codes.get(state_name)
        if state_code is None:
            raise RuntimeError(f"Bundled LGA data has an unknown state: {state_name}")
        lga_code = f"NG-LGA-{int(row['id']):04d}"
        lga_rows.append((lga_code, state_code, row["name"].strip()))
    connection.executemany(
        """INSERT INTO lgas (code, state_code, name, is_demo)
           VALUES (?, ?, ?, 0)
           ON CONFLICT(state_code, name) DO UPDATE SET is_demo = 0""",
        lga_rows,
    )
    return len(rows)


def seed_sample_geography(connection: Any) -> None:
    """Provide one clearly synthetic ward and polling unit for every official LGA."""
    connection.execute(
        """DELETE FROM polling_units
           WHERE is_demo = 1
             AND name = 'DEMO ONLY — Sample Polling Unit'
             AND code LIKE 'DEMO-PU-%'
             AND ward_code IN (
                 SELECT w.code FROM wards w
                 JOIN lgas l ON l.code = w.lga_code
                 WHERE l.code LIKE 'NG-LGA-%'
                   AND w.code LIKE 'DEMO-WARD-%'
                   AND w.name = 'DEMO ONLY — Sample Ward'
             )
             AND code NOT IN (SELECT polling_unit_code FROM pu_results)
             AND code NOT IN (
                 SELECT polling_unit_code FROM security_alerts
                 WHERE polling_unit_code IS NOT NULL
             )"""
    )
    connection.execute(
        """DELETE FROM wards
           WHERE is_demo = 1
             AND name = 'DEMO ONLY — Sample Ward'
             AND code LIKE 'DEMO-WARD-%'
             AND lga_code LIKE 'NG-LGA-%'
             AND code NOT IN (SELECT ward_code FROM polling_units)"""
    )
    for lga_code in ("DEMO-LGA-01", "DEMO-LGA-02"):
        connection.execute(
            """DELETE FROM polling_units
               WHERE ward_code IN (SELECT code FROM wards WHERE lga_code = ?)
                 AND code NOT IN (SELECT polling_unit_code FROM pu_results)
                 AND code NOT IN (
                     SELECT polling_unit_code FROM security_alerts
                     WHERE polling_unit_code IS NOT NULL
                 )""",
            (lga_code,),
        )
        connection.execute(
            """DELETE FROM wards
               WHERE lga_code = ?
                 AND code NOT IN (SELECT ward_code FROM polling_units)""",
            (lga_code,),
        )
        connection.execute(
            """DELETE FROM lgas
               WHERE code = ? AND code NOT IN (SELECT lga_code FROM wards)""",
            (lga_code,),
        )
    lgas = connection.execute(
        "SELECT code FROM lgas WHERE is_demo = 0 ORDER BY code"
    ).fetchall()
    sample_rows = [
        (
            lga["code"],
            f"SAMPLE-WARD-{lga['code']}",
            f"SAMPLE-PU-{lga['code']}",
        )
        for lga in lgas
    ]
    connection.executemany(
        """INSERT INTO wards (code, lga_code, name, is_demo)
           VALUES (?, ?, 'DEMO ONLY — Sample Ward', 1)
           ON CONFLICT(code) DO NOTHING""",
        [(ward_code, lga_code) for lga_code, ward_code, _ in sample_rows],
    )
    connection.executemany(
        """INSERT INTO polling_units
           (code, ward_code, name, registered_voters, is_demo)
           VALUES (?, ?, 'DEMO ONLY — Sample Polling Unit', 0, 1)
           ON CONFLICT(code) DO NOTHING""",
        [(pu_code, ward_code) for _, ward_code, pu_code in sample_rows],
    )


def seed_demo_geography(connection: Any) -> None:
    seed_official_lgas(connection)
    seed_sample_geography(connection)


def import_geography_csv(
    connection: Any,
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
            except INTEGRITY_ERRORS as exc:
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
        lga_count = seed_official_lgas(connection)
        seed_sample_geography(connection)
        imported_pus = 0
        if geography_csv:
            imported_pus = import_geography_csv(
                connection, geography_csv, source_name or "", source_version
            )
        counts = {
            table: int(connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0])
            for table in ("states", "lgas", "wards", "polling_units")
        }
        counts["bundled_lgas"] = lga_count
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
    parser.add_argument("--db", default=str(DEFAULT_DB), help="Local SQLite database output path; DATABASE_URL selects PostgreSQL")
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
            "Bundled LGAs are complete, but all seeded wards and polling units are synthetic DEMO ONLY "
            "samples. Import an authoritative election geography CSV before operational use."
        )
    if args.enroll_observer:
        token = enroll_observer(args.db, args.enroll_observer)
        print(f"One-time observer token for {args.enroll_observer}: {token}")


if __name__ == "__main__":
    main()
