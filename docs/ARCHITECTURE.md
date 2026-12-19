# Klik Go — Architecture

Living document. Expands `docs/BUILD_PLAN.md` §5. Update it in the same PR whenever the shape of the system changes.

## 1. System at a glance

```
Customer PWA / Rider PWA / (later Expo)          PayMongo webhooks
             │  HTTPS only                            │
             ▼                                        ▼
   apps/web  (Next.js 16 App Router on Vercel)  — the ONLY public entry point (BFF)
   ├─ src/proxy.ts             request id + per-request CSP nonce (Next 16 Proxy, always Node.js)
   ├─ src/app/(customer) /     ├─ app/merchant/*   ├─ app/rider/*   ├─ app/admin/*      (UI surfaces)
   ├─ src/app/api/*            BFF route handlers: authN, RBAC, zod validation, rate limit
   └─ src/server/container.ts  composition root → packages/core services (ports)
                                       │
             packages/adapters: PinoLogger, SystemClock (Phase 0) · PrismaRepos, PayMongoGateway,
             SemaphoreSms, GoogleGeocoder, WebPushNotifier, GeminiMenuParser, SupabaseStorage (later)
                                       │
          Supabase: Postgres 17 + PostGIS (RLS on), Auth, Realtime (private channels),
                    Storage (private KYC bucket), pg_cron jobs
```

Rules (non-negotiable, see `CLAUDE.md`):
- Browsers never receive the service-role key or any gateway secret. All writes go through `/api/*`.
- Realtime is read-only for clients, through RLS-authorised private channels (`order:{id}`).
- Money is integer centavos end to end. Times are stored UTC and shown in Asia/Manila.
- Every order status change goes through `OrderStateMachine` and writes an `order_events` row.

## 2. Request flow

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser / PWA
  participant M as proxy.ts (Node.js)
  participant R as Route handler /api/*
  participant C as container.ts
  participant S as Service (packages/core)
  participant A as Adapter / Repository
  B->>M: HTTPS request
  M->>M: resolve x-request-id, new CSP nonce
  M->>R: request + x-request-id, x-nonce
  R->>R: authenticate, authorise role, zod-parse input
  R->>C: getContainer()
  C-->>R: services wired to adapters
  R->>S: one service call
  S->>A: port call (repository / gateway)
  A-->>S: domain object or Result error
  S-->>R: Result<T, AppError>
  R-->>B: { data, error, meta: { requestId } } + security headers
```

The response envelope is always `{ data, error, meta }`, with exactly one of `data` or `error` non-null. `meta.requestId` matches the `x-request-id` header and every log line for that request. Error codes map to HTTP statuses in `apps/web/src/server/http/api-response.ts`:

| Code | HTTP |
|---|---|
| `VALIDATION_FAILED` | 400 (with `issues[]`) |
| `UNAUTHORIZED` | 401 |
| `FORBIDDEN` | 403 |
| `NOT_FOUND` | 404 |
| `CONFLICT` | 409 (e.g. invalid status transition) |
| anything else | 500 with a generic message; details only in logs |

## 3. Roles

| Role | Sign-in | Scope | Notes |
|---|---|---|---|
| `customer` | Phone OTP (Supabase Auth + Semaphore Send-SMS hook) | own orders and addresses | default role on sign-up |
| `rider` | Phone OTP | offered/assigned orders only | KYC before `active` |
| `merchant_owner` | Email + password + TOTP (AAL2), invite-only | one merchant | can invite staff |
| `merchant_staff` | Email + password + TOTP, invite-only | one merchant | order queue, sold-out toggles |
| `coordinator` | Email + password + TOTP, invite-only | one zone | dispatch override, refunds in zone |
| `admin` | Email + password + TOTP | everything | first admin bootstrapped from `ADMIN_EMAIL` |

A user can hold many roles (`user_roles`, many-to-many, with optional `merchant_id` / `zone_id`). The server never trusts a role claim from the client; it re-reads `user_roles`.

## 4. Order state machine (MVP)

Based on docs/BUSINESS.md §5.2, with the SLA escalation from docs/BUILD_PLAN.md §4E.

```mermaid
stateDiagram-v2
  [*] --> awaiting_payment: online payment
  [*] --> placed: COD / QR Ph on delivery
  awaiting_payment --> placed: payment succeeded (webhook)
  awaiting_payment --> cancelled: payment failed / expired
  placed --> accepted: merchant accepts (within 3 min)
  placed --> rejected: merchant rejects
  placed --> cancelled: SLA timeout (auto) / customer / coordinator
  accepted --> preparing
  preparing --> ready
  ready --> picked_up: rider confirms pickup
  picked_up --> delivered: PIN / photo proof
  picked_up --> failed_delivery: customer unreachable
  accepted --> cancelled: coordinator (with reason)
  preparing --> cancelled: coordinator (with reason)
  delivered --> [*]
  rejected --> [*]
  cancelled --> [*]
  failed_delivery --> [*]
```

Dispatch state is separate: `unassigned → offered → assigned → at_store → picked_up`. Each offer is a `dispatch_offers` row with a 30 s expiry (pg_cron).

Merchant SLA escalation: alert at 0 s, SMS at 60 s, coordinator call at 120 s, auto-cancel + refund at 180 s.

Every transition records `order_events(from_status, to_status, actor_id, actor_role, meta)`. Cancellations require a reason and an actor.

## 4b. Data model and security in the database (Phase 1)

Full diagram and policy list: `docs/ERD.md` (generated from the database). Source of truth: `supabase/migrations`.

- **33 tables, 21 enums.** Enums mirror `packages/types/src/domain.ts`; a test fails if they drift. Money is `integer` centavos with `>= 0` checks; locations are `geography(…, 4326)` with GiST indexes.
- **Integrity lives in SQL**, so no code path (BFF, admin SQL, a future NestJS service) can corrupt data:
  - `orders_total_adds_up`, `order_items_line_total`: totals must add up to the centavo.
  - `order_status_transitions` + trigger `orders_status_guard`: only the transitions in §4 are allowed; status timestamps are stamped automatically.
  - Trigger `orders_log_status`: every status change writes `order_events` with the actor from `klikgo.actor_id` / `klikgo.actor_role` (set by the server per transaction) or the JWT user.
  - `ledger_entries_balanced` (deferred constraint trigger): each ledger transaction balances at commit.
  - `order_events`, `ledger_entries`, `audit_logs` are append-only (update/delete raise).
  - A merchant must sit inside its zone; a zone's radius must fit its type (barangay 3–5 km, city 8–15 km, provincial 20–40 km).
  - One accepted dispatch offer per order; one default address per user.
- **RLS on every table**, written for the `authenticated` / `anon` roles. Role checks use SECURITY DEFINER helpers in the unexposed `private` schema (`has_role`, `is_admin`, `is_merchant_member`, `is_merchant_owner`, `coordinates_zone`, `current_rider_id`, …) so policies never recurse. Child tables (order items/events, payments, menus) reuse the parent's policy with `exists (select 1 from parent …)`.
- **Grants complement RLS**: API roles get `select` everywhere (RLS filters rows) and write only specific tables/columns: own profile name/locale, own addresses, menu tables for merchant members, store settings (not commission/status), rider online flag and location, KYC uploads, ratings for own delivered orders, push subscriptions, notification read flag. Orders, payments, ledger, payouts, roles, approvals: server only.
- **Who sees what** (tested in `packages/db/test/rls-visibility.db.test.ts`):

| Role | Sees |
|---|---|
| anonymous | active zones, live merchants and their menus, active fee rules |
| customer | own profile, roles, addresses, orders (+ items, events, payments), ratings, redemptions, referrals, stamps, push subscriptions, notifications; the rider delivering their active order (row + live location) |
| merchant staff | their store (any status), its menu and orders, ratings of the store |
| merchant owner | staff view + invites, ledger entries and payouts of the store, roles of their team |
| rider | own rider row, location, breadcrumbs, offers, orders offered/assigned to them, own ledger and payouts; never their KYC files back |
| coordinator | their zone (even if paused), its merchants, riders (+ profiles, locations, breadcrumbs), orders and offers |
| admin | everything, including KYC documents and the audit log; webhook events stay server-only |

- **Storage**: `menu-photos` (public read; merchant members write `menu-photos/<merchant_id>/…`) and `rider-kyc` (private; riders write `rider-kyc/<rider_id>/…`, only admins read; the BFF will serve short-lived signed URLs and audit each view).
- **Geo helpers**: `zone_for_point(point)` returns the smallest active zone covering a pin; `nearest_available_riders(point, limit, max_m)` returns approved, online riders seen in the last 2 minutes and not on an unfinished order, nearest first (KNN `<->` on GiST), as SECURITY INVOKER so callers only see what RLS allows.
- **Prisma** mirrors the database via `pnpm --filter @klikgo/db db:pull` (introspection + normalisation: minimal `auth.users`, partial indexes dropped). Model and field names stay snake_case, exactly as in SQL.

## 4c. Authentication and authorization (Phase 2)

- **Supabase Auth via `@supabase/ssr`**: sessions live in HTTP-only cookies; the browser never talks to Supabase Auth directly. All auth goes through BFF routes (`/api/auth/*`).
- **Customers and riders: phone OTP.** `/api/auth/otp` normalises to +63 (libphonenumber-js) and checks Klik Go's limits (5 codes/hour/phone, 20/hour/network, 10 guesses/15 min/phone) before Supabase sends anything. Supabase calls the **Send-SMS hook** `/api/hooks/send-sms` (Standard Webhooks signature, `SEND_SMS_HOOK_SECRET`), which texts through `SemaphoreSmsSender` (or `DevSmsSender` when no key is set; it logs a masked number, never the code).
- **Staff: email + password + TOTP.** Merchant, coordinator and admin accounts are invite-only. Staff surfaces and APIs require AAL2 (`mfa_required` → `/auth/mfa`). Passwords: 12+ characters (NIST 800-63B). Sign-in attempts are rate-limited per email and per network.
- **Invites**: an admin calls `/api/admin/invites` → `InviteService` (core) checks `staff.invite` → `SupabaseStaffAccountGateway.createInvite` (service role, `generateLink`) creates the account → the scoped role is granted → the invite is recorded (SHA-256 of the token hash) → the API returns a Klik Go link `/auth/confirm?token_hash=…&type=invite&next=/auth/set-password`, verified server-side. Until an email provider exists, the admin shares the link directly.
- **Authorization in core**: `AuthorizationService.decide(user, action)` → allowed, or `unauthenticated` / `mfa_required` / `forbidden`. Roles come from `user_roles` on every request (`getSessionUser`); identity from `supabase.auth.getUser()`; the AAL from the session. Layout guards: `requireSurface("merchant" | "admin" | "rider")` redirect to sign-in or `/auth/mfa`, or call `forbidden()` → HTTP 403 (`app/forbidden.tsx`). API guards: `requireUser`, `requireAction`.
- **Session refresh**: the proxy (`src/proxy.ts`) calls `getClaims()` on every request that carries a Supabase cookie, rotating expired access tokens into fresh cookies. Logout (`/api/auth/sign-out`) revokes the refresh token; the old cookies stop working.
- **Rate limits** are counters in `private.rate_limit_counters` (fixed windows, atomic upsert in `private.hit_rate_limit`, server-only, cleaned hourly by pg_cron) behind the `IRateLimiter` port.
- **Bootstrap**: `pnpm bootstrap:admin` (ADMIN_EMAIL) creates or recovers the first admin, grants the role, writes an audit row and prints a one-time link. Idempotent.

| Surface | Path | Who | Second factor |
|---|---|---|---|
| customer | `/` (and later `(customer)/*`) | `customer` (everyone who signs up) | no |
| rider | `/rider` | `rider` | no |
| merchant | `/merchant` | `merchant_owner`, `merchant_staff` | AAL2 |
| admin | `/admin` | `admin`, `coordinator` | AAL2 |

## 4d. Merchant onboarding and menus (Phase 3)

- **Applications → stores.** `/partners` posts to `/api/partners/applications` (public, rate-limited per network, honeypot). Rows go to `merchant_applications` (server-written only; admins read all, coordinators their zone) with the zone that covers the pin, or none. `/admin/merchants` approves through `MerchantOnboardingService.approve`: `IStaffAccountGateway.createInvite` creates the owner's account, then `PrismaMerchantApplicationRepository.approve` creates the merchant (active, closed, unique slug), the `merchant_owner` role, the hashed invite, the application status and an audit row in **one transaction**. The admin gets the one-time invite link (Phase 2 flow).
- **Commission.** `merchants.commission_bps` is the agreed rate; `founding_commission_until` waives it (0%) for founding partners' first 90 days. `effectiveCommissionBps(merchant, now)` in core is what settlement (Phase 9) will use.
- **Settings.** Weekly hours are `merchants.hours` (`{ mon: [{open, close}], … }`, at most two windows a day, validated by `WeeklyHoursSchema`); holiday closures are `merchant_closures`; `service_radius_km` is capped by a trigger at the zone's `max_radius_km`. Owners change settings (`merchant.settings`); any team member opens/closes the store and edits the menu (`merchant.manage`).
- **Menus.** `MenuService` converts pesos typed by people into centavos (`pesosToCentavos`), checks that categories and photo paths belong to the store, and every repository write filters by `merchant_id` as well as the row id.
- **Photos.** The browser resizes to ≤1280 px WebP ≤ 200 KB (`lib/compress-image.ts`), asks `/api/merchant/:id/menu/photos` for a one-time signed upload URL (service role, path `<merchant_id>/<uuid>.webp`) and PUTs the file straight to Storage. The `menu-photos` bucket accepts only `image/webp` ≤ 200 KB, so the rule holds even for a client that skips compression.
- **AI menu import.** `/api/merchant/:id/menu/import` (multipart photo) → `MenuImportService` (type/size checks, 10 photos/hour/store) → `IMenuParser`. Production uses `GeminiMenuParser` (REST `generateContent`, `responseSchema` JSON, zod-validated, prices parsed to centavos); only the photo and a fixed prompt are sent. Tests and demos use `FakeMenuParser` (`MENU_PARSER=fake`, ignored on Vercel production); with no key the import page says it isn't set up. Drafts are never saved by this call: the merchant edits them and `/import/confirm` saves them through `MenuService.importReviewedItems`.
- **TanStack Query** holds the menu manager's server state (mutations invalidate the menu query).

## 4e. Customer discovery and cart (Phase 4)

- **Where is the customer?** `/address` sends the pin to `PUT /api/location`, which asks `IServiceArea` (`public.zone_for_point`) for the zone and stores `{location,label}` in the httpOnly `kg_loc` cookie, so guests can browse without an account. Signed-in customers also save the address (`POST /api/addresses`, landmark and contact number required, one default). No zone → `WaitlistForm` → `POST /api/waitlist` (`ServiceabilityService`, 5/hour/network; `waitlist_signups` readable by admins only).
- **Address search** is optional: `PlaceSearchService` → `IPlaceSearch` → `GooglePlaceSearch` (Places API (New), server key, session tokens, 10-minute cache, 60/min/IP). Without `GOOGLE_MAPS_API_KEY` the search box is hidden and the pin map + GPS still work. Map tiles come from `NEXT_PUBLIC_MAP_TILE_URL` (default OpenStreetMap); `proxy.ts` adds its origin to the CSP `img-src`.
- **Feed.** `FeedService` reads stores in the zone (`ICatalogReadRepository`), builds cards (distance by haversine × 1.3 road factor, ETA from prep time + 20 km/h, delivery fee from the pricing strategies, opening status in Asia/Manila incl. closures) and rails; results are cached per zone for 60 s in an `ICache` (`TtlMemoryCache`; one per server instance, fine at pilot scale).
- **Search.** `SearchService` → `PrismaSearchRepository`: `to_tsvector('simple', …)` full text OR `word_similarity` (pg_trgm) on store and dish names, then grouped by store and ranked by relevance or distance.
- **Pricing (OCP).** `PricingService.quote` re-reads prices, options and availability from the DB (`IPricingCatalog`), validates modifier rules, and applies `FeeRule`s: delivery fee strategies tried in order (`DistanceBandFee` → `ZoneBaseFee`) plus surcharges (`SmallOrderFee`, `ServiceFee`). A new fee rule is a new class wired in `container.ts`. The cart UI never computes money; it renders the quote.
- **Cart** is device state only (`lib/cart-store.ts`, Zustand `persist`): store, item ids, option ids, quantities. Adding from another store returns `"replace"` and the sheet asks before clearing.
- **PWA.** `app/manifest.ts`, hand-written `public/sw.js` (versioned caches; cache-first for `/_next/static` and `/brand`, network-first for navigations and `/api/feed`, `/offline` fallback; never caches auth, cart, addresses, merchant or admin responses), registered in production only. `OfflineBanner` listens to `online`/`offline`.

## 4f. Checkout and payments (Phase 5)

```mermaid
sequenceDiagram
  participant B as Browser (/checkout)
  participant API as BFF /api/orders
  participant OS as OrderService
  participant DB as Postgres
  participant PM as PayMongo
  B->>API: POST (Idempotency-Key, ids + choices only)
  API->>OS: placeOrder
  OS->>DB: re-price, promo, insert order (unique customer + key)
  OS->>PM: create Checkout Session (exact total)
  API-->>B: { orderId, checkoutUrl }
  B->>PM: pay on PayMongo's hosted page
  PM->>API: POST /api/webhooks/paymongo (signed)
  API->>DB: webhook_events (once) → payment paid, order placed, ledger capture
```

- **Placing an order.** `OrderService.placeOrder` hashes the request (`IContentHasher`, canonical JSON), returns the existing order for a known `Idempotency-Key` (or `CONFLICT` if the cart differs), re-prices through `PricingService.quoteWithStore`, applies `PromoService` and the tip, then checks: cart issues, deliverable pin, promo, method accepted by the store (COD only where `accepts_cod`), store open now or a valid slot. Online orders start `awaiting_payment`, COD orders `placed`; the database writes the first `order_events` row. The payment starts after the order exists; if PayMongo is down the order waits and the same key resumes.
- **Gateways (OCP).** `PaymentGatewayRegistry` holds `IPaymentGateway`s chosen in `container.ts`: `PayMongoGateway` (when `PAYMONGO_SECRET_KEY` is set) or `FakePaymentGateway` (`PAYMENT_GATEWAY=fake`, never on Vercel production) plus `CashOnDeliveryGateway`. Without a key checkout offers cash only. Services ask the registry by method; nothing switches on method names.
- **Hosted checkout.** PayMongo Checkout Sessions (one line item = the Klik Go total, `reference_number` = order code, `metadata.order_id`). Card numbers never touch Klik Go.
- **Webhooks.** `PaymentWebhookService` → `PayMongoWebhookVerifier` (HMAC-SHA256 of `t.rawBody`, constant-time compare, `te`/`li` by key mode, 5-minute window, `livemode` must match) → `PaymentEventService`: record the event id in `webhook_events` (unique) first, apply, mark processed. Capture is a conditional update (only an unpaid payment), so replays and races credit once. Wrong amount or unknown session: noted on the event, answered 200 (a retry cannot fix it). Paid after the order was cancelled: refunded in full automatically.
- **Timeout.** `pg_cron` runs `private.cancel_unpaid_orders()` every minute: orders still `awaiting_payment` after 15 minutes are cancelled by the system (`order_events.meta = {reason: payment_timeout, by: system}`), the payment is marked failed and the promo redemption released.
- **Ledger.** `LedgerService` builds balanced transactions; the repository writes them under one `txn_id` and a deferred trigger rejects any unbalanced one. Capture: Dr `gateway_clearing` (net) + Dr `gateway_fees`, Cr `customer_deposits`. Refund: Dr `customer_deposits`, Cr `gateway_clearing`. Settlement to merchant, rider and platform accounts happens at delivery (Phase 7/10) because the rider is unknown at capture.
- **Refunds.** `RefundService` (admin, or the zone's coordinator, TOTP): reserve the amount on the payment first (`refunded_centavos` capped by a check constraint), call PayMongo, then complete (ledger) or release the reservation. Status updates arrive as `payment.refund.updated` webhooks.
- **Local and CI.** `/dev/pay` is a stand-in for the hosted page: "Pay" sends a PayMongo-format event signed with `PAYMONGO_WEBHOOK_SECRET` through the real verifier. The real API is exercised by `paymongo.external.test.ts` with a test key (workflow **PayMongo test mode**).

## 4g. Order lifecycle, alerts and live updates (Phase 6)

```mermaid
sequenceDiagram
  participant C as Customer (/orders/[id])
  participant B as BFF
  participant DB as Postgres
  participant RT as Supabase Realtime
  participant M as Store board (/merchant/orders)
  C->>B: POST /api/orders (COD) or webhook (paid)
  B->>DB: order placed → trigger realtime.send(order:<id>, merchant:<id>)
  B-->>M: Web Push "New order" (+ in-app row)
  RT-->>M: broadcast {orderId, status}
  M->>B: GET /api/merchant/:id/orders (refetch)
  M->>B: POST /api/orders/:id/accept {prepMinutes}
  B->>DB: placed → accepted → preparing (one transaction, actor recorded)
  RT-->>C: broadcast → refetch GET /api/orders/:id (stepper)
```

- **One rulebook.** `OrderStateMachine` lists every allowed change and who may make it (a test checks all 100 status pairs × 8 actors). `OrderLifecycleService` (accept with prep time, reject with reason, mark ready, cancel) checks it, finds the role the person acts in for *this* order (the store's staff with TOTP, the zone's coordinator, an admin, or the customer for their own order), and asks the repository to change the status **only if it is still the status it read** (`SELECT … FOR UPDATE`), so two taps or two staff cannot both win. The database still validates every step and writes `order_events` with the actor. People who cannot see an order get "not found".
- **Customer cancellation** is allowed until the store accepts. Rejected or cancelled orders release their promo; paid ones are refunded at once, or by the background job if the gateway is down.
- **Live updates.** An `AFTER` trigger on `orders.status` calls `realtime.send` on private topics `order:<id>` and `merchant:<id>` with ids and the status only. `realtime.messages` has one SELECT policy (`private.can_follow_topic`): the customer, the store's staff with TOTP, the zone's coordinator and admins; there is no INSERT policy, so browsers can only listen. The browser gets its session token from `GET /api/realtime/token` and never calls Supabase Auth; on every event it refetches through the BFF. Screens keep polling slowly as a safety net (fast when Realtime is unavailable).
- **Store confirmation SLA** (docs/BUSINESS.md §5.4) runs in the database: `pg_cron` calls `private.escalate_merchant_sla()` every 30 seconds. At 60 s it queues a text to the store, at 120 s it alerts the zone's coordinators, at 180 s it cancels as the system (`merchant_timeout`), releases the promo and tells the customer. Thresholds live in the `merchant_sla` feature flag (`rollout` JSON; admin editor in Phase 8).
- **Notifications.** `NotificationService` maps each event to a template and each template to channels through a policy table; each channel is one `INotificationSender` (`WebPushSender` with VAPID, `SmsNotificationSender` over the existing Semaphore/dev sender, `InAppNotificationSender`), so email is one more class. Every message is a `notifications` row (the in-app inbox and the send record). Notifications are best effort: a failing recipient lookup or log write is logged (error class only) and skipped, never thrown, so an order change that is already saved cannot fail because of a message; a message that cannot be recorded is still sent. The database queues the SLA messages; the app sends them.
- **Background jobs.** `POST /api/internal/jobs` (bearer `CRON_SECRET`, constant-time check) sends queued messages (`FOR UPDATE SKIP LOCKED` claims) and refunds paid orders that ended early. `pg_cron` calls it every 30 seconds through `pg_net`, reading the app URL and secret from Supabase Vault, so no extra scheduler is needed (OPEN_QUESTIONS Q25).
- **Store board.** `/merchant/orders`: New (3-minute countdown, prep chips 10/15/20/30, reject reasons, quick "sold out" per item), Preparing (ready-by time, Mark ready), Ready, Picked up (Phase 7). A Web Audio chime rings every 2.5 s while any order is new; browsers need one tap ("Turn on sound") to allow it. "Get alerts on this device" subscribes the browser to Web Push via the service worker.

## 4h. Dispatch, rider app and live tracking (Phase 7)

```mermaid
sequenceDiagram
  participant M as Store (board)
  participant B as BFF
  participant DB as Postgres + PostGIS
  participant R as Rider app (/rider)
  participant C as Customer (/orders/[id])
  M->>B: POST /api/orders/:id/accept
  B->>DB: nearest_available_riders(store, 5 km) → offer (expires in 30 s)
  DB-->>R: broadcast rider:<id> "offer" (+ Web Push)
  R->>B: POST /api/rider/offers/:id/accept
  B->>DB: assign rider, fix pay (conditional on the offer being open)
  loop every 7 s while moving
    R->>B: POST /api/rider/location
    B->>DB: upsert rider_locations (≥ 4 s apart)
    DB-->>C: broadcast order:<id> "location" → GET /api/orders/:id/tracking
  end
  R->>B: arrived → picked up → delivered (PIN or photo)
  B->>DB: ready → picked_up → delivered as the rider + settlement ledger (one transaction)
```

- **Who gets the job.** `DispatchService` asks `nearest_available_riders` (active, online, seen in the last 2 minutes, not on an unfinished order, within `max_distance_m`) for riders in the order's zone who were not offered this order and have no open offer, then lets an `IDispatchStrategy` choose. `NearestAvailableStrategy` takes the nearest rider who can carry the order's cash: for cash on delivery, cash already held (the ledger's `rider_cash_on_hand` balance) plus the order total must stay within the rider's `cash_limit_centavos`. A new rule (zone priority, ratings, batching) is a new strategy.
- **Offers.** One rider at a time; the pay from `IRiderPayRule` (`DistancePayRule`) is shown upfront and fixed on the order when accepted; tips go to the rider on top. Offers last `offer_seconds` (30). A decline re-dispatches at once; an expired offer is moved on by the background job, which `pg_cron` now runs every **10 seconds** (was 30) so an offer never waits more than ~40 s. Every change is conditional (`FOR UPDATE` on the order and the offer), so two riders cannot both win and a late accept is refused. After `max_attempts` offers, or when nobody is left nearby, the zone's coordinators get a push/in-app alert once (`dispatch_flagged_at`), and dispatch keeps trying riders who come free. Dispatch starts when the store accepts, or `lead_minutes` before the food is ready when `start` is `before_ready`. All settings live in the `dispatch` feature flag (`rollout` JSON; admin editor in Phase 8).
- **The job.** Arrived at store (`dispatch_status = at_store`), picked up (only once the store marked it ready) and delivered are the rider's transitions in `OrderStateMachine`; the repository sets the rider as the actor so the database guard and `order_events` record them. Delivery needs the customer's PIN for orders at or above `pin_threshold_centavos` (issued by a trigger into `order_delivery_pins`, readable only by the customer; 5 tries per 10 minutes through `IRateLimiter`), otherwise a photo stored by the server in the private `delivery-proofs` bucket. Delivery and the settlement ledger (merchant payable less commission, rider pay + tip, platform revenue, cash with the rider for COD) are one transaction. Founding stores pay no commission until their date.
- **Privacy.** Offers show the store and only the drop-off's barangay; the address, landmark and notes come after accepting. The rider sees the customer's number masked to the last 4 digits; calling goes through a relay later (stub). The customer sees the rider (first name, plate, position) only between assignment and delivery. Positions are refused while offline and stop being shown after delivery.
- **Live updates.** New topic `rider:<id>` (the rider only): `offer` events and status changes of their job. The rider's position upsert broadcasts `location` on `order:<id>` for their active orders; payloads carry ids only and clients refetch through the BFF. The customer's map refetches at most every 5 seconds.
- **PWA limits and when to build an Expo app.** Browsers do not run GPS in the background: when the rider locks the phone or switches apps, `watchPosition` stops and Klik Go stops receiving positions (dispatch then treats the rider as unavailable after 2 minutes). The rider app keeps the screen on with the Screen Wake Lock API and asks riders to keep it open; iOS Safari supports Wake Lock from 16.4, older phones need a longer screen timeout. This is acceptable for the pilot (one zone, riders on the app during shifts). Build a native rider app (Expo, background location + foreground service, push for offers) when any of these hold: riders regularly lose offers because the screen was off, live-map gaps exceed a minute during deliveries, the fleet passes ~30 active riders, or riders need navigation in another app while still being tracked. The BFF routes stay the same, so the native app is a new client, not a new backend.

## 4i. Coordinator and admin console (Phase 8)

- **Who sees what.** `/admin` opens for admins and zone coordinators with TOTP. `ConsoleAccess` turns the session into a zone scope (`all` for admins, the coordinated zones otherwise) and every service filters by it; an order, rider or document outside the scope reads as **not found**. Platform changes (zones and fees, stores, settings, staff) need `ops.platform` (admins). The database repeats the rule: `order_support_notes` RLS, and the `zone:<id>` Realtime topic is followed only by that zone's coordinators (TOTP) and admins.
- **Audit.** Each console action writes one append-only `audit_logs` row through the `IAuditLog` port after the change succeeds: actor, acting role (admin if they are one), action (`order.assign_rider`, `kyc.view`, `fee_rule.update`, …), entity and a small `meta` with the reason. Reasons are required (zod) for anything that changes an order, a rider or a store.
- **Live board.** Orders from placed to picked up with an SLA timer per step: store confirmation 3 min, cooking = the store's prep time, pickup 10 min after ready, delivery 30 min after pickup; amber at 80%, red at 100% (`slaOf`, thresholds in `SLA_TARGETS`). The map shows riders and order drop-offs; the console listens on `zone:<id>` (`status` and `location`) and polls as a safety net.
- **Hands-on actions.** Assigning or reassigning a rider (approved, same zone, not on another job) withdraws open offers and fixes the pay with the same `DistancePayRule`; cancel and refund reuse the lifecycle and refund services (so the state machine and ledger rules hold) and add the audit row.
- **Zones.** Fees, radius (within the zone type's band: barangay 3–5 km, city 8–15, provincial 20–40), status, coordinator and fee rules. Outlines are drawn in a small Leaflet editor (click to add, drag to move); `checkOutline` refuses self-crossing outlines and PostGIS `ST_IsValid` checks again. Orders snapshot their fees, so fee changes reach new quotes only.
- **Rider onboarding.** Applicants apply at `/become-a-rider` and upload the Appendix B documents (government ID, licence, OR/CR, selfie with ID, GCash/Maya account) through the BFF into the private `rider-kyc` bucket. Reviewers open each through a 60-second signed URL (each view audited), accept or reject with a reason the rider sees, and approve once all five pass. Suspended riders are taken offline at once.
- **Stores.** Suspending also closes the store; a commission change can start on a later date (`next_commission_bps/from`), and settlement uses `private.commission_bps(merchant, now())`.
- **Settings.** Feature flags are edited in the console; the `dispatch` and `merchant_sla` settings are validated by zod schemas (`FLAG_ROLLOUT_SCHEMAS`) before saving. Editing notification wording moved to Phase 11 (OPEN_QUESTIONS Q33).

## 4j. Ratings, reorder, promos, referrals and loyalty (Phase 9)

- **Ratings.** `RatingService` (core `retention`) lets the customer rate the store and the rider separately and the rider rate the customer: one row per order, rater and target, within 7 days of delivery, changeable for 24 hours. Averages (`merchants`, `riders`, `profiles.rating_avg`) are kept by a database trigger on insert, score change and delete. A score of 2 or less opens a `support_tickets` row in the same transaction (summary with tags only; the comment stays on the rating). Coordinators see their zone's tickets in `/admin/tickets`.
- **History and reorder.** `OrderHistoryService` lists the customer's orders (20 per page, keyset on `created_at`) and turns a past order back into cart lines priced by `PricingService` today; removed, sold-out or changed lines are flagged and nothing is placed.
- **Promos.** `PromoService` composes `DiscountStrategy` classes (percent with cap, fixed, free delivery with cap) and `PromoRule` classes (window, owner, zone, store, first N orders, minimum, total uses and peso budget, uses per customer). Uses per customer count the account, a hash of its phone and a hash of the app's device id (`X-Device-Id`, a random id the PWA keeps in localStorage). `private.guard_promo_redemption` repeats the caps and per-customer check under a row lock when the order is stored; a refusal comes back as `promo_refused`, so two orders at the same moment cannot both take the last use.
- **Referrals and loyalty.** `RewardsService` gives each customer a referral code (`profiles.referral_code`). Referral and loyalty rewards are **personal promo codes** (`promos.owner_id`, `source`), so checkout, the ledger (`promo_expense`) and refunds handle them like any promo. Delivered orders are processed once by the background job (`orders.rewards_processed_at`): a stamp for orders of ₱150+, a free-delivery voucher at 10 stamps, and the referral reward (₱50 each) or a void when the first order went within 50 m of the referrer's saved address or past drop-off. One referral per device is a unique index.

## 4k. Finance: settlements, payouts and reports (Phase 10)

- **Weeks.** Monday 00:00 to Sunday 24:00 in Asia/Manila (UTC+8, no daylight saving); `weekOf`, `previousWeek`, `weekStarting` in core `finance/week.ts`.
- **Settlement.** `SettlementService` reads, per store and rider, the payable balance up to the week's end (all unsettled money, so failed or carried amounts come back) and, for riders, the cash on delivery still held. Stores are paid the balance; riders the balance less the cash held (that part is netted: `rider_payable` → `rider_cash_on_hand`). Each payout posts `payable → payouts_due` for its amount, with one line per order plus carried-over and cash lines. Balances under ₱100 wait. The `settlement_runs` row is the lock, so a week settles once; the background job settles last week on its first run after Monday 00:00.
- **Paying.** Pilot payouts are sent by hand: admins download the transfer list (CSV), transfer, and mark each paid with the reference (`payouts_due → platform_cash`); a trigger freezes paid payouts. Failed payouts post `payouts_due → payable`, so the next settlement pays them. `IDisbursementGateway` (`ManualDisbursement` now) leaves room for a disbursement API adapter.
- **Cash hand-ins.** Coordinators record cash a rider hands in (`platform_cash ← rider_cash_on_hand`, never more than held), which also frees the rider's cash limit for dispatch.
- **Reports.** By zone and week: GMV = subtotal + delivery, service and small-order fees of delivered orders (before promos, without tips); take rate = (commission + platform-kept fees) ÷ GMV, where that numerator is the `platform_revenue` credits (commission plus fees after rider pay); contribution = platform revenue − promo cost − gateway fees − refunds; cash share = cash-on-delivery orders ÷ delivered orders. The ledger export maps every account to the chart of accounts (`CHART_OF_ACCOUNTS`, docs/BUSINESS.md §6.5).
- **CSV.** `toCsv` writes UTF-8 with a byte-order mark, CRLF, quoted text, bare numbers (`csvPesos`, never floats) and an apostrophe before text starting with `= + - @` (no formula injection).
- **Who sees money.** Payout accounts, payouts and their lines: the store owner (not staff), the rider and admins (RLS); hand-ins: the rider, the zone's coordinator and admins; settlement runs: admins. Every finance action is audited (`settlement.run`, `payout.export`, `payout.paid`, `payout.failed`, `cash.received`, `ledger.export`).

## 4l. Hardening: security, privacy, observability, resilience (Phase 11)

- **API guard (proxy).** Every `/api/*` request except health checks, webhooks, Supabase hooks and the jobs endpoint passes `guardApiRequest` (`server/http/api-gate.ts`) before its handler: state-changing requests whose `Origin` or `Sec-Fetch-Site` shows another site are refused (403); then one hit on the Postgres rate limiter, keyed by the signed-in account (user id from the JWT the proxy already verifies) or by IP: 60 changes/min, 300 reads/min per account, 600 reads/min per IP (carriers share IPs). A limiter outage lets requests through and logs it. Service-level limits (OTP, places, exports) stay as they were.
- **Request ids.** `runRoute` runs each handler inside `runWithRequestContext`; the pino logger adds `requestId` to every line written meanwhile, so service logs carry it without passing it around.
- **Errors.** `ErrorReportingService` scrubs (`scrubPii`: phone numbers, emails, long digit runs, tokens, personal field names) and sends to `IErrorReporter`: `SentryErrorReporter` posts envelopes with `fetch` (no SDK, no browser script, no CSP change) when `SENTRY_DSN` is set. Sources: unexpected 500s (`onUnexpectedError` sink in `api-response.ts`), uncaught render errors (`instrumentation.ts` `onRequestError`) and browser crashes (`ClientErrorReporter` and `error.tsx` → `POST /api/client-errors`, 20 per minute per IP).
- **Funnel analytics.** `FunnelStep` and `trackFunnel` post `home_viewed`, `store_viewed`, `cart_item_added`, `checkout_started`, `order_placed`, `order_paid` to `/api/events`; `AnalyticsService` keys them by account id or the app's random install id (X-Device-Id), ids of stores and orders only, and drops them when the browser sends DNT or GPC. `PostHogAnalytics` captures server-side (GeoIP and person profiles off) when `POSTHOG_API_KEY` is set.
- **Health.** `/api/health/ready` adds a storage probe (lists one object in the private KYC bucket). `/admin/system` (admins) shows background job lag from `job_runs` (every run of `/api/internal/jobs` is recorded; 3 days kept; unhealthy after 2 minutes without a good run), pg_cron schedules and their last result, webhooks that failed or are stuck over 5 minutes, and orders that missed the store or rider deadline (24 h).
- **Consent.** `LEGAL_VERSIONS` (dated) in `packages/types`. After any sign-in (`otp/verify`, `mfa/verify`) `ConsentService.landingFor` sends people without the current versions to `/consent?next=…`; the agreement is stored in `consents` (one row per document and version). Changing a date asks everyone again.
- **Data rights.** `/account`: `GET /api/me/export` (JSON of profile, roles, consents, addresses, orders with items, ratings, rewards, and for riders the rider record, document list and payouts; 3 a day; audited) and `POST /api/me/delete` (typed `DELETE`). Deletion waits while anything is in progress (active order or delivery, cash held, money owed, any staff role), then `private.erase_account` anonymises in one transaction (contact fields, addresses, devices, notifications, waitlist rows, rating comments, rider location history and payout account; order addresses reduced to barangay and city, drop-off rounded to ~1 km; profile `deleted`) and the Supabase user is soft-deleted (sign-in gone, id kept for financial records). Retrying finishes a half-done deletion.
- **KYC retention.** `kyc_retention` setting (default: rejected files after 90 days, riders suspended or erased after 365 days / at once). The background job deletes due files from the private bucket, marks rows `purged_at` and audits `kyc.purged` (system actor).
- **Scheduled reports (14.2e).** `ConsoleReportsService` makes reports from six read models (`PrismaReportData`), writes CSV, Excel (`fflate`) or PDF (`pdf-lib`) through `IReportRenderer`s, and stores the file in the private `reports` bucket (`IReportFiles`). The background job claims due `report_schedules` with `FOR UPDATE SKIP LOCKED` and a 10-minute lease, makes up to five per run, records each in `report_runs`, tells the recipients (`report_ready`, push + in-app) and sets the next Manila run time; it also deletes files older than 90 days (the run row stays). Downloads stream through the BFF and are audited.
- **Uploads.** `verifiedFileType` checks magic bytes against the declared family for KYC documents (photo or PDF), delivery photos and menu imports; files are stored under their real type.
- **Resilience switches.** `IFeatureSwitches` (feature flags cached 10 s; the settings page clears the cache on its server at once): `online_payments` off → checkout offers cash on delivery only and refuses online orders with a clear message; `flat_delivery_fee` on → `FlatZoneFee` (zone base fee) replaces the distance strategies. When address search fails, `PlaceSearchService` answers with one message telling the customer to drop the pin, and the address screen shows it (the pin and "use my location" never needed the maps API).
- **Performance.** Lunch-peak load test (`load/`, runbooks/LOAD_TEST.md); a new order now notifies the store team in parallel batches of 10.

## 4m. Pilot launch (Phase 12)

- **Invite gate.** `invite_only` (off by default; rollout `max_customers`). `PilotInviteService` implements `IOrderingAccess`: `OrderService.placeOrder` refuses customers without a redeemed code (403 with a clear message) and the checkout quote returns `inviteRequired` so the page links to `/join`. After sign-in, plain customers (no rider or staff role) without access land on `/join?next=…` (after the consent screen). Codes live in `pilot_invites` (8 characters without look-alikes, named batches, optional expiry); `private.redeem_invite` redeems under an advisory lock so the `max_customers` cap can't be overshot, one code per person and one person per code. Admins create batches and text codes to the oldest uninvited waitlist sign-ups (`/admin/invites`, audited). Flyers link to `/join?code=…`.
- **Pilot switches.** `IPilotSettings` (feature flags, cached 10 s, cleared on change): `pilot_scope` limits the store categories in the feed and search (off by default; `food` when on); `scheduled_orders` off empties the checkout slots and refuses scheduled orders.
- **Rider online time.** `rider_shifts`, opened and closed by a trigger on `riders.is_online`, so utilisation and pay per online hour don't depend on the app remembering to log.
- **KPIs.** `KpiService` (admins) reads `IKpiRepository.figures(from, to)` for today, 7 and 30 Manila days and a 14-day trend, and derives AOV, take rate, contribution per order (platform revenue − promos − gateway fees − refunds per delivered order), completion and platform-cancellation rates, cash share, repeat customers, store confirmation time (placed → accepted), delivery time (accepted → delivered), rider utilisation (job accepted → delivered ÷ online time) and pay per online hour, against the targets of BUSINESS §13. NPS, crash-free sessions and uptime come from the survey, Sentry and the uptime monitor.
- **Smoke test.** `features/smoke` and `features/health.feature` (`@smoke`) use public API calls only, so `Actions → Smoke test (production)` runs them against the live app daily; placing (and cancelling) a cash order is opt-in.
- **Promotion.** `Deploy database migrations` runs staging (`STAGING_`-prefixed secrets) then production (approval on the `production` environment). docs/LAUNCH.md holds the environments, checklist, dry runs and go/no-go.

## 4n. Pabili (Phase 13)

- **Model.** A Pabili order is an ordinary `orders` row with `kind = 'pabili'` and no store (`merchant_id` null; check `orders_kind_merchant`), cash on delivery only (`orders_pabili_cod`). `pabili_requests` (1:1) holds the shop name, notes, pin, the customer's budget and, once bought, the item cost (≤ budget, database check), the receipt path and time; `pabili_items` the list with each line's outcome. `subtotal_centavos` stays 0: the item cost passes from customer to rider and is not platform money; the order total is the delivery fee + the Pabili fee.
- **Lifecycle.** The statuses are reused with Pabili rules in `OrderStateMachine` (`kind` argument): placed → accepted by the system in the same transaction (no store to confirm), accepted → preparing by the rider ("shopping"), preparing → ready by the rider ("bought", with the receipt). Pickup, delivery and dispatch are unchanged, because dispatch already starts at `accepted`. `escalate_merchant_sla` ignores Pabili orders. The customer may cancel until a rider is assigned (`customerMayCancel`).
- **Store-less reads.** Server SQL joins `private.order_pickups` (shop or store name, address and point) instead of `merchants`; `order.view` never matches a store-less order to a store grant (a null-to-null match would have exposed it to every coordinator); the broadcast skips the `merchant:` topic; ratings offer the rider only.
- **Dispatch.** `PabiliFloatStrategy` wraps the nearest-rider strategy and keeps only riders whose `pabili_float_centavos` covers the budget; cash limits still apply to the fees collected.
- **Service.** `PabiliService` (quote, place with Idempotency-Key, view with a five-minute receipt link, start shopping, record purchase, set float). Settings come from the `pabili` flag (`IPabiliSettings`, cached 10 s and cleared on change). Receipts: `IReceiptStorage` → `SupabaseReceiptStorage` (private bucket `pabili-receipts`, type checked from the bytes).

## 5. Folder map

```
apps/
  web/                      Next.js BFF + all web surfaces (the only deployable)
    src/proxy.ts            Next 16 Proxy: request id + CSP nonce on every request
    src/app/                routes (UI) and src/app/api/* (BFF handlers); icon.svg, apple-icon.png, fonts.ts
    src/server/             container.ts, env.ts (zod), http/ (envelope, request id)
    src/security/           CSP builder, static security headers
    src/i18n/               next-intl config (en, fil; cookie NEXT_LOCALE)
    messages/               en.json, fil.json (same keys, unit-tested)
    public/brand/           production logo SVG/PNG and PWA icons (docs/BRAND.md)
    e2e/                    Playwright specs (projects: mobile-pixel-7, desktop-chrome)
packages/
  core/                     pure TS domain: services, ports, Result, errors, money, time
    src/testing/            Fakes for ports (FakeClock, MemoryLogger, …)
  adapters/                 port implementations (pino logger, system clock, later gateways)
  db/                       Prisma 7 schema + client (mirrors supabase/migrations); prisma.config.ts
    scripts/                pull-schema.mjs (db:pull/db:check), generate-erd.mjs (db:erd)
    src/testing/            DbFixtures + asUser() for DB tests and Cucumber
    test/                   DB integration tests (*.db.test.ts): RLS, geo, integrity, seed
  types/                    shared zod schemas (API envelope, request/response DTOs)
  config/                   tsconfig bases, ESLint flat config (+ boundary rules), Prettier, design tokens
  ui/                       shared shadcn/ui-style components (Button, BrandLogo, cn)
features/                   Cucumber.js: *.feature, step_definitions/, support/ (world: API client, DB helper, browser)
supabase/                   CLI config, migrations/, seed.sql
scripts/                    repo tooling (with-server.mjs)
.github/                    CI (+ actions/setup composite), CodeQL, Dependabot, PR template
docs/brand/                 logo source (Excalidraw SVG), original PNG, outlined SVG
```

Package names are `@klikgo/<name>`. Workspace packages export TypeScript source (no build step); Next.js compiles them through `transpilePackages`.

## 6. Cross-cutting concerns

### Security headers
- **CSP** (per request, in `src/proxy.ts`, the Next.js 16 Proxy that replaced middleware): `default-src 'self'`; `script-src 'self' 'nonce-…' 'strict-dynamic'` (plus `'unsafe-eval'` only in `next dev`); `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `upgrade-insecure-requests`. The Supabase origin is added to `connect-src` (https + wss) and `img-src` when `NEXT_PUBLIC_SUPABASE_URL` is set. `style-src` allows `'unsafe-inline'` because Next.js injects style attributes; styles cannot run code.
- **Static** (`next.config.ts`): HSTS 2 years + preload, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy` that allows only geolocation and camera for our own origin, COOP `same-origin`. `X-Powered-By` is removed.
- Because the nonce changes per request, pages render dynamically (`connection()` in the root layout).

### Logging
- `Logger` port in core; `createPinoLogger` adapter writes one JSON line per event with `service`, `level`, ISO `time` and `requestId`.
- Personal data and credentials are redacted by key (`phone`, `email`, `fullName`, `address`, `authorization`, `cookie`, `password`, `token`, …), up to 3 levels deep.

### Configuration
- `apps/web/src/server/env.ts` validates env vars with zod. Errors name the variable, never its value. `.env.example` lists names only.

### i18n
- next-intl without locale-prefixed URLs (links shared in FB/Viber groups stay short). Locale comes from the `NEXT_LOCALE` cookie, default `en`, also `fil`. `timeZone` is fixed to Asia/Manila.

### Design system
- Brand: the KGo logo, blue `#228be6` + yellow `#ffd43b`, Lilita One display type. Rules, files and contrast table in `docs/BRAND.md`.
- Tailwind v4, CSS-first. Tokens live in `packages/config/tailwind/tokens.css` (`brand-*` = Open Color blue, `accent-*` = Open Color yellow, `ink`, `surface`, `font-display`, `min-h-tap` = 44 px), mirrored in `packages/config/src/tokens.ts`. A unit test keeps them in sync and checks WCAG AA contrast.
- Lilita One is self-hosted with `next/font/local` from `@fontsource/lilita-one` (`apps/web/src/app/fonts.ts`), so no request goes to Google and the CSP stays `font-src 'self'`.
- shadcn/ui conventions (`components.json`, `cn`, `cva`, Radix `Slot`) in `packages/ui`.

## 7. Testing strategy

| Layer | Tool | Where | Runs against |
|---|---|---|---|
| Domain services, helpers | Vitest | `*.test.ts` next to code | in-memory Fakes |
| Route handlers | Vitest | `src/app/api/**/route.test.ts` | container with real adapters, no network |
| Business scenarios | Cucumber.js (Gherkin) | `features/` | running server (`next start`) + local Supabase for `@db` |
| UI flows | Playwright | `apps/web/e2e/` | production build, Pixel 7 + desktop Chrome, axe a11y |
| Database / RLS | Vitest against the local DB (`pnpm test:db`) + Cucumber `@db` | `packages/db/test`, `features/` | `supabase start`; each test in a rolled-back transaction |

CI (`.github/workflows/ci.yml`) runs on Node 26 with pnpm 12 installed from npm by `.github/actions/setup` (first-party actions only): job **static** (format, lint, typecheck, unit + coverage) and job **e2e** (supabase start → db reset → DB integration tests → Prisma/ERD drift checks → build → start server → Cucumber → Playwright, reports uploaded as artifacts). CodeQL runs on every PR and weekly.

## 8. Deployment

- Vercel project with **Root Directory = `apps/web`**, framework Next.js, Node.js 26.x (or 24.x). Vercel installs at the monorepo root with the pnpm version in `packageManager` (setup notes: docs/OPEN_QUESTIONS.md Q1).
- Env vars are set in Vercel (Preview and Production) and never committed.
- Before taking real orders: Vercel Pro (Hobby is non-commercial) and Supabase Pro (backups, no pausing). See docs/BUILD_PLAN.md §2.

## 9. Decision log

| Date | Decision | Why |
|---|---|---|
| 2026-11-04 | Next.js BFF + `packages/core` instead of NestJS | BUILD_PLAN §2: one host, no cold starts, keeps SOLID ports |
| 2026-11-04 | Supabase SQL migrations are the source of truth; Prisma mirrors | RLS, PostGIS and pg_cron cannot be expressed in Prisma schema |
| 2026-11-04 | Next.js 15.5, Prisma 6, TypeScript 5.9, ESLint 9, Tailwind 4 | Plan specified Next 15 (superseded 2026-11-05) |
| 2026-11-05 | Latest stable everywhere: Node 26 LTS, pnpm 12, Next 16, React 19.3, TS 6.0, ESLint 10, Vitest 5, Prisma 7, Playwright 1.64, Supabase CLI 3 | Owner: "use what is up to date" (OPEN_QUESTIONS Q2). TS 7 and Prisma 8 wait (Q9) |
| 2026-11-05 | Prisma 7: CLI URL in `packages/db/prisma.config.ts` (`DIRECT_URL`), runtime via `@prisma/adapter-pg` (`DATABASE_URL`) | Prisma 7 removed `url`/`directUrl` from the schema |
| 2026-11-05 | pnpm 12 supply-chain defaults kept: `allowBuilds` allowlist, `minimumReleaseAge` (1 day) | Blocks freshly published (possibly hijacked) versions; Dependabot cooldown is 2 days |
| 2026-11-05 | KGo brand (blue `#228be6`, yellow `#ffd43b`, Lilita One) | Owner-supplied logo (OPEN_QUESTIONS Q7); see docs/BRAND.md |
| 2026-11-05 | Order transitions and event logging enforced by DB triggers | Defence in depth: no path can skip a step or change status without an `order_events` row; Phase 6 OrderStateMachine uses the same table |
| 2026-11-05 | Clients get column-level write grants only; orders/payments/ledger are server-written | Least privilege on top of RLS; a leaked anon/user JWT cannot alter money or order state |
| 2026-11-05 | SECURITY DEFINER helpers live in schema `private` | Not exposed by PostgREST; avoids RLS recursion; tested |
| 2026-11-05 | Prisma schema generated by introspection (`db:pull`), not hand-written | SQL is the source of truth; CI drift check keeps them equal |
| 2026-11-05 | DB tests run as real roles via `asUser()` (role + `request.jwt.claims`) in rolled-back transactions | Proves RLS exactly as clients hit it; tests never change the seed |
| 2026-11-05 | Auth only through BFF routes with `@supabase/ssr` cookies; roles re-read from `user_roles` per request | Never trust client roles (CLAUDE.md); one place for rate limits and logging |
| 2026-11-05 | Klik Go's own OTP/sign-in rate limits in Postgres (`private.hit_rate_limit`) | Supabase sees every request from the BFF's address, so its per-IP limits cannot tell customers apart; no extra paid service |
| 2026-11-05 | Invite links built from `generateLink` token hashes and verified server-side (`/auth/confirm`) | Works before an email provider exists (admin shares the link); no tokens in URL fragments |
| 2026-11-05 | `forbidden()` (Next 16 `experimental.authInterrupts`) for wrong-role access | Real HTTP 403 for the acceptance criterion; revisit if the API changes when it leaves experimental |
| 2026-11-05 | Partner applications in their own table, not `merchants(status=pending)` | An applicant has no account yet and `merchants.owner_id` is required; approval creates both in one transaction (OPEN_QUESTIONS Q15) |
| 2026-11-05 | Photos uploaded browser → Storage via a BFF-issued signed URL; bucket enforces WebP ≤ 200 KB | No image bytes through Vercel functions; the size rule cannot be bypassed |
| 2026-11-05 | Leaflet + OpenStreetMap tiles for the pin map | No API key for the MVP; swap behind the Phase 4 maps adapter if tile usage grows (Q17) |
| 2026-11-05 | Leaflet (not MapLibre GL) for the customer address map | ~40 KB vs ~250 KB of JS on the address screen; raster tiles are enough for dropping a pin; the tile URL is configurable (Q17) |
| 2026-11-05 | Native `<dialog>` bottom sheet (not vaul) | vaul is unmaintained; `<dialog>` gives focus trapping, Esc and the backdrop for free |
| 2026-11-05 | Hand-written service worker (not next-pwa / Serwist) | Both need webpack plugins and the app builds with Turbopack; the worker is ~60 lines and versioned |
| 2026-11-05 | Guest delivery pin in an httpOnly cookie; addresses saved only for signed-in customers | Browse before sign-up (lower friction); Server Components can read the pin to price the feed |
| 2026-11-05 | Featured promos opt-in (`promos.is_featured`) | Codes stay private unless marketing chooses to show them on Home |
| 2026-11-05 | Search in Postgres (FTS + pg_trgm), no search service | Tens of stores per zone; one less paid service; typo-tolerant enough |
| 2026-11-05 | Blocking (non-streamed) metadata for all clients (`htmlLimitedBots: /.*/`) | Streamed metadata lands in `<body>`, where Chrome ignores the manifest link, so store pages were not installable; link previews also need `<head>` tags |
| 2026-11-05 | Lighthouse budget in CI = median of 3 mobile runs | Simulated-throttling scores swing ±5 between runs; one bad run should not fail a PR |
| 2026-11-05 | Liveness `/api/health` and readiness `/api/health/ready` (database reachable + `LATEST_MIGRATION` applied) | A deploy whose database is missing migrations answered customers with 500s; monitors and the owner can now see why |
| 2026-11-05 | Migrations deploy to hosted Supabase from GitHub Actions on merge to `main` (`deploy-migrations.yml`, `production` environment) | The hosted schema can no longer fall behind the app; seed data is never pushed |
| 2026-11-05 | Placeholder sign-in code (env, customers only, auto-off with SMS) via admin find-or-create + random one-time password | Owner wants testing before SMS is paid for; Supabase still issues the session and real OTP stays the default path (OPEN_QUESTIONS Q20) |
| 2026-11-05 | Philippine mobiles validated by pattern (+63 then 10 digits starting 8/9), not libphonenumber | The library rejected new real prefixes (e.g. DITO 0895–0898); DB checks match |
| 2026-11-05 | Launch zones loaded by migration from PSA/PSGC boundaries (simplified ~5 m) | Zones are reference data every environment needs; one source of truth, reviewable in a PR; the seed only adds fake people and stores |
| 2026-11-06 | PayMongo hosted Checkout Sessions, not Payment Intents + our own card form | Card data never reaches Klik Go (smaller PCI scope); one integration covers GCash, Maya, cards and QR Ph |
| 2026-11-06 | One PayMongo line item equal to the Klik Go total | Fees, promos and tips are computed by Klik Go; the amount charged must match the order exactly |
| 2026-11-06 | Online payments are held as `customer_deposits` until delivery | The rider and final split are unknown at capture; settlement moves the deposit (Phase 7/10) |
| 2026-11-06 | Unpaid orders cancelled after 15 minutes by pg_cron; late payments refunded automatically | PayMongo sends no event when a session expires; the store should not wait 30 minutes for an unpaid order |
| 2026-11-06 | `payment.failed` is acknowledged and ignored | It names a payment intent, not the checkout session Klik Go stores; the customer can still retry on the same session (OPEN_QUESTIONS Q21) |
| 2026-11-06 | Order codes (`KG-XXXXXX`) generated by the database | Every writer gets a unique, readable code without a round trip |
| 2026-11-06 | Idempotency in the database (unique customer + key, request hash) | Survives server restarts and parallel requests; the same answer for a retry |
| 2026-11-06 | Store SLA escalation in SQL (pg_cron every 30 s), sending in the app | Timers survive deploys and need no extra service; only the app holds SMS and push keys |
| 2026-11-06 | Realtime broadcast from a DB trigger, private topics, refetch through the BFF | Every status change is announced whoever made it; payloads carry no personal data; the BFF stays the only data path |
| 2026-11-06 | Browser gets its access token from `/api/realtime/token` | Private channels need the user's JWT; the browser still never calls Supabase Auth |
| 2026-11-06 | pg_net + Vault trigger the app's jobs every 30 s | Vercel Hobby cron runs daily at most; GitHub Actions schedules are 5 min+ and best-effort |
| 2026-11-14 | One audit row per console action, written by the service | the service knows the reason and the acting role; SQL triggers would not |
| 2026-11-14 | Leaflet outline editor instead of terra-draw | no new dependency; zones have few corners; PostGIS validates |
| 2026-11-13 | Dispatch in the app, candidates in SQL | PostGIS finds nearby riders; strategy, pay rule and cascade stay testable in `packages/core` |
| 2026-11-13 | Background jobs every 10 s | 30-second offers must move on promptly; the jobs endpoint is cheap when idle |
| 2026-11-13 | PWA rider app first, Expo later | ships with the web app; background GPS limits documented with the triggers for a native app (§4h) |
| 2026-11-06 | `web-push` library for VAPID | Payload encryption (RFC 8291) is easy to get subtly wrong by hand |
| 2026-11-06 | Accept = accepted then preparing in one call | docs/BUSINESS.md §5.2 step 3: confirming and starting preparation are one action for the store |
| 2026-11-04 | Cookie-based locale (no `/fil/...` URLs) | short shareable links; SEO not a pilot goal |
