// Usage: npm run make-admin -- someone@example.com
// The account must already exist (register it in the game first).
import { loadConfig } from '../config.js';
import { openDatabase } from '../db/database.js';

const email = process.argv[2]?.trim();
if (!email) {
  console.error('Usage: npm run make-admin -- <email of a registered player>');
  process.exit(1);
}
const db = openDatabase(loadConfig().databaseFile);
const { changes } = db.prepare(`UPDATE users SET role = 'admin' WHERE email = ?`).run(email);
db.close();
if (changes === 0) {
  console.error('No player is registered with that email.');
  process.exit(1);
}
console.log('Done. That player is now an admin.');
