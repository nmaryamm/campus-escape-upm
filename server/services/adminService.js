import bcrypt from 'bcryptjs';
import { and, count, eq, ne, or } from 'drizzle-orm';
import { isUniqueViolation, transaction } from '../db/database.js';
import { runs, sessions, users } from '../db/schema.js';
import { ApiError } from '../errors.js';
import { takenError } from './authService.js';

/**
 * Everything the admin panel can do. Accounts get full CRUD through Drizzle ORM:
 *   Create - createUser   Read - listUsers   Update - updateUser   Delete - deleteUser
 */
export function createAdminService(db, config) {
  /** Stops two accounts from sharing a username or an email (the columns ignore capitals). */
  async function checkNotTaken(q, username, email, ignoreId = 0) {
    const [taken] = await q
      .select({ email: users.email })
      .from(users)
      .where(and(or(eq(users.username, username), eq(users.email, email)), ne(users.id, ignoreId)))
      .limit(1);
    if (taken) throw takenError(taken.email, email);
  }

  /** Turns PostgreSQL's UNIQUE refusal (two requests at the same moment) into the usual 409. */
  async function explainUniqueViolation(err, username, email, ignoreId) {
    if (!isUniqueViolation(err)) throw err;
    await checkNotTaken(db, username, email, ignoreId);
    throw new ApiError(409, 'This username or email is already taken.');
  }

  const publicColumns = { id: users.id, username: users.username, email: users.email, role: users.role };

  return {
    // ---------- Create ----------
    /** Makes a new account. The password is stored only as a bcrypt hash, like at registration. */
    async createUser({ username, email, password, role }) {
      await checkNotTaken(db, username, email); // checked first, so a duplicate fails fast
      const passwordHash = await bcrypt.hash(password, config.bcryptRounds); // slow on purpose
      try {
        const [user] = await db
          .insert(users)
          .values({ username, email, passwordHash, role, createdAt: Date.now() })
          .returning(publicColumns);
        return user;
      } catch (err) {
        return explainUniqueViolation(err, username, email); // someone took the name while hashing
      }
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
        .orderBy(users.id),

    // ---------- Update ----------
    /** Changes any of username, email, role and isActive. Fields that are not sent stay the same. */
    async updateUser(adminId, userId, changes) {
      // An admin cannot demote or disable themselves, so at least one admin always remains.
      const changesOwnAccess = changes.role !== undefined || changes.isActive !== undefined;
      if (adminId === userId && changesOwnAccess) {
        throw new ApiError(400, 'You cannot change your own role or status.');
      }
      try {
        await transaction(db, async (tx) => {
          const [user] = await tx.select().from(users).where(eq(users.id, userId));
          if (!user) throw new ApiError(404, 'User not found.');
          await checkNotTaken(tx, changes.username ?? user.username, changes.email ?? user.email, userId);
          await tx.update(users).set(changes).where(eq(users.id, userId)); // only the fields that were sent
          // A disabled player is logged out at once.
          if (changes.isActive === false) await tx.delete(sessions).where(eq(sessions.userId, userId));
        });
      } catch (err) {
        if (err instanceof ApiError) throw err;
        await explainUniqueViolation(err, changes.username ?? '', changes.email ?? '', userId);
      }
    },

    // ---------- Delete ----------
    /**
     * Deletes an account. ON DELETE CASCADE (see schema.js) also removes the user's sessions,
     * runs (with their saved game, puzzle attempts, items and choices) and achievements.
     */
    async deleteUser(adminId, userId) {
      if (adminId === userId) throw new ApiError(400, 'You cannot delete your own account.');
      const deleted = await db.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
      if (deleted.length === 0) throw new ApiError(404, 'User not found.');
    },

    /** Removes one finished run, which takes its score off the leaderboard. */
    async deleteRun(runId) {
      const deleted = await db
        .delete(runs)
        .where(and(eq(runs.id, runId), eq(runs.status, 'finished')))
        .returning({ id: runs.id });
      if (deleted.length === 0) throw new ApiError(404, 'Score not found.');
    },
  };
}
