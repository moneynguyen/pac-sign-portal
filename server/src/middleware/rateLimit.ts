import type { RequestHandler } from 'express';

interface RateLimitOptions {
  maxRequests: number;
  windowMs: number;
  message: string;
  maxClients?: number;
  now?: () => number;
}

interface ClientWindow {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const clients = new Map<string, ClientWindow>();
  const capacity = options.maxClients ?? 10000;
  let nextCleanup = 0;

  return (req, res, next) => {
    const now = options.now?.() ?? Date.now();
    if (now >= nextCleanup || clients.size >= capacity) {
      for (const [ip, window] of clients) if (now >= window.resetAt) clients.delete(ip);
      nextCleanup = now + Math.min(options.windowMs, 60000);
    }
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    let client = clients.get(key);
    if (!client && clients.size >= capacity) {
      res.setHeader('Retry-After', Math.max(1, Math.ceil(options.windowMs / 1000)));
      res.status(429).json({ error: options.message });
      return;
    }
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
