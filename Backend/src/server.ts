import { createApp } from './app.js';
import { resolveHost, resolvePort } from './config.js';
import { db } from './db.js';
import { loadLocalEnv } from './loadEnv.js';

loadLocalEnv();

const port = resolvePort(process.env.PORT);
const host = resolveHost(process.env.HOST);

createApp(db).listen(port, host, () => {
  console.info(`[api] listening on http://${host}:${port}`);
});
