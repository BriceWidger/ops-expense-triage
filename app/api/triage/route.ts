import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import {
  IngestBatchRequestSchema,
  triageExpenseRow,
  type ExistingExpenseFingerprint,
} from "@/lib/triage";

export async function GET() {
  try {
    const batches = await sql`
      SELECT id, source_name, status, total_rows, flagged_rows, created_at
      FROM import_batches
      ORDER BY created_at DESC
      LIMIT 20
    `;

    const entries = await sql`
      SELECT
        e.id,
        e.batch_id,
        e.occurred_on::text AS occurred_on,
        e.merchant,
        e.category,
        e.amount_cents,
        e.currency,
        e.raw_notes,
        e.ai_confidence,
        e.used_fallback,
        e.created_at,
        COALESCE(
          json_agg(
            json_build_object(
              'id', f.id,
              'flag_type', f.flag_type,
              'severity', f.severity,
              'reason', f.reason,
              'resolved', f.resolved,
              'resolved_at', f.resolved_at
            ) ORDER BY f.flag_type ASC, f.id ASC
          ) FILTER (WHERE f.id IS NOT NULL),
          '[]'::json
        ) AS flags
      FROM expense_entries e
      LEFT JOIN triage_flags f ON f.entry_id = e.id
      GROUP BY e.id
      ORDER BY e.occurred_on DESC, e.created_at DESC
      LIMIT 100
    `;

    return NextResponse.json({ batches, entries });
  } catch (err) {
    console.error("GET /api/triage error:", err);
    return NextResponse.json(
      { error: "Failed to load ledger data from database." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Malformed JSON request body." },
      { status: 400 }
    );
  }

  try {
    const parsed = IngestBatchRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid request payload.",
          issues: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { source_name, rows } = parsed.data;

    const existingRows = (await sql`
      SELECT occurred_on::text AS occurred_on, merchant, amount_cents
      FROM expense_entries
      ORDER BY created_at DESC
      LIMIT 500
    `) as ExistingExpenseFingerprint[];

    const workingFingerprints: ExistingExpenseFingerprint[] = [...existingRows];
    const triagedRows = rows.map((row) => {
      const result = triageExpenseRow(row, workingFingerprints);
      workingFingerprints.push({
        occurred_on: row.occurred_on,
        merchant: row.merchant,
        amount_cents: row.amount_cents,
      });
      return result;
    });

    const flaggedCount = triagedRows.filter((r) => r.flags.length > 0).length;

    const [batch] = await sql`
      INSERT INTO import_batches (source_name, status, total_rows, flagged_rows)
      VALUES (${source_name}, 'completed', ${triagedRows.length}, ${flaggedCount})
      RETURNING id, source_name, status, total_rows, flagged_rows, created_at
    `;

    const insertedEntries = [];

    for (const item of triagedRows) {
      const [entry] = await sql`
        INSERT INTO expense_entries (
          batch_id,
          occurred_on,
          merchant,
          category,
          amount_cents,
          currency,
          raw_notes,
          ai_confidence,
          used_fallback
        )
        VALUES (
          ${batch.id},
          ${item.input.occurred_on},
          ${item.input.merchant},
          ${item.input.category},
          ${item.input.amount_cents},
          ${item.input.currency},
          ${item.input.raw_notes ?? null},
          ${item.ai_confidence},
          ${item.used_fallback}
        )
        RETURNING
          id,
          batch_id,
          occurred_on::text AS occurred_on,
          merchant,
          category,
          amount_cents,
          currency,
          raw_notes,
          ai_confidence,
          used_fallback,
          created_at
      `;

      const createdFlags = [];
      for (const flag of item.flags) {
        const [savedFlag] = await sql`
          INSERT INTO triage_flags (entry_id, flag_type, severity, reason)
          VALUES (${entry.id}, ${flag.flag_type}, ${flag.severity}, ${flag.reason})
          RETURNING id, entry_id, flag_type, severity, reason, resolved, resolved_at
        `;
        createdFlags.push(savedFlag);
      }

      insertedEntries.push({
        ...entry,
        flags: createdFlags,
      });
    }

    return NextResponse.json(
      {
        batch,
        entries: insertedEntries,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/triage error:", err);
    return NextResponse.json(
      { error: "Failed to ingest and triage expense batch." },
      { status: 500 }
    );
  }
}
