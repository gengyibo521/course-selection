const crypto = require('crypto');
const db = require('../lib/supabase');
const { addRatings, ratingInput } = require('../lib/rating');

const CATEGORIES = ['通识选修课', '体育课', '计算机公共课', '英语公共课'];
const clean = (value, max = 2000) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const statusOf = item => ['pending', 'approved', 'hidden'].includes(item?.status) ? item.status : 'approved';
const iso = value => encodeURIComponent(`eq.${value}`);
const now = () => new Date().toISOString();

function send(res, status, data) {
  res.status(status).json(data);
}

function readBody(req) {
  if (typeof req.body === 'object' && req.body !== null) return req.body;
  if (!req.body) return {};
  try { return JSON.parse(req.body); } catch { throw new Error('请求内容格式不正确'); }
}

function tokenForAdmin() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) throw new Error('未配置管理员会话密钥');
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp: Date.now() + 8 * 60 * 60 * 1000 })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function requireAdmin(req) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const [payload, signature] = token.split('.');
  if (!secret || !payload || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false;
  try { const data = JSON.parse(Buffer.from(payload, 'base64url').toString()); return data.role === 'admin' && data.exp > Date.now(); } catch { return false; }
}

async function allCourses(includeHidden = false) {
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

async function publicCoursePage(query) {
  const page = Math.max(1, Number.parseInt(query.get('page'), 10) || 1);
  const pageSize = Math.min(500, Math.max(6, Number.parseInt(query.get('pageSize'), 10) || 12));
  const category = CATEGORIES.includes(query.get('category')) ? query.get('category') : 'all';
  const search = clean(query.get('search'), 100).toLowerCase();
  const sort = ['rating', 'reviews', 'name', 'new'].includes(query.get('sort')) ? query.get('sort') : 'rating';
  const approved = addRatings(await allCourses());
  const categoryCounts = Object.fromEntries(CATEGORIES.map(name => [name, approved.filter(course => (course.category || '通识选修课') === name).length]));
  let filtered = approved.filter(course => category === 'all' || (course.category || '通识选修课') === category);
  if (search) filtered = filtered.filter(course => `${course.name} ${course.teacher} ${course.category || '通识选修课'} ${course.reviews.map(review => review.content).join(' ')}`.toLowerCase().includes(search));
  if (sort === 'rating') filtered.sort((a, b) => (b.rating.score ?? -1) - (a.rating.score ?? -1) || b.rating.count - a.rating.count);
  if (sort === 'reviews') filtered.sort((a, b) => b.reviews.length - a.reviews.length);
  if (sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  if (sort === 'new') filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const total = filtered.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
  return { courses: filtered.slice((safePage - 1) * pageSize, safePage * pageSize), pagination: { page: safePage, pageSize, total, totalPages }, stats: { totalCourses: approved.length, totalReviews: approved.reduce((count, course) => count + course.reviews.length, 0), categoryCounts } };
}

async function reviewRequired() {
  const settings = await db.list('settings', 'select=review_required&id=eq.singleton');
  return settings[0]?.review_required !== false;
}

async function dashboard() {
  const courses = await allCourses(true);
  const required = await reviewRequired();
  return { courses, settings: { reviewRequired: required }, summary: {
    pendingCourses: courses.filter(course => statusOf(course) === 'pending').length,
    pendingReviews: courses.reduce((count, course) => count + course.reviews.filter(review => statusOf(review) === 'pending').length, 0)
  }};
}

module.exports = async (req, res) => {
  try {
    if (!db.configured()) return send(res, 503, { error: '网站正在初始化数据库，请稍后重试' });
    const pathname = new URL(req.url, 'http://localhost').pathname.replace(/^\/api\/?/, '');
    const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const input = ['POST', 'PATCH', 'PUT'].includes(req.method) ? readBody(req) : {};

    if (parts.join('/') === 'courses' && req.method === 'GET') return send(res, 200, await publicCoursePage(new URL(req.url, 'http://localhost').searchParams));
    if (parts[0] === 'courses' && parts.length === 2 && req.method === 'GET') {
      const courses = addRatings(await allCourses());
      const course = courses.find(item => item.id === parts[1]);
      return course ? send(res, 200, course) : send(res, 404, { error: '课程不存在或暂不可见' });
    }
    if (parts.join('/') === 'admin/login' && req.method === 'POST') {
      const account = process.env.ADMIN_ACCOUNT || 'admin', password = process.env.ADMIN_PASSWORD;
      if (!password) return send(res, 503, { error: '管理员账户尚未配置' });
      if (clean(input.account, 50) !== account || input.password !== password) return send(res, 401, { error: '账号或密码错误' });
      return send(res, 200, { token: tokenForAdmin(), user: '管理员' });
    }
    if (parts.join('/') === 'admin/logout' && req.method === 'POST') return send(res, 200, { ok: true });
    if (parts.join('/') === 'admin/dashboard' && req.method === 'GET') {
      if (!requireAdmin(req)) return send(res, 401, { error: '请先以管理员身份登录' });
      return send(res, 200, await dashboard());
    }
    if (parts.join('/') === 'admin/settings' && ['PATCH', 'PUT'].includes(req.method)) {
      if (!requireAdmin(req)) return send(res, 401, { error: '请先以管理员身份登录' });
      if (typeof input.reviewRequired !== 'boolean') return send(res, 400, { error: '无效的审核模式设置' });
      await db.update('settings', 'id=eq.singleton', { review_required: input.reviewRequired });
      return send(res, 200, { reviewRequired: input.reviewRequired });
    }
    if (parts[0] === 'admin' && parts[1] === 'courses' && ['PATCH', 'PUT', 'DELETE'].includes(req.method)) {
      if (!requireAdmin(req)) return send(res, 401, { error: '请先以管理员身份登录' });
      const courseId = parts[2], reviewId = parts[3] === 'reviews' ? parts[4] : null;
      const table = reviewId ? 'reviews' : 'courses', query = reviewId ? `course_id=${iso(courseId)}&id=${iso(reviewId)}` : `id=${iso(courseId)}`;
      if (req.method === 'DELETE') {
        console.info('Deleting moderation content', { table, courseId, reviewId: reviewId || null });
        const deleted = await db.remove(table, query);
        if (!deleted?.length) return send(res, 404, { error: reviewId ? '评价不存在' : '课程不存在' });
        return send(res, 200, { ok: true });
      }
      if (!['pending', 'approved', 'hidden'].includes(input.status)) return send(res, 400, { error: '无效的审核状态' });
      const updated = await db.update(table, query, { status: input.status, moderated_at: now() });
      if (!updated?.length) return send(res, 404, { error: reviewId ? '评价不存在' : '课程不存在' });
      return send(res, 200, updated[0]);
    }
    if (parts.join('/') === 'courses' && req.method === 'POST') {
      const name = clean(input.name, 100), teacher = clean(input.teacher, 60) || '暂未收录', category = clean(input.category, 30) || '通识选修课';
      if (!name) return send(res, 400, { error: '请填写课程名称' });
      if (!CATEGORIES.includes(category)) return send(res, 400, { error: '请选择有效的课程分类' });
      const course = { id: crypto.randomUUID(), name, teacher, category, status: (await reviewRequired()) ? 'pending' : 'approved', created_at: now(), imported: false };
      await db.insert('courses', course); return send(res, 201, { ...course, createdAt: course.created_at, reviews: [], questions: [] });
    }
    if (parts[0] === 'courses' && parts[2] === 'reviews' && req.method === 'POST') {
      const content = clean(input.content), rating = ratingInput(input); if (!content) return send(res, 400, { error: '请写下评价内容' });
      if (!rating) return send(res, 400, { error: '请完成全部评分项' });
      const rows = await db.list('courses', `select=id,status&id=${iso(parts[1])}`); if (!rows[0] || statusOf(rows[0]) !== 'approved') return send(res, 404, { error: '课程不存在或暂不可评价' });
      const review = { course_id: parts[1], id: crypto.randomUUID(), content, overall_rating: rating.overallRating, teaching_rating: rating.teachingRating, value_rating: rating.valueRating, recommendation: rating.recommendation, source: '同学新评价', status: (await reviewRequired()) ? 'pending' : 'approved', created_at: now(), helpful: 0 };
      await db.insert('reviews', review); return send(res, 201, { id: review.id, content: review.content, source: review.source, status: review.status, createdAt: review.created_at, helpful: 0, ...rating });
    }
    if (parts[0] === 'courses' && parts[2] === 'questions' && parts.length === 3 && req.method === 'POST') {
      const content = clean(input.content, 500); if (!content) return send(res, 400, { error: '请写下问题' });
      const rows = await db.list('courses', `select=id&id=${iso(parts[1])}`); if (!rows[0]) return send(res, 404, { error: '课程不存在' });
      const question = { course_id: parts[1], id: crypto.randomUUID(), content, created_at: now() }; await db.insert('questions', question); return send(res, 201, { ...question, createdAt: question.created_at, answers: [] });
    }
    if (parts[0] === 'courses' && parts[2] === 'questions' && parts[4] === 'answers' && req.method === 'POST') {
      const content = clean(input.content, 1000); if (!content) return send(res, 400, { error: '请写下回答' });
      const question = await db.list('questions', `select=id&course_id=${iso(parts[1])}&id=${iso(parts[3])}`); if (!question[0]) return send(res, 404, { error: '问题不存在' });
      const answer = { course_id: parts[1], question_id: parts[3], id: crypto.randomUUID(), content, created_at: now() }; await db.insert('answers', answer); return send(res, 201, { ...answer, createdAt: answer.created_at });
    }
    return send(res, 404, { error: '接口不存在' });
  } catch (error) {
    console.error('API request failed', { method: req.method, url: req.url, message: error.message, stack: error.stack });
    return send(res, 500, { error: error.message || '服务器错误' });
  }
};
