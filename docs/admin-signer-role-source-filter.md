# Vai trò Người ký và lọc nguồn tài khoản

- Quản lý người dùng: chọn Nguồn tài khoản (Tất cả nguồn / Local / AD / Domain). Bộ lọc kết hợp với tìm kiếm và trạng thái hiện có; tài khoản cũ chưa có authSource được xem là local.
- Trong Quản lý user → Quyền ký & mật khẩu, admin bật/tắt Vai trò Người ký và xác nhận trong popup. Popup chỉ đóng bằng X.
- Cấp vai trò không tự bật signingEnabled. Admin vẫn cần ảnh đã crop, PFX kèm private key/mật khẩu và chứng thư hợp lệ trước khi bật quyền ký.
- Thu hồi vai trò đồng thời tắt quyền ký, giữ Admin role, ảnh, PFX, MFA và lịch sử. Backend đọc vai trò hiện tại từ DB cho từng request, không dùng vai trò cũ trong JWT để quyết định quyền.
- API: PUT /api/admin/users/:id/signer-role, JSON { enabled: boolean }; chỉ Admin, không cấp Admin role qua endpoint này; cập nhật và audit trong transaction.
- Không tự cấp Signer cho user đồng bộ. Đồng bộ giữ vai trò admin đã cấp. Trùng username local/AD vẫn báo xung đột và bỏ qua AD.

## Kiểm thử

- server/testAccountPolicies.ts: cấp/thu hồi trên user LDAP, không tự enable, giữ Admin và ảnh, session đọc quyền mới, thiếu PFX vẫn bị chặn, kiểm tra quyền admin và boolean.
- tests/portalUi.test.mjs: bộ lọc Tất cả/Local/AD, fallback local cho user cũ, nhãn giao diện.
- server/testLdapSync.ts hiện có: đồng bộ không cấp quyền mặc định và giữ các trường admin quản lý.
- tests/ui-smoke.html?mode=admin&clean=1&role=success: fixture cấp/thu hồi chỉ đổi mảng user trong bộ nhớ. Mặc định thao tác backend bị chặn, không sửa DB thật.

## Lưu ý môi trường kiểm thử

Full backend test cần SIGNING_WORKER_PYTHON trỏ tới Python có runtime ký. Trong lượt kiểm thử ngày 2026-10-02, có một lần E2E gặp lỗi ASN.1 khi helper validateSignedPdf xóa byte 00 cuối CMS; chạy lại full suite đã qua. Helper này có khả năng lỗi không ổn định khi CMS thật kết thúc bằng 00; không sửa logic ký hay parser ngoài phạm vi tính năng này.
