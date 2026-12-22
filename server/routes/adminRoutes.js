import { Router } from 'express';
import { requireAdmin } from '../middleware/session.js';
import { schemas, validate } from '../validation.js';

export function adminRoutes(admin) {
  const router = Router();
  router.use(requireAdmin);

  router.get('/users', (_req, res) => res.json({ users: admin.listUsers() }));
  router.patch('/users/:id', (req, res) => {
    const { id } = validate(schemas.id, req.params);
    admin.updateUser(req.user.id, id, validate(schemas.updateUser, req.body));
    res.status(204).end();
  });
  router.delete('/runs/:id', (req, res) => {
    admin.deleteRun(validate(schemas.id, req.params).id);
    res.status(204).end();
  });

  return router;
}
