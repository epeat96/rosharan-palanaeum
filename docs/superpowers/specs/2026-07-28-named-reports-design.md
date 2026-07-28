# Named War Reports — Design Doc

## Purpose
Allow users to persist a generated war report snapshot by name so that anyone can load it later without regenerating it from raw attacks/revives data.

## Architecture

**Database Schema:**
We will create a new `reports` table in PostgreSQL.
- `name` (TEXT PRIMARY KEY) - The unique name of the report.
- `created_at` (BIGINT) - Timestamp when it was saved.
- `data` (JSONB) - The fully calculated JSON payload of the report (matches `ReportData` structure).

**API Routes:**
- `GET /api/war/reports` - Lists all saved reports, returning an array of `{ name, created_at }`.
- `GET /api/war/reports/[name]` - Retrieves the specific saved JSON payload.
- `POST /api/war/reports/[name]` - Saves the current payload with a user-provided name.
- `DELETE /api/war/reports/[name]` - Deletes a saved report.

**UI Updates:**
- The `WarReport.tsx` component will get a "Saved Reports" section above "Data Controls".
- "Saved Reports" will list available reports. Clicking one loads its data into the view.
- When viewing a "Live" report (i.e. one loaded from `api/war/report`), an input field and "Save Report As" button will appear allowing the user to name and save it.
- A "Delete" button will be added next to saved reports.

## Testing
- Ensure the database schema successfully creates the `reports` table.
- Verify saving a report properly encodes the JSON.
- Verify loading a report bypasses raw calculation.
