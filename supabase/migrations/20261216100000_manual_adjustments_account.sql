-- Phase 14.2b — a ledger account for hand-made credits and charges to stores and riders.
-- Added in its own migration: a new enum value cannot be used in the transaction that adds it.
alter type public.ledger_account add value if not exists 'manual_adjustments';
