import { ApiError } from '../errors.js';

export const SESSION_COOKIE = 'campus_session';

export function cookieOptions(req, maxAge) {
  return {
    httpOnly: true, // JavaScript (and so any XSS) cannot read it
    sameSite: 'strict', // never sent from other websites
    secure: req.secure, // HTTPS-only when the game is hosted on HTTPS
    path: '/',
    maxAge,
  };
}

export function readSessionToken(req) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (part.slice(0, eq).trim() === SESSION_COOKIE) return part.slice(eq + 1).trim();
  }
  return null;
}

/** Sets req.user when the request has a valid session. Guests get req.user = null. */
export function loadUser(auth) {
  return async (req, _res, next) => {
    const token = readSessionToken(req);
    req.user = token ? await auth.findUserBySession(token) : null;
    next();
  };
}

export function requireLogin(req, _res, next) {
  if (!req.user) throw new ApiError(401, 'Please log in first.');
  next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) throw new ApiError(401, 'Please log in first.');
  if (req.user.role !== 'admin') throw new ApiError(403, 'Only admins can do this.');
  next();
}
