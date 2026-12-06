# Operational Expense Triage

Full-stack operational expense ingestion, validation, and anomaly-triage application built with **Next.js (App Router)**, **TypeScript**, **Zod**, **Tailwind CSS**, and **Neon PostgreSQL**.

## Features & Architecture

- **Zod Schema Validation (`lib/triage.ts`)**: Validates incoming JSON and CSV-converted batches before writes.
- **Automated Anomaly Rules**:
  - `high_amount`: Flags charges `>= $500.00` (`medium` >= `$500`, `high` >= `$1,500`).
  - `potential_duplicate`: Detects matching `(occurred_on, merchant, amount_cents)` across batches and history.
  - `weekend_spend`: Flags Saturday/Sunday transactions.
  - `missing_context`: Flags entries missing descriptive notes.
- **Neon PostgreSQL Tables**: `import_batches`, `expense_entries`, and `triage_flags` with `GET /api/triage`, `POST /api/triage`, and `PATCH /api/flags/[id]`.

## Local Setup

1. `npm install`
2. Add `DATABASE_URL` to `.env.local`
3. `npm run dev` and open `http://localhost:3000`