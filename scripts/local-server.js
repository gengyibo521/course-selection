const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { addRatings, ratingInput } = require('../lib/rating');

const root = path.join(__dirname, '..');
const dataFile = path.join(root, 'data', 'courses.json');
const publicDir = path.join(root, 'public');
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
const sessions = new Set();
const ADMIN_ACCOUNT = 'admin';
const ADMIN_PASSWORD = 'admin123';
const COURSE_CATEGORIES = ['通识选修课', '体育课', '计算机公共课', '英语公共课'];
function readData() { return JSON.parse(fs.readFileSync(dataFile, 'utf8')); }
function writeData(data) { fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), 'utf8'); }
function json(res, code, value) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); }
function body(req) { return new Promise((resolve, reject) => { let raw=''; req.on('data', c => raw += c); req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('请求内容格式不正确')); } }); }); }
function clean(value, max=2000) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function statusOf(item) { return ['pending', 'approved', 'hidden'].includes(item.status) ? item.status : 'approved'; }
function reviewRequired(db) { return db.settings?.reviewRequired !== false; }
function requireAdmin(req, res) { const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, ''); if (!sessions.has(token)) { json(res, 401, { error: '请先以管理员身份登录' }); return false; } return true; }
function publicCourses(db, params = {}) {
  const page = Math.max(1, Number.parseInt(params.page, 10) || 1);
  const pageSize = Math.min(500, Math.max(6, Number.parseInt(params.pageSize, 10) || 12));
  const category = COURSE_CATEGORIES.includes(params.category) ? params.category : 'all';
  const query = clean(params.search, 100).toLowerCase();
  const sort = ['rating', 'reviews', 'name', 'new'].includes(params.sort) ? params.sort : 'rating';
  const approved = addRatings(db.courses.filter(c => statusOf(c) === 'approved').map(c => ({ ...c, reviews: (c.reviews || []).filter(r => statusOf(r) === 'approved') })));
  const categoryCounts = Object.fromEntries(COURSE_CATEGORIES.map(name => [name, approved.filter(c => (c.category || '通识选修课') === name).length]));
  let filtered = approved.filter(c => (category === 'all' || (c.category || '通识选修课') === category));
  if (query) filtered = filtered.filter(c => `${c.name} ${c.teacher} ${c.category || '通识选修课'} ${c.reviews.map(r => r.content).join(' ')}`.toLowerCase().includes(query));
  if (sort === 'rating') filtered.sort((a, b) => (b.rating.score ?? -1) - (a.rating.score ?? -1) || b.rating.count - a.rating.count);
  if (sort === 'reviews') filtered.sort((a, b) => b.reviews.length - a.reviews.length);
  if (sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  if (sort === 'new') filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const total = filtered.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
  return { courses: filtered.slice((safePage - 1) * pageSize, safePage * pageSize), pagination: { page: safePage, pageSize, total, totalPages }, stats: { totalCourses: approved.length, totalReviews: approved.reduce((n, c) => n + c.reviews.length, 0), categoryCounts } };
}
function dashboard(db) { return { courses: db.courses, settings: { reviewRequired: reviewRequired(db) }, summary: { pendingCourses: db.courses.filter(c => statusOf(c) === 'pending').length, pendingReviews: db.courses.reduce((n, c) => n + (c.reviews || []).filter(r => statusOf(r) === 'pending').length, 0) } }; }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/courses' && req.method === 'GET') return json(res, 200, publicCourses(readData(), Object.fromEntries(url.searchParams)));
    const courseDetail = url.pathname.match(/^\/api\/courses\/([^/]+)$/);
    if (courseDetail && req.method === 'GET') {
      // A direct lookup must work even when the course is not on the first catalogue page.
      const db = readData();
      const approved = addRatings(db.courses.filter(c => statusOf(c) === 'approved').map(c => ({ ...c, reviews: (c.reviews || []).filter(r => statusOf(r) === 'approved') })));
      const found = approved.find(c => c.id === decodeURIComponent(courseDetail[1]));
      return found ? json(res, 200, found) : json(res, 404, { error: '课程不存在或暂不可见' });
    }
    if (url.pathname === '/api/admin/login' && req.method === 'POST') {
      const input = await body(req);
      if (clean(input.account, 50) !== ADMIN_ACCOUNT || input.password !== ADMIN_PASSWORD) return json(res, 401, { error: '账号或密码错误' });
      const token = randomUUID(); sessions.add(token); return json(res, 200, { token, user: '管理员' });
    }
    if (url.pathname === '/api/admin/logout' && req.method === 'POST') { const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, ''); sessions.delete(token); return json(res, 200, { ok: true }); }
    if (url.pathname === '/api/admin/dashboard' && req.method === 'GET') { if (!requireAdmin(req, res)) return; return json(res, 200, dashboard(readData())); }
    if (url.pathname === '/api/admin/settings' && ['PATCH', 'PUT'].includes(req.method)) {
      if (!requireAdmin(req, res)) return;
      const input = await body(req); if (typeof input.reviewRequired !== 'boolean') return json(res, 400, { error: '无效的审核模式设置' });
      const db = readData(); db.settings = { ...(db.settings || {}), reviewRequired: input.reviewRequired }; writeData(db);
      return json(res, 200, { reviewRequired: db.settings.reviewRequired });
    }
    const adminCourse = url.pathname.match(/^\/api\/admin\/courses\/([^/]+)$/);
    const adminReview = url.pathname.match(/^\/api\/admin\/courses\/([^/]+)\/reviews\/([^/]+)$/);
    if ((adminCourse || adminReview) && ['PATCH', 'PUT', 'DELETE'].includes(req.method)) {
      if (!requireAdmin(req, res)) return;
      const db = readData(), course = db.courses.find(c => c.id === (adminCourse || adminReview)[1]);
      if (!course) return json(res, 404, { error: '课程不存在' });
      const item = adminReview ? (course.reviews || []).find(r => r.id === adminReview[2]) : course;
      if (!item) return json(res, 404, { error: '评价不存在' });
      if (req.method === 'DELETE') {
        if (adminReview) course.reviews = course.reviews.filter(r => r.id !== item.id); else db.courses = db.courses.filter(c => c.id !== item.id);
        writeData(db); return json(res, 200, { ok: true });
      }
      const input = await body(req);
      if (!['pending', 'approved', 'hidden'].includes(input.status)) return json(res, 400, { error: '无效的审核状态' });
      item.status = input.status; item.moderatedAt = new Date().toISOString(); writeData(db); return json(res, 200, item);
    }
    if (url.pathname === '/api/courses' && req.method === 'POST') {
      const input = await body(req), name = clean(input.name, 100), teacher = clean(input.teacher, 60) || '暂未收录', category = clean(input.category, 30) || '通识选修课';
      if (!name) return json(res, 400, { error: '请填写课程名称' });
      if (!COURSE_CATEGORIES.includes(category)) return json(res, 400, { error: '请选择有效的课程分类' });
      const db = readData(); const course = { id: randomUUID(), name, teacher, category, reviews: [], questions: [], status: reviewRequired(db) ? 'pending' : 'approved', createdAt: new Date().toISOString() };
      db.courses.unshift(course); writeData(db); return json(res, 201, course);
    }
    const reviewMatch = url.pathname.match(/^\/api\/courses\/([^/]+)\/reviews$/);
    const questionMatch = url.pathname.match(/^\/api\/courses\/([^/]+)\/questions$/);
    const answerMatch = url.pathname.match(/^\/api\/courses\/([^/]+)\/questions\/([^/]+)\/answers$/);
    if (reviewMatch && req.method === 'POST') {
      const input = await body(req), content = clean(input.content), rating = ratingInput(input); if (!content) return json(res,400,{error:'请写下评价内容'});
      if (!rating) return json(res,400,{error:'请完成全部评分项'});
      const db=readData(), c=db.courses.find(x=>x.id===reviewMatch[1] && statusOf(x)==='approved'); if (!c) return json(res,404,{error:'课程不存在或暂不可评价'});
      const item={id:randomUUID(),content,...rating,source:'同学新评价',status:reviewRequired(db)?'pending':'approved',createdAt:new Date().toISOString(),helpful:0}; c.reviews.unshift(item); writeData(db); return json(res,201,item);
    }
    if (questionMatch && req.method === 'POST') {
      const input=await body(req), content=clean(input.content,500); if(!content)return json(res,400,{error:'请写下问题'});
      const db=readData(),c=db.courses.find(x=>x.id===questionMatch[1]);if(!c)return json(res,404,{error:'课程不存在'});
      const item={id:randomUUID(),content,answers:[],createdAt:new Date().toISOString()};c.questions.unshift(item);writeData(db);return json(res,201,item);
    }
    if (answerMatch && req.method === 'POST') {
      const input=await body(req),content=clean(input.content,1000);if(!content)return json(res,400,{error:'请写下回答'});
      const db=readData(),c=db.courses.find(x=>x.id===answerMatch[1]),q=c?.questions.find(x=>x.id===answerMatch[2]);if(!q)return json(res,404,{error:'问题不存在'});
      const item={id:randomUUID(),content,createdAt:new Date().toISOString()};q.answers.unshift(item);writeData(db);return json(res,201,item);
    }
    const safePath = path.normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^([.][.][/\\])+/, '');
    const file=path.join(publicDir,safePath); if(!file.startsWith(publicDir)||!fs.existsSync(file)||fs.statSync(file).isDirectory()) return json(res,404,{error:'页面不存在'});
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}); fs.createReadStream(file).pipe(res);
  } catch (err) { json(res, 500, { error: err.message || '服务器错误' }); }
});
const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`课程选课地图：http://localhost:${port}`));
