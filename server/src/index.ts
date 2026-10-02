import express from 'express';
import cors from 'cors';
import { CORS_ORIGINS, IS_PRODUCTION } from './config.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { signerRouter } from './routes/signer.js';
import { safeRequestPath } from './middleware/safeLogging.js';
import { createRateLimiter } from './middleware/rateLimit.js';

const app = express();
// The web proxy supplies one sanitized client IP, after trusting only NPM.
if (IS_PRODUCTION) app.set('trust proxy', 1);
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Enable CORS & JSON payload parsing
app.use(cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin || CORS_ORIGINS.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error('Origin is not allowed by CORS policy.'));
  },
}));
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Request Logger
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${safeRequestPath(req.originalUrl)}`);
  next();
});

// Register Routers
app.use('/api/auth/login', createRateLimiter({
  maxRequests: 10,
  windowMs: 15 * 60 * 1000,
  message: 'Quá nhiều lần thử đăng nhập. Vui lòng thử lại sau.',
}));
app.use('/api/signer/sign-pdf', createRateLimiter({
  maxRequests: 30,
  windowMs: 60 * 60 * 1000,
  message: 'Đã vượt giới hạn số lượt ký trong khoảng thời gian này.',
}));
app.use('/api/admin/mail/test', createRateLimiter({
  maxRequests: 5,
  windowMs: 15 * 60 * 1000,
  message: 'Đã vượt số lượt kiểm tra SMTP. Vui lòng thử lại sau.',
}));
app.use('/api/auth/mfa/verify', createRateLimiter({
  maxRequests: 10,
  windowMs: 15 * 60 * 1000,
  message: 'Quá nhiều lần nhập mã xác thực. Vui lòng thử lại sau.',
}));
app.use('/api/auth/mfa/enroll/confirm', createRateLimiter({
  maxRequests: 10,
  windowMs: 5 * 60 * 1000,
  message: 'Quá nhiều lần xác nhận OTP. Vui lòng thử lại sau.',
}));
app.use('/api/admin/directory/test', createRateLimiter({
  maxRequests: 5,
  windowMs: 15 * 60 * 1000,
  message: 'Đã vượt số lần kiểm tra LDAP. Vui lòng thử lại sau.',
}));
app.use('/api/admin/directory/sync', createRateLimiter({
  maxRequests: 3,
  windowMs: 60 * 60 * 1000,
  message: 'Đã vượt số lượt đồng bộ LDAP trong giờ này.',
}));
app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/signer', signerRouter);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'PAC Sign Portal Backend', timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
  console.error('[SERVER ERROR]', { status, path: safeRequestPath(req.originalUrl) });
  res.status(status).json({ error: IS_PRODUCTION ? 'Không thể xử lý yêu cầu.' : (err.message || 'Lỗi hệ thống nội bộ.') });
});

app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`🚀 PAC SIGN PORTAL BACKEND IS RUNNING ON PORT ${PORT}`);
  console.log(`   Database: SQLite (server/data/portal_database.sqlite)`);
  console.log(`   Cryptographic PAdES Engine: Ready`);
  console.log(`=======================================================`);
});
