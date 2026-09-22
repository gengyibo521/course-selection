# Repository guidance

## Run and verify

- For local JSON-backed development, start the zero-dependency Node server with `npm start` (or `npm run dev`); it serves the UI and API at `http://localhost:3000`. Set `PORT` to use a different port.
- Production runs on Vercel at `https://course-selection-orcin.vercel.app`: `api/[...path].js` is the Serverless API and `public/` is the static site. Vercel routing is explicitly defined in `vercel.json`; do not add a root-level `server.js`, which Vercel can mistake for the production entry point.
- There is no test, lint, build, or package-install workflow. After JavaScript edits, use `node --check scripts/local-server.js`, `node --check api/[...path].js`, `node --check lib/supabase.js`, and `node --check public/app.js`. Smoke-check the relevant local or production `GET /api/courses` endpoint.

## Structure and data safety

- `scripts/local-server.js` is the local static-file server (`public/`) and JSON API. `api/[...path].js` is the deployed, stateless API; keep front-end calls in `public/app.js` aligned with both route contracts and JSON payload limits.
- `data/courses.json` is the local development/import source, not the production database. Local POST requests synchronously rewrite it, so do not reformat, replace, or discard it when making local UI/server changes. Production data is stored in Supabase.
- Production Supabase tables are `courses`, `reviews`, `questions`, `answers`, and the singleton `settings` row. Their schema is in `supabase/schema.sql`; use `scripts/migrate_to_supabase.js` to upsert local JSON data after intentional catalogue updates. The API reads all pages of Supabase results; do not replace `listAll` calls with single-page reads.
- Never commit, print, or expose `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PASSWORD`, or `ADMIN_SESSION_SECRET`. They belong only in Vercel Environment Variables. `密码.txt` is intentionally local-only and ignored by Git. The Supabase service-role key must never be sent to browser code.
- Content has three moderation states: `pending`, `approved`, and `hidden`. Existing records without a `status` are treated as `approved` for backward compatibility. Public `GET /api/courses` must return only approved courses and approved reviews; the administrator dashboard intentionally returns all records.
- New courses and reviews are created with `status: 'pending'`. Do not change this workflow without also updating the dashboard counts, public filtering, and the corresponding user-facing messages.
- Administrator API routes are under `/api/admin`. Production credentials are supplied through Vercel `ADMIN_ACCOUNT` and `ADMIN_PASSWORD` environment variables; do not hardcode them. Production logins issue an HMAC-signed bearer token that expires after eight hours, using `ADMIN_SESSION_SECRET`; keep protected routes behind `requireAdmin` and keep the client `Authorization: Bearer <token>` behavior aligned. The local JSON server retains its independent development-only login behavior.
- The administrator dashboard can approve, hide, or permanently delete courses and reviews. Deleting a course also deletes its contained reviews, questions, and answers. This is irreversible, so retain the custom `#deleteConfirm` dialog instead of using the browser `confirm()` prompt.
- `scripts/import_excel.py` is a destructive initialization import: it selects the first `*.xlsx` in the current working directory, reads `Sheet1`, and replaces all of `data/courses.json`. Back up the JSON before running it; it removes runtime-added courses, reviews, questions, and answers.
- Use `scripts/import_category_workbooks.py` for subsequent category imports. It non-destructively merges `计算机.xlsx` → `计算机公共课`, `体育课.xlsx` → `体育课`, and `英语公共课.xlsx` → `英语公共课` into the existing database, generates a timestamped `data/courses.before-category-import-*.json` backup first, and merges duplicate workbook rows by course name, teacher, and category.
- The valid course categories are `通识选修课`, `体育课`, `计算机公共课`, and `英语公共课`. All courses must carry one of these category values; older records without one are displayed as `通识选修课` for compatibility. New-course API input is validated against this same list in both `scripts/local-server.js` and `api/[...path].js`.
- Current imported catalogue totals: 401 courses — 260 通识选修课, 84 体育课, 30 计算机公共课, and 27 英语公共课. Do not use the destructive initialization importer after category data has been merged.
- The import script requires Python `openpyxl`; the application itself has no npm dependencies.

## UI behavior

- Course details use the native `#detailDialog`. The dialog content is the sole scroll container and `body.dialog-open` locks the page background; preserve this pairing when changing modal behavior to avoid dual scrollbars.
- Category controls live above the catalogue in `#categoryFilters`. Selecting a single category must filter the course list and show its tailored `#categoryGuide` (course rules plus sharing/question guidance); the `全部课程` state intentionally hides this guide. Keep the guide responsive and preserve its concise, two-column desktop layout.
- Administrative dialogs are `#adminLogin`, `#adminDialog`, and `#deleteConfirm`. The custom deletion confirmation must state the affected scope, allow cancellation by button, close icon, or backdrop, and disable its confirm button while the request is in progress.
