#!/usr/bin/env node
// 啟動入口：有設定 Upstash 就先把雲端備份讀回 data/，再啟動伺服器
const path = require('path');
const storage = require('./storage');
const DATA_DIR = process.env.MEDCARE_DATA_DIR || path.join(__dirname, 'data');

storage.pull(DATA_DIR)
  .then(() => require('./server.js'))
  .catch((e) => { console.error('啟動失敗：' + e.message); process.exit(1); });
