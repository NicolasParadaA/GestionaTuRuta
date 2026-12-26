import { createApp } from './app.js';
import { purgeExpiredTrash } from './features/fletes/index.js';
import { startHttpServer } from './httpServer.js';
import { resolveHost, resolvePort, resolveShutdownDrainMs } from './shared/config.js';
import { client, db } from './shared/db.js';
import { loadLocalEnv } from './shared/loadEnv.js';

loadLocalEnv();

const TRASH_PURGE_INTERVAL_MS = 60 * 60 * 1000;
const SAFE_ERROR_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const SAFE_ERROR_CODE_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

function safePurgeError(error: unknown): Record<string, string> {
  if (typeof error !== 'object' || error === null) return {};
  const record = error as Record<string, unknown>;
  const summary: Record<string, string> = {};
  if (typeof record['name'] === 'string' && SAFE_ERROR_NAME_PATTERN.test(record['name'])) {
    summary['name'] = record['name'];
  }
  if (typeof record['code'] === 'string' && SAFE_ERROR_CODE_PATTERN.test(record['code'])) {
    summary['code'] = record['code'];
  }
  return summary;
}

async function runTrashPurge(): Promise<void> {
  try {
    await purgeExpiredTrash(db);
  } catch (error) {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        event: 'trash_purge_failed',
        error: safePurgeError(error),
      }),
    );
  }
}

const port = resolvePort(process.env.PORT);
const host = resolveHost(process.env.HOST);
const shutdownDrainMs = resolveShutdownDrainMs(process.env.SHUTDOWN_DRAIN_MS);

const server = await startHttpServer({
  app: createApp(db),
  databaseClient: client,
  port,
  host,
  shutdownDrainMs,
});

if (server !== null) {
  void runTrashPurge();
  const purgeTimer = setInterval(() => {
    void runTrashPurge();
  }, TRASH_PURGE_INTERVAL_MS);
  purgeTimer.unref();
}
