# Email and Notification Delivery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task.

**Goal:** Add encrypted SMTP settings, safe templates and configurable notifications, plus an optional user-directed delivery of the just-signed PDF without persistent file storage.

**Architecture:** Express owns configuration, event aggregation, audit, and sending through an SMTP service. SMTP credentials are encrypted at rest. The signing route holds the signed PDF in memory, returns the normal download result regardless of mail outcome, and sends a separate delivery audit result.

**Tech Stack:** Express/TypeScript, SQLite, Nodemailer (or compatible maintained SMTP client), AES-256-GCM existing secret store, React/Vite, synthetic test SMTP transport.

**Spec:** `docs/superpowers/specs/2026-10-01-sign-portal-enhancements-design.md`; canonical behavior: `REQUIREMENTS-CURRENT.md`.

## Global Constraints

- SMTP password/app password is encrypted using the existing authenticated-encryption boundary and never returned by settings APIs or logged.
- Gmail/Outlook work only where SMTP AUTH is enabled; OAuth is out of scope.
- Automatic signing-success notice is separate from user-requested PDF delivery; automatic attachment defaults off.
- Only allowlisted template variables are interpolated; escape HTML and reject unknown variables.
- PDF attachment is the exact output for the current signing round, held in memory only, and size/domain/recipient policies are applied before send.
- Email failure cannot undo a successful signature or signing log and must not trigger an implicit re-sign.
- Audit recipients, actor, filename, timestamp, and outcome only; never persist PDF content/body-expanded sensitive values.

## Review Focus

- SMTP settings API attempts to read back a secret: return only `configured` boolean (settings tests).
- Template contains executable/unknown variables or HTML injection: reject or escape, never evaluate code (template tests).
- Multi-recipient and malformed/domain-blocked addresses: enforce policy before connecting to SMTP (recipient tests).
- SMTP timeout/failure after signing: preserve signed download and success log, create failed email audit only (route tests).
- Attachment crosses configured size or total MIME limit: reject send clearly and preserve download (size tests).

---

### Task 1: Add encrypted SMTP configuration and test transport

**Files:**
- Modify: `server/src/db.ts`
- Create: `server/src/services/mailConfig.ts`
- Create: `server/src/services/smtpTransport.ts`
- Create: `server/testMailConfig.ts`
- Modify: `server/package.json`

**Interfaces:**
- `saveMailSettings(input: MailSettingsInput): void` encrypts credential and stores non-secret config.
- `getPublicMailSettings(): PublicMailSettings` returns host/port/security/from and `credentialConfigured`, never credential.
- `sendTestEmail(to: string): Promise<MailResult>` returns `{ok, safeCode, message}` without logging raw transport errors or secret.

- [ ] **Step 1: Write tests** for fresh DB migration, encrypted-secret-at-rest (plaintext sentinel absent from DB bytes), API-safe config projection, TLS mode validation, and connection test success/failure using a fake transport.
- [ ] **Step 2: Run `cd server; npx tsx testMailConfig.ts`**; expected: imports/schema missing.
- [ ] **Step 3: Implement idempotent SQLite migration and config service** using existing `secretStore.ts`; distinguish absent secret from empty update so password cannot be erased accidentally.
- [ ] **Step 4: Add SMTP transport dependency and adapter** supporting implicit TLS or verified STARTTLS, connection/send timeout, and test injection; disable insecure TLS verification.
- [ ] **Step 5: Run `npx tsx testMailConfig.ts` and `npx tsc --noEmit`**; expected: all configuration and secret tests pass.

### Task 2: Admin settings API and SMTP configuration UI

**Files:**
- Modify: `server/src/routes/admin.ts`
- Modify: `server/src/index.ts`
- Create: `src/pages/AdminMailSettingsPage.tsx`
- Modify: `src/services/apiPortalService.ts`
- Modify: `src/types/portal.ts`
- Modify: `src/App.tsx`
- Create: `src/tests/mailSettings.test.ts`

**Interfaces:**
- `GET /api/admin/mail/settings` returns public settings only.
- `PUT /api/admin/mail/settings` validates host/port/TLS/from and encrypts optional credential update.
- `POST /api/admin/mail/test` rate-limited, admin-only, requires explicit recipient and returns safe result.

- [ ] **Step 1: Write API tests** for non-admin 403, secret omission, invalid host/port/TLS rejection, successful credential update, failed/successful test mail, and rate limit.
- [ ] **Step 2: Run `cd server; npx tsx testMailConfig.ts`**; expected: routes unavailable.
- [ ] **Step 3: Implement admin-only routes** with schema validation, rate limiting, safe error mapping, and no credentials in response.
- [ ] **Step 4: Implement Vietnamese Admin page** for SMTP host/port/TLS/user/app-password/from and test recipient, showing configured state but not stored value.
- [ ] **Step 5: Add frontend service/types tests and run `npm test` plus backend focused tests.**

### Task 3: Safe email templates and notification policy

**Files:**
- Modify: `server/src/db.ts`
- Create: `server/src/services/emailTemplates.ts`
- Create: `server/src/services/notificationPolicy.ts`
- Modify: `server/src/routes/admin.ts`
- Create: `server/testNotificationPolicy.ts`
- Create: `src/pages/AdminNotificationSettingsPage.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Allowlisted variables: `{{signerName}}`, `{{fileName}}`, `{{signedAt}}`, `{{recipientName}}`.
- `renderTemplate(template, variables): {subject: string, text: string, html: string}` escapes HTML and rejects unknown/missing variables.
- `shouldNotify(event, context): NotificationDecision` applies event toggle, threshold/window aggregation, cooldown, recipient policy and attachment default false.

- [ ] **Step 1: Write tests** for default-disabled auto-attachment, each event toggle, failed-login grouping threshold/window/cooldown, unknown variables, missing values, HTML escaping, and idempotent template migration.
- [ ] **Step 2: Run `cd server; npx tsx testNotificationPolicy.ts`**; expected: policy module/schema missing.
- [ ] **Step 3: Implement pure template renderer** with no expression evaluation and exact variable allowlist; validate subject against CRLF/header injection.
- [ ] **Step 4: Implement notification preference storage and failed-login aggregation** so repeated attacks create bounded notification volume; never notify per attempt.
- [ ] **Step 5: Add admin routes and Vietnamese notification page** for event switches, recipients, threshold/window/cooldown, template edit/preview, and auto-attachment off by default.
- [ ] **Step 6: Run focused policy/API tests and `npm test`/frontend build.**

### Task 4: Separate automatic success notification from user-directed PDF email

**Files:**
- Modify: `server/src/routes/signer.ts`
- Modify: `server/src/db.ts`
- Create: `server/src/services/signedDocumentDelivery.ts`
- Modify: `server/testSigningE2E.ts`
- Modify: `src/pages/SignPage.tsx`
- Modify: `src/components/sign/SigningResult.tsx`
- Modify: `src/services/apiPortalService.ts`
- Modify: `src/types/portal.ts`

**Interfaces:**
- Sign request optionally contains `delivery: {recipients: string[]; templateId: string}`; recipients absent means no user-directed email.
- `deliverSignedPdf({pdfBytes, recipients, template, actor, fileName}): Promise<DeliveryResult>` sends bytes directly from memory and records metadata-only delivery audit.
- Signing response includes `{downloadToken, signingSucceeded: true, delivery: {requested, sent, safeErrorCode?}}`; mail failure never changes signing result to failure.

- [ ] **Step 1: Write route tests** for exact output attachment, multiple recipients, malformed address, domain restrictions, oversize attachment, SMTP failure preserving download token/sign log, and no PDF persisted in SQLite/filesystem/log capture.
- [ ] **Step 2: Run `cd server; npm run test:e2e`**; expected: delivery behavior absent.
- [ ] **Step 3: Implement delivery service and schema**; no retry queue that persists PDF; audit only filename/actor/recipients/outcome/time.
- [ ] **Step 4: Integrate delivery after cryptographic signing succeeds**; separate automatic notification dispatch and ensure neither can undo signature.
- [ ] **Step 5: Add result panel recipient input/template selection** with explicit opt-in checkbox/action, address validation, and separate signed/delivery status messaging.
- [ ] **Step 6: Run backend E2E/security tests, frontend tests/build, and inspect DB/log test output for secret/file-data sentinels.**

### Task 5: Operational mail validation

**Files:**
- Modify: `.env.example`
- Modify: `docs/operations.md`
- Modify: `docs/qa/test-matrix.md`
- Modify: `deploy/docker-compose.yml`

- [ ] **Step 1: Add tests** asserting no credential defaults and SMTP TLS is verified in production configuration.
- [ ] **Step 2: Document** Gmail/Workspace and Microsoft 365 SMTP AUTH prerequisites, app password handling, attachment-size controls, notification cooldowns, and failure runbook; clearly state OAuth is not implemented.
- [ ] **Step 3: Run mail tests, backend security suite, frontend tests/build, and a real SMTP test only when an organization-approved test mailbox/credentials are supplied.**

## Self-review

- Spec coverage: settings/credential encryption (Tasks 1–2), notification events/templates/aggregation (Task 3), user-directed signed-PDF mail and failure separation (Task 4), operational SMTP limits (Task 5).
- All review-focus cases map to tests in Tasks 1–4.
- The signing route contract is additive; delivery is optional and cannot convert a successful cryptographic signature into failure.
