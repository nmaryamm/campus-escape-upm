import { Router } from 'express';
import { requireAdmin } from '../middleware/session.js';
import { schemas, validate } from '../validation.js';

/** Admin API. requireAdmin runs first, so players get 403 and guests get 401. */
export function adminRoutes(admin) {
  const router = Router();
  router.use(requireAdmin);

  // Accounts: full CRUD
  router.post('/users', async (req, res) => {
    const user = await admin.createUser(validate(schemas.createUser, req.body));
    res.status(201).json({ user });
  });
  router.get('/users', async (_req, res) => res.json({ users: await admin.listUsers() }));
  router.patch('/users/:id', async (req, res) => {
    const { id } = validate(schemas.id, req.params);
    await admin.updateUser(req.user.id, id, validate(schemas.updateUser, req.body));
    res.status(204).end();
  });
  router.delete('/users/:id', async (req, res) => {
    await admin.deleteUser(req.user.id, validate(schemas.id, req.params).id);
    res.status(204).end();
  });

  // Leaderboard scores
  router.delete('/runs/:id', async (req, res) => {
    await admin.deleteRun(validate(schemas.id, req.params).id);
    res.status(204).end();
  });

  return router;
}
