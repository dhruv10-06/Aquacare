# AquaCare

AquaCare is a smart water leakage and public water infrastructure issue reporting and management platform that connects citizens, administrators and field maintenance teams through a centralized complaint management system.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Core Features](#2-core-features)
3. [Technology Stack](#3-technology-stack)
4. [System Architecture](#4-system-architecture)
5. [Complete Application Workflow](#5-complete-application-workflow)
6. [Complaint Status Lifecycle](#6-complaint-status-lifecycle)
7. [Database Structure](#7-database-structure)
8. [API Documentation](#8-api-documentation)
9. [Project Structure](#9-project-structure)
10. [Installation and Local Setup](#10-installation-and-local-setup)
11. [Deployment](#11-deployment)
12. [Security](#12-security)
13. [Testing](#13-testing)
14. [Screenshots & Live Demo](#14-screenshots--live-demo)
15. [Future Improvements](#15-future-improvements)

---

## 1. Project Overview

Public water distribution networks frequently suffer from pipeline leakages, overflowing storage tanks, and damaged public taps. Without a structured intake and dispatch pipeline, issues reported by citizens are difficult to prioritize, track, and verify once repaired.

**AquaCare** addresses this gap by organizing water-utility maintenance into a unified, accountable workflow across three user roles:

- **Citizens** report infrastructure issues in minutes with optional photographic evidence, receive a unique tracking ID, and monitor progress through resolution—including verified repair proof.
- **Administrators** triage incoming complaints, organize maintenance workers into teams, dispatch teams with designated leaders and deadlines, and approve or reject completed repair reports.
- **Field Maintenance Workers & Team Leaders** view tasks assigned to their active teams, update work state when repairs begin, and submit completion notes alongside photographic evidence for administrative verification.

By separating work execution from report verification and preserving a chronological `status_history` for every complaint, AquaCare ensures transparent communication for citizens and operational accountability for maintenance teams.

---

## 2. Core Features

### Citizen Portal
- **Submit Complaints:** Report water-related issues with full name, 10-digit mobile number, category, location/address, and detailed description.
- **Issue Categorization:** Select from `Pipeline Leakage`, `Overflowing Water Tank`, `Damaged Public Tap`, or `Other`.
- **Flexible Photo Upload & Capture:**
  - Upload image files (`JPG`, `PNG`, `WebP`, up to 5 MB) from the device file picker or gallery.
  - Capture photos directly using the rear camera on mobile devices (`capture="environment"`).
  - Capture photos directly on laptops/desktops through an integrated webcam modal powered by `navigator.mediaDevices.getUserMedia()`, complete with live preview, capture, retake, confirmation, and file-picker fallback.
- **Unique Complaint IDs:** Receive an auto-generated reference ID (`AQ-XXXXXXXX`) upon submission with one-click copy support.
- **Complaint Tracking:** Look up any complaint by ID to view its current status, visual progress bar, assigned maintenance team, assigned workers, deadline (with overdue indicator), original photo, chronological status history, and approved completion report evidence.

### Admin Portal
- **Authenticated Dashboard:** JWT-protected administrator login and in-app password change functionality.
- **Live Statistics:** Dashboard metrics for `Total`, `Submitted`, `Under Review`, `Assigned`, `In Progress`, and `Resolved` complaints, dynamically filtered when a category filter is active.
- **Search & Multi-Criteria Filtering:** Search complaints by Complaint ID, reporter name, location, or description, and filter by any status (`Submitted`, `Under Review`, `Assigned`, `In Progress`, `Awaiting Admin Verification`, `Resolved`) or category.
- **Status & Assignment Controls:**
  - Update complaint statuses according to enforced backend transition rules (including `Under Review` without requiring immediate team assignment).
  - Assign a maintenance team, designate an active team leader from that team, and set a `YYYY-MM-DD` deadline with automatic overdue detection.
  - Permanently delete complaints through a confirmation modal, removing dependent database records atomically and performing best-effort Cloudinary asset cleanup for associated complaint and completion-report images.
- **Worker Management:** Create field worker accounts (with 10-digit phone validation and hashed passwords) and activate or deactivate worker access.
- **Team & Membership Management:** Create maintenance teams, toggle team active status, and add or remove workers within teams.
- **Work Report Verification:** Review pending completion reports submitted by team leaders (notes and evidence photos) and either **Approve** (marking the complaint `Resolved`) or **Reject** with a mandatory rejection reason (returning the complaint to `In Progress`).

### Worker Portal
- **Authenticated Worker Access:** JWT-authenticated portal that validates worker credentials and active account status on login and on every API request.
- **Team-Scoped Task Queue:** View tasks assigned to active maintenance teams the worker belongs to, with summary counts for **Leader Tasks** and **Team Tasks**.
- **Team Leader Responsibilities:** Clearly identify tasks where the signed-in worker is the designated team leader; all active members of the assigned team can start work, while only the designated team leader can submit the completion report.
- **Start Work Workflow:** Transition assigned tasks from `Assigned` to `In Progress`.
- **Completion Report Submission:** Submit completion notes and mandatory repair evidence photographs via mobile camera, desktop webcam, or file selection.
- **Rejection Feedback Tracking:** View admin rejection notices and reasons directly on `In Progress` task cards when rework is required.

---

## 3. Technology Stack

| Layer | Technology | Role in AquaCare |
|---|---|---|
| **Frontend Markup** | HTML5 | Semantic page structure and client-side `<template>` views for Citizen, Admin, and Worker portals |
| **Frontend Styling** | CSS3 | Responsive layout, design tokens, status badges, modals, and mobile breakpoints |
| **Frontend Logic** | Vanilla JavaScript | SPA view routing, Fetch API communication, form validation, and desktop webcam capture |
| **Icons & Fonts** | Material Icons Round, Inter | UI iconography and typography loaded via Google Fonts |
| **Runtime** | Node.js | Server-side JavaScript execution environment |
| **Backend Framework** | Express.js 5 (`express`) | REST API routing, middleware execution, and local static file serving |
| **Database** | Turso / LibSQL (`@libsql/client`) | SQLite-compatible cloud/local relational database with parameterized queries, batches, and write transactions |
| **Authentication** | JSON Web Tokens (`jsonwebtoken`) | Stateless role-scoped bearer tokens (`24h` expiration) for Admin and Worker sessions |
| **Password Security** | `bcryptjs` | Salted password hashing and verification for administrators and field workers |
| **File Upload Handling** | `multer` | `multipart/form-data` parsing and 5 MB file size limit enforcement |
| **Cloud Media Storage** | Cloudinary (`cloudinary`, `multer-storage-cloudinary`) | Persistent image storage for citizen complaint photos and worker repair evidence |
| **Utilities** | `uuid`, `dotenv`, `cors` | Unique complaint ID generation, environment variable loading, and CORS headers |
| **Hosting & Deployment** | Vercel | Static frontend hosting and serverless Node.js API deployment via `vercel.json` |

---

## 4. System Architecture

AquaCare follows a decoupled client-server architecture where a static single-page frontend communicates with an Express REST API over HTTP, backed by Turso (LibSQL) for relational persistence and Cloudinary for image storage.

### Request & Data Flow

`Frontend (Browser)` → `Backend API (Express.js)` → `Database (Turso / LibSQL) & Media Storage (Cloudinary)` → `Backend JSON Response` → `Frontend DOM Update`

- **Communication Protocol:** The frontend issues `fetch()` requests to same-origin `/api/*` endpoints. Standard actions send and receive `application/json`, while photo-bearing citizen submissions and worker completion reports use `multipart/form-data`.
- **Authentication:** Protected `/api/admin/*` and `/api/worker/*` endpoints require an `Authorization: Bearer <token>` header verified by middleware before reaching route handlers.

### Architecture Diagram

```mermaid
flowchart LR
    subgraph Client["Frontend (public/)"]
        HTML["index.html + style.css"]
        APP["app.js (Citizen & Admin UI, Webcam)"]
        WORKER["worker.js (Worker UI)"]
    end

    subgraph Backend["Backend API (server/)"]
        SRV["server.js (Express App)"]
        AUTH["middleware/auth.js (JWT & Role Guards)"]
        RC["routes/complaints.js"]
        RA["routes/admin.js"]
        RW["routes/worker.js"]
        DBSETUP["db/setup.js (Client & Schema Setup)"]
    end

    subgraph External["External Services"]
        TURSO[("Turso / LibSQL Database")]
        CLOUD[("Cloudinary Media Storage")]
    end

    HTML --> APP
    HTML --> WORKER
    APP -->|"HTTP JSON / FormData"| SRV
    WORKER -->|"HTTP JSON / FormData"| SRV

    SRV --> RC
    SRV --> RA
    SRV --> RW
    RA --> AUTH
    RW --> AUTH

    RC --> DBSETUP
    RA --> DBSETUP
    RW --> DBSETUP

    DBSETUP -->|"@libsql/client"| TURSO
    RC -->|"multer-storage-cloudinary"| CLOUD
    RW -->|"multer-storage-cloudinary"| CLOUD
```

### Component Responsibilities

| File | Responsibility |
|---|---|
| `public/index.html` | Defines the navbar, page container, webcam capture modal, and `<template>` blocks for Home, Report, Confirmation, Track, Admin Login/Dashboard, and Worker Login/Dashboard views. |
| `public/style.css` | Implements the AquaCare design system, responsive grids, status badge styles, modals, toast notifications, and mobile layouts. |
| `public/app.js` | Manages SPA navigation, complaint submission, desktop webcam capture (`getUserMedia` + canvas), complaint tracking, admin authentication (`sessionStorage`), dashboard filtering, team/worker management, complaint deletion, and report verification. |
| `public/worker.js` | Extends navigation for the Worker Portal, manages worker authentication (`localStorage`), renders team-assigned tasks, triggers task start, and handles completion report submission with camera/webcam/file uploads. |
| `server/server.js` | Loads environment variables, applies security headers and rate limiters, initializes the Express app and database client, mounts `/api/complaints`, `/api/admin`, `/api/worker`, and `/api/health`, handles API/upload errors centrally, serves static assets locally, and exports the app for Vercel. |
| `server/db/setup.js` | Creates and caches the `@libsql/client` instance (`getDatabase`) and runs idempotent table creation, column migrations, and initial admin seeding (`initializeDatabase`). |
| `server/middleware/auth.js` | Provides `authenticateAdmin` (verifies JWT and rejects worker tokens) and `authenticateWorker(db)` (verifies JWT with `role === 'worker'` and checks active status in the `workers` table). |
| `server/middleware/security.js` | Sets HTTP security headers (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `HSTS` over HTTPS) and provides configurable IP rate limiting. |
| `server/routes/complaints.js` | Handles public complaint submission with image validation/Cloudinary upload and initial `Submitted` history logging, plus public complaint tracking with status history and approved completion evidence. |
| `server/routes/admin.js` | Handles admin login, password updates, complaint search/filtering, status/team/leader/deadline updates, complaint deletion with Cloudinary image cleanup, pending report review, approval/rejection transactions, dashboard statistics, and worker/team CRUD. |
| `server/routes/worker.js` | Handles worker login, team-scoped task retrieval, starting assigned work, and designated team leader completion report submission with Cloudinary upload and rollback cleanup. |

---

## 5. Complete Application Workflow

AquaCare coordinates complaints from initial submission through verified resolution across 14 sequential steps:

```mermaid
flowchart TD
    S1["1. Citizen fills complaint form & attaches/captures photo"] --> S2["2. Frontend POSTs FormData to /api/complaints"]
    S2 --> S3["3. Backend validates fields, 10-digit phone & category"]
    S3 --> S4["4. Multer uploads photo to Cloudinary (if provided)"]
    S4 --> S5["5. Complaint record inserted into Turso"]
    S5 --> S6["6. Unique AQ-XXXXXXXX ID returned to Citizen"]
    S6 --> S7["7. Admin reviews complaint & sets Under Review (optional)"]
    S7 --> S8["8. Admin assigns Team, Team Leader & Deadline"]
    S8 --> S9["9. Team workers view task in Worker Dashboard"]
    S9 --> S10["10. Active team member clicks Start Work (In Progress)"]
    S10 --> S11["11. Team Leader submits completion notes & photo"]
    S11 --> S12["12. Admin inspects report in Pending Verification queue"]
    S12 --> S13{"13. Admin Decision"}
    S13 -->|"Approve"| S14["14. Status becomes Resolved; Citizen views proof"]
    S13 -->|"Reject with reason"| S10
```

### Step-by-Step Breakdown

1. **Citizen submits a complaint:** In the Report Water Leakage view (`public/index.html`, `public/app.js`), the citizen enters their name, 10-digit phone number, issue category, location, and description, and optionally selects or captures a photo (via mobile camera, desktop webcam modal, or file picker).
2. **Frontend sends the complaint to the backend:** `submitComplaint()` packages the form fields and optional image file into a `FormData` payload and sends `POST /api/complaints`.
3. **Backend validates the request:** `server/routes/complaints.js` checks that `name`, `phone`, `description`, and `location` are present, enforces the 10-digit phone format (`/^\d{10}$/`), and validates `category` against the allowed categories list.
4. **Photograph is uploaded to Cloudinary:** `multer` combined with `multer-storage-cloudinary` streams the uploaded image (max 5 MB; `jpg`, `jpeg`, `png`, `webp`) directly to the `aquacare_complaints` Cloudinary folder and attaches the hosted URL at `req.file.path`.
5. **Complaint details are stored in Turso:** Inside a write transaction, the route inserts the complaint row into `complaints` (with default status `Submitted`) and records the initial `Submitted` entry in `status_history` using parameterized SQL via `@libsql/client`.
6. **Unique complaint ID is generated and returned:** The backend generates an ID formatted as `AQ-` followed by 8 uppercase UUID characters, returns HTTP `201` with `complaintId`, and the frontend displays the confirmation screen with copy and track actions.
7. **Administrator reviews the complaint:** After signing in via `POST /api/admin/login`, the administrator views incoming `Submitted` complaints on the dashboard and can move a complaint to `Under Review` (`PATCH /api/admin/complaints/:id`) without assigning a team.
8. **Administrator assigns a maintenance team, team leader and deadline:** From the complaint card, the administrator selects an active `team_id`, optionally picks an active member of that team as `leader_id`, and sets a `YYYY-MM-DD` `deadline`. Saving sends `PATCH /api/admin/complaints/:id`, automatically transitioning `Submitted` or `Under Review` complaints to `Assigned` and logging the change in `status_history`.
9. **Workers access their assigned tasks:** A worker signs in via `POST /api/worker/login` and loads `GET /api/worker/tasks`, which joins `complaints`, `teams`, and `team_memberships` to return tasks assigned to active teams the worker belongs to, flagging tasks where the worker matches `leader_id`.
10. **Worker starts the repair:** Any active member of the assigned team clicks **Start Work** on an `Assigned` task (`PATCH /api/worker/tasks/:id/start`), atomically updating the complaint status to `In Progress` and adding a `status_history` entry.
11. **Team leader submits completion notes and evidence photograph:** When repairs are complete, only the designated team leader sees and submits the completion report form (`POST /api/worker/tasks/:id/report`) with required `notes` and an evidence `image` uploaded to Cloudinary. Within a write transaction, the complaint transitions to `Awaiting Admin Verification` and a `Pending` row is created in `work_reports`.
12. **Administrator verifies the submitted report:** The Admin Dashboard loads `GET /api/admin/reports/pending` into the **Pending Verification** section. Opening **Verify Report** shows the worker's notes and repair photo.
13. **Administrator approves or rejects the work:** Submitting `PATCH /api/admin/complaints/:id/verify` runs a write transaction:
    - **Approve:** Marks the report `Approved`, updates the complaint status to `Resolved`, and records the approval in `status_history`.
    - **Reject:** Requires a rejection reason, marks the report `Rejected` with `rejection_reason`, reverts the complaint status to `In Progress`, and logs the rejection note so the team can rework and resubmit.
14. **Citizen tracks the complaint and views resolution information:** Entering the `AQ-XXXXXXXX` ID in the Track Complaint page queries `GET /api/complaints/track/:complaintId`, returning current status, visual progress bar, assigned team and workers, deadline/overdue flag, chronological `status_history`, and—once approved—the `completion_report` notes and evidence photograph.

---

## 6. Complaint Status Lifecycle

Every complaint progresses through six defined statuses enforced in `server/routes/admin.js` and `server/routes/worker.js`:

| Status | Meaning |
|---|---|
| **Submitted** | Initial state created when a citizen files a new complaint. |
| **Under Review** | Complaint is being evaluated by an administrator prior to or independently of team assignment. |
| **Assigned** | A maintenance team has been assigned to address the complaint (either manually or automatically when assigning a team from `Submitted` or `Under Review`). |
| **In Progress** | A member of the assigned team has started field work, or an admin rejected a completion report for rework. |
| **Awaiting Admin Verification** | The designated team leader has submitted completion notes and an evidence photo for administrative review. |
| **Resolved** | Terminal state reached after an administrator approves the submitted completion report. |

### Supported Status Transitions

```mermaid
stateDiagram-v2
    [*] --> Submitted: Citizen submits complaint
    Submitted --> Under_Review: Admin sets Under Review
    Submitted --> Assigned: Admin sets Assigned or assigns team
    Under_Review --> Submitted: Admin reverts to Submitted
    Under_Review --> Assigned: Admin sets Assigned or assigns team
    Assigned --> Under_Review: Admin moves to Under Review
    Assigned --> Submitted: Admin reverts to Submitted
    Assigned --> In_Progress: Worker starts work (or Admin sets In Progress)
    In_Progress --> Assigned: Admin reverts to Assigned
    In_Progress --> Awaiting_Admin_Verification: Team Leader submits report
    Awaiting_Admin_Verification --> In_Progress: Admin rejects report (or sets In Progress)
    Awaiting_Admin_Verification --> Resolved: Admin approves report
    Resolved --> [*]

    state "Under Review" as Under_Review
    state "In Progress" as In_Progress
    state "Awaiting Admin Verification" as Awaiting_Admin_Verification
```

### Transition Enforcement & History Tracking
- **Backend Validation:** `PATCH /api/admin/complaints/:id` enforces an explicit `allowedTransitions` map and rejects direct manual transitions to `Awaiting Admin Verification` (only allowed via `POST /api/worker/tasks/:id/report`), `Resolved` (only allowed via `PATCH /api/admin/complaints/:id/verify`), or any transition out of `Resolved`.
- **Automatic Assignment Transition:** When an administrator saves a valid `team_id` on a `Submitted` or `Under Review` complaint without specifying a status override, the backend automatically transitions the complaint to `Assigned`.
- **Audit Trail:** Every status change across admin updates, worker task starts, report submissions, and report verification appends a timestamped record to `status_history` within the same `db.batch` or `db.transaction` write operation.

---

## 7. Database Structure

The schema in `server/db/setup.js` defines eight tables in LibSQL / SQLite:

### Entity Relationship Diagram

```mermaid
erDiagram
    complaints ||--o{ complaint_workers : "has assigned"
    workers ||--o{ complaint_workers : "assigned to"
    teams ||--o{ complaints : "assigned to"
    workers ||--o{ complaints : "leads (leader_id) / legacy (worker_id)"
    teams ||--o{ team_memberships : "includes"
    workers ||--o{ team_memberships : "member of"
    complaints ||--o{ work_reports : "has reports"
    workers ||--o{ work_reports : "submitted by"
    admins ||--o{ work_reports : "reviewed by"
    complaints ||--o{ status_history : "logs transitions"
```

### Table Reference

| Table | Purpose | Key Columns & Relationships |
|---|---|---|
| `complaints` | Stores citizen complaint records, assignments, deadlines, and current status. | `id` (PK), `complaint_id` (unique `AQ-...`), `name`, `phone`, `description`, `location`, `image_path`, `category`, `status` (default `'Submitted'`), `team_id` (`FK → teams.id`), `leader_id` (`FK → workers.id`), `worker_id` (`FK → workers.id`, legacy), `assigned_team`, `legacy_assigned_team`, `deadline`, `status_updated_at`, `created_at`, `updated_at` |
| `admins` | Stores administrator login credentials. | `id` (PK), `username` (unique), `password_hash` |
| `workers` | Stores field worker profiles, credentials, and active state. | `id` (PK), `username` (unique), `password_hash`, `name`, `phone`, `is_active` (default `1`) |
| `teams` | Stores maintenance teams available for dispatch. | `id` (PK), `name`, `is_active` (default `1`), `created_at` |
| `team_memberships` | Many-to-many join table linking workers to maintenance teams. | `team_id` (`FK → teams.id`), `worker_id` (`FK → workers.id`), `created_at`; composite PK `(team_id, worker_id)` |
| `complaint_workers` | Many-to-many join table associating specific workers with a complaint. | `complaint_id` (`FK → complaints.id`), `worker_id` (`FK → workers.id`); composite PK `(complaint_id, worker_id)` |
| `work_reports` | Stores completion reports submitted by team leaders and admin review outcomes. | `id` (PK), `complaint_id` (`FK → complaints.id`), `worker_id` (`FK → workers.id`), `notes`, `image_path`, `status` (`Pending` / `Approved` / `Rejected`), `rejection_reason`, `created_at`, `reviewed_at`, `reviewer_id` (`FK → admins.id`) |
| `status_history` | Chronological audit log of status transitions for each complaint. | `id` (PK), `complaint_id` (`FK → complaints.id`), `status`, `notes`, `created_at` |

---

## 8. API Documentation

All API endpoints are mounted under `/api` in `server/server.js`.

### Health-Check API

| Method | Endpoint | Purpose | Auth Required |
|---|---|---|---|
| `GET` | `/api/health` | Verify that the Express server is running. | Public |

### Complaint APIs (`server/routes/complaints.js`)

| Method | Endpoint | Purpose | Auth Required |
|---|---|---|---|
| `POST` | `/api/complaints` | Submit a new water leakage complaint (`multipart/form-data` with optional `image` uploaded to Cloudinary) and return the generated `complaintId`. | Public |
| `GET` | `/api/complaints/track/:complaintId` | Fetch complaint details, overdue status, assigned team and workers, chronological `status_history`, and approved `completion_report` evidence. | Public |

### Admin APIs (`server/routes/admin.js`)

| Method | Endpoint | Purpose | Auth Required |
|---|---|---|---|
| `POST` | `/api/admin/login` | Authenticate an administrator and return a 24-hour JWT. | Public |
| `GET` | `/api/admin/complaints` | List complaints with optional `search`, `status`, and `category` query filters and attached `worker_ids`. | Admin JWT |
| `PATCH` | `/api/admin/complaints/:id` | Update complaint status (validated transitions), `team_id`, `worker_ids`, `leader_id`, and `deadline` atomically. | Admin JWT |
| `DELETE` | `/api/admin/complaints/:id` | Permanently delete a complaint, remove dependent database records atomically, and clean up associated Cloudinary images. | Admin JWT |
| `GET` | `/api/admin/reports/pending` | Retrieve all `Pending` completion reports with complaint, team, submitter, and assigned worker details. | Admin JWT |
| `PATCH` | `/api/admin/complaints/:id/verify` | Approve or reject (`action: "Approve" \| "Reject"`, `reason` required on reject) a pending completion report for a complaint in `Awaiting Admin Verification`. | Admin JWT |
| `GET` | `/api/admin/stats` | Retrieve complaint counts (`total`, `submitted`, `underReview`, `assigned`, `inProgress`, `resolved`), optionally filtered by `category`. | Admin JWT |
| `POST` | `/api/admin/change-password` | Verify current password and update the signed-in administrator's hashed password. | Admin JWT |
| `GET` | `/api/admin/workers` | List all field workers (excluding password hashes). | Admin JWT |
| `POST` | `/api/admin/workers` | Create a new field worker account with 10-digit phone validation and bcrypt password hash. | Admin JWT |
| `PATCH` | `/api/admin/workers/:id` | Activate or deactivate a worker account (`is_active`). | Admin JWT |
| `GET` | `/api/admin/teams` | List all maintenance teams. | Admin JWT |
| `POST` | `/api/admin/teams` | Create a new maintenance team. | Admin JWT |
| `PATCH` | `/api/admin/teams/:id` | Activate or deactivate a maintenance team (`is_active`). | Admin JWT |
| `GET` | `/api/admin/teams/:id/members` | List workers belonging to a specific team. | Admin JWT |
| `POST` | `/api/admin/teams/:id/members` | Add a worker (`worker_id`) to a team. | Admin JWT |
| `DELETE` | `/api/admin/teams/:id/members/:workerId` | Remove a worker from a team. | Admin JWT |
| `GET` | `/api/admin/team-memberships` | Fetch all `(team_id, worker_id)` membership pairs. | Admin JWT |

### Worker APIs (`server/routes/worker.js`)

| Method | Endpoint | Purpose | Auth Required |
|---|---|---|---|
| `POST` | `/api/worker/login` | Authenticate an active worker and return a 24-hour JWT (`role: "worker"`). | Public |
| `GET` | `/api/worker/tasks` | List tasks assigned to active teams the worker is a member of, including `is_team_leader`, `responsible_workers`, and latest `rejection_reason` for `In Progress` tasks. | Worker JWT (Active) |
| `PATCH` | `/api/worker/tasks/:id/start` | Transition an `Assigned` task belonging to the worker's active team to `In Progress`. | Worker JWT (Active) |
| `POST` | `/api/worker/tasks/:id/report` | Submit completion `notes` and mandatory `image` (`multipart/form-data` uploaded to Cloudinary) as the designated `leader_id`, transitioning the complaint to `Awaiting Admin Verification`. | Worker JWT (Active + Designated Team Leader) |

---

## 9. Project Structure

```text
Aquacare/
├── .gitignore                        # Excludes dependencies, .env, local DBs, uploads, and backups
├── README.md                         # Project documentation
├── vercel.json                       # Vercel static + Node serverless build and routing configuration
├── public/
│   ├── index.html                    # Application shell, templates, modals, and webcam interface
│   ├── style.css                     # Design tokens, layout rules, component styles, and responsive breakpoints
│   ├── app.js                        # Citizen portal, webcam capture, complaint tracking, and Admin dashboard logic
│   └── worker.js                     # Worker authentication, task queue, and report submission logic
└── server/
    ├── package.json                  # Backend dependencies and startup scripts
    ├── server.js                     # Express application entry point and Vercel export
    ├── db/
    │   └── setup.js                  # LibSQL client initialization, schema setup, and idempotent migrations
    ├── middleware/
    │   ├── auth.js                   # JWT verification and Admin / active Worker authorization guards
    │   └── security.js               # Security response headers and IP-based rate limiters
    └── routes/
        ├── complaints.js             # Public complaint submission and tracking routes
        ├── admin.js                  # Admin authentication, complaint management, verification, worker/team routes
        └── worker.js                 # Worker authentication, task start, and completion report routes
```

---

## 10. Installation and Local Setup

### Prerequisites

- **Node.js** (v18+ recommended, with ES/fetch support and `--watch` support for `npm run dev`)
- **npm**
- A **Turso** database URL and auth token (or a local `file:` LibSQL URL for local development)
- A **Cloudinary** account for complaint and repair evidence image uploads

### 1. Clone and Install Dependencies

```bash
git clone https://github.com/dhruv10-06/Aquacare.git
cd Aquacare
cd server
npm install
```

### 2. Configure Environment Variables

Create a `.env` file inside the `server/` directory with the following variables:

```env
TURSO_DATABASE_URL=<your-turso-or-libsql-url>
TURSO_AUTH_TOKEN=<your-turso-auth-token>
JWT_SECRET=<your-jwt-signing-secret>
CLOUDINARY_CLOUD_NAME=<your-cloudinary-cloud-name>
CLOUDINARY_API_KEY=<your-cloudinary-api-key>
CLOUDINARY_API_SECRET=<your-cloudinary-api-secret>

# Optional configuration:
PORT=3000
ADMIN_SEED_PASSWORD=<initial-admin-password-for-first-setup>
CORS_ORIGIN=<comma-separated-allowed-origins>
```

> **Note:** `JWT_SECRET` is mandatory; `server/middleware/auth.js` throws an error on startup if it is missing.

### 3. Initialize the Database

`server/server.js` connects to the database via `getDatabase()` and does **not** run schema creation automatically on server startup. Before starting the server against a fresh database, initialize the tables and seed the default `admin` account separately:

```bash
# From the server/ directory
node db/setup.js
```

If the `admins` table is empty, `initializeDatabase()` creates a default administrator with username `admin` using `ADMIN_SEED_PASSWORD` (or generates a random password if `ADMIN_SEED_PASSWORD` is omitted).

### 4. Start the Application Locally

From the `server/` directory:

```bash
# Standard start
npm start

# Development auto-reload mode (Node.js watch mode)
npm run dev
```

When `NODE_ENV` is not set to `production`, Express serves both the API and the static frontend (`public/`) at `http://localhost:3000` (or the configured `PORT`).

---

## 11. Deployment

AquaCare is configured for **Vercel** deployment via `vercel.json` at the repository root:

- **Backend API Deployment:** `server/server.js` is built with `@vercel/node`. In production (`NODE_ENV === 'production'`), `server.js` skips `app.listen()` and exports the Express `app` instance for serverless execution.
- **Static Frontend Hosting:** Files under `public/**` are served via `@vercel/static`.
- **Request Routing (`vercel.json`):**
  - `/api/(.*)` routes to `/server/server.js`.
  - `/(.*)\.(js|css|png|jpg|jpeg|svg|ico)` routes directly to `/public/$1.$2`.
  - All other paths `/(.*)` fall back to `/public/index.html`.
- **Environment Configuration:** Set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `JWT_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, and `NODE_ENV=production` in the Vercel project's environment settings.
- **Database & Media Persistence:** Because serverless functions have ephemeral filesystems, persistent state is stored remotely in **Turso** (LibSQL) and uploaded images are stored in **Cloudinary** rather than local disk.

---

## 12. Security

The codebase implements the following security and data-integrity controls:

- **Password Hashing:** Admin and worker passwords are stored as salted `bcryptjs` hashes (`saltRounds = 10`), and password verification uses `bcrypt.compareSync()`.
- **JWT Authentication & Expiry:** Admin and worker login routes issue `jsonwebtoken` tokens with a `24h` expiration signed by `process.env.JWT_SECRET`.
- **Role-Based Authorization:**
  - `authenticateAdmin` verifies the JWT and rejects tokens carrying `role === 'worker'` with HTTP `403`.
  - `authenticateWorker` verifies `role === 'worker'` and checks `workers.is_active` against the database on every request so deactivated workers lose access immediately.
  - Completion report submission verifies that the authenticated worker belongs to the active assigned team and matches the complaint's designated `leader_id`.
- **Environment-Based Secrets:** Database tokens, Cloudinary credentials, and `JWT_SECRET` are loaded from environment variables via `dotenv`, and `.env` is excluded via `.gitignore`.
- **Input & State Validation:** Backend routes validate and trim required fields, enforce character length bounds, validate 10-digit phone numbers, complaint categories, `YYYY-MM-DD` calendar dates, allowed complaint status transitions, minimum 6-character admin password updates, and mandatory rejection reasons. Malformed JSON payloads and validation errors return structured JSON `400` responses without stack traces.
- **Image Upload Restrictions & Asset Cleanup:** `multer` enforces a 5 MB upload limit and MIME-type filtering (`image/jpeg`, `image/jpg`, `image/png`, `image/webp`) alongside `CloudinaryStorage` `allowed_formats`. Failed or conflicting uploads clean up orphaned Cloudinary assets automatically, and deleting a complaint (`DELETE /api/admin/complaints/:id`) performs best-effort `cloudinary.uploader.destroy()` cleanup for both complaint and `work_reports` images after atomic DB deletion.
- **HTTP Security Headers & Rate Limiting:** `server/middleware/security.js` disables `X-Powered-By`, sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Permissions-Policy` (`camera=(self)` for webcam capture), `Content-Security-Policy`, and `Strict-Transport-Security` over HTTPS. Fixed-window IP rate limiters protect `/api/*` (`300` req / 15 min), `/api/admin/login` and `/api/worker/login` (`20` req / 15 min), and `POST /api/complaints` (`30` req / 15 min), returning `429` with `Retry-After` and `X-RateLimit-*` headers.
- **Database Query Safety:** User-supplied inputs use `@libsql/client` parameterized queries (`?` placeholders), and multi-step state updates execute inside `db.batch(..., 'write')` or `db.transaction('write')` to prevent partial writes and race conditions during concurrent report submissions or verifications. (Internal `IN (...)` lookups in `admin.js` and `worker.js` are built strictly from integer `id` values previously queried from `complaints`.)

### Known Security Limitations

- **In-Memory Rate Limiter Scope:** The built-in rate limiter uses per-instance in-memory counters; across horizontally scaled serverless cold starts/instances on Vercel, limits are enforced per warm instance rather than globally in Redis.
- **Stateless Token Expiration:** JWTs remain valid for 24 hours until expiry unless the worker account is deactivated; there is no server-side token revocation list or refresh-token rotation.
- **Basic Password Length Policy:** Admin password changes require at least 6 characters without complexity rules, and worker passwords only require non-empty input.
- **CSP Inline Directives:** The Content Security Policy currently permits `'unsafe-inline'` for scripts and styles to support inline event attributes and template styles in `public/index.html`.

---

## 13. Testing

The `server/` directory contains nine standalone Node.js integration, security, and regression test scripts that run against isolated local LibSQL database files:

| Test File | What It Verifies | Execution Status |
|---|---|---|
| `server/test_stage1_db.js` | Schema initialization from a legacy table layout, `complaint_workers` and `status_history` migrations, and `initializeDatabase()` idempotency. | **Passed** (verified locally against isolated SQLite file) |
| `server/test_stage1_api.js` | Admin login, worker creation with password-hash masking, team creation/deactivation, and team membership add/duplicate/list/remove APIs. | **Passed** (verified locally against isolated SQLite file) |
| `server/test_stage2_api.js` | Single/multi-worker assignment, cross-team/inactive worker/inactive team rejection, team-change worker clearing, unassignment, calendar date validation, mixed legacy/new payload rejection, and atomic rollback on invalid worker lists. | **Passed** (verified locally against isolated SQLite file) |
| `server/test_stage2_leader_assignment.js` | Team leader validation (active & team member), leader/team assignment auto-transitioning `Submitted` → `Assigned`, ordinary member starting work vs leader-only report submission, stale leader cleanup on team switch, admin reject/approve verification, terminal `Resolved` lock, and legacy assignment preservation. | **Passed** (verified locally against isolated SQLite file) |
| `server/test_stage3_worker.js` | Worker login guards (bad credentials, deactivated account), cross-role JWT rejection, team-scoped task visibility, leader flag, task start transition and `status_history` logging, and live revocation on worker/team deactivation or membership removal. | **Passed** (verified locally against isolated SQLite file) |
| `server/test_stage4_reports.js` | Non-leader and missing-image report rejection, pending report listing, invalid verification action rejection, rejection requiring reason (`Awaiting Admin Verification` → `In Progress`), approval (`Awaiting Admin Verification` → `Resolved`), and preservation of historical reports. | **Passed** (verified locally; Cloudinary upload mocked/bypassed via direct DB report insert for verification step) |
| `server/test_stage4_reports_concurrent.js` | Concurrent report submission (`200` + `409`/`400`), single `Pending` report guarantee, orphaned upload cleanup via mocked `cloudinary.uploader.destroy`, and concurrent approve-vs-reject verification race safety. | **Passed** (verified locally with mocked `CloudinaryStorage` disk storage) |
| `server/test_stage5_transparency.js` | Public tracking output for unassigned complaints, single/multiple workers, deadline overdue calculation, chronological `status_history`, exposing only `Approved` report evidence (hiding `Pending`/`Rejected`), and zero worker phone/password leakage. | **Passed** (verified across 5 consecutive runs with clean server/DB shutdown) |
| `server/test_security_and_cleanup.js` | HTTP security headers, `X-Powered-By` suppression, malformed JSON `400` handling, unauthorized `401` checks, invalid upload MIME/size (`>5 MB`) `400` rejection, full 9-step lifecycle including initial `Submitted` history and `Awaiting Admin Verification` filter, complaint deletion Cloudinary asset cleanup (including external outage resilience), and rate limiter `429` + `Retry-After` headers. | **Passed** (verified locally against isolated SQLite file and stubbed Cloudinary) |

### Not Executed in Automated Tests

- **Live External Integrations:** End-to-end uploads against live **Cloudinary**, remote **Turso** cloud endpoints, and live **Vercel** serverless deployment were not executed in the offline test environment.
- **Browser UI / Webcam End-to-End:** Citizen webcam capture (`getUserMedia`), mobile camera file inputs, and interactive Admin/Worker DOM flows are not covered by headless browser tests.

---

## 14. Screenshots & Live Demo

### Screenshots

Add captures of the running application under a `docs/screenshots/` directory (or link hosted images) before publishing to your portfolio:

| View | Recommended Capture | Placeholder |
|---|---|---|
| **Citizen Home & Reporting** | Landing page and complaint form with category selector and photo upload area | `<!-- Add screenshot: docs/screenshots/citizen-report.png -->` |
| **Desktop Webcam Capture** | Live webcam modal with capture/retake/confirm controls | `<!-- Add screenshot: docs/screenshots/webcam-capture.png -->` |
| **Complaint Tracking** | Track result card showing progress tracker, status history, and approved repair proof | `<!-- Add screenshot: docs/screenshots/track-complaint.png -->` |
| **Admin Dashboard** | Statistics cards, search/filters, pending report verification queue, and team/leader assignment controls | `<!-- Add screenshot: docs/screenshots/admin-dashboard.png -->` |
| **Worker Dashboard** | Team task cards with Designated Team Leader badge, Start Work button, and Completion Report modal | `<!-- Add screenshot: docs/screenshots/worker-dashboard.png -->` |

### Live Demo

- **Live Application:** [https://aquacare-server.vercel.app](https://aquacare-server.vercel.app)
- **API Health Check:** [https://aquacare-server.vercel.app/api/health](https://aquacare-server.vercel.app/api/health)
- **GitHub Repository:** [https://github.com/dhruv10-06/Aquacare](https://github.com/dhruv10-06/Aquacare)

---

## 15. Future Improvements

The following enhancements are potential next steps and are **not currently implemented**:

- **Geolocation & Interactive Map Pinning:** Capture GPS coordinates or interactive map pins during complaint submission alongside text addresses.
- **Automated Notifications:** Send SMS or email alerts to citizens and maintenance workers upon assignment, report rejection, or resolution.
- **Distributed Rate Limiting & Token Revocation:** Back rate limiting with a shared store (e.g., Upstash/Redis) across serverless instances and add refresh-token rotation or server-side JWT revocation.
- **Analytics & SLA Reporting:** Export maintenance turnaround metrics, team performance summaries, and recurring hotspot reports from the Admin Dashboard.
