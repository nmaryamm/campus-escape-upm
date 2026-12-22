import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { ApiError } from '../errors.js';

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

const toPublicUser = (row) => ({
  id: row.id,
  username: row.username,
  email: row.email,
  role: row.role,
});

export function createAuthService(db, config) {
  const sql = {
    insertUser: db.prepare(
      'INSERT INTO users (username, email, password_hash, created_at) VALUES (?, ?, ?, ?) RETURNING *'
    ),
    findTaken: db.prepare('SELECT username, email FROM users WHERE username = ? OR email = ?'),
    findByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    insertSession: db.prepare(
      'INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at) VALUES (?, ?, ?, ?)'
    ),
    findSession: db.prepare(`
      SELECT u.*, s.created_at AS session_created_at, s.last_seen_at
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`),
    touchSession: db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    deleteExpired: db.prepare('DELETE FROM sessions WHERE last_seen_at < ? OR created_at < ?'),
  };

  // Compared against when the email is unknown, so both cases take equally long
  // and response time does not reveal which emails are registered.
  const dummyHash = bcrypt.hashSync('no-such-user', config.bcryptRounds);

  return {
    async register({ username, email, password }) {
      const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
      const taken = sql.findTaken.get(username, email);
      if (taken) {
        const sameEmail = taken.email.toLowerCase() === email;
        throw new ApiError(409, sameEmail ? 'This email is already registered.' : 'This username is already taken.');
      }
      return toPublicUser(sql.insertUser.get(username, email, passwordHash, Date.now()));
    },

    async login({ email, password }) {
      const row = sql.findByEmail.get(email);
      const passwordOk = await bcrypt.compare(password, row?.password_hash ?? dummyHash);
      if (!row || !passwordOk) throw new ApiError(401, 'Wrong email or password.');
      if (!row.is_active) throw new ApiError(403, 'This account has been disabled.');
      return toPublicUser(row);
    },

    startSession(userId) {
      const now = Date.now();
      sql.deleteExpired.run(now - config.sessionIdleMs, now - config.sessionMaxMs);
      const token = randomBytes(32).toString('base64url');
      sql.insertSession.run(hashToken(token), userId, now, now);
      return token;
    },

    findUserBySession(token) {
      const tokenHash = hashToken(token);
      const row = sql.findSession.get(tokenHash);
      if (!row) return null;
      const now = Date.now();
      const expired =
        now - row.last_seen_at > config.sessionIdleMs || now - row.session_created_at > config.sessionMaxMs;
      if (expired || !row.is_active) {
        sql.deleteSession.run(tokenHash);
        return null;
      }
      sql.touchSession.run(now, tokenHash);
      return toPublicUser(row);
    },

    endSession(token) {
      sql.deleteSession.run(hashToken(token));
    },
  };
}
