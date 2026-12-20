import { describe, expect, it } from "vitest";
import { hasPhoneNumber, maskPhoneNumbers } from "./phone-mask";

describe("maskPhoneNumbers", () => {
  it.each([
    ["09171234567", "0917•••••67"],
    ["0917 123 4567", "0917 ••• ••67"],
    ["0917-123-4567", "0917-•••-••67"],
    ["0917.123.4567", "0917.•••.••67"],
    ["0917/1234567", "0917/•••••67"],
    ["+639171234567", "+63917•••••67"],
    ["+63 917 123 4567", "+63 917 ••• ••67"],
    ["+63 (917) 123-4567", "+63 (917) •••-••67"],
    ["639171234567", "63917•••••67"],
    ["9171234567", "917•••••67"],
    ["0 9 1 7 1 2 3 4 5 6 7", "0 9 1 7 • • • • • 6 7"],
  ])("hides the middle of the mobile number %s", (typed, shown) => {
    expect(maskPhoneNumbers(typed)).toBe(shown);
  });

  it.each([
    ["(02) 8123 4567", "(02) 8••• ••67"],
    ["02-8123-4567", "02-8•••-••67"],
    ["028 123 4567", "028 ••• ••67"],
    ["045 123 4567", "045 ••• ••67"],
    ["+63 2 8123 4567", "+63 2 8••• ••67"],
  ])("hides the middle of the landline %s", (typed, shown) => {
    expect(maskPhoneNumbers(typed)).toBe(shown);
  });

  it("hides every number in a message and keeps the words around them", () => {
    expect(maskPhoneNumbers("Text 0917 123 4567 or call (02) 8123 4567 po")).toBe(
      "Text 0917 ••• ••67 or call (02) 8••• ••67 po",
    );
  });

  it("hides a number typed against a word", () => {
    expect(maskPhoneNumbers("cp09171234567")).toBe("cp0917•••••67");
    expect(maskPhoneNumbers("09171234567po")).toBe("0917•••••67po");
  });

  it.each([
    ["an order code", "Order KG-9BTWYB is ready"],
    ["a price", "Total ₱1,250.00, change for ₱9,171.00"],
    ["a cash amount", "Change for 1000 please"],
    ["a plate number", "Plate NBC 1234"],
    ["a date", "Deliver on 2026-12-20"],
    ["a time list", "Open 0930 1015 1100"],
    ["an address", "Blk 09 Lot 12, Rm 0912, 2nd flr"],
    ["a 13-digit payment reference", "GCash ref 1012345678901"],
    ["a local number without its area code", "Landline 8123 4567"],
    ["a 12-digit number starting with 09", "Ref 091712345678"],
    ["part of a longer number", "10917 123 4567"],
  ])("leaves %s alone", (_label, text) => {
    expect(maskPhoneNumbers(text)).toBe(text);
    expect(hasPhoneNumber(text)).toBe(false);
  });

  it("reports whether a message holds a number", () => {
    expect(hasPhoneNumber("My number is 0917 123 4567")).toBe(true);
    expect(hasPhoneNumber("Less rice please")).toBe(false);
  });
});
