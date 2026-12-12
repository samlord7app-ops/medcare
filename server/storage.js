/*
 * 雲端備份（選配）：把 data/ 裡的 JSON 檔同步存到 Upstash Redis（免費方案即可）
 *
 * 為什麼需要：Render 免費版沒有硬碟，每次重開、重新部署都會清空 data/，
 * 藥單、服藥紀錄、手機通知訂閱、LINE 綁定、存取碼、推播金鑰都會不見。
 * 設定下面兩個環境變數後，伺服器啟動時先從 Upstash 讀回來，之後每次變更都會備份上去。
 *
 *   UPSTASH_REDIS_REST_URL    例：https://xxxx.upstash.io
 *   UPSTASH_REDIS_REST_TOKEN  Upstash 後台「REST API」區塊的 TOKEN
 *
 * 沒設定時什麼都不做，伺服器照原本方式只存在本機 data/。
 * 只用 Node 內建的 fetch，不用另外安裝套件。
 */
const fs = require('fs');
const path = require('path');

const URL_ = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/$/, '');
const TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
const enabled = !!(URL_ && TOKEN);
const PREFIX = (process.env.MEDCARE_STORE_PREFIX || 'medcare') + ':';
// 固定的檔案；另外每位長輩有 e-<id>-store.json、e-<id>-subs.json、e-<id>-box.json（Wi-Fi 藥盒）（從 elders.json 讀出名單）
const GLOBAL_FILES = ['config.json', 'vapid.json', 'elders.json', 'line.json', 'requests.json', 'invites.json', 'store.json', 'subs.json'];
const okName = (f) => /^[\w.-]+\.json$/.test(f);
// 給管理頁「系統狀態」看的備份狀況
const status = { enabled: false, pulledAt: null, pulledFiles: 0, lastOkAt: null, lastErrorAt: null, lastError: '', pending: 0 };

async function redis(body, sub = '') {
  const r = await fetch(URL_ + sub, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `Upstash ${r.status}`);
  return j;
}

// 啟動時：從 Upstash 讀回所有檔案，寫進本機 data/（讀不到就重試，避免用空資料蓋掉雲端備份）
async function pull(dataDir) {
  if (!enabled) return false;
  fs.mkdirSync(dataDir, { recursive: true });
  let lastErr;
  for (let i = 0; i < 8; i++) {
    try {
      const getAll = async (files) => {
        if (!files.length) return 0;
        const res = await redis(files.map((f) => ['GET', PREFIX + f]), '/pipeline');
        let got = 0;
        res.forEach((x, idx) => {
          if (x && x.error) throw new Error(x.error);
          if (x && typeof x.result === 'string') { fs.writeFileSync(path.join(dataDir, files[idx]), x.result); got++; }
        });
        return got;
      };
      let n = await getAll(GLOBAL_FILES);
      let ids = [];
      try { ids = JSON.parse(fs.readFileSync(path.join(dataDir, 'elders.json'), 'utf8')).map((e) => e.id).filter((id) => /^[\w-]+$/.test(id)); } catch (e) {}
      n += await getAll(ids.flatMap((id) => [`e-${id}-store.json`, `e-${id}-subs.json`, `e-${id}-box.json`]));
      console.log(`雲端備份：已從 Upstash 讀回 ${n} 個檔案`);
      status.pulledAt = new Date().toISOString(); status.pulledFiles = n;
      return true;
    } catch (e) {
      lastErr = e;
      console.warn(`雲端備份：讀取失敗（第 ${i + 1} 次），${e.message}`);
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
  // 讀不到就不要啟動，讓 Render 自動重開，避免產生新的存取碼把雲端資料蓋掉
  throw new Error('無法從 Upstash 讀回資料：' + (lastErr && lastErr.message));
}

// 變更時：同一個檔案 1 秒內多次變更只上傳最後一次
const pending = new Map();
let timer = null;
async function flush() {
  timer = null;
  if (!pending.size) return;
  const batch = [...pending.entries()];
  pending.clear();
  try {
    await redis(batch.map(([f, text]) => (text === null ? ['DEL', PREFIX + f] : ['SET', PREFIX + f, text])), '/pipeline');
    status.lastOkAt = new Date().toISOString();
  } catch (e) {
    console.warn('雲端備份：上傳失敗，稍後重試', e.message);
    status.lastErrorAt = new Date().toISOString(); status.lastError = e.message;
    batch.forEach(([f, text]) => { if (!pending.has(f)) pending.set(f, text); });
    if (!timer) timer = setTimeout(flush, 10000);
  }
}
function save(file, text) {
  if (!enabled || !okName(file)) return;
  pending.set(file, text);
  if (!timer) timer = setTimeout(flush, 1000);
}
function remove(file) { save(file, null); }

// Render 重新部署時會先送 SIGTERM：把還沒上傳的變更送完再結束
let exiting = false;
const onExit = async () => {
  if (exiting) return;
  exiting = true;
  clearTimeout(timer);
  await flush().catch(() => {});
  process.exit(0);
};
if (enabled) { process.on('SIGTERM', onExit); process.on('SIGINT', onExit); }

status.enabled = enabled;
const getStatus = () => ({ ...status, pending: pending.size });
// 短期暫存（專業人員協助設定的一次性代碼）：存在 Upstash，伺服器重開或重新部署也不會不見；到期自動刪除
async function kvSet(key, obj, ttlMs) { if (!enabled) return; await redis(['SET', PREFIX + key, JSON.stringify(obj), 'PX', String(Math.max(1000, Math.round(ttlMs)))]); }
async function kvGet(key) { if (!enabled) return null; const j = await redis(['GET', PREFIX + key]); try { return typeof j.result === 'string' ? JSON.parse(j.result) : null; } catch (e) { return null; } }
async function kvDel(key) { if (!enabled) return; await redis(['DEL', PREFIX + key]); }

module.exports = { enabled, pull, save, remove, flush, getStatus, kvSet, kvGet, kvDel };
