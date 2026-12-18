import { createVerify, generateKeyPairSync } from "node:crypto";
import { MemoryLogger } from "@klikgo/core/testing";
import { describe, expect, it, vi } from "vitest";
import {
  GoogleSheetsSupportSheet,
  parseServiceAccount,
  parseSheetId,
} from "./google-sheets-support-sheet";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const ACCOUNT = { clientEmail: "klikgo-support@demo.iam.gserviceaccount.com", privateKey: PEM };
const SHEET_ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
const ROW = {
  code: "SUP-7QK2MD",
  receivedAt: new Date("2026-12-18T04:30:00Z"),
  topic: "order_problem" as const,
  orderCode: "KG-ABC123",
  firstName: "Carmen",
  body: '=HYPERLINK("x") my order is missing a drink',
};

function okToken(): Response {
  return Response.json({ access_token: "ya29.test", expires_in: 3600 });
}

function sheetWith(
  fetchMock: typeof fetch,
  tab?: string,
  now = () => new Date("2026-12-18T04:30:00Z"),
) {
  return new GoogleSheetsSupportSheet({
    account: ACCOUNT,
    sheetId: SHEET_ID,
    tab,
    logger: new MemoryLogger(),
    fetch: fetchMock,
    now,
  });
}

describe("GoogleSheetsSupportSheet", () => {
  it("signs in as the service account and appends one plain-text row", async () => {
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(url.startsWith("https://oauth2") ? okToken() : Response.json({})),
    );
    const result = await sheetWith(fetchMock as unknown as typeof fetch).append(ROW);
    expect(result).toEqual({ status: "copied" });

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");
    const assertion = new URLSearchParams(tokenInit.body as URLSearchParams).get("assertion") ?? "";
    const [header = "", claims = "", signature = ""] = assertion.split(".");
    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${header}.${claims}`);
    expect(verifier.verify(publicKey, signature, "base64url")).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({
      iss: ACCOUNT.clientEmail,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
    });

    const [appendUrl, appendInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(appendUrl).toBe(
      `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/A%3AF:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    );
    expect(new Headers(appendInit.headers).get("authorization")).toBe("Bearer ya29.test");
    expect(JSON.parse(appendInit.body as string)).toEqual({
      values: [
        [
          "Dec 18, 2026, 12:30 PM",
          "SUP-7QK2MD",
          "Problem with an order",
          "KG-ABC123",
          "Carmen",
          '=HYPERLINK("x") my order is missing a drink',
        ],
      ],
    });
  });

  it("writes to a named tab and reuses the token until it is about to run out", async () => {
    let now = new Date("2026-12-18T04:30:00Z");
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(url.startsWith("https://oauth2") ? okToken() : Response.json({})),
    );
    const sheet = sheetWith(fetchMock as unknown as typeof fetch, "Support 'inbox'", () => now);
    await sheet.append(ROW);
    await sheet.append({ ...ROW, orderCode: null, firstName: null });
    expect(fetchMock.mock.calls.filter(([url]) => url.startsWith("https://oauth2"))).toHaveLength(
      1,
    );
    const [appendUrl, init] = fetchMock.mock.calls[2] as unknown as [string, RequestInit];
    expect(decodeURIComponent(appendUrl)).toContain("/values/'Support ''inbox'''!A:F:append");
    expect((JSON.parse(init.body as string) as { values: string[][] }).values[0]?.[3]).toBe("");

    now = new Date("2026-12-18T05:30:00Z");
    await sheet.append(ROW);
    expect(fetchMock.mock.calls.filter(([url]) => url.startsWith("https://oauth2"))).toHaveLength(
      2,
    );
  });

  it("reports which step failed, without the key or the message", async () => {
    const refused = vi.fn(() => Promise.resolve(new Response("no", { status: 400 })));
    expect(await sheetWith(refused as unknown as typeof fetch).append(ROW)).toEqual({
      status: "failed",
      reason: "token HTTP 400",
    });

    const forbidden = vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith("https://oauth2") ? okToken() : new Response("", { status: 403 }),
      ),
    );
    expect(await sheetWith(forbidden as unknown as typeof fetch).append(ROW)).toEqual({
      status: "failed",
      reason: "append HTTP 403",
    });

    const offline = vi.fn(() => Promise.reject(new TypeError("fetch failed")));
    expect(await sheetWith(offline as unknown as typeof fetch).append(ROW)).toEqual({
      status: "failed",
      reason: "token TypeError",
    });

    const noToken = vi.fn(() => Promise.resolve(Response.json({})));
    expect(await sheetWith(noToken as unknown as typeof fetch).append(ROW)).toEqual({
      status: "failed",
      reason: "token missing",
    });
  });

  it("asks for a new token after Google says the old one is stale", async () => {
    let appends = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith("https://oauth2")) return Promise.resolve(okToken());
      appends += 1;
      return Promise.resolve(new Response("", { status: appends === 1 ? 401 : 200 }));
    });
    const sheet = sheetWith(fetchMock as unknown as typeof fetch);
    expect((await sheet.append(ROW)).status).toBe("failed");
    expect((await sheet.append(ROW)).status).toBe("copied");
    expect(fetchMock.mock.calls.filter(([url]) => url.startsWith("https://oauth2"))).toHaveLength(
      2,
    );
  });

  it("fails cleanly when the key cannot sign", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(okToken()));
    const sheet = new GoogleSheetsSupportSheet({
      account: {
        clientEmail: ACCOUNT.clientEmail,
        privateKey: "not a key\nnope",
      },
      sheetId: SHEET_ID,
      logger: new MemoryLogger(),
      fetch: fetchMock,
    });
    expect(await sheet.append(ROW)).toEqual({ status: "failed", reason: "key could not sign" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("parseServiceAccount", () => {
  it("reads the two fields it needs from a pasted key file", () => {
    const json = JSON.stringify({
      type: "service_account",
      client_email: ACCOUNT.clientEmail,
      private_key: "fake PRIVATE KEY body\\nfake-key-line-2\\n",
    });
    expect(parseServiceAccount(json)).toEqual({
      clientEmail: ACCOUNT.clientEmail,
      privateKey: "fake PRIVATE KEY body\nfake-key-line-2\n",
    });
  });

  it("switches the Sheet off for an empty or wrong paste", () => {
    expect(parseServiceAccount(undefined)).toBeNull();
    expect(parseServiceAccount("  ")).toBeNull();
    expect(parseServiceAccount("{not json")).toBeNull();
    expect(parseServiceAccount(JSON.stringify({ client_email: "x" }))).toBeNull();
  });
});

describe("parseSheetId", () => {
  it("takes the id or the Sheet's whole address", () => {
    expect(parseSheetId(SHEET_ID)).toBe(SHEET_ID);
    expect(parseSheetId(` https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=0 `)).toBe(
      SHEET_ID,
    );
    expect(parseSheetId("")).toBeNull();
    expect(parseSheetId("my sheet")).toBeNull();
  });
});
