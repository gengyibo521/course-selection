function json(res, code, value) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); }
function body(req) { return new Promise((resolve, reject) => { let raw = ''; req.on('data', chunk => raw += chunk); req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('请求内容格式不正确')); } }); }); }
function clean(value, max = 2000) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function statusOf(item) { return ['pending', 'approved', 'hidden'].includes(item.status) ? item.status : 'approved'; }
module.exports = { json, body, clean, statusOf };
