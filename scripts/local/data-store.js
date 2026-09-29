const fs = require('fs');
const { dataFile } = require('./config');
function readData() { return JSON.parse(fs.readFileSync(dataFile, 'utf8')); }
function writeData(data) { fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), 'utf8'); }
module.exports = { readData, writeData };
