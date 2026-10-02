# PAC Sign Portal enhancements — Design

**Status:** Draft for user review  
**Canonical requirements:** `REQUIREMENTS-CURRENT.md`

## 1. Goal and scope

Extend the current internal PDF signing portal with local-or-LDAP authentication, optional TOTP MFA, configurable email and notification delivery, three signature appearances with fully proportional resizing, user-directed delivery of signed PDFs, and sequential digital signatures that preserve earlier signatures.

The existing React/Vite frontend, Express/SQLite backend, encrypted PFX storage, and Admin/Signer authorization remain. Entra ID, Microsoft Graph, OAuth mail integrations, signing on behalf of another user, and permanent PDF storage remain out of scope.

## 2. Architecture

### Identity and MFA

- Keep one application user record with an explicit authentication source (`local` or `ldap`) and a stable directory identifier for LDAP accounts. Never infer account identity by matching display name or email.
- Local passwords continue to use bcrypt. LDAP passwords are checked by binding to the configured local Active Directory and are never stored by the portal.
- An Admin-only directory settings page owns LDAPS/verified StartTLS configuration, a read-only bind account, user search/mapping, connection test, manual sync, and configurable periodic sync. Sync updates directory-owned identity/profile fields only; Admin-owned roles, lock state, image, PFX, signing permission, and MFA policy remain untouched. AD-disabled/deleted accounts are marked unavailable for login rather than deleting audit history.
- Preserve a separately managed local Admin account for directory outages. Directory users receive no application role automatically; Admin grants roles explicitly.
- Password success is not session success when MFA is required. Login first creates a short-lived, server-side MFA challenge; only a valid TOTP or one-use recovery code creates the HttpOnly session. Store TOTP secrets encrypted, hash recovery codes, prevent reuse of a TOTP time step, and audit enrollment/reset/disable/recovery events.

### Email and notifications

- Add a mail service behind the Express backend using SMTP with TLS/STARTTLS. Gmail and Outlook are SMTP profiles only when the organization permits SMTP AUTH; OAuth is a separate future feature. SMTP credentials are encrypted at rest and never returned by settings APIs.
- Add Admin settings for connection/test email, notification switches, recipient policy, template management, and an allowlist of template variables. Templates use escaped values; no executable expressions.
- Aggregate failed-login alerts by configurable threshold/window and apply a cooldown so an attacker cannot trigger one email per attempt. Other configurable events include account lockout, directory sync/connection failure, MFA lifecycle, certificate expiry, account/permission changes, and signing success.
- Keep automatic signing-success notifications separate from a Signer’s deliberate “email this signed PDF” action. Automatic attachment is off by default. The deliberate send flow accepts one or more validated recipients, applies Admin recipient/domain/size policy, uses an Admin-managed template, and reports mail failure without undoing a successful signature or removing the user’s download.
- Deliver the signed PDF from memory and retain no mail copy or document content in logs. Audit only metadata (actor, recipients, file name, timestamp, delivery result).

### PDF appearance and sequential signing

- Keep React/PDF.js for viewing and placement. Send the chosen appearance ID (`O1`, `O2`, `O3`), 4:3 placement, signer display name, signature image, PDF bytes, PFX bytes and PFX password to the authenticated backend signing flow.
- Replace PDF mutation/signature assembly in `pdf-lib`/`node-forge` with a private pyHanko signing worker. Node remains the authorization and PFX-decryption boundary; the worker receives only a single authorized signing request over a private backend-only channel and returns the resulting PDF in memory. It is never directly exposed to browsers or the public reverse proxy. No secrets, PDF bytes, or PFX material appear in arguments or logs.
- First prove that the worker can construct/use pyHanko signer objects from PKCS#12 bytes entirely in memory. No plaintext PFX or PDF temporary file is an allowed fallback without a separate design review.
- The worker creates the visible appearance and cryptographic signature in the same PDF incremental revision. It must not round-trip a previously signed PDF through a full rewrite. O1 is image + server signing time; O2 is image + full display name + server signing time; O3 is image only. The entire appearance scales uniformly inside the 4:3 field; the image keeps its aspect ratio. Use a Vietnamese-capable embedded font for O1/O2.
- Before signing an existing signed PDF, verify each existing signature’s cryptographic integrity and inspect DocMDP/FieldMDP/certification restrictions. Trust-chain uncertainty is reported separately from cryptographic integrity. If signatures are damaged, the file is unsupported/encrypted, or policy prevents adding the requested signature field, reject with a specific error and return no output.
- After signing, independently verify the new signature and all previous signatures. Each signing event creates one new CMS/PAdES signature and one signing-log row. Acrobat acceptance must show two independent signatures after two sequential signing rounds and preserve the validity of the first.

## 3. Data and security boundaries

- SQLite migrations add authentication source/directory identity and disabled state, encrypted MFA/LDAP/SMTP settings, MFA challenge/recovery state, notification preferences/templates, and email delivery audit metadata. LDAP sync never assigns elevated roles.
- Existing PFX encryption and master-key handling remain the basis for secret-at-rest protection. TOTP seeds, LDAP bind secret, SMTP password/app password, and any other recoverable credentials use the same authenticated encryption boundary.
- PDF, signature worker request/response, and outbound attachment remain in bounded memory only. Enforce the existing upload/page limits and a configurable mail attachment limit; do not persist attachments for retries.
- Apply rate limits to local/LDAP login, MFA verification/recovery, directory test/sync, mail test/send, and signing. Never log passwords, OTP/recovery values, PFX contents, PDF data, or template-expanded sensitive content.
- Local login remains available if LDAP is unavailable. SMTP failure cannot revoke a completed signing operation. Signing-policy or previous-signature validation failure must stop signing.

## 4. Failure behavior

- Invalid credentials return a uniform authentication error. MFA challenge expiry, invalid/replayed TOTP, exhausted recovery codes, locked users, disabled AD accounts, and directory outages are distinct internally and safely generic to the login response; audit/aggregate alert detail without exposing account existence.
- Directory sync is idempotent and reports created, updated, disabled, unchanged, and conflicted users. Conflicts never merge identities automatically.
- A missing/failed pyHanko worker, malformed response, invalid certificate, rejected prior signature, forbidden certification change, or post-sign validation failure returns no signed output and records a safe failure event.
- Email configuration/test/send errors are visible to Admin/Signer. Email failure after signature preserves both the signed download and successful signing log and creates a separate failed-delivery audit entry.

## 5. Verification and rollout gates

1. Generate synthetic PDF/PFX fixtures in tests; do not depend on excluded customer documents or real PFX files.
2. Unit/integration tests cover migrations, local and LDAP login, sync idempotency/collisions/disabled accounts, MFA enrollment/challenge/replay/recovery, SMTP secret encryption and template escaping, notification aggregation, recipient policy, and attachment size limits.
3. PDF tests cover O1/O2/O3 appearance, 4:3 proportional resize at very small and large sizes, PFX identity matching, unsigned signing, second sequential signature, preserved prior ByteRange/CMS, tampered prior signature rejection, and certification/field-lock restrictions.
4. E2E tests verify email failure does not undo signing and no PDF or clear credential is written to persistent storage or logs.
5. Release acceptance requires a real local-AD/LDAPS test, a real SMTP test account, and Acrobat/Foxit validation of a two-signature PDF. Docker build/run and master-key backup/restore must include the new worker/runtime and encrypted settings.

## 6. Implementation decomposition

Deliver as three testable workstreams with separate plans: (1) pyHanko worker, appearance templates, and incremental signing; (2) SMTP settings/templates/notifications and user-directed PDF delivery; (3) LDAP/local identity, sync, and TOTP MFA. Shared API/database contracts are defined before dependent tasks; email signing delivery follows the PDF worker, while authentication can proceed independently after the common user model is agreed.

## 7. Reference material

- pyHanko signing, incremental writer, PKCS#12, appearances, and PAdES: https://docs.pyhanko.eu/en/v0.22.0/lib-guide/signing.html
- pyHanko signature fields and document modification policies: https://docs.pyhanko.eu/en/v0.24.0/lib-guide/sig-fields.html
- pyHanko signature integrity/coverage validation: https://docs.pyhanko.eu/en/latest/api-docs/pyhanko.sign.validation.html
