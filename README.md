# PAC Sign Portal — Prototype Cổng Ký Số Doanh Nghiệp Nội Bộ

**PAC Sign Portal** là cổng ký số PDF nội bộ dành cho doanh nghiệp, hỗ trợ tài khoản local và LDAP/Active Directory, TOTP MFA, khung ký **tỷ lệ 4:3**, quản lý PFX tập trung và xử lý PDF tạm thời.

---

## 🛠️ Công Nghệ Sử Dụng

- **Frontend Framework**: React 19 + TypeScript + Vite.
- **Backend**: Node.js + Express + SQLite; JWT cho xác thực và phân quyền.
- **PDF Engine**: PDF.js hiển thị tài liệu; backend dùng worker Python/pyHanko để ký PAdES incremental bằng PFX, giữ chữ ký trước khi ký tiếp.
- **Bảo vệ khóa**: PFX và mật khẩu được mã hóa AES-256-GCM trước khi lưu; PDF chỉ nằm trong bộ nhớ tối đa 15 phút để tải về.
- **Icons & Styling**: Lucide React + Enterprise CSS Design System Tokens (Tone màu chủ đạo: Emerald Green `#17674F`, Gold `#B5A363`, Background `#F3F5F7`).
- **Testing**: Test suite thuần TypeScript kiểm tra toán học 4:3, clamping và zoom scale (`src/tests/placement.test.ts`).

---

## 🚀 Hướng Dẫn Cài Đặt & Chạy Ứng Dụng

### 1. Cài đặt các gói phụ thuộc (Dependencies)
```bash
npm install
```

### 2. Cài và chạy backend (terminal 1)
```bash
cd server
npm install
npm run dev
```

Backend mặc định chạy tại `http://localhost:5000`.

Sao chép `.env.example` thành `.env` và thay toàn bộ secret trước khi triển khai. Ở production, backend sẽ từ chối khởi động nếu thiếu `JWT_SECRET`, `PFX_MASTER_KEY`, `CORS_ORIGIN` hoặc `BOOTSTRAP_ADMIN_PASSWORD`. Database production rỗng chỉ tạo một Admin và bắt buộc đổi mật khẩu. Backend cần Python 3.10 trở lên cho signing worker; môi trường Docker cài worker từ `server/signing_worker/pyproject.toml`, còn khi chạy trực tiếp hãy cài package này vào môi trường Python riêng và cấu hình `SIGNING_WORKER_PYTHON` trỏ tới executable đó. Worker cần có font DejaVu Sans để hiển thị tiếng Việt trong mẫu O1/O2.

Triển khai Docker/Nginx TLS, backup và phục hồi được mô tả trong [`docs/operations.md`](docs/operations.md).

### 3. Chạy frontend (terminal 2)
```bash
npm run dev
```
Mở trình duyệt tại địa chỉ: `http://localhost:5173/`

Frontend gọi `/api` cùng origin thông qua proxy Vite để giữ cookie đăng nhập, kể cả khi mở bằng `localhost` hoặc `127.0.0.1`. Nếu backend chạy ở cổng khác, đặt `API_PROXY_TARGET` (mặc định `http://127.0.0.1:5000`). Không dùng `VITE_API_BASE_URL` để đổi hostname API ở môi trường dev. Production nên đưa `/api` qua reverse proxy cùng origin; cấu hình API khác site không tương thích cookie `SameSite=Strict`.

### 4. Kiểm tra build và backend
```bash
npm run build
cd server
npm test
npx tsc --noEmit
```

### 5. Chạy bản Build Preview sản phẩm
```bash
npx vite preview --port 4173
```
Mở trình duyệt tại địa chỉ: `http://localhost:4173/`

### 6. Chạy bộ Unit Tests kiểm tra toán học 4:3
```bash
npm test
```

---

## 🔑 Tài Khoản Thử Nghiệm (Demo Accounts)

Các tài khoản dưới đây chỉ được seed khi tạo cơ sở dữ liệu development lần đầu. Hãy đổi/xóa các tài khoản này trước khi triển khai thật.

| Username | Mật khẩu | Vai trò | Trạng thái Enable Ký | Ghi chú |
|---|---|---|---|---|
| `nmanh` | `Password123!` | Signer | **Chưa Enable** | Cần Admin nhập PFX thật và mẫu ảnh trước khi bật quyền ký |
| `ttlinh` | `Password123!` | Signer | **Chưa Enable** | Trần Thu Linh — Bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên |
| `admin` | `Admin123!` | Admin | **Chưa Enable** | Quản trị viên hệ thống — Quản lý User, Crop ảnh & PFX |

---

## ✨ Danh Sách Tính Năng Đã Triển Khai (Task 1 – Task 6)

1. **Đăng nhập Local / LDAP & Điều hướng Vai trò (`/login`, `/admin/login`)**:
   - Màn hình đăng nhập User và Admin riêng biệt.
   - Luồng bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên (`mustChangePassword`).
   - Phân quyền theo vai trò (`Signer` / `Admin`) và trang `/403` khi truy cập trái phép.
   - Đồng bộ danh tính LDAP/AD theo định danh ổn định; xác thực mật khẩu bằng bind trực tiếp, TLS có xác minh chứng thư.
   - MFA TOTP tùy chọn, challenge đăng nhập ngắn hạn, chống phát lại, recovery codes dùng một lần và quy trình Admin reset có audit.
2. **Luồng Ký số 3 bước (`/sign`)**:
   - Bước 1: Upload tệp PDF cục bộ (hỗ trợ kéo thả, kiểm tra giới hạn 20MB/100 trang, xử lý lỗi PDF hỏng/mật khẩu).
   - Bước 2: Hiển thị PDF bằng PDF.js (chuyển trang, zoom 50%–200%, vừa màn hình) kèm khung ký **tỷ lệ 4:3** di chuyển & resize trực quan.
   - Bước 3: Màn hình xác nhận với checkbox đồng ý ký, hiển thị chi tiết danh tính và thông tin chứng thư.
   - Bước 4: Backend ký số PDF bằng PFX/private key, trả liên kết tải có xác thực và hết hạn sau 15 phút.
3. **Quản lý Admin (`/admin/users`)**:
   - Danh sách người dùng local, bộ lọc trạng thái, công tắc khóa tài khoản (`isLocked`) và đặt lại mật khẩu tạm.
   - **Cắt ảnh chữ ký 4:3 (`ImageCropModal`)**: Tải ảnh PNG/JPEG, kéo thả di chuyển, phóng to/thu nhỏ, nút đặt lại và xem trước Appearance hiển thị trên PDF.
   - **Thiết lập chứng thư PFX (`CertificateModal`)**: Tải tệp PFX, nhập mật khẩu解密, tự động kiểm tra Private Key, Serial, Subject và hạn hiệu lực.
   - **Ràng buộc Enable Ký**: Chỉ cho phép bật công tắc "Enable ký" khi người dùng đã có cả ảnh 4:3 và chứng thư PFX hợp lệ có Private Key.
4. **Nhật ký Ký số (`/signing-log`) & Nhật ký Admin (`/admin/audit`)**:
   - Trang `/signing-log` hiển thị bảng lịch sử lượt ký (metadata tên file, người ký, thời gian) không lưu file PDF trên đĩa server.
   - Trang `/admin/audit` ghi nhận các thao tác quản trị tài khoản, cấp quyền và PFX.
5. **Email, thông báo & bảo mật (`/admin/mail`, `/admin/notifications`, `/admin/directory`)**:
   - SMTP có kiểm tra kết nối; secret được mã hóa và không trả lại qua API.
   - Bật/tắt email ký thành công, đăng nhập lỗi theo ngưỡng, lỗi email, LDAP và Admin reset MFA; template email được kiểm tra biến/HTML.
   - MFA bật/tắt riêng từng user trong **Quản lý User**. User chưa đăng ký được yêu cầu thiết lập TOTP trước khi dùng portal; reset giữ yêu cầu MFA, tắt xóa factor của user đó.
   - Mật khẩu local tối thiểu 8 ký tự, có chữ và số. Popup chỉ đóng bằng X và hiển thị lỗi/kết quả thao tác rõ ràng.

---

## 🧪 Kết Quả Kiểm Thử (Test Results)

- **Unit Tests (`runTests.ts`)**: `4/4 Passed` (Khung ký cố định 4:3, Resize 200x150, Clamping ranh giới trang, Zoom independence).
- **Frontend Build (`npm run build`)**: biên dịch TypeScript và đóng gói thành công.
- **Backend Tests (`cd server; npm test`)**: kiểm tra bảo mật, ký incremental, LDAP sync/auth, TOTP/recovery, API Admin, email và backup/restore. Một số bài ký dùng PDF/PFX tổng hợp trong bộ test.

---

## 📂 Cấu Trúc Thư Mục

```text
src/
├── styles/
│   └── tokens.css             # Theme CSS variables (#17674F, #B5A363, #F3F5F7)
├── types/
│   └── portal.ts              # TypeScript interfaces (UserProfile, Cert, Placement, Job, Logs)
├── services/
│   ├── pdfWorker.ts           # Cấu hình PDF.js worker
│   └── apiPortalService.ts    # Client gọi REST API bằng HttpOnly session cookie
├── features/
│   └── sign/
│       └── placement.ts       # Toán học 4:3 scaling, clamping và chuyển đổi tọa độ PDF
├── components/
│   ├── common/                # Header, Modal, Alert
│   ├── sign/                  # PdfDropzone, PdfViewer, SignatureOverlay, SigningReview, SigningResult
│   └── admin/                 # UserModal, PasswordResetModal, ImageCropModal, CertificateModal
├── pages/                     # LoginPage, AdminLoginPage, SignPage, SigningLogPage, AdminUsersPage, AdminAuditPage, ForbiddenPage
├── tests/                     # placement.test.ts, runTests.ts
├── App.tsx
└── main.tsx
server/
├── src/routes/                # Auth, Admin, Signer API
├── src/services/              # Ký PDF/PFX và mã hóa bí mật
├── data/                      # SQLite và master key cục bộ (đã gitignore)
└── testSecurity.ts            # Regression tests bảo mật
docs/
├── design-decisions.md        # Quyết định thiết kế và quy tắc kỹ thuật
└── integration-handoff.md     # Tài liệu bàn giao tích hợp
```
