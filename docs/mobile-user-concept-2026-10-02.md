# Mobile User concept — 2026-10-02

Status: image concept only. No responsive product code changes and no real-device verification.

Asset: `output/ui-concepts/2026-10-02/04-mobile-user.png`.

Created with the built-in ImageGen tool, using UI/UX Pro Max touch-layout guidance. Synthetic document and identity only.

## Proposed interaction

- Upload PDF with certificate/signature readiness shown before placement.
- Keep PDF visible above compact signature controls; omit desktop sidebar.
- O1: signature image plus timestamp. O2: image, name, timestamp. O3: image only.
- Scale every appearance element together; implementation must enforce the exact 4:3 placement rectangle. Generated image geometry is illustrative.
- Provide touch-to-place, drag, size slider, and direction buttons; aim for at least 44px targets.
- Continue to a separate signing confirmation before cryptographic signing.
- Signed result supports download and recipient email with explicit send feedback.
- No permanent PDF archive; temporary-file lifecycle must follow backend policy.
- Any modal version of the control panel must include X and obey the existing explicit-close policy. A decorative grab handle in this image does not define swipe-to-dismiss behavior.

Illustrative labels (including size limits and timestamps) must be reconciled with actual backend configuration before implementation. This concept is not evidence that signing, email delivery, or mobile accessibility tests passed.

## Final generation prompt

```text
Use case: ui-mockup.
Create a polished high fidelity MOBILE USER UI concept presentation for the Vietnamese internal PDF digital signing web app "PAC Sign Portal". One landscape board, three complete portrait smartphone screens side by side, equal scale, flat front view with subtle rounded device outlines. Light neutral presentation background, no decorative art. Large highly legible Vietnamese text, careful spacing, realistic usable interfaces. Consistent emerald #17674F, white, pale gray #F3F5F7 and dark #20332F, Inter-like font. Brand is text PAC only, no invented logo.

Screen 1 heading outside phone "01 · Tải tài liệu". Inside: minimal header "PAC Sign Portal", small avatar MA, greeting "Chào Minh An"; main heading "Ký tài liệu PDF"; three simple steps "Tải PDF — Đặt ký — Xác nhận" current step 1. Large upload card with document icon, "Chọn file PDF", "Từ điện thoại của bạn"; selected file card "Bao_cao_noi_bo.pdf", "3 trang · 1,2 MB"; small green readiness label "Ảnh ký và chứng thư đã sẵn sàng"; bottom safe-area primary action "Đặt chữ ký". No sidebar, no file archive or document library.

Screen 2 outside heading "02 · Đặt chữ ký". Inside small back arrow and title "Đặt chữ ký", PDF area remains clearly visible in top HALF of viewport: synthetic Vietnamese internal report page with short text lines, table, approval area. A small blue handwritten signature naturally overlays the page inside an emerald dashed selection rectangle of exact 4:3 proportions, NO solid white background, no black border on actual signature. Below signature inside guide two small centered lines "Minh An" and "02/10/2026 09:30". Above PDF compact "Trang 1 / 3" and zoom minus/plus. Bottom HALF is open inline control panel with title "Mẫu chữ ký", three adjacent compact preview cards O1 O2 O3: same handwritten image in all; O1 ONLY signature and timestamp below; O2 signature with full name below and timestamp below (SELECTED green outline); O3 ONLY signature, no text. Compact slider "Kích thước" with small-to-large adjustment maintaining4:3 and scaling ALL contents. Row of four adequately large direction arrow buttons as alternatives to dragging; hint "Chạm để đặt · Kéo để di chuyển". Sticky primary bottom action "Tiếp tục" with safe-area padding, this is NOT immediate signing. Include no invisible controls, no sidebar. Optimize space so all controls fit without covering the report completely.

Screen3 outside heading "03 · Tải xuống / Gửi email". Inside same header, green check icon, title "Ký thành công", file card "Bao_cao_noi_bo.pdf", secondary text "Người ký: Minh An"; prominent primary "Tải PDF đã ký". Separate clean card "Gửi tài liệu qua email", labeled email field "Email người nhận" with "nguoinhan@congty.vn"; button "Gửi email"; green successful feedback panel "Đã gửi email thành công" with check icon. Quiet note "File tạm thời được xóa sau 15 phút"; lower outlined button "Ký tài liệu khác". No promise of permanent file storage, no cloud archive. Button targets visually at least44px, labels readable and short, safe-area footer. Faithful mobile website, not desktop shrinking. Crisp professional UI concept, all three phone screens fully visible. No marketing slogans, no luxury gold brand, no gradients, no photograph, no illegible tiny text.
```

