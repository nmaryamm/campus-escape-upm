// Usage: npm run show-db
// Prints the stored accounts and the latest runs. It only reads, so it is safe while the game is running.
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../config.js';

const file = loadConfig().databaseFile;
if (!fs.existsSync(file)) {
  console.error('There is no database yet. Start the game once to create it.');
  process.exit(1);
}
const db = new DatabaseSync(file, { readOnly: true });

function show(title, query) {
  const rows = db.prepare(query).all();
  console.log(`\n${title}`);
  if (rows.length) console.table(rows.map((row) => ({ ...row })));
  else console.log('(empty)');
}

// Emails are left out because this is meant to be shown on a big screen.
show('users (passwords are stored only as bcrypt hashes)', `
  SELECT id, username, role, substr(password_hash, 1, 20) || '...' AS password_hash FROM users ORDER BY id`);
show('runs (latest 5)', `
  SELECT r.id, u.username, r.status, r.ending_id, r.escape_minutes
  FROM runs r JOIN users u ON u.id = r.user_id ORDER BY r.id DESC LIMIT 5`);
show('story_choices (latest 5 runs)', `
  SELECT * FROM story_choices WHERE run_id IN (SELECT id FROM runs ORDER BY id DESC LIMIT 5)
  ORDER BY run_id DESC, scene_id`);
show('puzzle_attempts (latest 5)', `
  SELECT id, run_id, puzzle_id, is_correct FROM puzzle_attempts ORDER BY id DESC LIMIT 5`);
db.close();
