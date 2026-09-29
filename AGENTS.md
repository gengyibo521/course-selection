# Repository guidance

## Development scope

- During the current development phase, focus on the web application and its supporting APIs. Do not modify, extend, or otherwise develop the `miniprogram/` directory unless the user explicitly asks for it. When miniprogram synchronization is needed later, wait for the user's instruction before updating that directory.

## Run and deploy

- `npm start` (or `npm run dev`) runs the dependency-free Node server at `http://localhost:3000` (`PORT` overrides the port); it serves `public/` and a JSON-backed `/api`. There is no npm install, build, lint, or test script. For JS changes, run `node --check` on affected files and smoke-check `GET http://localhost:3000/api/courses`.
- The online web API is the Vercel Serverless Function `api/[...path].js`, backed by Supabase PostgreSQL. The WeChat miniprogram uses the equivalent Deno Edge Function `supabase/functions/api/index.ts` at `https://hfimjntwnfvlhrvxctmd.supabase.co/functions/v1/api` (`GET .../courses`). Deploy the Edge Function with `npx supabase functions deploy api --project-ref hfimjntwnfvlhrvxctmd --no-verify-jwt` and `SUPABASE_ACCESS_TOKEN`. Keep the Vercel API and Edge Function routes/contracts aligned when editing either API.
- `public/app.js` calls local `/api/...`; `miniprogram/utils/api.js` calls the Edge Function directly. The miniprogram uses `PUT` for admin updates because `wx.request` does not support `PATCH`; the Edge Function accepts both. Preview `miniprogram/` with WeChat Developer Tools.

## Data and auth

- `data/courses.json` is local development/import data, not production. Local writes synchronously replace it; do not overwrite or reformat it during unrelated changes. Production uses `courses`, `reviews`, `questions`, `answers`, and singleton `settings` in `supabase/schema.sql`. After intentional catalogue updates, `node scripts/migrate_to_supabase.js` upserts JSON to Supabase (requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`); it does not delete missing rows. Keep paginated `listAll` reads in the production API so results are not capped at one Supabase page.
- `scripts/import_excel.py` takes the first `原始资料/*.xlsx`/`Sheet1` and **replaces** the entire JSON database, including added reviews and Q&A; do not use it for later category imports. `python scripts/import_category_workbooks.py` merges the three category workbooks into existing JSON and first creates `data/courses.before-category-import-*.json`. Both importers require Python `openpyxl`.
- Valid categories: `通识选修课`, `体育课`, `计算机公共课`, `英语公共课`; older records without category display as `通识选修课`. Keep local API, Edge Function, web UI, and miniprogram category lists in sync.
- Missing moderation `status` means `approved` for legacy data. Public catalogue returns only approved courses/reviews; admin dashboard includes all. `settings.reviewRequired` defaults to true: new courses/reviews are `pending` when enabled, `approved` when disabled. Keep API filtering, dashboard counts, and user-facing messages aligned with that switch.
- Production admin credentials (`ADMIN_ACCOUNT`, `ADMIN_PASSWORD`) and eight-hour HMAC bearer sessions (`ADMIN_SESSION_SECRET`) are Edge Function secrets. Its runtime supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; never expose service-role credentials in web or miniprogram code. Admin routes require `Authorization: Bearer <token>`; local server instead uses its own development-only in-memory sessions. Local sensitive files are ignored by Git.

## UI invariants

- `#detailDialog` uses its content as the only scroll container while `body.dialog-open` locks page scrolling. `#categoryGuide` appears for one selected `#categoryFilters` category, and stays hidden for `全部课程`.
- Deleting a course also removes its reviews, questions, and answers (database cascade in production). Preserve `#deleteConfirm` with affected-scope wording, cancel/close/backdrop handling, and disabled confirmation while deletion runs.
