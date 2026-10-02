import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import { db, getCurrentCertificateForUser, logAudit } from '../db.js';
import { requireAuth, requireSigner, type AuthenticatedRequest } from '../middleware/auth.js';
import { runSigningWorker, SigningWorkerError, type SignatureTemplate } from '../services/signingWorkerClient.js';
import { placementToPdfRect } from '../services/pdfPlacement.js';
import { dispatchNotification } from '../services/notificationService.js';
import { deliverSignedPdf } from '../services/signedDocumentDelivery.js';
import { decryptSecret } from '../services/secretStore.js';
import type { UserEntity, SigningLogEntity } from '../types.js';

export const signerRouter = Router();
const upload = multer({ limits: { fileSize: 20 * 1024 * 1024 } });
const configuredDownloadTtl = Number(process.env.DOWNLOAD_TTL_MS);
const DOWNLOAD_TTL_MS = Number.isFinite(configuredDownloadTtl) && configuredDownloadTtl > 0
  ? configuredDownloadTtl
  : 15 * 60 * 1000;

// Temporary signed file downloads cache map
interface TempDownloadItem {
  pdfBuffer: Buffer;
  fileName: string;
  userId: string;
  signerDisplayName: string;
  signedAt: string;
  expiresAt: number;
}
const tempDownloadCache = new Map<string, TempDownloadItem>();

signerRouter.get('/certificate', requireAuth, (req: AuthenticatedRequest, res) => {
  const cert = getCurrentCertificateForUser(req.user!.userId);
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

// Cleanup expired downloads every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [token, item] of tempDownloadCache.entries()) {
    if (now > item.expiresAt) {
      tempDownloadCache.delete(token);
    }
  }
}, 5 * 60 * 1000);

// Sign PDF API
signerRouter.post('/sign-pdf', requireSigner, upload.single('pdfFile'), async (req: AuthenticatedRequest, res) => {
  if (!req.file || !req.body.placement) {
    res.status(400).json({ error: 'Vui lòng cung cấp tệp PDF và thông tin vị trí ký 4:3.' });
    return;
  }
  if (req.file.mimetype !== 'application/pdf' || !req.file.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    res.status(400).json({ error: 'Tệp tải lên không phải là PDF hợp lệ.' });
    return;
  }

  let placement: any;
  try {
    placement = typeof req.body.placement === 'string' ? JSON.parse(req.body.placement) : req.body.placement;
  } catch {
    res.status(400).json({ error: 'Thông tin vị trí ký placement không hợp lệ.' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as UserEntity | undefined;
  if (!user || user.isLocked || !user.signingEnabled) {
    res.status(403).json({ error: 'Tài khoản của bạn đã bị khóa hoặc chưa được cấp quyền ký số.' });
    return;
  }

  const cert = getCurrentCertificateForUser(user.id);
  if (!cert || !cert.pfxFilePath || !cert.encryptedPfxPassword || !['valid', 'expiring'].includes(cert.status)) {
    res.status(403).json({ error: 'Tài khoản chưa có chứng thư PFX hợp lệ để ký.' });
    return;
  }

  try {
    if (!placement || typeof placement !== 'object') throw new Error('Vị trí ký không hợp lệ.');
    const template = req.body.template;
    if (!['O1', 'O2', 'O3'].includes(template)) throw new Error('Vui lòng chọn mẫu chữ ký O1, O2 hoặc O3.');
    if (!user.avatarUrl || !user.hasCroppedAvatar) throw new Error('Tài khoản chưa có ảnh chữ ký hợp lệ.');
    const imageMatch = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(user.avatarUrl);
    if (!imageMatch) throw new Error('Ảnh chữ ký của tài khoản không hợp lệ.');
    const rect = await placementToPdfRect(req.file.buffer, placement);
    const signingTime = new Date().toISOString();
    const pfxBuffer = Buffer.from(decryptSecret(cert.pfxFilePath), 'base64');
    const pfxPassword = Buffer.from(decryptSecret(cert.encryptedPfxPassword), 'utf8');
    const { signedPdfBytes } = await runSigningWorker({
      pdfBytes: req.file.buffer,
      pfxBytes: pfxBuffer,
      pfxPassword,
      fieldName: `Signature_${crypto.randomUUID().replace(/-/g, '')}`,
      pageIndex: placement.pageIndex,
      rect,
      appearance: {
        template: template as SignatureTemplate,
        imageBase64: imageMatch[1],
        displayName: user.displayName,
        signingTime,
      },
    });
    const serialNumber = cert.serial;

    // Create short-lived in-memory download token; signed PDF is not persisted.
    const token = crypto.randomUUID();
    const expiresAt = Date.now() + DOWNLOAD_TTL_MS;

    tempDownloadCache.set(token, {
      pdfBuffer: signedPdfBytes,
      fileName: req.file.originalname,
      userId: user.id,
      signerDisplayName: user.displayName,
      signedAt: signingTime,
      expiresAt,
    });

    const logId = `log-${Date.now()}`;
    db.prepare(`
      INSERT INTO signing_logs (id, fileName, signerId, signerUsername, signerDisplayName, serialNumber, signedAtUtc, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'SUCCESS')
    `).run(logId, req.file.originalname, user.id, user.username, user.displayName, serialNumber, signingTime);

    logAudit(user.username, 'SIGN_PDF', user.username, `Ký tài liệu PDF thành công: ${req.file.originalname} (PAdES incremental)`);
    const signedAtLocal = new Date(signingTime).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    void dispatchNotification('signSuccess', {
      signerName: user.displayName,
      fileName: req.file.originalname,
      signedAt: signedAtLocal,
      recipientName: 'Quản trị viên',
    }, { signedPdf: signedPdfBytes, fileName: req.file.originalname, actor: user.username }).catch(() => undefined);
    res.json({
      downloadToken: token,
      fileName: req.file.originalname,
      isRealCryptoSigned: true,
      expiresInSeconds: Math.ceil(DOWNLOAD_TTL_MS / 1000),
    });
  } catch (err: any) {
    if (err instanceof SigningWorkerError) {
      const messages: Record<string, string> = {
        INVALID_PDF: 'PDF không hợp lệ hoặc không được hỗ trợ.',
        INVALID_PFX: 'Không thể sử dụng chứng thư PFX đã cấu hình.',
        INVALID_SIGNATURE: 'Tài liệu có chữ ký cũ bị lỗi hoặc đã bị thay đổi.',
        MODIFICATION_FORBIDDEN: 'Chữ ký hiện có không cho phép thêm chữ ký mới.',
        UNSUPPORTED_PDF: 'PDF được mã hóa hoặc vượt giới hạn hỗ trợ.',
        SIGNING_FAILED: 'Không thể ký hoặc xác minh PDF.',
        WORKER_UNAVAILABLE: 'Dịch vụ ký số chưa sẵn sàng.',
        WORKER_TIMEOUT: 'Dịch vụ ký số quá thời gian xử lý.',
      };
      res.status(400).json({ error: messages[err.code] || 'Không thể ký tệp PDF.' });
      return;
    }
    res.status(400).json({ error: err.message || 'Không thể ký số tệp PDF.' });
  }
});

signerRouter.post('/deliver/:token', requireAuth, async (req: AuthenticatedRequest, res) => {
  const item = tempDownloadCache.get(req.params.token);
  if (!item || Date.now() > item.expiresAt) {
    if (item) tempDownloadCache.delete(req.params.token);
    res.status(410).json({ error: 'Liên kết tải xuống đã hết hạn hoặc không tồn tại.' });
    return;
  }
  const isAdmin = req.user?.roles.includes('Admin');
  if (!req.user || (item.userId !== req.user.userId && !isAdmin)) {
    res.status(403).json({ error: 'Bạn không có quyền gửi tài liệu này.' });
    return;
  }
  const recipients = req.body?.recipients;
  if (!Array.isArray(recipients) || recipients.some((address: unknown) => typeof address !== 'string')) {
    res.status(400).json({ error: 'Danh sách email người nhận không hợp lệ.' });
    return;
  }

  const result = await deliverSignedPdf({
    pdfBytes: item.pdfBuffer,
    fileName: item.fileName,
    signerName: item.signerDisplayName,
    signedAt: new Date(item.signedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    actor: req.user!.username,
    recipients,
  });
  if (result.failedCount > 0) {
    void dispatchNotification('emailFailure', {
      signerName: item.signerDisplayName,
      fileName: item.fileName,
      signedAt: new Date(item.signedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      recipientName: 'Quản trị viên',
    }, { actor: req.user!.username, fileName: item.fileName }).catch(() => undefined);
  }
  const status = result.sentCount > 0 ? 200 : result.safeCode === 'SMTP_SEND_FAILED' ? 502 : 400;
  res.status(status).json(result);
});

// Authenticated Temporary Download API
signerRouter.get('/download/:token', requireAuth, (req: AuthenticatedRequest, res) => {
  const { token } = req.params;
  const item = tempDownloadCache.get(token);

  if (!item) {
    res.status(404).json({ error: 'Liên kết tải xuống đã hết hạn (tối đa 15 phút) hoặc không tồn tại.' });
    return;
  }

  if (Date.now() > item.expiresAt) {
    tempDownloadCache.delete(token);
    res.status(410).json({ error: 'Liên kết tải xuống đã hết hạn.' });
    return;
  }

  const isAdmin = req.user?.roles.includes('Admin');
  if (!req.user || (item.userId !== req.user.userId && !isAdmin)) {
    res.status(403).json({ error: 'Bạn không có quyền tải tài liệu này.' });
    return;
  }

  const encodedFileName = encodeURIComponent(`Signed_${item.fileName}`);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Disposition', `attachment; filename="${encodedFileName}"; filename*=UTF-8''${encodedFileName}`);
  res.send(item.pdfBuffer);
});

// Get Signing Logs API
signerRouter.get('/signing-logs', requireAuth, (req: AuthenticatedRequest, res) => {
  const isSignerOnly = !req.user?.roles.includes('Admin');
  let logs: SigningLogEntity[];

  if (isSignerOnly && req.user) {
    logs = db.prepare('SELECT * FROM signing_logs WHERE signerId = ? ORDER BY signedAtUtc DESC').all(req.user.userId) as SigningLogEntity[];
  } else {
    logs = db.prepare('SELECT * FROM signing_logs ORDER BY signedAtUtc DESC LIMIT 200').all() as SigningLogEntity[];
  }

  const formatted = logs.map((l) => ({
    id: l.id,
    fileName: l.fileName,
    signerId: l.signerId,
    signerUsername: l.signerUsername,
    signerDisplayName: l.signerDisplayName,
    serialNumber: l.serialNumber,
    signedAt: new Date(l.signedAtUtc).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    status: l.status,
  }));

  res.json(formatted);
});
