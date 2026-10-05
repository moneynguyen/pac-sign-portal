import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { db, getCurrentCertificateForUser } from '../db.js';
import { JWT_SECRET } from '../config.js';
import type { AuthClaims, UserEntity } from '../types.js';
import { readIdleSession } from '../services/idleSession.js';

export { JWT_SECRET };

export interface AuthenticatedRequest extends Request<Record<string, string>> {
  user?: AuthClaims;
  idleSessionKey?: string;
}

export function generateToken(user: UserEntity, mfaVerified = false): string {
  const roles: string[] = JSON.parse(user.roles || '[]');
  const payload: AuthClaims = {
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    roles: roles as any,
    mfa: mfaVerified,
    sessionVersion: (db.prepare('SELECT sessionVersion FROM users WHERE id=?').get(user.id) as {sessionVersion: number} | undefined)?.sessionVersion ?? 0,
    jti: randomUUID(),
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '8h', algorithm: 'HS256' });
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  authenticate(req, res, next, false);
}

export function requireMfaSetupAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  authenticate(req, res, next, true);
}

function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction, allowSetup: boolean) {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null;
  const cookieToken = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('pac_auth_token='))
    ?.substring('pac_auth_token='.length);
  const token = bearerToken || cookieToken;
  if (!token) {
    res.status(401).json({ error: 'Chưa xác thực. Vui lòng đăng nhập hệ thống.' });
    return;
  }

  try {
    const claims = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as AuthClaims;

    // Verify user exists and is active in database (Immediate account revocation check)
    const dbUser = db.prepare('SELECT isLocked, signingEnabled, directoryEnabled, mfaEnabled, mfaRequired, roles, sessionVersion FROM users WHERE id = ?').get(claims.userId) as UserEntity | undefined;
    if (!dbUser || !claims.jti || !Number.isSafeInteger(claims.sessionVersion)
      || claims.sessionVersion !== dbUser.sessionVersion
      || db.prepare('SELECT 1 FROM revoked_sessions WHERE sessionId=?').get(claims.jti)) {
      res.status(401).json({ error: 'Tài khoản không tồn tại trên hệ thống.' });
      return;
    }
    if (dbUser.isLocked) {
      res.status(403).json({ error: 'Tài khoản của bạn đã bị khóa. Quyền truy cập bị từ chối.' });
      return;
    }
    if (!dbUser.directoryEnabled) {
      res.status(403).json({ error: 'Tài khoản đã bị tắt trong thư mục AD. Quyền truy cập bị từ chối.' });
      return;
    }
    const setupAllowed = allowSetup && dbUser.mfaRequired && !dbUser.mfaEnabled;
    if ((dbUser.mfaRequired && !dbUser.mfaEnabled && !allowSetup)
      || ((dbUser.mfaEnabled || dbUser.mfaRequired) && claims.mfa !== true && !setupAllowed)) {
      res.status(403).json({ error: 'Phiên đăng nhập cần xác minh MFA. Vui lòng đăng nhập lại.' });
      return;
    }

    const timing = claims as AuthClaims & {iat:number; exp:number};
    const idle = readIdleSession(token, timing.iat * 1000, timing.exp * 1000);
    if (!idle) {
      res.status(401).json({code:'SESSION_IDLE_EXPIRED',error:'Phiên đăng nhập đã hết hạn sau 30 phút không hoạt động. Vui lòng đăng nhập lại.'});
      return;
    }
    req.idleSessionKey = idle.key;
    res.setHeader('X-Session-Id',idle.key);
    res.setHeader('X-Session-Idle-Expires-At',String(idle.deadline));
    req.user = { ...claims, roles: JSON.parse(dbUser.roles || '[]') };
    next();
  } catch {
    res.status(401).json({ error: 'Phiên làm việc hết hạn hoặc token không hợp lệ.' });
    return;
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.user || !req.user.roles.includes('Admin')) {
      res.status(403).json({ error: 'Quyền truy cập bị từ chối. Chỉ Quản trị viên (Admin) mới có quyền thực hiện thao tác này.' });
      return;
    }
    const dbUser = db.prepare('SELECT mustChangePassword FROM users WHERE id = ?').get(req.user.userId) as UserEntity | undefined;
    if (!dbUser || dbUser.mustChangePassword) {
      res.status(403).json({ error: 'Bạn phải đổi mật khẩu tạm thời trước khi sử dụng chức năng quản trị.' });
      return;
    }
    next();
  });
}

export function requireSigner(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.user || !req.user.roles.includes('Signer')) {
      res.status(403).json({ error: 'Quyền truy cập bị từ chối. Bạn không có vai trò Người ký (Signer).' });
      return;
    }

    // Verify user is permitted to sign in database
    const dbUser = db.prepare('SELECT signingEnabled, isLocked, mustChangePassword FROM users WHERE id = ?').get(req.user.userId) as UserEntity | undefined;
    if (!dbUser || dbUser.isLocked || !dbUser.signingEnabled || dbUser.mustChangePassword) {
      res.status(403).json({ error: 'Tài khoản của bạn chưa được Admin cấp quyền ký số hoặc đang bị khóa.' });
      return;
    }

    const certificate = getCurrentCertificateForUser(req.user.userId);
    if (
      !certificate ||
      !certificate.hasPrivateKey ||
      !certificate.pfxFilePath ||
      !certificate.encryptedPfxPassword ||
      !['valid', 'expiring'].includes(certificate.status)
    ) {
      res.status(403).json({ error: 'Tài khoản chưa có chứng thư PFX hợp lệ kèm private key.' });
      return;
    }

    next();
  });
}
