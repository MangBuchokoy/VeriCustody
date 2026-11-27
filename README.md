# VeriCustody

**Dual-Mode QR + PNPKI Document Verification & Chain-of-Custody Portal for Philippine Government Offices**

VeriCustody is a **System Documentation & Role-Based Office User Manual** and operational web portal designed for Philippine government records offices, division chiefs, signatories, liaison messengers, and auditors. It bridges **Philippine National Public Key Infrastructure (PNPKI)** digital signatures with physical and hybrid document routing across two seamless deployment modes: standalone **Single-Office Mode** (default) and multi-division **Whole-Agency Mode**.

---

## Table of Contents

1. [Project Overview & Legal Compliance](#1-project-overview--legal-compliance)
2. [Complete System Functionalities Reference](#2-complete-system-functionalities-reference)
3. [Step-by-Step Office User Manual (Role-Based Workflows)](#3-step-by-step-office-user-manual-role-based-workflows)
4. [Sandbox Quick-Start & Demo Credentials Table](#4-sandbox-quick-start--demo-credentials-table)
5. [Technical Architecture & Production Deployment Notes](#5-technical-architecture--production-deployment-notes)

---

## 1. Project Overview & Legal Compliance

### System Summary

**VeriCustody** combines client-side PDF QR seal stamping, in-browser PKCS#7 / X.509 cryptographic signature verification, printable physical routing stickers, real-time global document search, and an immutable chain-of-custody ledger into one portal:

- **Single-Office Mode (Default):** Enables a single originating unit (e.g., Records & Communications Unit) to register digital drafts or hardcopy vouchers, verify PNPKI signatures, print QR routing stickers, and manually encode outgoing/incoming handoffs with wet-ink logbook photos—even when recipient offices do not have accounts.
- **Whole-Agency Mode:** Expands the same portal into a multi-division routing platform featuring a relational Organizational Chart, **two-way digital receipt acknowledgment** (`Acknowledge Official Receipt`), `AGENCY_INTERNAL` privacy gates, split division queues, and per-division **Bottleneck Analytics** (`dwellTimeCalculator.ts`).

### Core Problem Solved

Government agencies routinely struggle with hybrid paper-and-digital workflows where digitally signed documents lose cryptographic proof once printed, post-signing QR stamping invalidates `.p12` signatures, paper logbooks cannot be searched quickly, and multi-office systems fail to launch because every division must onboard on Day 1.

VeriCustody solves both adoption and auditability:
- **Zero-Dependency Launch:** A single office can deploy immediately in **Single-Office Mode** with full public QR verification and physical tracking—requiring zero accounts from external offices.
- **Seamless Whole-Agency Scale-Up:** When other divisions are ready, a `SUPER_ADMIN` flips **System Architecture Mode** to **Whole-Agency Mode** in `#/dashboard/admin`, activating inter-division handshakes and live dwell-time bottleneck telemetry without migrating records or changing QR URLs.

### Regulatory Alignment

| Legal / Audit Framework | How VeriCustody Operationalizes Compliance |
| :--- | :--- |
| **R.A. 8792 (Electronic Commerce Act of 2000)** | Verifies DICT-issued PNPKI digital signatures directly in-browser by inspecting PDF `/ByteRange` integrity and PKCS#7 `/Contents` X.509 certificates, confirming the document has not been altered after signing. |
| **R.A. 10173 (Data Privacy Act of 2012)** | Enforces data minimization via three visibility tiers (`PUBLIC`, 6-digit `PIN_PROTECTED`, and `AGENCY_INTERNAL`), 5-attempt / 15-minute PIN brute-force lockout protection, and unit-only public attribution (masking internal staff emails on `#/verify/[tracking_id]`). |
| **R.A. 11032 (Ease of Doing Business & Efficient Government Service Delivery Act)** | Automatically calculates document dwell time from the latest Chain-of-Custody timestamp, flags overdue items against configurable SLA thresholds (default 48h / 72h), and highlights division bottlenecks. |
| **ISO 9001 QMS & COA Audit Readiness** | Maintains an append-only Chain-of-Custody ledger with formal **Add Correction Note** annotations (no silent deletions), full revision lineage (`-R1`, `-R2`), anonymized external scan logs, and one-click CSV & A4 landscape PDF **Master Log Exports**. |

---

## 2. Complete System Functionalities Reference

### A. Cryptographic & QR Engine

| Capability | Implementation & Operational Behavior |
| :--- | :--- |
| **Pre-Signing QR Footer Stamping** | Uses `pdf-lib` and `qrcode` (`src/lib/pdfQrStamper.ts`) in the browser to embed the QR matrix, `DOC-YYYY-XXXXX` Tracking ID, verification URL, office micro-label, and optional PIN prompt onto Page 1 or all pages *before* external `.p12` signing. |
| **Strict Lifecycle Sequence** | Enforces *Draft Registration → QR Footer Stamping → External PNPKI `.p12` Signing → Signed PDF Upload & Verification Lock* (`src/lib/lifecycle.ts`), preventing post-signing byte modifications that would break PKCS#7 digests. |
| **In-Browser PKCS#7 / X.509 Inspection** | Parses `/ByteRange` byte spans and ASN.1 PKCS#7 SignedData (`src/lib/pdfSignatureParser.ts`) using `node-forge` and Web Crypto SHA-256 to extract `Signatory CN`, `GovCA Issuer`, `Certificate Serial Number`, `Signing Timestamp`, and `SHA-256 Digest`. |
| **Hardcopy Track & QR Routing Stickers** | Supports physical vouchers (e.g., Obligation Requests / ObR / ORS) without a PDF by skipping `.p12` verification and generating a printable adhesive routing sticker (`src/lib/qrStickerPdf.ts`) with Tracking ID, Voucher/Control No., Payee, Amount, and QR code. |
| **Test Mode PKCS#7 Simulator** | Includes a built-in test signer in Stage 3 (`DocumentWorkspace.tsx`) for QA/training workflows, generating a valid PKCS#7-signed PDF using the exact QR-stamped bytes. |

### B. Access Control & Privacy Guardrails

| Capability | Implementation & Operational Behavior |
| :--- | :--- |
| **Recognized-Email Allowlist & OTP** | Normalizes login emails (`src/lib/authRules.ts`) against the office access registry (`vericustody_access_registry_v2`), rejects unrecognized emails, and prompts a 6-digit OTP challenge (plus one-click demo logins in sandbox mode). |
| **3-Tier Role Hierarchy** | **`SUPER_ADMIN`** (agency-wide control, architecture mode toggle, full directory & allowlist management), **`ADMIN`** (unit-level admin managing staff emails and records within their assigned `office_id`), and **`STAFF`** (unit clerk handling drafts, custody handoffs, and incoming receipt acknowledgments). |
| **3 Document Privacy Tiers** | **`PUBLIC`** (open QR verification), **`PIN_PROTECTED`** (redacts title, signatory, payee/amount, certificate details, PDF download, and custody timeline behind a 6-digit PIN), and **`AGENCY_INTERNAL`** (requires authenticated agency email sign-in on `#/verify/[tracking_id]`). |
| **PIN Brute-Force Lockout** | Tracks consecutive failed PIN entries per `tracking_id` (`src/lib/pinSecurity.ts`). After **5 failed attempts**, locks PIN verification on that document for **15 minutes** with a live `MM:SS` countdown and writes a `PIN_LOCKOUT_TRIGGERED` security entry to the Admin Audit Log. |
| **Public Data Minimization** | Strips internal encoder emails (`createdByEmail`, `loggedByEmail`) from `#/verify/[tracking_id]` (`src/lib/publicPrivacy.ts`), showing only unit-level attribution (e.g., `Logged by Office of the Director`), and collapses long hashes inside **Cryptographic & Audit Details**. |

### C. Operational & Audit Tools

| Capability | Implementation & Operational Behavior |
| :--- | :--- |
| **Global Document Search & Date Range** | Real-time filtering in `StaffPortal` (`src/lib/personInCharge.ts`) across Tracking ID, Title (multi-token supported), Reference No., Signatory, Payee, Person in Charge, Creator Email, and registration **Date Range** (`From Date`, `To Date`, plus `Today`, `Last 7d`, `Last 30d` presets). Automatically searches across all accessible agency records in Whole-Agency Mode with a queue-scope toggle. |
| **Mobile Staff Quick-Log on QR Scan** | When signed-in staff/admins open `#/verify/[tracking_id]`, a mobile-optimized **Staff Quick-Log: Record Handoff / Receiving** drawer renders at the top with camera/file input for wet-ink logbook photos and real-time timeline updates. |
| **Immutable Ledger & Correction Notes** | Custody logs (`src/lib/lifecycle.ts`) are strictly append-only; past entries cannot be edited or deleted. Staff correct typos by appending a formal **Correction Note** referencing the original log ID. |
| **Document Superseding (`-R1`, `-R2`)** | **Issue Revised Version** (`src/lib/revisions.ts`) marks the superseded record `SUPERSEDED`, generates a linked child Tracking ID (`[ID]-R1`, `-R2`, etc.), displays a high-visibility amber warning banner with a 1-click redirect on outdated QR scans, and links revision history on active versions. |
| **Anonymized External QR Scan Telemetry** | Logs unauthenticated public scans (`src/lib/scanTelemetry.ts`) with timestamp, parsed device type (`Mobile iOS`, `Mobile Android`, `Desktop Browser`), and `pin_verified` state—excluding internal staff views—displayed inside `#/dashboard/documents/[id]`. |
| **QMS / COA Master Log Export** | Respects active queue, search, date range, and status filters (`src/lib/csvExport.ts`, `src/lib/masterReport.ts`) to export either an Excel-ready UTF-8 BOM CSV (with formula-injection sanitization and omitted PINs) or an A4 landscape **Printable / PDF Audit Report** (`MasterAuditReportModal.tsx`). |

### D. Whole-Agency Scaling Suite

| Capability | Implementation & Operational Behavior |
| :--- | :--- |
| **System Architecture Mode Switcher** | `SUPER_ADMIN` control in `#/dashboard/admin` toggling `deployment_mode` between `SINGLE_OFFICE` and `WHOLE_AGENCY` (`vericustody_deployment_mode_v1`) plus an `agencyTransparencyEnabled` toggle and live header mode indicator. |
| **Relational Directory & Org Chart** | Pure-Tailwind interactive **Org Chart View** and **List View** (`src/components/OrgChartPanel.tsx`, `src/lib/agencyDirectory.ts`) supporting nested `OFFICE → DIVISION → UNIT → SECTION` hierarchies, `+/-` tree toggles, live Health Dots (`<24h` emerald, `24–48h` amber, `>48h` rose), and a **Division Inspector** slide-over drawer. |
| **Data-Integrity Guardrails** | Enforces unique unit codes, propagates unit name/code edits automatically to assigned allowlist users, blocks hard-deletion of units referenced in documents or custody logs, enforces **soft-deactivation** (`(Inactive)` badge preserved in historical logs), and prompts bulk staff reassignment before deactivation. |
| **Two-Way Digital Handshake & Hybrid Fallback** | Stage 4 and Mobile Quick-Log offer **Registered Agency Division** (grouped unit selector setting `pending_acknowledgment: true`) or **External / Un-onboarded Office (Hybrid)** (free-text recipient + logbook photo). Receiving staff clear pending receipts with one tap via **Acknowledge Official Receipt** (`src/lib/custodyRouting.ts`). |
| **Split Dashboard Queues** | In `WHOLE_AGENCY` mode, `#/dashboard` organizes records into **Incoming / Pending Action** (with amber `Ack Due` count badge and one-tap row acknowledgment), **Originated / Outgoing**, and **Agency-Wide Tracker** (with division filter and inactive-unit toggle). |
| **Bottleneck Analytics & Dwell-Time Engine** | `#/dashboard/analytics` (`src/components/BottleneckAnalyticsPage.tsx`, `src/lib/dwellTimeCalculator.ts`) presents 4 Executive KPI cards, an interactive horizontal bar chart, a **Top 5 Stalled Documents Watchlist**, and a sortable **Division Performance & Bottleneck Matrix** with click-to-drill-down queues. Export reports also include a **Division Dwell-Time Breakdown** column. |

---

## 3. Step-by-Step Office User Manual (Role-Based Workflows)

### SOP 1 — Records Clerk / Encoder (Standard Document Lifecycle in Single-Office Mode)

#### Phase A: Registration & Pre-Signing QR Stamping
1. Open VeriCustody and sign in at `#/login` using your recognized office email and 6-digit OTP (or click your account in the sandbox login panel).
2. Click **Register New Draft** (`#/dashboard/new`).
3. Choose the tracking track:
   - **Digital / PDF Workflow:** Upload your draft `.pdf` file (or choose to auto-generate an official formatted sample PDF for testing).
   - **Hardcopy-First Workflow:** Select **Hardcopy Track (Physical Voucher / ObR)** if the document is already printed or handwritten; fill in optional **Payee / Claimant** and **Amount** fields.
4. Enter required metadata: **Document Title**, **Reference / Control Number**, **Document Type**, **Issuing Office**, **Designated Signatory**, **Person in Charge**, and **SLA Target (Hours)**.
5. Select **Privacy Mode**:
   - **Public:** Anyone scanning the QR code can verify the document and download the signed PDF.
   - **PIN-Protected (Confidential):** Generates a random 6-digit PIN required to unlock the public verification page.
   - **Agency Internal** *(Whole-Agency Mode)*: Restricts `#/verify/[tracking_id]` to signed-in agency personnel.
6. For PDF workflows, choose **QR Footer Placement** (`Bottom-Right` or `Bottom-Center`) and **Stamp Scope** (`Page 1 Only` or `All Pages`), then click **Register & Generate QR-Stamped PDF** (or **Register Hardcopy & Generate QR Sticker** for physical folders).
7. In **Stage 2** of the Document Workspace (`#/dashboard/documents/[id]`), click **Download QR-Stamped Draft PDF** (or **Print Sticker / Routing Slip** / **Download Sticker PDF** for hardcopy tracks).

#### Phase B: Post-Signing Upload & Verification Lock
1. Transmit the **QR-stamped PDF** (never the raw unstamped draft) to the Designated Signatory for PNPKI signing.
2. Once the signatory returns the signed `.pdf`, open the record in `#/dashboard/documents/[id]` and go to **Stage 3: Upload PNPKI-Signed PDF**.
3. Upload the signed PDF file (or click **Run Test Mode PKCS#7 Signer** during QA/sandbox testing).
4. Confirm that the signature inspector displays **PNPKI Digital Signature Verified** (green status) with matching Signatory Common Name, Certificate Serial Number, Signing Timestamp, and Byte-Range integrity (`VERIFIED_ACTIVE`).
5. Only release the document externally after **Stage 3** shows **Verified & Locked**.

#### Phase C: Custody & Receiving Encoding (Append-Only Ledger)
1. In **Stage 4: Encode Chain-of-Custody Handoff**, enter the **Recipient Office / Division**, **Name of Receiving Person**, **Date & Time Received**, **Action Status** (`Released`, `Received by Recipient`, `Forwarded`, `Returned for Revision`, `Approved / Completed`), and **Remarks**.
2. Optionally attach a **Logbook / Receiving Stamp Photo** (`JPG`/`PNG`) captured from your desk scanner or phone.
3. Click **Append Custody Entry**.
4. **If a clerical typo occurs:** Past custody logs are cryptographically immutable and **cannot be edited or deleted** to protect COA audit integrity. Click **Add Correction Note** on the affected entry to append a formal corrective entry referencing the original Log ID.

![VeriCustody Document Registry — Global Search, Date Range, Split Queues & SLA Alerts](docs/images/staff-portal.png)
*Document Registry (`#/dashboard`): Whole-Agency split queues, Global Document Search with Date Range filters, R.A. 11032 overdue alerts, and Hardcopy Track badges.*

![VeriCustody Document Workspace — 5-Stage Lifecycle, QR Seal & Division Turnaround](docs/images/document-workspace.png)
*Document Workspace (`#/dashboard/documents/[id]`): 5-stage progress tracker, Stage 2 QR seal stamp, Revision History linkback, and per-division dwell-time bar.*

---

### SOP 2 — Authorized Signatory (PNPKI Signing Rule)

> **CRITICAL OPERATIONAL RULE: Always sign the QR-stamped PDF (`*-QR-Stamped.pdf`), NEVER the original raw draft.**

1. Open the **QR-stamped PDF** provided by your Records Clerk in **Adobe Acrobat Reader** or **Foxit PDF Reader** (or your desktop PNPKI signing tool).
2. Confirm that the VeriCustody QR code and `DOC-YYYY-XXXXX` Tracking ID appear cleanly in the bottom margin of the document. *(If the document is `PIN_PROTECTED`, verify that the 6-digit PIN notice is printed beside the QR footer.)*
3. Apply your **DICT-issued PNPKI `.p12` digital certificate** using your standard e-signature placement.
4. Save and return the signed PDF (`*-PNPKI-Signed.pdf`) to the Records Clerk for **Stage 3** upload.
   - **Why this order matters:** Signing *after* QR stamping locks the QR footer inside the signed PDF's `/ByteRange` SHA-256 digest. Stamping a QR code *after* signing alters the file bytes and immediately invalidates your PNPKI signature.

---

### SOP 3 — Field Messenger / Liaison Officer (10-Second Mobile "Staff Quick-Log")

1. Before heading out for physical delivery, open VeriCustody on your smartphone browser and ensure you are signed in with your recognized staff email.
2. Upon handing over the physical document or Obligation Voucher folder at the recipient desk, point your smartphone camera at the **QR code** at the bottom of the page (or on the folder's QR routing sticker) to open `#/verify/[tracking_id]`.
3. Because you are signed in, a dark-slate **Staff Quick-Log: Record Handoff / Receiving** drawer automatically appears at the very top of the verification page above the public card.
4. Complete the 10-second mobile form:
   - Choose **Agency Division** *(Whole-Agency Mode)* or **External / Hybrid** (for outside offices).
   - Enter the **Recipient Office / Division** (or select from dropdown) and **Name of Receiving Person**.
   - Select **Action Status** (e.g., `Received by Recipient` or `Forwarded`).
   - Tap **Capture / Attach Photo** to snap a photo of the signed receiving copy or wet-ink logbook page directly with your phone camera.
   - Add brief **Remarks** if needed, then tap **Log Custody Handoff Now**.
5. Confirm that the new handoff immediately appears in the **Chain of Custody Timeline** below before leaving the desk.

---

### SOP 4 — Handling Revisions & Superseded Documents

1. When a signed or active document is returned for amendments, **do not delete or overwrite the original record**.
2. Locate the document in `#/dashboard` (or `#/dashboard/documents/[id]`) and click **Revise** / **Issue Revised Version**.
3. In the **Issue Revised Version** modal:
   - Confirm the auto-generated child Tracking ID (`[ORIGINAL_ID]-R1`, incrementing sequentially to `-R2`, `-R3`, etc.).
   - Update the pre-filled metadata if needed (e.g., revised title, reference number `-R1`, or privacy mode) and upload the revised draft PDF.
   - Click **Mark Parent Superseded & Issue Revision**.
4. VeriCustody atomically transitions the old version to `SUPERSEDED` (recording `superseded_by_id` and timestamp) and opens the new active `-R1` workspace for fresh QR stamping and PNPKI signing.
5. **Outdated Paper Protection:** If a recipient later scans the QR code on an outdated printed copy, `#/verify/[old_id]` displays a high-visibility amber **Outdated Paper / Superseded Version** banner (`"Superseded by Revision [N] on [Date]"`) with a one-tap **View Active Revision** button redirecting straight to the latest version. Active revisions also display a **Revision History** link back to prior superseded versions.

<img src="docs/images/staff-quicklog-mobile.png" alt="Mobile Staff Quick-Log Drawer and Outdated Paper Superseded Warning Banner" width="380" />

*Mobile QR Scan (`#/verify/DOC-2026-8F92A`): Logged-in **Staff Quick-Log** drawer paired with the amber **Outdated Paper / Superseded Version** redirect banner.*

---

### SOP 5 — Multi-Division Routing & Two-Way Handshake (Whole-Agency Mode)

When the `SUPER_ADMIN` activates **Whole-Agency Mode**, internal routing uses a two-way digital receipt handshake alongside hybrid fallback for external agencies:

#### Dispatching a Document (Originating / Forwarding Clerk)
1. Open **Stage 4** in `#/dashboard/documents/[id]` (or the **Staff Quick-Log** drawer on `#/verify/[tracking_id]`).
2. Under **Target Unit Routing Mode**:
   - **Select "Registered Agency Division"** when routing to an onboarded internal unit (e.g., `FBD — Finance & Budget Division`). Choose the unit from the grouped dropdown and submit. The document's status flags **`Pending Acknowledgment`** (`pending_acknowledgment: true`), and dwell time begins tracking against that transit/unit.
   - **Select "External / Un-onboarded Office (Hybrid)"** when sending to an outside agency (e.g., DBM, COA, contractor) or a unit not yet onboarded. Encode the external office name, receiving person, and logbook photo proof.

#### Acknowledging Receipt (Receiving Division Clerk / Admin)
1. Open `#/dashboard` and check the **Incoming / Pending Action** tab (badged with an amber **`Ack Due`** counter for unacknowledged items addressed to your division).
2. Either click the green **Acknowledge Receipt** button directly on the registry row, open the Document Workspace, or scan the physical QR code and tap **Acknowledge Official Receipt** inside the mobile Quick-Log drawer.
3. VeriCustody stamps an immutable **`Received & Acknowledged`** custody entry attributed to your division and clerk timestamp, clearing the pending alert and starting your division's active processing dwell clock.

---

### SOP 6 — Unit Admin & Agency Super Admin

#### Managing Staff Access & Roles (`#/dashboard/admin`)
- **`ADMIN` (Unit Admin):** View the agency directory (read-only) and add, update, or remove `STAFF` accounts assigned to your own `office_id`.
- **`SUPER_ADMIN` (Agency Super Admin):** Manage all accounts across every unit (`STAFF`, `ADMIN`, `SUPER_ADMIN`). Updates take effect immediately in the **Recognized Staff Access Registry**.

#### Configuring Architecture Mode & Relational Org Chart (`SUPER_ADMIN`)
1. Open **Admin & Directory** (`#/dashboard/admin`).
2. In the **System Architecture Mode** card, switch between **Single-Office Mode** and **Whole-Agency Mode**, and toggle **Allow Unit Staff to view Agency-Wide Tracker** according to agency policy.
3. Under **Agency Directory & Organizational Chart**, switch between **List View** and **Org Chart View**:
   - Click any unit card to open the **Division Inspector** slide-over drawer showing assigned staff, currently held documents, and average dwell time.
   - Click **Add Agency Unit** (or **+ Add Sub-Division Under This Unit**) to register nested Offices, Divisions, Units, or Sections with unique short codes (e.g., `OD`, `FBD`, `RCU`, `LCO`).
   - Click **Edit Unit Details** to rename or update a unit's code/head—changes automatically sync to all assigned users in the access registry.
   - **Soft-Deactivation Guardrail:** Units referenced by historical documents or custody logs cannot be hard-deleted. Use **Deactivate Unit** (reassigning any active staff first via the bulk reassignment prompt) so inactive units are hidden from active dispatch dropdowns while remaining intact as `(Inactive)` in historical audit trails.

#### Monitoring Bottlenecks & Exporting QMS / COA Master Logs
1. Open **Bottleneck Analytics** (`#/dashboard/analytics`) to review the 4 Executive KPI cards (**Agency-Wide Avg. Dwell Time**, **Total Pending / In-Transit Docs**, **Primary Bottleneck Unit**, and **48-Hour Clearance Rate**), click bars/rows in the **Division Performance & Bottleneck Matrix** to inspect stalled queues, and monitor the **Top 5 Stalled Documents Watchlist**.
2. In `#/dashboard`, apply any queue, division, **Global Document Search**, **Date Range**, or status filter (`Overdue`, `Pending Ack`, `Hardcopy Track`, etc.), then click **Export Master Log**:
   - **Download CSV (Excel-Ready):** Downloads a UTF-8 BOM, formula-safe `.csv` ledger (automatically omitting confidential PIN codes) with **Division Dwell-Time Breakdown** in Whole-Agency Mode.
   - **Printable / PDF Audit Report:** Opens an A4 landscape audit preview modal complete with KPI summary boxes, turnaround metrics, flattened custody histories, and a **Print / Save as PDF** button.

![Admin Access, System Architecture Mode & Interactive Agency Organizational Chart](docs/images/admin-console.png)
*Admin & Directory (`#/dashboard/admin`): `SUPER_ADMIN` System Architecture switcher (`Single-Office` ↔ `Whole-Agency`) and interactive Organizational Chart with live division health dots.*

![Bottleneck Analytics & Dwell-Time Telemetry](docs/images/bottleneck-analytics.png)
*Bottleneck Analytics (`#/dashboard/analytics`): Executive KPIs, Average Dwell Time by Division chart, Top 5 Stalled Documents Watchlist, and Division Performance Matrix.*

---

### SOP 7 — External Recipients, Executives & Auditors (Zero-Login Verification)

1. Scan the QR code printed on the document footer or routing sticker using any smartphone camera or QR scanner—**no login or account is required** for `PUBLIC` or `PIN_PROTECTED` documents. *(If the record is marked `AGENCY_INTERNAL`, the scanner displays an access gate prompting recognized staff to sign in.)*
2. If the document is **PIN-Protected**, enter the **6-digit Verification PIN** printed beside the QR code on your copy. *(Note: 5 consecutive incorrect PIN guesses lock verification on that document for 15 minutes.)*
3. Inspect the **Verification Result Card**:
   - Confirm **PNPKI Digital Signature Verified** (or **Hardcopy Document Track Verified** for physical voucher tracks).
   - Verify the **Signatory Name**, **Issuing Office**, and **Signing Timestamp**.
   - Check the top of the page for any amber **Outdated Paper / Superseded Version** warning; if present, tap **View Active Revision** to jump to the latest approved version.
4. Expand **Cryptographic & Audit Details** if auditing certificate serial numbers, GovCA issuer details, `/ByteRange` verification, or SHA-256 document digests.
5. Tap **Download Original Signed PDF** to save the authentic signed file for offline inspection in Adobe Reader, and scroll down to review the **Chain of Custody Timeline** (including attached receiving logbook photo proofs).

<img src="docs/images/public-verify-mobile.png" alt="Mobile Public QR Verification Result Card" width="380" />

*Zero-Login Public QR Verification (`#/verify/DOC-2026-8F92A-R1`): Verified PNPKI digital signature status, signatory attribution, revision linkback, and offline PDF download.*

---

## 4. Sandbox Quick-Start & Demo Credentials Table

### Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. All core features—PDF QR stamping, PKCS#7 signature inspection, hardcopy routing stickers, staff quick-log, superseding, scan telemetry, PIN lockout, Org Chart, Bottleneck Analytics, and Master Log exports—run 100% locally in the browser with deterministic seeded demo data.

### Pre-Seeded Demo Accounts (`#/login`)

The sign-in screen provides **One-Click Multi-Division Demo Login** buttons for each tier:

| Persona / Role | Email | Unit Code | Assigned Division | Key Permissions |
| :--- | :--- | :--- | :--- | :--- |
| **`SUPER_ADMIN`** | `admin@office.gov.ph` | `OD` | Office of the Director | Full agency-wide visibility, System Architecture toggle (`Single-Office` ↔ `Whole-Agency`), Org Chart & unit CRUD, full allowlist & audit logs, Bottleneck Analytics |
| **`ADMIN` (Unit Admin)** | `head.fbd@office.gov.ph` | `FBD` | Finance & Budget Division | Read-only agency directory, manages `STAFF` accounts & documents within `FBD`, Bottleneck Analytics, receipt acknowledgment |
| **`STAFF` (Unit Clerk)** | `records@office.gov.ph` | `RCU` | Records & Communications Unit | Registers drafts/hardcopies, stamps QR PDFs/stickers, verifies signed PDFs, logs custody handoffs, issues revisions |
| **`STAFF` (Unit Clerk)** | `clerk.od@office.gov.ph` | `OD` | Office of the Director | Registers drafts, logs handoffs, acknowledges incoming receipts for `OD` (`DOC-2026-9M44K`) |

![VeriCustody Staff Sign In — Recognized Email & One-Click Multi-Division Demo Logins](docs/images/login-screen.png)
*Staff Sign-In (`#/login`): Recognized-email authentication with OTP challenge and 4-tier Multi-Division Demo Login cards.*

### Pre-Seeded Sample Documents & Verification Routes

| Tracking ID | Workflow & Privacy | Verification Route & Demo Scenario |
| :--- | :--- | :--- |
| `DOC-2026-8F92A` | PDF · `PUBLIC` · `SUPERSEDED` | `#/verify/DOC-2026-8F92A` — Demonstrates the amber **Outdated Paper** warning banner linking to `-R1`. |
| `DOC-2026-8F92A-R1` | PDF · `PUBLIC` · `VERIFIED_ACTIVE` | `#/verify/DOC-2026-8F92A-R1` — Completed Revision 1 with prior revision history linkback. |
| `DOC-2026-3K71P` | PDF · `PIN_PROTECTED` · `VERIFIED_ACTIVE` | `#/verify/DOC-2026-3K71P` — Confidential Finance Indorsement gated by **Demo PIN: `482910`** (tests PIN unlock & 5-attempt lockout). |
| `DOC-2026-V742H` | Hardcopy · `PUBLIC` · `HARDCOPY_ACTIVE` | `#/verify/DOC-2026-V742H` — Obligation Voucher (`OBR-2026-11-409`) sitting **54h** in `FBD` to demonstrate R.A. 11032 overdue alerts & FBD bottleneck analytics. |
| `DOC-2026-9M44K` | PDF · `AGENCY_INTERNAL` · `VERIFIED_ACTIVE` | `#/verify/DOC-2026-9M44K` — Restricted internal legal advisory routed from `LCO` to `OD` (**Pending Acknowledgment** for `OD`). |

### Using the Dual-Perspective Preview Bar

The persistent dark-slate **Dual-Perspective Preview Bar** at the top of the portal lets evaluators test internal and external experiences side-by-side in a single browser window:
- **Left Mode Indicator Pill:** Displays live `Single-Office Mode` vs. `Whole-Agency Mode`.
- **`Internal Staff Portal` ↔ `Public QR Scan View` Tabs:** Switch instantly between the authenticated Staff Registry/Workspace and the QR verification route `#/verify/[tracking_id]`.
- **Viewer Perspective Toggle (on `#/verify/[tracking_id]`):** Flip between **`Viewing as: Public / External Scanner`** (simulates an unauthenticated citizen/recipient, triggering `PIN_PROTECTED`, `AGENCY_INTERNAL`, and external scan telemetry) and **`Viewing as: Logged-In Office Staff`** (reveals the mobile **Staff Quick-Log** drawer at the top).
- **`Phone Frame` Toggle:** Constrains `#/verify/[tracking_id]` into a `430px` smartphone frame on desktop monitors to verify mobile ergonomics.

---

## 5. Technical Architecture & Production Deployment Notes

### Current Browser-Local Storage Architecture (`storageService.ts` & `authService.ts`)

Out of the box, VeriCustody uses a zero-backend persistence layer behind `StorageService` (`src/services/storageService.ts`) and `AuthService` (`src/services/authService.ts`):

- **`localStorage` Collections:**
  - `vericustody_documents_v1` — Document records, metadata, revision pointers, and append-only `custodyLogs`
  - `vericustody_access_registry_v2` — Recognized staff emails, 3-tier roles, and relational unit bindings
  - `vericustody_agency_units_v1` — Relational offices, divisions, units, and parent hierarchy
  - `vericustody_deployment_mode_v1` — Active `SINGLE_OFFICE` vs. `WHOLE_AGENCY` mode
  - `vericustody_office_settings_v1` — Agency name, unit label, QR footer micro-label, and transparency flag
  - `vericustody_audit_logs_v1` — Security, directory, lifecycle, and correction audit events
  - `vericustody_scan_logs_v1` — Anonymized external QR scan telemetry
  - `vericustody_pin_attempts_v1` — Per-document PIN failure counts and 15-minute lockout timestamps
  - `vericustody_staff_officers_v1` & `vericustody_seeded_v2` — Persons in Charge directory & seed state
- **`sessionStorage`:** `vericustody_auth_session_v1` (active authenticated staff session)
- **`IndexedDB` (`VeriCustodyBlobStore`, store `blobs`):** Stores binary QR-stamped draft PDFs, PNPKI-signed PDFs, and uploaded wet-ink logbook proof images (`ArrayBuffer` blobs).

### Running Tests & Typechecks

```bash
# TypeScript static typecheck
npm run lint

# Pure-logic unit test suite (44 tests across auth, directory, routing, dwell time, lifecycle, PKCS#7, PIN lockout, privacy, revisions, scan telemetry, search/date range, and CSV/master reports)
npx --yes tsx --test src/lib/*.test.ts

# Production build
npm run build
```

### Checklist for Migrating to a Production Backend

Because browser `localStorage` and `IndexedDB` are scoped per device/browser, multi-workstation agency deployment (where staff stamp a PDF on a desktop and external recipients scan the QR code from separate smartphones) requires swapping the storage and auth adapters with the following checklist:

- [ ] **PostgreSQL Database (e.g., Supabase Postgres / Cloud SQL) with Row-Level Security (RLS):**
  - Create normalized tables for `agency_units`, `staff_access_registry`, `documents`, `custody_logs` (with `BEFORE UPDATE/DELETE` triggers enforcing append-only immutability), `scan_logs`, `pin_attempts`, and `audit_logs`.
  - Enforce RLS policies so `PUBLIC` rows only project sanitized columns, `PIN_PROTECTED` records validate PIN hashes server-side (via RPC/API) before returning restricted fields, and `AGENCY_INTERNAL` records require a valid JWT whose email exists in `staff_access_registry`.
- [ ] **Private Object Storage (e.g., Supabase Storage / Cloud Storage):**
  - Migrate `IndexedDB` binary blobs (`signedPdfId`, `stampedPdfId`, `proofImageId`) to private buckets served exclusively through short-lived signed URLs after PIN or session checks pass.
- [ ] **Enterprise Identity & OAuth Allowlist:**
  - Replace the simulated 6-digit OTP challenge in `src/services/authService.ts` with **Google Workspace OAuth** or **Microsoft Entra ID (Office 365)** SSO, cross-checking the verified `email` claim against `staff_access_registry` on every API request.
- [ ] **Server-Side DICT GovCA `.pem` Root Certificate Validation:**
  - Augment the in-browser PKCS#7 `/ByteRange` parser (`src/lib/pdfSignatureParser.ts`) with a server-side verification endpoint (or node-forge trust store) pinned to official **DICT PNPKI GovCA Root & Intermediate `.pem` certificates** plus CRL/OCSP revocation checks to guarantee certificate chain trust against spoofed self-signed `.p12` certificates.
- [ ] **Edge / Server Rate Limiting for PIN Lockouts:**
  - Move `pin_attempts` tracking from client `localStorage` to server-side IP + `tracking_id` rate limiting so attackers cannot bypass the 5-attempt / 15-minute cooldown by clearing browser storage.
