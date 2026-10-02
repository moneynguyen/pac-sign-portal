# Xóa vĩnh viễn tài khoản

Trong Admin → Người dùng → Quản lý → Xóa vĩnh viễn, nhập chính xác username rồi xác nhận. Popup chỉ đóng bằng X; không đóng trong khi yêu cầu đang xử lý. Backend kiểm tra lại quyền Admin, username và chặn tự xóa.

Một transaction xóa bản ghi user (gồm ảnh ký và secret MFA), certificate/PFX/password mã hóa, MFA challenge, enrollment và recovery codes. Audit DELETE_USER nằm cùng transaction; nếu lỗi, toàn bộ thao tác hoàn tác. Không xóa signing_logs/audit_logs. Middleware kiểm tra user tồn tại ở mỗi yêu cầu nên token cũ bị từ chối ngay ở yêu cầu tiếp theo.

Giới hạn: đây là xóa khỏi dữ liệu hoạt động của ứng dụng, không phải secure wipe các trang SQLite/WAL hay backup. Không thu hồi chứng thư ở CA, không làm mất hiệu lực chữ ký PDF đã tạo, không hủy tác vụ ký đã bắt đầu. User LDAP còn trong AD có thể được tạo lại ở lần sync sau, với ID mới; phải cấu hình lại ảnh/PFX/quyền ký.

Kiểm thử hồi quy nằm trong server/testAccountPolicies.ts. Dữ liệu kiểm thử dùng SQLite riêng; không xóa nhân viên thật. Fixture trình duyệt tests/ui-smoke.html mặc định chặn delete; query delete=success chỉ xóa mảng user giả lập trong bộ nhớ, không gọi backend.

Kiểm tra ngày 2026-10-02: backend từ chối sai xác nhận/self/non-Admin, xóa vật liệu ký/MFA, giữ log và chặn token cũ; browser kiểm tra nút bị khóa khi nhập sai, popup lỗi, success giữ mở đến khi nhấn X, và dialog 343px trên viewport 375px. Test rollback giả lập lỗi audit kiểm tra dữ liệu không bị xóa một phần.
