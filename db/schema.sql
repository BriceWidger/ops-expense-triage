CREATE TABLE IF NOT EXISTS import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  total_rows INT NOT NULL DEFAULT 0,
  flagged_rows INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expense_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  occurred_on DATE NOT NULL,
  merchant TEXT NOT NULL,
  category TEXT NOT NULL,
  amount_cents INT NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  raw_notes TEXT,
  ai_confidence NUMERIC(4,3),
  used_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS triage_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id UUID NOT NULL REFERENCES expense_entries(id) ON DELETE CASCADE,
  flag_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  reason TEXT NOT NULL,
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_entries_batch_id ON expense_entries(batch_id);
CREATE INDEX IF NOT EXISTS idx_entries_occurred_on ON expense_entries(occurred_on);
CREATE INDEX IF NOT EXISTS idx_flags_entry_id ON triage_flags(entry_id);
CREATE INDEX IF NOT EXISTS idx_flags_resolved ON triage_flags(resolved);