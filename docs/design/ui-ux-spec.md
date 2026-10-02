# PAC Sign Portal — UI/UX Design Specification

**Sở hữu bởi**: UI/UX Designer  
**Đường dẫn thư mục**: `docs/design/`, `src/styles/tokens.css`

---

## 1. Design Tokens & Visual Hierarchy

### Bảng màu Doanh nghiệp:
- **Primary Color (Xanh lá đậm)**: `#17674F` (Hover: `#12523F`, Light: `#E8F4F0`)
- **Accent Color (Vàng kim)**: `#B5A363` (Light: `#F7F5EB`)
- **Background Color**: `#F3F5F7`
- **Surface Color (White)**: `#FFFFFF`
- **Text Main**: `#20332F`
- **Text Muted**: `#5A6E69`
- **Text Light**: `#8E9F9B`

### Border & Radii:
- **Small Radius**: `6px`
- **Medium Radius (Cards, Inputs)**: `10px`
- **Large Radius (Modals)**: `14px`
- **Full Radius (Badges)**: `9999px`

---

## 2. Quy Định Trạng Thái Giao Diện (State Guidelines)

Tất cả các màn hình và thành phần giao diện phải thể hiện rõ 5 trạng thái tiêu chuẩn:

1. **Default / Normal**: Giao diện hiển thị bình thường với màu sắc rõ ràng.
2. **Loading / Processing**: Biểu tượng xoay `spin`, nút disabled, thông báo "Đang xử lý...".
3. **Empty State**: Khi không có dữ liệu (ví dụ: chưa có log ký, chưa chọn file PDF), hiển thị biểu tượng minh họa kèm thông điệp hướng dẫn cụ thể.
4. **Error State**: Cảnh báo màu đỏ (`#FEF2F2` / `#991B1B`), icon lỗi, liệt kê nguyên nhân chính xác.
5. **Disabled / Locked**: Nút bị mờ (`opacity: 0.55`), con trỏ `not-allowed`, checkbox Enable Ký có icon trợ giúp (?) giải thích lý do bị khóa.

---

## 3. Responsive Breakpoints

- **Desktop (1440px)**: Bố cục 2 cột (PDF Viewer chiếm ~70%, panel chữ ký ~30%), thanh điều hướng đầy đủ.
- **Tablet (1024px)**: Co giãn vừa màn hình, rút gọn bảng dữ liệu với cuộn ngang.
- **Mobile Landscape (768px)**: Viewer và Toolbar chuyển xếp chồng dọc (stack vertically).
- **Mobile Portrait (390px)**: Co gọn nút thao tác, hỗ trợ touch drag cho vùng ký.
