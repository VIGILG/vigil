# VIGIL backend database and feed setup

## Storage

Install the backend dependencies from the repository root:

```powershell
python -m pip install -r backend\requirements.txt
```

Without `DATABASE_URL`, the API and seed script use
`backend\nigeria_electoral_offline.db` (SQLite). To use Supabase PostgreSQL,
set `DATABASE_URL` in the hosting provider's environment settings to the
project's PostgreSQL connection URI. Do not put database credentials in
frontend files or commit them. SSL is required by default unless the URI
already specifies an `sslmode`.

The API initializes all tables and indexes from `offline_schema.sql` at
startup. The same seed script selects PostgreSQL when `DATABASE_URL` is set:

```powershell
python -m backend.seed_nigeria_db
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

`/health` reports `storage: postgres` or `storage: sqlite` for the active
backend.

## Bundled geography

`nigeria_lgas.csv` contains 774 LGA names for the 36 states and FCT. Its
community-maintained source and pinned revision are recorded in
`NIGERIA_LGA_DATA_LICENSE.txt`; this is a reference list, not an INEC-certified
operational geography dataset. The seed creates one ward and polling unit for
each LGA so cascading dropdowns work immediately. Those generated records are
clearly marked `DEMO ONLY`, have zero registered voters, and must not be used
for real election reports. Import an authoritative dataset with the existing
`--geography-csv` workflow before operational use.

## Publisher headlines

`GET /api/v1/news/verified-feeds` reads RSS from BBC Africa, Al Jazeera,
Premium Times, Channels TV, and Punch Nigeria, and caches the combined response
for five minutes. Publisher inclusion is not an independent fact-check or a
guarantee that every article is accurate. Unavailable feeds are reported in
`source_errors` without preventing the other feeds from loading.

## Citizen journalism and moderation

Set `VIGIL_NEWS_ADMIN_TOKEN` in the backend environment before using
`/api/v1/admin/contributors/*` or `/api/v1/admin/journalism/*`. The token is
never included in frontend source or saved by the browser. New contributor
reports are always `PENDING`; only an authenticated human moderator can
publish or reject them. The public feed returns only `VERIFIED_PUBLISHED`
reports. Publishing creates one fixed Love Bank credit, guarded against
duplicate review. A permanent ban freezes news-revenue eligibility; restoring
an account does not unfreeze it unless the administrator explicitly requests
that action.

Media uploads are limited to 8 MiB and stored in the configured database.
Unpublished media is available only through the authenticated moderation
endpoint. Exact GPS coordinates and detailed device metadata are kept out of
the public report response; a self-reported capture-mode label is visible.
Browser timestamps, device metadata, capture-mode labels, and SHA-256
fingerprints are user/device supplied evidence and do not prove authenticity
or origin. The frontend asks for separate consent before including GPS.

## Psephology survey

`POST /api/v1/psephology/poll` accepts a voluntary preference and a
self-reported voter-status category. State and LGA are optional and require a
separate location-consent confirmation. No voter-file, name, voter ID, or
contact information is collected. `GET /api/v1/psephology/summary` publishes
raw shares and an illustrative turnout-weighted model; voluntary online
responses are self-selected and are not a representative poll or official
forecast. The `psephology.html` page explains the assumptions and limitations.
