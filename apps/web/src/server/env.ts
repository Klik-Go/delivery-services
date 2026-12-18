import { z } from "zod";

// Empty strings (e.g. an untouched copy of .env.example) count as "not set".
const optionalString = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().optional(),
);
const optionalUrl = z.preprocess((value) => (value === "" ? undefined : value), z.url().optional());

const ServerEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.enum(["debug", "info", "warn", "error"]).default("info"),
    ),
    APP_VERSION: optionalString,
    VERCEL_GIT_COMMIT_SHA: optionalString,
    VERCEL_ENV: optionalString,
    NEXT_PUBLIC_APP_URL: optionalUrl,
    NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
    // Publishable (anon) key: safe in the browser, still only used server-side by the BFF.
    NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalString,
    // Server-only secrets below. Never prefix with NEXT_PUBLIC_.
    SUPABASE_SERVICE_ROLE_KEY: optionalString,
    SEND_SMS_HOOK_SECRET: optionalString,
    SEMAPHORE_API_KEY: optionalString,
    SEMAPHORE_SENDER_NAME: optionalString,
    // Pre-launch only: a shared 6-digit code that signs customers in while SMS is off
    // (ignored once SEMAPHORE_API_KEY is set). docs/OPEN_QUESTIONS.md Q20.
    PLACEHOLDER_OTP_CODE: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z
        .string()
        .regex(/^\d{6}$/, "must be 6 digits")
        .optional(),
    ),
    // AI menu import (Phase 3). Only menu photos are ever sent to Gemini, never customer data.
    GEMINI_API_KEY: optionalString,
    GEMINI_MODEL: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z
        .string()
        .regex(/^[a-z0-9.-]+$/)
        .default("gemini-flash-latest"),
    ),
    // Address autocomplete (Phase 4): Google Places API (New), server-side key only.
    GOOGLE_MAPS_API_KEY: optionalString,
    // Payments (Phase 5): PayMongo hosted checkout. Secret key (sk_test_… / sk_live_…) and the
    // webhook endpoint's signing secret (whsk_…), both server only.
    PAYMONGO_SECRET_KEY: optionalString,
    PAYMONGO_WEBHOOK_SECRET: optionalString,
    // "fake" pays through the local /dev/pay page instead of PayMongo (local dev, Cucumber,
    // Playwright only; ignored on Vercel production).
    PAYMENT_GATEWAY: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.enum(["paymongo", "fake"]).optional(),
    ),
    // Web Push (Phase 6): VAPID keys from `npx web-push generate-vapid-keys`. The public key is
    // handed to browsers; the private key is server only. Subject: mailto: or https: contact.
    VAPID_PUBLIC_KEY: optionalString,
    VAPID_PRIVATE_KEY: optionalString,
    VAPID_SUBJECT: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z
        .string()
        .regex(/^(mailto:|https:\/\/)/, "must start with mailto: or https://")
        .optional(),
    ),
    // Shared secret the scheduler (pg_cron via pg_net) sends to POST /api/internal/jobs.
    CRON_SECRET: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(32, "must be at least 32 characters").optional(),
    ),
    // Error tracking (Phase 11): a Sentry DSN (https://<key>@<host>/<project>). Events are sent from
    // the server only, with personal data scrubbed; unset = errors go to the logs only.
    SENTRY_DSN: optionalUrl,
    SENTRY_ENVIRONMENT: optionalString,
    // Product analytics (Phase 11): PostHog project key and host for the ordering funnel. Server
    // side only, ids only; unset = nothing is counted.
    POSTHOG_API_KEY: optionalString,
    POSTHOG_HOST: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.url().default("https://us.i.posthog.com"),
    ),
    // "fake" uses the deterministic test menu reader (local dev, Cucumber, Playwright only).
    MENU_PARSER: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.enum(["gemini", "fake"]).optional(),
    ),
    // Support messages (Phase 14.5): a Google service account's JSON key (server only) and the
    // Sheet it may edit (its id or full link). Both unset = messages stay in the console only.
    GOOGLE_SERVICE_ACCOUNT_JSON: optionalString,
    SUPPORT_SHEET_ID: optionalString,
    // The Sheet tab to write to (optional; the first tab when unset).
    SUPPORT_SHEET_TAB: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().max(100).optional(),
    ),
    // "fake" pretends private rider calls connect (local dev, Cucumber, Playwright only).
    CALL_BRIDGE: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.enum(["fake"]).optional(),
    ),
  })
  .transform((env) => ({
    ...env,
    APP_VERSION: env.APP_VERSION ?? env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
  }));

/** Validated server configuration. Secrets added in later phases are read here, never in components. */
export type ServerEnv = z.infer<typeof ServerEnvSchema>;

/**
 * Validates environment variables. Error messages list variable names only, never values,
 * because values may be secrets and errors end up in logs.
 */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const parsed = ServerEnvSchema.safeParse(source);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))].join(", ");
    throw new Error(`Invalid server environment variables: ${names}. See .env.example.`);
  }
  return parsed.data;
}

let cached: ServerEnv | undefined;

/** Returns the validated process environment (parsed once per process). */
export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
