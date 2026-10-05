# Hướng dẫn sử dụng SignDocs App

Tài liệu dành cho người dùng ký tài liệu PDF

Phiên bản 1.1 • Ngày 05 tháng 10 năm 2026

Tài liệu hướng dẫn cách đăng nhập, chuẩn bị tài khoản, đặt chữ ký trên PDF, xác nhận ký, tải hoặc gửi bản đã ký và tra cứu nhật ký. Nội dung được đối chiếu với mã nguồn và bổ sung ảnh chụp thực tế từ https://signdocs.pacvn.vn ngày 05/10/2026.

Ảnh minh họa sử dụng tài khoản IT Test và PDF mẫu có dữ liệu giả lập. Hình yêu cầu cấp quyền được chụp trước khi Admin hoàn tất thiết lập; các hình thao tác ký và bảo mật được chụp sau khi tài khoản đã sẵn sàng. Tài khoản minh họa chưa bật MFA nên phần xác thực hai bước được hướng dẫn bằng lời.

## 1 Chuẩn bị trước khi sử dụng

Bạn cần đường dẫn phần mềm và tài khoản do bộ phận IT hoặc quản trị viên cung cấp. Phần mềm hỗ trợ tài khoản local và tài khoản AD đã được đồng bộ. Sử dụng trình duyệt trên máy tính hoặc điện thoại để truy cập.

Để ký tài liệu, tài khoản cần có vai trò người ký, được bật quyền ký, có ảnh chữ ký đã căn chỉnh tỷ lệ 4:3 và chứng thư PFX hợp lệ. Admin thiết lập chứng thư và quyền ký cho bạn.

Tệp đầu vào phải là PDF, dung lượng tối đa 20 MB và không quá 100 trang. Phiên bản hiện tại chưa hỗ trợ PDF được bảo vệ bằng mật khẩu.

Nếu tài khoản yêu cầu xác thực hai bước, chuẩn bị ứng dụng xác thực trên điện thoại để quét QR và lấy mã TOTP gồm 6 chữ số.

## 2 Ký một tài liệu theo quy trình nhanh

1. Đăng nhập và mở Ký tài liệu.

2. Nhấn Chọn file PDF và chọn tài liệu cần ký.

3. Chuyển đến trang cần ký, chọn mẫu và đặt chữ ký vào vị trí mong muốn.

4. Nhấn Tiếp tục xác nhận và kiểm tra bản xem trước.

5. Đánh dấu đồng ý ký, sau đó nhấn Xác nhận & Thực hiện ký.

6. Khi có thông báo thành công, nhấn Tải PDF đã ký và lưu tệp.

7. Nếu cần, nhập email người nhận và nhấn Gửi PDF đã ký.

Lưu ý: Hãy tải và lưu bản đã ký trước khi rời màn hình kết quả. Nhật ký ký không phải nơi lưu hoặc tải lại tài liệu.

## Nội dung tra cứu

Mục 3 đến 6 — Đăng nhập và yêu cầu quyền ký

Mục 7 đến 10 — Chọn PDF và đặt chữ ký

Mục 11 đến 14 — Xác nhận ký và nhận kết quả

Mục 15 đến 18 — Bảo mật tài khoản và nhật ký

Mục 19 đến 25 — Xử lý sự cố và liên hệ hỗ trợ

---

# Đăng nhập và yêu cầu quyền ký

## 3 Đăng nhập vào phần mềm

1. Mở https://signdocs.pacvn.vn trên trình duyệt.



![Hình 1 Màn hình đăng nhập người dùng](images/user-guide/01-dang-nhap.jpg)



Hình 1 Màn hình đăng nhập người dùng



2. Tại Đăng nhập Người dùng, nhập Tên đăng nhập (Username) và Mật khẩu.

3. Nhấn Đăng nhập.

4. Nếu được yêu cầu, hoàn tất đổi mật khẩu hoặc xác thực hai bước theo hướng dẫn dưới đây.

Tài khoản AD sử dụng thông tin đăng nhập theo hướng dẫn của IT. Nếu chưa được đồng bộ hoặc chưa có tài khoản, liên hệ Admin; màn hình người dùng không có chức năng tự đăng ký.

## 4 Đổi mật khẩu bắt buộc lần đầu

Nếu xuất hiện Bắt buộc đổi mật khẩu lần đầu, nhập mật khẩu hiện tại, mật khẩu mới và xác nhận mật khẩu mới. Nhấn Cập nhật mật khẩu & Vào hệ thống.

Mật khẩu mới phải có tối thiểu 8 ký tự, gồm ít nhất một chữ và một số. Hai ô nhập mật khẩu mới phải giống nhau.

## 5 Thiết lập và sử dụng xác thực hai bước

Khi Admin yêu cầu MFA và bạn chưa thiết lập, phần mềm hiển thị Thiết lập xác thực hai bước.

1. Mở ứng dụng xác thực và quét QR trên màn hình. Nếu không quét được, dùng khóa thiết lập thủ công được hiển thị.

2. Nhập đủ 6 chữ số OTP từ ứng dụng và xác nhận thiết lập.

3. Nếu QR hết hạn, tải lại QR và thiết lập lại theo QR mới.

4. Lưu các mã khôi phục ở nơi an toàn. Mỗi mã chỉ dùng được một lần và chỉ hiển thị tại bước này một lần.

5. Nhấn Đã lưu mã khôi phục — vào ứng dụng.

Ở những lần đăng nhập tiếp theo, nhập mã TOTP hoặc một mã khôi phục tại ô Mã TOTP / recovery code rồi nhấn Xác minh & đăng nhập. Không chia sẻ QR, khóa thiết lập hay mã khôi phục.

## 6 Yêu cầu cấp quyền ký

Nếu trang Ký tài liệu thông báo Tài khoản chưa thể ký số, đọc lý do hiển thị. Khi chưa được bật quyền ký, bạn có thể nhấn Gửi yêu cầu cấp quyền ký.

Yêu cầu được gửi qua email đến Admin để xem xét; thao tác này không tự động cấp quyền. Kiểm tra thông báo gửi thành công, thời điểm gửi gần nhất và thời điểm được phép gửi lại trên màn hình.

Khi Admin đã bật quyền, tải lại trang để cập nhật. Nếu vẫn thiếu ảnh chữ ký hoặc chứng thư hợp lệ, liên hệ Admin để hoàn tất thiết lập. Nếu không thấy mục Ký tài liệu, nhờ Admin kiểm tra vai trò tài khoản.



![Hình 2 Trang tải PDF và yêu cầu quyền ký khi chưa được cấp quyền](images/user-guide/02-tai-pdf-va-quyen-ky.jpg)



Hình 2 Trang tải PDF và yêu cầu quyền ký khi chưa được cấp quyền



---

# Chọn PDF và đặt chữ ký

## 7 Tải tài liệu cần ký

1. Chọn Ký tài liệu trong menu.

2. Nhấn Chọn file PDF hoặc kéo thả tệp vào vùng Tải tài liệu PDF.

3. Chờ phần mềm đọc tệp và mở bản xem trước.

Chỉ chọn một PDF cho mỗi lượt ký. Có thể nhấn Thử bằng tài liệu PDF mẫu để làm quen với thao tác; hãy chọn đúng tài liệu thực tế trước khi ký chính thức.



![Hình 3 Màn hình tải PDF khi ảnh và chứng thư đã sẵn sàng](images/user-guide/06-tai-pdf-san-sang.jpg)



Hình 3 Màn hình tải PDF khi ảnh và chứng thư đã sẵn sàng



Nếu tệp vượt 20 MB, trên 100 trang, bị hỏng hoặc được bảo vệ bằng mật khẩu, phần mềm sẽ báo lỗi. Chuẩn bị lại tệp đáp ứng giới hạn rồi chọn lại.

## 8 Chọn trang và mẫu chữ ký

Dùng Trang trước và Trang sau để đến trang cần ký. Dùng các nút phóng to, thu nhỏ hoặc vừa chiều rộng để quan sát rõ nội dung.

Trong Mẫu chữ ký, chọn một trong ba cách hiển thị:

- O1 — Ảnh + ngày giờ. Đây là mẫu mặc định.

- O2 — Ảnh + tên + ngày giờ.

- O3 — Chỉ ảnh chữ ký.

Mẫu chỉ quyết định phần nhìn thấy trên PDF. Thao tác xác nhận ký vẫn sử dụng chứng thư cá nhân của bạn.

## 9 Điều chỉnh vị trí và kích thước

1. Nhấp hoặc chạm vào vị trí mong muốn trên trang PDF để đặt chữ ký.

2. Kéo chữ ký để di chuyển; dùng các nút mũi tên trong Di chuyển nhanh để chỉnh từng bước.

3. Điều chỉnh thanh Kích thước. Khung luôn giữ tỷ lệ 4:3; ảnh, tên và ngày giờ cùng thay đổi kích thước.

4. Kiểm tra chữ ký nằm trong trang và không che nội dung cần đọc.

Nếu phần điều chỉnh bị vô hiệu hóa, đợi PDF tải xong và chuyển về trang đang đặt chữ ký theo thông báo trên màn hình.

Khung nét đứt chỉ giúp định vị và không xuất hiện trên bản PDF đã ký. Mỗi lượt ký trong luồng hiện tại đặt một vùng chữ ký trên một trang.

Nhấn Chọn tệp khác nếu cần thay tài liệu. Khi đã đúng tệp, trang, vị trí và mẫu, nhấn Tiếp tục xác nhận.



![Hình 4 Đặt chữ ký vào vùng người xác nhận trên PDF mẫu](images/user-guide/07-dat-chu-ky-san-sang.jpg)



Hình 4 Đặt chữ ký vào vùng người xác nhận trên PDF mẫu



## 10 Thao tác trên điện thoại

Nhấn biểu tượng menu để mở các mục điều hướng. Tại trang PDF, chạm để đặt chữ ký và dùng các nút mũi tên để chỉnh vị trí khi thao tác kéo khó chính xác. Kiểm tra lại toàn bộ vùng ký trước khi xác nhận.

---

# Xác nhận ký và nhận kết quả

## 11 Kiểm tra trước khi ký

Tại màn hình xác nhận, kiểm tra tên tài liệu, bản xem trước, trang và vùng ký, danh tính người ký và thông tin chứng thư PFX.

1. Nếu cần sửa, nhấn Quay lại điều chỉnh.

2. Khi đã kiểm tra xong, đánh dấu Tôi đã kiểm tra bản xem trước và đồng ý ký số bằng chứng thư cá nhân của tôi.

3. Nhấn Xác nhận & Thực hiện ký.

4. Chờ xử lý. Không đóng hoặc tải lại trang trong khi nút hiển thị Đang ký số...

Chỉ ký khi tài liệu và thông tin người ký đúng. Nếu thông tin chứng thư không phù hợp, dừng thao tác và liên hệ Admin.



![Hình 5 Kiểm tra chứng thư và xác nhận đồng ý ký số](images/user-guide/09-xac-nhan-thong-tin.jpg)



Hình 5 Kiểm tra chứng thư và xác nhận đồng ý ký số



## 12 Tải bản PDF đã ký

Khi xuất hiện Ký tài liệu thành công!, nhấn Tải PDF đã ký. Tệp tải xuống được đặt tên theo dạng Signed_<tên tệp gốc>.

Lưu tệp vào vị trí làm việc phù hợp và mở lại để kiểm tra đúng tài liệu, đúng trang và hình thức chữ ký. Giữ nguyên bản đã ký khi chuyển tiếp; việc sửa nội dung sau khi ký có thể ảnh hưởng đến khả năng kiểm tra chữ ký.

Phần mềm không lưu PDF gốc hoặc PDF đã ký lâu dài. Nếu rời trang, đóng trình duyệt hoặc chuyển sang ký tài liệu khác trước khi lưu, không có chức năng tải lại PDF từ nhật ký.

## 13 Gửi bản đã ký qua email

1. Tại màn hình kết quả, tìm Gửi bản PDF đã ký qua email.

2. Nhập địa chỉ người nhận. Nếu có nhiều địa chỉ, phân cách bằng dấu phẩy, dấu chấm phẩy hoặc xuống dòng.

3. Kiểm tra đúng địa chỉ và nhấn Gửi PDF đã ký.

4. Đọc thông báo kết quả về số người nhận đã gửi và số email chưa gửi được.

Chỉ gửi tới miền email được Admin cho phép, tối đa 10 địa chỉ mỗi lần. Bản PDF đính kèm không được vượt 10 MB; giới hạn gửi email này thấp hơn giới hạn tải PDF để ký. Mẫu email do Admin quản lý.

Bản PDF chỉ được giữ tạm cho thao tác gửi email trong 15 phút. Hãy tải về trước và thực hiện gửi trong thời gian này. Nếu hết hạn, dùng bản đã tải để gửi bằng công cụ email được đơn vị cho phép.



![Hình 6 Ký thành công với nút tải PDF và chức năng gửi email](images/user-guide/12-ket-qua-ky.jpg)



Hình 6 Ký thành công với nút tải PDF và chức năng gửi email



Nếu gửi email thất bại, bản PDF đã ký không bị ảnh hưởng. Tải tệp về và kiểm tra địa chỉ, miền email hoặc nhờ Admin kiểm tra dịch vụ gửi thư. Nếu chỉ một phần email thất bại, kiểm tra người nhận trước khi gửi lại để tránh gửi trùng.

## 14 Tiếp tục công việc

Nhấn Ký tài liệu khác để bắt đầu lượt ký mới hoặc Nhật ký ký để tra cứu. Luôn lưu bản đã ký trước khi chọn các nút này.

---

# Bảo mật tài khoản và nhật ký

## 15 Cập nhật ảnh chữ ký của bạn

Mở Bảo mật tài khoản và tìm Ảnh chữ ký của tôi. Chức năng cập nhật chỉ khả dụng khi Admin đã thiết lập ảnh, chứng thư và bật quyền ký cho tài khoản.



![Hình 7 Bảo mật tài khoản và chức năng cập nhật ảnh chữ ký](images/user-guide/10-bao-mat-san-sang.jpg)



Hình 7 Bảo mật tài khoản và chức năng cập nhật ảnh chữ ký



1. Nhấn Cập nhật ảnh chữ ký.

2. Chọn Chọn ảnh chữ ký mới (PNG/JPEG).

3. Kéo ảnh trong khung cắt và dùng thanh phóng to hoặc thu nhỏ để căn chỉnh. Khung cắt cố định tỷ lệ 4:3.

4. Dùng Đặt lại nếu muốn trở về vị trí ban đầu.

5. Chọn Mẫu xem trước để kiểm tra hình ảnh với O1, O2 hoặc O3.

6. Nhấn Xác nhận & Lưu mẫu chữ ký và kiểm tra thông báo kết quả.



![Hình 8 Hộp thoại cắt và căn chỉnh ảnh chữ ký tỷ lệ 4:3](images/user-guide/11-can-chinh-anh.jpg)



Hình 8 Hộp thoại cắt và căn chỉnh ảnh chữ ký tỷ lệ 4:3



Ảnh mới áp dụng cho các lần ký tiếp theo; PDF đã ký trước đó không thay đổi. Việc thay ảnh không thay chứng thư PFX. Nếu nút cập nhật bị khóa, liên hệ Admin để kiểm tra điều kiện tài khoản.

Khi đăng nhập có thông báo Cập nhật ảnh chữ ký, nhấn Đến Bảo mật tài khoản để thực hiện. Nên dùng máy tính khi cần căn chỉnh ảnh bằng thao tác kéo chuột.

## 16 Đổi mật khẩu và kiểm tra TOTP

Với tài khoản local, mở Bảo mật tài khoản, nhập Mật khẩu hiện tại, Mật khẩu mới và Nhập lại mật khẩu mới. Nhấn Đổi mật khẩu và kiểm tra thông báo thành công. Mật khẩu mới cần tối thiểu 8 ký tự, có chữ và số.

Với tài khoản AD, đổi mật khẩu trong hệ thống AD theo hướng dẫn của IT; phần mềm không hiển thị biểu mẫu đổi mật khẩu local cho tài khoản này.

Mục Ứng dụng xác thực TOTP cho biết trạng thái thiết lập. Admin quản lý bật, tắt MFA và đặt lại TOTP. Khi mất điện thoại hoặc đổi ứng dụng xác thực, liên hệ Admin để đặt lại; lần đăng nhập sau sẽ hiển thị QR mới khi cần thiết lập lại.

## 17 Tra cứu nhật ký cá nhân

1. Chọn Nhật ký ký trong menu hoặc trên màn hình kết quả.

2. Nhập tên tài liệu hoặc thông tin người ký vào Tìm kiếm để tìm trong danh sách.

3. Chọn Từ ngày và Đến ngày, rồi nhấn Lọc ngày.

4. Nhấn Xóa lọc để bỏ điều kiện ngày và từ khóa.

Khoảng ngày tính cả ngày đầu và cuối theo giờ Việt Nam UTC+7. Từ ngày phải trước hoặc bằng Đến ngày.

Mỗi dòng thể hiện tên tài liệu, người ký, tài khoản, thời gian ký (ICT) và trạng thái Thành công hoặc Thất bại. Người dùng thông thường xem nhật ký cá nhân. Nhật ký lưu thông tin lượt ký, không lưu bản PDF để tải lại.



![Hình 9 Nhật ký cá nhân ghi nhận lượt ký PDF mẫu thành công](images/user-guide/13-nhat-ky-thanh-cong.jpg)



Hình 9 Nhật ký cá nhân ghi nhận lượt ký PDF mẫu thành công



## 18 Đăng xuất

Nhấn Đăng xuất sau khi hoàn tất, đặc biệt khi dùng thiết bị chung. Trước khi đăng xuất, bảo đảm bản PDF đã ký đã được tải và lưu.

Phiên đăng nhập hết hạn sau 30 phút không hoạt động. Khi phần mềm thông báo hết phiên, đăng nhập lại để tiếp tục.

---

# Xử lý sự cố và liên hệ hỗ trợ

## 19 Không đăng nhập được

Kiểm tra tên đăng nhập và mật khẩu, tránh khoảng trắng thừa. Với tài khoản AD, dùng thông tin theo hướng dẫn của IT. Nếu vẫn lỗi, liên hệ Admin để kiểm tra tài khoản, trạng thái sử dụng hoặc việc đồng bộ AD. Khi quên mật khẩu local, nhờ Admin hỗ trợ đặt lại.

## 20 Mã xác thực không hợp lệ

Nhập mã mới nhất từ đúng tài khoản trong ứng dụng xác thực. Kiểm tra điện thoại sử dụng ngày giờ tự động. Nếu không có điện thoại, dùng một mã khôi phục chưa sử dụng. Nếu mất cả ứng dụng và mã khôi phục, liên hệ Admin đặt lại TOTP.

Nếu QR thiết lập hết hạn, tải lại QR và quét lại; không tiếp tục dùng thiết lập cũ.

## 21 Tài khoản chưa thể ký hoặc không cập nhật được ảnh

Đọc lý do trên màn hình. Nếu chưa được bật quyền ký, dùng Gửi yêu cầu cấp quyền ký khi nút khả dụng. Nếu thiếu ảnh chữ ký 4:3 hoặc chứng thư PFX hợp lệ, liên hệ Admin.

Nếu yêu cầu quyền ký đã gửi, chờ Admin xử lý và chỉ gửi lại từ thời điểm phần mềm cho phép. Khi được cấp quyền, tải lại trang. Không có quyền ký tự động chỉ vì đã gửi yêu cầu.

## 22 Không đọc được PDF hoặc ký thất bại

Kiểm tra tệp đúng định dạng PDF, tối đa 20 MB, không quá 100 trang và không có mật khẩu bảo vệ. Thử mở tệp trên thiết bị để kiểm tra tệp có bị hỏng hay không; yêu cầu bên cung cấp tài liệu xuất lại PDF khi cần.

Nếu ký báo lỗi, ghi lại thông báo và thời điểm xảy ra. Kiểm tra kết nối, điều kiện tài khoản và nhật ký trước khi thử lại. Nếu đã có lượt ký thành công nhưng không còn màn hình kết quả, nhật ký không thể khôi phục tệp; liên hệ IT để xác định cách xử lý phù hợp.

## 23 Không gửi được email hoặc liên kết hết hạn

Kiểm tra từng địa chỉ và miền email được phép. Nếu quá 15 phút, gửi bản PDF đã tải qua công cụ email được đơn vị cho phép. Nếu hệ thống báo lỗi dịch vụ gửi thư, báo Admin kiểm tra; không cần ký lại chỉ vì gửi email thất bại.

## 24 Cung cấp thông tin để được hỗ trợ

Gửi cho bộ phận IT hoặc Admin: tên đăng nhập, chức năng đang thao tác, thời điểm lỗi theo giờ Việt Nam, nội dung thông báo, tên tệp và các bước đã thực hiện. Có thể kèm ảnh màn hình sau khi che thông tin nhạy cảm.

Không gửi mật khẩu, mã TOTP, QR thiết lập, khóa bí mật hay mã khôi phục. Chỉ chia sẻ tài liệu nghiệp vụ theo quy định của đơn vị.

## 25 Ghi nhớ khi sử dụng

- Kiểm tra đúng tài liệu, người ký và vị trí trước khi xác nhận.

- Lưu bản PDF đã ký ngay sau khi thành công.

- Nhật ký chỉ phục vụ tra cứu thông tin lượt ký.

- Quyền ký, chứng thư và MFA do Admin quản lý.

- Bảo vệ tài khoản và đăng xuất khi dùng xong.
