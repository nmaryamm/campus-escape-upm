import { ApiError } from '../errors.js';
import { transaction } from '../db/database.js';

export function createAdminService(db) {
  const sql = {
    listUsers: db.prepare(`
      SELECT u.id, u.username, u.email, u.role, u.is_active AS isActive, u.created_at AS createdAt,
             COUNT(r.id) AS finishedRuns
      FROM users u LEFT JOIN runs r ON r.user_id = u.id AND r.status = 'finished'
      GROUP BY u.id ORDER BY u.id`),
    findUser: db.prepare('SELECT id, role, is_active FROM users WHERE id = ?'),
    updateUser: db.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?'),
    endSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    deleteRun: db.prepare(`DELETE FROM runs WHERE id = ? AND status = 'finished'`),
  };

  return {
    listUsers: () => sql.listUsers.all().map((u) => ({ ...u, isActive: Boolean(u.isActive) })),

    updateUser(adminId, userId, changes) {
      // Also guarantees that at least one admin always remains.
      if (adminId === userId) throw new ApiError(400, 'You cannot change your own role or status.');
      transaction(db, () => {
        const user = sql.findUser.get(userId);
        if (!user) throw new ApiError(404, 'User not found.');
        const isActive = changes.isActive ?? Boolean(user.is_active);
        sql.updateUser.run(changes.role ?? user.role, isActive ? 1 : 0, userId);
        if (!isActive) sql.endSessions.run(userId);
      });
    },

    deleteRun(runId) {
      if (sql.deleteRun.run(runId).changes === 0) throw new ApiError(404, 'Score not found.');
    },
  };
}
