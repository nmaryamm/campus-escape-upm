import { Router } from 'express';
import { limiter } from '../middleware/security.js';
import { SESSION_COOKIE, cookieOptions, readSessionToken } from '../middleware/session.js';
import { schemas, validate } from '../validation.js';

export function authRoutes(auth, config) {
  const router = Router();

  const loginLimit = limiter({
    minutes: 15,
    limit: config.limits.failedLogins,
    skipSuccessfulRequests: true,
    message: 'Too many failed logins. Please try again in 15 minutes.',
  });
  const registerLimit = limiter({
    minutes: 60,
    limit: config.limits.registrations,
    message: 'Too many new accounts from this device. Please try again later.',
  });

  // A new random token is issued at every login, which prevents session fixation.
  async function signIn(req, res, user) {
    const oldToken = readSessionToken(req);
    if (oldToken) await auth.endSession(oldToken);
    const token = await auth.startSession(user.id);
    res.cookie(SESSION_COOKIE, token, cookieOptions(req, config.sessionMaxMs));
  }

  router.post('/register', registerLimit, async (req, res) => {
    const user = await auth.register(validate(schemas.register, req.body));
    await signIn(req, res, user);
    res.status(201).json({ user });
  });

  router.post('/login', loginLimit, async (req, res) => {
    const user = await auth.login(validate(schemas.login, req.body));
    await signIn(req, res, user);
    res.json({ user });
  });

  router.post('/logout', async (req, res) => {
    const token = readSessionToken(req);
    if (token) await auth.endSession(token);
    res.clearCookie(SESSION_COOKIE, cookieOptions(req));
    res.status(204).end();
  });

  router.get('/me', (req, res) => res.json({ user: req.user }));

  return router;
}
