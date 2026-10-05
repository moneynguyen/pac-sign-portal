import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config.js';
import { db, logAudit } from '../db.js';
import { generateToken, requireAuth, requireMfaSetupAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import type { UserEntity } from '../types.js';
import { notifyFailedLogin } from '../services/notificationService.js';
import { authenticateDirectoryUser } from '../services/ldapDirectory.js';
import { createMfaChallenge, confirmMfaEnrollment, startMfaEnrollment, verifyMfaChallenge } from '../services/mfa.js';
import { isValidPassword, PASSWORD_POLICY_MESSAGE } from '../shared/passwordPolicy.js';
import type { Response } from 'express';
import { readIdleSession, touchIdleSession } from '../services/idleSession.js';
import { decode } from 'jsonwebtoken';

type DirectoryAuthenticator = (dn: string, password: string) => Promise<boolean>;

function sessionCookie(res: Response, user: UserEntity, mfaVerified = false): void {
  const token = generateToken(user, mfaVerified);
  const timing = decode(token) as {iat:number;exp:number};
  const idle = readIdleSession(token,timing.iat*1000,timing.exp*1000);
  if (idle) {
    res.setHeader('X-Session-Id',idle.key);
    res.setHeader('X-Session-Idle-Expires-At',String(idle.deadline));
  }
  const secureCookie = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `pac_auth_token=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secureCookie}`);
}

function publicUser(user: UserEntity) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    department: user.department,
    roles: JSON.parse(user.roles),
    signingEnabled: Boolean(user.signingEnabled),
    isLocked: Boolean(user.isLocked),
    mustChangePassword: Boolean(user.mustChangePassword),
    hasCroppedAvatar: Boolean(user.hasCroppedAvatar),
    avatarUrl: user.avatarUrl,
    authSource: user.authSource,
    mfaEnabled: Boolean(user.mfaEnabled),
    mfaRequired: Boolean(user.mfaRequired),
    mustEnrollMfa: Boolean(user.mfaRequired && !user.mfaEnabled),
  };
}

export function createAuthRouter(directoryAuthenticator: DirectoryAuthenticator = authenticateDirectoryUser) {
const router = Router();

router.post('/activity', requireMfaSetupAuth, (req: AuthenticatedRequest,res) => {
  const deadline=touchIdleSession(req.idleSessionKey!);
  if (!deadline) {res.status(401).json({code:'SESSION_IDLE_EXPIRED',error:'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'});return;}
  res.setHeader('X-Session-Idle-Expires-At',String(deadline));
  res.json({idleExpiresAt:deadline});
});

// Login API
router.post('/signature-image-reminder', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = db.prepare('SELECT mustChangePassword FROM users WHERE id=?').get(req.user!.userId) as {mustChangePassword:number};
  if (user.mustChangePassword) { res.status(403).json({error:'Vui lòng hoàn tất đổi mật khẩu trước.'}); return; }
  const result = db.prepare('UPDATE users SET signatureImageReminderPending=0 WHERE id=? AND signatureImageReminderPending=1').run(req.user!.userId);
  res.json({show:result.changes===1});
});

router.post('/login', async (req, res) => {
  const { username, password } = req.body ?? {};

  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password
    || username.length > 128 || password.length > 4096) {
    res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)').get(username.trim()) as UserEntity | undefined;

  if (!user) {
    notifyFailedLogin(req.ip || req.socket.remoteAddress || 'unknown');
    res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
    return;
  }

  if (user.isLocked || !user.directoryEnabled) {
    notifyFailedLogin(req.ip || req.socket.remoteAddress || 'unknown');
    res.status(403).json({ error: 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên.' });
    return;
  }

  const isPasswordValid = user.authSource === 'ldap'
    ? await directoryAuthenticator(user.directoryUserDn || '', password)
    : bcrypt.compareSync(password, user.passwordHash);
  if (!isPasswordValid) {
    notifyFailedLogin(req.ip || req.socket.remoteAddress || 'unknown');
    res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
    return;
  }

  if (user.mfaEnabled) {
    try {
      const challenge = createMfaChallenge(user.id);
      res.json({ mfaRequired: true, challengeId: challenge.challengeId, expiresAt: challenge.expiresAt });
    } catch {
      res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
    }
    return;
  }

  sessionCookie(res, user);

  logAudit(user.username, 'USER_LOGIN', user.username, 'Đăng nhập thành công vào hệ thống.');

  res.json({ user: publicUser(user) });
});

router.post('/mfa/verify', async (req, res) => {
  const { challengeId, code } = req.body ?? {};
  if (typeof challengeId !== 'string' || typeof code !== 'string') {
    res.status(400).json({ error: 'Mã xác thực không hợp lệ.' });
    return;
  }
  const user = await verifyMfaChallenge(challengeId, code);
  if (!user) {
    notifyFailedLogin(req.ip || req.socket.remoteAddress || 'unknown');
    res.status(401).json({ error: 'Mã MFA không hợp lệ, đã dùng hoặc đã hết hạn.' });
    return;
  }
  sessionCookie(res, user, true);
  logAudit(user.username, 'USER_LOGIN_MFA', user.username, 'Đăng nhập hoàn tất bằng MFA.');
  res.json({ user: publicUser(user) });
});

function requireEnrollmentPermission(req: AuthenticatedRequest, res: Response, next: () => void) {
  const user = db.prepare('SELECT mfaRequired, mustChangePassword FROM users WHERE id=?').get(req.user!.userId) as UserEntity | undefined;
  if (!user?.mfaRequired) { res.status(403).json({ error: 'Chỉ Admin có quyền bật MFA cho tài khoản.' }); return; }
  if (user.mustChangePassword) { res.status(403).json({ error: 'Vui lòng đổi mật khẩu lần đầu trước khi thiết lập TOTP.' }); return; }
  res.setHeader('Cache-Control', 'no-store');
  next();
}

router.post('/mfa/enroll/start', requireMfaSetupAuth, requireEnrollmentPermission, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await startMfaEnrollment(req.user!.userId, req.user!.username);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Không thể bắt đầu đăng ký MFA.' });
  }
});

router.get('/mfa/status', requireMfaSetupAuth, (req: AuthenticatedRequest, res) => {
  const user = db.prepare('SELECT mfaEnabled, mfaRequired FROM users WHERE id=?').get(req.user!.userId) as { mfaEnabled: number; mfaRequired: number } | undefined;
  res.json({ enrolled: Boolean(user?.mfaEnabled), required: Boolean(user?.mfaRequired) });
});

router.post('/mfa/enroll/confirm', requireMfaSetupAuth, requireEnrollmentPermission, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await confirmMfaEnrollment(req.user!.userId, String(req.body?.code ?? ''));
    const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.user!.userId) as UserEntity | undefined;
    if (user) sessionCookie(res, user, true);
    logAudit(req.user!.username, 'MFA_ENROLL', req.user!.username, 'Người dùng đã đăng ký TOTP MFA.');
    res.json(result);
  } catch (error) {
    const expired = error instanceof Error && /expired/i.test(error.message);
    res.status(400).json({ error: expired
      ? 'QR đã hết hạn. Vui lòng tải lại QR và quét lại trong ứng dụng xác thực.'
      : 'OTP không đúng hoặc thiết lập TOTP đã thay đổi. Vui lòng kiểm tra mã hoặc tải lại QR.' });
  }
});

router.post('/mfa/disable', requireAuth, (_req, res) => {
  res.status(403).json({ error: 'Chỉ Admin có quyền tắt MFA. Vui lòng liên hệ Admin.' });
});

router.post('/logout', (req, res) => {
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined;
  const cookie = req.headers.cookie?.split(';').map(p => p.trim()).find(p => p.startsWith('pac_auth_token='))?.slice('pac_auth_token='.length);
  for (const token of new Set([bearer, cookie].filter(Boolean))) {
    try {
      const claims = jwt.verify(token!, JWT_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
      if (typeof claims.jti === 'string' && typeof claims.exp === 'number') {
        db.prepare('DELETE FROM revoked_sessions WHERE expiresAt <= ?').run(Math.floor(Date.now() / 1000));
        db.prepare('INSERT OR IGNORE INTO revoked_sessions (sessionId, expiresAt) VALUES (?, ?)').run(claims.jti, claims.exp);
      }
    } catch { /* Expired/invalid token is already unusable. */ }
  }
  const secureCookie = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `pac_auth_token=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secureCookie}`);
  res.json({ message: 'Đăng xuất thành công.' });
});

// Get Current User Profile API
router.get('/me', requireMfaSetupAuth, (req: AuthenticatedRequest, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }

  res.json(publicUser(user));
});

// Change Password API
router.post('/change-password', requireMfaSetupAuth, (req: AuthenticatedRequest, res) => {
  const { oldPassword, newPassword } = req.body;

  if (typeof oldPassword !== 'string' || !isValidPassword(newPassword)) {
    res.status(400).json({ error: PASSWORD_POLICY_MESSAGE });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as UserEntity | undefined;
  if (!user) {
    res.status(404).json({ error: 'Người dùng không tồn tại.' });
    return;
  }

  if (user.authSource === 'ldap') {
    res.status(400).json({ error: 'Tài khoản LDAP cần đổi mật khẩu trong AD.' });
    return;
  }

  if (!bcrypt.compareSync(oldPassword, user.passwordHash)) {
    res.status(400).json({ error: 'Mật khẩu hiện tại không chính xác.' });
    return;
  }

  const newHash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET passwordHash = ?, mustChangePassword = 0, sessionVersion = sessionVersion + 1 WHERE id = ?').run(newHash, user.id);

  sessionCookie(res, user, req.user!.mfa === true);
  logAudit(user.username, 'CHANGE_PASSWORD', user.username, 'Người dùng đã thực hiện đổi mật khẩu thành công.');

  res.json({ message: 'Đổi mật khẩu thành công.' });
});
return router;
}

export const authRouter = createAuthRouter();
