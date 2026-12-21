import { createApp } from './app.js';
import { resolveHost, resolvePort, resolveShutdownDrainMs } from './config.js';
import { client, db } from './db.js';
import { startHttpServer } from './httpServer.js';
import { loadLocalEnv } from './loadEnv.js';

loadLocalEnv();

const port = resolvePort(process.env.PORT);
const host = resolveHost(process.env.HOST);
const shutdownDrainMs = resolveShutdownDrainMs(process.env.SHUTDOWN_DRAIN_MS);

await startHttpServer({
  app: createApp(db),
  databaseClient: client,
  port,
  host,
  shutdownDrainMs,
});
