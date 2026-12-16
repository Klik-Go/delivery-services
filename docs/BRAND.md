# Klik Go brand

The brand is the **KGo** logo: yellow Lilita One lettering on a hand-drawn blue tile. It was supplied by the owner on 2026-11-05 (docs/OPEN_QUESTIONS.md Q7) and replaces the Phase 0 placeholder teal pin. It implements docs/BUSINESS.md §4.1 ("bold primary colour, clean typography, friendly and local").

The product UI keeps the **operations-room** structure (canvas floor, sheets, one action blue, mono figures, hairline rules, status as a glyph plus a word) and, from Phase 14 (owner-approved admin and customer canvases, 2026-12), adds a **purple MagicRings accent layer**, **Space Grotesk headings**, softer 12/16px radii, a white app bar, and an optional **dark theme**. Colours stay Klik Go's; patterns live in `packages/config` and `packages/ui`.

<img src="brand/klik-go-logo.svg" width="120" alt="Klik Go logo">

## Logo files

| File | Use |
|---|---|
| `docs/brand/klik-go-logo-source.svg` | Original Excalidraw export, kept verbatim (text uses an embedded font subset). Edit the logo from this. |
| `docs/brand/klik-go-logo-original.png` | Original PNG as supplied (210 × 207). |
| `docs/brand/klik-go-logo.svg`, `apps/web/public/brand/klik-go-logo.svg` | **Production logo.** Same artwork with the lettering converted to outlines (no font dependency) and a transparent background. |
| `apps/web/public/brand/klik-go-logo-512.png`, `docs/brand/klik-go-logo-512.png` | 512 px PNG of the production logo (social, docs, merchant materials). |
| `apps/web/src/app/icon.svg` | Browser favicon (Next.js file convention). |
| `apps/web/src/app/apple-icon.png` | iOS home-screen icon, 180 px, full-bleed blue (iOS rounds the corners itself). |
| `apps/web/public/brand/icon-192.png`, `icon-512.png` | Android / PWA icons for the Phase 4 manifest (full-bleed, maskable-safe). |
| `packages/ui/src/components/brand-logo.tsx` | `<BrandLogo />` React component. Use this in the UI; pass `decorative` when a visible "Klik Go" name sits beside it. |

Regenerating the outlines: the lettering is Lilita One at 80.26 px, shaped with HarfBuzz and converted with fontTools. The path data lives in `packages/ui/src/components/brand-logo-paths.ts`; the SVG/PNG files above are rendered from it.

Clear space: keep at least ¼ of the logo width empty around it. Minimum size: 24 px (favicon), 40 px in UI.

Don't recolour the tile or the lettering, add effects or outlines, stretch it, or set "KGo" in another font.

## Colours

Both logo colours come from [Open Color](https://yeun.github.io/open-color/) (the palette Excalidraw uses), so the full blue and yellow scales stay in the theme for charts and rare tints. **UI code should reach for role tokens** (`bg-action`, `text-ink`, `border-rule`) rather than `brand-800`.

### Role tokens

Light is the default theme. Dark is opt-in per device (Account → Appearance, or the app-bar toggle on the admin, merchant and rider surfaces). Every role below is restated under `.dark` in `tokens.css`.

| Role | Light | Dark | Job |
|---|---|---|---|
| `ink` | `#15131F` | `#F5F5FA` | Primary text |
| `ink-muted` | `#5A5870` | `#A1A1BA` | Descriptions, table heads, term labels |
| `ink-faint` | `#66647E` | `#8E8EA8` | Not-yet-reached steps only |
| `canvas` | `#F5F4FA` | `#0A0A12` | Page floor behind panels |
| `sheet` | `#FFFFFF` | `#14141F` | Panels, controls, table bodies |
| `sheet-alt` | `#F7F6FB` | `#181826` | Table heads, totals, insets, inputs |
| `rule` | `#E4E2EF` | `#22223A` | Panel borders, row separators (not input borders) |
| `rule-strong` | `#7C7996` | `#6E6C8C` | Operable strokes (inputs, secondary borders) |
| `masthead` | `#FFFFFF` | `#0D0D17` | App bar and desk index rail |
| `masthead-ink` | `#15131F` | `#F5F5FA` | App-bar title, current rail entry |
| `masthead-muted` | `#5A5870` | `#A1A1BA` | Rail group headings, inactive rail labels |
| `wordmark` | `#1971C2` | `#FFD43B` | The Lilita "Klik Go" beside `<BrandLogo />` (large display text only) |
| `action` | `#1971C2` | `#1971C2` | **Primary buttons, switches, chat send.** Same in both themes. |
| `action-hover` | `#1864AB` | `#1864AB` | Primary hover |
| `action-wash` | `#E7F5FF` | `#13233A` | Ghost hover, tinted chips, info notes |
| `link` | `#1971C2` | `#74C0FC` | Link and reference text (action blue is too dark for text on the dark sheet) |
| `seal` | `#B91C1C` | `#FCA5A5` | Destructive, errors, required marks |
| `seal-wash` | `#FEF2F2` | `#2A1418` | Error and destructive hover fill |
| `certified` | `#047857` | `#6EE7B7` | Delivered, paid, approved |
| `certified-wash` | `#ECFDF5` | `#0F2A22` | Success mark ground |
| `awaiting` | `#B45309` | `#FCD34D` | Held, pending, preparing |
| `awaiting-wash` | `#FFFBEB` | `#2A2110` | Pending mark ground, notices |
| `accent` (turmeric) | `#FFD43B` | `#FFD43B` | Logo and badges only, with ink text |

### Purple accent layer (MagicRings)

From React Bits MagicRings: **`magic-inner` `#A855F7` blending to `magic-outer` `#6366F1`**. Purple is for backgrounds, rings, labels, selected chips, focus rings and chart accents. **It is never a button fill.**

| Role | Light | Dark | Job |
|---|---|---|---|
| `magic-inner` / `magic-outer` | `#A855F7` / `#6366F1` | same | MagicRings field (light theme draws the inner ring a step deeper, `#9333EA`) |
| `aura` | `#7E22CE` | `#D8B4FE` | Eyebrow labels, purple text links in the canvases |
| `aura-strong` | `#6B21A8` | `#F3E8FF` | Text on a selected chip or rail entry |
| `aura-wash` | `#F3E8FF` | `#26183D` | Selected chip / rail entry ground |
| `aura-ring` | `#A855F7` | `#A855F7` | Focus outline, selected-chip border, hover rings (≥ 3:1) |
| `chart-purple` | `#9333EA` | `#A855F7` | First chart series |
| `chart-sky` | `#0284C7` | `#7DD3FC` | Second chart series (darker on light grounds) |

Charts pair **purple with sky blue**, never purple with indigo: indigo collapses into purple for protan, deutan and tritan viewers. `tokens.test.ts` simulates all three (Machado 2009) and requires a CIE76 ΔE of at least 25 between the two series in each theme. Purple + indigo scores below that and is rejected by the test.

`<MagicRings />` (`packages/ui`) is a client component: WebGL2, loaded after idle, paused off-screen and in hidden tabs, a still frame under `prefers-reduced-motion`, `aria-hidden`, no inline styles (Tailwind classes only, so it works under the nonce CSP). It stays off (plain canvas behind the sheet) where WebGL would run on the CPU (software renderers such as SwiftShader, which Chrome uses on phones with blocklisted GPUs) and when the browser sends Save-Data; `data-rings="on|off"` on the layer says which path ran. In `theme="auto"` it follows the `<html class="dark">` switch. It sits behind the sign-in pages and the admin overview heading; text over it always sits on an opaque sheet.

### Logo / ramp tokens (keep for charts and the lockup)

| Token (Tailwind) | Hex | Role |
|---|---|---|
| `brand-600` | `#228be6` | **Logo blue.** Logo tile, large brand surfaces, icons, browser `theme-color`. Never buttons. |
| `brand-800` / `action` | `#1971c2` | **Action blue.** Primary buttons, links. |
| `brand-900` / `action-hover` | `#1864ab` | Hover/pressed state of actions. |
| `brand-50`–`brand-500`, `brand-700` | Open Color blue 0–5, 7 | Tints for charts. |
| `accent-400` / `accent` | `#ffd43b` | **Logo yellow / turmeric.** Lettering, badges (always with `ink` text). |
| `accent-50`–`accent-900` | Open Color yellow 0–9 | Warning surfaces, promo badges. |

Source of truth: `packages/config/tailwind/tokens.css` and `packages/config/src/tokens.ts`. `src/tokens.test.ts` keeps them identical and enforces the contrast rules below. Legacy aliases `surface` / `surface-muted` map to `sheet` / `canvas` during migration.

Dark mode ships from Phase 14. The root layout reads the `kg_theme` cookie (`light` | `dark`, default light) and puts `dark` on `<html>` in the server render, so there is no flash and no inline script under the nonce CSP. Tailwind's `dark:` variant follows that class. `tokens.test.ts` checks every contrast rule below in **both** themes.

### Contrast rules (WCAG 2.2 AA)

Ratios are light / dark.

| Pairing | Ratio | Allowed for |
|---|---|---|
| White on `action` (`#1971C2`) | 5.0 : 1 (both) | Any text, buttons |
| `ink` on sheet | 18.3 / 16.8 : 1 | Body text |
| `ink-muted` on canvas | 6.3 / 7.8 : 1 | Secondary text |
| `link` on `action-wash` | 4.5 / 8.0 : 1 | Links and ghost labels |
| `aura` on `aura-wash` | 5.9 / 9.3 : 1 | Purple labels, selected chips |
| `seal` on `seal-wash` | 5.9 / 9.1 : 1 | Error and destructive text |
| `certified` on its wash | 5.2 / 10.0 : 1 | Success mark text |
| `awaiting` on its wash | 4.8 / 11.0 : 1 | Pending mark text |
| `wordmark` on masthead | 5.0 / 13.6 : 1 | Lilita wordmark (large text) |
| `ink` on turmeric (`#FFD43B`) | 11.7 : 1 | Badges |
| `rule-strong`, `aura-ring`, chart marks on sheet | ≥ 3 : 1 | Input borders, focus rings, chart marks (WCAG 1.4.11) |
| White on logo blue (`#228BE6`) | 3.6 : 1 | Large text and icons only; **never** body text or buttons |
| Turmeric text on white | 1.4 : 1 | **Never** (hence the blue light-mode wordmark) |

That is why primary buttons are `action` / `brand-800`, not the logo blue: the logo blue is too light for white button text. If a second thing on the screen is action blue, one of them is wrong.

## Typography

- **Headings: Space Grotesk** (`--font-heading`; `h1`–`h3` and the issue, document and title ranks), self-hosted via `next/font/local` + `@fontsource/space-grotesk` (500/600/700).
- **UI: Inter** (`font-sans`), self-hosted via `next/font` + `@fontsource/inter`. Default body is 14px (`text-body`) on the PWA so Filipino strings fit.
- **Figures: JetBrains Mono** (`font-mono`) with `font-variant-numeric: tabular-nums` for money, reference numbers, dates, times, and counts.
- **Display: Lilita One** (`font-display`), self-hosted. **Wordmark only** via `<BrandLogo />` and the "Klik Go" lockup beside it, never for page titles, legal headings, prices, or long Taglish copy.

Type ranks (utilities in `globals.css`): issue, document, title, lede, body, record, label, mark.

## Radii, controls, elevation, motion

- **Radii:** 12px (`rounded-control`) on operable controls and tokens; 16px (`rounded-panel`, `rounded-card`) on panels and cards. Circular exceptions: avatars, map pins, the order-progress spine ring. No `rounded-full` buttons.
- **Heights:** 44px (`h-tap`) on customer, rider, and merchant phone; 36px (`h-control`) on the dense desk from `lg` up only.
- **Elevation:** hairline `rule` + quiet `shadow-panel`; `shadow-overlay` for sheets and dialogs; `shadow-aura` (a faint purple lift) on hover for `.lift` cards. No glass.
- **Focus:** global `:focus-visible` is a 2px `aura-ring` outline at a 2px offset (≥ 3:1 on every ground).
- **Motion:** colour/border 150ms; 260ms colour ease while the theme switches; `animate-sheet-in` for bottom sheets; `animate-rise` for entering cards; `.spotlight` cards follow the pointer (one passive listener, skipped without hover or under reduced motion); `<CountUp />` animates figures once and announces the exact value to screen readers. Every animation honours `prefers-reduced-motion`.

## Components

Primitives live in `packages/ui` (CVA + shadcn New York + Lucide): Button, Field, Sheet, DataTable, StatusMark, Masthead, IndexRail, BottomNav, Price, Badge, EmptyState, Skeleton, Tabs, ListRow, PhotoFallback, OrderProgress, MagicRings, CountUp. Story page: `/dev/ui`.

## Voice

Friendly, local and dependable, not corporate (docs/BUSINESS.md §4.1). Taglish is welcome. Tagline: "Delivered to your door, wherever you are." / "Hatid sa pinto mo, nasaan ka man."
