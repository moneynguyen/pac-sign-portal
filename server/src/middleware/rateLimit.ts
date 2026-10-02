import type { RequestHandler } from 'express';

interface RateLimitOptions {
  maxRequests: number;
  windowMs: number;
  message: string;
}

interface ClientWindow {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const clients = new Map<string, ClientWindow>();

  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    let client = clients.get(key);
    if (!client || now >= client.resetAt) {
      client = { count: 0, resetAt: now + options.windowMs };
      clients.set(key, client);
    }

    client.count += 1;
    if (client.count > options.maxRequests) {
      res.setHeader('Retry-After', Math.max(1, Math.ceil((client.resetAt - now) / 1000)));
      res.status(429).json({ error: options.message });
      return;
    }

    next();
  };
}
