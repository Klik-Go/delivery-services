# Klik Go — Entity relationship diagram

> Generated from the migrated database by `pnpm --filter @klikgo/db db:erd`; do not edit by hand.
> Source of truth: `supabase/migrations`. CI fails if this file is out of date.

Conventions: money columns are integer centavos (`*_centavos`), times are `timestamptz` (UTC),
locations are PostGIS `geography` (SRID 4326). `PK` primary key, `FK` foreign key, `UK` unique.
Cardinality: `||` exactly one, `|o` zero or one, `o{` zero or many. `auth_users` is Supabase Auth's user table.

## People, roles and zones

```mermaid
erDiagram
  profiles ||--o{ addresses : "user_id"
  profiles |o--o{ beta_testers : "added_by"
  profiles |o--o{ beta_testers : "removed_by"
  profiles |o--o{ call_requests : "caller_id"
  profiles |o--o{ chat_messages : "sender_id"
  profiles ||--o{ chat_reads : "user_id"
  profiles |o--o{ cod_remittances : "received_by"
  zones ||--o{ cod_remittances : "zone_id"
  profiles ||--o{ consents : "user_id"
  profiles |o--o{ console_roles : "created_by"
  profiles ||--o{ device_push_subscriptions : "user_id"
  profiles |o--o{ feature_flags : "updated_by"
  zones ||--o{ fee_rules : "zone_id"
  profiles |o--o{ invites : "accepted_by"
  profiles |o--o{ invites : "invited_by"
  merchants |o--o{ invites : "merchant_id"
  zones |o--o{ invites : "zone_id"
  profiles |o--o{ ledger_adjustments : "created_by"
  profiles ||--o{ loyalty_stamps : "customer_id"
  profiles |o--o{ merchant_applications : "reviewed_by"
  zones |o--o{ merchant_applications : "zone_id"
  profiles ||--o{ merchants : "owner_id"
  zones ||--o{ merchants : "zone_id"
  profiles ||--o{ notifications : "user_id"
  profiles |o--o{ order_support_notes : "author_id"
  profiles |o--o{ orders : "cancelled_by"
  profiles ||--o{ orders : "customer_id"
  zones ||--o{ orders : "zone_id"
  profiles |o--o{ payout_accounts : "updated_by"
  profiles |o--o{ payouts : "paid_by"
  profiles |o--o{ pilot_invites : "created_by"
  profiles |o--o| pilot_invites : "redeemed_by"
  profiles ||--o{ points_ledger : "customer_id"
  profiles |o--o{ product_tags : "created_by"
  auth_users ||--o| profiles : "id"
  profiles ||--o{ promo_redemptions : "user_id"
  profiles |o--o{ promos : "owner_id"
  zones |o--o{ promos : "zone_id"
  profiles ||--o{ ratings : "from_user_id"
  profiles ||--o| referrals : "referee_id"
  profiles ||--o{ referrals : "referrer_id"
  profiles |o--o{ refunds : "requested_by"
  profiles |o--o{ report_runs : "requested_by"
  zones |o--o{ report_runs : "zone_id"
  profiles |o--o{ report_schedules : "created_by"
  zones |o--o{ report_schedules : "zone_id"
  profiles |o--o{ rider_kyc_documents : "reviewed_by"
  profiles ||--o| riders : "user_id"
  zones ||--o{ riders : "zone_id"
  profiles |o--o{ settlement_runs : "started_by"
  profiles ||--o{ support_messages : "customer_id"
  profiles |o--o{ support_messages : "resolved_by"
  zones |o--o{ support_messages : "zone_id"
  profiles |o--o{ support_tickets : "resolved_by"
  zones ||--o{ support_tickets : "zone_id"
  console_roles |o--o{ user_roles : "console_role_id"
  profiles |o--o{ user_roles : "granted_by"
  merchants |o--o{ user_roles : "merchant_id"
  profiles ||--o{ user_roles : "user_id"
  zones |o--o{ user_roles : "zone_id"
  profiles |o--o{ zones : "coordinator_id"
  profiles {
    uuid id PK, FK
    text full_name
    text phone UK
    text email
    text locale
    profile_status status
    timestamptz created_at
    timestamptz updated_at
    numeric rating_avg
    int4 rating_count
    text referral_code UK
  }
  user_roles {
    uuid id PK
    uuid user_id FK, UK
    app_role role UK
    uuid merchant_id FK, UK
    uuid zone_id FK, UK
    uuid granted_by FK
    timestamptz created_at
    uuid console_role_id FK
  }
  console_roles {
    uuid id PK
    text name
    text description
    app_role base_role
    text_array permissions
    timestamptz archived_at
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
    text module UK
  }
  invites {
    uuid id PK
    text email
    app_role role
    uuid merchant_id FK
    uuid zone_id FK
    uuid invited_by FK
    text token_hash UK
    timestamptz expires_at
    timestamptz accepted_at
    uuid accepted_by FK
    timestamptz created_at
  }
  zones {
    uuid id PK
    text name
    text slug UK
    zone_type zone_type
    geography area
    int4 base_fee_centavos
    int4 per_km_centavos
    int4 surge_multiplier_bps
    numeric max_radius_km
    bool is_active
    jsonb service_hours
    uuid coordinator_id FK
    timestamptz created_at
    timestamptz updated_at
    text city
    text region
    date launches_on
  }
  addresses {
    uuid id PK
    uuid user_id FK
    text label
    geography location
    text street
    text landmark
    text barangay
    text city
    text notes
    text contact_phone
    bool is_default
    timestamptz created_at
    timestamptz updated_at
  }
```

## Merchants and menus

```mermaid
erDiagram
  merchants |o--o{ invites : "merchant_id"
  merchants ||--o{ menu_categories : "merchant_id"
  menu_items ||--o{ menu_item_tags : "menu_item_id"
  product_tags ||--o{ menu_item_tags : "tag_id"
  menu_categories ||--o{ menu_items : "category_id, merchant_id"
  merchants ||--o{ menu_items : "merchant_id"
  merchants |o--o{ merchant_applications : "merchant_id"
  profiles |o--o{ merchant_applications : "reviewed_by"
  zones |o--o{ merchant_applications : "zone_id"
  merchants ||--o{ merchant_closures : "merchant_id"
  profiles ||--o{ merchants : "owner_id"
  zones ||--o{ merchants : "zone_id"
  menu_items ||--o{ modifier_groups : "menu_item_id"
  modifier_groups ||--o{ modifier_options : "modifier_group_id"
  menu_items |o--o{ order_items : "menu_item_id"
  merchants |o--o{ orders : "merchant_id"
  profiles |o--o{ product_tags : "created_by"
  merchants |o--o{ promos : "merchant_id"
  merchants |o--o{ user_roles : "merchant_id"
  merchant_applications {
    uuid id PK
    text business_name
    text owner_name
    text phone
    text email
    merchant_category category
    text barangay
    text city
    text address_line
    geography location
    uuid zone_id FK
    merchant_application_status status
    uuid merchant_id FK
    uuid reviewed_by FK
    timestamptz reviewed_at
    text rejection_reason
    timestamptz created_at
    timestamptz updated_at
  }
  merchants {
    uuid id PK
    uuid zone_id FK
    uuid owner_id FK
    text name
    text slug UK
    text description
    merchant_category category
    geography location
    text address_line
    text phone
    int4 commission_bps
    bool accepts_cod
    bool is_open
    int4 default_prep_minutes
    jsonb hours
    merchant_status status
    numeric rating_avg
    int4 rating_count
    text cover_photo_path
    timestamptz created_at
    timestamptz updated_at
    numeric service_radius_km
    timestamptz founding_commission_until
    text status_reason
    int4 next_commission_bps
    timestamptz next_commission_from
  }
  merchant_closures {
    uuid id PK
    uuid merchant_id FK, UK
    date closed_on UK
    text reason
    timestamptz created_at
  }
  menu_categories {
    uuid id PK
    uuid merchant_id FK, UK
    text name
    int4 sort
    bool is_active
    timestamptz created_at
    timestamptz updated_at
  }
  menu_items {
    uuid id PK
    uuid merchant_id FK
    uuid category_id FK
    text name
    text description
    int4 price_centavos
    bool is_available
    text photo_path
    int4 sort
    timestamptz created_at
    timestamptz updated_at
  }
  menu_item_tags {
    uuid menu_item_id PK, FK
    uuid tag_id PK, FK
    timestamptz created_at
  }
  product_tags {
    uuid id PK
    text name
    text slug UK
    product_tag_type type
    product_tag_color color
    bool is_visible
    text description
    timestamptz archived_at
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
  }
  modifier_groups {
    uuid id PK
    uuid menu_item_id FK
    text name
    int4 min_select
    int4 max_select
    bool is_required
    int4 sort
    timestamptz created_at
    timestamptz updated_at
  }
  modifier_options {
    uuid id PK
    uuid modifier_group_id FK
    text name
    int4 price_delta_centavos
    bool is_available
    int4 sort
    timestamptz created_at
    timestamptz updated_at
  }
```

## Riders

```mermaid
erDiagram
  riders |o--o{ chat_messages : "rider_id"
  riders ||--o{ cod_remittances : "rider_id"
  riders ||--o{ dispatch_offers : "rider_id"
  riders |o--o{ orders : "rider_id"
  profiles |o--o{ rider_kyc_documents : "reviewed_by"
  riders ||--o{ rider_kyc_documents : "rider_id"
  orders |o--o{ rider_location_breadcrumbs : "order_id"
  riders ||--o{ rider_location_breadcrumbs : "rider_id"
  riders ||--o| rider_locations : "rider_id"
  riders ||--o{ rider_shifts : "rider_id"
  profiles ||--o| riders : "user_id"
  zones ||--o{ riders : "zone_id"
  riders {
    uuid id PK
    uuid user_id FK, UK
    uuid zone_id FK
    vehicle_type vehicle_type
    text plate_no
    rider_status status
    bool is_online
    int4 cash_limit_centavos
    numeric rating_avg
    int4 rating_count
    timestamptz created_at
    timestamptz updated_at
    text status_reason
    text payout_account_name
    int4 pabili_float_centavos
  }
  rider_kyc_documents {
    uuid id PK
    uuid rider_id FK
    kyc_document_type type
    text storage_path UK
    kyc_status status
    uuid reviewed_by FK
    timestamptz reviewed_at
    text rejection_reason
    timestamptz created_at
    timestamptz purged_at
  }
  rider_locations {
    uuid rider_id PK, FK
    geography location
    int2 heading
    numeric speed_kph
    numeric accuracy_m
    timestamptz updated_at
  }
  rider_location_breadcrumbs {
    int8 id PK
    uuid rider_id FK
    uuid order_id FK
    geography location
    timestamptz recorded_at
  }
  rider_shifts {
    int8 id PK
    uuid rider_id FK
    timestamptz started_at
    timestamptz ended_at
  }
```

## Orders and dispatch

```mermaid
erDiagram
  orders ||--o{ call_requests : "order_id"
  orders ||--o{ chat_messages : "order_id"
  orders ||--o{ chat_reads : "order_id"
  orders ||--o{ dispatch_offers : "order_id"
  riders ||--o{ dispatch_offers : "rider_id"
  orders |o--o{ ledger_adjustments : "order_id"
  orders |o--o{ ledger_entries : "order_id"
  orders ||--o| loyalty_stamps : "order_id"
  orders |o--o{ loyalty_stamps : "redeemed_order_id"
  orders |o--o{ notifications : "order_id"
  orders ||--o| order_delivery_pins : "order_id"
  orders ||--o{ order_events : "order_id"
  menu_items |o--o{ order_items : "menu_item_id"
  orders ||--o{ order_items : "order_id"
  profiles |o--o{ order_support_notes : "author_id"
  orders ||--o{ order_support_notes : "order_id"
  profiles |o--o{ orders : "cancelled_by"
  profiles ||--o{ orders : "customer_id"
  merchants |o--o{ orders : "merchant_id"
  riders |o--o{ orders : "rider_id"
  zones ||--o{ orders : "zone_id"
  pabili_requests ||--o{ pabili_items : "order_id"
  orders ||--o| pabili_requests : "order_id"
  orders ||--o| payments : "order_id"
  orders |o--o{ payout_lines : "order_id"
  orders ||--o{ points_ledger : "order_id"
  orders ||--o| promo_redemptions : "order_id"
  orders ||--o{ ratings : "order_id"
  orders |o--o{ referrals : "qualifying_order_id"
  orders ||--o{ refunds : "order_id"
  orders |o--o{ rider_location_breadcrumbs : "order_id"
  orders |o--o{ support_messages : "order_id"
  orders ||--o{ support_tickets : "order_id"
  ratings |o--o| support_tickets : "rating_id"
  profiles |o--o{ support_tickets : "resolved_by"
  zones ||--o{ support_tickets : "zone_id"
  orders {
    uuid id PK
    text code UK
    uuid customer_id FK
    uuid merchant_id FK
    uuid rider_id FK
    uuid zone_id FK
    order_status status
    dispatch_status dispatch_status
    int4 subtotal_centavos
    int4 delivery_fee_centavos
    int4 service_fee_centavos
    int4 small_order_fee_centavos
    int4 discount_centavos
    int4 tip_centavos
    int4 total_centavos
    payment_method payment_method
    payment_status payment_status
    jsonb address_snapshot
    geography dropoff
    timestamptz scheduled_for
    int4 prep_minutes
    text delivery_pin_hash
    text cancel_reason
    uuid cancelled_by FK
    app_role cancelled_by_role
    timestamptz placed_at
    timestamptz accepted_at
    timestamptz preparing_at
    timestamptz ready_at
    timestamptz picked_up_at
    timestamptz delivered_at
    timestamptz rejected_at
    timestamptz cancelled_at
    timestamptz failed_at
    timestamptz created_at
    timestamptz updated_at
    text idempotency_key
    text request_hash
    text reject_reason
    timestamptz sla_sms_at
    timestamptz sla_flagged_at
    int4 rider_earnings_centavos
    int4 dispatch_attempts
    timestamptz dispatch_flagged_at
    timestamptz arrived_store_at
    text delivery_proof_path
    timestamptz rewards_processed_at
    order_kind kind
    timestamptz points_recorded_at
  }
  order_items {
    uuid id PK
    uuid order_id FK
    uuid menu_item_id FK
    text name_snapshot
    int4 unit_price_centavos
    int4 modifiers_unit_centavos
    int4 quantity
    jsonb modifiers_snapshot
    text note
    int4 line_total_centavos
    timestamptz created_at
  }
  pabili_requests {
    uuid order_id PK, FK
    text store_name
    text store_notes
    geography pickup
    int4 budget_centavos
    int4 item_cost_centavos
    text receipt_path
    timestamptz bought_at
    timestamptz created_at
  }
  pabili_items {
    uuid id PK
    uuid order_id FK, UK
    int2 position UK
    text description
    int4 quantity
    text note
    pabili_item_status status
    timestamptz created_at
  }
  order_events {
    int8 id PK
    uuid order_id FK
    order_status from_status
    order_status to_status
    uuid actor_id
    app_role actor_role
    jsonb meta
    timestamptz created_at
  }
  order_status_transitions {
    order_status from_status PK
    order_status to_status PK
  }
  dispatch_offers {
    uuid id PK
    uuid order_id FK, UK
    uuid rider_id FK, UK
    dispatch_offer_status status
    int4 rider_earnings_centavos
    timestamptz offered_at
    timestamptz expires_at
    timestamptz responded_at
  }
  order_support_notes {
    uuid id PK
    uuid order_id FK
    uuid author_id FK
    app_role author_role
    text body
    timestamptz created_at
  }
  support_tickets {
    uuid id PK
    text kind
    text status
    uuid order_id FK
    uuid zone_id FK
    uuid rating_id FK, UK
    text summary
    timestamptz created_at
    timestamptz resolved_at
    uuid resolved_by FK
    text resolution
  }
```

## Chats and calls

```mermaid
erDiagram
  profiles |o--o{ call_requests : "caller_id"
  orders ||--o{ call_requests : "order_id"
  orders ||--o{ chat_messages : "order_id"
  riders |o--o{ chat_messages : "rider_id"
  profiles |o--o{ chat_messages : "sender_id"
  orders ||--o{ chat_reads : "order_id"
  profiles ||--o{ chat_reads : "user_id"
  chat_messages {
    uuid id PK
    uuid order_id FK
    chat_channel channel
    uuid rider_id FK
    uuid sender_id FK
    chat_side sender_side
    text body
    timestamptz created_at
  }
  chat_reads {
    uuid order_id PK, FK
    chat_channel channel PK
    uuid user_id PK, FK
    timestamptz last_read_at
  }
  call_requests {
    uuid id PK
    uuid order_id FK
    uuid caller_id FK
    chat_side caller_side
    chat_side callee_side
    call_request_status status
    text provider_ref
    timestamptz created_at
  }
```

## Customer support

```mermaid
erDiagram
  profiles ||--o{ support_messages : "customer_id"
  orders |o--o{ support_messages : "order_id"
  profiles |o--o{ support_messages : "resolved_by"
  zones |o--o{ support_messages : "zone_id"
  support_messages {
    uuid id PK
    text code UK
    uuid customer_id FK
    uuid order_id FK
    uuid zone_id FK
    support_topic topic
    text body
    support_message_status status
    timestamptz resolved_at
    uuid resolved_by FK
    text resolution
    support_sheet_copy sheet_copy
    timestamptz sheet_copied_at
    timestamptz created_at
  }
```

## Payments and money

```mermaid
erDiagram
  profiles |o--o{ cod_remittances : "received_by"
  riders ||--o{ cod_remittances : "rider_id"
  zones ||--o{ cod_remittances : "zone_id"
  profiles |o--o{ ledger_adjustments : "created_by"
  orders |o--o{ ledger_adjustments : "order_id"
  ledger_adjustments |o--o| ledger_adjustments : "reverses_id"
  orders |o--o{ ledger_entries : "order_id"
  orders ||--o| order_delivery_pins : "order_id"
  orders ||--o| payments : "order_id"
  profiles |o--o{ payout_accounts : "updated_by"
  orders |o--o{ payout_lines : "order_id"
  payouts ||--o{ payout_lines : "payout_id"
  profiles |o--o{ payouts : "paid_by"
  refunds |o--o| points_ledger : "refund_id"
  orders ||--o{ refunds : "order_id"
  payments ||--o{ refunds : "payment_id"
  profiles |o--o{ refunds : "requested_by"
  profiles |o--o{ settlement_runs : "started_by"
  order_delivery_pins {
    uuid order_id PK, FK
    text pin
    timestamptz created_at
  }
  payments {
    uuid id PK
    uuid order_id FK
    text gateway UK
    text intent_id UK
    text gateway_ref
    int4 amount_centavos
    payment_status status
    payment_method method
    timestamptz created_at
    timestamptz updated_at
    text checkout_url
    text gateway_payment_id
    int4 fee_centavos
    int4 refunded_centavos
    timestamptz paid_at
  }
  refunds {
    uuid id PK
    uuid order_id FK
    uuid payment_id FK
    int4 amount_centavos
    text reason
    refund_status status
    text gateway_ref
    uuid requested_by FK
    timestamptz created_at
    timestamptz updated_at
  }
  webhook_events {
    uuid id PK
    text gateway UK
    text event_id UK
    text type
    jsonb payload
    timestamptz received_at
    timestamptz processed_at
    text error
  }
  ledger_entries {
    int8 id PK
    uuid txn_id
    ledger_account account
    ledger_party party_type
    uuid party_id
    int4 debit_centavos
    int4 credit_centavos
    uuid order_id FK
    text memo
    timestamptz created_at
  }
  ledger_adjustments {
    uuid id PK
    int4 number UK
    ledger_party party_type
    uuid party_id
    uuid order_id FK
    int4 amount_centavos
    text reason
    uuid txn_id UK
    uuid reverses_id FK, UK
    uuid created_by FK
    timestamptz created_at
  }
  payouts {
    uuid id PK
    ledger_party party_type UK
    uuid party_id UK
    date period_start UK
    date period_end UK
    int4 amount_centavos
    payout_status status
    text reference
    timestamptz paid_at
    timestamptz created_at
    timestamptz updated_at
    int4 earnings_centavos
    int4 cash_netted_centavos
    text method
    text account_name
    text account_number
    text bank_name
    uuid paid_by FK
    text failure_reason
  }
  payout_lines {
    int8 id PK
    uuid payout_id FK
    text kind
    uuid order_id FK
    text description
    int4 amount_centavos
    timestamptz occurred_at
  }
  payout_accounts {
    ledger_party party_type PK
    uuid party_id PK
    text method
    text account_name
    text account_number
    text bank_name
    uuid updated_by FK
    timestamptz updated_at
  }
  cod_remittances {
    uuid id PK
    uuid rider_id FK
    uuid zone_id FK
    int4 amount_centavos
    text reference
    uuid received_by FK
    uuid ledger_txn_id UK
    timestamptz created_at
  }
  settlement_runs {
    date period_start PK
    date period_end
    int4 payouts
    int8 total_centavos
    uuid started_by FK
    timestamptz created_at
  }
```

## Engagement and operations

```mermaid
erDiagram
  profiles |o--o{ beta_testers : "added_by"
  profiles |o--o{ beta_testers : "removed_by"
  profiles ||--o{ consents : "user_id"
  profiles ||--o{ device_push_subscriptions : "user_id"
  profiles |o--o{ feature_flags : "updated_by"
  zones ||--o{ fee_rules : "zone_id"
  profiles ||--o{ loyalty_stamps : "customer_id"
  orders ||--o| loyalty_stamps : "order_id"
  orders |o--o{ loyalty_stamps : "redeemed_order_id"
  promos |o--o{ loyalty_stamps : "voucher_promo_id"
  orders |o--o{ notifications : "order_id"
  profiles ||--o{ notifications : "user_id"
  profiles |o--o{ pilot_invites : "created_by"
  profiles |o--o| pilot_invites : "redeemed_by"
  waitlist_signups |o--o{ pilot_invites : "waitlist_id"
  profiles ||--o{ points_ledger : "customer_id"
  orders ||--o{ points_ledger : "order_id"
  refunds |o--o| points_ledger : "refund_id"
  orders ||--o| promo_redemptions : "order_id"
  promos ||--o{ promo_redemptions : "promo_id"
  profiles ||--o{ promo_redemptions : "user_id"
  merchants |o--o{ promos : "merchant_id"
  profiles |o--o{ promos : "owner_id"
  zones |o--o{ promos : "zone_id"
  profiles ||--o{ ratings : "from_user_id"
  orders ||--o{ ratings : "order_id"
  orders |o--o{ referrals : "qualifying_order_id"
  profiles ||--o| referrals : "referee_id"
  promos |o--o{ referrals : "referee_promo_id"
  profiles ||--o{ referrals : "referrer_id"
  promos |o--o{ referrals : "referrer_promo_id"
  ratings |o--o| support_tickets : "rating_id"
  waitlist_signups {
    uuid id PK
    text name
    text phone
    text email
    text barangay
    text city
    geography location
    timestamptz created_at
  }
  ratings {
    uuid id PK
    uuid order_id FK, UK
    uuid from_user_id FK, UK
    rating_target target_type UK
    uuid target_id
    int2 score
    text_array tags
    text comment
    timestamptz created_at
    timestamptz updated_at
  }
  promos {
    uuid id PK
    text code UK
    promo_type type
    int4 discount_bps
    int4 discount_centavos
    int4 max_discount_centavos
    int4 min_subtotal_centavos
    timestamptz starts_at
    timestamptz ends_at
    int4 max_redemptions
    int4 per_user_limit
    uuid zone_id FK
    uuid merchant_id FK
    text funded_by
    bool is_active
    timestamptz created_at
    timestamptz updated_at
    bool is_featured
    int4 budget_centavos
    int4 first_orders
    uuid owner_id FK
    text source
    text description
  }
  promo_redemptions {
    uuid id PK
    uuid promo_id FK
    uuid user_id FK
    uuid order_id FK, UK
    int4 discount_centavos
    timestamptz created_at
    text phone_hash
    text device_hash
  }
  referrals {
    uuid id PK
    uuid referrer_id FK
    uuid referee_id FK, UK
    text code
    text status
    uuid qualifying_order_id FK
    int4 reward_centavos
    timestamptz created_at
    timestamptz qualified_at
    text device_hash
    text void_reason
    uuid referrer_promo_id FK
    uuid referee_promo_id FK
  }
  loyalty_stamps {
    uuid id PK
    uuid customer_id FK
    uuid order_id FK, UK
    timestamptz created_at
    timestamptz redeemed_at
    uuid redeemed_order_id FK
    uuid voucher_promo_id FK
  }
  points_ledger {
    uuid id PK
    uuid customer_id FK
    uuid order_id FK
    uuid refund_id FK, UK
    text kind
    int4 points
    int4 basis_centavos
    timestamptz created_at
  }
  device_push_subscriptions {
    uuid id PK
    uuid user_id FK
    text endpoint UK
    text p256dh
    text auth
    text user_agent
    timestamptz created_at
    timestamptz last_used_at
  }
  notifications {
    uuid id PK
    uuid user_id FK
    notification_channel channel
    text template
    jsonb payload
    uuid order_id FK
    text status
    text error
    timestamptz sent_at
    timestamptz read_at
    timestamptz created_at
  }
  audit_logs {
    int8 id PK
    uuid actor_id
    app_role actor_role
    text action
    text entity_type
    uuid entity_id
    jsonb meta
    inet ip
    timestamptz created_at
  }
  feature_flags {
    text key PK
    text description
    bool enabled
    jsonb rollout
    uuid updated_by FK
    timestamptz updated_at
  }
  fee_rules {
    uuid id PK
    uuid zone_id FK
    text name
    fee_rule_kind kind
    int4 min_distance_m
    int4 max_distance_m
    int4 min_subtotal_centavos
    int4 fee_centavos
    int4 priority
    bool is_active
    timestamptz created_at
    timestamptz updated_at
  }
  consents {
    uuid id PK
    uuid user_id FK, UK
    text document UK
    text version UK
    timestamptz accepted_at
  }
  job_runs {
    int8 id PK
    text job
    timestamptz started_at
    timestamptz finished_at
    bool ok
    jsonb summary
    text error
  }
  pilot_invites {
    uuid id PK
    text code UK
    text batch
    uuid waitlist_id FK
    uuid created_by FK
    timestamptz created_at
    timestamptz expires_at
    timestamptz sent_at
    uuid redeemed_by FK, UK
    timestamptz redeemed_at
  }
  beta_testers {
    uuid id PK
    text phone
    text note
    uuid added_by FK
    timestamptz added_at
    timestamptz removed_at
    uuid removed_by FK
  }
```

## Reports

```mermaid
erDiagram
  profiles |o--o{ report_runs : "requested_by"
  report_schedules |o--o{ report_runs : "schedule_id"
  zones |o--o{ report_runs : "zone_id"
  profiles |o--o{ report_schedules : "created_by"
  zones |o--o{ report_schedules : "zone_id"
  report_schedules {
    uuid id PK
    text name
    report_kind kind
    report_format format
    report_frequency frequency
    int2 weekday
    int2 month_day
    int2 hour
    uuid zone_id FK
    uuid_array recipients
    timestamptz next_run_at
    timestamptz paused_at
    timestamptz stopped_at
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
  }
  report_runs {
    uuid id PK
    uuid schedule_id FK
    report_kind kind
    report_format format
    uuid zone_id FK
    date period_start
    date period_end
    report_run_status status
    int4 row_count
    text file_path
    int4 byte_size
    text error
    int4 recipient_count
    uuid requested_by FK
    timestamptz started_at
    timestamptz finished_at
  }
```

## Row-level security policies

Every table has RLS on. Policies decide which rows each role sees; column grants
(`supabase/migrations/20261105800000_geo_and_grants.sql`) decide what clients may change.
Role helpers live in the `private` schema (`has_role`, `is_admin`, `is_merchant_member`,
`coordinates_zone`, `current_rider_id`, …).

| Table | RLS | Policies |
|---|---|---|
| `addresses` | on | `addresses_admin_select` (select · authenticated)<br>`addresses_owner_all` (all · authenticated) |
| `audit_logs` | on | `audit_logs_select_admin` (select · authenticated) |
| `beta_testers` | on | `beta_testers_select_admin` (select · authenticated) |
| `call_requests` | on | `call_requests_select` (select · authenticated) |
| `chat_messages` | on | `chat_messages_select` (select · authenticated) |
| `chat_reads` | on | `chat_reads_select` (select · authenticated) |
| `cod_remittances` | on | `cod_remittances_select` (select · authenticated) |
| `consents` | on | `consents_select` (select · authenticated) |
| `console_roles` | on | `console_roles_select_admin` (select · authenticated) |
| `device_push_subscriptions` | on | `device_push_subscriptions_own` (all · authenticated) |
| `dispatch_offers` | on | `dispatch_offers_select` (select · authenticated) |
| `feature_flags` | on | `feature_flags_select` (select · authenticated) |
| `fee_rules` | on | `fee_rules_select` (select · anon, authenticated) |
| `invites` | on | `invites_select` (select · authenticated) |
| `job_runs` | on | `job_runs_select_admin` (select · authenticated) |
| `ledger_adjustments` | on | `ledger_adjustments_select` (select · authenticated) |
| `ledger_entries` | on | `ledger_entries_select` (select · authenticated) |
| `loyalty_stamps` | on | `loyalty_stamps_select` (select · authenticated) |
| `menu_categories` | on | `menu_categories_member_write` (all · authenticated)<br>`menu_categories_select` (select · anon, authenticated) |
| `menu_item_tags` | on | `menu_item_tags_member_delete` (delete · authenticated)<br>`menu_item_tags_member_insert` (insert · authenticated)<br>`menu_item_tags_select` (select · anon, authenticated) |
| `menu_items` | on | `menu_items_member_write` (all · authenticated)<br>`menu_items_select` (select · anon, authenticated) |
| `merchant_applications` | on | `merchant_applications_admin_select` (select · authenticated)<br>`merchant_applications_coordinator_select` (select · authenticated) |
| `merchant_closures` | on | `merchant_closures_member_write` (all · authenticated)<br>`merchant_closures_select` (select · anon, authenticated) |
| `merchants` | on | `merchants_select` (select · anon, authenticated)<br>`merchants_update_member` (update · authenticated) |
| `modifier_groups` | on | `modifier_groups_member_write` (all · authenticated)<br>`modifier_groups_select` (select · anon, authenticated) |
| `modifier_options` | on | `modifier_options_member_write` (all · authenticated)<br>`modifier_options_select` (select · anon, authenticated) |
| `notifications` | on | `notifications_mark_read` (update · authenticated)<br>`notifications_select` (select · authenticated) |
| `order_delivery_pins` | on | `order_delivery_pins_select_customer` (select · authenticated) |
| `order_events` | on | `order_events_select` (select · authenticated) |
| `order_items` | on | `order_items_select` (select · authenticated) |
| `order_status_transitions` | on | `order_status_transitions_read` (select · anon, authenticated) |
| `order_support_notes` | on | `order_support_notes_select_ops` (select · authenticated) |
| `orders` | on | `orders_select` (select · authenticated) |
| `pabili_items` | on | `pabili_items_select` (select · authenticated) |
| `pabili_requests` | on | `pabili_requests_select` (select · authenticated) |
| `payments` | on | `payments_select` (select · authenticated) |
| `payout_accounts` | on | `payout_accounts_select` (select · authenticated) |
| `payout_lines` | on | `payout_lines_select` (select · authenticated) |
| `payouts` | on | `payouts_select` (select · authenticated) |
| `pilot_invites` | on | `pilot_invites_select` (select · authenticated) |
| `points_ledger` | on | `points_ledger_select_admin` (select · authenticated) |
| `product_tags` | on | `product_tags_select` (select · anon, authenticated) |
| `profiles` | on | `profiles_select_own` (select · authenticated)<br>`profiles_select_zone_riders` (select · authenticated)<br>`profiles_update_own` (update · authenticated) |
| `promo_redemptions` | on | `promo_redemptions_select` (select · authenticated) |
| `promos` | on | `promos_select_admin` (select · authenticated)<br>`promos_select_owner` (select · authenticated) |
| `ratings` | on | `ratings_select` (select · authenticated) |
| `referrals` | on | `referrals_select` (select · authenticated) |
| `refunds` | on | `refunds_select` (select · authenticated) |
| `report_runs` | on | `report_runs_select_admin` (select · authenticated) |
| `report_schedules` | on | `report_schedules_select_admin` (select · authenticated) |
| `rider_kyc_documents` | on | `rider_kyc_insert_self` (insert · authenticated)<br>`rider_kyc_select_admin` (select · authenticated) |
| `rider_location_breadcrumbs` | on | `breadcrumbs_insert_self` (insert · authenticated)<br>`breadcrumbs_select` (select · authenticated) |
| `rider_locations` | on | `rider_locations_insert_self` (insert · authenticated)<br>`rider_locations_select` (select · authenticated)<br>`rider_locations_select_customer_delivery` (select · authenticated)<br>`rider_locations_update_self` (update · authenticated) |
| `rider_shifts` | on | `rider_shifts_select` (select · authenticated) |
| `riders` | on | `riders_select` (select · authenticated)<br>`riders_select_customer_delivery` (select · authenticated)<br>`riders_update_self` (update · authenticated) |
| `settlement_runs` | on | `settlement_runs_select_admin` (select · authenticated) |
| `support_messages` | on | `support_messages_select` (select · authenticated) |
| `support_tickets` | on | `support_tickets_select_ops` (select · authenticated) |
| `user_roles` | on | `user_roles_select` (select · authenticated) |
| `waitlist_signups` | on | `waitlist_signups_admin_select` (select · authenticated) |
| `webhook_events` | on | none: server only |
| `zones` | on | `zones_select` (select · anon, authenticated) |
