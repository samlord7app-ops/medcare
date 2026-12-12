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

// App 正在畫面上顯示這一杯的全螢幕提醒時，會每 2 秒告訴這裡（tag → 時間）；
// 這段時間收到的同一杯通知改成「不出聲」，免得和 App 的鈴聲、語音疊在一起
const visibleAlarm = new Map();
// 剛按過「我吃了」的通知：晚到的每秒提醒不要再冒出來
const takenTags = new Map();
self.addEventListener('message', (event) => {
  const m = event.data || {};
  if (m.type === 'alarm-visible' && m.tag) visibleAlarm.set(m.tag, Date.now());
  if (m.type === 'taken' && m.tag) takenTags.set(m.tag, Date.now());
});
const recent = (map, tag, ms) => !!tag && map.has(tag) && Date.now() - map.get(tag) < ms;

self.addEventListener('push', (event) => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch (e) { p = { title: '用藥小幫手', body: event.data ? event.data.text() : '' }; }
  event.waitUntil((async () => {
    // 別的地方已經記錄吃了（藥盒按鈕、另一台手機、LINE、家屬）：把通知欄裡這一杯的提醒收掉
    if (p.kind === 'clear') {
      const tags = Array.isArray(p.tags) ? p.tags : [p.tag];
      tags.filter(Boolean).forEach((t) => takenTags.set(t, Date.now()));
      const open = (await self.registration.getNotifications()).filter((n) => tags.includes(n.tag));
      if (open.length) { open.forEach((n) => n.close()); return; }
      // 瀏覽器規定收到推播要顯示通知：通知欄本來就沒有這則，就顯示一下馬上收掉（不出聲）
      await self.registration.showNotification('已經記錄吃了', { body: '', tag: 'taken-clear', silent: true });
      (await self.registration.getNotifications({ tag: 'taken-clear' })).forEach((n) => n.close());
      return;
    }
    p = await enrich(p).catch(() => p);
    // 吃藥提醒一律跳通知（含聲音、震動）。
    // 以前「App 開著就不跳」：但 iPhone／部分 Android 在 App 退到背景或螢幕鎖住時，
    // 仍會回報 App「在畫面上」，結果提醒被吞掉，只看得到後來的漏服通知。
    // 現在一律顯示；長輩在 App 裡按「我吃了」時，App 會把這則通知收掉。

    // 剛記錄吃了，卻還收到這一杯晚到的提醒：照規定要顯示通知，但不出聲、馬上收掉
    if ((p.kind === 'dose' || p.kind === 'late') && recent(takenTags, p.tag, 5 * 60000)) {
      await self.registration.showNotification(p.title || '用藥小幫手', { body: p.body || '', tag: p.tag, silent: true, data: p });
      const list = await self.registration.getNotifications({ tag: p.tag });
      list.forEach((n) => n.close());
      return;
    }
    const quiet = (p.kind === 'dose' || p.kind === 'late') && recent(visibleAlarm, p.tag, 5000);

    const actions = [];
    if ((p.kind === 'dose' || p.kind === 'late' || (p.kind === 'call' && p.slot)) && p.slot) actions.push({ action: 'taken', title: p.watch ? '他吃了' : '我吃了' });
    if (p.kind === 'call') actions.push({ action: 'ack', title: '知道了' });
    await self.registration.showNotification(p.title || '用藥小幫手', {
      body: p.body || '',
      tag: p.tag || undefined,
      renotify: !!p.tag && !quiet,
      requireInteraction: p.kind !== 'info',
      silent: quiet,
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
    if (p.tag) takenTags.set(p.tag, Date.now());
    event.waitUntil(post('/api/taken', { slot: p.slot, callId: p.callId, source: 'notification' })
      .then(() => self.registration.showNotification('已經記錄了', { body: '好的，辛苦了！', tag: 'taken-ok', icon: 'icon-192.png' })));
    return;
  }
  if (event.action === 'ack') {
    event.waitUntil(post('/api/ack', { callId: p.callId }));
    return;
  }
  // 點通知本身 → 打開 App；吃藥通知直接開到那一杯的全螢幕吃藥畫面（網址帶 open=那一杯）
  event.waitUntil((async () => {
    const isDose = (p.kind === 'dose' || p.kind === 'late' || p.kind === 'missed') && p.slot;
    let url = p.url || '/';
    if (isDose && p.kind !== 'missed') {
      const u = new URL(url, self.location.origin);
      u.searchParams.set('open', p.slot);
      url = u.pathname + u.search + u.hash;
    }
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // 找開著的「長輩版」視窗（同一位長輩）；家屬版視窗不拿來用
    const role = isDose ? 'elder' : '';
    const same = (x) => { try { const a = new URL(x.url); return a.origin === self.location.origin && (!p.key || a.searchParams.get('key') === p.key) && (!role || a.hash === '#' + role); } catch (e) { return false; } };
    const w = wins.find(same) || (isDose ? null : wins.find((x) => new URL(x.url).origin === self.location.origin));
    if (w) {
      await w.focus();
      if (isDose && p.kind !== 'missed') w.postMessage({ type: 'open-alarm', slot: p.slot, kind: p.kind, round: p.round || 1 });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
