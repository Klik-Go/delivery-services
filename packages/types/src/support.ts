import { z } from "zod";
import { SupportMessageStatusSchema, SupportTopicSchema } from "./domain";

/** Shortest support message, in characters ("Where is my order?" is enough). */
export const SUPPORT_MESSAGE_MIN = 10;
/** Longest support message, in characters (a few paragraphs). */
export const SUPPORT_MESSAGE_MAX = 1000;
/** Longest note the console keeps when a message is resolved. */
export const SUPPORT_RESOLUTION_MAX = 300;

/** Control characters other than a line break (tabs and such are turned into spaces first). */
// eslint-disable-next-line no-control-regex -- the point of this pattern is control characters
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/;

/** POST /api/support/messages: one message from the in-app "Get help" form. */
export const SupportSendSchema = z
  .object({
    /** The order it is about, when the customer picked one (it must be theirs). */
    orderId: z.uuid().optional(),
    topic: SupportTopicSchema,
    body: z
      .string()
      .transform((value) => value.replace(/\t/g, " ").replace(/\r\n?/g, "\n").trim())
      .pipe(
        z
          .string()
          .min(
            SUPPORT_MESSAGE_MIN,
            `Tell us a bit more (at least ${String(SUPPORT_MESSAGE_MIN)} characters)`,
          )
          .max(SUPPORT_MESSAGE_MAX, `Keep it under ${String(SUPPORT_MESSAGE_MAX)} characters`)
          .refine((value) => !CONTROL.test(value), "Remove the hidden characters"),
      ),
  })
  .strict();
export type SupportSendInput = z.infer<typeof SupportSendSchema>;

/** GET /api/admin/support?status=open|resolved: the console's support inbox. */
export const SupportInboxQuerySchema = z.object({
  status: SupportMessageStatusSchema.default("open"),
});

/** POST /api/admin/support/:messageId/resolve: what was done about it (audited). */
export const SupportResolveSchema = z
  .object({
    resolution: z.string().trim().min(3, "Say what was done").max(SUPPORT_RESOLUTION_MAX),
  })
  .strict();
export type SupportResolveInput = z.infer<typeof SupportResolveSchema>;
