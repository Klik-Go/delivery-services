import { describe, expect, it } from "vitest";
import { ADDRESS_FIELD_MESSAGES, firstIssueByField } from "./address";
import { CheckoutAddressSchema } from "./checkout";
import { AddressInputSchema } from "./discovery";

const AYALA = { lat: 14.5547, lng: 121.0244 };

function messagesFor(input: unknown): Record<string, string> {
  const parsed = AddressInputSchema.safeParse(input);
  if (parsed.success) return {};
  return firstIssueByField(parsed.error.issues);
}

describe("saved address messages", () => {
  it("names each empty required field in plain words instead of zod's default", () => {
    const messages = messagesFor({
      label: "Home",
      location: AYALA,
      street: "",
      landmark: "",
      barangay: "",
      city: "",
      notes: "",
      contactPhone: "",
      isDefault: true,
    });

    expect(messages).toEqual({
      landmark: ADDRESS_FIELD_MESSAGES.landmark,
      barangay: ADDRESS_FIELD_MESSAGES.barangay,
      city: ADDRESS_FIELD_MESSAGES.city,
      contactPhone: ADDRESS_FIELD_MESSAGES.contactPhone,
    });
    expect(JSON.stringify(messages)).not.toMatch(/Too small|expected string/);
  });

  it("treats spaces alone as empty", () => {
    expect(
      messagesFor({
        location: AYALA,
        landmark: "   ",
        barangay: " ",
        city: "Pio",
        contactPhone: "0917 123 4567",
      }),
    ).toEqual({
      landmark: ADDRESS_FIELD_MESSAGES.landmark,
      barangay: ADDRESS_FIELD_MESSAGES.barangay,
    });
  });

  it("explains a missing field the same way as an empty one", () => {
    expect(
      messagesFor({
        location: AYALA,
        barangay: "San Lorenzo",
        city: "Makati",
        contactPhone: "0917 000 0103",
      }),
    ).toEqual({ landmark: ADDRESS_FIELD_MESSAGES.landmark });
  });

  it("accepts short real Philippine details: a numbered barangay, a short town and a 7-11 landmark", () => {
    const parsed = AddressInputSchema.safeParse({
      label: "Home",
      location: AYALA,
      landmark: "7-11",
      barangay: "7",
      city: "Pio",
      contactPhone: "+63 917 123 4567",
    });

    expect(parsed.success).toBe(true);
  });

  it("says how long a field may be when it is too long", () => {
    const messages = messagesFor({
      location: AYALA,
      landmark: "x".repeat(201),
      barangay: "San Lorenzo",
      city: "Makati",
      contactPhone: "0917 123 4567 0917 123 4567",
    });

    expect(messages).toEqual({
      landmark: "Keep the landmark to 200 characters or fewer.",
      contactPhone: ADDRESS_FIELD_MESSAGES.contactPhoneTooLong,
    });
  });

  it("asks for a name when Other is picked and left blank", () => {
    expect(
      messagesFor({
        label: "",
        location: AYALA,
        landmark: "Blue gate",
        barangay: "Ilaya",
        city: "Pio",
        contactPhone: "0917 123 4567",
      }),
    ).toEqual({ label: ADDRESS_FIELD_MESSAGES.label });
  });
});

describe("checkout address messages", () => {
  it("uses the same plain landmark and contact number messages at checkout", () => {
    const parsed = CheckoutAddressSchema.safeParse({
      label: "Home",
      landmark: "a",
      contactPhone: "",
    });

    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(firstIssueByField(parsed.error.issues)).toEqual({
      landmark: ADDRESS_FIELD_MESSAGES.landmark,
      contactPhone: ADDRESS_FIELD_MESSAGES.contactPhone,
    });
  });

  it("still leaves barangay and city optional at checkout", () => {
    expect(
      CheckoutAddressSchema.safeParse({
        label: "Home",
        landmark: "Blue gate",
        contactPhone: "0917 123 4567",
      }).success,
    ).toBe(true);
  });
});

describe("firstIssueByField", () => {
  it("keeps the first message per top-level field from paths or dotted strings", () => {
    expect(
      firstIssueByField([
        { path: ["landmark"], message: "first" },
        { path: ["landmark"], message: "second" },
        { path: "address.city", message: "city" },
        { path: [], message: "whole body" },
      ]),
    ).toEqual({ landmark: "first", address: "city" });
  });
});
