/* 用藥小幫手 Service Worker：接收推播並顯示在手機通知欄 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// ---- 端對端加密：伺服器送來的通知不含藥名；在手機上用本機資料補上 ----
// App 會把「每個時段要吃的藥」和解密金鑰存在這支手機的 IndexedDB（medcare-e2e），不會上傳
const idbGet = (k) => new Promise((resolve) => {
  try {
    const r = indexedDB.open('medcare-e2e', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => resolve(undefined);
    r.onsuccess = () => {
      try {
        const q = r.result.transaction('kv', 'readonly').objectStore('kv').get(k);
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => resolve(undefined);
      } catch (e) { resolve(undefined); }
    };
  } catch (e) { resolve(undefined); }
});
const b64ToBuf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
// 多位長輩：每位長輩的資料依存取碼前 8 碼分開存（和 App 的 nsKey 一致）
const nsOf = (p) => (p && p.key ? String(p.key).slice(0, 8) : '');
const nsGet = (k, ns) => idbGet(ns ? `${k}:${ns}` : k);
async function decryptText(enc, ns) {
  try {
    const saved = await nsGet('key', ns);
    const [v, iv, ct] = String(enc || '').split('.');
    if (!saved || v !== 'v1') return null;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(iv) }, saved.key, b64ToBuf(ct));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { return null; }
}
async function enrich(p) {
  const ns = nsOf(p);
  const cache = await nsGet('notify', ns);
  const name = cache && cache.elderName;
  if (name && p.title) p.title = p.title.replace(/^長輩/, name);
  if ((p.kind === 'dose' || p.kind === 'late') && p.slot && cache && cache.slots && cache.slots[p.slot] && cache.slots[p.slot].text) {
    const s = cache.slots[p.slot];
    p.body = `${s.where ? `${s.where}。` : ''}請吃：${s.text}。${s.water ? '記得配一杯溫開水。' : ''}`;
  }
  if (p.enc) {
    const v = await decryptText(p.enc, ns);
    if (p.kind === 'call' && v && v.message) p.body = v.from ? `${v.from}：${v.message}` : v.message;
    else if (typeof v === 'string' && v) p.body = p.kind === 'info' && /確認/.test(p.title || '') ? `「${v}」` : v;
    else if (v && v.message && p.kind === 'info') p.body = `「${v.message}」`;
  }
  delete p.enc;
  return p;
}

self.addEventListener('push', (event) => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch (e) { p = { title: '用藥小幫手', body: event.data ? event.data.text() : '' }; }
  event.waitUntil((async () => {
    p = await enrich(p).catch(() => p);
    // App 正開在畫面上時，App 自己會全螢幕提醒，就不重複跳通知
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (['dose', 'late', 'call'].includes(p.kind) && wins.some((w) => w.focused && w.visibilityState === 'visible')) return;

    const actions = [];
    if ((p.kind === 'dose' || p.kind === 'late' || (p.kind === 'call' && p.slot)) && p.slot) actions.push({ action: 'taken', title: '我吃了' });
    if (p.kind === 'call') actions.push({ action: 'ack', title: '知道了' });
    await self.registration.showNotification(p.title || '用藥小幫手', {
      body: p.body || '',
      tag: p.tag || undefined,
      renotify: !!p.tag,
      requireInteraction: p.kind !== 'info',
      vibrate: [400, 150, 400, 150, 800],
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      data: p,
      actions,
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  const n = event.notification;
  const p = n.data || {};
  n.close();
  const post = (path, body) => fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-medcare-key': p.key || '' },
    body: JSON.stringify(body),
  });

  if (event.action === 'taken' && p.slot) {
    event.waitUntil(post('/api/taken', { slot: p.slot, callId: p.callId, source: 'notification' })
      .then(() => self.registration.showNotification('已經記錄了', { body: '好的，辛苦了！', tag: 'taken-ok', icon: 'icon-192.png' })));
    return;
  }
  if (event.action === 'ack') {
    event.waitUntil(post('/api/ack', { callId: p.callId }));
    return;
  }
  // 點通知本身 → 打開 App
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find((x) => new URL(x.url).origin === self.location.origin);
    if (w) { await w.focus(); return; }
    await self.clients.openWindow(p.url || '/');
  })());
});
