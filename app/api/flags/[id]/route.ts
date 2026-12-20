import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";

const PatchFlagSchema = z.object({
  resolved: z.boolean().default(true),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const uuidCheck = z.string().uuid().safeParse(id);
    if (!uuidCheck.success) {
      return NextResponse.json({ error: "Invalid flag ID format." }, { status: 400 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Malformed JSON request body." },
        { status: 400 }
      );
    }

    const parsed = PatchFlagSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { resolved } = parsed.data;
    const [updated] = resolved
      ? await sql`
          UPDATE triage_flags
          SET resolved = TRUE, resolved_at = NOW()
          WHERE id = ${id}
          RETURNING id, entry_id, flag_type, severity, reason, resolved, resolved_at
        `
      : await sql`
          UPDATE triage_flags
          SET resolved = FALSE, resolved_at = NULL
          WHERE id = ${id}
          RETURNING id, entry_id, flag_type, severity, reason, resolved, resolved_at
        `;

    if (!updated) {
      return NextResponse.json({ error: "Flag not found." }, { status: 404 });
    }

    return NextResponse.json({ flag: updated });
  } catch (err) {
    console.error("PATCH /api/flags/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update triage flag." },
      { status: 500 }
    );
  }
}