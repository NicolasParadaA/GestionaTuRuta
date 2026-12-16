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

The E2E suite covers Historias 1–5 and the Penpot parity work with **119 tests across 26 spec
files**. Product criteria and decisions live in the root `plan.md`, `backlog.md` and
`odd/tasks/penpot-parity.md`.

- **Shell, navigation and forms**: `back-navigation.spec.ts` covers the PrimeReact «Volver
  atrás» button (history back, direct-URL fallbacks and save replacing the form entry);
  `navigation.spec.ts` and `desktop-layout.spec.ts` cover the
  desktop top bar, skip link, mobile/desktop headers, responsive editor columns and 48 px mobile
  actions; `new-trip.spec.ts`, `trip-edit.spec.ts`, `trip-open.spec.ts`, `trip-persist.spec.ts`,
  `trip-order.spec.ts`, `trip-balance.spec.ts`, `trip-field-limits.spec.ts`, `trip-values.spec.ts`,
  `trip-weight.spec.ts` and `trip-undated.spec.ts` preserve the original trip and list behaviour.
- **Fuel, advances and expenses**: `trip-fuel.spec.ts` covers odometers, fuel loads, km/L
  summaries and deletion confirmation; `trip-advances.spec.ts` and `trip-expenses.spec.ts` cover
  adding, correcting, deleting and readonly dates in the trip editor.
- **Penpot parity specs**:
  - `home.spec.ts` — dynamic identity/period, counters, monthly spend, «Para retomar», desktop
    layout and migrated legacy expenses not double-counted on Inicio.
  - `trip-list-redesign.spec.ts` — derived trip status, status badges, filter chips and
    `aria-pressed`, draft hints, saved-time labels, metrics, month-scoped desktop subtitle and
    48 px mobile header/tabs/CTA.
  - `expenses-redesign.spec.ts`, `expenses-screen.spec.ts`, `expenses-migration.spec.ts`,
    `expenses-migration-recovery.spec.ts` and `expenses-storage-full.spec.ts` — category chips,
    monthly summary card, unified movement list, expense dialog (create/edit/delete with
    ConfirmDialog), legacy migration/idempotency/recovery and storage-failure handling.
  - `trip-form-redesign.spec.ts` and `trip-records-redesign.spec.ts` — new/edit form shell,
    accordion «Por completar cuando puedas», record cards with totals, mobile mockup fields,
    desktop condensed rows (including edit/save/delete), readonly dates and the `matchMedia`
    fallback to the mobile layout.
