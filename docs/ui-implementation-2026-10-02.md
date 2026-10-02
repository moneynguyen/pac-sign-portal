# Phú Hưng UI implementation — 2026-10-02

Implemented the approved emerald User/Admin direction and responsive mobile signing within the existing React application. The supplied transparent Phú Hưng PNG is copied without pixel changes (matching SHA256 hashes); no recreated logo or recoloring.

## Changes

- Desktop sidebar with role-aware destinations; mobile menu reuses the shared focus-trapped, X-only Modal.
- Shared brand on application shell, login forms, favicon and document title.
- User upload, placement, confirmation and result layouts refreshed. Existing signing APIs unchanged.
- Real O1/O2/O3 appearance previews, proportional 4:3 sizing, 18pt minimum width, direction buttons, tap placement and pointer-based dragging.
- Correct page-bound guard: never clamp a landscape signature against unloaded/default dimensions or another PDF page's bounds. Review/back restores the placement's page.
- Admin six-column summary table, readiness badges instead of long serials, per-user management modal with image/PFX/MFA/password/lock actions. Existing eligibility checks and API methods preserved.
- Failed signing and failed/partial email delivery use X-only feedback dialogs; email status also remains inline.
- Focus indicators, 44px button targets, safe-area action bar and reduced-motion styles.

## Verification

- Root `npm test`: passed, including branding/role navigation, real appearance choices, native consent checkbox, placement math and unloaded/mismatched-page guards.
- `npm run build`: passed. Existing large bundle warning remains (~1.33MB minified).
- `npm run lint`: exit 0, warnings remain (backend regex/unused imports, effect state synchronization and test fixture refresh).
- Independent read-only review: page-loading regression found, fixed and rechecked; no Critical/Important issues remained in that fix review.
- Browser: real application Admin page at `http://127.0.0.1:5174/` shows new branding and layout.
- Isolated synthetic fixture: mobile 375px, effective ~376px in user Chrome, desktop 1440px and landscape ~812px. No horizontal document overflow in measured mobile/landscape checks. Visible buttons measured at least44px after target-size correction.
- Synthetic 900×600 PDF: x730 preserved through confirmation/back. On viewing a different 300×400 page, placement controls disabled and coordinates unchanged. Minimum-size O2 produced width18/height13.5; right-button movement x730→734 without changing ratio.
- Synthetic email failure: error dialog appears; Escape does not close it; X closes it. Mobile navigation uses the same dialog mechanism.
- Agent-browser axe call returned zero passes and zero checks as well as zero violations: inconclusive, NOT accessibility compliance evidence.

## Artifacts / limitations

- `output/ui-concepts/2026-10-02/admin-phu-hung-final.png`
- `output/ui-concepts/2026-10-02/mobile-phu-hung-final.png`
- `tests/ui-smoke.html` is a dev-only fixture with synthetic identity/PDF and blocked backend mutations. Not an authenticated product route; not shipped in the normal application entry bundle.
- No database, user permissions, PFX, SMTP configuration or production signed documents changed. No real signing/email delivery performed this turn.
- Not yet tested on physical iOS/Android devices or screen readers; no WCAG compliance claim. Admin settings pages inherit the shell but were not individually redesigned.
- Nothing committed or pushed. Existing unrelated mockup docs/output were preserved.
