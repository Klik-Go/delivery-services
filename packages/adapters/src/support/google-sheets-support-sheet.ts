import { createSign } from "node:crypto";
import {
  formatManilaDateTime,
  type ISupportSheet,
  type Logger,
  type SupportSheetResult,
  type SupportSheetRow,
} from "@klikgo/core";
import type { SupportTopic } from "@klikgo/types";
import { z } from "zod";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
/** Each Google call gets this long before the copy counts as failed (the message is saved anyway). */
const TIMEOUT_MS = 8_000;
/** A Google access token lasts an hour; we ask for a new one a minute early. */
const TOKEN_LIFETIME_S = 3600;
const TOKEN_MARGIN_MS = 60_000;

/** The Sheet's topic column, in plain words (the Sheet is the owner's, in English). */
export const SHEET_TOPIC_LABELS: Readonly<Record<SupportTopic, string>> = {
  order_problem: "Problem with an order",
  payment_refund: "Payment or refund",
  rider: "Rider",
  store: "Store",
  account: "Account",
  other: "Something else",
};

/** The columns the owner can type as row 1 of the Sheet; each copied message fills one row. */
export const SHEET_COLUMNS = [
  "Received (Manila)",
  "Reference",
  "Topic",
  "Order",
  "Customer",
  "Message",
] as const;

/** The two fields KlikGo needs from a Google service account key file (the JSON download). */
const ServiceAccountSchema = z.object({
  client_email: z.email(),
  private_key: z.string().includes("PRIVATE KEY"),
});

export interface GoogleServiceAccount {
  readonly clientEmail: string;
  readonly privateKey: string;
}

/**
 * Reads a pasted service account key file (GOOGLE_SERVICE_ACCOUNT_JSON). Null when it is empty
 * or not a key file, so a bad paste switches the Sheet off instead of failing every message.
 */
export function parseServiceAccount(json: string | undefined): GoogleServiceAccount | null {
  if (!json?.trim()) return null;
  try {
    const parsed = ServiceAccountSchema.safeParse(JSON.parse(json));
    if (!parsed.success) return null;
    return {
      clientEmail: parsed.data.client_email,
      // Some dashboards keep the "\n" escapes literally when the key is pasted on one line.
      privateKey: parsed.data.private_key.replace(/\\n/g, "\n"),
    };
  } catch {
    return null;
  }
}

/** The Sheet id from SUPPORT_SHEET_ID, which may be the id or the Sheet's whole address. */
export function parseSheetId(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const fromUrl = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(trimmed);
  if (fromUrl?.[1]) return fromUrl[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(trimmed) ? trimmed : null;
}

export interface GoogleSheetsOptions {
  readonly account: GoogleServiceAccount;
  readonly sheetId: string;
  /** The tab to write to; the Sheet's first tab when not set. */
  readonly tab?: string | undefined;
  readonly logger: Logger;
  /** Injected for tests. */
  readonly fetch?: typeof fetch;
  readonly now?: () => Date;
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

/**
 * Copies each new support message as one row of the owner's Google Sheet, signed in as a Google
 * service account that the owner shared the Sheet with (Editor). Values are written as plain text
 * (valueInputOption RAW), so a message that starts with "=" is never run as a formula. The key
 * stays on the server and is never logged; failures report only which step and HTTP status.
 */
export class GoogleSheetsSupportSheet implements ISupportSheet {
  private token: { readonly value: string; readonly expiresAt: number } | null = null;

  constructor(private readonly options: GoogleSheetsOptions) {}

  async append(row: SupportSheetRow): Promise<SupportSheetResult> {
    const token = await this.accessToken();
    if (!token.ok) return { status: "failed", reason: token.reason };
    const range = this.options.tab ? `'${this.options.tab.replace(/'/g, "''")}'!A:F` : "A:F";
    const url =
      `${SHEETS_API}/${encodeURIComponent(this.options.sheetId)}/values/` +
      `${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
    try {
      const response = await this.fetcher(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token.value}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ values: [this.cells(row)] }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        // A 401 means the token went stale early; the next message asks for a new one.
        if (response.status === 401) this.token = null;
        return { status: "failed", reason: `append HTTP ${String(response.status)}` };
      }
      return { status: "copied" };
    } catch (error: unknown) {
      return {
        status: "failed",
        reason: `append ${error instanceof Error ? error.name : "error"}`,
      };
    }
  }

  /** One row: received time, reference, topic, order, customer's first name, message. */
  cells(row: SupportSheetRow): string[] {
    return [
      formatManilaDateTime(row.receivedAt),
      row.code,
      SHEET_TOPIC_LABELS[row.topic],
      row.orderCode ?? "",
      row.firstName ?? "",
      row.body,
    ];
  }

  private get fetcher(): typeof fetch {
    return this.options.fetch ?? fetch;
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }

  private async accessToken(): Promise<
    { readonly ok: true; readonly value: string } | { readonly ok: false; readonly reason: string }
  > {
    const now = this.now().getTime();
    if (this.token && this.token.expiresAt - TOKEN_MARGIN_MS > now) {
      return { ok: true, value: this.token.value };
    }
    let assertion: string;
    try {
      assertion = this.signedAssertion(Math.floor(now / 1000));
    } catch {
      this.options.logger.error("support_sheet.bad_key");
      return { ok: false, reason: "key could not sign" };
    }
    try {
      const response = await this.fetcher(TOKEN_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) return { ok: false, reason: `token HTTP ${String(response.status)}` };
      const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
      if (typeof body.access_token !== "string") return { ok: false, reason: "token missing" };
      const lifetime = typeof body.expires_in === "number" ? body.expires_in : TOKEN_LIFETIME_S;
      this.token = { value: body.access_token, expiresAt: now + lifetime * 1000 };
      return { ok: true, value: body.access_token };
    } catch (error: unknown) {
      return { ok: false, reason: `token ${error instanceof Error ? error.name : "error"}` };
    }
  }

  /** A JWT the service account signs to ask Google for a Sheets access token (RS256). */
  private signedAssertion(issuedAt: number): string {
    const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64Url(
      JSON.stringify({
        iss: this.options.account.clientEmail,
        scope: SHEETS_SCOPE,
        aud: TOKEN_URL,
        iat: issuedAt,
        exp: issuedAt + TOKEN_LIFETIME_S,
      }),
    );
    const signer = createSign("RSA-SHA256");
    signer.update(`${header}.${claims}`);
    return `${header}.${claims}.${signer.sign(this.options.account.privateKey, "base64url")}`;
  }
}
