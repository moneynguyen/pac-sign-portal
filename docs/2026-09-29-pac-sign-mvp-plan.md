# PAC Sign Portal MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` task-by-task.

**Goal:** Hoàn thiện PAC Sign Portal thành MVP ký PDF nội bộ end-to-end: Admin quản lý local user/ảnh/PFX, PDF dùng đúng chứng thư và private key của user, Acrobat đọc được chữ ký, chỉ lưu metadata log và không lưu PDF lâu dài.

**Architecture:** React/Vite gọi REST API Express. SQLite lưu user, metadata chứng thư và logs; PFX cùng mật khẩu được mã hóa AES-256-GCM. Backend tạo detached PKCS#7, nhúng signer certificate và chain, trả file qua download token có TTL.

**Tech Stack:** React 19, TypeScript, Vite, Express, SQLite/better-sqlite3, node-forge, pdf-lib, PDF.js.

**Spec:** `REQUIREMENTS-CURRENT.md`

## Global Constraints

- Một tài liệu chỉ có một người ký tại một vị trí.
- Vùng ký luôn giữ tỷ lệ 4:3 nhưng được di chuyển và resize.
- Chỉ Admin được nhập/thay ảnh ký và PFX.
- Chỉ user đủ ảnh 4:3, PFX, private key và chứng thư hợp lệ mới được Enable.
- Không lưu PDF gốc hoặc PDF đã ký lâu dài; chỉ lưu metadata log.
- Quy mô ban đầu khoảng 10 lượt ký/ngày.
- MVP dùng local account; chưa tích hợp AD/Entra ID.

## Current Status and Known Problems

1. Frontend đã dùng API thật cho đăng nhập, Admin, ký và nhật ký.
2. PFX và mật khẩu đã được mã hóa trước khi lưu SQLite.
3. Download và signing-log endpoint đã yêu cầu JWT; download kiểm tra owner/Admin.
4. Hai PDF người dùng cung cấp đều còn placeholder `/ByteRange [0 1000000000 1000000000 1000000000]`.
5. PFX chứa hai certificate nhưng code cũ chọn CA certificate cuối cùng, không chọn leaf certificate khớp private key.
6. CMS cũ chỉ nhúng CA certificate nên Acrobat báo `Signature is INVALID` và khóa `Show Certificate`.
7. Code hiện tại đã chọn leaf certificate theo RSA modulus, nhúng chain và ghi ByteRange thật; còn phải nghiệm thu độc lập bằng Acrobat.
8. Metadata import cũ mang serial CA; database development đã được cập nhật về leaf serial `340000003CB79657B4C881DE5800000000003C`.
9. Admin từng tự khóa chính mình; backend đã có regression guard chống self-lock.
10. Production đã fail-fast với secrets bắt buộc; frontend dùng HttpOnly SameSite cookie. Development vẫn có secret/mật khẩu demo và không được dùng để public.
11. Đã có rate limiting và cấu hình HTTPS deployment; chưa chạy restore drill hoặc thiết kế rotation master key.

## Review Focus

- PFX nhiều certificate: chọn certificate khớp private key và nhúng đúng chain.
- PDF có CropBox/rotation: vùng ký phải đúng vị trí user chọn.
- CMS vượt placeholder: fail rõ ràng, không trả visual-only là thành công.
- Token tải hết hạn/khác owner: trả 410/403, không rò rỉ PDF.
- User bị khóa, thiếu ảnh/PFX hoặc certificate hết hạn: UI và API cùng từ chối ký.

---

### Task 1: Hoàn tất bộ ký PDF chuẩn Acrobat

**Files:**
- Modify: `server/src/services/pdfCryptoSigner.ts`
- Modify: `server/testBackend.ts`
- Modify: `server/generateSignedSample.ts`
- Verify: `sample/Signed_Sample_Weekly_Report_PKCS7.pdf`

**Produces:** `createCryptographicallySignedPdf(...): Promise<{ signedPdfBytes: Buffer; isRealCryptoSigned: boolean }>`.

- [x] Giữ regression test so sánh RSA modulus của certificate với private key.
- [x] Parse `/ByteRange`; cấm placeholder `1000000000`; range cuối phải bằng độ dài PDF.
- [x] Parse `/Contents`; yêu cầu CMS có leaf serial và đủ certificate chain.
- [x] Chọn leaf bằng public-key/private-key match; dùng leaf ở `addSigner`; nhúng toàn bộ chain.
- [x] ByteRange chỉ loại trừ token `<...>` của `/Contents`.
- [x] Chạy `cd server; npm test; npx tsc --noEmit; npx tsx generateSignedSample.ts`.
- [ ] Mở PDF trong Acrobat: `Show Certificate` phải hoạt động, certificate là Nguyễn Văn Tiến, không còn lỗi formatting. Nếu CA chưa trusted chỉ được báo lỗi trust-chain.
- [x] Render trang ký bằng Poppler; khung 4:3 và serial không tràn.

### Task 2: Đồng bộ metadata certificate và trạng thái Enable

**Files:** `server/src/routes/admin.ts`, `server/src/routes/signer.ts`, `server/src/db.ts`, `server/testSecurity.ts`.

- [x] Test import PFX nhiều certificate phải trả leaf serial `340000003CB79657B4C881DE5800000000003C`, `hasPrivateKey=true`, `readyForSigning=true`.
- [x] Test PFX có certificate không khớp key phải trả 400.
- [x] Thêm migration idempotent parse lại PFX cũ và cập nhật leaf subject/issuer/serial/validity.
- [x] Signing log lấy serial thực sự dùng ký, không lấy metadata cũ.
- [x] Chạy `npm test` và `npx tsc --noEmit` trong `server`.

### Task 3: Kiểm thử end-to-end qua API và giao diện

**Files:** Create `server/testSigningE2E.ts`; modify `server/package.json`, `docs/qa/test-matrix.md`.

- [x] Cho phép `DB_PATH` và `PFX_MASTER_KEY` từ environment để test dùng database cô lập.
- [x] Qua API: tạo user, upload ảnh, import PFX và Enable signing.
- [x] Signer login, gửi PDF + placement vào `/api/signer/sign-pdf`.
- [x] Test download: không JWT -> 401; user khác -> 403; owner -> PDF; hết hạn -> 410.
- [x] Parse PDF tải về: ByteRange, CMS leaf, chain, kích thước; kiểm tra signing log đúng filename/user/leaf serial.
- [x] Test API từ chối ảnh ký PNG giả, chứng thư chưa/hết hiệu lực và metadata chứng thư cũ; test Rect trên CropBox/xoay 0/90/180/270.
- [ ] Test UI: Admin import/crop/Enable; Signer upload/đặt vùng/ký/tải; mở kết quả bằng Acrobat.

### Task 4: Hardening trước khi public Internet

**Files:** `server/src/middleware/auth.ts`, `server/src/index.ts`, `src/services/apiPortalService.ts`, `.env.example`, `README.md`, `server/testSecurity.ts`.

- [x] Production thiếu `JWT_SECRET` hoặc `PFX_MASTER_KEY` phải từ chối khởi động.
- [x] CORS dùng allowlist từ `CORS_ORIGIN`; không dùng `origin: '*'` production.
- [x] Rate-limit `/auth/login` và `/signer/sign-pdf`; vượt ngưỡng trả 429.
- [x] Chuyển JWT sang HttpOnly Secure SameSite cookie; logout xóa cookie.
- [x] Thêm security headers tương đương Helmet; kiểm tra MIME/magic bytes, placement hữu hạn/trong trang, giới hạn 20MB/100 trang.
- [x] Security tests: brute force, token giả, IDOR, self-lock, malformed placement, MIME/magic bytes sai và sai password PFX.
- [x] JWT chỉ được phát qua HttpOnly cookie, không trả token trong JSON cho JavaScript.
- [x] Admin/Signer dùng mật khẩu tạm bị chặn khỏi thao tác đặc quyền cho đến khi đổi mật khẩu.
- [x] Admin-only không được bật ký hoặc gọi endpoint ký nếu thiếu role `Signer`.
- [x] Production database rỗng chỉ seed một Admin với mật khẩu từ secret và bắt đổi mật khẩu.

### Task 5: Deployment và vận hành

**Files:** Create `deploy/docker-compose.yml`, `deploy/nginx.conf`, `docs/operations.md`; modify `README.md`.

- [ ] Frontend/backend multi-stage build, backend chạy user `node`, chỉ expose reverse proxy. (Manifest hoàn tất; còn cần Docker daemon để xác nhận image build.)
- [x] Nginx terminate TLS, giới hạn upload 25MB để bao gồm multipart overhead và timeout hợp lý.
- [x] Persist SQLite ở named volume; master key/JWT nằm trong external production env không commit.
- [x] Tài liệu hóa và test restore SQLite WAL cùng master key bằng SQLite online backup API, giải mã lại PFX và xác nhận leaf serial sau restore.
- [x] Không log password/PFX/JWT/PDF; tài liệu hóa dữ liệu lưu và TTL download.
- [ ] Acceptance gate: unit, security, E2E, production build và Acrobat trên máy đã/chưa trust CA.

## Definition of Done

- Acrobat đọc được signer certificate và xác minh integrity thành công.
- Leaf certificate trong PDF khớp private key; chain được nhúng đầy đủ.
- Phân biệt rõ lỗi trust CA với lỗi cryptographic/formatting.
- UI/API cùng chặn ký khi thiếu điều kiện.
- PDF chỉ tồn tại trong memory cache theo TTL.
- Logs đúng user, filename, timestamp và leaf serial.
- Tất cả test frontend/backend/security/E2E và production build đạt.
- Deployment có HTTPS, external secrets và backup/restore đã thử nghiệm.
