# Attendance & Workforce Management System

MERN application built to the supplied 13-page specification.

## Included
- Employee and administrator portals with role-based navigation.
- Short-lived JWT access tokens, rotating opaque refresh tokens in HttpOnly cookies, bcrypt password hashing, logout/revocation.
- Server-generated attendance timestamps, fresh GPS capture, Haversine geofence validation, accuracy/freshness checks, idempotency keys, one-open-session enforcement.
- Employee dashboard/history/correction requests.
- Admin dashboard, employee directory, attendance filtering, office/shift management, correction approvals, audited manual corrections, CSV exports and audit log.
- Super-admin bootstrap seed; first-login password change.
- Responsive React + Tailwind UI.

## Requirements
- Node.js 20+
- MongoDB replica set recommended (transactions used for sensitive multi-document operations; Atlas supports this).
- HTTPS in production (required for secure refresh cookies and geolocation).

## Setup
1. Copy `backend/.env.example` to `backend/.env` and fill every required value.
2. `cd backend && npm install`
3. `npm run seed:admin` (run once in a controlled environment)
4. `npm run dev`
5. In another terminal: `cd frontend && npm install`
6. Copy `frontend/.env.example` to `frontend/.env`, set the API URL, then `npm run dev`.

Frontend default: http://localhost:5173
Backend default: http://localhost:5000

## Production
- Set `NODE_ENV=production`, `COOKIE_SECURE=true`, `FRONTEND_ORIGIN` to the exact HTTPS frontend origin, and deploy behind HTTPS.
- Use a strong unique `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (32+ random bytes each).
- Use a MongoDB replica set/Atlas, configure backups, monitoring, alerting, and log retention.
- Run `npm run seed:admin` only as an operator command. Remove/rotate `ADMIN_PASSWORD` after bootstrap.
- Configure offices and shifts in the Super Admin portal before employee punching.
- Add employees using the admin employee form; assign an office and shift.
- Geolocation only works in secure contexts (localhost or HTTPS).

## Important policy notes
Browser GPS is a risk-reduction signal, not proof of identity or guaranteed anti-spoofing. No background tracking is performed. Coordinates are captured only when an employee explicitly punches in/out. Optional selfie/biometric collection is intentionally not included. Location access should be disclosed and retained according to your organisation's policy and applicable law.

## Operational limitations / deployment checklist
This is a complete functional application foundation, but production readiness also depends on your environment and organisation policy. Before real payroll use, test with your actual shifts, overnight schedules, leave rules, break policy and geofence sites; configure MongoDB backups/restore drills, TLS, monitoring, alerting, retention, and an email/password-reset provider. Payroll salary calculation and statutory deductions are intentionally out of scope per specification.

## Tests
Run `cd backend && node --test` for core geofence-distance, duration and CSV-safety unit tests.

## Optional Docker setup
The included compose file starts MongoDB, API and Nginx frontend. For compose, set `MONGODB_URI=mongodb://mongo:27017/attendance_workforce` in `backend/.env`; build-time `VITE_API_URL` must be reachable from the user's browser (for example `http://localhost:5000/api` for local testing). Run `docker compose up --build`. For a real production deployment, use managed MongoDB with backups and TLS rather than the local Mongo container.
