import { loadConfig } from './config.js';
import { connectDatabase } from './db.js';
import { createApp } from './app.js';
import { runMigrations } from './scripts/migrate.js';
import { runSeed } from './scripts/seed.js';

async function bootstrap() {
  const config = loadConfig();
  await connectDatabase();
  await runMigrations();

  // Only auto-seed when running ephemeral in-memory dev mode so a fresh
  // in-memory run is immediately usable; real MongoDB Atlas uses `npm run seed`.
  if (config.useInMemoryDb && process.env.NODE_ENV !== 'production') {
    const summary = await runSeed();
    console.log('[server] Seeded ephemeral DB:', summary);
  }

  const app = createApp();
  app.listen(config.port, () => {
    console.log(
      `[server] CURRICULUM OS API listening on http://localhost:${config.port}`
    );
  });
}

bootstrap().catch((err) => {
  console.error('[server] Startup failed:', err);
  process.exit(1);
});
