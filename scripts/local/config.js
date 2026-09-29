const path = require('path');
const root = path.join(__dirname, '..', '..');
module.exports = { root, dataFile: path.join(root, 'data', 'courses.json'), publicDir: path.join(root, 'public'), port: process.env.PORT || 3000, mime: { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' }, categories: ['通识选修课', '体育课', '计算机公共课', '英语公共课'] };
