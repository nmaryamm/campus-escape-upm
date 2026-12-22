import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { ApiError } from '../errors.js';

/** Security headers. The Content-Security-Policy stops injected scripts from running. */
export function securityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // The HUD sets bar widths and wire colours with inline style attributes.
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        // Off because the game runs on plain http://localhost during demos.
        upgradeInsecureRequests: null,
      },
    },
  });
}

/**
 * CSRF protection. Another website cannot add this header to a request without
 * the browser asking our server first, and our server never allows it.
 * (The session cookie is also SameSite=Strict.)
 */
export function requireGameClient(req, _res, next) {
  const changesData = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (changesData && req.get('X-Requested-With') !== 'campus-escape') {
    throw new ApiError(403, 'Request blocked.');
  }
  next();
}

export function limiter({ minutes, limit, message, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs: minutes * 60_000,
    limit,
    skipSuccessfulRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: message }),
  });
}
