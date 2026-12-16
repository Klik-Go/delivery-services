import { ConsoleOrdersQuerySchema } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseQuery } from "./parse-query";

describe("parseQuery", () => {
  it("reads the filters and fills the defaults", () => {
    const result = parseQuery(
      new URL("https://klikgo.test/api/admin/console/orders?tab=live&q=%20KG-1%20&page=2"),
      ConsoleOrdersQuerySchema,
    );

    expect(result.ok && result.value).toEqual({
      tab: "live",
      q: "KG-1",
      zoneId: undefined,
      method: undefined,
      page: 2,
    });
  });

  it("keeps the first value when a key repeats", () => {
    const result = parseQuery(
      new URL("https://klikgo.test/x?tab=delivered&tab=live"),
      ConsoleOrdersQuerySchema,
    );

    expect(result.ok && result.value.tab).toBe("delivered");
  });

  it("names the field that failed", () => {
    const result = parseQuery(
      new URL("https://klikgo.test/x?tab=everything"),
      ConsoleOrdersQuerySchema,
    );

    expect(result.ok ? null : result.error.issues[0]?.path).toBe("tab");
  });

  it("reads keys named like object built-ins as plain text, never as the prototype", () => {
    const schema = z.object({ toString: z.string(), constructor: z.string() }).strict();
    const result = parseQuery(
      new URL("https://klikgo.test/x?toString=a&constructor=b&constructor=c"),
      schema,
    );

    expect(result.ok && result.value).toEqual({ toString: "a", constructor: "b" });
  });
});
