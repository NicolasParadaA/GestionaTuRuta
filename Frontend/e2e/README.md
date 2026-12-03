# End-to-end tests

Playwright specs live in this directory (`testDir` in `playwright.config.ts`) and are run with:

```bash
npm run test:e2e
```

The runner starts the Vite dev server on `http://localhost:5173` automatically and reuses an
already running server, so `npm run dev` may stay open in another terminal.

Chromium is the only browser configured. Install the binary once with
`npx playwright install chromium`.
