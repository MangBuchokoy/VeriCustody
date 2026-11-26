# VeriCustody

**QR + PNPKI Document Verification & Chain-of-Custody Portal for Philippine Government Offices**

VeriCustody bridges Philippine National Public Key Infrastructure (PNPKI) digital signatures with physical and hybrid document routing. Records personnel stamp a tamper-evident QR verification seal onto draft PDFs *before* external `.p12` signing, inspect cryptographic signatures directly in the browser, record an append-only chain-of-custody ledger, and provide zero-login smartphone QR verification for recipients and auditors—aligned with **R.A. 8792** (Electronic Commerce Act) and **R.A. 10173** (Data Privacy Act).

---

## The Problem to Be Solved

Public-sector offices routinely operate in a hybrid paper-and-digital workflow where official memoranda, clearances, resolutions, and endorsements are drafted digitally, signed with PNPKI certificates, printed or transmitted across units, and logged manually in physical receiving notebooks. This creates five recurring operational gaps:

1. **Lost Cryptographic Trust Once Printed or Forwarded:** A printed or re-scanned PDF strips away digital signature metadata, leaving external recipients and auditors with no fast way to tell whether a document is authentic or altered.
2. **Post-Signing QR Stamping Invalidates Signatures:** Adding a QR code *after* a signatory applies a PNPKI `.p12` certificate modifies the PDF bytes and immediately breaks the PKCS#7 `/ByteRange` signature digest.
3. **Privacy Exposure on Confidential Documents:** Public QR verification links on restricted or confidential records risk exposing sensitive titles, signatories, or audit details to anyone who scans the page unless access is gated.
4. **Fragmented Physical Receiving Logbooks:** Routing accountability is scattered across handwritten receiving slips, making handoff timelines slow to audit and prone to undocumented edits.
5. **Internal Staff Metadata Leakage:** Public verification views often over-expose internal encoder emails, user IDs, or long cryptographic hex strings that clutter mobile screens and violate least-privilege data minimization.

---

## Why This Works

VeriCustody solves these constraints through workflow order and deliberate separation of concerns:

- **Seal Before Signing (Cryptographically Sound Order):** VeriCustody embeds the QR verification footer, tracking ID, and optional PIN notice onto the draft PDF in Stage 2 *before* the signatory applies their PNPKI certificate externally. The signatory's `.p12` signature in Stage 3 therefore covers both the document body and the QR seal itself.
- **Browser-Native PDF & PKCS#7 Processing:** PDF stamping (`pdf-lib`, `qrcode`) and PKCS#7 `/ByteRange` + `/Contents` X.509 certificate inspection (`node-forge`, Web Crypto SHA-256) run directly in the client browser without sending sensitive `.p12` private keys or unsigned documents to third-party signing servers.
- **Zero-Login Public Verification with Strict Privacy Controls:** Anyone scanning a QR code on a smartphone lands directly on `#/verify/[tracking_id]` without creating an account. For `PIN_PROTECTED` records, all sensitive metadata (title, signatory, serial number, SHA-256 hash, and custody timeline) remains redacted behind a 6-digit PIN gate. Long certificate serials and 64-character SHA-256 digests sit inside a collapsible **"Cryptographic & Audit Details"** drawer, and internal staff emails (`created_by` / `logged_by`) are stripped from the public timeline in favor of unit-level attribution (`Logged by <Office>`).
- **Append-Only Chain-of-Custody with Correction Notes:** Once a signed PDF is verified, the cryptographic record is locked (`VERIFIED_ACTIVE`), and subsequent receiving/routing events are recorded as immutable custody entries with optional receiving logbook photo proof and formal correction notes rather than silent overwrites.
- **Pluggable Persistence Boundary:** Metadata and document blobs are abstracted behind `src/services/storageService.ts` (`localStorage` + `IndexedDB` out-of-the-box for zero-backend evaluation, ready to swap to Supabase, Cloud SQL, or object storage for multi-device production deployments).

---

## Its Significance

- **Operationalizes R.A. 8792 & R.A. 10173:** Combines verifiable PNPKI electronic signatures (R.A. 8792) with data-minimization safeguards, PIN-gated confidential disclosures, and unit-only public attribution (R.A. 10173).
- **Eliminates Verification Friction:** External agencies, citizens, and auditors verify authenticity and download the original signed PDF in seconds by scanning a QR code—no portal registration required.
- **Enforces Single-Office Accountability:** Every draft creation, signed PDF upload, custody handoff, correction note, and access-list change is attributed to an authenticated office account (`ADMIN` or `STAFF`) and surfaced in an office-wide Audit & Correction Log.
- **Preserves Existing Signing Habits:** Signatories continue signing PDFs using their standard government-issued PNPKI `.p12` workflow (e.g., Adobe Acrobat or desktop signing tools); VeriCustody validates the resulting signed PDF rather than forcing a proprietary key-custody model.

---

## How AI & Workflow Design Reduce Government Red Tape

Bureaucratic delays in government offices rarely happen because rules exist—they happen because staff spend hours manually reading long routing histories, retyping endorsement remarks, chasing missing attachments, and verifying whether a document is genuine before acting on it. VeriCustody combines deterministic cryptographic verification with targeted AI assistance to cut friction without sacrificing public accountability.

### Built Into VeriCustody Today: AI Document & Custody Brief
Inside the Document Workspace (`POST /api/ai/analyze-document`), records personnel can generate a structured **AI Document & Custody Brief** or ask direct questions about any record's history using a built-in deterministic compliance analyzer (with optional OpenAI-compatible or local LLM endpoint support):
- **Instant Executive Context:** Summarizes the document status, assigned Person in Charge, and multi-office handoff history in 2–3 sentences so incoming officers do not have to piece together paper folders or long email threads.
- **Automated R.A. 8792 & R.A. 10173 Sanity Check:** Flags whether PNPKI verification and PIN-protection rules align with the document's sensitivity before release.
- **Next Recommended Action & One-Click Routing Remark:** Proposes the next concrete step and drafts a formal transmittal remark ready to paste into the Chain-of-Custody ledger—saving clerical drafting time while keeping a **human-in-the-loop** (AI never writes to the official custody log automatically).

### Practical AI Ideas to Cut Government Red Tape Further
VeriCustody's architecture provides a clean foundation for additional low-risk, high-impact public-sector automation:
1. **Zero-Re-Encoding Intake (Draft PDF Pre-Fill):** Automatically extract title, reference/control number, document type, and signatory name when a staff member uploads a draft PDF in Stage 1, eliminating repetitive manual typing at the receiving desk.
2. **R.A. 11032 (Ease of Doing Business) SLA & Bottleneck Alerts:** Track how long a record sits in `DRAFT_STAMPED` or `IN_TRANSIT` and use AI summaries to highlight stalled endorsements before statutory processing deadlines (3–7–20 working days) lapse.
3. **Pre-Dispatch Completeness & Compliance Triage:** Check draft endorsements against office checklists (missing signatory designation, missing attachments, or incorrect privacy classification) *before* routing so documents are not bounced back across divisions weeks later.
4. **Receiving Logbook Photo OCR-to-Ledger:** Parse uploaded physical receiving logbook photos (`receiving officer`, `date/time`, `unit stamp`) into pre-filled Stage 4 custody form fields for one-click staff confirmation.
5. **Plain-Language Citizen Status Summaries (English / Filipino):** Translate technical custody statuses and verification results into clear, citizen-friendly updates on public-facing notices without exposing internal office emails or restricted fields.
6. **Smart Unit Routing Suggestions:** Recommend the right recipient division and Person in Charge based on historical routing patterns for similar document categories, preventing misrouted memoranda.

---

## Key Features & Functionality

### 1. Strict 5-Stage Document Lifecycle
- **Stage 1 — Draft Registration:** Register document title, control/reference number, category, issuing office, designated signatory, assigned Person in Charge, and privacy mode (`PUBLIC` or `PIN_PROTECTED` with a generated 6-digit PIN).
- **Stage 2 — Client-Side QR & Seal Stamping:** Automatically generates a unique tracking ID (`DOC-YYYY-XXXXX`) and stamps a clean verification footer—containing the QR code, tracking URL, office micro-label, and optional PIN prompt—onto every page of the uploaded draft PDF (or generates a formatted official sample PDF).
- **Stage 3 — PNPKI Signature Inspection & Verification Lock:** Parses uploaded signed PDFs in-browser to extract `/ByteRange`, PKCS#7 `/Contents`, X.509 signatory Common Name, certificate serial number, signing timestamp, and SHA-256 document hash. Includes a built-in **Test Mode PKCS#7 Simulator** for QA/demo workflows. Transitioning to `VERIFIED_ACTIVE` locks the signed PDF and cryptographic metadata.
- **Stage 4 — Append-Only Chain-of-Custody & AI Brief:** Records sequential handoffs (`IN_TRANSIT`, `RECEIVED`, `ARCHIVED`, etc.) with recipient office, receiving officer, remarks, and uploaded receiving logbook photo proofs. Supports append-only **Custody Correction Notes** and a server-side **AI Document & Custody Brief** (`POST /api/ai/analyze-document`).
- **Stage 5 — Public QR Verification (`#/verify/[tracking_id]`):** Mobile-first public verification card displaying Verified Status, Signatory Name, Issuing Office, Signing Timestamp, downloadable original signed PDF, and the sanitized Chain-of-Custody timeline.

### 2. Mobile Privacy & Data-Minimization Safeguards
- **PIN Gate Redaction:** Before unlocking a `PIN_PROTECTED` document, the public route displays only the Tracking ID and a 6-digit PIN prompt—hiding the document title, signatory name, certificate serial number, SHA-256 hash, custody timeline, and PDF download.
- **Collapsible Cryptographic Drawer:** Serial numbers and 64-character SHA-256 digests are tucked inside a collapsible **"Cryptographic & Audit Details"** accordion with one-click copy buttons so smartphone screens stay uncluttered.
- **Unit-Only Public Attribution:** Staff emails (`created_by`, `logged_by`) remain visible inside the authenticated Staff Portal and Admin Audit Log, while the public timeline renders only office-level attribution (e.g., `Logged by Government Office — Document Control`).

### 3. Authentication & Role-Based Access Control (RBAC)
- **Strict Route Protection:** All internal routes (`#/dashboard`, `#/dashboard/new`, `#/dashboard/documents/[id]`, `#/dashboard/admin`) require authentication at `#/login`, while `#/verify/[tracking_id]` remains 100% public.
- **Email Allowlist + Simulated 6-Digit OTP:** Emails are normalized to lowercase and validated against the office access registry (`localStorage`), rejecting unrecognized emails with an explicit access-denied alert and prompting a simulated 6-digit OTP challenge.
- **Role Separation (`ADMIN` vs. `STAFF`):**
  - **`STAFF` (Encoder):** Register drafts, generate QR-stamped PDFs, upload/verify PNPKI-signed PDFs, manage assigned Persons in Charge, and log custody handoffs/corrections.
  - **`ADMIN` (Office Administrator):** Inherits all `STAFF` capabilities plus exclusive access to **Admin Access & Settings (`#/dashboard/admin`)** to manage recognized emails/roles, customize Office Name, Unit Title, and QR Footer micro-label, and inspect the office-wide **Audit & Correction Log**.

### 4. Registry Operations, Directory & Export
- **Searchable Dashboard & Status Filters:** Filter documents by lifecycle stage (`ALL`, `DRAFT_STAMPED`, `VERIFIED_ACTIVE`, `ARCHIVED`) and search by tracking ID, title, reference number, signatory, or assigned Person in Charge.
- **Persons in Charge Directory:** Manage office personnel profiles and assign/reassign responsibility per document.
- **CSV Ledger Export:** Export the document registry with RFC-4180 quoting and spreadsheet formula-injection sanitization.

---

## Sample Screenshots

### Staff Document Registry (`#/dashboard`)
Searchable metrics strip, status filter tabs, CSV export, Persons in Charge directory access, and role-gated navigation to the Admin Console.

![Staff Document Registry](docs/images/staff-portal.png)

### Document Lifecycle Workspace (`#/dashboard/documents/[id]`)
5-stage lifecycle stepper showing the QR-stamped preview, verified PNPKI certificate metadata lock, AI Document & Custody Brief, and Chain-of-Custody encoding form.

![Document Lifecycle Workspace](docs/images/document-workspace.png)

### Public Mobile QR Verification (`#/verify/[tracking_id]`)
Zero-login smartphone view highlighting Verified Status, Signatory, Issuing Office, and Signing Timestamp up front, with technical hashes tucked inside the collapsible **Cryptographic & Audit Details** drawer.

![Public Mobile QR Verification](docs/images/public-verify-mobile.png)

### Admin Access & Settings (`#/dashboard/admin`)
`ADMIN`-exclusive governance console for managing the recognized email allowlist, customizing office/QR seal metadata, and reviewing the office-wide Audit & Correction Log.

![Admin Access & Settings](docs/images/admin-console.png)

### Staff Sign-In (`#/login`)
Government-styled login screen with recognized email validation, simulated 6-digit OTP verification, One-Click Demo Login pills, and a direct link to Public QR Verification.

![Staff Sign-In](docs/images/login-screen.png)

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Motion
- **Client-Side PDF & Cryptography:** `pdf-lib` (QR footer stamping & sample PDF generation), `qrcode` (QR matrix rendering), `node-forge` (PKCS#7 / X.509 parsing & test-mode signing), Web Crypto API (SHA-256)
- **Backend / Brief API:** Node.js + Express (`server.ts`) serving `POST /api/ai/analyze-document` via the built-in compliance analyzer (`src/lib/custodyBrief.ts`) or an optional OpenAI-compatible / local LLM endpoint
- **Persistence (Default Evaluation Mode):** `localStorage` (document metadata, access registry, office settings, audit logs) + `IndexedDB` (`VeriCustodyBlobStore` for signed PDFs & logbook image proofs)
- **Testing & Typechecking:** Node built-in test runner (`node:test` via `tsx --test`), `tsc --noEmit`

---

## Project Structure

```text
├── server.ts                        # Express server + Vite dev middleware + /api/ai/analyze-document
├── docs/images/                     # README screenshots
├── src/
│   ├── App.tsx                      # Hash router, route guards, DualPerspectiveBar switcher
│   ├── components/
│   │   ├── LoginScreen.tsx          # Email/password + simulated 6-digit OTP + demo pills
│   │   ├── StaffPortal.tsx          # Registry metrics, filters, CSV export, document list
│   │   ├── RegisterDraftModal.tsx   # Stage 1 draft registration & Stage 2 QR PDF generation
│   │   ├── DocumentWorkspace.tsx    # 5-stage lifecycle workspace, PNPKI parser & custody logger
│   │   ├── PublicVerifyPage.tsx     # Zero-login mobile QR verification & PIN gate
│   │   ├── AdminDashboardTab.tsx    # ADMIN access allowlist, office settings & audit log
│   │   ├── PersonInChargeModal.tsx  # Staff directory management
│   │   ├── QrCodePreview.tsx        # Client-side QR rendering & PNG download
│   │   └── DualPerspectiveBar.tsx   # Staff Portal / Public View preview switcher
│   ├── lib/
│   │   ├── lifecycle.ts             # Stage machine, PIN generation, tracking IDs & URL builders
│   │   ├── pdfQrStamper.ts          # pdf-lib QR footer stamping & official sample PDF builder
│   │   ├── pdfSignatureParser.ts    # /ByteRange & PKCS#7 inspector + test-mode .p12 simulator
│   │   ├── publicPrivacy.ts         # PIN redaction & unit-only public timeline sanitizer
│   │   ├── authRules.ts             # Email normalization, allowlist & RBAC route guards
│   │   ├── personInCharge.ts        # Staff directory & assignment helpers
│   │   ├── custodyBrief.ts          # Deterministic R.A. 8792 & R.A. 10173 custody brief engine
│   │   └── csvExport.ts             # Sanitized CSV export formatter
│   ├── services/
│   │   ├── authService.ts           # Allowlist auth, simulated OTP & session persistence
│   │   └── storageService.ts        # localStorage + IndexedDB persistence + demo seeding
│   └── types/document.ts            # Core TypeScript domain models
└── .env.example                     # Environment variable template
```

---

## Getting Started

### Prerequisites
- **Node.js 22+** (required for `npm start` running `server.ts`, and compatible with Vite 8)
- **npm**

### Installation & Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables (optional):**
   ```bash
   cp .env.example .env
   ```
   All PDF QR stamping, PKCS#7 signature parsing, custody logging, public verification, and the built-in **Document & Custody Brief** run locally with zero external API keys. Optionally configure `LLM_API_URL`, `LLM_API_KEY`, and `LLM_MODEL` in `.env` if you want the brief endpoint to forward to an OpenAI-compatible or local LLM server.

3. **Start the development server (port 3000):**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

4. **Build and run for production:**
   ```bash
   npm run build
   npm start
   ```

### Demo Accounts & Pre-Seeded Records
The login screen (`#/login`) includes One-Click Demo Login pills for testing role permissions:

| Role | Demo Email | Permissions |
| :--- | :--- | :--- |
| **`ADMIN`** | `admin@agency.example.gov.ph` | Full workflow + Admin Access & Settings (`#/dashboard/admin`) |
| **`STAFF`** | `encoder@agency.example.gov.ph` | Drafts, QR stamping, PNPKI verification, custody logs |

On first launch, `storageService.ts` seeds two sample verified records so you can test `#/verify/[tracking_id]` immediately:
- **Public record:** `#/verify/DOC-2026-8F92A`
- **PIN-protected record:** `#/verify/DOC-2026-3K71P` (Demo PIN: `482910`)

### Running Unit Tests & Typechecks

```bash
# TypeScript typecheck
npm run lint

# Pure-logic unit test suite (23 tests across lifecycle, PKCS#7 parser, auth/RBAC, privacy, brief, CSV, directory)
npx tsx --test \
  src/lib/lifecycle.test.ts \
  src/lib/pdfSignatureParser.test.ts \
  src/lib/personInCharge.test.ts \
  src/lib/csvExport.test.ts \
  src/lib/authRules.test.ts \
  src/lib/publicPrivacy.test.ts \
  src/lib/custodyBrief.test.ts
```

---

## Deployment & Persistence Note

Out of the box, VeriCustody stores document metadata in `localStorage` and binary PDFs/logbook proof images in browser `IndexedDB`. This makes the application self-contained for single-browser testing and live demos without provisioning external infrastructure.

For **production multi-device QR scanning**—where a staff workstation stamps and verifies a PDF and an external recipient scans the QR code from a separate smartphone—replace the browser persistence implementation behind `StorageService` in `src/services/storageService.ts` with a shared backend database and object store (such as Supabase Postgres + Storage, or Cloud SQL + Cloud Storage), and back `authService.ts` with your organization's identity provider.
