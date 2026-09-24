# 选课地图

一个将同学课程评价整理为可查询、可持续补充的应用。包含响应式网页端与微信小程序端，线上使用 Vercel Serverless API / Supabase Edge Function + PostgreSQL，本地可用零依赖 Node 服务器以 JSON 数据运行。

## 启动

在本目录运行：

```bash
npm start
```

随后在浏览器打开 [http://localhost:3000](http://localhost:3000)。无需安装第三方依赖。

## 已实现功能

- 按课程名、教师名与评价内容搜索；支持按推荐评分、评价数量、名称或收录时间排序。
- 新评价包含总体评价、教学质量、课程收获和推荐意愿四项 1～5 分评分；课程按分类进行贝叶斯加权排名。
- 查看每门课程的历史评价和提问/回答。
- 发布课程评价、提问及问题回答。
- 收录新的课程和任课教师。
- 本地运行时，所有信息持久化保存在本地 [`data/courses.json`](data/courses.json)。

## 生产架构（Vercel 网页端 + Supabase Edge Function 小程序端）

在线网页使用 Vercel Serverless API：[`api/[...path].js`](api/[...path].js)，网页前端仍使用 [`public/`](public/)；Vercel API 通过 Supabase PostgreSQL 读写生产数据。

微信小程序使用等价的 Supabase Edge Function：`https://hfimjntwnfvlhrvxctmd.supabase.co/functions/v1/api`，源码在 [`supabase/functions/api/index.ts`](supabase/functions/api/index.ts)。两套线上 API 的路由和 JSON 契约保持一致。

Edge Function 部署命令：

```bash
npx supabase functions deploy api --project-ref hfimjntwnfvlhrvxctmd --no-verify-jwt
```

需要环境变量 `SUPABASE_ACCESS_TOKEN`。Edge Function 运行时会自动注入 `SUPABASE_URL` 与 `SUPABASE_SERVICE_ROLE_KEY`，只需手动设置以下密钥（`npx supabase secrets set`）：

| 密钥 | 用途 |
| --- | --- |
| `ADMIN_ACCOUNT` | 管理员账号 |
| `ADMIN_PASSWORD` | 管理员密码 |
| `ADMIN_SESSION_SECRET` | 会话令牌签名密钥（至少 32 位随机字符串） |

数据库建表脚本见 [`supabase/schema.sql`](supabase/schema.sql)，数据表为 `courses`、`reviews`、`questions`、`answers` 和单行 `settings`。

评分采用固定、可解释的规则，不调用大模型：单条评价按总体评价 60%、教学质量 20%、课程收获 10%、推荐意愿 10% 换算为百分制；课程推荐分以所属分类的平均分为先验，先验权重为 8。至少有 5 条已公开且评分完整的评价后才显示正式分类名次。历史纯文字评价继续展示，但不参与量化评分。

已有数据库升级时，需再次在 SQL Editor 执行 [`supabase/schema.sql`](supabase/schema.sql) 中的 `alter table reviews add column if not exists ...` 语句，再部署 Edge Function。

网页端 Vercel 部署已重新开启。Vercel 使用 [`vercel.json`](vercel.json) 将 `/api/*` 请求转发到 [`api/[...path].js`](api/[...path].js)，并托管 [`public/`](public/) 静态页面。不要把 Supabase `service_role` 密钥放入网页或小程序前端代码。

## 微信小程序

`miniprogram/` 为微信小程序端，数据同样来自上述 Edge Function（见 [`miniprogram/utils/api.js`](miniprogram/utils/api.js) 的 `BASE_URL`）。用微信开发者工具导入 `miniprogram/` 目录即可预览。

## Vercel + Supabase 网页部署

线上网页使用 Vercel 承载网页与 API，使用 Supabase PostgreSQL 保存课程、评价、问答和审核设置。不要将 Supabase 的 `service_role` 密钥放入前端代码或提交到 GitHub。

### 1. 创建数据库表

1. 在 Supabase 新建一个 Project，等待状态变为可用。
2. 打开左侧 **SQL Editor** → **New query**。
3. 复制并执行 [`supabase/schema.sql`](supabase/schema.sql) 的完整内容。

### 2. 迁移现有 JSON 数据

在 Supabase 的 **Project Settings** → **API** 中获取 `Project URL` 和 **service_role** 密钥。它只用于本机迁移和 Vercel 服务端，不能公开。

PowerShell 示例：

```powershell
$env:SUPABASE_URL='https://你的项目ID.supabase.co'
$env:SUPABASE_SERVICE_ROLE_KEY='你的service_role密钥'
node scripts/migrate_to_supabase.js
```

成功后脚本会打印已迁移的课程、评价、问题和回答数量。请在 Supabase 的 Table Editor 中确认数据存在后再继续。脚本使用 upsert，可重复运行；它不会修改本地 [`data/courses.json`](data/courses.json)。

### 3. 上传并部署

1. 将整个项目推送到一个 GitHub 仓库（不要提交 `.env` 文件）。
2. 在 Vercel 点击 **Add New → Project**，导入该 GitHub 仓库并部署。无需填写 Build Command 或 Output Directory。
3. 在 Vercel 项目的 **Settings → Environment Variables**，为 **Production、Preview、Development** 添加下列变量：

   | 名称 | 值 |
   | --- | --- |
   | `SUPABASE_URL` | Supabase 的 Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase 的 service_role 密钥 |
   | `ADMIN_ACCOUNT` | 管理员账号，例如 `admin` |
   | `ADMIN_PASSWORD` | 自己设置的高强度密码 |
   | `ADMIN_SESSION_SECRET` | 至少 32 位随机字符串 |

   可用以下命令生成会话密钥：
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

4. 添加变量后，在 Vercel 的 **Deployments** 页面执行一次 **Redeploy**。
5. 打开 `https://你的项目.vercel.app/api/courses`；若返回课程 JSON，说明 API 和数据库已正常连接。再打开首页，依次测试课程浏览、提交评价、管理员登录和审核。

本地仍可使用 `npm start` 进行 JSON 数据模式开发；Vercel 不会运行 [`scripts/local-server.js`](scripts/local-server.js)，而是运行 [`api/[...path].js`](api/[...path].js)。因此网页端前端代码不需要区分本地和线上，均请求相对路径 `/api/...`，由运行环境选择对应后端。

## 数据导入

课程目录源数据（5 个 xlsx 工作簿）与本地敏感文件（`密码.txt`、`微信开发ID.txt`）统一存放在 [`原始资料/`](原始资料/) 目录。当前收录 401 门课程：260 门通识选修课、84 门体育课、30 门计算机公共课、27 门英语公共课，以及 1200+ 条评价。

全量初始化导入（**破坏性**，会替换整个 `data/courses.json`）：

```bash
python scripts/import_excel.py
```

注意：该命令会重新生成 `data/courses.json`，因此会覆盖网站上后续新增的课程、评价与问答。分类数据合并后请勿再运行。建议执行前先备份此文件。

分类增量导入（非破坏性合并，自动生成时间戳备份）：

```bash
python scripts/import_category_workbooks.py
```

它将 `计算机.xlsx` → `计算机公共课`、`体育课.xlsx` → `体育课`、`英语公共课.xlsx` → `英语公共课` 合并进现有数据库，按课程名 + 教师 + 分类去重。两个脚本都需要 Python `openpyxl`。

JSON 数据迁移到 Supabase 用 [`scripts/migrate_to_supabase.js`](scripts/migrate_to_supabase.js)（upsert，可重复运行）。

## 目录说明

| 路径 | 说明 |
| --- | --- |
| `scripts/local-server.js` | 零依赖 Node.js 本地服务器（静态页面 + JSON API），`npm start` 入口 |
| `api/[...path].js` | 在线网页 API（Vercel Serverless，使用 Supabase 数据库） |
| `supabase/functions/api/index.ts` | 微信小程序 API：Supabase Edge Function（Deno） |
| `supabase/schema.sql` | 生产数据库建表脚本 |
| `lib/supabase.js` | 服务端到 Supabase 的零依赖请求封装 |
| `miniprogram/` | 微信小程序端（`pages/` 页面，`utils/api.js` 网络层） |
| `public/` | 网页端前端（`index.html` + `app.js` + `style.css`） |
| `data/` | 本地 JSON 数据库及导入备份（非生产数据） |
| `scripts/import_excel.py` | Excel 全量初始化导入（破坏性） |
| `scripts/import_category_workbooks.py` | 分类工作簿增量合并导入 |
| `scripts/migrate_to_supabase.js` | JSON → Supabase 数据迁移脚本 |
| `原始资料/` | 课程目录源数据（`选课.xlsx` 全量及分类工作簿）与本地敏感文件 |
