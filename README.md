# CURRICULUM OS

Deterministic curriculum dependency governance, downstream removal impact simulation, delta violation attribution, and immutable snapshot platform backed by **MongoDB Atlas**.

---

## Core Architecture & Features

- **Pure Deterministic Graph Engine (`shared/graph.ts`)**
  - **Kahn's Topological Sort** with deterministic tie-breaking for DAG verification.
  - **Tarjan's Strongly Connected Components (SCC)** for cycle and self-dependency detection with shortest cycle path extraction.
  - **Transitive BFS Dependency Analysis** for exact upstream prerequisites and downstream impact depths (`viaPath`).
  - **Course Removal Impact Simulator** reporting all direct and transitive affected courses, impacted capstones, credits, and affected semesters.
  - **Canonical Violation Signatures & Delta Attribution** partitioning violations into `introduced`, `preExisting`, and `resolved` so pre-existing issues are **never** falsely attributed to a new change.
  - **Critical Path & Layered Layout Computation** (cycle-safe fallback so cyclic graphs still render cleanly).
- **Immutable Snapshots & Append-Only Audit Logs (`server/models.ts`)**
  - Approved and archived snapshots are protected at **three layers**: route/controller guards (`409 SNAPSHOT_IMMUTABLE`), service checks, and **Mongoose schema middleware hooks** (`save`, `findOneAndUpdate`, `updateOne`, `updateMany`, `findOneAndDelete`, `deleteOne`, `deleteMany`).
  - Canonical **SHA-256 content hashes** computed over sorted, normalized courses, edges, and credit policies, verifiable via `GET /api/snapshots/:id/verify`.
  - Append-only `AuditLog` collection with Mongoose hooks blocking updates and deletions.
- **Governance, RBAC & Optimistic Concurrency Control**
  - Real JWT authentication (`bcryptjs` password hashing, HttpOnly cookie + `Authorization: Bearer` support).
  - Roles: `AUTHOR`, `REVIEWER`, `ADMIN`. Self-registration always assigns `AUTHOR`.
  - **Separation of duties**: Proposal creators cannot self-approve their own proposals (`403 SELF_APPROVAL_FORBIDDEN`).
  - **Pre-existing warnings do not block approval**: Only newly **introduced** `ERROR`-severity violations block approval (unless overridden by `ADMIN` with explicit rationale >= 10 chars).
  - **Optimistic Concurrency Control (OCC)**: All mutable draft snapshots and proposals require `expectedRevision` and execute atomic conditional updates returning `409 CONCURRENT_MODIFICATION` on parallel conflicts.
- **Responsive React + TypeScript Frontend (`src/`)**
  - Interactive SVG topological DAG visualizer with zoom controls, critical path highlighting, cycle highlighting, and click-to-inspect upstream/downstream highlights.
  - Live Courses & Edges editor on draft snapshots (read-only lock banner on approved snapshots + OCC reload banner).
  - Server-backed Impact Simulator with one-click Change Proposal submission.
  - Snapshot version table, SHA-256 hash verifier, and structural + violation delta comparator.
  - Proposal approval queue, append-only Audit Log explorer, and ADMIN user role management.

---

## MongoDB Atlas & Environment Setup

1. Create a free or paid cluster in [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Add your IP address under **Network Access** and create a database user under **Database Access**.
3. Copy your SRV connection string (`Clusters -> Connect -> Drivers -> Node.js`).
4. Open the `.env` file in the project root (or copy from `.env.example`) and replace the placeholders:

```env
MONGODB_URI=mongodb+srv://<ATLAS_DB_USERNAME>:<ATLAS_DB_PASSWORD>@<CLUSTER_HOST>.mongodb.net/?retryWrites=true&w=majority&appName=CurriculumOS
MONGODB_DB_NAME=curriculum_os
USE_IN_MEMORY_DB=false

JWT_SECRET=<generate-with-node-crypto-randomBytes-48>
JWT_ISSUER=curriculum-os
SESSION_TTL_HOURS=24
COOKIE_SECURE=false

NODE_ENV=development
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
VITE_API_BASE_URL=/api

# --- Google Sign-In (Optional - OAuth 2.0 Web Client ID) ---
# Create in Google Cloud Console -> APIs & Services -> Credentials -> OAuth client ID (Web application)
GOOGLE_CLIENT_ID=
VITE_GOOGLE_CLIENT_ID=

SEED_ADMIN_EMAIL=admin@curriculumos.edu
SEED_ADMIN_PASSWORD=ChangeMeAdmin!2026
SEED_REVIEWER_EMAIL=reviewer@curriculumos.edu
SEED_REVIEWER_PASSWORD=ChangeMeReviewer!2026
SEED_AUTHOR_EMAIL=author@curriculumos.edu
SEED_AUTHOR_PASSWORD=ChangeMeAuthor!2026
```

Generate a strong `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> **Note:** `.env` is ignored by `.gitignore`. Never commit real credentials.
> Optional integration variables (`SENTRY_DSN`, `SMTP_*`) are documented as commented placeholders in `.env.example`.

---

## Exact Commands to Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Configure MongoDB Atlas URI and JWT_SECRET in .env

# 3. Run idempotent database migrations (creates & syncs indexes)
npm run migrate

# 4. Seed realistic demo programs (CS-BS, DS-BS), immutable v1 snapshots,
#    a v2 draft with a deliberate pre-existing credit warning, a sample proposal,
#    and 3 RBAC accounts (ADMIN, REVIEWER, AUTHOR)
npm run seed

# 5. Start API (:4000) and Vite web dev server (:5173) together
npm run dev
```

Open `http://localhost:5173` and sign in with a seeded account from `.env`:
- **ADMIN**: `admin@curriculumos.edu` / `ChangeMeAdmin!2026`
- **REVIEWER**: `reviewer@curriculumos.edu` / `ChangeMeReviewer!2026`
- **AUTHOR**: `author@curriculumos.edu` / `ChangeMeAuthor!2026`

### Production Build & Single-Server Run

```bash
npm run build
npm start
```

When `dist/` exists, the Express server on `PORT` (default `4000`) serves both `/api/*` and the compiled SPA.

---

## Verification & Actual Test Results

All checks below were executed on the final repository state:

| Check | Command | Result |
| --- | --- | --- |
| TypeScript check (web + server) | `npm run typecheck` | **PASS** (0 errors) |
| ESLint (`--max-warnings 0`) | `npm run lint` | **PASS** (0 errors, 0 warnings) |
| Automated unit & API tests | `npm test` | **PASS** (2 test files, 12/12 tests passed in 10.86s) |
| Production build (Vite + `tsc`) | `npm run build` | **PASS** (`dist/` and `dist-server/` generated) |
| MongoDB Atlas live migrate & seed | `npm run migrate` & `npm run seed` | **PASS** (2 migrations applied, 3 users / 2 programs / 3 snapshots / 1 proposal seeded on Atlas) |
| Google OAuth login UI & config | `http://localhost:4200` | **PASS** (`COOP=same-origin-allow-popups`, `googleEnabled: true`, official Google Identity Services `Continue with Google` button rendered live, 0 console errors) |

### Test Coverage Summary
- **`tests/graph.test.ts` (6 tests)**: Kahn topological sort, diamond DAG critical path, Tarjan SCC multi-node cycle detection, self-dependency detection, full transitive downstream removal impact & broken edge reporting, strict pre-existing vs introduced violation delta attribution, deterministic canonical serialization.
- **`tests/api.test.ts` (5 tests)**: Idempotent migrations & seeding, auth & RBAC guards (`401`/`403`), snapshot immutability at API (`409`) and direct Mongoose hook levels + SHA-256 verification, parallel optimistic concurrency control (`[200, 409]`), separation of duties (`403 SELF_APPROVAL_FORBIDDEN`), pre-existing warning non-blocking approval, terminal state guards (`409`), append-only audit log immutability.

---

## Known Limitations

- **Google Sign-In Credentials**: Backend OAuth verification (`POST /api/auth/google`) and the frontend Google button are implemented. To activate live Google sign-in, add your Web OAuth Client ID to `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` in `.env` and restart the server.
- **Replace `JWT_SECRET` in `.env`**: Swap the placeholder `JWT_SECRET` with a strong random 32+ character string before production deployment.
- **Intermittent Atlas TLS Handshake**: One initial `npm run seed` attempt hit a transient OpenSSL `tlsv1 alert internal error` before succeeding cleanly on retry; `server/db.ts` includes a 3-attempt connection retry with a 20s selection timeout.
- **No Email/Notification Dispatch**: SMTP variables are optional placeholders only; approval notifications are recorded inside the UI and immutable Audit Log.
- **Bundle Size Warning**: The Vite frontend bundle emits a standard Rollup chunk-size warning (~631 kB un-gzipped, ~159 kB gzipped) because no manual code-splitting is configured yet.
- **Dependency Audit**: `npm install` reported 8 npm audit advisories (transitive dependencies; review with `npm audit` before production deployment).
