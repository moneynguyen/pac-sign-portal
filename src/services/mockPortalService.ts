import type { UserProfile, CertificateSummary, SigningLog, AuditLog } from '../types/portal';

// Clean 4:3 PNG Data URL for mock sample signatures
const MOCK_SIGNATURE_PNG_43 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAZAAAAEsCAYAAADRvd3FAAAACXBIWXMAAAsTAAALEwEAmpwYAAAF10lEQVR4nO3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD8G0S8AAG4mU7NAAAAAElFTkSuQmCC';

// Helper to create a 4:3 canvas PNG signature stamp dynamically if needed
export function createSampleSignature43Png(): string {
  if (typeof document === 'undefined') return MOCK_SIGNATURE_PNG_43;
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  if (!ctx) return MOCK_SIGNATURE_PNG_43;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 400, 300);

  ctx.strokeStyle = '#17674F';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 384, 284);

  ctx.strokeStyle = '#17674F';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(50, 160);
  ctx.bezierCurveTo(110, 70, 170, 160, 290, 140);
  ctx.bezierCurveTo(320, 200, 340, 150, 360, 110);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(120, 200);
  ctx.bezierCurveTo(180, 230, 260, 170, 300, 210);
  ctx.stroke();

  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#17674F';
  ctx.fillText('MẪU CHỮ KÝ 4:3 (PAC SIGN)', 60, 45);

  return canvas.toDataURL('image/png');
}

// Default mock passwords map
const userPasswords: Record<string, string> = {
  admin: 'Admin123!',
  nmanh: 'Password123!',
  ttlinh: 'Password123!',
  lqhuy: 'Password123!',
};

// Default mock users
let mockUsers: UserProfile[] = [
  {
    id: 'u-admin-01',
    username: 'admin',
    displayName: 'Quản Trị Viên Hợp Đồng',
    email: 'admin@pacvn.com.vn',
    department: 'Ban Quản Trị Hệ Thống',
    roles: ['Admin'],
    signingEnabled: false,
    isLocked: false,
    mustChangePassword: false,
    hasCroppedAvatar: false,
    avatarUrl: null,
  },
  {
    id: 'u-signer-01',
    username: 'nmanh',
    displayName: 'Nguyễn Minh Anh',
    email: 'nmanh@example.com',
    department: 'Phòng Kế Toán',
    roles: ['Signer'],
    signingEnabled: true,
    isLocked: false,
    mustChangePassword: false,
    hasCroppedAvatar: true,
    avatarUrl: createSampleSignature43Png(),
  },
  {
    id: 'u-signer-02',
    username: 'ttlinh',
    displayName: 'Trần Thu Linh',
    email: 'ttlinh@example.com',
    department: 'Phòng Nhân Sự',
    roles: ['Signer'],
    signingEnabled: false,
    isLocked: false,
    mustChangePassword: true,
    hasCroppedAvatar: false,
    avatarUrl: null,
  },
  {
    id: 'u-signer-03',
    username: 'lqhuy',
    displayName: 'Lê Quốc Huy',
    email: 'lqhuy@example.com',
    department: 'Phòng Công Nghệ',
    roles: ['Signer', 'Admin'],
    signingEnabled: false,
    isLocked: false,
    mustChangePassword: false,
    hasCroppedAvatar: true,
    avatarUrl: createSampleSignature43Png(),
  },
];

// Default mock certificates
let mockCertificates: Record<string, CertificateSummary> = {
  'u-signer-01': {
    id: 'cert-01',
    userId: 'u-signer-01',
    subject: 'CN=Nguyễn Minh Anh, OU=Phòng Kế Toán, O=PAC VN',
    issuer: 'CN=PAC CA Internal Enterprise SubCA 01',
    serial: 'PAC-2026-008912',
    validFrom: '2025-01-01',
    validTo: '2027-12-31',
    status: 'valid',
    hasPrivateKey: true,
  },
  'u-signer-02': {
    id: 'cert-02',
    userId: 'u-signer-02',
    subject: 'CN=Trần Thu Linh, OU=Phòng Nhân Sự, O=PAC VN',
    issuer: 'CN=PAC CA Internal Enterprise SubCA 01',
    serial: 'PAC-2024-003310',
    validFrom: '2024-01-01',
    validTo: '2026-10-15',
    status: 'expiring',
    hasPrivateKey: true,
  },
  'u-signer-03': {
    id: 'cert-03',
    userId: 'u-signer-03',
    subject: 'CN=Lê Quốc Huy, OU=Phòng Công Nghệ, O=PAC VN',
    issuer: 'CN=PAC CA Internal Enterprise SubCA 01',
    serial: 'PAC-2023-001099',
    validFrom: '2023-01-01',
    validTo: '2025-12-31',
    status: 'expired',
    hasPrivateKey: false,
  },
};

// Initial Signing Logs
let mockSigningLogs: SigningLog[] = [
  {
    id: 'log-101',
    fileName: 'Hop_Dong_Dich_Vu_2026.pdf',
    signerId: 'u-signer-01',
    signerUsername: 'nmanh',
    signerDisplayName: 'Nguyễn Minh Anh',
    signedAt: new Date(Date.now() - 3600000 * 5).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    status: 'SUCCESS',
  },
  {
    id: 'log-102',
    fileName: 'BB_Nghiem_Thu_Thiet_Bi.pdf',
    signerId: 'u-signer-01',
    signerUsername: 'nmanh',
    signerDisplayName: 'Nguyễn Minh Anh',
    signedAt: new Date(Date.now() - 3600000 * 24).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    status: 'SUCCESS',
  },
];

// Initial Audit Logs
let mockAuditLogs: AuditLog[] = [
  {
    id: 'audit-01',
    actorUsername: 'admin',
    action: 'CREATE_USER',
    targetUser: 'ttlinh',
    timestamp: new Date(Date.now() - 86400000 * 2).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    details: 'Khởi tạo tài khoản local cho người dùng Trần Thu Linh.',
  },
  {
    id: 'audit-02',
    actorUsername: 'admin',
    action: 'IMPORT_PFX',
    targetUser: 'nmanh',
    timestamp: new Date(Date.now() - 86400000 * 1).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    details: 'Gắn thành công chứng thư PFX PAC-2026-008912 có chứa Private Key.',
  },
  {
    id: 'audit-03',
    actorUsername: 'admin',
    action: 'ENABLE_SIGNING',
    targetUser: 'nmanh',
    timestamp: new Date(Date.now() - 86400000 * 1).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    details: 'Cấp quyền ký thành công cho người dùng Nguyễn Minh Anh.',
  },
];

export const mockPortalService = {
  // --- Auth Service ---
  login(username: string, password: string): UserProfile {
    const user = mockUsers.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
    if (!user) {
      throw new Error('Tên đăng nhập hoặc mật khẩu không chính xác.');
    }
    if (user.isLocked) {
      throw new Error('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.');
    }
    const storedPassword = userPasswords[user.username];
    if (storedPassword && storedPassword !== password) {
      throw new Error('Tên đăng nhập hoặc mật khẩu không chính xác.');
    }
    return { ...user };
  },

  changePassword(userId: string, oldPass: string, newPass: string): void {
    const user = mockUsers.find((u) => u.id === userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    if (userPasswords[user.username] && userPasswords[user.username] !== oldPass) {
      throw new Error('Mật khẩu hiện tại không đúng.');
    }
    if (newPass.length < 6) {
      throw new Error('Mật khẩu mới phải có tối thiểu 6 ký tự.');
    }
    userPasswords[user.username] = newPass;
    user.mustChangePassword = false;
    
    this.addAuditLog('admin', 'CHANGE_PASSWORD', user.username, 'Người dùng đã thực hiện đổi mật khẩu lần đầu.');
  },

  resetPassword(userId: string, newTempPass: string): void {
    const user = mockUsers.find((u) => u.id === userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    userPasswords[user.username] = newTempPass;
    user.mustChangePassword = true;

    this.addAuditLog('admin', 'RESET_PASSWORD', user.username, 'Admin đặt lại mật khẩu tạm và yêu cầu đổi mật khẩu lần sau.');
  },

  // --- User Management ---
  getUsers(): UserProfile[] {
    return mockUsers.map((u) => ({ ...u }));
  },

  getUserById(userId: string): UserProfile | null {
    const user = mockUsers.find((u) => u.id === userId);
    return user ? { ...user } : null;
  },

  createUser(data: {
    username: string;
    displayName: string;
    email: string;
    department: string;
    roles: ('Signer' | 'Admin')[];
    initialPassword: string;
  }): UserProfile {
    const existing = mockUsers.find((u) => u.username.toLowerCase() === data.username.toLowerCase());
    if (existing) {
      throw new Error(`Tên đăng nhập "${data.username}" đã tồn tại trên hệ thống.`);
    }

    const newUser: UserProfile = {
      id: `u-${Date.now()}`,
      username: data.username,
      displayName: data.displayName,
      email: data.email,
      department: data.department,
      roles: data.roles,
      signingEnabled: false,
      isLocked: false,
      mustChangePassword: true,
      hasCroppedAvatar: false,
      avatarUrl: null,
    };

    mockUsers.push(newUser);
    userPasswords[data.username] = data.initialPassword || 'Password123!';

    this.addAuditLog('admin', 'CREATE_USER', data.username, `Tạo tài khoản người dùng mới: ${data.displayName}`);
    return { ...newUser };
  },

  toggleLockUser(userId: string): boolean {
    const user = mockUsers.find((u) => u.id === userId);
    if (!user) throw new Error('Người dùng không tồn tại.');
    user.isLocked = !user.isLocked;
    
    this.addAuditLog(
      'admin',
      user.isLocked ? 'LOCK_USER' : 'UNLOCK_USER',
      user.username,
      `Trạng thái tài khoản đổi thành: ${user.isLocked ? 'Đã khóa' : 'Hoạt động'}`
    );
    return user.isLocked;
  },

  updateUserAvatar(userId: string, croppedAvatarBase64: string): void {
    const user = mockUsers.find((u) => u.id === userId);
    if (!user) throw new Error('Người dùng không tồn tại.');

    user.avatarUrl = croppedAvatarBase64;
    user.hasCroppedAvatar = true;

    this.addAuditLog('admin', 'CROP_AVATAR', user.username, 'Cập nhật mẫu ảnh chữ ký tỷ lệ 4:3.');
  },

  getCertificate(userId: string): CertificateSummary | null {
    return mockCertificates[userId] ? { ...mockCertificates[userId] } : null;
  },

  importCertificate(userId: string, certData: {
    subject: string;
    issuer: string;
    serial: string;
    validFrom: string;
    validTo: string;
    hasPrivateKey: boolean;
  }): CertificateSummary {
    const user = mockUsers.find((u) => u.id === userId);
    if (!user) throw new Error('Người dùng không tồn tại.');

    const newCert: CertificateSummary = {
      id: `cert-${Date.now()}`,
      userId,
      subject: certData.subject,
      issuer: certData.issuer,
      serial: certData.serial,
      validFrom: certData.validFrom,
      validTo: certData.validTo,
      status: 'valid',
      hasPrivateKey: certData.hasPrivateKey,
    };

    mockCertificates[userId] = newCert;

    this.addAuditLog('admin', 'IMPORT_PFX', user.username, `Gắn thành công chứng thư PFX SN: ${certData.serial}`);
    return { ...newCert };
  },

  toggleSigningEnabled(userId: string, desiredState: boolean): void {
    const user = mockUsers.find((u) => u.id === userId);
    if (!user) throw new Error('Người dùng không tồn tại.');

    if (desiredState === true) {
      if (!user.hasCroppedAvatar || !user.avatarUrl) {
        throw new Error('Không thể bật Ký: Người dùng chưa có mẫu ảnh chữ ký được crop (4:3).');
      }

      const cert = mockCertificates[userId];
      if (!cert) {
        throw new Error('Không thể bật Ký: Người dùng chưa được gắn chứng thư PFX.');
      }
      if (!cert.hasPrivateKey) {
        throw new Error('Không thể bật Ký: Chứng thư PFX thiếu Private Key hợp lệ.');
      }
      if (cert.status === 'expired' || cert.status === 'revoked') {
        throw new Error(`Không thể bật Ký: Chứng thư PFX đang ở trạng thái "${cert.status.toUpperCase()}" (Hết hạn hoặc bị thu hồi).`);
      }
    }

    user.signingEnabled = desiredState;
    this.addAuditLog(
      'admin',
      desiredState ? 'ENABLE_SIGNING' : 'DISABLE_SIGNING',
      user.username,
      `Thay đổi quyền ký sang: ${desiredState ? 'Đã cho phép ký' : 'Tắt quyền ký'}`
    );
  },

  // --- Signing & Logs ---
  validateSignerEligibility(userId: string): { eligible: boolean; reason?: string } {
    const user = mockUsers.find((u) => u.id === userId);
    if (!user) return { eligible: false, reason: 'Tài khoản không tồn tại.' };
    if (user.isLocked) return { eligible: false, reason: 'Tài khoản đã bị khóa.' };
    if (!user.signingEnabled) return { eligible: false, reason: 'Tài khoản chưa được Admin cấp quyền ký.' };

    const cert = mockCertificates[userId];
    if (!cert || !cert.hasPrivateKey || cert.status === 'expired' || cert.status === 'revoked') {
      return { eligible: false, reason: 'Chứng thư ký số không hợp lệ hoặc đã hết hạn.' };
    }

    return { eligible: true };
  },

  addSigningLog(log: Omit<SigningLog, 'id'>): SigningLog {
    const newLog: SigningLog = {
      id: `log-${Date.now()}`,
      ...log,
    };
    mockSigningLogs.unshift(newLog);
    return newLog;
  },

  getSigningLogs(username?: string): SigningLog[] {
    if (username) {
      return mockSigningLogs.filter((l) => l.signerUsername.toLowerCase() === username.toLowerCase());
    }
    return [...mockSigningLogs];
  },

  addAuditLog(actorUsername: string, action: string, targetUser: string, details: string): void {
    const log: AuditLog = {
      id: `audit-${Date.now()}`,
      actorUsername,
      action,
      targetUser,
      timestamp: new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      details,
    };
    mockAuditLogs.unshift(log);
  },

  getAuditLogs(): AuditLog[] {
    return [...mockAuditLogs];
  },
};
