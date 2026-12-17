import "server-only";
import { ValidationError, type Result } from "@klikgo/core";
import { ChatThreadParamsSchema, type ChatChannel } from "@klikgo/types";

/** Checks `/api/orders/:orderId/chats/:channel` segments before they reach the chat service. */
export function parseChatParams(params: {
  orderId: string;
  channel: string;
}): Result<{ orderId: string; channel: ChatChannel }, ValidationError> {
  const parsed = ChatThreadParamsSchema.safeParse(params);
  if (parsed.success) return { ok: true, value: parsed.data };
  return {
    ok: false,
    error: new ValidationError("Invalid chat.", [
      { path: "channel", message: "Not an order chat" },
    ]),
  };
}
