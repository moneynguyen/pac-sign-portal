# PAC Sign Portal — QA Test Matrix & Execution Log

**Sở hữu bởi**: Tester / QA  
**Đường dẫn thư mục**: `docs/qa/`, `src/tests/`

---

## 1. Danh Sách Ma Trận Test Cases

| Mã TC | Hạng mục Kiểm thử | Các Bước Tái Hiện / Mô Tả | Kỳ Vọng (Expected Result) | Trạng thái thực tế |
|---|---|---|---|---|
| **TC-01** | Toán học 4:3 | Mở placement default trên trang A4. | Khung ký tự động tạo `144x108` pt (tỷ lệ 4:3). | **PASSED** |
| **TC-02** | Resize 4:3 | Kéo rộng khung ký lên `200` pt. | Chiều cao tự động điều chỉnh thành `150` pt. | **PASSED** |
| **TC-03** | Clamping ranh giới trang | Kéo tọa độ $X, Y$ vượt ranh giới khổ trang. | Tọa độ tự động bị giới hạn dừng đúng mép trang PDF. | **PASSED** |
| **TC-04** | Zoom Scale Independence | Thay đổi zoom PDF từ 50% lên 150%. | Tọa độ PDF user space `(x, y, w, h)` giữ nguyên 100%. | **PASSED** |
| **TC-05** | Enable Ký thiếu Ảnh 4:3 | Admin bật công tắc Enable Ký cho user chưa có ảnh. | Checkbox bị khóa, từ chối bật kèm cảnh báo lý do. | **PASSED** |
| **TC-06** | Enable Ký thiếu Cert PFX | Admin bật công tắc Enable Ký cho user chưa có PFX. | Checkbox bị khóa, từ chối bật kèm cảnh báo lý do. | **PASSED** |
| **TC-07** | Phân quyền 403 | User vai trò Signer truy cập trực tiếp `/admin/users`. | Hệ thống chặn và chuyển hướng sang trang `/403`. | **PASSED** |
| **TC-08** | Khóa tài khoản (`isLocked`) | Admin chọn khóa tài khoản user `nmanh`. | User `nmanh` đăng nhập bị từ chối kèm thông báo khóa. | **PASSED** |
| **TC-09** | Đổi mật khẩu lần đầu | Đăng nhập tài khoản `ttlinh` (`mustChangePassword: true`). | Bắt buộc hiển thị form đổi mật khẩu trước khi vào ứng dụng. | **PASSED** |
| **TC-10** | Tệp PDF vượt 20MB | Chọn tệp PDF dung lượng > 20 MB. | Hệ thống từ chối nhận file kèm thông báo lỗi cụ thể. | **PASSED** |
| **TC-11** | PFX mismatch | Import PFX sinh tự động có certificate không khớp private key. | Parser từ chối và Admin API trả HTTP 400. | **PASSED** |
| **TC-12** | JWT giả | Gọi `/auth/me` bằng cookie JWT giả. | API trả HTTP 401. | **PASSED** |
| **TC-13** | File PDF giả | Upload MIME sai hoặc dữ liệu không bắt đầu bằng `%PDF-`. | API trả HTTP 400, không tạo signing log. | **PASSED** |
| **TC-14** | Placement hỏng | Gửi placement không phải JSON hoặc tọa độ/tỷ lệ không hợp lệ. | API trả HTTP 400. | **PASSED** |
| **TC-15** | Mật khẩu tạm | Admin có `mustChangePassword=1` gọi Admin API. | Bị chặn HTTP 403; sau đổi mật khẩu API hoạt động. | **PASSED** |
| **TC-16** | Không lộ JWT | Đăng nhập thành công. | JWT chỉ nằm trong HttpOnly cookie, JSON không có token. | **PASSED** |
| **TC-17** | Bootstrap Admin đổi mật khẩu | Admin production đăng nhập bằng mật khẩu bootstrap. | UI hiển thị form bắt buộc đổi mật khẩu; Admin API bị chặn cho tới khi đổi thành công. | **PASSED (API + build)** |
| **TC-18** | SQLite restore | Online-backup DB WAL, restore sang file mới và giải mã PFX bằng master key. | Leaf serial sau restore vẫn đúng. | **PASSED** |
| **TC-19** | PFX chưa/hết hiệu lực | Tạo PFX `notBefore` ở tương lai và PFX hết hạn; thử ký. | Không tạo PDF ký; API không báo sẵn sàng ký. | **PASSED** |
| **TC-20** | Metadata chứng thư cũ | Import PFX hết hạn rồi sửa cột `status` trong SQLite thành `valid`. | Endpoint đọc lại PFX, trả `expired`, tự tắt Enable và chặn ký `403`. | **PASSED** |
| **TC-21** | PDF xoay/CropBox | Ký PDF có CropBox `(10,20,400,300)` tại các góc xoay 0/90/180/270. | Widget Rect khớp tọa độ đã chọn sau chuyển đổi. | **PASSED** |
| **TC-22** | Ảnh ký giả | Admin gửi chuỗi giả dạng `data:image/png;base64,...`. | API trả `400`, không đánh dấu ảnh đã crop. | **PASSED** |
| **TC-23** | Mật khẩu mặc định khi tạo user | Admin tạo user local mà không gửi mật khẩu tạm. | API trả `400`; UI không điền sẵn mật khẩu mẫu. | **PASSED** |

---

## 2. Kết Quả Chạy Test Suite Tự Động

Lệnh thực thi: `npx tsx src/tests/runTests.ts`

```text
--- RUNNING PAC SIGN PORTAL UNIT TESTS ---
✓ PASS: Default placement maintains 4:3 aspect ratio (144x108)
✓ PASS: Resizing width to 200 adjusts height to 150 (4:3 ratio)
✓ PASS: Clamping prevents placement from overflowing page boundaries
✓ PASS: Zoom change (50% to 150%) keeps PDF user space coordinates unchanged

TEST SUMMARY: 4/4 passed.
```
