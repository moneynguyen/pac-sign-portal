# Admin filters and email format — 2026-10-02

## Behavior

- Signing logs accept optional `fromDate` / `toDate` in YYYY-MM-DD. Calendar days include both endpoints in Vietnam UTC+7. Invalid dates/reversed ranges return 400. Owner restriction remains; admin's 200-row cap applies after filtering. Search works on returned rows.
- User filters have aligned labels. Email and department are independent columns. Name/department headings toggle Vietnamese ascending/descending sorting; mobile cards provide a separate sort selector. Search includes email/department and composes with Local/AD and status filters.
- Email templates open on their saved text/HTML format. Switching tabs preserves drafts and does not convert/save. Saving the active format regenerates the other body and uses the canonical API response.
- Text mode sends text only, generates escaped simple HTML for editing, and asks before replacing customized HTML. HTML mode sends HTML with generated text fallback. Conversion deliberately retains case-sensitive variables in headings.
- Popups close using X only. Save failures retain the draft. Saving notification policy does not replace template drafts.

## Compatibility

An idempotent migration adds `email_templates.format`, default `html`, preserving existing bodies and delivery. Older API callers omitting format retain legacy independent-body behavior. New editor always passes format.

## Verification

- Full frontend `npm test`, backend `npm test` (bundled Python signing worker), production build: passed.
- New heading conversion regression: demonstrated failing before fix, 6/6 email template tests passed after fix; signed-document delivery tests 4/4 passed.
- Independent review: heading conversion defect fixed; unnecessary plain-text confirmation corrected using saved baseline.
- Isolated browser fixture: draft tab switching, overwrite confirmation, successful-save regenerated HTML, aligned user filter inputs, source filtering and header sorting checked. Mobile 375px has no horizontal overflow in user management and exposes sorting selector.
- Browser tool could not fill native segmented date controls (values remained empty); date boundary/owner/limit behavior is covered by backend HTTP integration tests, but selecting dates in a real browser should be manually smoke-tested.
- No real user, PFX, or outbound email modified by the UI fixture.

## Existing warnings outside scope

Lint exits successfully with 10 existing warnings. Build warns about a large bundle. Dependency audit reports a high-severity node-forge RSA verification advisory with no available npm fix; assess separately before public deployment. This change does not declare the application production-ready.
