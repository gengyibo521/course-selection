const fs = require('fs');
const path = require('path');
const { publicDir, mime } = require('./config');
function serveStatic(req, res, url, json) { const safePath = path.normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^([.][.][/\\])+/, ''); const file = path.join(publicDir, safePath); if (!file.startsWith(publicDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { json(res, 404, { error: '页面不存在' }); return true; } res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res); return true; }
module.exports = { serveStatic };
