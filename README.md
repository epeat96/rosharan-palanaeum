# Rosharan Palanaeum

> **Status: Completed & Archived** — Built and operated as a production faction command portal for a three-faction [Torn.com](https://www.torn.com) alliance family. The project has since been sunsetted and is published here as a portfolio archive as-is. *(All screenshots below use synthetic data.)*

**Rosharan Palanaeum** is a full-stack web application and background ingestion platform for coordinating ranked wars, calculating and auditing multi-hundred-million-dollar war cache payouts, monitoring live multi-faction rosters, and publishing shared strategy doctrine across an allied family of factions (**Rosharan Alliance**, **Rosharan Vanguard**, and **Rosharan Citadel**).

Instead of spreadsheets, browser-stored API keys, and manual log parsing, the portal provides a single authenticated workspace backed by PostgreSQL, durable background workers, frozen versioned snapshots, and strict role-based access control.

![War Report Overview](docs/screenshots/war-overview-desktop.png)

---

## Visual Walkthrough & Feature Breakdown

### 1. Authenticated Entry & Server-Side Credential Vault
Members sign in with a scoped Torn API key rather than a password. On login, the server validates faction membership directly against Torn's API, encrypts the key at rest using **AES-256-GCM** bound to a random session ID, and issues an `HttpOnly`, `SameSite=Lax` HS256 JWT cookie. Raw API keys never enter browser storage, cookies, job rows, or logs.

![Sign-In Gate](docs/screenshots/login-desktop.png)

---

### 2. Member Command Dashboard
The dashboard gives every verified member a live snapshot of their faction's readiness—total members, online count, and hospitalized fighters—paired with bounded upstream caching and quick links into recent war reports and shared strategy guides.

![Member Dashboard](docs/screenshots/dashboard-desktop.png)

---

### 3. Durable War Data Ingestion & Versioned Report Archive
Commanders initiate war analysis by entering a **Ranked War ID** (auto-resolving official war boundaries and victory/defeat outcome from Torn) or selecting a bounded UTC interval (up to 31 days). Ingestion runs asynchronously in a dedicated background worker with per-stage checkpoints (`attacks` and `revives`), lease recovery, and shared rate-limit admission.

Saved war reports live in a searchable, sortable faction archive supporting full **revision history**, archival/restoration, and server-verified snapshot provenance.

![War Selection and Import Worker Controls](docs/screenshots/war-import-worker-desktop.png)

![Saved War Reports Archive](docs/screenshots/war-saved-reports-desktop.png)

---

### 4. War Analytics, Score Contribution Charts & Member Breakdown
Once ingested, the scoring engine (`war-metrics-v3`) computes each member's valid war score from inside ranked-war hits, verified outside chain saves, defensive hospitalizations, and offensive/defensive revives—then freezes the scoring configuration and SHA-256 hash inside the snapshot.

- **Diverging Score Deviation Chart:** Visualizes every member's performance above or below the faction mean, broken down by contribution category (war hits, outside hits, friendly/enemy revives, and defensive hospitalizations), alongside an enemy hits-taken breakdown.
- **Customizable Member Table & CSV Export:** Sortable, column-toggleable table displaying rank minimums, lost war points, share tiers, and earned shares with one-click CSV export.

![Scores Above or Below Average Chart](docs/screenshots/war-charts-desktop.png)

![Member Attacks and Score Table](docs/screenshots/war-attacks-table-desktop.png)

---

### 5. War Cache Financials & Audited Payout Reconciliation
Ranked war payouts involve real in-game liquidity and strict alliance accounting rules. The payout planner enforces policy server-side before a plan can be accepted:

- **Waterfall Calculation (`after-expenses`):** Deducts war expenses and reimbursements from gross cache-sale proceeds first, applies alliance and faction treasury cuts (automatically enforcing a `0%` alliance cut for main-alliance wars), allocates flat bonuses, and computes whole-dollar per-share distributions with explicit remainder reconciliation.
- **Immutable Plans & Audited Payment Ledger:** Accepting a payout plan freezes allocations. Opening a Torn payment link never auto-confirms a payout—leaders must explicitly click **Confirm paid**, recording the authenticated actor ID, display name, and server UTC timestamp. Reversing a status requires a written reason (1–500 characters) and passes an optimistic row-level revision check to prevent race conditions between co-leaders.

![War Cache Financial Waterfall](docs/screenshots/war-payouts-desktop.png)

![Payout Confirmation and Audit Ledger](docs/screenshots/war-payouts-ledger-desktop.png)

---

### 6. Automated War Awards (Accolades)
From the exact same frozen combat metrics, the accolades engine automatically evaluates and ranks post-war honors—highlighting top hitters, chain bonus specialists, dedicated revivers, overseas raiders, and humorous lowlights—sorted by prestige and tailored to victory or defeat outcomes.

![War Awards and Accolades](docs/screenshots/war-accolades-desktop.png)

---

### 7. Live Multi-Faction Alliance Roster
Fetches live status across all three allied factions concurrently while preserving each faction's last known good snapshot on partial failures. Leaders and members can search, filter by faction, and sort by rank, level, activity, days in faction, or name—with clear indicators for **Online/Idle/Offline**, **Okay/Hospital/Traveling**, **On Wall**, and **In Organized Crime** readiness.

![Multi-Faction Family Roster](docs/screenshots/roster-desktop.png)

---

### 8. Shared Strategy Library & Sanitized Markdown Editor
A family-wide knowledge base for combat doctrine, payout rules, revive protocols, and onboarding. Guides support full-text multi-word search, tag filtering, featured pinning, and revision metadata. Delegated editors author guides in Markdown with local draft persistence and server-side HTML sanitization (`sanitize-html`) to eliminate stored XSS.

![Strategy Guides Library](docs/screenshots/guides-library-desktop.png)

![Rendered Strategy Guide](docs/screenshots/guide-detail-desktop.png)

![Markdown Guide Editor](docs/screenshots/guide-editor-desktop.png)

---

### 9. Role-Based Access Control (RBAC) Administration
Faction **Leaders** and **Co-leaders** can delegate or revoke guide-editing rights across all three factions. Every mutation verifies live upstream authority against the database session and emits structured security audit events.

![Guide Permissions Administration](docs/screenshots/admin-permissions-desktop.png)

---

### 10. Responsive Mobile-First Design
Designed for faction members checking war status, rosters, and payout breakdowns from phones during active chains—featuring a dedicated bottom navigation bar, section jump controls, and mobile-adapted financial summaries.

| Mobile Dashboard | Mobile War Report | Mobile Payout Summary |
| :---: | :---: | :---: |
| ![Mobile Dashboard](docs/screenshots/mobile-dashboard.png) | ![Mobile War Report](docs/screenshots/mobile-war-report.png) | ![Mobile Payout Summary](docs/screenshots/mobile-payouts.png) |

---

## Core Capabilities

- **Asynchronous Data Ingestion:** Durable multi-stage background worker (`import-worker`) with paginated Torn API v2 ingestion, duplicate deduplication, faction ownership ledgers, conservative legacy-data retention, explicit cancel/retry controls, and preview-before-purge raw data cleanup.
- **Deterministic War & Payout Engine:** Pure, testable scoring (`warMetrics.ts`), accolade assignment (`accolades.ts`), and integer-safe financial waterfall calculations (`payout-calculation.ts`) with zero floating-point drift on dollar allocations.
- **Granular Role & Faction Scoping:** Family-wide access for guides and rosters, strict single-faction scoping for raw war events, reports, and payouts, Commander+ gates for war imports and report creation, and Leader/Co-leader gates for permission delegation and data purges.
- **Versioned Snapshots & Concurrency Control:** Stable UUID report identities decoupled from mutable display names, immutable historical revision logs, and optimistic revision checks on report edits, restores, and payment confirmations.
- **Atmospheric, Accessible UI:** Custom dark/gold "Armored Archive" theme with optional pointer/particle effects, a distraction-free background viewer, reduced-motion support, translucent layout-matched loading skeletons, keyboard-accessible tables, and WCAG-tested mobile/desktop viewports.

---

## Architecture & Security Engineering

```text
Browser ──▶ Traefik (HTTPS) ──▶ Astro SSR + React Islands (Node standalone)
                                  ├──▶ Private Middleware & Session/RBAC Guards
                                  ├──▶ Bounded Torn API Client (shared DB rate admission) ──▶ api.torn.com
                                  └──▶ Drizzle ORM + pg (DML-only runtime role) ──▶ PostgreSQL 16
                                                                                         ▲
Background Import Worker (separate container, same runtime image, lease-based polling) ──┘
One-Shot Deployment Migrator (separate migration image, owner DB role, atomic ledger)  ──┘
```

### Standout Engineering & Security Decisions

| Area | Engineering Choice |
| :--- | :--- |
| **Least-Privilege Database Roles** | Production strictly separates the schema-owning deployment role (`MIGRATION_DATABASE_URL`, used only by the one-shot migrator) from the application's DML-only runtime role (`DATABASE_URL`), which cannot run DDL or alter schema. |
| **Server-Side Credential Encryption** | User Torn API keys are encrypted at rest with **AES-256-GCM** using an independent 32-byte `SESSION_ENCRYPTION_KEY`, with built-in zero-downtime key rotation (`SESSION_ENCRYPTION_PREVIOUS_KEYS`, up to 3 prior keys) and automatic expiry purges. |
| **Revocable Sessions + Nonce-Bound JWTs** | HS256 JWT cookies (`rosharan_jwt`) are never treated as standalone authority. Every private request validates the live database session and bearer nonce hash, enforces 7-day absolute / 12-hour idle limits, refreshes Torn membership/rank within a 5-minute window, and requires fresh upstream proof for sensitive mutations. |
| **Durable Checkpointed Background Worker** | Long-running war imports execute outside HTTP request lifecycles in a separate `import-worker` container with lease tokens (`lease_token`, `lease_until`), automatic crash recovery, graceful drain on shutdown, and a PostgreSQL-backed shared admission controller coordinating Torn API rate budgets across both web and worker processes. |
| **Snapshot Provenance & Optimistic Concurrency** | Report snapshots embed a server-owned `snapshot_trust` column (`server-generated` vs. read-only `legacy-unverified`) and a SHA-256 hash of the canonical scoring config—forged client JSON cannot promote trust. Report updates, archives, and individual payout confirmations enforce optimistic revision checks inside PostgreSQL transactions with row locks. |
| **Strict Content Security Policy & Sanitization** | Astro's compiled script-hash CSP runs in `enforce` mode by default (with a `report-only` canary option and `/api/csp-report` ingestion). All user-authored Markdown guides are sanitized server-side (`sanitize-html`) with protocol-relative URL blocking, and all private responses set `Cache-Control: private, no-store` and `Vary: Cookie`. |
| **Hardened Container Runtime** | Both web and worker containers run as non-root with `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, bounded `/tmp` tmpfs, strict CPU/memory/PID limits, isolated internal DB networks, and SHA-256-pinned base images and tooling digests. |
| **Verification & Supply-Chain CI** | Backed by a **~510-file test suite** (unit tests, PostgreSQL transaction/rollback/locking tests, authorization & route contract suites, CSP & accessibility checks, deployment/backup/restore drills, and Playwright browser smoke tests across both root `/` and subpath `/palanaeum/` builds), alongside GitHub Actions security gates running **Trivy** vulnerability scans, **CycloneDX SBOM + BuildKit provenance** generation, `npm audit`, and **Gitleaks** git-history secret scanning. |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Astro 7 (SSR + Islands), React 19, TypeScript, Tailwind CSS 4, DaisyUI 5, Recharts, Astro Icon (`game-icons`) |
| **Backend & Auth** | Astro Node Standalone Adapter (Node.js 22), `jose` (HS256 JWT), Node `crypto` (AES-256-GCM), `marked` + `sanitize-html` |
| **Database & Migrations** | PostgreSQL 16, Drizzle ORM, `pg` connection pooling, transactional SQL migrations |
| **Background Processing** | Dedicated Node.js `import-worker` with PostgreSQL lease queues & shared rate-limit admission tables |
| **Testing** | Node native test runner (`node:test`), `tsx`, Playwright Chromium, disposable PostgreSQL 16 Docker harnesses |
| **Containers & CI Security** | Multi-stage Docker builds (`runtime` + `migration` targets), Docker Compose, Traefik, GitHub Actions, Trivy, BuildKit SBOM/Provenance, Gitleaks |
