# 选课地图

一个将同学课程评价整理为可查询、可持续补充的网站。项目既可在本地使用 JSON 数据运行，也可部署为 Vercel + Supabase 的完整交互网站。

## 启动

在本目录运行：

```bash
npm start
```

随后在浏览器打开 [http://localhost:3000](http://localhost:3000)。无需安装第三方依赖。

## 已实现功能

- 按课程名、教师名与评价内容搜索；支持按评价数量、名称或收录时间排序。
- 查看每门课程的历史评价和提问/回答。
- 发布课程评价、提问及问题回答。
- 收录新的课程和任课教师。
- 本地运行时，所有信息持久化保存在本地 [`data/courses.json`](data/courses.json)。

## Vercel + Supabase 部署

线上版使用 Vercel 承载网页与 API，使用 Supabase PostgreSQL 保存课程、评价、问答和审核设置。不要将 Supabase 的 `service_role` 密钥放入前端代码或提交到 GitHub。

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

本地仍可使用 `npm start` 进行 JSON 数据模式开发；Vercel 不会运行 [`scripts/local-server.js`](scripts/local-server.js)，而是运行 [`api/[...path].js`](api/[...path].js)。

## 数据导入

当前已从 [`选课.xlsx`](选课.xlsx) 导入 260 门课程与 575 条评价。若 Excel 更新并需要**重新全量导入**，运行：

```bash
python scripts/import_excel.py
```

注意：该命令会重新生成 `data/courses.json`，因此会覆盖网站上后续新增的课程、评价与问答。建议执行前先备份此文件。

## 目录说明

- `scripts/local-server.js`：零依赖 Node.js 服务及本地 API
- `api/[...path].js`：部署到 Vercel 的无状态 API
- `lib/supabase.js`：Vercel 服务端到 Supabase 的零依赖请求封装
- `public/`：响应式前端页面
- `data/`：本地 JSON 数据库
- `supabase/schema.sql`：线上数据库建表脚本
- `scripts/migrate_to_supabase.js`：JSON 数据迁移脚本
- `scripts/import_excel.py`：Excel 初始化导入脚本
