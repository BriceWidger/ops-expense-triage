# Operational Expense Triage

Full-stack operational expense ingestion, validation, and anomaly-triage application built with **Next.js (App Router)**, **TypeScript**, **Zod**, **Tailwind CSS**, and **Neon PostgreSQL**.

**Live demo:** https://ops-expense-triage.vercel.app

The page's social sharing metadata is defined in `app/layout.tsx`; its preview image uses fictional sample data.

## Try the demo

1. Open the live demo and use the prefilled sample JSON, or upload a CSV.
2. Select **Run Triage Ingestion** to save the batch and generate review flags.
3. Inspect the entries, filter by batch or flagged status, and resolve or reopen a flag.

The demo writes to a shared database without user accounts. Use fictional data only; do not upload sensitive or personal information.
**Refresh** reloads the ledger from the database, retains the current filters, and confirms when the reload succeeds.

For a CSV upload, save the following as a `.csv` file and select **Upload CSV**:

```csv
occurred_on,merchant,category,amount_dollars,raw_notes
2026-12-05,Example Hardware,Facilities,589.00,Repair supplies
2026-12-07,Example Cafe,Meals,25.00,Team lunch
```

The CSV parser supports quoted fields, including commas and escaped quotes. Uploading converts the CSV to JSON for review; select **Run Triage Ingestion** to submit it.

## Features & Architecture

- **Zod Schema Validation (`lib/triage.ts`)**: Validates incoming JSON and CSV-converted batches before writes.
- **Automated Anomaly Rules**:
  - `high_amount`: Flags charges `>= $500.00` (`medium` >= `$500`, `high` >= `$1,500`).
  - `potential_duplicate`: Detects matching `(occurred_on, merchant, amount_cents)` within the batch and the 500 most recent stored entries.
  - `weekend_spend`: Flags Saturday/Sunday transactions.
  - `missing_context`: Flags entries missing descriptive notes.
- **Neon PostgreSQL Tables**: `import_batches`, `expense_entries`, and `triage_flags` with `GET /api/triage`, `POST /api/triage`, and `PATCH /api/flags/[id]`.
- **Rule-based scoring**: The displayed confidence value is calculated from the flags; the app does not call an AI model.

## Local Setup

1. Create a PostgreSQL database, such as a Neon database.
2. Run the statements in [`db/schema.sql`](db/schema.sql) in your database's SQL editor.
3. Create `.env.local` in the project root and set `DATABASE_URL` to your database connection string. Keep this file and the connection string private.
4. Run `npm install`, then `npm run dev`.
5. Open http://localhost:3000 and use the sample batch as described above.