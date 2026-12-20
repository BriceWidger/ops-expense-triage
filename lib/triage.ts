import { z } from "zod";

export const ExpenseRowInputSchema = z.object({
  occurred_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
    .refine((value) => {
      const [year, month, day] = value.split("-").map(Number);
      const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
      const daysInMonth = [
        31,
        isLeapYear ? 29 : 28,
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
      ][month - 1];
      return year >= 1 && day >= 1 && day <= (daysInMonth ?? 0);
    }, "Use a valid calendar date"),
  merchant: z.string().trim().min(1, "Merchant is required").max(160),
  category: z.string().trim().min(1, "Category is required").max(80),
  amount_cents: z.number().int().min(0, "Amount must be >= 0 cents"),
  currency: z.string().trim().length(3).default("USD"),
  raw_notes: z.string().trim().max(1000).optional().nullable(),
});

export const IngestBatchRequestSchema = z.object({
  source_name: z.string().trim().min(1).max(120).default("manual-batch"),
  rows: z.array(ExpenseRowInputSchema).min(1, "At least one row is required").max(200),
});

export type ExpenseRowInput = z.infer<typeof ExpenseRowInputSchema>;
export type IngestBatchRequest = z.infer<typeof IngestBatchRequestSchema>;

export interface TriageFlagDraft {
  flag_type: "high_amount" | "potential_duplicate" | "missing_context" | "weekend_spend";
  severity: "low" | "medium" | "high";
  reason: string;
}

export interface TriagedRowResult {
  input: ExpenseRowInput;
  ai_confidence: number;
  used_fallback: boolean;
  flags: TriageFlagDraft[];
}

export interface ExistingExpenseFingerprint {
  occurred_on: string;
  merchant: string;
  amount_cents: number;
}

export function triageExpenseRow(
  row: ExpenseRowInput,
  seenInBatchOrDb: ExistingExpenseFingerprint[]
): TriagedRowResult {
  const flags: TriageFlagDraft[] = [];

  if (row.amount_cents >= 50000) {
    flags.push({
      flag_type: "high_amount",
      severity: row.amount_cents >= 150000 ? "high" : "medium",
      reason: `Expense is $${(row.amount_cents / 100).toFixed(2)}, at or above the $500.00 review threshold.`,
    });
  }

  const normalizedMerchant = row.merchant.toLowerCase();
  const isDuplicate = seenInBatchOrDb.some(
    (item) =>
      item.occurred_on === row.occurred_on &&
      item.merchant.toLowerCase() === normalizedMerchant &&
      item.amount_cents === row.amount_cents
  );

  if (isDuplicate) {
    flags.push({
      flag_type: "potential_duplicate",
      severity: "high",
      reason: `Matches an existing ${row.merchant} entry on ${row.occurred_on} for $${(row.amount_cents / 100).toFixed(2)}.`,
    });
  }

  const [year, month, day] = row.occurred_on.split("-").map(Number);
  const dateObj = new Date(0);
  dateObj.setUTCFullYear(year, month - 1, day);
  const dayOfWeek = dateObj.getUTCDay();
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    flags.push({
      flag_type: "weekend_spend",
      severity: "low",
      reason: `Logged on a weekend (${row.occurred_on}); verify field or after-hours operations context.`,
    });
  }

  if (!row.raw_notes || row.raw_notes.trim().length < 4) {
    flags.push({
      flag_type: "missing_context",
      severity: "low",
      reason: "No operational notes provided to explain business purpose.",
    });
  }

  const confidence =
    flags.length === 0
      ? 0.96
      : Math.max(0.45, Number((0.92 - flags.length * 0.14).toFixed(3)));

  return {
    input: row,
    ai_confidence: confidence,
    used_fallback: true,
    flags,
  };
}
