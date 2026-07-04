# Third-Party License Inventory

Generated from lockfiles in this repository:

- `package-lock.json` (web root)
- `mobile/package-lock.json` (Expo mobile app)
- `backend/package-lock.json` (API server)

Method used: parsed each lockfile `packages` map and extracted `name`, `version`, and `license` fields.

## Web App (`/`)

- Total lockfile package entries: `355`
- License totals:
  - `MIT`: 307
  - `ISC`: 22
  - `MPL-2.0`: 11
  - `BSD-3-Clause`: 5
  - `BlueOak-1.0.0`: 4
  - `Apache-2.0`: 3
  - `CC-BY-4.0`: 1
  - `0BSD`: 1
  - `MIT AND ISC`: 1

## Mobile App (`/mobile`)

- Total lockfile package entries: `783`
- License totals:
  - `MIT`: 665
  - `ISC`: 51
  - `BSD-3-Clause`: 15
  - `Apache-2.0`: 13
  - `MPL-2.0`: 12
  - `BlueOak-1.0.0`: 9
  - `BSD-2-Clause`: 7
  - `(MIT OR CC0-1.0)`: 2
  - `Unlicense`: 2
  - `UNKNOWN`: 2
  - `Python-2.0`: 1
  - `CC-BY-4.0`: 1
  - `0BSD`: 1
  - `(BSD-3-Clause OR GPL-2.0)`: 1
  - `(BSD-2-Clause OR MIT OR Apache-2.0)`: 1

Packages flagged as `UNKNOWN` license in mobile lockfile:

- `qrcode-terminal@0.11.0`
- `requireg@0.2.2`

## Backend (`/backend`)

- Total lockfile package entries: `94`
- License totals:
  - `MIT`: 88
  - `BSD-2-Clause`: 2
  - `ISC`: 2
  - `Apache-2.0`: 1
  - `BSD-3-Clause`: 1

## Notes for Compliance

- This inventory is lockfile-based and reflects currently resolved dependency versions.
- Before release, regenerate after dependency updates.
- Investigate `UNKNOWN` entries and record upstream license URLs in this file or a NOTICE file.
