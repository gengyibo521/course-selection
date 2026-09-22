# Repository guidance

## Run and verify

- Start the zero-dependency Node server with `npm start` (or `npm run dev`); it serves the UI and API at `http://localhost:3000`. Set `PORT` to use a different port.
- There is no test, lint, build, or package-install workflow. After JavaScript edits, use `node --check server.js` and `node --check public/app.js`; smoke-check the running API with `GET /api/courses`.

## Structure and data safety

- `server.js` is both the static-file server (`public/`) and the complete API. Keep front-end calls in `public/app.js` aligned with its routes and JSON payload limits.
- `data/courses.json` is the live local database. POST requests synchronously rewrite this file, so do not reformat, replace, or discard it when making UI/server changes.
- Content has three moderation states: `pending`, `approved`, and `hidden`. Existing records without a `status` are treated as `approved` for backward compatibility. Public `GET /api/courses` must return only approved courses and approved reviews; the administrator dashboard intentionally returns all records.
- New courses and reviews are created with `status: 'pending'`. Do not change this workflow without also updating the dashboard counts, public filtering, and the corresponding user-facing messages.
- Administrator API routes are under `/api/admin`. Login credentials are currently `admin` / `admin123`; successful logins create an in-memory bearer-token session, so all sessions end when the server restarts. Keep protected routes behind `requireAdmin` and keep the client `Authorization: Bearer <token>` behavior aligned.
- The administrator dashboard can approve, hide, or permanently delete courses and reviews. Deleting a course also deletes its contained reviews, questions, and answers. This is irreversible, so retain the custom `#deleteConfirm` dialog instead of using the browser `confirm()` prompt.
- `scripts/import_excel.py` is a destructive initialization import: it selects the first `*.xlsx` in the current working directory, reads `Sheet1`, and replaces all of `data/courses.json`. Back up the JSON before running it; it removes runtime-added courses, reviews, questions, and answers.
- Use `scripts/import_category_workbooks.py` for subsequent category imports. It non-destructively merges `计算机.xlsx` → `计算机公共课`, `体育课.xlsx` → `体育课`, and `英语公共课.xlsx` → `英语公共课` into the existing database, generates a timestamped `data/courses.before-category-import-*.json` backup first, and merges duplicate workbook rows by course name, teacher, and category.
- The valid course categories are `通识选修课`, `体育课`, `计算机公共课`, and `英语公共课`. All courses must carry one of these category values; older records without one are displayed as `通识选修课` for compatibility. New-course API input is validated against this same list in `server.js`.
- Current imported catalogue totals: 401 courses — 260 通识选修课, 84 体育课, 30 计算机公共课, and 27 英语公共课. Do not use the destructive initialization importer after category data has been merged.
- The import script requires Python `openpyxl`; the application itself has no npm dependencies.

## UI behavior

- Course details use the native `#detailDialog`. The dialog content is the sole scroll container and `body.dialog-open` locks the page background; preserve this pairing when changing modal behavior to avoid dual scrollbars.
- Category controls live above the catalogue in `#categoryFilters`. Selecting a single category must filter the course list and show its tailored `#categoryGuide` (course rules plus sharing/question guidance); the `全部课程` state intentionally hides this guide. Keep the guide responsive and preserve its concise, two-column desktop layout.
- Administrative dialogs are `#adminLogin`, `#adminDialog`, and `#deleteConfirm`. The custom deletion confirmation must state the affected scope, allow cancellation by button, close icon, or backdrop, and disable its confirm button while the request is in progress.
