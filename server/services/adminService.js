import bcrypt from 'bcryptjs';
import { and, count, eq, ne, or } from 'drizzle-orm';
import { transaction } from '../db/database.js';
import { runs, sessions, users } from '../db/schema.js';
import { ApiError } from '../errors.js';

/**
 * Everything the admin panel can do. Accounts get full CRUD through Drizzle ORM:
 *   Create - createUser   Read - listUsers   Update - updateUser   Delete - deleteUser
 */
export function createAdminService(db, config) {
  /** Stops two accounts from sharing a username or an email (the columns ignore capitals). */
  function checkNotTaken(username, email, ignoreId = 0) {
    const taken = db
      .select({ email: users.email })
      .from(users)
      .where(and(or(eq(users.username, username), eq(users.email, email)), ne(users.id, ignoreId)))
      .get();
    if (!taken) return;
    const sameEmail = taken.email.toLowerCase() === email.toLowerCase();
    throw new ApiError(409, sameEmail ? 'This email is already registered.' : 'This username is already taken.');
  }

  const publicColumns = { id: users.id, username: users.username, email: users.email, role: users.role };

  return {
    // ---------- Create ----------
    /** Makes a new account. The password is stored only as a bcrypt hash, like at registration. */
    async createUser({ username, email, password, role }) {
      checkNotTaken(username, email); // checked first, so a duplicate fails fast
      const passwordHash = await bcrypt.hash(password, config.bcryptRounds); // slow on purpose
      checkNotTaken(username, email); // again, in case someone took the name while hashing
      return db
        .insert(users)
        .values({ username, email, passwordHash, role, createdAt: Date.now() })
        .returning(publicColumns)
        .get();
    },

    // ---------- Read ----------
    /**
     * All accounts with how many runs each has finished (LEFT JOIN + COUNT + GROUP BY).
     * The password hash is never selected, so it can never reach the browser.
     */
    listUsers: () =>
      db
        .select({ ...publicColumns, isActive: users.isActive, createdAt: users.createdAt, finishedRuns: count(runs.id) })
        .from(users)
        .leftJoin(runs, and(eq(runs.userId, users.id), eq(runs.status, 'finished')))
        .groupBy(users.id)
        .orderBy(users.id)
        .all(),

    // ---------- Update ----------
    /** Changes any of username, email, role and isActive. Fields that are not sent stay the same. */
    updateUser(adminId, userId, changes) {
      // An admin cannot demote or disable themselves, so at least one admin always remains.
      const changesOwnAccess = changes.role !== undefined || changes.isActive !== undefined;
      if (adminId === userId && changesOwnAccess) {
        throw new ApiError(400, 'You cannot change your own role or status.');
      }
      transaction(db, () => {
        const user = db.select().from(users).where(eq(users.id, userId)).get();
        if (!user) throw new ApiError(404, 'User not found.');
        checkNotTaken(changes.username ?? user.username, changes.email ?? user.email, userId);
        db.update(users).set(changes).where(eq(users.id, userId)).run(); // only the fields that were sent
        // A disabled player is logged out at once.
        if (changes.isActive === false) db.delete(sessions).where(eq(sessions.userId, userId)).run();
      });
    },

    // ---------- Delete ----------
    /**
     * Deletes an account. ON DELETE CASCADE (see schema.js) also removes the user's sessions,
     * runs (with their saved game, puzzle attempts, items and choices) and achievements.
     */
    deleteUser(adminId, userId) {
      if (adminId === userId) throw new ApiError(400, 'You cannot delete your own account.');
      if (db.delete(users).where(eq(users.id, userId)).run().changes === 0) throw new ApiError(404, 'User not found.');
    },

    /** Removes one finished run, which takes its score off the leaderboard. */
    deleteRun(runId) {
      const { changes } = db.delete(runs).where(and(eq(runs.id, runId), eq(runs.status, 'finished'))).run();
      if (changes === 0) throw new ApiError(404, 'Score not found.');
    },
  };
}
