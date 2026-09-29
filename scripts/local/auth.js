const { randomUUID } = require('crypto');
const sessions = new Set();
const ADMIN_ACCOUNT = 'admin'; const ADMIN_PASSWORD = 'admin123';
function requireAdmin(req, res, json) { const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, ''); if (!sessions.has(token)) { json(res, 401, { error: '请先以管理员身份登录' }); return false; } return true; }
function login(input, clean) { if (clean(input.account, 50) !== ADMIN_ACCOUNT || input.password !== ADMIN_PASSWORD) return null; const token = randomUUID(); sessions.add(token); return token; }
function logout(req) { const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, ''); sessions.delete(token); }
module.exports = { requireAdmin, login, logout };
