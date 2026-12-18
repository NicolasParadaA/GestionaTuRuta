# End-to-end tests

Playwright specs live in this directory (`testDir` in `playwright.config.ts`) and are run with:

```bash
cd Frontend
npm run test:e2e
```

The runner starts the Vite dev server on `http://localhost:5199` automatically and reuses an
already running server, so `npm run dev -- --port 5199 --strictPort` may stay open in another
terminal. Playwright also starts the Express API on port 3210 (`PLAYWRIGHT_API_PORT` to change it)
against an isolated PostgreSQL schema per Playwright worker; Vite proxies `/trips` to it.

Each worker gets a schema named `gestion_rutas_e2e_w<workerIndex>`. The fixtures
(`e2e/fixtures.ts`) send the schema name in the `x-e2e-schema` header for browser and API requests,
and an automatic fixture calls `POST /__e2e/reset` before every test so that worker's `trips` table
starts empty. Workers are isolated from each other and run in parallel using Playwright's default
worker count; set `PLAYWRIGHT_WORKERS=1` (or another number) to override it. `global-teardown.ts`
runs `npm run e2e:drop` when the suite ends, which drops every schema whose name starts with
`gestion_rutas_e2e`.

The Playwright web server passes `--bypass-lock` to Vite because Vite 8 keeps a per-project lock;
that lets the suite use its own port even if a developer dev server is open on 5173.

**The port is 5199, not the default 5173, on purpose.** `npm run dev` in any other project on this
machine takes 5173, and `reuseExistingServer: true` would reuse that server without saying
anything: the tests would navigate to a different application and fail on their first click, as if
the code were broken. That already happened once with another local project. `--strictPort` adds
the other half of the guard: if 5199 is busy, Vite fails instead of moving to 5200 and leaving the
suite waiting on a URL where nothing is served.

**To test against a dev server you already have running**, point the suite at its port (the API
server still starts separately on 3210):

```bash
PLAYWRIGHT_PORT=5174 npm run test:e2e
```

That is useful when Vite picked another port by itself because 5173 was taken, or when you started
`npm run dev` by hand to look at the app. With a live server on the chosen port the suite reuses it
instead of starting another one.

Chromium is the only browser configured. Install the binary once with
`npx playwright install chromium`.

## Suites

The E2E suite currently has **119 tests across 40 spec files**. Pure domain rules live separately
in fast unit tests (see below), and backend validation/API rules live in `Backend/tests`.

- **API harness and Historia 1 backend**: `api-harness.spec.ts` checks the isolated empty
  `GET /trips`; `fixtures.ts` resets the worker E2E API per test (`POST /__e2e/reset`) and
  `apiTrips.ts` seeds core trips through the API.
- **Shell, navigation and original trip flows**: `navigation.spec.ts` and `desktop-layout.spec.ts`
  cover the desktop top bar, skip link, mobile/desktop headers, responsive editor columns and
  48 px mobile actions; `back-navigation.spec.ts` covers the PrimeReact «Volver atrás» button;
  `new-trip.spec.ts` covers Inicio → Nuevo flete and the nine fields; `trip-persist.spec.ts`
  covers the critical create → reload flow; `trip-open.spec.ts`, `trip-edit.spec.ts`,
  `trip-order.spec.ts`, `trip-undated.spec.ts`, `trip-values.spec.ts`, `trip-weight.spec.ts`,
  `trip-field-limits.spec.ts` and `trip-balance.spec.ts` preserve trip/list/edit rules.
- **Trip list (`trip-list/`)**: `status-filters.spec.ts` (derived states, chips and `aria-pressed`,
  filter empty state), `api-legacy.spec.ts` (API trips shown, legacy localStorage trips ignored,
  explicit Historia 1 AC3 legacy assertion), `drafts-metrics.spec.ts` (draft hints/saved time,
  metrics and monthly desktop subtitle), `layout.spec.ts` (desktop header and 48 px mobile
  header/tabs/CTA).
- **Fuel, advances and trip expenses**: `fuel/` splits CRUD, efficiency UI and validation;
  `advances/` splits CRUD and validation/legacy edge cases; `trip-expenses/` splits CRUD and
  validation. They still seed legacy `localStorage` for the editor until Historias 3 and 5–9.
- **Expenses (`expenses/`)**: `summary.spec.ts` (monthly summary and calendar boundaries),
  `movements.spec.ts` (chips, ordering, metadata, keyboard), `crud.spec.ts` (create/edit/delete
  and assigning trips), `validation.spec.ts` (completeness, limits, effective dates),
  `layout.spec.ts` (mobile/desktop headers and 48 px), and the moved migration/storage specs
  `expenses-migration.spec.ts`, `expenses-migration-recovery.spec.ts` and
  `expenses-storage-full.spec.ts`.
- **Home, form and records**: `home/summary.spec.ts` (counters, latest draft, legacy migration
  dedupe) and `home/layout.spec.ts`; `form/behavior.spec.ts` (step transition, labels/placeholders,
  derived badge, odometers/focus) and `form/layout.spec.ts` (mobile/desktop shell, 48 px, accordion
  and desktop layout); `records/behavior.spec.ts` (totals, readonly dates, edit/delete condensed
  rows) and `records/layout.spec.ts` (mobile cards, desktop rows, `matchMedia` fallback).
- **Support (`support/`)**: shared clock/date/format helpers, seed factories and storage seeds,
  trip editor section/row fillers, expense dialog drivers, layout box/touch-target helpers and
  storage-failure trap. See `support/index.ts`.

Product criteria and decisions live in the root `plan.md`, `backlog.md` and
`odd/tasks/penpot-parity.md`.

## Pure domain and backend tests

Frontend domain rules are tested without a browser using the built-in Node test runner through
`tsx`:

```bash
cd Frontend
npm run test:unit
```

These tests live in `Frontend/tests/unit/` and cover derived trip status, balance, fuel efficiency,
monthly summary, ordering/effective dates, expense categories, unified movements, and number/date
helpers. Backend schema and API rules run against temporary PostgreSQL schemas:

```bash
cd Backend
npm test
```

## Conventions

- **One test = one observable rule**, named after the expected behavior. Keep assertions focused
  on what the driver sees (accessible labels, roles, visible text, URLs) or on the HTTP contract.
- **Organize by functionality, not by test level.** Files under a feature folder (`expenses/`,
  `trip-list/`, `fuel/`, …) group one screen or capability; `behavior` and `layout` specs are
  separate. Prefer 100–300 lines per file and split when a file mixes more than one capability.
- **Layout and accessibility specs are separate** from functional specs: 48 px touch targets,
  sticky headers, columns, `matchMedia` fallback and responsive shells go in `*-layout.spec.ts`.
- **One or two critical full flows stay full flows** (Inicio → Nuevo flete → Mis fletes → reload,
  navigation/back, empty state). Edge cases seed data through the API or open a direct route
  (`/fletes/nuevo`, `/fletes/:id/editar`) instead of repeating the same navigation.
- **Seed with API/builders first.** Use `seedTripsViaApi`, `seedTrip`, `seedExpense`,
  `seedStorage` and `installClock` from `support/`. Keep genuinely test-specific data local.
- **Legacy `localStorage` seeding stays honest while Historias 2–9 migrate.** Tests of screens
  that still read `localStorage` seed legacy records and say so in their comments; they assert
  visible behavior, never internal repository state. The only explicit legacy `localStorage`
  storage assertion required by an AC is the Historia 1 AC3 test in `trip-list/api-legacy.spec.ts`.
  When a screen migrates, replace its transitional legacy seeds with API builders and remove
  obsolete migration helpers.
- **Every test is independent and deterministic.** The automatic reset clears the worker schema
  before each test, and the clock is fixed (`fixedNow`, 15 Dec 2026 noon local) before navigating
  whenever a screen shows a date, period or saved-time label.
- **Pure domain math belongs in `tests/unit`; backend validation/contracts belong in
  `Backend/tests`.** E2E keeps only the UI/user-facing behavior that needs a browser.
