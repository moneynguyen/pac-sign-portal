# Foxit / Adobe Acrobat acceptance — PAC Sign Portal

## Tệp kiểm tra

Mở `sample/Signed_Sample_Weekly_Report_PKCS7.pdf` được sinh lại từ engine hiện tại. Không dùng hai file `Signed_... (1).pdf` và `(2).pdf` cũ vì chúng chứa ByteRange placeholder của phiên bản lỗi.

## Kết quả bắt buộc

1. Trình đọc nhận diện tài liệu có một chữ ký số tại đúng vùng 4:3.
2. Signature Properties không được báo lỗi định dạng, ByteRange hoặc nội dung đã bị thay đổi sau ký.
3. `Show Certificate`/`View Certificate` phải mở được.
4. Certificate người ký phải là leaf certificate:
   - Subject chứa `Nguyễn Văn Tiền`.
   - Serial `340000003CB79657B4C881DE5800000000003C`.
5. Chuỗi nhúng phải có leaf certificate và PAC CA intermediate/root tương ứng.
6. Nếu PAC CA chưa nằm trong trust store, chỉ chấp nhận cảnh báo dạng “identity/trust chain chưa được tin cậy”. Không chấp nhận `INVALID`, lỗi formatting, digest hoặc document modified.
7. Sau khi cài PAC root/intermediate CA vào trust store của Foxit/Adobe, trạng thái phải chuyển sang hợp lệ/tin cậy mà không ký lại PDF.

## Bằng chứng lưu cho nghiệm thu

- Ảnh màn hình Signature Panel.
- Ảnh Signature Properties/Validity Summary.
- Ảnh Certificate Viewer có Subject, Issuer, Serial và validity.
- Ghi rõ tên/version trình đọc PDF và trạng thái trước/sau khi trust PAC CA.

## Phân loại lỗi

| Hiện tượng | Phân loại |
|---|---|
| Certificate viewer mở được, digest hợp lệ, chỉ báo signer/CA chưa trusted | Cấu hình trust store, không phải lỗi engine ký |
| `Show Certificate` bị vô hiệu hóa | CMS/certificate embedding lỗi |
| Báo formatting/ByteRange/Contents lỗi | PDF signature container lỗi |
| Báo document changed after signing | Digest hoặc ByteRange không khớp |
| Serial hiển thị là serial CA thay vì leaf serial nêu trên | Chọn sai certificate trong PFX |
