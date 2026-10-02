# PAC Sign Portal — API Contract & Data Models

**Sở hữu bởi**: Backend Developer  
**Đường dẫn thư mục**: `docs/api/`, `src/types/portal.ts`, `src/services/mockPortalService.ts`

---

## 1. Authentication & Session Endpoints

### POST `/api/v1/auth/login`
- **Request**:
  ```json
  {
    "username": "nmanh",
    "password": "Password123!"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "id": "u-signer-01",
    "username": "nmanh",
    "displayName": "Nguyễn Minh Anh",
    "email": "nmanh@example.com",
    "department": "Phòng Kế Toán",
    "roles": ["Signer"],
    "signingEnabled": true,
    "isLocked": false,
    "mustChangePassword": false,
    "hasCroppedAvatar": true
  }
  ```

### POST `/api/v1/auth/change-password`
- **Request**:
  ```json
  {
    "userId": "u-signer-02",
    "oldPassword": "Password123!",
    "newPassword": "NewSecurePassword2026!"
  }
  ```

---

## 2. User Management Endpoints (Admin Only)

### GET `/api/v1/admin/users`
- **Response (200 OK)**: Danh sách `UserProfile[]`.

### POST `/api/v1/admin/users`
- **Request**:
  ```json
  {
    "username": "tranvanb",
    "displayName": "Trần Văn B",
    "email": "tvb@example.com",
    "department": "Phòng Hành Chính",
    "roles": ["Signer"],
    "initialPassword": "Password123!"
  }
  ```

### POST `/api/v1/admin/users/:id/avatar-crop`
- **Request**: `{ "croppedAvatarBase64": "data:image/png;base64,..." }`

### POST `/api/v1/admin/users/:id/pfx-import`
- **Request**:
  ```json
  {
    "pfxPassword": "PfxPassword123!",
    "subject": "CN=Nguyễn Minh Anh, OU=Phòng Kế Toán, O=PAC VN",
    "serial": "PAC-2026-008912",
    "hasPrivateKey": true
  }
  ```

### PUT `/api/v1/admin/users/:id/enable-signing`
- **Request**: `{ "desiredState": true }`
- **Server Verification Rules**:
  - Trả lỗi `400 Bad Request` nếu thiếu ảnh 4:3, thiếu cert PFX, PFX không có Private Key hoặc chứng thư đã hết hạn/thu hồi.

---

## 3. Signing Jobs & Audit Log Endpoints

### POST `/api/v1/signing/jobs`
- **Request**:
  ```json
  {
    "documentName": "Hop_Dong_2026.pdf",
    "placement": {
      "pageIndex": 0,
      "x": 100.0,
      "y": 100.0,
      "width": 144.0,
      "height": 108.0,
      "pageRotation": 0
    }
  }
  ```
- **Response**: Trạng thái `queued` -> `signing` -> `verifying` -> `completed`.

### GET `/api/v1/signing-log`
- Trả về danh sách metadata nhật ký lượt ký (không bao gồm nội dung file PDF).

### GET `/api/v1/admin/audit`
- Trả về danh sách nhật ký các thao tác quản trị Admin.
