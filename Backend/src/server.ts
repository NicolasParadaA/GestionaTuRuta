import { app } from './app.js';
import { resolveHost, resolvePort } from './config.js';
import { loadLocalEnv } from './loadEnv.js';

loadLocalEnv();

const port = resolvePort(process.env.PORT);
const host = resolveHost(process.env.HOST);

app.listen(port, host, () => {
  console.info(`[api] listening on http://${host}:${port}`);
});
