#!/usr/bin/env node
/*
 * 用藥小幫手 伺服器（server.js）
 *
 * 讓長輩的手機「沒開 App 也收得到提醒」：
 *   1. 資料同步：長輩端、家屬端都連到這台伺服器（REST＋SSE），兩支手機即時同步
 *   2. 伺服器排程：每 15 秒檢查一次，時間到／未服用／漏服都由伺服器發通知
 *   3. 手機通知欄：Web Push（PWA），通知上可直接按「我吃了」
 *   4. LINE 官方帳號（設定 LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN 後啟用）
 *   5. 端對端加密：藥名、劑量、庫存、備註、長輩稱呼、家屬密碼、家人提醒內容都在手機上加密（data.enc），
 *      伺服器只看得到排程需要的欄位（早中晚時間、每餐吃了沒、療程起訖日），通知文字不含藥名，
 *      手機收到通知時才由 sw.js 從手機本機補上藥名。
 *
 * 執行：
 *   cd server && npm install && npm start
 *   手機要收推播必須是 https：另開終端機執行
 *   cloudflared tunnel --url http://localhost:3000
 *
 * 環境變數（LINE 選配）：
 *   LINE_CHANNEL_ACCESS_TOKEN、LINE_CHANNEL_SECRET
 *   UPSTASH_REDIS_REST_URL、UPSTASH_REDIS_REST_TOKEN（Render 免費版必設：資料存到雲端，重開不遺失；見 storage.js）
 *   PORT（預設 3000）、PUBLIC_URL（tunnel 網址，印連結用）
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
const readJSON = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')); } catch (e) { return def; } };
const storage = require('./storage');   // 選配：Upstash 雲端備份（Render 免費版用）
const writeJSON = (f, obj) => {
  const p = path.join(DATA_DIR, f);
  const text = JSON.stringify(obj, null, 1);
  fs.writeFileSync(p + '.tmp', text);
  fs.renameSync(p + '.tmp', p);
  storage.save(f, text);
};

const fileCfg = readJSON('config.json', {});
// 雲端（Render 免費版）硬碟重開會清空，所以金鑰可改放環境變數，網址才不會每次變
if (process.env.MEDCARE_ACCESS_KEY) fileCfg.accessKey = process.env.MEDCARE_ACCESS_KEY.trim();
if (!fileCfg.accessKey) fileCfg.accessKey = crypto.randomBytes(9).toString('base64url');
if (!fileCfg.bindCode) fileCfg.bindCode = String(crypto.randomInt(100000, 1000000));
writeJSON('config.json', fileCfg);
const cfg = {
  ...fileCfg,
  port: Number(process.env.PORT) || fileCfg.port || 3000,
  lineToken: process.env.LINE_CHANNEL_ACCESS_TOKEN || fileCfg.lineToken || '',
  lineSecret: process.env.LINE_CHANNEL_SECRET || fileCfg.lineSecret || '',
  lineApi: process.env.LINE_API_BASE || 'https://api.line.me',
  publicUrl: (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || fileCfg.publicUrl || '').replace(/\/$/, ''),
  tickMs: Number(process.env.MEDCARE_TICK_MS) || 15000,
  // 處方箋 AI 辨識（選配）：金鑰只放在伺服器，不會出現在網頁裡
  geminiKey: process.env.GEMINI_API_KEY || fileCfg.geminiKey || '',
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

let store = scrubLegacy(readJSON('store.json', { rev: 0, data: null }));
writeJSON('store.json', store);
let subs = readJSON('subs.json', []);          // { role, subscription, device, at }
let lineUsers = readJSON('line.json', []);     // { userId, role, at }

// ---------- 共用工具（與 App.jsx 相同規則） ----------
const SLOTS = [
  { key: 'morning', label: '早上' },
  { key: 'noon', label: '中午' },
  { key: 'evening', label: '晚上' },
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
// ---------- 補藥（與 App.jsx 相同規則） ----------
const parseDoseNum = (dose) => {
  const s = String(dose || '');
  if (/半/.test(s)) return 0.5;
  const f = s.match(/(\d+)\s*\/\s*(\d+)/);
  if (f) return Number(f[1]) / Number(f[2]);
  const n = s.match(/\d+(\.\d+)?/);
  return n ? Number(n[0]) : 1;
};
const hasStock = (m) => m.stock !== undefined && m.stock !== null && m.stock !== '' && !Number.isNaN(Number(m.stock));
const medPerDay = (m) => parseDoseNum(m.dose) * (m.slots || []).length;
const stockDaysLeft = (m) => { const pd = medPerDay(m); return pd > 0 ? Math.floor(Number(m.stock) / pd) : Infinity; };
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000);
const shiftDay = (day, n) => { const d = new Date(`${day}T00:00:00`); d.setDate(d.getDate() + n); return dateKey(d); };
const mdText = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const fmtQty = (n) => String(Math.round(Number(n) * 100) / 100);
const consumeStock = (meds, slotKey, day = dateKey()) => (meds || []).map((m) => (
  (m.slots || []).includes(slotKey) && medActive(m, day) && hasStock(m)
    ? { ...m, stock: Math.max(0, Math.round((Number(m.stock) - parseDoseNum(m.dose)) * 100) / 100) }
    : m));
const computeRefill = (data, day = dateKey()) => {
  const out = [];
  const alertDays = Number(data.settings?.refillAlertDays ?? 3);
  (data.meds || []).forEach((m) => {
    if (m.endDate && day > m.endDate) return;
    if (hasStock(m) && (m.slots || []).length) {
      const left = stockDaysLeft(m);
      const untilEnd = m.endDate ? daysBetween(day, m.endDate) + 1 : Infinity;
      if (left <= alertDays && left < untilEnd) out.push({ key: `stock-${m.id}`, text: Number(m.stock) <= 0 ? `${m.name} 已經吃完了` : `${m.name} 剩 ${fmtQty(m.stock)} 顆，約 ${left} 天份` });
    }
    if (m.nextPickup) {
      const d = daysBetween(day, m.nextPickup);
      if (d <= alertDays) out.push({ key: `pickup-${m.id}-${m.nextPickup}`, text: d < 0 ? `${m.name} 的領藥日 ${mdText(m.nextPickup)} 已經過了` : d === 0 ? `${m.name} 今天要領藥` : `${m.name} 再 ${d} 天要領藥（${mdText(m.nextPickup)}）` });
    }
  });
  const pb = data.settings?.pillbox;
  if (pb?.enabled && pb.lastRefill) {
    const due = shiftDay(pb.lastRefill, Number(pb.days || 7));
    const d = daysBetween(day, due);
    if (d <= Number(pb.alertBefore ?? 1)) out.push({ key: `pillbox-${pb.lastRefill}`, text: d <= 0 ? '藥盒的藥吃完了，該補藥盒了' : `藥盒再 ${d} 天要補（${mdText(due)}）` });
  }
  return out;
};
const dueRefillNotices = (data, now = new Date()) => {
  const h = now.getHours();
  if ((h < 8 || h >= 21) && !process.env.MEDCARE_REFILL_ANYTIME) return [];   // 晚上不吵家屬（測試時可用環境變數略過）
  const today = dateKey(now);
  return computeRefill(data, today).filter((r) => (data.refillNotified || {})[r.key] !== today);
};

// ---------- 端對端加密：只收加密過的資料，並且只留下排程需要的欄位 ----------
const pickKeys = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));
const isStr = (v, max = 5e6) => typeof v === 'string' && v.length > 0 && v.length < max;
function sanitizeWire(d) {
  if (!d || typeof d !== 'object' || !isStr(d.enc) || !d.e2e || !isStr(d.e2e.salt, 200) || !isStr(d.e2e.check, 500)) return null;
  const settings = pickKeys(d.settings || {}, ['slots', 'graceMin', 'repeatMin', 'snoozeMin', 'refillAlertDays', 'pillbox', 'hwEnabled']);
  if (settings.pillbox) settings.pillbox = pickKeys(settings.pillbox, ['enabled', 'days', 'lastRefill', 'alertBefore']);
  return {
    version: d.version,
    settings,
    meds: (Array.isArray(d.meds) ? d.meds : []).map((m) => pickKeys(m, ['id', 'slots', 'startDate', 'endDate'])),
    logs: d.logs && typeof d.logs === 'object' ? d.logs : {},
    events: (Array.isArray(d.events) ? d.events : []).slice(0, 200).map((e) => pickKeys(e, ['id', 'type', 'slot', 'at', 'source', 'key', 'enc'])),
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
const elderName = () => '長輩';   // 稱呼已加密，伺服器不知道；手機收到通知時會換成真正的稱呼


// ---------- 即時同步（SSE） ----------
const streams = new Set();
let presence = { elderAt: 0, hw: 'off' };
const sse = (res, type, payload) => res.write(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
const broadcast = (type, payload) => streams.forEach((s) => { try { sse(s, type, payload); } catch (e) {} });
setInterval(() => streams.forEach((s) => { try { s.write(': ping\n\n'); } catch (e) {} }), 25000);

const commit = (mutator) => {
  if (!store.data) return;
  const prev = store.data;
  const next = mutator(prev);
  if (!next || next === prev) return;
  store = { rev: store.rev + 1, data: next };
  writeJSON('store.json', store);
  broadcast('data', store);
};

// ---------- 通知：Web Push ＋ LINE ----------
async function pushTo(role, payload) {
  if (!webpush) return 0;
  const targets = subs.filter((s) => s.role === role);
  let sent = 0;
  await Promise.all(targets.map(async (s) => {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify({ ...payload, key: cfg.accessKey, url: `/#${role}` }), { TTL: 3600, urgency: 'high' });
      sent++;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        subs = subs.filter((x) => x !== s);   // 訂閱已失效（解除安裝、清除資料）
        writeJSON('subs.json', subs);
      } else {
        console.warn('推播失敗', err.statusCode || '', err.body || err.message);
      }
    }
  }));
  return sent;
}

async function lineCall(apiPath, body) {
  if (!cfg.lineToken) return false;
  try {
    const r = await fetch(cfg.lineApi + apiPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.lineToken}` },
      body: JSON.stringify(body),
    });
    if (!r.ok) console.warn('LINE API 錯誤', r.status, await r.text());
    return r.ok;
  } catch (e) { console.warn('LINE 連線失敗', e.message); return false; }
}
const quick = (labels) => ({ items: labels.map((l) => ({ type: 'action', action: { type: 'message', label: l, text: l } })) });
const lineText = (text, quickLabels) => ({ type: 'text', text, ...(quickLabels ? { quickReply: quick(quickLabels) } : {}) });
async function lineTo(role, text, quickLabels) {
  const users = lineUsers.filter((u) => u.role === role);
  await Promise.all(users.map((u) => lineCall('/v2/bot/message/push', { to: u.userId, messages: [lineText(text, quickLabels)] })));
  return users.length;
}
const lineReply = (token, text, quickLabels) => lineCall('/v2/bot/message/reply', { replyToken: token, messages: [lineText(text, quickLabels)] });

/**
 * notify(role, { title, body, kind, slot, tag }, { line: 文字 | false, quick: [按鈕] })
 * kind: dose / late / missed / call / info
 */
async function notify(role, n, opt = {}) {
  const pushed = await pushTo(role, n);
  let lined = 0;
  if (opt.line !== false) lined = await lineTo(role, opt.line || `【${n.title}】\n${n.body}`, opt.quick);
  console.log(`通知 ${role === 'elder' ? '長輩' : '家屬'}：${n.title}（推播 ${pushed}、LINE ${lined}）`);
}

// ---------- 服藥記錄 ----------
// 找「現在該吃」的時段：已到時間且未記錄的時段中最近的一個；都沒有就找 60 分鐘內快到的
function findDueSlot(d, now = new Date(), earlyMin = 60) {
  const k = dateKey(now);
  const nm = nowMin(now);
  const open = SLOTS.filter((s) => {
    if (!medsForSlot(d.meds, s.key).length) return false;
    const st = d.logs?.[k]?.[s.key]?.status;
    if (st === 'taken' || st === 'missed') return false;
    const due = toMin(d.settings.slots[s.key]);
    const dueAt = new Date(now); dueAt.setHours(Math.floor(due / 60), due % 60, 0, 0);
    return !(d.installedAt && dueAt.getTime() < new Date(d.installedAt).getTime() - 60000 && due <= nm);
  }).map((s) => ({ s, due: toMin(d.settings.slots[s.key]) }));
  const passed = open.filter((x) => x.due <= nm).sort((a, b) => b.due - a.due)[0];
  if (passed) return passed.s;
  const soon = open.filter((x) => x.due - nm <= earlyMin).sort((a, b) => a.due - b.due)[0];
  return soon ? soon.s : undefined;
}

function markTaken(slotKey, source) {
  const k = dateKey();
  if (!store.data || store.data.logs?.[k]?.[slotKey]?.status === 'taken') return false;
  commit((d) => ({
    ...d,
    logs: { ...d.logs, [k]: { ...(d.logs?.[k] || {}), [slotKey]: { status: 'taken', at: new Date().toISOString(), source } } },
    events: addEvent(d.events, { type: 'taken', slot: slotKey, source }),
  }));
  return true;
}

// ---------- 排程：時間到提醒、未服用再提醒、漏服通知 ----------
let dayState = { date: '', slots: {} };
async function tick() {
  const d = store.data;
  if (!d || !d.settings) return;
  const now = new Date();
  const k = dateKey(now);
  const nm = nowMin(now);
  if (dayState.date !== k) dayState = { date: k, slots: {} };

  // 補藥：伺服器看不到庫存與領藥日，改由手機判斷後送出 refill 事件（見 onClientChange）

  for (const s of SLOTS) {
    const meds = medsForSlot(d.meds, s.key);
    if (!meds.length) continue;
    const rec = store.data.logs?.[k]?.[s.key];
    if (rec && (rec.status === 'taken' || rec.status === 'missed')) continue;
    const time = d.settings.slots[s.key];
    const due = toMin(time);
    if (nm < due) continue;
    const dueAt = new Date(now); dueAt.setHours(Math.floor(due / 60), due % 60, 0, 0);
    if (d.installedAt && dueAt.getTime() < new Date(d.installedAt).getTime() - 60000) continue;
    const st = dayState.slots[s.key] || (dayState.slots[s.key] = { count: 0, last: 0, lateSent: false });

    // 超過寬限時間 → 漏服
    if (nm >= due + Number(d.settings.graceMin || 30)) {
      commit((dd) => ({
        ...dd,
        logs: { ...dd.logs, [k]: { ...(dd.logs?.[k] || {}), [s.key]: { status: 'missed', at: now.toISOString() } } },
        events: addEvent(dd.events, { type: 'missed', slot: s.key }),
      }));
      await notify('family', { title: `${elderName()}${s.label}的藥漏服`, body: `${time} 的藥超過 ${d.settings.graceMin} 分鐘仍未服用。`, kind: 'missed', slot: s.key, tag: `missed-${k}-${s.key}` });
      await notify('elder', { title: `${s.label}的藥還沒吃`, body: '已經通知家人。要不要補吃，請先問家人或藥師。', kind: 'missed', slot: s.key, tag: `dose-${k}-${s.key}` }, { line: false });
      continue;
    }

    const sn = d.snooze?.[s.key];
    if (sn && sn.date === k && sn.until > now.getTime()) continue;
    const interval = Number(d.settings.repeatMin || 5) * 60000;
    if (st.count === 0 || now.getTime() - st.last >= interval) {
      st.count += 1;
      st.last = now.getTime();
      const late = st.count > 1;
      // 藥名在手機上才補上（sw.js 讀手機本機資料）；LINE 只說時段，不寫藥名
      await notify('elder', {
        title: late ? `${s.label}的藥還沒吃喔（第 ${st.count} 次提醒）` : `${elderName()}，${s.label}吃藥時間到了`,
        body: `${s.label}有 ${meds.length} 種藥要吃，打開 App 看要吃哪些。`,
        kind: late ? 'late' : 'dose', slot: s.key, tag: `dose-${k}-${s.key}`,
      }, {
        // LINE 只在第一次提醒時傳，避免用完免費額度
        line: late ? false : `【吃藥時間到了】${s.label} ${time}\n要吃哪些藥請打開用藥小幫手查看。\n吃完請按下方「我吃了」`,
        quick: ['我吃了'],
      });
      if (late && !st.lateSent) {
        st.lateSent = true;
        commit((dd) => ({ ...dd, events: addEvent(dd.events, { type: 'late', slot: s.key }) }));
        await notify('family', { title: `${elderName()}${s.label}的藥還沒吃`, body: `${time} 的藥時間已到，尚未服用，已再次提醒。`, kind: 'info', tag: `late-${k}-${s.key}` }, { line: false });
      }
    }
  }
}

// 客戶端改了資料 → 找出需要通知的變化
async function onClientChange(prev, next) {
  const prevCalls = new Set((prev?.calls || []).map((c) => c.id));
  for (const c of next.calls || []) {
    if (prevCalls.has(c.id) || c.ack) continue;
    await notify('elder', { title: '家人提醒', body: '家人傳了一則提醒給您。', enc: c.enc, kind: 'call', slot: c.slot || null, callId: c.id, tag: `call-${c.id}` }, {
      line: '【家人提醒】\n家人傳了一則提醒給您，請打開用藥小幫手查看。',
      quick: c.slot ? ['我吃了', '知道了'] : ['知道了'],
    });
  }
  const prevEvents = new Set((prev?.events || []).map((e) => e.id));
  for (const e of next.events || []) {
    if (prevEvents.has(e.id)) continue;
    if (Date.now() - new Date(e.at || 0).getTime() > 15 * 60000) continue;   // 舊事件不再通知
    if (e.type === 'call_ack') await notify('family', { title: `${elderName()}已確認提醒`, body: '長輩已經看到您的提醒。', enc: e.enc, kind: 'info', tag: `ack-${e.id}` }, { line: false });
    if (e.type === 'refill') await notify('family', { title: `${elderName()}需要補藥`, body: '有藥快吃完或該領藥了，請打開 App 查看。', enc: e.enc, kind: 'info', tag: `refill-${e.id}` }, { line: '【需要補藥】\n有藥快吃完或該領藥了，請打開用藥小幫手查看。' });
  }
}

function ackCall(callId, took) {
  const c = (store.data?.calls || []).find((x) => !x.ack && (!callId || x.id === callId));
  if (!c) return null;
  commit((d) => ({
    ...d,
    calls: d.calls.map((x) => (x.id === c.id ? { ...x, ack: true, ackAt: new Date().toISOString(), took } : x)),
    events: addEvent(d.events, { type: 'call_ack', enc: c.enc }),
  }));
  notify('family', { title: `${elderName()}已確認提醒`, body: '長輩已經看到您的提醒。', enc: c.enc, kind: 'info', tag: `ack-${c.id}` }, { line: false });
  if (took && c.slot) markTaken(c.slot, 'line');
  return c;
}

function todaySummary() {
  const d = store.data;
  if (!d) return '尚無資料';
  const k = dateKey();
  return SLOTS.filter((s) => medsForSlot(d.meds, s.key).length).map((s) => {
    const r = d.logs?.[k]?.[s.key];
    const st = r?.status === 'taken' ? `已服用 ${fmtTime(r.at)}` : r?.status === 'missed' ? '漏服' : nowMin() >= toMin(d.settings.slots[s.key]) ? '尚未服用' : '還沒到';
    return `${s.label} ${d.settings.slots[s.key]}：${st}`;
  }).join('\n');
}

// ---------- LINE webhook ----------
async function handleLine(events) {
  for (const ev of events || []) {
    const userId = ev.source?.userId;
    if (!userId) continue;
    const me = lineUsers.find((u) => u.userId === userId);
    if (ev.type === 'follow') {
      await lineReply(ev.replyToken, '歡迎使用用藥小幫手！\n長輩請傳：綁定長輩 綁定碼\n家屬請傳：綁定家屬 綁定碼\n（綁定碼在家屬版 App 的「設定」頁）');
      continue;
    }
    if (ev.type !== 'message' || ev.message?.type !== 'text') continue;
    const t = String(ev.message.text || '').replace(/\s+/g, '');
    const bind = t.match(/^綁定(長輩|家屬)(\d{6})$/);
    if (bind) {
      if (bind[2] !== cfg.bindCode) { await lineReply(ev.replyToken, '綁定碼不正確，請到家屬版 App 設定頁確認。'); continue; }
      const role = bind[1] === '長輩' ? 'elder' : 'family';
      lineUsers = [...lineUsers.filter((u) => u.userId !== userId), { userId, role, at: new Date().toISOString() }];
      writeJSON('line.json', lineUsers);
      await lineReply(ev.replyToken, role === 'elder' ? '綁定成功！時間到了會用 LINE 提醒您吃藥，吃完回覆「我吃了」就好。' : '綁定成功！長輩漏服藥或確認提醒時，會用 LINE 通知您。');
      continue;
    }
    if (!me) { await lineReply(ev.replyToken, '請先綁定：傳「綁定長輩 綁定碼」或「綁定家屬 綁定碼」'); continue; }

    if (/^(我吃了|吃了|吃過了|已服用|已經吃了)$/.test(t)) {
      if (me.role !== 'elder') { await lineReply(ev.replyToken, '「我吃了」要由長輩的 LINE 傳送喔。'); continue; }
      const pending = (store.data?.calls || []).find((x) => !x.ack && x.slot);
      if (pending) ackCall(pending.id, true);
      const s = pending ? slotOf(pending.slot) : findDueSlot(store.data);
      if (s && (pending || markTaken(s.key, 'line'))) await lineReply(ev.replyToken, `好的，已經記錄${s.label}的藥了。`);
      else await lineReply(ev.replyToken, '現在沒有需要吃的藥喔。');
    } else if (t === '知道了') {
      const c = ackCall(null, false);
      await lineReply(ev.replyToken, c ? '好的，已經告訴家人。' : '目前沒有新的提醒。');
    } else if (/^(今天|查詢|狀態)$/.test(t)) {
      await lineReply(ev.replyToken, `今天的用藥：\n${todaySummary()}`);
    } else {
      await lineReply(ev.replyToken, me.role === 'elder' ? '吃完藥回覆「我吃了」，想看今天的狀況回覆「今天」。' : '回覆「今天」可查看長輩今天的用藥狀況。', me.role === 'elder' ? ['我吃了', '今天'] : ['今天']);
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
          daysEvidence: { type: 'STRING' }, freq: { type: 'STRING' },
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
    daysEvidence: str(m.daysEvidence, 40), freq: str(m.freq, 4).toUpperCase(),
  }));
  const lines = (parsed.lines || []).map((l) => str(l, 200)).slice(0, 120);
  return { medications: meds, lines };
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const readBody = (req) => new Promise((resolve) => {
  const chunks = [];
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size < 5e6) chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
});

function serveStatic(req, res, pathname, url) {
  // 主畫面圖示的啟動網址：帶正確存取碼來要 manifest 時，start_url 會含存取碼和角色
  if (pathname === '/manifest.webmanifest') {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf8'));
      if (url && url.searchParams.get('key') === cfg.accessKey) {
        const role = url.searchParams.get('role') === 'family' ? 'family' : 'elder';
        m.start_url = `/?key=${encodeURIComponent(cfg.accessKey)}#${role}`;
        if (role === 'family') m.name = m.short_name = '用藥小幫手家屬版';
      }
      res.writeHead(200, { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(m));
    } catch (e) { /* 讀不到就照一般檔案處理 */ }
  }
  let rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const candidates = [path.join(PUBLIC_DIR, rel)];
  for (const file of candidates) {
    if (!file.startsWith(PUBLIC_DIR)) continue;
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      const headers = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' };
      if (rel === '/sw.js' || rel === '/index.html') headers['Cache-Control'] = 'no-cache';
      res.writeHead(200, headers);
      fs.createReadStream(file).pipe(res);
      return;
    }
  }
  res.writeHead(404); res.end('Not found');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  // 給「定時叫醒」服務用（UptimeRobot 每 5 分鐘＋cron-job.org 每 10 分鐘），不用存取碼、不回傳任何資料
  if (p === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end('ok'); }
  if (!p.startsWith('/api/')) return serveStatic(req, res, p, url);

  // LINE webhook（以簽章驗證，不用存取碼）
  if (p === '/api/line/webhook' && req.method === 'POST') {
    const raw = await readBody(req);
    const sig = crypto.createHmac('sha256', cfg.lineSecret || '').update(raw).digest('base64');
    if (!cfg.lineSecret || sig !== req.headers['x-line-signature']) { res.writeHead(401); return res.end(); }
    res.writeHead(200); res.end();
    try { await handleLine(JSON.parse(raw.toString('utf8')).events); } catch (e) { console.warn('LINE webhook 錯誤', e.message); }
    return;
  }

  const key = req.headers['x-medcare-key'] || url.searchParams.get('key');
  if (key !== cfg.accessKey) return send(res, 401, { error: '存取碼錯誤，請用伺服器啟動時印出的連結開啟' });

  try {
    if (p === '/api/ping') return send(res, 200, { ok: true });
    if (p === '/api/data' && req.method === 'GET') return send(res, 200, store);
    if (p === '/api/data' && req.method === 'PUT') {
      const body = JSON.parse((await readBody(req)).toString('utf8'));
      if (body.rev !== store.rev) return send(res, 409, store);
      const clean = sanitizeWire(body.data);
      if (!clean) return send(res, 400, { error: '只接受加密過的資料，請重新整理 App' });
      const prev = store.data;
      store = { rev: store.rev + 1, data: clean };
      writeJSON('store.json', store);
      send(res, 200, { rev: store.rev });
      broadcast('data', store);
      if (prev) onClientChange(prev, store.data);
      return;
    }
    if (p === '/api/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 3000\n\n');
      streams.add(res);
      sse(res, 'data', store);
      sse(res, 'presence', presence);
      req.on('close', () => streams.delete(res));
      return;
    }
    if (p === '/api/heartbeat' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      presence = { elderAt: Date.now(), hw: body.hw || 'off' };
      broadcast('presence', presence);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/push/key') return send(res, 200, { enabled: !!webpush, publicKey: vapid?.publicKey || '' });
    if (p === '/api/push/subscribe' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8'));
      if (!body.subscription?.endpoint || !['elder', 'family'].includes(body.role)) return send(res, 400, { error: 'bad request' });
      subs = [...subs.filter((s) => s.subscription.endpoint !== body.subscription.endpoint), { role: body.role, subscription: body.subscription, device: body.device || '', at: new Date().toISOString() }];
      writeJSON('subs.json', subs);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/push/test' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8'));
      const n = await pushTo(body.role, { title: '測試通知', body: '看到這則通知，代表手機通知已開啟成功。', kind: 'info', tag: 'test' });
      return send(res, 200, { sent: n });
    }
    if (p === '/api/taken' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8'));
      const pending = body.callId ? (store.data?.calls || []).find((c) => c.id === body.callId && !c.ack) : null;
      if (pending) { ackCall(pending.id, false); }
      const ok = slotOf(body.slot) ? markTaken(body.slot, body.source || 'notification') : false;
      return send(res, 200, { ok });
    }
    if (p === '/api/ack' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const c = ackCall(body.callId || null, false);
      return send(res, 200, { ok: !!c });
    }
    if (p === '/api/prescription/parse' && req.method === 'POST') {
      if (!cfg.geminiKey) return send(res, 503, { error: '伺服器未設定 GEMINI_API_KEY' });
      const body = JSON.parse((await readBody(req)).toString('utf8'));
      if (!body.image) return send(res, 400, { error: '沒有照片' });
      try {
        const out = await parsePrescriptionAI(body.image, body.mime || 'image/jpeg');
        return send(res, 200, out);
      } catch (e) {
        console.warn('處方箋辨識失敗', e.message);
        return send(res, 502, { error: e.message });
      }
    }
    if (p === '/api/info') {
      return send(res, 200, {
        bindCode: cfg.bindCode,
        publicUrl: cfg.publicUrl,
        e2e: !!store.data?.enc,
        push: { enabled: !!webpush, elder: subs.filter((s) => s.role === 'elder').length, family: subs.filter((s) => s.role === 'family').length },
        line: { enabled: !!(cfg.lineToken && cfg.lineSecret), elder: lineUsers.filter((u) => u.role === 'elder').length, family: lineUsers.filter((u) => u.role === 'family').length },
      });
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    console.warn('API 錯誤', p, e.message);
    return send(res, 500, { error: e.message });
  }
});

server.listen(cfg.port, () => {
  const base = cfg.publicUrl || `http://localhost:${cfg.port}`;
  console.log('\n用藥小幫手伺服器已啟動');
  console.log(`  長輩版：${base}/?key=${cfg.accessKey}#elder`);
  console.log(`  家屬版：${base}/?key=${cfg.accessKey}#family`);
  const onCloud = !!cfg.publicUrl && !/localhost|127\.0\.0\.1/.test(cfg.publicUrl) && !/trycloudflare/.test(cfg.publicUrl);
  console.log(onCloud
    ? `  藥盒電腦（接 Arduino 的那台電腦用 Chrome 開一次）：${base}/?key=${cfg.accessKey}&hw=1#elder`
    : `  藥盒電腦（接 Arduino 的這台電腦用）：http://localhost:${cfg.port}/?key=${cfg.accessKey}#elder`);
  if (onCloud) console.log(`  叫醒網址（給 UptimeRobot 每 5 分鐘＋cron-job.org 每 10 分鐘）：${base}/healthz`);
  console.log(`  資料保存：${storage.enabled ? 'Upstash 雲端備份（重開不會遺失）' : process.env.RENDER ? '⚠ 只存在 Render 暫存空間，重開會清空（建議設定 UPSTASH_REDIS_REST_URL／TOKEN）' : '本機 data/ 資料夾'}`);
  if (process.env.RENDER && !storage.enabled && !process.env.MEDCARE_ACCESS_KEY) console.log('  ⚠ 沒設定 MEDCARE_ACCESS_KEY：Render 重開後存取碼會變，手機要重新加入主畫面');
  if (process.env.RENDER && !storage.enabled && !process.env.VAPID_PRIVATE_KEY) console.log('  ⚠ 沒設定 VAPID 金鑰：Render 重開後長輩手機要重新開通知');
  console.log(`  手機推播：${webpush ? '已啟用' : '未啟用（請 npm install）'}`);
  console.log(`  處方箋 AI 辨識：${cfg.geminiKey ? `已啟用（${cfg.geminiModel}）` : '未啟用（選配，設定 GEMINI_API_KEY；沒設定時用手機本機辨識）'}`);
  if (cfg.lineToken && cfg.lineSecret) console.log(`  LINE：已設定，Webhook 網址 ${base}/api/line/webhook，綁定碼 ${cfg.bindCode}`);
  if (!cfg.publicUrl) console.log('\n  手機要收推播需 https：另開終端機執行 cloudflared tunnel --url http://localhost:' + cfg.port + '\n  再用它給的 https 網址取代上面的 http://localhost:' + cfg.port + '\n');
});
setInterval(() => { tick().catch((e) => console.warn('排程錯誤', e.message)); }, cfg.tickMs);
setTimeout(() => tick().catch(() => {}), 1000);
