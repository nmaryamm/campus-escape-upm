import express from 'express';
import { ApiError } from './errors.js';
import { limiter, requireGameClient, securityHeaders } from './middleware/security.js';
import { loadUser } from './middleware/session.js';
import { adminRoutes } from './routes/adminRoutes.js';
import { authRoutes } from './routes/authRoutes.js';
import { gameRoutes } from './routes/gameRoutes.js';
import { createAdminService } from './services/adminService.js';
import { createAuthService } from './services/authService.js';
import { createGameService } from './services/gameService.js';

/** Builds the Express app. Tests call this with an in-memory database. */
export function createApp({ db, config }) {
  const auth = createAuthService(db, config);
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  app.use(securityHeaders());

  const api = express.Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(limiter({ minutes: 1, limit: config.limits.requests, message: 'Too many requests. Please slow down.' }));
  api.use(requireGameClient);
  api.use(express.json({ limit: '20kb' }));
  api.use(loadUser(auth));
  api.use('/auth', authRoutes(auth, config));
  api.use('/admin', adminRoutes(createAdminService(db, config)));
  api.use(gameRoutes(createGameService(db), config));
  api.use(() => {
    throw new ApiError(404, 'Not found.');
  });
  app.use('/api', api);

  app.use('/api', (err, _req, res, _next) => {
    if (err instanceof ApiError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request is not valid JSON.' });
    // Details go to the server log only, never to the browser.
    console.error(err);
    return res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return app;
}
