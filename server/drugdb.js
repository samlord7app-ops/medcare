'use strict';
// 食藥署「藥品外觀資料集」（政府資料開放平臺 9120，InfoId 42，每 7 天更新）
// 伺服器每週下載一次，整理成精簡版給手機：手機在「本機」比對藥名、帶出正確外觀和官方藥品圖片
// （照片和辨識出的藥名都不會送到伺服器；手機只下載這份公開資料）
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SOURCES = (process.env.DRUGDB_URL ? process.env.DRUGDB_URL.split(',') : [
  'https://data.fda.gov.tw/opendata/exportDataList.do?method=ExportData&InfoId=42&logType=3',   // JSON（ZIP）
  'https://data.fda.gov.tw/opendata/exportDataList.do?method=ExportData&InfoId=42&logType=2',   // CSV（ZIP）
  'https://raw.githubusercontent.com/kiang/data.fda.gov.tw/master/dataset/42.csv',               // 民間鏡像（備用）
]).map((s) => s.trim()).filter(Boolean);
// 用途（適應症）、主成分：食藥署「未註銷藥品許可證資料集」（9123，InfoId 37），用許可證字號對到上面的藥
// 檔案很大，用「邊下載邊解壓、邊讀邊丟」的方式處理，不會把整份檔案放進記憶體
const LIC_SOURCES = (process.env.DRUGLIC_URL ? process.env.DRUGLIC_URL.split(',') : [
  'https://data.fda.gov.tw/opendata/exportDataList.do?method=ExportData&InfoId=37&logType=2',   // CSV（ZIP）
  'https://raw.githubusercontent.com/kiang/data.fda.gov.tw/master/dataset/37.csv',               // 民間鏡像（備用）
]).map((s) => s.trim()).filter(Boolean);
const REFRESH_MS = 7 * 24 * 3600 * 1000;

let state = { rows: [], at: '', source: '', error: '', gz: null, etag: '' };
let lic = { map: new Map(), at: '', error: '' };   // 許可證字號 → [適應症, 主成分]
let licLoading = null;
let licFile = '';
let loading = null;
let cacheFile = '';

// ---- ZIP：只需要「把第一個檔案解出來」，用 Node 內建 zlib，不另外裝套件 ----
function unzipFirst(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) { if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('ZIP 格式不對');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = [];
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28); const xlen = buf.readUInt16LE(p + 30); const clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    files.push({ method, csize, off, name });
    p += 46 + nlen + xlen + clen;
  }
  const f = files.find((x) => /\.(json|csv|xml)$/i.test(x.name)) || files[0];
  if (!f) throw new Error('ZIP 裡沒有檔案');
  const lnlen = buf.readUInt16LE(f.off + 26); const lxlen = buf.readUInt16LE(f.off + 28);
  const start = f.off + 30 + lnlen + lxlen;
  const data = buf.slice(start, start + f.csize);
  return { name: f.name, data: f.method === 8 ? zlib.inflateRawSync(data) : data };
}

// ---- CSV（有引號、欄位裡可以換行）----
function parseCsv(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = (rows.shift() || []).map((h) => h.replace(/^﻿/, '').trim());
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}

// 欄位名稱：中文或英文都認得
const FIELD = {
  lic: ['許可證字號', 'Permit number', 'LicenseNo', 'license'],
  zh: ['中文品名', 'ChineseName', 'Product name (Chinese)'],
  en: ['英文品名', 'EnglishName', 'Product name (English)'],
  shape: ['形狀', 'Shape'], form: ['特殊劑型', 'Special dosage form'], color: ['顏色', 'Color'],
  smell: ['特殊氣味', 'Special smell'], score: ['刻痕', 'Traces'], size: ['外觀尺寸', 'Dimensions'],
  mark1: ['標註一', 'Annotation One'], mark2: ['標註二', 'Annotation Two'], img: ['外觀圖檔連結', 'Image file link', '外觀圖檔'],
  ind: ['適應症', 'Indication', 'Indications'], ing: ['主成分略述', 'Main ingredient', 'Ingredient'],
};
const get = (o, k) => { for (const n of FIELD[k]) { if (o[n] !== undefined && o[n] !== null) return String(o[n]).trim(); } return ''; };
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const blank = (s) => !s || /^(無|none|n\/?a|-|－)$/i.test(s);

// 外觀描述：「白色 圓形 膜衣錠，刻痕：一面有，標註：AML／5，約 8mm」
function lookText(o) {
  const color = get(o, 'color'); const shape = get(o, 'shape'); const form = get(o, 'form');
  const parts = [[color, shape, blank(form) ? '' : form].filter((x) => !blank(x)).join(' ')];
  const score = get(o, 'score'); if (!blank(score)) parts.push(`刻痕：${score}`);
  const marks = [get(o, 'mark1'), get(o, 'mark2')].filter((x) => !blank(x));
  if (marks.length) parts.push(`標註：${marks.join('／')}`);
  const size = get(o, 'size'); if (!blank(size)) parts.push(`大小：${size}`);
  const smell = get(o, 'smell'); if (!blank(smell)) parts.push(`氣味：${smell}`);
  return clean(parts.filter(Boolean).join('，')).slice(0, 160);
}
function imgOf(o) {
  const m = get(o, 'img').match(/https?:\/\/[^\s;,"]+/i);
  return m ? m[0].replace(/^http:\/\//i, 'https://') : '';
}

function compact(records) {
  const seen = new Set(); const rows = [];
  for (const o of records) {
    const zh = clean(get(o, 'zh')); const en = clean(get(o, 'en'));
    if (!zh && !en) continue;
    const row = [clean(get(o, 'lic')), zh, en, lookText(o), imgOf(o)];
    const key = row.join('|');
    if (seen.has(key)) continue;
    seen.add(key); rows.push(row);
  }
  return rows;
}

function parsePayload(buf) {
  let data = buf; let name = '';
  if (buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50) ({ data, name } = unzipFirst(buf));
  const text = data.toString('utf8').replace(/^﻿/, '');
  const t = text.trimStart();
  let records;
  if (t.startsWith('[') || t.startsWith('{')) {
    const j = JSON.parse(t);
    records = Array.isArray(j) ? j : j.data || j.records || j.result || Object.values(j).find(Array.isArray) || [];
  } else if (t.startsWith('<')) throw new Error(`拿到 XML 或網頁，不是資料（${name || ''}）`);
  else records = parseCsv(text);
  return compact(records);
}

// 每一筆：[許可證字號, 中文品名, 英文品名, 外觀, 圖片網址, 適應症, 主成分]（後兩個有對到許可證才有）
const shortInd = (s) => clean(s).replace(/^(適應症[:：]\s*)/, '').slice(0, 90);
function publish(rows, at, source) {
  const merged = rows.map((r) => { const x = lic.map.get(normLic(r[0])); return x ? [r[0], r[1], r[2], r[3], r[4], x[0], x[1]] : r.slice(0, 5); });
  const withInd = merged.filter((r) => r[5]).length;
  const body = JSON.stringify({ v: 2, at, source: 'FDA 藥品外觀資料集＋藥品許可證資料集', licAt: lic.at, withInd, rows: merged });
  state = { rows, at, source, error: state.error || '', gz: zlib.gzipSync(body), etag: `"${rows.length}-${Date.parse(at) || 0}-${withInd}-${Date.parse(lic.at) || 0}"` };
}
const normLic = (s) => String(s || '').replace(/\s+/g, '').replace(/[（(].*?[)）]/g, '');

// ---- 許可證資料：邊下載邊解壓（ZIP 只取第一個檔）、邊切 CSV ----
function csvStream(onRow) {
  let row = []; let cur = ''; let q = false; let pendingQuote = false; let skipLF = false;
  return {
    push(text) {
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (pendingQuote) { pendingQuote = false; if (c === '"') { cur += '"'; continue; } q = false; }
        if (skipLF) { skipLF = false; if (c === '\n') continue; }
        if (q) { if (c === '"') pendingQuote = true; else cur += c; continue; }
        if (c === '"') q = true;
        else if (c === ',') { row.push(cur); cur = ''; }
        else if (c === '\n' || c === '\r') { if (c === '\r') skipLF = true; row.push(cur); onRow(row); row = []; cur = ''; }
        else cur += c;
        if (cur.length > 20000) cur = cur.slice(0, 20000);   // 太長的欄位截掉，避免吃光記憶體
      }
    },
    end() { if (pendingQuote) q = false; if (cur || row.length) { row.push(cur); onRow(row); } },
  };
}
async function downloadLic() {
  const errs = [];
  const want = new Set(state.rows.map((r) => normLic(r[0])).filter(Boolean));   // 只留外觀資料裡有的藥，檔案比較小
  for (const url of LIC_SOURCES) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(300000), headers: { 'User-Agent': 'medcare-app (drug indication lookup)' } });
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const map = new Map();
      let head = null; let iLic = -1; let iInd = -1; let iIng = -1; let bad = '';
      const pickIdx = (h, names) => h.findIndex((x) => names.includes(x));
      const parser = csvStream((cells) => {
        if (!head) {
          head = cells.map((h) => h.replace(/^\uFEFF/, '').trim());
          iLic = pickIdx(head, FIELD.lic); iInd = pickIdx(head, FIELD.ind); iIng = pickIdx(head, FIELD.ing);
          if (iLic < 0 || iInd < 0) bad = `欄位不對（${head.slice(0, 6).join('、')}）`;
          return;
        }
        if (bad) return;
        const k = normLic(cells[iLic]);
        if (!k || (want.size && !want.has(k)) || map.has(k)) return;
        const ind = shortInd(cells[iInd]); const ing = iIng >= 0 ? clean(cells[iIng]).slice(0, 80) : '';
        if (ind || ing) map.set(k, [ind, ing]);
      });
      const dec = new TextDecoder('utf-8');
      // ZIP：先讀本地檔頭（30 bytes＋檔名＋額外欄位），後面的資料交給 inflateRaw 串流解壓
      let pre = Buffer.alloc(0); let inflater = null; let plain = false;
      const feedText = (buf) => { if (!bad) parser.push(dec.decode(buf, { stream: true })); };
      const reader = r.body.getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (bad) { try { await reader.cancel(); } catch (e) {} break; }
        const chunk = Buffer.from(value);
        if (inflater) { inflater.write(chunk); continue; }
        if (plain) { feedText(chunk); continue; }
        pre = Buffer.concat([pre, chunk]);
        if (pre.length < 30) continue;
        if (pre.readUInt32LE(0) !== 0x04034b50) { plain = true; feedText(pre); pre = null; continue; }
        const method = pre.readUInt16LE(8); const nlen = pre.readUInt16LE(26); const xlen = pre.readUInt16LE(28);
        if (pre.length < 30 + nlen + xlen) continue;
        if (method !== 8) throw new Error('ZIP 壓縮方式不支援');
        inflater = zlib.createInflateRaw();
        inflater.on('data', feedText);
        inflater.on('error', () => {});
        inflater.write(pre.slice(30 + nlen + xlen));
        pre = null;
      }
      if (inflater) await new Promise((res) => { inflater.once('end', res); inflater.once('close', res); inflater.end(); });
      if (bad) throw new Error(bad);
      parser.push(dec.decode());
      parser.end();
      if (map.size < 50) throw new Error(`資料太少（${map.size} 筆）`);
      lic = { map, at: new Date().toISOString(), error: '' };
      try { if (licFile) fs.writeFileSync(licFile, zlib.gzipSync(JSON.stringify({ at: lic.at, rows: [...map] }))); } catch (e) {}
      console.log(`  藥品許可證（適應症）：${map.size} 筆（${url.slice(0, 60)}）`);
      if (state.rows.length) publish(state.rows, state.at, state.source);
      return;
    } catch (e) { errs.push(`${url.slice(0, 60)}：${e.message}`); }
  }
  lic.error = errs.join('；');
  lic.failAt = Date.now();
  console.warn('藥品許可證資料下載失敗', lic.error);
}
function ensureLic() {
  const stale = !lic.at || Date.now() - Date.parse(lic.at) > REFRESH_MS;
  const backoff = lic.failAt && Date.now() - lic.failAt < 6 * 3600 * 1000;   // 下載失敗：6 小時後再試
  if (stale && !backoff && !licLoading && state.rows.length) licLoading = downloadLic().finally(() => { licLoading = null; });
}

async function download() {
  const errs = [];
  for (const url of SOURCES) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(120000), headers: { 'User-Agent': 'medcare-app (drug appearance lookup)' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      const rows = parsePayload(buf);
      if (rows.length < 100) throw new Error(`資料太少（${rows.length} 筆）`);
      const at = new Date().toISOString();
      publish(rows, at, url);
      setTimeout(() => ensureLic(), 1000);
      try { if (cacheFile) fs.writeFileSync(cacheFile, zlib.gzipSync(JSON.stringify({ at, source: url, rows }))); } catch (e) {}
      console.log(`  藥品外觀資料：${rows.length} 筆（${url.slice(0, 60)}）`);
      return;
    } catch (e) { errs.push(`${url.slice(0, 60)}：${e.message}`); }
  }
  state.error = errs.join('；');
  console.warn('藥品外觀資料下載失敗', state.error);
}

function ensure() {
  const stale = !state.at || Date.now() - Date.parse(state.at) > REFRESH_MS;
  if (stale && !loading) loading = download().finally(() => { loading = null; });
  else ensureLic();
  return loading;
}

function init(dataDir) {
  cacheFile = path.join(dataDir, 'drugdb.json.gz');
  licFile = path.join(dataDir, 'druglic.json.gz');
  try {
    const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(licFile)).toString('utf8'));
    if (Array.isArray(j.rows) && j.rows.length) { lic = { map: new Map(j.rows), at: j.at, error: '' }; console.log(`  藥品許可證（適應症）：讀取暫存 ${j.rows.length} 筆`); }
  } catch (e) {}
  try {
    const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(cacheFile)).toString('utf8'));
    if (Array.isArray(j.rows) && j.rows.length) { publish(j.rows, j.at, j.source); console.log(`  藥品外觀資料：讀取暫存 ${j.rows.length} 筆（${j.at.slice(0, 10)}）`); }
  } catch (e) {}
  setTimeout(() => ensure(), 5000);
  setInterval(() => ensure(), 12 * 3600 * 1000).unref?.();
}

// GET /api/drugdb：給手機下載（gzip、可快取）
async function handle(req, res) {
  if (!state.rows.length) { ensure(); if (loading) await Promise.race([loading, new Promise((r) => setTimeout(r, 25000))]); }
  if (!state.rows.length) {
    res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '120' });
    return res.end(JSON.stringify({ error: '藥品外觀資料還在下載，請稍後再試', detail: state.error.slice(0, 300) }));
  }
  ensure();
  if (req.headers['if-none-match'] === state.etag) { res.writeHead(304, { ETag: state.etag }); return res.end(); }
  const gzipOk = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=86400', ETag: state.etag, 'Access-Control-Allow-Origin': '*' };
  if (gzipOk) { res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' }); return res.end(state.gz); }
  res.writeHead(200, headers); return res.end(zlib.gunzipSync(state.gz));
}

const status = () => ({ count: state.rows.length, at: state.at, source: state.source, error: state.error.slice(0, 200), indCount: lic.map.size, indAt: lic.at, indError: lic.error.slice(0, 200) });

module.exports = { init, handle, status, _test: { parsePayload, unzipFirst, parseCsv, lookText, csvStream, downloadLic, setRows: (rows) => { state.rows = rows; }, lic: () => lic } };
