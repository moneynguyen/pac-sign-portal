import crypto from 'node:crypto';
import { db, logAudit } from '../db.js';
import type { UserEntity } from '../types.js';
import { getNotificationPolicy } from './notificationPolicy.js';
import { getEmailTemplates, renderTemplate } from './emailTemplates.js';
import { sendEmail, type SmtpSender } from './smtpTransport.js';

const DAY_MS = 24 * 60 * 60 * 1000;
interface RequestRow { lastSentAt: number | null; leaseUntil: number; leaseToken: string | null; retryAfter: number }
export interface SigningAccessRequestStatus {
  active: boolean; canRequest: boolean; pending: boolean;
  lastSentAt: string | null; nextAllowedAt: string | null;
}
function getUser(id: string): UserEntity {
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(id) as UserEntity | undefined;
  if (!user || user.isLocked || !user.directoryEnabled || user.mustChangePassword) throw new Error('Tài khoản không đủ điều kiện gửi yêu cầu.');
  return user;
}
export function getSigningAccessRequestStatus(id: string, now = Date.now()): SigningAccessRequestStatus {
  const user = getUser(id);
  const active = Boolean(user.signingEnabled && JSON.parse(user.roles).includes('Signer'));
  const row = db.prepare('SELECT * FROM signing_access_requests WHERE userId=?').get(id) as RequestRow | undefined;
  const next = Math.max(row?.lastSentAt != null ? row.lastSentAt + DAY_MS : 0, row?.leaseUntil || 0, row?.retryAfter || 0);
  return {active, canRequest: !active && now >= next, pending: Boolean(row && row.leaseUntil > now), lastSentAt: row?.lastSentAt != null ? new Date(row.lastSentAt).toISOString() : null, nextAllowedAt: !active && next > now ? new Date(next).toISOString() : null};
}

export async function requestSigningAccess(id: string, sender?: SmtpSender, clock: () => number = Date.now) {
  const token = crypto.randomUUID();
  // Short lease prevents two tabs/processes sending concurrently, without holding a DB transaction across SMTP.
  const claim = db.transaction(() => {
    const status = getSigningAccessRequestStatus(id, clock());
    if (!status.canRequest) return {status, user: null};
    const user = getUser(id);
    db.prepare('INSERT OR IGNORE INTO signing_access_requests (userId) VALUES (?)').run(id);
    db.prepare('UPDATE signing_access_requests SET leaseUntil=?,leaseToken=? WHERE userId=?').run(clock()+120_000,token,id);
    return {status, user};
  })();
  if (!claim.user) return {httpStatus: claim.status.active ? 409 : 429, sent: false, message: claim.status.active ? 'Tài khoản đã được bật quyền ký.' : 'Yêu cầu đã gửi hoặc đang xử lý. Vui lòng chờ đến thời điểm được gửi lại.', ...claim.status};
  const user = claim.user;
  let sent = false;
  let message = 'Không thể gửi email. Vui lòng thử lại hoặc liên hệ Admin.';
  try {
    const recipients = getNotificationPolicy().recipients;
    if (!recipients.length) throw new Error('Hệ thống chưa cấu hình Email nhận thông báo. Vui lòng liên hệ Admin.');
    const template = getEmailTemplates().find(item => item.templateId === 'signingAccessRequest');
    if (!template) throw new Error('Chưa có mẫu email yêu cầu cấp quyền ký.');
    const rendered = renderTemplate({subject:template.subject,text:template.textBody,html:template.htmlBody,format:template.format}, {
      signerName: user.displayName, username: user.username, userEmail: user.email || 'Chưa có', department: user.department || 'Chưa có', requestedAt: new Date(clock()).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),
      recipientName:'Quản trị viên',fileName:'Quyền ký',signedAt:new Date(clock()).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),
    });
    const result = await sendEmail({to:recipients,subject:rendered.subject,text:rendered.text,html:rendered.html}, sender, {timeoutMs:30_000});
    sent = result.ok;
    message = sent ? 'Đã gửi yêu cầu đến Admin.' : result.message;
  } catch (error) {
    message = error instanceof Error && /^(Hệ thống chưa cấu hình|Chưa có mẫu email)/.test(error.message) ? error.message : message;
  }
  // Failed SMTP attempts only wait one minute to avoid abuse; never start a 24-hour success cooldown.
  const completion = db.prepare('UPDATE signing_access_requests SET lastSentAt=CASE WHEN ? THEN ? ELSE lastSentAt END, leaseUntil=0,leaseToken=NULL,retryAfter=? WHERE userId=? AND leaseToken=?').run(sent ? 1 : 0,clock(),sent ? 0 : clock()+60_000,id,token);
  if (completion.changes !== 1) {
    logAudit(user.username, 'SIGNING_ACCESS_REQUEST_LEASE_LOST', user.username, 'Không thể xác nhận trạng thái yêu cầu do khóa xử lý đã thay đổi.');
    return {httpStatus:409,sent:false,message:'Trạng thái gửi yêu cầu đã thay đổi. Vui lòng kiểm tra với Admin trước khi gửi lại.',...getSigningAccessRequestStatus(id,clock())};
  }
  logAudit(user.username, sent ? 'SIGNING_ACCESS_REQUEST_SENT' : 'SIGNING_ACCESS_REQUEST_FAILED', user.username, sent ? 'Gửi email xin cấp quyền ký đến danh sách Email nhận thông báo.' : 'Không gửi được email xin cấp quyền ký. Không áp dụng thời gian chờ 24 giờ.');
  return {httpStatus: sent ? 200 : 503, sent, message, ...getSigningAccessRequestStatus(id,clock())};
}
