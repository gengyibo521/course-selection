// 选课地图 API — Supabase Edge Functions 版本
import { addRatings, ratingInput } from './rating.ts';
// 由 Vercel Serverless `api/[...path].js` 原样移植，路由与 JSON 契约保持一致：
//   GET  /api/courses                       公开：仅返回已审核课程与评价
//   POST /api/courses                       新建课程（默认 pending）
//   POST /api/courses/:id/reviews           新建评价（默认 pending）
//   POST /api/courses/:id/questions         新建提问
//   POST /api/courses/:id/questions/:qid/answers  新建回答
//   POST /api/admin/login                   管理员登录，签发 HMAC token
//   GET  /api/admin/dashboard               管理端全部数据
//   PATCH /api/admin/settings               审核模式开关
//   PATCH/DELETE /api/admin/courses/:id(/reviews/:rid)  审核/删除
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
};

const CATEGORIES = ['通识选修课', '体育课', '计算机公共课', '英语公共课'];
const clean = (value, max = 2000) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const statusOf = item => ['pending', 'approved', 'hidden'].includes(item?.status) ? item.status : 'approved';
const iso = value => encodeURIComponent(`eq.${value}`);
const now = () => new Date().toISOString();
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const utf8 = text => new TextEncoder().encode(text);

async function hmacBase64Url(secret, message) {
  const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, utf8(message)));
}

async function verifyAdmin(authorization, secret) {
  const token = (authorization || '').replace(/^Bearer\s+/i, '');
  const [payload, signature] = token.split('.');
  if (!secret || !payload || !signature) return false;
  const expected = await hmacBase64Url(secret, payload);
  if (signature !== expected) return false;
  try {
    const data = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return data.role === 'admin' && data.exp > Date.now();
  } catch { return false; }
}

function makeDb(baseUrl, serviceKey) {
  async function request(path, options = {}) {
    const body = options.body === undefined ? undefined : JSON.stringify(options.body);
    const response = await fetch(`${baseUrl}/rest/v1/${path}`, {
      method: options.method || 'GET',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json', Prefer: options.prefer || 'return=representation' } : {}),
        ...(options.headers || {})
      },
      body
    });
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
    if (!response.ok) throw new Error(data?.message || data?.hint || `数据库请求失败（${response.status}）`);
    return data;
  }
  const list = (table, query = '') => request(`${table}?${query}`);
  async function listAll(table, query = '') {
    const rows = [];
    const pageSize = 1000;
    for (let start = 0; ; start += pageSize) {
      const page = await request(`${table}?${query}`, { headers: { Range: `${start}-${start + pageSize - 1}` } });
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
  }
  const insert = (table, value) => request(table, { method: 'POST', body: value });
  const update = (table, query, value) => request(`${table}?${query}`, { method: 'PATCH', body: value });
  const remove = (table, query) => request(`${table}?${query}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
  return { request, list, listAll, insert, update, remove };
}

async function allCourses(db, includeHidden = false) {
  const [courseRows, reviewRows, questionRows, answerRows] = await Promise.all([
    db.listAll('courses', 'select=*&order=created_at.desc'),
    db.listAll('reviews', 'select=*&order=created_at.desc'),
    db.listAll('questions', 'select=*&order=created_at.desc'),
    db.listAll('answers', 'select=*&order=created_at.desc')
  ]);
  const courses = courseRows.map(row => ({
    id: row.id, name: row.name, teacher: row.teacher, category: row.category, status: row.status,
    createdAt: row.created_at, moderatedAt: row.moderated_at, imported: row.imported, initialScore: row.initial_score,
    reviews: [], questions: []
  }));
  const courseMap = new Map(courses.map(course => [course.id, course]));
  const questionMap = new Map();
  for (const question of questionRows) {
    const course = courseMap.get(question.course_id); if (!course) continue;
    const value = { id: question.id, content: question.content, createdAt: question.created_at, answers: [] };
    questionMap.set(`${question.course_id}:${question.id}`, value); course.questions.push(value);
  }
  for (const answer of answerRows) {
    const question = questionMap.get(`${answer.course_id}:${answer.question_id}`); if (question) question.answers.push({ id: answer.id, content: answer.content, createdAt: answer.created_at });
  }
  for (const review of reviewRows) {
    const course = courseMap.get(review.course_id); if (course) course.reviews.push({ id: review.id, content: review.content, source: review.source, status: review.status, createdAt: review.created_at, moderatedAt: review.moderated_at, helpful: review.helpful || 0, overallRating: review.overall_rating, teachingRating: review.teaching_rating, valueRating: review.value_rating, recommendation: review.recommendation });
  }
  if (includeHidden) return courses;
  return courses.filter(course => statusOf(course) === 'approved').map(course => ({ ...course, reviews: course.reviews.filter(review => statusOf(review) === 'approved') }));
}

async function publicCoursePage(db, query) {
  const page = Math.max(1, Number.parseInt(query.get('page'), 10) || 1);
  const pageSize = Math.min(500, Math.max(6, Number.parseInt(query.get('pageSize'), 10) || 12));
  const category = CATEGORIES.includes(query.get('category')) ? query.get('category') : 'all';
  const search = clean(query.get('search'), 100).toLowerCase();
  const sort = ['rating', 'reviews', 'name', 'new'].includes(query.get('sort')) ? query.get('sort') : 'rating';
  const approved = addRatings(await allCourses(db));
  const categoryCounts = Object.fromEntries(CATEGORIES.map(name => [name, approved.filter(course => (course.category || '通识选修课') === name).length]));
  let filtered = approved.filter(course => category === 'all' || (course.category || '通识选修课') === category);
  if (search) filtered = filtered.filter(course => `${course.name} ${course.teacher} ${course.category || '通识选修课'} ${course.reviews.map(review => review.content).join(' ')}`.toLowerCase().includes(search));
  if (sort === 'rating') filtered.sort((a, b) => (b.rating.score ?? -1) - (a.rating.score ?? -1) || b.rating.count - a.rating.count);
  if (sort === 'reviews') filtered.sort((a, b) => b.reviews.length - a.reviews.length);
  if (sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  if (sort === 'new') filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const total = filtered.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
  return { courses: filtered.slice((safePage - 1) * pageSize, safePage * pageSize), pagination: { page: safePage, pageSize, total, totalPages }, stats: { totalCourses: approved.length, totalReviews: approved.reduce((count, course) => count + course.reviews.length, 0), categoryCounts } };
}

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  const baseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!baseUrl || !serviceKey) return json(503, { error: '网站正在初始化数据库，请稍后重试' });
  const db = makeDb(baseUrl, serviceKey);
  try {
    const url = new URL(req.url);
    const pathname = url.pathname.replace(/^\/functions\/v1\/api\/?/, '').replace(/^\/api\/?/, '');
    const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
    // wx.request 不支持 PATCH，管理端更新统一使用 PUT（同时保留 PATCH 兼容网页版）
    const input = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await req.json().catch(() => { throw new Error('请求内容格式不正确'); }) : {};

    if (parts.join('/') === 'courses' && req.method === 'GET') return json(200, await publicCoursePage(db, new URL(req.url).searchParams));
    if (parts[0] === 'courses' && parts.length === 2 && req.method === 'GET') {
      const courses = addRatings(await allCourses(db));
      const course = courses.find(item => item.id === parts[1]);
      return course ? json(200, course) : json(404, { error: '课程不存在或暂不可见' });
    }
    if (parts.join('/') === 'admin/login' && req.method === 'POST') {
      const account = Deno.env.get('ADMIN_ACCOUNT') || 'admin';
      const password = Deno.env.get('ADMIN_PASSWORD');
      if (!password) return json(503, { error: '管理员账户尚未配置' });
      if (clean(input.account, 50) !== account || input.password !== password) return json(401, { error: '账号或密码错误' });
      const secret = Deno.env.get('ADMIN_SESSION_SECRET');
      if (!secret) return json(503, { error: '未配置管理员会话密钥' });
      const payload = b64url(utf8(JSON.stringify({ role: 'admin', exp: Date.now() + 8 * 60 * 60 * 1000 })));
      const token = `${payload}.${await hmacBase64Url(secret, payload)}`;
      return json(200, { token, user: '管理员' });
    }
    if (parts.join('/') === 'admin/logout' && req.method === 'POST') return json(200, { ok: true });
    if (parts.join('/') === 'admin/dashboard' && req.method === 'GET') {
      if (!await verifyAdmin(req.headers.get('authorization'), Deno.env.get('ADMIN_SESSION_SECRET'))) return json(401, { error: '请先以管理员身份登录' });
      const courses = await allCourses(db, true);
      const settings = await db.list('settings', 'select=review_required&id=eq.singleton');
      const required = settings[0]?.review_required !== false;
      return json(200, { courses, settings: { reviewRequired: required }, summary: {
        pendingCourses: courses.filter(course => statusOf(course) === 'pending').length,
        pendingReviews: courses.reduce((count, course) => count + course.reviews.filter(review => statusOf(review) === 'pending').length, 0)
      }});
    }
    if (parts.join('/') === 'admin/settings' && ['PATCH', 'PUT'].includes(req.method)) {
      if (!await verifyAdmin(req.headers.get('authorization'), Deno.env.get('ADMIN_SESSION_SECRET'))) return json(401, { error: '请先以管理员身份登录' });
      if (typeof input.reviewRequired !== 'boolean') return json(400, { error: '无效的审核模式设置' });
      await db.update('settings', 'id=eq.singleton', { review_required: input.reviewRequired });
      return json(200, { reviewRequired: input.reviewRequired });
    }
    if (parts[0] === 'admin' && parts[1] === 'courses' && ['PATCH', 'PUT', 'DELETE'].includes(req.method)) {
      if (!await verifyAdmin(req.headers.get('authorization'), Deno.env.get('ADMIN_SESSION_SECRET'))) return json(401, { error: '请先以管理员身份登录' });
      const courseId = parts[2], reviewId = parts[3] === 'reviews' ? parts[4] : null;
      const table = reviewId ? 'reviews' : 'courses', query = reviewId ? `course_id=${iso(courseId)}&id=${iso(reviewId)}` : `id=${iso(courseId)}`;
      if (req.method === 'DELETE') {
        console.info('Deleting moderation content', { table, courseId, reviewId: reviewId || null });
        const deleted = await db.remove(table, query);
        if (!deleted?.length) return json(404, { error: reviewId ? '评价不存在' : '课程不存在' });
        return json(200, { ok: true });
      }
      if (!['pending', 'approved', 'hidden'].includes(input.status)) return json(400, { error: '无效的审核状态' });
      const updated = await db.update(table, query, { status: input.status, moderated_at: now() });
      if (!updated?.length) return json(404, { error: reviewId ? '评价不存在' : '课程不存在' });
      return json(200, updated[0]);
    }
    if (parts.join('/') === 'courses' && req.method === 'POST') {
      const name = clean(input.name, 100), teacher = clean(input.teacher, 60) || '暂未收录', category = clean(input.category, 30) || '通识选修课';
      if (!name) return json(400, { error: '请填写课程名称' });
      if (!CATEGORIES.includes(category)) return json(400, { error: '请选择有效的课程分类' });
      const settings = await db.list('settings', 'select=review_required&id=eq.singleton');
      const required = settings[0]?.review_required !== false;
      const course = { id: crypto.randomUUID(), name, teacher, category, status: required ? 'pending' : 'approved', created_at: now(), imported: false };
      await db.insert('courses', course); return json(201, { ...course, createdAt: course.created_at, reviews: [], questions: [] });
    }
    if (parts[0] === 'courses' && parts[2] === 'reviews' && req.method === 'POST') {
      const content = clean(input.content), rating = ratingInput(input); if (!content) return json(400, { error: '请写下评价内容' });
      if (!rating) return json(400, { error: '请完成全部评分项' });
      const rows = await db.list('courses', `select=id,status&id=${iso(parts[1])}`); if (!rows[0] || statusOf(rows[0]) !== 'approved') return json(404, { error: '课程不存在或暂不可评价' });
      const settings = await db.list('settings', 'select=review_required&id=eq.singleton');
      const required = settings[0]?.review_required !== false;
      const review = { course_id: parts[1], id: crypto.randomUUID(), content, overall_rating: rating.overallRating, teaching_rating: rating.teachingRating, value_rating: rating.valueRating, recommendation: rating.recommendation, source: '同学新评价', status: required ? 'pending' : 'approved', created_at: now(), helpful: 0 };
      await db.insert('reviews', review); return json(201, { id: review.id, content: review.content, source: review.source, status: review.status, createdAt: review.created_at, helpful: 0, ...rating });
    }
    if (parts[0] === 'courses' && parts[2] === 'questions' && parts.length === 3 && req.method === 'POST') {
      const content = clean(input.content, 500); if (!content) return json(400, { error: '请写下问题' });
      const rows = await db.list('courses', `select=id&id=${iso(parts[1])}`); if (!rows[0]) return json(404, { error: '课程不存在' });
      const question = { course_id: parts[1], id: crypto.randomUUID(), content, created_at: now() }; await db.insert('questions', question); return json(201, { ...question, createdAt: question.created_at, answers: [] });
    }
    if (parts[0] === 'courses' && parts[2] === 'questions' && parts[4] === 'answers' && req.method === 'POST') {
      const content = clean(input.content, 1000); if (!content) return json(400, { error: '请写下回答' });
      const question = await db.list('questions', `select=id&course_id=${iso(parts[1])}&id=${iso(parts[3])}`); if (!question[0]) return json(404, { error: '问题不存在' });
      const answer = { course_id: parts[1], question_id: parts[3], id: crypto.randomUUID(), content, created_at: now() }; await db.insert('answers', answer); return json(201, { ...answer, createdAt: answer.created_at });
    }
    return json(404, { error: '接口不存在' });
  } catch (error) {
    console.error('API request failed', { method: req.method, url: req.url, message: error?.message, stack: error?.stack });
    return json(500, { error: error?.message || '服务器错误' });
  }
});
