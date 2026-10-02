# PDF Incremental Signing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task.

**Goal:** Add O1/O2/O3 signature appearances and append independent cryptographic signatures to signed PDFs without invalidating earlier signatures.

**Architecture:** Express remains the authorization/PFX-decryption boundary and calls a private Python pyHanko worker using bounded in-memory IPC. The worker validates prior signatures and policy, appends a new signature revision, then independently validates every prior signature and the new signature before returning bytes.

**Tech Stack:** React 19, TypeScript, Express, SQLite, Python 3.10+, pyHanko 0.37.0 (pinned), cryptography, PDF.js, Python `unittest`, synthetic PDF/PKCS#12 fixtures.

**Spec:** `docs/superpowers/specs/2026-10-01-sign-portal-enhancements-design.md`; canonical behavior: `REQUIREMENTS-CURRENT.md`.

## Global Constraints

- PDF, PFX, private keys, and signed output remain in bounded memory; never persist a plaintext temporary file.
- Node is the authorization and PFX-decryption boundary; worker is private and receives only an authorized signing request.
- Existing signatures must be appended incrementally and remain cryptographically intact; reject damaged signatures or DocMDP/FieldMDP restrictions.
- O1 = image + server time; O2 = image + full display name + server time; O3 = image only.
- Signature field and all appearance contents scale uniformly within a 4:3 rectangle; image aspect ratio is preserved; O3 supports small marks.
- A worker failure, invalid output, certificate mismatch, or validation failure returns no PDF as success.
- Every successful signer action creates one metadata log; never log PFX, passwords, PDF bytes, OTPs, or private-key material.
- Pin pyHanko to 0.37.0 and load PKCS#12 only via the in-memory `SimpleSigner.load_pkcs12_data` API; do not use the path-only loader.

## Review Focus

- Malformed, oversized, encrypted, or unsupported PDFs: reject with a stable safe error and no partial output (worker/API tests).
- Previously tampered or incomplete signatures: reject rather than append (validation tests).
- Certification/field-lock policy forbids changes: reject and identify policy restriction (DocMDP/FieldMDP tests).
- PFX has multiple certificates or a mismatched key: select only matching leaf or reject (PKCS#12 tests).
- O2 lacks display name, unusual Vietnamese glyphs, or O3 is tiny: block missing data, render glyphs and preserve proportional appearance (appearance tests).

---

### Task 1: Define worker protocol and prove in-memory PKCS#12 loading

**Files:**
- Create: `server/signing_worker/pyproject.toml`
- Create: `server/signing_worker/pac_signing_worker/__init__.py`
- Create: `server/signing_worker/pac_signing_worker/protocol.py`
- Create: `server/signing_worker/pac_signing_worker/pkcs12.py`
- Create: `server/signing_worker/tests/test_pkcs12.py`
- Create: `server/src/services/signingWorkerClient.ts`
- Test: `server/src/services/signingWorkerClient.test.ts`

**Interfaces:**
- Consumes: decrypted PFX bytes and password from the existing Node secret boundary.
- Produces: Python request `{version: 1, operation: "sign", pdfBase64, pfxBase64, password, fieldName, rect, appearance}` and response `{ok: true, pdfBase64, signatureCount}` or `{ok: false, code, message}`. Transport uses stdin/stdout JSON; stderr is sanitized diagnostics only.
- Python `load_signer(pfx_bytes: bytes, password: bytes) -> PdfSigner` loads key material directly from bytes.
- TypeScript `runSigningWorker(request: WorkerSignRequest): Promise<WorkerSignResponse>` uses a private executable path, bounded stdout, timeout, and sanitized stderr.

- [ ] **Step 1: Write failing PKCS#12 byte-loading tests** using generated self-signed test key/certificate, asserting correct subject and private-key match; include wrong password and mismatched key.
- [ ] **Step 2: Run `python -m pytest server/signing_worker/tests/test_pkcs12.py -q`**; expected: import/function failures.
- [ ] **Step 3: Implement `load_signer`** using pyHanko's documented PKCS#12 signer loader from in-memory byte streams; never create a filesystem path.
- [ ] **Step 4: Run the focused pytest command**; expected: valid PFX loads and invalid inputs fail safely.
- [ ] **Step 5: Write TypeScript client unit tests** for valid protocol response, worker timeout, nonzero exit, oversized output, invalid JSON, and ensuring captured diagnostics never include a sentinel password/PFX string.
- [ ] **Step 6: Run `cd server; npx tsx --test src/services/signingWorkerClient.test.ts`**; expected: tests fail until the client exists.
- [ ] **Step 7: Implement bounded worker invocation** with a fixed executable/script, no shell interpolation, configurable timeout/output cap, request via stdin, and no secrets in thrown errors.
- [ ] **Step 8: Run the focused TypeScript tests and `npx tsc --noEmit`**; expected: all pass.

### Task 2: Add deterministic signed-PDF fixtures and incremental validation core

**Files:**
- Create: `server/signing_worker/pac_signing_worker/validation.py`
- Create: `server/signing_worker/pac_signing_worker/signing.py`
- Create: `server/signing_worker/tests/fixtures.py`
- Create: `server/signing_worker/tests/test_validation.py`
- Create: `server/signing_worker/tests/test_incremental_signing.py`

**Interfaces:**
- Consumes: PDF bytes and loaded pyHanko signer.
- Produces: `inspect_pdf(pdf_bytes) -> PdfInspection` and `append_signature(pdf_bytes, signer, field_name, rect, appearance) -> bytes`.
- `PdfInspection` contains signature count, per-signature integrity/coverage, and modification-policy decision; trust-chain status is distinct from integrity.

- [ ] **Step 1: Add fixture generator** that creates an unsigned PDF, a valid one-signature PDF, a tampered signed PDF, and a certification-restricted PDF using generated ephemeral test keys only.
- [ ] **Step 2: Write failing tests** asserting valid signature integrity, tamper detection, existing signature count, policy rejection, and unchanged prior signed revision bytes after append.
- [ ] **Step 3: Run `python -m pytest server/signing_worker/tests/test_validation.py server/signing_worker/tests/test_incremental_signing.py -q`**; expected: missing functions.
- [ ] **Step 4: Implement inspection** with pyHanko validation APIs; report cryptographic integrity separately from trust path; refuse unsupported encryption and malformed structures.
- [ ] **Step 5: Implement incremental append** using pyHanko incremental writer/signing APIs and unique deterministic field names per request; reject policy-forbidden modifications before writing.
- [ ] **Step 6: Run focused pytest**; expected: prior signature validates after append, new count increments by one, tampered/restricted input is rejected.

### Task 3: Render O1/O2/O3 in the signature field

**Files:**
- Create: `server/signing_worker/pac_signing_worker/appearance.py`
- Create: `server/signing_worker/tests/test_appearance.py`
- Modify: `src/types/portal.ts`
- Modify: `src/components/sign/SignatureOverlay.tsx`
- Modify: `src/components/sign/SigningReview.tsx`
- Modify: `src/features/sign/placement.ts`
- Modify: `src/tests/placement.test.ts`

**Interfaces:**
- Consumes: appearance `{template: "O1"|"O2"|"O3", imageBytes, displayName?, signingTime}` and PDF-point rectangle.
- Produces: one visible appearance within the same cryptographic signature field; frontend placement stores `{x, y, width, height, template}` and retains `width / height === 4 / 3` within numeric tolerance.

- [ ] **Step 1: Add failing Python rendering tests** for O1/O2/O3 labels, Vietnamese full name, server timestamp, image aspect ratio, tiny field bounds, and no text for O3.
- [ ] **Step 2: Run focused pytest**; expected: appearance module/functions missing.
- [ ] **Step 3: Implement vector-based appearance layout** with an embedded Vietnamese-capable font, proportional image fit, and all elements scaled from the field's normalized coordinate system.
- [ ] **Step 4: Render test PDFs to PNG** with the existing available PDF rendering tooling; assert generated text/image bounds stay inside 4:3 field at small and large sizes.
- [ ] **Step 5: Add failing frontend tests** for O1 default selection, switching templates, proportional width/height scaling, page-edge clamping, and O3 placement below the prior 80pt minimum.
- [ ] **Step 6: Run `npm test`**; expected: new assertions fail.
- [ ] **Step 7: Implement template state and placement scaling**; remove independent fixed minimums that distort normalized content, retaining a configurable usability warning rather than forced enlargement.
- [ ] **Step 8: Run `npm test` and `npm run build`**; expected: all placement/template tests pass and frontend compiles.

### Task 4: Route signing through worker and verify both revisions

**Files:**
- Modify: `server/src/services/pdfCryptoSigner.ts`
- Modify: `server/src/routes/signer.ts`
- Modify: `server/src/db.ts`
- Modify: `server/testSigningE2E.ts`
- Modify: `server/package.json`

**Interfaces:**
- Consumes: authenticated signer, uploaded PDF, selected template/rect, user's decrypted PFX and secret.
- Produces: existing `POST /api/signer/sign-pdf` contract extended with `template`; returns output only after worker reports validation success and Node confirms signature count incremented.

- [ ] **Step 1: Extend E2E tests** to sign unsigned PDF, append a second signer to a previously signed PDF, validate two independent signature identities and prior integrity, and reject tampered or policy-restricted PDFs with no download token.
- [ ] **Step 2: Run `cd server; npm run test:e2e`**; expected: current rewrite signer rejects/rewrites or misses new fields.
- [ ] **Step 3: Replace route delegation** with the worker client; keep role/ownership checks, limits, in-memory download TTL, and metadata-only logs.
- [ ] **Step 4: Add audit result fields** for template and prior signature count if schema supports it; migration must be idempotent and preserve historic logs.
- [ ] **Step 5: Run `npm run test:e2e`, `npm run test:security`, and `npx tsc --noEmit`**; expected: unsigned and sequential flows pass; all failure cases return no artifact.

### Task 5: Package/deploy worker and document acceptance gates

**Files:**
- Modify: `deploy/Dockerfile.backend`
- Modify: `deploy/docker-compose.yml`
- Modify: `deploy/nginx.conf`
- Modify: `docs/operations.md`
- Modify: `docs/qa/test-matrix.md`

**Interfaces:**
- Produces: backend image with pinned Python runtime and pinned pyHanko dependencies; public reverse proxy exposes only Node API, never worker endpoint.

- [ ] **Step 1: Add deployment checks** asserting worker executable exists, backend can import pyHanko, proxy has no public worker route, and logs redact request material.
- [ ] **Step 2: Run existing deployment/static tests** and confirm expected failures before manifest edits.
- [ ] **Step 3: Add minimal Python runtime/dependency install** in the backend image with pinned versions; run worker as same unprivileged service account and disable network access where deployment permits.
- [ ] **Step 4: Document health/readiness checks, memory sizing, worker timeout, error codes, and Acrobat/Foxit two-signature acceptance steps** without sample customer files.
- [ ] **Step 5: Run Python unit tests, backend security/E2E tests, frontend tests/build, Docker build if daemon is available, and manual Acrobat acceptance if a test station is available.** Record unavailable external gates as unverified, never passed.

## Self-review

- Spec coverage: worker privacy/in-memory PKCS#12 (Tasks 1, 5); incremental append/signature policy/post-validation (Tasks 2, 4); O1/O2/O3 and proportional 4:3 sizing (Task 3); metadata-only logging and memory-only download (Task 4); deployment/Acrobat gate (Task 5).
- Failure inputs are covered in Tasks 1–4 and listed under Review Focus.
- Shared interface names/types are defined at worker protocol, inspection, appearance, and route boundaries above.
- No PDF output is returned until post-sign validation verifies prior and new signatures.
