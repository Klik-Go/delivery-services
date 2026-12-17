import { z } from "zod";
import { ChatChannelSchema } from "./domain";

/** Longest chat message, in characters (a few sentences; photos are not in 14.4). */
export const CHAT_MESSAGE_MAX = 500;

/** Control characters other than a line break (tabs and such are turned into spaces first). */
// eslint-disable-next-line no-control-regex -- the point of this pattern is control characters
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/;

/** POST /api/orders/:orderId/chats/:channel: one text message. */
export const ChatSendSchema = z
  .object({
    body: z
      .string()
      .transform((value) => value.replace(/\t/g, " ").replace(/\r\n?/g, "\n").trim())
      .pipe(
        z
          .string()
          .min(1, "Write a message first")
          .max(CHAT_MESSAGE_MAX, `Keep it under ${String(CHAT_MESSAGE_MAX)} characters`)
          .refine((value) => !CONTROL.test(value), "Remove the hidden characters"),
      ),
  })
  .strict();
export type ChatSendInput = z.infer<typeof ChatSendSchema>;

/** Route parameters of one conversation. */
export const ChatThreadParamsSchema = z.object({
  orderId: z.uuid(),
  channel: ChatChannelSchema,
});

/** GET /api/orders/:orderId/chats/:channel?after=…: only messages newer than `after`. */
export const ChatThreadQuerySchema = z.object({
  after: z.iso.datetime({ offset: true }).optional(),
});

/** Who the caller wants to reach through the masked line. */
export const CALL_TARGETS = ["rider", "customer"] as const;
export const CallTargetSchema = z.enum(CALL_TARGETS);
export type CallTarget = z.infer<typeof CallTargetSchema>;

/** POST /api/orders/:orderId/call: ring the caller, then connect them to the other side. */
export const CallRequestSchema = z.object({ to: CallTargetSchema }).strict();
export type CallRequestInput = z.infer<typeof CallRequestSchema>;
