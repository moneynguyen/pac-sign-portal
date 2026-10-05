# Yêu cầu cấp quyền ký

User đã hoàn tất đăng nhập nhưng chưa có vai trò Người ký hoặc chưa bật quyền ký có thể gửi yêu cầu từ màn hình 403. User có vai trò Người ký nhưng chưa bật quyền ký cũng thấy nút trong trang Ký tài liệu.

## Cấu hình Admin

- Thiết lập SMTP tại Cấu hình email.
- Khai báo danh sách **Email nhận thông báo** tại Tùy chọn thông báo.
- Chỉnh template **Yêu cầu cấp quyền ký**, chọn văn bản hoặc HTML theo cơ chế editor hiện có.
- Các biến riêng: `{{username}}`, `{{userEmail}}`, `{{department}}`, `{{requestedAt}}`; họ tên dùng `{{signerName}}`.
- Yêu cầu do user chủ động gửi luôn dùng danh sách người nhận trên, không phụ thuộc các toggle thông báo sự kiện khác.

## Quy tắc

- Backend lấy danh tính từ phiên đăng nhập, không nhận userId, người nhận, nội dung hoặc quyền từ client.
- Gửi thành công bắt đầu thời gian chờ 24 giờ. Dữ liệu lưu trong SQLite nên đổi máy, tải lại trang và restart ứng dụng không bỏ được thời gian chờ.
- Đủ 24 giờ chỉ gửi lại nếu user vẫn chưa có vai trò Người ký và bật quyền ký. Yêu cầu không tự cấp vai trò, bật quyền ký hoặc thay ảnh/PFX.
- Trong lúc gửi, lease 2 phút chặn yêu cầu song song. SMTP bị giới hạn tổng 30 giây và đóng kết nối khi hết hạn; kết quả chỉ được xác nhận nếu vẫn sở hữu lease. Nếu tiến trình dừng đột ngột, lease tự hết hạn.
- Gửi lỗi không bắt đầu thời gian chờ 24 giờ; chờ 1 phút để tránh lặp gửi dồn. Nếu mất phản hồi, UI đọc lại trạng thái backend trước khi cho phép thử tiếp.
- SMTP xác nhận gửi không đồng nghĩa email chắc chắn vào inbox; không có bảo đảm exactly-once nếu tiến trình dừng sau khi SMTP nhận thư nhưng trước khi lưu kết quả.
- Nhật ký: `SIGNING_ACCESS_REQUEST_SENT` / `SIGNING_ACCESS_REQUEST_FAILED`. Khi xóa user, trạng thái yêu cầu được xóa cùng tài khoản; nhật ký quản trị giữ lại.

## Kiểm tra local

- `cd server; node --import tsx testSigningAccessRequest.ts`
- `cd server; node --import tsx testAccountPolicies.ts`
- Tại project root: `npm run build`, `npm test`.
- Fixture UI không gửi mail thật: `/tests/ui-smoke.html?mode=forbidden&access=success&clean=1`; bỏ `access=success` để xem lỗi.

Chưa triển khai lên VM/Docker. Tính năng timeout không hoạt động 30 phút là yêu cầu riêng, chưa triển khai.
