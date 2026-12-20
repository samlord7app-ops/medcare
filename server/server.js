#!/usr/bin/env node
/*
 * 用藥小幫手 伺服器（server.js）— 多位長輩版
 *
 * 一台伺服器可以照顧多位長輩，每位長輩各自獨立：
 *   - 自己的連結（存取碼）、藥單與紀錄、家庭密碼（端對端加密）、LINE 綁定碼、手機通知
 *   - 不同家庭只拿得到自家長輩的連結，看不到別人的資料；管理者也看不到藥名（資料是各家用家庭密碼加密的）
 *   - 管理頁 /admin：新增長輩、取得連結與綁定碼、改代稱、換存取碼、刪除
 *
 * 功能：
 *   1. 資料同步：長輩端、家屬端都連到這台伺服器（REST＋SSE）
 *   2. 伺服器排程：每 15 秒檢查一次，時間到／未服用／漏服都由伺服器發通知
 *   3. 手機通知欄：Web Push（PWA），通知上可直接按「我吃了」
 *   4. LINE 官方帳號：只發「漏服通知」給家屬（省免費額度）；長輩回「我吃了」「今天」照常可用
 *   5. 端對端加密：藥名、劑量、庫存、備註、長輩稱呼、家屬密碼、家人提醒內容都在手機上加密（data.enc），
 *      伺服器只看得到排程需要的欄位（早中晚時間、每餐吃了沒、療程起訖日）
 *
 * 環境變數：
 *   UPSTASH_REDIS_REST_URL、UPSTASH_REDIS_REST_TOKEN（Render 免費版必設：資料存到雲端，重開不遺失；見 storage.js）
 *   LINE_CHANNEL_ACCESS_TOKEN、LINE_CHANNEL_SECRET（選配）
 *   ADMIN_KEY（選配：管理頁密碼；沒設定會自動產生並印在 Logs）
 *   PORT（預設 3000）、PUBLIC_URL（印連結用；Render 會自動提供）
 */
// 雲端主機多半是 UTC 時區；吃藥時間一律照台灣時間算
if (!process.env.TZ) process.env.TZ = 'Asia/Taipei';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let webpush = null;
try { webpush = require('web-push'); } catch (e) {
  console.warn('⚠ 尚未安裝 web-push，手機推播停用。請在 server 資料夾執行 npm install');
}

// ---------- 檔案與設定 ----------
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.MEDCARE_DATA_DIR || path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const drugdb = require('./drugdb');
const googleocr = require('./googleocr');   // Google 雲端硬碟文字辨識（授權一次後全自動）   // 食藥署藥品外觀資料（公開資料，給手機本機比對藥名、外觀）
const storage = require('./storage');   // 選配：Upstash 雲端備份（Render 免費版用）
const readJSON = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')); } catch (e) { return def; } };
const writeJSON = (f, obj) => {
  const p = path.join(DATA_DIR, f);
  const text = JSON.stringify(obj, null, 1);
  fs.writeFileSync(p + '.tmp', text);
  fs.renameSync(p + '.tmp', p);
  storage.save(f, text);
};
const removeJSON = (f) => { try { fs.unlinkSync(path.join(DATA_DIR, f)); } catch (e) {} storage.remove(f); };
const randKey = () => crypto.randomBytes(9).toString('base64url');
const safeEq = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };

const fileCfg = readJSON('config.json', {});
if (!fileCfg.adminKey) fileCfg.adminKey = randKey() + randKey();
writeJSON('config.json', fileCfg);
const cfg = {
  adminKey: (process.env.ADMIN_KEY || '').trim() || fileCfg.adminKey,
  port: Number(process.env.PORT) || fileCfg.port || 3000,
  lineToken: process.env.LINE_CHANNEL_ACCESS_TOKEN || fileCfg.lineToken || '',
  lineSecret: process.env.LINE_CHANNEL_SECRET || fileCfg.lineSecret || '',
  lineApi: process.env.LINE_API_BASE || 'https://api.line.me',
  publicUrl: (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || fileCfg.publicUrl || '').replace(/\/$/, ''),
  tickMs: Number(process.env.MEDCARE_TICK_MS) || 5000,
  // 隱私說明頁上顯示的服務提供者與聯絡方式（Render → Environment 可改）
  operatorName: (process.env.OPERATOR_NAME || '').trim() || '用藥小幫手管理者',
  operatorContact: (process.env.OPERATOR_CONTACT || '').trim() || 'LINE 官方帳號「用藥小幫手」留言',
  // 處方箋 AI 辨識（選配）：金鑰只放在伺服器，不會出現在網頁裡
  geminiKey: process.env.GEMINI_API_KEY || fileCfg.geminiKey || '',
  // 藥品辨識服務（拍處方箋／藥袋）：預設用 drug-info-agent 的 /api/analyze（/vision 只是它的網頁畫面，不收照片）；設 VISION_URL=off 關掉，改用 Gemini
  visionUrl: (() => {
    const v = String(process.env.VISION_URL ?? fileCfg.visionUrl ?? 'https://drug-info-agent.onrender.com/api/analyze').trim();
    if (/^(off|none)$/i.test(v)) return '';
    return v.replace(/\/vision\/?$/, '/api/analyze');   // 以前設成 …/vision 的，自動改成收照片的 /api/analyze
  })(),
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3-flash-preview',
  geminiApi: process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com',
};

let vapid = (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
  ? { publicKey: process.env.VAPID_PUBLIC_KEY.trim(), privateKey: process.env.VAPID_PRIVATE_KEY.trim() }
  : readJSON('vapid.json', null);
if (webpush) {
  if (!vapid) { vapid = webpush.generateVAPIDKeys(); writeJSON('vapid.json', vapid); }
  webpush.setVapidDetails('mailto:medcare@example.com', vapid.publicKey, vapid.privateKey);
}

// ---------- 共用工具（與 App.jsx 相同規則） ----------
const SLOTS = [
  { key: 'morning', label: '早上' },
  { key: 'noon', label: '中午' },
  { key: 'evening', label: '晚上' },
  { key: 'bedtime', label: '睡前' },
];
const slotOf = (k) => SLOTS.find((s) => s.key === k);
const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMin = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + m; };
const nowMin = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
const fmtTime = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
// 有設定服用期間（處方箋天數）的藥，只在期間內提醒
const medActive = (m, day = dateKey()) => (!m.startDate || day >= m.startDate) && (!m.endDate || day <= m.endDate);
const medsForSlot = (meds, k, day = dateKey()) => (meds || []).filter((m) => (m.slots || []).includes(k) && medActive(m, day));
// ---------- 飯前／隨餐／飯後（與 App.jsx 相同規則）----------
// 時段時間是「用餐時間」；同一餐有不同時機的藥時分成好幾杯，每一杯各自提醒、記錄
//   只有一種時機：key 就是時段（'morning'）；分杯：'morning.pre'、'morning.with'、'morning.post'
const DEFAULT_SLOT_TIMES = { morning: '08:00', noon: '12:30', evening: '18:30', bedtime: '21:30' };
const PHASES = [{ key: 'pre', label: '飯前' }, { key: 'with', label: '隨餐' }, { key: 'post', label: '飯後' }];
const phaseOf = (k) => PHASES.find((p) => p.key === k);
const MEAL_NAME = { morning: '早餐', noon: '午餐', evening: '晚餐' };
const PHASE_OF_MEAL = { 飯前: 'pre', 隨餐: 'with', 飯後: 'post' };
const minToHM = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
const doseTime = (settings, slotKey, phase) => {
  const meal = toMin(settings?.slots?.[slotKey] || DEFAULT_SLOT_TIMES[slotKey]);
  const off = phase === 'pre' ? -Number(settings?.preMin ?? 30) : phase === 'post' ? Number(settings?.postMin ?? 30) : 0;
  return minToHM(Math.max(0, Math.min(1439, meal + off)));
};
function dosesForSlot(d, slotKey, day = dateKey()) {
  const list = medsForSlot(d.meds || [], slotKey, day);
  if (!list.length) return [];
  const by = { pre: [], with: [], post: [] };
  const any = [];
  list.forEach((m) => { const p = slotKey === 'bedtime' ? null : PHASE_OF_MEAL[m.meal]; if (p) by[p].push(m); else any.push(m); });
  const present = PHASES.map((p) => p.key).filter((k) => by[k].length);
  if (!present.length) return [{ key: slotKey, slot: slotKey, phase: null, meds: any, idx: 0, count: 1, time: doseTime(d.settings, slotKey, null) }];
  by[present[present.length - 1]].push(...any);
  const multi = present.length > 1;
  return present.map((k, i) => ({ key: multi ? `${slotKey}.${k}` : slotKey, slot: slotKey, phase: k, meds: by[k], idx: i, count: present.length, time: doseTime(d.settings, slotKey, k) }));
}
const allDoses = (d, day = dateKey()) => SLOTS.flatMap((s) => dosesForSlot(d, s.key, day));
const doseRec = (logs, day, dose) => logs?.[day]?.[dose.key] || (dose.key !== dose.slot ? logs?.[day]?.[dose.slot] : undefined);
const keySlot = (key) => String(key || '').split('.')[0];
const doseLabel = (x) => `${slotOf(x.slot)?.label || ''}${x.phase ? phaseOf(x.phase).label : ''}`;   // 例：早上飯前
const cupWhere = (x) => (!x || x.count < 2 ? '' : x.count === 2 ? (x.idx === 0 ? '前面那一杯' : '後面那一杯') : ['最前面那一杯', '中間那一杯', '最裡面那一杯'][x.idx]);
const resolved = (r) => r && (r.status === 'taken' || r.status === 'missed');
// 只給時段（家屬附時段的提醒、舊版通知）→ 換成這個時段現在該吃的那一杯
function resolveDoseKey(d, key, now = new Date()) {
  const day = dateKey(now);
  const doses = allDoses(d, day);
  if (doses.some((x) => x.key === key)) return key;
  const open = doses.filter((x) => x.slot === keySlot(key) && !resolved(doseRec(d.logs, day, x)));
  if (!open.length) return null;
  const passed = open.filter((x) => toMin(x.time) <= nowMin(now));
  return (passed.length ? passed[passed.length - 1] : open[0]).key;
}
// ---------- 端對端加密：只收加密過的資料，並且只留下排程需要的欄位 ----------
const pickKeys = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));
const isStr = (v, max = 5e6) => typeof v === 'string' && v.length > 0 && v.length < max;
function sanitizeWire(d) {
  if (!d || typeof d !== 'object' || !isStr(d.enc) || !d.e2e || !isStr(d.e2e.salt, 200) || !isStr(d.e2e.check, 500)) return null;
  const settings = pickKeys(d.settings || {}, ['slots', 'graceMin', 'repeatMin', 'snoozeMin', 'preMin', 'postMin', 'refillAlertDays', 'pillbox', 'hwEnabled', 'ringSec']);
  if (settings.pillbox) settings.pillbox = pickKeys(settings.pillbox, ['enabled', 'days', 'lastRefill', 'alertBefore']);
  return {
    version: d.version,
    settings,
    meds: (Array.isArray(d.meds) ? d.meds : []).map((m) => pickKeys(m, ['id', 'slots', 'meal', 'startDate', 'endDate'])).map((m) => (m.meal && !['飯前', '隨餐', '飯後', '睡前', '不限'].includes(m.meal) ? { ...m, meal: '' } : m)),
    logs: d.logs && typeof d.logs === 'object' ? d.logs : {},
    events: (Array.isArray(d.events) ? d.events : []).slice(0, 200).map((e) => pickKeys(e, ['id', 'type', 'slot', 'at', 'source', 'key', 'enc', 'timing', 'offMin', 'by', 'until'])).map((e) => ({ ...e, ...(e.by !== undefined ? { by: String(e.by).slice(0, 20) } : {}), ...(e.until !== undefined ? { until: /^\d{4}-\d{2}-\d{2}$/.test(e.until) ? e.until : '' } : {}) })),
    calls: (Array.isArray(d.calls) ? d.calls : []).slice(0, 200).map((c) => pickKeys(c, ['id', 'at', 'slot', 'ack', 'ackAt', 'took', 'enc'])),
    snooze: d.snooze,
    refillNotified: d.refillNotified && typeof d.refillNotified === 'object' ? d.refillNotified : {},
    installedAt: d.installedAt,
    demo: d.demo,
    e2e: pickKeys(d.e2e, ['v', 'salt', 'iter', 'check']),
    enc: d.enc,
  };
}
// 舊版未加密的資料（例如這版之前就部署過）：只留排程欄位，藥名等內容丟掉，等手機設定家庭密碼後重新上傳
function scrubLegacy(st) {
  if (!st.data || st.data.enc) return st;
  console.log('偵測到未加密的舊資料：已移除藥名等內容，請在手機上設定家庭密碼');
  return { rev: st.rev, data: null };
}

const addEvent = (events, e) => [{ id: uid(), at: new Date().toISOString(), ...e }, ...(events || [])].slice(0, 200);

// ---------- 長輩名冊（每位長輩一個 tenant） ----------
// elders.json：[{ id, label, accessKey, bindCode, createdAt }]
//   label 是管理者取的「代稱」（例如「A家外公」），會出現在家屬通知與 LINE；請不要用全名
// 每位長輩的資料：e-<id>-store.json（加密資料）、e-<id>-subs.json（手機通知訂閱）
// line.json：[{ userId, role: 'elder'|'family', elderId, at }]，同一個 LINE 帳號可以當好幾位長輩的家屬
const storeFile = (id) => `e-${id}-store.json`;
const subsFile = (id) => `e-${id}-subs.json`;
const boxFile = (id) => `e-${id}-box.json`;   // Wi-Fi 智慧藥盒：燈號配置＋藥盒代碼（沒有藥名、沒有 Wi-Fi 密碼）
const newBindCode = (taken) => { let c; do { c = String(crypto.randomInt(100000, 1000000)); } while (taken.has(c)); return c; };
const newElderId = () => 'e' + crypto.randomBytes(4).toString('hex');

let elders = readJSON('elders.json', null);
let lineUsers = readJSON('line.json', []);
if (!Array.isArray(elders)) {
  // 從單一長輩版升級：原本的連結、綁定碼、資料、通知訂閱、LINE 綁定都沿用，成為第 1 位長輩
  const legacyStore = readJSON('store.json', null);
  const legacySubs = readJSON('subs.json', null);
  const first = {
    id: 'e1',
    label: '長輩1',
    accessKey: (process.env.MEDCARE_ACCESS_KEY || '').trim() || fileCfg.accessKey || randKey(),
    bindCode: fileCfg.bindCode || String(crypto.randomInt(100000, 1000000)),
    createdAt: new Date().toISOString(),
  };
  elders = [first];
  writeJSON(storeFile(first.id), scrubLegacy(legacyStore || { rev: 0, data: null }));
  writeJSON(subsFile(first.id), Array.isArray(legacySubs) ? legacySubs : []);
  lineUsers = lineUsers.map((u) => ({ ...u, elderId: u.elderId || first.id }));
  writeJSON('line.json', lineUsers);
  writeJSON('elders.json', elders);
  if (legacyStore) removeJSON('store.json');
  if (legacySubs) removeJSON('subs.json');
  if (fileCfg.accessKey || fileCfg.bindCode) { delete fileCfg.accessKey; delete fileCfg.bindCode; writeJSON('config.json', fileCfg); }
  console.log(legacyStore ? '已升級為多位長輩版：原本的長輩成為「長輩1」，連結與綁定碼不變' : '建立第一位長輩「長輩1」');
}
const saveElders = () => writeJSON('elders.json', elders);
const saveLine = () => writeJSON('line.json', lineUsers);

// ---------- LINE 申請新增長輩 ----------
// requests.json：[{ id, userId, label, at, status: 'pending'|'approved'|'rejected', elderId?, doneAt? }]
// 管理者的 LINE：在管理頁看「管理者 LINE 綁定碼」，用 LINE 傳「綁定管理者 綁定碼」後，有新申請會用 LINE 通知
let requests = readJSON('requests.json', []);
const saveRequests = () => writeJSON('requests.json', requests);
// 開通碼（邀請制）：管理者產生，一碼開通一個新的家庭；7 天內有效、只能用一次
let invites = readJSON('invites.json', []);
const saveInvites = () => writeJSON('invites.json', invites);
const INVITE_DAYS = 7;
const FAMILY_MAX = 6;   // 一個家庭（一個開通碼）最多幾位
const INVITE_REOPEN_MS = 60 * 60000;   // 開通後 1 小時內，同一個連結可以再看一次安裝畫面（iPhone 從 Safari 換到主畫面圖示時會用到）
const inviteState = (v) => (v.status === 'new' && Date.now() > new Date(v.exp).getTime() ? 'expired' : v.status);
if (!fileCfg.adminLineCode) { fileCfg.adminLineCode = String(crypto.randomInt(10000000, 100000000)); writeJSON('config.json', fileCfg); }
if (!Array.isArray(fileCfg.adminLineUsers)) fileCfg.adminLineUsers = [];
const saveAdminLine = () => writeJSON('config.json', fileCfg);
const isAdminLine = (userId) => fileCfg.adminLineUsers.includes(userId);

// 執行中的狀態
const tenants = new Map();   // id → T
const byKey = new Map();     // accessKey → T
const byBox = new Map();     // 藥盒代碼 → T（藥盒只能讀燈號狀態、按「吃了」，不能讀藥單）
function loadTenant(meta) {
  const T = {
    meta,
    store: scrubLegacy(readJSON(storeFile(meta.id), { rev: 0, data: null })),
    subs: readJSON(subsFile(meta.id), []),
    streams: new Set(),
    presence: { elderAt: 0, hw: 'off' },
    dayState: { date: '', slots: {} },
    box: readJSON(boxFile(meta.id), null),
    boxSeen: 0,
  };
  tenants.set(meta.id, T);
  byKey.set(meta.accessKey, T);
  if (T.box?.token) byBox.set(T.box.token, T);
  return T;
}
elders.forEach(loadTenant);
const label = (T) => T.meta.label || '長輩';
// 系統狀態（給管理頁看）：啟動時間、排程最後執行時間、今天發出的通知數
const stats = { startedAt: new Date().toISOString(), lastTickAt: null, day: '', push: 0, pushFail: 0, line: 0, lineFail: 0 };
const countStat = (k, n = 1) => { const d = new Date().toLocaleDateString('sv'); if (stats.day !== d) Object.assign(stats, { day: d, push: 0, pushFail: 0, line: 0, lineFail: 0 }); stats[k] += n; };
const privacyUrl = () => `${cfg.publicUrl || ''}/privacy`;
const PRIVACY_SHORT = () => [
  '【隱私說明與免責聲明（重點）】',
  '・用藥小幫手是生活提醒工具，不是醫療器材，也不提供醫療建議；用藥請遵照醫師、藥師指示。',
  '・藥名、劑量等用藥內容在手機上用家庭密碼加密，服務提供者看不到。',
  '・伺服器會保存：長輩代稱、提醒時間、每餐吃了沒、您的 LINE 識別碼與綁定身分。',
  '・提醒可能因網路或手機設定延遲或沒送到，請保留其他提醒方式；緊急狀況請撥 119。',
  '・想刪除資料或停止通知：傳「解除綁定」，或留言聯絡管理者。',
  '',
  `完整內容：${privacyUrl()}`,
].join('\n');

// ---------- 即時同步（SSE） ----------
const sse = (res, type, payload) => res.write(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
const broadcast = (T, type, payload) => T.streams.forEach((s) => { try { sse(s, type, payload); } catch (e) {} });
setInterval(() => tenants.forEach((T) => T.streams.forEach((s) => { try { s.write(': ping\n\n'); } catch (e) {} })), 25000);

const commit = (T, mutator) => {
  if (!T.store.data) return;
  const prev = T.store.data;
  const next = mutator(prev);
  if (!next || next === prev) return;
  T.store = { rev: T.store.rev + 1, data: next };
  writeJSON(storeFile(T.meta.id), T.store);
  broadcast(T, 'data', T.store);
};

// ---------- 通知：Web Push ＋ LINE ----------
async function pushTo(T, role, payload, ttl = 3600) {
  if (!webpush) return 0;
  const targets = T.subs.filter((s) => s.role === role);
  let sent = 0;
  await Promise.all(targets.map(async (s) => {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify({ ...payload, key: T.meta.accessKey, url: `/?key=${encodeURIComponent(T.meta.accessKey)}#${role === 'watch' ? 'family' : role}` }), { TTL: ttl, urgency: 'high' });
      sent++; countStat('push');
    } catch (err) {
      countStat('pushFail');
      if (err.statusCode === 404 || err.statusCode === 410) {
        T.subs = T.subs.filter((x) => x !== s);   // 訂閱已失效（解除安裝、清除資料）
        writeJSON(subsFile(T.meta.id), T.subs);
      } else {
        console.warn('推播失敗', err.statusCode || '', err.body || err.message);
      }
    }
  }));
  return sent;
}

let lineLastErr = null;   // 最近一次 LINE API 失敗的原因（示範畫面顯示用）
const lineErrText = (e) => !e ? '' : e.status === 429 ? 'LINE 本月免費訊息則數已用完（或傳太快），下個月才會恢復，或到 LINE 官方帳號後台升級方案'
  : e.status === 401 ? 'LINE 金鑰（Channel access token）不對或過期，請到 Render 重新填'
  : e.status === 400 || e.status === 403 ? `LINE 拒絕（${e.status}）：可能家屬封鎖了官方帳號，或官方帳號沒開 Messaging API`
  : e.status === 0 ? `連不到 LINE：${e.text}` : `LINE 回覆錯誤 ${e.status}`;
async function lineCall(apiPath, body) {
  if (!cfg.lineToken) return false;
  try {
    const r = await fetch(cfg.lineApi + apiPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.lineToken}` },
      body: JSON.stringify(body),
    });
    if (apiPath.includes('/push')) countStat(r.ok ? 'line' : 'lineFail');
    if (!r.ok) { const t = await r.text(); lineLastErr = { status: r.status, text: t.slice(0, 200) }; console.warn('LINE API 錯誤', r.status, t); }
    return r.ok;
  } catch (e) { lineLastErr = { status: 0, text: e.message }; console.warn('LINE 連線失敗', e.message); return false; }
}
const quick = (labels) => ({ items: labels.map((l) => ({ type: 'action', action: { type: 'message', label: l, text: l } })) });
const lineText = (text, quickLabels) => ({ type: 'text', text, ...(quickLabels ? { quickReply: quick(quickLabels) } : {}) });
// 回傳「真的傳成功」的人數（LINE 拒絕的不算）
async function lineTo(T, role, text, quickLabels) {
  const users = lineUsers.filter((u) => u.role === role && u.elderId === T.meta.id);
  const ok = await Promise.all(users.map((u) => lineCall('/v2/bot/message/push', { to: u.userId, messages: [lineText(text, quickLabels)] })));
  return ok.filter(Boolean).length;
}
const lineReply = (token, text, quickLabels) => lineCall('/v2/bot/message/reply', { replyToken: token, messages: [lineText(text, quickLabels)] });

/**
 * notify(T, role, { title, body, kind, slot, tag }, { line: 文字 })
 * LINE 只在有給 line 文字時才發（目前只有漏服通知家屬），其餘只走手機推播
 */
async function notify(T, role, n, opt = {}) {
  const pushed = await pushTo(T, role, n);
  let lined = 0;
  if (opt.line) lined = await lineTo(T, role, opt.line, opt.quick);
  console.log(`通知 ${label(T)} ${role === 'elder' ? '長輩' : '家屬'}：${n.title}（推播 ${pushed}、LINE ${lined}）`);
}

// ---------- 服藥記錄 ----------
// 找「現在該吃」的那一杯：已到時間且未記錄的之中最近的一個；都沒有就找 60 分鐘內快到的
function findDueDose(d, now = new Date(), earlyMin = 60) {
  if (!d?.settings) return undefined;
  const k = dateKey(now);
  const nm = nowMin(now);
  const open = allDoses(d, k).filter((x) => {
    if (resolved(doseRec(d.logs, k, x))) return false;
    const due = toMin(x.time);
    const dueAt = new Date(now); dueAt.setHours(Math.floor(due / 60), due % 60, 0, 0);
    return !(d.installedAt && dueAt.getTime() < new Date(d.installedAt).getTime() - 60000 && due <= nm);
  }).map((x) => ({ x, due: toMin(x.time) }));
  const passed = open.filter((o) => o.due <= nm).sort((a, b) => b.due - a.due)[0];
  if (passed) return passed.x;
  const soon = open.filter((o) => o.due - nm <= earlyMin).sort((a, b) => a.due - b.due)[0];
  return soon ? soon.x : undefined;
}

// 吃了（不管從哪裡記的：藥盒按鈕、App、通知、LINE、家屬）→ 長輩和照顧的人手機通知欄裡這一杯的提醒收掉，並停止再響
function clearDose(T, k, key) {
  stopBurst(T, key);
  const tags = [...new Set([key, keySlot(key)])].map((x) => `dose-${T.meta.accessKey.slice(0, 8)}-${k}-${x}`);
  pushTo(T, 'elder', { kind: 'clear', tags, title: '', body: '' }, 600).catch(() => {});
  pushTo(T, 'watch', { kind: 'clear', tags, title: '', body: '' }, 600).catch(() => {});
}
function markTaken(T, key0, source) {
  const k = dateKey();
  const d = T.store.data;
  if (!d) return false;
  const key = resolveDoseKey(d, key0);
  if (!key || d.logs?.[k]?.[key]?.status === 'taken') return false;
  // 漏服之後才按 → 晚吃；比吃藥時間早 60 分鐘以上 → 提早吃（都記下差幾分鐘）
  const prev = d.logs?.[k]?.[key];
  const dose = allDoses(d, k).find((x) => x.key === key);
  const diff = dose ? nowMin(new Date()) - toMin(dose.time) : 0;
  const timing = prev?.status === 'missed' ? 'late' : diff < -60 ? 'early' : '';
  const t = timing ? { timing, offMin: Math.abs(diff) } : {};
  commit(T, (dd) => ({
    ...dd,
    logs: { ...dd.logs, [k]: { ...(dd.logs?.[k] || {}), [key]: { ...(prev || {}), status: 'taken', at: new Date().toISOString(), source, ...t } } },
    events: addEvent(dd.events, { type: 'taken', slot: key, source, ...t }),
  }));
  clearDose(T, k, key);
  return key;
}

// LINE 漏服通知：同一餐（飯前、隨餐、飯後）合併成一則。等這一餐每一杯都有結果（吃了或漏服）才發，
// 漏服紀錄上記 line: 'pending' → 發完改成 'sent'，伺服器重開也不會重發
async function lineMissedSummary(T, k) {
  const d = T.store.data;
  for (const s of SLOTS) {
    const doses = dosesForSlot(d, s.key, k);
    if (!doses.length) continue;
    const recs = doses.map((x) => doseRec(d.logs, k, x));
    if (!recs.every(resolved)) continue;
    const missed = doses.filter((x, i) => recs[i].status === 'missed');
    // 只處理這版排程標記為「待發 LINE」的漏服（舊版已經發過的不會重發）
    if (!missed.some((x) => d.logs?.[k]?.[x.key]?.line === 'pending')) continue;
    const parts = doses.map((x, i) => `${x.phase ? phaseOf(x.phase).label : s.label} ${x.time}：${recs[i].status === 'taken' ? '已吃' : '未吃'}`);
    commit(T, (dd) => ({
      ...dd,
      logs: { ...dd.logs, [k]: { ...(dd.logs?.[k] || {}), ...Object.fromEntries(missed.filter((x) => dd.logs?.[k]?.[x.key]).map((x) => [x.key, { ...dd.logs[k][x.key], line: 'sent' }])) } },
    }));
    const line = `【漏服通知】${label(T)}\n${s.label}的藥超過 ${d.settings.graceMin} 分鐘仍未服用：\n${parts.join('\n')}\n請關心一下，要不要補吃請先問醫師或藥師。`;
    await lineTo(T, 'family', line);
    console.log(`LINE 漏服通知 ${label(T)} ${s.label}（合併 ${doses.length} 杯）`);
  }
}

// 漏服通知發出後，長輩又按了「我吃了」（晚吃）：補發一則 LINE，讓家人知道已經吃了
async function lineLateFollowup(T, k) {
  const d = T.store.data;
  const logs = d?.logs?.[k] || {};
  const done = allDoses(d, k).filter((x) => { const r = logs[x.key]; return r && r.status === 'taken' && r.timing === 'late' && r.line === 'sent' && !r.lateLine; });
  if (!done.length) return;
  commit(T, (dd) => ({
    ...dd,
    logs: { ...dd.logs, [k]: { ...(dd.logs?.[k] || {}), ...Object.fromEntries(done.map((x) => [x.key, { ...dd.logs[k][x.key], lateLine: 'sent' }])) } },
  }));
  const lines = done.map((x) => { const r = logs[x.key]; const t = new Date(r.at); return `${doseLabel(x)}（${x.time}）：${pad(t.getHours())}:${pad(t.getMinutes())} 晚吃`; });
  await lineTo(T, 'family', `【已補吃】${label(T)}\n${lines.join('\n')}`);
  console.log(`LINE 晚吃通知 ${label(T)}（${done.length} 杯）`);
}

// ---------- 排程：時間到提醒、未服用再提醒、漏服通知 ----------
// 規則（都從「吃藥時間」算起）：
//   ・長輩：吃藥時間開始響第 1 輪；之後每隔「未服用每隔（分）再提醒」開始下一輪（從上一輪「開始」算）
//     每一輪＝家屬設定：只響一次，或同一則通知每 1 秒重響、連續 30 秒（通知欄永遠只有一則）
//   ・家屬「還沒吃」：吃藥時間＋再提醒分鐘數（第 2 輪開始時），只發一次
//   ・判定漏服：吃藥時間＋判定漏服分鐘數
//   ・「等一下」：延後期間不響；延後時間到響一輪，之後照原本的輪次時間
//   ・任何地方記錄吃了、延後、或判定漏服，正在響的那一輪立刻停
// 每一輪響幾秒：家屬在設定選「只響一次」（1）或「每秒響一次、連續 30 秒」（30，預設；舊設定的 15 也當 30）
const ringSecOf = (d) => (Number(d?.settings?.ringSec) === 1 ? 1 : 30);
const repeatMinOf = (d) => Math.max(2, Number(d.settings?.repeatMin || 5));
// 正在響的那一輪：key → { timer, n }
function stopBurst(T, key) {
  const b = T.bursts?.get(key);
  if (b) { clearInterval(b.timer); T.bursts.delete(key); }
}
function startBurst(T, x, k, round) {
  if (!T.bursts) T.bursts = new Map();
  stopBurst(T, x.key);
  const what = doseLabel(x);
  const where = x.count > 1 ? `藥盒${slotOf(x.slot).label}格${cupWhere(x)}，` : '';
  const late = round > 1;
  // 藥名在手機上才補上（sw.js 讀手機本機資料）；每日提醒只走手機推播，不發 LINE
  const payload = {
    title: late ? `${what}的藥還沒吃喔（第 ${round} 輪提醒）` : `${label(T) === '我' ? '' : `${label(T)}，`}${what}的藥時間到了`,
    body: `${where}有 ${x.meds.length} 種藥要吃，點這裡看要吃哪些。`,
    kind: late ? 'late' : 'dose', slot: x.key, tag: `dose-${T.meta.accessKey.slice(0, 8)}-${k}-${x.key}`, round,
  };
  const b = { n: 0, timer: null };
  const ring = async () => {
    const d = T.store.data;
    const sn = d?.snooze?.[x.key];
    const done = !d || resolved(doseRec(d.logs, k, x)) || (sn && sn.date === k && sn.until > Date.now());
    if (done || b.n >= ringSecOf(d) || dateKey() !== k) { stopBurst(T, x.key); return; }
    b.n += 1;
    // 每秒一則：只留 30 秒有效，晚到的就丟掉，不會在吃完之後才冒出來
    await pushTo(T, 'elder', { ...payload, ring: b.n }, 30);
    // 照顧的人（選了「到時間也提醒我」）：每一輪只響一次，標題寫出是誰
    if (b.n === 1) await pushTo(T, 'watch', { ...payload, title: late ? `${label(T)}：${what}的藥還沒吃（第 ${round} 輪）` : `${label(T)}：${what}的藥時間到了`, watch: true }, 600);
  };
  b.timer = setInterval(ring, 1000);
  T.bursts.set(x.key, b);
  ring();
  console.log(`通知 ${label(T)} 長輩：${payload.title}（${ringSecOf(T.store.data) === 1 ? '只響一次' : `每秒響、持續 ${ringSecOf(T.store.data)} 秒`}）`);
}

async function tick(T) {
  const d = T.store.data;
  if (!d || !d.settings) return;
  const now = new Date();
  const k = dateKey(now);
  const nm = nowMin(now);
  if (T.dayState.date !== k) { T.dayState = { date: k, slots: {} }; T.bursts?.forEach((b, key) => stopBurst(T, key)); }
  // 補藥：伺服器看不到庫存與領藥日，改由手機判斷後送出 refill 事件（見 onClientChange）

  const repeatMs = repeatMinOf(d) * 60000;
  for (const x of allDoses(d, k)) {
    const rec = doseRec(T.store.data.logs, k, x);
    if (resolved(rec)) { stopBurst(T, x.key); continue; }
    const time = x.time;
    const due = toMin(time);
    if (nm < due) continue;
    const dueAt = new Date(now); dueAt.setHours(Math.floor(due / 60), due % 60, 0, 0);
    if (d.installedAt && dueAt.getTime() < new Date(d.installedAt).getTime() - 60000) continue;
    const st = T.dayState.slots[x.key] || (T.dayState.slots[x.key] = { round: 0, snoozeDone: 0 });
    const what = doseLabel(x);

    // 超過判定漏服時間 → 漏服：手機通知家屬（LINE 等這一餐都有結果再合併發一則，見 lineMissedSummary）
    if (nm >= due + Number(d.settings.graceMin || 30)) {
      stopBurst(T, x.key);
      commit(T, (dd) => ({
        ...dd,
        logs: { ...dd.logs, [k]: { ...(dd.logs?.[k] || {}), [x.key]: { status: 'missed', at: now.toISOString(), line: 'pending' } } },
        events: addEvent(dd.events, { type: 'missed', slot: x.key }),
      }));
      await notify(T, 'family', { title: `${label(T)}${what}的藥漏服`, body: `${time} 的藥超過 ${d.settings.graceMin} 分鐘仍未服用。`, kind: 'missed', slot: x.key, tag: `missed-${k}-${x.key}` });
      await notify(T, 'elder', { title: `${what}的藥還沒吃`, body: '已經通知家人。要不要補吃，請先問家人或藥師。', kind: 'missed', slot: x.key, tag: `dose-${T.meta.accessKey.slice(0, 8)}-${k}-${x.key}` });
      continue;
    }

    // 家屬「還沒吃」：吃藥時間＋再提醒分鐘數，只發一次（看今天的事件紀錄，伺服器重開也不會重發）
    const elapsed = now.getTime() - dueAt.getTime();
    if (elapsed >= repeatMs && !(d.events || []).some((e) => e.type === 'late' && e.slot === x.key && dateKey(new Date(e.at)) === k)) {
      commit(T, (dd) => ({ ...dd, events: addEvent(dd.events, { type: 'late', slot: x.key }) }));
      await notify(T, 'family', { title: `${label(T)}${what}的藥還沒吃`, body: `${time} 的藥時間已到 ${repeatMinOf(d)} 分鐘，尚未服用，長輩的手機正在再次提醒。`, kind: 'info', tag: `late-${k}-${x.key}` });
    }

    // 長輩：第幾輪（從吃藥時間起，每 repeatMin 分鐘一輪）
    const round = Math.floor(elapsed / repeatMs) + 1;
    const sn = d.snooze?.[x.key];
    const snoozing = sn && sn.date === k && sn.until > now.getTime();
    if (snoozing) { stopBurst(T, x.key); st.round = round; continue; }
    if (sn && sn.date === k && sn.until <= now.getTime() && st.snoozeDone !== sn.until) {
      // 「等一下」時間到：響一輪
      st.snoozeDone = sn.until;
      st.round = round;
      startBurst(T, x, k, round);
      continue;
    }
    if (round > st.round) {
      st.round = round;
      // 伺服器剛重開（休眠被叫醒、重新部署）時，這一輪可能已經過了一段時間：
      // 以前會跳過這一輪，長輩就要多等一輪才聽到；現在只要還沒吃、還沒判定漏服，就馬上補響
      startBurst(T, x, k, round);
    }
  }
  await lineMissedSummary(T, k);
  await lineLateFollowup(T, k);
}

// 客戶端改了資料 → 找出需要通知的變化（都只走手機推播）
async function onClientChange(T, prev, next) {
  // App 裡按了「我吃了」：其他手機（長輩的第二台、照顧的人）通知欄的提醒也收掉；藥盒下一次同步就會停
  const day = dateKey();
  Object.entries(next?.logs?.[day] || {}).forEach(([key, r]) => {
    if (r?.status === 'taken' && prev?.logs?.[day]?.[key]?.status !== 'taken') clearDose(T, day, key);
  });
  const prevCalls = new Set((prev?.calls || []).map((c) => c.id));
  for (const c of next.calls || []) {
    if (prevCalls.has(c.id) || c.ack) continue;
    await notify(T, 'elder', { title: '家人提醒', body: '家人傳了一則提醒給您。', enc: c.enc, kind: 'call', slot: c.slot || null, callId: c.id, tag: `call-${c.id}` });
  }
  const prevEvents = new Set((prev?.events || []).map((e) => e.id));
  for (const e of next.events || []) {
    if (prevEvents.has(e.id)) continue;
    if (Date.now() - new Date(e.at || 0).getTime() > 15 * 60000) continue;   // 舊事件不再通知
    if (e.type === 'call_ack') await notify(T, 'family', { title: `${label(T)}已確認提醒`, body: '長輩已經看到您的提醒。', enc: e.enc, kind: 'info', tag: `ack-${e.id}` });
    if (e.type === 'refill') {
      // LINE 一天最多一則（同時有好幾種藥快吃完，不要洗版）；不寫藥名
      const day = dateKey();
      const line = T.refillLineDay !== day ? `【需要補藥】${label(T)}\n有藥快吃完或該回診領藥了，請打開 App 看是哪一種藥，補好後按「開始補藥流程」。` : null;
      if (line) T.refillLineDay = day;
      await notify(T, 'family', { title: `${label(T)}需要補藥`, body: '有藥快吃完或該領藥了，請打開 App 查看。', enc: e.enc, kind: 'info', tag: `refill-${e.id}` }, line ? { line } : {});
    }
    // 補藥流程完成：告訴其他家人「今天誰補好藥了、可以吃到幾號」（不寫藥名）
    if (e.type === 'refill_done' && e.until !== undefined) {
      const who = e.by || '家人';
      const until = e.until ? `，可以吃到 ${Number(e.until.slice(5, 7))}/${Number(e.until.slice(8, 10))}` : '';
      await notify(T, 'family', { title: `${label(T)}補好藥了`, body: `${who}補好藥了${until}`, kind: 'info', tag: `refilled-${e.id}` }, { line: `【補好藥了】${label(T)}\n今天${who}補好藥了${until}。` });
    }
  }
}

function ackCall(T, callId, took) {
  const c = (T.store.data?.calls || []).find((x) => !x.ack && (!callId || x.id === callId));
  if (!c) return null;
  commit(T, (d) => ({
    ...d,
    calls: d.calls.map((x) => (x.id === c.id ? { ...x, ack: true, ackAt: new Date().toISOString(), took } : x)),
    events: addEvent(d.events, { type: 'call_ack', enc: c.enc }),
  }));
  notify(T, 'family', { title: `${label(T)}已確認提醒`, body: '長輩已經看到您的提醒。', enc: c.enc, kind: 'info', tag: `ack-${c.id}` });
  if (took && c.slot) markTaken(T, c.slot, 'line');
  return c;
}

function todaySummary(T) {
  const d = T.store.data;
  if (!d?.settings) return '尚無資料';
  const k = dateKey();
  const lines = allDoses(d, k).map((x) => {
    const r = doseRec(d.logs, k, x);
    const st = r?.status === 'taken' ? `已服用 ${fmtTime(r.at)}` : r?.status === 'missed' ? '漏服' : nowMin() >= toMin(x.time) ? '尚未服用' : '還沒到';
    return `${doseLabel(x)} ${x.time}：${st}`;
  });
  return lines.length ? lines.join('\n') : '今天沒有要吃的藥';
}

// ---------- LINE webhook ----------
const HELP_BIND = '長輩請傳：綁定長輩 綁定碼\n家屬請傳：綁定家屬 綁定碼\n（綁定碼在家屬版 App 的「設定」頁；照顧好幾位長輩，就每位各傳一次）';
// 傳「說明」時的完整教學
const HELP_FULL = [
  '【用藥小幫手 使用說明】',
  '',
  '▍如何綁定（第一次使用）',
  '1. 先拿到綁定碼（6 位數字）：在家屬版 App「設定 → 手機通知」，或問幫忙設定的家人',
  '2. 在這裡傳訊息：',
  '　長輩傳：綁定長輩 123456',
  '　家屬傳：綁定家屬 123456',
  '　（123456 換成您的綁定碼，中間空格可有可無）',
  '3. 收到「綁定成功」就完成了',
  '・照顧好幾位長輩：每位長輩的綁定碼各傳一次「綁定家屬 綁定碼」',
  '',
  '▍綁定後可以做什麼',
  '・長輩：吃完藥傳「我吃了」記錄；傳「今天」看今天吃了沒',
  '・家屬：長輩漏服藥時會收到 LINE 通知；傳「今天」看長輩今天的狀況',
  '・每天的吃藥提醒會用手機的「用藥小幫手」App 通知',
  '',
  '▍有通知但沒有聲音？',
  '・手機要在「響鈴」模式（不是震動或靜音）',
  '・「通知」音量要打開，勿擾模式要關閉',
  '',
  '▍申請新增長輩（第一次使用、還沒有綁定碼）',
  '・傳「申請 長輩代稱」，例如：申請 王家阿嬤',
  '・代稱會出現在通知上，請不要用全名',
  '・管理者核准後，會用 LINE 把開通連結傳給您；開通時可以選擇漏服時也用 LINE 通知您',
  '',
  '▍如何解除綁定',
  '・傳「解除綁定」：全部解除，之後不會再收到 LINE 通知',
  '・傳「解除綁定 123456」：只解除這一位長輩',
  '・直接封鎖這個帳號，也會自動解除',
  '',
  '▍隱私與免責',
  '・傳「隱私」查看隱私說明與免責聲明',
  '',
  '想再看一次，傳「說明」就好。',
].join('\n');
const isApplyHelp = (t) => /^(申請|新增長輩|申請長輩|新增)$/.test(t);
const isHelp = (t) => /^(說明|使用說明|幫助|help|\?|？|教學|怎麼用|如何使用|綁定|如何綁定|怎麼綁定|綁定說明|解除|如何解除|怎麼解除|解除說明)$/i.test(t);
const HELP_QUICK = ['說明'];
async function handleLine(events) {
  for (const ev of events || []) {
    const userId = ev.source?.userId;
    if (!userId) continue;
    const mine = lineUsers.filter((u) => u.userId === userId && tenants.has(u.elderId));
    if (ev.type === 'follow') {
      await lineReply(ev.replyToken, `歡迎使用用藥小幫手！\n\n${HELP_FULL}\n\n使用本服務（綁定或申請）即表示您同意隱私說明與免責聲明：\n${privacyUrl()}`, HELP_QUICK);
      continue;
    }
    // 管理者在 LINE 上按「核准／拒絕」
    if (ev.type === 'postback') {
      const pm = String(ev.postback?.data || '').match(/^req:(approve|reject):([\w-]+)$/);
      if (!pm) continue;
      if (!fileCfg.adminLineUsers.includes(userId)) { await lineReply(ev.replyToken, '只有管理者可以核准申請。'); continue; }
      const r = requests.find((x) => x.id === pm[2]);
      if (!r || r.status !== 'pending') { await lineReply(ev.replyToken, '這筆申請已經處理過了。'); continue; }
      if (pm[1] === 'approve') { const out = await approveRequest(r); await lineReply(ev.replyToken, `已核准「${r.label}」，開通碼 ${out.code}${out.lineSent ? '，已用 LINE 傳給申請人。' : '。LINE 傳送失敗，請把開通碼直接告訴申請人。'}`); }
      else { await rejectRequest(r, ''); await lineReply(ev.replyToken, `已拒絕「${r.label}」，已通知申請人。`); }
      continue;
    }
    // 封鎖或刪除官方帳號 → 自動解除所有綁定
    if (ev.type === 'unfollow') {
      if (mine.length) { lineUsers = lineUsers.filter((u) => u.userId !== userId); saveLine(); console.log('LINE：有人封鎖官方帳號，已解除綁定'); }
      continue;
    }
    if (ev.type !== 'message' || ev.message?.type !== 'text') continue;
    const t = String(ev.message.text || '').replace(/\s+/g, '');

    if (/^(隱私|隱私權|隱私說明|隱私政策|免責|免責聲明|條款|使用條款|個資)$/.test(t)) {
      await lineReply(ev.replyToken, PRIVACY_SHORT(), HELP_QUICK);
      continue;
    }
    if (isHelp(t)) {
      const bound = mine.map((u) => `・${label(tenants.get(u.elderId))}（${u.role === 'elder' ? '長輩本人' : '家屬'}）`);
      await lineReply(ev.replyToken, HELP_FULL + (bound.length ? `\n\n您目前綁定：\n${bound.join('\n')}` : '\n\n您目前還沒有綁定。'), HELP_QUICK);
      continue;
    }

    // 管理者綁定：收到新申請時用 LINE 通知
    const adminBind = t.match(/^綁定管理者(\d{8})$/);
    if (adminBind) {
      if (adminBind[1] !== fileCfg.adminLineCode) { await lineReply(ev.replyToken, '管理者綁定碼不正確。'); continue; }
      if (!isAdminLine(userId)) { fileCfg.adminLineUsers.push(userId); saveAdminLine(); }
      await lineReply(ev.replyToken, '已綁定為管理者。有人在 LINE 申請開通時會通知您，可以直接在 LINE 上按「核准」或「拒絕」。\n不想再收管理通知，傳「解除管理者」。');
      continue;
    }
    if (t === '解除管理者') {
      fileCfg.adminLineUsers = fileCfg.adminLineUsers.filter((u) => u !== userId); saveAdminLine();
      await lineReply(ev.replyToken, '已解除管理者通知。');
      continue;
    }

    // 申請新增長輩：「申請 王家阿嬤」
    if (isApplyHelp(t)) {
      await lineReply(ev.replyToken, '要申請新增長輩，請傳「申請」加上長輩的代稱，例如：\n申請 王家阿嬤\n\n代稱會出現在通知上，請不要用全名。管理者核准後，會用 LINE 把開通連結傳給您。', HELP_QUICK);
      continue;
    }
    const apply = t.match(/^(?:申請|新增長輩|申請長輩)[:：]?(.{1,20})$/);
    if (apply) {
      const lbl = cleanLabel(apply[1]);
      const mine2 = requests.filter((r) => r.userId === userId && r.status === 'pending');
      if (mine2.length) { await lineReply(ev.replyToken, `您申請的「${mine2[0].label}」還在等管理者核准，核准後會用 LINE 通知您。`); continue; }
      if (requests.filter((r) => r.status === 'pending').length >= 50) { await lineReply(ev.replyToken, '目前申請的人很多，請稍後再試。'); continue; }
      const r = { id: 'r' + crypto.randomBytes(4).toString('hex'), userId, label: lbl, at: new Date().toISOString(), status: 'pending' };
      requests.push(r);
      requests = requests.slice(-300);
      saveRequests();
      console.log(`LINE 申請：新增長輩「${lbl}」`);
      await lineReply(ev.replyToken, `已收到您的申請：「${lbl}」。\n管理者核准後，會用 LINE 把開通連結傳給您，請稍候。\n\n送出申請即表示您已閱讀並同意隱私說明與免責聲明：\n${privacyUrl()}\n（為長輩申請時，請先向長輩說明並取得同意）`);
      const pb = (l, act) => ({ type: 'action', action: { type: 'postback', label: l, data: `req:${act}:${r.id}`, displayText: `${l}「${lbl}」` } });
      await Promise.all(fileCfg.adminLineUsers.map((to) => lineCall('/v2/bot/message/push', { to, messages: [{ type: 'text', text: `【新申請】有人申請開通「${lbl}」\n直接按下面的「核准」或「拒絕」，也可以到管理頁處理：\n${cfg.publicUrl || ''}/admin`, quickReply: { items: [pb('核准', 'approve'), pb('拒絕', 'reject')] } }] })));
      continue;
    }

    const bind = t.match(/^綁定(長輩|家屬)(\d{6})$/);
    if (bind) {
      const T = [...tenants.values()].find((x) => x.meta.bindCode === bind[2]);
      if (!T) { await lineReply(ev.replyToken, '綁定碼不正確，請到家屬版 App「設定 → 手機通知」確認 6 位數字。\n需要教學請傳「說明」。', HELP_QUICK); continue; }
      const role = bind[1] === '長輩' ? 'elder' : 'family';
      // 一個 LINE 帳號只能當一位長輩；當家屬可以同時照顧好幾位
      lineUsers = lineUsers.filter((u) => !(u.userId === userId && (u.elderId === T.meta.id || (role === 'elder' && u.role === 'elder'))));
      lineUsers.push({ userId, role, elderId: T.meta.id, at: new Date().toISOString() });
      saveLine();
      await lineReply(ev.replyToken, role === 'elder'
        ? '綁定成功！吃完藥可以回覆「我吃了」記錄，想看今天的狀況回覆「今天」。吃藥提醒會用手機的「用藥小幫手」App 通知您。'
        : `綁定成功！${label(T)}漏服藥時，會用 LINE 通知您。\n照顧其他長輩、或想解除綁定，請傳「說明」；隱私說明與免責聲明請傳「隱私」。`, role === 'elder' ? ['我吃了', '今天', '說明'] : ['今天', '說明']);
      continue;
    }

    const unbind = t.match(/^解除綁定(\d{6})?$/);
    if (unbind) {
      if (!mine.length) { await lineReply(ev.replyToken, '您目前沒有綁定喔。'); continue; }
      if (unbind[1]) {
        const T = [...tenants.values()].find((x) => x.meta.bindCode === unbind[1]);
        const had = T && mine.some((u) => u.elderId === T.meta.id);
        if (!had) { await lineReply(ev.replyToken, '找不到這個綁定碼的綁定。'); continue; }
        lineUsers = lineUsers.filter((u) => !(u.userId === userId && u.elderId === T.meta.id));
        saveLine();
        await lineReply(ev.replyToken, `已解除「${label(T)}」的綁定。`);
      } else {
        lineUsers = lineUsers.filter((u) => u.userId !== userId);
        saveLine();
        await lineReply(ev.replyToken, '已解除全部綁定，之後不會再用 LINE 通知您。想重新綁定時，再傳「綁定長輩 綁定碼」或「綁定家屬 綁定碼」。');
      }
      continue;
    }
    if (!mine.length) { await lineReply(ev.replyToken, `請先綁定：\n${HELP_BIND}\n\n還沒有綁定碼？傳「申請 長輩代稱」（例如：申請 王家阿嬤），管理者核准後會傳給您。\n完整教學請傳「說明」。`, HELP_QUICK); continue; }

    const asElder = mine.find((u) => u.role === 'elder');
    const elderT = asElder && tenants.get(asElder.elderId);
    const familyTs = mine.filter((u) => u.role === 'family').map((u) => tenants.get(u.elderId));
    if (/^(我吃了|吃了|吃過了|已服用|已經吃了)$/.test(t)) {
      if (!elderT) { await lineReply(ev.replyToken, '「我吃了」要由長輩的 LINE 傳送喔。'); continue; }
      const pending = (elderT.store.data?.calls || []).find((x) => !x.ack && x.slot);
      if (pending) ackCall(elderT, pending.id, true);
      const dd = elderT.store.data;
      const x0 = pending ? null : findDueDose(dd);
      const before = pending ? resolveDoseKey(dd, pending.slot) : x0 && x0.key;
      if (pending) ackCall(elderT, pending.id, true);   // 會順便記錄那一杯
      const key = pending ? before : x0 && markTaken(elderT, x0.key, 'line');
      const x = key && allDoses(elderT.store.data).find((y) => y.key === key);
      if (x) await lineReply(ev.replyToken, `好的，已經記錄${doseLabel(x)}的藥了。`);
      else await lineReply(ev.replyToken, '現在沒有需要吃的藥喔。');
    } else if (t === '知道了') {
      const c = elderT ? ackCall(elderT, null, false) : null;
      await lineReply(ev.replyToken, c ? '好的，已經告訴家人。' : '目前沒有新的提醒。');
    } else if (/^(今天|查詢|狀態)$/.test(t)) {
      const parts = [];
      if (elderT) parts.push(`今天的用藥：\n${todaySummary(elderT)}`);
      familyTs.forEach((T) => parts.push(`【${label(T)}】\n${todaySummary(T)}`));
      await lineReply(ev.replyToken, parts.join('\n\n'));
    } else {
      await lineReply(ev.replyToken, elderT
        ? '吃完藥回覆「我吃了」，想看今天的狀況回覆「今天」。\n如何綁定、解除，請傳「說明」。'
        : '回覆「今天」可查看長輩今天的用藥狀況。\n如何綁定、解除，請傳「說明」。', elderT ? ['我吃了', '今天', '說明'] : ['今天', '說明']);
    }
  }
}

// ---------- 處方箋 AI 辨識（Gemini，照片只轉送、不儲存） ----------
// 降低幻覺的設計：AI 只負責「抄字」——逐行抄下照片文字，每種藥附上照片上的原文（藥名、用法、天數）。
// 一天幾次、飯前飯後、每次幾顆由 App 用固定規則從原文判斷，AI 的解讀只拿來比對。
const RX_PROMPT = `你是逐字抄寫員。照片是台灣的處方箋或藥袋。
規則：
1. lines：由上而下，逐行抄下照片上看得到的文字，一字不改，不要翻譯、不要補字、不要摘要。看不清楚的字用「□」代替。
2. medications：照片上「每一種藥」一筆。只能使用照片上真的有的文字：
   - name：照片上印的藥名（可含含量），照抄。
   - nameEvidence：藥名所在那一行的原文，照抄。
   - usageEvidence：「用法／用法用量／Instruction」欄位或該藥用法的原文，照抄（例如「口服 每晚使用 每次1粒」）。照片上沒有就填空字串。
   - daysEvidence：寫天數的原文（例如「天數 30天」「共14天」），沒有就填空字串。
   - quantityEvidence：寫這種藥總共給多少的原文（例如「總量 84粒」「總量 666 ML」「數量 28」），沒有就填空字串。
   - freq：依 usageEvidence 判斷的代碼 QD／QAM／QN／HS／BID／TID／QID／QOD／QW／PRN；原文看不出來就填空字串。
3. 絕對不要根據藥名、病名或常識推測用法。照片上沒有寫的資訊一律留空。
4. 如果照片不是處方箋或藥袋，medications 回傳空陣列。`;
const RX_SCHEMA = {
  type: 'OBJECT',
  properties: {
    lines: { type: 'ARRAY', items: { type: 'STRING' } },
    medications: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' }, nameEvidence: { type: 'STRING' }, usageEvidence: { type: 'STRING' },
          daysEvidence: { type: 'STRING' }, quantityEvidence: { type: 'STRING' }, freq: { type: 'STRING' },
        },
        required: ['name', 'nameEvidence', 'usageEvidence', 'daysEvidence', 'freq'],
      },
    },
  },
  required: ['lines', 'medications'],
};
async function parsePrescriptionAI(imageB64, mime) {
  const r = await fetch(`${cfg.geminiApi}/v1beta/models/${cfg.geminiModel}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.geminiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: RX_PROMPT }, { inline_data: { mime_type: mime, data: imageB64 } }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: RX_SCHEMA, temperature: 0 },
    }),
    signal: AbortSignal.timeout(60000),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || `Gemini 錯誤 ${r.status}`);
  const text = j.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('') || '';
  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { throw new Error('AI 回傳格式不正確'); }
  const str = (v, n) => String(v || '').slice(0, n);
  const meds = (parsed.medications || []).filter((m) => m && m.name).slice(0, 20).map((m) => ({
    name: str(m.name, 80), nameEvidence: str(m.nameEvidence, 120), usageEvidence: str(m.usageEvidence, 160),
    daysEvidence: str(m.daysEvidence, 40), quantityEvidence: str(m.quantityEvidence, 40), freq: str(m.freq, 4).toUpperCase(),
  }));
  const lines = (parsed.lines || []).map((l) => str(l, 200)).slice(0, 120);
  return { medications: meds, lines };
}

// ---------- 藥品辨識服務（drug-info-agent /vision）：回傳藥品品項、用法、注意事項、外觀 ----------
// 對方的欄位名稱可能不同，這裡盡量都認得，整理成 App 用的格式；辨識結果一定要再由人逐項確認才會匯入
const pickStr = (o, keys, n = 200) => {
  for (const k of keys) {
    const v = o?.[k];
    if (v === undefined || v === null || v === '' || v === '-') continue;
    const t = Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? Object.values(x || {}).join(' ') : x)).join('、') : typeof v === 'object' ? Object.values(v).filter((x) => typeof x === 'string' || typeof x === 'number').join(' ') : String(v);
    if (t.trim()) return t.trim().slice(0, n);
  }
  return '';
};
function normVisionResult(j) {
  const unwrap = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : null);
  const root = unwrap(j?.data) || unwrap(j?.result) || unwrap(j?.output) || j;
  const cands = [root, j].flatMap((o) => (Array.isArray(o) ? [o] : o ? [o.medications, o.meds, o.drugs, o.items, o.results, o.medicines, o.drug_list, o.drugList, o.prescriptions, o.data] : []));
  const list = cands.find(Array.isArray) || [];
  // drug-info-agent 查不到時會填的預設字，不當成資料
  const PLACEHOLDER = /^(依醫師處方使用|詳見藥袋標示|依醫囑|-|未命名藥品)$/;
  const real = (t) => (PLACEHOLDER.test(String(t || '').trim()) ? '' : t);
  // 外觀：只取文字（顏色、形狀、刻字），不要網址
  const lookOf = (a) => (a && typeof a === 'object' ? Object.entries(a).filter(([k, v]) => (typeof v === 'string' || typeof v === 'number') && !/url|image|img|src/i.test(k) && !/^https?:/i.test(String(v))).map(([, v]) => String(v).trim()).filter(Boolean).join(' ').slice(0, 120) : '');
  const meds = list.filter((m) => m && typeof m === 'object').slice(0, 20).map((m) => {
    const name = pickStr(m, ['drug_name_zh', 'drug_name_en', 'name', 'drug_name', 'drugName', 'name_zh', 'nameZh', 'zh_name', 'chinese_name', '藥名', '品名', '藥品名稱', '商品名', 'brand_name', 'brandName', 'name_en', 'english_name', 'en_name'], 80);
    const usage = pickStr(m, ['raw_instruction', 'usage', 'usageEvidence', 'directions', 'sig', 'instruction', 'instructions', '用法', '用法用量', 'how_to_take', 'administration', 'dosage_instructions'], 200);
    const dose = pickStr(m, ['dosage_per_time', 'dose', 'dosage', 'per_dose', 'perDose', '劑量', '每次', '每次用量', 'amount'], 40);
    const freq = pickStr(m, ['frequency_code', 'frequency_text', 'frequency', 'freq', '頻次', '頻率', '次數', 'times_per_day'], 40);
    const meal = pickStr(m, ['timing_text', 'meal', 'timing', 'meal_timing', '服用時間', '飯前飯後', 'when'], 40);
    const days = pickStr(m, ['duration_days', 'days', 'duration', '天數', '日數', 'days_supply', 'total_days'], 40);
    return {
      source: 'vision', name,
      nameEvidence: pickStr(m, ['nameEvidence', 'raw_name', 'original_name', 'raw', 'raw_instruction'], 120) || name,
      usageEvidence: [usage, ...[dose, freq, meal].filter((x) => x && !usage.includes(x))].filter(Boolean).join(' ').slice(0, 240),
      daysEvidence: days, dose, freqText: freq, mealText: meal,
      quantityEvidence: pickStr(m, ['total_quantity', 'quantity', 'qty', 'total', 'totalQuantity', 'amount_total', '總量', '數量'], 40),
      notes: real(pickStr(m, ['notes', 'note', 'precautions', 'precaution', 'cautions', 'caution', 'warnings', 'warning', 'attention', 'side_effects', 'sideEffects', '注意事項', '警語', '副作用'], 300)),
      look: lookOf(m.appearance) || pickStr(m, ['look', 'shape_color', 'shapeColor', '外觀', 'imprint', 'description'], 120),
      ingredient: real(pickStr(m, ['ingredient', 'ingredients', 'generic_name', 'genericName', '成分', '主成分', '學名'], 120)),
      licenseNo: pickStr(m, ['lic_id', 'license', 'licenseNo', 'license_no', 'permit', 'permit_no', '許可證字號'], 40),
      indication: real(pickStr(m, ['indication', 'indications', 'purpose', 'use', '適應症', '用途'], 160)),
    };
  }).filter((m) => m.name);
  const rawText = typeof root?.raw_text === 'string' ? root.raw_text : typeof root?.text === 'string' ? root.text : typeof root?.ocr_text === 'string' ? root.ocr_text : '';
  const lines = (Array.isArray(root?.lines) ? root.lines.map(String) : rawText.split('\n')).filter(Boolean).map((l) => l.slice(0, 200)).slice(0, 120);
  return { medications: meds, lines, source: 'vision' };
}
let visionForm = null;   // 記住對方要哪一種格式（JSON 或上傳檔案），之後只送一次，不浪費對方的次數
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function parseVision(imageB64, mime) {
  const call = async (asForm) => {
    let body; const headers = { Accept: 'application/json' };
    if (asForm) {
      body = new FormData();
      body.append('file', new Blob([Buffer.from(imageB64, 'base64')], { type: mime }), 'prescription.jpg');
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify({ image: imageB64, image_base64: imageB64, mime, mime_type: mime });
    }
    const r = await fetch(cfg.visionUrl, { method: 'POST', headers, body, signal: AbortSignal.timeout(90000) });
    const t = await r.text();
    let j = null; try { j = JSON.parse(t); } catch (e) {}
    return { r, j, t };
  };
  let form = visionForm === true;
  let { r, j, t } = await call(form);
  if (!r.ok && visionForm === null && [400, 405, 415, 422].includes(r.status)) { form = true; ({ r, j, t } = await call(true)); }   // 對方要的是上傳檔案（multipart）
  // 429 太多請求：照對方說的秒數（最多 20 秒）等一下，再試一次
  if (r.status === 429 || r.status === 503) {
    const wait = Math.min(20, Math.max(3, Number(r.headers.get('retry-after')) || 8));
    console.warn(`藥品辨識服務 ${r.status}，${wait} 秒後再試一次`);
    await sleep(wait * 1000);
    ({ r, j, t } = await call(form));
  }
  if (r.ok) visionForm = form;
  if (!r.ok) {
    const why = j?.error || j?.detail || j?.message || (!j && t ? t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '');
    const hint = r.status === 429 ? '辨識服務太忙或用量到上限，請過一兩分鐘再試' : r.status === 503 || r.status === 502 ? '辨識服務還沒醒或暫時故障，請過一分鐘再試' : '';
    console.warn(`藥品辨識服務錯誤 ${r.status}：${String(typeof why === 'string' ? why : JSON.stringify(why)).slice(0, 300)}`);
    throw new Error(`${hint || '藥品辨識服務錯誤'}（${r.status}${why ? `：${String(typeof why === 'string' ? why : JSON.stringify(why)).slice(0, 80)}` : ''}）`);
  }
  if (!j) throw new Error(`藥品辨識服務回傳的不是 JSON：${t.slice(0, 80)}`);
  // 對方自己讀不出照片上的字（need_client_ocr）：有 Google 雲端辨識就先把字讀出來，只送文字過去請它判讀
  if (j.ok === false && j.need_client_ocr && googleocr.ready()) {
    try {
      const g = await googleocr.recognize(imageB64, mime);
      const text = String(g?.text || g || '').trim();
      if (text) {
        const r2 = await fetch(cfg.visionUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ocr_text: text }), signal: AbortSignal.timeout(90000) });
        const j2 = await r2.json().catch(() => null);
        if (r2.ok && j2 && j2.ok !== false) { const out2 = normVisionResult(j2); if (out2.medications.length) return out2; }
      }
    } catch (e) { console.warn('藥品辨識服務（送文字）失敗', e.message); }
  }
  if (j.ok === false) throw new Error(`藥品辨識服務：${String(j.error || '辨識不出來').slice(0, 80)}`);   // 交給下一個方法（Gemini）
  const out = normVisionResult(j);
  if (!out.medications.length) console.warn('藥品辨識服務沒有回傳藥品，原始回應開頭：', t.slice(0, 300));
  return out;
}
// 拍處方箋／藥袋：先用藥品辨識服務，失敗再用 Gemini（有設定的話）
async function parseRx(imageB64, mime) {
  let err = null;
  if (cfg.visionUrl) {
    try { return await parseVision(imageB64, mime); } catch (e) { err = e; console.warn('藥品辨識服務失敗', e.message); }
  }
  if (cfg.geminiKey) return parsePrescriptionAI(imageB64, mime);
  throw err || new Error('伺服器沒有設定藥品辨識服務');
}

// ---------- Google 雲端辨識：照片 → 文字（每個家庭每天最多 60 張；授權失效時用 LINE 通知管理者，一天一次） ----------
const ocrDaily = new Map();
let ocrExpiredLineDay = '';
async function googleOcr(key, imageB64, mime) {
  const day = dateKey();
  const k = `${day}|${key}`;
  const n = (ocrDaily.get(k) || 0) + 1;
  if (n > 60) throw Object.assign(new Error('今天拍照辨識的次數太多了，明天再試'), { status: 429 });
  ocrDaily.set(k, n);
  if (ocrDaily.size > 5000) for (const kk of ocrDaily.keys()) if (!kk.startsWith(day)) ocrDaily.delete(kk);
  try { return await googleocr.recognize(imageB64, mime); }
  catch (e) {
    if (e.expired && ocrExpiredLineDay !== day && cfg.lineToken && fileCfg.adminLineUsers.length) {
      ocrExpiredLineDay = day;
      try { await Promise.all(fileCfg.adminLineUsers.map((to) => lineCall('/v2/bot/message/push', { to, messages: [lineText(`【Google 雲端辨識授權失效】\n拍照辨識暫時改用手機本機辨識。\n請到這裡重新授權：${cfg.publicUrl || ''}/api/google/auth?admin=（管理密碼）`)] }))); } catch (err) {}
    }
    throw e;
  }
}

// ---------- 專業人員協助設定：一次性暫存（只存在記憶體，內容是手機加密過的，伺服器解不開） ----------
// 個案開代碼 → 10 分鐘內要被掃；被掃到後延長到 60 分鐘讓專業人員設定；傳回的設定被個案取走就刪除
const ASSIST_SCAN_MS = 10 * 60000;
const ASSIST_WORK_MS = 60 * 60000;
// 有設 Upstash 時存在 Upstash（Render 重開、重新部署也不會讓 QR 碼失效），沒設時只存在記憶體
const assists = new Map();
const BOOT_AT = Date.now();
function assistSweep() { const now = Date.now(); for (const [k, a] of assists) if (a.expires < now) assists.delete(k); }
async function assistGet(sid) {
  assistSweep();
  if (storage.enabled) {
    try { const a = await storage.kvGet('assist:' + sid); if (a && a.expires >= Date.now()) { assists.set(sid, a); return a; } if (a === null) { assists.delete(sid); return null; } }
    catch (e) { console.warn('協助代碼讀取失敗（改用記憶體）', e.message); }
  }
  return assists.get(sid) || null;
}
async function assistPut(sid, a) {
  assists.set(sid, a);
  if (storage.enabled) { try { await storage.kvSet('assist:' + sid, a, a.expires - Date.now()); } catch (e) { console.warn('協助代碼儲存失敗（只存在記憶體）', e.message); } }
}
async function assistDel(sid) {
  assists.delete(sid);
  if (storage.enabled) { try { await storage.kvDel('assist:' + sid); } catch (e) {} }
}
// ---------- 掃碼加入（不用密碼）：邀請的手機開一個一次性代碼，對方掃碼或輸入 6 位數字，邀請的人按同意 ----------
// 兩支手機各產生一組臨時金鑰（ECDH），鑰匙用它加密後才經過伺服器；伺服器只轉交，看不懂內容。
// 兩邊畫面會顯示同一組 4 位數字，讓邀請的人核對是不是同一支手機。
const JOIN_MS = 10 * 60000;
const JOIN_REMOTE_MS = 24 * 3600000;
const joins = new Map();
function joinSweep() { const now = Date.now(); for (const [k, a] of joins) if (a.expires < now) joins.delete(k); }
async function joinGet(sid) {
  joinSweep();
  if (storage.enabled) {
    try { const a = await storage.kvGet('join:' + sid); if (a && a.expires >= Date.now()) { joins.set(sid, a); return a; } if (a === null) { joins.delete(sid); return null; } }
    catch (e) { console.warn('加入代碼讀取失敗（改用記憶體）', e.message); }
  }
  return joins.get(sid) || null;
}
async function joinPut(a) {
  joins.set(a.sid, a);
  if (storage.enabled) {
    try { await storage.kvSet('join:' + a.sid, a, a.expires - Date.now()); await storage.kvSet('joincode:' + a.code, { sid: a.sid }, a.expires - Date.now()); }
    catch (e) { console.warn('加入代碼儲存失敗（只存在記憶體）', e.message); }
  }
}
async function joinDel(a) {
  joins.delete(a.sid);
  if (storage.enabled) { try { await storage.kvDel('join:' + a.sid); await storage.kvDel('joincode:' + a.code); } catch (e) {} }
}
async function joinFind(c) {
  const k = String(c || '').trim();
  if (/^[A-Za-z0-9_-]{16,64}$/.test(k)) return joinGet(k);
  if (!/^\d{6}$/.test(k)) return null;
  joinSweep();
  for (const a of joins.values()) if (a.code === k) return a;
  if (storage.enabled) { try { const r = await storage.kvGet('joincode:' + k); if (r?.sid) return joinGet(r.sid); } catch (e) {} }
  return null;
}
const cleanShort = (v, n) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const okPub = (v) => typeof v === 'string' && /^[A-Za-z0-9+/=_-]{60,200}$/.test(v);
async function handleJoinPublic(req, res, p) {
  const ip = clientIp(req);
  if (inviteBlocked(ip)) return send(res, 429, { error: '試太多次了，請 1 小時後再試' });
  if (p === '/api/join/hello' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const a = await joinFind(body.c);
    if (!a) { inviteFail(ip); return send(res, 404, { error: '代碼不對或已經失效，請對方重新產生一次' }); }
    if (a.state !== 'open') return send(res, 409, { error: '這個代碼已經有別的手機在用了，請對方重新產生一次' });
    if (!okPub(body.pub)) return send(res, 400, { error: '這支手機的瀏覽器太舊，沒辦法加入' });
    a.state = 'hello'; a.jt = randKey() + randKey();
    a.hello = { name: cleanShort(body.name, 20) || '沒有填稱呼', device: cleanShort(body.device, 40), pub: body.pub, at: Date.now() };
    await joinPut(a);
    const T = tenants.get(a.tenant);
    return send(res, 200, { sid: a.sid, jt: a.jt, kind: a.kind, role: a.role, pub: a.pub, label: T ? label(T) : '', expiresAt: a.expires });
  }
  if (p === '/api/join/wait' && req.method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams;
    const a = await joinGet(q.get('sid') || '');
    if (!a || !safeEq(a.jt, q.get('jt'))) return send(res, 404, { error: '這個代碼已經失效，請對方重新產生一次' });
    if (a.state === 'approved') { await joinDel(a); return send(res, 200, { state: 'approved', ct: a.ct, iv: a.iv }); }
    if (a.state === 'rejected') { await joinDel(a); return send(res, 200, { state: 'rejected' }); }
    return send(res, 200, { state: 'waiting', expiresAt: a.expires });
  }
  return send(res, 405, { error: '不支援的方法' });
}
// 找不到代碼時說清楚原因（伺服器剛重開 → 不是時間到）
const assistGone = () => ({ error: (!storage.enabled && Date.now() - BOOT_AT < ASSIST_SCAN_MS) ? '伺服器剛重新啟動，這個 QR 碼不見了，請個案關掉再按一次「請專業人員協助設定」' : '這個 QR 碼已經失效（超過時間、已取消或已經用過），請個案關掉再按一次「請專業人員協助設定」' });
async function handleAssistPublic(req, res, sid, sub) {
  const a = await assistGet(sid);
  if (!a) return send(res, 404, assistGone());
  if (sub === '/status') {
    if (!a.scanned) { a.scanned = true; a.expires = Date.now() + ASSIST_WORK_MS; await assistPut(sid, a); }
    return send(res, 200, { ok: true, expiresAt: a.expires, sent: !!a.payload });
  }
  if (req.method !== 'POST') return send(res, 405, { error: '方法不對' });
  if (sub === '/payload') {
    if (a.payload) return send(res, 409, { error: '這次的設定已經傳過了' });
    const body = await readJsonBody(req);
    if (!isStr(body.iv, 100) || !isStr(body.ct, 400000)) return send(res, 400, { error: '資料格式不對' });
    a.payload = { iv: body.iv, ct: body.ct, at: Date.now() };
    a.expires = Date.now() + ASSIST_SCAN_MS;   // 個案 10 分鐘內要取走
    await assistPut(sid, a);
    return send(res, 200, { ok: true });
  }
  if (sub === '/ocr') {
    if (!googleocr.ready()) return send(res, 503, { error: '伺服器還沒設定 Google 雲端辨識' });
    if (++a.parses > 20) return send(res, 429, { error: '這次協助照太多張了' });
    await assistPut(sid, a);
    const body = await readJsonBody(req);
    if (!body.image) return send(res, 400, { error: '沒有照片' });
    try { return send(res, 200, { text: await googleOcr(`assist:${sid}`, body.image, body.mime || 'image/jpeg'), source: 'google' }); }
    catch (e) { return send(res, e.status || 502, { error: e.message }); }
  }
  if (sub === '/parse') {
    if (!cfg.visionUrl && !cfg.geminiKey) return send(res, 503, { error: '伺服器沒有設定藥品辨識服務' });
    if (++a.parses > 20) return send(res, 429, { error: '這次協助照太多張了' });
    await assistPut(sid, a);
    const body = await readJsonBody(req);
    if (!body.image) return send(res, 400, { error: '沒有照片' });
    try { return send(res, 200, await parseRx(body.image, body.mime || 'image/jpeg')); }
    catch (e) { console.warn('處方箋辨識失敗（協助）', e.message); return send(res, 502, { error: e.message }); }
  }
  return send(res, 404, { error: '找不到' });
}

// ---------- 系統狀態：LINE 本月用量（向 LINE 查詢，快取 10 分鐘） ----------
let quotaCache = { at: 0, data: null };
async function lineQuota() {
  if (!cfg.lineToken) return null;
  if (Date.now() - quotaCache.at < 600000 && quotaCache.data) return quotaCache.data;
  try {
    const get = async (p2) => { const r = await fetch(cfg.lineApi + p2, { headers: { Authorization: `Bearer ${cfg.lineToken}` }, signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`LINE ${r.status}`); return r.json(); };
    const [q, c] = await Promise.all([get('/v2/bot/message/quota'), get('/v2/bot/message/quota/consumption')]);
    quotaCache = { at: Date.now(), data: { limit: q.type === 'limited' ? q.value : null, used: c.totalUsage ?? null } };
  } catch (e) { quotaCache = { at: Date.now(), data: { error: e.message } }; }
  return quotaCache.data;
}
async function systemStatus() {
  const mem = process.memoryUsage();
  return {
    now: new Date().toISOString(),
    startedAt: stats.startedAt,
    uptimeSec: Math.round(process.uptime()),
    lastTickAt: stats.lastTickAt,
    tickMs: cfg.tickMs,
    memoryMB: Math.round(mem.rss / 1048576),
    storage: storage.getStatus(),
    onRender: !!process.env.RENDER,
    push: { enabled: !!webpush },
    today: { day: stats.day, push: stats.push, pushFail: stats.pushFail, line: stats.line, lineFail: stats.lineFail },
    line: cfg.lineToken && cfg.lineSecret ? { enabled: true, quota: await lineQuota() } : { enabled: false },
    elders: tenants.size,
    pendingRequests: requests.filter((r) => r.status === 'pending').length,
  };
}

// ---------- 管理：新增／改代稱／換存取碼／刪除長輩 ----------
function elderSummary(T, base) {
  const k = encodeURIComponent(T.meta.accessKey);
  return {
    id: T.meta.id,
    label: T.meta.label,
    createdAt: T.meta.createdAt,
    bindCode: T.meta.bindCode,
    links: { elder: `${base}/?key=${k}#elder`, family: `${base}/?key=${k}#family` },
    ready: !!T.store.data?.enc,
    push: { elder: T.subs.filter((s) => s.role === 'elder').length, family: T.subs.filter((s) => s.role === 'family').length },
    line: { elder: lineUsers.filter((u) => u.elderId === T.meta.id && u.role === 'elder').length, family: lineUsers.filter((u) => u.elderId === T.meta.id && u.role === 'family').length },
    elderOnline: Date.now() - (T.presence.elderAt || 0) < 60000,
  };
}
function createInvite(note, extra = {}) {
  let code;
  do { code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); } while (invites.some((v) => v.code === code && inviteState(v) === 'new'));
  const now = Date.now();
  const v = { id: randKey(), token: randKey() + randKey(), code, note: cleanLabel(note), at: new Date(now).toISOString(), exp: new Date(now + INVITE_DAYS * 864e5).toISOString(), status: 'new', ...extra };
  invites.unshift(v);
  invites = invites.slice(0, 500);
  saveInvites();
  return v;
}
const inviteSummary = (v, base) => ({
  id: v.id, code: v.code, note: v.note || '', at: v.at, exp: v.exp, status: inviteState(v), usedAt: v.usedAt || '',
  elderId: v.elderId || '', elderLabel: v.elderId && tenants.get(v.elderId) ? label(tenants.get(v.elderId)) : '',
  link: `${base}/start?c=${encodeURIComponent(v.token)}`,
});
// 用連結上的長代碼找（任何狀態），或用 6 位數字找（只找還沒用的）
const findInvite = (c) => {
  const k = String(c || '').trim();
  if (!k) return null;
  return invites.find((v) => safeEq(v.token, k)) || (/^\d{6}$/.test(k) ? invites.find((v) => v.code === k && inviteState(v) === 'new') : null) || null;
};
// 猜開通碼的防護：同一個來源 1 小時最多猜錯 10 次
const inviteFails = new Map();
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim() || 'unknown';
const inviteBlocked = (ip) => { const f = inviteFails.get(ip); return !!f && Date.now() - f.t < 3600000 && f.n >= 10; };
const inviteFail = (ip) => {
  const f = inviteFails.get(ip);
  if (!f || Date.now() - f.t >= 3600000) inviteFails.set(ip, { n: 1, t: Date.now() }); else f.n += 1;
  if (inviteFails.size > 5000) inviteFails.clear();
};
const cleanLabel = (v) => String(v || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20);
function createElder(lbl) {
  const meta = {
    id: newElderId(),
    label: cleanLabel(lbl) || `長輩${elders.length + 1}`,
    accessKey: randKey(),
    bindCode: newBindCode(new Set(elders.map((e) => e.bindCode))),
    createdAt: new Date().toISOString(),
  };
  elders.push(meta);
  saveElders();
  const T = loadTenant(meta);
  writeJSON(storeFile(meta.id), T.store);
  writeJSON(subsFile(meta.id), T.subs);
  return T;
}
function deleteElder(T) {
  T.streams.forEach((s) => { try { s.end(); } catch (e) {} });
  tenants.delete(T.meta.id);
  byKey.delete(T.meta.accessKey);
  elders = elders.filter((e) => e.id !== T.meta.id);
  lineUsers = lineUsers.filter((u) => u.elderId !== T.meta.id);
  saveElders(); saveLine();
  removeJSON(storeFile(T.meta.id));
  removeJSON(subsFile(T.meta.id));
  if (T.box?.token) byBox.delete(T.box.token);
  removeJSON(boxFile(T.meta.id));
}

// ---------- Wi-Fi 智慧藥盒（ESP32） ----------
// 家屬在 App「設定 → Wi-Fi 智慧藥盒」排好燈號（幾排、每排幾格、每格幾顆燈），存到這裡。
// 藥盒每 15 秒來問一次「今天每一格現在是什麼狀態」，按按鈕時回報「吃了」。
// 藥盒只拿得到：燈號配置、今天每一格的狀態（等待／該吃／已吃／漏服／沒藥）與時間，拿不到藥名。
// 每一格對到 App 的哪一次服藥（App.jsx 的 boxColForDose 是同一套規則）：
//   一排有幾格、每一格代表哪一次服藥由家屬排（colDefs：[{ slot, ph }]，ph 空白＝整個時段）
//   欄位寫整個時段 → 那個時段所有的藥；有寫飯前／隨餐／飯後 → 對到那一杯；
//   同一時段沒有剛好的那一欄 → 放到時間在它之後最近的那一欄（隨餐、不限的藥算在飯後那一欄）
const BOX_PRESETS = {
  '4': [{ slot: 'morning', ph: '' }, { slot: 'noon', ph: '' }, { slot: 'evening', ph: '' }, { slot: 'bedtime', ph: '' }],
  '6': ['morning', 'noon', 'evening'].flatMap((k) => [{ slot: k, ph: 'pre' }, { slot: k, ph: 'post' }]),
};
const BOX_PH_ORDER = { pre: 0, with: 1, post: 2 };
const BOX_CODES = { morning: 'Morn', noon: 'Noon', evening: 'Eve', bedtime: 'Bed' };
const boxColForDose = (cols, dose) => {
  const cand = cols.map((c, i) => ({ c, i })).filter((x) => x.c.slot === dose.slot);
  if (!cand.length) return -1;
  const whole = cand.find((x) => !x.c.ph);
  if (whole) return whole.i;
  const p = BOX_PH_ORDER[dose.phase || 'with'];
  const after = cand.filter((x) => BOX_PH_ORDER[x.c.ph] >= p).sort((a, b) => BOX_PH_ORDER[a.c.ph] - BOX_PH_ORDER[b.c.ph])[0];
  return (after || cand.sort((a, b) => BOX_PH_ORDER[b.c.ph] - BOX_PH_ORDER[a.c.ph])[0]).i;
};
const boxColsOf = (box) => (Array.isArray(box?.colDefs) && box.colDefs.length ? box.colDefs : BOX_PRESETS[box?.preset] || []);
const boxColDoses = (d, box, col, day) => { const cols = boxColsOf(box); return dosesForSlot(d, cols[col]?.slot, day).filter((x) => boxColForDose(cols, x) === col); };
// App 送來的 box：{ name, preset, rows:[wday...], counts:[...], gap, cells:[[wday,col,on,first,count]...], total }
function cleanBox(b) {
  if (!b || typeof b !== 'object') return null;
  const okCol = (c) => c && SLOTS.some((x) => x.key === c.slot) && ['', 'pre', 'with', 'post'].includes(c.ph || '') && !(c.slot === 'bedtime' && c.ph);
  const colDefs = Array.isArray(b.colDefs) ? b.colDefs.slice(0, 7).map((c) => ({ slot: c?.slot, ph: c?.ph || '' })) : (BOX_PRESETS[b.preset] || []);
  if (!colDefs.length || !colDefs.every(okCol) || new Set(colDefs.map((c) => c.slot + c.ph)).size !== colDefs.length) return null;
  const cols = colDefs.length;
  const rows = (Array.isArray(b.rows) ? b.rows : []).map(Number).filter((w) => Number.isInteger(w) && w >= 0 && w <= 6);
  const counts = (Array.isArray(b.counts) ? b.counts : []).map(Number);
  if (!rows.length || rows.length > 7 || new Set(rows).size !== rows.length) return null;
  if (counts.length !== cols || counts.some((n) => !Number.isInteger(n) || n < 1 || n > 8)) return null;
  // 由右往左那幾排（第 2、4、6 排）可以有自己的每格燈數（照「第幾欄」排）；沒給就跟第 1 排一樣
  const countsRev = Array.isArray(b.countsRev) ? b.countsRev.map(Number) : null;
  if (countsRev && (countsRev.length !== cols || countsRev.some((n) => !Number.isInteger(n) || n < 1 || n > 8))) return null;
  const gap = Math.max(0, Math.min(50, Number(b.gap) || 0));
  // 每次轉彎各自跳過幾顆（可以不一樣）、燈條開頭先跳過幾顆
  const gaps = Array.isArray(b.gaps) && b.gaps.length === rows.length - 1 ? b.gaps.map((n) => Math.max(0, Math.min(50, Number(n) || 0))) : null;
  const start = Math.max(0, Math.min(50, Number(b.start) || 0));
  const off = new Set((Array.isArray(b.off) ? b.off : []).map(Number));
  // 伺服器自己再算一次 S 型燈號，不直接相信送來的數字
  const cells = [];
  let cur = start;
  rows.forEach((w, r) => {
    const order = [...Array(cols).keys()];
    if (r % 2 === 1) order.reverse();
    order.forEach((c) => { const n = r % 2 === 1 && countsRev ? countsRev[c] : counts[c]; cells.push([w, c, off.has(r * cols + c) ? 0 : 1, cur, n]); cur += n; });
    if (r < rows.length - 1) cur += gaps ? gaps[r] : gap;
  });
  cells.sort((a, b2) => (rows.indexOf(a[0]) * cols + a[1]) - (rows.indexOf(b2[0]) * cols + b2[1]));
  if (cur > 400) return null;
  // 每一格的英文代號與時間（藥盒螢幕只能顯示英文；藥盒連不上伺服器時照這個時間提醒）
  const colInfo = (Array.isArray(b.cols) ? b.cols : []).slice(0, cols).map((c) => ({ c: String(c?.c || '').replace(/[^\w .-]/g, '').slice(0, 10), t: Math.max(0, Math.min(1439, Math.round(Number(c?.t) || 0))) }));
  const name = String(b.name || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);   // 藥盒短名（螢幕顯示）
  return { name, power: b.power === 'usb' ? 'usb' : 'battery', preset: String(b.preset || '').slice(0, 10), colDefs, rows, counts, ...(countsRev ? { countsRev } : {}), gap, ...(gaps ? { gaps } : {}), start, off: [...off].filter((i) => i >= 0 && i < rows.length * cols), cells, total: cur, cols: colInfo.length === cols ? colInfo : [] };
}
// ---------- 上課示範模式 ----------
// 只存在記憶體（不寫檔、不寫服藥紀錄、不發推播）：示範時藥盒照這裡亮，結束或 15 分鐘後自動回到真的狀態。
// 每個人（每個家人）各自一份，所以示範「我」的藥盒，爸爸那邊完全不受影響。
// 步驟：W 等藥盒接上 → R 燈號巡禮 → G 補藥帶路 → A 第一次吃藥（等人按）→ B 第二次吃藥（故意不吃）→ M 漏服 → E 結束
const DEMO_STEPS = ['W', 'R', 'G', 'A', 'P', 'B', 'M', 'E'];   // P＝手機按「我吃了」→ 藥盒停止響、變綠
const DEMO_BUILD = '12/20-d';   // 示範功能版本（App 卡片上會顯示，用來確認 Render 已經是新版）
const DEMO_LEN = { W: 20, R: 24, G: 0, A: 0, P: 0, B: 30, M: 20, E: 8 };   // G、A、P 等人按
const DEMO_ROUNDS = 3;   // 示範忘記吃：提醒 3 次（每次響 5 秒、等 5 秒）都沒吃 → 漏服   // 秒；A 一直等到有人按（按了 6 秒後往下）
const DEMO_MAX_MS = 15 * 60000;
function demoCells(box) {
  // 示範用的那一排：今天那一排（沒有就第 1 排）；第一次吃藥用那排第 1 格，第二次用下一格
  const ncol = boxColsOf(box).length;
  const wd = new Date().getDay();
  let r = box.rows.indexOf(wd);
  if (r < 0) r = 0;
  const rowCells = box.cells.map((c, i) => ({ c, i })).filter((x) => x.i >= r * ncol && x.i < (r + 1) * ncol && x.c[2]).map((x) => x.i);
  const any = box.cells.map((c, i) => (c[2] ? i : -1)).filter((i) => i >= 0);
  const use = rowCells.length >= 3 ? rowCells : any;
  // c1＝按藥盒按鈕那一格、cp＝手機按「我吃了」那一格、c2＝示範忘記吃那一格
  // 補藥示範補 4 格：就是後面吃藥示範用的格子（維他命 C、魚油、鈣片）＋第 4 格
  return { row: r, guide: use.slice(0, 4), c1: use[0] ?? 0, cp: use[1] ?? use[0] ?? 0, c2: use[2] ?? use[1] ?? use[0] ?? 0 };
}
// 照時間往下走；回傳這一刻的畫面（藥盒、電腦、手機都看這個）
function demoFrame(T) {
  const D = T.boxDemo;
  const box = T.box?.layout;
  if (!D || !box) return { on: 0 };
  const now = Date.now();
  if (now - D.start > DEMO_MAX_MS) { T.boxDemo = null; return { on: 0, ended: 'timeout' }; }
  const el = () => ((D.paused || now) - D.stepAt) / 1000;
  // 自動往下一步（可能一次跳好幾步，例如很久沒人來問）
  for (let k = 0; k < 10 && !D.paused; k++) {
    const s = D.step;
    let endAt = null, to = DEMO_STEPS[DEMO_STEPS.indexOf(s) + 1];
    if (s === 'W') endAt = T.boxSeen > D.start ? Math.min(T.boxSeen, D.stepAt + DEMO_LEN.W * 1000) : D.stepAt + DEMO_LEN.W * 1000;
    else if (s === 'G') endAt = D.filled >= D.guide.length ? D.fillDoneAt + 3000 : null;   // 4 格都按了「已補藥」→ 3 秒後開始吃藥提醒
    else if (s === 'A') endAt = D.took1 ? D.took1 + 6000 : null;
    else if (s === 'P') endAt = D.tookP ? D.tookP + 6000 : null;
    else if (s === 'B' && D.took2) { endAt = D.took2 + 6000; to = 'E'; }
    else endAt = D.stepAt + DEMO_LEN[s] * 1000;
    if (endAt === null || now < endAt) break;
    if (s === 'E') { T.boxDemo = null; return { on: 0, ended: 'done' }; }
    demoGo(D, to, endAt);
  }
  // 判定漏服：有開「示範也傳 LINE」→ 傳一次給這個人名下的家屬 LINE（標明是示範；其他家人不會收到）
  if (D.step === 'M' && D.line && !D.lineAt) {
    D.lineAt = now;
    if (!cfg.lineToken) D.lineErr = 'LINE 官方帳號還沒設定（Render 的 LINE 金鑰）';
    else {
      const txt = `【上課示範】⚠ 漏服提醒：示範藥盒「鈣片」提醒 3 次都沒吃，判定漏服。\n（這是上課示範，不是真的漏服）`;
      const want = lineUsers.filter((u) => u.role === 'family' && u.elderId === T.meta.id).length;
      lineLastErr = null;
      lineTo(T, 'family', txt).then((n) => {
        D.lineN = n;
        if (!want) D.lineErr = '這個人名下還沒有綁定家屬 LINE';
        else if (n < want) D.lineErr = `${want} 位家屬只成功 ${n} 位：${lineErrText(lineLastErr)}`;
        console.log(`示範 LINE ${label(T)}：家屬 ${want} 位，成功 ${n} 位${D.lineErr ? `（${D.lineErr}）` : ''}`);
      }).catch((e) => { D.lineErr = e.message; });
    }
  }
  const e = Math.max(0, el());
  const n = box.cells.length;
  const st = Array(n).fill('E');
  let ring = 0;
  const f = { on: 1, id: D.start, line: D.line ? 1 : 0, lineSent: D.lineAt ? 1 : 0, lineN: D.lineN ?? null, lineErr: D.lineErr || '', step: D.step, e: Math.round(e * 10) / 10, paused: D.paused ? 1 : 0, c1: D.c1, cp: D.cp, c2: D.c2, row: D.row, guide: D.guide, took1: D.took1 ? 1 : 0, tookP: D.tookP ? 1 : 0, took2: D.took2 ? 1 : 0, left: Math.round((DEMO_MAX_MS - (now - D.start)) / 1000) };
  if (D.step === 'G') { f.gb = D.guide.slice(D.filled, D.filled + 1); f.gg = D.guide.slice(0, D.filled); }   // 藍燈＝現在要補的那一格；淡綠＝補好的
  f.filled = D.filled || 0;
  f.fillN = D.guide.length;
  if ('APBME'.includes(D.step)) st[D.c1] = D.took1 ? 'T' : D.step === 'A' ? 'A' : 'M';
  if ('PBME'.includes(D.step) && D.cp !== D.c1) st[D.cp] = D.tookP ? 'T' : D.step === 'P' ? 'A' : 'M';
  let rl = 0;                                                            // 這一輪還要響幾秒（藥盒自己計時響滿，不怕網路慢）
  if (D.step === 'A' && !D.took1) { ring = e % 30 < 15 ? 1 : 0; rl = ring ? 15 - (e % 30) : 0; }   // 響 15 秒、停 15 秒，一直到有人按
  if (D.step === 'P' && !D.tookP) { ring = e % 30 < 15 ? 1 : 0; rl = ring ? 15 - (e % 30) : 0; }   // 等手機按「我吃了」：按了藥盒馬上停
  if (D.step === 'B') {
    // 示範忘記吃：第 1 次提醒響 5 秒 → 5 秒沒吃（第 1 次未服用）→ 第 2 次 … → 第 3 次未服用 → 30 秒漏服
    st[D.c2] = 'A';
    const k = Math.min(DEMO_ROUNDS, Math.floor(e / 10) + 1);           // 第幾次提醒
    const inR = e - (k - 1) * 10;                                       // 這一次提醒過了幾秒
    ring = inR < 5 ? 1 : 0;
    rl = ring ? 5 - inR : 0;
    f.ri = k;
    f.rn = DEMO_ROUNDS;
    f.ev = ring ? 'ring' : 'wait';                                      // ring＝正在響；wait＝響完沒人按（第 k 次未服用）
    f.cd = Math.max(1, Math.ceil(ring ? 5 - inR : 10 - inR));
  }
  if (D.step === 'M') st[D.c2] = D.took2 ? 'T' : 'M';
  if (D.step === 'E') st.fill('E');
  f.st = st.join('');
  f.ring = D.paused ? 0 : ring;
  f.rl = D.paused ? 0 : Math.max(0, Math.ceil(rl));
  return f;
}
function demoGo(D, step, stepAt) { D.step = step; D.stepAt = stepAt ?? Date.now(); }
// src：'box'＝藥盒按鈕；'app'＝手機／電腦按「我吃了」
function demoPress(T, src = 'box') {
  const D = T.boxDemo;
  if (!D || D.paused) return 0;
  demoFrame(T);
  if (!T.boxDemo) return 0;
  if (D.step === 'A' && !D.took1) { D.took1 = Date.now(); return 1; }
  if (D.step === 'P' && !D.tookP && src === 'app') { D.tookP = Date.now(); return 1; }   // 這一步示範「手機按」：藥盒按鈕不算
  // B（再提醒）是示範「忘記吃」：這一步按了不算，一定會走到紅燈和漏服通知
  return 0;
}
function demoAct(T, act, opt = {}) {
  const box = T.box?.layout;
  if (!box) return { error: '還沒設定藥盒' };
  const now = Date.now();
  if (act === 'start') {
    const dc = demoCells(box);
    T.boxDemo = { start: now, step: 'W', stepAt: now, paused: 0, filled: 0, fillDoneAt: 0, took1: 0, tookP: 0, took2: 0, line: !!opt.line, ...dc };
    return {};
  }
  const D = T.boxDemo;
  if (!D) return {};
  if (act === 'stop') { T.boxDemo = null; return {}; }
  if (act === 'pause' && !D.paused) D.paused = now;
  if (act === 'resume' && D.paused) { const p = now - D.paused; D.stepAt += p; if (D.took1) D.took1 += p; if (D.tookP) D.tookP += p; if (D.fillDoneAt) D.fillDoneAt += p; if (D.took2) D.took2 += p; D.start += p; D.paused = 0; }
  if (act === 'press') demoPress(T, 'app');
  if (act === 'fill') {                                // 手機按「已補藥」：這一格變綠，換下一格亮藍燈
    demoFrame(T);
    if (T.boxDemo && D.step === 'G' && !D.paused && D.filled < D.guide.length) { D.filled++; if (D.filled >= D.guide.length) D.fillDoneAt = Date.now(); }
  }
  if (act === 'next') {
    demoFrame(T);
    if (!T.boxDemo) return {};
    const i = DEMO_STEPS.indexOf(D.step);
    if (D.step === 'E') { T.boxDemo = null; return {}; }
    D.paused = 0;
    demoGo(D, DEMO_STEPS[i + 1]);
  }
  return {};
}
const demoOn = (T) => !!(T.boxDemo && demoFrame(T).on);

// 藥盒要的資料：今天每一格的狀態
//   st：每一格一個字（跟 cells 同順序）E＝不用亮（沒藥、別天、關掉）W＝還沒到 A＝該吃了 T＝吃了 M＝漏服
//   pt：今天每一格的服藥時間（分鐘，-1＝沒有），藥盒連不上伺服器時自己照這個時間提醒
function boxState(T) {
  const d = T.store.data;
  const box = T.box?.layout;
  const now = new Date();
  const k = dateKey(now);
  const nm = nowMin(now);
  const wd = now.getDay();
  const out = { ok: true, ep: Math.floor(now.getTime() / 1000), wd, nm, v: T.box?.v || '', gr: Number(d?.settings?.graceMin || 30), rp: d ? repeatMinOf(d) : 5, st: '', pt: [], ring: 0, nx: '', nc: '' };
  if (!box) return out;
  // 補藥時：App 正在「一包一包放」→ 要放的格子亮藍燈（gb），放好的亮淡綠（gg）
  const g = T.boxGuide;
  if (g && g.until > Date.now()) { out.gd = 1; out.gb = g.cells; out.gg = g.done; }
  // 補藥流程記下的「今天哪些格子有放藥」：有記錄就只亮放了藥的格子；沒有記錄（沒用補藥流程、或已經超過那次補藥的天數）就照藥單
  const filled = Array.isArray(T.box?.fill?.dates?.[k]) ? new Set(T.box.fill.dates[k]) : null;
  const st = [];
  const pt = [];
  // 為什麼不亮（給 App 顯示，方便找原因）：X 雲端沒有藥單 O 關掉 D 不是今天 F 這次補藥沒放 N 這個時段沒藥 I 裝 App 之前的時間
  const why = [];
  let next = null;
  box.cells.forEach(([w, col, on], idx) => {
    const all = d && on && w === wd ? boxColDoses(d, box, col, k) : [];
    const doses = (!filled || filled.has(idx)) ? all.filter((x) => {
      const due = toMin(x.time);
      const dueAt = new Date(now); dueAt.setHours(Math.floor(due / 60), due % 60, 0, 0);
      return !(d.installedAt && dueAt.getTime() < new Date(d.installedAt).getTime() - 60000);
    }) : [];
    why.push(!d ? 'X' : !on ? 'O' : w !== wd ? 'D' : !all.length ? 'N' : filled && !filled.has(idx) ? 'F' : !doses.length ? 'I' : '-');
    if (!doses.length) { st.push('E'); pt.push(-1); return; }
    const recs = doses.map((x) => ({ x, r: doseRec(d.logs, k, x) }));
    const open = recs.filter((o) => !resolved(o.r));
    const due = open.filter((o) => toMin(o.x.time) <= nm);
    pt.push(Math.min(...doses.map((x) => toMin(x.time))));
    if (due.length) {
      st.push('A');
      const snoozed = due.every((o) => { const sn = d.snooze?.[o.x.key]; return sn && sn.date === k && sn.until > now.getTime(); });
      if (!snoozed) out.ring = 1;
    } else if (recs.some((o) => o.r?.status === 'missed')) st.push('M');
    else if (open.length) {
      st.push('W');
      const t = Math.min(...open.map((o) => toMin(o.x.time)));
      if (!next || t < next.t) next = { t, x: open[0].x };
    } else st.push('T');
  });
  out.st = st.join('');
  out.pt = pt;
  out.why = why.join('') || '';
  // 每一欄今天最早可能的吃藥時間（分鐘）：省電的藥盒照這個醒來看一下（睡著時 App 才加的藥也不會漏）
  out.ct = d ? boxColsOf(box).map((c) => toMin(c.ph || c.slot === 'bedtime' ? doseTime(d.settings, c.slot, c.ph || null) : doseTime(d.settings, c.slot, 'pre'))) : [];
  out.meds = d ? (d.meds || []).length : -1;   // 雲端藥單有幾種藥（只有數量）
  if (next) { out.nx = minToHM(next.t); out.nc = BOX_CODES[next.x.slot] + (next.x.phase ? ` ${next.x.phase}` : ''); }
  // 上課示範中：藥盒照示範亮（真的服藥紀錄、手機提醒都不動；示範結束藥盒馬上回到真的狀態）
  const f = T.boxDemo ? demoFrame(T) : null;
  if (f?.on) {
    out.dm = 1; out.ds = f.step; out.st = f.st; out.ring = f.ring; out.rl = f.rl;
    if (f.step === 'B') { out.ri = f.ri; out.rn = f.rn; out.cd = f.cd; out.ev = f.ev; }
    if (f.step === 'G') { out.gd = 1; out.gb = f.gb; out.gg = f.gg; } else { delete out.gd; delete out.gb; delete out.gg; }
  }
  return out;
}
// 按下藥盒按鈕：把指定的格子（沒指定＝現在該吃的每一格）記為吃了
function boxPress(T, cellIdx) {
  const d = T.store.data;
  const box = T.box?.layout;
  if (!d || !box) return 0;
  const k = dateKey();
  const nm = nowMin();
  const wd = new Date().getDay();
  const want = Array.isArray(cellIdx) && cellIdx.length ? new Set(cellIdx.map(Number)) : null;
  const filled = Array.isArray(T.box?.fill?.dates?.[k]) ? new Set(T.box.fill.dates[k]) : null;
  let n = 0;
  box.cells.forEach(([w, col, on], i) => {
    if (!on || w !== wd || (want && !want.has(i)) || (!want && filled && !filled.has(i))) return;
    for (const x of boxColDoses(d, box, col, k)) {
      // 沒指定格子時只記「已經到時間、還沒結果」的；有指定（藥盒離線時記下來的）就照指定
      if (!want && (resolved(doseRec(T.store.data.logs, k, x)) || toMin(x.time) > nm)) continue;
      if (markTaken(T, x.key, 'arduino')) n++;
    }
  });
  return n;
}
const boxInfo = (T) => ({ fillAt: T.box?.fill?.at || null, fillDays: Object.keys(T.box?.fill?.dates || {}).sort(), token: T.box?.token || '', layout: T.box?.layout || null, v: T.box?.v || '', updatedAt: T.box?.updatedAt || null, lastSeen: T.boxSeen || T.box?.lastSeen || 0, fw: T.boxFw || '', ps: T.boxPs || 0 });
function saveBox(T, patch) {
  T.box = { ...(T.box || {}), ...patch };
  writeJSON(boxFile(T.meta.id), T.box);
}
const boxFails = new Map();   // ip → { n, t }：亂猜藥盒代碼的擋一小時
async function handleBoxDevice(req, res, p, url) {
  const ip = clientIp(req);
  const f = boxFails.get(ip);
  if (f && Date.now() - f.t < 3600000 && f.n >= 20) return send(res, 429, { ok: false, error: 'too many' });
  const T = byBox.get(String(url.searchParams.get('t') || ''));
  if (!T) { boxFails.set(ip, { n: (f && Date.now() - f.t < 3600000 ? f.n : 0) + 1, t: Date.now() }); return send(res, 401, { ok: false, error: 'bad token' }); }
  T.boxSeen = Date.now();
  T.boxFw = String(url.searchParams.get('fw') || '').slice(0, 20);
  T.boxPs = Number(url.searchParams.get('ps')) || 0;   // 省電：每幾分鐘醒來一次（0＝一直醒著）
  // 每 10 分鐘把「最後連線」存一次（伺服器重開也看得到）
  if (!T.box.lastSeenSaved || Date.now() - T.box.lastSeenSaved > 600000) saveBox(T, { lastSeen: T.boxSeen, lastSeenSaved: Date.now() });
  let took;
  if (p === '/api/dev/press' && req.method === 'POST') {
    const body = await readJsonBody(req).catch(() => ({}));
    // 示範時按的：只算示範，不寫服藥紀錄（之前離線時按的真的格子照常補記）
    const hasCells = Array.isArray(body.cells) && body.cells.length > 0;
    let cells = hasCells ? body.cells.map(Number) : null;
    took = body.demo ? demoPress(T) : 0;
    if (cells && demoOn(T) && !(Number(T.boxFw) >= 8)) {
      // 舊版藥盒程式不知道在示範：它按的如果是示範那兩格，當成示範，不記到真的服藥紀錄
      const ds = new Set([T.boxDemo.c1, T.boxDemo.cp, T.boxDemo.c2]);
      if (cells.some((c) => ds.has(c))) took += demoPress(T);
      cells = cells.filter((c) => !ds.has(c));
    }
    if (cells && cells.length) took += boxPress(T, cells);
    else if (!hasCells && !body.demo) took += demoOn(T) ? demoPress(T) : boxPress(T, null);
  } else if (p !== '/api/dev/sync') return send(res, 404, { ok: false });
  const out = boxState(T);
  if (took !== undefined) out.took = took;
  // 藥盒手上的配置版本不同 → 一起送新的配置
  if (url.searchParams.get('v') !== (T.box.v || '') && T.box.layout) out.box = T.box.layout;
  return send(res, 200, out);
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
// 給人看的簡單頁面（Google 授權流程用）；title 由程式寫死，body 由呼叫端先處理過特殊字元
const sendHtml = (res, code, title, body) => {
  res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>用藥小幫手</title><body style="font-family:system-ui,'Noto Sans TC',sans-serif;max-width:560px;margin:40px auto;padding:0 16px;line-height:1.6;color:#1e293b;background:#f8fafc"><h1 style="font-size:24px">${title}</h1><p style="font-size:18px">${body}</p></body>`);
};
const readBody = (req) => new Promise((resolve) => {
  const chunks = [];
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size < 5e6) chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
});
const readJsonBody = async (req) => { const t = (await readBody(req)).toString('utf8'); return t ? JSON.parse(t) : {}; };

function serveStatic(req, res, pathname, url) {
  // 主畫面圖示：帶正確存取碼來要 manifest 時，start_url 含存取碼和角色；每位長輩各是一個獨立的 App
  if (pathname === '/manifest.webmanifest') {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf8'));
      const T = url && byKey.get(url.searchParams.get('key') || '');
      if (T) {
        const role = url.searchParams.get('role') === 'family' ? 'family' : 'elder';
        m.start_url = `/?key=${encodeURIComponent(T.meta.accessKey)}#${role}`;
        m.id = `/medcare/${T.meta.id}/${role}`;
        if (role === 'family') m.name = m.short_name = `用藥家屬版－${label(T)}`;
        else if (tenants.size > 1) m.name = `用藥小幫手－${label(T)}`;
      }
      res.writeHead(200, { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(m));
    } catch (e) { /* 讀不到就照一般檔案處理 */ }
  }
  if (pathname === '/privacy' || pathname === '/privacy.html') {
    try {
      const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
      const html = fs.readFileSync(path.join(PUBLIC_DIR, 'privacy.html'), 'utf8')
        .replace(/\{\{OPERATOR\}\}/g, esc(cfg.operatorName)).replace(/\{\{CONTACT\}\}/g, esc(cfg.operatorContact));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(html);
    } catch (e) { /* 讀不到就照一般檔案處理 */ }
  }
  if (pathname === '/admin') pathname = '/admin.html';
  if (pathname === '/start') pathname = '/start.html';
  if (pathname === '/share') pathname = '/share.html';
  const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const file = path.join(PUBLIC_DIR, rel);
  if (file.startsWith(PUBLIC_DIR) && fs.existsSync(file) && fs.statSync(file).isFile()) {
    const headers = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' };
    if (rel === '/sw.js' || rel.endsWith('.html')) headers['Cache-Control'] = 'no-cache';
    if (rel === '/admin.html') { headers['Referrer-Policy'] = 'no-referrer'; headers['X-Robots-Tag'] = 'noindex'; }
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
    return;
  }
  res.writeHead(404); res.end('Not found');
}

// LINE 申請核准：產生一個開通碼給申請人（不直接建立資料），用 LINE 把開通連結傳過去
async function approveRequest(r, newLabel) {
  const lbl = cleanLabel(newLabel) || r.label;
  const v = createInvite(lbl, { lineUser: r.userId, via: 'line' });
  r.status = 'approved'; r.inviteId = v.id; r.doneAt = new Date().toISOString();
  saveRequests();
  const link = `${cfg.publicUrl || ''}/start?c=${encodeURIComponent(v.token)}&openExternalBrowser=1`;
  const ok = await lineCall('/v2/bot/message/push', { to: r.userId, messages: [
    lineText([
      `🎉 您申請的「${lbl}」核准了！`,
      '',
      '請點下面的連結開通，手機會用瀏覽器打開，照畫面一步一步做就好：',
      link,
      '',
      `這個連結 ${INVITE_DAYS} 天內有效、只能用一次。萬一連結打不開，也可以打開 ${cfg.publicUrl || ''}/start 輸入開通碼：${v.code}`,
      '',
      '🔒 這個連結只給要使用的家人，不要貼到群組。',
      `提醒：本服務是提醒工具，不能取代醫師、藥師的指示，提醒也可能延遲。隱私說明與免責聲明：${privacyUrl()}`,
    ].join('\n')),
  ] });
  console.log(`管理：核准申請「${lbl}」，產生開通碼${ok ? '，已用 LINE 傳送' : '（LINE 傳送失敗，請手動提供）'}`);
  return { ok: true, lineSent: ok, code: v.code };
}
async function rejectRequest(r, message) {
  r.status = 'rejected'; r.doneAt = new Date().toISOString(); saveRequests();
  const msg = String(message || '').trim().slice(0, 200);
  await lineCall('/v2/bot/message/push', { to: r.userId, messages: [lineText(`很抱歉，您申請的「${r.label}」沒有通過。${msg ? '\n原因：' + msg : ''}\n有問題可以直接在這裡留言。`)] });
}

async function handleInvitePublic(req, res, p) {
  const ip = clientIp(req);
  if (inviteBlocked(ip)) return send(res, 429, { error: '試太多次了，請 1 小時後再試，或向管理者確認開通碼' });
  const base = baseUrl(req);
  const reopen = (v) => v.status === 'used' && v.elderId && tenants.get(v.elderId) && Date.now() - new Date(v.usedAt).getTime() < INVITE_REOPEN_MS;
  const links = (v) => { const s2 = elderSummary(tenants.get(v.elderId), base); return { links: s2.links, label: s2.label, who: v.who || 'family' }; };
  if (p === '/api/invite/check' && req.method === 'GET') {
    const c = new URL(req.url, 'http://x').searchParams.get('c');
    const v = findInvite(c);
    if (!v) { if (c) inviteFail(ip); return send(res, 200, { state: 'none' }); }
    const st = inviteState(v);
    // 用過的碼：只有用連結上的長代碼、而且剛開通不久，才再給一次連結
    if (st === 'used' && safeEq(v.token, String(c).trim()) && reopen(v)) return send(res, 200, { state: 'done', ...links(v) });
    return send(res, 200, { state: st, days: INVITE_DAYS, line: st === 'new' && !!v.lineUser, label: st === 'new' ? v.note || '' : '' });
  }
  if (p === '/api/invite/redeem' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const v = findInvite(body.c);
    if (!v) { inviteFail(ip); return send(res, 404, { error: '開通碼不對，請再確認一次' }); }
    const st = inviteState(v);
    if (st === 'used' && safeEq(v.token, String(body.c).trim()) && reopen(v)) return send(res, 200, { state: 'done', ...links(v) });
    if (st !== 'new') return send(res, 410, { error: st === 'used' ? '這個開通碼已經用過了，請向管理者要一個新的' : st === 'expired' ? '這個開通碼過期了，請向管理者要一個新的' : '這個開通碼已經作廢，請向管理者要一個新的' });
    const who = body.who === 'self' ? 'self' : 'family';
    const T = createElder(who === 'self' ? '我' : cleanLabel(body.label));
    v.status = 'used'; v.usedAt = new Date().toISOString(); v.elderId = T.meta.id; v.who = who;
    saveInvites();
    // 用 LINE 申請的人：願意的話，漏服時也用 LINE 通知他
    if (v.lineUser && body.line !== false) {
      lineUsers = lineUsers.filter((u) => !(u.userId === v.lineUser && u.elderId === T.meta.id));
      lineUsers.push({ userId: v.lineUser, role: 'family', elderId: T.meta.id, at: new Date().toISOString() });
      saveLine();
      lineCall('/v2/bot/message/push', { to: v.lineUser, messages: [lineText(`✅「${label(T)}」開通好了。\n漏服、該補藥時，會用 LINE 通知您。不想收了，傳「解除」。`)] }).catch(() => {});
    }
    console.log(`開通碼：開通了「${label(T)}」`);
    return send(res, 200, { state: 'done', ...links(v) });
  }
  return send(res, 405, { error: '不支援的方法' });
}

const baseUrl = (req) => cfg.publicUrl || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`;

async function handleAdmin(req, res, p) {
  if (!safeEq(req.headers['x-admin-key'], cfg.adminKey)) return send(res, 401, { error: '管理密碼錯誤' });
  const base = baseUrl(req);
  if (p === '/api/admin/elders' && req.method === 'GET') {
    return send(res, 200, {
      elders: [...tenants.values()].map((T) => elderSummary(T, base)),
      line: !!(cfg.lineToken && cfg.lineSecret),
      requests: requests.filter((r) => r.status === 'pending').map(({ id, label: l, at }) => ({ id, label: l, at })),
      adminLine: { code: fileCfg.adminLineCode, bound: fileCfg.adminLineUsers.length },
    });
  }
  if (p === '/api/admin/status' && req.method === 'GET') return send(res, 200, await systemStatus());
  if (p === '/api/admin/invites' && req.method === 'GET') return send(res, 200, { invites: invites.slice(0, 200).map((v) => inviteSummary(v, base)), days: INVITE_DAYS });
  if (p === '/api/admin/invites' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (invites.filter((v) => inviteState(v) === 'new').length >= 100) return send(res, 400, { error: '還沒用的開通碼太多了（上限 100 個），請先作廢用不到的' });
    const v = createInvite(body.note);
    console.log('管理：產生開通碼');
    return send(res, 200, inviteSummary(v, base));
  }
  const iv = p.match(/^\/api\/admin\/invites\/([\w-]+)$/);
  if (iv && req.method === 'POST') {
    const v = invites.find((x) => x.id === iv[1]);
    if (!v) return send(res, 404, { error: '找不到這個開通碼' });
    const body = await readJsonBody(req);
    if (body.action === 'revoke') {
      if (inviteState(v) !== 'new') return send(res, 400, { error: '這個開通碼已經用過或過期了，不能作廢' });
      v.status = 'revoked'; v.doneAt = new Date().toISOString(); saveInvites();
      return send(res, 200, inviteSummary(v, base));
    }
    if (body.action === 'remove') {
      if (inviteState(v) === 'new') return send(res, 400, { error: '還沒用的開通碼請先作廢' });
      invites = invites.filter((x) => x.id !== v.id); saveInvites();
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: '不認得的動作' });
  }
  if (p === '/api/admin/elders' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const T = createElder(body.label);
    console.log(`管理：新增長輩「${label(T)}」`);
    return send(res, 200, elderSummary(T, base));
  }
  const rq = p.match(/^\/api\/admin\/requests\/([\w-]+)$/);
  if (rq && req.method === 'POST') {
    const r = requests.find((x) => x.id === rq[1] && x.status === 'pending');
    if (!r) return send(res, 404, { error: '找不到這筆申請（可能已處理）' });
    const body = await readJsonBody(req);
    if (body.action === 'approve') {
      const out = await approveRequest(r, body.label);
      return send(res, 200, out);
    }
    if (body.action === 'reject') {
      await rejectRequest(r, body.message);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: 'unknown action' });
  }
  const m = p.match(/^\/api\/admin\/elders\/([\w-]+)$/);
  const T = m && tenants.get(m[1]);
  if (!T) return send(res, 404, { error: '找不到這位長輩' });
  if (req.method === 'DELETE') { console.log(`管理：刪除長輩「${label(T)}」`); deleteElder(T); return send(res, 200, { ok: true }); }
  if (req.method === 'POST') {
    const body = await readJsonBody(req);
    if (body.action === 'rename') {
      const lbl = cleanLabel(body.label);
      if (!lbl) return send(res, 400, { error: '代稱不能空白' });
      T.meta.label = lbl; saveElders();
    } else if (body.action === 'rotateKey') {
      // 換存取碼：舊連結全部失效，手機要用新連結重新加入主畫面、重新開通知
      byKey.delete(T.meta.accessKey);
      T.meta.accessKey = randKey();
      byKey.set(T.meta.accessKey, T);
      T.subs = []; writeJSON(subsFile(T.meta.id), T.subs);
      T.streams.forEach((s) => { try { s.end(); } catch (e) {} });
      T.streams.clear();
      saveElders();
    } else if (body.action === 'newBindCode') {
      // 換綁定碼：已綁定的 LINE 不受影響，只是舊碼不能再拿來綁定
      T.meta.bindCode = newBindCode(new Set(elders.map((e) => e.bindCode)));
      saveElders();
    } else return send(res, 400, { error: 'unknown action' });
    return send(res, 200, elderSummary(T, base));
  }
  return send(res, 404, { error: 'not found' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  // 給「定時叫醒」服務用（UptimeRobot、Better Stack），不用存取碼、不回傳任何資料
  if (p === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end('ok'); }
  if (!p.startsWith('/api/')) return serveStatic(req, res, p, url);

  // LINE webhook（以簽章驗證，不用存取碼）
  if (p === '/api/line/webhook' && req.method === 'POST') {
    const raw = await readBody(req);
    const sig = crypto.createHmac('sha256', cfg.lineSecret || '').update(raw).digest('base64');
    if (!cfg.lineSecret || !safeEq(sig, req.headers['x-line-signature'])) { res.writeHead(401); return res.end(); }
    res.writeHead(200); res.end();
    try { await handleLine(JSON.parse(raw.toString('utf8')).events); } catch (e) { console.warn('LINE webhook 錯誤', e.message); }
    return;
  }

  try {
    if (p.startsWith('/api/admin/')) return await handleAdmin(req, res, p);
    // 開通碼（公開，不用存取碼）：查狀態、開通一個新的家庭
    if (p === '/api/invite/check' || p === '/api/invite/redeem') return await handleInvitePublic(req, res, p);
    if (p === '/api/join/hello' || p === '/api/join/wait') return await handleJoinPublic(req, res, p);
    // Wi-Fi 智慧藥盒：用藥盒代碼（不是家庭存取碼）
    if (p.startsWith('/api/dev/')) return await handleBoxDevice(req, res, p, url);
    // 專業人員協助設定：專業人員的手機沒有存取碼，靠一次性的協助代碼（sid）
    const am = p.match(/^\/api\/assist\/([A-Za-z0-9_-]{16,64})(\/[a-z]+)?$/);
    if (am && (am[2] === '/status' || am[2] === '/payload' || am[2] === '/parse' || am[2] === '/ocr')) return await handleAssistPublic(req, res, am[1], am[2]);
    // Google 雲端辨識授權（只有管理者用：網址要帶管理密碼）
    if (p === '/api/google/auth' && req.method === 'GET') {
      const q = new URL(req.url, 'http://x').searchParams;
      if (!safeEq(q.get('admin'), cfg.adminKey)) return sendHtml(res, 401, '管理密碼不對', '請用管理頁的網址（Logs 裡「管理頁」那一行的 admin= 後面就是管理密碼）。');
      if (!googleocr.cfgOk()) return sendHtml(res, 400, '還沒設定 Google 用戶端', '請先在 Render 的 Environment 加上 GOOGLE_CLIENT_ID 和 GOOGLE_CLIENT_SECRET，部署完成後再打開這一頁。');
      res.writeHead(302, { Location: googleocr.authUrl(baseUrl(req)) }); return res.end();
    }
    if (p === '/api/google/callback' && req.method === 'GET') {
      const q = new URL(req.url, 'http://x').searchParams;
      if (q.get('error')) return sendHtml(res, 400, '沒有完成授權', `Google 回覆：${String(q.get('error')).slice(0, 80)}。請回到上一步重新按一次。`);
      try {
        const rt = await googleocr.callback(baseUrl(req), q.get('code') || '', q.get('state') || '');
        const saved = storage.enabled;
        return sendHtml(res, 200, '✅ Google 雲端辨識授權完成', saved
          ? '已經自動儲存，現在拍處方箋就會用 Google 辨識。這一頁可以關掉了。'
          : `請把下面這串授權碼貼到 Render 的 Environment，名稱 GOOGLE_REFRESH_TOKEN，存檔後重新部署：<br><code style="word-break:break-all;background:#f1f5f9;padding:8px;display:block;border-radius:8px">${rt.replace(/[<>&"]/g, '')}</code>`);
      } catch (e) { return sendHtml(res, 400, '授權沒有成功', String(e.message).replace(/[<>&]/g, '')); }
    }
    if (p === '/api/drugdb' && req.method === 'GET') return await drugdb.handle(req, res);

    const T = byKey.get(String(req.headers['x-medcare-key'] || url.searchParams.get('key') || ''));
    if (!T) return send(res, 401, { error: '存取碼錯誤，請用家人給的完整連結開啟' });

    if (p === '/api/ping') return send(res, 200, { ok: true });
    if (p === '/api/data' && req.method === 'GET') return send(res, 200, T.store);
    if (p === '/api/data' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      if (body.rev !== T.store.rev) return send(res, 409, T.store);
      const clean = sanitizeWire(body.data);
      if (!clean) return send(res, 400, { error: '只接受加密過的資料，請重新整理 App' });
      const prev = T.store.data;
      T.store = { rev: T.store.rev + 1, data: clean };
      writeJSON(storeFile(T.meta.id), T.store);
      send(res, 200, { rev: T.store.rev });
      broadcast(T, 'data', T.store);
      if (prev) onClientChange(T, prev, T.store.data);
      return;
    }
    if (p === '/api/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 3000\n\n');
      T.streams.add(res);
      sse(res, 'data', T.store);
      sse(res, 'presence', T.presence);
      req.on('close', () => T.streams.delete(res));
      return;
    }
    if (p === '/api/heartbeat' && req.method === 'POST') {
      const body = await readJsonBody(req);
      T.presence = { elderAt: Date.now(), hw: body.hw || 'off' };
      broadcast(T, 'presence', T.presence);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/push/key') return send(res, 200, { enabled: !!webpush, publicKey: vapid?.publicKey || '' });
    if (p === '/api/push/subscribe' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!body.subscription?.endpoint || !['elder', 'family', 'watch'].includes(body.role)) return send(res, 400, { error: 'bad request' });
      // 長輩有兩台裝置（手機＋平板）：兩台都響。
      // 只有「同一台裝置」重複登記才只留最新的（例如同一支手機的瀏覽器和加到主畫面的 App，不然每次提醒會跳兩則）
      const dev = String(body.device || '').slice(0, 160);
      const did = String(body.deviceId || '').slice(0, 40);
      // 只用 App 自己產生的裝置代號判斷是不是同一台（新版 Chrome 的瀏覽器資訊每台都寫「K」，不能用來分辨）
      const model = '';
      const sameDevice = (x) => !!did && x.deviceId === did;
      const keep = T.subs.filter((x) => !(x.subscription.endpoint === body.subscription.endpoint && ((x.role === 'watch') === (body.role === 'watch'))) && !(x.role === body.role && body.role === 'elder' && sameDevice(x)));
      T.subs = [...keep, { role: body.role, subscription: body.subscription, device: dev, deviceId: did, model, at: new Date().toISOString() }];
      writeJSON(subsFile(T.meta.id), T.subs);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/push/unsubscribe' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!body.endpoint) return send(res, 400, { error: 'bad request' });
      T.subs = T.subs.filter((x) => !(x.subscription.endpoint === body.endpoint && (!body.role || x.role === body.role)));
      writeJSON(subsFile(T.meta.id), T.subs);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/push/test' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const n = await pushTo(T, body.role === 'family' ? 'family' : 'elder', { title: '測試通知', body: '看到這則通知，代表手機通知已開啟成功。', kind: 'info', tag: 'test' });
      return send(res, 200, { sent: n });
    }
    if (p === '/api/taken' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const pending = body.callId ? (T.store.data?.calls || []).find((c) => c.id === body.callId && !c.ack) : null;
      if (pending) { ackCall(T, pending.id, false); }
      const ok = slotOf(keySlot(body.slot)) ? !!markTaken(T, String(body.slot), body.source || 'notification') : false;
      return send(res, 200, { ok });
    }
    if (p === '/api/ack' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const c = ackCall(T, body.callId || null, false);
      return send(res, 200, { ok: !!c });
    }
    // 掃碼加入：邀請的手機開代碼、看對方是誰、同意或拒絕
    if (p === '/api/join/new' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const kind = ['self', 'family', 'elder'].includes(body.kind) ? body.kind : 'family';
      if (!okPub(body.pub)) return send(res, 400, { error: '金鑰格式不對' });
      joinSweep();
      for (const a of [...joins.values()]) if (a.tenant === T.meta.id && a.state === 'open' && a.kind === kind) await joinDel(a);   // 同一種只留最新的一個
      if ([...joins.values()].filter((a) => a.tenant === T.meta.id).length >= 8) return send(res, 429, { error: '同時進行的邀請太多了，請稍後再試' });
      let code;
      do { code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); } while ([...joins.values()].some((a) => a.code === code) || invites.some((v) => v.code === code && inviteState(v) === 'new'));
      const role = kind === 'elder' ? 'elder' : kind === 'family' ? 'family' : body.role === 'elder' ? 'elder' : 'family';
      const a = { sid: randKey() + randKey(), code, tenant: T.meta.id, kind, role, pub: body.pub, created: Date.now(), expires: Date.now() + (body.remote ? JOIN_REMOTE_MS : JOIN_MS), state: 'open' };
      await joinPut(a);
      return send(res, 200, { sid: a.sid, code: a.code, expiresAt: a.expires });
    }
    const jm = p.match(/^\/api\/join\/s\/([A-Za-z0-9_-]{16,64})$/);
    if (jm) {
      const a = await joinGet(jm[1]);
      if (!a || a.tenant !== T.meta.id) return send(res, 404, { error: '這個代碼已經失效' });
      if (req.method === 'GET') return send(res, 200, { state: a.state, hello: a.hello ? { name: a.hello.name, device: a.hello.device, pub: a.hello.pub } : null, expiresAt: a.expires });
      if (req.method === 'DELETE') { await joinDel(a); return send(res, 200, { ok: true }); }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        if (a.state !== 'hello') return send(res, 409, { error: '對方還沒連上，或已經處理過了' });
        if (body.ok) {
          if (typeof body.ct !== 'string' || typeof body.iv !== 'string' || body.ct.length > 4000) return send(res, 400, { error: '內容格式不對' });
          a.state = 'approved'; a.ct = body.ct; a.iv = body.iv; a.expires = Date.now() + 5 * 60000;
          console.log(`掃碼加入：「${label(T)}」同意了一支新手機（${a.kind}）`);
        } else { a.state = 'rejected'; a.expires = Date.now() + 5 * 60000; }
        await joinPut(a);
        return send(res, 200, { ok: true });
      }
    }
    // 在同一個家庭裡新增一位長輩（不用開通碼；一個家庭最多 6 位）
    if (p === '/api/family/add' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const fam = T.meta.familyId || T.meta.id;
      if (elders.filter((e) => (e.familyId || e.id) === fam).length >= FAMILY_MAX) return send(res, 400, { error: `一個家庭最多 ${FAMILY_MAX} 位，已經滿了` });
      if (!cleanLabel(body.label)) return send(res, 400, { error: '請填一個稱呼' });
      T.meta.familyId = fam;
      const N = createElder(body.label);
      N.meta.familyId = fam;
      saveElders();
      console.log(`家庭新增長輩：「${label(T)}」的家庭加了「${label(N)}」`);
      return send(res, 200, { key: N.meta.accessKey, label: label(N) });
    }
    // 個案端：開一個協助代碼、等專業人員傳回設定（取走就刪）
    if (p === '/api/assist/open' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const sid = String(body.sid || '');
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(sid)) return send(res, 400, { error: '代碼格式不對' });
      assistSweep();
      if ([...assists.values()].filter((a) => a.tenant === T.meta.id).length >= 5) return send(res, 429, { error: '同時進行的協助太多了，請稍後再試' });
      await assistPut(sid, { tenant: T.meta.id, created: Date.now(), expires: Date.now() + ASSIST_SCAN_MS, payload: null, parses: 0, scanned: false });
      return send(res, 200, { ok: true, expiresAt: Date.now() + ASSIST_SCAN_MS });
    }
    const ag = p.match(/^\/api\/assist\/([A-Za-z0-9_-]{16,64})$/);
    if (ag && (req.method === 'GET' || req.method === 'DELETE')) {
      const a = await assistGet(ag[1]);
      if (!a || a.tenant !== T.meta.id) return send(res, 404, assistGone());
      if (req.method === 'DELETE') { await assistDel(ag[1]); return send(res, 200, { ok: true }); }
      if (!a.payload) return send(res, 200, { waiting: true, scanned: a.scanned, expiresAt: a.expires });
      await assistDel(ag[1]);
      return send(res, 200, { payload: a.payload });
    }
    if (p === '/api/ocr/status' && req.method === 'GET') return send(res, 200, { google: googleocr.ready() });
    if (p === '/api/ocr' && req.method === 'POST') {
      if (!googleocr.ready()) return send(res, 503, { error: '伺服器還沒設定 Google 雲端辨識' });
      const body = await readJsonBody(req);
      if (!body.image) return send(res, 400, { error: '沒有照片' });
      try { return send(res, 200, { text: await googleOcr(T.meta.id, body.image, body.mime || 'image/jpeg'), source: 'google' }); }
      catch (e) { console.warn('Google 雲端辨識失敗', e.message); return send(res, e.status || 502, { error: e.message }); }
    }
    if (p === '/api/prescription/parse' && req.method === 'POST') {
      if (!cfg.visionUrl && !cfg.geminiKey) return send(res, 503, { error: '伺服器沒有設定藥品辨識服務' });
      const body = await readJsonBody(req);
      if (!body.image) return send(res, 400, { error: '沒有照片' });
      try {
        const out = await parseRx(body.image, body.mime || 'image/jpeg');
        return send(res, 200, out);
      } catch (e) {
        console.warn('處方箋辨識失敗', e.message);
        return send(res, 502, { error: e.message });
      }
    }
    if (p === '/api/box' && req.method === 'GET') return send(res, 200, { ...boxInfo(T), now: boxState(T) });
    if (p === '/api/box' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const layout = cleanBox(body.box);
      if (!layout) return send(res, 400, { error: '藥盒配置不正確（每一格的時間不能重複；天數、每格燈數要是 1～8 的數字）' });
      if (!T.box?.token || body.newToken) {
        if (T.box?.token) byBox.delete(T.box.token);
        const token = randKey() + randKey();
        byBox.set(token, T);
        saveBox(T, { token });
      }
      // 格子排法改了 → 之前補藥記的格子編號對不上，清掉（照藥單亮）
      const sameCells = JSON.stringify(T.box?.layout?.cells?.map((c) => [c[0], c[1]])) === JSON.stringify(layout.cells.map((c) => [c[0], c[1]])) && JSON.stringify(T.box?.layout?.colDefs) === JSON.stringify(layout.colDefs);
      saveBox(T, { layout, v: Date.now().toString(36), updatedAt: new Date().toISOString(), ...(sameCells ? {} : { fill: null }) });
      return send(res, 200, boxInfo(T));
    }
    // 補藥流程完成：記下每一天哪些格子有放藥（只有格子編號和日期，沒有藥名）
    if (p === '/api/box/fill' && req.method === 'PUT') {
      if (!T.box?.layout) return send(res, 400, { error: '還沒設定藥盒' });
      const body = await readJsonBody(req);
      const n = T.box.layout.cells.length;
      const dates = {};
      Object.entries(body.dates && typeof body.dates === 'object' ? body.dates : {}).slice(0, 40).forEach(([day, ids]) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(day) && Array.isArray(ids)) dates[day] = [...new Set(ids.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < n))];
      });
      saveBox(T, { fill: { dates, at: new Date().toISOString(), v: T.box.v } });
      return send(res, 200, { ok: true });
    }
    // 補藥「一包一包放」：要放的格子亮藍燈（15 分鐘沒更新就自動關掉）
    if (p === '/api/box/guide' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const n = T.box?.layout?.cells?.length || 0;
      const ids = (a) => (Array.isArray(a) ? [...new Set(a.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < n))] : []);
      const cells = ids(body.cells);
      T.boxGuide = cells.length || ids(body.done).length ? { cells, done: ids(body.done), until: Date.now() + 15 * 60000 } : null;
      return send(res, 200, { ok: true, online: !!T.boxSeen && Date.now() - T.boxSeen < 60000 });
    }
    // 上課示範：GET 看現在示範到哪；PUT { act: start | pause | resume | next | stop | press }
    const demoLineInfo = () => ({ build: DEMO_BUILD, lineReady: !!cfg.lineToken, lineFamily: lineUsers.filter((u) => u.role === 'family' && u.elderId === T.meta.id).length });
    if (p === '/api/box/demo' && req.method === 'GET') return send(res, 200, { ...demoFrame(T), seen: T.boxSeen || 0, fw: T.boxFw || '', ...demoLineInfo() });
    if (p === '/api/box/demo' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const act = String(body.act || '');
      if (!['start', 'pause', 'resume', 'next', 'stop', 'press', 'fill'].includes(act)) return send(res, 400, { error: 'bad act' });
      const r = demoAct(T, act, { line: !!body.line });
      if (r.error) return send(res, 400, r);
      return send(res, 200, { ...demoFrame(T), seen: T.boxSeen || 0, fw: T.boxFw || '', ...demoLineInfo() });
    }
    if (p === '/api/box' && req.method === 'DELETE') {
      if (T.box?.token) byBox.delete(T.box.token);
      T.box = null;
      removeJSON(boxFile(T.meta.id));
      return send(res, 200, { ok: true });
    }
    if (p === '/api/info') {
      return send(res, 200, {
        bindCode: T.meta.bindCode,
        label: label(T),
        publicUrl: cfg.publicUrl,
        e2e: !!T.store.data?.enc,
        drugdb: drugdb.status(),
        googleOcr: googleocr.status(),
        push: { enabled: !!webpush, elder: T.subs.filter((s) => s.role === 'elder').length, family: T.subs.filter((s) => s.role === 'family').length },
        line: { enabled: !!(cfg.lineToken && cfg.lineSecret), basicId: cfg.lineBasicId || process.env.LINE_BASIC_ID || '', elder: lineUsers.filter((u) => u.elderId === T.meta.id && u.role === 'elder').length, family: lineUsers.filter((u) => u.elderId === T.meta.id && u.role === 'family').length },
      });
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    console.warn('API 錯誤', p, e.message);
    return send(res, 500, { error: e.message });
  }
});

drugdb.init(DATA_DIR);
// LINE 官方帳號的 ID（App 裡「加 LINE」按鈕要用）
if (cfg.lineToken) fetch(cfg.lineApi + '/v2/bot/info', { headers: { Authorization: `Bearer ${cfg.lineToken}` } }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.basicId) cfg.lineBasicId = j.basicId; }).catch(() => {});
googleocr.init(storage).catch(() => {});
server.listen(cfg.port, () => {
  const base = cfg.publicUrl || `http://localhost:${cfg.port}`;
  console.log('\n用藥小幫手伺服器已啟動（多位長輩版）');
  console.log(`  管理頁（新增長輩、取得連結與綁定碼；只給自己用）：${base}/admin?admin=${encodeURIComponent(cfg.adminKey)}`);
  console.log(`  目前照顧 ${tenants.size} 位長輩：${[...tenants.values()].map((T) => `${label(T)}（綁定碼 ${T.meta.bindCode}）`).join('、')}`);
  const onCloud = !!cfg.publicUrl && !/localhost|127\.0\.0\.1/.test(cfg.publicUrl) && !/trycloudflare/.test(cfg.publicUrl);
  if (onCloud) console.log(`  叫醒網址（給 UptimeRobot、Better Stack）：${base}/healthz`);
  console.log(`  資料保存：${storage.enabled ? 'Upstash 雲端備份（重開不會遺失）' : process.env.RENDER ? '⚠ 只存在 Render 暫存空間，重開會清空（建議設定 UPSTASH_REDIS_REST_URL／TOKEN）' : '本機 data/ 資料夾'}`);
  console.log(`  手機推播：${webpush ? '已啟用' : '未啟用（請 npm install）'}`);
  console.log(`  藥品辨識服務：${cfg.visionUrl || '未使用'}`);
  console.log(`  處方箋 AI 辨識：${cfg.geminiKey ? `已啟用（${cfg.geminiModel}）` : '未啟用（選配；沒設定時用手機本機辨識）'}`);
  if (cfg.lineToken && cfg.lineSecret) console.log(`  LINE：已設定（只發漏服通知），Webhook 網址 ${base}/api/line/webhook`);
  if (!cfg.publicUrl) console.log('\n  手機要收推播需 https：另開終端機執行 cloudflared tunnel --url http://localhost:' + cfg.port + '\n');
});
const tickAll = () => { stats.lastTickAt = new Date().toISOString(); tenants.forEach((T) => { tick(T).catch((e) => console.warn('排程錯誤', label(T), e.message)); }); };
setInterval(tickAll, cfg.tickMs);
setTimeout(tickAll, 1000);
