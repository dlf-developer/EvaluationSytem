/**
 * Lightweight zero-dependency sliding-window rate limiter middleware.
 */
function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 20,
  message = 'Too many requests, please try again later.',
  keyGenerator = null,
} = {}) {
  const hits = new Map();

  // Periodic cleanup of expired windows to prevent unbounded memory growth
  setInterval(() => {
    const now = Date.now();
    for (const [key, timestamps] of hits.entries()) {
      const valid = timestamps.filter((t) => now - t < windowMs);
      if (valid.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, valid);
      }
    }
  }, Math.min(windowMs, 5 * 60 * 1000)).unref();

  return (req, res, next) => {
    const now = Date.now();
    const clientIp =
      req.ip ||
      (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const key = keyGenerator ? keyGenerator(req, clientIp) : `${req.baseUrl}${req.path}:${clientIp}`;

    const recent = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    recent.push(now);
    hits.set(key, recent);

    if (recent.length > max) {
      const retryAfterSec = Math.ceil(windowMs / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMIT_EXCEEDED',
        message,
      });
    }

    return next();
  };
}

module.exports = { createRateLimiter };
