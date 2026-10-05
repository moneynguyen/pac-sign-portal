# Session timeout

- All local/LDAP users and admins: 30 minutes without interaction; absolute maximum 8 hours.
- Trusted pointer, keyboard, wheel and touch interactions send an authenticated activity request, at most once every 5 seconds (pending interaction is flushed).
- GET requests, session restoration, automatic polling, focus/visibility alone do not renew the session.
- SQLite `idle_sessions` stores only a SHA-256 token identifier, last activity and JWT expiry. No raw token is persisted.
- Server authentication rejects expired sessions and the activity endpoint cannot revive them. Idle-expired records remain until JWT expiry, surviving restarts.
- Frontend expires the UI and shows an X-close popup. Resume checks the shared tab deadline before expiring; a different shared login reloads the actual profile instead of revoking its cookie.
- Requests issued before logout, login or token rotation cannot overwrite or expire the new session.
- Existing sessions without a stored timestamp use the JWT issuance time, not deployment time. Sessions older than 30 minutes must sign in again after deployment.
- VM's existing sessionVersion, jti and logout/password-reset revocation mechanisms are preserved.
- No PFX, user privileges, MFA policy or SMTP settings are changed.

Verification: `npm test`, `npm run build`, backend `npm test` (Docker includes Python signing worker). New tests: `server/testIdleSession.ts`, `tests/idleSession.test.ts`, `tests/idleSessionFetch.test.mjs`.
