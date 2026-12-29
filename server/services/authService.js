import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq, lt, or } from 'drizzle-orm';
import { sessions, users } from '../db/schema.js';
import { ApiError } from '../errors.js';

// All queries go through Drizzle ORM, which always sends values separately from the SQL
// (parameters), so text typed by a user can never change a query (no SQL injection).

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

const toPublicUser = (row) => ({
  id: row.id,
  username: row.username,
  email: row.email,
  role: row.role,
});

export function createAuthService(db, config) {
  // Compared against when the email is unknown, so both cases take equally long
  // and response time does not reveal which emails are registered.
  const dummyHash = bcrypt.hashSync('no-such-user', config.bcryptRounds);

  return {
    async register({ username, email, password }) {
      const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
      const taken = db
        .select({ email: users.email })
        .from(users)
        .where(or(eq(users.username, username), eq(users.email, email)))
        .get();
      if (taken) {
        const sameEmail = taken.email.toLowerCase() === email;
        throw new ApiError(409, sameEmail ? 'This email is already registered.' : 'This username is already taken.');
      }
      const user = db.insert(users).values({ username, email, passwordHash, createdAt: Date.now() }).returning().get();
      return toPublicUser(user);
    },

    async login({ email, password }) {
      const row = db.select().from(users).where(eq(users.email, email)).get();
      const passwordOk = await bcrypt.compare(password, row?.passwordHash ?? dummyHash);
      if (!row || !passwordOk) throw new ApiError(401, 'Wrong email or password.');
      if (!row.isActive) throw new ApiError(403, 'This account has been disabled.');
      return toPublicUser(row);
    },

    startSession(userId) {
      const now = Date.now();
      db.delete(sessions)
        .where(or(lt(sessions.lastSeenAt, now - config.sessionIdleMs), lt(sessions.createdAt, now - config.sessionMaxMs)))
        .run();
      const token = randomBytes(32).toString('base64url');
      db.insert(sessions).values({ tokenHash: hashToken(token), userId, createdAt: now, lastSeenAt: now }).run();
      return token;
    },

    findUserBySession(token) {
      const tokenHash = hashToken(token);
      const row = db
        .select({ user: users, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(eq(sessions.tokenHash, tokenHash))
        .get();
      if (!row) return null;
      const now = Date.now();
      const expired = now - row.lastSeenAt > config.sessionIdleMs || now - row.createdAt > config.sessionMaxMs;
      if (expired || !row.user.isActive) {
        db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).run();
        return null;
      }
      db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.tokenHash, tokenHash)).run();
      return toPublicUser(row.user);
    },

    endSession(token) {
      db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token))).run();
    },
  };
}
