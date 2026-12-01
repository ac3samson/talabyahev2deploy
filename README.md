# TalaByahe

Provincial bus ticketing system for capstone research: **admin web portal**, **REST API + PostgreSQL**, and **Android conductor app** with Bluetooth thermal printing.

## Architecture

| App | Folder | Default port / build |
|-----|--------|----------------------|
| Admin (web) | `admin/` | `http://127.0.0.1:43123` |
| API + Postgres | `server/` | `http://127.0.0.1:43124` |
| Conductor (Android) | `conductor/` | EAS APK (custom Expo Dev Client) |

```text
Conductor phone  --HTTP-->  API / PostgreSQL  <--HTTP--  Admin website
       |
       +--Bluetooth--> Thermal printer (ESC/POS)
```

### Online vs offline

| Action | Requires internet? |
|--------|--------------------|
| Login, start/end trip, remittance, inspector live list | Yes |
| Issue ticket (during Active trip) | No — queued locally if offline |
| Print ticket / inspector report | No — Bluetooth only |
| Admin sees new tickets | Immediately when online; after sync when issued offline |

Offline issue uses the **last cached fare/discount matrix** for the active route (loaded while online). Printing works without internet once a ticket object exists on the phone.

## Prerequisites

1. Node.js LTS (v18+)
2. PostgreSQL 15+ (local URL below)
3. Expo account (for EAS APK builds)
4. Android phone + Bluetooth Classic thermal printer for printing

Default database URL:

```text
postgres://talabyahe:talabyahe@127.0.0.1:5432/talabyahe
```

## Quick start — Admin + API

```bash
npm run setup

# terminal 1
npm run dev:api

# terminal 2
npm run dev:admin
```

Admin sign-in:

- **Username:** `admin@talabyahe.ph`
- **Password:** `talabyahe14`

### Deploy seed accounts (mobile)

| ID | Name | Role | Password |
|----|------|------|----------|
| EMP-001 | Juan Dela Cruz | Conductor | `conductor14` |
| EMP-002 | Maria Santos | Conductor | `conductor14` |
| INS-001 | Pedro Reyes | Inspector | `inspector14` |
| CSH-001 | Ana Lopez | Cashier | `cashier14` |

Route retained: **R1 Cubao - Sta. Cruz**. Bus: **BUS-101** (not permanently assigned to a route).

## Quick start — Conductor Android

Printing needs a **custom APK** (EAS). Expo Go cannot use Bluetooth Classic.

```bash
# API must be reachable from the phone (LAN IP or tunnel)
npm run dev:api

cd conductor
npm install
npm run build:apk    # or build:dev
npm run start:dev    # Metro for the installed APK
```

Set `EXPO_PUBLIC_API_URL` if the phone cannot reach the Metro-derived host (example: `http://192.168.1.10:43124`).

## Android support

- **OS:** Android 8.0+ recommended; Android 12+ uses modern Bluetooth permissions
- **Stack:** Expo SDK 58, React Native 0.88, package `com.talabyahe.conductor`
- **Permissions:** Bluetooth / Connect / Scan; location on older Android for BT discovery
- **Printers:** Bluetooth Classic SPP (PT-210 / MTP-2 class)
- **Not supported in this build:** iOS; Expo Go for printing

## Project structure

```text
TalaByahe/
├── server/      # Express API + PostgreSQL schema/scripts
├── admin/       # Vite React admin portal
└── conductor/   # Expo conductor / inspector / remittance app
```

## Capstone alignment

| Objective | Where |
|-----------|--------|
| Employee onboarding, routes, fares, monitoring, reports, remittance unlock | `admin/` + `server/` |
| Trip lifecycle, auto fare, discounts, baggage, digital + physical tickets | `conductor/` + `server/` |
| Inspector boarding checks + report print | `conductor/` Inspector Mode |
| End-of-day remittance lock | `conductor/` Remittance Mode + `server/` |
| Offline ticket issue/print with later sync | `conductor/` TripContext queue |

## Useful DB commands

```bash
cd server
npm run db:setup
# Prefer deployRefresh.sql for production-like data instead of full --reset
```

Health: [http://127.0.0.1:43124/api/health](http://127.0.0.1:43124/api/health)
