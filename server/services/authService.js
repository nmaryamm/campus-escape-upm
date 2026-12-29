import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq, lt, or } from 'drizzle-orm';
import { isUniqueViolation } from '../db/database.js';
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

/** 409 with a message that says which of the two is taken. */
export function takenError(takenEmail, email) {
  const sameEmail = takenEmail.toLowerCase() === email.toLowerCase();
  return new ApiError(409, sameEmail ? 'This email is already registered.' : 'This username is already taken.');
}

export function createAuthService(db, config) {
  // Compared against when the email is unknown, so both cases take equally long
  // and response time does not reveal which emails are registered.
  const dummyHash = bcrypt.hashSync('no-such-user', config.bcryptRounds);

  /** Finds an account that already uses this username or email (both ignore capitals: citext). */
  const findTaken = async (username, email) =>
    (await db.select({ email: users.email }).from(users).where(or(eq(users.username, username), eq(users.email, email))).limit(1))[0];

  return {
    async register({ username, email, password }) {
      const taken = await findTaken(username, email);
      if (taken) throw takenError(taken.email, email);
      const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
      try {
        const [user] = await db.insert(users).values({ username, email, passwordHash, createdAt: Date.now() }).returning();
        return toPublicUser(user);
      } catch (err) {
        // Someone took the name while the password was being hashed: the UNIQUE rule stopped it.
        if (!isUniqueViolation(err)) throw err;
        const nowTaken = await findTaken(username, email);
        throw takenError(nowTaken?.email ?? '', email);
      }
    },

    async login({ email, password }) {
      const [row] = await db.select().from(users).where(eq(users.email, email));
      const passwordOk = await bcrypt.compare(password, row?.passwordHash ?? dummyHash);
      if (!row || !passwordOk) throw new ApiError(401, 'Wrong email or password.');
      if (!row.isActive) throw new ApiError(403, 'This account has been disabled.');
      return toPublicUser(row);
    },

    async startSession(userId) {
      const now = Date.now();
      await db
        .delete(sessions)
        .where(or(lt(sessions.lastSeenAt, now - config.sessionIdleMs), lt(sessions.createdAt, now - config.sessionMaxMs)));
      const token = randomBytes(32).toString('base64url');
      await db.insert(sessions).values({ tokenHash: hashToken(token), userId, createdAt: now, lastSeenAt: now });
      return token;
    },

    async findUserBySession(token) {
      const tokenHash = hashToken(token);
      const [row] = await db
        .select({ user: users, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(eq(sessions.tokenHash, tokenHash));
      if (!row) return null;
      const now = Date.now();
      const expired = now - row.lastSeenAt > config.sessionIdleMs || now - row.createdAt > config.sessionMaxMs;
      if (expired || !row.user.isActive) {
        await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
        return null;
      }
      await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.tokenHash, tokenHash));
      return toPublicUser(row.user);
    },

    async endSession(token) {
      await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
    },
  };
}
