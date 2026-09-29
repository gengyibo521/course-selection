const http = require('http');
const { port, categories } = require('./local/config');
const { readData, writeData } = require('./local/data-store');
const { json, body } = require('./local/http-utils');
const { requireAdmin, login, logout } = require('./local/auth');
const { handlePublic } = require('./local/public-routes');
const { handleAdmin } = require('./local/admin-routes');
const { serveStatic } = require('./local/static-files');
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    const db = readData();
    await handleAdmin(req, res, url, db, { json, body, writeData, requireAdmin, login, logout });
    if (res.headersSent) return;
    await handlePublic(req, res, url, db, { json, body, writeData, categories });
    if (res.headersSent) return;
    serveStatic(req, res, url, json);
  } catch (err) { if (!res.headersSent) json(res, 500, { error: err.message || '服务器错误' }); }
});
server.listen(port, () => console.log(`课程选课地图：http://localhost:${port}`));
