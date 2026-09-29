const { randomUUID } = require('crypto');
const { ratingInput } = require('../../lib/rating');
const { clean, statusOf } = require('./http-utils');
const { reviewRequired, publicCourses, approvedCourse } = require('./catalogue-service');
function handlePublic(req, res, url, db, deps) {
  const { json, body, writeData } = deps;
  if (url.pathname === '/api/courses' && req.method === 'GET') return json(res, 200, publicCourses(db, Object.fromEntries(url.searchParams)));
  const detail = url.pathname.match(/^\/api\/courses\/([^/]+)$/);
  if (detail && req.method === 'GET') { const found = approvedCourse(db, decodeURIComponent(detail[1])); return found ? json(res, 200, found) : json(res, 404, { error: '课程不存在或暂不可见' }); }
  if (url.pathname === '/api/courses' && req.method === 'POST') return body(req).then(input => { const name = clean(input.name, 100), teacher = clean(input.teacher, 60) || '暂未收录', category = clean(input.category, 30) || '通识选修课'; if (!name) return json(res, 400, { error: '请填写课程名称' }); if (!deps.categories.includes(category)) return json(res, 400, { error: '请选择有效的课程分类' }); const course = { id: randomUUID(), name, teacher, category, reviews: [], questions: [], status: reviewRequired(db) ? 'pending' : 'approved', createdAt: new Date().toISOString() }; db.courses.unshift(course); writeData(db); return json(res, 201, course); });
  const review = url.pathname.match(/^\/api\/courses\/([^/]+)\/reviews$/), question = url.pathname.match(/^\/api\/courses\/([^/]+)\/questions$/), answer = url.pathname.match(/^\/api\/courses\/([^/]+)\/questions\/([^/]+)\/answers$/);
  if (review && req.method === 'POST') return body(req).then(input => { const content = clean(input.content), rating = ratingInput(input); if (!content) return json(res, 400, { error: '请写下评价内容' }); if (!rating) return json(res, 400, { error: '请完成全部评分项' }); const c = db.courses.find(x => x.id === review[1] && statusOf(x) === 'approved'); if (!c) return json(res, 404, { error: '课程不存在或暂不可评价' }); const item = { id: randomUUID(), content, ...rating, source: '同学新评价', status: reviewRequired(db) ? 'pending' : 'approved', createdAt: new Date().toISOString(), helpful: 0 }; c.reviews.unshift(item); writeData(db); return json(res, 201, item); });
  if (question && req.method === 'POST') return body(req).then(input => { const content = clean(input.content, 500); if (!content) return json(res, 400, { error: '请写下问题' }); const c = db.courses.find(x => x.id === question[1]); if (!c) return json(res, 404, { error: '课程不存在' }); const item = { id: randomUUID(), content, answers: [], createdAt: new Date().toISOString() }; c.questions.unshift(item); writeData(db); return json(res, 201, item); });
  if (answer && req.method === 'POST') return body(req).then(input => { const content = clean(input.content, 1000), c = db.courses.find(x => x.id === answer[1]), q = c?.questions.find(x => x.id === answer[2]); if (!content) return json(res, 400, { error: '请写下回答' }); if (!q) return json(res, 404, { error: '问题不存在' }); const item = { id: randomUUID(), content, createdAt: new Date().toISOString() }; q.answers.unshift(item); writeData(db); return json(res, 201, item); });
  return false;
}
module.exports = { handlePublic };
