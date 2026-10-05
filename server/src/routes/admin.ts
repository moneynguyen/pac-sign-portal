import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { PDFDocument } from 'pdf-lib';
import { db, getCurrentCertificateForUser, logAudit } from '../db.js';
import { requireAdmin, type AuthenticatedRequest } from '../middleware/auth.js';
import { certificateMatchesUser, parsePfxCertificate } from '../services/pdfCryptoSigner.js';
import { encryptSecret } from '../services/secretStore.js';
import { getPublicMailSettings, saveMailSettings } from '../services/mailConfig.js';
import { sendTestEmail } from '../services/smtpTransport.js';
import { getNotificationPolicy, saveNotificationPolicy } from '../services/notificationPolicy.js';
import { getEmailTemplates, saveEmailTemplate } from '../services/emailTemplates.js';
import type { UserEntity, AuditLogEntity } from '../types.js';
import { getPublicLdapSettings, saveLdapSettings, testLdapConnection } from '../services/ldapDirectory.js';
import { getDirectorySyncStatus, syncDirectoryUsers } from '../services/directorySync.js';
import { clearUserMfa, setUserMfaRequirement } from '../services/mfa.js';
import { isValidPassword, PASSWORD_POLICY_MESSAGE } from '../shared/passwordPolicy.js';
import { notifyAdminMfaReset, notifyLdapFailure } from '../services/notificationService.js';

export const adminRouter = Router();
const upload = multer({ limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB limit

// Require Admin role for all admin routes
adminRouter.use(requireAdmin);

adminRouter.get('/directory/settings', (_req: AuthenticatedRequest, res) => {
  res.json({ ldap: getPublicLdapSettings(), sync: getDirectorySyncStatus() });
});

adminRouter.put('/directory/settings', (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body ?? {};
    const { bindPassword, caCertificatePem, clearCaCertificate, ...settings } = body;
    saveLdapSettings({
      ...settings,
      ...(typeof bindPassword === 'string' && bindPassword ? { bindPassword } : {}),
      ...(clearCaCertificate === true ? { caCertificatePem: '' } : typeof caCertificatePem === 'string' && caCertificatePem ? { caCertificatePem } : {}),
    });
    logAudit(req.user!.username, 'UPDATE_LDAP_SETTINGS', 'LDAP', 'Cập nhật cấu hình kết nối AD qua LDAPS/StartTLS.');
    res.json({ ldap: getPublicLdapSettings(), sync: getDirectorySyncStatus() });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Cấu hình LDAP không hợp lệ.' });
  }
});

adminRouter.post('/directory/test', async (req: AuthenticatedRequest, res) => {
  const result = await testLdapConnection();
  if (!result.ok) notifyLdapFailure();
  logAudit(req.user!.username, result.ok ? 'LDAP_TEST_SUCCESS' : 'LDAP_TEST_FAILED', 'LDAP', `Kiểm tra LDAP: ${result.ok ? 'thành công' : result.safeCode}.`);
  res.status(result.ok ? 200 : 502).json(result);
});

adminRouter.post('/directory/sync', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await syncDirectoryUsers();
    res.json({ result, status: getDirectorySyncStatus() });
  } catch {
    res.status(502).json({ error: 'Không thể đồng bộ từ LDAP. Tài khoản hiện có được giữ nguyên.' });
  }
});

adminRouter.get('/mail/settings', (_req: AuthenticatedRequest, res) => {
  res.json(getPublicMailSettings());
});

adminRouter.put('/mail/settings', (req: AuthenticatedRequest, res) => {
  try {
    const { host, port, tlsMode, username, password, fromName, fromEmail } = req.body ?? {};
    saveMailSettings({ host, port, tlsMode, username, ...(password === '' ? {} : { password }), fromName, fromEmail });
    logAudit(req.user!.username, 'UPDATE_MAIL_SETTINGS', req.user!.username, 'Cập nhật cấu hình SMTP.');
    res.json(getPublicMailSettings());
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Cấu hình SMTP không hợp lệ.' });
  }
});

adminRouter.post('/mail/test', async (req: AuthenticatedRequest, res) => {
  const recipient = req.body?.recipient;
  if (typeof recipient !== 'string' || !recipient.trim()) {
    res.status(400).json({ error: 'Vui lòng nhập email nhận thư kiểm tra.' });
    return;
  }
  const result = await sendTestEmail(recipient.trim());
  logAudit(
    req.user!.username,
    result.ok ? 'MAIL_TEST_SUCCESS' : 'MAIL_TEST_FAILED',
    recipient.trim(),
    `Kiểm tra gửi email SMTP: ${result.ok ? 'thành công' : result.safeCode || 'thất bại'}.`,
  );
  res.status(result.ok ? 200 : result.safeCode === 'INVALID_RECIPIENT' ? 400 : 502).json(result);
});

adminRouter.get('/notifications', (_req: AuthenticatedRequest, res) => {
  res.json({ policy: getNotificationPolicy(), templates: getEmailTemplates() });
});

adminRouter.put('/notifications', (req: AuthenticatedRequest, res) => {
  try {
    saveNotificationPolicy(req.body);
    logAudit(req.user!.username, 'UPDATE_NOTIFICATION_POLICY', req.user!.username, 'Cập nhật tùy chọn và ngưỡng email thông báo.');
    res.json({ policy: getNotificationPolicy(), templates: getEmailTemplates() });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Cấu hình thông báo không hợp lệ.' });
  }
});

adminRouter.put('/email-templates/:templateId', (req: AuthenticatedRequest, res) => {
  try {
    const { subject, text, html, format } = req.body ?? {};
    saveEmailTemplate(req.params.templateId, { subject, text, html, format });
    logAudit(req.user!.username, 'UPDATE_EMAIL_TEMPLATE', req.params.templateId, 'Cập nhật mẫu email thông báo.');
    res.json(getEmailTemplates().find((template) => template.templateId === req.params.templateId));
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Mẫu email không hợp lệ.' });
  }
});

// Get All Users API
adminRouter.get('/users', (req: AuthenticatedRequest, res) => {
  const ids = db.prepare('SELECT id FROM users').all() as Array<{ id: string }>;
  for (const { id } of ids) getCurrentCertificateForUser(id);
  const users = db.prepare('SELECT * FROM users ORDER BY createdAt DESC').all() as UserEntity[];

  const result = users.map((u) => ({
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    email: u.email,
    department: u.department,
    roles: JSON.parse(u.roles),
    signingEnabled: Boolean(u.signingEnabled),
    isLocked: Boolean(u.isLocked),
    mustChangePassword: Boolean(u.mustChangePassword),
    hasCroppedAvatar: Boolean(u.hasCroppedAvatar),
    avatarUrl: u.avatarUrl,
    authSource: u.authSource,
    directoryEnabled: Boolean(u.directoryEnabled),
    mfaEnabled: Boolean(u.mfaEnabled),
    mfaRequired: Boolean(u.mfaRequired),
    mustEnrollMfa: Boolean(u.mfaRequired && !u.mfaEnabled),
  }));

  res.json(result);
});

// Create User API
adminRouter.post('/users', (req: AuthenticatedRequest, res) => {
  const { username, displayName, email, department, roles, initialPassword } = req.body;

  if (!username || !displayName) {
    res.status(400).json({ error: 'Vui lòng nhập đầy đủ Username và Họ tên hiển thị.' });
    return;
  }
  if (!isValidPassword(initialPassword)) {
    res.status(400).json({ error: PASSWORD_POLICY_MESSAGE });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(username.trim());
  if (existing) {
    res.status(400).json({ error: `Tên đăng nhập "${username}" đã tồn tại.` });
    return;
  }

  const id = `u-${Date.now()}`;
  const passHash = bcrypt.hashSync(initialPassword, 10);
  const requestedRoles = Array.isArray(roles) ? roles : ['Signer'];
  const rolesJson = JSON.stringify(requestedRoles);
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, username, displayName, email, department, passwordHash, roles, signingEnabled, isLocked, mustChangePassword, hasCroppedAvatar, avatarUrl, createdAt, signatureImageReminderPending)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 1, 0, NULL, ?, 1)
  `).run(id, username.trim(), displayName.trim(), email || '', department || '', passHash, rolesJson, now);

  logAudit(req.user!.username, 'CREATE_USER', username.trim(), `Tạo tài khoản người dùng mới: ${displayName}`);

  res.status(201).json({
    id,
    username: username.trim(),
    displayName: displayName.trim(),
    email: email || '',
    department: department || '',
    roles: requestedRoles,
    signingEnabled: false,
    isLocked: false,
    mustChangePassword: true,
    hasCroppedAvatar: false,
    avatarUrl: null,
    authSource: 'local',
    directoryEnabled: true,
    mfaEnabled: false,
    mfaRequired: false,
    mustEnrollMfa: false,
  });
});

adminRouter.delete('/users/:id', (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  if (req.user!.userId === id) {
    res.status(400).json({ error: 'Quản trị viên không thể tự xóa tài khoản đang đăng nhập.' });
    return;
  }
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(id) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }
  if (req.body?.confirmUsername !== user.username) {
    res.status(400).json({ error: 'Nhập chính xác tên tài khoản để xác nhận xóa vĩnh viễn.' });
    return;
  }
  try {
    db.transaction(() => {
      // Explicit cleanup also protects databases opened without FK enforcement.
      for (const table of ['certificates', 'mfa_challenges', 'mfa_enrollments', 'mfa_recovery_codes', 'signing_access_requests']) {
        db.prepare(`DELETE FROM ${table} WHERE userId=?`).run(id);
      }
      db.prepare('DELETE FROM users WHERE id=?').run(id);
      logAudit(req.user!.username, 'DELETE_USER', user.username, `Xóa vĩnh viễn tài khoản ${user.displayName}, ảnh ký, PFX và MFA; giữ nhật ký ký.`);
    })();
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Không thể xóa tài khoản. Dữ liệu chưa được thay đổi.' });
  }
});

// Lock / Unlock User API
adminRouter.post('/users/:id/lock', (req: AuthenticatedRequest, res) => {
  const { id } = req.params;

  if (req.user!.userId === id) {
    res.status(400).json({ error: 'Quản trị viên không thể tự khóa tài khoản đang đăng nhập.' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserEntity | undefined;

  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }

  const newLockState = user.isLocked ? 0 : 1;
  db.prepare('UPDATE users SET isLocked = ? WHERE id = ?').run(newLockState, id);

  logAudit(
    req.user!.username,
    newLockState ? 'LOCK_USER' : 'UNLOCK_USER',
    user.username,
    `Đã ${newLockState ? 'khóa' : 'mở khóa'} tài khoản người dùng.`
  );

  res.json({ isLocked: Boolean(newLockState) });
});

adminRouter.put('/users/:id/mfa', (req: AuthenticatedRequest, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }
  const enabled = req.body?.enabled;
  if (typeof enabled !== 'boolean') {
    res.status(400).json({ error: 'Trạng thái MFA không hợp lệ.' });
    return;
  }
  setUserMfaRequirement(user.id, enabled);
  logAudit(req.user!.username, enabled ? 'ADMIN_ENABLE_MFA' : 'ADMIN_DISABLE_MFA', user.username, `Admin ${enabled ? 'bật' : 'tắt'} MFA riêng cho tài khoản.`);
  if (!enabled && user.mfaEnabled) notifyAdminMfaReset(req.user!.username, user.displayName);
  res.json({ mfaRequired: enabled, mfaEnabled: enabled && Boolean(user.mfaEnabled), mustEnrollMfa: enabled && !user.mfaEnabled });
});

adminRouter.post('/users/:id/reset-mfa', (req: AuthenticatedRequest, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }
  setUserMfaRequirement(user.id, true);
  clearUserMfa(user.id);
  logAudit(req.user!.username, 'ADMIN_RESET_MFA', user.username, `Admin ${req.user!.username} đã xóa thông tin MFA để người dùng đăng ký lại.`);
  notifyAdminMfaReset(req.user!.username, user.displayName);
  res.json({ mfaEnabled: false });
});

// Update Cropped Signature Avatar (4:3) API
adminRouter.post('/users/:id/avatar', async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const { avatarBase64 } = req.body;

  if (!avatarBase64) {
    res.status(400).json({ error: 'Vui lòng cung cấp dữ liệu ảnh chữ ký.' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }

  if (typeof avatarBase64 !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(avatarBase64)) {
    res.status(400).json({ error: 'Mẫu chữ ký phải là ảnh PNG đã crop tỷ lệ 4:3.' });
    return;
  }
  try {
    const imageBytes = Buffer.from(avatarBase64.substring('data:image/png;base64,'.length), 'base64');
    if (imageBytes.length === 0 || imageBytes.length > 5 * 1024 * 1024) {
      throw new Error('Kích thước ảnh PNG không hợp lệ.');
    }
    const image = await (await PDFDocument.create()).embedPng(imageBytes);
    if (image.width * 3 !== image.height * 4) {
      throw new Error('Ảnh chữ ký phải có tỷ lệ 4:3.');
    }
  } catch {
    res.status(400).json({ error: 'Mẫu chữ ký phải là ảnh PNG hợp lệ đã crop tỷ lệ 4:3.' });
    return;
  }

  db.prepare('UPDATE users SET avatarUrl = ?, hasCroppedAvatar = 1 WHERE id = ?').run(avatarBase64, id);

  logAudit(req.user!.username, 'CROP_AVATAR', user.username, 'Cập nhật mẫu chữ ký tỷ lệ 4:3.');

  res.json({ message: 'Cập nhật ảnh chữ ký thành công.' });
});

// Get User Certificate Summary API
adminRouter.get('/users/:id/certificate', (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const cert = getCurrentCertificateForUser(id);

  if (!cert) {
    res.json(null);
    return;
  }

  res.json({
    id: cert.id,
    userId: cert.userId,
    subject: cert.subject,
    issuer: cert.issuer,
    serial: cert.serial,
    validFrom: cert.validFrom,
    validTo: cert.validTo,
    status: cert.status,
    hasPrivateKey: Boolean(cert.hasPrivateKey),
    readyForSigning: Boolean(cert.hasPrivateKey && cert.pfxFilePath && cert.encryptedPfxPassword && ['valid', 'expiring'].includes(cert.status)),
  });
});

// Import PFX Certificate API
adminRouter.post('/users/:id/certificate', upload.single('pfxFile'), (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const pfxPassword = req.body.password;

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }

  if (!req.file || !pfxPassword) {
    res.status(400).json({ error: 'Vui lòng tải tệp .pfx / .p12 và nhập mật khẩu bảo vệ.' });
    return;
  }

  try {
    const parsed = parsePfxCertificate(req.file.buffer, pfxPassword);
    if (!certificateMatchesUser(parsed.certObj, user.displayName)) {
      res.status(400).json({ error: 'Tên người dùng không khớp với CN của chứng thư PFX.' });
      return;
    }

    const certId = `cert-${Date.now()}`;
    const pfxBase64 = req.file.buffer.toString('base64');

    db.prepare(`
      INSERT OR REPLACE INTO certificates (id, userId, subject, issuer, serial, validFrom, validTo, status, hasPrivateKey, pfxFilePath, encryptedPfxPassword)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      certId,
      user.id,
      parsed.subject,
      parsed.issuer,
      parsed.serial,
      parsed.validFrom,
      parsed.validTo,
      parsed.status,
      parsed.hasPrivateKey ? 1 : 0,
      encryptSecret(pfxBase64),
      encryptSecret(pfxPassword)
    );

    logAudit(req.user!.username, 'IMPORT_PFX', user.username, `Gắn chứng thư PFX SN: ${parsed.serial}`);

    res.json({
      id: certId,
      userId: user.id,
      subject: parsed.subject,
      issuer: parsed.issuer,
      serial: parsed.serial,
      validFrom: parsed.validFrom,
      validTo: parsed.validTo,
      status: parsed.status,
      hasPrivateKey: parsed.hasPrivateKey,
      readyForSigning: parsed.hasPrivateKey && ['valid', 'expiring'].includes(parsed.status),
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Không thể kiểm tra tệp PFX.' });
  }
});

// Only grant/revoke Signer; never allow this endpoint to grant Admin.
adminRouter.put('/users/:id/signer-role', (req: AuthenticatedRequest, res) => {
  const enabled = req.body?.enabled;
  if (typeof enabled !== 'boolean') {
    res.status(400).json({ error: 'Trạng thái vai trò Người ký phải là bật hoặc tắt.' });
    return;
  }
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }
  try {
    const roles: string[] = JSON.parse(user.roles || '[]');
    const nextRoles = enabled ? [...new Set([...roles, 'Signer'])] : roles.filter(role => role !== 'Signer');
    db.transaction(() => {
      db.prepare('UPDATE users SET roles=?, signingEnabled=? WHERE id=?')
        .run(JSON.stringify(nextRoles), enabled ? user.signingEnabled : 0, user.id);
      logAudit(req.user!.username, enabled ? 'GRANT_SIGNER_ROLE' : 'REVOKE_SIGNER_ROLE', user.username,
        `${enabled ? 'Cấp' : 'Thu hồi'} vai trò Người ký${enabled ? '; không tự bật quyền ký.' : '; tắt quyền ký.'}`);
    })();
    res.json({ roles: nextRoles, signingEnabled: enabled ? Boolean(user.signingEnabled) : false });
  } catch {
    res.status(500).json({ error: 'Không thể cập nhật vai trò Người ký.' });
  }
});

// Toggle Enable Signing Permission API (Enforces 4 mandatory conditions)
adminRouter.post('/users/:id/enable-signing', (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const { desiredState } = req.body;

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }

  if (desiredState === true) {
    const roles: string[] = JSON.parse(user.roles || '[]');
    if (!roles.includes('Signer')) {
      db.prepare('UPDATE users SET signingEnabled = 0 WHERE id = ?').run(id);
      res.status(400).json({ error: 'Không thể bật Ký: Tài khoản chưa có vai trò Người ký (Signer).' });
      return;
    }

    if (!user.hasCroppedAvatar || !user.avatarUrl) {
      res.status(400).json({ error: 'Không thể bật Ký: Người dùng chưa có mẫu chữ ký 4:3 đã crop.' });
      return;
    }

    const cert = getCurrentCertificateForUser(id);
    if (!cert) {
      res.status(400).json({ error: 'Không thể bật Ký: Người dùng chưa được gắn chứng thư PFX.' });
      return;
    }
    if (!cert.hasPrivateKey) {
      res.status(400).json({ error: 'Không thể bật Ký: Chứng thư PFX thiếu Private Key hợp lệ.' });
      return;
    }
    if (!cert.pfxFilePath || !cert.encryptedPfxPassword) {
      res.status(400).json({ error: 'Không thể bật Ký: Chưa lưu đủ tệp PFX và mật khẩu chứng thư.' });
      return;
    }
    if (!['valid', 'expiring'].includes(cert.status)) {
      res.status(400).json({ error: `Không thể bật Ký: Chứng thư PFX đang ở trạng thái "${cert.status.toUpperCase()}".` });
      return;
    }
  }

  const newState = desiredState ? 1 : 0;
  db.prepare('UPDATE users SET signingEnabled = ? WHERE id = ?').run(newState, id);

  logAudit(
    req.user!.username,
    desiredState ? 'ENABLE_SIGNING' : 'DISABLE_SIGNING',
    user.username,
    `Đã ${desiredState ? 'cấp quyền' : 'tắt quyền'} ký số.`
  );

  res.json({ signingEnabled: Boolean(newState) });
});

// Admin Reset Password API
adminRouter.post('/users/:id/reset-password', (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const { newTempPass } = req.body;

  if (!isValidPassword(newTempPass)) {
    res.status(400).json({ error: PASSWORD_POLICY_MESSAGE });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }

  if (user.authSource === 'ldap') {
    res.status(400).json({ error: 'Tài khoản LDAP xác thực qua AD; không thể đặt mật khẩu local tại đây.' });
    return;
  }

  const newHash = bcrypt.hashSync(newTempPass, 10);
  db.prepare('UPDATE users SET passwordHash = ?, mustChangePassword = 1, sessionVersion = sessionVersion + 1 WHERE id = ?').run(newHash, id);

  logAudit(req.user!.username, 'RESET_PASSWORD', user.username, 'Admin đã đặt lại mật khẩu tạm thời.');

  res.json({ message: 'Đặt lại mật khẩu thành công.' });
});

// Get Audit Logs API
adminRouter.get('/audit-logs', (req: AuthenticatedRequest, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY timestampUtc DESC LIMIT 200').all() as AuditLogEntity[];

  const formatted = logs.map((l) => ({
    id: l.id,
    actorUsername: l.actorUsername,
    action: l.action,
    targetUser: l.targetUser,
    timestamp: new Date(l.timestampUtc).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    details: l.details,
  }));

  res.json(formatted);
});
