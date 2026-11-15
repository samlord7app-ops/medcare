'use strict';
// Google 雲端硬碟文字辨識：照片上傳成 Google 文件（Google 會自動辨識文字）→ 讀出文字 → 立刻永久刪除
// 用「專用 Google 帳號」授權一次（OAuth，權限只有 drive.file：只能碰這個程式自己建立的檔案）
// 需要的環境變數：GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET；授權後的長期授權碼存在 GOOGLE_REFRESH_TOKEN 或 Upstash
const crypto = require('crypto');

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
let refreshToken = (process.env.GOOGLE_REFRESH_TOKEN || '').trim();
let access = { token: '', exp: 0 };
let lastError = '';
let okCount = 0;
let failCount = 0;
let lastOkAt = '';
const states = new Map();   // 授權流程的一次性代碼

const cfgOk = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const ready = () => cfgOk() && !!refreshToken;
const status = () => ({ configured: cfgOk(), authorized: !!refreshToken, ok: okCount, fail: failCount, lastOkAt, lastError: lastError.slice(0, 200) });

let storage = null;
async function init(store) {
  storage = store;
  if (!refreshToken && storage?.enabled) {
    try { const j = await storage.kvGet('google:ocr'); if (j?.refresh) refreshToken = j.refresh; } catch (e) {}
  }
  console.log(`  Google 雲端辨識：${ready() ? '已授權，可以使用' : cfgOk() ? '還沒授權（請到管理頁按「授權 Google 雲端辨識」）' : '未設定（沒有 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET）'}`);
}

function authUrl(base) {
  const state = crypto.randomBytes(16).toString('hex');
  states.set(state, Date.now());
  for (const [k, t] of states) if (Date.now() - t > 15 * 60000) states.delete(k);
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: `${base}/api/google/callback`, response_type: 'code',
    scope: SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function callback(base, code, state) {
  if (!states.has(state)) throw new Error('授權逾時或來源不對，請回管理頁重新按一次');
  states.delete(state);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: `${base}/api/google/callback`, grant_type: 'authorization_code' }),
  });
  const j = await r.json();
  if (!r.ok || !j.refresh_token) throw new Error(j.error_description || j.error || '沒有拿到長期授權碼（請在 Google 帳號移除這個程式的授權後再試一次）');
  refreshToken = j.refresh_token;
  access = { token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  lastError = '';
  if (storage?.enabled) { try { await storage.kvSet('google:ocr', { refresh: refreshToken, at: new Date().toISOString() }, 3650 * 864e5); } catch (e) {} }
  return refreshToken;
}

async function token() {
  if (access.token && Date.now() < access.exp) return access.token;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: refreshToken, grant_type: 'refresh_token' }),
  });
  const j = await r.json();
  if (!r.ok) {
    const e = new Error(j.error === 'invalid_grant' ? 'Google 授權失效了，請到管理頁重新授權' : `Google 授權錯誤：${j.error_description || j.error || r.status}`);
    e.expired = j.error === 'invalid_grant';
    throw e;
  }
  access = { token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return access.token;
}

// 照片（base64）→ 文字
async function recognize(imageB64, mime = 'image/jpeg') {
  if (!ready()) throw new Error('伺服器還沒設定 Google 雲端辨識');
  const t = await token();
  const boundary = `medcare${crypto.randomBytes(8).toString('hex')}`;
  const meta = { name: `medcare-ocr-${Date.now()}`, mimeType: 'application/vnd.google-apps.document' };
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),
    Buffer.from(imageB64, 'base64'),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  let id = '';
  try {
    // 不指定 ocrLanguage：指定「zh」會被 Google 回 400 Invalid Value；不指定時 Google 會自動判斷中英文（實測繁中、英文都正確）
    const up = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': `multipart/related; boundary=${boundary}` }, body, signal: AbortSignal.timeout(60000),
    });
    const uj = await up.json().catch(() => ({}));
    if (!up.ok || !uj.id) throw Object.assign(new Error(`Google 雲端辨識錯誤 ${up.status}：${uj.error?.message || ''}`.slice(0, 200)), { status: up.status });
    id = uj.id;
    const ex = await fetch(`https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=text/plain`, { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(30000) });
    if (!ex.ok) throw new Error(`Google 雲端辨識讀取錯誤 ${ex.status}`);
    const text = (await ex.text()).replace(/^﻿/, '').replace(/^_+\s*/, '').trim();
    okCount++; lastOkAt = new Date().toISOString(); lastError = '';
    return text;
  } catch (e) {
    failCount++; lastError = e.message;
    throw e;
  } finally {
    // 不管成功失敗都永久刪除（不經過垃圾桶）
    if (id) {
      try { await fetch(`https://www.googleapis.com/drive/v3/files/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(20000) }); }
      catch (e) { console.warn('Google 暫存檔刪除失敗', id, e.message); }
    }
  }
}

module.exports = { init, ready, status, authUrl, callback, recognize, cfgOk };
