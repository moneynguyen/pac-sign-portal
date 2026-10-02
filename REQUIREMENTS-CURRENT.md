# PAC Sign Portal — Yêu Cầu Dự Án Hiện Tại (REQUIREMENTS-CURRENT.md)

> **Tài liệu chuẩn hóa chính thức dành cho Lead và các Vai trò (UI/UX, Backend, Frontend, QA).**  
> Các yêu cầu trong tài liệu này thay thế tài liệu cũ nếu có mâu thuẫn. MVP hỗ trợ local và LDAP/AD local; Entra ID/Azure AD, SSO và Microsoft Graph chưa thuộc phạm vi.

---

## 1. Định Hướng Tổng Quan & Phạm Vi

- **Tên sản phẩm**: PAC Sign Portal.
- **Mục đích**: Cổng ký số tài liệu PDF nội bộ doanh nghiệp.
- **Giao diện**: Ưu tiên 100% tiếng Việt rõ ràng, dễ sử dụng, chuẩn doanh nghiệp hiện đại.
- **Kiến trúc Danh tính**: Hỗ trợ tài khoản local hoặc LDAP/Active Directory local; đồng bộ user theo cấu hình admin. Không tích hợp Entra ID/Azure AD, SSO hoặc Microsoft Graph trong MVP.
- **MFA**: Có thể bật/tắt MFA; phương thức MVP là TOTP qua ứng dụng authenticator, kèm recovery codes dùng một lần và quy trình reset có kiểm soát.
- **Email & thông báo**: Admin cấu hình SMTP tổng quát (bao gồm Gmail/Google Workspace và Outlook/Microsoft 365 qua SMTP khi tenant cho phép). Có trang riêng để bật/tắt từng loại thông báo.
- **Nguyên tắc File & Bảo mật**:
  - Không lưu trữ tệp PDF gốc hoặc PDF đã ký lâu dài trên server.
  - Tệp PDF xử lý tạm thời tại RAM / trình duyệt client.
  - Không lưu trữ mật khẩu rõ hoặc Private Key rõ trong log / storage.
  - Admin không mặc nhiên được ký thay user khác. Muốn ký cá nhân, Admin phải có vai trò `Signer` và đáp ứng đủ điều kiện ảnh 4:3 + chứng thư PFX.

---

## 2. Quy Định Vai Trò & Phân Quyền

| Vai trò | Phạm vi Quyền hạn | Tuyến đường (Routes) được phép |
|---|---|---|
| **Signer** (Người ký) | Tải PDF, chọn một trong ba mẫu chữ ký, đặt/thu phóng vùng ký 4:3, ký nối tiếp PDF đã có chữ ký, tải kết quả PDF đã ký, tùy chọn gửi PDF qua email theo mẫu, xem nhật ký ký cá nhân. | `/sign`, `/signing-log` |
| **Admin** (Quản trị) | Tạo/quản lý user local; cấu hình LDAP/AD và đồng bộ user; khóa/mở khóa tài khoản; quản lý MFA; crop/pan/zoom ảnh chữ ký 4:3; import chứng thư PFX; bật/tắt Enable ký có điều kiện; cấu hình email/thông báo; xem nhật ký Admin & nhật ký ký toàn hệ thống. | `/admin/users`, `/admin/audit`, `/admin/settings`, `/signing-log` |
| **Signer & Admin** | Sở hữu cả 2 nhóm quyền trên. | Tất cả routes |
| **Chưa đăng nhập** | Chỉ truy cập trang đăng nhập. | `/login`, `/admin/login` |
### Nguồn tài khoản và xác thực
- User có thể là local hoặc LDAP/AD local; lưu nguồn xác thực và định danh ổn định (ví dụ objectGUID/SID) để tránh tạo trùng khi đồng bộ.
- Cấu hình LDAP gồm host/port, TLS/LDAPS, Base DN, bind account/secret, user search filter và ánh xạ thuộc tính. Không gửi thông tin xác thực qua LDAP không mã hóa; ưu tiên LDAPS hoặc StartTLS có xác minh chứng thư.
- Đồng bộ chỉ cập nhật thuộc tính được cho phép; không ghi đè role, trạng thái Enable ký, ảnh/PFX hoặc MFA do admin quản lý. Tài khoản AD bị xóa/disable được vô hiệu hóa theo chính sách, không xóa audit log.
- Có thể giữ local admin dự phòng khi LDAP lỗi theo cấu hình bảo mật. Không lưu mật khẩu AD trong ứng dụng.
- MFA được Admin bật/tắt riêng cho từng tài khoản trong Quản lý User, không có công tắc chung. Tài khoản bị yêu cầu MFA nhưng chưa đăng ký chỉ có phiên giới hạn để đổi mật khẩu/thiết lập TOTP trước khi dùng portal. Người dùng có thể tự đăng ký MFA tùy chọn; không được tự tắt khi Admin yêu cầu. TOTP secret mã hóa khi lưu, recovery code hash và chỉ dùng một lần; reset giữ nguyên yêu cầu MFA, tắt MFA xóa toàn bộ factor/challenge của user đó.
- Mật khẩu local tối thiểu 8 ký tự, có ít nhất một chữ và một số; cùng quy tắc cho tạo user, reset, đổi mật khẩu và bootstrap Admin.
- Popup chỉ đóng khi nhấn X; không đóng khi click nền, nhấn Escape hay tự đóng sau khi lưu. Lỗi thao tác hiển thị trong popup phía trước, giữ nguyên dữ liệu form và chờ API hoàn tất.
- Gửi email thử phải hiển thị popup thành công/thất bại, chỉ báo thành công khi SMTP chấp nhận người nhận (không đồng nghĩa bảo đảm vào Inbox).

### Email và thông báo
- Admin cấu hình SMTP host/port/TLS, tài khoản và app password; có chức năng gửi email kiểm tra. Secret được mã hóa khi lưu và không trả lại qua API/log. OAuth Gmail/Microsoft 365 không bắt buộc trong MVP; xem xét riêng nếu tenant chặn SMTP.
- Trang Cài đặt thông báo bật/tắt từng sự kiện, xác định người nhận (admin, người ký, danh sách email/nhóm cấu hình), mẫu và tùy chọn đính kèm.
- Sự kiện cấu hình được gồm:
  1. Thông báo ký thành công — báo cho người ký và/hoặc admin. Đính kèm PDF tự động trong thông báo này là tùy chọn, mặc định **tắt**. Tách biệt với thao tác người ký chủ động gửi tài liệu đã ký cho người nhận.
  2. Đăng nhập thất bại — gửi cảnh báo admin khi vượt ngưỡng trong khoảng thời gian; gom nhóm để tránh gửi mail từng lần và tránh lạm dụng email.
  3. Tài khoản bị khóa do đăng nhập thất bại nhiều lần.
  4. Đăng nhập thành công bất thường (nếu có dữ liệu đáng tin cậy; có thể tắt).
  5. LDAP/AD bind hoặc đồng bộ thất bại, lỗi kết nối directory.
  6. MFA được bật, reset hoặc recovery code được sử dụng.
  7. PFX/chứng thư sắp hết hạn, hết hạn hoặc mất hiệu lực.
  8. Tài khoản được tạo/khóa/mở khóa, quyền ký thay đổi hoặc cấu hình bảo mật quan trọng bị sửa.
- Email chỉ là kênh thông báo/gửi tài liệu theo thao tác được cho phép, không thay audit log. Không gửi mật khẩu, TOTP secret, PFX/private key hoặc nội dung PDF trong email cảnh báo; PDF đã ký chỉ được đính kèm khi user chủ động yêu cầu gửi tài liệu hoặc admin bật riêng tùy chọn đính kèm, theo đúng chính sách và giới hạn cấu hình.
### Mẫu hiển thị chữ ký và vùng ký
- Mỗi user có ba mẫu chọn khi đặt chữ ký trên từng tài liệu:
  - **O1 — mặc định:** ảnh chữ ký + ngày giờ ký bên dưới.
  - **O2:** ảnh chữ ký + họ tên đầy đủ bên dưới + ngày giờ ký bên dưới.
  - **O3:** chỉ ảnh chữ ký, dùng cho chữ ký nháy/ký nhỏ ở góc tài liệu.
- Ngày giờ hiển thị lấy từ thời điểm ký do server ghi nhận, dùng múi giờ và định dạng hiển thị được cấu hình thống nhất; không tin thời gian do trình duyệt tự gửi.
- Khung đặt chữ ký giữ tỷ lệ **4:3** nhưng được phép thu nhỏ/phóng to trong giới hạn trang. Khi đổi kích thước, toàn bộ nội dung mẫu (ảnh, họ tên, ngày giờ) phải scale đồng bộ, giữ nguyên bố cục và không méo ảnh; không giữ cỡ chữ cố định làm nội dung tràn hoặc chồng lấn.
- O3 phải hỗ trợ kích thước nhỏ phù hợp ký nháy. Có ngưỡng kích thước tối thiểu cấu hình được; cảnh báo khi vùng ký quá nhỏ để đọc, nhưng không ép phóng lớn khiến không thể ký góc trang. QA xác minh ở mức zoom khác nhau và trong PDF xuất ra.
- Nếu mẫu thiếu dữ liệu cần thiết (ví dụ họ tên rỗng ở O2), không cho ký bằng mẫu đó và hiển thị lỗi cụ thể; mặc định O1 được chọn sẵn.

### Gửi tài liệu đã ký qua email
- Sau khi ký, user có thể nhập một hoặc nhiều địa chỉ người nhận và chọn gửi PDF đã ký; đây là thao tác tách biệt với thông báo tự động “ký thành công”.
- Admin quản lý template email gồm tên template, tiêu đề, nội dung và biến được phép (ví dụ tên người gửi, tên tài liệu, thời điểm ký); có xem trước và kiểm tra biến chưa hợp lệ.
- Email gửi tài liệu phải đính kèm đúng bản PDF vừa ký. Chỉ gửi sau khi ký thành công; kiểm tra địa chỉ, chính sách domain người nhận (nếu được cấu hình), giới hạn dung lượng và trạng thái gửi. Báo rõ thành công/thất bại; không ký lại chỉ vì gửi email lỗi.
- Admin có thể tắt tính năng gửi PDF qua email hoặc giới hạn domain/người nhận. Audit người gửi, người nhận, tên file, thời gian và kết quả; không lưu bản PDF hoặc nội dung tài liệu trong log.
- PDF chỉ được giữ tạm trong luồng ký/gửi để đính kèm và tải xuống; không lưu bền vững trên server. Xóa tệp/bộ nhớ tạm sau khi hoàn tất hoặc hết TTL.

### Ký tiếp PDF đã có chữ ký số
- Cho phép thêm chữ ký số độc lập lên PDF đã có một hoặc nhiều chữ ký số; mỗi lượt ký tạo một chữ ký mật mã riêng để trình xem PDF hiển thị từng người ký/chứng thư/trạng thái.
- Bắt buộc cập nhật PDF theo cơ chế **incremental/append-only** để giữ nguyên byte range và tính hợp lệ của chữ ký trước. Không rewrite/flatten theo cách làm hỏng chữ ký cũ; chữ ký hiển thị và chữ ký mật mã phải thuộc cùng lượt ký.
- Trước khi ký tiếp, kiểm tra chữ ký hiện có và quyền thay đổi tài liệu. Nếu chữ ký hiện tại không hợp lệ, tài liệu bị mã hóa/không hỗ trợ, hoặc certification/DocMDP/FieldMDP cấm thay đổi, phải dừng và báo lý do; không được âm thầm vô hiệu hóa chữ ký cũ.
- Sau mỗi lượt, xác minh chữ ký trước vẫn hợp lệ và chữ ký mới được thêm độc lập. Tệp lỗi một phần không được trả về như kết quả thành công.
- Ghi log riêng cho từng lượt ký: tên tài liệu, người ký, thời điểm và kết quả; không lưu file. Email (nếu chọn) gửi phiên bản sau lượt ký hiện tại.

---

## 3. Điều Kiện Bật "Enable Ký" (Bắt buộc cả Client & Server)

Công tắc **Enable Ký** (`signingEnabled`) **CHỈ** được bật khi và chỉ khi thỏa mãn đồng thời 4 điều kiện:

1. **Ảnh chữ ký**: Đã có mẫu ảnh chữ ký được crop theo tỷ lệ **4:3** (`hasCroppedAvatar === true`).
2. **Chứng thư PFX**: Đã được gắn chứng thư PFX (`cert !== null`).
3. **Private Key**: Chứng thư PFX chứa Private Key hợp lệ (`hasPrivateKey === true`).
4. **Hiệu lực Chứng thư**: Trạng thái chứng thư là `valid` hoặc `expiring` (Không chấp nhận `expired` hoặc `revoked`).

---

## 4. Yêu Cầu Kỹ Thuật Chi Tiết Cho Các Vai Trò

### A. UI/UX Designer (`docs/design/`)
- Thiết kế hệ thống Design Tokens (Màu sắc `#17674F`, `#B5A363`, `#F3F5F7`, typography, border-radius 10-12px, soft shadow).
- Thiết kế giao diện tiếng Việt đầy đủ cho User & Admin, gồm chọn O1/O2/O3, thu phóng vùng ký và luồng gửi email sau ký.
- Trạng thái UI bắt buộc: Loading, Error, Empty, Disabled, Success.
- Responsive breakpoints: 1440px (Desktop), 1024px (Tablet), 768px (Mobile landscape), 390px (Mobile portrait).

### B. Backend Developer (`docs/api/`)
- Định nghĩa API contracts chuẩn hóa cho Auth, User Management, Certificate Import, Image Crop, Signing Jobs, incremental signing, cấu hình email/template, gửi tài liệu và Audit/Signing Logs.
- Thiết kế quy tắc mã hóa bảo vệ kho PFX và Master Key.
- Quy định cơ chế xóa file tạm thời (15-minute auto purge) và HTTP Security Headers (`Cache-Control: no-store`).

### C. Frontend Developer (`src/`)
- Hiện thực giao diện React TS dựa trên API contract và UI/UX specification.
- PDF viewer bằng PDF.js (chuyển trang, zoom 50%-200%, vừa chiều rộng).
- Khung ký cố định tỷ lệ **4:3** (`width / height = 4 / 3`), kéo di chuyển, resize góc, phím mũi tên; hỗ trợ O1/O2/O3 và scale đồng bộ toàn bộ nội dung trong khung.
- Tích hợp PDF rendering và signing hỗ trợ chữ ký số độc lập, incremental/append-only trên tài liệu đã có chữ ký; không được để xử lý visual làm hỏng chữ ký mật mã trước đó. Hỗ trợ luồng gửi email đúng bản PDF sau ký mà không lưu file lâu dài.

### D. Tester / QA (`docs/qa/`, `src/tests/`)
- Xây dựng ma trận Test Cases kiểm thử độc lập.
- Unit Test toán học 4:3, clamping, zoom scale independence.
- Integration Test phân quyền (403), MFA/LDAP, Enable ký thiếu điều kiện, ba mẫu và scale nội dung đồng bộ, PDF xoay trang 0/90/180/270 độ, ký nối tiếp xác minh đủ hai chữ ký độc lập và chữ ký cũ còn hợp lệ, hạn chế certification, gửi email/template/giới hạn dung lượng, tài khoản bị khóa (`isLocked`).
