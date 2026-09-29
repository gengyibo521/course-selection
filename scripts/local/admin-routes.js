const { randomUUID } = require('crypto');
const { dashboard, reviewRequired } = require('./catalogue-service');
const { clean, statusOf } = require('./http-utils');
function handleAdmin(req, res, url, db, deps) {
  const { json, body, writeData, requireAdmin, login, logout } = deps;
  if (url.pathname === '/api/admin/login' && req.method === 'POST') return body(req).then(input => { const token = login(input, clean); return token ? json(res, 200, { token, user: '管理员' }) : json(res, 401, { error: '账号或密码错误' }); });
  if (url.pathname === '/api/admin/logout' && req.method === 'POST') { logout(req); return json(res, 200, { ok: true }); }
  if (url.pathname === '/api/admin/dashboard' && req.method === 'GET') { if (!requireAdmin(req, res, json)) return true; return json(res, 200, dashboard(db)); }
  if (url.pathname === '/api/admin/settings' && ['PATCH', 'PUT'].includes(req.method)) { if (!requireAdmin(req, res, json)) return true; return body(req).then(input => { if (typeof input.reviewRequired !== 'boolean') return json(res, 400, { error: '无效的审核模式设置' }); db.settings = { ...(db.settings || {}), reviewRequired: input.reviewRequired }; writeData(db); return json(res, 200, { reviewRequired: db.settings.reviewRequired }); }); }
  const courseMatch = url.pathname.match(/^\/api\/admin\/courses\/([^/]+)$/), reviewMatch = url.pathname.match(/^\/api\/admin\/courses\/([^/]+)\/reviews\/([^/]+)$/);
  if ((courseMatch || reviewMatch) && ['PATCH', 'PUT', 'DELETE'].includes(req.method)) { if (!requireAdmin(req, res, json)) return true; const course = db.courses.find(c => c.id === (courseMatch || reviewMatch)[1]); if (!course) return json(res, 404, { error: '课程不存在' }); const item = reviewMatch ? (course.reviews || []).find(r => r.id === reviewMatch[2]) : course; if (!item) return json(res, 404, { error: '评价不存在' }); if (req.method === 'DELETE') { if (reviewMatch) course.reviews = course.reviews.filter(r => r.id !== item.id); else db.courses = db.courses.filter(c => c.id !== item.id); writeData(db); return json(res, 200, { ok: true }); } return body(req).then(input => { if (!['pending', 'approved', 'hidden'].includes(input.status)) return json(res, 400, { error: '无效的审核状态' }); item.status = input.status; item.moderatedAt = new Date().toISOString(); writeData(db); return json(res, 200, item); }); }
  return false;
}
module.exports = { handleAdmin };
