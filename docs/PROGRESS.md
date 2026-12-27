# Progress

Phases are defined in `docs/BUILD_PLAN.md` §6. Agents update this file in every PR. Tick only what is merged or verified, and link the evidence (PR, CI run, screenshot).

| Phase | Name | Status | PR | Notes |
|---|---|---|---|---|
| — | Docs: BUSINESS, BUILD_PLAN, CLAUDE.md, prompts | ✅ Done | initial commit | |
| 0 | Foundations (monorepo, rules, CI) | ✅ Done (merged) | [Klik-Go/delivery-services#1](https://github.com/Klik-Go/delivery-services/pull/1) | Vercel linked 2026-11-05 (preview deploys from #3) |
| 0.1 | Follow-up: latest toolchain + KGo brand | ✅ Done (merged) | [Klik-Go/delivery-services#3](https://github.com/Klik-Go/delivery-services/pull/3) | Owner answers to Q2, Q5, Q6, Q7 |
| 1 | Data model, migrations, RLS, seed | ✅ Done (merged) | [Klik-Go/delivery-services#6](https://github.com/Klik-Go/delivery-services/pull/6) | Placeholder pilot zone until Q8 is answered |
| 2 | Auth and RBAC per role | ✅ Done (merged) | [Klik-Go/delivery-services#7](https://github.com/Klik-Go/delivery-services/pull/7) | Owner: hosted Supabase auth settings (OPEN_QUESTIONS Q12, Q13) |
| 3 | Merchant onboarding and menu (+ AI import) | ✅ Done (merged) | [Klik-Go/delivery-services#8](https://github.com/Klik-Go/delivery-services/pull/8) | Owner: Gemini key + paid tier (Q16); 20-items UAT |
| 3.1 | Follow-up: launch zones (Makati, San Fernando, San Marcelino) + owner answers | ✅ Done (merged) | [Klik-Go/delivery-services#9](https://github.com/Klik-Go/delivery-services/pull/9) | Owner: `main` ruleset target (Q6), Gemini paid tier (Q16) |
| 4 | Customer discovery, store page, cart (PWA) | ✅ Done (merged) | [Klik-Go/delivery-services#10](https://github.com/Klik-Go/delivery-services/pull/10) | Owner: `GOOGLE_MAPS_API_KEY` for address search (optional, Q17) |
| 4.1 | Follow-up: deploy fixes (readiness, migration deploy) + placeholder sign-in code | ✅ Done (merged) | [Klik-Go/delivery-services#11](https://github.com/Klik-Go/delivery-services/pull/11), [#12](https://github.com/Klik-Go/delivery-services/pull/12), [#13](https://github.com/Klik-Go/delivery-services/pull/13), [#59](https://github.com/Klik-Go/delivery-services/pull/59), [#62](https://github.com/Klik-Go/delivery-services/pull/62), [#63](https://github.com/Klik-Go/delivery-services/pull/63), [#65](https://github.com/Klik-Go/delivery-services/pull/65) | 4.1.1 readiness fix, 4.1.2 bootstrap-admin workflow, 4.1.3 test-code sign-in, 4.1.4 demo riders through CI, 4.1.5 address messages, 4.1.6 closed stores and promo list; owner confirmed sign-in works on production |
| 5 | Checkout and payments (PayMongo + COD) | ✅ Done (merged) | [Klik-Go/delivery-services#14](https://github.com/Klik-Go/delivery-services/pull/14) | Owner: PayMongo keys + webhook (Q22), BSP/legal check on holding payments (Q23) |
| 6 | Order lifecycle, merchant queue, SLA | ✅ Done (merged) | [Klik-Go/delivery-services#15](https://github.com/Klik-Go/delivery-services/pull/15) | Owner: Vault secrets + `CRON_SECRET`, VAPID keys, store phones (Q25); SLA penalty (Q26) |
| 6.1 | Follow-up: demo data for the hosted app | ✅ Done (merged) | [Klik-Go/delivery-services#16](https://github.com/Klik-Go/delivery-services/pull/16) | Owner: run **Load demo data** (Q28) |
| 6.2 | Follow-up: notifications never fail an order | ✅ Done (merged) | [Klik-Go/delivery-services#22](https://github.com/Klik-Go/delivery-services/pull/22) | Found when production checkout returned 500 (database not yet migrated) |
| 7 | Rider app, dispatch, live tracking | ✅ Done (merged) | [Klik-Go/delivery-services#23](https://github.com/Klik-Go/delivery-services/pull/23) | Owner: rider sign-in needs SMS (Q30); rider pay rule (Q29); Vault secrets from Q25 now also drive dispatch |
| 8 | Coordinator and Admin console | ✅ Done (merged) | [Klik-Go/delivery-services#24](https://github.com/Klik-Go/delivery-services/pull/24) | Owner: SLA targets and coaching rule (Q32); template editor moved to Phase 11 (Q33) |
| 8.1 | Follow-up: demo riders + demo accounts reference | ✅ Done (merged) | [Klik-Go/delivery-services#25](https://github.com/Klik-Go/delivery-services/pull/25) | Owner: run **Load demo riders**, add the test numbers in Supabase (docs/DEMO.md §4.2) |
| 9 | Ratings, reorder, promos, referrals, loyalty | ✅ Done (merged) | [Klik-Go/delivery-services#26](https://github.com/Klik-Go/delivery-services/pull/26) | Owner: confirm stamp minimum, voucher life and referral guards (Q34) |
| 10 | Finance: settlements, payouts, reports | ✅ Done (merged) | [Klik-Go/delivery-services#29](https://github.com/Klik-Go/delivery-services/pull/29) | Owner: CPA/lawyer on withholding and payment rules before real payouts (Q35) |
| 11 | Hardening: security, privacy, observability | ✅ Done (merged) | [Klik-Go/delivery-services#32](https://github.com/Klik-Go/delivery-services/pull/32) | Owner: lawyer review of the legal pages, DPO, Sentry/PostHog keys, uptime monitor, staging restore (Q36, docs/SECURITY.md) |
| 12 | Pilot launch readiness | ✅ Done (merged) | [Klik-Go/delivery-services#33](https://github.com/Klik-Go/delivery-services/pull/33) | Owner: production checklist, dry runs, go/no-go (docs/LAUNCH.md, Q37) |
| 13 | Pabili mode (buy for me) | ✅ Done (merged) | [Klik-Go/delivery-services#34](https://github.com/Klik-Go/delivery-services/pull/34) | Off by default; owner: confirm the rules (Q38) |
| R0 | Visual redesign — design system | ✅ Done (merged) | [#35](https://github.com/Klik-Go/delivery-services/pull/35) | Tokens, Inter + JetBrains Mono, CVA primitives, `/dev/ui`; merged to `main` |
| R1 | Visual redesign — customer + public | ✅ Done (merged) | [#36](https://github.com/Klik-Go/delivery-services/pull/36) | Masthead + bottom nav, photo cards, auth/public sheets; merged to `main` |
| R2–R4 | Visual redesign — rider, merchant, admin desk | ✅ Done (merged) | [#38](https://github.com/Klik-Go/delivery-services/pull/38) | SurfaceShell, DeskShell index rail, SLA status marks, mono earnings; merged to `main` |
| R5 | Visual redesign — polish | ✅ Done (merged) | [#39](https://github.com/Klik-Go/delivery-services/pull/39) | Filipino short labels, rider tabs, legal/consent, role-token sweep; see `docs/REDESIGN.md` |
| — | Docs: use case diagram for live demo | ✅ Done (merged) | [#43](https://github.com/Klik-Go/delivery-services/pull/43) | Assets under `docs/diagrams/use-case/`; linked from README + `docs/DEMO.md` |
| 14.1 | Redesign — design system, dark mode, MagicRings | ✅ Done (merged to `main`) | [Klik-Go/delivery-services#47](https://github.com/Klik-Go/delivery-services/pull/47) | Owner canvases (admin + customer); conflicts in Q39; fil strings need a native-speaker check |
| 14.2a | Redesign — admin console shell + dashboard overview | ✅ Done (merged to `main` with 14.2b) | [Klik-Go/delivery-services#48](https://github.com/Klik-Go/delivery-services/pull/48) | Canvas gaps and choices in Q40; fil strings need a native-speaker check |
| 14.2b | Redesign — admin operations (Orders, Sales, Riders, Merchants, Payouts) | ✅ Done (merged to `main` with #48) | [Klik-Go/delivery-services#49](https://github.com/Klik-Go/delivery-services/pull/49) | Deviations in Q41; fil strings need a native-speaker check |
| 14.2c | Redesign — catalog and coverage (Product tags, Promo codes, Allowed areas) | ✅ Done (merged to `main`) | [Klik-Go/delivery-services#53](https://github.com/Klik-Go/delivery-services/pull/53) | Deviations in Q43; fil strings need a native-speaker check |
| 14.2d | Redesign — access (Users, Roles and permissions, Activity logs) | ✅ Done (merged) | [Klik-Go/delivery-services#54](https://github.com/Klik-Go/delivery-services/pull/54) | Custom roles narrow Admin or Coordinator; choices in Q45; fil strings need a native-speaker check |
| 14.2e | Redesign — Reports with scheduled reports | ✅ Done (merged) | [Klik-Go/delivery-services#61](https://github.com/Klik-Go/delivery-services/pull/61) | Six reports, run now or scheduled; CSV, Excel and PDF; in-app notice (no email yet); choices in Q48; fil strings need a native-speaker check |
| 14.2f | Redesign — the console's tool pages (Support messages, Low ratings, Invites, System status, Pilot KPIs, Settings) | ✅ Done (merged) | [Klik-Go/delivery-services#68](https://github.com/Klik-Go/delivery-services/pull/68) | Owner chose this phase on 2026-12-27. Restyle only: same APIs, no migration; choices in Q49; fil strings need a native-speaker check |
| 14.3 | Redesign — customer app (18 screens, every state) | ✅ Done (merged) | [Klik-Go/delivery-services#51](https://github.com/Klik-Go/delivery-services/pull/51) | Built in parallel with 14.2 at the owner's request (2026-12-16). All 18 screens built (the remaining nine were added to the same PR at the owner's request). Choices in Q42; fil strings need a native-speaker check. Chats wait for 14.4 |
| 14.4 | Chats and masked calls (customer, merchant, rider) | ✅ Done (merged) | [Klik-Go/delivery-services#52](https://github.com/Klik-Go/delivery-services/pull/52) | Built in a parallel session at the owner's request (2026-12-17). Chats work end to end; private calls wait for a calling provider (owner decision, Q44); fil strings need a native-speaker check |
| 14.5 | Support messages (in-app Get help form + Google Sheet copy) | ✅ Done (merged) | [#55](https://github.com/Klik-Go/delivery-services/pull/55) | Built at the owner's request (2026-12-18). Sheet copy is off until the owner adds a Google service account key in Vercel (Q46); fil strings need a native-speaker check |
| 14.6 | Business settings in the admin console (order times, unpaid timeout, rider pay and coaching, default commission, store strikes, Pabili) | ✅ Done (merged to `main`) | [Klik-Go/delivery-services#57](https://github.com/Klik-Go/delivery-services/pull/57) | Built at the owner's request (2026-12-18, "Start Phase 14.6"). Settings are rows of `feature_flags`, edited on the existing Settings page; the owner confirmed 3 strikes in 7 days (Q26); fil strings need a native-speaker check |
| 14.7 | A ready-made role for each console module | ✅ Done (merged) | [Klik-Go/delivery-services#58](https://github.com/Klik-Go/delivery-services/pull/58) | Built at the owner's request (2026-12-18, Q45). 12 read-only roles on Admin, one per section; holders of a narrowed role can't hand out more than they hold; migration waits on the production deploy approval; fil strings need a native-speaker check |
| 14.8 | Hide phone numbers typed into chats | ✅ Done (merged) | [Klik-Go/delivery-services#64](https://github.com/Klik-Go/delivery-services/pull/64) | Built at the owner's request (2026-12-18, Q44). Numbers masked for the other side on every read; message text no longer readable with a user token, so the migration waits on the production deploy approval; fil strings need a native-speaker check |
| 14.9 | Monthly statement download (PDF per Manila month from Transactions) | ✅ Done (merged) | [Klik-Go/delivery-services#67](https://github.com/Klik-Go/delivery-services/pull/67) | Built from the plan (Q42, owner answer 2026-12-18). No migration, no new dependency (reuses `pdf-lib`), no env vars; the statement carries no name, phone or address (choices in Q42 "Built (Phase 14.9)"); fil strings need a native-speaker check |
| 14.10 | Points and tiers, recorded but not shown until the owner launches them | ✅ Done (merged) | [Klik-Go/delivery-services#70](https://github.com/Klik-Go/delivery-services/pull/70) | Built at the owner's request (Q42, 2026-12-18; started 2026-12-27). Points recorded from the first job run after deploy, past orders filled in; "Launch points" starts off; suggested numbers (1 point per ₱10, Silver 500, Gold 1,500) wait for the owner (Q42); migration waits on the production deploy approval; fil strings need a native-speaker check |
| 14.11 | Beta tester numbers: a console page to list, add and remove the numbers that may use the test code | ✅ Done (merged) | [Klik-Go/delivery-services#60](https://github.com/Klik-Go/delivery-services/pull/60) | Built at the owner's request (2026-12-19). "Beta list only" switch starts off (Q47); migration waits on the production deploy approval; fil strings need a native-speaker check |
| 15.1 | Merchant store picker: move between stores, see orders waiting at each, remember the last store | ✅ Done (merged) | [Klik-Go/delivery-services#72](https://github.com/Klik-Go/delivery-services/pull/72) | Owner request and plan approval 2026-12-27 (BUILD_PLAN "Phases 15.1–15.3"). No migration, no env vars, no new dependency; fil strings need a native-speaker check |
| 15.2 | Owner sales dashboard: Klik Go sales, earnings, lost sales and orders per period, for all stores or one, with CSV (owners only) | 🟡 In review (PR open against `main`) | [Klik-Go/delivery-services#73](https://github.com/Klik-Go/delivery-services/pull/73) | Owner request and plan approval 2026-12-27 (BUILD_PLAN "Phases 15.1–15.3"). No migration, no env vars, no new dependency; refunds shown for information only (Klik Go covers them); fil strings need a native-speaker check. Next: 15.3 branch accounts |

Status values: ⬜ Not started · 🟡 In progress (PR open) · ✅ Done (merged) · ⛔ Blocked (say why)

Statuses checked against merged PRs on 2026-12-27: every phase above is merged to `main` (last: #72, 15.1, on 2026-12-27) except 15.2, in review. Dependency updates: TypeScript 7 waits until `typescript-eslint` supports it (its peer range stops below 6.1).

## Current phase checklist
### Phase 15.2 — Owner sales dashboard (branch `claude/project-thread-25tydr`, from `main` after #72)
Started 2026-12-27 right after 15.1 merged.
- [x] `OwnerSalesService` (`packages/core/src/merchant/owner-sales-service.ts`): periods in Manila days (today, yesterday, 7 and 30 days, this and last month, up to 366 chosen days) against the period of the same length before; owner-only through the new `merchant.sales` action (branch staff and admins refused); fake in `packages/core/src/testing`
- [x] `PrismaOwnerSalesQuery`: sales are item subtotals of delivered orders; earnings and commission come from the ledger lines the weekly payout uses (`merchant_payable`; commission by the console's formula), adjustments from manual adjustment lines; no customer name, phone or address is read
- [x] `GET /api/merchant/sales` and `GET /api/merchant/sales/export` (CSV, up to 5,000 orders)
- [x] `/merchant/sales` page and an owner-only "Sales" link on the dashboard: KPI cards with change against the period before, sales by day (or hour for one day), busiest hours, payment mix, best sellers, lost sales (declined, missed, cancelled) with a tip for missed orders, stores side by side, the order list, CSV
- [x] Screenshot: [`docs/screenshots/phase-15.2-owner-sales.png`](screenshots/phase-15.2-owner-sales.png) (desktop, demo orders)
- [x] Tests: Vitest (service, schema, authorization, routes, page helpers), repository test on the local DB, Cucumber `features/merchant/owner-sales.feature` (5 scenarios), Playwright `e2e/owner-sales.spec.ts` (Pixel 7 + desktop, axe)
- [ ] Owner review; refunds are shown as information because Klik Go covers them (confirm); Filipino strings (`Merchant.sales`) need a native speaker

### Phase 15.1 — Merchant store picker (branch `claude/project-thread-25tydr`, from `main` after #71)
Started 2026-12-27 after the owner approved the plan for the owner dashboard and branch accounts (BUILD_PLAN "Phases 15.1–15.3"). Found the same day: the demo owner's order to Mangga ng Zambales timed out because merchant pages always opened the first store.
- [x] `MyStoresService` (`packages/core/src/merchant/my-stores-service.ts`) and `IStoreSummaryRepository` (Prisma: one query for the stores, one grouped count of `placed` orders); fake in `packages/core/src/testing`
- [x] `GET /api/merchant/stores`: the signed-in person's stores, busy ones first, with owner or staff, and the total waiting
- [x] Store picker and "N orders waiting at <store>" banner on the dashboard, orders, menu, AI import, settings and payouts pages; live through each store's Realtime topic, polled every 15 s; hidden for a single store
- [x] The order board's alarm and tab title also count orders waiting at the other stores
- [x] Last store remembered: the proxy sets `kgo_store` (httpOnly, `/merchant`, 90 days) when a merchant page opens with `?store=`; `currentStoreId` uses it only when the person works for that store
- [x] Screenshot: [`docs/screenshots/phase-15.1-store-picker.png`](screenshots/phase-15.1-store-picker.png) (Pixel 7 width)
- [x] Tests: Vitest (service, cookie rules, route), repository test on the local DB, Cucumber `features/merchant/store-picker.feature` (4 scenarios), Playwright `e2e/store-picker.spec.ts` (Pixel 7 + desktop, axe)
- [ ] Owner review; Filipino strings (`Merchant.stores`) need a native speaker

### Phase 14.10 — Points and tiers, recorded but not shown (branch `claude/project-thread-agje95`)
Started 2026-12-27 from `main` after #65, at the owner's request (Q42: "earn and store them from now on, but the owner decides when customers see them"). Choices to confirm: OPEN_QUESTIONS Q42 "Built (Phase 14.10)".
- [x] Migration `20261227100000_points_ledger.sql`: `points_ledger` (one earn row per delivered order, one reverse row per refund, never edited; RLS: admins read, no client reads or writes), `orders.points_recorded_at` with a small index for the job, and the `points` settings row (1 point per ₱10 of items, Silver 500, Gold 1,500) with its switch off
- [x] `PointsService` in `packages/core/src/points`: earning on the item subtotal, reversal in proportion to the money refunded (running total, so partial refunds that add up to the whole take back exactly what was earned), tiers; runs in the background job after rewards; the first runs after deploy fill in every past delivered order with the same code, so backfilled totals match live earning
- [x] Settings page: "Points and tiers" card with the **Launch points** switch, the three numbers and the totals so far (points, customers, Silver, Gold, past orders still to record)
- [x] Customer app, only once launched: points and tier on Account, a points card on Rewards, `GET /api/rewards/points` (404 until launched)
- [x] Tests ([#70](https://github.com/Klik-Go/delivery-services/pull/70)): Vitest (rules, service, job, schema, routes), DB tests (constraints, RLS read and write, switch off by default, adapter against local Supabase), Cucumber `features/retention/points.feature` (earn, refund, backfill, launch), Playwright `e2e/points.spec.ts` (Settings card, Pixel 7 and desktop, no serious accessibility violations)
- [ ] Owner: merge, approve the production database deploy, set the numbers (Q42), then turn on Launch points when ready; BUSINESS.md gets the rewards rule once the numbers are set; native-speaker check of the new fil strings

Next: owner review of the 14.10 PR.

### Phase 14.2f — Redesign: the console's tool pages (branch `claude/project-thread-tg70am`, from `main`)
Started 2026-12-27 at the owner's request (the "Redesign the six older More tools pages" card). The six pages the admin canvas has no slot for (OPEN_QUESTIONS Q40, "More tools") still used the pre-redesign layout. Choices to confirm: OPEN_QUESTIONS Q49.
- [x] Screens: Support messages, Low ratings, Invites, System status, Pilot KPIs and Settings now use the records kit (`RecordHeader`, `KpiGrid`, `RecordTabs`, `SearchBox`, `RecordList`, `Pagination`, `RecordDrawer`, `FormDialog`, `useToast`): four headline figures each, tabs with counts, search, a table on the desk and cards on phones, light and dark. Closing a support message or a low rating moves into the details drawer; creating codes and inviting the waitlist move into form dialogs; Settings gets a search, an "On this page" index on the desk and one card per setting with its own Save.
- [x] No API, service or database change: the pages read the same routes as before. Their lists come whole, so tabs, search and pages are worked out in the browser (`components/console/tool-lists.ts`, unit-tested).
- [x] Old components removed (`ticket-queue`, `support-inbox`, `invites-console`, `system-status-view`, `kpi-dashboard`, `settings-admin`).
- [x] Text: new `ConsoleTools` strings in English and Filipino.
- [x] Evidence: Vitest `tool-lists.test.ts`; Cucumber `features/admin/console-tools.feature`; Playwright `e2e/console-tools.spec.ts` (Pixel 7 + desktop, axe on all six pages in light and dark, settings search and save, waitlist dialog, coordinator refused Invites and Settings) and the updated `support`, `retention`, `pilot`, `hardening` and `ops-console` specs; screenshots `docs/screenshots/phase-14-tools-*.png`.
- [ ] Owner: confirm Q49; native-speaker check of the new `fil` strings (`ConsoleTools`).

Merged in #68 on 2026-12-27; the owner items above stay open. The Settings page's Points and tiers card (14.10) moved into this screen in #70.

### Phase 14.9 — Monthly statement download (branch `claude/project-thread-s5yvyx`)
Started 2026-12-27 from `main` after #65 (owner answer to Q42, 2026-12-18: "yes, a PDF per month"). Choices to confirm: OPEN_QUESTIONS Q42 "Built (Phase 14.9)".
- [x] `StatementService` in `packages/core/src/activity/statement-service.ts`: the signed-in customer's own movements for one Manila month (no customer id in the request), any of the six months Transactions shows; totals come from the same `monthTotals()` the screen uses, so they can't disagree
- [x] `PdfStatementRenderer` (A4 portrait, `pdf-lib` Helvetica, amounts as "PHP 1,234.50"): the month's totals (paid with tips, rider tips, refunded, reward savings, net paid), then every movement with date, order code, store, type, payment method and status; pending and failed lines listed, not totalled
- [x] `GET /api/transactions/statements/:month` (`YYYY-MM`, zod-checked) sends the PDF as an attachment, `private, no-store`
- [x] Transactions screen: a **Statements** card with "Download statement" on each of the six months (en + fil)
- [x] Tests: Vitest (`statement-service.test.ts`: totals equal the screen's month, Manila month edges, the six-month window, other customers never read; `pdf-statement-renderer.test.ts`; route test: attachment, guest 401, bad month 400, another customer gets their own empty statement; `StatementMonthSchema`), Cucumber (`features/customer/inbox-and-transactions.feature`: statement totals match Transactions, another customer's statement shows none of Mika's orders, a guest is asked to sign in), Playwright (`e2e/statements.spec.ts`: downloads one on Pixel 7 and desktop, reads its totals, no serious accessibility violations). Sample: `docs/screenshots/phase-14-9-statement-sample.png`
- [ ] Owner: review and merge; confirm the Q42 statement choices; native-speaker check of the four new fil strings

Merged in #67 on 2026-12-27; the owner items above stay open.

### Phase 14.8 — Hide phone numbers typed into chats (branch `claude/project-thread-71knkn`)
Started 2026-12-20 from `main` after #63, at the owner's request (Q44, 2026-12-18: "hide phone numbers in chats: yes"). Choices to confirm: OPEN_QUESTIONS Q44 "Built (Phase 14.8)".
- [x] `maskPhoneNumbers()` in `packages/core/src/chat/phone-mask.ts`: Philippine mobiles (`09…`, `+63…`, `63…`, `9…`) and landlines with their area code, spaced, dashed, dotted, slashed or bracketed; keeps the network prefix or area code and the last two digits (`0917 ••• ••67`)
- [x] `ChatService` masks on every read for everyone but the sender (thread and Chats tab preview) and flags `numberHidden`; the chat screen shows "Phone number hidden from the other side" under the sender's own message and "Phone number hidden for privacy" under the other side's
- [x] Migration `20261220090000_chat_body_server_only.sql`: signed-in users keep their RLS-scoped read of `chat_messages` without the `body` column, so the raw text can't be fetched around the BFF; `LATEST_MIGRATION` bumped (Prisma schema and ERD unchanged)
- [x] Tests ([#64](https://github.com/Klik-Go/delivery-services/pull/64)): Vitest (`phone-mask.test.ts` over number formats and false matches such as order codes, prices, dates, plates and payment references; `chat-service.test.ts` for who sees what), DB test (`rls-visibility`: message text denied to customer, rider, store and admin tokens), Cucumber (`features/chats/chats-and-calls.feature`: the customer types their number and the rider sees it masked), Playwright (`e2e/chats.spec.ts`: both notes, light and dark, no serious accessibility violations)
- [x] Q26 line in OPEN_QUESTIONS.md now says the owner confirmed 3 missed confirms in 7 days
- [ ] Owner: merge, approve the production database deploy, confirm the Q44 choices (local numbers without an area code stay readable); native-speaker check of the two new fil strings

Next: owner review of the 14.8 PR.

### Phase 14.11 — Beta tester numbers (branch `claude/project-thread-5u6w6f`, parallel session)
Started 2026-12-19 at the owner's request ("create a module on admin dashboard where I can manage those numbers… as part of beta testing"), from `main` after #58 and #59. The owner chose "Beta list only" (Q47).
- [x] Migration `20261219120000_beta_testers.sql`: `beta_testers` (RLS, server-only writes, removal kept as history, one active row per number, erased with the account) and the `beta_list_only` switch, off
- [x] `BetaTesterService` and `BetaListGate` in `packages/core` (full admins only, audited with the last four digits); the test-code sign-in asks the gate before it finds, creates or confirms an account
- [x] Console page `/admin/beta-testers` (People and access → Beta testers): the switch, an add form, the list with remove (confirmed), and customers not on the list with Add
- [x] Tests: Vitest (service, gate, sign-in with the list, schemas, routes), DB tests (RLS read and write, constraints, erase), Cucumber `features/admin/beta-testers.feature`, Playwright `e2e/beta-testers.spec.ts`
- [ ] Owner: merge, approve the production database deploy, add the numbers already testing, then turn on Beta list only; native-speaker check of the new fil strings

Next: owner review of the 14.11 PR.

### Phase 14.7 — A ready-made role for each console module (branch `claude/project-thread-u3vtx5`, parallel session)
Started 2026-12-18 at the owner's request (Q45: "one control per module"), from `main` after #57. Choices to confirm: OPEN_QUESTIONS Q45 "Built (Phase 14.7)".
- [x] Migration `20261219100000_module_roles.sql`: `console_roles.module` (unique; its check pins the role to Admin and to every permission of its section), 12 seeded roles from Orders admin to Activity logs admin, a trigger that refuses editing, archiving or deleting them, and a rename to "… (custom)" for any custom role that already had one of the names; Prisma schema, ERD and `LATEST_MIGRATION` updated
- [x] `MODULE_ROLE_NAMES` and `modulePermissions()` in `packages/types`; the Roles service lists the ready-made roles under Built-in and refuses changing them; the Users screen offers them first
- [x] New guard: someone narrowed by a console role only gives, changes or takes away access within their own permissions (`canHandOut`, `grantReach`), so a Users admin can't make a full admin and a Roles admin can't fill a role with permissions they lack
- [x] Roles screen: "Ready-made" pill, read-only drawer with a note, names in English and Filipino
- [x] Tests ([#58](https://github.com/Klik-Go/delivery-services/pull/58)): Vitest (permission helpers, roles and users services, the console gate for every module role over every `/api/admin` route and page), DB tests (the 12 roles match `MODULE_ROLE_NAMES`; changes refused), Cucumber (`features/admin/console-access.feature`: Riders admin, read-only roles, Users admin can't invite a full admin), Playwright (`e2e/console-access.spec.ts`)
- [x] Q26 recorded: the owner confirmed 3 missed confirms in 7 days
- [ ] Owner: approve the production database deploy after merge; confirm the Q45 choices; native-speaker check of the new fil strings

Next: owner review of the 14.7 PR.

### Phase 14.6 — Business settings (branch `claude/project-thread-0z55d5`, parallel session)
Started 2026-12-18 at the owner's request ("Start Phase 14.6"), from `main` after #56. Every value is editable on the existing admin Settings page (no new module), saved as a `feature_flags` row, checked by its zod schema and audited with the old and new values.
- [x] Settings groups with labelled fields in pesos, minutes, seconds and percent: order times (confirm, prep, pickup, ride, delivery target), store confirm timers, unpaid online orders, dispatch and rider pay, rider coaching, stores (default commission, strike count and window), Pabili, KYC retention, invite-only and pilot scope
- [x] Migration `20261218200000_business_settings.sql`: new rows `order_times`, `unpaid_orders`, `rider_coaching`, `stores`; unpaid online orders cancel after the admin's minutes (default **25**, 5–29); the confirm timer now tells the store and coordinators the minutes the admin set, and alerts the zone's coordinators once when a store reaches its strikes (no fee during the pilot)
- [x] `IBusinessSettings` port (core) with `PrismaBusinessSettings` (10-second cache, cleared on save) and an in-memory fake; the console's delivery target, SLA colours and coaching rule, the default commission on approval, and the order-notification minutes now read it
- [x] Merchants screen and export: missed orders in the strike window, marked when a store is at or over the count
- [x] Tests ([#57](https://github.com/Klik-Go/delivery-services/pull/57)): Vitest (types, core services, notifications), DB tests (`order-lifecycle`, `checkout`, `console-records`, `ops-repositories`), Cucumber `features/admin/settings.feature` (delivery target, unpaid-order wait and its 29-minute cap)
- [x] Owner confirmed the strike count: 3 missed confirms in 7 days (Q26, 2026-12-18)
- [ ] Owner: native-speaker check of the new fil strings

Merged to `main` in #57 (2026-12-18).

### Phase 14.5 — Support messages (branch `claude/project-thread-lsw82z`, parallel session)
Started 2026-12-18 at the owner's request ("the messages from contact support page save them into spreadsheets", built into KlikGo), from `main` after #54. Choices and the owner's Google setup: OPEN_QUESTIONS Q46.
- [x] Database: `support_messages` with RLS (the sender, the zone's coordinator and admins read, with a second factor for staff; only the server writes), enums `support_topic`, `support_message_status`, `support_sheet_copy`, messages erased with the account; RLS visibility/write tests and `support-messages.db.test.ts`, Prisma schema, ERD and `LATEST_MIGRATION` regenerated
- [x] `SupportService` (send with a 5-an-hour limit, only about the customer's own orders; console inbox scoped by zone; resolve and "copy again", both audited) with fakes and unit tests
- [x] Google Sheet copy: `GoogleSheetsSupportSheet` (service-account JWT signed with Node's crypto, no new dependency; values written as plain text, first name only) and `UnconfiguredSupportSheet` (off until `GOOGLE_SERVICE_ACCOUNT_JSON` and `SUPPORT_SHEET_ID` are set)
- [x] BFF: `GET`/`POST /api/support/messages`, `GET /api/admin/support`, `POST /api/admin/support/[messageId]/resolve`, `POST /api/admin/support/[messageId]/copy-again` (console rules `orders.view` / `orders.edit`)
- [x] Customer: Get help is now the in-app form (topic chips, order picker prefilled from an order's Get help, message, 911 line, signed-out, loading, error, offline and sent states, "Your messages"); the old help page web view moved to `/support/help`
- [x] Console: Support messages inbox (To answer / Done, customer name and number, order link, Sheet status, mark done with a note, copy to the Sheet again) under More tools
- [x] Evidence: see [#55](https://github.com/Klik-Go/delivery-services/pull/55) (Vitest, DB tests, Cucumber `features/customer/support-messages.feature`, Playwright `e2e/support.spec.ts`)
- [ ] Owner: create the Google service account and Sheet, add the keys in Vercel (Q46); native-speaker check of the new fil strings

Next: owner review of the 14.5 PR and Q46.

### Phase 14.4 — Chats and masked calls (branch `phase-14-chats-calls`, parallel session)
Started 2026-12-17 at the owner's request, from `main` after #51 merged, in parallel with 14.2c (admin session). Both sessions mark their own items here and keep the other session's entries when merging.
Source: the owner-approved customer canvas (Chats tab, chat with the store, chat with the rider, masked call). Choices and gaps: OPEN_QUESTIONS Q44.
- [x] Database: `chat_messages`, `chat_reads` and `call_requests` with RLS (the order's customer, its store team, its rider, coordinators and admins read; only the server writes), enums `chat_channel`, `chat_side`, `call_request_status`, a Realtime `chat` event on the order, store and rider topics, messages erased with the account and purged 30 days after the order closes (`purge-old-chats` cron); RLS visibility/write tests, Prisma schema, ERD and `LATEST_MIGRATION` regenerated
- [x] `ChatService` (two conversations per order: customer ↔ store and customer ↔ rider; only the order's own people take part; the rider chat opens once a rider has the job; chats close 24 hours after the order ends; 500-character messages; unread counts and read marks) and `CallService` (private calls customer ↔ rider through an `ICallBridge` port; numbers never leave the server; every request recorded without a number), with fakes and unit tests
- [x] Notifications: new messages alert with the order code only, never the message text (customer: push + inbox; store and rider: push)
- [x] BFF: `GET /api/chats`, `GET /api/orders/[orderId]/chats`, `GET`/`POST /api/orders/[orderId]/chats/[channel]`, `POST /api/orders/[orderId]/chats/[channel]/read`, `POST /api/orders/[orderId]/call`
- [x] Customer: Chats tab with unread badge (signed in), chat list with empty, loading and couldn't-load states, chat screen (order strip, quick replies, live updates with a polling fallback, closed state with Get help), contact panel on the order screen (Message the store, Message your rider, Call your rider) and the call sheet
- [x] Store and rider: "Message the customer" on the order board and the rider job, the same chat screen, and "Call the customer" for riders
- [x] Private calls: `UnconfiguredCallBridge` by default ("calls are not switched on yet"); `CALL_BRIDGE=fake` outside production for tests. No calling provider is connected (owner decision, Q44)
- [x] Evidence: Vitest (core chat 25, adapters, web route tests; all unit tests passing locally with coverage), DB tests (292 passing locally), Cucumber `features/chats/chats-and-calls.feature` (4 scenarios passing locally), Playwright `e2e/chats.spec.ts` (Pixel 7 + desktop, axe light + dark for the Chats tab and the store chat; runs in CI); `next build` passes locally
- [ ] Owner: choose a calling provider (Q44); native-speaker check of the `Chat` fil strings

Next: owner review of the 14.4 PR and Q44.

### Phase 14.3 — Redesign: customer app (branch `phase-14-customer-app`, parallel session)
Started 2026-12-16 in a second session at the owner's request, in parallel with 14.2 (admin console, other session). Based on `main`; both sessions mark their own items here and keep the other session's entries when merging.
Source: the owner-approved customer canvas (18 screens, light default + dark, with their states). Choices and gaps: OPEN_QUESTIONS Q42.
- [x] Data for the new screens: `InboxService` (in-app notifications, unread count, mark read) and `TransactionService` (payments, refunds and reward savings; six months of spending in Manila months, integer centavos) with Prisma repositories, fakes and `GET /api/notifications`, `POST /api/notifications/read`, `GET /api/transactions`
- [x] App bar: logo + wordmark, "Deliver to" address row, inbox bell with unread dot, cart badge; bottom tabs with the purple pill (Orders tab also covers Transactions, Account covers Rewards)
- [x] Home: greeting card on MagicRings (text never on the rings), live order card with the six-step bar, categories (+ Pabili), offers rail; no-address, outside-our-area and no-stores states
- [x] Notifications: All / Orders / Account filters, unread marks, mark all as read, older pages, push opt-in; loading, empty ("All caught up") and couldn't-load states
- [x] Transactions: this month's spent / saved / refunded / tips (count-up), spending as a purple + sky bar chart ↔ table (same numbers), All / Payments / Refunds / Rewards / Tips, detail sheet with a link to the order; loading, nothing-yet and couldn't-load states; Orders ↔ Transactions tabs
- [x] Support: every "Get help" opens `/support`, the KlikGo support page in an in-app web view with Done, "Open in your browser" and a "Call 911 first" line; loading, offline and not-set-up states; `NEXT_PUBLIC_SUPPORT_PAGE_URL` (https only; placeholder until set); CSP `frame-src` allows only that origin. No support forms, tickets or prefill (none existed in the customer app)
- [x] Tracking: status card with live pulse, six-step progress in a panel, delivery PIN, free-cancel note, Get help, loading and error states (rider chat and masked call buttons are 14.4)
- [x] Account: profile (masked number), rewards and referral code, Ordering (addresses, Pabili, Orders and transactions, Rewards), Preferences (Appearance, Light first; Notifications), Support and legal (Help opens the support page), data download and delete
- [x] Route error boundary and floating offline notice for every customer screen
- [x] Sign in: English / Filipino switch (kept in the `NEXT_LOCALE` cookie), +63 mobile field, terms and privacy line, "Sent to 0917 …" with Change number, visible 6-digit code label and a resend countdown
- [x] Search: rounded search box, recent searches (remove one or clear all), "Look in" category chips, All / Dishes / Stores tabs with a count, filters sheet (sort, category, free delivery, open now); loading, offline, couldn't-load and no-match states (no match offers Pabili when it is on)
- [x] Store menu: compact header (thumbnail, rating, arrival time, delivery fee, distance, open now or closed banner) without the large hero photo, which also brings the store page back over the Lighthouse 85 bar; purple pill category tabs, add cue on each dish, clearer cart bar
- [x] Cart: back to the store, Clear, quantity stepper (bin at 1), "Add more from {store}", summary card, sticky "Go to checkout {total}"; loading, empty (Browse stores / Order again), no-address, couldn't-price, changed-items and not-deliverable states
- [x] Checkout and Payment: checkout in cards (address, When, payment method rows with icons, promo, tip chips, summary with the cancel rule), offline note that holds Place order; the order screen shows the payment step: waiting for the wallet, confirming after return, receipt once paid, and "didn't go through" with a retry (`paymentStage` in `src/lib/payment-stage.ts`, unit tested)
- [x] Orders: In progress cards with Track, Past orders with All / Delivered / Cancelled chips, status pills, Rate or Rated, Order again; loading, empty and couldn't-load states
- [x] Add address: rounded place search, map in a panel, "Use my current location" with a drag hint, Home / Work / Other label chips, default-address switch, sticky Deliver here; outside the area shows the waitlist with "Pick another spot"
- [x] Pabili: intro card, card sections (where to buy, list, spending limit with ₱500 / ₱1,000 / ₱2,000 chips, deliver to, fees), skip-if-unavailable note, no-address state
- [x] Evidence: Vitest (core 603, web 102, ui 23 passing locally), Cucumber `features/customer/inbox-and-transactions.feature` (3 scenarios passing locally), Playwright `e2e/customer-app.spec.ts` (Pixel 7 + desktop, axe light + dark for sign in, search, store, cart, orders, address, inbox, transactions, support and account; screenshots via `E2E_SCREENSHOT_DIR`; runs in CI); existing customer, checkout, retention and Pabili specs keep their selectors; `next build` passes locally
- Chats inbox, chat with the store, chat with the rider and masked calls: Phase 14.4 (not in this PR).

All 18 canvas screens are built on this branch (the owner chose to add the remaining nine to PR #51 on 2026-12-16). Next: owner review of PR #51 and Q42, a native-speaker check of the `CustomerApp` fil strings, then 14.4 chats and masked calls.

### Phase 14.2e — Redesign: Reports with scheduled reports (branch `phase-14-admin-reports`, from `main`)
Source: admin canvas screen "Reports" (desktop + phone, light + dark). Choices: OPEN_QUESTIONS Q48.
- [x] Migration `20261219200000_scheduled_reports.sql`: `report_schedules` (report, format, daily / weekly / monthly at a Manila hour, area, recipients, pause, stop), `report_runs` (period, status, row count, file, recipients told) and the private `reports` bucket (CSV / Excel / PDF, 10 MB); four enums with parity; RLS (admins read, only the server writes) with visibility / write tests and rows in the test world; Prisma schema and ERD regenerated, `LATEST_MIGRATION` bumped.
- [x] Core: `ConsoleReportsService` (list with KPIs, schedule, edit / pause / resume, stop / restore, run now, download, audited CSV export), the six report definitions, Manila period rules (`report-periods.ts`), the CSV writer, `runDue` and `purgeExpired` for the background job (`BackgroundJobs` now makes due reports and deletes files after 90 days), the `report_ready` notice (push + in-app); fakes and unit tests (report modules 94–100% lines).
- [x] Adapters: `PrismaReportSchedules` (claims due schedules with `FOR UPDATE SKIP LOCKED`), `PrismaReportRuns`, `PrismaReportDirectory`, `PrismaReportData` (the six read models), `SupabaseReportFiles`, `XlsxReportRenderer` (`fflate`) and `PdfReportRenderer` (`pdf-lib`); DB tests against the seeded database, renderer unit tests.
- [x] BFF: `/api/admin/console/reports` (GET, POST, export, recipients, run, `runs/[runId]/download`, `[scheduleId]` PATCH, `[scheduleId]/runs`, stop, restore), each in `API_RULES` (Reports View / Create / Edit / Delete). Downloads stream from the private bucket with `Content-Disposition: attachment`.
- [x] Screen: `/admin/reports` (KPIs, the six report cards with Run now and Schedule, tabs, search and filters, drawer with recent runs and downloads, schedule form, Run now dialog, stop / restore); the rail's Reports item now opens it, and Pilot KPIs stays at `/admin/kpis`. A "Report ready" notice opens the schedule's drawer (`?schedule=`).
- [x] Evidence: Cucumber `features/admin/console-reports.feature` (7 scenarios; full suite passing locally); Playwright `e2e/console-reports.spec.ts` (Pixel 7 + desktop, axe on list, form, drawer, run dialog and dark; schedule → background job → download Excel; run now → download PDF; stop → restore; coordinator refused); screenshots `docs/screenshots/phase-14-reports-*.png`.
- [ ] Owner: confirm Q48; native-speaker check of the new `fil` strings (`ConsoleReports`, the new `ConsoleLogs` actions and entities).
- [ ] Later: email delivery when a provider is connected (Q14); report files in Filipino.

Next: owner review of this PR and Q48.

### Phase 14.2d — Redesign: access (branch `phase-14-admin-access`, from `main`)
Source: admin canvas screens "Users", "Roles and permissions" and "Activity logs" (desktop + phone, light + dark). The owner chose roles that only narrow Admin or Coordinator, and to split Reports into 14.2e. Choices: OPEN_QUESTIONS Q45.
- [x] Migration `20261218100000_console_roles.sql`: `console_roles` (name, base Admin or Coordinator, permission list checked against the base, archive), `user_roles.console_role_id` and `invites.console_role_id`, `audit_logs.ip`, `private.console_permissions()`; RLS visibility/write tests, a row in the test world; Prisma schema and ERD regenerated, `LATEST_MIGRATION` bumped.
- [x] Core: the permission model (`ConsoleAccess`, built-in permissions per role, a custom role can't go beyond its base), `ConsoleRolesService`, `ConsoleUsersService` (invite, edit, disable / enable, remove a role, reset two-step, resend invite, self and last-full-admin guards), `ConsoleLogsService` (levels, CSV), sign-in auditing in `StaffAuthService` / `MfaService`; fakes and unit tests (core 98.6% lines).
- [x] Adapters: `PrismaConsoleRoles`, `PrismaConsoleUsers`, `PrismaConsoleLogs`, `PrismaSignInAudit`, and the staff account gateway's sign-in link and authenticator reset; DB tests against the seeded database.
- [x] BFF: `/api/admin/console/roles` (GET, POST, export, `[id]` PATCH, activity, archive, restore), `/api/admin/console/users` (GET, invite, export, assignable roles, `[id]` PATCH, activity, disable, enable, reset-two-step, resend-invite, `grants/[id]/remove`), `/api/admin/console/logs` (GET, export). One gate (`consoleGate` in `runRoute`) checks every `/api/admin/*` route against `API_RULES`.
- [x] Screens: `/admin/users` (replaces `/admin/staff`, which now redirects), `/admin/roles`, `/admin/logs`, with rail items; the rail, pages and create / edit / delete buttons on the other console screens follow the viewer's permissions.
- [x] Evidence: Cucumber `features/admin/console-access.feature` (7 scenarios; full suite passing locally); Playwright `e2e/console-access.spec.ts` (Pixel 7 + desktop, axe on list, drawer, form and dark; a narrowed admin sees only promo codes and is refused orders, then a disabled one is refused everything); screenshots `docs/screenshots/phase-14-{users,roles,logs}-*.png`.
- [ ] Owner: confirm Q45; native-speaker check of the new `fil` strings (`ConsoleAccess`, `ConsoleUsers`, `ConsoleRoles`, `ConsoleLogs`, the two new rail items).
- [ ] Later: hide the drawer buttons on the older screens for narrowed roles (the server already refuses them); an email provider for invites.

Next: 14.2e Reports with scheduled reports, after review.

### Phase 14.2c — Redesign: catalog and coverage (branch `phase-14-admin-catalog`, from `main`)
Source: admin canvas screens "Product tags", "Promo codes", "Allowed areas" (desktop + phone, light + dark). How each Create / Edit / Delete maps to the business rules: OPEN_QUESTIONS Q43.
- [x] Migration `20261217100000_product_tags_and_areas.sql`: `product_tags` (cuisine / dietary / category / badge, eight colours, visibility, archive) and `menu_item_tags` (store members tag their own items with live tags), RLS visibility/write tests, a row in the test world; zones gain `city`, `region` and `launches_on`. Prisma schema and ERD regenerated, `LATEST_MIGRATION` bumped, enum parity added.
- [x] Core: `ConsoleTagsService`, `ConsolePromosService`, `ConsoleAreasService` (admins change; coordinators read their own areas), `promoStatus` / `areaStatus` rules, "Recent activity" from the audit log, audited CSV exports; fakes and unit tests (services ≥ 90% lines).
- [x] Prisma read models (`PrismaConsoleTags`, `PrismaConsolePromos`, `PrismaConsoleAreas`, `PrismaEntityActivity`) with DB tests against the seeded database.
- [x] BFF: `/api/admin/console/tags` (GET, POST, export, `[id]` PATCH, archive, restore), `/api/admin/console/promos` (GET, export, `[id]` PATCH, pause, resume, activity; create stays `POST /api/admin/promos`), `/api/admin/console/areas` (GET, POST, export, map, `[id]` PATCH, pause, resume, activity).
- [x] Screens: `/admin/tags` (new rail item under Catalog and marketing, admins), `/admin/promos` (records screen replaces the old promo form), `/admin/zones` (Allowed areas: coverage map, list, add with a drawn outline; the zone editor for outlines, fee rules and coordinators moved to `/admin/zones/manage`, linked as "Outlines and fee rules").
- [x] Design system: eight `tag-*` swatch tokens (light + dark, 3:1 graphic contrast tested); the confirm dialog has a "safe" tone for restore / resume; row actions take a hold icon (archive, pause) in place of the bin; console maps stay under the phone tab bar.
- [x] Evidence: Cucumber `features/admin/console-catalog.feature` (6 scenarios; full suite 223 passing locally); Playwright `e2e/console-catalog.spec.ts` (Pixel 7 + desktop, axe on list, drawer, create form and dark; tag add → archive → restore, promo create → pause, coordinator read-only); screenshots `docs/screenshots/phase-14-{tags,promos,areas}-*.png`.
- [ ] Owner: confirm Q43; native-speaker check of the new `fil` strings (`ConsoleTags`, `ConsolePromos`, `ConsoleAreas`, the new `Records` activity keys).
- [ ] Later: the merchant menu screen to pick tags for an item (the database already lets store members tag their own items).

Next: 14.2d access and insight (Users, Roles, Reports, Activity logs), after review.

### Phase 14.2b — Redesign: admin operations (branch `phase-14-admin-operations`, stacked on 14.2a)
Source: admin canvas screens "Orders", "Sales", "Riders", "Merchants", "Payouts" (desktop + phone, light + dark). How each Create / Edit / Delete maps to the business rules: OPEN_QUESTIONS Q41.
- [x] Core console services (`ConsoleOrdersService`, `ManualOrderService`, `ConsoleSalesService`, `LedgerAdjustmentService`, `ConsoleRidersService`, `ConsoleMerchantsService`, `ConsolePayoutsService`) on ports with in-memory fakes and unit tests; shared paging, scope narrowing and audited CSV exports (`klikgo-<list>-<Manila date>.csv`, no phone or account numbers).
- [x] Migrations: `manual_adjustments` ledger account and the `ledger_adjustments` table (RLS: admins read all, store owners and riders read their own, only the server writes; each adjustment can be reversed once), RLS visibility/write tests, Prisma schema and ERD regenerated, `LATEST_MIGRATION` bumped.
- [x] Prisma read models for the five lists with DB tests against the seeded database.
- [x] BFF: `GET /api/admin/console/{orders,sales,riders,merchants,payouts}` (+ `/export`), `POST /api/admin/orders` (manual order), `GET /api/admin/orders/customer`, `POST /api/admin/sales/adjustments` (+ `/[id]/reverse`), `GET /api/admin/sales/parties`, `PATCH /api/admin/stores/[id]`, `POST`/`PATCH` on riders, `POST /api/admin/merchant-applications`.
- [x] Records kit (`components/console/records/`): header with Export CSV and Create, KPI grid, stage strip, tabs with counts, debounced search, filters, table (desktop) / cards (phone) with View / Edit / Delete, pagination, side drawer / bottom sheet, form and confirm dialogs with reasons, toasts.
- [x] Screens: `/admin/orders` (live board → `/admin/orders/live`), `/admin/sales` (new rail item, admins), `/admin/riders` (KYC queue → `/admin/riders/review`), `/admin/stores` (applications in "Pending review"; `/admin/merchants` redirects there), `/admin/finance` (admins: payouts list; coordinators: cash hand-in; weekly console → `/admin/finance/weekly`).
- [x] Evidence: Cucumber `features/admin/console-records.feature` (5 scenarios); Playwright `e2e/console-records.spec.ts` (Pixel 7 + desktop, axe on list, drawer, create form, dark; adjust-and-reverse and suspend-and-reactivate flows); screenshots `docs/screenshots/phase-14-{orders,sales,riders,merchants,payouts}-*.png`.
- [ ] Owner: confirm Q41; native-speaker check of the new `fil` strings (`Records`, `ConsoleOrders`, `ConsoleSales`, `ConsoleRiders`, `ConsoleMerchants`, `ConsolePayouts`).

Next: 14.2c catalog and coverage (Product tags, Promo codes, Allowed areas).

### Phase 14.2a — Redesign: admin console shell and dashboard overview (branch `phase-14-admin-console`, stacked on 14.1)
Source: admin canvas screens "Dashboard overview" (desktop + phone, light + dark). Choices and canvas items with no data source: OPEN_QUESTIONS Q40.
- [x] Core `ConsoleOverviewService` (+ `IConsoleOverviewQuery` port, fake, 10 unit tests): today vs the same hours of the same weekday last week (Manila days), delivery time vs the 30-min target, cancellation rate in points, lunch and dinner peaks, rider fleet split, areas where demand outruns riders (> 3 live orders per online rider, or orders with no rider), attention list; coordinators see only their zones and no payouts or promo codes.
- [x] Core `ConsoleSearchService` (+ port, fake, 5 unit tests) and `ConsoleSearchQuerySchema` (2–64 chars, no control characters): orders by code, merchants and riders by name, staff and promo codes for admins only; never matches or returns phone numbers or emails.
- [x] Prisma read models `PrismaConsoleOverview` and `PrismaConsoleSearch` with DB tests against the seeded database (scope narrowing, literal `%`/`_`, no contact details in results).
- [x] BFF: `GET /api/admin/overview`, `GET /api/admin/search?q=`.
- [x] `<ConsoleShell />`: 248px rail (logo + ADMIN chip, canvas groups with icons, user card with sign-out), top bar (breadcrumb, global search, theme toggle, attention bell); phone top bar, bottom tabs Home / Orders / Riders / Merchants / More, and a More sheet (native `<dialog>`) with the user card and every section. Replaces `DeskShell` + `ConsoleNav`.
- [x] `/admin` is the canvas overview (MagicRings hero, live counts, four KPI cards with sparklines, orders by hour, rider fleet, live orders table/cards, needs your attention); the live board moved to `/admin/orders`.
- [x] MagicRings hides its canvas when WebGL is off (Chrome drew a broken-canvas glyph).
- [x] Evidence: Cucumber `features/admin/console-overview.feature` (4 scenarios); Playwright `e2e/admin-console.spec.ts` (Pixel 7 + desktop, axe in light and dark); screenshots `docs/screenshots/phase-14-console-*.png`.
- [ ] Owner: confirm Q40; native-speaker check of the new `fil` strings (`Console`, `Overview`).

Next: 14.2b operations (Orders, Sales, Riders, Merchants, Payouts), stacked on this branch.

### Phase 14.1 — Redesign: design system, dark mode, MagicRings (branch `phase-14-design-system`)
Source: the owner-approved admin and customer canvases (2026-12). Plan: docs/REDESIGN.md "Phase 14". Conflicts with the old brand rules and the choices made: OPEN_QUESTIONS Q39.
- [x] Tokens: purple MagicRings layer (`magic-inner` `#A855F7` → `magic-outer` `#6366F1`, `aura`, `aura-strong`, `aura-wash`, `aura-ring`), chart pair `chart-purple` + `chart-sky`, `link`, `wordmark`, canvas palette for light, full `.dark` restatement; `tokens.ts` mirrors (`DARK_COLORS`, `themeColors()`, `MAGIC_RINGS`).
- [x] `tokens.test.ts` (94 tests): every contrast rule in both themes, buttons stay action blue and never purple, chart purple vs sky ΔE ≥ 25 under protan/deutan/tritan simulation (purple + indigo rejected).
- [x] Space Grotesk headings (`@fontsource/space-grotesk` 5.3.1, self-hosted); radii 12/16; aura focus ring; `shadow-aura`; `.spotlight`, `.lift`, `animate-sheet-in`, `animate-rise`, `animate-live-pulse` (all off under reduced motion).
- [x] Dark mode: `kg_theme` cookie read by the root layout (no flash, no inline script); Account → Appearance (Light first, then Dark); one-tap toggle in the admin, merchant and rider app bars.
- [x] `<MagicRings />` in `packages/ui` (WebGL2, idle-loaded, paused off-screen, still frame under reduced motion, off on software renderers and Save-Data, no inline styles) behind every `/auth/*` page (customer and staff sign-in) and the `/admin` overview heading; `<CountUp />`.
- [x] Performance budget: `pnpm lighthouse` now also audits `/auth/sign-in`: performance 98, accessibility 100, best practices 96 (store page 99/100/96, home 100/98/100). The first run without the software-renderer guard scored 71 (TBT 2.8 s), which is why the guard exists.
- [x] Dark-mode sweep of existing screens: link text → `link`, hard-coded whites and ramp tints → role tokens, app-bar hovers for the white bar.
- [x] Evidence: Cucumber `features/appearance/appearance.feature` (5 scenarios); Playwright `e2e/appearance.spec.ts` + `e2e/brand.spec.ts` (Pixel 7 + desktop, axe in light and dark); screenshots `docs/screenshots/phase-14-*.png`.
- [ ] Owner: confirm Q39 choices; native-speaker check of the new `fil` strings (Appearance, console eyebrow).

Next: 14.2 admin console, after review.

### Phase 0 — Foundations (branch `phase-0-foundations`)
Acceptance (docs/BUILD_PLAN.md §6):
- [x] `pnpm i && pnpm dev` runs. Verified locally: `/` 200, `/api/health` → `{"data":{"status":"ok"}}`.
- [x] `features/health.feature` passes in Cucumber (local: 7 scenarios / 35 steps passed, including `@db` against local Supabase) and Playwright (local: 16/16 on `mobile-pixel-7` + `desktop-chrome`).
- [x] CI green on the PR (lint, typecheck, unit, supabase start + migrate, cucumber, playwright, build): [CI run 41888290385](https://github.com/Klik-Go/delivery-services/actions/runs/41888290385) on `f0ab8cd`; CodeQL green, and the unpinned-action finding is fixed by installing pnpm via corepack.
- [x] Vercel preview deploys: project `delivery-services-web` (root `apps/web`) linked by the owner on 2026-11-05; the preview for [Klik-Go/delivery-services#3](https://github.com/Klik-Go/delivery-services/pull/3) reported **Ready**.
- [x] Security headers present: CSP with per-request nonce, HSTS, X-Frame-Options, Referrer-Policy (+ nosniff, Permissions-Policy, COOP). Covered by `features/security-headers.feature` and `apps/web/e2e/security-headers.spec.ts`.
- [x] No secrets in repo. `.env.example` has names only.

Deliverables:
- [x] pnpm workspace + Turborepo: `apps/web`, `packages/{core,adapters,db,types,config,ui}`
- [x] `supabase/` CLI config + first migration (PostGIS in `extensions`, pg_cron), verified with `supabase start` + `supabase db reset`
- [x] `CLAUDE.md` extended with BUSINESS.md §10.3–10.4 rules (composition root instead of NestJS DI)
- [x] `docs/ARCHITECTURE.md` (BFF diagram, request flow, roles, order state machine, folder map, testing strategy)
- [x] Vitest (85 unit tests, 99.5% line coverage; core threshold 90%), Cucumber.js (TS steps, world with API client + DB helper + browser), Playwright (Pixel 7 + desktop, axe a11y)
- [x] Security: nonce CSP in Node.js middleware (now `src/proxy.ts` on Next 16), static headers in `next.config.ts`, request id + pino JSON logger with PII redaction
- [x] GitHub Actions `ci.yml`, CodeQL, Dependabot, PR template
- [x] `.env.example` (names only) and README with local setup
- [x] Vercel project linked (owner, 2026-11-05)

### Phase 0.1 — Follow-up: latest toolchain + KGo brand (owner answers 2026-11-05)
- [x] Q2 "use what is up to date": Node 26 LTS, pnpm 12, Next.js 16 (middleware → `src/proxy.ts`), React 19.3, TypeScript 6.0, ESLint 10, Vitest 5, Prisma 7 (`prisma.config.ts` + pg adapter), Playwright 1.64, Supabase CLI 3, jsdom 30; Dependabot proposes majors (2-day cooldown). Exceptions in OPEN_QUESTIONS Q9.
- [x] Q5 branch naming: resolved (phase-N for phases; session branch allowed for follow-ups).
- [x] Q6: step-by-step GitHub settings checklist in OPEN_QUESTIONS Q6 (owner to apply).
- [x] Q7 brand: KGo logo and colours across tokens, `<BrandLogo />`, Lilita One wordmark, favicon, Apple/PWA icons, home page, docs (`docs/BRAND.md`).
- [x] All checks green locally on Node 26 (lint, typecheck, unit, Cucumber incl. `@db`, Playwright 22/22 incl. axe, build).
- [x] CI green on the PR: [CI run 41972124662](https://github.com/Klik-Go/delivery-services/actions/runs/41972124662) on `675b4d4` (Node 26, pnpm 12); CodeQL green.
- [x] Vercel linked; the preview for this PR deploys (Vercel bot: Ready).
- [ ] Owner: GitHub settings (Q6), pilot barangay (Q8).

### Phase 1 — Data model, migrations, RLS, seed (branch `phase-1-data-model`)
Acceptance (docs/BUILD_PLAN.md §6):
- [x] `supabase db reset` applies all 10 migrations and seeds cleanly (local; CI step "Supabase migrate").
- [x] RLS tests prove isolation per role: `packages/db/test/rls-visibility.db.test.ts` (who sees which rows, every table × customer, merchant owner/staff, rider, coordinator, admin, anonymous), `rls-writes.db.test.ts` (what each role may change) and `rls-coverage.db.test.ts` (RLS on for every table, a policy on every client-facing table, no anon write policy, no SECURITY DEFINER in `public`). Business scenarios in `features/privacy.feature`.
- [x] PostGIS "zone containing point" and "nearest available riders" return correct results: `packages/db/test/geo.db.test.ts`, `features/zones.feature`, `features/dispatch.feature`.

Deliverables:
- [x] SQL migrations (Supabase CLI) for every table in the plan: 33 tables, 21 enums, helper functions `zone_for_point`, `nearest_available_riders`, `private.has_role` (+ `is_admin`, `is_merchant_member`, `coordinates_zone`, `current_rider_id`).
- [x] Integrity in the database: order totals and line totals add up, legal status transitions only (+ `order_events` written for every change), balanced double-entry ledger, append-only history/ledger/audit, merchant inside its zone, zone radius per type, one accepted offer per order.
- [x] RLS policies per role + column-level grants (clients write only what they own; orders, payments, ledger and roles change through the server).
- [x] Storage: public `menu-photos`, private `rider-kyc` with folder-scoped policies.
- [x] Prisma schema mirrors the database (`db:pull`, drift check in CI).
- [x] Seed: placeholder pilot zone, 5 merchants with menus and options, 3 riders, customers, coordinator, admin, fee rules, feature flags.
- [x] ERD in `docs/ERD.md`, generated from the database (freshness check in CI).
- [x] CI green on the PR: [CI run 41977868740](https://github.com/Klik-Go/delivery-services/actions/runs/41977868740) on `f3dd370` (merged as Klik-Go/delivery-services#6).

### Phase 2 — Auth and RBAC per role (branch `phase-2-auth-rbac`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/auth/`):
- [x] A customer signs up with a phone OTP and lands on Home (`customer-otp.feature`, browser; `e2e/auth.spec.ts` on Pixel 7 + desktop).
- [x] A merchant invite → set password → enrol TOTP → `/merchant` (`staff-invite.feature`, browser; `e2e/auth.spec.ts`).
- [x] A rider can't open `/merchant` or `/admin` (403) (`access.feature`; `e2e/auth.spec.ts`).
- [x] OTP sends are rate-limited: 5/hour/phone and 20/hour/network (`otp-rate-limit.feature`; unit + DB tests).
- [x] Session refresh works (expired access token rotated by the proxy) and logout revokes (old cookies → 401, old refresh token rejected) (`session.feature`).

Deliverables:
- [x] Phone OTP via the Supabase Send-SMS hook (`/api/hooks/send-sms`, Standard Webhooks signature) → `SemaphoreSmsSender` (`ISmsSender`), `DevSmsSender` without a key; Supabase test OTP numbers for dev/tests.
- [x] Staff email + password + mandatory TOTP (AAL2 for `/merchant`, `/admin` and staff APIs).
- [x] Invite-only staff onboarding (`/api/admin/invites`, `/auth/confirm` token-hash links, `/auth/set-password`, `/auth/mfa`).
- [x] `AuthorizationService` in core; layout guards per surface; `requireUser` / `requireAction` for APIs; roles re-read from the database.
- [x] Postgres-backed `IRateLimiter` (`private.hit_rate_limit`, pg_cron cleanup).
- [x] `pnpm bootstrap:admin` (idempotent; `bootstrap-admin.feature`).
- [x] Auth screens: phone entry, 6-box OTP with resend timer, staff sign-in, set password, MFA enrol (QR + manual key) and verify; en + fil.
- [x] CI green on the PR: [CI run 41984983782](https://github.com/Klik-Go/delivery-services/actions/runs/41984983782) on `36ee8c5` (lint, typecheck, unit, Supabase + build + Cucumber + Playwright) and CodeQL clean.
- [ ] Owner: hosted Supabase auth settings and Vercel env vars (OPEN_QUESTIONS Q12, Q13).

### Phase 3 — Merchant onboarding and menu manager (+ AI menu import) (branch `phase-3-merchant-menu`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/merchant/`):
- [ ] An approved merchant creates 20 items with modifiers in under 15 minutes: **manual UAT by the owner**. The item editor stays open after each save (same category, focus on the name) to make this fast.
- [x] Photos stay under 200 KB WebP: the browser resizes to ≤1280 px WebP and steps quality down to ≤200 KB; the upload link is only issued for `image/webp` ≤ 200 KB; the `menu-photos` bucket itself refuses anything else (`menu-management.feature` uploads to the signed link and checks that a 300 KB file is refused; `storage.db.test.ts`).
- [x] AI import never publishes without merchant review: reading a photo returns drafts only; items are saved only by the separate confirm call (`menu-import.feature`, `MenuImportService` unit tests, `e2e/merchant.spec.ts`).
- [x] Staff of merchant A can't edit merchant B: 403 from the API, unchanged rows (`menu-management.feature`, `MenuService` unit tests, `PrismaMenuRepository` DB tests, RLS write tests).

Deliverables:
- [x] Public `/partners` application form with a pin on the map (Leaflet + OpenStreetMap), honeypot and 5/hour/network limit → `merchant_applications`; out-of-zone applications are kept ("We're not in your area yet").
- [x] Admin review at `/admin/merchants`: approve (commission %, founding partner = 0% for 90 days with `founding_commission_until`) creates the store (active, closed), the owner's account, role and invite link in one transaction (audited); reject with a reason.
- [x] `/merchant` dashboard (open/close toggle), `/merchant/settings` (weekly hours with lunch/dinner windows, holiday closures, prep time, COD, radius ≤ zone maximum; owner-only edits).
- [x] `/merchant/menu`: categories (drag or arrow-button reorder), items in ₱ → centavos, modifier groups/options, photos (client-side WebP compression → signed upload URL), sold-out toggle.
- [x] `/merchant/menu/import`: `IMenuParser` → `GeminiMenuParser` (structured JSON, zod-validated; model from `GEMINI_MODEL`), `FakeMenuParser` for tests; editable drafts with confidence; confirm → bulk insert.
- [x] Public store page `/stores/:slug` (and `/api/stores/:slug`).
- [x] Core: `MerchantOnboardingService`, `StoreSettingsService`, `MenuService`, `MenuImportService`, `StorefrontService` with ports and in-memory fakes; Prisma repositories tested against the local database.
- [x] CI green on the PR: [CI run 41995509468](https://github.com/Klik-Go/delivery-services/actions/runs/41995509468) on `c3bf622` (lint, typecheck, unit, Supabase + build + Cucumber + Playwright) and CodeQL clean.
- [ ] Owner: `GEMINI_API_KEY` in Vercel, paid tier before real merchant data (OPEN_QUESTIONS Q16).

### Phase 4 — Customer discovery, store page, cart (PWA) (branch `phase-4-customer-cart`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/customer/`):
- [x] Lighthouse mobile Performance ≥ 85 on the store page: `pnpm lighthouse` (`scripts/lighthouse-budget.mjs`, default mobile profile, simulated slow 4G) takes the median of 3 runs: `/s/aling-nenas-karinderya` 93 (runs 85/93/94, LCP 1.0 s) and Home 99 locally; it runs in CI after Playwright and uploads the HTML reports.
- [x] PWA installable on the store page: `e2e/customer.spec.ts` asks Chrome itself (`Page.getInstallabilityErrors`) after the service worker registers; the only error allowed is `in-incognito`, which every Playwright context is. (Lighthouse 12 removed its PWA category.) This test caught that streamed metadata put the store page's manifest link in `<body>`; fixed with `htmlLimitedBots: /.*/` in `next.config.ts`.
- [x] Adding from a second store prompts a cart replace ("Start a new cart?" with Keep / Start new): `cart.feature`, `cart-store.test.ts`, `e2e/customer.spec.ts`.
- [x] The cart's server re-price matches the UI: the cart shows only numbers from `POST /api/cart/quote` (`PricingService`, Phase 4 fee strategies), and e2e checks subtotal ₱120, delivery ₱39, small-order ₱20, total ₱179 for 2 × Kapeng Barako to Ayala Avenue, the same numbers `cart.feature` gets from the API.
- [x] An out-of-zone address shows "We're not in your area yet — join the waitlist": `serviceability.feature`, `e2e/customer.spec.ts` (Kapitolyo, Pasig → waitlist row saved).

Deliverables:
- [x] Address onboarding `/address`: GPS, pin map (move the map under the pin), Google Places autocomplete through `/api/geo/autocomplete` + `/api/geo/place` (session tokens, server key, 10-minute cache, 60/min/IP) when `GOOGLE_MAPS_API_KEY` is set; signed-in customers save the address with a required landmark and contact number. Guests' pin lives in an httpOnly `kg_loc` cookie (`PUT /api/location`).
- [x] Out of zone → waitlist (`waitlist_signups`, admin-only RLS, 5/hour/network).
- [x] Home feed rails (Order again, Near you, Under ₱100, Fast, Free delivery), category chips, featured promos (`promos.is_featured`), cached per zone for 60 s.
- [x] Search with filters (category, open now, sort) over Postgres full-text + trigram (`pg_trgm`), grouped by store, with recent searches.
- [x] Store page `/s/[slug]` (old `/stores/[slug]` redirects): hero, info strip (ETA, delivery fee, COD), opening status in Manila time, sticky category tabs with scroll-spy, item bottom sheet with modifier rules, sticky "View cart" bar.
- [x] Single-store cart (Zustand, persisted on the device) priced only by the server: delivery fee strategies (distance bands, zone base + per km), small-order and service fees, sold-out / removed / choice issues.
- [x] PWA: manifest, icons, hand-written service worker (shell + feed, offline page), offline banner, skeletons; images through `next/image` WebP.
- [x] Map tile provider configurable (`NEXT_PUBLIC_MAP_TILE_URL`, https only, origin added to the CSP).
- [x] Tests: 3 new features (Cucumber 70/70), core unit tests for pricing/feed/search/serviceability/addresses/places, repository DB tests, Playwright customer flows on Pixel 7 + desktop with axe checks (50/50). Screenshots: `docs/screenshots/phase-4-*`.
- [x] CI green on the PR: [CI run 42032573863](https://github.com/Klik-Go/delivery-services/actions/runs/42032573863) on `c347cbd` (lint, typecheck, unit, Supabase + build + Cucumber 70/70 + Playwright 50/50 + Lighthouse: store page 98, Home 100) and CodeQL clean.

### Phase 4.1 — Follow-up: deploy fixes and placeholder sign-in (branch `phase-4.1-launch-fixes`)
Owner report 2026-11-05: "Something went wrong" when saving a delivery address on the deployed site; and "for customers accept any PH number for the meantime and add a placeholder code to proceed".
- [x] `GET /api/health/ready`: database reachable and on this build's migrations (`LATEST_MIGRATION`, kept equal to the newest migration file by a unit test); 503 with the reason otherwise (`health.feature`, `e2e/health.spec.ts`, `ReadinessService` tests, `PrismaDatabaseProbe` DB test).
- [x] `.github/workflows/deploy-migrations.yml`: `supabase db push` to the hosted project on merge to `main` (dry run first; never the seed). Skips with a warning until the owner adds the secrets (OPEN_QUESTIONS Q13 step 7).
- [x] Placeholder sign-in code for customers while SMS is off (`PLACEHOLDER_OTP_CODE`; riders/staff refused; switches off when `SEMAPHORE_API_KEY` is set): `placeholder-otp.feature`, `PlaceholderPhoneSignIn` tests, Supabase adapter tests against local Auth (OPEN_QUESTIONS Q20).
- [x] Any Philippine mobile accepted (09xx and 08xx incl. DITO 0895–0898), with matching database checks (migration `20261110100000_ph_mobile_prefixes.sql`, `phone.db.test.ts`).
- [x] Owner: GitHub secrets + run "Deploy database migrations"; check `/api/health/ready`; set `PLACEHOLDER_OTP_CODE` in Vercel (owner confirmed 2026-11-06: "it worked").
- [x] Phase 4.1.1 fix (branch `phase-4.1.1-readiness-fix`): a database that has never been migrated now reads `outdated`, not `unreachable`. Production showed `42P01 relation "supabase_migrations.schema_migrations" does not exist`: the connection worked, but Postgres resolves every table name before running a query, so the single "if the table exists" query failed. Reproduced in `prisma-database-probe.db.test.ts` (table hidden in a rolled-back transaction).
- [x] Phase 4.1.2 (branch `phase-4.1.2-bootstrap-admin-workflow`): manual **Bootstrap first admin** workflow (`.github/workflows/bootstrap-admin.yml`) runs `pnpm bootstrap:admin` against the hosted project; validates inputs and secrets, masks the email, `production` environment gate. Owner: add `SUPABASE_SERVICE_ROLE_KEY` and `DATABASE_URL` GitHub secrets, run it, open the link, delete the run logs (OPEN_QUESTIONS Q13 step 8).
- [ ] Phase 4.1.3 fix (2026-12-19, owner report "users still cannot login"): the test code showed "Sign-in isn't available right now" for every number whose account was first created by asking for a code. That request (`signInWithOtp`) saves the account with the phone unconfirmed, and the hosted project refuses password sign-in for it (Supabase Auth log: `phone_not_confirmed`; local `config.toml` has `enable_confirmations = false`, so local tests never saw it). `SupabasePhoneAccountAdmin.rotatePassword` now also confirms the phone, since the shared code already stands in for the SMS check; reproduced red then green in `supabase-phone-account-admin.db.test.ts`. Merged in [#59](https://github.com/Klik-Go/delivery-services/pull/59); waiting for a sign-in on production to confirm.
- [ ] Phase 4.1.4 (2026-12-19, owner request: load the demo riders through CI like the demo stores, with one default code): **Load demo riders** also registers the ten demo rider numbers as Supabase test phone numbers with one code (`scripts/demo-rider-test-otp.ts`, Management API `config/auth`), keeping other test numbers; `hide` removes them. The code comes from the `DEMO_RIDER_TEST_CODE` secret, not an input, because the repository is public and run logs are readable. Merge helpers tested in `scripts/demo/test-otp.test.ts` (new `scripts` Vitest project). **Load demo data** now loads the demo riders too, with at least 2 online in every zone (Jessa Ebalo now starts online in San Marcelino; `scripts/demo/demo-riders.test.ts`). Owner: add `DEMO_RIDER_TEST_CODE` (and `SUPABASE_ACCESS_TOKEN` if missing), then run the workflow (docs/DEMO.md §4.2).
- [ ] Phase 4.1.5 fix (2026-12-19, owner report: customers saw "Too small: expected string to have >=3 characters" when saving an address): the address screen sent the form to `POST /api/addresses` with no check of its own, so a blank landmark (first field the schema checks, minimum 3 characters) came back as zod's default message, shown under the button with no field named. Address fields now share plain messages (`packages/types/src/address.ts`, also used by the checkout and Pabili address); the screen checks the form with the same schema before anything is sent (so a form that can't save no longer moves the delivery pin), shows each message beside its field, focuses the first one, and maps server `issues` back to fields. Rules unchanged (short real details like barangay "7", town "Pio", landmark "7-11" pass). Evidence: `address.test.ts`, `address-form.test.ts`, two new scenarios in `features/customer/serviceability.feature`, e2e step in `customer-app.spec.ts`. No database change. Tick once merged and checked on production.
- [ ] Phase 4.1.6 fix (2026-12-24, owner report: on Dec 23 a customer filled a cart and reached checkout before finding out the stores were closed). Closed stores now read the same from home to checkout: home shows "Stores near you are closed right now" with the earliest opening when every store near the pin is closed; store cards get an amber "Closed · Opens …" label and a Closed badge on the photo; the store page shows open/closed from the store's own hours even without a delivery pin (before, only with one) and one notice ("{store} is closed right now. Opens … You can still order for later today, from … / You can order once it opens."); while closed with no time left to schedule today the menu stays browsable but Add to cart reads "Closed now" and is off; the cart shows the same notice and "Store closed" in place of Checkout; checkout shows the notice at the top (the old grey line promised scheduling even when no slot was left) and "Store closed" on the button. The server already refuses an order at a closed store unless it is scheduled into one of today's slots (unchanged). Core: `orderWindow` (open state + first slot, honours the scheduled_orders switch) on the store page (`StorefrontService`) and cart quote (`CartQuote.firstSlot`), `earliestOpening` for home. Opening and slot times now read in 12-hour form ("Opens 5:00 PM", owner's choice) on cards, the store page, cart and checkout (`apps/web/src/lib/format-time.ts`). Also asked the same day: checkout lists available promo codes (the customer's unused vouchers, then featured promos for every store or this store) in a collapsible list under the promo field, each with Apply (`availablePromos`). Evidence: `geo-hours.test.ts`, `pricing-service.test.ts`, `menu-service.test.ts`, `available-promos.test.ts`, `format-time.test.ts`, `features/customer/closed-stores.feature`, two scenarios in `checkout.spec.ts`. Also, at the owner's ask to fix CI: the dependency audit was red on main for two high advisories; exact pnpm overrides `mysql2` 3.25.0 (via prisma) and `parse5` 8.1.1 (via jsdom) in `pnpm-workspace.yaml` clear them (5 moderate remain, below the audit level). No database change. New Filipino strings need a native-speaker check. Tick once merged and checked on production.

### Phase 5 — Checkout and payments (PayMongo + COD) (branch `phase-5-checkout-payments`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/checkout/`):
- [x] Double-tapping "Place order" creates one order: the browser sends one `Idempotency-Key` per checkout attempt; `orders(customer_id, idempotency_key)` is unique and the request hash refuses a reused key for a different cart (`CONFLICT`). Proven by `checkout.feature` (two parallel requests → same order, one row), `order-service.test.ts`, `order-repositories.db.test.ts`, `checkout.db.test.ts` and `e2e/checkout.spec.ts` (real double-click on Pixel 7 and desktop → 1 order).
- [x] A replayed webhook doesn't double-credit: every event is stored once in `webhook_events` before it is applied, and capture is conditional on the payment still being unpaid (`payments-webhooks.feature` "A replayed confirmation changes nothing": one capture in the ledger, answer `duplicate`; `payments.test.ts`; repository DB test).
- [x] A failed or expired payment leaves the order `awaiting_payment`; `pg_cron` job `cancel-unpaid-orders` (every minute) cancels it after 15 minutes as the system (`reason: payment_timeout`), marks the payment failed and releases the promo (`checkout.db.test.ts`, `payments-webhooks.feature`). A payment that arrives after that is refunded in full automatically (Cucumber + unit + DB tests). PayMongo's `payment.failed` is acknowledged and ignored on purpose (OPEN_QUESTIONS Q21).
- [ ] An e2e test in PayMongo test mode passes (ready, waiting for a test key): `packages/adapters/src/payments/paymongo.external.test.ts` and the **PayMongo test mode** workflow call PayMongo's real API with a test key (hosted GCash checkout for the exact total, page loads, status pending, refund refusal). It needs the `PAYMONGO_TEST_SECRET_KEY` secret (Q22) and has not run yet. The full browser flow runs on every PR against the local test checkout (`/dev/pay`), which sends PayMongo-format signed webhooks through the real verifier.
- [x] The ledger balances for every order: `LedgerService` refuses unbalanced transactions, a deferred DB trigger checks every `txn_id`, and `ledger.feature` / `payments-webhooks.feature` check each order's transactions sum to zero after capture, partial refund and late-payment refund.

Deliverables:
- [x] Single-screen checkout `/checkout`: address (label, landmark, contact number, notes; saved default prefilled), ASAP or a slot later today (30-minute slots in the store's Manila hours), payment method (only what the store and the configured gateways take), promo code, tip chips (₱10/20/50), server totals, sticky "Place order · ₱X". Order page `/orders/[id]` (status, payment, "Pay" again while unpaid; refreshes every 4 s until Phase 6 Realtime). Cart "Checkout" button enabled.
- [x] `OrderService.placeOrder` / `quoteCheckout` / `view` (re-price on the server, promo + tip, store open or valid slot, COD only where accepted, idempotent, payment started after the order row exists; a gateway outage answers `UNAVAILABLE` and the same key resumes).
- [x] `IPaymentGateway` with `PayMongoGateway` (hosted Checkout Sessions: GCash, Maya, card, QR Ph; refunds) and `CashOnDeliveryGateway`, chosen through `PaymentGatewayRegistry` (no switch on method names); `FakePaymentGateway` for tests and local dev.
- [x] Signed, idempotent webhook `POST /api/webhooks/paymongo`: HMAC-SHA256 over `t.rawBody` compared in constant time (`te` test / `li` live), 5-minute replay window, livemode must match, 401 on a bad signature, 503 while the secret is missing so PayMongo retries.
- [x] Ledger entries: capture = Dr gateway clearing (net) + Dr gateway fees, Cr customer deposits; refunds reverse from deposits. Settlement to merchant/rider/platform at delivery is Phase 7/10.
- [x] Refunds: `POST /api/admin/orders/[id]/refunds` (admin, or the zone's coordinator, with TOTP), full or partial, reserved before calling PayMongo so two clicks can never refund more than was paid; cash refunds are by hand. `refunds` table with RLS.
- [x] Migration `20261111100000_checkout_payments.sql` (order codes, idempotency, payment fields, refunds, `customer_deposits`, timeout job) with DB tests; Prisma schema + ERD regenerated.
- [x] Tests: Cucumber 94/94 (20 new), unit 378 (ordering services 94–100% lines), DB 150, Playwright 60/60 on Pixel 7 + desktop (8 new checkout runs with axe), Lighthouse store page 97 / Home 100. Screenshots: `docs/screenshots/phase-5-*`.
- [ ] Owner: PayMongo account, keys and webhook (Q22); legal/BSP check (Q23).

Merged in [Klik-Go/delivery-services#14](https://github.com/Klik-Go/delivery-services/pull/14). Owner 2026-11-06: PayMongo comes later; testing starts with cash on delivery.

### Phase 6 — Merchant order queue, lifecycle, notifications, SLA timers (branch `phase-6-order-lifecycle`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/orders/`):
- [x] Illegal transitions are rejected (unit tests for every pair): `order-state-machine.test.ts` checks all 100 status pairs × 8 actors against a hand-written rulebook (conflict when the change does not exist, forbidden for the wrong actor); the database guard repeats the check.
- [x] The merchant sees a new order in under 2 s locally: `e2e/order-board.spec.ts` opens the store's board (Realtime private channel `merchant:<id>`, "Live"), places a cash order in a second browser context and requires the card within 2,000 ms, on Pixel 7 and desktop.
- [x] An unacknowledged order is auto-cancelled at 180 s and the refund triggered: `pg_cron` `merchant-sla` (every 30 s) texts at 60 s, alerts the coordinator at 120 s and cancels at 180 s (`order-lifecycle.db.test.ts`, `merchant-sla.feature`); the paid case is refunded in full by the background job and the ledger balances.
- [x] The customer's tracking stepper updates live: the same e2e test accepts and marks ready on the store's board while the customer's order page (channel `order:<id>`) changes to "Being prepared" and "Ready for pickup" within 3 s without a reload.

Deliverables:
- [x] `OrderLifecycleService`: accept with prep time (accepted → preparing in one transaction), reject with reason, mark ready, cancel (customer until the store accepts; coordinator/admin later); conditional on the status read (`FOR UPDATE`), actor recorded on `order_events`, promo released, paid orders refunded.
- [x] Merchant board `/merchant/orders`: New / Preparing / Ready / Picked up, 3-minute countdown, prep chips 10/15/20/30, reject reasons, quick "sold out", Web Audio alarm until acknowledged (one tap to allow sound), live badge, polling fallback. Dashboard link.
- [x] Realtime: DB trigger → `realtime.send` on private topics; `realtime.messages` SELECT policy `private.can_follow_topic` (customer, store staff with TOTP, zone coordinator, admin; no INSERT); `/api/realtime/token` for the browser; clients refetch through the BFF.
- [x] Notifications: `NotificationService` + policy table; `WebPushSender` (VAPID, `web-push` 3.6.7), `SmsNotificationSender` (Semaphore/dev), `InAppNotificationSender`; push opt-in on the board; service worker `push`/`notificationclick`.
- [x] SLA escalation in SQL with thresholds in the `merchant_sla` feature flag; background jobs `POST /api/internal/jobs` (`CRON_SECRET`) called by `pg_cron` + `pg_net` with Vault secrets.
- [x] Customer order page: live stepper with times, ready-by estimate, rejection/cancellation reason, Cancel button while allowed.
- [x] Migration `20261112100000_order_lifecycle.sql` with DB tests; Prisma schema + ERD regenerated.
- [x] Tests: Cucumber 107/107 (13 new), unit 515, DB 168 (137 + 31 repository), Playwright 66/66 (6 new board runs on Pixel 7 + desktop with axe), Lighthouse store page 98 / Home 100. Screenshots: `docs/screenshots/phase-6-*`.
- [ ] Owner: Vault secrets + `CRON_SECRET`, VAPID keys, store phone numbers (Q25); penalty rule (Q26).

Merged in [Klik-Go/delivery-services#15](https://github.com/Klik-Go/delivery-services/pull/15).

### Phase 6.1 — Follow-up: demo data (branch `phase-6.1-demo-data`)
Owner request 2026-11-06: "Fill out all the data needed for a test demo."
- [x] `pnpm demo:data` (`scripts/demo-data.ts`, data in `scripts/demo/demo-data.ts`): 9 open stores with full menus in the three launch zones, fee bands for zones without any, promo codes DEMOKAIN / DEMOHATID / DEMO10, one owner account for all demo stores with a one-time set-password link; idempotent; `DEMO_ACTION=hide` suspends them.
- [x] Manual workflow **Load demo data** (`.github/workflows/demo-data.yml`, `production` gate, masked inputs).
- [x] `features/demo-data.feature`: every zone's demo stores open with full menus and cash on delivery, a San Fernando customer can price an order, reloading duplicates nothing, hiding returns 404 (Cucumber 109/109).
- [x] Demo walkthrough in OPEN_QUESTIONS Q28.
- [ ] Owner: run **Load demo data** with `action: load`.

### Phase 7 — Rider app, dispatch and live tracking (branch `phase-7-rider-dispatch`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/dispatch/`):
- [x] With 3 seeded riders the offer goes to the nearest online rider under their cash limit: `dispatch.feature` (Rosa nearest, Rico next, Rey pending approval never offered; Rosa skipped when the order's cash would take her over her limit; offline riders skipped). Unit tests in `dispatch-service.test.ts`.
- [x] A declined or expired offer cascades within 30 s: a decline re-dispatches at once; an offer past its 30 seconds expires on the next background run (every 10 seconds) and goes to the next rider (`dispatch.feature`, `dispatch-repositories.db.test.ts`). When nobody is left (or after 5 offers) the zone coordinator is alerted once and dispatch keeps trying.
- [x] The customer's map shows the rider moving, throttled: `e2e/rider-tracking.spec.ts` moves the rider's mocked GPS and the customer's map follows (positions every 7 s when moving, server keeps one per 4 s, the map refetches at most every 5 s), on Pixel 7 and desktop.
- [x] Location stops when offline or after delivery: the app stops watching GPS when offline and the server refuses positions from offline riders (409, `rider-flow.feature`, e2e); the customer's tracking hides the rider once delivered.
- [x] A delivery PIN is required above a configurable amount: the `dispatch` flag's `pin_threshold_centavos` (₱500.00); the PIN is issued by the database, shown only to the customer, checked by the server with 5 tries per 10 minutes (`rider-flow.feature`, `rider-dispatch.db.test.ts`).

Deliverables:
- [x] Core: `DispatchService` (offer, answer, tick), `IDispatchStrategy` → `NearestAvailableStrategy`, `IRiderPayRule` → `DistancePayRule` (₱35 + ₱10/km after 2 km, shown on the offer), `RiderService` (online switch, location, offers, arrived / picked up / delivered, settlement in the ledger, earnings), `TrackingService` (rider visible only while assigned, ETA), in-memory fakes; dispatch starts when the store accepts (or `lead_minutes` before ready, configurable).
- [x] Adapters: `PrismaDispatchRepository` (PostGIS `nearest_available_riders`, conditional offers and answers, rider transitions as the actor), `SupabaseDeliveryProofStorage` (private `delivery-proofs` bucket).
- [x] BFF: `/api/rider/{me,status,location,offers/current,offers/:id/accept|decline,job,jobs/:id/arrived|picked-up|delivered,earnings}`, `/api/orders/:id/tracking`; zod schemas in `packages/types/src/rider.ts`.
- [x] Rider PWA `/rider`: online switch, Screen Wake Lock, GPS every 7 s while moving (heartbeat every minute), offer card with countdown, pay and cash to collect, slide-to-confirm steps, Waze / Google Maps links, masked contact (call relay stub), PIN or photo proof, earnings and cash on hand; live over `rider:<id>`.
- [x] Customer order page: live map (Leaflet) with the rider and arrival estimate, delivery PIN for big orders.
- [x] Migration `20261113100000_rider_dispatch.sql` with DB tests; Prisma schema + ERD regenerated; `pg_cron` app jobs every 10 s.
- [x] Docs: ARCHITECTURE §4h (incl. PWA background-GPS limits and when to build an Expo rider app), OPEN_QUESTIONS Q29–Q31.
- [ ] Owner: rider sign-in on production needs SMS (Q30); confirm the rider pay rule (Q29).

Merged in [Klik-Go/delivery-services#23](https://github.com/Klik-Go/delivery-services/pull/23).

### Phase 8.1 — Follow-up: demo riders and demo accounts reference (branch `phase-8.1-demo-riders`)
Owner request 2026-11-15: "create another set of seeder with a placeholder data for riders demo purposes, then create a documentation regarding demo credentials per users and their data for reference".
- [x] `pnpm demo:riders` (`scripts/demo-riders.ts`, data in `scripts/demo/demo-riders.ts`): 10 invented riders in the three launch zones. Six are approved (four online next to the demo stores, two off shift), two applicants have placeholder KYC PDFs in the private bucket (one with the ID already accepted), one is suspended with a reason and one is on the coaching list. Idempotent: `load` resets the demo (KYC back to review) without touching riders on a delivery. `DEMO_ACTION=hide` takes them offline and suspends them.
- [x] Manual workflow **Load demo riders** (`.github/workflows/demo-riders.yml`, `production` gate).
- [x] Local test sign-in codes for the demo riders (+639170000901 … 910) and the seeded riders/customers (+639170000023, 031 … 033) in `supabase/config.toml`.
- [x] `pnpm seed:staff-link` (local only): one-time set-password link for a seeded staff account (they have no password).
- [x] `features/demo-riders.feature`: online riders near a demo store in every zone, KYC queue with five placeholder documents per applicant (opened through the 60-second link), suspended reason and coaching list in the console, a demo rider signs in with the test number, reload resets an approved applicant, nothing is duplicated, hide leaves no rider online or approved.
- [x] `docs/DEMO.md`: every demo account per role (local seed, demo stores, demo riders), how each signs in locally and on the hosted app, and the data each has.
- [x] Merged ([Klik-Go/delivery-services#25](https://github.com/Klik-Go/delivery-services/pull/25)).
- [ ] Owner: run **Load demo riders** with `action: load`, then add the printed numbers as Supabase test phone numbers (docs/DEMO.md §4.2).

### Phase 8 — Coordinator and admin console (branch `phase-8-ops-console`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/admin/`):
- [x] A coordinator only sees their zone: the service scopes every list and treats another zone's order, rider or document as missing (`coordinator-scope.feature`); platform settings and zone edits are admin-only (FORBIDDEN); the database repeats it (support notes RLS, `zone:<id>` topic only for that zone's coordinator with TOTP).
- [x] Every admin action writes `audit_logs`: assign/reassign, cancel, refund, note, zone/fee/coordinator changes, store suspend/reactivate/commission, KYC view/accept/reject, rider approve/suspend/reactivate, flag changes, role revocation — each checked in Cucumber ("the audit log records …") and unit tests.
- [x] KYC images are never public: they live in the private `rider-kyc` bucket; reviewers get 60-second signed links (`kyc-review.feature` decodes the link and checks it expires 60 s after it was made, and that the public URL does not serve the file); every view is audited.
- [x] Changing a zone fee affects new quotes only (`zones.feature`: the ₱39 band becomes ₱45 for a new quote; the order placed before keeps ₱39).

Deliverables:
- [x] Core `ops` module: `AdminOrderService` (board with SLA timers — amber at 80%, red at 100% — live map, detail with history and notes, assign/reassign, cancel, refund, notes), `ZoneAdminService` (fees, radius within the zone type's band, status, outline with self-crossing check, coordinator, fee rules), `MerchantAdminService` (suspend/reactivate, commission from a date), `RiderAdminService` (KYC queue per Appendix B incl. payout account, 60 s links, accept/reject with reason, approve when all 5 pass, suspend/reactivate, coaching list < 3.5 with ≥ 5 ratings), `RiderOnboardingService` (apply + upload), `SettingsService` (flags checked by zod for `dispatch` and `merchant_sla`), `StaffAdminService` (list, revoke); `ConsoleAccess` scope + audit helper; in-memory fakes.
- [x] Adapters: Prisma console repositories, `SupabaseKycStorage`; settlement uses the scheduled commission once its date comes (`private.commission_bps`).
- [x] BFF: `/api/admin/{board,live,orders/:id[/assign|cancel|notes|refunds],zones[/:id[/area|coordinator|fee-rules]],fee-rules/:id,stores[/:id/status|commission],riders[/:id[/status]],kyc/:id,settings/flags[/:key],staff[/:id]}` and `/api/rider/application[/documents]`; zod schemas in `packages/types/src/ops.ts`.
- [x] Console UI `/admin`: live board + map (live over `zone:<id>`), order page, riders/KYC, zones (Leaflet outline editor), stores, applications, settings, staff (invites moved here); `/become-a-rider` for applicants.
- [x] Migration `20261114100000_ops_console.sql` (support notes + RLS, payout document type, status reasons, scheduled commission, zone topic) with DB tests; Prisma schema + ERD regenerated.
- [ ] Owner: confirm SLA targets and the coaching rule (Q32).

Next: Phase 9, ratings, reorder, promos, referrals and loyalty (after review).

### Phase 9 — Ratings, reorder, promos, referrals, loyalty (branch `phase-9-retention`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/retention/`):
- [x] Promo abuse: the same phone or device can't use a code twice, even from another account (`promos.feature`; the database guard `private.guard_promo_redemption` checks again under a lock, `retention.db.test.ts` and the repository test prove it).
- [x] A rating is given once per order and target within 7 days of delivery, changeable for 24 hours (`ratings.feature`; unique per order, rater and target in the database).
- [x] Reorder prices the same items today and flags sold-out, removed or changed items (`reorder.feature`).

Deliverables:
- [x] Ratings: the customer rates the store and the rider separately (stars, tags, comment); the rider rates the customer; averages kept by the database for stores, riders and customers; a rating of 2 or less opens a ticket for the zone's coordinator (`/admin/tickets`, resolve audited).
- [x] Order history `/orders` with "Rate this order" and "Order again" (cart filled at today's prices; missing items listed).
- [x] Promos: discount strategies (percent with cap, fixed, free delivery with cap) and eligibility rules (window, owner, zone, store, first N orders, minimum, total uses, peso budget, uses per account/phone/device); admin campaign page `/admin/promos` (create, switch off, uses and pesos given; audited).
- [x] Referrals: a code per customer, entered before the first order; ₱50 voucher for both after the friend's first delivered order; guards for own code, existing customers, one per device, same address (void).
- [x] Loyalty: a stamp per delivered order of ₱150+, 10 stamps → free-delivery voucher; `/rewards` page (code, stamp card, vouchers with "Use at checkout"). Rewards are personal promo codes, so checkout and the ledger need no new money path.
- [x] Rider app: "Rate your customers" for the last 7 days.
- [x] Migration `20261115100000_retention.sql` (rating edits and averages, support tickets + RLS, promo budget/first orders/owner, redemption phone/device hashes and guard, referral codes and device rule, loyalty vouchers, `orders.rewards_processed_at`) with DB tests; Prisma schema + ERD regenerated; rewards run with the background jobs.
- [x] Merged ([Klik-Go/delivery-services#26](https://github.com/Klik-Go/delivery-services/pull/26)).
- [ ] Owner: confirm the numbers in Q34.

Next: Phase 10, finance: settlements, payouts and reports (after review).

### Phase 10 — Finance: settlements, payouts, reports (branch `phase-10-finance`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/finance/`):
- [x] Settlements equal the sum of ledger rows: each payout moves exactly its amount from the payable account to `payouts_due`, and its lines add up to it (`settlement.feature`, unit tests on an in-memory ledger, `finance-repository.db.test.ts`).
- [x] A payout can't be marked paid twice: the service refuses, the update is conditional, and a database trigger freezes paid payouts (`payouts.feature`, `finance.db.test.ts`).
- [x] Cash a rider owes nets against their earnings at settlement (`cod_remittance.feature`).
- [x] CSVs open cleanly in Google Sheets: UTF-8 with BOM, CRLF, quoted text, bare numbers, formula-safe (`payouts.feature`, `reports.feature`, a Playwright download check).

Deliverables:
- [x] `SettlementService`: weekly (Mon–Sun Asia/Manila) from the ledger, idempotent per week (run row as lock), minimum ₱100 (smaller balances carry over), runs with the background jobs after a week ends; admins can settle a finished week by hand.
- [x] `PayoutService`: transfer list CSV, mark paid with reference (audited, frozen after), mark failed (money back to the payable account, paid next week); `IDisbursementGateway` with `ManualDisbursement` for the pilot.
- [x] Statements: `/merchant/payouts` (owners only; staff don't see money) and `/rider/payouts`, with lines and CSV downloads, and where they are paid (GCash, Maya or bank; `payout_accounts`).
- [x] `RemittanceService`: coordinators record cash riders hand in (never more than they hold), freeing the cash limit (closes Q31).
- [x] `ReportService`: GMV, take rate, contribution per order, refunds, promo cost and cash share by zone and week, and the ledger CSV mapped to the chart of accounts (docs/BUSINESS.md §6.5).
- [x] `/admin/finance` (payouts, cash hand-ins, reports; coordinators see cash only).
- [x] Migration `20261116100000_finance.sql` (ledger accounts `payouts_due` and `platform_cash`, payout accounts, payout lines, payout snapshot and freeze, cash hand-ins, settlement runs) with DB tests; Prisma schema + ERD regenerated.
- [x] Merged ([Klik-Go/delivery-services#29](https://github.com/Klik-Go/delivery-services/pull/29)).
- [ ] Owner: CPA/lawyer review before real payouts (Q35).

Next: Phase 11, hardening: security, privacy, observability and performance (after review).

### Phase 11 — Hardening: security, privacy, observability, performance (branch `phase-11-hardening`)
Acceptance (docs/BUILD_PLAN.md §6, Gherkin in `features/hardening/`):
- [x] Load test at 5× the expected pilot peak with p95 < 500 ms and no errors: locally 516 requests, 0 failed, p95 201 ms (docs/runbooks/LOAD_TEST.md); k6 in CI (**Load test** workflow).
- [x] Security checklist done with open items listed: OWASP ASVS L1 pass in docs/SECURITY.md (SEC-1 … SEC-9).
- [ ] Restore from backup tested in staging: local drill done (row counts and ledger balance match, docs/runbooks/BACKUP_RESTORE.md); staging restore is an owner action (SEC-4).
- [x] Zero high-severity findings open: CodeQL, `pnpm audit --audit-level high` (after pinning `effect`), gitleaks in CI.

Deliverables:
- [x] Errors to Sentry with personal data scrubbed (server, uncaught render errors, browser crashes through the BFF); request ids on every log line.
- [x] `/api/health/ready` checks file storage too; uptime runbook (docs/runbooks/UPTIME.md).
- [x] Funnel events (home → store → cart → checkout → placed → paid) to PostHog, ids only, DNT/GPC honoured.
- [x] `/admin/system`: job lag, database schedules, failing webhooks, missed deadlines.
- [x] Rate limit and same-site origin check on every public API route (proxy); upload type checked from the bytes.
- [x] Secret scanning (gitleaks) and dependency audit in CI (**Security** workflow).
- [x] Privacy notice and terms (templates for lawyer review), consent recorded at sign-up, data download and account deletion, KYC file retention job.
- [x] Resilience: cash-on-delivery-only switch, flat delivery fee switch, address search fallback to a dropped pin.
- [x] Performance: k6 lunch-peak script; store-team notifications in parallel; no missing indexes found (`pg_stat_statements`).
- [x] Migration `20261123100000_hardening.sql` (`consents`, `job_runs`, `rider_kyc_documents.purged_at`, three settings, `private.erase_account`, `private.kyc_documents_due_for_purge`) with DB tests; Prisma schema + ERD regenerated.
- [ ] Owner: Q36 (lawyer, DPO, Sentry/PostHog keys and regions), uptime monitor, staging restore, penetration test (SEC-1 … SEC-7).
- [x] Merged ([Klik-Go/delivery-services#32](https://github.com/Klik-Go/delivery-services/pull/32)).

Next: Phase 12, pilot launch (after review).

### Phase 12 — Pilot launch readiness (branch `phase-12-pilot-launch`)
Acceptance (docs/BUILD_PLAN.md §6; status tracked in docs/LAUNCH.md):
- [ ] 3 staged dry-run days with internal orders, food actually delivered (owner; plan and pass criteria in LAUNCH §6).
- [ ] Every runbook rehearsed once (owner; LAUNCH §6).
- [x] KPIs visible daily: `/admin/kpis` (today, 7, 30 days, 14-day trend, BUSINESS §13 targets).
- [ ] Go/no-go per BUSINESS §10.6 Phase 7, zero P0 bugs (owner; LAUNCH §7).

Deliverables:
- [x] Invite-only gate (first 100 customers), codes in batches, `/join` (flyer QR links), waitlist invites by SMS — `features/pilot/invites.feature`.
- [x] Pilot switches: food-only scope, scheduled orders on/off (Pabili and surge aren't built).
- [x] KPI dashboard `/admin/kpis`; rider online time recorded (`rider_shifts`) for utilisation and pay per hour — `features/pilot/kpis.feature`.
- [x] Production smoke suite (`@smoke`, public API only) and **Smoke test (production)** workflow.
- [x] Promotion staging → production in **Deploy database migrations**.
- [x] docs/LAUNCH.md (environments, production checklist, pilot settings, dry runs, go/no-go, status), seven runbooks in docs/runbooks/, docs/COORDINATOR_GUIDE.md.
- [x] Migration `20261124100000_pilot_launch.sql` (`pilot_invites`, `rider_shifts` + trigger, `private.redeem_invite`, three switches) with DB tests; Prisma schema + ERD regenerated.
- [ ] Owner: production checklist P1–P18 (LAUNCH §3), Q37.
- [x] Merged ([Klik-Go/delivery-services#33](https://github.com/Klik-Go/delivery-services/pull/33)).

### Phase 13 — Pabili mode (branch `phase-13-pabili`)
Deliverables (docs/BUILD_PLAN.md §4 and §6 "Later phases"; rules in OPEN_QUESTIONS Q38):
- [x] Free-text shopping list (up to 20 lines) for any store, palengke or sari-sari store, with a shop pin and a spending limit: `/pabili`, `features/pabili/pabili.feature`.
- [x] Item-cost cap (`pabili` setting, ₱1,500 by default) and a Pabili fee (₱49) on top of the zone's delivery fee; cash on delivery only.
- [x] Rider float (COD float): riders set how much they can spend up front; offers go only to riders whose float covers the budget (`PabiliFloatStrategy`).
- [x] Receipt photo: the rider ticks each line bought or not available, enters the receipt total (never above the limit, enforced in the service and the database) and photographs the receipt (private bucket `pabili-receipts`, five-minute links for the customer, the rider, the zone coordinator and admins).
- [x] Same lifecycle and `order_events`: placed → accepted (Klik Go) → preparing (shopping) → ready (bought) → picked up → delivered; the customer may cancel until a rider takes the job; the store deadline never applies.
- [x] Settlement: the item cost passes from customer to rider; the ledger records the fees and the rider's pay only.
- [x] Orders without a store everywhere: live updates, coordinator board, history, tracking, ratings (rider only), notifications, erasure (list notes cleared). Fixed on the way: the order-view rule would have shown store-less orders to every coordinator.
- [x] Migration `20261125100000_pabili.sql` (`order_kind`, `pabili_requests`, `pabili_items`, `riders.pabili_float_centavos`, `private.order_pickups`, bucket, setting) with DB tests; Prisma schema + ERD regenerated.
- [x] Evidence: unit tests `pabili.test.ts`; DB tests `pabili.db.test.ts`, `pabili-repositories.db.test.ts`, RLS visibility and write tests; 6 Cucumber scenarios; Playwright `e2e/pabili.spec.ts` (Pixel 7 + desktop, axe). Screenshots: `docs/screenshots/phase-13-pabili-*.png`.
- [ ] Owner: confirm the rules (Q38) and switch `pabili` on in Settings when wanted.

Next: Phase 14 redesign (see above).

### R0 — Visual redesign: design system (branch `cursor/visual-redesign-tokens-f981`)
Owner-approved plan (operations-room structure, Klik Go colours). Defaults chosen for open decisions:
- Ship full redesign (R0–R5) before pilot, not only customer.
- Define `.dark` role tokens now; ship light-only.
- Keep PWA `theme-color` as logo blue `#228be6`.
- Customer desktop: two-column workspace (R1).
- Merchant desktop: masthead + index rail (R3).
- Tabular mono: JetBrains Mono (self-hosted).
- Success green: `#16734A` / `#EAF8F0`.
- Photos: designed fallbacks (`PhotoFallback`) for pilot.

Deliverables:
- [x] Role tokens in `packages/config` (`ink`, `canvas`, `sheet`, `action`, masthead, status, radii, shadows, type ranks) + contrast tests.
- [x] Inter + JetBrains Mono + Lilita One (wordmark only) via `next/font` / `@fontsource`.
- [x] CVA primitives in `packages/ui`: Button, Field, Sheet, DataTable, StatusMark, Masthead, IndexRail, BottomNav, Price, Badge, EmptyState, Skeleton, Tabs, ListRow, PhotoFallback, OrderProgress.
- [x] `docs/BRAND.md` updated; `/dev/ui` story page; global `not-found.tsx`.
- [x] CI green on stack #35 → #36 → #38 → #39; screenshots in `docs/screenshots/redesign-r{0,1,5}/`; final report `docs/REDESIGN.md`.

## Planned next: owner answers of 2026-12-18
The owner answered the open choices on 2026-12-18 (answers recorded in place in `docs/OPEN_QUESTIONS.md`; Q34 and Q41 moved to Resolved). The work they ask for is planned as five phases in `docs/BUILD_PLAN.md` ("Phases 14.6–14.10"), in this order. Each moves into the table above when its PR opens.

| Phase | Name | Status | Answers it covers |
|---|---|---|---|
| 14.6 | Business settings in the admin console (order times, unpaid timeout 25 min, rider pay and coaching, default commission, store strikes, Pabili) | ✅ Done (moved to the table above) | Q18, Q21, Q26, Q29, Q32, Q38, Q40 |
| 14.7 | A ready-made role for each console module | ✅ Done (moved to the table above) | Q45 |
| 14.8 | Hide phone numbers typed into chats | ✅ Done (moved to the table above) | Q44 |
| 14.9 | Monthly statement download (PDF) | ✅ Done (merged, moved to the table above) | Q42 |
| 14.10 | Points and tiers, recorded but not shown until the owner launches them | 🟡 In review (moved to the table above) | Q42 |

Still with the owner: the calling provider (Q44, calls stay off), the invite email provider (Q14, still comparing), and a UI/UX review after the complete demo (Q39). The sign-in code by phone call stays off.

## Business validation (parallel, doc §8)
- [ ] 20–30 customer interviews in the pilot barangay
- [ ] 10–15 merchant surveys (commission tolerance, packaging, subscription interest)
- [ ] 2-week waitlist, target 50 or more sign-ups
- [ ] Real inputs for the unit economics model (rider pay per trip, delivery fee, COD share)
