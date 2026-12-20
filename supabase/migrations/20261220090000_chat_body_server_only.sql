-- Phase 14.8 — hide phone numbers typed into chats.
--
-- ChatService masks phone numbers in a message for everyone but its sender, on every read
-- through the BFF. The browser also holds the session token (for Realtime private channels), and
-- 14.4 granted `select` on the whole of chat_messages to authenticated users, so the raw text
-- could still be read straight from the database API. Message text is now server-only: clients
-- keep the columns RLS already lets them see, minus `body`. Nothing in the app reads chats with
-- a user token (the server reads them past RLS and Realtime broadcasts carry ids only).

revoke select on public.chat_messages from authenticated;
grant select (id, order_id, channel, rider_id, sender_id, sender_side, created_at)
  on public.chat_messages to authenticated;

comment on column public.chat_messages.body is
  'Message text. Server-only: the BFF masks phone numbers for everyone but the sender (Phase 14.8).';
