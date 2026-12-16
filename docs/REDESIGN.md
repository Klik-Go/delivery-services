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
| 14.1 | `phase-14-design-system` | Tokens (purple aura layer, chart purple + sky, light/dark roles, wordmark), Space Grotesk headings, 12/16 radii, dark mode (`kg_theme` cookie, server-rendered, Account → Appearance and app-bar toggles), `<MagicRings />`, `<CountUp />`, spotlight and lift utilities, dark-mode sweep of existing screens | In review |
| 14.2 | `phase-14-admin-console` | Every admin canvas screen with list, create/edit, detail and delete | Next |
| 14.3 | `phase-14-customer-app` | All 18 customer canvas screens with empty, loading, error and offline states; support web view | Planned |
| 14.4 | `phase-14-chats-calls` | Chats (customer ↔ store, customer ↔ rider) and masked calls, with merchant and rider sides | Planned |

Design rules added in 14.1:
- Purple (`magic-*`, `aura-*`) is for backgrounds, rings, labels, selected chips, focus and chart accents. **Never a button fill.** Buttons, switches and the chat send button stay action blue in both themes.
- Charts pair `chart-purple` with `chart-sky` (colour-blind safe, enforced in `tokens.test.ts`).
- Text never sits directly on the MagicRings field; it sits on an opaque sheet.
- Screenshots: `docs/screenshots/phase-14-*` (light and dark, Pixel 7 and desktop).
