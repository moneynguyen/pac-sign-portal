# PAC Sign Portal — vận hành MVP

## Chuẩn bị máy chủ

- Docker Engine và Docker Compose v2.
- DNS công khai trỏ về máy chủ.
- Hai tệp TLS hợp lệ: `deploy/certs/fullchain.pem` và `deploy/certs/privkey.pem`.
- Chỉ mở TCP 80/443 ra Internet; không công khai cổng backend 5000.

## Cấu hình lần đầu

1. Sao chép `deploy/.env.production.example` thành `deploy/.env.production`.
2. Tạo `JWT_SECRET` dài, ngẫu nhiên.
3. Tạo `PFX_MASTER_KEY` bằng `openssl rand -base64 32` và lưu trong secret manager/backup bảo mật. Mất khóa này sẽ không giải mã được PFX đã nhập.
4. Đặt `CORS_ORIGIN` đúng URL HTTPS công khai.
5. Đặt mật khẩu bootstrap mạnh, dùng một lần. Database production rỗng chỉ tạo đúng một tài khoản Admin và buộc đổi mật khẩu.

Khởi động từ thư mục dự án:

```powershell
docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml ps
```

Mở `https://<ten-mien>/api/health`, sau đó đăng nhập tài khoản bootstrap và đổi mật khẩu ngay.

## Quy trình cấp người ký

1. Admin tạo user local với role `Signer` và mật khẩu tạm.
2. Admin upload/crop ảnh chữ ký theo tỷ lệ 4:3.
3. Admin import PFX/P12 cùng mật khẩu. Portal kiểm tra private key khớp chứng thư và lấy metadata từ leaf certificate.
4. Chỉ bật ký khi đủ ảnh, PFX hợp lệ và role `Signer`.
5. User đổi mật khẩu tạm, tải PDF, đặt vùng ký và ký.

## Cấu hình LDAP / Active Directory

1. Duy trì ít nhất một tài khoản Admin local dự phòng; tài khoản LDAP không thay thế bootstrap Admin.
2. Đăng nhập Admin → **LDAP / AD**. Khai báo `ldaps://...:636` hoặc `ldap://...` với StartTLS, Base DN, filter và thuộc tính (`sAMAccountName`, `objectGUID`, `displayName`, `mail`, `department` là giá trị AD thường dùng).
3. Dùng tài khoản dịch vụ chỉ có quyền đọc thư mục. Nhập CA nội bộ nếu chứng thư LDAPS/StartTLS dùng CA private; không tắt xác minh chứng thư TLS.
4. Lưu, kiểm tra kết nối, sau đó mới bật đăng nhập LDAP và chạy **Đồng bộ người dùng**. Cấu hình mới chỉ cập nhật hồ sơ cơ bản; roles, quyền ký, ảnh/PFX và MFA do ứng dụng quản lý. User không còn trong kết quả đồng bộ sẽ bị disable, không bị xóa.
5. Người dùng đã đồng bộ đăng nhập bằng cùng biểu mẫu. Backend xác thực mật khẩu qua AD; mật khẩu AD không được lưu trong ứng dụng. Mất kết nối AD không tự chuyển sang xác thực local.

## Bật MFA/TOTP

1. Trong **Quản lý User**, Admin bật checkbox MFA riêng cho tài khoản cần áp dụng; user khác không bị ảnh hưởng.
2. Tài khoản chưa có TOTP sẽ phải đổi mật khẩu tạm (nếu có), rồi thiết lập **Bảo mật** trước khi dùng portal. Thêm URI/secret vào ứng dụng authenticator và xác nhận bằng mã TOTP mới.
3. Lưu recovery codes an toàn ngay khi chúng xuất hiện; chúng chỉ được hiển thị một lần. Không gửi TOTP secret hoặc recovery code qua email.
4. User có thể tự đăng ký MFA tùy chọn. Khi Admin yêu cầu MFA riêng cho user, user không được tự tắt; Admin có thể tắt trong bảng quản lý, thao tác xóa TOTP/recovery/challenge của riêng tài khoản đó.
5. Khi người dùng mất thiết bị, Admin có thể **Đặt lại MFA** trong danh sách người dùng; thao tác giữ yêu cầu MFA, xóa secret, recovery codes và challenge cũ, được audit và có thể phát email cảnh báo. Người dùng cần đăng nhập lại/đăng ký TOTP mới.

## Email và thông báo

- Cấu hình SMTP/TLS và gửi thử trong **Cấu hình Email**; chỉ dùng app password/credential riêng cho ứng dụng. Secret đã lưu không thể đọc lại qua giao diện.
- Chọn người nhận, sự kiện và template trong **Thông báo**. Thông báo PDF tự đính kèm mặc định tắt; giới hạn tệp đính kèm 10 MB. Gửi tài liệu chủ động của người ký tách biệt với thông báo tự động.
- Khai báo allowlist domain nếu cho phép gửi tài liệu cho email bên ngoài. Không cấu hình domain nào thì tính năng gửi tài liệu bị chặn.
- Khi gửi mail lỗi, file đã ký vẫn tải được trong thời gian lưu tạm; lỗi email không làm ký lại hoặc xóa kết quả ký.

## Dữ liệu và backup

PDF đầu vào/đầu ra không được lưu lâu dài; file tải xuống nằm trong RAM và tự hết hạn. Dữ liệu bền vững nằm trong Docker volume `pac_sign_data`: SQLite, audit log, signing log và PFX đã mã hóa.

Backup đồng thời:

- Docker volume `pac_sign_data` (nên dừng backend hoặc dùng SQLite backup API trước khi copy).
- Secret `PFX_MASTER_KEY` ở một kho tách biệt.
- Chứng thư TLS.

Kiểm tra kỹ thuật backup/restore WAL và khả năng giải mã PFX sau phục hồi:

```powershell
cd server
npm run test:backup
```

Test sử dụng database cô lập, SQLite online backup API và một bản restore riêng; không chạm database production.

Không đưa `.env.production`, PFX, database hoặc private key vào Git.

## Cập nhật và rollback

Trước cập nhật, backup volume và ghi lại image/tag đang chạy. Chạy lại `docker compose ... up -d --build`. Nếu health check lỗi, xem log bằng `docker compose -f deploy/docker-compose.yml logs backend web`, khôi phục image cũ và volume backup.

## Giới hạn MVP

- Rate limit lưu trong RAM, phù hợp một backend instance; triển khai nhiều instance cần Redis hoặc gateway rate limiting.
- SQLite phù hợp tải thấp khoảng 10 lượt ký/ngày; mở rộng tải/HA cần chuyển database quản trị.
- Cần cài root/intermediate CA nội bộ vào Trusted Certificates của máy đọc PDF để Adobe/Foxit hiển thị danh tính tin cậy. Tính hợp lệ mật mã và mức độ tin cậy CA là hai việc khác nhau.
- Thực hiện kiểm tra thủ công Adobe Acrobat/Foxit sau mỗi thay đổi engine ký hoặc chuỗi chứng thư.
- Checklist nghiệm thu chi tiết nằm tại `docs/qa/foxit-acrobat-acceptance.md`.
