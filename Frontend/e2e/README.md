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

**To test against a dev server you already have running**, point the suite at its port:

```bash
PLAYWRIGHT_PORT=5174 npm run test:e2e
```

That is useful when Vite picked another port by itself because 5173 was taken, or when you started
`npm run dev` by hand to look at the app. Vite keeps a **per-project** lock, so a dev server left
running also prevents the suite from starting its own: with a live server on the chosen port the
suite reuses it instead of starting another one.

Chromium is the only browser configured. Install the binary once with
`npx playwright install chromium`.

## Suites

The E2E suite covers Historias 1–5 with 72 tests, including the 12 fuel tests in
`trip-fuel.spec.ts` (odometers, fuel loads, km/L summaries and deletion confirmation) and the
shell/layout coverage in `navigation.spec.ts` and `desktop-layout.spec.ts` (desktop top bar and
responsive editor columns). Product criteria and decisions live in the root `plan.md` and
`backlog.md`.
