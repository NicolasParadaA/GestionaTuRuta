# End-to-end tests

Playwright specs live in this directory (`testDir` in `playwright.config.ts`) and are run with:

```bash
cd Frontend
npm run test:e2e
```

The runner starts the Vite dev server on `http://localhost:5199` automatically and reuses an
already running server, so `npm run dev -- --port 5199 --strictPort` may stay open in another
terminal. Playwright also starts the Express API on port 3210 (`PLAYWRIGHT_API_PORT` to change it)
against an isolated PostgreSQL schema per Playwright worker; Vite proxies `/trips`, `/expenses`,
`/auth` and `/admin` to it.

Each worker gets a schema named `gestion_rutas_e2e_w<workerIndex>`. The fixtures
(`e2e/fixtures.ts`) send the schema name in the `x-e2e-schema` header for browser and API requests,
and an automatic fixture calls `POST /__e2e/reset` before every test so that worker's trips, fuel
loads, advances, expenses, auth sessions, seeded accounts and captured mail start clean: the reset
restores the seeded users and empties the per-schema in-memory mailbox. Only the E2E server exposes
`GET /__e2e/mail` (same schema header) so specs can read captured verification/reset emails and
extract links with `readCapturedMail`/`tokenFromMailLink`. Workers are isolated from each other
and run in parallel using Playwright's default worker count; against the remote pooler set
`PLAYWRIGHT_WORKERS=1` (or another number) to override it. `global-teardown.ts` runs
`npm run e2e:drop` when the suite ends, which drops every schema whose
name starts with `gestion_rutas_e2e`.

Another automatic fixture authenticates every test through the real `POST /auth/login` with the
seeded accounts from `Backend/src/scripts/e2e-server.ts`: the default non-admin
`conductor@example.test` / `clave-de-prueba` (override with `E2E_AUTH_PASSWORD`), the verified
admin `admin@example.test` / `clave-admin-prueba`, and the unverified
`pendiente@example.test` / `clave-pendiente`. It shares Better Auth's
`better-auth.session_token` cookie between the API request context and the browser context. There
is no production auth bypass; auth specs that need to start unauthenticated use
`test.use({ autoLogin: false })`.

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

The E2E suite currently has **296 tests across 74 spec files**. Pure domain rules live separately
in fast unit tests (see below), and backend validation/API rules live in `Backend/tests`.

- **API harness and Historia 1 backend**: `api-harness.spec.ts` checks the isolated empty
  `GET /trips`; `fixtures.ts` resets the worker E2E API per test (`POST /__e2e/reset`), logs in
  through real `POST /auth/login` and seeds API requests with the worker schema header.
  `apiTrips.ts` seeds trips with their fuel loads and advances through the API, and
  `apiExpenses.ts` seeds expenses through `PUT /expenses`. `normalizeSeedFuelLoads` fills valid
  defaults (`paymentMethod: 'cash'`, `fuelDate`, unique `fuelGuide`, `creditPaid: false`,
  `creditPaidAt: null`) only when fields are absent, preserving explicit `null`/`''` for error
  cases; `normalizeSeedAdvances` fills `category: 'toll'` for contentful advances when absent while
  preserving explicit `null` for historical/error cases; `seedExpense` defaults an `other` expense
  without `concept` to a valid description. The
  shared `seedApiTripsWithExpenses` helper seeds trips first and, only when the expenses argument
  is supplied, expenses before installing the fixed clock; `trashTripViaApi` soft-deletes a seeded
  trip for trash specs.
- **Login and session (`auth/`)**: `auth.spec.ts` covers the unauthenticated redirect with return
  path, wrong credentials, pending spinner, successful login and reload persistence, the Home
  greeting using the `/auth/me` `name`, logout only on Inicio with confirmation/cancel and
  clearing session/cache on desktop and mobile, retry after logout failure, and the
  session-expired 401 redirect from a protected API. `email-flows.spec.ts` covers recovery
  (`/recuperar` → captured email → `/restablecer` → login with the new password), email
  verification (`/verificar-correo` with a captured token), pending/unverified accounts, invalid
  tokens and disabled accounts.
- **Admin users (`users/`)**: `admin-users.spec.ts` covers the admin-only `/usuarios` screen:
  listing, validation, creating a user (and requiring captured verification before login),
  deactivating/reactivating, resetting a password with session revocation, resending verification,
  self-deactivation protection, API errors and non-admin denial. `isolation.spec.ts` covers
  per-user fleet isolation between the admin and default user through the UI/API.
- **Browser startup cleanup**: `storage-cleanup.spec.ts` seeds the four old `localStorage` keys and
  an unrelated key before load, verifies the four are removed while the unrelated key stays, and
  that the API-backed «Mis fletes» keeps working. It also blocks `localStorage` before startup and
  checks that the app still mounts with API data.
- **Loading and busy feedback (`loading/`)**: `initial-loading.spec.ts` delays API responses to
  verify visible loading states, no zero/empty flashes, and trip opening/missing-trip behavior;
  `mutations.spec.ts` checks trip and expense save/delete busy states, disabled duplicate submits,
  partial-failure create-trip retry identity, ambiguous create-response retry without duplicate
  trips, and failure retry behavior.
- **Caché TanStack Query (`cache/`)**: `caching.spec.ts` verifies that navigating Inicio → Mis
  fletes → Mis gastos → Inicio reuses fresh cached data without additional GET requests or loading
  states, that revisiting a previously opened trip renders from cache, and that trip and expense
  mutations update the shared caches so Inicio, Mis fletes, Mis gastos and the editor show new,
  edited and deleted data on navigation.
- **Reliability (`reliability/`)**: `load-errors.spec.ts` covers the distinct load-error state
  with 48 px «Reintentar» on Inicio, Mis fletes, Mis gastos and the editor, failed-query-only
  retry without zero/empty flashes, cached data preserved when a background refetch fails, and
  offline/network timeout copy with recovery, and a rejected lazy route chunk showing the
  «No pudimos cargar la pantalla» error with retry/reload recovery.
- **Trash and 30-day retention (`trash.spec.ts`)**: cancel/confirm deleting a trip from «Mis fletes»,
  immediate removal from «Mis fletes» and «Mis gastos», the «Papelera» screen with retained summary
  excluding Shell/Copec credit loads, deletion time and 30-day retention notice, restore returning
  the trip and its expense, permanent delete with confirmation, mobile/desktop access and 48 px
  touch targets.
- **Finished trips (`finished/`), delivery date and expense protection**: `delivery-date.spec.ts` covers the `Fecha de entrega` field, draft saves without it, persistence and invalid-date rejection, finish blocked/allowed in UI and API, and the red missing-field alert on cards and editor; `freight-profit.spec.ts` covers `Valor del flete` with its prompt, live CLP thousands grouping while typing (`1.000.000`), pasted formatted values, raw integer persistence and grouped reload display, existing negative/invalid validation and save blocking, draft save empty/zero, the `Falta especificar` alert, finish blocked/allowed with a saved value, the CLP profit breakdown on cards/editor and the Home current-month profit chart by delivery date excluding missing values; `finished/list.spec.ts` covers the red «Sin terminar» / green «Terminado» indicators, date ordering per screen, separation of pending and finished trips, and «Seguir editando» on unfinished trips but not finished ones; `finished/screens.spec.ts` covers pending-only `/fletes`, the absent `Completados` chip, exact `Ver fletes terminados` navigation, its desktop layout left-aligned in the same row as the filter chips and its usable wrapping layout on mobile, finished-only `/fletes/terminados`, its desktop `Volver atrás` of 48 px with history navigation and `/fletes` fallback while desktop `/fletes` hides it, read-only finished editor/reopen/delete, scoped Home/list counts, empty states, and back fallbacks for the finished screen and editor; `finished/reopen-journey.spec.ts` covers the isolated reopen lifecycle (cancel/error/retry, red editable state, editing and saving fields/expenses across reload, finishing with unsaved changes, failed finish preserving edits, edge statuses with arrival or missing fields, legacy open arrival not `Completado`, API `finished`/409 lock, and trash/restore returning only to finished); `finished/editor.spec.ts` covers finish/reopen confirmations, read-only finished editing, cache refresh and API 409 lock; `expenses/protection.spec.ts` covers blocked editing/deleting of expenses assigned to finished trips, including the disabled `Por revisar` check, while general and unfinished-trip expenses stay editable.
- **Shell, navigation and original trip flows**: `navigation.spec.ts` and `desktop-layout.spec.ts`
  cover the five-destination desktop top bar (`Menú inicio`, `Ver mis fletes`, `Ver mis gastos`,
  `Créditos`, `Utilidad`, plus admin-only `Usuarios`) and mobile «Créditos» access without
  «Nuevo flete» (Home action cards remain the entry points), desktop PrimeIcons next to each
  navigation label with accessible names unchanged, skip link, mobile/desktop headers, the
  step-slider editor columns and 48 px mobile actions; `back-navigation.spec.ts` covers the PrimeReact «Volver atrás» button and the
  editor's return path on mobile and desktop;
  `new-trip.spec.ts` covers Inicio → Nuevo flete and the nine fields; `trip-persist.spec.ts`
  covers the critical create → reload flow; `trip-open.spec.ts`, `trip-edit.spec.ts`,
  `trip-order.spec.ts`, `trip-undated.spec.ts`, `trip-values.spec.ts`, `trip-weight.spec.ts`
  (peso en toneladas es-CL: `25,25` se guarda como 25.250 kg y se muestra `25,25 toneladas`;
  punto solo de miles; `25.250` se lee como 25.250 toneladas, no como 25,25; conversión a kilos
  y preservación del valor crudo),
  `trip-field-limits.spec.ts` and `trip-balance.spec.ts` preserve trip/list/edit rules;
  `trip-open.spec.ts` also covers the distinct load-error state with retry versus the 404
  missing-trip message.
- **Trip list (`trip-list/`)**: `card-header.spec.ts` (date and guide as the card heading,
  smaller linked route, placeholders and long text without mobile overflow), `status-filters.spec.ts` (unified states derived from fields and `finished`,
  pending chips `Todos`/`En borrador`/`En ruta` with `Completados` absent, separation from the
  finished screen, edge states, scoped empty states and generic filter empty state),
  `drafts-metrics.spec.ts` (draft hints/saved time, metrics and monthly
  desktop subtitle), `layout.spec.ts` (desktop header with Papelera and no Nuevo flete CTA, and
  48 px mobile header/Papelera without local fletes tabs), `pagination-accordion.spec.ts` (S3:
  on each separate screen at most 4 `article` cards per page with its own PrimeReact Paginator,
  pagination returning to the top of the screen, remembered page per screen after opening a trip
  and returning with «Volver atrás», filter reset/count clamp, default-collapsed
  controlled Accordion with explicit open to inspect details, 48 px targets, and PrimeReact Divider
  visible in each screen's section), and
  `collapse-controls.spec.ts` (S11/S12: all cards start collapsed with no persisted state, card
  click/tap opens and closes details on desktop and mobile, one two-phase button shows right
  chevron + «Desplegar todo» or down chevron + «Contraer todo» with `aria-expanded` derived from
  the visible cards of the current page (including cards opened manually), acts on filtered trips
  across the pages of the current screen (including Fletes terminados), preserves out-of-filter per-card state,
  native button/Accordion Enter/Space with visible focus and 48 px target, independent links and
  delete without double toggles, and no bulk control in empty, filtered-empty, loading or error
  states).
- **Fuel, advances and trip expenses**: `fuel/` covers CRUD, the disabled preselected placeholder
  `Selecciona el método de pago` plus `Efectivo`, `Shell (crédito)` and `Copec (crédito)` (the
  old `Falta especificar` option is gone; it remains the missing-value label in alerts),
  S7 odometer live es-CL thousands grouping on initial/final/load fields, caret preservation,
  pasted grouped values, raw numeric persistence, grouped reload display and untouched
  decimal/negative/invalid text (`odometers.spec.ts`), S9 desktop load-row alignment of the
  payment method with date/guide error cells, 48 px controls, disabled placeholder and mobile
  usability (`layout.spec.ts`), new-load and legacy-load save blocking, draft/terminate blocking
  rules including legacy null-method loads served through read interception
  (`payment-method.spec.ts`), required real non-future load date and unique 1–40-character guide
  in UI/API (`guide-date.spec.ts`), efficiency UI, liters precision and validation, seeding fuel
  loads through the API; `advances/` splits CRUD and validation/edge cases, with the disabled
  preselected `Selecciona una categoría` placeholder, the advance catalog with expense categories
  plus `Combustible (efectivo)` (`fuel`), required description for `Otros`, save blocking and API
  persistence; `trip-expenses/` splits CRUD and
  validation, seeds the trip through the API and verifies expenses persisted by
  `PUT /trips/:id/expenses`.
- **Expenses (`expenses/`)**: `summary.spec.ts` (monthly summary excluding Shell/Copec credit
  loads, calendar boundaries and aggregate liters as es-CL integer thousands rounded once),
  `filters.spec.ts` (S10: filters open on the current calendar month and document it in page
  copy; combinable inclusive date range, category and payment method with only `Todos los
  métodos`, `Efectivo` and `Falta especificar`, credit loads excluded from rows/totals,
  «Limpiar filtros», no-results state, delivery-date basis, trashed/finished and per-user
  ownership), `monthly-balance.spec.ts` (S11: current-month balance in Home, detailed balance
  with positive carryover and negative carryover in red with `-$...` formatting, active
  Desde/Hasta range recalculation, exclusion of `Sin fecha` movements and credit loads),
  `movements.spec.ts` (combinable filter controls, ordering, metadata including `Por revisar`
  as a visual marker without totals/filter/blocking effect, keyboard, `Efectivo` method, credit
  exclusion), `movements-pagination.spec.ts` (S22/S25: 6 rows per page on desktop
  filling the available column height without extra scroll and 4 on mobile, with PrimeReact
  Paginator, filtered totals and summary stable across pages, filter reset, deletion clamp,
  scroll to top, mobile 390/320 and 48 px targets), `crud.spec.ts` (create/edit/delete,
  reassigning trips, disabled preselected `Selecciona una categoría` placeholder and save
  blocking, `Otros` conditional description, `Pasajes` category), `general.spec.ts` (S8: no
  general expenses or Combustible category for new data; API rejects them), `validation.spec.ts`
  (completeness, limits, effective dates), `pasajes-otros-description.spec.ts` (`Pasajes`
  saves/searches as `fares`; `Otros` appears only when selected and requires a trimmed
  1–120-character description with exact error, legacy blank `Sin descripción`, API 400 on blank
  `other` `concept`, and editor/trip-save validation) and
  `layout.spec.ts` (mobile/desktop headers, filters and 48 px).
- **Créditos (`credits/credits.spec.ts`)**: mobile Home link to `/creditos`; total general and
  Pendiente/Pagado summary with four active credit articles ordered by fuel date descending;
  finished trips included and cash/trashed loads excluded; article fields, edit link and payment
  action; status filters, guide/trip search, empty state and 4-per-page pagination; paid/pending
  confirmation dialogs with reversible ISO `creditPaidAt`, API persistence and finished-trip
  payment; legacy credit without date/guide shown as `Falta completar` and regularized from the
  trip editor.
- **Offline and sync (`offline/offline.spec.ts`)**: distinct offline amber vs server red banners
  and retry/clear behavior; credit change queued offline with `Pendiente de sincronizar` badge,
  pending banner and server still unpaid until reconnect; conflict queue pause dialog with local
  vs server destination/credit differences and `Reintentar`/`Descartar local`/`Recargar servidor`
  outcomes; cold start offline with cached session rendering local data without `/trips`
  requests; blocked logout with pending changes and sync-to-close; 401 during sync redirecting to
  `/login` with expired-session notice while preserving the queued credit and completing it after
  re-login. The production-only service worker is not registered in dev/E2E; specs simulate
  offline/network failures with Playwright context `setOffline`, route aborts and status
  interceptions.
- **Home, form and records**: `home/summary.spec.ts` (counters, latest draft),
  `home/layout.spec.ts` (dynamic session greeting, no truck/plate placeholders, mobile/desktop
  layout and current-month balance) and `expense-chart.spec.ts` (S12: Home current-month expense
  chart with fuel by method including `Falta especificar`, `Peajes`, `Otros` and month total,
  excluding Shell/Copec credit loads and their buckets; legacy missing-method load served through
  read interception; previous-month and undated exclusions, explicit empty state, and
  mobile/desktop visibility);
  `utility-chart.spec.ts` (monthly summary prominence, freight-value pie partition, hover,
  keyboard legend and mobile tap, selected-month refresh, empty and signed-loss states),
  `utility-chart-labels.spec.ts` (S16: permanent percentage labels inside their matching slice
  with readable contrast, external labels and leader lines for slices below 8%, no overlap or
  clipping at 390/320, 100% centered for a single slice, zero slices omitted, no labels in
  empty/loss states, hover on a label still activating its slice, and month change updating the
  labels; S21: clicking a slice and keyboard focus show no outer focus rectangle while the active
  slice keeps its dark border and detail update),
  `utility.spec.ts` (S13: Home/nav access to `/utilidad`, default current month, monthly summary
  and per-trip detail, pending trips excluded from totals with the red alert, expense grouping by
  delivery date across months, `Sin fecha`, month switching, empty month, mobile/desktop layout
  and admin ownership isolation);
  `form/behavior.spec.ts` (completion transition, labels/placeholders,
  derived badge without Nuevo flete nav link, grouped odometers/focus), `form/layout.spec.ts` (mobile/desktop
  shell, 48 px, step-slider layout and persistent actions) and `form/steps.spec.ts` (S1: exact
  step labels, horizontal track with hidden scrollbar and auto-scroll to the active step, `Paso N de 4` indicator, previous/next controls, keyboard and
  clickable steps, mounted inert inactive panels, category/Other/Fuel placeholder value preservation, create/edit flows and
  validation/finish routing to the responsible step) and `form/steps-scroll.spec.ts` (S6: mobile
  hidden horizontal scrollbar and automatic scroll to the active step in both directions); `records/behavior.spec.ts` (totals, readonly
  dates, edit/delete condensed rows, empty draft placeholders) and `records/layout.spec.ts` (mobile cards, desktop rows,
  `matchMedia` fallback). Expense fixtures in these specs are seeded through the API.
- **Support (`support/`)**: shared clock/date/format helpers, seed factories, API trip/expense
  seeds and trip editor section/row fillers, expense dialog drivers, layout box/touch-target
  helpers, and legacy GET-interception helpers such as `serveLegacyNullFuelMethod`. See
  `support/index.ts`.

Product criteria and decisions live in the root `plan.md`, `backlog.md` and
`odd/tasks/penpot-parity.md`.

**Manual production check:** because `/sw.js` registers only in a production build, the E2E suite
cannot exercise the real service worker cache. To validate shell/asset caching and cold-start
navigation offline, run `npm run build` and preview/serve `Frontend/dist` over localhost, load the
app online once, switch the browser offline and reload; API/auth requests must remain
network-only while the shell still loads.

## Pure domain and backend tests

Frontend domain rules are tested without a browser using the built-in Node test runner through
`tsx`:

```bash
cd Frontend
npm run test:unit
```

These tests live in `Frontend/tests/unit/` and cover derived trip status, balance, fuel efficiency,
monthly summary, monthly expense chart, ordering/effective dates, expense categories, unified
movements, expense filters and filtered summary, credits, fuel date/guide/credit rules, offline
connection/outbox/sync/conflict logic and number/date helpers. Backend schema and API rules run against temporary PostgreSQL schemas:

```bash
cd Backend
npm test
```

## Conventions

- **One test = one observable rule**, named after the expected behavior. Keep assertions focused
  on what the driver sees (accessible labels, roles, visible text, URLs) or on the HTTP contract.
- **Trip cards start collapsed.** Tests that inspect or act on a trip card's detail call
  `openTripCard(row)` from `support/` before asserting hidden details or clicking contained
  actions; the Accordion header and route link stay visible without opening.
- **Organize by functionality, not by test level.** Files under a feature folder (`expenses/`,
  `trip-list/`, `fuel/`, …) group one screen or capability; `behavior` and `layout` specs are
  separate. Prefer 100–300 lines per file and split when a file mixes more than one capability.
- **Layout and accessibility specs are separate** from functional specs: 48 px touch targets,
  sticky headers, columns, `matchMedia` fallback and responsive shells go in `*-layout.spec.ts`.
- **One or two critical full flows stay full flows** (Inicio → Nuevo flete → Mis fletes → reload,
  navigation/back, empty state). Edge cases seed data through the API or open a direct route
  (`/fletes/nuevo`, `/fletes/:id/editar`) instead of repeating the same navigation.
- **Seed with the API and builders first.** Use `seedTripsViaApi`, `seedExpensesViaApi`,
  `seedApiTripsWithExpenses`, `seedTrip`, `seedExpense` and `installClock` from `support/`.
  Expenses are persisted through `PUT /expenses` or `PUT /trips/:id/expenses`, never seeded as the
  source of truth in `localStorage`. Fuel and advance seeds are normalized with valid
  date/guide/method/credit/category defaults unless a test deliberately supplies an invalid
  value; legacy UI states that the API rejects (null method, null advance category, overlong
  guide, missing date/guide, blank `other` concept/description) are served through controlled
  `GET` interception instead of posting invalid contentful data. Contentful expenses, advances
  and fuel loads require a real category/method, and `Otros` requires its conditional
  description. Keep genuinely test-specific data local.
- **Old browser data is deleted on startup.** `storage-cleanup.spec.ts` is the only test that
  seeds the four old `localStorage` keys; it seeds them directly before load, verifies they are
  `null` afterward, that an unrelated key survives, and that the API-backed UI still works. No
  screen reads `gastos.v1`, `migracion.json`, `fletes-anidados.v1` or `fletes.v1`, and no legacy
  `localStorage` seed helper remains.
- **Every test is independent and deterministic.** The automatic reset clears the worker schema
  before each test, and the clock is fixed (`fixedNow`, 15 Dec 2026 noon local) before navigating
  whenever a screen shows a date, period or saved-time label.
- **Pure domain math belongs in `tests/unit`; backend validation/contracts belong in
  `Backend/tests`.** E2E keeps only the UI/user-facing behavior that needs a browser.
