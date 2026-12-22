import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function positiveNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number.`);
  return value;
}

export function loadConfig() {
  return {
    port: positiveNumber('PORT', 3000),
    host: process.env.HOST || '127.0.0.1',
    databaseFile: path.resolve(PROJECT_ROOT, process.env.DATABASE_FILE || 'server/data/campus.db'),
    sessionIdleMs: positiveNumber('SESSION_IDLE_MINUTES', 30) * 60_000,
    sessionMaxMs: positiveNumber('SESSION_MAX_HOURS', 8) * 3_600_000,
    bcryptRounds: 12,
    limits: { failedLogins: 10, registrations: 20, puzzleAttempts: 40, requests: 400 },
  };
}
