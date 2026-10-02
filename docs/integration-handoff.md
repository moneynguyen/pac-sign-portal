# PAC Sign Portal — Hướng Dẫn Tích Hợp Production (Integration Handoff)

Tài liệu hướng dẫn kỹ thuật cho đợt triển khai tích hợp hệ thống thật sau khi hoàn thành đợt Prototype.

---

## 1. Kiến trúc Backend & Quản lý Danh tính Local

### Đề xuất Công nghệ Backend:
- **Framework**: ASP.NET Core 8.0 LTS.
- **Database**: PostgreSQL 16+ hoặc SQL Server 2022.
- **Identity Framework**: ASP.NET Core Identity (Quản lý User local, Mật khẩu pbkdf2/argon2, Roles, Lockout policy, Reset token).

### Sơ đồ Bảng Database Nghiệp vụ:

```sql
-- Bảng Người dùng Local
CREATE TABLE app_users (
    id VARCHAR(36) PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    email VARCHAR(100),
    department VARCHAR(100),
    password_hash VARCHAR(255) NOT NULL,
    signing_enabled BOOLEAN DEFAULT FALSE,
    is_locked BOOLEAN DEFAULT FALSE,
    must_change_password BOOLEAN DEFAULT TRUE,
    avatar_cropped_png BYTEA, -- Ảnh 4:3 đã crop
    has_cropped_avatar BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Bảng Metadata Chứng thư PFX
CREATE TABLE user_certificates (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES app_users(id),
    subject VARCHAR(255) NOT NULL,
    issuer VARCHAR(255) NOT NULL,
    serial_number VARCHAR(100) NOT NULL,
    valid_from TIMESTAMP WITH TIME ZONE NOT NULL,
    valid_to TIMESTAMP WITH TIME ZONE NOT NULL,
    status VARCHAR(20) NOT NULL, -- 'valid', 'expiring', 'expired', 'revoked'
    encrypted_pfx_path VARCHAR(255) NOT NULL, -- Đường dẫn tệp PFX đã mã hóa
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Bảng Nhật ký Ký số (Metadata Only - Không lưu PDF)
CREATE TABLE signing_logs (
    id VARCHAR(36) PRIMARY KEY,
    file_name VARCHAR(255) NOT NULL,
    signer_id VARCHAR(36) REFERENCES app_users(id),
    signer_username VARCHAR(50) NOT NULL,
    signer_display_name VARCHAR(100) NOT NULL,
    signed_at TIMESTAMP WITH TIME ZONE NOT NULL,
    status VARCHAR(20) NOT NULL
);

-- Bảng Nhật ký Quản trị Admin
CREATE TABLE audit_logs (
    id VARCHAR(36) PRIMARY KEY,
    actor_username VARCHAR(50) NOT NULL,
    action VARCHAR(50) NOT NULL,
    target_user VARCHAR(50) NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL,
    details TEXT
);
```

---

## 2. Bảo mật Kho giữ Khóa PFX & Private Key

- **Mã hóa lưu trữ PFX**:
  - Tệp PFX được mã hóa AES-256-GCM trước khi lưu xuống ổ đĩa kho khóa riêng.
  - Khóa mã hóa Master Key được lưu ngoài Database (ví dụ: Azure Key Vault, HashiCorp Vault hoặc Environment Variable trên Linux/Windows OS).
  - Không ghi mật khẩu giải mã PFX vào log, config file hoặc Database table dạng plain-text.
- **Nâng cấp HSM (Path to HSM)**:
  - Trường hợp mở rộng quy mô cần tuân thủ tiêu chuẩn an toàn cao hơn, thay thế kho PFX mã hóa bằng dịch vụ HSM nội bộ (PKCS#11 / REST API HSM).

---

## 3. Tích hợp CA Nội bộ (Windows AD CS)

- **Quy trình cấp/gia hạn chứng thư**:
  - Doanh nghiệp sử dụng Windows AD CS cấp chứng thư cá nhân dạng `.pfx` chứa Private Key.
  - Admin sử dụng giao diện `/admin/users` nhập PFX, nhập mật khẩu giải mã tệp để ứng dụng kiểm tra tính toàn vẹn và xác nhận đúng chủ thể danh tính trước khi gắn chứng thư cho user.
- **Trust Chain & CRL/OCSP**:
  - Đăng ký CA Certificate (Root & SubCA) vào kho chứng thư tin cậy của dịch vụ backend ký số.
  - Định kỳ kiểm tra danh sách thu hồi CRL hoặc gọi điểm OCSP để đảm bảo chứng thư chưa bị thu hồi trước khi ký.

---

## 4. Thư viện Ký số PDF & PAdES Standard

- **Thư viện đề xuất**: iText 7/8 hoặc PDFsharp / PDFium cho C#.
- **Tiêu chuẩn Ký**:
  - Chuẩn ký PAdES-BES / PAdES-LTV (PDF Advanced Electronic Signatures).
  - Sử dụng thuật toán SHA-256 kèm RSA-2048 / RSA-4096.
- **Bảo toàn Chữ ký cũ (Incremental Update)**:
  - Khi tài liệu PDF đã có chữ ký số từ trước, dịch vụ ký bắt buộc thực hiện **PDF Incremental Save** (ghi nối tiếp) để bảo toàn tính toàn vẹn của chữ ký cũ.
  - Nếu tệp PDF bị khóa sửa đổi hoàn toàn (DocMDP restrictive), ứng dụng từ chối ký và thông báo lỗi rõ ràng cho người dùng.

---

## 5. Quy trình Quản lý File Tạm thời & Hạ tầng VM

- **Vùng lưu trữ tạm**:
  - Bộ nhớ RAM hoặc thư mục tạm mã hóa có thời hạn xóa tự động tối đa **15 phút**.
  - Response chứa bản PDF trả về client thiết lập Header bảo mật: `Cache-Control: no-store, no-cache, must-revalidate`.
- **Cấu hình Hạ tầng VM**:
  - **Cấu hình Khởi điểm**: 1 VM (2 vCPU, 4 GB RAM, 40 GB SSD).
  - Tăng lên 8 GB RAM khi xử lý lượng tệp PDF nhiều trang (>50 trang).
  - Đóng gói triển khai bằng Docker Container / Systemd Service trên Linux Ubuntu Server hoặc Windows Server 2022 IIS.
