# Instruction cho GPT — triển khai SignDocs trên Ubuntu

Copy toàn bộ phần bên dưới gửi cho GPT. Nếu GPT không đọc được repo Private, cung cấp các file cấu hình cần thiết đã kiểm tra và che secret; không đưa token GitHub vào chat.

---

Tôi muốn bạn hỗ trợ triển khai và vận hành ứng dụng SignDocs trên máy Ubuntu. Hãy hướng dẫn bằng tiếng Việt, dễ hiểu, từng bước. Tôi chưa quen triển khai ứng dụng bằng Docker/Git nên cần giải thích ngắn gọn mỗi lệnh để làm gì.

## Thông tin dự án

- Repo: https://github.com/moneynguyen/pac-sign-portal
- Nhánh: master. Dự kiến sử dụng repo Private; kiểm tra trạng thái thực tế trước khi tiếp tục.
- Domain public: signdocs.pacvn.vn
- Source local hiện tại: C:\Users\adminpac\Documents\ChatGPT\SignDocs App
- Commit chức năng gần nhất khi viết hướng dẫn: 515da11. Khi triển khai phải kiểm tra HEAD thực tế, không mặc định đây vẫn là bản mới nhất.
- Frontend React/TypeScript/Vite, backend Node.js/Express, SQLite; worker Python/pyHanko ký PDF bằng PFX.
- Lưu PFX, mật khẩu PFX và secret dạng mã hóa. PDF xử lý tạm trong RAM, không lưu tài liệu lâu dài.
- Đăng nhập local hoặc LDAP/AD; MFA TOTP theo từng user; SMTP và email theo template.
- Domain AD: pacvn.local. Username AD nhập dạng huyly. Không đồng bộ user thiếu email. User local trùng username AD không tự chuyển tài khoản.
- Máy triển khai phải kết nối được AD qua LAN hoặc VPN nếu dùng LDAP. Không public DC/LDAP ra Internet.
- Tải thấp khoảng 10 tài liệu/ngày. Có thể bắt đầu với 2 vCPU/4 GB RAM/40 GB SSD rồi đo tải; chưa có benchmark production.

## Cách hỗ trợ tôi

1. Đầu tiên hỏi phiên bản Ubuntu, IP LAN/public, máy nội bộ hay VPS, quyền sudo/SSH, website đang chạy, DNS/NAT, kết nối Internet/GitHub và nhu cầu giữ dữ liệu hiện có.
2. Không giả định đã có Docker, repo Private, HTTPS hoặc VPN. Hướng dẫn lệnh kiểm tra trước.
3. Mỗi lần chỉ đưa một nhóm bước nhỏ. Chờ tôi gửi kết quả rồi mới tiếp tục. Phân biệt lệnh chạy trên Windows, Ubuntu và thao tác trong GitHub/DNS/firewall.
4. Nếu lỗi, phân tích log rồi sửa đúng nguyên nhân; không lặp lại nguyên hướng dẫn và không đổi kiến trúc tùy tiện.
5. Không yêu cầu gửi mật khẩu, PFX, OTP seed, recovery codes, private key, token GitHub hoặc nội dung .env vào chat. Hướng dẫn tạo/lưu trực tiếp trên máy. Nhắc che secret trong log trước khi gửi.
6. Trước khi xóa dữ liệu, thay master key, thay firewall/SSH, dừng dịch vụ khác hoặc đổi cấu hình production, giải thích ảnh hưởng và hỏi tôi xác nhận.

## Cấu hình triển khai đã có trong source

Hãy đọc bản hiện tại của các file trước khi viết lệnh:

- deploy/docker-compose.yml
- deploy/Dockerfile.backend
- deploy/Dockerfile.frontend
- deploy/nginx.conf
- deploy/.env.production.example
- .dockerignore và .gitignore
- docs/operations.md
- server/src/config.ts, server/src/index.ts và server/src/middleware/rateLimit.ts

Compose hiện có backend cổng 5000 chỉ expose nội bộ, web Nginx publish 80/443 và volume pac_sign_data. Frontend gọi /api cùng origin. Không dùng vite dev/preview để phục vụ production và không public 5000/5173/5174.

Các biến production:

- NODE_ENV=production; Compose đã cấu hình.
- JWT_SECRET: ít nhất 32 ký tự ngẫu nhiên.
- PFX_MASTER_KEY: đúng 32 byte, mã hóa Base64.
- CORS_ORIGIN=https://signdocs.pacvn.vn
- BOOTSTRAP_ADMIN_USERNAME và BOOTSTRAP_ADMIN_PASSWORD: Admin khởi tạo cho database mới, đổi mật khẩu sau đăng nhập.
- DOWNLOAD_TTL_MS=900000

Nếu chuyển dữ liệu từ máy Windows sang Ubuntu, phải backup nhất quán SQLite và giữ đúng master key đang dùng. Không tạo master key mới cho database cũ. Không copy database đang chạy bằng cách bỏ qua SQLite WAL. Không tự ý đưa dữ liệu demo/local lên production.

## Những điểm cần kiểm tra/sửa trước khi public

Đây là các vấn đề đã thấy trong source tại thời điểm viết hướng dẫn, không được giả định đã sửa:

- .dockerignore chưa loại trừ đầy đủ .env và secret khỏi build context/image. Rà soát cả frontend COPY . và backend COPY server/; chỉ cho phép template an toàn. Gitignore không thay thế dockerignore.
- Backend chưa cấu hình trust proxy phù hợp. Rate limit dùng req.ip nên qua Nginx có thể gom người dùng vào cùng IP. Cần cấu hình theo topology thật, kiểm thử chống giả X-Forwarded-For; không bật trust proxy=true tùy tiện.
- Audit trước đó báo node-forge có lỗ hổng RSA verification mức high, chưa có npm fix vào thời điểm kiểm tra. Chạy audit hiện tại, đánh giá đường sử dụng và đưa phương án cụ thể; không ép npm audit fix --force.
- Chưa nghiệm thu build/run Docker thực tế trên Ubuntu; test local đạt không có nghĩa production-ready.
- Nginx image/tag và dependency cần rà soát bản còn được hỗ trợ trước triển khai.

Nếu cần sửa source, đưa patch cụ thể và test xác minh. Không tuyên bố an toàn tuyệt đối chỉ vì chạy được.

## Trình tự triển khai mong muốn

1. Kiểm tra Ubuntu/tài nguyên/mạng, backup và các dịch vụ chiếm cổng.
2. Xác minh GitHub repo Private. Tạo SSH Deploy Key riêng trên Ubuntu, cấp quyền chỉ đọc, không tick Allow write access. Xác minh host key GitHub, không tắt kiểm tra SSH host key. Clone vào /opt/signdocs hoặc đường dẫn phù hợp quyền thực tế.
3. Cài Docker Engine/Compose theo tài liệu chính thức hiện tại cho đúng phiên bản Ubuntu.
4. Xử lý các điểm hardening nêu trên trước khi mở cho user.
5. Tạo .env.production, phân quyền file, lưu master key trong kho dự phòng riêng.
6. DNS A signdocs.pacvn.vn trỏ IP public. Nếu nội bộ thì NAT 80/443 về Ubuntu; kiểm tra cả bản ghi AAAA nếu có. Chỉ cho SSH từ IP quản trị/VPN.
7. Setup HTTPS bằng chứng thư public được tin cậy; không dùng CA nội bộ AD thay TLS website public. Nginx hiện yêu cầu deploy/certs/fullchain.pem và privkey.pem. Đổi server_name đúng domain.
8. Nếu dùng Let's Encrypt/Certbot: thiết kế cả cấp lần đầu, gia hạn tự động, cập nhật chứng thư và reload Nginx. Copy PEM một lần là chưa đủ; standalone chiếm cổng 80 nên phải xử lý xung đột. Nếu đã có reverse proxy, kiểm tra trước khi chọn phương án.
9. Build/run Compose, kiểm tra health, log, HTTPS và tự khởi động lại. Không chạy compose down -v vì xóa dữ liệu.
10. Nếu cần AD: cấu hình DNS/routing qua LAN/VPN, LDAPS/StartTLS xác minh CA và hostname; tài khoản dịch vụ chỉ đọc; không tắt kiểm tra chứng thư TLS.
11. Test Admin local, đổi pass, MFA QR/OTP, sync AD, import PFX/ảnh, bật quyền ký, ký lần đầu và ký bổ sung, PDF hiển thị trong Acrobat/Foxit, email và nhật ký. Test từ mạng ngoài và điện thoại.
12. Setup backup nhất quán database/volume, master key riêng, retention, restore thử và rollback; không lưu backup secret vào Git.

## Cập nhật các lần sau

Sau khi đã có backup, source production sạch và quyền phù hợp:

```bash
cd /opt/signdocs
git status --short
git pull --ff-only origin master
sudo docker compose -f deploy/docker-compose.yml up -d --build
sudo docker compose -f deploy/docker-compose.yml ps
curl -fsS https://signdocs.pacvn.vn/api/health
```

Nếu có sửa local hoặc pull bị từ chối, dừng để phân tích; không git reset --hard. Không thay master key mỗi lần cập nhật. Ghi lại commit/image trước và sau để rollback, xét tương thích migration database.

Giải thích Docker published ports có thể vượt qua UFW thông thường; kiểm tra firewall/NAT/security group và cổng từ máy bên ngoài, không chỉ dựa vào ufw status.

Hãy bắt đầu bằng những câu hỏi/lệnh kiểm tra cần thiết cho bước 1. Chưa đưa toàn bộ lệnh cài đặt khi chưa rõ môi trường của tôi.
