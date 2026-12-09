# End-to-end tests

Playwright specs live in this directory (`testDir` in `playwright.config.ts`) and are run with:

```bash
npm run test:e2e
```

The runner starts the Vite dev server on `http://localhost:5199` automatically and reuses an
already running server, so `npm run dev -- --port 5199 --strictPort` may stay open in another
terminal.

**The port is 5199, not the default 5173, on purpose.** `npm run dev` in any other project on this
machine takes 5173, and `reuseExistingServer: true` would reuse that server without saying
anything: the tests would navigate to a different application and fail on their first click, as if
the code were broken. That already happened once with another local project. `--strictPort` adds
the other half of the guard: if 5199 is busy, Vite fails instead of moving to 5200 and leaving the
suite waiting on a URL where nothing is served.

Chromium is the only browser configured. Install the binary once with
`npx playwright install chromium`.
