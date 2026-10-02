# PAC Sign Portal — Quyết định Thiết Kế và Kiến Trúc Prototype

Tài liệu ghi nhận toàn bộ quyết định thiết kế giao diện, luồng xử lý và kiến trúc kỹ thuật được áp dụng trong **PAC Sign Portal Prototype**.

---

## 1. Ưu tiên Cao nhất: Kiến trúc Tài khoản Local (Local Auth)

Theo yêu cầu điều chỉnh chốt mới nhất:
- **Loại bỏ Entra ID / Azure AD / SSO / Directory Sync**: Hệ thống chạy hoàn toàn độc lập bằng tài khoản local lưu trong ứng dụng.
- **Phân tách khu vực Đăng nhập**:
  - `/login`: Dành cho người dùng thường (Signer).
  - `/admin/login`: Dành cho Quản trị viên (Admin).
  - Hai giao diện tách biệt nhưng sử dụng chung cơ chế quản lý danh tính ứng dụng ở backend.
- **Quản lý danh tính**:
  - Chỉ Admin mới được tạo user (`createUser`). Không mở đăng ký tự do.
  - Người dùng mới khởi tạo được cấp mật khẩu ban đầu và bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên (`mustChangePassword: true`).
  - Admin có chức năng đặt lại mật khẩu tạm thời; không cho phép Admin xem mật khẩu cũ.
  - Phân biệt rõ **Enable Ký** (`signingEnabled`) và **Khóa Tài khoản** (`isLocked`): Khóa tài khoản ngăn đăng nhập hoàn toàn; Tắt Enable ký chỉ ngăn thao tác ký số.

---

## 2. Quy tắc Điều kiện Bật "Enable Ký"

Công tắc **Enable Ký** (`signingEnabled`) ở màn hình Admin `/admin/users` được kiểm soát bằng quy tắc nghiêm ngặt cả trên giao diện và backend/service:

1. **Điều kiện 1**: Người dùng đã có mẫu ảnh chữ ký được cắt theo tỷ lệ **4:3** (`hasCroppedAvatar === true`).
2. **Điều kiện 2**: Người dùng được gắn chứng thư số PFX (`cert !== null`).
3. **Điều kiện 3**: Chứng thư PFX chứa **Private Key** hợp lệ (`hasPrivateKey === true`).
4. **Điều kiện 4**: Chứng thư PFX còn hiệu lực (`status === 'valid'` hoặc `'expiring'`). Không cho phép bật khi chứng thư ở trạng thái `expired` (Hết hạn) hoặc `revoked` (Thu hồi).

> **Giao diện**: Khi thiếu bất kỳ điều kiện nào, checkbox `Enable` bị vô hiệu hóa (disabled) kèm theo biểu tượng cảnh báo và tooltip giải thích chi tiết nguyên nhân.

---

## 3. Tỷ lệ Khung Ký cố định 4:3 & Toán học Tọa độ PDF

- **Cấu trúc Khung Ký**:
  - Kích thước mặc định: `144 × 108` PDF points (tỷ lệ 144 / 108 = 4/3).
  - Kích thước tối thiểu: `80 × 60` PDF points.
  - Resize góc: Thay đổi chiều rộng $W$ lập tức tự động tính chiều cao $H = W \times \frac{3}{4}$.
- **Chuyển đổi Tọa độ PDF User Space**:
  - PDF User Space sử dụng đơn vị Points ($1\text{ inch} = 72\text{ pt}$).
  - Màn hình sử dụng Pixels scaled theo hệ số `scale` ($50\% \rightarrow 200\%$).
  - Công thức quy đổi:
    $$\text{ScreenLeft} = \text{PdfX} \times \text{scale}$$
    $$\text{ScreenTop} = \text{PdfY} \times \text{scale}$$
  - Thao tác Zoom chỉ thay đổi hiển thị pixel trên màn hình, không làm thay đổi giá trị tọa độ gốc PDF points.
  - Công thức Clamping (`clampPlacement`): Giữ ranh giới khung ký luôn nằm hoàn toàn bên trong khổ trang PDF ($0 \le X \le \text{PageWidth} - W$, $0 \le Y \le \text{PageHeight} - H$).

---

## 4. Nguyên tắc Xử lý PDF Tạm thời & Bảo mật

- **Không lưu trữ PDF lâu dài**:
  - Hệ thống không có kho lưu trữ tài liệu dài hạn và không cho phép tải lại PDF đã ký từ lịch sử.
  - Tệp PDF được xử lý hoàn toàn trong bộ nhớ tạm (RAM / ArrayBuffer client).
- **Nhật ký Ký số (`/signing-log`)**:
  - Thay thế cho trang `/documents` trước đây.
  - Chỉ lưu trữ các trường metadata nhật ký: Tên tệp, Username local, Tên hiển thị người ký, Timestamp (múi giờ `Asia/Ho_Chi_Minh`), Trạng thái (`SUCCESS` / `FAILED`).
- **Mã hóa và Chứng thư PFX**:
  - Prototype mô phỏng quá trình giải mã và kiểm tra cấu trúc chứng thư PFX.
  - Không lưu trữ Private Key thực tế hoặc mật khẩu PFX dưới dạng plain-text trong browser storage hoặc log files.

---

## 5. Tổng kết Trạng thái Kiểm thử Unit Test

Đã chạy thành công bộ 4 Unit Tests cho module tọa độ ký (`src/tests/placement.test.ts`):
1. `✓ PASS: Default placement maintains 4:3 aspect ratio (144x108)`
2. `✓ PASS: Resizing width to 200 adjusts height to 150 (4:3 ratio)`
3. `✓ PASS: Clamping prevents placement from overflowing page boundaries`
4. `✓ PASS: Zoom change (50% to 150%) keeps PDF user space coordinates unchanged`
