"use client";

import { useCallback, useEffect, useState } from "react";

interface TriageFlag {
  id: string;
  entry_id?: string;
  flag_type: string;
  severity: string;
  reason: string;
  resolved: boolean;
  resolved_at: string | null;
}

interface ExpenseEntry {
  id: string;
  batch_id: string;
  occurred_on: string;
  merchant: string;
  category: string;
  amount_cents: number;
  currency: string;
  raw_notes: string | null;
  ai_confidence: string | number;
  used_fallback: boolean;
  flags: TriageFlag[];
}

interface ImportBatch {
  id: string;
  source_name: string;
  status: string;
  total_rows: number;
  flagged_rows: number;
  created_at: string;
}

const STARTER_PAYLOAD = JSON.stringify(
  {
    source_name: "ops-field-batch",
    rows: [
      {
        occurred_on: "2026-12-05",
        merchant: "Home Depot",
        category: "Facilities & Supplies",
        amount_cents: 18500,
        currency: "USD",
        raw_notes: "Weatherstripping and shop fasteners",
      },
      {
        occurred_on: "2026-12-05",
        merchant: "NAPA Auto Parts",
        category: "Fleet Maintenance",
        amount_cents: 58900,
        currency: "USD",
        raw_notes: "Battery cable and terminal kit",
      },
    ],
  },
  null,
  2
);

function parseCsvToBatchPayload(csvText: string, sourceName: string) {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error("CSV must include a header row and at least one data row.");
  }

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const rows = lines.slice(1).map((line, index) => {
    const cols = line.split(",").map((c) => c.trim());
    const record: Record<string, string> = {};
    headers.forEach((h, i) => {
      record[h] = cols[i] ?? "";
    });

    const dollars = Number(record.amount_dollars || record.amount || "0");
    const amountCents = record.amount_cents
      ? Number(record.amount_cents)
      : Math.round(dollars * 100);

    if (!record.occurred_on || !record.merchant || Number.isNaN(amountCents)) {
      throw new Error(`Invalid CSV data on row ${index + 2}.`);
    }

    return {
      occurred_on: record.occurred_on,
      merchant: record.merchant,
      category: record.category || "Uncategorized",
      amount_cents: amountCents,
      currency: (record.currency || "USD").toUpperCase(),
      raw_notes: record.raw_notes || record.notes || null,
    };
  });

  return { source_name: sourceName, rows };
}

export default function TriageDashboardPage() {
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [entries, setEntries] = useState<ExpenseEntry[]>([]);
  const [payloadText, setPayloadText] = useState(STARTER_PAYLOAD);
  const [selectedBatchId, setSelectedBatchId] = useState<string>("all");
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchLedger = useCallback(async () => {
    const res = await fetch("/api/triage", { cache: "no-store" });
    const data: {
      batches: ImportBatch[];
      entries: ExpenseEntry[];
      error?: string;
    } = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to fetch ledger.");
    }
    return data;
  }, []);

  const loadLedger = useCallback(async () => {
    try {
      const data = await fetchLedger();
      setErrorMessage(null);
      setBatches(data.batches ?? []);
      setEntries(data.entries ?? []);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }, [fetchLedger]);

  useEffect(() => {
    let ignore = false;
    async function loadInitialLedger() {
      try {
        const data = await fetchLedger();
        if (ignore) return;
        setErrorMessage(null);
        setBatches(data.batches ?? []);
        setEntries(data.entries ?? []);
      } catch (err) {
        if (!ignore) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load data.");
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    void loadInitialLedger();
    return () => {
      ignore = true;
    };
  }, [fetchLedger]);

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const text = await file.text();
      const sourceName = file.name.replace(/\.csv$/i, "") || "csv-upload";
      const batchObj = parseCsvToBatchPayload(text, sourceName);
      setPayloadText(JSON.stringify(batchObj, null, 2));
      setStatusMessage(
        `Loaded ${batchObj.rows.length} rows from "${file.name}". Click "Run Triage Ingestion" to process.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to parse CSV file.");
    } finally {
      e.target.value = "";
    }
  }

  async function handleIngestSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const parsed = JSON.parse(payloadText);
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Validation or server error during ingestion.");
      }
      setStatusMessage(
        `Ingested batch "${data.batch.source_name}" (${data.batch.total_rows} rows, ${data.batch.flagged_rows} flagged).`
      );
      await loadLedger();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Invalid JSON or request failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleFlag(flag: TriageFlag) {
    setResolvingId(flag.id);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/flags/${flag.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolved: !flag.resolved }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update flag.");
      }
      await loadLedger();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to update flag.");
    } finally {
      setResolvingId(null);
    }
  }

  const visibleEntries = entries.filter((entry) => {
    if (selectedBatchId !== "all" && entry.batch_id !== selectedBatchId) {
      return false;
    }
    if (onlyFlagged && (!entry.flags || entry.flags.length === 0)) {
      return false;
    }
    return true;
  });

  const openFlagsCount = entries.reduce(
    (sum, entry) => sum + (entry.flags?.filter((f) => !f.resolved).length ?? 0),
    0
  );

  return (
    <main className="mx-auto max-w-6xl space-y-8 p-6 text-neutral-100">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Operational Expense Triage
          </h1>
          <p className="text-sm text-neutral-400">
            Ingest JSON or CSV expense batches, validate with Zod, inspect rule flags, and resolve anomalies.
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <div className="rounded border border-neutral-800 bg-neutral-900 px-3 py-2">
            <span className="text-neutral-400">Batches: </span>
            <strong className="font-semibold">{batches.length}</strong>
          </div>
          <div className="rounded border border-neutral-800 bg-neutral-900 px-3 py-2">
            <span className="text-neutral-400">Open Flags: </span>
            <strong className="font-semibold text-amber-400">{openFlagsCount}</strong>
          </div>
        </div>
      </header>

      {statusMessage && (
        <div className="rounded border border-emerald-700/60 bg-emerald-950/50 px-4 py-3 text-sm text-emerald-200">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div className="rounded border border-red-700/60 bg-red-950/50 px-4 py-3 text-sm text-red-200">
          {errorMessage}
        </div>
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleIngestSubmit}
          className="space-y-3 rounded-lg border border-neutral-800 bg-neutral-900/60 p-4 lg:col-span-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-medium">Ingest Expense Batch</h2>
            <div className="flex items-center gap-3">
              <label className="cursor-pointer rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-200 hover:bg-neutral-800">
                Upload CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setPayloadText(STARTER_PAYLOAD)}
                className="text-xs text-sky-400 hover:underline"
              >
                Reset Sample
              </button>
            </div>
          </div>
          <p className="text-[11px] text-neutral-400">
            CSV headers supported: <code className="break-all">occurred_on,merchant,category,amount_dollars,raw_notes</code>
          </p>
          <textarea
            value={payloadText}
            onChange={(e) => setPayloadText(e.target.value)}
            rows={15}
            className="w-full rounded border border-neutral-700 bg-neutral-950 p-3 font-mono text-xs text-neutral-100 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {submitting ? "Triaging Batch..." : "Run Triage Ingestion"}
          </button>
        </form>

        <div className="space-y-4 rounded-lg border border-neutral-800 bg-neutral-900/60 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-medium">
              Triaged Entries ({visibleEntries.length})
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
                className="rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs text-neutral-200"
              >
                <option value="all">All Batches</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.source_name} ({b.total_rows})
                  </option>
                ))}
              </select>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-neutral-300">
                <input
                  type="checkbox"
                  checked={onlyFlagged}
                  onChange={(e) => setOnlyFlagged(e.target.checked)}
                  className="rounded border-neutral-600"
                />
                Flagged only
              </label>
              <button
                type="button"
                onClick={loadLedger}
                className="rounded border border-neutral-700 px-2.5 py-1 text-xs hover:bg-neutral-800"
              >
                Refresh
              </button>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-neutral-400">Loading ledger entries...</p>
          ) : visibleEntries.length === 0 ? (
            <p className="text-sm text-neutral-400">No entries match the current filter.</p>
          ) : (
            <div className="max-h-[540px] space-y-3 overflow-y-auto pr-1">
              {visibleEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="space-y-2 rounded border border-neutral-800 bg-neutral-950/80 p-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <span className="font-medium text-white">{entry.merchant}</span>
                      <span className="ml-2 text-xs text-neutral-400">
                        {entry.occurred_on} · {entry.category}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-sm font-semibold text-emerald-300">
                        ${(entry.amount_cents / 100).toFixed(2)} {entry.currency}
                      </span>
                      <span className="ml-2 text-xs text-neutral-500">
                        conf {Number(entry.ai_confidence).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {entry.raw_notes && (
                    <p className="text-xs text-neutral-400">{entry.raw_notes}</p>
                  )}

                  {entry.flags && entry.flags.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {entry.flags.map((flag) => (
                        <div
                          key={flag.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-800 bg-neutral-900 px-2.5 py-1.5 text-xs"
                        >
                          <div className="space-y-0.5">
                            <span
                              className={`mr-2 inline-block rounded px-1.5 py-0.5 font-mono text-[11px] ${
                                flag.resolved
                                  ? "bg-emerald-950 text-emerald-300"
                                  : "bg-amber-950 text-amber-300"
                              }`}
                            >
                              {flag.flag_type} ({flag.severity})
                            </span>
                            <span className="text-neutral-300">{flag.reason}</span>
                          </div>
                          <button
                            type="button"
                            disabled={resolvingId === flag.id}
                            onClick={() => handleToggleFlag(flag)}
                            className={`rounded px-2 py-1 text-[11px] font-medium ${
                              flag.resolved
                                ? "border border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                                : "bg-emerald-700 text-white hover:bg-emerald-600"
                            }`}
                          >
                            {resolvingId === flag.id
                              ? "Saving..."
                              : flag.resolved
                              ? "Reopen"
                              : "Resolve"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}