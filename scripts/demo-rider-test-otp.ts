#!/usr/bin/env -S node --import tsx
/**
 * Registers (or removes) the demo riders' numbers as Supabase test phone numbers, so they sign in
 * with one shared code and no text is sent (owner request 2026-12-19). Run by the Load demo riders
 * workflow after scripts/demo-riders.ts. Other test numbers in the project are kept as they are.
 *
 *   DEMO_ACTION=load (default): every demo rider's number gets DEMO_RIDER_TEST_CODE, valid for
 *     DEMO_TEST_OTP_DAYS days (default 90).
 *   DEMO_ACTION=hide: the demo riders' numbers are taken off the list.
 *
 * Required env (names only; values live in GitHub secrets, never committed):
 *   SUPABASE_ACCESS_TOKEN (Supabase personal access token), SUPABASE_PROJECT_REF,
 *   DEMO_RIDER_TEST_CODE (load only, 6 digits).
 * Never prints the code or the list, only how many numbers it holds.
 * Usage: node --import tsx scripts/demo-rider-test-otp.ts
 */
import { DEMO_RIDERS } from "./demo/demo-riders";
import { parseTestOtp, SIX_DIGITS, withDemoNumbers, withoutDemoNumbers } from "./demo/test-otp";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing ${name}.`);
    process.exit(2);
  }
  return value;
}

const action = (process.env.DEMO_ACTION ?? "load").trim().toLowerCase();
if (action !== "load" && action !== "hide") {
  console.error('DEMO_ACTION must be "load" or "hide".');
  process.exit(2);
}
const token = required("SUPABASE_ACCESS_TOKEN");
const ref = required("SUPABASE_PROJECT_REF");
const code = action === "load" ? required("DEMO_RIDER_TEST_CODE") : "";
if (action === "load" && !SIX_DIGITS.test(code)) {
  console.error("DEMO_RIDER_TEST_CODE must be 6 digits.");
  process.exit(2);
}
const days = Number(process.env.DEMO_TEST_OTP_DAYS ?? "90");
if (!Number.isInteger(days) || days < 1 || days > 365) {
  console.error("DEMO_TEST_OTP_DAYS must be a whole number from 1 to 365.");
  process.exit(2);
}

const url = `https://api.supabase.com/v1/projects/${encodeURIComponent(ref)}/config/auth`;
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

const current = await fetch(url, { headers });
if (!current.ok) {
  console.error(`Could not read the Auth settings (HTTP ${String(current.status)}).`);
  process.exit(1);
}
const config = (await current.json()) as { sms_test_otp?: string | null };
const phones = DEMO_RIDERS.map((rider) => rider.phone);

const list =
  action === "load"
    ? withDemoNumbers(config.sms_test_otp, phones, code)
    : withoutDemoNumbers(config.sms_test_otp, phones);
const body: Record<string, string> = { sms_test_otp: list };
if (action === "load") {
  body.sms_test_otp_valid_until = new Date(Date.now() + days * 86_400_000).toISOString();
}

const saved = await fetch(url, { method: "PATCH", headers, body: JSON.stringify(body) });
if (!saved.ok) {
  console.error(`Could not save the test numbers (HTTP ${String(saved.status)}).`);
  process.exit(1);
}

const total = parseTestOtp(list).size;
console.log(
  action === "load"
    ? `Demo riders' ${String(phones.length)} numbers can sign in with the code for ${String(days)} days (${String(total)} test numbers in all).`
    : `Removed the demo riders' numbers (${String(total)} other test numbers kept).`,
);
