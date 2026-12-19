import { z } from "zod";
import { ConsoleReasonSchema } from "./console-catalog";
import { optionalEnum, RecordPageSchema, RecordSearchSchema } from "./console-records";
import {
  ReportFormatSchema,
  ReportFrequencySchema,
  ReportKindSchema,
  REPORT_FORMATS,
  REPORT_KINDS,
} from "./domain";

/*
 * Admin console, Phase 14.2e: Reports. Six reports, each run now for chosen days or made on a
 * schedule (daily, weekly or monthly at an hour in Manila time) for chosen console users.
 */

/** Tabs on the scheduled reports list. */
export const REPORT_SCHEDULE_TABS = ["all", "daily", "weekly", "monthly", "stopped"] as const;
export const ReportScheduleTabSchema = z.enum(REPORT_SCHEDULE_TABS);
export type ReportScheduleTab = z.infer<typeof ReportScheduleTabSchema>;

/** What the list shows for a schedule: its last run, or why it isn't running. */
export const REPORT_SCHEDULE_STATUSES = [
  "scheduled",
  "delivered",
  "failed",
  "paused",
  "stopped",
] as const;
export type ReportScheduleStatus = (typeof REPORT_SCHEDULE_STATUSES)[number];

/** Most people one scheduled report goes to. */
export const MAX_REPORT_RECIPIENTS = 20;
/** Longest span "Run now" covers (a year and a day, for a leap year). */
export const MAX_REPORT_DAYS = 366;

/** GET /api/admin/console/reports */
export const ConsoleReportsQuerySchema = z.object({
  tab: ReportScheduleTabSchema.default("all"),
  q: RecordSearchSchema,
  kind: optionalEnum(REPORT_KINDS),
  format: optionalEnum(REPORT_FORMATS),
  page: RecordPageSchema,
});
export type ConsoleReportsQuery = z.infer<typeof ConsoleReportsQuerySchema>;

/** A Manila calendar day, YYYY-MM-DD. */
const DaySchema = z.iso.date("Choose a date.");

const scheduleFields = {
  name: z.string().trim().min(2, "Name the report.").max(80),
  kind: ReportKindSchema,
  format: ReportFormatSchema,
  frequency: ReportFrequencySchema,
  /** ISO weekday, 1 = Monday (weekly reports). */
  weekday: z.coerce.number().int().min(1).max(7).nullable().default(null),
  /** Day of the month, 1–28, so every month has it (monthly reports). */
  monthDay: z.coerce.number().int().min(1).max(28).nullable().default(null),
  /** Hour of the day in Manila time. */
  hour: z.coerce.number().int().min(0).max(23),
  /** Null: every area. */
  zoneId: z.uuid().nullable().default(null),
  recipients: z
    .array(z.uuid())
    .min(1, "Choose at least one person.")
    .max(MAX_REPORT_RECIPIENTS, `Choose at most ${String(MAX_REPORT_RECIPIENTS)} people.`)
    .transform((list) => [...new Set(list)]),
  /** Saved paused: kept, but no runs until resumed. */
  paused: z.boolean().default(false),
};

type ScheduleShape = {
  frequency: z.infer<typeof ReportFrequencySchema>;
  weekday: number | null;
  monthDay: number | null;
};

/** A weekly report needs its weekday and a monthly one its day; other days are dropped. */
function scheduleDays<T extends ScheduleShape>(value: T, ctx: z.RefinementCtx): void {
  if (value.frequency === "weekly" && value.weekday === null) {
    ctx.addIssue({ code: "custom", message: "Choose a day of the week.", path: ["weekday"] });
  }
  if (value.frequency === "monthly" && value.monthDay === null) {
    ctx.addIssue({ code: "custom", message: "Choose a day of the month.", path: ["monthDay"] });
  }
}

function keepDays<T extends ScheduleShape>(value: T): T {
  return {
    ...value,
    weekday: value.frequency === "weekly" ? value.weekday : null,
    monthDay: value.frequency === "monthly" ? value.monthDay : null,
  };
}

/** POST /api/admin/console/reports */
export const ReportScheduleCreateSchema = z
  .object(scheduleFields)
  .superRefine(scheduleDays)
  .transform(keepDays);
export type ReportScheduleCreateInput = z.infer<typeof ReportScheduleCreateSchema>;

/** PATCH /api/admin/console/reports/:id — the whole schedule, with a reason for the log. */
export const ReportScheduleUpdateSchema = z
  .object({ ...scheduleFields, ...ConsoleReasonSchema.shape })
  .superRefine(scheduleDays)
  .transform(keepDays);
export type ReportScheduleUpdateInput = z.infer<typeof ReportScheduleUpdateSchema>;

/** POST /api/admin/console/reports/run — make one report now for chosen days. */
export const ReportRunNowSchema = z
  .object({
    kind: ReportKindSchema,
    format: ReportFormatSchema,
    zoneId: z.uuid().nullable().default(null),
    from: DaySchema,
    to: DaySchema,
  })
  .refine((value) => value.from <= value.to, {
    message: "The start date is after the end date.",
    path: ["to"],
  });
export type ReportRunNowInput = z.infer<typeof ReportRunNowSchema>;

/** GET /api/admin/console/reports/:id/runs */
export const ReportRunsQuerySchema = z.object({ page: RecordPageSchema });
