import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createApp } from './app.js';
import { PROJECT_ROOT, loadConfig } from './config.js';
import { closeDatabase, openDatabase } from './db/database.js';

const isDev = process.argv.includes('--dev');
const config = loadConfig();
const db = await openDatabase(config.databaseUrl ? { url: config.databaseUrl } : { dir: config.databaseDir });
const app = createApp({ db, config });
const server = http.createServer(app);

if (isDev) {
  // Vite runs inside this server, so the game and the API share one address.
  const { createServer } = await import('vite');
  const vite = await createServer({ root: PROJECT_ROOT, server: { middlewareMode: true, hmr: { server } } });
  app.use(vite.middlewares);
} else {
  const dist = path.join(PROJECT_ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    console.error('The game has not been built yet. Run "npm run build" first, or use "npm run dev".');
    process.exit(1);
  }
  app.use(express.static(dist));
}

server.on('error', (err) => {
  console.error(
    err.code === 'EADDRINUSE'
      ? `Port ${config.port} is already in use. Close the other program or set PORT in .env.`
      : err
  );
  process.exit(1);
});
server.listen(config.port, config.host, () => {
  const shownHost = ['0.0.0.0', '127.0.0.1'].includes(config.host) ? 'localhost' : config.host;
  console.log(`Campus Escape UPM: After Dark is running at http://${shownHost}:${config.port}`);
  console.log(config.databaseUrl ? 'Database: Supabase (DATABASE_URL)' : `Database: local PGlite folder ${config.databaseDir}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await closeDatabase(db);
    process.exit(0);
  });
}
