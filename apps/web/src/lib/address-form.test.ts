import { ADDRESS_FIELD_MESSAGES } from "@klikgo/types";
import { describe, expect, it } from "vitest";
import { checkAddressForm, firstErrorField, toFieldErrors } from "./address-form";

const PIN = { lat: 14.5547, lng: 121.0244 };
const EMPTY = {
  label: "Home",
  landmark: "",
  street: "",
  barangay: "",
  city: "",
  notes: "",
  contactPhone: "",
};

describe("checkAddressForm", () => {
  it("flags every empty required field and points focus at the first one on screen", () => {
    const result = checkAddressForm(EMPTY, PIN, true);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual({
      barangay: ADDRESS_FIELD_MESSAGES.barangay,
      city: ADDRESS_FIELD_MESSAGES.city,
      landmark: ADDRESS_FIELD_MESSAGES.landmark,
      contactPhone: ADDRESS_FIELD_MESSAGES.contactPhone,
    });
    expect(firstErrorField(result.errors)).toBe("barangay");
  });

  it("returns the trimmed address to send when everything is filled in", () => {
    const result = checkAddressForm(
      {
        ...EMPTY,
        landmark: " Beside the 7-Eleven ",
        barangay: "San Lorenzo",
        city: "Makati City",
        contactPhone: "0917 123 4567",
      },
      PIN,
      false,
    );

    expect(result).toEqual({
      ok: true,
      value: {
        label: "Home",
        location: PIN,
        landmark: "Beside the 7-Eleven",
        street: "",
        barangay: "San Lorenzo",
        city: "Makati City",
        notes: "",
        contactPhone: "0917 123 4567",
        isDefault: false,
      },
    });
  });
});

describe("toFieldErrors", () => {
  it("drops messages for fields the screen doesn't show", () => {
    expect(toFieldErrors({ location: "Move the pin", city: "Enter your city" })).toEqual({
      city: "Enter your city",
    });
  });
});
