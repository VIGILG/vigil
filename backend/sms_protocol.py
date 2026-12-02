"""Bounded ASCII SMS framing and CRC-16 checked VIGIL R/S packets.

CRC and SHA-256 provide error detection and content identification, not sender
authentication. Received reports remain unverified until independent review.
"""

from __future__ import annotations

import base64
import hashlib
import re
from dataclasses import dataclass
from typing import Iterable

MAX_SMS_CHARS = 160
CHUNK_BYTES = 96
MAX_PARTS = 12
MAX_PAYLOAD_BYTES = CHUNK_BYTES * MAX_PARTS
PARTY_CODES = frozenset({"APC", "LP", "PDP", "NDC", "ADC", "APM", "PRP", "SDP", "OTH"})
SOS_THREAT_TYPES = frozenset({
    "kidnapping_abduction",
    "bandit_armed_gang",
    "highway_ambush_roadblock",
    "ballot_snatching",
    "voter_intimidation",
    "violent_attack",
    "vote_buying",
    "armed_gang",
    "intimidation",
    "roadblock",
})
# Out-of-range coordinate pair reserved for an SOS v2 packet with no GPS consent.
NO_LOCATION_E6 = (-90_000_001, -180_000_001)
_CODE = re.compile(r"^[A-Za-z0-9._-]{1,32}$")
_HEX4 = re.compile(r"^[0-9A-F]{4}$")
_HEX12 = re.compile(r"^[0-9a-f]{12}$")
_B64URL = re.compile(r"^[A-Za-z0-9_-]+$")


class ProtocolError(ValueError):
    """Raised when an SMS frame or logical packet is invalid."""


@dataclass(frozen=True)
class SmsFrame:
    packet_type: str
    message_id: str
    part_number: int
    total_parts: int
    crc16: int
    chunk: str


@dataclass(frozen=True)
class ResultPacket:
    report_id: str
    election_id: str
    polling_unit_code: str
    observer_id: str
    registered_voters: int
    accredited_voters: int
    valid_votes: int
    rejected_votes: int
    tallies: dict[str, int]
    raw: str


@dataclass(frozen=True)
class SosPacket:
    alert_id: str
    observer_id: str
    latitude: float | None
    longitude: float | None
    threat_type: str
    severity: str
    captured_at_ms: int
    raw: str


def crc16_ccitt_false(data: bytes) -> int:
    """Return CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF)."""
    crc = 0xFFFF
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    return crc


def _validate_code(value: str, field: str) -> str:
    if not _CODE.fullmatch(value):
        raise ProtocolError(f"{field} must be 1-32 ASCII letters, digits, dot, underscore, or hyphen")
    return value


def _make_payload(fields: list[str], packet_type: str) -> bytes:
    version = "2" if packet_type == "S" else "1"
    unsigned = "|".join([packet_type, version, *fields]).encode("ascii")
    payload = unsigned + f"|{crc16_ccitt_false(unsigned):04X}".encode("ascii")
    if len(payload) > MAX_PAYLOAD_BYTES:
        raise ProtocolError(f"Payload exceeds {MAX_PAYLOAD_BYTES}-byte multipart limit")
    return payload


def encode_result(
    *,
    report_id: str,
    election_id: str,
    polling_unit_code: str,
    observer_id: str,
    registered_voters: int,
    accredited_voters: int,
    valid_votes: int,
    rejected_votes: int,
    tallies: dict[str, int],
) -> list[str]:
    """Encode a result packet and return one or more <=160-char SMS frames."""
    for name, value in (
        ("registered_voters", registered_voters),
        ("accredited_voters", accredited_voters),
        ("valid_votes", valid_votes),
        ("rejected_votes", rejected_votes),
    ):
        if not isinstance(value, int) or isinstance(value, bool) or value < 0:
            raise ProtocolError(f"{name} must be a nonnegative integer")
    if accredited_voters > registered_voters:
        raise ProtocolError("accredited_voters cannot exceed registered_voters")
    if valid_votes + rejected_votes > accredited_voters:
        raise ProtocolError("valid_votes + rejected_votes cannot exceed accredited_voters")
    if not tallies and valid_votes != 0:
        raise ProtocolError("At least one positive choice tally is required")
    for code, count in tallies.items():
        if code not in PARTY_CODES:
            raise ProtocolError(f"Unsupported party code: {code}")
        if not isinstance(count, int) or isinstance(count, bool) or count < 0:
            raise ProtocolError("Tally values must be nonnegative integers")
    if sum(tallies.values()) != valid_votes:
        raise ProtocolError("Choice tally sum must equal valid_votes")

    positive_tallies = {code: count for code, count in tallies.items() if count > 0}
    tally_field = ",".join(f"{code}:{positive_tallies[code]}" for code in sorted(positive_tallies)) or "-"
    fields = [
        _validate_code(report_id, "report_id"),
        _validate_code(election_id, "election_id"),
        _validate_code(polling_unit_code, "polling_unit_code"),
        _validate_code(observer_id, "observer_id"),
        str(registered_voters),
        str(accredited_voters),
        str(valid_votes),
        str(rejected_votes),
        tally_field,
    ]
    return encode_payload(_make_payload(fields, "R"))


def encode_sos(
    *,
    alert_id: str,
    observer_id: str,
    latitude: float | None,
    longitude: float | None,
    severity: str,
    captured_at_ms: int,
    threat_type: str = "intimidation",
) -> list[str]:
    """Encode an SOS packet; coordinates are private and require consent."""
    if (latitude is None) != (longitude is None):
        raise ProtocolError("SOS coordinates must both be provided or both omitted")
    if latitude is not None and longitude is not None and (
        not -90 <= latitude <= 90 or not -180 <= longitude <= 180
    ):
        raise ProtocolError("SOS coordinates are outside valid latitude/longitude ranges")
    if severity not in {"low", "medium", "high", "critical"}:
        raise ProtocolError("severity must be low, medium, high, or critical")
    if threat_type not in SOS_THREAT_TYPES:
        raise ProtocolError("Unsupported SOS threat type")
    if not isinstance(captured_at_ms, int) or isinstance(captured_at_ms, bool) or captured_at_ms < 0:
        raise ProtocolError("captured_at_ms must be a nonnegative integer")
    lat_e6, lon_e6 = NO_LOCATION_E6 if latitude is None else (
        round(latitude * 1_000_000), round(longitude * 1_000_000)
    )
    fields = [
        _validate_code(alert_id, "alert_id"),
        _validate_code(observer_id, "observer_id"),
        str(lat_e6),
        str(lon_e6),
        threat_type,
        severity,
        str(captured_at_ms),
    ]
    return encode_payload(_make_payload(fields, "S"))


def encode_payload(payload: bytes) -> list[str]:
    """Split an already checksummed R/S payload into bounded CRC-checked frames."""
    if len(payload) > MAX_PAYLOAD_BYTES:
        raise ProtocolError(f"Payload exceeds {MAX_PAYLOAD_BYTES}-byte multipart limit")
    try:
        decoded = payload.decode("ascii")
    except UnicodeDecodeError as exc:
        raise ProtocolError("SMS payload must be ASCII") from exc
    if not decoded.startswith(("R|1|", "S|1|", "S|2|")):
        raise ProtocolError("Payload must begin with R|1| or S|1|")

    packet_type = decoded[0]
    chunks = [payload[index:index + CHUNK_BYTES] for index in range(0, len(payload), CHUNK_BYTES)]
    if not chunks or len(chunks) > MAX_PARTS:
        raise ProtocolError("Invalid SMS multipart count")
    message_id = hashlib.sha256(payload).hexdigest()[:12]
    total = len(chunks)
    frames: list[str] = []
    for part, chunk in enumerate(chunks):
        encoded = base64.urlsafe_b64encode(chunk).decode("ascii").rstrip("=")
        crc = f"{crc16_ccitt_false(encoded.encode('ascii')):04X}"
        frame = f"{packet_type}|{message_id}|{part:02d}/{total:02d}|{crc}|{encoded}"
        if len(frame) > MAX_SMS_CHARS:
            raise ProtocolError("Generated SMS frame exceeds 160 characters")
        frames.append(frame)
    return frames


def parse_frame(text: str) -> SmsFrame:
    if not isinstance(text, str) or len(text) > MAX_SMS_CHARS or not text.isascii():
        raise ProtocolError("SMS frame must be ASCII and no longer than 160 characters")
    pieces = text.split("|")
    if len(pieces) != 5:
        raise ProtocolError("Malformed SMS frame")
    packet_type, message_id, part_text, crc_text, chunk = pieces
    if packet_type not in {"R", "S"} or not _HEX12.fullmatch(message_id):
        raise ProtocolError("Unsupported packet type or invalid message ID")
    match = re.fullmatch(r"([0-9]{2})/([0-9]{2})", part_text)
    if not match:
        raise ProtocolError("Part index must use NN/NN format")
    part_number, total_parts = map(int, match.groups())
    if not 1 <= total_parts <= MAX_PARTS or part_number >= total_parts:
        raise ProtocolError("Multipart index or total is out of range")
    if not _HEX4.fullmatch(crc_text) or not chunk or not _B64URL.fullmatch(chunk):
        raise ProtocolError("Invalid frame checksum or Base64url chunk")
    if crc16_ccitt_false(chunk.encode("ascii")) != int(crc_text, 16):
        raise ProtocolError("Frame CRC-16 mismatch")
    if len(chunk) > 128:
        raise ProtocolError("Encoded frame chunk is too large")
    return SmsFrame(packet_type, message_id, part_number, total_parts, int(crc_text, 16), chunk)


def reassemble_frames(frames: Iterable[str]) -> bytes:
    parsed = [parse_frame(frame) for frame in frames]
    if not parsed:
        raise ProtocolError("No SMS frames supplied")
    first = parsed[0]
    if any(
        frame.message_id != first.message_id
        or frame.packet_type != first.packet_type
        or frame.total_parts != first.total_parts
        for frame in parsed
    ):
        raise ProtocolError("Frames belong to different packets")
    parts: dict[int, str] = {}
    for frame in parsed:
        previous = parts.get(frame.part_number)
        if previous is not None and previous != frame.chunk:
            raise ProtocolError("Conflicting duplicate SMS part")
        parts[frame.part_number] = frame.chunk
    if len(parts) != first.total_parts:
        raise ProtocolError("SMS packet is incomplete")

    encoded = "".join(parts[index] for index in range(first.total_parts))
    padding = "=" * ((4 - len(encoded) % 4) % 4)
    try:
        payload = base64.urlsafe_b64decode(encoded + padding)
    except (ValueError, base64.binascii.Error) as exc:
        raise ProtocolError("Invalid Base64url packet") from exc
    if len(payload) > MAX_PAYLOAD_BYTES:
        raise ProtocolError("Reassembled packet exceeds size limit")
    if hashlib.sha256(payload).hexdigest()[:12] != first.message_id:
        raise ProtocolError("Complete packet SHA-256 identifier mismatch")
    if not payload.startswith((b"R|1|", b"S|1|", b"S|2|")) or payload[:1].decode("ascii") != first.packet_type:
        raise ProtocolError("Frame type does not match packet type")
    _verify_payload_crc(payload)
    return payload


def _verify_payload_crc(payload: bytes) -> list[str]:
    try:
        text = payload.decode("ascii")
    except UnicodeDecodeError as exc:
        raise ProtocolError("Logical packet must be ASCII") from exc
    fields = text.split("|")
    if (
        len(fields) < 4
        or fields[0] not in {"R", "S"}
        or (fields[0] == "R" and fields[1] != "1")
        or (fields[0] == "S" and fields[1] not in {"1", "2"})
    ):
        raise ProtocolError("Unsupported logical packet")
    if not _HEX4.fullmatch(fields[-1]):
        raise ProtocolError("Missing logical packet CRC-16")
    unsigned = "|".join(fields[:-1]).encode("ascii")
    if crc16_ccitt_false(unsigned) != int(fields[-1], 16):
        raise ProtocolError("Logical packet CRC-16 mismatch")
    return fields


def decode_payload(payload: bytes) -> ResultPacket | SosPacket:
    fields = _verify_payload_crc(payload)
    if fields[0] == "R":
        if len(fields) != 12:
            raise ProtocolError("Result packet has an invalid field count")
        report_id, election_id, pu_code, observer_id = (
            _validate_code(fields[index], "result identifier") for index in range(2, 6)
        )
        numbers = [_parse_nonnegative_int(value) for value in fields[6:10]]
        registered, accredited, valid, rejected = numbers
        tallies: dict[str, int] = {}
        tally_items = [] if fields[10] == "-" else fields[10].split(",")
        for item in tally_items:
            pair = item.split(":")
            if len(pair) != 2:
                raise ProtocolError("Malformed result tally")
            code = pair[0]
            if code not in PARTY_CODES:
                raise ProtocolError(f"Unsupported party code: {code}")
            if code in tallies:
                raise ProtocolError("Duplicate choice code")
            tallies[code] = _parse_nonnegative_int(pair[1])
        if not tallies and (valid != 0 or fields[10] != "-"):
            raise ProtocolError("Result packet must include at least one choice tally")
        if accredited > registered or valid + rejected > accredited:
            raise ProtocolError("Result packet voter totals are inconsistent")
        if sum(tallies.values()) != valid:
            raise ProtocolError("Result party totals do not equal valid votes")
        normalized_tallies = {code: tallies.get(code, 0) for code in sorted(PARTY_CODES)}
        return ResultPacket(
            report_id, election_id, pu_code, observer_id, registered,
            accredited, valid, rejected, normalized_tallies, payload.decode("ascii")
        )

    if fields[0] == "S":
        if fields[1] == "2":
            if len(fields) != 10:
                raise ProtocolError("SOS v2 packet has an invalid field count")
            threat_type = fields[6]
            if threat_type not in SOS_THREAT_TYPES:
                raise ProtocolError("Invalid SOS threat type")
            severity_index, timestamp_index = 7, 8
        else:
            if len(fields) != 9:
                raise ProtocolError("SOS v1 packet has an invalid field count")
            threat_type = "intimidation"
            severity_index, timestamp_index = 6, 7
        alert_id = _validate_code(fields[2], "alert_id")
        observer_id = _validate_code(fields[3], "observer_id")
        lat_e6 = _parse_signed_int(fields[4])
        lon_e6 = _parse_signed_int(fields[5])
        if (lat_e6, lon_e6) == NO_LOCATION_E6 or (
            fields[1] == "1" and (lat_e6, lon_e6) == (0, 0)
        ):
            latitude = longitude = None
        else:
            latitude, longitude = lat_e6 / 1_000_000, lon_e6 / 1_000_000
        if latitude is not None and (
            not -90 <= latitude <= 90 or not -180 <= longitude <= 180
        ):
            raise ProtocolError("SOS coordinates are out of range")
        severity = fields[severity_index]
        if severity not in {"low", "medium", "high", "critical"}:
            raise ProtocolError("Invalid SOS severity")
        captured_at_ms = _parse_timestamp_ms(fields[timestamp_index])
        return SosPacket(
            alert_id, observer_id, latitude, longitude, threat_type, severity,
            captured_at_ms, payload.decode("ascii")
        )
    raise ProtocolError("Unsupported logical packet type")


def decode_frames(frames: Iterable[str]) -> ResultPacket | SosPacket:
    return decode_payload(reassemble_frames(frames))


def _parse_nonnegative_int(value: str) -> int:
    if not re.fullmatch(r"0|[1-9][0-9]{0,9}", value):
        raise ProtocolError("Expected a nonnegative decimal integer")
    return int(value)


def _parse_timestamp_ms(value: str) -> int:
    if not re.fullmatch(r"0|[1-9][0-9]{0,12}", value):
        raise ProtocolError("Expected a nonnegative millisecond timestamp")
    return int(value)


def _parse_signed_int(value: str) -> int:
    if not re.fullmatch(r"-?(0|[1-9][0-9]{0,8})", value):
        raise ProtocolError("Expected a bounded signed decimal integer")
    return int(value)
