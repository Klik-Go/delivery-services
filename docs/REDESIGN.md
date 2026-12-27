# Visual redesign report

Owner-approved operations-room redesign across every Klik Go surface, using Klik Go brand colours. Patterns are recreated in `packages/config` / `packages/ui` (not copied from any private reference).

**Status:** R0–R5 complete: #35, #36, #38, #39 and #40 are merged to `main` (2026-11-27). **Phase 14** (purple MagicRings layer, dark mode, admin console and customer canvases) is in progress; see below.

## PRs

| PR | Branch | Scope | Status |
|---|---|---|---|
| [#35](https://github.com/Klik-Go/delivery-services/pull/35) | `cursor/visual-redesign-tokens-f981` | R0 design system: role tokens, Inter + JetBrains Mono, CVA primitives, `/dev/ui`, `not-found` | Merged |
| [#36](https://github.com/Klik-Go/delivery-services/pull/36) | `cursor/visual-redesign-customer-f981` | R1 customer PWA + auth/public (masthead, bottom tabs, photo cards, sheets) | Merged |
| [#38](https://github.com/Klik-Go/delivery-services/pull/38) | `cursor/visual-redesign-ops-f981` | R2–R4 rider/merchant SurfaceShell + admin DeskShell (index rail), SLA StatusMarks, mono rider figures | Merged |
| [#39](https://github.com/Klik-Go/delivery-services/pull/39) | `cursor/visual-redesign-polish-f981` | R5 polish: Filipino short labels, rider bottom tabs, legal/consent sheets, role-token sweep, photo fallbacks | Merged |

Merge order was #35 → #36 → #38 → #39.

## Defaults chosen (open decisions)

| Decision | Choice |
|---|---|
| Scope before pilot | Full redesign through admin (not only customer) |
| Dark mode | ~~ship light-only~~ → shipped in Phase 14 (opt-in, light default; see below) |
| PWA `theme-color` | Keep logo blue `#228be6` |
| Customer desktop | Two-column home (feed + cart aside from `lg`) |
| Merchant desktop | Compact portal chrome for now; admin gets full desk rail |
| Tabular mono | JetBrains Mono (self-hosted `@fontsource/jetbrains-mono@5.3.0`) |
| Success green | `#16734A` / `#EAF8F0` (`certified`); Phase 14: `#047857` / `#ECFDF5` |
| Photos for pilot | Designed `PhotoFallback` |

## Screenshots

- R0: `docs/screenshots/redesign-r0/` (UI kit + auth)
- R1: `docs/screenshots/redesign-r1/` (auth, partners, become-a-rider; home needs local DB)
- R5: `docs/screenshots/redesign-r5/` (legal, consent chrome, `/dev/ui`, fil tab labels when captured)

## Left for the owner

1. Supply merchant cover / dish photos when available (fallbacks are in place).
2. Optional later: merchant desk rail parity with admin, denser desk density tweaks after live ops use.
3. Confirm theme-color if browser chrome should switch from logo blue to masthead ink.
4. Spot-check Filipino (`fil`) at 390px on customer tabs and admin rail in production.

## Phase 14: owner-approved canvases (2026-12)

Two canvases from the owner (Jha) replace the remaining R-phase defaults: an **admin console** canvas (14 screens, desktop and phone, light and dark) and a **customer** canvas (18 screens, light and dark, each with empty, error and offline states). Conflicts with the earlier brand rules are logged in docs/OPEN_QUESTIONS.md Q39.

| PR | Branch | Scope | Status |
|---|---|---|---|
| 14.1 | `phase-14-design-system` | Tokens (purple aura layer, chart purple + sky, light/dark roles, wordmark), Space Grotesk headings, 12/16 radii, dark mode (`kg_theme` cookie, server-rendered, Account → Appearance and app-bar toggles), `<MagicRings />`, `<CountUp />`, spotlight and lift utilities, dark-mode sweep of existing screens | Merged (#47) |
| 14.2a | `phase-14-admin-console` | Console shell (rail, top bar with global search and bell, phone tabs + More sheet), dashboard overview | Merged (#48) |
| 14.2b | `phase-14-admin-operations` | Orders, Sales (manual adjustment / refund via the ledger), Riders, Merchants, Payouts | Merged (with #48) |
| 14.2c | `phase-14-admin-catalog` | Product tags (new table), Promo codes, Allowed areas (coverage map) | Merged (#53); choices in OPEN_QUESTIONS Q43 |
| 14.2d | `phase-14-admin-access` | Users, Roles and permissions (custom roles that narrow Admin or Coordinator), Activity logs | Merged (#54); choices in OPEN_QUESTIONS Q45 |
| 14.2e | `phase-14-admin-reports` | Reports with scheduled reports (run now or daily / weekly / monthly; CSV, Excel, PDF) | Merged (#61); choices in OPEN_QUESTIONS Q48 |
| 14.2f | `claude/project-thread-tg70am` | The tool pages under "More tools" (Support messages, Low ratings, Invites, System status, Pilot KPIs, Settings) in the records look | In review (from `main`); choices in OPEN_QUESTIONS Q49 |
| 14.3 | `phase-14-customer-app` | All 18 customer canvas screens with empty, loading, error and offline states; support web view | Merged (#51); choices in OPEN_QUESTIONS Q42 |
| 14.4 | `phase-14-chats-calls` | Chats (customer ↔ store, customer ↔ rider) and masked calls, with merchant and rider sides | Merged (#52): chats end to end; calls wait for a provider (OPEN_QUESTIONS Q44) |

Design rules added in 14.1:
- Purple (`magic-*`, `aura-*`) is for backgrounds, rings, labels, selected chips, focus and chart accents. **Never a button fill.** Buttons, switches and the chat send button stay action blue in both themes.
- Charts pair `chart-purple` with `chart-sky` (colour-blind safe, enforced in `tokens.test.ts`).
- Text never sits directly on the MagicRings field; it sits on an opaque sheet.
- Screenshots: `docs/screenshots/phase-14-*` (light and dark, Pixel 7 and desktop).

Console rules added in 14.2a:
- Every console page uses `OpsPage` → `<ConsoleShell />` (`components/console/`). Sections live in `console-nav-model.ts` in canvas order; a section joins the rail in the PR that builds its page, and pages the canvas has no slot for stay under "More tools" until a later 14.2 part folds them in.
- Charts are SVG with geometry in attributes (`chart-geometry.ts`), so the CSP needs no style hashes. Colours come from `fill-*`/`stroke-*` token classes.
- The overview and the bell share one TanStack query (`useConsoleOverview`, 10 s refresh); the server renders the first paint with the same data.

Records rules added in 14.2b:
- Every list screen is built from `components/console/records/` (`RecordHeader`, `KpiGrid`, `RecordTabs`, `Toolbar`, `RecordList`, `Pagination`, `RecordDrawer`, `FormDialog`, `ConfirmDialog`, `useToast`) and reads `GET /api/admin/console/<list>` through `useRecords` (previous page stays on screen, 15 s refresh).
- **No hard deletes.** The Delete slot is the reversible action (cancel, suspend, reverse, hold) and always asks for a reason, which lands in the activity log. Rows that cannot take an action hide its button.
- Lists are a table from `lg` up and cards below; codes, references and amounts never wrap. Drawers are a side panel on desktop and a bottom sheet on phones, with a keyboard-scrollable body.
- CSV downloads go through the service (audited) and leave out phone and account numbers.

Catalog rules added in 14.2c:
- Holds that are not deletes use their own icon and words: a tag is **archived** (archive box), a promo code or an area is **paused** (pause). Undoing a hold (restore, resume, open) uses the confirm dialog's **safe** tone: action blue, never the red delete look.
- Tag colours are the eight `tag-*` swatch tokens. A swatch is a dot beside the tag's name, never text on its own, so it needs 3:1 against the surface (tested in `tokens.test.ts`).
- Drawers for records with history show **Recent activity** (`ActivityList`): the last ten audited changes, who made them and the reason.
- Maps in the console sit in an `isolate` box so Leaflet's panes stay under the phone tab bar; map colours come from `fill-*` / `stroke-*` token classes; axe skips `.leaflet-container` (decorative tiles).

Access rules added in 14.2d:
- What a console user may do comes from `ConsoleAccess` (built-in role, or a custom role that narrows it). Server: `runRoute` checks `API_RULES` before the handler runs and `OpsPage` shows "Your role doesn't include this." for a page outside the role. Client: `useConsoleCan()` hides rail items and the create / edit / delete buttons; the server check is the one that counts.
- Rights never go beyond the base role and its RLS: the permission matrix only offers the base role's boxes, and the database rejects anything else.
- People are disabled, not deleted; roles are archived only when nobody holds them. Both take a reason and show up in Activity logs, which is read-only.

Reports rules added in 14.2e:
- Report files are private: they are made by the server, kept in the `reports` bucket for 90 days and downloaded only through `/api/admin/console/reports/runs/[runId]/download`, which checks access and audits every download. No signed URL leaves the server.
- A scheduled report is **stopped**, not deleted (square icon); **Restore** uses the confirm dialog's safe tone. Pause lives in the form's Status field.
- The figures in a report use the console's own definitions (the same SQL rules as Sales and the overview), so a report never disagrees with a screen.

Tool page rules added in 14.2f:
- Pages outside the canvas (Support messages, Low ratings, Invites, System status, Pilot KPIs, Settings) use the same records kit as the canvas sections and stay under "More tools" in the rail.
- When an API returns a whole list, the page does tabs, search and paging in the browser with `tool-lists.ts`; a page that shrinks moves back to the last page with rows.
- Closing work that needs a note (a support message, a low rating) happens in the details drawer, never inline in the list.
