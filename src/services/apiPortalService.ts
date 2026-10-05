import type { UserProfile, CertificateSummary, SigningLog, AuditLog, SignaturePlacement, MailSettings, NotificationPolicy, EmailTemplateRecord, MfaStatus, PublicLdapSettings, DirectorySyncStatus } from '../types/portal';
import type { SigningAccessRequestStatus, SigningAccessRequestResult } from '../types/portal';
import { sessionFetch as fetch, clearIdleSession } from './idleSession';

// Development uses Vite's same-origin proxy. An absolute localhost/127.0.0.1
// override otherwise loses SameSite=Strict session cookies across those hosts.
const API_BASE_URL = import.meta.env.DEV
  ? '/api'
  : (import.meta.env.VITE_API_BASE_URL || '/api');

type LdapSettingsUpdate = Pick<PublicLdapSettings,
  'serverUrl' | 'tlsMode' | 'bindDn' | 'baseDn' | 'userFilter' | 'usernameAttribute' | 'idAttribute'
  | 'displayNameAttribute' | 'emailAttribute' | 'departmentAttribute' | 'enabled'
> & { bindPassword?: string; caCertificatePem?: string; clearCaCertificate?: boolean };

export const apiPortalService = {
  async recordSessionActivity(): Promise<void> {
    const response=await fetch(`${API_BASE_URL}/auth/activity`,{method:'POST',credentials:'include'});
    if(!response.ok)throw new Error('Phiên đăng nhập không còn hợp lệ.');
  },
  async getSigningAccessRequestStatus(): Promise<SigningAccessRequestStatus> {
    const response=await fetch(`${API_BASE_URL}/signer/access-request`,{credentials:'include'});
    const data=await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể tải trạng thái yêu cầu.');
    return data;
  },
  async requestSigningAccess(): Promise<SigningAccessRequestResult> {
    const response=await fetch(`${API_BASE_URL}/signer/access-request`,{method:'POST',credentials:'include'});
    const data=await response.json();
    if (typeof data.canRequest!=='boolean') throw new Error(data.error || 'Không thể gửi yêu cầu cấp quyền ký.');
    return data;
  },
  async consumeSignatureImageReminder(): Promise<boolean> {
    const response = await fetch(`${API_BASE_URL}/auth/signature-image-reminder`, {method:'POST',credentials:'include'});
    if (!response.ok) throw new Error('Không thể tải lời nhắc ảnh chữ ký.');
    return Boolean((await response.json()).show);
  },
  async logout(): Promise<void> {
    clearIdleSession();
    await fetch(`${API_BASE_URL}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined);
    localStorage.removeItem('pac_auth_token');
  },
  async getMailSettings(): Promise<MailSettings> {
    const response = await fetch(`${API_BASE_URL}/admin/mail/settings`, { credentials: 'include' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể tải cấu hình email.');
    return data;
  },
  async saveMailSettings(settings: {
    host: string; port: number; tlsMode: 'implicit' | 'starttls'; username: string;
    password?: string; fromName: string; fromEmail: string;
  }): Promise<MailSettings> {
    const response = await fetch(`${API_BASE_URL}/admin/mail/settings`, {
      method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể lưu cấu hình email.');
    return data;
  },
  async sendMailTest(recipient: string): Promise<{ ok: true; message: string }> {
    const response = await fetch(`${API_BASE_URL}/admin/mail/test`, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient }),
    });
    const data = await response.json();
    if (!response.ok || data.ok !== true) throw new Error(data.message || data.error || 'Không gửi được email kiểm tra.');
    return data;
  },
  async getNotificationSettings(): Promise<{ policy: NotificationPolicy; templates: EmailTemplateRecord[] }> {
    const response = await fetch(`${API_BASE_URL}/admin/notifications`, { credentials: 'include' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể tải tùy chọn thông báo.');
    return data;
  },
  async getDirectorySettings(): Promise<{ ldap: PublicLdapSettings; sync: DirectorySyncStatus }> {
    const response = await fetch(`${API_BASE_URL}/admin/directory/settings`, { credentials: 'include' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể tải cấu hình LDAP.');
    return data;
  },
  async saveDirectorySettings(settings: LdapSettingsUpdate): Promise<{ ldap: PublicLdapSettings; sync: DirectorySyncStatus }> {
    const response = await fetch(`${API_BASE_URL}/admin/directory/settings`, {
      method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể lưu cấu hình LDAP.');
    return data;
  },
  async testDirectoryConnection(): Promise<{ ok: boolean; message: string; result?: { sampleCount: number } }> {
    const response = await fetch(`${API_BASE_URL}/admin/directory/test`, { method: 'POST', credentials: 'include' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || data.error || 'Kiểm tra kết nối LDAP thất bại.');
    return data;
  },
  async syncDirectoryUsers(): Promise<{ result: NonNullable<DirectorySyncStatus['lastSummary']>; status: DirectorySyncStatus }> {
    const response = await fetch(`${API_BASE_URL}/admin/directory/sync`, { method: 'POST', credentials: 'include' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Đồng bộ LDAP thất bại.');
    return data;
  },
  async setUserMfa(userId: string, enabled: boolean): Promise<void> {
    const response = await fetch(`${API_BASE_URL}/admin/users/${encodeURIComponent(userId)}/mfa`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể lưu cấu hình MFA.');
  },
  async getMfaStatus(): Promise<MfaStatus> {
    const response = await fetch(`${API_BASE_URL}/auth/mfa/status`, { credentials: 'include' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể tải trạng thái MFA.');
    return data;
  },
  async startMfaEnrollment(): Promise<{ secret: string; otpauthUri: string; expiresAt: number }> {
    const response = await fetch(`${API_BASE_URL}/auth/mfa/enroll/start`, { method: 'POST', credentials: 'include' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể bắt đầu thiết lập MFA.');
    return data;
  },
  async confirmMfaEnrollment(code: string): Promise<{ ok: true; recoveryCodes: string[] }> {
    const response = await fetch(`${API_BASE_URL}/auth/mfa/enroll/confirm`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Mã TOTP không hợp lệ.');
    return data;
  },
  async disableMfa(code: string): Promise<void> {
    const response = await fetch(`${API_BASE_URL}/auth/mfa/disable`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể tắt MFA.');
  },
  async saveNotificationSettings(policy: Omit<NotificationPolicy, 'updatedAt'>): Promise<{ policy: NotificationPolicy; templates: EmailTemplateRecord[] }> {
    const response = await fetch(`${API_BASE_URL}/admin/notifications`, {
      method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(policy),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể lưu tùy chọn thông báo.');
    return data;
  },
  async saveEmailTemplate(templateId: string, template: { subject: string; text: string; html: string; format?: 'text' | 'html' }): Promise<EmailTemplateRecord> {
    const response = await fetch(`${API_BASE_URL}/admin/email-templates/${encodeURIComponent(templateId)}`, {
      method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(template),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể lưu mẫu email.');
    return data;
  },
  // Auth Service
  async login(username: string, password: string): Promise<{ user: UserProfile } | { mfaRequired: true; challengeId: string; expiresAt: number }> {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Đăng nhập thất bại.');
    }

    return data.mfaRequired ? data : { user: data.user };
  },

  async verifyMfaLogin(challengeId: string, code: string): Promise<UserProfile> {
    const response = await fetch(`${API_BASE_URL}/auth/mfa/verify`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId, code }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Mã xác thực MFA không hợp lệ.');
    return data.user;
  },

  async getCurrentUser(): Promise<UserProfile | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/me`, {
        credentials: 'include',
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async changePassword(_userId: string, oldPass: string, newPass: string): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/auth/change-password`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldPassword: oldPass, newPassword: newPass }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Đổi mật khẩu thất bại.');
    }
  },

  async resetPassword(userId: string, newTempPass: string): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/reset-password`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newTempPass }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Đặt lại mật khẩu thất bại.');
    }
  },

  // User Management
  async getUsers(): Promise<UserProfile[]> {
    const res = await fetch(`${API_BASE_URL}/admin/users`, {
      credentials: 'include',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không thể nạp danh sách người dùng.');
    return data;
  },

  async createUser(data: {
    username: string;
    displayName: string;
    email: string;
    department: string;
    roles: ('Signer' | 'Admin')[];
    initialPassword: string;
  }): Promise<UserProfile> {
    const res = await fetch(`${API_BASE_URL}/admin/users`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    const resData = await res.json();
    if (!res.ok) throw new Error(resData.error || 'Tạo người dùng thất bại.');
    return resData;
  },

  async deleteUser(userId: string, confirmUsername: string): Promise<void> {
    const response = await fetch(`${API_BASE_URL}/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmUsername }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể xóa tài khoản.');
  },

  async setSignerRole(userId: string, enabled: boolean): Promise<void> {
    const response = await fetch(`${API_BASE_URL}/admin/users/${encodeURIComponent(userId)}/signer-role`, {
      method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể cập nhật vai trò Người ký.');
  },

  async toggleLockUser(userId: string): Promise<boolean> {
    const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/lock`, {
      method: 'POST',
      credentials: 'include',
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Thao tác nạp trạng thái bị lỗi.');
    return data.isLocked;
  },

  async resetUserMfa(userId: string): Promise<void> {
    const response = await fetch(`${API_BASE_URL}/admin/users/${encodeURIComponent(userId)}/reset-mfa`, {
      method: 'POST', credentials: 'include',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể đặt lại MFA.');
  },

  async updateUserAvatar(userId: string, croppedAvatarBase64: string): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/avatar`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ avatarBase64: croppedAvatarBase64 }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không thể lưu ảnh chữ ký.');
  },

  async updateMyAvatar(avatarBase64: string): Promise<void> {
    const response = await fetch(`${API_BASE_URL}/signer/avatar`, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatarBase64 }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể cập nhật ảnh chữ ký.');
  },

  async getCertificate(userId: string): Promise<CertificateSummary | null> {
    const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/certificate`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    return await res.json();
  },

  async getMyCertificate(): Promise<CertificateSummary | null> {
    const res = await fetch(`${API_BASE_URL}/signer/certificate`, {
      credentials: 'include',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không thể nạp chứng thư người dùng.');
    return data;
  },

  async importCertificate(userId: string, pfxFile: File, password: string): Promise<CertificateSummary> {
    const formData = new FormData();
    formData.append('pfxFile', pfxFile);
    formData.append('password', password);

    const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/certificate`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không thể nhập tệp PFX.');
    return data;
  },

  async toggleSigningEnabled(userId: string, desiredState: boolean): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/enable-signing`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ desiredState }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không thể đổi quyền ký.');
  },

  // Signing Service
  async signPdfDocument(
    pdfFile: File | Blob,
    fileName: string,
    placement: SignaturePlacement,
    template: 'O1' | 'O2' | 'O3' = 'O1',
  ): Promise<{ blobUrl: string; isRealCryptoSigned: boolean; downloadToken: string }> {
    const formData = new FormData();
    formData.append('pdfFile', pdfFile, fileName);
    formData.append('placement', JSON.stringify(placement));
    formData.append('template', template);

    const res = await fetch(`${API_BASE_URL}/signer/sign-pdf`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Ký tệp PDF thất bại.');

    const downloadResponse = await fetch(`${API_BASE_URL}/signer/download/${data.downloadToken}`, {
      credentials: 'include',
    });
    if (!downloadResponse.ok) {
      const error = await downloadResponse.json().catch(() => ({}));
      throw new Error(error.error || 'Không thể tải tài liệu đã ký.');
    }
    const signedBlob = await downloadResponse.blob();
    return { blobUrl: URL.createObjectURL(signedBlob), isRealCryptoSigned: data.isRealCryptoSigned, downloadToken: data.downloadToken };
  },
  async deliverSignedDocument(downloadToken: string, recipients: string[]): Promise<{ sentCount: number; failedCount: number }> {
    const response = await fetch(`${API_BASE_URL}/signer/deliver/${encodeURIComponent(downloadToken)}`, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipients }),
    });
    const data = await response.json();
    if (!response.ok) {
      const messages: Record<string, string> = {
        DELIVERY_DISABLED: 'Quản trị viên chưa cấu hình domain được phép gửi tài liệu.',
        RECIPIENT_DOMAIN_NOT_ALLOWED: 'Email ngoài domain được quản trị viên cho phép.',
        INVALID_RECIPIENT: 'Danh sách email người nhận không hợp lệ.',
        ATTACHMENT_TOO_LARGE: 'PDF vượt giới hạn dung lượng gửi email 10 MB.',
        SMTP_SEND_FAILED: 'Không gửi được email. Tệp đã ký vẫn sẵn sàng để tải xuống.',
      };
      throw new Error(messages[data.safeCode] || data.error || 'Không thể gửi tài liệu qua email.');
    }
    return data;
  },

  async getSigningLogs(dates: { fromDate?: string; toDate?: string } = {}): Promise<SigningLog[]> {
    const query = new URLSearchParams();
    if (dates.fromDate) query.set('fromDate', dates.fromDate);
    if (dates.toDate) query.set('toDate', dates.toDate);
    const res = await fetch(`${API_BASE_URL}/signer/signing-logs${query.size ? `?${query}` : ''}`, {
      credentials: 'include',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không thể nạp lịch sử ký.');
    return data;
  },

  async getAuditLogs(): Promise<AuditLog[]> {
    const res = await fetch(`${API_BASE_URL}/admin/audit-logs`, {
      credentials: 'include',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không thể nạp nhật ký hệ thống.');
    return data;
  },
};
