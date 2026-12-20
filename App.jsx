import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';

/* =========================================================================
 * 智慧用藥提醒 App（高齡版＋家屬版）
 * - 高齡版：早中晚定時提醒（聲音＋視覺）、藥品注意事項、漏服偵測、找我的藥（不提供仿單查詢）
 * - 家屬版：用藥紀錄、手動提醒（App 通知＋聲音）、藥品管理、設定
 * - 硬體：透過 WebSocket 連到 Processing，再由 Processing 以序列埠連 Arduino
 * 原型階段：兩端資料以 localStorage + BroadcastChannel 同步（同一台電腦開兩個分頁）
 * 正式上線時，把 useSharedData 換成 Firebase / 自架後端即可。
 * ========================================================================= */

// ---------- Icons（沿用原版） ----------
const BellIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>;
const PillIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>;
const SettingsIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>;
const CheckCircleIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
const WarningIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>;
const PhoneIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>;
const LockIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>;
const UserIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>;
const XIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>;
const MicrophoneIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" /></svg>;
const SearchIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>;
const PlusIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>;
const TrashIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>;
// 新增圖示
const ClockIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
const WaterIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3c3 4 6 7.5 6 11a6 6 0 11-12 0c0-3.5 3-7 6-11z" /></svg>;
const VolumeIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /></svg>;
const MuteIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l4-4m0 4l-4-4" /></svg>;
const SendIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>;
const ChartIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>;
const EditIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>;
const BoltIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>;
const CameraIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>;
const HomeIcon = ({ className = "w-6 h-6" }) => <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>;

const ToggleSwitch = ({ checked, onChange }) => (
  <div className={`w-14 h-8 flex items-center rounded-full p-1 cursor-pointer transition-colors shrink-0 ${checked ? 'bg-blue-500' : 'bg-gray-300'}`} onClick={onChange}>
    <div className={`bg-white w-6 h-6 rounded-full shadow-md transform transition-transform ${checked ? 'translate-x-6' : 'translate-x-0'}`}></div>
  </div>
);

// 數字欄位：可以整個刪掉重打。打字中先存在畫面上，數字合理才寫入；
// 離開欄位時如果是空的或不合理，就自動補回原本的數字（或最小值）。
const NumField = ({ value, onCommit, min = 0, max, step, ...rest }) => {
  const [text, setText] = useState(value == null ? '' : String(value));
  const editing = useRef(false);
  const timer = useRef(null);
  useEffect(() => { if (!editing.current) setText(value == null ? '' : String(value)); }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const ok = (t) => { if (t === '' || t == null) return null; const n = Number(t); if (!isFinite(n) || n < min || (max != null && n > max)) return null; return n; };
  // 打字停下 1.5 秒或離開欄位才存，避免打「30」時先存成「3」
  const commit = (t) => { clearTimeout(timer.current); const n = ok(t); if (n != null && n !== value) onCommit(n); return n; };
  return (
    <input
      type="number" inputMode="numeric" min={min} max={max} step={step} {...rest}
      value={text}
      onFocus={(e) => { editing.current = true; e.target.select(); }}
      onChange={(e) => { const t = e.target.value; setText(t); clearTimeout(timer.current); timer.current = setTimeout(() => commit(t), 1500); }}
      onBlur={() => { editing.current = false; const n = commit(text); setText(n == null ? (value == null ? String(min) : String(value)) : String(n)); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
};

// 時間欄位：清空時不會把空白存進去，離開欄位後恢復原本的時間
const TimeField = ({ value, onCommit, ...rest }) => {
  const [text, setText] = useState(value || '');
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setText(value || ''); }, [value]);
  const valid = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '');
  return (
    <input
      type="time" {...rest}
      value={text}
      onFocus={() => { editing.current = true; }}
      onChange={(e) => { const t = (e.target.value || '').slice(0, 5); setText(t); if (valid(t) && t !== value) onCommit(t); }}
      onBlur={() => { editing.current = false; if (!valid(text)) setText(value || ''); }}
    />
  );
};

// ---------- 常數與工具 ----------
const SLOTS = [
  { key: 'morning', label: '早上', short: '早', card: 'bg-amber-50 border-amber-300', text: 'text-amber-700', solid: 'bg-amber-500' },
  { key: 'noon', label: '中午', short: '中', card: 'bg-sky-50 border-sky-300', text: 'text-sky-700', solid: 'bg-sky-500' },
  { key: 'evening', label: '晚上', short: '晚', card: 'bg-indigo-50 border-indigo-300', text: 'text-indigo-700', solid: 'bg-indigo-500' },
  { key: 'bedtime', label: '睡前', short: '睡', card: 'bg-violet-50 border-violet-300', text: 'text-violet-700', solid: 'bg-violet-500' },
];
const DEFAULT_SLOT_TIMES = { morning: '08:00', noon: '12:30', evening: '18:30', bedtime: '21:30' };
// Arduino 藥盒：早、中、晚、睡前各一顆燈（睡前 D12）
const hwSlot = (k) => k;
const MEAL_OPTIONS = ['飯後', '飯前', '隨餐', '睡前', '不限'];
const CALL_PRESETS = ['該吃藥囉！', '記得配一杯溫開水', '記得量血壓', '有空打電話給我'];
const STORAGE_KEY = 'medcare-data-v1';

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMin = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + m; };
const nowMin = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
const fmtTime = (iso) => { if (!iso) return ''; const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtDateTime = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${fmtTime(iso)}`; };
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
const slotOf = (k) => SLOTS.find((s) => s.key === k);
// 有設定服用期間（處方箋天數）的藥，只在期間內提醒
const medActive = (m, day = dateKey()) => (!m.startDate || day >= m.startDate) && (!m.endDate || day <= m.endDate);
const medsForSlot = (meds, k, day = dateKey()) => meds.filter((m) => (m.slots || []).includes(k) && medActive(m, day));

// ---------- 飯前／隨餐／飯後：一個時段最多分成三小杯 ----------
// 藥盒還是早、中、晚、睡前四格；同一餐有不同時機的藥時，格子裡放小藥杯：
//   最前面（靠近長輩）＝飯前　中間＝隨餐　最裡面＝飯後；只有一種時機就不用分杯。
// 每一杯是一個「服藥次」（dose），各自提醒、各自記錄。
//   只有一種時機的時段 key 就是時段本身（'morning'），跟舊版紀錄相容；
//   分杯的時段 key 是 'morning.pre'、'morning.with'、'morning.post'。
// 提醒時間：時段時間是「用餐時間」；飯前提早 preMin 分、隨餐＝用餐時間、飯後延後 postMin 分。睡前不分杯。
const PHASES = [
  { key: 'pre', label: '飯前', short: '前', card: 'ph-pre-card', text: 'ph-pre-text', solid: 'ph-pre-solid', dot: '🔵', color: '藍色' },
  { key: 'with', label: '隨餐', short: '隨', card: 'ph-with-card', text: 'ph-with-text', solid: 'ph-with-solid', dot: '🟡', color: '黃色' },
  { key: 'post', label: '飯後', short: '後', card: 'ph-post-card', text: 'ph-post-text', solid: 'ph-post-solid', dot: '🟢', color: '綠色' },
];
const phaseOf = (k) => PHASES.find((p) => p.key === k);
const MEAL_NAME = { morning: '早餐', noon: '午餐', evening: '晚餐' };
const PHASE_OF_MEAL = { 飯前: 'pre', 隨餐: 'with', 飯後: 'post' };
const phaseOfMed = (m, slotKey) => (slotKey === 'bedtime' ? null : PHASE_OF_MEAL[m.meal] || null);
const minToHM = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
const doseTime = (settings, slotKey, phase) => {
  const meal = toMin(settings?.slots?.[slotKey] || DEFAULT_SLOT_TIMES[slotKey]);
  const off = phase === 'pre' ? -Number(settings?.preMin ?? 30) : phase === 'post' ? Number(settings?.postMin ?? 30) : 0;
  return minToHM(Math.max(0, Math.min(1439, meal + off)));
};
// 一個時段的服藥次：依飯前／隨餐／飯後分組；「不限」的藥跟著這一餐最後一次一起吃
// 藥單改過（刪掉、改時段、改飯前飯後）：舊版本留在 medArchive，過去的日子照當時的藥單顯示，紀錄不會不見
const schedOk = (m, day) => !m.schedFrom || day >= m.schedFrom;
const medsOnDay = (d, slotKey, day) => [
  ...medsForSlot(d.meds || [], slotKey, day).filter((m) => schedOk(m, day)),
  ...(day < dateKey() ? (d.medArchive || []).filter((m) => day <= m.archEnd && schedOk(m, day) && (m.slots || []).includes(slotKey) && medActive(m, day)) : []),
];
// 以前（還沒有 medArchive 時）刪掉的藥：過去的日子改用當天的服藥紀錄還原
const dosesFromLogs = (d, slotKey, day) => {
  if (day >= dateKey()) return [];
  const keys = Object.keys(d.logs?.[day] || {}).filter((k) => keySlot(k) === slotKey && d.logs[day][k]?.status);
  const ph = keys.map(keyPhase).filter(Boolean).sort((a, b) => PHASES.findIndex((p) => p.key === a) - PHASES.findIndex((p) => p.key === b));
  if (!keys.length) return [];
  if (!ph.length) return [{ key: slotKey, slot: slotKey, phase: null, meds: [], idx: 0, count: 1, time: doseTime(d.settings, slotKey, null) }];
  return ph.map((k, i) => ({ key: ph.length > 1 ? `${slotKey}.${k}` : slotKey, slot: slotKey, phase: k, meds: [], idx: i, count: ph.length, time: doseTime(d.settings, slotKey, k) }));
};
const dosesForSlot = (d, slotKey, day = dateKey()) => {
  const list = medsOnDay(d, slotKey, day);
  if (!list.length) return dosesFromLogs(d, slotKey, day);
  const by = { pre: [], with: [], post: [] };
  const any = [];
  list.forEach((m) => { const p = phaseOfMed(m, slotKey); if (p) by[p].push(m); else any.push(m); });
  const present = PHASES.map((p) => p.key).filter((k) => by[k].length);
  if (!present.length) return [{ key: slotKey, slot: slotKey, phase: null, meds: any, idx: 0, count: 1, time: doseTime(d.settings, slotKey, null) }];
  by[present[present.length - 1]].push(...any);
  const multi = present.length > 1;
  return present.map((k, i) => ({ key: multi ? `${slotKey}.${k}` : slotKey, slot: slotKey, phase: k, meds: by[k], idx: i, count: present.length, time: doseTime(d.settings, slotKey, k) }));
};
const allDoses = (d, day = dateKey()) => SLOTS.flatMap((s) => dosesForSlot(d, s.key, day));
const findDose = (d, key, day = dateKey()) => allDoses(d, day).find((x) => x.key === key);
// 舊版只記在時段上的紀錄，套用到這個時段的每一杯
const doseRec = (logs, day, dose) => logs?.[day]?.[dose.key] || (dose.key !== dose.slot ? logs?.[day]?.[dose.slot] : undefined);
// 顯示用文字
const keySlot = (key) => String(key || '').split('.')[0];
const keyPhase = (key) => String(key || '').split('.')[1] || null;
const doseLabel = (dose) => `${slotOf(dose.slot)?.label || ''}${dose.phase ? `・${phaseOf(dose.phase).label}` : ''}`;
const keyLabel = (key) => doseLabel({ slot: keySlot(key), phase: keyPhase(key) });
const doseSpeak = (dose) => {
  const meal = MEAL_NAME[dose.slot];
  if (!meal || !dose.phase) return slotOf(dose.slot)?.label || '';
  return dose.phase === 'pre' ? `${meal}前` : dose.phase === 'with' ? `吃${meal}時` : `${meal}後`;
};
// 小藥杯位置（同一格分 2～3 杯時才需要）
const cupWhere = (dose) => {
  if (!dose || dose.count < 2) return '';
  if (dose.count === 2) return dose.idx === 0 ? '前面那一杯' : '後面那一杯';
  return ['最前面那一杯', '中間那一杯', '最裡面那一杯'][dose.idx];
};
// 給家屬看的擺藥說明，例如「放 3 個小藥杯：飯前｜隨餐｜飯後」
const cupPlan = (doses) => (doses.length > 1 ? `放 ${doses.length} 個小藥杯：${doses.map((x) => phaseOf(x.phase).label).join('｜')}` : '不用分杯');
// 家屬「附時段」的提醒或舊版只帶時段的「我吃了」：換成這個時段現在該吃的那一杯
const resolveDoseKey = (d, key, now = new Date()) => {
  const day = dateKey(now);
  const doses = allDoses(d, day);
  if (doses.some((x) => x.key === key)) return key;
  const inSlot = doses.filter((x) => x.slot === keySlot(key) && !['taken', 'missed'].includes(doseRec(d.logs, day, x)?.status));
  if (!inSlot.length) return null;
  const nm = nowMin(now);
  const passed = inSlot.filter((x) => toMin(x.time) <= nm);
  return (passed.length ? passed[passed.length - 1] : inSlot[0]).key;
};
const WEEKDAY = '日一二三四五六';
const greeting = (d = new Date()) => { const h = d.getHours(); return h < 5 ? '晚安' : h < 11 ? '早安' : h < 14 ? '午安' : h < 18 ? '下午好' : '晚安'; };
const addEvent = (events, e) => [{ id: uid(), at: new Date().toISOString(), ...e }, ...(events || [])].slice(0, 200);


// ---------- 補藥：藥量追蹤、慢箋領藥日、藥盒補充 ----------
// 每種藥可記「剩幾顆」（stock），長輩每吃一次自動扣；剩下不到 N 天份就提醒家屬補藥。
// 慢箋可填「下次領藥日」（nextPickup）；實體藥盒可記「上次補充日」，到期前提醒家屬補藥盒。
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
// 藥單有變動：舊版本存進 medArchive（只用來顯示過去的紀錄），並寫一筆「改藥」備註
const SCHED_FIELDS = ['slots', 'meal', 'startDate', 'endDate', 'dose'];
const schedSig = (m) => JSON.stringify(SCHED_FIELDS.map((k) => (k === 'slots' ? [...(m[k] || [])].sort() : m[k] || '')));
const trackMeds = (prev, next) => {
  if (!prev || !next || prev.meds === next.meds || !Array.isArray(prev.meds) || !Array.isArray(next.meds) || next.demo) return next;
  const today = dateKey(); const yday = shiftDay(today, -1);
  const before = new Map(prev.meds.map((m) => [m.id, m]));
  const arch = []; const notes = [];
  const keep = (m) => { if (!m.schedFrom || m.schedFrom <= yday) arch.push({ id: m.id, name: m.name, dose: m.dose, slots: m.slots || [], meal: m.meal || '', startDate: m.startDate || '', endDate: m.endDate || '', schedFrom: m.schedFrom || '', archEnd: yday }); };
  const firstSetup = !prev.meds.length;
  const meds = next.meds.map((m) => {
    const o = before.get(m.id);
    // 新加的藥：之後兩週在提醒上標「新藥」（第一次設定全部藥品時不標）
    if (!o) { notes.push(`新增 ${m.name}`); return firstSetup || m.addedOn ? m : { ...m, addedOn: today }; }
    before.delete(m.id);
    if (schedSig(o) === schedSig(m)) return m;
    const what = medDiff(o, m);
    notes.push(`修改 ${m.name}（${what || '療程日期'}）`);
    keep(o);
    // 用法改了：之後兩週在提醒上標出「原本 → 現在」
    return { ...m, schedFrom: today, changeNote: what };
  });
  before.forEach((o) => { notes.push(`停用 ${o.name}`); keep(o); });
  if (!notes.length && !arch.length) return next;
  const cutoff = shiftDay(today, -180);
  return {
    ...next,
    meds,
    medArchive: [...(next.medArchive || []).filter((a) => a.archEnd >= cutoff), ...arch],
    medChanges: [{ day: today, at: new Date().toISOString(), text: notes.join('；') }, ...(next.medChanges || [])].slice(0, 200),
  };
};
// 兩筆藥品資料比較：時段、飯前飯後、每次劑量哪裡不一樣（一樣就回傳空字串）
const medDiff = (o, m) => {
  const what = [];
  const when = (x) => `${slotsText(x.slots || []) || '需要時'}${x.meal && x.meal !== '不限' ? x.meal : ''}`;
  if (when(o) !== when(m)) what.push(`${when(o)} → ${when(m)}`);
  if ((o.dose || '') !== (m.dose || '')) what.push(`每次 ${o.dose || '—'} → ${m.dose || '—'}`);
  return what.join('，');
};
// 新藥、用法改了：兩週內在提醒和藥品上特別標出來
const MED_FLAG_DAYS = 14;
const medFlag = (m, day = dateKey()) => {
  const within = (d) => d && daysBetween(d, day) >= 0 && daysBetween(d, day) < MED_FLAG_DAYS;
  if (within(m?.addedOn)) return { k: 'new', text: '新藥' };
  if (m?.changeNote && within(m.schedFrom)) return { k: 'chg', text: `用法改了：${m.changeNote}` };
  return null;
};
// 藥量單位：藥水用 mL，藥粉用包，其他用顆
const qtyUnit = (m) => {
  const d = String(m?.dose || '');
  if (/ml|cc|c\.c|毫升/i.test(d) || (!/顆|粒|錠|包|片/.test(d) && /藥水|糖漿|口服液|內服液|懸液|懸浮液/.test(m?.name || ''))) return 'mL';
  if (/包/.test(d)) return '包';
  if (/片/.test(d)) return '片';
  if (/滴/.test(d)) return '滴';
  return '顆';
};
const qtyText = (m, n) => `${fmtQty(n)} ${qtyUnit(m)}`;
const shiftDay = (day, n) => { const d = new Date(`${day}T00:00:00`); d.setDate(d.getDate() + n); return dateKey(d); };
const mdText = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const fmtQty = (n) => String(Math.round(Number(n) * 100) / 100);

// 吃完一次：這一杯（或舊版紀錄的整個時段）每種有記數量的藥，扣掉每次劑量
const consumeStock = (meds, key, day = dateKey()) => {
  const doses = dosesForSlot({ meds: meds || [] }, keySlot(key), day);
  const dose = doses.find((x) => x.key === key);
  const ids = new Set((dose ? dose.meds : doses.flatMap((x) => x.meds)).map((m) => m.id));
  return (meds || []).map((m) => (ids.has(m.id) && hasStock(m)
    ? { ...m, stock: Math.max(0, Math.round((Number(m.stock) - parseDoseNum(m.dose)) * 100) / 100) }
    : m));
};

// 目前需要補藥的項目
const computeRefill = (data, day = dateKey()) => {
  const out = [];
  const alertDays = Number(data.settings?.refillAlertDays ?? 3);
  (data.meds || []).forEach((m) => {
    if (m.endDate && day > m.endDate) return;            // 已吃完的療程不用補
    if (hasStock(m) && (m.slots || []).length) {
      const left = stockDaysLeft(m);
      const untilEnd = m.endDate ? daysBetween(day, m.endDate) + 1 : Infinity;
      if (left <= alertDays && left < untilEnd) {
        out.push({ key: `stock-${m.id}`, type: 'stock', medId: m.id, name: m.name, daysLeft: left,
          text: Number(m.stock) <= 0 ? `${m.name} 已經吃完了` : `${m.name} 剩 ${qtyText(m, m.stock)}，約 ${left} 天份` });
      }
    }
    if (m.nextPickup) {
      const d = daysBetween(day, m.nextPickup);
      if (d <= alertDays) {
        out.push({ key: `pickup-${m.id}-${m.nextPickup}`, type: 'pickup', medId: m.id, name: m.name,
          text: d < 0 ? `${m.name} 的領藥日 ${mdText(m.nextPickup)} 已經過了` : d === 0 ? `${m.name} 今天要領藥` : `${m.name} 再 ${d} 天要領藥（${mdText(m.nextPickup)}）` });
      }
    }
  });
  const pb = data.settings?.pillbox;
  if (pb?.enabled) {
    if (!pb.lastRefill) out.push({ key: 'pillbox-new', type: 'pillbox', text: '還沒記錄藥盒補充日期' });
    else {
      const due = shiftDay(pb.lastRefill, Number(pb.days || 7));
      const d = daysBetween(day, due);
      if (d <= Number(pb.alertBefore ?? 1)) out.push({ key: `pillbox-${pb.lastRefill}`, type: 'pillbox', due, text: d <= 0 ? '藥盒的藥吃完了，該補藥盒了' : `藥盒再 ${d} 天要補（${mdText(due)}）` });
    }
  }
  return out;
};
// 每個項目每天最多通知一次，只在 8:00–21:00 通知
const dueRefillNotices = (data, now = new Date()) => {
  const h = now.getHours();
  if (h < 8 || h >= 21) return [];
  const today = dateKey(now);
  return computeRefill(data, today).filter((r) => r.type !== 'pillbox' || r.key !== 'pillbox-new').filter((r) => (data.refillNotified || {})[r.key] !== today);
};

// 同一時段藥品之間的「不可併用」檢查（家屬填寫的清單互相比對）
const findConflicts = (meds) => {
  const out = [];
  meds.forEach((a) => (a.avoid || []).forEach((word) => {
    meds.forEach((b) => {
      if (a.id !== b.id && word && (b.name.includes(word) || (b.ingredient || '').includes(word))) {
        out.push(`${a.name} 不宜與 ${b.name} 同時服用`);
      }
    });
  }));
  return [...new Set(out)];
};

// 把一顆藥的注意事項組成語音文字
const medSpeech = (m) => {
  const parts = [`${m.name}，${m.dose || ''}，${m.meal && m.meal !== '不限' ? m.meal + '服用' : ''}`];
  if (m.withWater) parts.push('請配一杯溫開水');
  if (m.infoOk && m.indication) parts.push(`這是${m.indication}的藥`);
  if (m.avoid?.length && m.infoOk !== false) parts.push(`不可以跟 ${m.avoid.join('、')} 一起吃`);
  if (m.infoOk) (m.cautions || []).forEach((c) => parts.push(c));
  if (m.notes) parts.push(m.notes);
  return parts.filter(Boolean).join('。');
};

// ---------- 聲音：系統嗶聲＋語音（沿用原版，增加重複嗶聲） ----------
// 長輩版可以切成「靜音」：不嗶、不念，只顯示文字（手機支援的話改成震動）
const SOUND = { muted: false };
// 網頁的聲音真的有出來嗎（手機規定要先碰過畫面，沒碰過的話網頁是無聲的）
const AUDIO = { running: false };
// 連續響幾秒：嗶聲每 0.6 秒一次，響完再念
const ringBeeps = (sec) => (Number(sec) === 1 ? 2 : Math.round((Number(sec) || 30) / 0.6));
const triggerAudio = (text, beeps = 1) => {
  if (SOUND.muted) {
    try { navigator.vibrate?.(beeps > 3 ? Array.from({ length: Math.min(30, beeps) }, (_, i) => (i % 2 ? 200 : 400)) : beeps > 1 ? [400, 150, 400, 150, 400] : [300]); } catch (e) {}
    return;
  }
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioContext();
    AUDIO.running = ctx.state === 'running';
    for (let i = 0; i < beeps; i++) {
      const t0 = ctx.currentTime + i * 0.6;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t0);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.5, t0 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.01, t0 + 0.5);
      osc.start(t0);
      osc.stop(t0 + 0.5);
    }
    setTimeout(() => { try { ctx.close(); } catch (e) {} }, beeps * 600 + 300);
  } catch (e) {}
  if (!text || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  setTimeout(() => speak(text), beeps * 600);
};
const speak = (text) => {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'zh-TW';
  utterance.rate = 0.85;
  window.speechSynthesis.speak(utterance);
};
const stopSpeech = () => { try { window.speechSynthesis?.cancel(); } catch (e) {} };
// 吃過了：把通知欄裡這一杯的提醒收掉（伺服器送的通知 tag 是 dose-日期-key）
const closeDoseNotices = (key) => {
  try {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.getRegistration().then((r) => r && r.getNotifications()).then((list) => {
      (list || []).filter((n) => [key, keySlot(key)].some((x) => n.tag === `dose-${NS}-${dateKey()}-${x}` || n.tag === `dose-${dateKey()}-${x}`)).forEach((n) => n.close());
    }).catch(() => {});
  } catch (e) {}
};

// 系統通知（App 通知）
const pushNotification = (title, body) => {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, tag: 'medcare-' + Date.now(), requireInteraction: true });
    }
  } catch (e) {}
};

// ---------- 預設資料（範例） ----------
const seedMeds = () => ([
  { id: 'm1', name: '血壓藥（範例）', dose: '1 顆', stock: 3, slots: ['morning'], meal: '飯後', withWater: true, avoid: ['葡萄柚'], notes: '起床、起身動作放慢，避免頭暈', licenseNo: '', insertUrl: '', ingredient: '' },
  { id: 'm2', name: '血糖藥（範例）', dose: '1 顆', slots: ['morning', 'evening'], meal: '隨餐', withWater: true, avoid: ['酒'], notes: '不要空腹吃', licenseNo: '', insertUrl: '', ingredient: '' },
  { id: 'm3', name: '鈣片（範例）', dose: '1 錠', slots: ['noon'], meal: '飯後', withWater: true, avoid: ['鐵劑'], notes: '與鐵劑、部分抗生素間隔 2 小時', licenseNo: '', insertUrl: '', ingredient: '' },
]);

const seedLogs = () => {
  const logs = {};
  const today = new Date();
  for (let i = 6; i >= 1; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const k = dateKey(d);
    logs[k] = {};
    SLOTS.filter((s) => s.key !== 'bedtime').forEach((s, j) => {
      const miss = (i + j) % 5 === 0;
      const t = new Date(d);
      const [h, m] = DEFAULT_SLOT_TIMES[s.key].split(':').map(Number);
      t.setHours(h, m + ((i * 7 + j * 3) % 20), 0, 0);
      logs[k][s.key] = miss ? { status: 'missed', at: t.toISOString() } : { status: 'taken', at: t.toISOString(), source: j === 0 && i % 2 ? 'arduino' : 'app' };
    });
  }
  return logs;
};

const defaultData = () => ({
  version: 1,
  settings: {
    elderName: '阿嬤',
    slots: { ...DEFAULT_SLOT_TIMES },
    graceMin: 30,     // 超過幾分鐘仍未服用 → 判定漏服並通知家屬
    repeatMin: 5,     // 未服用時每隔幾分鐘再提醒一次
    ringSec: 30,      // 每一輪提醒：1＝只響一次，30＝每秒響一次、連續 30 秒
    snoozeMin: 10,    // 按「等一下」延後幾分鐘
    preMin: 30,       // 飯前的藥：比用餐時間提早幾分鐘提醒
    postMin: 30,      // 飯後的藥：用餐時間之後幾分鐘提醒
    pin: '1234',
    hwEnabled: false,
    boxSound: true,   // Arduino 藥盒蜂鳴器（和長輩手機的靜音分開設定）
    hwUrl: 'ws://localhost:8025/medcare',
    refillAlertDays: 3,                                           // 剩幾天份就提醒補藥
    pillbox: { enabled: false, days: 7, lastRefill: '', alertBefore: 1 },  // 實體藥盒：可裝幾天、提前幾天提醒
  },
  meds: seedMeds(),
  logs: seedLogs(),
  events: [],
  calls: [],
  demo: true,
  installedAt: new Date().toISOString(), // 安裝前的時段不判定漏服
});

// ---------- 兩端共用資料 ----------
// 有兩種模式，自動判斷：
//   local ：直接開 index.html，同一台電腦的分頁用 localStorage + BroadcastChannel 同步（展示用）
//   server：由 server/server.js 提供網頁時，資料存在伺服器，長輩和家屬的手機各自連線（REST + SSE），
//           定時提醒、漏服偵測與手機推播／LINE 都由伺服器負責，App 沒開也收得到。
let channel = null;
try { channel = new BroadcastChannel('medcare'); } catch (e) {}
const bus = typeof EventTarget !== 'undefined' ? new EventTarget() : null;
const emit = (type, detail) => { try { bus?.dispatchEvent(new CustomEvent(type, { detail })); } catch (e) {} };
let lastPresence = null;   // 最近一次長輩端心跳（家屬頁面晚打開也拿得到）
const setPresence = (p) => { lastPresence = p; emit('presence', p); };
channel?.addEventListener('message', (e) => { if (e.data?.type === 'heartbeat') setPresence({ elderAt: e.data.at, hw: e.data.hw }); });

// 存取碼：伺服器印出的連結帶有 ?key=…，第一次開啟後記在手機上
let PREV_KEY = '';   // 這次打開之前，手機記得的存取碼（判斷舊資料是不是同一位長輩的）
const ACCESS_KEY = (() => {
  try {
    PREV_KEY = localStorage.getItem('medcare-key') || '';
    const u = new URL(window.location.href);
    const k = u.searchParams.get('key');
    if (k) {
      localStorage.setItem('medcare-key', k);
      u.searchParams.delete('key');
      window.history.replaceState(null, '', u.pathname + u.search + u.hash);
    }
    return localStorage.getItem('medcare-key') || '';
  } catch (e) { return ''; }
})();
const api = (p, opts = {}) => fetch(p, { ...opts, headers: { 'Content-Type': 'application/json', 'x-medcare-key': ACCESS_KEY, ...(opts.headers || {}) } });
// 多位長輩：同一支手機可能裝了好幾位長輩的 App（同一個網域），手機上的資料依長輩分開存
const NS = ACCESS_KEY ? ACCESS_KEY.slice(0, 8) : '';
const nsKey = (k) => (NS ? `${k}:${NS}` : k);
const DATA_KEY = nsKey(STORAGE_KEY);
// 升級前的舊資料沒有分長輩存；只有確定是同一位長輩（上次用的也是這個存取碼）才沿用
const LEGACY_OK = !!NS && PREV_KEY === ACCESS_KEY;
const lsGet = (k) => { try { return localStorage.getItem(nsKey(k)) ?? (LEGACY_OK ? localStorage.getItem(k) : null); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(nsKey(k), v); } catch (e) {} };

// ---------- 端對端加密（伺服器模式） ----------
// 藥名、劑量、庫存、備註、長輩稱呼、家屬密碼、家人提醒的內容 → 在手機上用「家庭密碼」加密後才上傳，
// 伺服器和雲端資料庫只拿得到看不懂的密文。
// 伺服器只看得到排程需要的資料：早中晚的時間、每一餐吃了沒、每種藥的療程起訖日（不含藥名）。
// 家庭密碼不會離開手機；推導出的金鑰存在這支手機的 IndexedDB（通知欄也用它補上藥名）。
const E2E_ITER = 310000;
const te = new TextEncoder();
const td = new TextDecoder();
const bufToB64 = (buf) => {
  const u8 = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64ToBuf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open('medcare-e2e', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
  const tx = (mode, fn) => open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction('kv', mode);
    const req = fn(t.objectStore('kv'));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
  }));
  return {
    get: (k) => tx('readonly', (s) => s.get(k)).catch(() => undefined),
    set: (k, v) => tx('readwrite', (s) => s.put(v, k)).catch(() => undefined),
    del: (k) => tx('readwrite', (s) => s.delete(k)).catch(() => undefined),
  };
})();
const E2E = { key: null, salt: '', check: '' };
const deriveKey = async (pass, saltB64) => {
  const base = await crypto.subtle.importKey('raw', te.encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64ToBuf(saltB64), iterations: E2E_ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
};
const sealWith = async (key, value) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(value)));
  return `v1.${bufToB64(iv)}.${bufToB64(ct)}`;
};
const openWith = async (key, text) => {
  const [v, iv, ct] = String(text || '').split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('bad ciphertext');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(iv) }, key, b64ToBuf(ct));
  return JSON.parse(td.decode(pt));
};
const seal = (v) => sealWith(E2E.key, v);
const unseal = async (t) => { try { return await openWith(E2E.key, t); } catch (e) { return undefined; } };
const E2E_CHECK = 'medcare-ok';
// 用密碼試著解開伺服器上的檢查碼；對了就記住金鑰
const tryUnlock = async (pass, e2e) => {
  try {
    const key = await deriveKey(pass, e2e.salt);
    if ((await openWith(key, e2e.check)) !== E2E_CHECK) return false;
    E2E.key = key; E2E.salt = e2e.salt; E2E.check = e2e.check;
    await idb.set(nsKey('key'), { salt: e2e.salt, key });
    return true;
  } catch (e) { return false; }
};
const newE2E = async (pass) => {
  const salt = bufToB64(crypto.getRandomValues(new Uint8Array(16)));
  const key = await deriveKey(pass, salt);
  E2E.key = key; E2E.salt = salt;
  await idb.set(nsKey('key'), { salt, key });
  E2E.check = await sealWith(key, E2E_CHECK);
  return { v: 1, salt, iter: E2E_ITER, check: E2E.check };
};
const loadSavedKey = async (e2e) => {
  const saved = (await idb.get(nsKey('key'))) || (NS ? await idb.get('key') : undefined);
  if (!saved || saved.salt !== e2e.salt) return false;
  try { if ((await openWith(saved.key, e2e.check)) !== E2E_CHECK) return false; } catch (e) { return false; }
  E2E.key = saved.key; E2E.salt = saved.salt; E2E.check = e2e.check;
  idb.set(nsKey('key'), saved);
  return true;
};

// ---------- 不用密碼：鑰匙存在手機裡，要給另一支手機時用掃碼交接 ----------
// 「鑰匙」就是原本家庭密碼的位置：新開通的家庭由手機自己產生一長串亂碼；舊的家庭就是原本那組密碼。
const rawLs = {
  get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
};
const secretName = (key) => `medcare-secret:${String(key).slice(0, 8)}`;
const getSecret = (key = ACCESS_KEY) => (key ? rawLs.get(secretName(key)) || '' : '');
const setSecret = (key, v) => { if (key && v) rawLs.set(secretName(key), v); };
const newSecret = () => bufToB64(crypto.getRandomValues(new Uint8Array(32)));
// 這支手機連上了哪些人（稱呼只存在這支手機）
const getProfiles = () => { try { const a = JSON.parse(rawLs.get('medcare-profiles') || '[]'); return Array.isArray(a) ? a.filter((x) => x && x.key) : []; } catch (e) { return []; } };
const saveProfile = (pf) => {
  const list = getProfiles();
  const i = list.findIndex((x) => x.key === pf.key);
  const next = i >= 0 ? list.map((x, j) => (j === i ? { ...x, ...pf } : x)) : [...list, pf];
  rawLs.set('medcare-profiles', JSON.stringify(next));
  return next;
};
// 這支手機對這個人的身分：elder＝這支是他的提醒手機（大字、要家屬密碼才能改）；family＝幫忙管（不響鈴）；self＝自己吃藥自己管
const PROFILE_COLORS = ['#1d4ed8', '#15803d', '#b45309', '#7e22ce', '#b91c1c', '#0f766e'];
const profileColor = (key) => { const i = getProfiles().findIndex((x) => x.key === key); return PROFILE_COLORS[(i < 0 ? 0 : i) % PROFILE_COLORS.length]; };
const myProfile = () => getProfiles().find((x) => x.key === ACCESS_KEY) || null;
const IS_SELF = (() => { try { if (window.location.hash === '#self') { localStorage.setItem(`medcare-self:${ACCESS_KEY.slice(0, 8)}`, '1'); return true; } return localStorage.getItem(`medcare-self:${ACCESS_KEY.slice(0, 8)}`) === '1'; } catch (e) { return false; } })();
// 新開通的人從空白開始（不放範例藥），稱呼用開通時填的
const FRESH = { on: false };
const freshData = (name) => { const d = defaultData(); return { ...d, meds: [], logs: {}, demo: false, settings: { ...d.settings, elderName: name || d.settings.elderName } }; };
const switchProfile = (pf, opts = {}) => {
  rawLs.set('medcare-key', pf.key);
  // 在管理畫面裡切換：切過去也停在管理畫面（「我」也一樣，不跳到大字的吃藥畫面）
  const role = opts.manage ? 'family' : pf.role === 'elder' ? 'elder' : pf.role === 'self' ? 'self' : 'family';
  if (pf.role === 'self') rawLs.set(`medcare-self:${pf.key.slice(0, 8)}`, '1');
  try { sessionStorage.setItem('medcare-switched', '1'); if (role === 'family') sessionStorage.setItem('medcare-authed', '1'); if (opts.invite) sessionStorage.setItem('medcare-open-invite', opts.invite); } catch (e) {}
  const url = `${window.location.origin}/?key=${encodeURIComponent(pf.key)}#${role}`;
  if (pf.key === ACCESS_KEY) { window.location.hash = `#${role}`; window.location.reload(); } else window.location.href = url;
};
// 讀另一位家人今天的狀況（用這支手機上他的鑰匙解開；只在手機上算，不經過伺服器）
const personKey = async (pf, e2e) => {
  const name = `key:${pf.key.slice(0, 8)}`;
  const saved = await idb.get(name);
  if (saved && saved.salt === e2e.salt) return saved.key;
  const sec = getSecret(pf.key);
  if (!sec) return null;
  const key = await deriveKey(sec, e2e.salt);
  try { if ((await openWith(key, e2e.check)) !== E2E_CHECK) return null; } catch (e) { return null; }
  idb.set(name, { salt: e2e.salt, key });
  return key;
};
const loadPerson = async (pf) => {
  try {
    const r = await fetch('/api/data', { headers: { 'x-medcare-key': pf.key } });
    if (r.status === 401) return { gone: true };
    if (!r.ok) return { error: true };
    const w = (await r.json()).data;
    if (!w?.e2e || !w.enc) return { empty: true };
    const key = await personKey(pf, w.e2e);
    if (!key) return { locked: true };
    const d = normalize({ ...normalize(await openWith(key, w.enc)), logs: w.logs || {}, snooze: w.snooze });
    const today = dateKey();
    const doses = SLOTS.flatMap((x) => dosesForSlot(d, x.key, today));
    const stat = doses.map((x) => doseStatus(d, x, today));
    return {
      name: d.settings?.elderName || '', meds: (d.meds || []).filter((m) => medActive(m, today)).length,
      total: doses.length, taken: stat.filter((x) => x === 'taken').length, missed: stat.filter((x) => x === 'missed').length, due: stat.filter((x) => x === 'due').length,
      refill: computeRefill(d, today).length,
      doses: doses.map((x, i) => ({ key: x.key, time: x.time, label: `${slotOf(x.slot)?.label || ''}${x.phase ? phaseOf(x.phase)?.label || '' : ''}`, status: stat[i], meds: x.meds.map((m) => m.name) })),
    };
  } catch (e) { return { error: true }; }
};
// 掃碼交接用的臨時金鑰（ECDH）：鑰匙用它加密後才經過伺服器，伺服器看不懂
const ecNew = async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  return { priv: kp.privateKey, pub: bufToB64(await crypto.subtle.exportKey('raw', kp.publicKey)) };
};
const ecShared = async (priv, pubB64) => {
  const pk = await crypto.subtle.importKey('raw', b64ToBuf(pubB64), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return crypto.subtle.deriveKey({ name: 'ECDH', public: pk }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
};
// 兩支手機畫面上要一樣的 4 位數字（確認中間沒有被換成別人的手機）
const joinSas = async (pubInviter, pubJoiner) => {
  const a = b64ToBuf(pubInviter); const b = b64ToBuf(pubJoiner);
  const m = new Uint8Array(a.length + b.length); m.set(a); m.set(b, a.length);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', m));
  return String((((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0) % 10000).padStart(4, '0');
};
const deviceName = () => {
  const u = navigator.userAgent || '';
  if (/iPhone/.test(u)) return 'iPhone';
  if (/iPad/.test(u)) return 'iPad';
  if (/Android/.test(u)) return ((u.match(/Android [\d.]+; ([^;)]+)/) || [])[1] || 'Android 手機').replace(/ Build.*/, '').trim().slice(0, 30);
  return /Windows/.test(u) ? 'Windows 電腦' : /Mac/.test(u) ? 'Mac 電腦' : '其他裝置';
};
// 這台裝置的代號（推播登記用，分辨「同一台裝置重複登記」和「兩台不同的裝置」）
const DEVICE_ID = (() => { let v = rawLs.get('medcare-device'); if (!v) { v = Math.random().toString(36).slice(2, 12); rawLs.set('medcare-device', v); } return v; })();
const pubApi = (path, body) => fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
const JOIN_PARAM = (() => { try { return new URL(window.location.href).searchParams.get('join') || ''; } catch (e) { return ''; } })();
const IS_IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const IS_STANDALONE = typeof window !== 'undefined' && (window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));

// 上傳格式：完整資料整包加密放在 enc，另外只留排程需要的欄位（伺服器看得懂、也會改的部分）
// 舊版「Arduino＋電腦（Processing）」藥盒：設定畫面已拿掉，改用 Wi-Fi 智慧藥盒（ESP32）；這裡關掉，避免以前打開過的手機還去連
const HW_LEGACY = false;
const PLAIN_SETTINGS = ['slots', 'graceMin', 'repeatMin', 'snoozeMin', 'preMin', 'postMin', 'refillAlertDays', 'pillbox', 'hwEnabled', 'ringSec'];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));
const toWire = async (d, e2e) => {
  const events = await Promise.all((d.events || []).map(async (e) => {
    const base = pick(e, ['id', 'type', 'slot', 'at', 'source', 'key', 'timing', 'offMin', 'by', 'until']);
    return e.message ? { ...base, enc: await seal(e.message) } : base;
  }));
  const calls = await Promise.all((d.calls || []).map(async (c) => ({
    ...pick(c, ['id', 'at', 'slot', 'ack', 'ackAt', 'took']),
    enc: await seal({ message: c.message || '', from: c.from || '' }),
  })));
  return {
    version: d.version,
    settings: pick(d.settings, PLAIN_SETTINGS),
    // 伺服器排程只需要：哪幾個時段、飯前／隨餐／飯後、療程起訖（不含藥名）
    meds: (d.meds || []).map((m) => ({ id: m.id, slots: m.slots || [], meal: m.meal || '', startDate: m.startDate || '', endDate: m.endDate || '' })),
    logs: d.logs || {},
    events,
    calls,
    snooze: d.snooze,
    refillNotified: d.refillNotified || {},
    installedAt: d.installedAt,
    demo: d.demo,
    e2e,
    enc: await seal(d),
  };
};
// 收到伺服器資料：解開 enc，再套上伺服器那邊可能改過的欄位（服藥紀錄、事件、提醒確認、補藥通知）
const fromWire = async (w) => {
  const full = normalize((await unseal(w.enc)) || {});
  const evById = new Map((full.events || []).map((e) => [e.id, e]));
  const events = await Promise.all((w.events || []).map(async (e) => {
    const { enc, ...rest } = e;
    const known = evById.get(e.id);
    if (known) return { ...known, ...rest };
    if (enc) { const message = await unseal(enc); return message !== undefined ? { ...rest, message } : rest; }
    return rest;
  }));
  const callById = new Map((full.calls || []).map((c) => [c.id, c]));
  const calls = await Promise.all((w.calls || []).map(async (c) => {
    const { enc, ...rest } = c;
    const known = callById.get(c.id);
    if (known) return { ...known, ...rest };
    const body = enc ? await unseal(enc) : null;
    return { ...rest, message: body?.message || '', from: body?.from || '' };
  }));
  return normalize({ ...full, logs: w.logs || {}, events, calls, snooze: w.snooze, refillNotified: w.refillNotified || {} });
};
// 通知欄要顯示藥名：把每一杯要吃的藥寫進這支手機的 IndexedDB，給 sw.js 讀（不會上傳）
const saveNotifyCache = (d) => {
  try {
    const day = dateKey();
    const slots = Object.fromEntries(allDoses(d, day).map((x) => [x.key, {
      text: x.meds.map((m) => `${m.name} ${m.dose || ''}`.trim()).join('、'),
      water: x.meds.some((m) => m.withWater),
      where: x.count > 1 ? `藥盒${slotOf(x.slot).label}格${cupWhere(x)}（${phaseOf(x.phase).label}）` : '',
    }]));
    idb.set(nsKey('notify'), { elderName: d.settings?.elderName || '', slots, day });
  } catch (e) {}
};

const normalize = (parsed) => {
  const base = defaultData();
  return { ...base, ...parsed, settings: { ...base.settings, ...(parsed.settings || {}), slots: { ...base.settings.slots, ...(parsed.settings?.slots || {}) } } };
};

const loadData = () => {
  try {
    const raw = localStorage.getItem(DATA_KEY) || (LEGACY_OK ? localStorage.getItem(STORAGE_KEY) : null);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) {}
  const fresh = defaultData();
  try { localStorage.setItem(DATA_KEY, JSON.stringify(fresh)); } catch (e) {}
  return fresh;
};

function useSharedData() {
  const [data, setData] = useState(loadData);
  const dataRef = useRef(data);
  // 模式：connecting → server／local；伺服器模式還可能先停在 needkey（缺存取碼）、needpass（輸入家庭密碼）、setpass（第一次設定家庭密碼）
  const [mode, setMode] = useState(() => (typeof window !== 'undefined' && window.location.protocol.startsWith('http') ? 'connecting' : 'local'));
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const revRef = useRef(0);
  const e2eRef = useRef(null);       // 伺服器上的 { v, salt, iter, check }
  const pendingRef = useRef(null);   // 還沒解鎖時先放著的伺服器資料

  const apply = useCallback((d) => {
    dataRef.current = d;
    setData(d);
    try { localStorage.setItem(DATA_KEY, JSON.stringify(d)); } catch (e) {}
    if (modeRef.current === 'server' || E2E.key) saveNotifyCache(d);
  }, []);

  const putWire = useCallback(async (rev, d) => api('/api/data', { method: 'PUT', body: JSON.stringify({ rev, data: await toWire(d, e2eRef.current) }) }), []);

  // 解鎖後：套用伺服器資料（或把這支手機的資料加密上傳）
  const finishUnlock = useCallback(async () => {
    const st = pendingRef.current;
    pendingRef.current = null;
    if (st?.data?.e2e && st.data.enc) {
      revRef.current = st.rev;
      apply(await fromWire(st.data));
    } else {
      // 第一次（或舊版未加密的資料）：以伺服器上的舊資料為準，沒有就用這支手機的資料
      const base = st?.data ? normalize(st.data) : FRESH.on ? freshData(FRESH.name) : dataRef.current;
      FRESH.on = false;
      const r = await putWire(st?.rev || 0, base);
      const j = await r.json().catch(() => ({}));
      if (r.ok) revRef.current = j.rev;
      apply(base);
    }
    setMode('server');
  }, [apply, putWire]);

  // 判斷有沒有伺服器
  useEffect(() => {
    if (mode !== 'connecting') return undefined;
    let cancelled = false;
    (async () => {
      try {
        const r = await api('/api/data');
        // 有伺服器但存取碼不對／沒有（例如 iPhone 主畫面 App 沒帶到存取碼）→ 請使用者重新用連結開啟
        if (r.status === 401) { if (!cancelled) setMode('needkey'); return; }
        if (!r.ok) throw new Error(String(r.status));
        const st = await r.json();
        if (cancelled) return;
        pendingRef.current = st;
        const e2e = st.data?.e2e;
        if (e2e?.salt && st.data.enc) {
          e2eRef.current = e2e;
          if (await loadSavedKey(e2e)) { if (!cancelled) await finishUnlock(); }
          else if (getSecret() && await tryUnlock(getSecret(), e2e)) { if (!cancelled) await finishUnlock(); }   // 掃碼加入時拿到的鑰匙
          else if (!cancelled) setMode('needpass');
        } else if (getSecret()) {
          // 剛新增的長輩：鑰匙已經在這支手機上，直接設定好，不用再問
          FRESH.on = true; FRESH.name = myProfile()?.label || '';
          e2eRef.current = await newE2E(getSecret());
          if (!cancelled) await finishUnlock();
        } else if (!cancelled) setMode('setpass');
      } catch (e) { if (!cancelled) setMode('local'); }
    })();
    return () => { cancelled = true; };
  }, [mode, finishUnlock]);

  // 輸入家庭密碼（needpass）或第一次設定（setpass）
  const unlock = useCallback(async (pass, opts = {}) => {
    if (opts.reset || modeRef.current === 'setpass') {
      // 設定新的家庭密碼；reset：忘記密碼時，用這支手機上的資料重新加密、覆蓋伺服器
      e2eRef.current = await newE2E(pass);
      setSecret(ACCESS_KEY, pass);
      if (opts.reset) {
        const st = pendingRef.current;
        pendingRef.current = { rev: st?.rev || 0, data: null };
      }
      await finishUnlock();
      return true;
    }
    if (!(await tryUnlock(pass, e2eRef.current))) return false;
    setSecret(ACCESS_KEY, pass);   // 之後這支手機可以直接產生 QR 碼邀請別的手機，不用再問密碼
    await finishUnlock();
    return true;
  }, [finishUnlock]);
  // 連上後：把這位記到「這支手機連上的人」清單
  useEffect(() => {
    if (mode !== 'server' || !ACCESS_KEY) return;
    const old = getProfiles().find((x) => x.key === ACCESS_KEY);
    const role = IS_SELF ? 'self' : old?.role || (window.location.hash === '#family' || lsGet('medcare-role') === 'family' ? 'family' : 'elder');
    saveProfile({ key: ACCESS_KEY, role, label: old?.label || '' });
    api('/api/info').then((r) => r.json()).then((j) => { if (j?.label) saveProfile({ key: ACCESS_KEY, label: j.label }); }).catch(() => {});
  }, [mode]);

  // 伺服器模式：即時接收變更（依序解密，避免舊資料蓋過新資料）
  useEffect(() => {
    if (mode !== 'server') return undefined;
    let chain = Promise.resolve();
    const es = new EventSource('/api/stream?key=' + encodeURIComponent(ACCESS_KEY));
    es.addEventListener('data', (e) => {
      const st = JSON.parse(e.data);
      chain = chain.then(async () => {
        if (!st.data || st.rev <= revRef.current || !st.data.enc) return;
        const d = await fromWire(st.data);
        if (st.rev <= revRef.current) return;
        revRef.current = st.rev;
        apply(d);
      }).catch(() => {});
    });
    es.addEventListener('presence', (e) => setPresence(JSON.parse(e.data)));
    return () => es.close();
  }, [mode, apply]);

  // 本機模式：分頁之間同步
  useEffect(() => {
    const onMsg = (e) => { if (modeRef.current === 'local' && e.data?.type === 'data') { dataRef.current = e.data.data; setData(e.data.data); } };
    const onStorage = (e) => {
      if (modeRef.current === 'local' && e.key === DATA_KEY && e.newValue) {
        try { const d = JSON.parse(e.newValue); dataRef.current = d; setData(d); } catch (err) {}
      }
    };
    channel?.addEventListener('message', onMsg);
    window.addEventListener('storage', onStorage);
    return () => { channel?.removeEventListener('message', onMsg); window.removeEventListener('storage', onStorage); };
  }, []);

  const update = useCallback((fn) => {
    const next = trackMeds(dataRef.current, typeof fn === 'function' ? fn(dataRef.current) : fn);
    apply(next);
    if (modeRef.current === 'server') {
      (async () => {
        let rev = revRef.current;
        let cur = next;
        for (let i = 0; i < 5; i++) {
          let r;
          try { r = await putWire(rev, cur); } catch (e) { return; }
          const j = await r.json().catch(() => ({}));
          if (r.ok) { revRef.current = Math.max(revRef.current, j.rev); return; }
          if (r.status !== 409 || !j.data) return;
          // 別人（或伺服器排程）先改了資料 → 以最新資料重新套用這次的修改
          revRef.current = j.rev;
          rev = j.rev;
          const latest = await fromWire(j.data);
          cur = typeof fn === 'function' ? trackMeds(latest, fn(latest)) : next;
          apply(cur);
        }
      })();
    } else {
      try { channel?.postMessage({ type: 'data', data: next }); } catch (e) {}
    }
  }, [apply, putWire]);

  // 通知欄或 LINE 記錄的「我吃了」→ 由手機這邊扣庫存（伺服器看不到庫存）
  useEffect(() => {
    if (mode !== 'server') return;
    const need = Object.entries(data.logs || {}).some(([, day]) => Object.values(day || {}).some((r) => r?.status === 'taken' && r.source && !['app', 'arduino', 'pillbox'].includes(r.source) && !r.stocked));
    if (!need) return;
    update((d) => {
      let meds = d.meds;
      const logs = { ...d.logs };
      let changed = false;
      Object.entries(logs).forEach(([day, slots]) => {
        Object.entries(slots || {}).forEach(([k, r]) => {
          if (r?.status === 'taken' && r.source && !['app', 'arduino', 'pillbox'].includes(r.source) && !r.stocked) {
            meds = consumeStock(meds, k, day);
            logs[day] = { ...logs[day], [k]: { ...r, stocked: true } };
            changed = true;
          }
        });
      });
      return changed ? { ...d, meds, logs } : d;
    });
  }, [mode, data.logs, update]);

  return [data, update, dataRef, mode, unlock];
}

// ---------- 手機通知（Web Push / PWA） ----------
const isIOS = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => { try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (e) { return false; } };
const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64ToU8 = (b64) => {
  const s = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(s);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const registerSW = async () => {
  if (!('serviceWorker' in navigator)) return null;
  try { await navigator.serviceWorker.register('sw.js'); return await navigator.serviceWorker.ready; } catch (e) { return null; }
};

// 回傳 { status, enable, test }；status：on / off / ios-home / unsupported / denied / server-off / working
function usePush(role, serverMode) {
  const [status, setStatus] = useState('off');
  const check = useCallback(async () => {
    if (!serverMode) return;
    if (!pushSupported()) { setStatus(isIOS && !isStandalone() ? 'ios-home' : 'unsupported'); return; }
    if (Notification.permission === 'denied') { setStatus('denied'); return; }
    const reg = await registerSW();
    const sub = await reg?.pushManager.getSubscription();
    let flag = null;
    const pf = myProfile();
    if (role === 'elder' && pf && pf.role === 'family') {
      if (sub) { try { await api('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint, role: 'elder' }) }); } catch (e) {} }
      lsSet('medcare-push-elder', '');
      setStatus('off');
      return;
    }
    flag = lsGet('medcare-push-' + role);
    // 這支手機已經允許通知（例如先前幫家人開過）：切到新的人（例如「我」）時自動登記，不用再按一次
    if (sub && !flag && Notification.permission === 'granted' && ACCESS_KEY) { flag = '1'; lsSet('medcare-push-' + role, '1'); }
    // 每次打開 App 都把訂閱再登記一次：伺服器重開、資料清空後，通知也會自動恢復
    if (sub && flag) {
      try { await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ role, subscription: sub.toJSON(), device: navigator.userAgent.slice(0, 120), deviceId: DEVICE_ID }) }); } catch (e) {}
    }
    setStatus(sub && flag ? 'on' : 'off');
  }, [role, serverMode]);
  useEffect(() => { check(); }, [check]);

  const enable = useCallback(async () => {
    if (!pushSupported()) { setStatus(isIOS && !isStandalone() ? 'ios-home' : 'unsupported'); return false; }
    setStatus('working');
    try {
      const perm = await Notification.requestPermission();   // 必須在按鈕點擊中呼叫
      if (perm !== 'granted') { setStatus('denied'); return false; }
      const reg = await registerSW();
      const { enabled, publicKey } = await (await api('/api/push/key')).json();
      if (!enabled || !reg) { setStatus('server-off'); return false; }
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(publicKey) });
      await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ role, subscription: sub.toJSON(), device: navigator.userAgent.slice(0, 120), deviceId: DEVICE_ID }) });
      lsSet('medcare-push-' + role, '1');
      setStatus('on');
      return true;
    } catch (e) {
      setStatus('off');
      return false;
    }
  }, [role]);

  const test = useCallback(() => api('/api/push/test', { method: 'POST', body: JSON.stringify({ role }) }), [role]);
  return { status, enable, test };
}

const PUSH_TEXT = {
  on: '手機通知已開啟',
  off: '手機通知尚未開啟',
  working: '設定中…',
  denied: '通知被封鎖了，請到手機「設定 → 通知」允許此 App',
  'ios-home': 'iPhone 要先把 App 加到主畫面：點 Safari 下方「分享」→「加入主畫面」，再從主畫面打開',
  unsupported: '這個瀏覽器不支援通知，請改用 Chrome（Android）或加到主畫面的 Safari（iPhone）',
  'server-off': '伺服器尚未安裝推播元件（server 資料夾執行 npm install）',
};

const PushCard = ({ push, big = false, role }) => {
  if (push.status === 'on' && big) return null;
  const canEnable = ['off', 'working'].includes(push.status);
  return (
    <div className={`rounded-[1.5rem] p-5 ${push.status === 'on' ? 'bg-green-50 border border-green-200' : 'bg-amber-50 border-2 border-amber-300'}`}>
      <div className={`font-black flex items-center gap-2 ${big ? 'text-2xl' : 'text-lg'} ${push.status === 'on' ? 'text-green-800' : 'text-amber-900'}`}>
        <BellIcon className={big ? 'w-8 h-8' : 'w-6 h-6'} />{PUSH_TEXT[push.status] || PUSH_TEXT.off}
      </div>
      {push.status !== 'on' && (
        <p className={`mt-1 ${big ? 'text-lg' : 'text-sm'} text-amber-900`}>
          {role === 'elder' ? '開啟後，沒打開 App 也會在手機上方跳出吃藥提醒和家人的提醒。' : '開啟後，長輩漏服藥或確認提醒時，會直接通知這支手機。'}
        </p>
      )}
      <div className="flex flex-wrap gap-2 mt-3">
        {canEnable && (
          <button onClick={push.enable} disabled={push.status === 'working'} className={`bg-amber-500 text-white font-black rounded-2xl ${big ? 'text-2xl px-6 py-4 w-full' : 'px-4 py-2'}`}>開啟手機通知</button>
        )}
        {push.status === 'on' && <button onClick={push.test} className="bg-white text-green-700 font-bold rounded-xl px-4 py-2 border border-green-200">傳一則測試通知</button>}
      </div>
    </div>
  );
};

// 開好手機通知之後：提醒長輩手機要在「響鈴」模式、通知音量要打開（網頁讀不到也改不了手機音量）
const SoundTipCard = ({ onDone }) => (
  <div className="rounded-[1.5rem] p-5 bg-amber-50 border-2 border-amber-300 space-y-3">
    <div className="text-2xl font-black text-amber-900 flex items-center gap-2"><VolumeIcon className="w-8 h-8" />最後一步：打開手機的提醒聲音</div>
    <p className="text-xl text-amber-900">請把手機設成「<b>響鈴</b>」，並把「<b>通知</b>」音量打開，不然吃藥時間到只會震動、不會響。</p>
    <div className="bg-white rounded-2xl p-4 text-lg text-gray-800 space-y-2">
      <div><b>🤖 Android（OPPO 等）</b></div>
      <div>按一下手機側邊的「音量鍵」→ 點音量條旁邊的「⋯」或齒輪 → 上面選「響鈴」（不要選「震動」或「靜音」）→ 把「通知」和「鈴聲」往右拉到一半以上</div>
      <div className="text-base text-gray-500">也可以從「設定」→「聲音與震動」進去調</div>
      <div className="pt-1"><b>🍎 iPhone</b></div>
      <div>手機左側的小開關撥到看不到橘色的那一邊 →「設定」→「聲音與觸覺」→ 把「鈴聲與提示」音量拉大</div>
      <div className="pt-1 text-base text-gray-600">另外請確認「勿擾模式」是關的。</div>
    </div>
    <button onClick={onDone} className="w-full bg-amber-500 text-white text-2xl font-black py-4 rounded-2xl active:scale-95 transition-all">我打開了</button>
  </div>
);

// ---------- 硬體：WebSocket ⇄ Processing ⇄ Arduino ----------
function useHardware(enabled, url, onMessage) {
  const [status, setStatus] = useState('off');
  const wsRef = useRef(null);
  const onMsgRef = useRef(onMessage);
  onMsgRef.current = onMessage;
  useEffect(() => {
    if (!enabled) { setStatus('off'); return undefined; }
    let stopped = false;
    let timer;
    const connect = () => {
      if (stopped) return;
      setStatus('connecting');
      let ws;
      try { ws = new WebSocket(url); } catch (e) { setStatus('error'); timer = setTimeout(connect, 5000); return; }
      wsRef.current = ws;
      ws.onopen = () => { setStatus('connected'); ws.send('HELLO,app'); };
      ws.onmessage = (e) => {
        String(e.data).split('\n').map((s) => s.trim()).filter(Boolean).forEach((line) => onMsgRef.current?.(line));
      };
      ws.onclose = () => { wsRef.current = null; if (!stopped) { setStatus('disconnected'); timer = setTimeout(connect, 5000); } };
      ws.onerror = () => { try { ws.close(); } catch (e) {} };
    };
    connect();
    return () => { stopped = true; clearTimeout(timer); try { wsRef.current?.close(); } catch (e) {} };
  }, [enabled, url]);
  const send = useCallback((msg) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === 1) ws.send(msg);
  }, []);
  return { status, send };
}
// 從手機通知點進來：網址帶 ?open=那一杯（sw.js 加的）→ 長輩版直接打開那一杯的全螢幕吃藥畫面
const OPEN_DOSE = (() => {
  try {
    const u = new URL(window.location.href);
    const v = u.searchParams.get('open');
    if (!v) return '';
    u.searchParams.delete('open');
    window.history.replaceState(null, '', u.pathname + u.search + u.hash);
    return /^[a-z]+(\.[a-z]+)?$/.test(v) ? v : '';
  } catch (e) { return ''; }
})();
// 雲端版（例如 Render）：接藥盒的那台電腦用 ?hw=1 開一次就會記住「我是藥盒電腦」；?hw=0 取消
(() => {
  try {
    const u = new URL(window.location.href);
    const v = u.searchParams.get('hw');
    if (v === null) return;
    if (v === '0') localStorage.removeItem('medcare-hw-here'); else localStorage.setItem('medcare-hw-here', '1');
    u.searchParams.delete('hw');
    window.history.replaceState(null, '', u.pathname + u.search + u.hash);
  } catch (e) {}
})();
const isHardwareHost = () => {
  try { return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname) || window.location.protocol === 'file:' || localStorage.getItem('medcare-hw-here') === '1'; } catch (e) { return false; }
};
const HW_LABEL = { off: '未啟用', connecting: '連線中…', connected: '已連線', disconnected: '未連上', error: '連線錯誤' };
const HW_COLOR = { off: 'bg-gray-300', connecting: 'bg-amber-400', connected: 'bg-green-500', disconnected: 'bg-red-400', error: 'bg-red-500' };

// 外觀只留顏色、形狀（「標註：VPC 445」「大小：9.5」這類刻字、尺寸不顯示；編輯畫面和放大圖還看得到完整的）
const lookShort = (v) => String(v || '').split(/[，,；;]/).map((x) => x.trim()).filter((x) => x && !/^(標註|標記|刻痕|刻字|大小|尺寸|直徑)/.test(x)).join('，');

// ---------- 常見慢性病用藥：依成分、藥名或適應症，帶出用途和注意事項（家屬確認後才給長輩看） ----------
// 只放一般性的提醒；實際仍以醫師、藥師指示和仿單為準
const DRUG_RULES = [
  { cls: '降血壓藥', re: /amlodipine|nifedipine|felodipine|lercanidipine|losartan|valsartan|olmesartan|irbesartan|telmisartan|candesartan|azilsartan|enalapril|lisinopril|ramipril|perindopril|captopril|imidapril|bisoprolol|atenolol|metoprolol|carvedilol|propranolol|nebivolol|hydrochlorothiazide|indapamide|脈優|得安穩|可悅您|康肯|達利全|高血壓/, use: '控制血壓', cautions: ['降血壓藥：每天固定時間量血壓並記下來', '起床、起身動作放慢，避免頭暈跌倒'] },
  { cls: '降血壓藥', re: /felodipine|nifedipine|lercanidipine/, cautions: [], avoid: ['葡萄柚'] },
  { cls: '降血糖藥', re: /metformin|glimepiride|gliclazide|glibenclamide|glipizide|sitagliptin|linagliptin|vildagliptin|saxagliptin|alogliptin|empagliflozin|dapagliflozin|canagliflozin|ertugliflozin|pioglitazone|acarbose|repaglinide|nateglinide|insulin|庫魯化|瑪爾胰|佳糖維|糖漸平|恩排糖|福適佳|拜糖平|糖尿病|血糖/, use: '控制血糖', cautions: ['降血糖藥：注意血糖，照醫師說的時間量', '冒冷汗、手抖、心悸、頭暈可能是低血糖，馬上吃糖或喝含糖飲料，並告訴家人'] },
  { cls: '降血糖藥', re: /metformin|庫魯化/, cautions: ['不要空腹吃，少喝酒'], avoid: ['酒'] },
  { cls: '降血脂藥', re: /atorvastatin|rosuvastatin|simvastatin|pravastatin|pitavastatin|lovastatin|fluvastatin|ezetimibe|fenofibrate|gemfibrozil|冠脂妥|立普妥|素果|高血脂|膽固醇|血脂/, use: '控制膽固醇、血脂', cautions: ['降血脂藥：如果肌肉莫名痠痛、無力，要告訴醫師'] },
  { cls: '降血脂藥', re: /simvastatin|lovastatin|atorvastatin|素果|立普妥/, cautions: [], avoid: ['葡萄柚'] },
  { cls: '抗血栓藥', re: /aspirin|乙醯水楊酸|伯基|clopidogrel|保栓通|ticagrelor|prasugrel|cilostazol|dipyridamole|warfarin|可化凝|rivaroxaban|拜瑞妥|apixaban|艾必克凝|edoxaban|dabigatran|普栓達|血液凝集|血栓|栓塞/, use: '預防血栓（血液凝集）', cautions: ['抗血栓藥：比較容易出血、瘀青；刷牙流血不止、解黑便要告訴醫師', '看牙、拔牙、手術前，要先告訴醫師在吃這個藥'] },
  { cls: '抗凝血藥', re: /warfarin|可化凝/, cautions: ['每天吃的深綠色蔬菜量盡量固定，不要突然大量增加或停吃'] },
  { cls: '甲狀腺藥', re: /levothyroxine|甲狀腺/, use: '補充甲狀腺素', cautions: ['早上空腹吃，和鈣片、鐵劑、制酸劑至少間隔 4 小時'] },
  { cls: '安眠鎮靜藥', re: /zolpidem|zopiclone|eszopiclone|alprazolam|lorazepam|estazolam|clonazepam|diazepam|bromazepam|triazolam|flunitrazepam|失眠|焦慮/, use: '幫助睡眠或放鬆', cautions: ['吃了容易頭暈、想睡，起身和走路小心跌倒', '不要喝酒'], avoid: ['酒'] },
  { cls: '止痛消炎藥', re: /ibuprofen|naproxen|diclofenac|celecoxib|etoricoxib|mefenamic|meloxicam|ketorolac|piroxicam/, use: '止痛、消炎', cautions: ['飯後吃；胃痛、解黑便要告訴醫師'] },
  { cls: '利尿劑', re: /furosemide|spironolactone|bumetanide|torsemide|利尿/, use: '排水、降血壓或消水腫', cautions: ['會比較常上廁所，盡量白天吃；頭暈、抽筋要告訴醫師'] },
  { cls: '攝護腺用藥', re: /tamsulosin|silodosin|alfuzosin|doxazosin|terazosin|活路利淨|攝護腺|前列腺|排尿困難/, use: '改善攝護腺肥大、排尿不順', cautions: ['起床、起身動作放慢，避免頭暈跌倒'] },
  { cls: '膀胱用藥', re: /mirabegron|貝坦利|solifenacin|oxybutynin|tolterodine|膀胱過動|頻尿/, use: '改善頻尿、急尿', cautions: [] },
  { cls: '胃藥', re: /omeprazole|esomeprazole|lansoprazole|pantoprazole|rabeprazole|dexlansoprazole|famotidine|胃潰瘍|胃食道逆流|胃酸/, use: '保護胃、減少胃酸', cautions: [] },
  { cls: '軟便藥', re: /magnesium oxide|氧化鎂|bisacodyl|秘克|sennoside|lactulose|便秘/, use: '幫助排便', cautions: ['拉肚子時先暫停，並告訴醫師或藥師'] },
  { cls: '止吐、腸胃蠕動藥', re: /domperidone|多普利杜|metoclopramide|mosapride|噁心|嘔吐/, use: '改善噁心、嘔吐、腸胃不適', cautions: [] },
  { cls: '痛風藥', re: /allopurinol|febuxostat|colchicine|benzbromarone|痛風|尿酸/, use: '控制尿酸、痛風', cautions: ['多喝水（醫師限水的除外）'] },
  { cls: '類固醇', re: /prednisolone|prednisone|methylprednisolone|dexamethasone/, use: '消炎、抗過敏', cautions: ['飯後吃；不要自己突然停藥'] },
];
const drugRuleHits = (m) => {
  const t = [m.name, m.ingredient, m.indication].filter(Boolean).join(' ').toLowerCase();
  return t ? DRUG_RULES.filter((r) => r.re.test(t)) : [];
};
// 建議的用途、注意事項、不可併用（只建議，家屬確認後才給長輩看）
const suggestMedInfo = (m) => {
  const hits = drugRuleHits(m);
  return {
    indication: m.indication || hits.find((r) => r.use)?.use || '',
    cautions: [...new Set(hits.flatMap((r) => r.cautions || []))],
    avoid: [...new Set([...(m.avoid || []), ...hits.flatMap((r) => r.avoid || [])])],
    cls: [...new Set(hits.map((r) => r.cls))].join('、'),
  };
};
// 長輩看得到的用途和注意事項（家屬確認過才顯示）
// 用途：放在藥名下面（原本外觀的位置）
const UseLine = ({ med, elder = false, className }) => ((!elder || med.infoOk) && med.indication ? <div className={className}>用途：{med.indication}</div> : null);
const MedInfo = ({ med, big = false, elder = false, noUse = false }) => {
  if (elder && !med.infoOk) return null;
  const c = med.cautions || [];
  if ((noUse || !med.indication) && !c.length && !(!elder && !med.infoOk && med.indication)) return null;
  return (
    <div className={`mt-1.5 space-y-1 ${big ? 'text-lg' : 'text-sm'}`}>
      {!noUse && med.indication && <div className="font-bold text-teal-800 leading-snug">用途：{med.indication}</div>}
      {c.map((x) => <div key={x} className="text-amber-900 bg-amber-50 rounded-lg px-2 py-0.5 leading-snug">⚠ {x}</div>)}
      {!elder && !med.infoOk && <div className="text-xs font-bold text-gray-500">（還沒確認，長輩畫面不會顯示；到「編輯」確認）</div>}
    </div>
  );
};

// ---------- 共用小元件 ----------
const Toast = ({ msg, low = false }) => msg ? (
  <div className={`fixed ${low ? 'bottom-32' : 'top-6'} left-1/2 -translate-x-1/2 z-[70] bg-gray-900 text-white px-6 py-3 rounded-2xl shadow-xl font-bold text-lg max-w-[90vw] text-center`}>{msg}</div>
) : null;

const StatusBadge = ({ status, big = false }) => {
  const map = {
    taken: ['已服用', 'bg-green-100 text-green-700'],
    takenLate: ['晚吃', 'bg-orange-100 text-orange-700'],
    takenEarly: ['提早吃', 'bg-blue-100 text-blue-700'],
    missed: ['漏服', 'bg-red-100 text-red-700'],
    due: ['該吃了', 'bg-orange-100 text-orange-700 animate-pulse'],
    upcoming: ['尚未到', 'bg-gray-100 text-gray-500'],
    untracked: ['未紀錄', 'bg-gray-100 text-gray-400'],
    none: ['無藥', 'bg-white text-gray-300'],
    before: ['—', 'bg-white text-gray-300'],   // 開始記錄（安裝／清除紀錄）之前，不算
  };
  const [label, cls] = map[status] || map.upcoming;
  return <span className={`inline-block rounded-full font-bold ${big ? 'px-4 py-1 text-lg' : 'px-2.5 py-0.5 text-sm'} ${cls}`}>{label}</span>;
};

// 某一杯（服藥次）在某天的狀態
const doseStatus = (data, dose, day = dateKey(), now = new Date()) => {
  const rec = doseRec(data.logs, day, dose);
  if (rec?.status === 'taken') return 'taken';
  if (rec?.status === 'missed') return 'missed';
  // 開始記錄（安裝或清除紀錄）之前的日子不算
  const since = data.recordsFrom || (data.installedAt ? dateKey(new Date(data.installedAt)) : '');
  if (since && day < since) return 'before';
  if (day < dateKey(now)) return 'untracked';
  if (day > dateKey(now)) return 'upcoming';
  const due = toMin(dose.time);
  if (nowMin(now) < due) return 'upcoming';
  // 安裝 App 之前就過了的時段不算
  const dueAt = new Date(now); dueAt.setHours(Math.floor(due / 60), due % 60, 0, 0);
  if (data.installedAt && dueAt.getTime() < new Date(data.installedAt).getTime() - 60000) return 'before';
  return 'due';
};
// 單杯的顯示狀態：吃了的再分「晚吃」（漏服後才按）、「提早吃」（提早 60 分鐘以上按）
const doseBadge = (data, dose, day = dateKey(), now = new Date()) => {
  const st = doseStatus(data, dose, day, now);
  const t = doseRec(data.logs, day, dose)?.timing;
  return st === 'taken' && t ? (t === 'late' ? 'takenLate' : 'takenEarly') : st;
};
// 吃藥時間的備註，例如「（晚吃 45 分）」「（提早 2 小時 10 分）」
const minText = (n) => { const m = Math.round(Math.abs(Number(n) || 0)); return m >= 60 ? `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ''}` : `${m} 分`; };
const takenNote = (rec) => (rec?.timing === 'late' ? `（晚吃 ${minText(rec.offMin)}）` : rec?.timing === 'early' ? `（提早 ${minText(rec.offMin)}）` : '');
// 整個時段的狀態（分杯時合併）：全部吃了才算已服用；有該吃的優先顯示
const slotStatus = (data, slotKey, day = dateKey(), now = new Date()) => {
  const doses = dosesForSlot(data, slotKey, day);
  if (!doses.length) return 'none';
  const sts = doses.map((x) => doseStatus(data, x, day, now));
  if (sts.every((x) => x === 'taken')) return 'taken';
  for (const k of ['due', 'missed', 'upcoming', 'untracked', 'before']) if (sts.includes(k)) return k;
  return sts[0];
};

// 飯前／隨餐／飯後的小標籤
const PhaseChip = ({ phase, big = false, cup }) => {
  const p = phaseOf(phase);
  if (!p) return null;
  return <span className={`inline-flex items-center rounded-lg font-black ${p.solid} ${big ? 'text-lg px-3 py-1' : 'text-xs px-2 py-0.5'}`}>{p.label}{cup ? `・${cup}` : ''}</span>;
};

// 藥品注意事項標籤
const MedTags = ({ med, big = false, elder = false }) => {
  const size = big ? 'text-lg px-3 py-1' : 'text-sm px-2 py-0.5';
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {(() => { const f = medFlag(med); return f ? <span className={`w-full rounded-lg font-black ${f.k === 'new' ? 'bg-purple-600 text-white' : 'bg-amber-400 text-gray-900'} ${size}`}>{f.k === 'new' ? '★ 新藥，第一次吃請看清楚' : `★ ${f.text}`}</span> : null; })()}
      {med.meal && med.meal !== '不限' && <span className={`rounded-lg font-bold ${PHASE_OF_MEAL[med.meal] ? phaseOf(PHASE_OF_MEAL[med.meal]).solid : 'bg-gray-100 text-gray-700'} ${size}`}>{med.meal}</span>}
      {med.withWater && <span className={`rounded-lg bg-blue-100 text-blue-700 font-bold inline-flex items-center gap-1 ${size}`}><WaterIcon className={big ? 'w-5 h-5' : 'w-4 h-4'} />配水吃</span>}
      {!(elder && med.infoOk === false) && (med.avoid || []).map((a) => <span key={a} className={`rounded-lg bg-red-100 text-red-700 font-bold ${size}`}>不可併用：{a}</span>)}
    </div>
  );
};

// ---------- 照顧者密碼（沿用原版） ----------
const AuthView = ({ onCancel, onSuccess, currentPassword }) => {
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handlePin = (num) => {
    const newPin = pin + num;
    setPin(newPin);
    setErrorMsg('');
    if (newPin === currentPassword) {
      onSuccess();
    } else if (newPin.length >= currentPassword.length) {
      setErrorMsg('密碼錯誤');
      setTimeout(() => setPin(''), 500);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/90 flex flex-col items-center justify-center z-50 p-6 backdrop-blur-sm">
      <div className="bg-white p-8 rounded-[2rem] max-w-sm w-full text-center shadow-2xl">
        <LockIcon className="w-16 h-16 text-gray-400 mx-auto mb-4" />
        <h2 className="text-2xl font-black mb-2 text-gray-800">輸入家屬密碼</h2>
        <p className="text-sm text-gray-500 mb-6 font-medium">進入家屬後台（預設 1234）</p>
        <div className="flex justify-center gap-4 mb-2">
          {Array(currentPassword.length).fill(0).map((_, i) => (
            <div key={i} className={`w-5 h-5 rounded-full ${pin.length > i ? 'bg-blue-600' : 'bg-gray-200'}`} />
          ))}
        </div>
        <div className="h-6 mb-4 text-red-500 font-bold text-sm">{errorMsg}</div>
        <div className="grid grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
            <button key={num} onClick={() => handlePin(num)} className="bg-gray-50 hover:bg-gray-100 text-gray-800 text-3xl font-bold py-5 rounded-2xl active:scale-95 transition-all">{num}</button>
          ))}
          <div className="col-span-1"></div>
          <button onClick={() => handlePin(0)} className="bg-gray-50 hover:bg-gray-100 text-gray-800 text-3xl font-bold py-5 rounded-2xl active:scale-95 transition-all">0</button>
          <div className="col-span-1"></div>
          <button onClick={onCancel} className="bg-gray-200 text-gray-600 text-xl font-bold py-5 rounded-2xl col-span-3 mt-2 active:scale-95 transition-all">取消返回</button>
        </div>
      </div>
    </div>
  );
};

const cleanDrugName = (n) => String(n || '').replace(/[（(][^）)]*[）)]/g, '').trim();

// ---------- 提醒全螢幕（視覺＋聲音） ----------
const AlarmOverlay = ({ alarm, data, onTaken, onSnooze, onAck, muted, onToggleMute }) => {
  // alarm.slot 是某一杯（'morning.pre'）；家屬附時段的提醒只帶時段，換成這個時段現在該吃的那一杯
  const doseKey = alarm.slot ? resolveDoseKey(data, alarm.slot) || alarm.slot : null;
  const dose = doseKey ? findDose(data, doseKey) : null;
  const slot = alarm.slot ? slotOf(keySlot(alarm.slot)) : null;
  const meds = dose ? dose.meds : [];
  const ph = dose ? phaseOf(dose.phase) : null;
  const cellNos = dose ? refillCellsFor(data, dose) : [];
  const where = cellNos.length ? refillOpenText(data, cellNos) : dose && dose.count > 1 ? `藥盒${slot.label}格，${cupWhere(dose)}` : '';
  const what = dose ? doseSpeak(dose) : slot?.label;
  const conflicts = findConflicts(meds);
  const name = data.settings.elderName;

  const speech = useMemo(() => {
    if (alarm.kind === 'call') return `家人提醒您：${alarm.message}`;
    const medText = meds.map((m) => `${m.name}${m.dose}`).join('、');
    const water = meds.some((m) => m.withWater) ? '記得配一杯溫開水。' : '';
    const avoid = meds.flatMap((m) => m.avoid || []);
    const avoidText = avoid.length ? `注意，不可以跟${[...new Set(avoid)].join('、')}一起吃。` : '';
    const whereText = cellNos.length ? `請${where}。` : where ? `請拿${where}。` : '';
    const phaseText = dose?.phase === 'pre' ? '吃飯前先吃。' : dose?.phase === 'with' ? '吃飯的時候配著吃。' : dose?.phase === 'post' ? '吃完飯再吃。' : '';
    if (alarm.kind === 'late') return `${name}，提醒您，${what}的藥還沒有吃喔。${whereText}請吃：${medText}。${water}`;
    return `${name}，${what}的藥時間到了。${whereText}${phaseText}請吃：${medText}。${water}${avoidText}`;
  }, [alarm, meds.length]); // eslint-disable-line

  // 從通知點進來時，手機規定要先碰一下畫面才能出聲：碰一下才開始念
  const [armed, setArmed] = useState(!alarm.fromNotice);
  // 每一輪：家屬設定「只響一次」或「連續響 30 秒」，響完念一次；下一輪照「未服用每隔幾分鐘再提醒」
  const ringSec = Number(data.settings.ringSec) === 1 ? 1 : 30;
  useEffect(() => {
    if (!armed) return undefined;
    triggerAudio(speech, ringBeeps(ringSec));
    return () => { stopSpeech(); };
  }, [speech, alarm.kind, muted, armed, ringSec]);
  // 長輩自己按了靜音時，告訴 sw.js：同一杯的每秒通知先不要出聲。
  // 其他情況通知一律照常響（就算這個畫面開著）：手機媒體音量可能被調小，網頁的鈴聲聽不到，寧可多響也不要漏聽
  useEffect(() => {
    if (!doseKey || alarm.kind === 'call') return undefined;
    const tag = `dose-${NS}-${dateKey()}-${doseKey}`;
    const beat = () => {
      try { if (document.visibilityState === 'visible' && SOUND.muted) navigator.serviceWorker?.controller?.postMessage({ type: 'alarm-visible', tag }); } catch (e) {}
    };
    beat();
    const t = setInterval(beat, 2000);
    return () => clearInterval(t);
  }, [doseKey, alarm.kind]);

  const theme = alarm.kind === 'call' ? 'bg-emerald-600' : alarm.kind === 'late' ? 'bg-red-600' : 'bg-blue-600';
  return (
    <div className={`fixed inset-0 z-[60] ${theme} text-white flex flex-col overflow-y-auto`} onPointerDown={() => { if (!armed) setArmed(true); }}>
      <div className="absolute inset-0 bg-white/10 animate-pulse pointer-events-none" />
      <div className="relative flex-1 max-w-xl w-full mx-auto p-6 flex flex-col">
        {onToggleMute && (
          <button onClick={onToggleMute} className={`w-full rounded-2xl px-4 py-3 font-black flex items-center justify-center gap-3 active:scale-95 transition-all ${muted ? 'bg-white text-red-600 text-2xl mute-pulse' : 'bg-white/20 text-white text-xl'}`}>
            {muted
              ? <><MuteIcon className="w-10 h-10 shrink-0" /><span className="text-left leading-tight">靜音中・只顯示文字<span className="block text-lg font-bold">點這裡打開聲音</span></span></>
              : <><VolumeIcon className="w-7 h-7" />聲音開著（點這裡改成靜音）</>}
          </button>
        )}
        <div className="flex items-center gap-3 mt-4">
          {alarm.kind === 'call' ? <PhoneIcon className="w-14 h-14" /> : <BellIcon className="w-14 h-14 animate-bounce" />}
          <div>
            <div className="text-xl font-bold opacity-90">{alarm.kind === 'call' ? `來自${alarm.from || '家人'}的提醒` : alarm.kind === 'late' ? `${dose?.time || ''} 第 ${alarm.count} 輪提醒` : `${dose?.time || data.settings.slots[slot.key]} ${dose ? doseLabel(dose) : slot.label}`}</div>
            <div className="text-4xl sm:text-5xl font-black leading-tight">
              {alarm.kind === 'call' ? alarm.message : alarm.kind === 'late' ? `${what}的藥還沒吃喔` : `${what}的藥時間到了`}
            </div>
          </div>
        </div>
        {alarm.kind !== 'call' && ph && (
          <div className={`mt-5 rounded-[1.5rem] p-4 text-2xl font-black ph-banner ${ph.solid}`}>
            {ph.label}的藥{where ? `：${where}（${ph.color}）` : ''}{meds.length > 1 ? `・共 ${meds.length} 種` : ''}
          </div>
        )}
        {alarm.kind !== 'call' && !ph && cellNos.length > 0 && (
          <div className="mt-5 rounded-[1.5rem] p-4 text-3xl font-black bg-white text-gray-900">{where}</div>
        )}
        {alarm.kind !== 'call' && cellNos.length > 0 && data.refillPlan?.boxPhoto && (data.refillPlan.boxSpots || []).length > 0 && <div className="mt-3"><BoxMap photo={data.refillPlan.boxPhoto} spots={data.refillPlan.boxSpots} lit={cellNos} /></div>}
        {alarm.kind !== 'call' && !ph && meds.length > 1 && (
          <div className="mt-5 rounded-[1.5rem] p-4 text-2xl font-black bg-white/20">這次要吃 {meds.length} 種藥</div>
        )}
        {!armed && meds.length > 0 && (
          <div className="mt-4 rounded-2xl bg-black/25 px-4 py-3 text-xl font-bold">👆 碰一下畫面，就會念出要吃的藥</div>
        )}

        {meds.length > 0 && (
          <div className="mt-4 space-y-2">
            {meds.map((m) => (
              <div key={m.id} className="bg-white text-gray-900 rounded-[1.5rem] p-3">
                <div className="flex gap-3">
                  <MedThumb med={m} size="w-28 h-28" placeholder={false} />
                  <div className="min-w-0 flex-1">
                    <div className="text-3xl font-black leading-tight">{m.name} <span className="text-2xl font-bold text-gray-600 whitespace-nowrap">{m.dose}</span></div>
                    <UseLine med={m} elder className="text-lg font-bold text-teal-800 leading-snug mt-1" />
                  </div>
                </div>
                <MedTags med={m} big elder />{lookShort(m.look) && <div className="text-lg font-bold text-gray-800 leading-snug">外觀：{lookShort(m.look)}</div>}<MedInfo med={m} big elder noUse />
                {m.notes && <div className="mt-2 text-lg text-gray-700">{m.notes}</div>}
              </div>
            ))}
            {conflicts.length > 0 && (
              <div className="bg-yellow-300 text-yellow-900 rounded-2xl p-4 text-xl font-bold flex gap-2"><WarningIcon className="w-7 h-7 shrink-0" /><div>{conflicts.map((c) => <div key={c}>{c}</div>)}</div></div>
            )}
          </div>
        )}

        <div className="mt-auto pt-6 space-y-3 pb-4">
          {alarm.kind === 'call' ? (
            <>
              {dose && <button onClick={() => onAck(alarm, true)} className="w-full bg-white text-emerald-700 text-3xl font-black py-6 rounded-[1.5rem] active:scale-95 transition-all">我吃了</button>}
              <button onClick={() => onAck(alarm, false)} className={`w-full ${dose ? 'bg-emerald-800' : 'bg-white text-emerald-700'} text-3xl font-black py-6 rounded-[1.5rem] active:scale-95 transition-all`}>知道了</button>
            </>
          ) : (
            <>
              <button onClick={() => onTaken(doseKey)} className="w-full bg-white text-gray-900 text-4xl font-black py-7 rounded-[1.5rem] active:scale-95 transition-all flex items-center justify-center gap-3"><CheckCircleIcon className="w-10 h-10 text-green-600" />我吃了</button>
              <button onClick={() => onSnooze(doseKey)} className="w-full bg-black/25 text-white text-2xl font-bold py-5 rounded-[1.5rem] active:scale-95 transition-all">等一下（{data.settings.snoozeMin} 分鐘後再提醒）</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// 查藥品：兩個分頁（查仿單／問藥品問題）
// 查藥品：直接開啟同學做好的「智慧用藥諮詢與官方仿單查詢系統」
const DRUG_SITE_URL = 'https://drug-info-agent.onrender.com/patient';

// 有指定藥名時：網址加上 ?q=藥名（查詢系統讀這個參數就能自動帶入），
// 同時把藥名複製到剪貼簿，查詢系統還沒支援時，可以在輸入欄長按「貼上」
const drugSiteUrl = (name) => (name ? `${DRUG_SITE_URL}?q=${encodeURIComponent(name)}` : DRUG_SITE_URL);
const copyText = async (t) => {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
  try {
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch (e) { return false; }
};

const ExternalDrugLink = ({ big = false, drugName = '' }) => {
  const [copied, setCopied] = useState(false);
  const onOpen = () => { if (drugName) copyText(drugName).then((ok) => setCopied(ok)); };
  return (
  <div className="bg-white rounded-[2rem] p-6 shadow-sm border border-gray-100">
    <div className="flex items-start gap-3">
      <div className="bg-blue-100 text-blue-600 rounded-2xl p-3 shrink-0"><SearchIcon className={big ? 'w-9 h-9' : 'w-7 h-7'} /></div>
      <div>
        <h2 className={`font-black text-gray-900 ${big ? 'text-3xl' : 'text-xl'}`}>智慧用藥諮詢與官方仿單查詢</h2>
        <p className={`text-gray-500 mt-1 ${big ? 'text-lg' : 'text-sm'}`}>串接衛福部食藥署 72,000 筆核定藥證資料</p>
      </div>
    </div>
    {drugName && (
      <div className={`mt-4 rounded-2xl bg-amber-50 border border-amber-200 p-4 font-bold text-amber-900 ${big ? 'text-2xl' : 'text-base'}`}>
        要查的藥：{drugName}
        <div className={`font-normal text-amber-800 mt-1 ${big ? 'text-lg' : 'text-sm'}`}>{copied ? '✓ 藥名已複製。' : '按下面的按鈕會順便複製藥名。'}查詢頁如果沒有自動出現藥名，在輸入欄長按，選「貼上」。</div>
      </div>
    )}
    <ol className={`mt-4 space-y-2 text-gray-700 ${big ? 'text-xl' : 'text-sm'}`}>
      <li><b className="text-blue-600">1.</b> {drugName ? '確認輸入欄是不是這個藥名' : '輸入藥名或許可證字號（例如：普拿疼）'}</li>
      <li><b className="text-blue-600">2.</b> 點想問的問題（藥品作用、吃法、副作用、忘記吃怎麼辦…）</li>
      <li><b className="text-blue-600">3.</b> 可以看官方仿單 PDF，也可以按喇叭聽朗讀</li>
    </ol>
    <a
      href={drugSiteUrl(drugName)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onOpen}
      className={`mt-5 flex items-center justify-center gap-3 w-full bg-blue-600 text-white font-black rounded-2xl active:scale-[0.98] transition-all ${big ? 'py-6 text-2xl' : 'py-4 text-lg'}`}
    >
      <SearchIcon className={big ? 'w-8 h-8' : 'w-6 h-6'} />{drugName ? `查「${drugName}」` : '打開查詢系統'}
    </a>
    <p className={`mt-3 text-gray-500 ${big ? 'text-base' : 'text-xs'}`}>會在新的視窗開啟。第一次打開如果出現等待畫面，請等 30–60 秒。</p>
  </div>
  );
};

// 大張的藥品圖片（點一下全螢幕放大）
const BigMedImg = ({ med }) => (
  <button type="button" onClick={() => openZoom(med)} className="relative mt-3 w-full rounded-2xl overflow-hidden border border-gray-200 bg-white cursor-zoom-in block" aria-label={`放大看${med.name}的外觀`}>
    <img src={medImg(med)} onError={hideBrokenImg} alt={`${med.name}的照片`} className="w-full max-h-72 object-contain" />
    <span className="absolute bottom-2 right-2 bg-black/60 text-white text-sm font-bold rounded-lg px-2 py-1 flex items-center gap-1"><SearchIcon className="w-4 h-4" />點我放大</span>
  </button>
);
const FDAQuerySystem = ({ big = false, preset }) => {
  const m = preset?.med;
  return (
    <div className="space-y-3">
      {m && (
        <div className="bg-white rounded-[1.5rem] p-4 shadow-sm border border-gray-100">
          <div className="text-xl font-black text-gray-900 leading-snug">{m.name} <span className="text-base font-bold text-gray-500 whitespace-nowrap">{m.dose}</span></div>
          {m.ingredient && <div className="text-sm text-gray-600">成分：{m.ingredient}</div>}
          <div className="text-base font-bold text-gray-800 mt-0.5">外觀：{m.look || <span className="text-gray-400 font-normal">未填（到「藥品」按編輯，可以查食藥署的外觀）</span>}</div>
          {medImg(m) && <BigMedImg med={m} />}
        </div>
      )}
      <ExternalDrugLink big={big} drugName={preset?.drug ? cleanDrugName(preset.drug) : ''} />
    </div>
  );
};

// ---------- 藥品注意事項（高齡版詳細頁） ----------
// ---------- 找我的藥（長輩版）：只在自己的藥裡找，用藥名、用途、外觀或時段 ----------
// 模糊找藥：全形半形、大小寫、空白都不管；打錯一兩個字、只打部分字、字的順序不同也找得到
const fzNorm = (v) => String(v || '').normalize('NFKC').toLowerCase().replace(/[\s\-_.,，、。:：;；()（）「」『』"“”'/／]+/g, '');
const FZ_ALIAS = [['血壓', '高血壓 降血壓 控制血壓'], ['血糖', '糖尿病 降血糖 控制血糖'], ['血脂', '膽固醇 降血脂'], ['胃', '胃酸 胃食道逆流 胃潰瘍'], ['便秘', '軟便 排便'], ['睡', '失眠 安眠 睡前'], ['白', '白色'], ['紅', '紅色 粉紅'], ['黃', '黃色 橘'], ['早', '早上'], ['晚', '晚上'], ['中', '中午'], ['睡覺', '睡前']];
const fzEdit1 = (a, b) => {   // 最多差一個字（多一字、少一字或換一字）
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; let j = 0; let diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
};
const fzScore = (text, word) => {
  if (!word) return 1;
  if (text.includes(word)) return 3;
  // 跳著打（例：「易康」→「易舒康活」）
  let k = 0; for (const ch of text) if (ch === word[k]) k++;
  if (k === word.length && word.length >= 2) return 2;
  // 打錯一個字（4 個字以上才算，避免亂配）
  if (word.length >= 3) for (let i = 0; i + word.length - 1 <= text.length; i++) for (const L of [word.length - 1, word.length, word.length + 1]) { if (L > 0 && i + L <= text.length && fzEdit1(text.slice(i, i + L), word)) return 1.5; }
  // 兩個字打錯一個（例：「脈憂」→「脈優」）：對上的那個字不能是「錠、色、藥」這類常見字
  if (word.length === 2) {
    const common = /[錠色毫克膠囊片的藥粒顆白圓形]/;
    for (let i = 0; i + 2 <= text.length; i++) { const a = text.slice(i, i + 2); if ((a[0] === word[0] && !common.test(word[0])) || (a[1] === word[1] && !common.test(word[1]))) return 0.5; }
  }
  // 一半以上的兩字組合對得上
  if (word.length >= 3) { const bg = []; for (let i = 0; i < word.length - 1; i++) bg.push(word.slice(i, i + 2)); const hit = bg.filter((b) => text.includes(b)).length; if (hit / bg.length >= 0.5) return 1; }
  return 0;
};
const fzMedText = (m) => fzNorm([m.name, m.ingredient, m.indication, (m.cautions || []).join(' '), m.look, m.notes, m.dose, m.meal, (m.slots || []).map((k) => slotOf(k)?.label).join(' '), (m.avoid || []).join(' ')].join(' '));
const fzMatch = (m, q) => {
  const words = String(q || '').trim().split(/[\s,，、]+/).filter(Boolean);
  if (!words.length) return 1;
  const t = fzMedText(m);
  let total = 0;
  for (const w0 of words) {
    const w = fzNorm(w0);
    let sc = fzScore(t, w);
    if (!sc && w.length > 1 && w.endsWith('色')) sc = fzScore(t, w.slice(0, -1)) * 0.9;   // 「白色」也找得到「白 圓形」
    if (!sc) for (const [k, more] of FZ_ALIAS) if (w.includes(k) || k.includes(w)) { for (const x of more.split(' ')) sc = Math.max(sc, fzScore(t, fzNorm(x)) * 0.8); }
    if (!sc) return 0;
    total += sc;
  }
  return total;
};
const FindMyMeds = ({ data, onOpen }) => {
  const [q, setQ] = useState('');
  const [slot, setSlot] = useState('');
  const today = dateKey();
  const meds = (data.meds || []).filter((m) => medActive(m, today));
  // 長輩看不到還沒確認的用途、注意事項，搜尋也不用那些字
  const list = meds.filter((m) => !slot || (m.slots || []).includes(slot))
    .map((m) => ({ m, sc: fzMatch(m.infoOk ? m : { ...m, indication: '', cautions: [] }, q) }))
    .filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc)
    .filter((x, i, arr) => x.sc >= 1 || arr[0].sc < 1)   // 有比較準的結果，就不列只差一點點的
    .map((x) => x.m);
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-[1.5rem] p-5 shadow-sm border border-gray-100 space-y-3">
        <div className="text-3xl font-black text-gray-900">找我的藥</div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="打一部分就好，例如：血壓、白色、易康" aria-label="找我的藥"
          className="w-full border-2 border-gray-200 rounded-2xl px-4 py-3 text-2xl font-bold focus:border-blue-500 outline-none" />
        <div className="grid grid-cols-5 gap-2">
          {[['', '全部'], ...SLOTS.map((s) => [s.key, s.label])].map(([k, l]) => (
            <button key={k || 'all'} onClick={() => setSlot(k)} className={`py-3 rounded-xl text-lg font-black ${slot === k ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}>{l}</button>
          ))}
        </div>
      </div>
      {!list.length && <div className="text-2xl font-bold text-gray-500 text-center py-8">{meds.length ? '找不到，換個字試試看' : '還沒有設定藥品'}</div>}
      {list.map((m) => (
        <div key={m.id} role="button" tabIndex={0} onClick={() => onOpen(m)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(m); }} className="w-full text-left bg-white rounded-[1.5rem] p-4 shadow-sm border border-gray-100 active:scale-[0.98] transition-all cursor-pointer">
          <div className="flex gap-3">
            <MedThumb med={m} size="w-32 h-32" placeholder={false} />
            <div className="min-w-0 flex-1">
              <div className="text-2xl font-black text-gray-900 leading-tight">{m.name} <span className="text-xl font-bold text-gray-500 whitespace-nowrap">{m.dose}</span></div>
              <UseLine med={m} elder className="text-lg font-bold text-teal-800 leading-snug mt-1" />
              <div className="text-lg font-bold text-gray-500 leading-snug mt-0.5">{(m.slots || []).map((k) => slotOf(k).label).join('、')}{m.meal && m.meal !== '不限' ? `｜${m.meal}` : ''}</div>
            </div>
          </div>
          <MedTags med={m} big elder />{lookShort(m.look) && <div className="text-lg font-bold text-gray-700 leading-snug">外觀：{lookShort(m.look)}</div>}<MedInfo med={m} big elder noUse />
          <div className="text-base text-blue-600 font-bold mt-1.5">點我看注意事項 ›</div>
        </div>
      ))}
    </div>
  );
};

const MedDetail = ({ med, data, onClose, onAsk, elder = false }) => (
  <div className="fixed inset-0 z-50 bg-gray-900/70 flex items-end sm:items-center justify-center p-0 sm:p-6" onClick={onClose}>
    <div className="bg-white w-full max-w-lg rounded-t-[2rem] sm:rounded-[2rem] p-6 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
      <div className="flex justify-between items-start">
        <div>
          <div className="text-3xl font-black text-gray-900">{med.name}</div>
          <div className="text-xl text-gray-600 font-bold mt-1">{med.dose}｜{(med.slots || []).map((s) => `${slotOf(s).label} ${data.settings.slots[s]}`).join('、')}</div>
          {lookShort(med.look) && <div className="text-xl text-gray-800 font-bold mt-1">外觀：{lookShort(med.look)}</div>}
        </div>
        <button onClick={onClose} className="p-2 rounded-xl bg-gray-100 shrink-0" aria-label="關閉"><XIcon className="w-7 h-7" /></button>
      </div>
      {medImg(med) && <BigMedImg med={med} />}
      {(!elder || med.infoOk) && med.indication && <div className="mt-4 bg-teal-50 rounded-2xl p-4 text-xl font-bold text-teal-900">用途：{med.indication}</div>}
      <h3 className="text-2xl font-black text-gray-800 mt-5 mb-3">注意事項</h3>
      <div className="space-y-3">
        {(!elder || med.infoOk) && (med.cautions || []).map((c) => <div key={c} className="flex items-start gap-3 bg-amber-50 rounded-2xl p-4 text-xl font-bold text-amber-900"><WarningIcon className="w-8 h-8 shrink-0" /><div>{c}</div></div>)}
        {med.meal && med.meal !== '不限' && <div className="flex items-center gap-3 bg-gray-50 rounded-2xl p-4 text-xl font-bold text-gray-800"><ClockIcon className="w-8 h-8 text-gray-500" />{med.meal}服用</div>}
        {med.withWater && <div className="flex items-center gap-3 bg-blue-50 rounded-2xl p-4 text-xl font-bold text-blue-800"><WaterIcon className="w-8 h-8" />請配一杯溫開水吃</div>}
        {(med.avoid || []).length > 0 && !(elder && med.infoOk === false) && (
          <div className="flex items-start gap-3 bg-red-50 rounded-2xl p-4 text-xl font-bold text-red-800"><WarningIcon className="w-8 h-8 shrink-0" /><div>不可以跟這些一起吃：<br />{med.avoid.join('、')}</div></div>
        )}
        {med.notes && <div className="bg-amber-50 rounded-2xl p-4 text-xl text-amber-900 font-bold">{med.notes}</div>}
      </div>
      <div className="grid grid-cols-2 gap-3 mt-6">
        <button onClick={() => speak(medSpeech(med))} className="bg-blue-600 text-white text-xl font-black py-4 rounded-2xl flex items-center justify-center gap-2"><VolumeIcon className="w-7 h-7" />念給我聽</button>
        {med.insertUrl && !elder
          ? <a href={med.insertUrl} target="_blank" rel="noopener noreferrer" className="bg-emerald-600 text-white text-xl font-black py-4 rounded-2xl text-center">看仿單</a>
          : <button onClick={onClose} className="bg-gray-100 text-gray-700 text-xl font-black py-4 rounded-2xl">關閉</button>}
      </div>
      {onAsk && (
        <button onClick={onAsk} className="mt-3 w-full bg-indigo-50 text-indigo-700 text-xl font-black py-4 rounded-2xl flex items-center justify-center gap-2">
          <SearchIcon className="w-7 h-7" />查這個藥的用藥問題
        </button>
      )}
    </div>
  </div>
);

// =========================================================================
//                                高齡版
// =========================================================================
const ElderApp = ({ data, update, dataRef, onOpenFamily, serverMode, self = false }) => {
  // 從通知點進來就不用再按「開始使用」，直接顯示那一杯
  // 從切換家人過來的（剛剛已經點過螢幕）不用再看一次「開始使用」
  const [started, setStarted] = useState(() => { if (OPEN_DOSE) return true; try { if (sessionStorage.getItem('medcare-switched')) { sessionStorage.removeItem('medcare-switched'); return true; } } catch (e) {} return false; });
  const [tab, setTab] = useState('today');
  const [alarm, setAlarm] = useState(() => (OPEN_DOSE ? { kind: 'dose', slot: OPEN_DOSE, count: 1, fromNotice: true } : null));
  const [detail, setDetail] = useState(null);
  const [earlyAsk, setEarlyAsk] = useState(null);   // 提早 60 分鐘以上按「我吃了」→ 先確認
  const [now, setNow] = useState(new Date());
  const [toast, setToast] = useState('');
  const alarmRef = useRef(null);
  const alertState = useRef({ date: '', slots: {} });
  const shownCalls = useRef(new Set());
  alarmRef.current = alarm;
  const serverRef = useRef(serverMode);
  serverRef.current = serverMode;
  const push = usePush('elder', serverMode);

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  const [soundTipOk, setSoundTipOk] = useState(() => lsGet('sound-tip-ok') === '1');
  // ---- 靜音：只存在這支手機（長輩在外面不方便出聲時用），隨時可以切回來 ----
  const [muted, setMuted] = useState(() => lsGet('elder-mute') === '1');
  SOUND.muted = muted;
  useEffect(() => () => { SOUND.muted = false; }, []);   // 離開長輩版（切到家屬版）就恢復
  const toggleMute = () => {
    const next = !muted;
    SOUND.muted = next;
    setMuted(next);
    lsSet('elder-mute', next ? '1' : '0');
    if (next) { stopSpeech(); showToast('已經改成靜音：提醒只顯示文字，不會念出來'); }
    else { if (!alarmRef.current) triggerAudio('聲音已經打開，提醒會念給您聽。', 1); showToast('聲音已經打開'); }
  };

  // ---- 記錄服藥 ----
  // key 是某一杯（例如 'morning.pre'）；只給時段（家屬附時段的提醒）時，換成這個時段現在該吃的那一杯
  // 漏服之後再按 → 記成「晚吃」並記下時間；比吃藥時間早 60 分鐘以上按 → 記成「提早吃」
  const markTaken = useCallback((key0, source = 'app') => {
    const k = dateKey();
    const key = resolveDoseKey(dataRef.current, key0) || key0;
    const dose = allDoses(dataRef.current, k).find((x) => x.key === key);
    const diff = dose ? nowMin(new Date()) - toMin(dose.time) : 0;   // 正數＝晚了幾分，負數＝提早幾分
    update((d) => {
      const prev = d.logs?.[k]?.[key];
      if (prev?.status === 'taken') return d;
      const timing = prev?.status === 'missed' ? 'late' : diff < -60 ? 'early' : '';
      const t = timing ? { timing, offMin: Math.abs(diff) } : {};
      return {
        ...d,
        // 保留漏服時的欄位（例如 LINE 已通知），伺服器據此補發「已晚吃」
        logs: { ...d.logs, [k]: { ...(d.logs[k] || {}), [key]: { ...(prev || {}), status: 'taken', at: new Date().toISOString(), source, ...t } } },
        meds: consumeStock(d.meds, key, k),     // 有記數量的藥自動扣掉這次吃的量
        events: addEvent(d.events, { type: 'taken', slot: key, source, ...t }),
      };
    });
    hwRef.current?.(`TAKEN,${hwSlot(keySlot(key))}`);
    closeDoseNotices(key);
    try { navigator.serviceWorker?.controller?.postMessage({ type: 'taken', tag: `dose-${NS}-${k}-${key}` }); } catch (e) {}
    setAlarm((a) => (a && (a.slot === key || a.slot === key0) ? null : a));
    triggerAudio('好的，已經幫您記錄了。', 1);
  }, [update]); // eslint-disable-line

  const snooze = (slotKey) => {
    const st = alertState.current.slots[slotKey];
    const until = Date.now() + Number(dataRef.current.settings.snoozeMin) * 60000;
    if (st) st.snoozeUntil = until;
    // 記到共用資料，伺服器在這段時間內也不會推播
    update((d) => ({ ...d, snooze: { ...(d.snooze || {}), [slotKey]: { date: dateKey(), until } } }));
    hwRef.current?.('STOP');
    setAlarm(null);
    showToast(`${dataRef.current.settings.snoozeMin} 分鐘後再提醒您`);
  };

  const ackCall = (a, took) => {
    update((d) => ({
      ...d,
      calls: d.calls.map((c) => (c.id === a.callId ? { ...c, ack: true, ackAt: new Date().toISOString(), took } : c)),
      events: addEvent(d.events, { type: 'call_ack', message: a.message }),
    }));
    hwRef.current?.('STOP');
    setAlarm(null);
    if (took && a.slot) markTaken(a.slot, 'app');
  };

  // ---- 硬體 ----
  const hwRef = useRef(null);
  const earlyBtnRef = useRef(null);   // 藥盒按鈕提早吃：第一次按先提醒，10 秒內再按一次才記錄
  const hwResync = useRef(null);
  const onHwMessage = useCallback((line) => {
    const [cmd] = line.split(',');
    const a = alarmRef.current;
    if (cmd === 'BTN' || cmd === 'BOX_OPEN') {
      // 實體按鈕／打開藥盒：記錄目前該吃的時段
      if (a?.kind === 'call') { ackCall(a, !!a.slot); return; }
      const dd = dataRef.current;
      const src = cmd === 'BTN' ? 'arduino' : 'pillbox';
      const list = [...allDoses(dd)].sort((x, y) => toMin(x.time) - toMin(y.time));
      const due = a?.slot || list.find((x) => doseStatus(dd, x) === 'due')?.key;
      if (due) { markTaken(due, src); return; }
      if (cmd !== 'BTN') { showToast('現在沒有需要吃的藥'); return; }
      // 漏服之後才按：記成晚吃（最近的一杯）
      const missed = list.filter((x) => doseStatus(dd, x) === 'missed').pop();
      if (missed) { markTaken(missed.key, src); return; }
      // 還沒到時間：10 秒內再按一次才記成提早吃，避免不小心碰到
      const up = list.find((x) => doseStatus(dd, x) === 'upcoming');
      if (!up) { showToast('今天的藥都處理好了'); return; }
      const pend = earlyBtnRef.current;
      if (pend && pend.key === up.key && Date.now() - pend.at < 10000) { earlyBtnRef.current = null; markTaken(up.key, src); return; }
      earlyBtnRef.current = { key: up.key, at: Date.now() };
      const ahead = toMin(up.time) - nowMin(new Date());
      triggerAudio(`還沒到吃藥時間，離${doseLabel(up)}還有${minText(ahead)}。如果要提早吃，請在 10 秒內再按一次。`, 1);
      showToast('還沒到吃藥時間：10 秒內再按一次，記成提早吃');
    }
    if (cmd === 'READY') { hwResync.current?.(); return; }
    if (cmd === 'BTN_LONG') {
      // 長按藥盒按鈕：家屬補好藥盒了
      if (!dataRef.current.settings.pillbox?.enabled) { showToast('藥盒補充提醒沒有開啟（家屬版 設定）'); return; }
      update((d) => ({
        ...d,
        settings: { ...d.settings, pillbox: { ...d.settings.pillbox, lastRefill: dateKey() } },
        events: addEvent(d.events, { type: 'refill_done', message: '藥盒已補充（藥盒按鈕）' }),
      }));
      triggerAudio('好的，已經記錄藥盒補好了。', 1);
      showToast('已記錄：藥盒補好了');
    }
  }, [markTaken]); // eslint-disable-line
  // 藥盒接在電腦上（Processing 開在 localhost），所以只有「接藥盒的那台電腦」上的長輩版會去連；長輩的手機不會
  const hwHere = isHardwareHost();
  const hw = useHardware(started && HW_LEGACY && data.settings.hwEnabled && hwHere, data.settings.hwUrl, onHwMessage);
  hwRef.current = hw.send;

  // ---- 補藥：藥盒補藥燈同步；單機模式由這裡通知家屬（伺服器模式由伺服器通知）----
  const refillList = computeRefill(data, dateKey(now));
  const needRefill = refillList.length > 0;
  useEffect(() => {
    if (hw.status === 'connected') hw.send(`REFILL,${needRefill ? 1 : 0}`);
  }, [needRefill, hw.status]); // eslint-disable-line
  // 藥盒蜂鳴器開關：連上時、家屬改設定時、Arduino 重開（READY）時都送一次
  const boxSound = data.settings.boxSound !== false;
  useEffect(() => {
    if (hw.status === 'connected') hw.send(`SOUND,${boxSound ? 1 : 0}`);
  }, [boxSound, hw.status]); // eslint-disable-line
  hwResync.current = () => { hw.send(`SOUND,${boxSound ? 1 : 0}`); hw.send(`REFILL,${needRefill ? 1 : 0}`); };
  useEffect(() => {
    if (!started || serverMode) return;
    const due = dueRefillNotices(data, now);
    if (!due.length) return;
    const today = dateKey(now);
    update((d) => ({
      ...d,
      refillNotified: { ...(d.refillNotified || {}), ...Object.fromEntries(due.map((r) => [r.key, today])) },
      events: due.reduce((ev, r) => addEvent(ev, { type: 'refill', message: r.text, key: r.key }), d.events),
    }));
  }, [started, serverMode, refillList.map((r) => r.key).join('|'), dateKey(now), now.getHours()]); // eslint-disable-line

  // ---- 心跳：讓家屬端知道長輩端在線 ----
  useEffect(() => {
    if (!started) return undefined;
    const beat = () => {
      if (serverRef.current) { api('/api/heartbeat', { method: 'POST', body: JSON.stringify({ hw: hw.status }) }).catch(() => {}); return; }
      try { channel?.postMessage({ type: 'heartbeat', at: Date.now(), hw: hw.status }); } catch (e) {}
    };
    beat();
    const t = setInterval(beat, 15000);
    const onPing = (e) => { if (e.data?.type === 'ping') beat(); };
    channel?.addEventListener('message', onPing);
    return () => { clearInterval(t); channel?.removeEventListener('message', onPing); };
  }, [started, hw.status, serverMode]);

  // ---- 定時偵測：時間到提醒、未服用重複提醒、超時判定漏服 ----
  const tick = useCallback(() => {
    const d = dataRef.current;
    const t = new Date();
    const k = dateKey(t);
    const nm = nowMin(t);
    setNow(t);
    if (alertState.current.date !== k) alertState.current = { date: k, slots: {} };
    const missedNow = [];
    for (const x of allDoses(d, k)) {
      const rec = doseRec(d.logs, k, x);
      if (rec && (rec.status === 'taken' || rec.status === 'missed')) continue;
      const due = toMin(x.time);
      if (nm < due) continue;
      const dueAt = new Date(t); dueAt.setHours(Math.floor(due / 60), due % 60, 0, 0);
      if (d.installedAt && dueAt.getTime() < new Date(d.installedAt).getTime() - 60000) continue;
      const st = alertState.current.slots[x.key] || (alertState.current.slots[x.key] = { round: 0, count: 0, snoozeUntil: 0, snoozeDone: 0, lateSent: false });

      if (nm >= due + Number(d.settings.graceMin)) {
        if (serverRef.current) continue;   // 伺服器模式由伺服器判定漏服並通知
        // 漏服：記錄並通知家屬
        update((dd) => ({
          ...dd,
          logs: { ...dd.logs, [k]: { ...(dd.logs[k] || {}), [x.key]: { status: 'missed', at: t.toISOString() } } },
          events: addEvent(dd.events, { type: 'missed', slot: x.key }),
        }));
        hwRef.current?.(`MISSED,${hwSlot(x.slot)}`);
        setAlarm((a) => (a && a.slot === x.key && a.kind !== 'call' ? null : a));
        missedNow.push(doseSpeak(x));
        continue;
      }
      // 和伺服器同一套規則：從吃藥時間起，每隔「再提醒分鐘數」一輪（從上一輪開始算）
      const repeatMs = Math.max(2, Number(d.settings.repeatMin) || 5) * 60000;
      const elapsed = t.getTime() - dueAt.getTime();
      const round = Math.floor(elapsed / repeatMs) + 1;
      // 家屬「還沒吃」（單機模式由這裡記；伺服器模式由伺服器通知）
      if (elapsed >= repeatMs && !st.lateSent && !serverRef.current) {
        st.lateSent = true;
        update((dd) => ({ ...dd, events: addEvent(dd.events, { type: 'late', slot: x.key }) }));
      }
      if (alarmRef.current) { st.round = Math.max(st.round || 0, round); continue; }
      const sn = d.snooze?.[x.key];
      const snoozeUntil = Math.max(st.snoozeUntil || 0, sn && sn.date === k ? sn.until : 0);
      if (t.getTime() < snoozeUntil) { st.round = round; continue; }
      const snoozeEnded = snoozeUntil && st.snoozeDone !== snoozeUntil;
      if (round > (st.round || 0) || snoozeEnded) {
        if (snoozeEnded) st.snoozeDone = snoozeUntil;
        st.round = round;
        st.count = round;
        const late = round > 1;
        setAlarm({ kind: late ? 'late' : 'dose', slot: x.key, count: round });
        if (!serverRef.current) pushNotification('吃藥時間到了', `${doseSpeak(x)}的藥：${x.meds.map((m) => m.name).join('、')}`);
        // 藥盒燈：飯前快閃、隨餐慢閃、飯後恆亮（第三個欄位是時機）
        hwRef.current?.(`${late ? 'LATE' : 'REMIND'},${hwSlot(x.slot)},${x.phase || ''}`);
        break;
      }
    }
    if (missedNow.length) triggerAudio(`${missedNow.join('、')}的藥已經超過時間，還沒有吃，已經通知家人。`, 3);
  }, [update, dataRef]);

  useEffect(() => {
    if (!started) return undefined;
    tick();
    const t = setInterval(tick, 10000);
    return () => clearInterval(t);
  }, [started, tick]);

  // ---- 家屬手動提醒 ----
  useEffect(() => {
    if (!started) return;
    const pending = (data.calls || []).find((c) => !c.ack && !shownCalls.current.has(c.id));
    if (pending) {
      shownCalls.current.add(pending.id);
      setAlarm({ kind: 'call', callId: pending.id, message: pending.message, slot: pending.slot || null, from: pending.from });
      if (!serverRef.current) pushNotification('家人提醒', pending.message);
      hwRef.current?.('CALL');
    }
    // 在通知欄或 LINE 已經確認的提醒 → 關掉畫面
    setAlarm((a) => (a?.kind === 'call' && (data.calls || []).find((c) => c.id === a.callId)?.ack ? null : a));
  }, [data.calls, started]);

  // ---- 從其他地方記錄的結果（通知欄「我吃了」、LINE、伺服器判定漏服）----
  const prevLogs = useRef(null);
  useEffect(() => {
    const k = dateKey();
    const today = data.logs?.[k] || {};
    const prev = prevLogs.current;
    prevLogs.current = { date: k, logs: today };
    if (!started || !prev || prev.date !== k) return;
    const missed = [];
    allDoses(data, k).forEach((x) => {
      const before = doseRec(prev.logs ? { [k]: prev.logs } : {}, k, x)?.status;
      const r = doseRec(data.logs, k, x);
      const after = r?.status;
      if (before === after) return;
      if (after === 'taken') {
        closeDoseNotices(x.key);
        setAlarm((a) => (a && a.slot === x.key && a.kind !== 'call' ? null : a));
        if (!['app', 'arduino', 'pillbox'].includes(r.source)) hwRef.current?.(`TAKEN,${hwSlot(x.slot)}`);
      }
      if (after === 'missed' && serverRef.current) {
        setAlarm((a) => (a && a.slot === x.key && a.kind !== 'call' ? null : a));
        hwRef.current?.(`MISSED,${hwSlot(x.slot)}`);
        missed.push(doseSpeak(x));
      }
    });
    if (missed.length) triggerAudio(`${missed.join('、')}的藥已經超過時間，還沒有吃，已經通知家人。`, 3);
  }, [data.logs, started]);

  // ---- 手機通知被點：App 已經開著（在背景）時，sw.js 用訊息叫這裡打開那一杯 ----
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMsg = (e) => {
      const m = e.data || {};
      if (m.type !== 'open-alarm' || !m.slot) return;
      setStarted(true);
      setTab('today');
      setAlarm({ kind: m.kind === 'late' ? 'late' : 'dose', slot: m.slot, count: m.round || 1, fromNotice: true });
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, []);
  // 點開時那一杯已經記錄過（例如家人或 LINE 已經按了）→ 不顯示提醒，告訴長輩已經記好了
  useEffect(() => {
    if (!alarm || alarm.kind === 'call' || !alarm.slot) return;
    const key = resolveDoseKey(data, alarm.slot) || alarm.slot;
    const x = findDose(data, key);
    const r = x ? doseRec(data.logs, dateKey(), x) : null;
    if (r && (r.status === 'taken' || r.status === 'missed')) {
      setAlarm(null);
      if (alarm.fromNotice) showToast(r.status === 'taken' ? `這次的藥已經在 ${fmtTime(r.at)} 記錄吃過了` : '這次的藥已經超過時間，已通知家人');
    }
  }, [alarm, data.logs]); // eslint-disable-line

  // ---- 開始畫面（瀏覽器需使用者點一下才能發出聲音） ----
  const start = () => {
    triggerAudio('您好，用藥提醒已經開啟。', 1);
    if (serverMode) { if (push.status === 'off') push.enable(); }
    else { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) {} }
    setStarted(true);
  };

  if (!started) {
    return (
      <div className="min-h-screen bg-blue-600 text-white flex flex-col items-center justify-center p-8 text-center">
        <PillIcon className="w-24 h-24 mb-6" />
        <h1 className="text-5xl font-black mb-3">用藥小幫手</h1>
        <p className="text-2xl opacity-90 mb-10">{data.settings.elderName}，點一下下面的按鈕開始</p>
        {muted && <div className="mb-8 bg-white text-red-600 rounded-2xl px-5 py-3 text-2xl font-black flex items-center gap-2"><MuteIcon className="w-9 h-9 shrink-0" />目前是靜音，開始後可在最上面打開聲音</div>}
        <button onClick={start} className="bg-white text-blue-700 text-4xl font-black px-12 py-8 rounded-[2rem] shadow-2xl active:scale-95 transition-all">開始使用</button>
        <button onClick={onOpenFamily} className="mt-10 text-white/80 underline text-lg">{self ? '管理我的藥' : '家屬登入'}</button>
      </div>
    );
  }

  const today = dateKey(now);
  const todayDoses = allDoses(data, today);
  // 提早吃：只開放「下一杯」還沒到時間的藥；早 60 分鐘以上要先確認
  const nextUpKey = [...todayDoses].sort((a, b) => toMin(a.time) - toMin(b.time)).find((x) => doseStatus(data, x, today, now) === 'upcoming')?.key;
  const tryTake = (x) => {
    const ahead = toMin(x.time) - nowMin(now);
    if (doseStatus(data, x, today, now) === 'upcoming' && ahead > 60) setEarlyAsk({ dose: x, ahead });
    else markTaken(x.key);
  };
  const next = [...todayDoses].sort((a, b) => toMin(a.time) - toMin(b.time)).find((x) => ['due', 'upcoming'].includes(doseStatus(data, x, today, now)));
  const nextSt = next ? doseStatus(data, next, today, now) : '';
  const dateText = `${now.getMonth() + 1} 月 ${now.getDate()} 日　星期${WEEKDAY[now.getDay()]}`;

  return (
    <div className="min-h-screen bg-gray-50 pb-32">
      <Toast msg={toast} low />
      {alarm && <AlarmOverlay alarm={alarm} data={data} onTaken={(k) => markTaken(k)} onSnooze={snooze} onAck={ackCall} muted={muted} onToggleMute={toggleMute} />}
      {earlyAsk && (() => {
        const x = earlyAsk.dose;
        const strong = x.phase === 'pre' || x.slot === 'bedtime';
        return (
          <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className={`w-full max-w-md rounded-[2rem] p-6 shadow-2xl ${strong ? 'bg-red-50 border-4 border-red-500' : 'bg-white'}`}>
              <div className={`text-3xl font-black ${strong ? 'text-red-700' : 'text-gray-900'}`}>現在還沒到吃藥時間</div>
              <div className="text-2xl font-bold text-gray-800 mt-3">離{doseLabel(x)}吃藥時間（{x.time}）還有 {minText(earlyAsk.ahead)}，確定要現在吃嗎？</div>
              {strong && <div className="text-xl font-bold text-red-700 mt-3">{x.slot === 'bedtime' ? '這是睡前的藥，吃了會想睡，請準備好再吃。' : '這是飯前的藥，要空腹吃，吃完再等一下才吃飯。'}</div>}
              <div className="grid gap-3 mt-6">
                <button onClick={() => setEarlyAsk(null)} className="w-full bg-blue-600 text-white text-2xl font-black py-4 rounded-2xl active:scale-95 transition-all">先不要，等時間到</button>
                <button onClick={() => { setEarlyAsk(null); markTaken(x.key); }} className={`w-full text-2xl font-black py-4 rounded-2xl active:scale-95 transition-all ${strong ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-700'}`}>我確定現在吃</button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* 聲音狀態：一直固定在畫面最上面，一眼就看得出現在有沒有靜音 */}
      <button onClick={toggleMute} aria-pressed={muted} aria-label={muted ? '目前靜音，點一下打開聲音' : '目前有聲音，點一下改成靜音'}
        className={`sticky top-0 z-40 w-full flex items-center justify-center gap-3 px-4 font-black active:scale-[0.99] transition-all ${muted ? 'bg-red-600 text-white py-4 text-2xl shadow-lg' : 'bg-white text-gray-700 py-2.5 text-xl border-b border-gray-200'}`}>
        {muted ? (
          <>
            <MuteIcon className="w-9 h-9 shrink-0" />
            <span className="text-left leading-tight">靜音中・只顯示文字<span className="block text-lg font-bold opacity-90">點這裡打開聲音</span></span>
          </>
        ) : (
          <>
            <VolumeIcon className="w-7 h-7 shrink-0 text-blue-600" />
            <span>聲音開著<span className="text-gray-400 font-bold">｜點這裡改靜音</span></span>
          </>
        )}
      </button>
      {detail && <MedDetail med={detail} data={data} onClose={() => setDetail(null)} elder />}

      <header className="bg-white px-6 pt-8 pb-6 rounded-b-[2rem] shadow-sm">
        <div className="flex justify-between items-start max-w-xl mx-auto">
          <div>
            <div className="text-2xl font-bold text-gray-500">{dateText}</div>
            <div className="text-6xl font-black text-gray-900 tracking-tight mt-1">{pad(now.getHours())}:{pad(now.getMinutes())}</div>
            <div className="text-2xl font-bold text-gray-700 mt-1">{data.settings.elderName}，{greeting(now)}</div>
          </div>
          <div className="flex flex-col items-end gap-2">
            {self
              ? <button onClick={onOpenFamily} className="px-4 py-3 bg-blue-50 rounded-2xl text-blue-700 font-black text-lg flex items-center gap-2" aria-label="管理我的藥"><SettingsIcon className="w-6 h-6" />管理</button>
              : <button onClick={onOpenFamily} className="p-3 bg-gray-100 rounded-2xl text-gray-500" aria-label="家屬設定"><LockIcon className="w-7 h-7" /></button>}
            {HW_LEGACY && data.settings.hwEnabled && hwHere && <span className="flex items-center gap-1.5 text-sm font-bold text-gray-500"><span className={`w-3 h-3 rounded-full ${HW_COLOR[hw.status]}`} />藥盒{HW_LABEL[hw.status]}</span>}
            {HW_LEGACY && data.settings.hwEnabled && hwHere && !boxSound && <span className="text-sm font-black text-red-600">藥盒蜂鳴器關</span>}
          </div>
        </div>
        {serverMode && getProfiles().length > 1 && (
          <div className="max-w-xl mx-auto flex flex-wrap items-center gap-2 mt-4" aria-label="切換家人">
            {getProfiles().map((x) => {
              const here = x.key === ACCESS_KEY;
              const nm = x.key === ACCESS_KEY ? (x.label || data.settings.elderName) : (x.label || '家人');
              return here
                ? <span key={x.key} className="px-4 py-2 rounded-full text-white text-lg font-black" style={{ backgroundColor: profileColor(x.key) }}>{nm}</span>
                : <button key={x.key} onClick={() => switchProfile(x, { manage: x.role !== 'self' })} className="px-4 py-2 rounded-full bg-gray-100 text-gray-800 text-lg font-bold border-2" style={{ borderColor: profileColor(x.key) }}>{nm} ›</button>;
            })}
          </div>
        )}
      </header>

      <main className="max-w-xl mx-auto px-4 mt-5 space-y-4">
        {tab === 'today' && (
          <>
            {serverMode && <PushCard push={push} big role="elder" />}
            {serverMode && push.status === 'on' && !soundTipOk && <SoundTipCard onDone={() => { lsSet('sound-tip-ok', '1'); setSoundTipOk(true); }} />}
            {refillList.some((r) => r.type !== 'pickup') && (
              <div className="rounded-[1.5rem] bg-yellow-100 border-2 border-yellow-300 p-5">
                <div className="text-2xl font-black text-yellow-900 flex items-center gap-2"><PillIcon className="w-8 h-8" />藥快吃完了</div>
                {refillList.filter((r) => r.type !== 'pickup').map((r) => <div key={r.key} className="text-xl text-yellow-900 mt-1">{r.text}</div>)}
                <div className="text-lg text-yellow-800 mt-2">已經提醒家人幫忙補藥。</div>
              </div>
            )}
            {next ? (
              <div className={`rounded-[2rem] p-6 text-white ${nextSt === 'due' ? 'bg-orange-500' : 'bg-blue-600'}`}>
                <div className="text-xl font-bold opacity-90">{nextSt === 'due' ? '現在該吃藥了' : '下一次吃藥'}</div>
                <div className="text-5xl font-black mt-1">{doseSpeak(next)} {next.time}</div>
                {refillCellsFor(data, next, today).length > 0 && <div className="mt-3 inline-block bg-white text-gray-900 rounded-xl px-3 py-1 text-3xl font-black">{refillOpenText(data, refillCellsFor(data, next, today))}</div>}
                {next.count > 1 && !refillCellsFor(data, next, today).length && <div className="mt-3 inline-block bg-white/20 rounded-xl px-3 py-1 text-xl font-black">藥盒{slotOf(next.slot).label}格・{cupWhere(next)}（{phaseOf(next.phase).label}）</div>}
                <div className="mt-2 space-y-1.5">
                  {next.meds.map((m) => (
                    <div key={m.id} className="flex items-center gap-3 bg-white/15 rounded-2xl p-1.5">
                      <MedThumb med={m} size="w-20 h-20" placeholder={false} />
                      <div className="min-w-0 flex-1 px-1">
                        <div className="text-xl font-black leading-snug">{m.name} <span className="text-lg font-bold opacity-90 whitespace-nowrap">{m.dose}</span></div>
                        {lookShort(m.look) && <div className="text-base font-bold opacity-90 leading-snug">{lookShort(m.look)}</div>}
                      </div>
                    </div>
                  ))}
                </div>
                {nextSt === 'due' && (
                  <button onClick={() => markTaken(next.key)} className="mt-4 w-full bg-white text-orange-600 text-3xl font-black py-5 rounded-2xl active:scale-95 transition-all">我吃了</button>
                )}
                {nextSt === 'upcoming' && next.key === nextUpKey && (
                  <button onClick={() => tryTake(next)} className="mt-4 w-full bg-white/20 text-white text-2xl font-black py-4 rounded-2xl active:scale-95 transition-all">提早吃了</button>
                )}
              </div>
            ) : (
              <div className="rounded-[2rem] p-6 bg-green-600 text-white flex items-center gap-4">
                <CheckCircleIcon className="w-14 h-14" />
                <div className="text-3xl font-black">今天的藥都處理好了</div>
              </div>
            )}

            {SLOTS.map((s) => {
              const doses = todayDoses.filter((x) => x.slot === s.key);
              if (!doses.length) return null;
              const st = slotStatus(data, s.key, today, now);
              const multi = doses.length > 1;
              return (
                <section key={s.key} className={`rounded-[2rem] border-2 p-3 ${s.card}`}>
                  <div className="flex justify-between items-center gap-2">
                    <div className={`text-3xl font-black ${s.text}`}>{s.label} <span className="text-2xl">{multi || doses[0].phase ? `${MEAL_NAME[s.key] || ''} ${data.settings.slots[s.key]}` : data.settings.slots[s.key]}</span></div>
                    {!multi && <StatusBadge status={st === 'taken' ? doseBadge(data, doses[0], today, now) : st} big />}
                  </div>
                  {multi && <div className={`text-lg font-bold mt-1 ${s.text}`}>這一格有 {doses.length} 個小藥杯，照時間一杯一杯吃</div>}
                  <div className="mt-2 space-y-2">
                    {doses.map((x, i) => {
                      const dst = doseStatus(data, x, today, now);
                      const rec = doseRec(data.logs, today, x);
                      // 提早按「我吃了」：只開放今天下一杯還沒到時間的藥（不限提早多久，早 60 分鐘以上會先確認）
                      const early = dst === 'upcoming' && x.key === nextUpKey;
                      const p = phaseOf(x.phase);
                      const cellNos = refillCellsFor(data, x, today);
                      const body = (
                        <div className="space-y-2">
                          {cellNos.length > 0 && <div className="text-2xl font-black text-gray-900 bg-white rounded-2xl px-4 py-2 border-2 border-gray-300">{refillOpenText(data, cellNos)}</div>}
                          {cellNos.length > 0 && data.refillPlan?.boxPhoto && (data.refillPlan.boxSpots || []).length > 0 && <div className="mt-2 max-w-xs"><BoxMap photo={data.refillPlan.boxPhoto} spots={data.refillPlan.boxSpots} lit={cellNos} small /></div>}
                          {x.meds.map((m) => (
                            <div key={m.id} role="button" tabIndex={0} onClick={() => setDetail(m)} onKeyDown={(e) => { if (e.key === 'Enter') setDetail(m); }} className="w-full text-left bg-white rounded-2xl p-3 shadow-sm active:scale-[0.98] transition-all cursor-pointer">
                              <div className="flex gap-3">
                                <MedThumb med={m} size="w-28 h-28" placeholder={false} />
                                <div className="min-w-0 flex-1">
                                  <div className="text-2xl font-black text-gray-900 leading-tight">{m.name} <span className="text-xl font-bold text-gray-500 whitespace-nowrap">{m.dose}</span></div>
                                  <UseLine med={m} elder className="text-lg font-bold text-teal-800 leading-snug mt-1" />
                                </div>
                              </div>
                              <MedTags med={m} big elder />{lookShort(m.look) && <div className="text-lg font-bold text-gray-800 leading-snug">外觀：{lookShort(m.look)}</div>}<MedInfo med={m} big elder noUse />
                              <div className="text-base text-blue-600 font-bold mt-1.5">點我看注意事項 ›</div>
                            </div>
                          ))}
                          {dst === 'taken' && <div className={`text-xl font-bold ${rec?.timing === 'late' ? 'text-orange-700' : 'text-green-700'}`}>已在 {fmtTime(rec.at)} 吃過了{takenNote(rec)}</div>}
                          {dst === 'missed' && <div className="text-xl font-bold text-red-700">這次的藥超過時間還沒按，已通知家人。如果已經吃了，請按下面的按鈕記下來。</div>}
                          {dst === 'missed' && (
                            <button onClick={() => markTaken(x.key)} className="w-full text-2xl font-black py-4 rounded-2xl active:scale-95 transition-all bg-orange-500 text-white">我吃了（晚吃）</button>
                          )}
                          {(dst === 'due' || early) && (
                            <button onClick={() => (early ? tryTake(x) : markTaken(x.key))} className={`w-full text-2xl font-black py-4 rounded-2xl active:scale-95 transition-all ${p ? p.solid : `${s.solid} text-white`}`}>{early ? '提早吃了' : '我吃了'}{p ? `（${p.label}）` : ''}</button>
                          )}
                        </div>
                      );
                      if (!p) return <div key={x.key}>{body}</div>;
                      return (
                        <div key={x.key} className={`rounded-2xl border-2 p-2 ${p.card}`}>
                          <div className="flex justify-between items-center gap-2 mb-1.5 px-1">
                            <div className={`text-2xl font-black ${p.text}`}>{p.label} <span className="text-xl">{x.time}</span></div>
                            {multi ? <StatusBadge status={doseBadge(data, x, today, now)} big /> : null}
                          </div>
                          {multi && !refillCellsFor(data, x, today).length && <div className={`text-lg font-bold mb-1.5 px-1 ${p.text}`}>{cupWhere(x)}（{p.color}）</div>}
                          {body}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </>
        )}
        {tab === 'find' && <FindMyMeds data={data} onOpen={setDetail} />}
        {tab === 'today' && serverMode && getProfiles().length > 1 && myProfile()?.role !== 'elder' && <div className="pt-2"><PeopleToday toast={showToast} /></div>}
      </main>

      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-gray-200 p-3">
        <div className="max-w-xl mx-auto grid grid-cols-2 gap-3">
          <button onClick={() => setTab('today')} className={`py-4 rounded-2xl text-2xl font-black flex items-center justify-center gap-2 ${tab === 'today' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}><PillIcon className="w-8 h-8" />今天吃藥</button>
          <button onClick={() => setTab('find')} className={`py-4 rounded-2xl text-2xl font-black flex items-center justify-center gap-2 ${tab === 'find' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}><SearchIcon className="w-8 h-8" />找我的藥</button>
        </div>
      </nav>
    </div>
  );
};

// =========================================================================
//                                家屬版
// =========================================================================
const emptyMed = () => ({ id: uid(), name: '', dose: '1 顆', slots: ['morning'], meal: '飯後', withWater: true, avoid: [], notes: '', licenseNo: '', insertUrl: '', ingredient: '', startDate: '', endDate: '' });

// =========================================================================
//                     拍處方箋／藥袋 → 匯入藥品（吃藥提醒）
// 兩種辨識方式：
//   AI 辨識（伺服器模式＋設定 GEMINI_API_KEY）：照片交給 Gemini 讀出藥名、用法、天數，準確度較高
//   本機辨識（不上傳照片）：Tesseract.js 文字辨識＋規則判讀 QD/BID/TID、飯前飯後等
// 不論哪一種，都要家屬逐項核對後才會匯入。
// =========================================================================
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const scriptCache = {};
const loadScript = (url, globalName) => {
  if (globalName && window[globalName]) return Promise.resolve();
  if (!scriptCache[url]) {
    scriptCache[url] = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = url;
      el.async = true;
      el.onload = resolve;
      el.onerror = () => { delete scriptCache[url]; reject(new Error('無法載入文字辨識程式（需要網路）')); };
      document.head.appendChild(el);
    });
  }
  return scriptCache[url];
};

// 縮小照片：彩色版給 AI、灰階高對比版給 OCR
// 讀照片：用 FileReader 轉成 data URL（有些預覽環境、內嵌網頁不允許 blob: 網址，會讀不到照片），
// 讀不到再改用 createImageBitmap；縮小後做一份彩色版（給 AI）和灰階高對比版（給文字辨識）
const readAsDataURL = (file) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(fr.result);
  fr.onerror = () => reject(new Error('讀不到這個檔案'));
  fr.readAsDataURL(file);
});
const loadImg = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('decode'));
  img.src = src;
});
const prepareRxImage = async (file, maxSide = 1800) => {
  if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name || '')) {
    throw new Error('這是 iPhone 的 HEIC 格式照片，瀏覽器讀不了。請改按「拍照」直接拍，或先把照片轉成 JPG／PNG（截圖也可以）');
  }
  let source = null;
  let preview = '';
  try {
    preview = await readAsDataURL(file);
    source = await loadImg(preview);
  } catch (e) {
    try { source = await createImageBitmap(file); } catch (e2) { source = null; }
  }
  if (!source) throw new Error(`讀取照片失敗：這個檔案（${file.type || '未知格式'}）無法開啟，請改用 JPG 或 PNG`);
  const sw = source.width;
  const sh = source.height;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const color = document.createElement('canvas');
  color.width = w; color.height = h;
  const cx = color.getContext('2d');
  cx.fillStyle = '#fff';               // 透明背景的 PNG 先鋪白底
  cx.fillRect(0, 0, w, h);
  cx.drawImage(source, 0, 0, w, h);
  // 灰階＋拉高對比（逐點計算，Safari 不支援 canvas filter）
  const gray = document.createElement('canvas');
  gray.width = w; gray.height = h;
  const gx = gray.getContext('2d');
  const px = cx.getImageData(0, 0, w, h);
  const d = px.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = Math.max(0, Math.min(255, (y - 128) * 1.6 + 128));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  gx.putImageData(px, 0, 0);
  const jpegUrl = color.toDataURL('image/jpeg', 0.85);
  return { url: preview || jpegUrl, color, gray, source, jpeg: jpegUrl.split(',')[1] };
};

// ---- 給文字辨識用的照片：裁切 → 放大 → 拉對比 → 扶正 → 清楚的黑白字 ----
// rect：0～1 的比例（框選的範圍），不給就整張
const ocrPrepare = (source, rect) => {
  const sw = source.width; const sh = source.height;
  const r = rect ? { x: rect.x * sw, y: rect.y * sh, w: Math.max(8, rect.w * sw), h: Math.max(8, rect.h * sh) } : { x: 0, y: 0, w: sw, h: sh };
  // 字要夠大才認得：框選的放大到寬約 2400，整張長邊約 3000；總像素最多 900 萬
  let k = (rect ? 3200 / r.w : 4000 / Math.max(r.w, r.h));
  k = Math.min(k, 4, Math.sqrt(9e6 / (r.w * r.h)));
  const w = Math.max(1, Math.round(r.w * k)); const h = Math.max(1, Math.round(r.h * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(source, r.x, r.y, r.w, r.h, 0, 0, w, h);
  let px = x.getImageData(0, 0, w, h);
  // 灰階
  let g = new Float32Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * px.data[i] + 0.587 * px.data[i + 1] + 0.114 * px.data[i + 2];
  // 扶正：試 -6°～6°，找文字行最整齊的角度（縮小來算比較快）
  const angle = (() => {
    const s = Math.min(1, 900 / w); const ww = Math.max(1, Math.round(w * s)); const hh = Math.max(1, Math.round(h * s));
    const pts = [];
    let sum = 0; for (let j = 0; j < g.length; j += 7) sum += g[j];
    const mean = sum / Math.ceil(g.length / 7);
    for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < ww; xx++) {
      const v = g[Math.floor(yy / s) * w + Math.floor(xx / s)];
      if (v < mean * 0.62) pts.push(xx - ww / 2, yy - hh / 2);
    }
    if (pts.length < 200) return 0;
    let best = 0; let bestScore = -1;
    for (let a = -6; a <= 6.001; a += 0.5) {
      const t = (a * Math.PI) / 180; const sn = Math.sin(t); const cs = Math.cos(t);
      const bins = new Float32Array(hh * 2 + 4);
      for (let i = 0; i < pts.length; i += 2) { const yv = -pts[i] * sn + pts[i + 1] * cs + hh; bins[Math.max(0, Math.min(bins.length - 1, yv | 0))] += 1; }
      let sc = 0; for (let i = 1; i < bins.length; i++) { const d = bins[i] - bins[i - 1]; sc += d * d; }
      if (sc > bestScore) { bestScore = sc; best = a; }
    }
    return best;
  })();
  if (Math.abs(angle) >= 0.5) {
    const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
    const x2 = c2.getContext('2d'); x2.fillStyle = '#fff'; x2.fillRect(0, 0, w, h);
    x2.translate(w / 2, h / 2); x2.rotate((-angle * Math.PI) / 180); x2.drawImage(c, -w / 2, -h / 2);
    px = x2.getImageData(0, 0, w, h);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * px.data[i] + 0.587 * px.data[i + 1] + 0.114 * px.data[i + 2];
  }
  // 局部拉對比＋二值化（Bradley 法：跟附近的平均亮度比，反光、陰影比較不怕）
  const W1 = w + 1; const ii = new Uint32Array(W1 * (h + 1));   // 最大 255×900 萬，Uint32 裝得下
  for (let yy = 0; yy < h; yy++) { let row = 0; for (let xx = 0; xx < w; xx++) { row += g[yy * w + xx]; ii[(yy + 1) * W1 + xx + 1] = ii[yy * W1 + xx + 1] + row; } }
  const half = Math.max(8, Math.round(Math.min(w, h) / 28));
  const out = x.createImageData(w, h); const o = out.data;
  const grayImg = x.createImageData(w, h); const gd = grayImg.data;
  for (let yy = 0; yy < h; yy++) {
    const y0 = Math.max(0, yy - half); const y1 = Math.min(h, yy + half + 1);
    for (let xx = 0; xx < w; xx++) {
      const x0 = Math.max(0, xx - half); const x1 = Math.min(w, xx + half + 1);
      const area = (x1 - x0) * (y1 - y0);
      const m = (ii[y1 * W1 + x1] - ii[y0 * W1 + x1] - ii[y1 * W1 + x0] + ii[y0 * W1 + x0]) / area;
      const v = g[yy * w + xx];
      const ink = v < m * 0.86 && v < 235;
      const p = (yy * w + xx) * 4;
      o[p] = o[p + 1] = o[p + 2] = ink ? 0 : 255; o[p + 3] = 255;
      const st = Math.max(0, Math.min(255, 255 - (m - v) * 3.2));   // 拉高局部對比的灰階版（給中文用）
      gd[p] = gd[p + 1] = gd[p + 2] = v < m ? st : 255; gd[p + 3] = 255;
    }
  }
  const bin = document.createElement('canvas'); bin.width = w; bin.height = h; bin.getContext('2d').putImageData(out, 0, 0);
  const gray = document.createElement('canvas'); gray.width = w; gray.height = h; gray.getContext('2d').putImageData(grayImg, 0, 0);
  return { bin, gray, angle, w, h };
};


const rxOcrWorkers = {};
const runRxOCR = async (canvas, onProgress, lang = 'chi_tra+eng', psm = '3') => {
  await loadScript(TESSERACT_URL, 'Tesseract');
  if (!rxOcrWorkers[lang]) {
    const holder = {};
    holder.p = window.Tesseract.createWorker(lang, 1, {
      logger: (m) => { if (m.status === 'recognizing text') holder.onProgress?.(m.progress); },
    });
    rxOcrWorkers[lang] = holder;
  }
  const holder = rxOcrWorkers[lang];
  holder.onProgress = onProgress;
  let worker;
  try {
    worker = await holder.p;
  } catch (e) {
    delete rxOcrWorkers[lang];
    // 預覽視窗、內嵌網頁常禁止建立背景程式（Worker），文字辨識就無法執行
    if (/worker|blob|SecurityError|cannot be accessed/i.test(`${e?.name} ${e?.message}`)) {
      throw Object.assign(new Error('這個視窗不允許執行文字辨識（常見於預覽視窗）。請把 index.html 下載後用 Chrome／Safari 開啟，或改用下方「直接輸入藥袋上的文字」'), { sandbox: true });
    }
    throw e;
  }
  try { await worker.setParameters({ tessedit_pageseg_mode: String(psm), preserve_interword_spaces: '1', user_defined_dpi: '300' }); } catch (e) {}
  const { data } = await worker.recognize(canvas);
  return data.text || '';
};
// 給雲端辨識的照片：框選的範圍或整張，長邊最多 2800（太小就放大到 1600），JPEG 控制在 1.9MB 以內
const ocrJpeg = (source, rect) => {
  const sw = source.width; const sh = source.height;
  const r = rect ? { x: rect.x * sw, y: rect.y * sh, w: Math.max(8, rect.w * sw), h: Math.max(8, rect.h * sh) } : { x: 0, y: 0, w: sw, h: sh };
  const long = Math.max(r.w, r.h);
  const k = Math.min(3, Math.max(1600 / long, Math.min(1, 2800 / long)));
  const c = document.createElement('canvas'); c.width = Math.round(r.w * k); c.height = Math.round(r.h * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(source, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  for (const q of [0.92, 0.85, 0.75, 0.65]) { const b64 = c.toDataURL('image/jpeg', q).split(',')[1]; if (b64.length * 0.75 < 1.9e6) return b64; }
  return c.toDataURL('image/jpeg', 0.55).split(',')[1];
};
// 本機辨識：先處理照片（放大、拉對比、扶正），英文和中文分開認（英文藥名、QD／PC 單獨用英文認準很多）
const ocrRxPhoto = async (prep, rect, onProgress) => {
  const p = ocrPrepare(prep.source || prep.color, rect);
  const psm = rect ? '6' : '3';
  const eng = await runRxOCR(p.gray, (x) => onProgress?.('英文', x * 0.5), 'eng', psm);
  let chi = '';
  try { chi = await runRxOCR(p.gray, (x) => onProgress?.('中文', 0.5 + x * 0.5), 'chi_tra', psm); } catch (e) { if (e.sandbox) throw e; }
  return { eng, chi, text: [eng.trim(), chi.trim()].filter(Boolean).join('\n') };
};
const inSandboxPreview = () => { try { return /claudeusercontent\.com$/i.test(window.location.hostname) || window.self !== window.top; } catch (e) { return true; } };

// ---- 用法代碼 → 早／中／晚 ----
const FREQ_INFO = {
  QD: { slots: ['morning'], label: '一天一次' },
  QAM: { slots: ['morning'], label: '每天早上' },
  QN: { slots: ['evening'], label: '每天晚上' },
  HS: { slots: ['bedtime'], label: '睡前', meal: '睡前' },
  BID: { slots: ['morning', 'evening'], label: '一天兩次' },
  TID: { slots: ['morning', 'noon', 'evening'], label: '一天三次' },
  QID: { slots: ['morning', 'noon', 'evening', 'bedtime'], label: '一天四次（早、中、晚、睡前）' },
  QOD: { slots: ['morning'], label: '隔天一次', warn: '隔天吃一次：App 目前會每天提醒，請改成正確的日子或另外留意' },
  QW: { slots: [], label: '每週一次', warn: '每週一次：App 目前無法每週提醒，請另外記錄' },
  PRN: { slots: [], label: '需要時使用', warn: '需要時才吃（PRN）：預設不設定定時提醒' },
};
const freqToSlots = (code) => FREQ_INFO[String(code || '').toUpperCase()] || null;

const toHalfWidth = (s) => String(s || '').replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/　/g, ' ');
const CN_NUM = { 半: '0.5', 一: '1', 二: '2', 兩: '2', 三: '3', 四: '4' };

const RX_SKIP = /(姓名|性別|生日|出生|身分證|身份證|病歷|科別|醫院|診所|藥局|電話|地址|日期|醫師|藥師|調劑|健保|處方箋|總量|合計|費用|部分負擔|診斷|領藥|慢性|連續|就醫序號|ICD|條碼|外觀|Appearance|用途|Indications|副作用|Side effects|警語|注意事項|Warnings|Telephone|FAX|E-mail|Counseling|分機|Prescription No|處方期限|Use Before|Dispensing)/i;
const RX_DRUG = /([A-Za-z][A-Za-z\-'.]{2,}.*?\d+(\.\d+)?\s*(mg|mcg|μg|ug|g|ml|iu|%)|[A-Za-z][A-Za-z\-'.]{2,}.*\b(tab|tabs|cap|caps|f\.?c\.?|s\.?c\.?|inj)\b|[一-鿿]{2,14}(錠|膠囊|膜衣錠|糖衣錠|口溶錠|持續性藥效錠|緩釋錠|顆粒|散|液|糖漿|軟膏|乳膏|貼片|滴劑))/i;

const detectFreq = (t) => {
  const s = ` ${t.toUpperCase()} `;
  if (/\bPRN\b|需要時|必要時|疼痛時|發燒時|不舒服時/.test(s)) return 'PRN';
  if (/\b(QID|Q6H)\b|一[天日]四次|每[天日]四次/.test(s)) return 'QID';
  if (/\b(TID|Q8H)\b|一[天日]三次|每[天日]三次|三餐/.test(s)) return 'TID';
  if (/\b(BID|Q12H)\b|一[天日][兩二]次|每[天日][兩二]次|早晚各/.test(s)) return 'BID';
  if (/\bQOD\b|隔[天日]/.test(s)) return 'QOD';
  if (/\bQW\b|每週|每周/.test(s)) return 'QW';
  if (/\bHS\b|睡前/.test(s)) return 'HS';
  if (/\b(QN|QPM)\b|每晚|晚上一次/.test(s)) return 'QN';
  if (/\bQAM\b|早上一次/.test(s)) return 'QAM';
  if (/\bQD\b|一[天日]一次|每[天日]一次/.test(s)) return 'QD';
  return '';
};
const detectMeal = (t) => {
  const s = ` ${t.toUpperCase()} `;
  if (/\bAC\b|飯前|餐前|空腹/.test(s)) return '飯前';
  if (/\bCC\b|\bWITH MEALS?\b|隨餐|飯中|餐中|與餐|與食物|配餐|吃飯時/.test(s)) return '隨餐';
  if (/\bPC\b|飯後|餐後/.test(s)) return '飯後';
  if (/\bHS\b|睡前/.test(s)) return '睡前';
  return '';
};
const detectDose = (t) => {
  // 文字辨識常把 1 讀成 l、I 或 |
  const s = t.replace(/總量.*$/, '').replace(/(每次|每回)\s*[lI|]\s*(?=[顆粒錠包片])/g, '$1 1 ');
  let m = s.match(/每次\s*(\d+(?:\.\d+)?|\d+\/\d+|[半一二兩三四])\s*(顆|粒|錠|包|片|ml|cc|c\.c\.|滴|匙|格)/i);
  if (!m) m = s.match(/(\d+(?:\.\d+)?|\d+\/\d+)\s*(#|tab|tabs|cap|caps|粒|顆|錠|包|片)(?![一-鿿]*天)/i);
  if (!m) return '';
  let n = CN_NUM[m[1]] || m[1];
  if (n === '1/2' || n === '0.5') n = '半';
  const unit = /#|tab|粒|錠/i.test(m[2]) ? '顆' : /cap/i.test(m[2]) ? '顆' : m[2];
  return n === '半' ? `半${unit}` : `${n} ${unit}`;
};
// 這一袋總共領多少（顆、包或 mL）：只認「總量」或「數量／共 + 單位」的寫法
const detectTotal = (t) => {
  const s = toHalfWidth(String(t || ''));
  let m = s.match(/總\s*量\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(顆|粒|錠|包|片|ml|cc|毫升|瓶|支|罐)?/i);
  if (!m) m = s.match(/(?:數\s*量|總數|共)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(顆|粒|錠|包|片|ml|cc|毫升)/i);
  if (!m || /瓶|支|罐/.test(m[2] || '')) return 0;
  const n = Number(m[1]);
  return n > 0 && n <= 5000 ? n : 0;
};
// 辨識完：補上總量；有總量沒天數就自己算可以吃幾天
const fillTotals = (drafts, text) => (drafts || []).map((d) => {
  const total = d.total || detectTotal(`${d.useEv || ''} ${d.daysEv || ''}`) || (drafts.length === 1 ? detectTotal(text) : 0);
  const per = parseDoseNum(d.dose) * (d.slots || []).length;
  const days = d.days || (total && d.dose && per ? Math.floor(total / per) : 0);
  return { ...d, total, days };
});
const detectDays = (t) => {
  const m = t.match(/(\d{1,3})\s*(天|日)份?/) || t.match(/[x×*]\s*(\d{1,3})\s*D\b/i) || t.match(/\b(\d{1,3})\s*D(AYS?)?\b/i);
  const n = m ? Number(m[1]) : 0;
  return n > 0 && n <= 120 ? n : 0;
};

// 藥袋格式（一個藥袋一種藥，有「藥名」「用法」欄位，例如醫院藥袋）
const RX_FORM = '(?:膜衣錠|糖衣錠|口溶錠|持續性藥效錠|緩釋錠|腸溶錠|錠|軟膠囊|膠囊|顆粒|散|液|糖漿|軟膏|乳膏|貼片|滴劑)';
// 欄位標題判斷：去掉空白與括號後再比對（文字辨識常把中文拆成「藥 名」、括號變成 [ ]）
const compactLine = (l) => l.replace(/[\s【】\[\]〔〕()（）:：|]/g, '');
const RX_NOT_NAME = /verify|please|pharmacy|核對|領藥後|點清/i;
const parseRxBag = (lines) => {
  const iName = lines.findIndex((l) => !RX_NOT_NAME.test(l) && (/^(藥名|藥品名稱|品名)/.test(compactLine(l)) || /^\W*Medication\b/i.test(l)));
  const iUse = lines.findIndex((l, i) => i > iName && /^(用法|Instruction)/i.test(compactLine(l)));
  if (iName < 0 || iUse < 0) return null;
  const nameLines = [];
  for (let i = iName; i < iUse; i++) {
    if (/外觀|Appearance/i.test(compactLine(lines[i]))) break;
    nameLines.push(lines[i]);
  }
  const useLines = [];
  for (let i = iUse; i < Math.min(lines.length, iUse + 5); i++) {
    if (i > iUse && /^(臨床)?用途|Indications|警語|Warnings|副作用|主副作用|Sideeffects|外觀|其他說明|備註/i.test(compactLine(lines[i]))) break;
    useLines.push(lines[i]);
  }
  const block = nameLines.join(' ')
    .replace(/[【\[]\s*[^】\]]{1,8}\s*[】\]]/g, ' ')           // 【藥 名】這類欄位標題
    .replace(/藥品名稱|藥品名|藥\s*名|品名|Medication|藥庫|[:：]/gi, ' ')
    .replace(/[{｛]\s*複方\s*[}｝]|[★☆＊]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  // 英文商品名＋含量（先去掉總量「28粒」「30 TAB」這類數字）；含量被雜訊打斷時只留商品名
  const blockEn = block.replace(/\d+\s*(粒|顆|錠|包|支|瓶)/g, ' ').replace(/\b\d+\s*(TAB|TABS|CAP|CAPS)\b/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ');
  const brand = (blockEn.match(/[A-Za-z][A-Za-z.'\-]+(?:\s+[A-Za-z][A-Za-z.'\-]*)*/) || [])[0] || '';
  const withStrength = (blockEn.match(/[A-Za-z][A-Za-z.'\-]*(?:\s+[A-Za-z][A-Za-z.'\-]*)*\s*[\d.]+(?:\s*[&/+]\s*[\d.]+)*\s*(?:mg|mcg|μg|g|ml|iu)/i) || [])[0] || '';
  const en = withStrength && withStrength.startsWith(brand) ? withStrength : brand;
  const zhAll = block.match(new RegExp(`[\\u4e00-\\u9fff]{2,12}${RX_FORM}`, 'g')) || [];
  const zh = zhAll.find((z) => !new RegExp(`^${RX_FORM}$`).test(z)) || '';
  let name = [en.trim(), zh].filter(Boolean).join(' ');
  if (!name) name = block.replace(/\([^)]*\)/g, '').slice(0, 40).trim();
  const use = useLines.join(' ').replace(/用\s*法\s*用?\s*量?|Instruction/gi, ' ');
  // 天數可能寫在別的欄位：【天數】30 天、給藥日數 28
  const all = lines.map(compactLine).join(' ');
  const daysField = (all.match(/(?:天數|日數|給藥天數)(\d{1,3})/) || [])[1];
  return [{ name, dose: detectDose(use), freq: detectFreq(use), meal: detectMeal(use), days: detectDays(use) || Number(daysField) || 0, notes: '', nameEv: block, useEv: use.replace(/\s+/g, ' ').trim(), daysEv: daysField ? `天數 ${daysField}` : '' }];
};

// 從辨識文字挑出「可能是藥名」的幾行，讓使用者辨識錯時可以點選替換
const rxNameCandidates = (rawText) => {
  const lines = normalizeRxLines(rawText);
  const out = [];
  lines.forEach((l) => {
    if (RX_NOT_NAME.test(l) || RX_SKIP.test(l)) return;
    const c = l.replace(/[【\[]\s*[^】\]]{1,8}\s*[】\]]/g, ' ').replace(/\s+/g, ' ').trim();
    if (/[A-Za-z]{3,}.*\d+(\.\d+)?\s*(mg|mcg|g|ml)/i.test(c) || new RegExp(`[\\u4e00-\\u9fff]{2,12}${RX_FORM}`).test(c)) out.push(c.slice(0, 40));
  });
  return [...new Set(out)].slice(0, 6);
};

// 文字辨識結果整理：全形轉半形、去掉中文字之間多餘的空白（「每 晚 使 用」→「每晚使用」）
const normalizeRxLines = (rawText) => toHalfWidth(rawText).split('\n')
  .map((l) => l.replace(/[|｜]/g, ' ').replace(/\s+/g, ' ')
    .replace(/([一-鿿【】，。、])\s+(?=[一-鿿【】，。、])/g, '$1').trim())
  .filter(Boolean);

// 本機規則判讀：從辨識文字找出每一種藥的名稱、劑量、用法
// 有欄位標題的單一藥品藥袋（例如「中文藥品：」「成份：」「外觀：」「用法用量：」「每次：」「健保碼：」）
// 文字辨識常把標題拆成兩行（「成」「份:…」「外」「觀:…」），或把「觀」認成「餐」，都要認得
const RX_COLOR = /(白|黃|紅|粉紅|橘|橙|綠|藍|紫|棕|褐|咖啡|灰|黑|米|透明|乳白)色/;
const parseRxLabeled = (lines) => {
  const all = lines.join('\n');
  const pick = (re) => { const m = all.match(re); return m ? m[1].trim() : ''; };
  const zh = pick(/(?:中文(?:藥品|品名|藥名)|藥品中文名)(?:名稱)?\s*[:：]?[^\S\n]*([^\n]+)/);
  const en = pick(/英文(?:藥品|品名|藥名)(?:名稱)?\s*[:：]?\s*([^\n]+)/);
  let ing = pick(/成\s*\n?\s*[份分]\s*[:：]\s*([^\n]+)/) || pick(/(?:^|\n)成\s*[份分]?\s*\n\s*([A-Za-z][^\n]+)/) || pick(/(?:主成分|學名)[^\S\n]*[:：][^\S\n]*([^\n]+)/);
  const strength = pick(/含量(?:單位)?\s*[:：]?\s*([\d.]+\s*(?:MG|MCG|G|ML|IU|%))/i);
  let usage = pick(/用法(?:用量)?[^\S\n]*[量用]?[^\S\n]*[:：]?[^\S\n]*([^\n]*[口服每天日睡前飯餐次][^\n]*)/);
  if (!usage) usage = lines.find((l) => /口服|外用|每[天日]|一[天日]|睡前|飯[前後]|餐[前後]/.test(l) && !/適應|治療/.test(l)) || '';
  usage = usage.replace(/^用法(用量)?\s*[量用]?\s*[:：]?\s*/, '');
  const per = pick(/每次\s*[:：]?\s*([^\n]+)/);
  let look = pick(/外\s*\n?\s*[觀覲餐觀]\s*[:：]\s*([^\n]+)/);
  if (!look) look = lines.find((l) => RX_COLOR.test(l) && /形|錠|膠囊|刻|標誌/.test(l) && !/中文|英文|適應|用法/.test(l)) || '';
  look = look.replace(/^外\s*[觀覲餐]?\s*[:：]?\s*/, '');
  const nhi = pick(/健\s*保\s*碼\s*[:：]?\s*([A-Z]{1,2}\d{8,9})/i);
  const ind = lines.filter((l) => /^適應|^治療|適應症/.test(l)).map((l) => l.replace(/^適應症?狀?\s*[:：]?\s*/, '')).join('').slice(0, 120);
  const notes = pick(/(?:注意事項|警語|副作用)\s*[:：]?\s*([^\n]+)/);
  const name = zh.replace(/^[:：]\s*/, '') || (en.length > 4 ? en : '') || ing;
  const hasLabels = !!(zh || en) || (/成\s*\n?\s*[份分]\s*[:：]/.test(all) && /用法/.test(all));
  if (!hasLabels || !name || !(usage || per || look || ing)) return null;
  const useText = `${usage} ${per}`.replace(/\(包\)\s*\/\s*CC/gi, '').replace(/粒\s*\/\s*CC/gi, '粒');   // 「每次：一粒(包)/CC」是單位樣板，不是隨餐
  return [{
    name, dose: detectDose(per ? `每次${per.replace(/\(包\)\s*\/\s*CC/gi, '').replace(/\s+/g, '')}` : useText) || detectDose(useText) || '', freq: detectFreq(useText), meal: detectMeal(useText),
    days: detectDays(lines.filter((l) => /天數|日數|天份|日份|給藥/.test(l)).join(' ')),
    notes: notes || (ind ? `用途：${ind}` : ''), look: look.slice(0, 80), ingredient: [ing, strength].filter(Boolean).join(' ').slice(0, 80),
    indication: ind, nhiCode: nhi,
    nameEv: [zh, en, ing].filter(Boolean).join(' '), useEv: useText.trim(), single: true,
  }];
};
// 欄位標題和內容被拆開、順序也亂掉的單一藥品藥袋（Google 辨識常見）：不看標題，直接看每一行「長得像什麼」
const RX_ZH_FORM = /[一-鿿]{2,20}(膜衣錠|糖衣錠|腸溶錠|口溶錠|持續性藥效錠|持續釋放錠|緩釋錠|軟膠囊|膠囊|錠|顆粒|散|液|糖漿|軟膏|乳膏|貼片|滴劑)/;
const parseRxContent = (lines) => {
  const body = lines.filter((l) => !/姓名|病歷|調劑日期|領藥號|醫院|診所|藥局|電話|地址/.test(l));
  const val = (l) => { const m = l.match(/^([^:：]{1,12})[:：]\s*(.*)$/); return (m && /[一-鿿]/.test(m[1]) ? m[2] : l).trim(); };
  // 警語、用法說明裡也會出現「膠囊」「錠」（例如「勿撥開膠囊」），不能當成藥名
  // 劑型字後面不能再接中文（「預防血液凝集」的「液」不是劑型）
  const zhs = body.filter((l) => new RegExp(`${RX_ZH_FORM.source}(?![一-鿿])`).test(val(l)) && !/預防|用法|適應|治療|注意|公司|製藥|藥廠|外觀|[形色]|勿|請|避免|吞服|撥開|不可|不要|飲酒|[★※●•]/.test(val(l)));
  const ens = body.filter((l) => /[A-Za-z]{3,}.*\d+(\.\d+)?\s*(mg|mcg|μg|ug|g|ml|iu|%)/i.test(val(l)) && !/[一-鿿]{3,}/.test(val(l)));
  if (zhs.length > 1 || ens.length > 1 || (!zhs.length && !ens.length)) return null;
  const usage = body.find((l) => /每[天日]|一[天日]|睡前|飯[前後]|餐[前後]|口服|需要時|\b(QD|BID|TID|QID|HS|PRN)\b/i.test(l) && !RX_ZH_FORM.test(val(l))) || '';
  if (!usage) return null;
  const zh = zhs[0] ? val(zhs[0]).replace(/[“”"「」『』][^“”"「」『』]{1,8}[“”"「」『』]\s*/g, '').replace(/^[“”"「」『』]+/, '').replace(/的(?=腸溶|膜衣|糖衣)/, '').replace(/[(（][^)）]*$/, '').replace(/\s+\d{3,}$/, '').trim() : '';
  const en = ens[0] ? val(ens[0]) : '';
  const ingLine = body.find((l) => /^[A-Z][A-Z\s\-]{3,40}$/.test(val(l)) && !/\b(TAB|CAP|MG)\b/.test(val(l)));
  const ing = ingLine ? val(ingLine) : '';
  const useText = val(usage).replace(/(\d)\.\s*(?=[顆粒錠包片])/g, '$1 ').replace(/\(包\)\s*\/\s*CC/gi, '');
  const look = (body.find((l) => RX_COLOR.test(l) && /形|錠|膠囊|刻|標/.test(l) && !/用法/.test(l)) || '').replace(/^外\s*[觀覲餐]?\s*[:：]?\s*/, '');
  const daysLine = body.find((l) => /\d{1,3}\s*[日天]/.test(l) && !/日期/.test(l)) || '';
  // 「適應症：」「警語：」標題單獨一行時，內容在下面一兩行
  const after = (re) => {
    const i = body.findIndex((l) => re.test(l));
    if (i < 0) return '';
    const same = val(body[i]); if (same && same !== body[i].trim()) return same;
    const out = [];
    for (let j = i + 1; j < Math.min(body.length, i + 3); j++) { if (/^[^:：]{1,10}[:：]\s*$/.test(body[j]) || /日期/.test(body[j])) break; out.push(body[j]); }
    return out.join('；');
  };
  const ind = after(/^適應症?/);
  const warn = after(/^(警語|注意事項)/);
  return [{
    name: zh || en, dose: detectDose(useText) || '', freq: detectFreq(useText), meal: detectMeal(useText), days: detectDays(daysLine),
    notes: [warn, ind ? `用途：${ind}` : ''].filter(Boolean).join('；').slice(0, 200), look: look.slice(0, 80), ingredient: ing ? ing.charAt(0) + ing.slice(1).toLowerCase() : '',
    indication: ind, nameEv: [en, zh].filter(Boolean).join(' '), useEv: useText, single: true,
  }];
};
// 表格被拆開的藥袋（先列出所有藥名，再列出所有用法）：照順序把藥名和用法配對
const parseRxColumns = (lines) => {
  const isName = (l) => RX_DRUG.test(l) && !RX_SKIP.test(l) && !detectFreq(l);
  const drugs = [];
  lines.forEach((l, i) => {
    if (!isName(l)) return;
    const prev = drugs[drugs.length - 1];
    // 英文名一行、中文名下一行 → 同一種藥
    if (prev && prev.end === i - 1 && /[A-Za-z]/.test(prev.lines[0]) && /[一-鿿]/.test(l) && prev.lines.length === 1) { prev.lines.push(l); prev.end = i; return; }
    drugs.push({ lines: [l], start: i, end: i });
  });
  const uses = lines.filter((l, i) => detectFreq(l) && !isName(l) && !drugs.some((d) => i >= d.start && i <= d.end));
  if (drugs.length < 2 || uses.length !== drugs.length) return null;
  if (drugs.some((d) => uses.some((u) => lines.indexOf(u) > d.end && lines.indexOf(u) < (drugs[drugs.indexOf(d) + 1]?.start ?? -1)))) return null;   // 用法本來就跟在藥名後面，不是拆開的表格
  return drugs.map((d, k) => {
    const zhLine = d.lines.find((l) => /[一-鿿]/.test(l)) || '';
    const enLine = d.lines.find((l) => /^[A-Za-z]/.test(l)) || '';
    const u = uses[k];
    return { name: (zhLine || enLine).replace(/^\(?\d{1,2}[).、\s]\s*/, ''), dose: detectDose(u), freq: detectFreq(u), meal: detectMeal(u), days: 0, notes: '', nameEv: d.lines.join(' '), useEv: u };
  });
};

const parseRxText = (rawText) => {
  const lines = normalizeRxLines(rawText);
  const labeled = parseRxLabeled(lines);
  if (labeled) return labeled;
  const cols = parseRxColumns(lines);
  if (cols) return cols;
  const content = parseRxContent(lines);
  if (content) return content;
  const bag = parseRxBag(lines);
  if (bag) return bag;
  const isDrug = (l) => RX_DRUG.test(l) && !RX_SKIP.test(l);
  const items = [];
  const globalDays = detectDays(lines.filter((l) => /給藥|日數|天數|天份|日份|共|總量/.test(l)).join(' '));
  lines.forEach((line, i) => {
    if (!isDrug(line)) return;
    const ctxLines = [line];
    for (let j = i + 1; j < Math.min(lines.length, i + 4) && !isDrug(lines[j]) && !RX_SKIP.test(lines[j]); j++) ctxLines.push(lines[j]);
    const ctx = ctxLines.join(' ');
    // 藥名：去掉開頭編號，切掉用法／劑量之後的文字
    let name = line.replace(/^\(?\d{1,2}[).、\s]\s*/, '').replace(/^(藥品名稱|藥名|品名|商品名)\s*[:：]?\s*/, '');
    const cut = name.search(/\s(QD|QID|TID|BID|HS|QN|QAM|QOD|PRN|AC|PC|Q\d{1,2}H|每次|每日|每天|一天|一日|飯前|飯後|口服|PO)\b|每次|每天|一天|一日|每日|飯[前後]/i);
    if (cut > 2) name = name.slice(0, cut);
    name = name.replace(/(\s+(\d+(\.\d+)?|\d+\/\d+)\s*(#|顆|粒|錠|包|tab|tabs|cap|caps))+\s*$/i, '').trim();
    const code = detectFreq(ctx);
    const meal = detectMeal(ctx);
    items.push({ name, dose: detectDose(ctx), freq: code, meal, days: detectDays(ctx) || globalDays, notes: '', nameEv: line, useEv: ctx });
  });
  return items;
};

// 把 AI／規則辨識結果整理成可編輯的資料
// 文字 a 能不能在文字 b 裡「大致找到」：a 對 b 中任一段文字的最小編輯距離（容許辨識錯字），換算成 0～1 的吻合度
const supportRatio = (a, b) => {
  const x = compactLine(toHalfWidth(a)).toLowerCase().slice(0, 60);
  const y = compactLine(toHalfWidth(b)).toLowerCase();
  if (!x || !y) return null;
  let prev = new Array(y.length + 1).fill(0);           // 第一列全 0：可以從 b 的任何位置開始比對
  for (let i = 1; i <= x.length; i++) {
    const cur = new Array(y.length + 1);
    cur[0] = i;
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return Math.max(0, 1 - Math.min(...prev) / x.length);
};

// AI 回傳 → 只採用「照片原文」，用法由本機規則從原文判斷（AI 只負責抄字，不負責解讀）
const fromAI = (m) => {
  // 藥品辨識服務（drug-info-agent）：直接給品項、用法、注意事項、外觀；用法原文判斷不出來的才用它整理好的欄位
  if (m.source === 'vision') {
    const use = m.usageEvidence || '';
    const flags = [];
    if (!use) flags.push('辨識服務沒有給用法，時段、劑量請對照藥袋自己填');
    return {
      name: m.name || '', dose: detectDose(use) || detectDose(m.dose || '') || '', freq: detectFreq(use) || detectFreq(m.freqText || ''), meal: detectMeal(use) || detectMeal(m.mealText || ''),
      days: detectDays(use) || detectDays(m.daysEvidence || '') || Number((String(m.daysEvidence || '').match(/\d{1,3}/) || [])[0]) || 0,
      notes: m.notes || '', look: m.look || '', ingredient: m.ingredient || '', licenseNo: m.licenseNo || '', indication: m.indication || '',
      total: detectTotal(m.quantityEvidence || '') || detectTotal(use),
      nameEv: m.nameEvidence || m.name || '', useEv: use, daysEv: m.daysEvidence || '', flags,
    };
  }
  const use = m.usageEvidence || '';
  const rule = { dose: detectDose(use), freq: detectFreq(use), meal: detectMeal(use), days: detectDays(use) };
  const aiFreq = String(m.freq || '').toUpperCase();
  const flags = [];
  if (!use) flags.push('AI 沒有抄到用法原文，時段、劑量請對照藥袋自己填');
  if (rule.freq && aiFreq && freqToSlots(aiFreq) && aiFreq !== rule.freq) flags.push(`AI 判斷「${freqToSlots(aiFreq).label}」，但用法原文看起來是「${freqToSlots(rule.freq).label}」，已採用原文，請確認`);
  // 原文判斷不出來的欄位，不採用 AI 的推測，留空讓人填
  return {
    name: m.name || '', dose: rule.dose, freq: rule.freq, meal: rule.meal,
    days: rule.days || (m.daysEvidence && detectDays(m.daysEvidence)) || (m.daysEvidence && Number((m.daysEvidence.match(/\d{1,3}/) || [])[0])) || 0,
    total: detectTotal(m.quantityEvidence || '') || detectTotal(use),
    notes: '', nameEv: m.nameEvidence || m.name || '', useEv: use, daysEv: m.daysEvidence || '', flags,
  };
};

// 把辨識結果整理成可編輯的資料：找不到依據的欄位一律留空，不自動帶預設值
const toRxDraft = (it) => {
  const info = freqToSlots(it.freq);
  const warns = [...(it.flags || [])];
  if (!it.name) warns.push('沒有辨識到藥名');
  if (!info) warns.push('用法原文看不出一天吃幾次，請對照藥袋選時段');
  else if (info.warn) warns.push(info.warn);
  if (!it.dose) warns.push('用法原文看不出每次吃多少，請填寫');
  const meal = it.meal || info?.meal || '';
  if (!meal) warns.push('用法原文沒寫飯前或飯後，請選擇（沒寫可選「不限」）');
  return {
    key: uid(),
    include: !!it.name && it.freq !== 'PRN',
    confirmed: false,
    name: String(it.name || '').trim(),
    dose: it.dose || '',
    // 「三餐飯後及睡前」這類寫法：次數照原文，另外加上睡前
    slots: info ? [...new Set([...info.slots, ...(it.freq !== 'QID' && /\bHS\b|睡前/i.test(it.useEv || '') ? ['bedtime'] : [])])] : [],
    meal: MEAL_OPTIONS.includes(meal) ? meal : '',
    days: Number(it.days) || 0,
    total: Number(it.total) || 0,
    freqLabel: info?.label || '',
    notes: it.notes || '',
    look: it.look || '',
    ingredient: it.ingredient || '',
    licenseNo: it.licenseNo || '',
    indication: it.indication || '',
    nameEv: it.nameEv || '',
    useEv: it.useEv || '',
    daysEv: it.daysEv || '',
    support: null,
    warns,
  };
};

const addDays = (day, n) => { const d = new Date(`${day}T00:00:00`); d.setDate(d.getDate() + n); return dateKey(d); };
const normName = (s) => String(s || '').toLowerCase().replace(/[（(].*?[）)]/g, '').replace(/[\s\-.]/g, '');

// ---------- 食藥署藥品外觀資料：在手機上比對藥名，帶出正確藥名、外觀和官方藥品圖片 ----------
// 資料是公開的（伺服器每週從食藥署下載一次）；照片和辨識出的文字都只在手機上比對，不會上傳
let drugDB = null;
let drugDBLoading = null;
const DRUGDB_CACHE = 'medcare-drugdb-v2';   // v2：多了適應症、主成分
const DRUG_FORM_EN = /\b(tablets?|tabs?|capsules?|caps?|film|coated|f\.?c\.?|s\.?c\.?|enteric|sugar|sustained|extended|controlled|modified|prolonged|release|retard|s\.?r\.?|e\.?r\.?|x\.?r\.?|c\.?r\.?|oral|orally|disintegrating|o\.?d\.?|solution|suspension|syrup|injection|inj|granules?|powder|cream|ointment|microencapsulated|soft|hard|chewable|dispersible|effervescent|mg|mcg|ug|g|ml|iu|bottle|pack)\b/g;
const dnormEn = (s) => toHalfWidth(s).toLowerCase().replace(/"[^"]*"|\([^)]*\)/g, ' ').replace(DRUG_FORM_EN, ' ').replace(/[^a-z0-9]+/g, '');
const dnormZh = (s) => toHalfWidth(s).replace(/[^一-鿿0-9]+/g, '');
const ngrams = (s, n) => { const out = new Set(); if (!s) return out; if (s.length <= n) { out.add(s); return out; } for (let i = 0; i + n <= s.length; i++) out.add(s.slice(i, i + n)); return out; };

// rows：[[許可證字號, 中文品名, 英文品名, 外觀, 圖片網址, 適應症, 主成分], …]（後兩個來自藥品許可證資料，可能沒有）
const buildDrugIndex = (rows) => {
  const items = []; const en = new Map(); const zh = new Map();
  rows.forEach((r, id) => {
    const ek = dnormEn(r[2] || ''); const zk = dnormZh(r[1] || '');
    const eg = ngrams(ek, 3); const zg = ngrams(zk, 2);
    items.push({ id, lic: r[0] || '', zh: r[1] || '', en: r[2] || '', look: r[3] || '', img: r[4] || '', ind: r[5] || '', ing: r[6] || '', eg, zg });
    eg.forEach((g) => { let a = en.get(g); if (!a) en.set(g, (a = [])); a.push(id); });
    zg.forEach((g) => { let a = zh.get(g); if (!a) zh.set(g, (a = [])); a.push(id); });
  });
  const N = Math.max(1, items.length);
  // 純數字片段（劑量、編號）容易撞到別的藥，權重降低
  const idf = (map, g) => Math.log(1 + N / ((map.get(g)?.length || 0) + 1)) * (/^\d+$/.test(g) ? 0.15 : /\d/.test(g) ? 0.5 : 1);
  items.forEach((it) => {
    it.ew = [...it.eg].reduce((t, g) => t + idf(en, g), 0);
    it.zw = [...it.zg].reduce((t, g) => t + idf(zh, g), 0);
  });
  return { items, en, zh, idf, N };
};

// 一段文字（例如藥袋上藥名那一行）→ 最像的藥品（分數 0～1）
const drugSearch = (db, text, limit = 6) => {
  if (!db || !text) return [];
  const A = { e: ngrams(dnormEn(text), 3), z: ngrams(dnormZh(text), 2) };
  const hit = new Map();
  const tally = (grams, map, key) => {
    let aw = 0;
    grams.forEach((g) => {
      const list = map.get(g);
      const w = db.idf(map, g);
      aw += w;
      if (!list || list.length > 4000) return;   // 太常見的片段（例如「毫克」）不拿來找
      list.forEach((id) => { let h = hit.get(id); if (!h) hit.set(id, (h = { e: 0, z: 0 })); h[key] += w; });
    });
    return aw;
  };
  const aE = tally(A.e, db.en, 'e');
  const aZ = tally(A.z, db.zh, 'z');
  const out = [];
  hit.forEach((h, id) => {
    const it = db.items[id];
    const se = it.ew && aE ? 0.75 * (h.e / it.ew) + 0.25 * (h.e / aE) : 0;
    const sz = it.zw && aZ ? 0.75 * (h.z / it.zw) + 0.25 * (h.z / aZ) : 0;
    const score = Math.min(1, Math.max(se, sz) + 0.3 * Math.min(se, sz));
    if (score >= 0.35) out.push({ ...it, score });
  });
  out.sort((a, b) => b.score - a.score);
  // 同名同外觀（不同藥廠）只留一筆
  const seen = new Set(); const res = [];
  for (const it of out) { const k = `${dnormZh(it.zh) || dnormEn(it.en)}|${it.look}`; if (seen.has(k)) continue; seen.add(k); res.push(it); if (res.length >= limit) break; }
  return res;
};

const loadDrugDB = async () => {
  if (drugDB) return drugDB;
  if (drugDBLoading) return drugDBLoading;
  drugDBLoading = (async () => {
    const url = '/api/drugdb';
    let j = null; let cache = null;
    try { cache = await caches.open(DRUGDB_CACHE); } catch (e) {}
    try {
      const hit = cache && await cache.match(url);
      if (hit && Date.now() - Number(hit.headers.get('x-saved-at') || 0) < 7 * 864e5) j = await hit.json();
    } catch (e) {}
    if (!j) {
      try {
        const r = await fetch(url);
        if (r.ok) {
          const text = await r.text();
          j = JSON.parse(text);
          try { await cache?.put(url, new Response(text, { headers: { 'Content-Type': 'application/json', 'x-saved-at': String(Date.now()) } })); } catch (e) {}
        }
      } catch (e) {}
      if (!j) { try { const hit = cache && await cache.match(url); if (hit) j = await hit.json(); } catch (e) {} }   // 連不上就用舊的
    }
    if (!Array.isArray(j?.rows) || !j.rows.length) { drugDBLoading = null; return null; }
    drugDB = buildDrugIndex(j.rows);
    drugDB.at = j.at;
    return drugDB;
  })();
  return drugDBLoading;
};

const DRUG_STRONG = 0.58;   // 夠像、而且明顯比第二名像，才直接採用（還是要人確認）
const strongPick = (c) => c[0] && c[0].score >= DRUG_STRONG && (!c[1] || c[0].score - c[1].score >= 0.08 || dnormZh(c[0].zh) === dnormZh(c[1].zh));
const fdaPatch = (c) => ({ name: c.zh || c.en, look: c.look || '', imgUrl: c.img || '', licenseNo: c.lic || '', fdaEn: c.en || '', fdaInd: c.ind || '', fdaIng: c.ing || '', fdaOk: true });
// 查到食藥署資料後，帶入用途（許可證的適應症）、主成分，再依成分加上一般性的注意事項、不可併用（都要家屬確認才給長輩看）
const fdaInfoFill = (m, c) => {
  const base = { ...m, indication: m.indication || c.ind || '', ingredient: m.ingredient || c.ing || '' };
  const g = suggestMedInfo({ ...base, name: `${m.name || ''} ${c.zh || ''} ${c.en || ''}` });
  return { indication: base.indication || g.indication, ingredient: base.ingredient, cautions: [...new Set([...(m.cautions || []), ...g.cautions])], avoid: [...new Set([...(m.avoid || []), ...g.avoid])] };
};

// 本機辨識結果 × 食藥署資料：每一行（和下一行合起來）都找最像的藥，對回每一筆草稿；草稿沒抓到、但資料很確定的藥，另外新增
const fdaMatchDrafts = (db, drafts, rawText, opt = {}) => {
  if (!db) return drafts;
  const lines = normalizeRxLines(rawText).filter((l) => !RX_SKIP.test(l) || RX_DRUG.test(l));
  const found = [];
  const own = lines.map((l) => drugSearch(db, l, 4));
  lines.forEach((l, i) => {
    let best = own[i][0] ? { i, cands: own[i] } : null;
    // 跟上一行／下一行合起來（藥袋常是英文名一行、中文名一行）；但如果那一行自己就認得出同一種藥，就不算這一行的
    [[i + 1, `${l} ${lines[i + 1] || ''}`], [i - 1, `${lines[i - 1] || ''} ${l}`]].forEach(([j, span]) => {
      if (j < 0 || j >= lines.length) return;
      const res = drugSearch(db, span, 4);
      const nb = own[j][0];
      if (!res[0] || (nb && nb.lic === res[0].lic && nb.score >= res[0].score - 0.05)) return;
      if (!best || res[0].score > best.cands[0].score) best = { i, cands: res };
    });
    if (best && best.cands[0].score >= 0.45) found.push(best);
  });
  const lineOf = (d) => { const ev = normalizeRxLines(d.nameEv || d.name)[0] || ''; let bi = -1; let bs = 0; lines.forEach((l, i) => { const s = supportRatio(ev, l) || 0; if (s > bs) { bs = s; bi = i; } }); return bs >= 0.6 ? bi : -1; };
  const used = new Set();
  const draftLines = drafts.map(lineOf);
  const out = drafts.map((d, n) => {
    const di = draftLines[n];
    // 同一行優先；前後一行只在那一行不是別的藥時才算（避免兩種藥搶同一筆）
    let pick = null;
    found.forEach((f, k) => {
      if (di < 0 || used.has(k)) return;
      const ok = f.i === di || (Math.abs(f.i - di) <= 1 && !draftLines.some((x, m) => m !== n && x === f.i));
      if (!ok) return;
      if (pick === null || (f.i === di && found[pick].i !== di) || (f.i === di) === (found[pick].i === di) && f.cands[0].score > found[pick].cands[0].score) pick = k;
    });
    let cands = pick !== null ? found[pick].cands : drugSearch(db, d.nameEv || d.name, 4);
    if (pick !== null) used.add(pick);
    const best = cands[0];
    if (strongPick(cands)) return { ...d, ...fdaPatch(best), look: d.look || best.look || '', fdaCands: cands, fdaScore: best.score };   // 藥袋上印的外觀優先（同一種藥不同藥廠外觀不同）
    return { ...d, fdaCands: cands, warns: [...d.warns, cands.length ? '藥名跟食藥署資料沒有完全對上，請從下面的候選點選，或自己修改' : '食藥署藥品外觀資料裡找不到這個藥名，請對照藥袋'] };
  });
  // 同一種藥的英文名、中文名各一行，被當成兩筆：留下對上資料的那一筆
  for (let n = out.length - 1; n > 0; n--) {
    const a = out[n - 1]; const b = out[n];
    const ka = a.licenseNo || a.fdaCands?.[0]?.lic; const kb = b.licenseNo || b.fdaCands?.[0]?.lic;
    if (ka && ka === kb && Math.abs((draftLines[n] ?? -9) - (draftLines[n - 1] ?? -9)) <= 1) {
      const keep = b.fdaOk && !a.fdaOk ? b : a; const drop = keep === a ? b : a;
      out.splice(n - 1, 2, { ...keep, dose: keep.dose || drop.dose, slots: keep.slots.length ? keep.slots : drop.slots, meal: keep.meal || drop.meal, days: keep.days || drop.days, useEv: [keep.useEv, drop.useEv].filter(Boolean).join(' ') });
      draftLines.splice(n, 1);
    }
  }
  const have = new Set(out.filter((d) => d.licenseNo).map((d) => d.licenseNo));
  found.forEach((f, k) => {
    const best = f.cands[0];
    if (opt.noExtra || used.has(k) || best.score < 0.72 || have.has(best.lic)) return;   // 一袋一種藥的藥袋，不從警語、學名那幾行另外生出新藥
    have.add(best.lic);
    const ctx = lines.slice(f.i, f.i + 4).join(' ');
    const d = toRxDraft({ name: best.zh || best.en, dose: detectDose(ctx), freq: detectFreq(ctx), meal: detectMeal(ctx), days: detectDays(ctx), notes: '', nameEv: lines[f.i], useEv: ctx });
    out.push({ ...d, ...fdaPatch(best), fdaCands: f.cands, fdaScore: best.score });
  });
  return out;
};

// 藥品圖片：自己拍的優先，沒有就用食藥署的官方圖
const medImg = (m) => m?.photo || m?.imgUrl || '';
const hideBrokenImg = (e) => { e.currentTarget.style.display = 'none'; };

// 用藥名查食藥署外觀（藥品設定、匯入核對時用）
const DrugLookPicker = ({ name, onPick, onClose }) => {
  const [q, setQ] = useState(name || '');
  const [st, setSt] = useState({ busy: true, res: [], msg: '' });
  const run = async (text) => {
    setSt({ busy: true, res: [], msg: '' });
    const db = await loadDrugDB();
    if (!db) { setSt({ busy: false, res: [], msg: '藥品外觀資料下載不到（要在伺服器模式、有網路時使用）' }); return; }
    const res = drugSearch(db, text, 8);
    setSt({ busy: false, res, msg: res.length ? '' : '找不到，換個寫法試試（中文品名、英文品名都可以）' });
  };
  useEffect(() => { run(name || ''); }, []); // eslint-disable-line
  return (
    <div className="rounded-2xl border-2 border-blue-200 bg-blue-50 p-3 space-y-2">
      <div className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} className="flex-1 min-w-0 border-2 border-gray-200 rounded-xl px-3 py-2" placeholder="藥名（中文或英文）" aria-label="查官方外觀的藥名" />
        <button type="button" onClick={() => run(q)} className="px-3 rounded-xl bg-blue-600 text-white font-black">查</button>
        <button type="button" onClick={onClose} className="px-3 rounded-xl bg-white text-gray-600 font-bold">關</button>
      </div>
      {st.busy && <div className="text-sm text-gray-600">查詢中…（第一次要下載食藥署藥品資料）</div>}
      {st.msg && <div className="text-sm font-bold text-amber-700">{st.msg}</div>}
      {st.res.map((c) => (
        <button type="button" key={`${c.lic}${c.look}`} onClick={() => onPick(c)} className="w-full text-left flex gap-3 items-center bg-white rounded-xl p-2 border border-gray-200">
          {c.img ? <img src={c.img} alt="" onError={hideBrokenImg} className="w-14 h-14 rounded-lg object-cover bg-gray-100 shrink-0" /> : <div className="w-14 h-14 rounded-lg bg-slate-100 shrink-0" />}
          <div className="min-w-0"><div className="font-black text-gray-900 leading-tight">{c.zh || c.en}</div><div className="text-xs text-gray-500">{c.en}</div><div className="text-sm text-gray-700">{c.look || '（沒有外觀描述）'}</div>{c.ind && <div className="text-xs text-teal-800">用途：{c.ind}</div>}</div>
        </button>
      ))}
      {st.res.length > 0 && <div className="text-xs text-gray-500">資料來源：食藥署藥品外觀資料集、藥品許可證資料集（用途＝許可證上的適應症）。請對照藥袋選正確的那一個（不同藥廠外觀會不一樣）。</div>}
    </div>
  );
};

// 本機辨識藥袋 → 是這次清單裡的哪一種藥（補藥時照藥袋用）
const matchBagLocal = (text, meds, db) => {
  if (!text) return null;
  const rows = meds.map((m) => {
    const off = db && m.licenseNo ? db.items.find((x) => x.lic === m.licenseNo) : null;
    return [m.id, `${m.name} ${off?.zh || ''}`, `${off?.en || ''} ${m.ingredient || ''} ${/[a-z]/i.test(m.name) ? m.name : ''}`, '', ''];
  });
  const mini = buildDrugIndex(rows);
  const lines = normalizeRxLines(text);
  let best = null;
  lines.forEach((l, i) => [l, `${l} ${lines[i + 1] || ''}`].forEach((span) => { const r = drugSearch(mini, span, 1)[0]; if (r && (!best || r.score > best.score)) best = r; }));
  return best && best.score >= 0.5 ? meds.find((m) => m.id === best.lic) : null;
};

// 框選藥名那一塊：手指在照片上拉一個框（只認框起來的地方，會放大來認，比整張準很多）
const CropBox = ({ src, rect, onChange, onUse, onWhole, onRetake, cloud }) => {
  const boxRef = useRef(null);
  const start = useRef(null);
  const pos = (e) => {
    const b = boxRef.current.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)), y: Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)) };
  };
  const down = (e) => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {} start.current = pos(e); onChange(null); };
  const move = (e) => {
    if (!start.current) return;
    const a = start.current; const b = pos(e);
    onChange({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  };
  const up = () => { start.current = null; if (rect && (rect.w < 0.04 || rect.h < 0.02)) onChange(null); };
  const ok = rect && rect.w >= 0.04 && rect.h >= 0.02;
  return (
    <div className="space-y-3">
      <p className="text-sm font-bold text-gray-800">{cloud ? '可以直接按「整張辨識」。藥袋很大、很皺或字很小時，' : ''}用手指在照片上拉一個框，框住<span className="text-blue-700">藥名、用法和外觀</span>那一塊，會放大來辨識，比整張準很多。</p>
      <div ref={boxRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="relative select-none rounded-xl overflow-hidden bg-gray-100" style={{ touchAction: 'none' }}>
        <img src={src} alt="要辨識的照片" draggable={false} className="w-full block pointer-events-none" />
        {rect && <div className="absolute border-4 border-blue-500 bg-blue-500/10 pointer-events-none" style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%`, boxShadow: '0 0 0 9999px rgba(15,23,42,.45)' }} />}
      </div>
      {ok
        ? <button onClick={onUse} className="w-full font-black py-4 rounded-2xl text-lg bg-blue-600 text-white">辨識框起來的地方</button>
        : <button onClick={onWhole} className="w-full font-black py-4 rounded-2xl text-lg bg-blue-600 text-white">整張辨識</button>}
      <div className="grid grid-cols-2 gap-2">
        {ok ? <button onClick={() => onChange(null)} className="bg-blue-50 text-blue-700 font-black py-3 rounded-2xl">取消框選</button> : <span />}
        <button onClick={onRetake} className="bg-gray-100 text-gray-700 font-black py-3 rounded-2xl">重新拍</button>
      </div>
    </div>
  );
};

const RxImport = ({ serverMode, existingMeds = [], onImport, onClose, parseUrl = '', mergeExisting = false }) => {
  const [stage, setStage] = useState('pick');   // pick → working → review
  const [useAI, setUseAI] = useState(true);   // 本機＋食藥署資料辨識不出來時，才用 AI（伺服器模式）
  const [photo, setPhoto] = useState(null);
  const [progress, setProgress] = useState({ text: '', pct: 0 });
  const [drafts, setDrafts] = useState([]);
  const [meta, setMeta] = useState({ mode: '', text: '', note: '' });
  const [error, setError] = useState('');
  const [typed, setTyped] = useState('');
  const [zoom, setZoom] = useState(false);
  const [lookFor, setLookFor] = useState(null);
  const sandbox = inSandboxPreview();
  const camRef = useRef(null);
  const albumRef = useRef(null);
  const existing = new Set(existingMeds.map((m) => normName(m.name)));
  // 補藥時：藥袋上的藥如果之前就有，找出原本那一筆，匯入時直接更新它（不會多一筆）
  const findExisting = (d) => (!d.name ? null : existingMeds.find((m) => normName(m.name) === normName(d.name)) || (d.licenseNo && existingMeds.find((m) => m.licenseNo && m.licenseNo === d.licenseNo)) || matchBagMed([d.name], existingMeds));

  const lastFile = useRef(null);
  const prepRef = useRef(null);
  const gOkRef = useRef(null);                  // 伺服器有沒有 Google 雲端辨識（null＝還不知道，先試）
  const [crop, setCrop] = useState(null);       // 框選的範圍（0～1）
  // 選好照片 → 先讓使用者框選藥名那一塊（也可以整張）
  const handleFile = async (e, forceAI = false) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    lastFile.current = file;
    setError('');
    let prep;
    try { prep = await prepareRxImage(file); } catch (err) { setError(err.message); setStage('pick'); return; }
    prepRef.current = prep;
    setPhoto(prep.url);
    if (forceAI) { recognize(null, true); return; }
    setCrop(null);
    setStage('crop');
  };
  const recognize = async (rect, forceAI = false) => {
    const prep = prepRef.current;
    if (!prep) return;
    setError('');
    setStage('working');

    let items = null;
    let mode = '';
    let note = '';
    let text = '';
    let drafts = null;
    const dbP = serverMode ? loadDrugDB() : Promise.resolve(null);
    // 0) 伺服器有設定 Google 雲端辨識：照片交給 Google 認文字（辨識完伺服器立刻永久刪除），準確度高很多
    let googleOk = false;
    if (!forceAI && serverMode && gOkRef.current !== false) {
      setProgress({ text: `Google 雲端辨識中…${rect ? '（只認框起來的地方）' : ''}`, pct: 0.35 });
      try {
        const body = JSON.stringify({ image: ocrJpeg(prep.source || prep.color, rect), mime: 'image/jpeg' });
        const r = parseUrl ? await fetch(parseUrl.replace(/\/parse$/, '/ocr'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }) : await api('/api/ocr', { method: 'POST', body });
        const j = await r.json().catch(() => ({}));
        if (r.status === 503) gOkRef.current = false;
        if (r.ok && j.text) {
          text = j.text; items = parseRxText(text); mode = rect ? 'Google 雲端辨識（框選）' : 'Google 雲端辨識'; googleOk = items.length > 0;
          if (!items.length) note = 'Google 有讀到文字，但看不出藥名和用法，請看下面的辨識文字';
        } else if (r.status !== 503) note = `Google 雲端辨識無法使用${j.error ? `（${j.error}）` : ''}，改用手機辨識`;
      } catch (err) { note = 'Google 雲端辨識連不上，改用手機辨識'; }
    }
    // 1) 在手機上辨識文字，再比對食藥署藥品資料（照片不離開手機）
    if (!forceAI && !googleOk) {
      setProgress({ text: '本機辨識文字中…（第一次要下載辨識程式，會比較久）', pct: 0 });
      try {
        const r = await ocrRxPhoto(prep, rect, (lang, p) => setProgress({ text: `本機辨識${lang}中…${rect ? '（只認框起來的地方）' : ''}`, pct: p }));
        text = r.text;
        items = parseRxText(r.eng);
        if (!items.length) items = parseRxText(r.text);
        mode = rect ? '本機辨識（框選）' : '本機辨識';
      } catch (err) { note = `${note ? note + '；' : ''}${err.sandbox ? err.message : `本機辨識失敗（${err.message}）`}`; }
    }
    if (!forceAI) {
      if (items) {
        setProgress({ text: '比對食藥署藥品資料…（第一次要下載）', pct: 1 });
        const db = await dbP;
        drafts = items.map(toRxDraft);
        if (db) { drafts = fdaMatchDrafts(db, drafts, text, { noExtra: items.length === 1 && items[0].single }); mode = `${mode}＋食藥署藥品資料`; }
        else if (serverMode) note = '食藥署藥品資料下載不到，只用本機辨識';
      }
    }
    // 2) 本機辨識不出來（沒有任何一種藥對上食藥署資料）才用 AI
    const localOk = drafts && (drafts.some((d) => d.fdaOk) || (googleOk && drafts.length > 0));
    if ((forceAI || (!localOk && useAI)) && serverMode) {
      setProgress({ text: forceAI ? 'AI 辨識中…（辨識服務剛睡醒時要等 30～60 秒）' : '本機辨識不出來，改用 AI 辨識…（剛睡醒時要等 30～60 秒）', pct: 0 });
      try {
        const body = JSON.stringify({ image: prep.jpeg, mime: 'image/jpeg' });
        const r = parseUrl ? await fetch(parseUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }) : await api('/api/prescription/parse', { method: 'POST', body });
        const j = await r.json();
        if (r.ok && Array.isArray(j.medications) && j.medications.length) {
          items = j.medications.map(fromAI);
          mode = j.source === 'vision' ? '藥品辨識服務（AI）' : 'AI 辨識';
          text = (j.lines || []).join('\n') || j.rawText || text;
          const db = await dbP;
          drafts = items.map(toRxDraft).map((d) => {
            if (!db) return d;
            const cands = drugSearch(db, `${d.name} ${d.nameEv && d.nameEv !== d.name ? d.nameEv : ''}`, 4);
            if (strongPick(cands)) { const pt = fdaPatch(cands[0]); return { ...d, ...pt, name: d.name || pt.name, look: pt.look || d.look, fdaCands: cands, fdaScore: cands[0].score }; }
            return { ...d, fdaCands: cands };
          });
          note = forceAI ? '' : '本機辨識不出來，已改用 AI 辨識';
        } else if (!drafts) note = `${note ? note + '；' : ''}${j.error ? `AI 辨識無法使用（${j.error}）` : 'AI 也辨識不出來'}`;
        else note = `${note ? note + '；' : ''}AI 辨識無法使用${j.error ? `（${j.error}）` : ''}，先用本機辨識的結果`;
      } catch (err) { note = `${note ? note + '；' : ''}AI 辨識連不上`; }
    }
    if (!drafts) {
      setError(note || '辨識不出來，請再拍一次，或改用下方「直接輸入藥袋上的文字」');
      setStage('pick');
      return;
    }
    // AI 模式：再用本機文字辨識交叉比對，AI 抄的字在照片上找不到 → 很可能是 AI 幻覺
    if (mode === 'AI 辨識') {
      setProgress({ text: '用本機文字辨識交叉檢查…', pct: 0 });
      try {
        const ocr = (await ocrRxPhoto(prep, null, (lang, p) => setProgress({ text: '用本機文字辨識交叉檢查…', pct: p }))).text;
        drafts = drafts.map((d) => {
          const sn = supportRatio(d.nameEv || d.name, ocr);
          const su = d.useEv ? supportRatio(d.useEv, ocr) : null;
          const warns = [...d.warns];
          if (sn !== null && sn < 0.5) warns.unshift('本機辨識在照片上找不到這個藥名，可能是 AI 看錯或編造，請仔細核對');
          if (su !== null && su < 0.5) warns.unshift('本機辨識在照片上找不到這段用法文字，可能是 AI 看錯，請仔細核對');
          return { ...d, support: Math.min(sn ?? 1, su ?? 1), warns, include: d.include && !(sn !== null && sn < 0.5) };
        });
        if (!text) text = ocr;
      } catch (err) {
        note = '無法用本機辨識交叉檢查（這個視窗不支援），請自己仔細核對';
      }
    }
    drafts = fillTotals(drafts, text);
    setDrafts(drafts);
    setMeta({ mode, text, note, cands: rxNameCandidates(text) });
    setStage('review');
  };

  // 不拍照：直接輸入或貼上藥袋／處方箋上的文字，用同一套規則判讀
  const parseTyped = async () => {
    const items = parseRxText(typed);
    setError('');
    setPhoto(null);
    const db = serverMode ? await loadDrugDB() : null;
    const ds = items.map(toRxDraft);
    setDrafts(fillTotals(db ? fdaMatchDrafts(db, ds, typed) : ds, typed));
    setMeta({ mode: '輸入文字', text: typed, note: '', cands: [] });
    setStage('review');
  };

  const upd = (key, patch) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const toggleSlot = (d, k) => upd(d.key, { slots: d.slots.includes(k) ? d.slots.filter((x) => x !== k) : [...d.slots, k] });
  const complete = (d) => d.name.trim() && d.dose.trim() && d.slots.length && d.meal;
  const ready = drafts.filter((d) => d.include && complete(d) && d.confirmed);
  const blocked = drafts.filter((d) => d.include && !complete(d));
  const unconfirmed = drafts.filter((d) => d.include && complete(d) && !d.confirmed);

  const doImport = () => {
    const today = dateKey();
    onImport(ready.map((d) => ({ d, ex: mergeExisting && !d.asNew ? findExisting(d) : null })).map(({ d, ex }) => ({
      ...emptyMed(),
      ...(ex ? { _replaceId: ex.id } : {}),
      name: d.name.trim(),
      dose: d.dose,
      look: d.look || '',
      imgUrl: d.imgUrl || '',
      ingredient: d.ingredient || d.fdaIng || '',
      licenseNo: d.licenseNo || '',
      ...(() => { const g = suggestMedInfo({ name: `${d.name} ${d.fdaEn || ''}`, ingredient: d.ingredient || d.fdaIng, indication: d.indication || d.fdaInd }); return { indication: d.indication || d.fdaInd || g.indication, cautions: g.cautions, avoid: g.avoid, infoOk: false }; })(),
      slots: SLOTS.map((s) => s.key).filter((k) => d.slots.includes(k)),
      meal: d.meal,
      withWater: true,
      notes: [d.notes, `處方箋匯入 ${today.slice(5).replace('-', '/')}${d.freqLabel ? `，${d.freqLabel}` : ''}${d.days ? `，共 ${d.days} 天` : ''}`].filter(Boolean).join('；'),
      startDate: today,
      endDate: d.days ? addDays(today, d.days - 1) : '',
      // 藥袋上有總量就用總量；沒有就用天數推算（每次劑量 × 一天次數 × 天數），之後每吃一次自動扣
      stock: d.total || (d.days ? Math.round(parseDoseNum(d.dose) * d.slots.length * d.days * 100) / 100 : ''),
      rxTotal: d.total || (d.days ? Math.round(parseDoseNum(d.dose) * d.slots.length * d.days * 100) / 100 : 0),
      rxDays: d.days || 0,
    })));
  };

  const input = 'w-full border-2 border-gray-200 rounded-xl px-3 py-2 focus:border-blue-500 outline-none';
  return (
    <div className="fixed inset-0 z-50 bg-gray-900/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-lg rounded-t-[2rem] sm:rounded-[2rem] p-6 max-h-[92vh] overflow-y-auto space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center">
          <h3 className="text-xl font-black flex items-center gap-2"><CameraIcon className="w-6 h-6 text-blue-600" />拍處方箋匯入藥品</h3>
          <button onClick={onClose} className="p-2 rounded-xl bg-gray-100" aria-label="關閉"><XIcon /></button>
        </div>
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} data-testid="rx-camera" />
        <input ref={albumRef} type="file" accept="image/*" className="hidden" onChange={handleFile} data-testid="rx-album" />

        {stage === 'pick' && (
          <>
            <p className="text-sm text-gray-600">可以拍醫院開的處方箋，或藥局給的藥袋。辨識完會讓你逐項核對，確認後才會加入用藥清單並開始提醒。</p>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => camRef.current?.click()} className="bg-blue-600 text-white font-black py-4 rounded-2xl flex flex-col items-center gap-1"><CameraIcon className="w-8 h-8" />拍照</button>
              <button onClick={() => albumRef.current?.click()} className="bg-blue-50 text-blue-700 font-black py-4 rounded-2xl flex flex-col items-center gap-1"><PlusIcon className="w-8 h-8" />從相簿選</button>
            </div>
            <ul className="text-sm text-gray-600 space-y-1 bg-gray-50 rounded-xl p-3">
              <li>・整張平放、光線充足、不要反光</li>
              <li>・一次拍一張，藥名和用法那一區要清楚</li>
              <li>・藥袋只會有一種藥，多種藥請分開拍</li>
            </ul>
            {serverMode ? (
              <label className="flex items-center justify-between bg-gray-50 rounded-xl p-3 gap-3">
                <span className="text-sm text-gray-700"><b>本機辨識不出來時，自動改用 AI 辨識</b>（先在手機上辨識文字、比對食藥署藥品資料；對不上才把照片上傳給 AI。關掉就只用手機）</span>
                <ToggleSwitch checked={useAI} onChange={() => setUseAI(!useAI)} />
              </label>
            ) : (
              <p className="text-xs text-gray-500">單機展示模式使用本機文字辨識（照片不會上傳）。伺服器模式設定 GEMINI_API_KEY 後可用更準確的 AI 辨識。</p>
            )}
            {error && <div className="bg-red-50 text-red-700 rounded-xl p-3 text-sm font-bold">{error}</div>}
            {sandbox && !useAI && !error && (
              <div className="bg-amber-50 text-amber-900 rounded-xl p-3 text-sm">目前在預覽視窗或內嵌網頁中，拍照後的文字辨識可能無法執行。可以用下方「直接輸入藥袋上的文字」，或把 index.html 下載後用 Chrome／Safari 開啟。</div>
            )}
            <details className="bg-gray-50 rounded-xl p-3" open={sandbox || !!error}>
              <summary className="font-bold text-gray-700 cursor-pointer">直接輸入藥袋上的文字</summary>
              <p className="text-xs text-gray-500 mt-2">照著藥袋打藥名和用法，一種藥一行，例如：</p>
              <p className="text-xs text-gray-600 bg-white rounded-lg p-2 mt-1">糖倍平膜衣錠 每天兩次 早晚飯後 每次1粒 共14天<br />Norvasc 5mg 1# QD PC 28天</p>
              <textarea value={typed} onChange={(e) => setTyped(e.target.value)} rows={3} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 mt-2 focus:border-blue-500 outline-none" placeholder="在這裡輸入或貼上" aria-label="藥袋文字" />
              <button onClick={parseTyped} disabled={!typed.trim()} className="mt-2 w-full bg-blue-600 disabled:bg-gray-300 text-white font-black py-3 rounded-2xl">判讀文字</button>
            </details>
          </>
        )}

        {stage === 'crop' && photo && (
          <CropBox src={photo} rect={crop} onChange={setCrop} cloud={serverMode && gOkRef.current !== false}
            onUse={() => recognize(crop)} onWhole={() => recognize(null)} onRetake={() => { setStage('pick'); setPhoto(null); }} />
        )}

        {stage === 'working' && (
          <div className="text-center py-6">
            {photo && <img src={photo} alt="處方箋照片" className="mx-auto max-h-48 rounded-xl mb-4" />}
            <div className="font-black text-gray-800">{progress.text}</div>
            <div className="h-2 bg-gray-100 rounded-full mt-3 overflow-hidden"><div className="h-full bg-blue-500 transition-all" style={{ width: `${Math.max(8, Math.round(progress.pct * 100))}%` }} /></div>
          </div>
        )}

        {stage === 'review' && (
          <>
            <div className="flex gap-3 items-start">
              {photo && (
                <button onClick={() => setZoom(!zoom)} className="shrink-0" aria-label="放大照片">
                  <img src={photo} alt="處方箋照片" className="w-20 h-20 object-cover rounded-xl bg-gray-100" />
                  <span className="block text-xs text-blue-600 font-bold mt-1">{zoom ? '收起' : '放大對照'}</span>
                </button>
              )}
              <div className="text-sm">
                <div className="font-black text-gray-800 text-base">{drafts.length ? `辨識到 ${drafts.length} 種藥，請逐項核對` : '沒有辨識到藥品'}</div>
                <div className="text-gray-500">方式：{meta.mode}</div>
                {meta.note && <div className="text-amber-700 font-bold">{meta.note}</div>}
                {serverMode && prepRef.current && <button onClick={() => recognize(null, true)} className="mt-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-black text-sm">{/AI/.test(meta.mode) ? '用 AI 再辨識一次' : '辨識得不對？改用 AI 辨識（照片會上傳）'}</button>}
              </div>
            </div>
            {zoom && photo && <img src={photo} alt="處方箋照片放大" className="w-full rounded-xl border border-gray-200" onClick={() => setZoom(false)} />}
            {drafts.length > 0 && (
              <p className="text-xs text-gray-600 bg-blue-50 rounded-xl p-3">辨識結果只填「照片上真的有寫」的內容，找不到的欄位會空著讓你填。每一項都要對照藥袋確認後打勾，才能匯入。</p>
            )}
            {drafts.length === 0 && (
              <p className="text-sm text-gray-600 bg-amber-50 rounded-xl p-3">請把藥名和用法那一區拍清楚再試一次，或改用「新增藥品」手動輸入。</p>
            )}
            {drafts.map((d) => (
              <div key={d.key} className={`rounded-2xl border-2 p-4 space-y-2 ${d.include ? 'border-blue-200 bg-white' : 'border-gray-200 bg-gray-50 opacity-70'}`}>
                <label className="flex items-center gap-2 font-bold text-gray-700">
                  <input type="checkbox" checked={d.include} onChange={() => upd(d.key, { include: !d.include })} className="w-5 h-5" aria-label={`匯入 ${d.name}`} />匯入這一項
                  {d.freqLabel && <span className="ml-auto text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">{d.freqLabel}</span>}
                </label>
                <input className={`${input} font-black`} value={d.name} onChange={(e) => upd(d.key, { name: e.target.value, confirmed: false })} placeholder="藥名" aria-label="藥名" />
                {d.nameEv && d.nameEv !== d.name && <div className="text-xs text-gray-500">照片原文：「{d.nameEv.slice(0, 60)}」</div>}
                {d.fdaOk && (
                  <div className="flex gap-3 items-center bg-emerald-50 border border-emerald-200 rounded-xl p-2">
                    {d.imgUrl && <img src={d.imgUrl} alt={`${d.name}的官方圖片`} onError={hideBrokenImg} className="w-20 h-20 rounded-lg object-cover bg-white shrink-0" />}
                    <div className="min-w-0"><div className="text-xs font-bold text-emerald-800">已對上食藥署資料{d.fdaEn ? `：${d.fdaEn}` : ''}</div><div className="text-sm font-bold text-gray-800">外觀：{d.look || '（資料沒有寫）'}</div><div className="text-xs text-gray-500">{d.licenseNo}</div></div>
                  </div>
                )}
                {(d.fdaCands || []).filter((c) => !(d.fdaOk && c.lic === d.licenseNo && c.look === d.look)).length > 0 && (
                  <div className="space-y-1">
                    <div className="text-xs text-gray-500">{d.fdaOk ? '不是這個？其他可能：' : '食藥署資料裡最像的（點選帶入正確藥名和外觀）：'}</div>
                    {(d.fdaCands || []).filter((c) => !(d.fdaOk && c.lic === d.licenseNo && c.look === d.look)).slice(0, 3).map((c) => (
                      <button key={`${c.lic}${c.look}`} onClick={() => upd(d.key, { ...fdaPatch(c), confirmed: false })} className="w-full text-left flex gap-2 items-center bg-gray-50 rounded-lg p-1.5 border border-gray-200">
                        {c.img ? <img src={c.img} alt="" onError={hideBrokenImg} className="w-10 h-10 rounded object-cover shrink-0" /> : <div className="w-10 h-10 rounded bg-slate-100 shrink-0" />}
                        <div className="min-w-0"><div className="text-sm font-black text-gray-900 leading-tight">{c.zh || c.en}</div><div className="text-xs text-gray-600">{c.look}</div></div>
                      </button>
                    ))}
                  </div>
                )}
                {serverMode && (lookFor === d.key
                  ? <DrugLookPicker name={d.name} onPick={(c) => { upd(d.key, { ...fdaPatch(c), confirmed: false }); setLookFor(null); }} onClose={() => setLookFor(null)} />
                  : <button onClick={() => setLookFor(d.key)} className="text-sm font-bold text-blue-700">🔍 用藥名查食藥署的正確外觀</button>)}
                {meta.cands?.filter((c) => c !== d.name).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 items-center">
                    <span className="text-xs text-gray-500">藥名不對？點選：</span>
                    {meta.cands.filter((c) => c !== d.name).map((c) => (
                      <button key={c} onClick={() => upd(d.key, { name: c, include: true })} className="text-xs bg-gray-100 text-gray-700 rounded-full px-2.5 py-1 font-bold">{c}</button>
                    ))}
                  </div>
                )}
                {(() => {
                  const ex = mergeExisting ? findExisting(d) : null;
                  if (!ex) return existing.has(normName(d.name)) ? <div className="text-xs text-amber-700 font-bold">用藥清單已有同名藥品，匯入會再新增一筆</div> : null;
                  const after = { ...ex, dose: d.dose, slots: SLOTS.map((x) => x.key).filter((k) => d.slots.includes(k)), meal: d.meal };
                  const diff = medDiff(ex, after);
                  return (
                    <div className={`rounded-xl border-2 p-2.5 space-y-1 ${d.asNew ? 'border-gray-200 bg-gray-50' : 'border-amber-300 bg-amber-50'}`}>
                      <div className="text-sm font-black text-amber-900">這個藥之前就有：{ex.name}</div>
                      <div className="text-xs text-gray-700">之前：{(ex.slots || []).length ? `${slotsText(ex.slots)}${ex.meal && ex.meal !== '不限' ? ex.meal : ''}，每次 ${ex.dose || '—'}` : '需要時吃'}{lookShort(ex.look) ? `・外觀：${lookShort(ex.look)}` : ''}{hasStock(ex) ? `・還剩 ${qtyText(ex, ex.stock)}` : ''}</div>
                      {diff ? <div className="text-sm font-black text-red-700">★ 這次用法不一樣：{diff}</div> : <div className="text-xs font-bold text-green-800">用法跟之前一樣</div>}
                      {!d.asNew && <div className="text-xs text-amber-900">匯入時會直接更新原本這一筆（照片、紀錄都保留），不會多一筆。</div>}
                      <label className="flex items-center gap-2 text-xs font-bold text-gray-700"><input type="checkbox" checked={!!d.asNew} onChange={() => upd(d.key, { asNew: !d.asNew })} />不是同一種藥，另外新增一筆</label>
                    </div>
                  );
                })()}
                <div className="grid grid-cols-3 gap-2">
                  <input className={`${input} ${d.dose ? '' : 'border-amber-300 bg-amber-50'}`} value={d.dose} onChange={(e) => upd(d.key, { dose: e.target.value })} placeholder="每次幾顆" aria-label="每次劑量" />
                  <select className={`${input} ${d.meal ? '' : 'border-amber-300 bg-amber-50'}`} value={d.meal} onChange={(e) => upd(d.key, { meal: e.target.value })} aria-label="服用方式">
                    <option value="">請選擇</option>
                    {MEAL_OPTIONS.map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <label className="flex items-center gap-1 text-sm text-gray-600"><input className={input} type="number" min="0" value={d.days || ''} onChange={(e) => upd(d.key, { days: Math.max(0, Number(e.target.value) || 0) })} placeholder="天數" aria-label="天數" />天</label>
                </div>
                {(() => {
                  const u = qtyUnit({ dose: d.dose, name: d.name });
                  const per = parseDoseNum(d.dose) * d.slots.length;
                  const calc = d.days && d.dose && per ? Math.round(per * d.days * 100) / 100 : 0;
                  return (
                    <div className="flex items-center gap-2 text-sm text-gray-700">
                      <span className="font-bold shrink-0">這一袋總共</span>
                      <input className={`${input} w-24`} type="number" min="0" step="any" value={d.total || ''} onChange={(e) => { const t = Math.max(0, Number(e.target.value) || 0); upd(d.key, { total: t, days: t && per ? Math.floor(t / per) : d.days }); }} placeholder={calc ? String(calc) : '數量'} aria-label="這一袋總量" />
                      <span className="shrink-0">{u}</span>
                      {(d.total || calc) && per ? <span className="text-xs text-gray-500">約可以吃 {Math.floor((d.total || calc) / per)} 天{!d.total ? '（照天數算）' : ''}</span> : null}
                    </div>
                  );
                })()}
                <div className="grid grid-cols-4 gap-2">
                  {SLOTS.map((s) => (
                    <button key={s.key} onClick={() => toggleSlot(d, s.key)} className={`py-2 rounded-xl font-bold border-2 text-sm ${d.slots.includes(s.key) ? `${s.solid} text-white border-transparent` : 'bg-white text-gray-500 border-gray-200'}`}>{s.label}</button>
                  ))}
                </div>
                {d.useEv && <div className="text-xs text-gray-500">用法原文：「{d.useEv.slice(0, 80)}」</div>}
                <label className="block"><span className="text-xs font-bold text-gray-600">外觀</span><input className={input} value={d.look || ''} onChange={(e) => upd(d.key, { look: e.target.value, confirmed: false })} placeholder="例：白色圓形錠（對照藥袋上的藥品外觀）" aria-label="外觀" /></label>
                <label className="block"><span className="text-xs font-bold text-gray-600">注意事項</span><textarea className={input} rows={2} value={d.notes || ''} onChange={(e) => upd(d.key, { notes: e.target.value, confirmed: false })} placeholder="例：起身動作放慢" aria-label="注意事項" /></label>
                {d.indication && <div className="text-xs text-gray-500">用途：{d.indication}</div>}
                {d.warns.length > 0 && (
                  <div className="text-xs text-amber-800 bg-amber-50 rounded-lg p-2 space-y-0.5">{d.warns.map((w) => <div key={w}>・{w}</div>)}</div>
                )}
                {d.include && (
                  <label className={`flex items-center gap-2 rounded-xl p-2.5 font-bold text-sm ${d.confirmed ? 'bg-green-50 text-green-800' : 'bg-gray-100 text-gray-700'}`}>
                    <input type="checkbox" checked={d.confirmed} onChange={() => upd(d.key, { confirmed: !d.confirmed })} className="w-5 h-5" aria-label={`已核對 ${d.name}`} />我已對照藥袋，確認藥名、用法、外觀都正確
                  </label>
                )}
              </div>
            ))}
            {meta.text && (
              <details className="bg-gray-50 rounded-xl p-3">
                <summary className="text-sm font-bold text-gray-600 cursor-pointer">看辨識到的原始文字</summary>
                <pre className="mt-2 text-xs text-gray-600 whitespace-pre-wrap max-h-40 overflow-y-auto">{meta.text}</pre>
              </details>
            )}
            <p className="text-xs text-gray-500">辨識可能出錯，請對照處方箋或藥袋確認藥名、劑量和時段。填了天數的藥，吃完最後一天就會自動停止提醒。</p>
            {blocked.length > 0 && <div className="text-sm text-red-600 font-bold">有 {blocked.length} 項還沒填完藥名、劑量、時段或飯前飯後</div>}
            {unconfirmed.length > 0 && <div className="text-sm text-amber-700 font-bold">還有 {unconfirmed.length} 項沒打勾確認</div>}
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => { setStage('pick'); setDrafts([]); }} className="bg-gray-100 text-gray-700 font-black py-3.5 rounded-2xl">重新拍</button>
              <button onClick={doImport} disabled={!ready.length} className="bg-blue-600 disabled:bg-gray-300 text-white font-black py-3.5 rounded-2xl">匯入 {ready.length} 種藥</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

if (typeof window !== 'undefined') window.__medcareRx = { parseRxText, toRxDraft, freqToSlots, fromAI, supportRatio };

// 藥品照片：縮成 256px 小圖，跟其他資料一起加密（伺服器看不到）
const makeMedPhoto = async (file) => {
  const img = await loadImg(await readAsDataURL(file));
  const k = Math.min(1, 640 / Math.max(img.width, img.height));   // 夠清楚，點開放大才看得到刻字
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
};
// 藥品圖片：點一下全螢幕放大（zoom={false} 用在「點照片換照片」的地方）
const MedThumb = ({ med, size = 'w-12 h-12', zoom = true, placeholder = true }) => {
  const src = medImg(med);
  if (!src) return placeholder ? <div className={`${size} rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center shrink-0`}><PillIcon className="w-1/2 h-1/2" /></div> : null;
  const img = <img src={src} onError={hideBrokenImg} alt={`${med.name}的照片`} className={`${size} block rounded-xl object-cover bg-white shrink-0 border border-gray-200`} />;
  if (!zoom) return img;
  return (
    <span role="button" tabIndex={0} aria-label={`放大看${med.name}的外觀`} onClick={(e) => { e.stopPropagation(); e.preventDefault(); openZoom(med); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); openZoom(med); } }} className="relative shrink-0 self-start cursor-zoom-in block">
      {img}
      <span className="absolute bottom-1 right-1 bg-black/55 text-white rounded-md p-0.5 pointer-events-none"><SearchIcon className="w-3.5 h-3.5" /></span>
    </span>
  );
};
// 全螢幕看藥品圖片：兩指撐開、按＋－、點兩下都可以放大
const zoomBus = { open: null };
const openZoom = (med) => zoomBus.open?.(med);
const ZoomHost = () => {
  const [m, setM] = useState(null);
  const [k, setK] = useState(1);
  const pinch = useRef(null);
  const box = useRef(null);
  const center = useRef({ x: 0.5, y: 0.5 });
  // 放大縮小時保持畫面中心不跑掉
  useEffect(() => {
    const el = box.current; if (!el) return;
    el.scrollLeft = center.current.x * el.scrollWidth - el.clientWidth / 2;
    el.scrollTop = center.current.y * el.scrollHeight - el.clientHeight / 2;
  }, [k]);
  const zoomTo = (v) => {
    const el = box.current;
    if (el && el.scrollWidth) center.current = { x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight };
    setK(Math.max(1, Math.min(6, v)));
  };
  useEffect(() => { zoomBus.open = (x) => { setK(1); setM(x); }; return () => { zoomBus.open = null; }; }, []);
  useEffect(() => {
    if (!m) return undefined;
    const f = (e) => { if (e.key === 'Escape') setM(null); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [m]);
  if (!m) return null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const btn = 'w-12 h-12 rounded-xl bg-white/15 text-white text-2xl font-black flex items-center justify-center shrink-0';
  return (
    <div role="dialog" aria-label={`${m.name}的照片`} className="fixed inset-0 z-[90] flex flex-col" style={{ background: '#000' }}>
      <div className="flex items-center gap-2 p-3">
        <div className="flex-1 min-w-0 text-white font-black text-lg leading-tight">{m.name}</div>
        <button onClick={() => zoomTo(k / 1.5)} className={btn} aria-label="縮小">－</button>
        <button onClick={() => zoomTo(k * 1.5)} className={btn} aria-label="放大">＋</button>
        <button onClick={() => setM(null)} className={btn} aria-label="關閉"><XIcon className="w-7 h-7" /></button>
      </div>
      <div
        ref={box}
        className="flex-1 overflow-auto"
        style={{ touchAction: 'pan-x pan-y' }}
        onDoubleClick={() => zoomTo(k > 1 ? 1 : 2.5)}
        onTouchStart={(e) => { if (e.touches.length === 2) pinch.current = { d: dist(e.touches), k }; }}
        onTouchMove={(e) => { if (e.touches.length === 2 && pinch.current) zoomTo(pinch.current.k * (dist(e.touches) / pinch.current.d)); }}
        onTouchEnd={(e) => { if (e.touches.length < 2) pinch.current = null; }}
      >
        <div style={{ width: `${k * 100}%`, minHeight: '100%' }} className="flex items-center justify-center">
          <img src={medImg(m)} alt={`${m.name}的照片`} draggable={false} className="w-full h-auto select-none bg-white" />
        </div>
      </div>
      {m.look && <div className="px-4 py-3 text-white text-xl font-bold bg-white/10">外觀：{m.look}</div>}
      <div className="text-center text-white/60 text-sm py-2">兩指撐開或按＋放大，點兩下可以切換大小</div>
    </div>
  );
};
// camera：直接開相機；不加就是讓手機選「相機或相簿／檔案」（上傳圖片）
const PhotoPick = ({ onPick, className, children, camera = false }) => (
  <label className={className}>
    {children}
    <input type="file" accept="image/*" {...(camera ? { capture: 'environment' } : {})} className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { onPick(await makeMedPhoto(f)); } catch (err) { console.warn('照片讀不到', err); } }} />
  </label>
);

const MedEditor = ({ med, onSave, onClose }) => {
  // 沒填過用途、注意事項的藥：打開時先帶入建議（要家屬確認才給長輩看）
  const [m, setM] = useState(() => {
    if (med.indication || (med.cautions || []).length || med.infoOk) return med;
    const g = suggestMedInfo(med);
    return { ...med, indication: g.indication, cautions: g.cautions };
  });
  const [avoidText, setAvoidText] = useState(() => (med.indication || (med.cautions || []).length || med.infoOk ? med.avoid || [] : suggestMedInfo(med).avoid).join('、'));
  const [cautionText, setCautionText] = useState(() => (m.cautions || []).join('\n'));
  const sug = suggestMedInfo(m);
  const applySug = () => { set('indication', m.indication || sug.indication); setCautionText([...new Set([...cautionText.split('\n').map((x) => x.trim()).filter(Boolean), ...sug.cautions])].join('\n')); setAvoidText([...new Set([...avoidText.split(/[、,，\s]+/).filter(Boolean), ...sug.avoid])].join('、')); };
  const [lookOpen, setLookOpen] = useState(false);
  const [fdaNote, setFdaNote] = useState('');
  const set = (k, v) => setM((p) => ({ ...p, [k]: v }));
  const toggleSlot = (k) => set('slots', m.slots.includes(k) ? m.slots.filter((x) => x !== k) : [...m.slots, k]);
  const save = () => {
    if (!m.name.trim() || !m.slots.length) return;
    onSave({ ...m, name: m.name.trim(), avoid: avoidText.split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean), cautions: cautionText.split('\n').map((s) => s.trim()).filter(Boolean) });
  };
  const input = 'w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 focus:border-blue-500 outline-none';
  return (
    <div className="fixed inset-0 z-50 bg-gray-900/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-lg rounded-t-[2rem] sm:rounded-[2rem] p-6 max-h-[92vh] overflow-y-auto space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center">
          <h3 className="text-xl font-black">{med.name ? '編輯藥品' : '新增藥品'}</h3>
          <button onClick={onClose} className="p-2 rounded-xl bg-gray-100" aria-label="關閉"><XIcon /></button>
        </div>
        <label className="block"><span className="font-bold text-gray-700">藥名 *</span><input className={input} value={m.name} onChange={(e) => set('name', e.target.value)} placeholder="例：脈優錠" /></label>
        <label className="block"><span className="font-bold text-gray-700">每次劑量</span><input className={input} value={m.dose} onChange={(e) => set('dose', e.target.value)} /></label>
        <div>
          <span className="font-bold text-gray-700">服用時機</span>
          <div className="grid grid-cols-4 gap-2 mt-1">
            {[['飯前', 'pre'], ['隨餐', 'with'], ['飯後', 'post'], ['不限', '']].map(([o, k]) => {
              const on = (m.meal === '睡前' ? '不限' : m.meal) === o;
              return <button key={o} type="button" onClick={() => set('meal', o)} className={`py-2.5 rounded-xl font-bold border-2 ${on ? (k ? `${phaseOf(k).solid} border-transparent` : 'bg-gray-700 text-white border-transparent') : 'bg-white text-gray-500 border-gray-200'}`}>{o}</button>;
            })}
          </div>
          <p className="text-xs text-gray-500 mt-1">照藥袋寫的選。同一餐有不同時機的藥，藥盒那一格要放小藥杯分開（飯前在最前面）。「不限」會跟這一餐最後一次一起提醒。</p>
        </div>
        <div>
          <span className="font-bold text-gray-700">服用時段 *</span>
          <div className="grid grid-cols-4 gap-2 mt-1">
            {SLOTS.map((s) => (
              <button key={s.key} onClick={() => toggleSlot(s.key)} className={`py-2.5 rounded-xl font-bold border-2 ${m.slots.includes(s.key) ? `${s.solid} text-white border-transparent` : 'bg-white text-gray-500 border-gray-200'}`}>{s.label}</button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between bg-blue-50 rounded-xl p-3">
          <span className="font-bold text-blue-800 flex items-center gap-2"><WaterIcon className="w-5 h-5" />提醒配水吃</span>
          <ToggleSwitch checked={m.withWater} onChange={() => set('withWater', !m.withWater)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="font-bold text-gray-700">目前剩幾顆（選填）</span><input type="number" min="0" step="0.5" className={input} value={hasStock(m) ? m.stock : ''} onChange={(e) => set('stock', e.target.value === '' ? '' : Number(e.target.value))} placeholder="記了才會提醒補藥" /></label>
          <label className="block"><span className="font-bold text-gray-700">下次領藥日（慢箋）</span><input type="date" className={input} value={m.nextPickup || ''} onChange={(e) => set('nextPickup', e.target.value)} /></label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="font-bold text-gray-700">開始日期（選填）</span><input type="date" className={input} value={m.startDate || ''} onChange={(e) => set('startDate', e.target.value)} /></label>
          <label className="block"><span className="font-bold text-gray-700">最後一天（選填）</span><input type="date" className={input} value={m.endDate || ''} onChange={(e) => set('endDate', e.target.value)} /></label>
        </div>
        <label className="block"><span className="font-bold text-gray-700 flex justify-between items-center">外觀（選填）{m.look && <button type="button" onClick={(e) => { e.preventDefault(); set('look', ''); }} className="text-sm font-bold text-red-600">清除外觀</button>}</span><input className={input} value={m.look || ''} onChange={(e) => set('look', e.target.value)} placeholder="例：白色圓形錠、刻字 AML 5" /></label>
        {lookOpen
          ? <DrugLookPicker name={m.name} onPick={(c) => {
            const cur = { ...m, cautions: cautionText.split('\n').map((x) => x.trim()).filter(Boolean), avoid: avoidText.split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean) };
            const f = fdaInfoFill(cur, c);
            setM((p) => ({ ...p, look: c.look || p.look, imgUrl: c.img || '', licenseNo: c.lic || p.licenseNo, indication: f.indication, ingredient: f.ingredient, infoOk: false }));
            setCautionText(f.cautions.join('\n')); setAvoidText(f.avoid.join('、'));
            setFdaNote(c.ind || f.cautions.length || f.avoid.length ? `已帶入：${[c.ind && '用途（食藥署許可證的適應症）', c.ing && '主成分', (f.cautions.length || f.avoid.length) && '依成分的一般注意事項、不可併用'].filter(Boolean).join('、')}。請對照藥袋確認，再勾下面的確認框。` : '這個藥在食藥署資料裡沒有適應症，用途請照藥袋填。');
            setLookOpen(false);
          }} onClose={() => setLookOpen(false)} />
          : <button type="button" onClick={() => setLookOpen(true)} className="text-sm font-bold text-blue-700">🔍 用藥名查食藥署的正確外觀和圖片</button>}
        {fdaNote && <div className="text-sm font-bold text-teal-800 bg-teal-50 rounded-xl px-3 py-2">{fdaNote}</div>}
        {m.imgUrl && !m.photo && <div className="text-xs text-gray-500">目前顯示食藥署的官方圖片；拍了自己的照片會優先顯示自己的。<button type="button" onClick={() => set('imgUrl', '')} className="ml-2 underline">不要官方圖片</button></div>}
        <div>
          <span className="font-bold text-gray-700">藥品照片（選填，補藥和長輩找藥時會顯示）</span>
          <div className="flex items-center gap-3 mt-1">
            <MedThumb med={m} size="w-20 h-20" />
            <div className="flex-1 grid grid-cols-2 gap-2">
              <PhotoPick camera onPick={(url) => set('photo', url)} className="text-center bg-blue-50 text-blue-700 font-black py-3 rounded-xl cursor-pointer">📷 拍照</PhotoPick>
              <PhotoPick onPick={(url) => set('photo', url)} className="text-center bg-blue-50 text-blue-700 font-black py-3 rounded-xl cursor-pointer">🖼 上傳圖片</PhotoPick>
            </div>
            {(m.photo || m.imgUrl) && <button type="button" onClick={() => (m.photo ? set('photo', '') : set('imgUrl', ''))} className="px-3 py-3 rounded-xl bg-red-50 text-red-700 font-bold text-sm" aria-label="刪除藥品圖片">刪除{m.photo ? '照片' : '圖片'}</button>}
          </div>
        </div>
        <div className="bg-teal-50 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-teal-900">用途和注意事項</span>
            {sug.cls && <button type="button" onClick={applySug} className="text-xs font-bold text-teal-800 bg-white rounded-lg px-2 py-1 border border-teal-200">帶入{sug.cls}的建議</button>}
          </div>
          <label className="block"><span className="font-bold text-gray-700 text-sm">用途（適應症）</span><input className={input} value={m.indication || ''} onChange={(e) => { set('indication', e.target.value); set('infoOk', false); }} placeholder="例：控制血壓、預防血液凝集" /></label>
          <label className="block"><span className="font-bold text-gray-700 text-sm">注意事項（一行一項）</span><textarea className={input} rows={3} value={cautionText} onChange={(e) => { setCautionText(e.target.value); set('infoOk', false); }} placeholder={'例：降血壓藥：每天量血壓\n起身動作放慢'} /></label>
          {sug.cls && <p className="text-xs text-teal-800">依藥名、成分判斷是「{sug.cls}」，上面是一般性的提醒，請對照藥袋或問藥師確認。</p>}
          <label className="flex items-start gap-2 bg-white rounded-xl p-2.5 border-2 border-teal-200 cursor-pointer">
            <input type="checkbox" className="mt-1 w-5 h-5" checked={!!m.infoOk} onChange={(e) => set('infoOk', e.target.checked)} />
            <span className="font-bold text-teal-900 text-sm">我確認用途、注意事項和不可併用都正確，<b>顯示在長輩畫面</b>給長輩參考</span>
          </label>
        </div>
        <label className="block"><span className="font-bold text-gray-700">不可併用（用頓號分隔）</span><input className={input} value={avoidText} onChange={(e) => { setAvoidText(e.target.value); set('infoOk', false); }} placeholder="例：葡萄柚、酒、牛奶" /></label>
        <label className="block"><span className="font-bold text-gray-700">其他注意事項</span><textarea className={input} rows={2} value={m.notes} onChange={(e) => set('notes', e.target.value)} placeholder="例：起身動作放慢" /></label>
        <details className="bg-gray-50 rounded-xl p-3">
          <summary className="font-bold text-gray-600 cursor-pointer">食藥署資料（選填）</summary>
          <div className="space-y-2 mt-2">
            <input className={input} value={m.licenseNo} onChange={(e) => set('licenseNo', e.target.value)} placeholder="許可證字號" />
            <input className={input} value={m.ingredient} onChange={(e) => set('ingredient', e.target.value)} placeholder="主成分" />
            <input className={input} value={m.insertUrl} onChange={(e) => set('insertUrl', e.target.value)} placeholder="仿單連結" />
          </div>
        </details>
        <p className="text-xs text-gray-400">注意事項請依醫師、藥師指示或仿單內容填寫。</p>
        <button onClick={save} disabled={!m.name.trim() || !m.slots.length} className="w-full bg-blue-600 disabled:bg-gray-300 text-white font-black text-lg py-3.5 rounded-2xl">儲存</button>
      </div>
    </div>
  );
};

// 家屬「補藥」：記錄這次補了幾顆、下次領藥日
// 家屬總覽：點某個時段，看這一餐要吃哪些藥
const SlotMedsDialog = ({ slotKey, data, onClose, onEdit, onRefill, onGoMeds, onAsk }) => {
  const s = slotOf(slotKey);
  const doses = dosesForSlot(data, slotKey);
  const meds = doses.flatMap((x) => x.meds);
  const conflicts = findConflicts(meds);
  const st = slotStatus(data, slotKey);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const medCard = (m, cls) => (
    <div key={m.id} className={`rounded-2xl p-3 border-2 ${cls}`}>
      <div className="flex gap-3">
        <MedThumb med={m} size="w-24 h-24" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-lg font-black text-gray-900 leading-snug">{m.name}</div>
            <div className="font-bold text-gray-600 shrink-0">{m.dose}</div>
          </div>
          <UseLine med={m} className="text-sm font-bold text-teal-800 leading-snug mt-1" />
          <div className="-mt-1"><MedTags med={m} /></div>{lookShort(m.look) && <div className="text-sm font-bold text-gray-700 leading-snug">外觀：{lookShort(m.look)}</div>}<MedInfo med={m} noUse />
        </div>
      </div>
      {m.notes && <div className="text-sm text-gray-700 mt-1.5 leading-snug">{m.notes}</div>}
      <div className="flex flex-wrap items-center gap-2 mt-2 text-sm">
        {hasStock(m)
          ? <span className="font-bold text-gray-700">剩 {qtyText(m, m.stock)}{medPerDay(m) ? `（約 ${stockDaysLeft(m)} 天份）` : ''}</span>
          : <span className="text-gray-400">未記錄數量</span>}
        {m.endDate && <span className="text-blue-600 font-bold">吃到 {mdText(m.endDate)}</span>}
        <span className="flex-1" />
        <button onClick={() => onRefill(m)} className="px-2.5 py-1 rounded-lg bg-yellow-100 text-yellow-900 font-bold">補藥</button>
        {onAsk && <button onClick={() => onAsk(m)} className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold flex items-center gap-1"><SearchIcon className="w-4 h-4" />查詢</button>}
        <button onClick={() => onEdit(m)} className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-700 font-bold flex items-center gap-1"><EditIcon className="w-4 h-4" />編輯</button>
      </div>
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 bg-gray-900/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div role="dialog" aria-label={`${s.label}的藥`} className="bg-white w-full max-w-lg rounded-t-[2rem] sm:rounded-[2rem] p-6 space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-start gap-3">
          <div>
            <h3 className={`text-2xl font-black ${s.text}`}>{s.label}的藥</h3>
            <div className="flex items-center gap-2 mt-1 text-sm text-gray-500 font-bold flex-wrap">
              <span>{MEAL_NAME[slotKey] ? `${MEAL_NAME[slotKey]}時間` : '提醒時間'} {data.settings.slots[slotKey]}</span>
              <StatusBadge status={st} />
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl bg-gray-100 text-gray-600 shrink-0" aria-label="關閉"><XIcon className="w-5 h-5" /></button>
        </div>

        {doses.length === 0 ? (
          <div className="text-center py-6 space-y-3">
            <div className="text-gray-500 font-bold">今天{s.label}沒有排藥，所以不會提醒。</div>
            <button onClick={onGoMeds} className="px-4 py-2 rounded-xl bg-blue-50 text-blue-700 font-bold">到「藥品」頁設定</button>
          </div>
        ) : (
          <>
            {doses.length > 1 && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-sm">
                <div className="font-black text-slate-800">🧩 擺藥：{s.label}格{cupPlan(doses)}</div>
                <div className="flex gap-1.5 mt-2">
                  {doses.map((x) => <div key={x.key} className={`flex-1 text-center rounded-lg py-1.5 font-black ${phaseOf(x.phase).solid}`}>{cupWhere(x).replace('那一杯', '')}<br />{phaseOf(x.phase).label}</div>)}
                </div>
                <div className="text-slate-600 mt-1.5">最前面靠近長輩，照時間一杯一杯吃。</div>
              </div>
            )}
            <div className="text-sm font-bold text-gray-600">共 {meds.length} 種藥</div>
            <div className="space-y-4">
              {doses.map((x) => {
                const p = phaseOf(x.phase);
                const dst = doseStatus(data, x);
                const rec = doseRec(data.logs, dateKey(), x);
                return (
                  <div key={x.key} className="space-y-2">
                    {p && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <PhaseChip phase={x.phase} />
                        <span className="font-black text-gray-800">{x.time} 提醒</span>
                        {x.count > 1 && <span className="text-sm text-gray-500 font-bold">{cupWhere(x)}</span>}
                        {doses.length > 1 && <StatusBadge status={doseBadge(data, x)} />}
                        {rec?.status === 'taken' && <span className="text-sm text-gray-500">{fmtTime(rec.at)} 吃的{takenNote(rec)}</span>}
                      </div>
                    )}
                    {!p && (
                      <div className="flex items-center gap-2 text-sm font-bold text-gray-600">{x.time} 提醒{rec?.status === 'taken' && <span className="text-gray-500 font-normal">{fmtTime(rec.at)} 吃的{takenNote(rec)}</span>}</div>
                    )}
                    {x.meds.map((m) => medCard(m, p ? p.card : s.card))}
                  </div>
                );
              })}
            </div>
            {conflicts.length > 0 && (
              <div className="bg-yellow-100 text-yellow-900 rounded-2xl p-3 font-bold flex gap-2"><WarningIcon className="w-6 h-6 shrink-0" /><div>{conflicts.map((c) => <div key={c}>{c}</div>)}</div></div>
            )}
          </>
        )}
        <button onClick={onClose} className="w-full py-3 rounded-2xl bg-gray-100 text-gray-700 font-black">關閉</button>
      </div>
    </div>
  );
};

const RefillDialog = ({ med, onSave, onClose }) => {
  const perDay = medPerDay(med);
  const [add, setAdd] = useState(perDay ? String(Math.round(perDay * 28 * 100) / 100) : '');
  const [setTo, setSetTo] = useState('');
  const [pickup, setPickup] = useState(med.nextPickup ? shiftDay(med.nextPickup, 28) : '');
  const cur = hasStock(med) ? Number(med.stock) : 0;
  const next = setTo !== '' ? Number(setTo) : cur + (Number(add) || 0);
  const input = 'w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 focus:border-blue-500 outline-none';
  return (
    <div className="fixed inset-0 z-50 bg-gray-900/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-lg rounded-t-[2rem] sm:rounded-[2rem] p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center">
          <h3 className="text-xl font-black">補藥：{med.name}</h3>
          <button onClick={onClose} className="p-2 rounded-xl bg-gray-100" aria-label="關閉"><XIcon /></button>
        </div>
        <div className="text-sm text-gray-600">目前記錄剩 <b>{hasStock(med) ? fmtQty(cur) : '—'}</b> {qtyUnit(med)}{perDay ? `（每天吃 ${qtyText(med, perDay)}）` : ''}</div>
        <label className="block"><span className="font-bold text-gray-700">這次補了幾顆</span>
          <input className={input} type="number" min="0" step="0.5" value={add} onChange={(e) => { setAdd(e.target.value); setSetTo(''); }} aria-label="這次補了幾顆" />
        </label>
        <label className="block"><span className="font-bold text-gray-700">或直接點數：現在實際剩幾顆（選填）</span>
          <input className={input} type="number" min="0" step="0.5" value={setTo} onChange={(e) => setSetTo(e.target.value)} placeholder="不填就用上面的加總" aria-label="實際剩幾顆" />
        </label>
        <label className="block"><span className="font-bold text-gray-700">下次領藥日（慢箋，選填）</span>
          <input className={input} type="date" value={pickup} onChange={(e) => setPickup(e.target.value)} aria-label="下次領藥日" />
        </label>
        <div className="bg-blue-50 rounded-xl p-3 text-blue-800 font-bold">補完後剩 {qtyText(med, next)}{perDay ? `，約 ${Math.floor(next / perDay)} 天份` : ''}</div>
        <button onClick={() => onSave({ stock: Math.max(0, next), nextPickup: pickup || med.nextPickup || '' }, cur, next)} className="w-full bg-blue-600 text-white font-black text-lg py-3.5 rounded-2xl">儲存</button>
      </div>
    </div>
  );
};

// 家屬看到的「需要補藥」清單
const RefillPanel = ({ items, onRefillMed, onPillboxDone, onStart, compact = false }) => {
  if (!items.length) return null;
  return (
    <div className="rounded-[1.5rem] p-5 bg-yellow-100 border-2 border-yellow-300">
      <h2 className="text-lg font-black text-yellow-900 flex items-center gap-2"><PillIcon className="w-6 h-6" />需要補藥（{items.length}）</h2>
      <ul className="mt-2 space-y-2">
        {items.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-3 bg-white rounded-xl p-3">
            <span className="font-bold text-gray-800 text-sm">{r.text}</span>
            {r.type === 'pillbox'
              ? <button onClick={onPillboxDone} className="shrink-0 px-3 py-1.5 rounded-lg bg-yellow-400 text-yellow-900 font-black text-sm">我補好藥盒了</button>
              : <button onClick={() => onRefillMed(r.medId)} className="shrink-0 px-3 py-1.5 rounded-lg bg-yellow-400 text-yellow-900 font-black text-sm">{r.type === 'pickup' ? '已領藥' : '補藥'}</button>}
          </li>
        ))}
      </ul>
      {onStart && <button onClick={onStart} className="mt-3 w-full bg-yellow-400 text-yellow-900 font-black py-2.5 rounded-xl">開始補藥流程（分格、更新藥量、通知家人）</button>}
      {!compact && <p className="text-xs text-yellow-800 mt-2">長輩的藥盒補藥燈會閃，補好後就會熄滅。</p>}
    </div>
  );
};

const EVENT_TEXT = {
  assist_applied: (e) => e.message || '已套用專業人員的設定',
  taken: (e) => `${keyLabel(e.slot)}的藥${e.timing === 'late' ? `已晚吃（晚了 ${minText(e.offMin)}）` : e.timing === 'early' ? `已提早吃（早了 ${minText(e.offMin)}）` : '已服用'}${e.source === 'arduino' ? '（實體按鈕）' : e.source === 'pillbox' ? '（藥盒感測）' : ''}`,
  late: (e) => `${keyLabel(e.slot)}的藥時間已到，尚未服用`,
  missed: (e) => `${keyLabel(e.slot)}的藥漏服`,
  call: (e) => `已送出提醒：「${e.message}」`,
  call_ack: (e) => `長輩已確認提醒：「${e.message}」`,
  refill: (e) => `需要補藥：${e.message}`,
  refill_done: (e) => `已補藥：${e.message}`,
};
const EVENT_STYLE = { assist_applied: 'bg-slate-500', taken: 'bg-green-500', late: 'bg-orange-400', missed: 'bg-red-500', call: 'bg-blue-500', call_ack: 'bg-emerald-500', refill: 'bg-yellow-400', refill_done: 'bg-green-500' };

// ---------- 補藥流程（第三階段 C-1）：核對藥品 → 選分法 → 分格建議（格號 1、2、3…）→ 一包一包放 → 更新藥量、LINE 通知家人 ----------
// 分法：A 整袋放（藥不拿出來，整袋按時間放進編號的格子）／B 拆開分格（拿出來分成「第幾天・哪個時段」一格一格）／混合
// 藥盒：沒有藥盒、直立式藥盒（＝A）、7 格藥盒（一天一格）、28 格藥盒（7 天 × 早中晚睡前）
const REFILL_BOX = [
  { k: 'none', label: '沒有藥盒', sub: '用盒子、籃子、夾鏈袋或小杯分' },
  { k: 'rack', label: '直立式藥盒', sub: '藥袋整袋直立放' },
  { k: '7', label: '7 格藥盒', sub: '一天一格' },
  { k: '28', label: '28 格藥盒', sub: '7 天 × 早中晚睡前' },
  { k: 'custom', label: '其他藥盒', sub: '照藥盒、填有幾格（例如 4 格）' },
  { k: 'wifi', label: 'Wi-Fi 智慧藥盒', sub: '照藥盒的排和格分，到時間那一格會亮' },
];
// 28 格藥盒：一排一天（週日～週六）、每排早／中／晚／睡前 4 格 → 格子位置固定，跟 Wi-Fi 藥盒一樣照位置排
const BOX28 = { rows: [0, 1, 2, 3, 4, 5, 6], cols: [{ slot: 'morning', ph: '' }, { slot: 'noon', ph: '' }, { slot: 'evening', ph: '' }, { slot: 'bedtime', ph: '' }], front: false };
// 這次補藥用的「固定位置」藥盒（Wi-Fi 藥盒、28 格藥盒）；一格放好幾天的量時不照位置
const fixedBoxOf = (o) => (o?.box === 'wifi' && o.wbox ? o.wbox : o?.box === '28' && !o.stack ? BOX28 : null);
// 固定位置的格子叫什麼：週日 早上、週一 午前…
const boxCellName = (c) => (c?.box === undefined || !c.date ? '' : `${BOX_DAYS[weekdayOf(c.date)]} ${c.phase ? colLabel({ slot: c.slot, ph: c.phase }) : slotOf(c.slot).label}`);
// 長輩畫面：打開哪幾格（固定位置的藥盒說「週日 早上」那一格，其他說第幾格）
const refillOpenText = (data, nos) => {
  const cs = data.refillPlan?.cells || [];
  const idx = daysBetween(data.refillPlan?.start || dateKey(), dateKey()) + 1;
  return `打開${nos.map((n) => { const c = cs.find((x) => x.no === n && (x.box === undefined || x.day === idx)) || cs.find((x) => x.no === n); const nm = boxCellName(c); return nm ? `「${nm}」那一格` : `第 ${n} 格`; }).join('、')}`;
};
// 藥盒最多幾格（沒有藥盒、直立式不限）
const boxCapacity = (o) => (o.box === '7' ? 7 : o.box === '28' ? 28 : o.box === 'custom' ? Math.max(1, Number(o.boxCells) || 0) : Infinity);
// Wi-Fi 智慧藥盒：第 r 排（一天）第 c 格的號碼＝r × 每排格數 ＋ c ＋ 1（跟藥盒燈號的格子編號一樣，只是從 1 數）
const weekdayOf = (day) => new Date(`${day}T00:00:00`).getDay();
// 補藥這幾天，哪幾天藥盒沒有那一排（例如藥盒只排了週日、週一）
const wifiUncoveredDays = (o, start) => Array.from({ length: o.days || 0 }, (_, i) => shiftDay(start, i)).filter((day) => !(o.wbox?.rows || []).includes(weekdayOf(day)));
// 不適合拆出來拆開分的藥：回傳原因
const bagReason = (m) => {
  const t = `${m.name || ''} ${m.dose || ''} ${m.notes || ''} ${m.look || ''}`;
  if (/冷藏|冰箱|2\s*[-~～]\s*8\s*°?\s*C/i.test(t)) return { why: '要冷藏，放冰箱', fridge: true };
  if (/藥水|糖漿|懸液|口服液|內服液|\bBM\b|毫升|\d\s*(ml|mL|c\.?c\.?)\b/.test(t)) return { why: '藥水不能拆出來分' };
  if (/藥粉|散劑|粉劑|粉包|顆粒劑/.test(t)) return { why: '藥粉不適合拆出來分' };
  if (/吸入|噴劑|噴霧/.test(t)) return { why: '吸入劑、噴劑留原包裝' };
  if (/注射|針劑|胰島素|筆型/.test(t)) return { why: '針劑留原包裝' };
  if (/外用|藥膏|乳膏|軟膏|貼片|眼藥|滴耳|滴鼻|塞劑|栓劑|漱口/.test(t)) return { why: '外用藥留原包裝' };
  if (/舌下/.test(t)) return { why: '舌下錠要避光防潮，留原包裝' };
  if (/避光|防潮|吸濕|勿剝|勿拆|不可剝|鋁箔/.test(t)) return { why: '說明寫要避光防潮，留原包裝' };
  if (!(m.slots || []).length || /需要時|必要時|PRN|疼痛時|發燒時|睡不著時/i.test(t)) return { why: '需要時才吃，每天不一定吃', prn: true };
  if (/依指示調整|依醫囑調整|抽血|INR|warfarin|可化凝|可邁丁/i.test(t)) return { why: '劑量常調整，分好也常要改' };
  return null;
};
// 依需求建議每一種藥「整袋放」或「拆開分」
const recommendRefill = (meds, o) => {
  const per = {}; const reasons = {}; const orals = [];
  meds.forEach((m) => { const b = bagReason(m); if (b) { per[m.id] = 'bag'; reasons[m.id] = b.why; } else orals.push(m); });
  const times = new Set(orals.flatMap((m) => m.slots || [])).size;
  let mode = 'split'; let why = '';
  if (o.box === 'rack') { mode = 'bag'; why = '直立式藥盒是整袋放，不用拆藥'; }
  else if (o.box === '7' || o.box === '28' || o.box === 'custom' || o.box === 'wifi') { mode = 'split'; why = '藥盒要把藥拿出來分格'; }
  else if (o.prepacked) { mode = 'bag'; why = '診所已經按時間分好藥包，不用拆，按時間排好就好'; }
  else if (o.confuse) { mode = 'split'; why = '長輩容易搞混：打開一格就是一次的量'; }
  else if (orals.length >= 5 && times >= 2) { mode = 'split'; why = `口服藥 ${orals.length} 種、一天 ${times} 次，拆開分比較不會拿錯`; }
  else if (orals.length <= 3 && times <= 2) { mode = 'bag'; why = `藥只有 ${orals.length} 種、一天 ${times} 次，分藥反而多一道工`; }
  else { mode = 'split'; why = `口服藥 ${orals.length} 種，拆開分比較不會拿錯`; }
  orals.forEach((m) => { per[m.id] = mode; reasons[m.id] = why; });
  return { per, reasons, why };
};
const methodOf = (per, ids) => { const v = new Set(ids.map((id) => per[id])); return v.size > 1 ? 'mix' : v.has('split') ? 'B' : 'A'; };
const METHOD_TEXT = { A: '整袋放（藥不拆開）', B: '拆開分格', mix: '有些拆開分格、有些整袋放', N: '沒有藥盒（藥放在原本的藥袋）' };
const slotsText = (slots) => SLOTS.filter((s) => (slots || []).includes(s.key)).map((s) => s.label).join('、');
const noMedDates = (m) => ({ ...m, startDate: '', endDate: '' });

// 排出編號的格子：拆開分的格子在前（第 1 天早上＝格 1…），整袋放的接在後面
const buildRefillCells = (meds, per, o, settings, start = dateKey()) => {
  const split = meds.filter((m) => per[m.id] === 'split' && (m.slots || []).length);
  const bags = meds.filter((m) => !split.includes(m));
  const cells = []; let no = 0;
  // Wi-Fi 智慧藥盒：格子固定（幾排 × 每排幾格），照日期找那一天的那一排、照時間找那一格
  const W = fixedBoxOf(o);
  if (W && split.length) {
    const C = W.cols.length;
    const away = new Map();   // 藥盒沒有格子的時段：那些藥另外整袋放一格
    for (let day = 1; day <= o.days; day++) {
      const date = shiftDay(start, day - 1);
      const r = W.rows.indexOf(weekdayOf(date));
      SLOTS.forEach((s) => {
        const inSlot = split.filter((m) => m.slots.includes(s.key));
        if (!inSlot.length) return;
        dosesForSlot({ meds: inSlot.map(noMedDates), settings }, s.key).forEach((x) => {
          const c = boxColForDose(W.cols, x);
          if (c < 0 || r < 0) { if (c < 0) x.meds.forEach((m) => away.set(m.id, m)); return; }
          const id = r * C + c;
          const ex = cells.find((y) => y.box === id);
          const add = x.meds.map((m) => ({ id: m.id, qty: parseDoseNum(m.dose) }));
          if (ex) add.forEach((a) => { const h = ex.meds.find((y) => y.id === a.id); if (h) h.qty += a.qty; else ex.meds.push(a); });
          else cells.push({ no: id + 1, box: id, kind: 'split', day, date, stack: false, slot: W.cols[c].slot, phase: W.cols[c].ph || null, meds: add });
        });
      });
    }
    cells.sort((a, b) => a.no - b.no);
    no = W.rows.length * C;
    if (away.size) cells.push({ no: ++no, kind: 'bag', sig: 'away', slot: null, label: '藥盒沒有格子的時段（整袋另外放）', why: '這些藥有些時段藥盒沒有那一格', meds: [...away.values()].map((m) => ({ id: m.id })) });
  }
  // 一天一格、飯前飯後同一格，都要家屬自己勾才會合併（系統不替家屬決定）
  const unitDay = !!o.mixSlots && o.box !== '28' && o.box !== 'rack';
  // 一格放好幾天的量（例如早上那一格放 7 天的早上藥）：格子不用乘天數，每格放「每次的量 × 天數」
  const stack = !!o.stack && o.box !== 'rack';
  const k = stack ? o.days : 1;
  const q = (m, n = 1) => (stack ? { id: m.id, qty: parseDoseNum(m.dose) * n * k, each: parseDoseNum(m.dose) * n } : { id: m.id, qty: parseDoseNum(m.dose) * n });
  if (split.length && !W) {
    for (let day = 1; day <= (stack ? 1 : o.days); day++) {
      const d = stack ? null : day;
      if (unitDay) {
        cells.push({ no: ++no, kind: 'split', day: d, stack, slot: null, phase: null, meds: split.map((m) => q(m, m.slots.length)) });
        continue;
      }
      SLOTS.forEach((s) => {
        const inSlot = split.filter((m) => m.slots.includes(s.key));
        if (!inSlot.length) return;
        if (o.mixPhase || o.prepacked) { cells.push({ no: ++no, kind: 'split', day: d, stack, slot: s.key, phase: null, meds: inSlot.map((m) => q(m)) }); return; }
        dosesForSlot({ meds: inSlot.map(noMedDates), settings }, s.key).forEach((x) => cells.push({ no: ++no, kind: 'split', day: d, stack, slot: s.key, phase: x.phase, meds: x.meds.map((m) => q(m)) }));
      });
    }
  }
  // 整袋放：同樣時間吃的藥袋放同一格；診所藥包按時段一格；要冰的、需要時吃的各自一格；家屬可以把某袋移到別格
  const groups = new Map();
  const sigOf = (m) => {
    if (o.moves?.[m.id]) return o.moves[m.id];
    const b = bagReason(m);
    if (b?.fridge) return 'fridge';
    if (b?.prn || !(m.slots || []).length) return 'prn';
    const ks = SLOTS.filter((s) => m.slots.includes(s.key)).map((s) => s.key);
    // 飯前、飯後的藥袋分開放，除非家屬勾了「飯前、飯後的藥可以放同一格」（只有睡前吃的不分）
    const ph = !o.mixPhase && ks.some((k) => k !== 'bedtime') ? PHASE_OF_MEAL[m.meal] || '' : '';
    return 'slots:' + ks.join('+') + (ph ? `|${ph}` : '');
  };
  const sigSlots = (sig) => sig.slice(6).split('|')[0].split('+');
  const sigPhase = (sig) => sig.split('|')[1] || '';
  const PH_ORDER = { pre: 0, with: 1, post: 2 };
  const order = (sig) => (sig === 'prn' ? 100 : sig === 'fridge' ? 101 : sig.startsWith('own:') ? 50 : SLOTS.findIndex((s) => sigSlots(sig)[0] === s.key) * 10 + sigSlots(sig).length + (PH_ORDER[sigPhase(sig)] ?? 1) * 0.1);
  if (o.prepacked) {
    // 診所藥包：每個時段一格（同一種藥早晚都吃，就會出現在兩格的藥包裡）
    SLOTS.forEach((s) => {
      const list = bags.filter((m) => !bagReason(m) && !o.moves?.[m.id] && (m.slots || []).includes(s.key));
      if (list.length) groups.set('packet:' + s.key, { sig: 'packet:' + s.key, kind: 'packet', slot: s.key, meds: list });
    });
  }
  bags.forEach((m) => {
    if (o.prepacked && !bagReason(m) && !o.moves?.[m.id] && (m.slots || []).length) return;
    const sig = sigOf(m);
    if (!groups.has(sig)) groups.set(sig, { sig, kind: 'bag', meds: [] });
    groups.get(sig).meds.push(m);
  });
  const ordered = [...groups.values()].sort((a, b) => (a.kind === 'packet' ? SLOTS.findIndex((s) => s.key === a.slot) - 20 : order(a.sig)) - (b.kind === 'packet' ? SLOTS.findIndex((s) => s.key === b.slot) - 20 : order(b.sig)));
  ordered.forEach((g) => {
    let label = ''; let why = '';
    if (g.kind === 'packet') { label = `${slotOf(g.slot).label}的診所藥包`; why = '診所已經分好，整包放'; }
    else if (g.sig === 'fridge') { label = '要冰的藥（放冰箱，在冰箱那格寫上號碼）'; why = '要冷藏'; }
    else if (g.sig === 'prn') { label = '需要時才吃的藥'; why = '每天不一定吃，單獨放一格'; }
    else if (g.sig.startsWith('own:')) { label = '家屬自己分的一格'; why = '家屬調整'; }
    else {
      const ks = sigSlots(g.sig); const ph = phaseOf(sigPhase(g.sig))?.label || '';
      label = `${slotsText(ks)}${ph}吃的藥袋`;
      why = (ks.length > 1 ? `這幾袋都是${slotsText(ks)}${ph}吃，整袋放一格不用拆` : `這幾袋都是只在${slotsText(ks)}${ph}吃`) + (ph && ordered.some((x) => x !== g && x.kind === 'bag' && x.sig.startsWith('slots:') && sigSlots(x.sig).join('+') === ks.join('+')) ? `；同時段的飯前、飯後藥袋分開放（在上一步勾「飯前、飯後、隨餐的藥合併在同一格」就會合併）` : '');
    }
    cells.push({ no: ++no, kind: g.kind, sig: g.sig, slot: g.slot || null, label, why, meds: g.meds.map((m) => ({ id: m.id })) });
  });
  return cells;
};
// 長輩這一次要打開哪幾格
const refillCellsFor = (data, dose, day = dateKey()) => {
  const p = data.refillPlan;
  if (!p?.cells?.length || !dose) return [];
  const ids = new Set(dose.meds.map((m) => m.id));
  const idx = daysBetween(p.start, day) + 1;
  return p.cells.filter((c) => {
    if (!c.meds.some((x) => ids.has(x.id))) return false;
    if (c.kind === 'split') return idx >= 1 && idx <= p.days && (c.stack ? true : c.day === idx) && (!c.slot || c.slot === dose.slot);
    if (c.kind === 'packet') return c.slot === dose.slot;
    return true;
  }).map((c) => c.no);
};
const cellWhen = (c, p, settings) => {
  if (c.kind === 'split' && c.stack) {
    const range = p?.start ? `（${mdText(p.start)}～${mdText(shiftDay(p.start, (p.days || 1) - 1))}，${p.days} 天）` : '';
    if (!c.slot) return `每天整天${range}`;
    return `每天${slotOf(c.slot).label}${c.phase ? phaseOf(c.phase).label : ''} ${doseTime(settings, c.slot, c.phase)}${range}`;
  }
  if (c.kind === 'split') {
    const date = p?.start ? `（${mdText(shiftDay(p.start, c.day - 1))}${c.box !== undefined ? ` ${BOX_DAYS[weekdayOf(shiftDay(p.start, c.day - 1))]}` : ''}）` : '';
    if (!c.slot) return `第 ${c.day} 天${date}整天`;
    const t = doseTime(settings, c.slot, c.phase);
    return `第 ${c.day} 天${date}${slotOf(c.slot).label}${c.phase ? phaseOf(c.phase).label : ''} ${t}`;
  }
  if (c.kind === 'packet') return `每天${slotOf(c.slot).label}`;
  if (c.sig === 'prn') return '需要時';
  return '';
};
const cellWhat = (c, medsById) => c.meds.map((x) => { const m = medsById[x.id]; if (!m) return ''; return x.qty !== undefined ? `${m.name} ${qtyText(m, x.qty)}` : `${m.name}${c.kind === 'bag' && (m.slots || []).length ? `（${slotsText(m.slots)}吃 ${m.dose || ''}）` : ''}`; }).filter(Boolean).join('、');

// 一包一包放的步驟：一般是一種藥一步；診所藥包是一個時段一步
const buildPlaceSteps = (cells, meds, prepacked) => {
  const steps = [];
  if (prepacked) {
    SLOTS.forEach((s) => {
      const cs = cells.filter((c) => (c.kind === 'split' && (c.slot === s.key || !c.slot) && c.meds.length && meds.some((m) => (m.slots || []).includes(s.key) && c.meds.some((x) => x.id === m.id))) || (c.kind === 'packet' && c.slot === s.key));
      if (cs.length) steps.push({ key: 'p-' + s.key, kind: 'packet', slot: s.key, title: `${s.label}的藥包`, cells: cs.map((c) => c.no), each: cs[0].kind === 'packet' ? '這個時段的藥包全部放進這一格' : '每一格倒一包', total: cs[0].kind === 'packet' ? '' : `共 ${cs.length} 包` });
    });
  }
  meds.forEach((m) => {
    const cs = cells.filter((c) => c.kind !== 'packet' && c.meds.some((x) => x.id === m.id));
    if (!cs.length) return;
    if (prepacked && cs.every((c) => c.kind === 'split')) return;   // 已經在診所藥包的步驟裡
    const qty = cs[0].meds.find((x) => x.id === m.id)?.qty;
    const split = cs[0].kind === 'split';
    const total = split ? cs.reduce((t, c) => t + (c.meds.find((x) => x.id === m.id)?.qty || 0), 0) : 0;
    steps.push({ key: 'm-' + m.id, kind: split ? 'split' : 'bag', medId: m.id, title: m.name, cells: cs.map((c) => c.no), each: split ? (() => { const e = cs[0].meds.find((x) => x.id === m.id)?.each; return `每格放 ${qtyText(m, qty)}${e ? `（每次 ${qtyText(m, e)} × ${Math.round(qty / e)} 天）` : ''}`; })() : '整袋放進這一格', total: split ? `共 ${qtyText(m, total)}` : '' });
  });
  return steps;
};
// 照藥袋 → 找出是清單裡哪一種藥
const matchBagMed = (names, meds) => {
  const norm = (s) => String(s || '').replace(/[\s()（）\-_.]/g, '').toLowerCase();
  for (const n of names) {
    const a = norm(n);
    if (!a) continue;
    const hit = meds.find((m) => { const b = norm(m.name); return b && (a.includes(b) || b.includes(a) || (m.ingredient && a.includes(norm(m.ingredient)))); })
      || meds.find((m) => { const b = norm(m.name).replace(/\d.*$/, ''); return b.length >= 3 && a.includes(b); });
    if (hit) return hit;
  }
  return null;
};

// 一格裡的藥：照片＋大字藥名＋這格放幾顆
const CellMedRows = ({ c, byId, big = false, extra }) => (
  <div className="space-y-2">
    {c.meds.map((x) => {
      const m = byId[x.id];
      if (!m) return null;
      return (
        <div key={x.id} className="flex items-center gap-3 bg-white rounded-xl p-2 border border-gray-100">
          <MedThumb med={m} size={big ? 'w-20 h-20' : 'w-16 h-16'} />
          <div className="flex-1 min-w-0">
            <div className={`${big ? 'text-lg' : 'text-base'} font-black text-gray-900 leading-tight`}>{m.name}</div>
            <div className="text-sm text-gray-600">{x.qty !== undefined ? <b className="text-blue-700">放 {qtyText(m, x.qty)}{x.each !== undefined ? `（每次拿 ${qtyText(m, x.each)}）` : ''}{c.box !== undefined && c.slot && !c.phase && m.meal ? <span className="ml-1 text-gray-700">・{m.meal}吃</span> : null}</b> : <span>{(m.slots || []).length ? `${slotsText(m.slots)}吃 ${m.dose || ''}` : '需要時吃'}</span>}</div>
            {lookShort(m.look) && <div className="text-sm font-bold text-gray-800">外觀：{lookShort(m.look)}</div>}
          </div>
          {extra?.(m)}
        </div>
      );
    })}
  </div>
);

// 照好的藥盒照片上標出每一格：補藥、規劃、長輩畫面都用同一張照片顯示要放哪一格
const BoxMap = ({ photo, spots = [], lit = [], done = [], onTap, onPick, small = false }) => (
  <div
    className={`relative rounded-2xl overflow-hidden border-2 border-blue-200 bg-gray-100 select-none ${onTap ? 'cursor-crosshair' : ''}`}
    onClick={onTap ? (e) => { const r = e.currentTarget.getBoundingClientRect(); onTap({ x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }); } : undefined}
  >
    <img src={photo} alt="藥盒照片" draggable={false} className="w-full block pointer-events-none" />
    {spots.map((pt, i) => {
      const no = i + 1; const on = lit.includes(no); const ok = done.includes(no);
      return (
        <button
          type="button" key={i}
          onClick={(e) => { e.stopPropagation(); onPick?.(no); }}
          className={`absolute -translate-x-1/2 -translate-y-1/2 ${small ? 'w-8 h-8 text-sm' : 'w-11 h-11 text-lg'} rounded-full border-[3px] font-black flex items-center justify-center shadow-lg ${on ? 'bg-blue-600 border-yellow-300 text-white scale-125' : ok ? 'bg-green-600 border-white text-white' : 'bg-slate-900 border-white text-white opacity-90'}`}
          style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
          aria-label={`第 ${no} 格`}
        >{no}</button>
      );
    })}
  </div>
);
// 有照藥盒、也標好格子位置：用照片顯示；格子比標的多時，多出來的用一般格子圖
// Wi-Fi 智慧藥盒：照藥盒的樣子畫（一排一天、每排幾格），有藥的格子標號碼
// front（預設）：照「站在藥盒前面往下看」排：第 1 排（例如週日）在最下面、靠近自己，最後一排在最上面
const boxRowOrder = (W) => { const idx = W.rows.map((_, r) => r); return W.front === false ? idx : idx.reverse(); };
const WifiGrid = ({ W, cells, lit = [], done = [], onPick, showCount = false }) => {
  const C = W.cols.length;
  const front = W.front !== false;
  return (
    <div className="overflow-x-auto">
      {front && <div className="text-center text-xs text-gray-400 mb-1">↑ 藥盒後面</div>}
      <table className="w-full border-collapse text-center text-xs" style={{ tableLayout: 'fixed' }}>
        <thead><tr><th className="p-1" />{W.cols.map((c, i) => <th key={i} className="p-1 font-black text-gray-700">{colLabel(c)}</th>)}</tr></thead>
        <tbody>
          {boxRowOrder(W).map((r) => [W.rows[r], r]).map(([w, r]) => (
            <tr key={r}>
              <td className="p-1 font-black text-gray-700 whitespace-nowrap">{BOX_DAYS[w]}</td>
              {W.cols.map((_, c) => {
                const cell = cells.find((x) => x.box === r * C + c);
                const no = r * C + c + 1;
                const on = lit.includes(no); const ok = done.includes(no);
                return (
                  <td key={c} className="p-0.5">
                    <button type="button" disabled={!cell} onClick={() => cell && onPick?.(cell)} className={`w-full aspect-square rounded-lg text-sm font-black border-2 ${!cell ? 'bg-gray-50 border-gray-100 text-gray-300' : on ? 'bg-blue-600 border-blue-700 text-white' : ok ? 'bg-green-50 border-green-300 text-green-700' : 'bg-white border-gray-200 text-gray-700'}`}>{cell ? (showCount ? `💊${cell.meds.length}` : no) : '–'}</button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {front && <div className="text-center text-xs font-bold text-gray-500 mt-1">↓ 藥盒前面（靠近自己、控制盒這邊）</div>}
    </div>
  );
};
const BoxOrGrid = ({ o, cells, lit = [], done = [], onPick }) => {
  const FB = fixedBoxOf(o);
  if (FB) {
    const rest = cells.filter((c) => c.box === undefined);
    return (
      <div className="space-y-2">
        <WifiGrid W={FB} cells={cells} lit={lit} done={done} onPick={onPick} showCount={o.box === '28'} />
        {rest.length > 0 && <><div className="text-xs font-bold text-gray-600">不在藥盒裡的：</div><CellGrid cells={rest} lit={lit} done={done} onPick={onPick} /></>}
      </div>
    );
  }
  const spots = o?.box === 'custom' && o.boxPhoto ? (o.boxSpots || []) : [];
  if (!spots.length) return <CellGrid cells={cells} lit={lit} done={done} onPick={onPick} />;
  const rest = cells.filter((c) => c.no > spots.length);
  return (
    <div className="space-y-2">
      <BoxMap photo={o.boxPhoto} spots={spots.slice(0, cells.length)} lit={lit} done={done} onPick={(no) => { const c = cells.find((x) => x.no === no); if (c) onPick?.(c); }} />
      {rest.length > 0 && <><div className="text-xs font-bold text-gray-600">照片上沒有標到的格子：</div><CellGrid cells={rest} lit={lit} done={done} onPick={onPick} /></>}
    </div>
  );
};
const CellGrid = ({ cells, lit = [], done = [], onPick }) => (
  <div className="grid grid-cols-7 gap-1.5">
    {cells.map((c) => {
      const on = lit.includes(c.no);
      const ok = done.includes(c.no);
      return (
        <button key={c.no} onClick={() => onPick?.(c)} className={`aspect-square rounded-lg text-sm font-black border-2 ${on ? 'bg-blue-600 border-blue-700 text-white' : ok ? 'bg-green-50 border-green-300 text-green-700' : c.kind === 'split' ? 'bg-white border-gray-200 text-gray-600' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>{c.no}</button>
      );
    })}
  </div>
);

// 格子對照表＋號碼貼紙（列印）
const RefillSheet = ({ data, onClose }) => {
  const p = data.refillPlan;
  const byId = Object.fromEntries((data.meds || []).map((m) => [m.id, m]));
  if (!p) return null;
  return (
    <div className="print-sheet fixed inset-0 z-50 bg-white overflow-y-auto">
      <div className="max-w-3xl mx-auto p-6 space-y-4">
        <div className="no-print flex gap-2">
          <button onClick={() => { try { window.print(); } catch (e) {} }} className="flex-1 bg-blue-600 text-white font-black py-3 rounded-2xl">列印（可另存 PDF）</button>
          <button onClick={onClose} className="px-5 bg-gray-100 text-gray-700 font-black rounded-2xl">關閉</button>
        </div>
        <div>
          <div className="text-2xl font-black">{data.settings.elderName}的格子對照表</div>
          <div className="text-sm text-gray-600">{mdText(dateKey(new Date(p.at)))} {p.by ? `${p.by}補藥` : '補藥'}・{METHOD_TEXT[p.method]}{p.box && p.box !== 'none' ? `・${REFILL_BOX.find((b) => b.k === p.box)?.label}` : ''}{p.until ? `・可以吃到 ${mdText(p.until)}` : ''}</div>
        </div>
        <table className="w-full text-sm border-collapse">
          <thead><tr className="text-left border-b-2 border-gray-800"><th className="py-1 pr-2 w-12">格號</th><th className="py-1 pr-2">什麼時候拿</th><th className="py-1">裡面放什麼</th></tr></thead>
          <tbody>
            {p.cells.map((c) => (
              <tr key={c.no} className="border-b border-gray-200 align-top"><td className="py-1.5 pr-2 text-lg font-black">{c.no}</td><td className="py-1.5 pr-2">{cellWhen(c, p, data.settings) || c.label}</td><td className="py-1.5">{c.meds.map((x) => byId[x.id] && <div key={x.id} className="flex items-center gap-2 py-0.5">{medImg(byId[x.id]) && <img src={medImg(byId[x.id])} onError={hideBrokenImg} alt="" className="w-8 h-8 rounded object-cover" />}<span><b>{byId[x.id].name}</b>{x.qty !== undefined ? ` ${qtyText(byId[x.id], x.qty)}` : ''}{lookShort(byId[x.id].look) ? `（${lookShort(byId[x.id].look)}）` : ''}</span></div>)}</td></tr>
            ))}
          </tbody>
        </table>
        <div>
          <div className="font-black">號碼貼紙（剪下來貼在格子、盒子、籃子、夾鏈袋或小杯上）</div>
          <div className="grid grid-cols-7 gap-1 mt-2">
            {p.cells.map((c) => <div key={c.no} className="aspect-square border-2 border-gray-800 rounded-lg flex items-center justify-center text-2xl font-black">{c.no}</div>)}
          </div>
        </div>
      </div>
    </div>
  );
};

// 補藥做到一半先關掉（例如要去匯入、修改藥品）：進度存在這支手機，回來可以接著做（當天有效）
const REFILL_DRAFT = 'medcare-refill-draft';
const refillDraftGet = () => { try { const j = JSON.parse(lsGet(REFILL_DRAFT) || 'null'); return j && j.day === dateKey() ? j : null; } catch (e) { return null; } };
const refillDraftClear = () => lsSet(REFILL_DRAFT, '');
const RefillWizard = ({ data, update, serverMode, onClose, onDone }) => {
  const today = dateKey();
  const last = data.refillPlan || null;
  const draft = useMemo(() => refillDraftGet(), []); // eslint-disable-line
  const [step, setStep] = useState(draft?.step || 'box');
  const [ok, setOk] = useState(draft?.ok || {});
  const [skip, setSkip] = useState(draft?.skip || {});
  const [editing, setEditing] = useState(null);
  const [rxOpen, setRxOpen] = useState(false);
  const [o, setO] = useState(() => draft?.o || ({ box: last?.box || 'none', boxCells: last?.boxCells || 4, boxPhoto: last?.boxPhoto || '', boxSpots: last?.boxSpots || [], stack: !!last?.stack, confuse: !!last?.confuse, prepacked: false, mixPhase: !!last?.mixPhase, mixSlots: !!last?.mixSlots, days: last?.days || 7, startTomorrow: new Date().getHours() >= 15, moves: {} }));
  const [override, setOverride] = useState(() => draft?.override || ({ ...(last?.override || {}) }));
  const [placeIdx, setPlaceIdx] = useState(draft?.placeIdx || 0);
  const [placed, setPlaced] = useState(draft?.placed || {});
  const [snap, setSnap] = useState({ busy: false, msg: '' });
  const [stockIn, setStockIn] = useState(draft?.stockIn || {});
  const [by, setBy] = useState(() => lsGet('medcare-refill-by') || '');
  const [pickup, setPickup] = useState(draft?.pickup || '');
  // 補藥過程中拍照匯入、修改、加照片：先放在這裡，按最後的「完成，通知家人」才寫進藥品設定
  const [pend, setPend] = useState(() => ({ add: [], edit: {}, del: [], ...(draft?.pend || {}) }));   // del：要從藥品設定刪掉的舊藥（補完才刪）
  const [wMsg, setWMsg] = useState('');
  const wShow = (m) => { setWMsg(m); setTimeout(() => setWMsg(''), 3500); };
  const allMeds = useMemo(() => {
    const ids = new Set((data.meds || []).map((m) => m.id));
    return [...(data.meds || []).map((m) => pend.edit[m.id] || m), ...pend.add.filter((m) => !ids.has(m.id))];
  }, [data.meds, pend]);
  const pendKind = (id) => (pend.add.some((m) => m.id === id) ? 'add' : pend.edit[id] ? 'edit' : '');
  const isDel = (id) => (pend.del || []).includes(id);
  const pendCount = pend.add.length + Object.keys(pend.edit).length + (pend.del || []).length;
  // 刪除舊品項：這次新增的直接拿掉；原本就有的先標「將刪除」，按完成才從藥品設定移除（過去的服藥紀錄會保留）
  const delMed = (m) => {
    if (!window.confirm(`要把「${m.name}」從藥品設定刪掉嗎？\n\n按完成後才會刪；刪掉後不會再提醒，過去的服藥紀錄會保留。`)) return;
    setOk((x) => ({ ...x, [m.id]: false }));
    setPend((p) => (p.add.some((x) => x.id === m.id) ? { ...p, add: p.add.filter((x) => x.id !== m.id) } : { ...p, del: [...new Set([...(p.del || []), m.id])] }));
  };
  const undelMed = (m) => setPend((p) => ({ ...p, del: (p.del || []).filter((x) => x !== m.id) }));
  const stageMed = (m) => setPend((p) => (p.add.some((x) => x.id === m.id)
    ? { ...p, add: p.add.map((x) => (x.id === m.id ? m : x)) }
    : (data.meds || []).some((x) => x.id === m.id) ? { ...p, edit: { ...p.edit, [m.id]: m } } : { ...p, add: [...p.add, m] }));
  const card = 'bg-white rounded-3xl shadow-sm p-5';
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current) return;
    lsSet(REFILL_DRAFT, JSON.stringify({ day: today, at: Date.now(), step, ok, skip, o, override, placeIdx, placed, stockIn, pickup, pend }));
  }, [step, ok, skip, o, override, placeIdx, placed, stockIn, pickup, pend]); // eslint-disable-line

  const meds = allMeds.filter((m) => !m.endDate || m.endDate >= today);
  const inUse = meds.filter((m) => !skip[m.id] && !isDel(m.id));
  const byId = Object.fromEntries(allMeds.map((m) => [m.id, m]));
  const rec = recommendRefill(inUse, o);
  // 不能拆開分的藥（藥水、外用、需要時吃…）、直立式藥盒：一定整袋放；其他照家屬的選擇，沒選就照建議
  const noBox = o.box === 'none';   // 沒有藥盒：不用分格，核對好藥品就直接更新藥量
  const lockedBag = (m) => noBox || o.box === 'rack' || !(m.slots || []).length || !!(bagReason(m) && !bagReason(m).prn);
  // 每一種藥要家屬自己選「拆開分」或「整袋放」（可以按「照建議」一次選好）；系統只建議
  const per = {};
  inUse.forEach((m) => { if (lockedBag(m)) per[m.id] = 'bag'; else if (override[m.id]) per[m.id] = override[m.id]; });
  const unchosen = inUse.filter((m) => !per[m.id]);
  const capBox = boxCapacity(o);

  const method = methodOf(per, inUse.map((m) => m.id));
  const start = o.startTomorrow ? shiftDay(today, 1) : today;
  const cells = useMemo(() => (noBox ? [] : buildRefillCells(inUse, per, o, data.settings, start)), [JSON.stringify(inUse.map((m) => [m.id, m.slots, m.dose, m.meal])), JSON.stringify(per), JSON.stringify(o), start]); // eslint-disable-line
  const steps = useMemo(() => buildPlaceSteps(cells, inUse, o.prepacked), [cells, o.prepacked]); // eslint-disable-line
  // Wi-Fi 智慧藥盒：哪幾天藥盒沒有那一排、哪些藥的時段藥盒沒有格子 → 補藥前先提醒
  const wifiBox = savedBox(data.settings);
  const wifiMissDays = o.box === 'wifi' && o.wbox ? wifiUncoveredDays(o, start) : [];
  const wifiAway = cells.find((c) => c.sig === 'away');
  const anySplit = cells.some((c) => c.kind === 'split');
  const until = anySplit ? shiftDay(start, o.days - 1) : '';
  const allOk = inUse.length > 0 && inUse.every((m) => ok[m.id]);
  const setOpt = (k, v) => setO((x) => ({ ...x, [k]: v }));
  const cap = o.box === 'wifi' ? 7 : o.stack ? 28 : o.box === '7' || o.box === '28' ? 7 : 28;
  const tooMany = Number.isFinite(capBox) && cells.length > capBox;
  // 格子不夠時，告訴家屬可以怎麼改
  const fixTips = [];
  if (tooMany) {
    const sc = cells.filter((c) => c.kind === 'split');
    const cnt = (f) => { const m = new Map(); sc.forEach((c) => { const k = f(c); m.set(k, (m.get(k) || 0) + 1); }); return Math.max(0, ...m.values()); };
    if (!o.mixPhase && cnt((c) => `${c.day}|${c.slot}`) > 1) fixTips.push('勾「飯前、飯後、隨餐的藥合併在同一格」');
    if (!o.mixSlots && (o.box === '7' || o.box === 'custom') && new Set(sc.filter((c) => c.day === 1).map((c) => c.slot)).size > 1) fixTips.push('勾「一天的藥全放同一格」');
    if (anySplit && o.days > 1 && !o.stack) fixTips.push('「每一格放幾天的量」改選「一格放好幾天的量」（例如早上那格一次放 7 天）');
    if (anySplit && o.days > 1 && !o.stack) fixTips.push(`把「這次準備幾天」減少（現在 ${o.days} 天）`);
    if (anySplit) fixTips.push('把部分藥改成「整袋放」，不放進藥盒');
    fixTips.push('換一個格子比較多的藥盒，或改選「沒有藥盒」用夾鏈袋、小杯分');
  }
  const methodReady = noBox || (!unchosen.length && !tooMany && !(o.box === 'custom' && !(Number(o.boxCells) > 0)) && !(o.box === 'wifi' && !o.wbox));
  const TOTAL = noBox ? 3 : 6;
  // 跟上次比：這次新加的藥、用法改了的藥（長輩的提醒上也會特別標出來兩週）
  const origById = Object.fromEntries((data.meds || []).map((m) => [m.id, m]));
  const changes = inUse.map((m) => {
    if (pendKind(m.id) === 'add') return { m, k: 'new' };
    const d = origById[m.id] && pendKind(m.id) === 'edit' ? medDiff(origById[m.id], m) : '';
    return d ? { m, k: 'chg', d } : null;
  }).filter(Boolean);
  const changeBox = changes.length > 0 && (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 space-y-1">
      <div className="font-black text-amber-900">★ 跟上次比，有 {changes.length} 項要特別注意</div>
      {changes.map((c) => <div key={c.m.id} className="text-sm text-gray-900"><b>{c.m.name}</b>：{c.k === 'new' ? <span className="font-bold text-purple-800">這次新增的藥</span> : <span className="font-bold text-red-700">用法改了（{c.d}）</span>}</div>)}
      <div className="text-xs text-amber-900">補完後，這些藥在長輩的吃藥提醒上會標出「新藥」或「用法改了」，提醒兩週。</div>
    </div>
  );
  const splitQty = (id) => cells.filter((c) => c.kind === 'split').reduce((t, c) => t + (c.meds.find((x) => x.id === id)?.qty || 0), 0);
  const bagGroups = cells.filter((c) => c.kind === 'bag');

  const saveMed = (m) => { stageMed(m); setOk((x) => ({ ...x, [m.id]: false })); setEditing(null); };
  // 照藥袋匯入：之前就有的藥直接改原本那一筆；這次領的數量、天數直接帶入，不用一個一個輸
  const importBags = (list) => {
    const next = { add: [...pend.add], edit: { ...pend.edit }, del: [...(pend.del || [])] };
    const sIn = {}; const touched = []; let maxDays = 0;
    list.forEach(({ _replaceId, ...item }) => {
      if (item.rxDays) maxDays = Math.max(maxDays, item.rxDays);
      const base = _replaceId ? next.add.find((x) => x.id === _replaceId) || next.edit[_replaceId] || (data.meds || []).find((x) => x.id === _replaceId) : null;
      if (!base) {
        next.add.push(item); touched.push(item.id);
        if (item.rxTotal) sIn[item.id] = item.rxTotal;
        return;
      }
      const sameName = normName(base.name) === normName(item.name);
      const oldNotes = String(base.notes || '').split('；').filter((t) => t && !/^處方箋匯入/.test(t));
      const newNotes = String(item.notes || '').split('；').filter((t) => t && !oldNotes.includes(t));
      const merged = {
        ...base,
        name: item.name || base.name, dose: item.dose || base.dose, slots: item.slots, meal: item.meal || base.meal,
        look: item.look || base.look, imgUrl: item.imgUrl || base.imgUrl, ingredient: item.ingredient || base.ingredient, licenseNo: item.licenseNo || base.licenseNo,
        notes: [...oldNotes, ...newNotes].join('；'),
        startDate: base.startDate || item.startDate, endDate: item.endDate,
        rxTotal: item.rxTotal, rxDays: item.rxDays,
        ...(sameName ? {} : { indication: item.indication, cautions: item.cautions, avoid: item.avoid, infoOk: false }),
      };
      if (next.add.some((x) => x.id === base.id)) next.add = next.add.map((x) => (x.id === base.id ? merged : x));
      else next.edit[base.id] = merged;
      touched.push(base.id);
      const orig = (data.meds || []).find((x) => x.id === base.id);
      if (item.rxTotal) sIn[base.id] = Math.round(((orig && hasStock(orig) ? Number(orig.stock) : 0) + item.rxTotal) * 100) / 100;
    });
    setPend(next);
    setOk((x) => ({ ...x, ...Object.fromEntries(touched.map((id) => [id, false])) }));
    setSkip((x) => ({ ...x, ...Object.fromEntries(touched.map((id) => [id, false])) }));
    setStockIn((x) => ({ ...x, ...sIn }));
    if (maxDays) setO((x) => (x.daysTouched ? x : { ...x, days: Math.min(maxDays, x.box === '7' || x.box === '28' ? 7 : 28) }));
    setRxOpen(false);
  };

  // 照藥袋：AI 讀出藥名，跳到那一包
  const snapBag = async (file) => {
    if (!file) return;
    const goTo = (hit, how) => { const i = hit ? steps.findIndex((x) => x.medId === hit.id) : -1; if (i >= 0) { setPlaceIdx(i); setSnap({ busy: false, msg: `這包是「${hit.name}」（${how}）` }); return true; } return false; };
    setSnap({ busy: true, msg: '本機辨識中…' });
    let prep;
    try { prep = await prepareRxImage(file); } catch (e) { setSnap({ busy: false, msg: `${e.message}，請從下面點選` }); return; }
    // 0) 伺服器有 Google 雲端辨識就先用它
    if (serverMode) {
      try {
        setSnap({ busy: true, msg: 'Google 雲端辨識中…' });
        const r = await api('/api/ocr', { method: 'POST', body: JSON.stringify({ image: prep.jpeg, mime: 'image/jpeg' }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.text && goTo(matchBagLocal(j.text, inUse, await loadDrugDB()), 'Google 雲端辨識')) return;
      } catch (e) {}
    }
    // 1) 在手機上辨識文字，跟這次清單裡的藥比對
    let text = '';
    try {
      const dbP = serverMode ? loadDrugDB() : Promise.resolve(null);
      text = (await ocrRxPhoto(prep, null, (lang, p) => setSnap({ busy: true, msg: `本機辨識${lang}中… ${Math.round(p * 100)}%` }))).text;
      if (goTo(matchBagLocal(text, inUse, await dbP), '本機辨識')) return;
    } catch (e) {}
    // 2) 認不出來才用 AI
    if (!serverMode) { setSnap({ busy: false, msg: '看不出是哪一種藥，請從下面點選' }); return; }
    setSnap({ busy: true, msg: '本機認不出來，改用 AI 辨識…' });
    try {
      const r = await api('/api/prescription/parse', { method: 'POST', body: JSON.stringify({ image: prep.jpeg, mime: 'image/jpeg' }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || '辨識失敗');
      const names = (j.medications || []).flatMap((x) => [x.name, x.nameZh, x.nameEn, x.drug, x.ingredient]).filter(Boolean);
      if (goTo(matchBagMed(names, inUse) || matchBagLocal(names.join('\n'), inUse, drugDB), 'AI 辨識')) return;
      setSnap({ busy: false, msg: names.length ? `看到「${names.slice(0, 2).join('、')}」，但不在這次的清單裡，請從下面點選` : '看不出是哪一種藥，請從下面點選' });
    } catch (e) { setSnap({ busy: false, msg: `${e.message}，請從下面點選` }); }
  };

  const finish = () => {
    const name = by.trim();
    if (name) lsSet('medcare-refill-by', name);
    // Wi-Fi 智慧藥盒：告訴伺服器每一天哪幾格有放藥（只有格子號碼和日期，沒有藥名）→ 藥盒只亮放了藥的格子
    // 補藥流程裡改過的藥盒排法：一起存進設定、同步到雲端（藥盒自己會更新），再記下哪幾格有放藥
    const W = o.box === 'wifi' ? o.wbox : null;
    // 這次沒有任何藥放進藥盒格子（全部整袋放）→ 不記補藥紀錄，藥盒照藥單亮
    if (W && serverMode && cells.some((c) => c.box !== undefined)) {
      const dates = {};
      for (let i = 0; i < o.days; i++) dates[shiftDay(start, i)] = [];
      cells.filter((c) => c.box !== undefined).forEach((c) => { (dates[c.date] = dates[c.date] || []).push(c.box); });
      const compact = { name: W.tag, power: W.power || 'battery', preset: W.preset, colDefs: W.cols, rows: W.rows, counts: String(W.counts).split(',').map((x) => parseInt(x, 10)), ...(String(W.countsRev || '').trim() ? { countsRev: W.cols.map((_, c, a) => parseInt(String(W.countsRev).split(',')[a.length - 1 - c], 10)) } : {}), gap: W.gap, ...(Array.isArray(W.gaps) ? { gaps: W.gaps } : {}), start: W.start || 0, off: W.off || [], cols: W.cols.map((c) => ({ c: boxColCode(c), t: toMin(boxColTime(data.settings, c)) })) };
      (async () => {
        try {
          const cur = await (await api('/api/box')).json();
          const L = cur.layout;
          const same = L && L.name === compact.name && L.power === compact.power && JSON.stringify([L.colDefs, L.rows, L.counts, L.countsRev || null, L.gap, L.gaps || null, L.start || 0, L.off]) === JSON.stringify([compact.colDefs, compact.rows, compact.counts, compact.countsRev || null, compact.gap, compact.gaps || null, compact.start || 0, compact.off]);
          if (!same) await api('/api/box', { method: 'PUT', body: JSON.stringify({ box: compact }) });
          await api('/api/box/fill', { method: 'PUT', body: JSON.stringify({ dates }) });
        } catch (e) {}
      })();
    }
    const plan = { at: new Date().toISOString(), by: name, method: noBox ? 'N' : method, override, box: o.box, wbox: o.box === 'wifi' ? o.wbox : undefined, boxCells: o.boxCells || '', boxPhoto: o.box === 'custom' ? o.boxPhoto || '' : '', boxSpots: o.box === 'custom' && o.boxPhoto ? o.boxSpots || [] : [], stack: !!o.stack, days: o.days, start, until, mixPhase: o.mixPhase, mixSlots: o.mixSlots, confuse: o.confuse, prepacked: o.prepacked, per, cells };
    const changed = [];
    update((d) => ({
      ...d,
      meds: [...d.meds.filter((m) => !(pend.del || []).includes(m.id)).map((m) => pend.edit[m.id] || m), ...pend.add.filter((m) => !d.meds.some((x) => x.id === m.id))].map(({ rxTotal, rxDays, ...m }) => {
        const v = stockIn[m.id];
        const patch = {};
        if (v !== undefined && v !== '' && !Number.isNaN(Number(v))) { patch.stock = Math.max(0, Number(v)); if (!hasStock(m) || Number(m.stock) !== patch.stock) changed.push(m.name); }
        if (pickup && inUse.some((x) => x.id === m.id)) patch.nextPickup = pickup;
        return Object.keys(patch).length ? { ...m, ...patch } : m;
      }),
      refillPlan: plan,
      settings: { ...(anySplit || o.box !== 'none' ? { ...d.settings, pillbox: { ...(d.settings.pillbox || {}), enabled: true, days: o.days, lastRefill: start } } : d.settings), ...(W ? { espBox: { ...(d.settings.espBox || {}), ...W } } : {}) },
      events: addEvent(d.events, { type: 'refill_done', by: name || '家人', until, message: noBox ? `${name || '家人'}補好藥了（沒有用藥盒，藥放在原本的藥袋）` : `${name || '家人'}補好藥了：${METHOD_TEXT[method]}，共 ${cells.length} 格${until ? `，可以吃到 ${mdText(until)}` : ''}` }),
    }));
    doneRef.current = true; refillDraftClear(); setPend({ add: [], edit: {}, del: [] });
    onDone?.(plan);
  };
  const restart = () => { setPend({ add: [], edit: {}, del: [] }); setStep('box'); setOk({}); setSkip({}); setPlaceIdx(0); setPlaced({}); setStockIn({}); setPickup(''); setOverride({ ...(last?.override || {}) }); };

  const head = (n, t) => (
    <div className="flex justify-between items-center">
      <div><div className="text-sm text-gray-500 font-bold">補藥 {n}/{TOTAL}</div><h2 className="text-xl font-black text-gray-900">{t}</h2></div>
      <button onClick={onClose} className="p-2 rounded-xl bg-gray-100" aria-label="關閉"><XIcon className="w-6 h-6" /></button>
    </div>
  );
  const nav = (back, next, nextLabel, disabled) => (
    <div className="grid grid-cols-3 gap-2 pt-2">
      {back ? <button onClick={back} className="bg-gray-100 text-gray-700 font-black py-3 rounded-2xl">上一步</button> : <span />}
      <button onClick={next} disabled={disabled} className={`col-span-2 font-black py-3 rounded-2xl ${disabled ? 'bg-gray-200 text-gray-400' : 'bg-blue-600 text-white'}`}>{nextLabel}</button>
    </div>
  );
  const choice = (on, onClick, title, sub) => (
    <button onClick={onClick} className={`text-left rounded-2xl border-2 p-3 ${on ? 'border-blue-600 bg-blue-50' : 'border-gray-200 bg-white'}`}><div className="font-black text-gray-900">{title}</div>{sub && <div className="text-xs text-gray-600 mt-0.5">{sub}</div>}</button>
  );
  const check = (k, label) => <label className="flex items-start gap-2 text-sm text-gray-800"><input type="checkbox" className="mt-1" checked={!!o[k]} onChange={(e) => setOpt(k, e.target.checked)} /><span>{label}</span></label>;

  const s = steps[Math.min(placeIdx, Math.max(0, steps.length - 1))];
  // 分格建議：每一格的明細（點格子看一格，或展開看全部）
  const [peek, setPeek] = useState(0);
  const cellCard = (c) => (
    <div key={c.no} className={`rounded-2xl border-2 p-3 space-y-2 ${c.kind === 'split' ? 'border-gray-200 bg-gray-50' : 'border-amber-200 bg-amber-50'}`}>
                  <div className="flex gap-3 items-center">
                    {boxCellName(c) ? <span className="w-14 h-12 rounded-xl bg-slate-900 text-white text-sm leading-tight font-black flex flex-col items-center justify-center shrink-0 text-center"><span>{boxCellName(c).split(' ')[0]}</span><span>{boxCellName(c).split(' ')[1]}</span></span>
                      : <span className="w-10 h-10 rounded-xl bg-slate-900 text-white text-xl font-black flex items-center justify-center shrink-0">{c.no}</span>}
                    <div className="min-w-0"><div className="font-black text-gray-900">{cellWhen(c, { start, days: o.days }, data.settings) || c.label}</div>{c.why && <div className="text-xs text-gray-500">為什麼放一起：{c.why}</div>}</div>
                  </div>
                  <CellMedRows c={c} byId={byId} extra={c.kind === 'bag' && bagGroups.length > 0 ? (m) => (
                    <select value={o.moves[m.id] || ''} onChange={(e) => setO((y) => ({ ...y, moves: { ...y.moves, [m.id]: e.target.value } }))} className="shrink-0 w-20 border border-gray-300 rounded-lg px-1 py-1 text-xs bg-white" aria-label={`${m.name} 移到別格`}>
                      <option value="">移到…</option>
                      {bagGroups.filter((g) => g.no !== c.no).map((g) => <option key={g.no} value={g.sig}>第 {g.no} 格</option>)}
                      <option value={`own:${m.id}`}>自己一格</option>
                    </select>
                  ) : null} />
                </div>
  );
  // Wi-Fi 智慧藥盒：一包一包放的時候，藥盒把要放的格子亮藍燈（放好的亮淡綠）；離開這一步就關掉
  const [guideOnline, setGuideOnline] = useState(null);
  const guideSent = useRef(false);
  const wifiN = o.box === 'wifi' && o.wbox ? o.wbox.rows.length * o.wbox.cols.length : 0;
  const guideKey = step === 'place' && s && wifiN ? JSON.stringify([s.cells, Object.keys(placed).sort()]) : '';
  useEffect(() => {
    if (!serverMode || !wifiN) return;
    if (!guideKey) { if (guideSent.current) { guideSent.current = false; api('/api/box/guide', { method: 'PUT', body: JSON.stringify({ cells: [] }) }).catch(() => {}); } return; }
    const lit = s.cells.filter((n) => n <= wifiN).map((n) => n - 1);
    const done = steps.filter((x) => placed[x.key]).flatMap((x) => x.cells).filter((n) => n <= wifiN && !s.cells.includes(n)).map((n) => n - 1);
    guideSent.current = JSON.stringify({ cells: lit, done });
    api('/api/box/guide', { method: 'PUT', body: guideSent.current }).then((r) => r.json()).then((j) => setGuideOnline(!!j.online)).catch(() => setGuideOnline(false));
  }, [guideKey]); // eslint-disable-line
  useEffect(() => () => { if (guideSent.current) api('/api/box/guide', { method: 'PUT', body: JSON.stringify({ cells: [] }) }).catch(() => {}); }, []);
  // 放藥時每 5 秒看一次藥盒有沒有連上（有連上才會亮藍燈）
  const [boxLive, setBoxLive] = useState(null);
  useEffect(() => {
    if (!serverMode || !wifiN || step !== 'place') return undefined;
    let n = 0;
    const tick = () => (n++ % 12 === 11 && typeof guideSent.current === 'string' ? api('/api/box/guide', { method: 'PUT', body: guideSent.current }).catch(() => {}) : null, api('/api/box').then((r) => r.json()).then((j) => setBoxLive({ seen: j.lastSeen || 0, power: j.layout?.power || 'battery', fw: j.fw || '' })).catch(() => {}));   // 每分鐘重送一次帶路（停在同一包很久也不會自己熄掉）
    tick();
    const t = setInterval(tick, 5000);
    return () => clearInterval(t);
  }, [serverMode, wifiN, step]);
  return (
    <div className="fixed inset-0 z-50 bg-slate-100 overflow-y-auto">
      {editing && <MedEditor med={editing} onSave={saveMed} onClose={() => setEditing(null)} />}
      {rxOpen && <RxImport serverMode={serverMode} existingMeds={allMeds} mergeExisting onClose={() => setRxOpen(false)} onImport={importBags} />}
      <div className="max-w-xl mx-auto p-4 pb-16 space-y-4">

        {step === 'box' && (
          <div className={`${card} space-y-4`}>
            {head(1, '先選藥盒：用什麼裝？')}
            <p className="text-sm text-gray-600">先選要用什麼裝藥，後面的步驟會跟著藥盒走。沒有藥盒就不用分格。</p>
            <div>
              
              <div className="grid grid-cols-2 gap-2">{REFILL_BOX.map((b) => <React.Fragment key={b.k}>{choice(o.box === b.k, () => setO((x) => ({ ...x, box: b.k, boxCells: x.boxCells || 4, days: Math.min(x.days, b.k === '7' || b.k === '28' || b.k === 'wifi' ? 7 : 28), ...(b.k === 'wifi' ? { wbox: wifiBox, stack: false, mixSlots: false, mixPhase: false } : {}) })), b.k === 'wifi' && wifiBox ? `${b.label}（${wifiBox.tag || ''}）` : b.label, b.k === 'wifi' && wifiBox ? `${wifiBox.rows.length} 天 × 每天 ${wifiBox.cols.length} 格（${wifiBox.cols.map(colLabel).join('／')}）` : b.k === 'wifi' ? '還沒設定：選了就在這一頁設定藥盒' : b.sub)}</React.Fragment>)}</div>
              {o.box === 'wifi' && (
                <div className="mt-3 rounded-2xl border-2 border-blue-200 p-3">
                  <PillboxWifiCard data={data} update={update} serverMode={serverMode} showToast={wShow} card="" embedded onLayout={(w) => setO((x) => (JSON.stringify(x.wbox) === JSON.stringify(w) ? x : { ...x, wbox: w }))} />
                  <p className="text-xs text-blue-900 mt-3">在這裡改的排法，按「下一步」就會用在這次補藥；補完藥會自動存起來、同步到藥盒（Wi-Fi 密碼除外）。補完後，藥盒只有「這次有放藥的格子」到時間會亮；放藥時，藥盒會把要放的那一格亮藍燈。</p>
                  {wMsg && <div className="mt-2 rounded-xl bg-slate-900 text-white text-sm font-bold px-3 py-2">{wMsg}</div>}
                </div>
              )}
              {o.box === 'custom' && (
                <div className="mt-3 rounded-2xl border-2 border-blue-200 bg-blue-50 p-3 space-y-3">
                  <div className="font-black text-blue-900">照一下藥盒，數數看有幾格</div>
                  <div className="flex items-center gap-3">
                    {o.boxPhoto ? <MedThumb med={{ name: '藥盒', photo: o.boxPhoto }} size="w-24 h-24" /> : <div className="w-24 h-24 rounded-xl bg-white border-2 border-dashed border-blue-200 text-blue-300 flex items-center justify-center text-xs font-bold text-center shrink-0">還沒照</div>}
                    <div className="flex-1 grid grid-cols-1 gap-2">
                      <PhotoPick camera onPick={(url) => setO((x) => ({ ...x, boxPhoto: url, boxSpots: [] }))} className="text-center bg-white text-blue-700 font-black py-2.5 rounded-xl cursor-pointer border border-blue-200">📷 照藥盒</PhotoPick>
                      <PhotoPick onPick={(url) => setO((x) => ({ ...x, boxPhoto: url, boxSpots: [] }))} className="text-center bg-white text-blue-700 font-black py-2.5 rounded-xl cursor-pointer border border-blue-200">🖼 上傳藥盒照片</PhotoPick>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-black text-gray-800">這個藥盒有</span>
                    <button type="button" onClick={() => setOpt('boxCells', Math.max(1, (Number(o.boxCells) || 1) - 1))} className="w-11 h-11 rounded-xl bg-white border-2 border-blue-200 text-2xl font-black text-blue-700" aria-label="少一格">－</button>
                    <input type="number" min="1" max="60" value={o.boxCells || ''} onChange={(e) => setOpt('boxCells', e.target.value === '' ? '' : Math.max(1, Math.min(60, Number(e.target.value))))} className="w-16 text-center text-2xl font-black border-2 border-blue-200 rounded-xl py-1" aria-label="藥盒格數" />
                    <button type="button" onClick={() => setOpt('boxCells', Math.min(60, (Number(o.boxCells) || 0) + 1))} className="w-11 h-11 rounded-xl bg-white border-2 border-blue-200 text-2xl font-black text-blue-700" aria-label="多一格">＋</button>
                    <span className="font-black text-gray-800">格</span>
                  </div>
                  <p className="text-xs text-blue-900">格數請自己數（例如早、中、晚、睡前 4 格的藥盒就填 4）。</p>
                  {o.boxPhoto && (() => {
                    const spots = o.boxSpots || [];
                    const need = Math.min(Number(o.boxCells) || 0, 60);
                    const next = spots.length + 1;
                    const nc = cells.find((c) => c.no === next);
                    return (
                      <div className="space-y-2 pt-1">
                        <div className="font-black text-blue-900">在照片上點出每一格的位置</div>
                        <p className="text-xs text-blue-900">照第 1、2、3… 格的順序，在照片上點每一格的中間。之後補藥、長輩的提醒都會在這張照片上標出要開哪一格。</p>
                        {spots.length < need
                          ? <div className="text-sm font-black text-white bg-blue-600 rounded-xl px-3 py-2">請點第 {next} 格的位置{nc ? `（${cellWhen(nc, { start: '', days: o.days }, data.settings) || nc.label}）` : ''}</div>
                          : <div className="text-sm font-black text-green-800 bg-green-50 rounded-xl px-3 py-2">{need} 格都標好了 ✓</div>}
                        <BoxMap photo={o.boxPhoto} spots={spots} onTap={spots.length < need ? (pt) => setOpt('boxSpots', [...spots, pt]) : undefined} />
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" disabled={!spots.length} onClick={() => setOpt('boxSpots', spots.slice(0, -1))} className="py-2 rounded-xl bg-white border-2 border-blue-200 text-blue-700 font-black disabled:opacity-40">復原上一格</button>
                          <button type="button" disabled={!spots.length} onClick={() => setOpt('boxSpots', [])} className="py-2 rounded-xl bg-white border-2 border-blue-200 text-blue-700 font-black disabled:opacity-40">全部重標</button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
            {nav(null, () => setStep('verify'), o.box === 'custom' && !(Number(o.boxCells) > 0) ? '請填藥盒有幾格' : o.box === 'wifi' && !o.wbox ? '請把藥盒的欄位填好' : '下一步：核對藥品', (o.box === 'custom' && !(Number(o.boxCells) > 0)) || (o.box === 'wifi' && !o.wbox))}
          </div>
        )}

        {step === 'verify' && (
          <div className={`${card} space-y-3`}>
            {head(2, '核對藥品')}
            <p className="text-sm text-gray-600">照處方箋或藥袋，確認每一種藥的品項、外觀、吃法都對，<b>每一項都按「正確」</b>才能往下。這次不用補的藥按「這次不補」；已經停掉、不會再吃的藥按「刪除」。</p>
            <p className="text-sm text-blue-800 bg-blue-50 rounded-xl px-3 py-2">藥品不對？直接在這裡按「拍處方箋／藥袋」匯入，或在藥上按「修改」，不用先按正確。這裡拍照匯入、修改、加的照片，<b>要做到最後按「完成，通知家人」才會存進「藥品設定」</b>；沒完成前，長輩的提醒和藥品設定都不會變。先關掉也可以，進度會留著，回來接著做。{draft && Object.keys(draft.ok || {}).length > 0 && <button onClick={restart} className="ml-1 underline font-bold">從頭重新核對</button>}</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setRxOpen(true)} className="bg-blue-50 text-blue-700 font-black py-2.5 rounded-xl flex items-center justify-center gap-1"><CameraIcon className="w-5 h-5" />拍處方箋／藥袋</button>
              <button onClick={() => setEditing(emptyMed())} className="bg-blue-50 text-blue-700 font-black py-2.5 rounded-xl flex items-center justify-center gap-1"><PlusIcon className="w-5 h-5" />手動新增</button>
            </div>
            {changeBox}
            {!meds.length && <p className="text-gray-700">還沒有藥品，請先拍處方箋或手動新增。</p>}
            {meds.map((m) => (
              <div key={m.id} className={`rounded-2xl border-2 p-3 ${isDel(m.id) ? 'border-red-200 bg-red-50' : skip[m.id] ? 'border-gray-200 bg-gray-50 opacity-60' : ok[m.id] ? 'border-green-400 bg-green-50' : 'border-gray-200'}`}>
                <div className="flex gap-3 items-start">
                  <PhotoPick onPick={(url) => stageMed({ ...m, photo: url })} className="relative cursor-pointer shrink-0"><MedThumb med={m} size="w-20 h-20" zoom={false} />{!medImg(m) && <span className="absolute -bottom-1 inset-x-0 text-center text-xs font-black text-blue-700">加照片</span>}</PhotoPick>
                  <div className="min-w-0">
                    {isDel(m.id) && <span className="inline-block text-xs font-black px-2 py-0.5 rounded mb-0.5 bg-red-600 text-white">將刪除（按完成後從藥品設定移除）</span>}
                    {(() => {
                      const k = pendKind(m.id);
                      if (!k || isDel(m.id)) return null;
                      const d = k === 'edit' && origById[m.id] ? medDiff(origById[m.id], m) : '';
                      return <span className={`inline-block text-xs font-black px-2 py-0.5 rounded mb-0.5 ${k === 'add' ? 'bg-purple-600 text-white' : d ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-900'}`}>{k === 'add' ? '★ 這次新增的藥' : d ? `★ 用法改了：${d}` : '資料已更新'}（補完才存進藥品設定）</span>;
                    })()}
                    <div className="text-lg font-black text-gray-900 leading-tight">{m.name} <span className="text-base font-bold text-gray-600">{m.dose}</span></div>
                    <div className="text-sm text-gray-700">{(m.slots || []).length ? `${slotsText(m.slots)}・${m.meal || ''}` : '需要時才吃'}{lookShort(m.look) ? `・外觀：${lookShort(m.look)}` : ''}</div>
                    {(origById[m.id] ? hasStock(origById[m.id]) : hasStock(m) && !pendKind(m.id)) && <div className="text-xs text-gray-500">目前記錄剩 {qtyText(m, (origById[m.id] || m).stock)}</div>}
                    {pendKind(m.id) && m.rxTotal > 0 && <div className="text-xs font-bold text-blue-800">這次藥袋：{qtyText(m, m.rxTotal)}{m.rxDays ? `，${m.rxDays} 天份` : ''}</div>}
                  </div>
                </div>
                {isDel(m.id) ? (
                  <button onClick={() => undelMed(m)} className="w-full mt-2 bg-white border-2 border-red-200 text-red-700 font-bold py-2 rounded-xl text-sm">取消刪除</button>
                ) : (
                  <div className="grid grid-cols-4 gap-2 mt-2">
                    <button onClick={() => setEditing(m)} className="bg-gray-100 text-gray-700 font-bold py-2 rounded-xl text-sm">修改</button>
                    <button onClick={() => { setSkip((x) => ({ ...x, [m.id]: !x[m.id] })); setOk((x) => ({ ...x, [m.id]: false })); }} className="bg-gray-100 text-gray-700 font-bold py-2 rounded-xl text-sm">{skip[m.id] ? '要補' : '這次不補'}</button>
                    <button onClick={() => delMed(m)} className="bg-red-50 text-red-700 font-bold py-2 rounded-xl text-sm">刪除</button>
                    {!skip[m.id] && <button onClick={() => setOk((x) => ({ ...x, [m.id]: !x[m.id] }))} className={`font-black py-2 rounded-xl text-sm ${ok[m.id] ? 'bg-green-600 text-white' : 'bg-white border-2 border-green-600 text-green-700'}`}>{ok[m.id] ? '✓ 正確' : '正確'}</button>}
                  </div>
                )}
              </div>
            ))}
            {nav(() => setStep('box'), () => setStep(noBox ? 'finish' : 'method'), allOk ? (noBox ? '下一步：更新藥量' : '下一步：怎麼分') : `還有 ${inUse.filter((m) => !ok[m.id]).length} 項沒按正確`, !allOk)}
          </div>
        )}

        {step === 'method' && (
          <div className={`${card} space-y-4`}>
            {head(3, `怎麼分（${REFILL_BOX.find((b) => b.k === o.box)?.label}）`)}
            {noBox ? (
              <>
                <div className="rounded-2xl bg-green-50 border-2 border-green-200 p-4 space-y-1">
                  <div className="font-black text-green-900">沒有藥盒，不用分格</div>
                  <div className="text-sm text-green-900">藥放在原本的藥袋裡就好。下一步直接更新藥量（藥袋上的數量已經幫你帶入），長輩照平常的時間提醒吃藥，不會提醒開哪一格。</div>
                </div>
                {nav(() => setStep('verify'), () => setStep('finish'), '下一步：更新藥量', false)}
              </>
            ) : (
              <>
            <div className="space-y-2">
              <div className="font-black text-gray-800">家屬的決定</div>
              {check('prepacked', '診所已經把早、中、晚分成藥包（藥混在一起）')}
              {check('confuse', '長輩容易搞混，希望打開一格就是一次的量')}
              {o.box === 'wifi' && <div className="rounded-2xl border-2 border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">每一格放什麼由藥盒決定：一排一天，每排 {o.wbox?.cols.length} 格（{o.wbox?.cols.map(colLongLabel).join('、')}）。</div>}
              {o.box !== 'rack' && o.box !== 'wifi' && (
                <div className="rounded-2xl border-2 border-gray-200 p-3 space-y-2">
                  <div className="text-sm font-black text-gray-800">每一格放什麼</div>
                  <div className="text-base font-bold text-gray-900">{o.mixSlots && o.box !== '28' ? '一天的藥放同一格' : '每個時段一格：早上、中午、晚上、睡前各一格'}</div>
                  <label className="flex items-start gap-2 rounded-xl p-2 bg-gray-50 cursor-pointer">
                    <input type="checkbox" className="mt-1 w-5 h-5" checked={!!o.mixPhase} onChange={(e) => setOpt('mixPhase', e.target.checked)} />
                    <span><span className="block font-bold text-gray-900">飯前、飯後、隨餐的藥合併在同一格</span><span className="block text-xs text-gray-600">不勾：同一個時段如果有飯前和飯後的藥，會分成兩格</span></span>
                  </label>
                  {(o.box === '7' || o.box === 'custom') && (
                    <label className="flex items-start gap-2 rounded-xl p-2 bg-gray-50 cursor-pointer">
                      <input type="checkbox" className="mt-1 w-5 h-5" checked={!!o.mixSlots} onChange={(e) => setO((x) => ({ ...x, mixSlots: e.target.checked, mixPhase: e.target.checked || x.mixPhase }))} />
                      <span><span className="block font-bold text-gray-900">一天的藥全放同一格</span><span className="block text-xs text-gray-600">早、中、晚、睡前的藥放在一起（7 格藥盒通常這樣放）</span></span>
                    </label>
                  )}
                  {(o.mixPhase || o.mixSlots) && inUse.some((m) => per[m.id] === 'bag') && <div className="text-xs font-bold text-amber-800 bg-amber-50 rounded-lg px-2 py-1">選「整袋放」的藥不會放進格子；要全部放進去，請在下面把那些藥改成「拆開分」。</div>}
                </div>
              )}
              {o.box !== 'rack' && o.box !== 'wifi' && (
                <div className="rounded-2xl border-2 border-gray-200 p-3 space-y-2" role="radiogroup" aria-label="每一格放幾天的量">
                  <div className="text-sm font-black text-gray-800">每一格放幾天的量</div>
                  {[[false, '一格放一天的量', '每天用不同的格子（7 天就要 7 倍的格子）'], [true, '一格放好幾天的量', '例如早上那一格一次放 7 天或 28 天的早上藥，每次從同一格拿一次的量']].map(([v, t, d]) => (
                    <label key={t} className={`flex items-start gap-2 rounded-xl p-2 cursor-pointer ${!!o.stack === v ? 'bg-blue-50' : ''}`}>
                      <input type="radio" name="cellDays" className="mt-1" checked={!!o.stack === v} onChange={() => setOpt('stack', v)} />
                      <span><span className="block font-bold text-gray-900">{t}</span><span className="block text-xs text-gray-600">{d}</span></span>
                    </label>
                  ))}
                  {o.stack && <div className="text-xs font-bold text-amber-800 bg-amber-50 rounded-lg px-2 py-1">同一格裡有好幾天的藥，每次只拿一次的量；長輩如果容易拿錯，建議選「一格放一天的量」。</div>}
                </div>
              )}
              {o.box === '7' && !o.mixSlots && <div className="text-xs text-gray-600">7 格藥盒是一天一格，通常要勾上面的「一天的藥全放同一格」（格子裡可以再放小夾鏈袋分開）。</div>}
              {o.box === '28' && !o.stack && <div className="text-xs text-gray-600">28 格藥盒照實際位置放：一排一天（週日～週六），每排早、中、晚、睡前各一格；同一個時段的飯前、飯後藥自動放同一格（每一格會寫清楚哪一種飯前、哪一種飯後）。</div>}
              <p className="text-xs text-gray-500">這些都要家屬自己決定，系統不會自己合併。</p>
            </div>
            <label className="block"><span className="font-black text-gray-800">這次準備幾天</span>
              <div className="flex items-center gap-3 mt-1">
                <input type="range" min="1" max={cap} value={Math.min(o.days, cap)} onChange={(e) => setO((x) => ({ ...x, days: Number(e.target.value), daysTouched: true }))} className="flex-1" aria-label="準備幾天" />
                <span className="text-xl font-black w-16 text-right">{Math.min(o.days, cap)} 天</span>
              </div>
              <span className="text-xs text-gray-500">{o.box === '7' || o.box === '28' || o.box === 'wifi' ? '藥盒最多裝 7 天' : '最多 28 天'}；只影響拆開分的格子，整袋放的藥不用分天。</span>
              {wifiMissDays.length > 0 && <div className="mt-1 text-xs font-bold text-amber-800 bg-amber-50 rounded-lg px-2 py-1">藥盒沒有 {[...new Set(wifiMissDays.map((d) => BOX_DAYS[weekdayOf(d)]))].join('、')} 這一排：{wifiMissDays.map(mdText).join('、')} 的藥不會放進藥盒。可以少準備幾天，或到「設定 → Wi-Fi 智慧藥盒」多勾幾天。</div>}
            </label>
            <div className="flex gap-2 text-sm">{[[false, '今天開始吃'], [true, '明天開始吃']].map(([v, l]) => <button key={l} onClick={() => setOpt('startTomorrow', v)} className={`flex-1 py-2 rounded-xl font-bold ${o.startTomorrow === v ? 'bg-slate-900 text-white' : 'bg-gray-100 text-gray-700'}`}>第 1 格：{l}</button>)}</div>

            <div className="rounded-2xl bg-blue-50 border-2 border-blue-200 p-4 space-y-2">
              <div className="text-xs font-bold text-blue-700">依藥品特性和藥盒規則建議</div>
              <div className="text-lg font-black text-blue-900">建議：{METHOD_TEXT[methodOf(rec.per, inUse.map((m) => m.id))]}</div>
              <div className="text-sm text-blue-900">{rec.why}。<b>建議僅供參考，每一種藥請自己選「拆開分」或「整袋放」</b>（可以按「照建議」一次選好）。</div>
              <div className="text-xs text-blue-900 bg-white/70 rounded-lg px-2 py-1">拆開分：把藥從藥袋拿出來，分到每一格。整袋放：藥留在藥袋裡，整袋放進格子或籃子。</div>
              <div className="grid grid-cols-3 gap-1.5">
                {[['split', '全部拆開分'], ['bag', '全部整袋放'], ['rec', '照建議']].map(([k, l]) => {
                  const free = inUse.filter((m) => !lockedBag(m));
                  const on = free.length > 0 && free.every((m) => per[m.id] === (k === 'rec' ? rec.per[m.id] || 'bag' : k));
                  return <button key={l} onClick={() => setOverride(Object.fromEntries(free.map((m) => [m.id, k === 'rec' ? rec.per[m.id] || 'bag' : k])))} className={`py-2 rounded-xl text-sm font-black ${on ? 'bg-blue-600 text-white' : 'bg-white text-blue-700 border-2 border-blue-200'}`}>{l}</button>;
                })}
              </div>
              {unchosen.length > 0 && <div className="text-sm font-black text-red-700">還有 {unchosen.length} 種藥沒選分法</div>}
              {inUse.some((m) => lockedBag(m)) && <div className="text-xs text-blue-900">藥水、外用、要冷藏、需要時吃的藥不能拆開分，選「全部拆開分」時還是整袋放。</div>}
              {inUse.map((m) => {
                const b = bagReason(m);
                const locked = lockedBag(m);
                return (
                  <div key={m.id} className="flex items-center justify-between gap-2 bg-white rounded-xl p-2">
                    <div className="min-w-0"><div className="font-bold text-gray-900 text-sm">{m.name}</div><div className="text-xs text-gray-500">{b ? b.why : !per[m.id] ? `還沒選・建議${rec.per[m.id] === 'split' ? '拆開分' : '整袋放'}` : per[m.id] === 'split' ? '拆開分' : '整袋放'}</div></div>
                    <div className="flex shrink-0 rounded-lg overflow-hidden border border-gray-200 text-xs font-black">
                      {[['split', '拆開分'], ['bag', '整袋放']].map(([k, l]) => (
                        <button key={k} disabled={locked && k === 'split'} onClick={() => setOverride((x) => ({ ...x, [m.id]: k }))} className={`px-2 py-1.5 ${per[m.id] === k ? 'bg-blue-600 text-white' : locked && k === 'split' ? 'bg-gray-50 text-gray-300' : 'bg-white text-gray-600'}`}>{l}</button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {!unchosen.length && tooMany && (
              <div className="rounded-2xl bg-red-50 border-2 border-red-300 p-4 space-y-1.5">
                <div className="text-lg font-black text-red-800">這樣分需要 {cells.length} 格，你的藥盒只有 {capBox} 格，請修改分法</div>
                <div className="text-sm font-bold text-red-900">可以試試：</div>
                <ul className="list-disc pl-5 text-sm text-red-900 space-y-0.5">{fixTips.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            )}
            {!unchosen.length && !tooMany && Number.isFinite(capBox) && <div className="text-sm font-bold text-green-800 bg-green-50 rounded-xl px-3 py-2">需要 {cells.length} 格，藥盒有 {capBox} 格，放得下 ✓</div>}
            {nav(() => setStep('verify'), () => setStep('plan'), unchosen.length ? `還有 ${unchosen.length} 種藥沒選分法` : tooMany ? '格子不夠，請先修改分法' : '下一步：看分格建議', !methodReady)}
              </>
            )}
          </div>
        )}

        {step === 'plan' && (
          <div className={`${card} space-y-4`}>
            {head(4, `分格建議（共 ${cells.length} 格）`)}
            <div className="text-sm text-gray-700">{METHOD_TEXT[method]}{until ? `・第 1 格是 ${mdText(start)}，可以吃到 ${mdText(until)}` : ''}</div>
            {o.box === 'wifi'
              ? <div className="rounded-2xl bg-blue-50 border-2 border-blue-200 p-3 text-sm text-blue-900 font-bold">格子位置跟實際藥盒一樣：一排一天、每格一個時間（藥盒上已標好星期和飯前飯後）。放藥時，藥盒會把要放的那一格亮藍燈。</div>
              : fixedBoxOf(o)
              ? <div className="rounded-2xl bg-blue-50 border-2 border-blue-200 p-3 text-sm text-blue-900 font-bold">格子位置照 28 格藥盒：一排一天（看藥盒上的星期），每排早、中、晚、睡前 4 格。不用寫號碼，照星期和時段放就好；飯前、飯後的藥放同一個時段格。</div>
              : <div className="rounded-2xl bg-amber-50 border-2 border-amber-200 p-3 text-sm text-amber-900 font-bold">請在每個格子、盒子、籃子、夾鏈袋或小杯上寫上號碼 1、2、3…（下一頁也可以列印號碼貼紙）。</div>}
            <BoxOrGrid o={o} cells={cells} lit={peek ? [peek] : []} onPick={(c) => setPeek((p) => (p === c.no ? 0 : c.no))} />
            <div className="text-xs text-gray-500 text-center">點格子可以看那一格放什麼</div>
            {(wifiMissDays.length > 0 || wifiAway) && (
              <div className="rounded-2xl bg-red-50 border-2 border-red-300 p-3 text-sm text-red-900 space-y-1">
                <div className="font-black">⚠ 這些藥不會放進 Wi-Fi 藥盒，到時間藥盒不會亮（手機照常提醒）</div>
                {wifiMissDays.length > 0 && <div>藥盒沒有那一排的日子：{wifiMissDays.map((d) => `${mdText(d)}（${BOX_DAYS[weekdayOf(d)]}）`).join('、')}</div>}
                {wifiAway && <div>藥盒沒有那個時段的格子：{wifiAway.meds.map((x) => byId[x.id]?.name).filter(Boolean).join('、')}（另外整袋放，第 {wifiAway.no} 格）</div>}
              </div>
            )}
            {peek > 0 && cells.filter((c) => c.no === peek).map((c) => cellCard(c))}
            {nav(() => setStep('method'), () => { setPlaceIdx(0); setPlaced({}); setStep('place'); }, '確定，開始補藥', !cells.length)}
            <details className="rounded-2xl border-2 border-gray-200 p-3" open={bagGroups.length > 0 && cells.some((c) => c.kind === 'bag')}>
              <summary className="font-black text-gray-700 cursor-pointer">看全部 {cells.length} 格各放什麼（不用看也可以直接開始）</summary>
              <div className="space-y-2 mt-2">{cells.map((c) => cellCard(c))}</div>
            </details>
          </div>
        )}

        {step === 'place' && s && (
          <div className={`${card} space-y-4`}>
            {head(5, `一包一包放（${Object.keys(placed).length}/${steps.length}）`)}
            {serverMode && (
              <div className="space-y-1">
                <div className="text-sm font-bold text-gray-700">{snap.busy ? '辨識中…' : '照這包藥袋，告訴我放哪一格'}</div>
                <div className="grid grid-cols-2 gap-2">
                  {[[true, '📷 拍照'], [false, '🖼 上傳圖片']].map(([cam, l]) => (
                    <label key={l} className={`flex items-center justify-center font-black py-3 rounded-2xl cursor-pointer ${snap.busy ? 'bg-gray-200 text-gray-500' : 'bg-blue-50 text-blue-700'}`}>
                      {l}
                      <input type="file" accept="image/*" {...(cam ? { capture: 'environment' } : {})} className="hidden" disabled={snap.busy} onChange={(e) => { snapBag(e.target.files?.[0]); e.target.value = ''; }} />
                    </label>
                  ))}
                </div>
              </div>
            )}
            {snap.msg && <div className="text-sm font-bold text-blue-800">{snap.msg}</div>}
            <div className="rounded-2xl bg-blue-600 text-white p-4">
              <div className="text-sm opacity-90">第 {placeIdx + 1} 包{s.kind === 'packet' ? '（診所藥包）' : ''}</div>
              <div className="flex items-center gap-3">
                {s.medId && medImg(byId[s.medId]) && <img src={medImg(byId[s.medId])} onError={hideBrokenImg} alt={`${s.title}的照片`} className="w-20 h-20 rounded-xl object-cover border-2 border-white shrink-0" />}
                <div className="text-2xl font-black">{s.title} {s.medId && <span className="text-lg">{byId[s.medId]?.dose}</span>}</div>
              </div>
              {s.medId && lookShort(byId[s.medId]?.look) && <div className="mt-1 inline-block bg-white/20 rounded-lg px-2 py-0.5 text-lg font-bold">外觀：{lookShort(byId[s.medId].look)}</div>}
              {s.kind === 'packet' && <div className="text-sm opacity-90">{inUse.filter((m) => (m.slots || []).includes(s.slot) && !bagReason(m)).map((m) => `${m.name}${lookShort(m.look) ? `（${lookShort(m.look)}）` : ''}`).join('、')}</div>}
              <div className="text-3xl font-black mt-2">放第 {s.cells.length > 6 ? `${s.cells.slice(0, 3).join('、')}…${s.cells[s.cells.length - 1]}` : s.cells.join('、')} 格</div>
              <div className="text-lg font-bold">{s.each}{s.total ? `，${s.total}` : ''}</div>
            </div>
            {wifiN > 0 && serverMode && (
              <div className={`rounded-xl px-3 py-2 text-sm font-bold ${boxLive && boxLive.seen && Date.now() - boxLive.seen < 25000 ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>
                {(() => {
                  const fresh = boxLive && boxLive.seen && Date.now() - boxLive.seen < 25000;
                  if (fresh) return '✅ 藥盒已連線：要放的格子正在閃藍燈，放好的格子亮淡綠';
                  if (boxLive && !boxLive.seen) return '⚠ 藥盒還沒連線過：確認藥盒已燒錄新版程式並用 USB 寫入設定';
                  if (boxLive?.power !== 'usb') return '👆 藥盒在省電睡覺：按一下藥盒的黃色按鈕叫醒它，幾秒後要放的格子就會亮藍燈';
                  return '⚠ 藥盒沒有連線：看藥盒螢幕是不是顯示 No WiFi，或拔插電源重開；藍燈沒亮也可以照下面的格子圖放';
                })()}
              </div>
            )}
            <BoxOrGrid o={o} cells={cells} lit={s.cells} done={steps.filter((x) => placed[x.key]).flatMap((x) => x.cells).filter((n) => !s.cells.includes(n))} />
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => setPlaceIdx((i) => Math.max(0, i - 1))} disabled={placeIdx === 0} className={`font-black py-3 rounded-2xl ${placeIdx === 0 ? 'bg-gray-100 text-gray-300' : 'bg-gray-100 text-gray-700'}`}>上一包</button>
              <button onClick={() => { const np = { ...placed, [s.key]: true }; setPlaced(np); setSnap({ busy: false, msg: '' }); const nx = steps.findIndex((x, i) => i > placeIdx && !np[x.key]); const any = steps.findIndex((x) => !np[x.key]); if (nx >= 0) setPlaceIdx(nx); else if (any >= 0) setPlaceIdx(any); else setStep('finish'); }} className="col-span-2 bg-green-600 text-white font-black py-3 rounded-2xl">放好了，下一包</button>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-bold text-gray-500">全部藥包（點一下跳過去）</div>
              {steps.map((x, i) => (
                <button key={x.key} onClick={() => setPlaceIdx(i)} className={`w-full text-left rounded-xl px-3 py-2 text-sm flex justify-between ${i === placeIdx ? 'bg-blue-50 border-2 border-blue-300' : 'bg-gray-50'}`}>
                  <span className="min-w-0"><span className="font-bold text-gray-800">{placed[x.key] ? '✓ ' : ''}{x.title}</span>{x.medId && lookShort(byId[x.medId]?.look) && <span className="block text-xs text-gray-500">外觀：{lookShort(byId[x.medId].look)}</span>}</span><span className="text-gray-500 shrink-0">格 {x.cells.length > 4 ? `${x.cells[0]}…${x.cells[x.cells.length - 1]}` : x.cells.join('、')}</span>
                </button>
              ))}
            </div>
            <button onClick={() => setStep('plan')} className="w-full text-sm text-gray-500 font-bold py-2">回到分格建議</button>
          </div>
        )}

        {step === 'finish' && (
          <div className={`${card} space-y-4`}>
            {head(TOTAL, '補完了：更新藥量')}
            <p className="text-sm text-gray-600">請確認每一種藥<b>現在總共有多少</b>（{noBox ? '藥袋裡' : '格子裡＋藥袋裡'}）。照藥袋匯入的藥已經幫你算好「原本剩下＋這次領的」；不知道可以空著，維持原本的記錄。</p>
            {changeBox}
            {inUse.map((m) => {
              const q = splitQty(m.id);
              return (
                <div key={m.id} className="flex items-center justify-between gap-2 border-b border-gray-100 pb-2">
                  <MedThumb med={m} size="w-16 h-16" />
                  <div className="min-w-0 flex-1"><div className="font-black text-gray-900">{m.name}</div>{lookShort(m.look) && <div className="text-xs font-bold text-gray-700">外觀：{lookShort(m.look)}</div>}<div className="text-xs text-gray-500">原本剩 {origById[m.id] && hasStock(origById[m.id]) ? qtyText(m, origById[m.id].stock) : '—'}{pendKind(m.id) && m.rxTotal > 0 ? `・這次領 ${qtyText(m, m.rxTotal)}` : ''}{q ? `・分進格子 ${qtyText(m, q)}` : ''}</div></div>
                  <div className="flex items-center gap-1 shrink-0"><input type="number" min="0" step="any" inputMode="decimal" value={stockIn[m.id] ?? ''} placeholder={hasStock(m) ? fmtQty(m.stock) : '數量'} onChange={(e) => setStockIn((x) => ({ ...x, [m.id]: e.target.value }))} className="w-20 border-2 border-gray-200 rounded-xl px-2 py-2 text-right" aria-label={`${m.name} 總共多少`} /><span className="text-sm font-bold text-gray-700 w-8">{qtyUnit(m)}</span></div>
                </div>
              );
            })}
            <label className="block"><span className="font-bold text-gray-700">下次回診或領藥日（選填）</span><input type="date" value={pickup} onChange={(e) => setPickup(e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 mt-1" /></label>
            <label className="block"><span className="font-bold text-gray-700">補藥的人（會用 LINE 告訴其他家人）</span><input value={by} onChange={(e) => setBy(e.target.value)} placeholder="例如：小明" className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 mt-1" /></label>
            <div className="text-xs text-gray-500">LINE 通知只寫「誰補好藥、可以吃到幾月幾日」，不會寫藥名。</div>
            {pendCount > 0 && <div className="text-sm font-bold text-purple-900 bg-purple-50 rounded-xl px-3 py-2">按下完成後，補藥時拍照匯入或修改的藥會一起存進「藥品設定」：{[pend.add.length && `新加入 ${pend.add.length} 種`, Object.keys(pend.edit).length && `修改 ${Object.keys(pend.edit).length} 種`, (pend.del || []).length && `刪除 ${pend.del.length} 種`].filter(Boolean).join('、')}</div>}
            {nav(() => setStep(noBox ? 'verify' : 'place'), finish, '完成，通知家人', false)}
          </div>
        )}
      </div>
    </div>
  );
};

// 藥品設定頁的「擺藥說明」：照上次補藥選的藥盒寫，沒選過就請家屬先到補藥選藥盒
const PillboxGuide = ({ data, card, onRefill }) => {
  const p = data.refillPlan;
  const byId = Object.fromEntries((data.meds || []).map((m) => [m.id, m]));
  const boxLabel = p ? (p.box === 'none' ? '沒有藥盒' : REFILL_BOX.find((b) => b.k === p.box)?.label || '藥盒') : '';
  const changedAfter = p && (data.medChanges || []).some((c) => c.at && c.at > p.at);
  const slotRows = () => SLOTS.map((sl) => {
    const doses = dosesForSlot(data, sl.key);
    if (!doses.length) return null;
    return (
      <div key={sl.key} className="flex items-start gap-3">
        <span className={`text-xs font-bold text-white px-2 py-0.5 rounded shrink-0 mt-0.5 ${sl.solid}`}>{sl.label}</span>
        <div className="text-sm min-w-0 space-y-0.5">
          {doses.map((x) => (
            <div key={x.key} className="text-gray-700 flex items-center gap-1.5 flex-wrap">
              {x.phase && <PhaseChip phase={x.phase} />}<span className="font-bold">{x.time}</span><span>{x.meds.map((m) => m.name).join('、')}</span>
            </div>
          ))}
        </div>
      </div>
    );
  });
  const cellLine = (c) => {
    const what = c.meds.map((x) => byId[x.id] && `${byId[x.id].name}${x.qty !== undefined ? ` ${qtyText(byId[x.id], x.each ?? x.qty)}` : ''}`).filter(Boolean).join('、');
    const when = c.kind === 'split' ? (c.slot ? `${slotOf(c.slot).label}${c.phase ? phaseOf(c.phase).label : ''}` : '一整天') : c.label;
    return (
      <div key={c.no} className="flex items-start gap-2 text-sm">
        <span className="w-7 h-7 rounded-lg bg-slate-900 text-white font-black flex items-center justify-center shrink-0">{c.no}</span>
        <div className="min-w-0"><div className="font-bold text-gray-900">{when}</div><div className="text-gray-600">{what}</div></div>
      </div>
    );
  };
  let body;
  if (!p) {
    body = (
      <>
        <p className="text-sm text-gray-600 mt-1">還沒有選藥盒。到「補藥」從選藥盒開始，選好以後，這裡會照你的藥盒寫出每一格放什麼。</p>
        <button onClick={onRefill} className="mt-3 w-full bg-blue-600 text-white font-black py-2.5 rounded-xl">到補藥選藥盒</button>
      </>
    );
  } else if (p.box === 'none') {
    body = (
      <>
        <p className="text-sm text-gray-600 mt-1">沒有藥盒：藥放在原本的藥袋裡，到時間照下面拿。同一餐有飯前、飯後的藥，要分兩次吃。</p>
        <div className="mt-3 space-y-2">{slotRows()}</div>
      </>
    );
  } else {
    const split = p.cells.filter((c) => c.kind === 'split');
    const bags = p.cells.filter((c) => c.kind !== 'split');
    const day1 = split.filter((c) => !c.day || c.day === 1);
    const how = [
      p.box === 'rack' ? '藥袋整袋直立放進編號的格子。' : p.mixSlots && p.box !== '28' ? '一天的藥放同一格。' : '每個時段一格（早上、中午、晚上、睡前）。',
      p.box !== 'rack' && !(p.mixSlots && p.box !== '28') && (p.mixPhase ? '飯前、飯後、隨餐的藥放同一格，可以用小藥杯分開，飯前在最前面。' : '同一個時段的飯前、飯後藥分開放不同格。'),
      p.stack ? `一格放 ${p.days} 天的量，每次從同一格拿一次的量。` : split.length && p.days > 1 ? `第 1 天用第 ${day1[0]?.no}～${day1[day1.length - 1]?.no} 格，之後每天往後接，共 ${p.days} 天。` : '',
    ].filter(Boolean);
    body = (
      <>
        <p className="text-sm text-gray-600 mt-1">{how.join('')}</p>
        <div className="mt-3 space-y-2">
          {day1.length > 0 && <div className="text-xs font-black text-gray-500">{p.stack ? '每一格' : '第 1 天的格子'}</div>}
          {day1.map(cellLine)}
          {bags.length > 0 && <div className="text-xs font-black text-gray-500 pt-1">整袋放的格子</div>}
          {bags.map(cellLine)}
        </div>
      </>
    );
  }
  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-black text-gray-800">🧩 擺藥說明{boxLabel ? `：${boxLabel}` : ''}</h2>
        {p && <button onClick={onRefill} className="shrink-0 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 font-black text-sm">換藥盒</button>}
      </div>
      {changedAfter && <div className="mt-2 text-xs font-bold text-amber-900 bg-amber-50 rounded-lg px-2 py-1">補藥以後藥品有改過，這份說明可能跟現在不一樣，下次補藥會重新排。</div>}
      {body}
    </div>
  );
};

// 藥品頁「補藥」：目前的格子對照表、開始補藥
const RefillHome = ({ data, onStart, onPrint }) => {
  const p = data.refillPlan;
  const byId = Object.fromEntries((data.meds || []).map((m) => [m.id, m]));
  const card = 'bg-white rounded-3xl shadow-sm p-5';
  return (
    <>
      {refillDraftGet()
        ? <div className="grid grid-cols-2 gap-2">
            <button onClick={onStart} className="bg-blue-600 text-white font-black text-lg py-4 rounded-2xl">接著補藥</button>
            <button onClick={() => { refillDraftClear(); onStart(); }} className="bg-white border-2 border-blue-200 text-blue-700 font-black text-lg py-4 rounded-2xl">重新開始</button>
          </div>
        : <button onClick={onStart} className="w-full bg-blue-600 text-white font-black text-lg py-4 rounded-2xl">{p ? '開始新的補藥' : '開始補藥'}</button>}
      {!p && <div className={`${card} text-sm text-gray-700 space-y-1`}><div className="font-black text-gray-900 text-base">補藥怎麼做</div><p>1. 先選藥盒（沒有藥盒也可以）　2. 核對藥品，每一項按「正確」　3. 選怎麼分　4. 看分格建議，在格子上寫號碼　5. 一包一包放　6. 更新藥量，用 LINE 通知家人。沒有藥盒只要 1、2 和更新藥量。</p></div>}
      {p && (
        <div className={`${card} space-y-3`}>
          <div className="flex justify-between items-start gap-2">
            <div><div className="text-lg font-black text-gray-900">{p.cells.length ? '目前的格子對照表' : '上次補藥'}</div><div className="text-sm text-gray-600">{mdText(dateKey(new Date(p.at)))} {p.by ? `${p.by}補藥` : ''}・{METHOD_TEXT[p.method]}{p.until ? `・可以吃到 ${mdText(p.until)}` : ''}</div></div>
            <button onClick={onPrint} className="shrink-0 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 font-black text-sm">列印</button>
          </div>
          {p.until && p.until < dateKey() && <div className="text-sm font-bold text-red-700">拆開分的格子已經吃完了，該補藥了。</div>}
          {!p.cells.length && <div className="text-sm text-gray-700">這次沒有用藥盒，藥放在原本的藥袋裡，不用分格。藥快吃完時會照剩下的量提醒補藥。</div>}
          <div className="space-y-1.5">
            {p.cells.map((c) => (
              <div key={c.no} className="rounded-2xl bg-gray-50 p-3 space-y-2">
                <div className="flex gap-3 items-center"><span className="w-9 h-9 rounded-xl bg-slate-900 text-white text-lg font-black flex items-center justify-center shrink-0">{c.no}</span><div className="font-black text-gray-900">{cellWhen(c, p, data.settings) || c.label}</div></div>
                <CellMedRows c={c} byId={byId} />
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};


// ---------- 用藥表：照時間排，每個時段列出藥名、顆數、外觀、注意事項（家屬版） ----------
const MedTable = ({ data }) => {
  const day = dateKey();
  const rows = SLOTS.map((s) => ({ s, doses: dosesForSlot(data, s.key, day) })).filter((r) => r.doses.length);
  if (!rows.length) return <div className="bg-white rounded-2xl p-5 text-gray-500 font-bold">還沒有設定藥品。到「藥品設定」新增，或拍處方箋匯入。</div>;
  return (
    <div className="space-y-3">
      {rows.map(({ s, doses }) => (
        <div key={s.key} className={`rounded-2xl border-2 p-2.5 ${s.card}`}>
          <div className={`text-xl font-black px-1 ${s.text}`}>{s.label}<span className="text-base font-bold ml-2">{MEAL_NAME[s.key] ? `${MEAL_NAME[s.key]} ` : ''}{data.settings.slots[s.key]}</span></div>
          <div className="space-y-2 mt-1.5">
            {doses.map((x) => (
              <div key={x.key} className="space-y-1.5">
                {x.phase && <div className="flex items-center gap-2 px-1"><PhaseChip phase={x.phase} /><span className="font-black text-gray-800">{x.time}</span>{x.count > 1 && <span className="text-sm text-gray-500 font-bold">{cupWhere(x)}</span>}</div>}
                {x.meds.map((m) => (
                  <div key={m.id} className="bg-white rounded-xl p-2.5">
                    <div className="flex gap-3">
                      <MedThumb med={m} size="w-24 h-24" placeholder={false} />
                      <div className="min-w-0 flex-1">
                        <div className="text-lg font-black text-gray-900 leading-snug">{m.name} <span className="text-base font-bold text-gray-600 whitespace-nowrap">{m.dose}</span></div>
                        <UseLine med={m} className="text-sm font-bold text-teal-800 leading-snug mt-0.5" />
                        <div className="-mt-1"><MedTags med={m} /></div>
                        <div className="text-sm text-gray-700 font-bold leading-snug mt-1">外觀：{lookShort(m.look) || <span className="text-gray-400 font-normal">未填（到「藥品設定」補上）</span>}</div><MedInfo med={m} noUse />
                      </div>
                    </div>
                    {m.notes && <div className="text-sm text-amber-900 bg-amber-50 rounded-lg px-2 py-1 mt-1.5 leading-snug">{m.notes}</div>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
      <p className="text-xs text-gray-500">注意事項請依藥袋、醫師或藥師指示填寫。</p>
    </div>
  );
};

// ---------- QR 碼產生（byte 模式、錯誤更正 M；依 Nayuki qrcodegen 演算法簡化） ----------
const QR_ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
const QR_BLK_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
const qrRawModules = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
const qrDataCw = (v) => Math.floor(qrRawModules(v) / 8) - QR_ECC_M[v] * QR_BLK_M[v];
const qrMul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; };
const qrDivisor = (deg) => { const r = new Array(deg - 1).fill(0).concat([1]); let root = 1; for (let i = 0; i < deg; i++) { for (let j = 0; j < r.length; j++) { r[j] = qrMul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = qrMul(root, 2); } return r; };
const qrRemainder = (data, div) => { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= qrMul(c, f); }); } return r; };
function qrEncode(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let v = 1;
  for (; v <= 40; v++) if (4 + (v <= 9 ? 8 : 16) + bytes.length * 8 <= qrDataCw(v) * 8) break;
  if (v > 40) throw new Error('QR 內容太長');
  const bits = [];
  const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, v <= 9 ? 8 : 16); bytes.forEach((b) => put(b, 8));
  const cap = qrDataCw(v) * 8;
  put(0, Math.min(4, cap - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  // 錯誤更正碼＋交錯
  const nb = QR_BLK_M[v], el = QR_ECC_M[v], raw = Math.floor(qrRawModules(v) / 8), nShort = nb - (raw % nb), shortLen = Math.floor(raw / nb);
  const div = qrDivisor(el); const blocks = [];
  for (let i = 0, k = 0; i < nb; i++) { const dat = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += dat.length; const ecc = qrRemainder(dat, div); if (i < nShort) dat.push(0); blocks.push(dat.concat(ecc)); }
  const all = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - el || j >= nShort) all.push(b[i]); });
  // 畫格子
  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (x, y) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), xx = x + dx, yy = y + dy; if (xx >= 0 && xx < n && yy >= 0 && yy < n) set(xx, yy, d !== 2 && d !== 4); } };
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  if (v > 1) {
    const na = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (na * 2 - 2)) * 2, pos = [6];
    for (let p = n - 7; pos.length < na; p -= step) pos.splice(1, 0, p);
    pos.forEach((a, i) => pos.forEach((b, j) => { if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  }
  const format = (mask) => {
    const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412, bit = (i) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const d = ((b >>> i) & 1) === 1, a = n - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, d); set(c, a, d); } }
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
      if (!fn[y][x] && i < all.length * 8) { m[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }
  const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  // 選一個深淺最平均、又少連續同色的遮罩
  let best = null;
  for (let k = 0; k < 8; k++) {
    const t = m.map((row, y) => row.map((d, x) => (!fn[y][x] && MASKS[k](x, y) ? !d : d)));
    let dark = 0, run = 0;
    for (let y = 0; y < n; y++) { let c = 0, prev = null; for (let x = 0; x < n; x++) { if (t[y][x]) dark++; c = t[y][x] === prev ? c + 1 : 1; prev = t[y][x]; if (c === 5) run += 3; else if (c > 5) run++; } }
    for (let x = 0; x < n; x++) { let c = 0, prev = null; for (let y = 0; y < n; y++) { c = t[y][x] === prev ? c + 1 : 1; prev = t[y][x]; if (c === 5) run += 3; else if (c > 5) run++; } }
    const score = run + Math.abs(dark * 20 / (n * n) - 10) * 10;
    if (!best || score < best.score) best = { score, k, t };
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) m[y][x] = best.t[y][x];
  // 寫回正確的格式資訊
  const keep = fn.map((r) => r.slice());
  format(best.k);
  return { size: n, modules: m, fn: keep };
}
// 產生 SVG 的 path（外加 4 格白邊）
const qrPath = (q) => { let d = ''; q.modules.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`; })); return d; };

const QrSvg = ({ text, className = 'w-64 h-64' }) => {
  const q = useMemo(() => { try { return qrEncode(text); } catch (e) { return null; } }, [text]);
  if (!q) return null;
  const s = q.size + 8;
  return <svg viewBox={`0 0 ${s} ${s}`} className={className} shapeRendering="crispEdges" role="img" aria-label="QR 碼"><rect width={s} height={s} fill="#fff" /><path d={qrPath(q)} fill="#000" /></svg>;
};

// ---------- 專業人員協助設定：一次性代碼＋金鑰（金鑰只在 QR 碼的 # 後面，伺服器拿不到） ----------
const b64url = (u8) => bufToB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => b64ToBuf(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
const assistKey = (raw) => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
const newAssist = () => ({ sid: b64url(crypto.getRandomValues(new Uint8Array(16))), key: b64url(crypto.getRandomValues(new Uint8Array(32))) });
const assistLink = (a) => `${window.location.origin}${window.location.pathname}#pro=${a.sid}.${a.key}`;
const parseAssistHash = () => { const m = (window.location.hash || '').match(/^#pro(?:=([A-Za-z0-9_-]{16,64})\.([A-Za-z0-9_-]{40,50}))?$/); return m ? { sid: m[1] || '', key: m[2] || '' } : null; };
// 只傳設定需要的欄位
const ASSIST_MED_FIELDS = ['name', 'dose', 'slots', 'meal', 'withWater', 'avoid', 'notes', 'look', 'imgUrl', 'licenseNo', 'insertUrl', 'ingredient', 'startDate', 'endDate'];
const assistMed = (m) => Object.fromEntries(ASSIST_MED_FIELDS.filter((k) => m[k] !== undefined).map((k) => [k, m[k]]));
const medKey = (m) => String(m.name || '').replace(/\s+/g, '').toLowerCase();
// 新舊藥品比較：新增、改了、停用
const diffMeds = (oldMeds, newMeds) => {
  const om = new Map((oldMeds || []).map((m) => [medKey(m), m]));
  const nm = new Map((newMeds || []).map((m) => [medKey(m), m]));
  const same = (a, b) => JSON.stringify(assistMed(a)) === JSON.stringify(assistMed(b));
  return {
    added: newMeds.filter((m) => !om.has(medKey(m))),
    changed: newMeds.filter((m) => om.has(medKey(m)) && !same(om.get(medKey(m)), m)),
    stopped: (oldMeds || []).filter((m) => !nm.has(medKey(m))),
  };
};

// 個案端：出示 QR 碼 → 等專業人員傳回 → 看差異 → 套用
const AssistRequest = ({ data, update, serverMode, onClose, onDone }) => {
  const [a] = useState(newAssist);
  const [st, setSt] = useState({ phase: serverMode ? 'opening' : 'local', expiresAt: 0, error: '' });
  const [incoming, setIncoming] = useState(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!serverMode) return undefined;
    let stop = false; let timer = null;
    const poll = async () => {
      try {
        const r = await api(`/api/assist/${a.sid}`); const j = await r.json();
        if (stop) return;
        if (r.status === 404) { setSt((s) => ({ ...s, phase: 'expired', error: j.error || '' })); return; }
        if (!r.ok) throw new Error(j.error || 'server');
        if (j.payload) {
          const key = await assistKey(unb64url(a.key));
          const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(j.payload.iv) }, key, b64ToBuf(j.payload.ct));
          setIncoming(JSON.parse(td.decode(pt))); setSt((s) => ({ ...s, phase: 'review' })); return;
        }
        setSt((s) => ({ ...s, phase: j.scanned ? 'working' : 'show', expiresAt: j.expiresAt }));
      } catch (e) { if (!stop) setSt((s) => ({ ...s, error: '連不上伺服器，會自動再試' })); }
      timer = setTimeout(poll, 3000);
    };
    (async () => {
      try {
        const r = await api('/api/assist/open', { method: 'POST', body: JSON.stringify({ sid: a.sid }) });
        const j = await r.json();
        if (!r.ok) { setSt({ phase: 'error', error: j.error || '無法開始' }); return; }
        setSt({ phase: 'show', expiresAt: j.expiresAt, error: '' });
        timer = setTimeout(poll, 3000);
      } catch (e) { setSt({ phase: 'error', error: '連不上伺服器' }); }
    })();
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { stop = true; clearTimeout(timer); clearInterval(t); };
  }, []); // eslint-disable-line
  const cancel = () => { if (serverMode && st.phase !== 'review') api(`/api/assist/${a.sid}`, { method: 'DELETE' }).catch(() => {}); onClose(); };
  const apply = () => {
    const meds = (incoming.meds || []).map((m) => ({ ...emptyMed(), ...assistMed(m), id: uid() }));
    const old = data.meds.find ? data.meds : [];
    update((d) => ({
      ...d,
      meds: meds.map((m) => { const prev = d.meds.find((x) => medKey(x) === medKey(m)); return prev && hasStock(prev) ? { ...m, stock: prev.stock, nextPickup: prev.nextPickup } : m; }),
      medsBackup: { at: new Date().toISOString(), meds: old },
      events: addEvent(d.events, { type: 'assist_applied', message: `專業人員${incoming.by ? `（${incoming.by}）` : ''}協助設定：${meds.length} 種藥` }),
    }));
    onDone?.(meds.length);
  };
  const left = Math.max(0, Math.round(((st.expiresAt || 0) - now) / 1000));
  const diff = incoming ? diffMeds(data.meds, incoming.meds || []) : null;
  return (
    <div className="fixed inset-0 z-50 bg-gray-900/60 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full max-w-lg rounded-t-[2rem] sm:rounded-[2rem] p-6 max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex justify-between items-center"><h2 className="text-xl font-black text-gray-900">請專業人員協助設定</h2><button onClick={cancel} className="p-2 rounded-xl bg-gray-100" aria-label="關閉"><XIcon className="w-6 h-6" /></button></div>
        {st.phase === 'local' && <p className="text-gray-700">這個功能要連到伺服器才能用。請用家人給的完整連結（雲端同步）開啟 App。</p>}
        {(st.phase === 'opening') && <p className="text-gray-600">準備中…</p>}
        {st.phase === 'error' && <p className="text-red-700 font-bold">{st.error}</p>}
        {st.phase === 'expired' && <p className="text-red-700 font-bold">{st.error || '這個 QR 碼已經失效'}。請按右上角關掉，再按一次「請專業人員協助設定」。</p>}
        {(st.phase === 'show' || st.phase === 'working') && (
          <>
            <p className="text-gray-700">請專業人員用<b>手機相機</b>掃這個 QR 碼，在他的手機上幫忙設定。設定好會自動傳回來，這個畫面不要關。</p>
            <div className="flex justify-center"><QrSvg text={assistLink(a)} /></div>
            {st.phase === 'show'
              ? <p className="text-center font-bold text-gray-700">等待掃描…　剩 <span className="mono">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span> 失效</p>
              : <p className="text-center font-black text-blue-700">專業人員已經開始設定了，請稍等…</p>}
            {st.error && <p className="text-center text-sm text-amber-700">{st.error}</p>}
            <p className="text-xs text-gray-500">設定內容在專業人員手機上先加密，伺服器只暫存看不懂的密文，取走後立刻刪除。</p>
          </>
        )}
        {st.phase === 'review' && diff && (
          <>
            <div className="rounded-2xl bg-green-50 border-2 border-green-300 p-4"><div className="text-lg font-black text-green-800">專業人員設定好了{incoming.by ? `（${incoming.by}）` : ''}</div><div className="text-sm text-green-800">共 {(incoming.meds || []).length} 種藥。請看一下有哪些改變，再按「套用」。</div></div>
            {[['新增', diff.added, 'text-green-700'], ['改了', diff.changed, 'text-blue-700'], ['停用', diff.stopped, 'text-red-700']].map(([l, list, c]) => list.length > 0 && (
              <div key={l}><div className={`font-black ${c}`}>{l}（{list.length}）</div><div className="text-gray-800">{list.map((m) => `${m.name} ${m.dose || ''}`).join('、')}</div></div>
            ))}
            {!diff.added.length && !diff.changed.length && !diff.stopped.length && <p className="text-gray-700">跟現在的藥品設定一樣，沒有改變。</p>}
            <div className="grid grid-cols-2 gap-3">
              <button onClick={onClose} className="bg-gray-100 text-gray-700 font-black py-3 rounded-2xl">先不要</button>
              <button onClick={apply} className="bg-blue-600 text-white font-black py-3 rounded-2xl">套用</button>
            </div>
            <p className="text-xs text-gray-500">套用前的藥品設定會留一份，之後可以在「藥品設定」復原。</p>
          </>
        )}
      </div>
    </div>
  );
};

// ---------- 專業協助設定版（專業人員的手機；不需要個案的存取碼） ----------
const PRO_VAULT = 'medcare-pro-vault';
const PRO_RECORDS = 'medcare-pro-records';
const proGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const proSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

const ProSheet = ({ rec, onClose }) => {
  const d = { meds: rec.meds.map((m, i) => ({ ...emptyMed(), ...m, id: `p${i}` })), settings: defaultData().settings };
  return (
    <div className="fixed inset-0 z-[60] bg-white overflow-y-auto p-6">
      <div className="max-w-3xl mx-auto space-y-3">
        <div className="flex justify-between items-start no-print">
          <button onClick={onClose} className="bg-gray-100 text-gray-700 font-black px-4 py-2 rounded-xl">返回</button>
          <button onClick={() => { try { window.print(); } catch (e) {} }} className="bg-blue-600 text-white font-black px-4 py-2 rounded-xl">列印／存成 PDF</button>
        </div>
        <h1 className="text-2xl font-black text-gray-900">用藥設定單</h1>
        <div className="text-sm text-gray-700">個案：{rec.label || '（未填）'}　設定時間：{new Date(rec.at).toLocaleString('zh-TW')}　設定人員：{rec.by || '（未填）'}</div>
        <MedTable data={d} />
        <div className="text-sm text-gray-700">吃藥時間依個案 App 的用餐時間設定。有問題請洽設定人員。</div>
      </div>
    </div>
  );
};

// 專業協助設定版：用 App 內的相機掃個案的 QR 碼（Android Chrome 內建 BarcodeDetector）；不支援的手機可以用內建相機或貼上連結
function openAssistFromText(text, onFound) {
  const m = String(text || '').match(/#pro=([A-Za-z0-9_-]{16,64})\.([A-Za-z0-9_-]{40,50})/);
  if (!m) return false;
  // 只取代碼和金鑰，一律在這個網站打開（不跟著 QR 碼跳到別的網址）
  try { window.history.replaceState(null, '', `#pro=${m[1]}.${m[2]}`); } catch (e) {}
  onFound({ sid: m[1], key: m[2] });
  return true;
}

function ProScanner({ onFound }) {
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState('');
  const [paste, setPaste] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const hasDetector = typeof window !== 'undefined' && 'BarcodeDetector' in window;
  const stop = () => { try { (streamRef.current?.getTracks() || []).forEach((t) => t.stop()); } catch (e) {} streamRef.current = null; setOn(false); };
  useEffect(() => () => { try { (streamRef.current?.getTracks() || []).forEach((t) => t.stop()); } catch (e) {} streamRef.current = null; }, []);
  const start = async () => {
    setMsg('');
    if (!navigator.mediaDevices?.getUserMedia) { setMsg('這個瀏覽器不能開相機，請用手機內建的相機 App 掃 QR 碼。'); return; }
    let det = null;
    if (hasDetector) { try { det = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { det = null; } }
    if (!det) { setMsg('這支手機的瀏覽器不支援 App 內掃描（例如 iPhone）。請用手機內建的相機 App 對準 QR 碼，或把連結貼在下面。'); return; }
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = st; setOn(true);
      await new Promise((r) => setTimeout(r, 60));
      const v = videoRef.current; if (!v) { stop(); return; }
      v.srcObject = st; await v.play().catch(() => {});
      const loop = async () => {
        if (!streamRef.current) return;
        try {
          if (v.readyState >= 2) {
            const codes = await det.detect(v);
            for (const c of codes) {
              if (openAssistFromText(c.rawValue, onFound)) { stop(); return; }
              if (c.rawValue) setMsg('這不是用藥小幫手的協助 QR 碼，請掃個案 App 上的 QR 碼。');
            }
          }
        } catch (e) {}
        setTimeout(loop, 250);
      };
      loop();
    } catch (e) {
      stop();
      setMsg(e?.name === 'NotAllowedError' ? '相機權限被拒絕了。請在瀏覽器設定允許這個網站使用相機，或用手機內建的相機 App 掃 QR 碼。' : '打不開相機，請用手機內建的相機 App 掃 QR 碼。');
    }
  };
  return (
    <div className="bg-white rounded-3xl shadow-sm p-5 space-y-3">
      <div className="text-lg font-black text-gray-900">掃個案的 QR 碼開始協助</div>
      <p className="text-sm text-gray-600">請個案在 App 按「請專業人員協助設定」，再按下面的按鈕對準畫面上的 QR 碼。</p>
      {!on && <button onClick={start} className="w-full bg-blue-600 text-white font-black py-4 rounded-2xl text-lg">📷 開相機掃 QR 碼</button>}
      {on && (
        <div className="space-y-2">
          <div className="relative rounded-2xl overflow-hidden bg-black">
            <video ref={videoRef} playsInline muted autoPlay className="w-full block" style={{ maxHeight: '60vh', objectFit: 'cover' }} />
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center"><div style={{ width: '60%', aspectRatio: '1', border: '4px solid rgba(255,255,255,.85)', borderRadius: 16 }} /></div>
          </div>
          <button onClick={stop} className="w-full bg-gray-100 text-gray-800 font-bold py-3 rounded-2xl">關閉相機</button>
        </div>
      )}
      {msg && <div className="text-sm font-bold text-red-600">{msg}</div>}
      <details className="text-sm text-gray-600">
        <summary className="cursor-pointer font-bold">掃不到？改用手機內建相機或貼上連結</summary>
        <div className="mt-2 space-y-2">
          <p>也可以用手機內建的相機 App 對準 QR 碼，點跳出來的連結。</p>
          <div className="flex gap-2">
            <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="貼上協助連結" className="flex-1 min-w-0 border rounded-xl px-3 py-2" />
            <button onClick={() => { if (!openAssistFromText(paste, onFound)) setMsg('連結不正確，請確認是個案 App 上的協助連結。'); }} className="bg-slate-900 text-white font-bold px-4 rounded-xl">打開</button>
          </div>
        </div>
      </details>
    </div>
  );
}

const ProApp = ({ assist: assist0 }) => {
  const [assist, setAssist] = useState(assist0);
  const [vault, setVault] = useState(() => proGet(PRO_VAULT));
  const [key, setKey] = useState(null);
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [records, setRecords] = useState([]);
  const [session, setSession] = useState({ state: assist?.sid ? 'checking' : 'none', error: '' });
  const [work, setWork] = useState(null);   // { label, by, consent, meds:[{...,_id,_ok}] }
  const [editing, setEditing] = useState(null);
  const [rxOpen, setRxOpen] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [sent, setSent] = useState(false);
  const [autoClear, setAutoClear] = useState(() => proGet('medcare-pro-autoclear') === true);
  const saveRecords = async (list, k = key) => { setRecords(list); proSet(PRO_RECORDS, await sealWith(k, list)); };
  const unlock = async () => {
    setErr('');
    try {
      if (!vault) {
        if (pass.length < 4) { setErr('密碼至少 4 個字'); return; }
        const salt = bufToB64(crypto.getRandomValues(new Uint8Array(16)));
        const k = await deriveKey(pass, salt);
        const v = { salt, check: await sealWith(k, E2E_CHECK) };
        proSet(PRO_VAULT, v); setVault(v); setKey(k); await saveRecords([], k);
        return;
      }
      const k = await deriveKey(pass, vault.salt);
      if ((await openWith(k, vault.check)) !== E2E_CHECK) throw new Error('x');
      let list = (await openWith(k, proGet(PRO_RECORDS) || (await sealWith(k, [])))) || [];
      if (proGet('medcare-pro-autoclear') === true) list = list.filter((r) => Date.now() - new Date(r.at).getTime() < 30 * 86400000);
      setKey(k); setRecords(list);
    } catch (e) { setErr('密碼不對'); }
  };
  useEffect(() => {
    if (!assist?.sid) return undefined;
    // 伺服器剛睡醒或網路不穩時會回不是 JSON 的錯誤：自動再試，不要直接說 QR 碼失效
    let stop = false; let tries = 0;
    const check = async () => {
      tries++;
      try {
        const r = await fetch(`/api/assist/${assist.sid}/status`);
        const j = await r.json().catch(() => null);
        if (stop) return;
        if (r.ok && j) { setSession({ state: 'ready', error: '' }); return; }
        if (r.status === 404 && j) { setSession({ state: 'bad', error: j.error || '' }); return; }
      } catch (e) { if (stop) return; }
      if (tries >= 8) { setSession({ state: 'bad', error: '連不上伺服器，請確認網路後再掃一次' }); return; }
      setSession({ state: 'checking', error: '伺服器啟動中，請稍等…' });
      setTimeout(() => { if (!stop) check(); }, 4000);
    };
    check();
    return () => { stop = true; };
  }, [assist?.sid]); // eslint-disable-line
  // App 內掃到新的 QR 碼：不重新整理頁面（不用再輸入一次專業版密碼）
  const onScanned = (a) => { setWork(null); setSent(false); setSession({ state: 'checking', error: '' }); setAssist(a); try { window.scrollTo(0, 0); } catch (e) {} };
  const startWork = (fromRec) => { setSent(false); setWork({ label: fromRec?.label || '', by: fromRec?.by || (() => { try { return localStorage.getItem('medcare-pro-by') || ''; } catch (e) { return ''; } })(), consent: false, meds: (fromRec?.meds || []).map((m) => ({ ...emptyMed(), ...m, _id: uid(), _ok: false })) }); };
  const allOk = work && work.meds.length > 0 && work.meds.every((m) => m._ok);
  const send = async () => {
    if (!allOk || session.state !== 'ready') return;
    const meds = work.meds.map(assistMed);
    const payload = { v: 1, by: work.by.trim(), at: new Date().toISOString(), meds };
    try {
      const k = await assistKey(unb64url(assist.key));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, te.encode(JSON.stringify(payload)));
      const r = await fetch(`/api/assist/${assist.sid}/payload`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ iv: bufToB64(iv), ct: bufToB64(ct) }) });
      const j = await r.json();
      if (!r.ok) { setErr(j.error || '傳不出去'); return; }
      try { localStorage.setItem('medcare-pro-by', work.by.trim()); } catch (e) {}
      if (work.consent) await saveRecords([{ id: uid(), label: work.label.trim(), by: work.by.trim(), at: payload.at, meds }, ...records]);
      setSent(true); setErr('');
    } catch (e) { setErr('傳不出去，請再試一次'); }
  };
  const exportRec = (rec) => {
    try {
      const blob = new Blob([JSON.stringify({ type: 'medcare-assist', ...rec }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `用藥設定_${rec.label || '個案'}_${rec.at.slice(0, 10)}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) {}
  };
  const card = 'bg-white rounded-[1.5rem] p-5 shadow-sm border border-gray-100';
  if (!key) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-5">
        <div className={`${card} w-full max-w-md space-y-3`}>
          <div className="text-sm font-bold text-slate-500">專業協助設定版</div>
          <h1 className="text-2xl font-black text-gray-900">{vault ? '輸入專業版密碼' : '第一次使用：設定專業版密碼'}</h1>
          <p className="text-sm text-gray-600">{vault ? '設定紀錄只存在這支手機，用這組密碼加密。' : '設定紀錄只存在這支手機，會用這組密碼加密。忘記密碼就打不開紀錄。'}</p>
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && unlock()} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 focus:border-blue-500 outline-none" aria-label="專業版密碼" placeholder="至少 4 個字" />
          {err && <div className="text-red-600 font-bold text-sm">{err}</div>}
          <button onClick={unlock} className="w-full bg-blue-600 text-white font-black py-3 rounded-2xl">{vault ? '開啟' : '設定並開始'}</button>
        </div>
      </div>
    );
  }
  if (sheet) return <ProSheet rec={sheet} onClose={() => setSheet(null)} />;
  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      {editing && <MedEditor med={editing} onSave={(m) => { setWork((w) => ({ ...w, meds: w.meds.some((x) => x._id === editing._id) ? w.meds.map((x) => (x._id === editing._id ? { ...m, _id: editing._id, _ok: false } : x)) : [...w.meds, { ...m, _id: uid(), _ok: false }] })); setEditing(null); }} onClose={() => setEditing(null)} />}
      {rxOpen && <RxImport serverMode parseUrl={`/api/assist/${assist.sid}/parse`} existingMeds={work.meds} onClose={() => setRxOpen(false)} onImport={(meds) => { setWork((w) => ({ ...w, meds: [...w.meds, ...meds.map((m) => ({ ...m, _id: uid(), _ok: false }))] })); setRxOpen(false); }} />}
      <header className="bg-slate-900 text-white px-5 pt-6 pb-5"><div className="max-w-3xl mx-auto"><div className="text-sm text-slate-400 font-bold">專業協助設定版</div><div className="text-2xl font-black">協助個案設定用藥</div></div></header>
      <main className="max-w-3xl mx-auto px-4 mt-4 space-y-4">
        {!assist?.sid && <ProScanner onFound={onScanned} />}
        {assist?.sid && session.state === 'checking' && <div className={card}>{session.error || '確認 QR 碼中…'}</div>}
        {assist?.sid && session.state === 'bad' && <div className={`${card} text-red-700 font-bold`}>{session.error || '這個 QR 碼已經失效，請個案關掉再按一次「請專業人員協助設定」'}</div>}
        {assist?.sid && session.state === 'bad' && <ProScanner onFound={onScanned} />}
        {assist?.sid && session.state === 'ready' && !work && (
          <div className={`${card} space-y-3`}>
            <div className="text-lg font-black text-gray-900">已連上個案</div>
            <button onClick={() => startWork(null)} className="w-full bg-blue-600 text-white font-black py-3 rounded-2xl">開始設定</button>
            {records.length > 0 && <p className="text-sm text-gray-600">也可以在下面「設定紀錄」按「帶入」，從之前的設定改。</p>}
          </div>
        )}
        {work && !sent && (
          <>
            <div className={`${card} space-y-3`}>
              <div className="text-lg font-black text-gray-900">① 基本資料</div>
              <label className="block"><span className="font-bold text-gray-700 text-sm">個案稱呼（自己好認就好，例如「王○○」）</span><input value={work.label} onChange={(e) => setWork({ ...work, label: e.target.value })} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5" /></label>
              <label className="block"><span className="font-bold text-gray-700 text-sm">設定人員（會顯示在個案 App 和用藥設定單）</span><input value={work.by} onChange={(e) => setWork({ ...work, by: e.target.value })} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5" placeholder="例：○○藥局 王藥師" /></label>
              <label className="flex items-center gap-2 text-sm font-bold text-gray-700"><input type="checkbox" checked={work.consent} onChange={(e) => setWork({ ...work, consent: e.target.checked })} />個案或家屬同意我留存這次的設定內容</label>
            </div>
            <div className={`${card} space-y-3`}>
              <div className="text-lg font-black text-gray-900">② 藥品（每一項都要按「正確」）</div>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => setRxOpen(true)} className="bg-blue-600 text-white font-black py-3 rounded-2xl flex items-center justify-center gap-2"><CameraIcon />拍處方箋</button>
                <button onClick={() => setEditing({ ...emptyMed(), _id: uid() })} className="bg-blue-50 text-blue-700 font-black py-3 rounded-2xl flex items-center justify-center gap-2"><PlusIcon />手動新增</button>
              </div>
              {!work.meds.length && <p className="text-sm text-gray-500">還沒有藥品。</p>}
              {work.meds.map((m) => (
                <div key={m._id} className={`rounded-xl border-2 p-3 ${m._ok ? 'border-green-300 bg-green-50' : 'border-gray-200'}`}>
                  <div className="flex justify-between items-baseline gap-2"><span className="font-black text-gray-900">{m.name || '（沒有藥名）'}</span><span className="font-bold text-gray-600">{m.dose}</span></div>
                  <div className="text-sm text-gray-700">{(m.slots || []).map((k) => slotOf(k).label).join('、')}{m.meal ? `｜${m.meal}` : ''}{lookShort(m.look) ? `｜外觀：${lookShort(m.look)}` : '｜外觀未填'}</div>
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    <button onClick={() => setEditing(m)} className="bg-gray-100 text-gray-700 font-bold py-2 rounded-xl text-sm">改</button>
                    <button onClick={() => setWork({ ...work, meds: work.meds.filter((x) => x._id !== m._id) })} className="bg-gray-100 text-red-600 font-bold py-2 rounded-xl text-sm">刪除</button>
                    <button onClick={() => setWork({ ...work, meds: work.meds.map((x) => (x._id === m._id ? { ...x, _ok: !x._ok } : x)) })} className={`font-black py-2 rounded-xl text-sm ${m._ok ? 'bg-green-600 text-white' : 'bg-white border-2 border-green-600 text-green-700'}`}>{m._ok ? '✓ 正確' : '正確'}</button>
                  </div>
                </div>
              ))}
            </div>
            <div className={`${card} space-y-3`}>
              <div className="text-lg font-black text-gray-900">③ 確認並傳回</div>
              <div className="text-sm text-gray-700">共 {work.meds.length} 種藥，已確認 {work.meds.filter((m) => m._ok).length} 種。</div>
              {err && <div className="text-red-600 font-bold text-sm">{err}</div>}
              <button onClick={send} disabled={!allOk || session.state !== 'ready'} className={`w-full font-black py-3 rounded-2xl ${allOk && session.state === 'ready' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-400'}`}>傳回個案 App</button>
              {!allOk && <p className="text-xs text-gray-500">每一項藥品都按「正確」之後才能傳回。</p>}
            </div>
          </>
        )}
        {work && sent && (
          <div className={`${card} space-y-3`}>
            <div className="text-xl font-black text-green-700">已經傳回個案 App</div>
            <p className="text-gray-700">請個案在 App 上看一下改變，按「套用」就完成了。{work.consent ? '這次的設定已存到下面的「設定紀錄」。' : '這次沒有勾選同意留存，所以沒有存紀錄。'}</p>
          </div>
        )}
        {work && sent && <ProScanner onFound={onScanned} />}
        <div className={`${card} space-y-3`}>
          <div className="flex items-center justify-between"><div className="text-lg font-black text-gray-900">設定紀錄（{records.length}）</div>
            <label className="flex items-center gap-2 text-sm font-bold text-gray-700"><input type="checkbox" checked={autoClear} onChange={(e) => { setAutoClear(e.target.checked); proSet('medcare-pro-autoclear', e.target.checked); }} />30 天後自動清除</label></div>
          {!records.length && <p className="text-sm text-gray-500">還沒有紀錄。只有勾選「同意留存」的設定才會存在這裡。</p>}
          {records.map((r) => (
            <div key={r.id} className="rounded-xl border-2 border-gray-200 p-3">
              <div className="flex justify-between gap-2"><span className="font-black text-gray-900">{r.label || '（未填稱呼）'}</span><span className="text-sm text-gray-500">{new Date(r.at).toLocaleString('zh-TW')}</span></div>
              <div className="text-sm text-gray-600">{r.meds.length} 種藥：{r.meds.map((m) => m.name).join('、')}</div>
              <div className="grid grid-cols-4 gap-2 mt-2">
                <button onClick={() => setSheet(r)} className="bg-gray-100 text-gray-700 font-bold py-2 rounded-xl text-sm">列印</button>
                <button onClick={() => exportRec(r)} className="bg-gray-100 text-gray-700 font-bold py-2 rounded-xl text-sm">匯出</button>
                <button onClick={() => { if (session.state === 'ready') startWork(r); }} disabled={session.state !== 'ready'} className={`font-bold py-2 rounded-xl text-sm ${session.state === 'ready' ? 'bg-blue-50 text-blue-700' : 'bg-gray-50 text-gray-300'}`}>帶入</button>
                <button onClick={() => saveRecords(records.filter((x) => x.id !== r.id))} className="bg-gray-100 text-red-600 font-bold py-2 rounded-xl text-sm">刪除</button>
              </div>
            </div>
          ))}
          {records.length > 0 && <button onClick={() => saveRecords([])} className="w-full bg-red-50 text-red-700 font-black py-2.5 rounded-2xl">全部清除（無法復原）</button>}
          <p className="text-xs text-gray-500">紀錄只存在這支手機，用專業版密碼加密；不會收到個案之後的吃藥紀錄或通知。「帶入」要先掃個案的新 QR 碼。</p>
        </div>
      </main>
    </div>
  );
};

// ---------- 第一次打開：選擇怎麼使用 ----------
const WelcomeChooser = ({ onPick }) => {
  const [proInfo, setProInfo] = useState(false);
  const opt = 'w-full text-left bg-white rounded-2xl p-5 shadow-sm border-2 border-gray-200 active:scale-[0.98] transition-all';
  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center p-5">
      <div className="w-full max-w-md space-y-3 py-6">
        <div className="flex items-center gap-3"><PillIcon className="w-12 h-12 text-blue-600" /><div className="text-3xl font-black text-gray-900">用藥小幫手</div></div>
        <div className="text-lg font-bold text-gray-600">請選擇怎麼使用</div>
        <button onClick={() => onPick('elder')} className="w-full bg-blue-600 text-white rounded-2xl p-5 text-left shadow-sm active:scale-[0.98] transition-all">
          <div className="text-2xl font-black">長輩用：直接開始</div>
          <div className="text-base opacity-90 mt-1">這支手機給長輩看提醒、按「我吃了」</div>
        </button>
        <button onClick={() => onPick('self')} className={opt}>
          <div className="text-xl font-black text-gray-900">我自己設定</div>
          <div className="text-sm text-gray-600 mt-1">自己管藥，或只有一位家人照顧：照藥袋新增藥品、設定提醒（完整畫面）</div>
        </button>
        <button onClick={() => onPick('family')} className={opt}>
          <div className="text-xl font-black text-gray-900">我是家屬，加入照顧</div>
          <div className="text-sm text-gray-600 mt-1">看長輩今天吃了沒、用藥表、補藥、收通知（簡單畫面）</div>
        </button>
        <button onClick={() => onPick('assist')} className={opt}>
          <div className="text-xl font-black text-gray-900">請專業人員協助設定</div>
          <div className="text-sm text-gray-600 mt-1">出示 QR 碼，藥師、護理師在他的手機上幫忙設定，再傳回來</div>
        </button>
        <button onClick={() => setProInfo(true)} className="w-full text-left text-sm font-bold text-gray-500 underline px-1">我是藥師、護理師，要幫別人設定</button>
        {proInfo && (
          <div className="bg-white border-2 border-gray-200 rounded-2xl p-4 text-gray-800 space-y-2">
            <div className="text-sm">請個案在他的 App 按「請專業人員協助設定」，用你的手機相機掃畫面上的 QR 碼，就會打開專業協助設定版。</div>
            <button onClick={() => { try { window.location.hash = '#pro'; window.location.reload(); } catch (e) {} }} className="w-full bg-slate-900 text-white font-black py-2.5 rounded-xl">先打開專業協助設定版（看設定紀錄）</button>
          </div>
        )}
        <p className="text-xs text-gray-500 pt-2">之後可以在家屬版的「設定 → 畫面」切換簡單或完整畫面。</p>
      </div>
    </div>
  );
};

// ---------- Wi-Fi 智慧藥盒（ESP32）：補藥規劃＋燈號設定，同步到雲端／用 USB 寫進藥盒 ----------
// 藥盒一排是一天，一排有幾格、每一格代表哪一次服藥（例如「早飯前」「睡前」）都可以自己排。
// 每一格對到 App 的哪一次服藥（伺服器 server.js 的 boxColForDose 是同一套規則）：
//   欄位寫「早上（不分）」→ 早上所有的藥；寫「早飯前」→ 早上飯前的藥；
//   同一時段沒有剛好的那一欄 → 放到時間在它之後最近的那一欄（隨餐、不限的藥算在飯後那一欄）
const BOX_DAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
const BOX_PH_ORDER = { pre: 0, with: 1, post: 2 };
const BOX_COL_OPTS = [
  ...['morning', 'noon', 'evening'].flatMap((k) => [{ slot: k, ph: '' }, { slot: k, ph: 'pre' }, { slot: k, ph: 'with' }, { slot: k, ph: 'post' }]),
  { slot: 'bedtime', ph: '' },
];
const BOX_SHORT = { morning: '早', noon: '午', evening: '晚', bedtime: '睡前' };
const BOX_CODES = { morning: 'Morn', noon: 'Noon', evening: 'Eve', bedtime: 'Bed' };
const colKey = (c) => `${c.slot}${c.ph ? '.' + c.ph : ''}`;
const colLabel = (c) => (c.slot === 'bedtime' ? '睡前' : `${BOX_SHORT[c.slot]}${c.ph ? phaseOf(c.ph).short : ''}`);   // 格子上的短字：早前、午後、睡前
const colLongLabel = (c) => (c.slot === 'bedtime' ? '睡前' : `${slotOf(c.slot).label}${c.ph ? phaseOf(c.ph).label : '（不分飯前飯後）'}`);
const boxColCode = (c) => BOX_CODES[c.slot] + (c.ph ? ` ${c.ph}` : '');
const boxColTime = (settings, c) => doseTime(settings, c.slot, c.ph || null);
const BOX_PRESETS = {
  '4': { name: '標準 4 格', sub: '早／午／晚／睡前', counts: '1,1,2,1', cols: [{ slot: 'morning', ph: '' }, { slot: 'noon', ph: '' }, { slot: 'evening', ph: '' }, { slot: 'bedtime', ph: '' }] },
  '6': { name: '三餐飯前／飯後 6 格', sub: '早前／早後／午前／午後／晚前／晚後', counts: '2,2,2,2,2,2', cols: ['morning', 'noon', 'evening'].flatMap((k) => [{ slot: k, ph: 'pre' }, { slot: k, ph: 'post' }]) },
};
// 這一次服藥放在哪一欄（-1＝藥盒沒有這個時段）
const boxColForDose = (cols, dose) => {
  const cand = cols.map((c, i) => ({ c, i })).filter((x) => x.c.slot === dose.slot);
  if (!cand.length) return -1;
  const whole = cand.find((x) => !x.c.ph);
  if (whole) return whole.i;
  const p = BOX_PH_ORDER[dose.phase || 'with'];
  const after = cand.filter((x) => BOX_PH_ORDER[x.c.ph] >= p).sort((a, b) => BOX_PH_ORDER[a.c.ph] - BOX_PH_ORDER[b.c.ph])[0];
  return (after || cand.sort((a, b) => BOX_PH_ORDER[b.c.ph] - BOX_PH_ORDER[a.c.ph])[0]).i;
};
// 照藥單建議欄位：今天的藥有哪幾次服藥，就排哪幾欄（照時間排）
const suggestBoxCols = (data) => allDoses(data).filter((x) => (x.meds || []).length).map((x) => ({ slot: x.slot, ph: x.count > 1 && x.phase ? x.phase : '' }));
// 支援任意排數 × 任意每排格數的 S 型（蛇形）燈號：奇數排反過來走，排與排之間跳過 gap 顆（轉彎）
// revStr：第 2、4、6 排（由右往左走）的每格燈數，照「走的順序」填（從最右邊那格開始）；空白＝跟第 1 排一樣
// start：燈條開頭先跳過幾顆（線材接頭那一段）；gaps：每一次轉彎跳過幾顆（可以每次不一樣）
function boxLedMap({ rows, cols, countsStr, revStr = '', gap, gaps = null, start = 0, off }) {
  const counts = String(countsStr).split(',').map((s) => parseInt(s.trim(), 10));
  const bad = (a) => a.length !== cols.length || a.some((n) => !Number.isInteger(n) || n < 1 || n > 8);
  if (bad(counts)) {
    return { valid: false, error: `每排 ${cols.length} 格：請輸入 ${cols.length} 個 1～8 的數字，用逗號分開（例如 ${Array(cols.length).fill(1).join(',')}）`, cells: [], total: 0, counts };
  }
  const revWalk = String(revStr || '').trim() ? String(revStr).split(',').map((s) => parseInt(s.trim(), 10)) : null;
  if (revWalk && bad(revWalk)) {
    return { valid: false, error: `由右往左那幾排：也要填 ${cols.length} 個 1～8 的數字（從最右邊那格開始），或留空白＝跟第 1 排一樣`, cells: [], total: 0, counts };
  }
  const countsRev = revWalk ? cols.map((_, c) => revWalk[cols.length - 1 - c]) : null;   // 換成「第幾欄」的順序
  const cnt = (r, c) => (r % 2 === 1 && countsRev ? countsRev[c] : counts[c]);
  let cur = start;
  const cells = [];
  rows.forEach((w, r) => {
    const order = cols.map((_, i) => (r % 2 === 1 ? cols.length - 1 - i : i));
    order.forEach((c) => {
      const id = r * cols.length + c;
      const n = cnt(r, c);
      cells.push({ id, row: r, wday: w, col: c, first: cur, count: n, leds: Array.from({ length: n }, (_, i) => cur + i), on: !off.includes(id) });
      cur += n;
    });
    if (r < rows.length - 1) cur += gaps ? gaps[r] : gap;
  });
  cells.sort((a, b) => a.id - b.id);
  return { valid: true, error: '', cells, total: cur, counts, countsRev };
}
// 存在設定裡的藥盒（App 其他地方要用：補藥流程）
const savedBox = (settings) => {
  const b = settings?.espBox;
  if (!b || !Array.isArray(b.rows) || !b.rows.length) return null;
  const cols = Array.isArray(b.cols) && b.cols.length ? b.cols : BOX_PRESETS[b.preset]?.cols;
  if (!cols?.length) return null;
  return { ...b, cols };
};
const BOX_STATE = {
  A: ['該吃了', 'bg-amber-400 text-white'], T: ['吃了', 'bg-green-500 text-white'], M: ['漏服', 'bg-red-500 text-white'],
  W: ['還沒到', 'bg-blue-100 text-blue-700'], E: ['不亮', 'bg-gray-100 text-gray-400'],
};
const BOX_WHY = { X: '雲端沒有藥單', O: '這格關掉了', F: '這次補藥沒放', N: '這時段沒藥', I: '裝 App 前' };
const agoText = (ms) => { if (!ms) return '還沒連線過'; const s = Math.round((Date.now() - ms) / 1000); return s < 60 ? '剛剛' : s < 3600 ? `${Math.round(s / 60)} 分鐘前` : s < 86400 ? `${Math.round(s / 3600)} 小時前` : `${Math.round(s / 86400)} 天前`; };

// embedded：放在補藥流程裡（同一頁完成補藥規劃和藥盒設置）；onLayout：排法一改就告訴補藥流程
const PillboxWifiCard = ({ data, update, serverMode, showToast, card, embedded = false, onLayout }) => {
  const saved = data.settings.espBox || {};
  const [cols, setCols] = useState(() => (Array.isArray(saved.cols) && saved.cols.length ? saved.cols : (BOX_PRESETS[saved.preset] || BOX_PRESETS['4']).cols));
  const [rows, setRows] = useState(Array.isArray(saved.rows) && saved.rows.length ? saved.rows : [0, 1]);   // 試作預設 2 天（週日、週一），可勾到 7 天
  const [countsStr, setCountsStr] = useState(saved.counts || BOX_PRESETS['4'].counts);
  const [revStr, setRevStr] = useState(saved.countsRev || '');   // 由右往左那幾排的燈數（空白＝跟第 1 排一樣）
  const [gap, setGap] = useState(saved.gapStr ?? String(saved.gap ?? 2));   // 一個數字＝每次轉彎都一樣；好幾個（逗號分開）＝每次轉彎各自的顆數
  const [startSkip, setStartSkip] = useState(saved.start ?? 0);
  const [off, setOff] = useState(Array.isArray(saved.off) ? saved.off : []);
  const [ssid, setSsid] = useState(saved.ssid || '');
  // 藥盒的英文短名：顯示在藥盒螢幕上，一眼看出是誰的（1602 螢幕不能顯示中文）
  const [tag, setTag] = useState(saved.tag || (IS_SELF ? 'ME' : ''));
  // 供電方式：電池＝平常睡覺省電（到吃藥時間、每小時、按按鈕才醒來）；USB 插電＝一直亮著
  const [power, setPower] = useState(saved.power === 'usb' ? 'usb' : 'battery');
  // 畫面怎麼排：true＝跟站在藥盒前面看到的一樣（第 1 排在最下面）；false＝第 1 排在最上面
  const [front, setFront] = useState(saved.front !== false);
  const who = IS_SELF ? '我' : (data.settings.elderName || '長輩');
  const tagOk = /^[A-Z0-9]{1,6}$/.test(tag);
  const [pwd, setPwd] = useState('');   // Wi-Fi 密碼只留在這個畫面，不存進 App、不上傳
  const [showPwd, setShowPwd] = useState(false);
  const [cloud, setCloud] = useState(null);   // 伺服器上的藥盒：token、最後連線、今天狀態
  const [busy, setBusy] = useState('');
  const [usbMsg, setUsbMsg] = useState('');
  const preset = Object.keys(BOX_PRESETS).find((k) => JSON.stringify(BOX_PRESETS[k].cols) === JSON.stringify(cols)) || 'custom';
  const dupCol = cols.find((c, i) => cols.findIndex((x) => colKey(x) === colKey(c)) !== i);
  const sugg = useMemo(() => suggestBoxCols(data), [data.meds, data.settings]); // eslint-disable-line
  const colsWithMeds = new Set(allDoses(data).filter((x) => (x.meds || []).length).map((x) => boxColForDose(cols, x)));
  const gapList = String(gap).split(',').map((x) => x.trim()).filter((x) => x !== '').map((x) => parseInt(x, 10));
  const gapN = Math.max(0, Math.min(50, gapList[0] || 0));
  const gapsArr = gapList.length > 1 ? gapList.map((n) => Math.max(0, Math.min(50, n || 0))) : null;
  const gapErr = gapsArr && gapsArr.length !== rows.length - 1 ? `轉彎有 ${Math.max(0, rows.length - 1)} 次：填 1 個數字（每次一樣），或填 ${Math.max(0, rows.length - 1)} 個數字（每次轉彎各自的顆數）` : '';
  const startN = Math.max(0, Math.min(50, parseInt(startSkip, 10) || 0));
  const map0 = useMemo(() => boxLedMap({ rows, cols, countsStr, revStr, gap: gapN, gaps: gapErr ? null : gapsArr, start: startN, off }), [rows, cols, countsStr, revStr, gapN, JSON.stringify(gapsArr), gapErr, startN, off]); // eslint-disable-line
  const map = gapErr ? { ...map0, valid: false, error: gapErr } : map0;
  const gapsOut = gapsArr && !gapErr ? gapsArr : null;
  // 補藥流程裡：排法合格就馬上給補藥流程用（補藥完成時會一起存起來、同步到雲端）
  useEffect(() => {
    if (!onLayout) return;
    const okNow = map.valid && rows.length > 0 && /^[A-Z0-9]{1,6}$/.test(tag) && !cols.some((c, i) => cols.findIndex((x) => colKey(x) === colKey(c)) !== i);
    onLayout(okNow ? { preset: Object.keys(BOX_PRESETS).find((k) => JSON.stringify(BOX_PRESETS[k].cols) === JSON.stringify(cols)) || 'custom', cols, rows, counts: countsStr, countsRev: revStr.trim(), gap: gapN, gapStr: String(gap), gaps: gapsOut, start: startN, off: map.cells.filter((c) => !c.on).map((c) => c.id), ssid: ssid.trim(), tag, power, front } : null);
  }, [JSON.stringify([cols, rows, countsStr, revStr, gap, startN, off, tag, ssid, power, front, map.valid])]); // eslint-disable-line
  const today = dateKey();
  const wdNow = new Date().getDay();

  const loadCloud = () => { if (serverMode) api('/api/box').then((r) => r.json()).then(setCloud).catch(() => {}); };
  useEffect(() => { loadCloud(); const t = setInterval(loadCloud, 20000); return () => clearInterval(t); }, [serverMode]); // eslint-disable-line

  const useCols = (next) => {
    setCols(next);
    setOff([]);
    // 每格燈數跟著欄數：多的補 1、少的刪掉
    setCountsStr((cs) => { const a = String(cs).split(',').map((x) => x.trim()).filter(Boolean); return next.map((_, i) => a[i] || '1').join(','); });
    setRevStr('');
  };
  const pickPreset = (k) => { setCols(BOX_PRESETS[k].cols); setCountsStr(BOX_PRESETS[k].counts); setRevStr(''); setOff([]); };
  const setCol = (i, key) => { const c = BOX_COL_OPTS.find((x) => colKey(x) === key); if (c) setCols((cs) => cs.map((x, j) => (j === i ? c : x))); };
  const toggleDay = (w) => { setOff([]); setRows((prev) => (prev.includes(w) ? prev.filter((x) => x !== w) : [...prev, w].sort((a, b) => a - b))); };
  const toggleCell = (id) => setOff((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  // 給藥盒的精簡配置（伺服器也存這一份）
  const boxCompact = () => ({
    name: tag, power, preset, colDefs: cols, rows, counts: map.counts, ...(map.countsRev ? { countsRev: map.countsRev } : {}), gap: gapN, ...(gapsOut ? { gaps: gapsOut } : {}), start: startN, off: map.cells.filter((c) => !c.on).map((c) => c.id),
    cells: map.cells.map((c) => [c.wday, c.col, c.on ? 1 : 0, c.first, c.count]), total: map.total,
    cols: cols.map((c) => ({ c: boxColCode(c), t: toMin(boxColTime(data.settings, c)) })),
  });
  const ready = map.valid && rows.length > 0 && tagOk && !dupCol;
  const remember = () => update((d) => ({ ...d, settings: { ...d.settings, espBox: { preset, cols, rows, counts: countsStr, countsRev: revStr.trim(), gap: gapN, gapStr: String(gap), gaps: gapsOut, start: startN, off: map.cells.filter((c) => !c.on).map((c) => c.id), ssid: ssid.trim(), tag, power, front } } }));

  const saveCloud = async (newToken = false) => {
    if (!ready) return null;
    remember();
    if (!serverMode) { showToast('已儲存（目前是單機模式，藥盒只能用 USB 寫入）'); return null; }
    setBusy('cloud');
    try {
      const r = await api('/api/box', { method: 'PUT', body: JSON.stringify({ box: boxCompact(), newToken }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || '儲存失敗');
      setCloud((c) => ({ ...(c || {}), ...j }));
      showToast(newToken ? '已換新的藥盒代碼，請重新用 USB 寫入藥盒' : power === 'usb' ? '已同步到雲端，藥盒 15 秒內會更新' : '已同步到雲端：省電中的藥盒最晚 1 小時內更新，按一下藥盒按鈕會馬上更新');
      return j;
    } catch (e) { showToast(`同步失敗：${e.message}`); return null; } finally { setBusy(''); }
  };

  // 完整的設定檔（JSON 匯出）：含 Wi-Fi 密碼與藥盒代碼
  const buildPayload = (token) => ({
    device_id: `box_${tag}`,
    owner: who,
    version: new Date().toISOString(),
    wifi: { ssid: ssid.trim(), password: pwd },
    server: serverMode ? { url: window.location.origin, token: token || '' } : { url: '', token: '' },
    layout: { preset, preset_name: BOX_PRESETS[preset]?.name || '自訂', columns: cols.map(colLongLabel), rows: rows.length, cols: cols.length, days: rows.map((w) => BOX_DAYS[w]), per_row_counts: map.counts, ...(map.countsRev ? { reverse_row_counts_walk_order: revStr.split(',').map((x) => parseInt(x, 10)) } : {}), gap_leds: gapsOut || gapN, start_skip: startN, total_leds: map.total },
    box: boxCompact(),
    slots: map.cells.map((c) => {
      const col = cols[c.col];
      const t = boxColTime(data.settings, col);
      return { cell_id: c.id, day: BOX_DAYS[c.wday], wday: c.wday, slot_label: colLongLabel(col), code: boxColCode(col), hour: Number(t.slice(0, 2)), min: Number(t.slice(3, 5)), active: c.on, leds: c.leds };
    }),
  });
  const needWifi = () => { if (!ssid.trim() || !pwd) { showToast('請先填 Wi-Fi 名稱和密碼'); return true; } if (!tagOk) { showToast('請填藥盒的英文短名（例如 DAD、ME）'); return true; } if (!ready) { showToast(map.error || '請先選天數'); return true; } return false; };
  const withToken = async () => { if (!serverMode) { remember(); return ''; } const j = (await saveCloud()) || cloud; return j?.token || ''; };
  const deviceLine = (p) => `PBX${JSON.stringify({ wifi: p.wifi, server: p.server, box: p.box })}`;

  const download = async () => {
    if (needWifi()) return;
    const p = buildPayload(await withToken());
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'pillbox_config.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const copyLine = async () => {
    if (needWifi()) return;
    const line = deviceLine(buildPayload(await withToken()));
    try { await navigator.clipboard.writeText(line); showToast('已複製：貼到 Arduino 序列埠監控視窗，按 Enter 送出'); } catch (e) { window.prompt('複製下面這一行', line); }
  };
  // 用 USB 直接寫進藥盒（電腦版 Chrome／Edge 的 Web Serial）
  const sendUsb = async () => {
    if (needWifi()) return;
    if (!navigator.serial) { showToast('這台裝置不能用 USB 傳送，請用電腦的 Chrome 或 Edge，或改用「複製藥盒設定」'); return; }
    // 先叫出「選序列埠」視窗：瀏覽器規定一定要在按下按鈕的當下叫，中間先跳確認框的話會被瀏覽器擋掉（什麼都不會出現）
    let port;
    try {
      port = await navigator.serial.requestPort();
    } catch (e) {
      if (e?.name === 'NotFoundError') { setUsbMsg('沒有選序列埠（清單是空的話：換一條能傳資料的 USB 線、關掉 Arduino IDE，再按一次）'); return; }
      setUsbMsg(`⚠ 瀏覽器不讓網頁用 USB：${e?.message || e}。請用電腦版 Chrome 或 Edge，或改用「複製藥盒設定」`);
      return;
    }
    if (!window.confirm(`要寫入「${who}」的藥盒嗎？\n\n請確認現在插在電腦上的是 ${who} 的藥盒（短名 ${tag}）。寫錯的話，那個藥盒會跟著${who}的藥單提醒。`)) return;
    setBusy('usb'); setUsbMsg('連接藥盒中…（藥盒會重新開機，最多等 25 秒）');
    const line = deviceLine(buildPayload(await withToken()));
    let reader; let writer; let text = '';
    try {
      await port.open({ baudRate: 115200 });
      // 讓藥盒乾淨地重開一次（和 Arduino 上傳完一樣）：RTS 拉一下＝按 EN 重開，DTR 不動＝正常開機（不是燒錄模式）
      try {
        await port.setSignals({ dataTerminalReady: false, requestToSend: true });
        await new Promise((r) => setTimeout(r, 120));
        await port.setSignals({ dataTerminalReady: false, requestToSend: false });
      } catch (e) {}
      writer = port.writable.getWriter();
      reader = port.readable.getReader();
      const dec = new TextDecoder();
      const enc = new TextEncoder();
      let done = false;
      (async () => { try { while (!done) { const { value, done: end } = await reader.read(); if (end) break; text += dec.decode(value); } } catch (e) {} })();
      const waitFor = async (re, ms, poke) => { const t0 = Date.now(); let last = 0; while (Date.now() - t0 < ms) { if (re.test(text)) return true; if (poke && Date.now() - last > 700) { last = Date.now(); await writer.write(enc.encode(poke)); } await new Promise((r) => setTimeout(r, 100)); } return re.test(text); };
      if (!(await waitFor(/PBX-HELLO[^\n]*cfg=/, 25000, 'PBX?\n'))) {
        // 把藥盒傳回來的文字附上，方便看卡在哪裡（亂碼＝速率不對或開機訊息；完全沒有＝沒連到藥盒）
        const got = text.replace(/[^\x20-\x7e\n]/g, '?').trim().slice(-160);
        throw new Error(`藥盒沒有回應：確認已燒錄新版程式、USB 線可以傳資料（不是只能充電的線）、Arduino 的序列埠監控視窗已關掉。${got ? `\n藥盒傳來：${got}` : '\n（完全沒收到藥盒的文字：可能選錯序列埠）'}`);
      }
      // 這個藥盒原本是誰的：短名不一樣 → 再問一次，避免把別人的藥盒改掉
      const was = ((text.match(/PBX-HELLO[^\n]*name=([A-Z0-9]*)/) || [])[1] || '');
      if (was && was !== tag && !window.confirm(`⚠ 這個藥盒現在是「${was}」的，不是「${tag}」。\n\n確定要改成${who}的藥盒嗎？（原本的設定會被蓋掉）`)) throw new Error(`已取消：插著的是 ${was} 的藥盒，請換成${who}的藥盒再寫入`);
      text = '';
      setUsbMsg('傳送設定中…');
      for (let i = 0; i < line.length; i += 256) { await writer.write(enc.encode(line.slice(i, i + 256))); await new Promise((r) => setTimeout(r, 20)); }
      await writer.write(enc.encode('\n'));
      if (!(await waitFor(/PBX-(OK|ERR)/, 8000))) throw new Error('藥盒沒有回覆，請再試一次');
      if (/PBX-ERR/.test(text)) throw new Error(`藥盒說設定有問題：${(text.split('PBX-ERR')[1] || '').split('\n')[0].trim()}`);
      done = true;
      setUsbMsg(`✅ 已寫入${who}的藥盒（螢幕會顯示 ${tag}），藥盒會重新開機並連上 Wi-Fi。記得在藥盒外面貼上「${who}」的標籤`);
      showToast(`已寫入${who}的藥盒`);
    } catch (e) {
      setUsbMsg(`⚠ ${e.message}`);
    } finally {
      try { await reader?.cancel(); } catch (e) {}
      try { reader?.releaseLock(); } catch (e) {}
      try { writer?.releaseLock(); } catch (e) {}
      try { await port.close(); } catch (e) {}
      setBusy('');
    }
  };

  const st = cloud?.now?.st || '';
  const cloudCells = cloud?.layout?.cells?.length === map.cells.length;
  const seen = cloud?.lastSeen || 0;
  const sleepy = cloud?.layout?.power !== 'usb';
  const online = seen && Date.now() - seen < (sleepy ? 75 * 60000 : 60000);   // 省電的藥盒每小時才連一次
  const inp = 'mt-1 w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm';
  return (
    <div className={`${card} space-y-4`}>
      <h2 className="text-lg font-black text-gray-800 flex items-center gap-2"><BoltIcon className="w-5 h-5" />{who}的 Wi-Fi 智慧藥盒（ESP32）</h2>
      <div className="text-xs text-gray-500 -mt-2">這裡設定的藥盒只跟著「{who}」的藥單提醒、按鈕只記到「{who}」。要設定別人的藥盒，先用最上面的「切換」換到那個人。</div>
      {serverMode && (
        <div className={`rounded-xl p-3 text-sm font-bold ${online ? 'bg-green-50 text-green-800' : 'bg-gray-50 text-gray-600'}`}>
          {cloud?.token ? `${who}的藥盒${cloud?.layout?.name ? `（${cloud.layout.name}）` : ''}${online ? (sleepy ? '正常（省電中）' : '已連線') : '未連線'}・上次連線：${agoText(seen)}` : '還沒設定藥盒：照下面步驟設定後，按「同步到雲端」'}
          {cloud?.updatedAt && <div className="text-xs font-normal mt-0.5">雲端配置更新於 {fmtDateTime(cloud.updatedAt)}</div>}
        </div>
      )}

      <section className="space-y-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
        <div className="font-bold text-slate-700">步驟 1：補藥規劃（決定藥盒形式）</div>
        <div className="grid grid-cols-3 gap-2">
          {Object.entries(BOX_PRESETS).map(([k, p]) => (
            <button key={k} type="button" onClick={() => pickPreset(k)} className={`rounded-xl p-2 text-left border-2 ${preset === k ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white'}`}>
              <div className="font-black text-gray-900 text-sm">{p.name}</div>
              <div className="text-xs text-gray-600 mt-0.5">{p.sub}</div>
            </button>
          ))}
          <button type="button" disabled={!sugg.length} onClick={() => useCols(sugg.slice(0, 7))} className={`rounded-xl p-2 text-left border-2 disabled:opacity-50 ${sugg.length && JSON.stringify(sugg.slice(0, 7)) === JSON.stringify(cols) ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white'}`}>
            <div className="font-black text-gray-900 text-sm">照藥單建議</div>
            <div className="text-xs text-gray-600 mt-0.5">{sugg.length ? `${sugg.length} 格：${sugg.map(colLabel).join('／')}` : '還沒有藥'}</div>
          </button>
        </div>
        <div className="space-y-1.5">
          <div className="text-xs text-gray-600">一排 {cols.length} 格，每一格是哪一次吃藥（從藥盒左邊數過來）：</div>
          {cols.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-xs font-bold text-gray-600">第 {i + 1} 格</span>
              <select value={colKey(c)} onChange={(e) => setCol(i, e.target.value)} className="flex-1 border-2 border-gray-200 rounded-xl px-2 py-1.5 text-sm bg-white" aria-label={`第 ${i + 1} 格`}>
                {BOX_COL_OPTS.map((o) => <option key={colKey(o)} value={colKey(o)}>{colLongLabel(o)}</option>)}
              </select>
              <span className="w-12 shrink-0 text-xs font-mono text-gray-500 text-right">{boxColTime(data.settings, c)}</span>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={cols.length >= 7} onClick={() => useCols([...cols, BOX_COL_OPTS.find((o) => !cols.some((c) => colKey(c) === colKey(o))) || BOX_COL_OPTS[0]])} className="rounded-xl bg-white border-2 border-gray-200 py-1.5 text-sm font-bold text-gray-700 disabled:opacity-50">＋ 加一格</button>
            <button type="button" disabled={cols.length <= 1} onClick={() => useCols(cols.slice(0, -1))} className="rounded-xl bg-white border-2 border-gray-200 py-1.5 text-sm font-bold text-gray-700 disabled:opacity-50">－ 減一格（最後一格）</button>
          </div>
          {dupCol && <div className="text-sm font-bold text-red-600">「{colLongLabel(dupCol)}」重複了，每一格要選不同的時間</div>}
          {(() => {
            // 藥單上有、藥盒卻沒有格子的服藥時間 → 提醒
            const miss = allDoses(data).filter((x) => (x.meds || []).length && boxColForDose(cols, x) < 0);
            return miss.length > 0 && <div className="text-xs font-bold text-amber-800 bg-amber-50 rounded-lg px-2 py-1">藥單上「{miss.map((x) => doseLabel(x)).join('、')}」的藥，這個藥盒沒有格子放：到時間只有手機提醒，藥盒不會亮。</div>;
          })()}
          <div className="text-xs text-gray-500">時間跟著 App 的時段設定（設定 → 提醒時段）。「起床」「下午」不是 App 的時段，要先在 App 加時段才能排進藥盒。</div>
        </div>
        <div>
          <div className="text-xs text-gray-600 mb-1.5">要放幾天（一天一排）：</div>
          <div className="flex flex-wrap gap-1.5">
            {BOX_DAYS.map((d, w) => (
              <button key={d} type="button" onClick={() => toggleDay(w)} className={`px-3 py-1 rounded-full text-xs font-bold border ${rows.includes(w) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'}`}>{d}</button>
            ))}
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm cursor-pointer">
          <input type="checkbox" className="mt-0.5 w-4 h-4" checked={front} onChange={(e) => setFront(e.target.checked)} />
          <span><b>畫面照「站在藥盒前面」排</b>：第 1 排（{BOX_DAYS[rows[0] ?? 0]}）在最下面、靠近自己，跟實際藥盒一樣（只改畫面，不影響燈號）</span>
        </label>
      </section>

      <section className="space-y-3">
        <div className="font-bold text-slate-700">步驟 2：藥盒設置（5 個必填）</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block"><span className="text-sm font-bold text-gray-700">1. Wi-Fi 名稱（2.4 GHz）*</span>
            <input value={ssid} onChange={(e) => setSsid(e.target.value)} placeholder="例如：Home_2.4G" className={inp} />
          </label>
          <label className="block"><span className="text-sm font-bold text-gray-700">2. Wi-Fi 密碼 *</span>
            <div className="flex gap-2">
              <input type={showPwd ? 'text' : 'password'} value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="只寫進藥盒，不會上傳" className={inp} autoComplete="off" />
              <button type="button" onClick={() => setShowPwd((v) => !v)} className="mt-1 shrink-0 rounded-xl border-2 border-gray-200 px-3 text-xs font-bold text-gray-600">{showPwd ? '隱藏' : '顯示'}</button>
            </div>
          </label>
          <label className="block"><span className="text-sm font-bold text-gray-700">3. 每格燈數（從第一格起，填 {cols.length} 個數字）*</span>
            <input value={countsStr} onChange={(e) => setCountsStr(e.target.value)} placeholder={cols.map(() => 1).join(',')} className={`${inp} font-mono`} />
          </label>
          <label className="block"><span className="text-sm font-bold text-gray-700">3b. 第 2、4、6 排（由右往左）每格燈數（選填）</span>
            <input value={revStr} onChange={(e) => setRevStr(e.target.value)} placeholder="空白＝跟上面一樣" className={`${inp} font-mono`} />
            <span className="text-xs text-gray-500">照燈條走的順序填，從最右邊那一格開始（例如 {[...cols].reverse().map(colLabel).join('→')}）</span>
          </label>
          <label className="block"><span className="text-sm font-bold text-gray-700">4. 每排中間轉彎的空格燈數 *</span>
            <input value={gap} onChange={(e) => setGap(e.target.value)} placeholder="例：3，或 3,2,3,13,3,3" className={`${inp} font-mono`} />
            <span className="text-xs text-gray-500">每次轉彎都一樣就填一個數字；不一樣就照順序填 {Math.max(0, rows.length - 1)} 個（第 1 排→第 2 排、第 2 排→第 3 排…）</span>
          </label>
          <label className="block"><span className="text-sm font-bold text-gray-700">4b. 燈條開頭先跳過幾顆（選填）</span>
            <input type="number" min="0" max="50" value={startSkip} onChange={(e) => setStartSkip(e.target.value)} className={`${inp} font-mono`} />
            <span className="text-xs text-gray-500">燈條從控制盒拉過來、還沒到第一格的那幾顆</span>
          </label>
          <label className="block"><span className="text-sm font-bold text-gray-700">5. 藥盒短名（英文或數字，最多 6 個字）*</span>
            <input value={tag} onChange={(e) => setTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} placeholder="例如 DAD、MOM、ME" className={`${inp} font-mono`} />
            <span className="text-xs text-gray-500">會顯示在藥盒螢幕左上角，看一眼就知道是誰的藥盒</span>
          </label>
          <div className="sm:col-span-2">
            <span className="text-sm font-bold text-gray-700">供電方式</span>
            <div className="grid grid-cols-2 gap-2 mt-1">
              {[['battery', '3 號電池（省電）', '平常睡覺，到吃藥時間、每小時、按按鈕才醒來，最省電'], ['usb', 'USB 插電', '一直醒著、燈一直亮（展示、課堂示範用）']].map(([k, l, d]) => (
                <button key={k} type="button" onClick={() => setPower(k)} className={`rounded-xl p-2 text-left border-2 ${power === k ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white'}`}>
                  <div className="font-black text-gray-900 text-sm">{l}</div>
                  <div className="text-xs text-gray-600 mt-0.5">{d}</div>
                </button>
              ))}
            </div>
            {power === 'battery' && <div className="text-xs text-gray-500 mt-1">省電時：改了設定最晚 1 小時內更新（按一下藥盒按鈕會馬上更新）；補藥要亮藍燈時，先按一下藥盒按鈕叫醒它。</div>}
          </div>
        </div>
      </section>

      {!tagOk && <p className="text-sm text-red-600 font-bold">請填藥盒短名（英文或數字），例如 DAD、MOM、ME</p>}
      {serverMode && cloud?.now && (() => {
        // 找「該亮卻不亮」的原因：雲端的藥單、補藥紀錄
        const localN = (data.meds || []).length;
        const today = dateKey();
        const byFill = (cloud.fillDays || []).includes(today);
        return (
          <>
            {cloud.now.meds === 0 && localN > 0 && <div className="rounded-xl bg-red-50 border-2 border-red-200 p-3 text-sm font-bold text-red-800">雲端上「{who}」沒有藥單，但這台有 {localN} 種藥：這台的資料還沒同步到雲端（或藥盒綁的是別人）。請在這台按一次「同步」，或確認最上面切換到的是{who}。</div>}
            {byFill && (
              <div className="rounded-xl bg-amber-50 border-2 border-amber-200 p-3 text-sm text-amber-900">
                <b>今天照「補藥紀錄」亮燈：</b>只有補藥時有放藥的格子會亮（顯示「這次補藥沒放」的格子不會亮）。
                <button type="button" onClick={async () => { await api('/api/box/fill', { method: 'PUT', body: JSON.stringify({ dates: {} }) }).catch(() => {}); loadCloud(); showToast('已改回照藥單亮燈'); }} className="ml-1 underline font-black">改回照藥單亮</button>
              </div>
            )}
          </>
        );
      })()}
      {!map.valid ? <p className="text-sm text-red-600 font-bold">{map.error}</p> : !rows.length ? <p className="text-sm text-red-600 font-bold">請至少選一天</p> : (
        <section className="rounded-xl bg-slate-50 p-3 border border-slate-200 space-y-2">
          <div className="flex justify-between items-center gap-2 text-sm font-bold text-slate-700">
            <span>步驟 3：燈號預覽（點格子可關掉那一格）</span>
            <span className="text-blue-700 font-mono shrink-0">共 {map.total} 顆</span>
          </div>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
            {(front ? [...map.cells].sort((a, b) => b.row - a.row || a.col - b.col) : map.cells).map((c) => {
              const col = cols[c.col];
              const has = colsWithMeds.has(c.col);
              const s = c.wday === wdNow && cloudCells ? st[c.id] : '';
              return (
                <button key={c.id} type="button" onClick={() => toggleCell(c.id)} className={`p-1.5 rounded-lg border text-center text-xs ${c.on ? 'bg-white border-blue-300 text-gray-900' : 'bg-gray-100 border-gray-300 text-gray-400 line-through'}`}>
                  <div className="font-bold">{BOX_DAYS[c.wday].slice(1)}{colLabel(col)}</div>
                  <div className="font-mono text-gray-500">燈 {c.count > 1 ? `${c.leds[0]}–${c.leds[c.leds.length - 1]}` : c.leds[0]}</div>
                  {c.on && !has && <div className="text-gray-400">沒藥</div>}
                  {s && BOX_STATE[s] && <div className={`mt-0.5 rounded px-1 font-bold ${BOX_STATE[s][1]}`}>{s === 'E' && BOX_WHY[cloud?.now?.why?.[c.id]] ? BOX_WHY[cloud.now.why[c.id]] : BOX_STATE[s][0]}</div>}
                </button>
              );
            })}
          </div>
          {front && <div className="text-center text-xs font-bold text-gray-500">↓ 藥盒前面（靠近自己、控制盒這邊）</div>}
          <div className="text-xs text-gray-500">走法：第 1 排從左到右，第 2 排從右到左（S 型），{startN ? `開頭先跳過 ${startN} 顆，` : ''}每排之間跳過 {gapsOut ? gapsOut.join('、') : gapN} 顆轉彎的燈。{rows.includes(wdNow) && cloudCells ? '今天那一排顯示藥盒現在的狀態。' : ''}</div>
        </section>
      )}

      <div className="space-y-2">
        {serverMode && <button type="button" disabled={!ready || !!busy} onClick={() => saveCloud()} className="w-full rounded-xl bg-blue-600 py-3 text-sm font-black text-white disabled:opacity-50">{busy === 'cloud' ? '同步中…' : '儲存補藥規劃並同步到雲端'}</button>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={!ready || !!busy} onClick={sendUsb} className="rounded-xl bg-green-600 py-3 text-sm font-black text-white disabled:opacity-50">{busy === 'usb' ? '傳送中…' : '用 USB 寫入藥盒'}</button>
          <button type="button" disabled={!ready || !!busy} onClick={download} className="rounded-xl bg-gray-100 py-3 text-sm font-bold text-gray-700 disabled:opacity-50">下載 JSON 設定檔</button>
        </div>
        <button type="button" disabled={!ready || !!busy} onClick={copyLine} className="w-full rounded-xl bg-gray-100 py-2 text-xs font-bold text-gray-700 disabled:opacity-50">複製藥盒設定（貼到 Arduino 序列埠監控視窗）</button>
        {usbMsg && <div className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800 whitespace-pre-wrap break-all">{usbMsg}</div>}
      </div>
      <div className="text-xs text-gray-500 space-y-1">
        <p><b>第一次設定：</b>藥盒用 USB 接電腦，用電腦的 Chrome 或 Edge 打開這一頁，按「用 USB 寫入藥盒」選藥盒的序列埠。之後改補藥規劃只要按「同步到雲端」，藥盒會自己更新，不用再接 USB。</p>
        <div className="rounded-xl bg-blue-50 p-3 text-blue-900 space-y-1">
          <p className="font-black">換地方用（例如帶到學校展示），直接在藥盒上換 Wi-Fi，不用電腦：</p>
          <p>1. <b>長按藥盒按鈕 8 秒</b>（插電開機 45 秒還連不上 Wi-Fi 也會自動開始），螢幕顯示「WiFi setup」和一組密碼。</p>
          <p>2. 手機連上 Wi-Fi「<b>Pillbox-{tag || '短名'}</b>」，密碼看藥盒螢幕（每次都不一樣）。</p>
          <p>3. 手機會自動跳出設定頁（沒跳出就打開 192.168.4.1），選學校的 Wi-Fi、輸入密碼，按「儲存並連線」。</p>
          <p>藥盒最多記得 4 個 Wi-Fi（家裡、學校、手機熱點…），連不上就自動換下一個試。<b>Wi-Fi 密碼只存在藥盒裡</b>，不會上傳、這個畫面也不會留著。</p>
          <p className="text-xs">學校 Wi-Fi 要開網頁登入或輸入帳號（例如 eduroam）的話藥盒連不上，請用手機分享熱點（選 2.4GHz 或「最大相容性」）。</p>
        </div>
        <p><b>連起來之後：</b>到時間藥盒那一格會亮、會響；按藥盒按鈕＝App 記錄「吃了（實體按鈕）」；在 App 或通知按「我吃了」，藥盒也會停。</p>
        <p className="text-red-600">JSON 設定檔和複製的那一行含 Wi-Fi 密碼與藥盒代碼，不要傳到群組。藥盒弄丟時按 <button type="button" className="underline font-bold" onClick={() => { if (window.confirm('換新的藥盒代碼後，舊的藥盒就連不上，要重新用 USB 寫入。確定嗎？')) saveCloud(true); }}>換新的藥盒代碼</button>。</p>
      </div>
    </div>
  );
};

// ---------- 上課示範模式 ----------
// 藥盒照雲端的「示範畫面」跑一輪；全部是假的藥單，不會寫到真的服藥紀錄、不會發推播，也不會影響其他家人
const DEMO_STEPS_INFO = [
  ['W', '藥盒接上示範', '等藥盒來拿示範畫面（插電的藥盒 10 秒內）'],
  ['R', '燈號巡禮', '一條燈條照 S 型走過每一格'],
  ['G', '補藥引導', '手機顯示要補哪一格（藥盒藍燈閃）→ 按「已補藥」變綠，補 4 格'],
  ['A', '藥盒按吃了', '黃燈閃、響：按藥盒按鈕 → 手機同步顯示「已服用」'],
  ['P', '手機按吃了', '黃燈閃、響：在手機按「我吃了」→ 藥盒停止響、變綠燈'],
  ['B', '忘記吃', '第 1 次提醒未服用 → 第 2 次未服用 → 第 3 次未服用'],
  ['M', '判定漏服', '變紅燈，這台電腦跳出漏服通知'],
  ['E', '示範結束', '藥盒回到真的狀態'],
];
const DEMO_MEDS = ['維他命 C', '鈣片', '魚油'];   // [0] 按藥盒按鈕、[1] 示範忘記吃、[2] 手機按吃了
const DEMO_APP_BUILD = '12/20-d';
// 示範格子是哪一種假藥：補藥補的 4 格＝後面吃藥示範的格子
const demoNameOf = (f, id) => (!f ? '' : id === f.c1 ? DEMO_MEDS[0] : id === f.cp ? DEMO_MEDS[2] : id === f.c2 ? DEMO_MEDS[1] : (f.guide || []).includes(id) ? '葉黃素' : '');
const demoNotify = async (title, body) => {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return false;
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) await reg.showNotification(title, { body, tag: 'medcare-demo', renotify: true, requireInteraction: true });
    else new Notification(title, { body, tag: 'medcare-demo' });
    return true;
  } catch (e) { return false; }
};
// 藥盒格子圖（示範用）：照實際藥盒排；hi＝亮著的格子 → 顏色
const DemoBoxGrid = ({ layout, front, color, label }) => {
  const cols = layout.colDefs || [];
  const nc = cols.length || 1;
  const rowsIdx = layout.rows.map((_, r) => r);
  const order = front ? [...rowsIdx].reverse() : rowsIdx;
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${nc}, minmax(0, 1fr))` }}>
      {order.flatMap((r) => cols.map((c, ci) => {
        const id = r * nc + ci;
        const cell = layout.cells[id];
        if (!cell) return null;
        const cl = color(id);
        return (
          <div key={id} className={`rounded-md border px-0.5 py-1 text-center text-xs leading-tight ${cl || (cell[2] ? 'bg-white border-slate-300 text-slate-500' : 'bg-gray-100 border-gray-200 text-gray-300')}`}>
            <div className="font-bold">{BOX_DAYS[cell[0]].slice(1)}{colLabel(c)}</div>
            {label?.(id) && <div className="font-black">{label(id)}</div>}
          </div>
        );
      }))}
    </div>
  );
};
const demoCellColor = (s) => ({ A: 'bg-amber-400 border-amber-500 text-white animate-pulse', T: 'bg-green-500 border-green-600 text-white', M: 'bg-red-500 border-red-600 text-white' }[s] || '');

// 示範「忘記吃」：第 1 次提醒 → 未服用 → 第 2 次 → 未服用 → 第 3 次 → 未服用 → 漏服（一步一步列出來）
const DemoRounds = ({ f, missed, big }) => {
  const rn = f?.rn || 3;
  const ri = missed ? rn : f?.ri || 1;
  const ev = missed ? 'wait' : f?.ev || 'ring';
  const sz = big ? 'text-xl py-2' : 'text-sm py-1';
  return (
    <ol className="w-full space-y-1 text-left">
      {Array.from({ length: rn }, (_, i) => i + 1).map((k) => {
        const done = k < ri || (k === ri && ev === 'wait');
        const now = k === ri && !missed;
        return (
          <li key={k} className={`flex items-center justify-between rounded-lg px-3 font-bold ${sz} ${now && ev === 'ring' ? 'bg-amber-400 text-white animate-pulse' : done ? 'bg-red-50 text-red-700' : 'bg-gray-50 text-gray-400'}`}>
            <span>{now && ev === 'ring' ? `🔔 第 ${k} 次提醒（響 5 秒）` : done ? `✗ 第 ${k} 次提醒：未服用` : `第 ${k} 次提醒`}</span>
            {now && <span className="font-black">{f.cd} 秒</span>}
          </li>
        );
      })}
      <li className={`flex items-center justify-between rounded-lg px-3 font-black ${sz} ${missed ? 'bg-red-600 text-white' : 'bg-gray-50 text-gray-400'}`}>
        <span>⚠ 判定漏服 → 通知家人</span>
      </li>
    </ol>
  );
};

// 手機：長輩大字示範畫面（全螢幕）。auto＝長輩畫面發現正在示範自動打開的
const DemoElderScreen = ({ onClose, auto = false, first = null }) => {
  const [f, setF] = useState(first);
  const [layout, setLayout] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState({ d1: '', d3: '', d2: '' });   // 這次示範的紀錄：維他命 C 已服用？鈣片漏服？
  const [ended, setEnded] = useState(false);
  const wasOn = useRef(false);
  const recId = useRef(0);
  const audio = useRef(null);
  useEffect(() => {
    try { audio.current = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}   // 打開這個畫面時按的那一下：手機才允許出聲
    api('/api/box').then((r) => r.json()).then((j) => setLayout(j.layout || null)).catch(() => {});
    let alive = true;
    const tick = () => api('/api/box/demo').then((r) => r.json()).then((j) => { if (alive) setF(j); }).catch(() => {});
    tick();
    const t = setInterval(tick, 1000);
    return () => { alive = false; clearInterval(t); try { audio.current?.close(); } catch (e) {} };
  }, []);
  // 記下這次示範的結果（畫面換步驟也一直留著）
  useEffect(() => {
    if (!f) return;
    if (f.on) {
      const fresh = recId.current !== f.id;                // 新的一輪示範：紀錄重來
      recId.current = f.id;
      setRec((r) => ({ d1: f.took1 ? 'taken' : fresh ? '' : r.d1, d3: f.tookP ? 'taken' : fresh ? '' : r.d3, d2: 'ME'.includes(f.step) ? 'missed' : f.step === 'B' ? 'pending' : fresh ? '' : r.d2 }));
      wasOn.current = true;
      setEnded(false);
    } else if (wasOn.current) { setEnded(true); wasOn.current = false; }
  }, [f]); // eslint-disable-line
  // 自動打開的：示範結束 20 秒後自己關掉，回到長輩畫面
  useEffect(() => {
    if (!(auto && ended)) return;
    const t = setTimeout(onClose, 20000);
    return () => clearTimeout(t);
  }, [auto, ended]); // eslint-disable-line
  // 響的時候：手機也嗶嗶叫、震動
  useEffect(() => {
    if (!f?.ring) return;
    const beep = () => {
      try { navigator.vibrate?.(300); } catch (e) {}
      const ac = audio.current;
      if (!ac) return;
      try { ac.resume?.(); const o = ac.createOscillator(); const g = ac.createGain(); o.frequency.value = 880; g.gain.value = 0.2; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.35); } catch (e) {}
    };
    beep();
    const t = setInterval(beep, 900);
    return () => clearInterval(t);
  }, [f?.ring]);
  const press = async () => { setBusy(true); try { setF(await (await api('/api/box/demo', { method: 'PUT', body: JSON.stringify({ act: 'press' }) })).json()); } catch (e) {} setBusy(false); };
  const fill = async () => { setBusy(true); try { setF(await (await api('/api/box/demo', { method: 'PUT', body: JSON.stringify({ act: 'fill' }) })).json()); } catch (e) {} setBusy(false); };
  const on = !!f?.on;
  const st = f?.st || '';
  const cellOf = (id) => (layout && id != null ? layout.cells[id] : null);
  const colOf = (cell) => (cell ? (layout.colDefs || [])[cell[1]] : null);
  const where = (id) => { const c = cellOf(id); const col = colOf(c); return c ? `${BOX_DAYS[c[0]]} ${col ? colLabel(col) : ''}` : ''; };
  const c1 = f?.c1, c2 = f?.c2, cp = f?.cp;
  const s1 = on && c1 != null ? st[c1] : '';
  const sp = on && cp != null ? st[cp] : '';
  const recCard = (rec.d1 || rec.d2) && (
    <div className="w-full max-w-md rounded-2xl border-2 border-gray-200 p-3 text-left space-y-1">
      <div className="text-sm font-bold text-gray-500">這次示範的紀錄</div>
      <div className="flex justify-between text-xl font-black"><span>{DEMO_MEDS[0]}</span><span className={rec.d1 === 'taken' ? 'text-green-700' : 'text-gray-400'}>{rec.d1 === 'taken' ? '✅ 已服用' : '還沒吃'}</span></div>
      {rec.d3 && <div className="flex justify-between text-xl font-black"><span>{DEMO_MEDS[2]}</span><span className="text-green-700">✅ 已服用</span></div>}
      {rec.d2 && <div className="flex justify-between text-xl font-black"><span>{DEMO_MEDS[1]}</span><span className={rec.d2 === 'missed' ? 'text-red-700' : 'text-amber-600'}>{rec.d2 === 'missed' ? '⚠ 漏服' : '提醒中…'}</span></div>}
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col">
      <div className="flex items-center justify-between px-4 py-2 bg-slate-100 text-sm text-slate-600">
        <span>上課示範畫面（假的藥單，不會記錄）</span>
        <button type="button" onClick={onClose} className="p-1" aria-label="關閉"><XIcon className="w-6 h-6" /></button>
      </div>
      {f?.build && f.build !== DEMO_APP_BUILD && <button type="button" onClick={() => location.reload()} className="bg-amber-400 px-4 py-3 text-lg font-black text-white">App 有新版：按這裡更新</button>}
      <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center p-5 text-center gap-4">
        {!on && !ended && <><div className="text-3xl font-black text-gray-800">等電腦按「一鍵自動播放」</div><div className="text-lg text-gray-500">開始示範後，時間到會在這裡提醒</div></>}
        {!on && ended && <><div className="text-6xl">🎉</div><div className="text-4xl font-black text-gray-800">示範結束</div></>}
        {on && 'WR'.includes(f.step) && <><div className="text-6xl">💡</div><div className="text-3xl font-black text-gray-800">藥盒準備中</div><div className="text-lg text-gray-500">等一下先補藥，再提醒吃藥</div></>}
        {on && f.step === 'G' && (
          <>
            <div className="text-4xl font-black text-blue-700">💊 補藥時間</div>
            {f.filled < f.fillN ? (
              <>
                <div className="text-xl font-bold text-gray-600">第 {f.filled + 1} / {f.fillN} 格</div>
                <div className="rounded-3xl bg-blue-50 border-4 border-blue-300 px-6 py-4 w-full max-w-md">
                  <div className="text-4xl font-black text-gray-900">{demoNameOf(f, f.gb?.[0])}　1 顆</div>
                  <div className="text-xl text-gray-700 mt-1">放進：<b>{where(f.gb?.[0])}</b> 那一格</div>
                  <div className="text-base text-blue-700 mt-1">藥盒那一格正在閃藍燈</div>
                </div>
                <button type="button" disabled={busy} onClick={fill} className="w-full max-w-md rounded-3xl bg-blue-600 py-6 text-4xl font-black text-white disabled:opacity-50">已補藥</button>
              </>
            ) : <div className="text-3xl font-black text-green-700">✅ 補藥完成！<span className="block text-xl font-bold text-gray-500 mt-1">馬上開始吃藥提醒</span></div>}
            <ol className="w-full max-w-md space-y-1 text-left">
              {(f.guide || []).map((id, i) => (
                <li key={id} className={`flex justify-between rounded-lg px-3 py-2 text-lg font-bold ${i < f.filled ? 'bg-green-50 text-green-800' : i === f.filled ? 'bg-blue-600 text-white' : 'bg-gray-50 text-gray-400'}`}>
                  <span>{demoNameOf(f, id)}・{where(id)}</span><span>{i < f.filled ? '✅ 已補' : i === f.filled ? '👉 現在' : ''}</span>
                </li>
              ))}
            </ol>
          </>
        )}
        {on && f.step === 'A' && s1 === 'A' && (
          <>
            <div className="text-6xl animate-pulse">⏰</div>
            <div className="text-5xl font-black text-amber-600">該吃藥了</div>
            <div className="rounded-3xl bg-amber-50 border-4 border-amber-300 px-6 py-4 w-full max-w-md">
              <div className="text-4xl font-black text-gray-900">{DEMO_MEDS[0]}　1 顆</div>
              <div className="text-lg text-gray-500 mt-1">藥盒：{where(c1)} 那一格（黃燈）</div>
            </div>
            <div className="w-full max-w-md rounded-3xl bg-gray-100 py-4 text-2xl font-black text-gray-700">👉 請按藥盒上的按鈕</div>
          </>
        )}
        {on && f.step === 'A' && s1 === 'T' && <><div className="text-7xl">✅</div><div className="text-5xl font-black text-green-700">已服用</div><div className="text-xl text-gray-600">{DEMO_MEDS[0]}・在藥盒按的，手機同步收到</div></>}
        {on && f.step === 'P' && sp === 'A' && (
          <>
            <div className="text-6xl animate-pulse">⏰</div>
            <div className="text-5xl font-black text-amber-600">該吃藥了</div>
            <div className="rounded-3xl bg-amber-50 border-4 border-amber-300 px-6 py-4 w-full max-w-md">
              <div className="text-4xl font-black text-gray-900">{DEMO_MEDS[2]}　1 顆</div>
              <div className="text-lg text-gray-500 mt-1">藥盒：{where(cp)} 那一格（黃燈）</div>
            </div>
            <button type="button" disabled={busy} onClick={press} className="w-full max-w-md rounded-3xl bg-green-600 py-6 text-4xl font-black text-white disabled:opacity-50">我吃了</button>
            <div className="text-base text-gray-500">這一次在手機按：藥盒會停止響、變綠燈</div>
          </>
        )}
        {on && f.step === 'P' && sp === 'T' && <><div className="text-7xl">✅</div><div className="text-5xl font-black text-green-700">已服用</div><div className="text-xl text-gray-600">{DEMO_MEDS[2]}・藥盒停止響、變綠燈了</div></>}
        {on && f.step === 'B' && (
          <>
            <div className={`text-4xl font-black ${f.ev === 'ring' ? 'text-amber-600' : 'text-red-700'}`}>{f.ev === 'ring' ? (f.ri > 1 ? '再提醒：該吃藥了' : '該吃藥了') : `第 ${f.ri} 次提醒：未服用`}</div>
            <div className="text-2xl font-black text-gray-900">{DEMO_MEDS[1]}　1 顆<span className="block text-base font-normal text-gray-500">藥盒：{where(c2)} 那一格</span></div>
            <div className="w-full max-w-md"><DemoRounds f={f} big /></div>
            <div className="text-base text-gray-500">這一次示範「忘記吃」：先不要按</div>
          </>
        )}
        {on && f.step === 'M' && (
          <>
            <div className="text-6xl">⚠️</div>
            <div className="text-5xl font-black text-red-700">漏服</div>
            <div className="text-xl text-gray-700">{DEMO_MEDS[1]} 提醒 3 次都沒吃・已通知家人</div>
            <div className="w-full max-w-md"><DemoRounds f={f} missed big /></div>
          </>
        )}
        {on && f.step === 'E' && <><div className="text-6xl">🎉</div><div className="text-4xl font-black text-gray-800">示範結束</div></>}
        {on && !'WRGAPBME'.includes(f.step) && (st.includes('A') ? (
          <>
            <div className="text-5xl font-black text-amber-600">該吃藥了</div>
            <button type="button" disabled={busy} onClick={press} className="w-full max-w-md rounded-3xl bg-green-600 py-6 text-4xl font-black text-white disabled:opacity-50">我吃了</button>
          </>
        ) : <div className="text-3xl font-black text-gray-800">示範進行中</div>)}
        {recCard}
        {!on && ended && <button type="button" onClick={onClose} className="rounded-2xl bg-gray-800 px-8 py-4 text-2xl font-black text-white">關閉示範畫面</button>}
      </div>
    </div>
  );
};

// 長輩畫面：發現自己的藥盒正在示範 → 自動打開示範畫面（爸爸的畫面看的是他自己的，不會跳）
const DemoAutoOverlay = () => {
  const [show, setShow] = useState(null);
  const closed = useRef(0);
  useEffect(() => {
    let alive = true;
    const tick = () => {
      if (document.hidden || show) return;
      api('/api/box/demo').then((r) => (r.ok ? r.json() : null)).then((j) => { if (alive && j?.on && j.id !== closed.current) setShow(j); }).catch(() => {});
    };
    tick();
    const t = setInterval(tick, 4000);
    return () => { alive = false; clearInterval(t); };
  }, [show]);
  if (!show) return null;
  return <DemoElderScreen auto first={show} onClose={() => { closed.current = show.id; setShow(null); }} />;
};

// 電腦：示範控制台（接投影機）
const BoxDemoCard = ({ data, serverMode, card, showToast }) => {
  const [f, setF] = useState(null);
  const [info, setInfo] = useState(null);
  const [elder, setElder] = useState(false);
  const [busy, setBusy] = useState('');
  const [perm, setPerm] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const [missedShown, setMissedShown] = useState(false);
  // 判定漏服時也傳 LINE 給家屬（記在這台；每次示範、每個家屬算 1 則 LINE 訊息額度）
  const [sendLine, setSendLine] = useState(() => { try { return localStorage.getItem('mc-demo-line') !== '0'; } catch (e) { return true; } });
  const toggleLine = (v) => { setSendLine(v); try { localStorage.setItem('mc-demo-line', v ? '1' : '0'); } catch (e) {} };
  const [tour, setTour] = useState(0);
  const lastStep = useRef('');
  const front = data.settings.espBox?.front !== false;
  const loadInfo = () => api('/api/box').then((r) => r.json()).then(setInfo).catch(() => {});
  const poll = () => api('/api/box/demo').then((r) => r.json()).then(setF).catch(() => {});
  useEffect(() => { if (serverMode) { loadInfo(); poll(); } }, [serverMode]); // eslint-disable-line
  // 示範中每秒更新；沒在示範每 15 秒看一下（別的裝置開始示範也看得到）
  useEffect(() => {
    if (!serverMode) return;
    const t = setInterval(() => { poll(); }, f?.on ? 1000 : 15000);
    const t2 = setInterval(loadInfo, f?.on ? 5000 : 20000);
    return () => { clearInterval(t); clearInterval(t2); };
  }, [serverMode, f?.on]); // eslint-disable-line
  // 進到「漏服」：這台電腦跳通知（只在這台，不發給其他家人）
  useEffect(() => {
    const step = f?.on ? f.step : '';
    if (step === 'M' && lastStep.current !== 'M' && !f.took2) {
      setMissedShown(true);
      demoNotify('⚠ 漏服提醒（示範）', `示範藥盒「${DEMO_MEDS[1]}」提醒 3 次都沒吃，判定漏服`);
    }
    if (step === 'W' || !step) setMissedShown(false);
    lastStep.current = step;
  }, [f?.step, f?.on]); // eslint-disable-line
  // 燈號巡禮：畫面也跟著跑
  useEffect(() => {
    if (!(f?.on && f.step === 'R')) return;
    const t = setInterval(() => setTour((x) => x + 1), 180);
    return () => clearInterval(t);
  }, [f?.on, f?.step]);
  if (!serverMode) return null;
  const layout = info?.layout;
  const act = async (a) => {
    setBusy(a);
    try {
      if (a === 'start' && perm === 'default' && 'Notification' in window) { try { setPerm(await Notification.requestPermission()); } catch (e) {} }
      const r = await api('/api/box/demo', { method: 'PUT', body: JSON.stringify({ act: a, ...(a === 'start' ? { line: sendLine && !!f?.lineReady && f?.lineFamily > 0 } : {}) }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || '失敗');
      setF(j);
      if (a === 'stop') showToast('示範已結束，藥盒回到真的狀態');
    } catch (e) { showToast(`示範：${e.message}`); }
    setBusy('');
  };
  const seen = f?.seen || info?.lastSeen || 0;
  const boxOnline = seen && Date.now() - seen < 60000;
  const fw = Number(f?.fw || info?.fw || 0);
  const on = !!f?.on;
  const st = f?.st || '';
  // 開始前的檢查：現在有真的該吃的藥、10 分鐘內就要吃 → 提醒先不要示範（示範時藥盒的燈暫停顯示真的狀態）
  const realSt = !on ? info?.now?.st || '' : '';
  const nx = !on ? info?.now?.nx : '';
  const soon = nx && (() => { const d = toMin(nx) - (new Date().getHours() * 60 + new Date().getMinutes()); return d >= 0 && d <= 10; })();
  const stepIdx = on ? DEMO_STEPS_INFO.findIndex((x) => x[0] === f.step) : -1;
  // 燈號巡禮：照燈條順序（first）排
  const ledRank = layout ? layout.cells.map((c, i) => ({ i, first: c[3] })).sort((a, b) => a.first - b.first).map((x) => x.i) : [];
  const tourK = ledRank.length ? tour % ledRank.length : 0;
  const color = (id) => {
    if (!on) return '';
    if (f.step === 'R') { const k = ledRank.indexOf(id); const d = (tourK - k + ledRank.length) % ledRank.length; return d === 0 ? 'bg-cyan-400 border-cyan-500 text-white' : d <= 2 ? 'bg-cyan-100 border-cyan-200 text-cyan-800' : ''; }
    if (f.step === 'G') return (f.gb || []).includes(id) ? 'bg-blue-500 border-blue-600 text-white animate-pulse' : (f.gg || []).includes(id) ? 'bg-green-100 border-green-300 text-green-800' : '';
    return demoCellColor(st[id]);
  };
  const label = (id) => (on && 'GAPBME'.includes(f.step) ? demoNameOf(f, id) : '');
  return (
    <div className={`${card} space-y-3`}>
      {elder && <DemoElderScreen onClose={() => setElder(false)} />}
      {f?.build && f.build !== DEMO_APP_BUILD && <button type="button" onClick={() => location.reload()} className="w-full rounded-xl bg-amber-400 py-2 text-sm font-black text-white">App 有新版（伺服器 {f.build}）：按這裡更新</button>}
      <h2 className="text-lg font-black text-gray-800 flex items-center gap-2">🎓 上課示範模式<span className="ml-auto text-xs font-normal text-gray-400">App {DEMO_APP_BUILD}・伺服器 {f?.build || '舊版'}</span></h2>
      <div className="text-sm text-gray-600 space-y-1">
        <p>藥盒用<b>假的藥單</b>（{DEMO_MEDS.join('、')}）跑一輪，大約 4 分鐘。示範時按的「吃了」<b>不會寫進真的服藥紀錄</b>；除了下面勾選的「示範漏服 LINE」（訊息會標明是示範），不會發任何通知；其他家人（例如爸爸）完全不受影響。</p>
        <p className="text-xs text-gray-500">示範中藥盒的燈暫停顯示真的狀態，手機的真實吃藥提醒照常；按「結束示範」或 15 分鐘後，藥盒馬上回到真的狀態。</p>
      </div>
      {!layout ? <div className="rounded-xl bg-gray-50 p-3 text-sm font-bold text-gray-600">先在上面設定藥盒並按「同步到雲端」，才能示範。</div> : (
        <>
          {!on && (
            <div className="space-y-1.5 text-sm">
              <div className={`rounded-lg px-3 py-2 font-bold ${boxOnline ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>{boxOnline ? `✅ 藥盒已連線（${agoText(seen)}）` : `⚠ 藥盒沒連線（上次 ${agoText(seen)}）：插上 USB 電源；省電模式的話先按一下藥盒按鈕叫醒它`}</div>
              {fw > 0 && fw < 8 && <div className="rounded-lg px-3 py-2 font-bold bg-amber-50 text-amber-800">⚠ 藥盒程式是第 {fw} 版：請重燒第 8 版，才會有燈號巡禮、示範畫面</div>}
              {layout.power !== 'usb' && <div className="rounded-lg px-3 py-2 bg-amber-50 text-amber-800">建議上課前把供電方式改成「USB 插電」（省電模式會睡覺，示範前要先按一下按鈕叫醒）</div>}
              {realSt.includes('A') && <div className="rounded-lg px-3 py-2 font-bold bg-red-50 text-red-800">⚠ 現在有真的該吃的藥：先吃完、按掉，再開始示範</div>}
              {soon && <div className="rounded-lg px-3 py-2 font-bold bg-red-50 text-red-800">⚠ {nx} 就要吃真的藥了，等吃完再示範比較好</div>}
              <label className={`flex items-start gap-2 rounded-lg px-3 py-2 ${f?.lineReady && f?.lineFamily > 0 ? 'bg-green-50 text-green-900' : 'bg-gray-50 text-gray-600'}`}>
                <input type="checkbox" className="mt-1 w-5 h-5" disabled={!f?.lineReady || !(f?.lineFamily > 0)} checked={sendLine && !!f?.lineReady && f?.lineFamily > 0} onChange={(e) => toggleLine(e.target.checked)} />
                <span>
                  <b>判定漏服時，也傳 LINE 給家屬</b>
                  {!f?.lineReady ? <span className="block text-xs">LINE 官方帳號還沒設定（Render 要先填 LINE 金鑰），這次只會在電腦跳通知。</span>
                    : !(f?.lineFamily > 0) ? <span className="block text-xs">這個人名下還沒有綁定家屬 LINE：到「家人和裝置 → LINE 綁定」把你的 LINE 綁成家屬（綁定碼不要投影出來）。</span>
                      : <span className="block text-xs">會傳給這個人名下 {f.lineFamily} 個家屬 LINE（訊息標明「上課示範」）；每次示範每人算 1 則，免費方案每月 200 則，排練時可以先關掉。</span>}
                </span>
              </label>
              <div className={`rounded-lg px-3 py-2 ${perm === 'granted' ? 'bg-green-50 text-green-800' : 'bg-gray-50 text-gray-600'}`}>
                {perm === 'granted' ? '✅ 這台可以跳通知（漏服那一步會跳出來）' : perm === 'denied' ? '這台的瀏覽器擋了通知：漏服那一步只會在畫面上顯示（要跳通知：網址列左邊的鎖頭 → 通知 → 允許）' : perm === 'unsupported' ? '這個瀏覽器不能跳通知：漏服那一步只會在畫面上顯示' : <>按「一鍵自動播放」時會問要不要允許通知（選允許，漏服那一步會跳出來）。另外要關掉 Windows 的「勿擾／專注模式」。</>}
              </div>
            </div>
          )}
          {on && (
            <div className="space-y-2">
              <ol className="space-y-1">
                {DEMO_STEPS_INFO.map(([k, t, d], i) => (
                  <li key={k} className={`flex gap-2 items-start rounded-lg px-2 py-1 text-sm ${i === stepIdx ? 'bg-blue-600 text-white font-bold' : i < stepIdx ? 'text-gray-400' : 'text-gray-700'}`}>
                    <span className="w-5 shrink-0">{i < stepIdx ? '✓' : `${i + 1}.`}</span>
                    <span>{t}<span className={`ml-1 font-normal ${i === stepIdx ? 'text-white' : 'text-gray-400'}`}>— {d}</span></span>
                  </li>
                ))}
              </ol>
              {f.step === 'G' && (
                <div className={`rounded-xl border-2 p-3 text-center ${f.filled >= f.fillN ? 'bg-green-50 border-green-300' : 'bg-blue-50 border-blue-300'}`}>
                  {f.filled >= f.fillN ? <div className="text-lg font-black text-green-800">✅ 4 格都補好了：馬上開始吃藥提醒</div> : (
                    <>
                      <div className="text-lg font-black text-blue-800">📱 補第 {f.filled + 1} / {f.fillN} 格：「{demoNameOf(f, f.gb?.[0])}」→ 藥盒藍燈那一格</div>
                      <div className="text-xs text-blue-700">在手機按「已補藥」，那一格變綠，換下一格亮藍燈</div>
                      <button type="button" disabled={!!busy} onClick={() => act('fill')} className="mt-1 text-xs underline text-blue-700">手機沒開？用電腦代按「已補藥」</button>
                    </>
                  )}
                </div>
              )}
              {f.step === 'A' && !f.took1 && (
                <div className="rounded-xl bg-amber-50 border-2 border-amber-300 p-3 text-center">
                  <div className="text-lg font-black text-amber-800">👉 請按藥盒上的按鈕（看手機會同步顯示「已服用」）</div>
                  <button type="button" disabled={!!busy} onClick={() => act('press')} className="mt-1 text-xs underline text-amber-700">藥盒按鈕壞了？用電腦代按</button>
                </div>
              )}
              {f.step === 'P' && !f.tookP && (
                <div className="rounded-xl bg-amber-50 border-2 border-amber-300 p-3 text-center">
                  <div className="text-lg font-black text-amber-800">📱 請在手機按「我吃了」（看藥盒：聲音停止、變綠燈）</div>
                  <div className="text-xs text-amber-700">這一步藥盒按鈕不算，只看手機</div>
                  <button type="button" disabled={!!busy} onClick={() => act('press')} className="mt-1 text-xs underline text-amber-700">手機沒開？用電腦代替手機按</button>
                </div>
              )}
              {f.step === 'P' && !!f.tookP && <div className="rounded-xl bg-green-50 border-2 border-green-300 p-3 text-center text-lg font-black text-green-800">✅ 手機按了「我吃了」：藥盒停止響、變綠燈</div>}
              {f.step === 'B' && (
                <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 space-y-2">
                  <div className="text-center text-lg font-black text-amber-800">{f.ev === 'ring' ? `🔔 第 ${f.ri} 次提醒：該吃「${DEMO_MEDS[1]}」了` : `✗ 第 ${f.ri} 次提醒：未服用`}</div>
                  <DemoRounds f={f} />
                  <div className="text-center text-xs text-amber-800">這一步示範「忘記吃」：先不要按按鈕（按了也不算）</div>
                </div>
              )}
              {f.step === 'A' && !!f.took1 && <div className="rounded-xl bg-green-50 border-2 border-green-300 p-3 text-center text-lg font-black text-green-800">✅ 收到「吃了」：藥盒、手機同時變綠</div>}
              {missedShown && 'ME'.includes(f.step) && <div className="rounded-xl bg-red-600 p-4 text-center text-white"><div className="text-xl font-black">⚠ 漏服提醒（示範）</div><div className="text-sm">「{DEMO_MEDS[1]}」提醒 3 次都沒吃，判定漏服，家屬馬上知道</div></div>}
              {f.step === 'M' && <DemoRounds f={f} missed />}
              {'ME'.includes(f.step) && f.line ? <div className={`rounded-xl px-3 py-2 text-center font-bold ${f.lineErr ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-800'}`}>{f.lineErr ? `LINE 沒傳出去：${f.lineErr}` : f.lineN == null ? '📩 正在傳 LINE 給家屬…' : `📩 已傳 LINE 給 ${f.lineN} 位家屬`}</div> : null}
              {f.paused ? <div className="text-center text-sm font-bold text-gray-500">⏸ 暫停中</div> : null}
            </div>
          )}
          <DemoBoxGrid layout={layout} front={front} color={color} label={label} />
          {front && <div className="text-center text-xs text-gray-400">↓ 藥盒前面</div>}
          {!on ? (
            <button type="button" disabled={!!busy} onClick={() => act('start')} className="w-full rounded-xl bg-blue-600 py-4 text-lg font-black text-white disabled:opacity-50">▶ 一鍵自動播放</button>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <button type="button" disabled={!!busy} onClick={() => act(f.paused ? 'resume' : 'pause')} className="rounded-xl bg-gray-100 py-3 text-sm font-black text-gray-700">{f.paused ? '▶ 繼續' : '⏸ 暫停'}</button>
              <button type="button" disabled={!!busy} onClick={() => act('next')} className="rounded-xl bg-gray-100 py-3 text-sm font-black text-gray-700">⏭ 下一步</button>
              <button type="button" disabled={!!busy} onClick={() => act('stop')} className="rounded-xl bg-red-600 py-3 text-sm font-black text-white">■ 結束示範</button>
            </div>
          )}
          <button type="button" onClick={() => setElder(true)} className="w-full rounded-xl border-2 border-gray-200 py-2 text-sm font-bold text-gray-700">📱 這台當「長輩示範畫面」（在手機上按）</button>
          <div className="text-xs text-gray-500 space-y-0.5">
            <p><b>上課怎麼用：</b>電腦接投影機打開這一頁；手機也打開 App → 設定 → 這一張卡片，按「這台當長輩示範畫面」。電腦按「一鍵自動播放」。</p>
            <p>藥盒用手機熱點連網（2.4GHz）。投影時不要打開家人清單、綁定 QR 碼或連結。</p>
          </div>
        </>
      )}
    </div>
  );
};

const FamilyApp = ({ data, update, onExit, serverMode }) => {
  // 剛新增長輩切換過來：直接到設定頁，「幫長輩的手機安裝」的 QR 碼會自己打開
  const [tab, setTab] = useState(() => { try { return sessionStorage.getItem('medcare-open-invite') ? 'people' : 'home'; } catch (e) { return 'home'; } });
  const [editing, setEditing] = useState(null);
  const [rxOpen, setRxOpen] = useState(false);
  const [refilling, setRefilling] = useState(null);
  const [slotView, setSlotView] = useState(null);   // 總覽點某個時段，看這一餐的藥
  const [askPreset, setAskPreset] = useState(null);   // 從藥品點「查詢」→ 查詢頁自動帶入藥名
  // 畫面：簡單（家屬版）／完整（自己設定版）；只改看到的畫面，能做的事一樣
  const [view, setViewState] = useState(() => (lsGet('medcare-view') === 'simple' ? 'simple' : 'full'));
  const setView = (v) => { setViewState(v); lsSet('medcare-view', v); setMedsView(v === 'simple' ? 'table' : 'list'); if (v === 'simple' && tab === 'records') setTab('home'); };
  const [medsView, setMedsView] = useState(() => (lsGet('medcare-view') === 'simple' ? 'table' : 'list'));
  const [refillOpen, setRefillOpen] = useState(false);
  const [refillSheet, setRefillSheet] = useState(false);   // 藥品頁：用藥表／藥品設定
  const askMed = (m) => { setAskPreset({ drug: m.name, med: m, t: Date.now() }); setSlotView(null); setFamDetail(null); setSearchView('fda'); setTab('search'); window.scrollTo(0, 0); };
  const [searchView, setSearchView] = useState('find');
  const [assistOpen, setAssistOpen] = useState(() => { if (lsGet('open-assist') === '1') { lsSet('open-assist', ''); return true; } return false; });   // 查詢頁：找我的藥／查仿單、問用藥問題
  const [famDetail, setFamDetail] = useState(null);
  const [callText, setCallText] = useState(CALL_PRESETS[0]);
  const [callSlot, setCallSlot] = useState('');
  const [toast, setToast] = useState('');
  const [elderBeat, setElderBeat] = useState(() => (lastPresence ? { at: lastPresence.elderAt, hw: lastPresence.hw } : null));
  const seenEvents = useRef(new Set((data.events || []).map((e) => e.id)));
  const [, force] = useState(0);
  const [info, setInfo] = useState(null);
  const push = usePush('family', serverMode);

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3500); };

  useEffect(() => {
    if (!serverMode) { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) {} }
    const onPresence = (e) => setElderBeat({ at: e.detail.elderAt, hw: e.detail.hw });
    bus?.addEventListener('presence', onPresence);
    try { channel?.postMessage({ type: 'ping' }); } catch (e) {}
    const t = setInterval(() => force((x) => x + 1), 15000);
    return () => { bus?.removeEventListener('presence', onPresence); clearInterval(t); };
  }, [serverMode]);

  useEffect(() => {
    if (!serverMode || tab !== 'settings') return;
    api('/api/info').then((r) => r.json()).then(setInfo).catch(() => {});
  }, [serverMode, tab, push.status]);

  // 新的漏服／延遲事件 → 家屬端 App 通知＋聲音
  useEffect(() => {
    (data.events || []).forEach((e) => {
      if (seenEvents.current.has(e.id)) return;
      seenEvents.current.add(e.id);
      if (e.type === 'missed' || e.type === 'late' || e.type === 'call_ack' || e.type === 'refill') {
        const msg = `${data.settings.elderName}：${EVENT_TEXT[e.type](e)}`;
        showToast(msg);
        if (!serverMode) pushNotification('用藥通知', msg);
        if (e.type !== 'call_ack') triggerAudio(msg, 2);
      }
    });
  }, [data.events]); // eslint-disable-line

  const online = elderBeat && Date.now() - elderBeat.at < 45000;
  const today = dateKey();
  const refillItems = computeRefill(data, today);
  const pb = data.settings.pillbox || {};
  const pillboxDone = () => {
    update((d) => ({
      ...d,
      settings: { ...d.settings, pillbox: { ...(d.settings.pillbox || {}), enabled: true, lastRefill: dateKey() } },
      events: addEvent(d.events, { type: 'refill_done', message: '藥盒已補充' }),
    }));
    showToast('已記錄藥盒補充日期');
  };
  const saveRefill = (med, patch, before, after) => {
    update((d) => ({
      ...d,
      meds: d.meds.map((x) => (x.id === med.id ? { ...x, ...patch } : x)),
      events: addEvent(d.events, { type: 'refill_done', message: `${med.name} ${fmtQty(before)} → ${qtyText(med, after)}` }),
    }));
    setRefilling(null);
    showToast(`已補藥：${med.name}`);
  };

  const sendCall = () => {
    const message = callText.trim();
    if (!message) return;
    const call = { id: uid(), message, slot: callSlot || null, at: new Date().toISOString(), from: '家人', ack: false };
    update((d) => ({ ...d, calls: [call, ...(d.calls || [])].slice(0, 50), events: addEvent(d.events, { type: 'call', message }) }));
    showToast(online ? '已送出，長輩的手機會響鈴' : '已送出（長輩端目前不在線上，開啟後會立即顯示）');
  };

  const saveMed = (m) => {
    update((d) => ({ ...d, meds: d.meds.some((x) => x.id === m.id) ? d.meds.map((x) => (x.id === m.id ? m : x)) : [...d.meds, m] }));
    setEditing(null);
    showToast('已儲存');
  };
  const delMed = (id) => update((d) => ({ ...d, meds: d.meds.filter((x) => x.id !== id) }));
  const setSetting = (k, v) => update((d) => ({ ...d, settings: { ...d.settings, [k]: v } }));
  const setSlotTime = (k, v) => update((d) => ({ ...d, settings: { ...d.settings, slots: { ...d.settings.slots, [k]: v } } }));

  // 最近 7 天
  // 清除紀錄之後，清除前的日期整列都不顯示、也不算進服藥率
  const days = useMemo(() => {
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const k = dateKey(d);
      if (data.recordsFrom && k < data.recordsFrom && !data.logs?.[k]) continue;
      out.push(d);
    }
    return out;
  }, [today, data.recordsFrom, data.logs]); // eslint-disable-line
  const stats = useMemo(() => {
    let taken = 0; let total = 0;
    // 每一杯算一次（分杯的時段，飯前、隨餐、飯後各算一次）
    days.forEach((d) => allDoses(data, dateKey(d)).forEach((x) => {
      const st = doseStatus(data, x, dateKey(d));
      if (['taken', 'missed', 'untracked'].includes(st)) { total++; if (st === 'taken') taken++; }
    }));
    return { taken, total, rate: total ? Math.round((taken / total) * 100) : 0 };
  }, [data, days]);

  const exportCSV = () => {
    const rows = [['日期', '時段', '時機', '預定時間', '狀態', '服藥時間', '來源', '藥品']];
    Object.keys(data.logs || {}).sort().forEach((k) => {
      const doses = allDoses(data, k);
      const seen = new Set();
      doses.forEach((x) => {
        const r = doseRec(data.logs, k, x);
        if (!r) return;
        seen.add(x.key);
        rows.push([k, slotOf(x.slot).label, x.phase ? phaseOf(x.phase).label : '', x.time, r.status === 'taken' ? `已服用${takenNote(r)}` : '漏服', r.status === 'taken' ? fmtTime(r.at) : '', r.source || '', x.meds.map((m) => m.name).join('/')]);
      });
      // 藥單改過之後對不上的舊紀錄也匯出
      Object.entries(data.logs[k] || {}).forEach(([key, r]) => {
        if (seen.has(key) || !r?.status || doses.some((x) => x.slot === key)) return;
        if (!slotOf(keySlot(key))) return;
        rows.push([k, slotOf(keySlot(key)).label, keyPhase(key) ? phaseOf(keyPhase(key))?.label || '' : '', '', r.status === 'taken' ? `已服用${takenNote(r)}` : '漏服', r.status === 'taken' ? fmtTime(r.at) : '', r.source || '', '']);
      });
    });
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `用藥紀錄_${today}.csv`;
    a.click();
  };

  const resetToday = () => update((d) => { const logs = { ...d.logs }; delete logs[today]; return { ...d, logs }; });
  // 測試：把中午設為現在。提醒是送到「長輩的手機」，所以要告訴家屬會不會響、為什麼不響
  const demoNoonNow = async () => {
    const d = new Date();
    const first = dosesForSlot(data, 'noon')[0];
    if (!first) { showToast('中午沒有排藥，所以不會提醒。請先到「藥品」頁把一種藥勾選「中午」'); return; }
    // 午餐時間往前或往後挪，讓中午的第一杯（飯前／隨餐／飯後）剛好是現在
    const off = first.phase === 'pre' ? -Number(data.settings.preMin ?? 30) : first.phase === 'post' ? Number(data.settings.postMin ?? 30) : 0;
    setSlotTime('noon', minToHM(Math.max(0, Math.min(1439, nowMin(d) - off))));
    resetToday();
    if (!serverMode) { showToast('中午時段已設為現在：長輩端畫面 10 秒內就會響'); return; }
    let n = info?.push?.elder;
    try { n = (await (await api('/api/info')).json()).push.elder; } catch (e) {}
    showToast(n ? `中午時段已設為現在：${n} 支長輩手機 1 分鐘內會收到提醒（家屬手機不會響）` : '中午時段已設為現在，但長輩的手機還沒開啟通知，所以不會響。請先在長輩手機打開 App 並按「開啟手機通知」');
  };
  // 清除服藥紀錄：從現在重新開始記錄（現在之前的時段不會再被判定漏服、也不會再通知家人）
  const clearRecords = () => {
    if (!window.confirm('確定要清除所有服藥紀錄嗎？\n清除後無法復原，舊的日期也會一起清掉，從今天開始重新記錄。\n（藥品清單和設定不會被清除）')) return;
    update((d) => ({ ...d, logs: {}, events: [], calls: [], demo: false, installedAt: new Date().toISOString(), recordsFrom: dateKey() }));
    showToast('已清除服藥紀錄');
  };
  const clearDemo = clearRecords;

  const card = 'bg-white rounded-[1.5rem] p-5 shadow-sm border border-gray-100';
  const lastCall = (data.calls || [])[0];

  // 三個分頁：今天、藥品、家人。紀錄和查詢從「今天」進去，設定在右上角
  const TABS = [['home', '今天', HomeIcon], ['meds', '藥品', PillIcon], ['people', '家人', UserIcon]];
  const SUB = { records: '最近 7 天紀錄', search: '查藥品資料', settings: '設定' };
  const pf = myProfile();
  const others = getProfiles().filter((x) => x.key !== ACCESS_KEY);
  const whoText = IS_SELF ? '我的用藥' : `${data.settings.elderName}的用藥`;

  return (
    <div className="min-h-screen bg-slate-100 pb-28">
      <Toast msg={toast} />
      {editing && <MedEditor med={editing} onSave={saveMed} onClose={() => setEditing(null)} />}
      {refillOpen && <RefillWizard data={data} update={update} serverMode={serverMode} onClose={() => setRefillOpen(false)} onDone={() => { setRefillOpen(false); setTab('meds'); setMedsView('refill'); showToast(serverMode ? '補好藥了，已用 LINE 通知家人' : '補好藥了'); }} />}
      {refillSheet && <RefillSheet data={data} onClose={() => setRefillSheet(false)} />}
      {assistOpen && <AssistRequest data={data} update={update} serverMode={serverMode} onClose={() => setAssistOpen(false)} onDone={(n) => { setAssistOpen(false); setTab('meds'); setMedsView('table'); showToast(`已套用專業人員的設定：${n} 種藥`); }} />}
      {slotView && <SlotMedsDialog slotKey={slotView} data={data} onClose={() => setSlotView(null)} onEdit={(m) => { setSlotView(null); setEditing(m); }} onRefill={(m) => { setSlotView(null); setRefilling(m); }} onGoMeds={() => { setSlotView(null); setTab('meds'); }} onAsk={askMed} />}
      {refilling && <RefillDialog med={refilling} onClose={() => setRefilling(null)} onSave={(patch, before, after) => saveRefill(refilling, patch, before, after)} />}
      {rxOpen && (
        <RxImport
          serverMode={serverMode}
          existingMeds={data.meds}
          onClose={() => setRxOpen(false)}
          onImport={(meds) => {
            update((d) => ({ ...d, meds: [...d.meds, ...meds.map(({ rxTotal, rxDays, ...m }) => m)] }));
            setRxOpen(false);
            setTab('meds');
            showToast(`已匯入 ${meds.length} 種藥，會依時段提醒長輩`);
          }}
        />
      )}
      <header className="text-white px-5 pt-5 pb-4" style={{ backgroundColor: serverMode && pf ? profileColor(ACCESS_KEY) : '#0f172a' }}>
        <div className="max-w-3xl mx-auto flex justify-between items-center gap-2">
          <div className="min-w-0">
            <div className="text-sm text-white/70 font-bold">{IS_SELF ? '自己吃藥、自己管' : '幫忙管'}</div>
            <div className="text-2xl font-black">{whoText}</div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm mt-1 text-white/80">
              {!IS_SELF && <span className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-full ${online ? 'bg-green-400' : 'bg-slate-500'}`} />長輩端{online ? '在線' : '離線'}</span>}
              <span className="px-2 py-0.5 rounded-md bg-white/10 text-xs">{serverMode ? '雲端同步・加密' : '單機展示'}</span>
              {online && elderBeat.hw !== 'off' && <span className="flex items-center gap-1.5"><BoltIcon className="w-4 h-4" />藥盒{HW_LABEL[elderBeat.hw]}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={onExit} className="bg-white/15 px-3 py-2 rounded-xl font-bold text-sm flex items-center gap-1.5"><UserIcon className="w-5 h-5" />{IS_SELF ? '回今天吃藥' : `${pf?.label || data.settings.elderName || '長輩'}的大字畫面`}</button>
            <button onClick={() => setTab('settings')} className="bg-white/15 p-2 rounded-xl" aria-label="設定"><SettingsIcon className="w-6 h-6" /></button>
          </div>
        </div>
        {serverMode && others.length > 0 && (
          <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-1.5 mt-3" aria-label="切換家人">
            <span className="text-xs font-bold text-white/70">切換：</span>
            <span className="px-3 py-1 rounded-full bg-white text-sm font-black" style={{ color: profileColor(ACCESS_KEY) }}>{pf?.label || data.settings.elderName}</span>
            {others.map((x) => <button key={x.key} onClick={() => switchProfile(x, { manage: true })} className="px-3 py-1 rounded-full bg-white/20 text-white text-sm font-bold">{x.label || '家人'}</button>)}
          </div>
        )}
      </header>

      <main className="max-w-3xl mx-auto px-4 mt-4 space-y-4">
        {SUB[tab] && (
          <div className="flex items-center gap-3">
            <button onClick={() => setTab('home')} className="px-4 py-2 rounded-xl bg-white border border-gray-200 font-black text-gray-700">‹ 回今天</button>
            <h2 className="text-xl font-black text-gray-800">{SUB[tab]}</h2>
          </div>
        )}
        {tab === 'people' && (
          <>
            {serverMode && getProfiles().length > 0 && <div className={card}><PeopleCards title="全家今天" /></div>}
            <FamilyHub serverMode={serverMode} toast={showToast} />
            {serverMode && <LineBackup />}
            {!serverMode && <div className={`${card} text-gray-600`}>單機展示沒有家人功能。用開通碼開通後，才能邀請家人、幫長輩的手機安裝。</div>}
          </>
        )}
        {tab === 'home' && (
          <>
            {serverMode && push.status !== 'on' && <PushCard push={push} role="family" />}
            <RefillPanel items={refillItems} onRefillMed={(id) => setRefilling(data.meds.find((m) => m.id === id))} onPillboxDone={pillboxDone} onStart={() => setRefillOpen(true)} compact />
            <div className="grid grid-cols-2 gap-3">
              {SLOTS.map((s) => {
                const st = slotStatus(data, s.key);
                const doses = dosesForSlot(data, s.key);
                const n = doses.reduce((t, x) => t + x.meds.length, 0);
                const one = doses.length === 1 ? doses[0] : null;
                const rec = one ? doseRec(data.logs, today, one) : null;
                return (
                  <button key={s.key} type="button" onClick={() => setSlotView(s.key)} aria-label={`看${s.label}要吃的藥`} className={`text-left rounded-2xl p-4 border-2 ${s.card} active:scale-[0.98] transition-transform`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className={`font-black ${s.text}`}>{s.label}</div>
                      <div className={`text-xs font-bold ${s.text} opacity-80`}>{n ? `${n} 種藥 ›` : '看藥 ›'}</div>
                    </div>
                    {doses.length > 1 ? (
                      <div className="mt-1 space-y-1">
                        {doses.map((x) => {
                          const r = doseRec(data.logs, today, x);
                          return (
                            <div key={x.key} className="flex items-center gap-1.5 flex-wrap">
                              <PhaseChip phase={x.phase} />
                              <span className="text-xs text-gray-500 font-bold">{x.time}</span>
                              <StatusBadge status={doseBadge(data, x)} />
                              {r?.status === 'taken' && <span className="text-xs text-gray-500">{fmtTime(r.at)}{takenNote(r)}</span>}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <>
                        <div className="text-sm text-gray-500 font-bold flex items-center gap-1.5">{one ? one.time : data.settings.slots[s.key]}{one?.phase && <PhaseChip phase={one.phase} />}</div>
                        <div className="mt-2"><StatusBadge status={st} /></div>
                        {rec?.status === 'taken' && <div className="text-xs text-gray-500 mt-1">{fmtTime(rec.at)}</div>}
                      </>
                    )}
                  </button>
                );
              })}
            </div>

            <div className={card}>
              <h2 className="text-lg font-black text-gray-800 flex items-center gap-2"><BellIcon className="w-6 h-6 text-blue-600" />手動提醒長輩</h2>
              <p className="text-sm text-gray-500 mb-3">送出後長輩端會全螢幕顯示、響鈴並朗讀，接上藥盒時蜂鳴器也會響。</p>
              <div className="flex flex-wrap gap-2 mb-3">
                {CALL_PRESETS.map((p) => (
                  <button key={p} onClick={() => setCallText(p)} className={`px-3 py-1.5 rounded-full text-sm font-bold ${callText === p ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{p}</button>
                ))}
              </div>
              <textarea value={callText} onChange={(e) => setCallText(e.target.value)} rows={2} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 focus:border-blue-500 outline-none" />
              <div className="flex flex-wrap gap-2 items-center mt-3">
                <span className="text-sm font-bold text-gray-600">附上哪一餐的藥：</span>
                {[['', '不附'], ...SLOTS.map((s) => [s.key, s.label])].map(([k, l]) => (
                  <button key={k || 'none'} onClick={() => setCallSlot(k)} className={`px-3 py-1.5 rounded-lg text-sm font-bold ${callSlot === k ? 'bg-slate-800 text-white' : 'bg-gray-100 text-gray-600'}`}>{l}</button>
                ))}
              </div>
              <button onClick={sendCall} className="mt-4 w-full bg-blue-600 text-white font-black text-lg py-3.5 rounded-2xl flex items-center justify-center gap-2 active:scale-[0.98]"><SendIcon className="w-6 h-6 rotate-90" />送出提醒</button>
              {lastCall && (
                <div className="mt-3 text-sm text-gray-500">
                  上一則：「{lastCall.message}」{fmtDateTime(lastCall.at)}
                  {lastCall.ack ? <span className="text-green-600 font-bold">長輩已於 {fmtTime(lastCall.ackAt)} 確認</span> : <span className="text-orange-500 font-bold">尚未確認</span>}
                </div>
              )}
            </div>

            <div className={card}>
              <h2 className="text-lg font-black text-gray-800 mb-3">最新通知</h2>
              {(data.events || []).length === 0 && <div className="text-gray-400 text-sm">目前沒有通知</div>}
              <ul className="space-y-2">
                {(data.events || []).slice(0, 8).map((e) => (
                  <li key={e.id} className="flex items-center gap-3 text-sm">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${EVENT_STYLE[e.type] || 'bg-gray-400'}`} />
                    <span className="text-gray-400 w-24 shrink-0">{fmtDateTime(e.at)}</span>
                    <span className={`font-bold ${e.type === 'missed' ? 'text-red-600' : 'text-gray-700'}`}>{EVENT_TEXT[e.type]?.(e) || e.type}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => { setTab('records'); window.scrollTo(0, 0); }} className="bg-white rounded-2xl border border-gray-200 p-4 font-black text-gray-800 flex items-center justify-center gap-2"><ChartIcon className="w-5 h-5" />最近 7 天紀錄</button>
              <button onClick={() => { setAskPreset(null); setSearchView('find'); setTab('search'); window.scrollTo(0, 0); }} className="bg-white rounded-2xl border border-gray-200 p-4 font-black text-gray-800 flex items-center justify-center gap-2"><SearchIcon className="w-5 h-5" />查藥品資料</button>
            </div>
          </>
        )}

        {tab === 'records' && (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div className={card}><div className="text-sm text-gray-500 font-bold">{days.length < 7 ? `${days.length} 天服藥率` : '7 天服藥率'}</div><div className={`text-3xl font-black ${stats.rate >= 80 ? 'text-green-600' : 'text-orange-500'}`}>{stats.rate}%</div></div>
              <div className={card}><div className="text-sm text-gray-500 font-bold">已服用</div><div className="text-3xl font-black text-gray-800">{stats.taken}</div></div>
              <div className={card}><div className="text-sm text-gray-500 font-bold">漏服／未紀錄</div><div className="text-3xl font-black text-red-500">{stats.total - stats.taken}</div></div>
            </div>
            <div className={card}>
              <div className="flex justify-between items-center mb-3">
                <h2 className="text-lg font-black text-gray-800">{days.length < 7 ? `最近 ${days.length} 天用藥紀錄` : '最近 7 天用藥紀錄'}</h2>
                <div className="flex gap-2">
                  <button onClick={exportCSV} className="text-sm font-bold text-blue-600 bg-blue-50 px-3 py-1.5 rounded-lg">匯出 CSV</button>
                  <button onClick={clearRecords} className="text-sm font-bold text-red-600 bg-red-50 px-3 py-1.5 rounded-lg">清除紀錄</button>
                </div>
              </div>
              {data.demo && <p className="text-xs text-amber-600 mb-2">目前顯示的是範例紀錄，可到「設定」清除。</p>}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-gray-500"><th className="text-left py-2 font-bold">日期</th>{SLOTS.map((s) => <th key={s.key} className="py-2 font-bold">{s.label}</th>)}</tr></thead>
                  <tbody>
                    {days.map((d) => {
                      const k = dateKey(d);
                      return [
                        <tr key={k} className="border-t border-gray-100">
                          <td className="py-2.5 font-bold text-gray-700 whitespace-nowrap">{d.getMonth() + 1}/{d.getDate()}（{WEEKDAY[d.getDay()]}）</td>
                          {SLOTS.map((s) => {
                            const doses = dosesForSlot(data, s.key, k);
                            const st = slotStatus(data, s.key, k);
                            if (doses.length > 1) {
                              // 分杯的時段：每一杯一行，例如「前 ✓ 08:05」
                              return (
                                <td key={s.key} className="py-2.5 text-center">
                                  <div className="inline-flex flex-col items-start gap-0.5">
                                    {doses.map((x) => {
                                      const dst = doseStatus(data, x, k);
                                      const r = doseRec(data.logs, k, x);
                                      const mark = { taken: ['✓', 'text-green-700'], missed: ['✗', 'text-red-600'], due: ['!', 'text-orange-600'], upcoming: ['·', 'text-gray-400'] }[dst] || ['–', 'text-gray-300'];
                                      return (
                                        <div key={x.key} className="flex items-center gap-1 text-xs whitespace-nowrap">
                                          <span className={`rounded px-1 font-black ${phaseOf(x.phase).solid}`}>{phaseOf(x.phase).short}</span>
                                          <span className={`font-black ${mark[1]}`}>{mark[0]}</span>
                                          {r?.status === 'taken' && <span className="text-gray-400">{fmtTime(r.at)}</span>}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </td>
                              );
                            }
                            const r = doses[0] ? doseRec(data.logs, k, doses[0]) : null;
                            return (
                              <td key={s.key} className="py-2.5 text-center">
                                <StatusBadge status={st} />
                                {r?.status === 'taken' && <div className="text-xs text-gray-400 mt-0.5">{fmtTime(r.at)}{r.source === 'arduino' ? '・按鈕' : r.source === 'pillbox' ? '・藥盒' : ''}</div>}
                              </td>
                            );
                          })}
                        </tr>,
                        ...(data.medChanges || []).filter((c) => c.day === k).reverse().map((c) => (
                          <tr key={`${k}-${c.at}`}><td colSpan={SLOTS.length + 1} className="pb-2 text-xs text-purple-900"><span className="bg-purple-50 rounded-lg px-2 py-1 inline-block leading-snug">改藥 {fmtTime(c.at)}：{c.text}</span></td></tr>
                        )),
                      ];
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className={card}>
              <h2 className="text-lg font-black text-gray-800 mb-3">完整事件紀錄</h2>
              <ul className="space-y-2 max-h-80 overflow-y-auto">
                {(data.events || []).map((e) => (
                  <li key={e.id} className="flex items-center gap-3 text-sm">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${EVENT_STYLE[e.type] || 'bg-gray-400'}`} />
                    <span className="text-gray-400 w-24 shrink-0">{fmtDateTime(e.at)}</span>
                    <span className="text-gray-700">{EVENT_TEXT[e.type]?.(e) || e.type}</span>
                  </li>
                ))}
                {(data.events || []).length === 0 && <li className="text-gray-400 text-sm">尚無事件</li>}
              </ul>
            </div>
          </>
        )}

        {tab === 'meds' && (
          <div className="grid grid-cols-3 gap-1 bg-white rounded-2xl p-1 border border-gray-200">
            {[['table', '用藥表'], ['list', '藥品設定'], ['refill', '補藥']].map(([k, l]) => (
              <button key={k} onClick={() => setMedsView(k)} className={`py-2.5 rounded-xl font-black ${medsView === k ? 'bg-slate-900 text-white' : 'text-gray-600'}`}>{l}</button>
            ))}
          </div>
        )}
        {tab === 'meds' && medsView === 'refill' && <RefillHome data={data} onStart={() => setRefillOpen(true)} onPrint={() => setRefillSheet(true)} />}
        {tab === 'meds' && medsView === 'table' && (
          <>
            <MedTable data={data} />
            <button onClick={() => { try { window.print(); } catch (e) {} }} className="w-full bg-white border-2 border-gray-200 text-gray-700 font-black py-3 rounded-2xl">列印用藥表</button>
          </>
        )}
        {tab === 'meds' && medsView === 'list' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => setRxOpen(true)} className="bg-blue-600 text-white font-black text-lg py-3.5 rounded-2xl flex items-center justify-center gap-2"><CameraIcon />拍處方箋匯入</button>
              <button onClick={() => setEditing(emptyMed())} className="bg-blue-50 text-blue-700 font-black text-lg py-3.5 rounded-2xl flex items-center justify-center gap-2"><PlusIcon />手動新增</button>
            </div>
            <button onClick={() => setAssistOpen(true)} className="w-full bg-white border-2 border-slate-300 text-slate-800 font-black py-3 rounded-2xl">請專業人員協助設定（出示 QR 碼）</button>
            {data.medsBackup && (
              <div className={`${card} flex items-center justify-between gap-3`}>
                <div className="text-sm text-gray-700">{mdText(dateKey(new Date(data.medsBackup.at)))} 套用專業人員設定前的藥品（{(data.medsBackup.meds || []).length} 種）還留著</div>
                <button onClick={() => { update((d) => ({ ...d, meds: d.medsBackup.meds || [], medsBackup: null, events: addEvent(d.events, { type: 'assist_applied', message: '已復原成套用前的藥品設定' }) })); showToast('已復原'); }} className="shrink-0 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 font-black text-sm">復原</button>
              </div>
            )}
            <RefillPanel items={refillItems} onRefillMed={(id) => setRefilling(data.meds.find((m) => m.id === id))} onPillboxDone={pillboxDone} onStart={() => setRefillOpen(true)} />
            {pb.enabled && (
              <div className={`${card} flex items-center justify-between gap-3`}>
                <div className="text-sm">
                  <div className="font-black text-gray-800 text-base">實體藥盒</div>
                  <div className="text-gray-600">{pb.lastRefill ? `上次補充 ${mdText(pb.lastRefill)}，可裝 ${pb.days} 天，${mdText(shiftDay(pb.lastRefill, Number(pb.days || 7)))} 前要再補` : '還沒記錄補充日期'}</div>
                </div>
                <button onClick={pillboxDone} className="shrink-0 px-3 py-2 rounded-xl bg-blue-50 text-blue-700 font-bold text-sm">我補好藥盒了</button>
              </div>
            )}
            {data.meds.map((m) => (
              <div key={m.id} className={`bg-white rounded-[1.5rem] p-3.5 shadow-sm border border-gray-100 ${medActive(m) ? '' : 'opacity-60'}`}>
                <div className="flex gap-3">
                  <MedThumb med={m} size="w-28 h-28" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-1.5">
                      <div className="flex-1 min-w-0 text-lg font-black text-gray-900 leading-snug">{m.name} <span className="text-gray-500 font-bold text-base whitespace-nowrap">{m.dose}</span></div>
                      <button onClick={() => setEditing(m)} className="p-1.5 rounded-lg bg-gray-100 text-gray-600 shrink-0" aria-label="編輯"><EditIcon className="w-5 h-5" /></button>
                      <button onClick={() => delMed(m.id)} className="p-1.5 rounded-lg bg-red-50 text-red-600 shrink-0" aria-label="刪除"><TrashIcon className="w-5 h-5" /></button>
                    </div>
                    <UseLine med={m} className="text-sm font-bold text-teal-800 leading-snug mt-1" />
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      {m.slots.map((s) => <span key={s} className={`text-xs font-bold text-white px-2 py-0.5 rounded ${slotOf(s).solid}`}>{slotOf(s).label}</span>)}
                      {(m.startDate || m.endDate) && (
                        <span className={`text-xs font-bold ${medActive(m) ? 'text-blue-600' : 'text-gray-500'}`}>
                          {m.endDate && dateKey() > m.endDate ? '已吃完，停止提醒' : m.startDate && dateKey() < m.startDate ? `${m.startDate.slice(5).replace('-', '/')} 開始` : m.endDate ? `吃到 ${m.endDate.slice(5).replace('-', '/')}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="-mt-1"><MedTags med={m} /></div>{lookShort(m.look) && <div className="text-sm font-bold text-gray-700 leading-snug">外觀：{lookShort(m.look)}</div>}<MedInfo med={m} noUse />
                  </div>
                </div>
                {m.notes && <div className="text-sm text-gray-600 mt-1.5 leading-snug">{m.notes}</div>}
                <div className="flex flex-wrap items-center gap-2 mt-2 text-sm">
                  {hasStock(m)
                    ? <span className={`font-bold ${refillItems.some((r) => r.medId === m.id && r.type === 'stock') ? 'text-red-600' : 'text-gray-700'}`}>剩 {qtyText(m, m.stock)}{medPerDay(m) ? `（約 ${stockDaysLeft(m)} 天份）` : ''}</span>
                    : <span className="text-gray-400">未記錄數量</span>}
                  {m.nextPickup && <span className="text-gray-600">下次領藥 {mdText(m.nextPickup)}</span>}
                  <span className="flex-1" />
                  <button onClick={() => setRefilling(m)} className="px-2.5 py-1 rounded-lg bg-yellow-100 text-yellow-900 font-bold">補藥</button>
                  <button onClick={() => askMed(m)} className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold flex items-center gap-1"><SearchIcon className="w-4 h-4" />查詢</button>
                </div>
              </div>
            ))}
            {data.meds.length > 0 && <PillboxGuide data={data} card={card} onRefill={() => setMedsView('refill')} />}
            {SLOTS.map((s) => {
              const c = findConflicts(medsForSlot(data.meds, s.key));
              return c.length ? <div key={s.key} className="bg-yellow-100 text-yellow-900 rounded-2xl p-4 text-sm font-bold flex gap-2"><WarningIcon className="w-5 h-5 shrink-0" />{s.label}：{c.join('；')}</div> : null;
            })}
          </>
        )}

        {tab === 'search' && (
          <div className="grid grid-cols-2 gap-1 bg-white rounded-2xl p-1 border border-gray-200">
            {[['find', '找我的藥'], ['fda', '查仿單、問用藥問題']].map(([k, l]) => (
              <button key={k} onClick={() => setSearchView(k)} className={`py-2.5 rounded-xl font-black ${searchView === k ? 'bg-slate-900 text-white' : 'text-gray-600'}`}>{l}</button>
            ))}
          </div>
        )}
        {tab === 'search' && searchView === 'find' && <FindMyMeds data={data} onOpen={setFamDetail} />}
        {tab === 'search' && searchView === 'fda' && <FDAQuerySystem preset={askPreset} />}
        {famDetail && <MedDetail med={famDetail} data={data} onClose={() => setFamDetail(null)} onAsk={() => askMed(famDetail)} />}

        {tab === 'settings' && (
          <>
            <div className={`${card} space-y-3`}>
              <h2 className="text-lg font-black text-gray-800 flex items-center gap-2"><UserIcon className="w-5 h-5" />畫面</h2>
              <div className="grid grid-cols-2 gap-2">
                {[['simple', '簡單畫面', '今天、藥品、查詢、設定'], ['full', '完整畫面', '多了 7 天紀錄、匯出等']].map(([k, l, d]) => (
                  <button key={k} onClick={() => setView(k)} className={`rounded-xl p-3 text-left border-2 ${view === k ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white'}`}>
                    <div className="font-black text-gray-900">{l}{view === k ? '（使用中）' : ''}</div>
                    <div className="text-xs text-gray-600 mt-0.5">{d}</div>
                  </button>
                ))}
              </div>
              <p className="text-xs text-gray-500">只改看到的畫面，能做的事都一樣：都能補藥、調整藥品設定。</p>
            </div>
            <div className={`${card} space-y-3`}>
              <h2 className="text-lg font-black text-gray-800 flex items-center gap-2"><BellIcon className="w-5 h-5" />長輩手機的提醒鈴聲</h2>
              <div className="grid grid-cols-2 gap-2">
                {[[1, '只響一次', '響一下、念一次'], [30, '每秒響一次，連續 30 秒', '比較不會錯過（建議）']].map(([k, l, d]) => {
                  const on = (Number(data.settings.ringSec) === 1 ? 1 : 30) === k;
                  return (
                    <button key={k} onClick={() => setSetting('ringSec', k)} className={`rounded-xl p-3 text-left border-2 ${on ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white'}`}>
                      <div className="font-black text-gray-900">{l}{on ? '（使用中）' : ''}</div>
                      <div className="text-xs text-gray-600 mt-0.5">{d}</div>
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center justify-between gap-3 text-sm text-gray-700"><span className="font-bold">還沒吃，每隔幾分鐘再提醒一輪</span><NumField min={2} value={data.settings.repeatMin} onCommit={(n) => setSetting('repeatMin', n)} className="w-20 border-2 border-gray-200 rounded-xl px-2 py-2 text-center" /></label>
              <p className="text-xs text-gray-500">每一輪都照這裡的設定響；按「我吃了」或「等一下」就會停。長輩手機收到的推播通知也一樣。</p>
            </div>
            <div className={`${card} space-y-3`}>
              <h2 className="text-lg font-black text-gray-800 flex items-center gap-2"><UserIcon className="w-5 h-5" />專業人員協助</h2>
              <button onClick={() => setAssistOpen(true)} className="w-full bg-slate-900 text-white font-black py-3 rounded-2xl">請專業人員協助設定（出示 QR 碼）</button>
              <button onClick={() => { try { window.open(`${window.location.pathname}#pro`, '_blank'); } catch (e) {} }} className="w-full bg-gray-100 text-gray-700 font-bold py-2.5 rounded-2xl text-sm">我也是專業人員：打開專業協助設定版</button>
              <p className="text-xs text-gray-500">專業人員只透過一次性的 QR 碼幫忙設定，不會加入照顧、也看不到之後的紀錄。</p>
            </div>
            <div className={`${card} space-y-3`}>
              <h2 className="text-lg font-black text-gray-800 flex items-center gap-2"><PillIcon className="w-5 h-5" />補藥提醒</h2>
              <label className="block"><span className="font-bold text-gray-700 text-sm">藥剩下幾天份就提醒</span>
                <NumField min={1} value={data.settings.refillAlertDays ?? 3} onCommit={(n) => setSetting('refillAlertDays', n)} className="w-full border-2 border-gray-200 rounded-xl px-2 py-2 mt-1" aria-label="剩幾天份提醒" />
              </label>
              <p className="text-xs text-gray-500">在「藥品」頁每種藥按「補藥」輸入剩幾顆，長輩每吃一次會自動扣掉；慢箋可以填下次領藥日。</p>
              <div className="flex items-center justify-between">
                <span className="font-bold text-gray-700">提醒補實體藥盒</span>
                <ToggleSwitch checked={!!pb.enabled} onChange={() => setSetting('pillbox', { ...pb, enabled: !pb.enabled })} />
              </div>
              {pb.enabled && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block"><span className="font-bold text-gray-700 text-sm">藥盒可裝幾天</span>
                    <NumField min={1} value={pb.days ?? 7} onCommit={(n) => setSetting('pillbox', { ...pb, days: n })} className="w-full border-2 border-gray-200 rounded-xl px-2 py-2 mt-1" aria-label="藥盒可裝幾天" />
                  </label>
                  <label className="block"><span className="font-bold text-gray-700 text-sm">提前幾天提醒</span>
                    <NumField min={0} value={pb.alertBefore ?? 1} onCommit={(n) => setSetting('pillbox', { ...pb, alertBefore: n })} className="w-full border-2 border-gray-200 rounded-xl px-2 py-2 mt-1" aria-label="提前幾天提醒" />
                  </label>
                </div>
              )}
              <p className="text-xs text-gray-500">需要補藥時：家屬收到 App 通知，長輩的 Arduino 藥盒補藥燈（D11）會閃。補好藥盒後，按「我補好藥盒了」或長按藥盒按鈕 2 秒。</p>
            </div>

            <div className={`${card} space-y-4`}>
              <h2 className="text-lg font-black text-gray-800">用餐與提醒時間</h2>
              <p className="text-sm text-gray-500 -mt-2">填長輩平常<b>吃飯的時間</b>。飯前的藥會提早提醒、飯後的藥會晚一點提醒，隨餐的藥在吃飯時間提醒。</p>
              <div className="grid grid-cols-2 gap-3">
                {SLOTS.map((s) => (
                  <label key={s.key} className="block"><span className={`font-bold ${s.text}`}>{MEAL_NAME[s.key] ? `${s.label}（${MEAL_NAME[s.key]}）` : `${s.label}（提醒時間）`}</span>
                    <TimeField value={data.settings.slots[s.key]} onCommit={(t) => setSlotTime(s.key, t)} className="w-full border-2 border-gray-200 rounded-xl px-2 py-2 mt-1" />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><span className="font-bold ph-pre-text text-sm">飯前：提早幾分鐘</span><NumField min={0} max={180} value={data.settings.preMin ?? 30} onCommit={(n) => setSetting('preMin', n)} className="w-full border-2 border-gray-200 rounded-xl px-2 py-2 mt-1" /></label>
                <label className="block"><span className="font-bold ph-post-text text-sm">飯後：吃飯後幾分鐘</span><NumField min={0} max={180} value={data.settings.postMin ?? 30} onCommit={(n) => setSetting('postMin', n)} className="w-full border-2 border-gray-200 rounded-xl px-2 py-2 mt-1" /></label>
              </div>
              {allDoses(data).length > 0 && (
                <div className="rounded-xl bg-slate-50 p-3 text-sm">
                  <div className="font-bold text-slate-700 mb-1">依目前藥單，今天會在這些時間提醒：</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {[...allDoses(data)].sort((a, b) => toMin(a.time) - toMin(b.time)).map((x) => (
                      <span key={x.key} className="inline-flex items-center gap-1 text-slate-700"><b>{x.time}</b>{slotOf(x.slot).label}{x.phase && <PhaseChip phase={x.phase} />}</span>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <label className="block"><span className="font-bold text-gray-700 text-sm">未服用每隔（分）再提醒</span><NumField min={2} value={data.settings.repeatMin} onCommit={(n) => setSetting('repeatMin', n)} className="w-full border-2 border-gray-200 rounded-xl px-2 py-2 mt-1" /></label>
                <label className="block"><span className="font-bold text-gray-700 text-sm">超過（分）判定漏服</span><NumField min={2} value={data.settings.graceMin} onCommit={(n) => setSetting('graceMin', n)} className="w-full border-2 border-gray-200 rounded-xl px-2 py-2 mt-1" /></label>
                <label className="block"><span className="font-bold text-gray-700 text-sm">「等一下」延後（分）</span><NumField min={1} value={data.settings.snoozeMin} onCommit={(n) => setSetting('snoozeMin', n)} className="w-full border-2 border-gray-200 rounded-xl px-2 py-2 mt-1" /></label>
              </div>
              <p className="text-xs text-gray-500">時間到時，長輩手機的通知每 1 秒響一次、持續 60 秒；沒吃就每隔「再提醒」分鐘再響一輪（從吃藥時間起算，最少 2 分鐘）。家屬在第 2 輪開始時收到一次「還沒吃」，超過「判定漏服」分鐘數收到漏服通知。</p>
            </div>

            <div className={`${card} space-y-3`}>
              <h2 className="text-lg font-black text-gray-800 flex items-center gap-2"><BellIcon className="w-5 h-5" />手機通知</h2>
              {!serverMode ? (
                <p className="text-sm text-gray-600">目前是「單機展示模式」，只有 App 開著才會提醒。要讓長輩沒開 App 也收到通知欄提醒，請用 server 資料夾啟動伺服器，再用它印出的連結開啟（見 README）。</p>
              ) : (
                <>
                  <PushCard push={push} role="family" />
                  {info && (
                    <div className="text-sm text-gray-600 space-y-1">
                      <div>已開啟通知的手機：長輩 <b>{info.push.elder}</b> 支、家屬 <b>{info.push.family}</b> 支</div>
                      <button
                        onClick={async () => {
                          const r = await api('/api/push/test', { method: 'POST', body: JSON.stringify({ role: 'elder' }) }).then((x) => x.json()).catch(() => ({ sent: 0 }));
                          showToast(r.sent ? `已傳到 ${r.sent} 支長輩手機` : '長輩手機還沒開啟通知');
                        }}
                        className="mt-2 px-4 py-2 rounded-xl bg-blue-50 text-blue-700 font-bold"
                      >傳測試通知到長輩手機</button>
                      <div className="text-xs text-gray-500">有通知但沒聲音 → 檢查長輩手機的「通知」音量，並設成「響鈴」模式（不是震動或靜音）。</div>
                      {info.line.enabled && (
                        <div className="bg-green-50 rounded-xl p-3 mt-2 space-y-1">
                          <div className="font-bold text-green-800">LINE 官方帳號已連線</div>
                          <div>已綁定：長輩 <b>{info.line.elder}</b> 人、家屬 <b>{info.line.family}</b> 人</div>
                          <div>綁定方式：加官方帳號好友後傳送</div>
                          <div className="font-mono bg-white rounded-lg px-3 py-2">綁定長輩 {info.bindCode}<br />綁定家屬 {info.bindCode}</div>
                          <div className="text-xs text-gray-500">LINE 只發「漏服通知」給家屬；每日提醒走手機通知。長輩在 LINE 回覆「我吃了」會直接記錄；回覆「今天」可查今天狀況。</div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <PillboxWifiCard data={data} update={update} serverMode={serverMode} showToast={showToast} card={card} />
            <BoxDemoCard data={data} serverMode={serverMode} card={card} showToast={showToast} />

            <div className={`${card} space-y-3`}>
              <h2 className="text-lg font-black text-gray-800">基本資料</h2>
              <label className="block"><span className="font-bold text-gray-700 text-sm">長輩稱呼</span><input value={data.settings.elderName} onChange={(e) => setSetting('elderName', e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 mt-1" /></label>
              <label className="block"><span className="font-bold text-gray-700 text-sm">家屬密碼（4–6 位數字）</span><input inputMode="numeric" value={data.settings.pin} onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); if (v.length >= 4) setSetting('pin', v); }} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 mt-1 font-mono" /></label>
            </div>

            {serverMode && (
              <div className={`${card} space-y-2`}>
                <h2 className="text-lg font-black text-gray-800">隱私與免責</h2>
                <p className="text-sm text-gray-600">本 App 是生活提醒工具，不是醫療器材，也不提供醫療建議；用藥請遵照醫師、藥師指示。提醒可能因網路或手機設定延遲，請保留其他提醒方式。藥名等用藥內容在手機上加密，服務提供者看不到。</p>
                <a href="/privacy" target="_blank" rel="noopener" className="inline-block text-sm font-bold text-blue-600 bg-blue-50 px-3 py-1.5 rounded-lg">查看完整隱私說明與免責聲明</a>
              </div>
            )}

            <div className={`${card} space-y-2`}>
              <h2 className="text-lg font-black text-gray-800">展示／測試</h2>
              <p className="text-sm text-gray-500">想馬上看到提醒：把某個時段時間改成現在時間。提醒會出現在<b>長輩的手機</b>（雲端版約 1 分鐘內；長輩手機要先開啟通知），家屬手機只會收到「還沒吃」和「漏服」通知。</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={demoNoonNow} className="px-4 py-2 rounded-xl bg-blue-50 text-blue-700 font-bold text-sm">把「中午」設為現在</button>
                <button onClick={() => { resetToday(); showToast('已清空今天的紀錄，今天還沒到的時段會重新提醒'); }} className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 font-bold text-sm">重設今日紀錄</button>
                <button onClick={clearDemo} className="px-4 py-2 rounded-xl bg-red-50 text-red-600 font-bold text-sm">清除所有服藥紀錄</button>
              </div>
            </div>
          </>
        )}
      </main>

      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-gray-200 px-2 py-2">
        <div className="max-w-3xl mx-auto grid grid-cols-3 gap-1">
          {TABS.map(([k, l, Icon]) => (
            <button key={k} onClick={() => setTab(k)} className={`py-2 rounded-xl flex flex-col items-center text-sm font-bold ${tab === k ? 'text-blue-600 bg-blue-50' : 'text-gray-500'}`}>
              <Icon className="w-6 h-6" />{l}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
};

// =========================================================================
//                                 入口
// =========================================================================
// 掃碼加入：這支手機輸入 6 位數字（或掃 QR 碼），等對方按同意，就拿到鑰匙
const JoinPanel = ({ initial = '', onCancel, light = false, scanFirst = false }) => {
  const [c, setC] = useState(initial);
  const [name, setName] = useState(() => rawLs.get('medcare-myname') || '');
  const [st, setSt] = useState({ step: 'enter' });   // enter | waiting | error
  const [scan, setScan] = useState(false);
  const [skipIos, setSkipIos] = useState(false);
  const [showCode, setShowCode] = useState(!scanFirst || !!initial);
  const run = useRef(0);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
  const stopScan = () => { try { (streamRef.current?.getTracks() || []).forEach((t) => t.stop()); } catch (e) {} streamRef.current = null; setScan(false); };
  useEffect(() => () => { run.current += 1; try { (streamRef.current?.getTracks() || []).forEach((t) => t.stop()); } catch (e) {} }, []);

  const start = async (code = c) => {
    const id = ++run.current;
    const who = name.trim();
    if (!who) { setSt({ step: 'enter', error: '請先填你的稱呼，對方才知道是誰要加入' }); return; }
    setSt({ step: 'waiting', busy: true });
    try {
      const ec = await ecNew();
      const r = await pubApi('/api/join/hello', { c: String(code).trim(), name: who, device: deviceName(), pub: ec.pub });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setSt({ step: 'enter', error: j.error || '連不上，請再試一次' }); return; }
      rawLs.set('medcare-myname', who);
      const sas = await joinSas(j.pub, ec.pub);
      setSt({ step: 'waiting', sas, label: j.label, kind: j.kind });
      while (run.current === id) {
        await new Promise((ok) => setTimeout(ok, 2000));
        if (run.current !== id) return;
        const w = await pubApi(`/api/join/wait?sid=${encodeURIComponent(j.sid)}&jt=${encodeURIComponent(j.jt)}`).then((x) => x.json()).catch(() => null);
        if (!w) continue;
        if (w.error) { setSt({ step: 'error', error: '等太久，代碼失效了。請對方重新產生一次。' }); return; }
        if (w.state === 'rejected') { setSt({ step: 'error', error: '對方按了「拒絕」。如果是按錯了，請對方重新產生一次。' }); return; }
        if (w.state === 'approved') {
          const key = await ecShared(ec.priv, j.pub);
          const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(w.iv) }, key, b64ToBuf(w.ct));
          const got = JSON.parse(td.decode(pt));
          if (!got.key || !got.secret) throw new Error('bad payload');
          setSecret(got.key, got.secret);
          const pf = { key: got.key, role: got.role === 'elder' ? 'elder' : 'family', label: got.label || j.label || '', noPin: got.role !== 'elder' };
          saveProfile(pf);
          setSt({ step: 'waiting', done: true, label: pf.label });
          setTimeout(() => switchProfile(pf), 900);
          return;
        }
      }
    } catch (e) { setSt({ step: 'error', error: '加入沒有成功，請對方重新產生一次代碼再試。' }); }
  };
  useEffect(() => { if (initial && name.trim()) start(initial); }, []); // eslint-disable-line

  const openScan = async () => {
    try {
      const det = new window.BarcodeDetector({ formats: ['qr_code'] });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream; setScan(true);
      await new Promise((ok) => setTimeout(ok, 60));
      const v = videoRef.current; if (!v) { stopScan(); return; }
      v.srcObject = stream; await v.play().catch(() => {});
      const loop = async () => {
        if (!streamRef.current) return;
        try {
          if (v.readyState >= 2) {
            for (const q of await det.detect(v)) {
              let sid = '';
              try { sid = new URL(q.rawValue).searchParams.get('join') || ''; } catch (e) {}
              if (sid) { stopScan(); setC(sid); start(sid); return; }
            }
          }
        } catch (e) {}
        setTimeout(loop, 250);
      };
      loop();
    } catch (e) { stopScan(); setSt({ step: 'enter', error: '打不開相機，請改用輸入 6 位數字。' }); }
  };

  const box = light ? 'space-y-3' : 'bg-white text-gray-800 rounded-[1.5rem] p-5 max-w-md w-full space-y-3';
  // iPhone 還沒加到主畫面：先加，之後在圖示裡輸入數字（Safari 和主畫面圖示的資料是分開的）
  if (IS_IOS && !IS_STANDALONE && !skipIos && !light) {
    return (
      <div className={box}>
        <p className="text-lg font-black">iPhone 請先把它加到主畫面</p>
        <ol className="space-y-2 text-gray-700">
          <li>1. 按 Safari 下方的分享圖示 <b className="inline-block border-2 border-gray-800 rounded px-1.5 leading-tight">↑</b>，選<b>「加入主畫面」</b></li>
          <li>2. 回到主畫面，點<b>「用藥小幫手」</b>圖示</li>
          <li>3. 在裡面輸入對方畫面上的 <b>6 位數字</b></li>
        </ol>
        <p className="text-sm text-gray-500">先加到主畫面才收得到提醒，而且在這裡做的設定不會帶過去。</p>
        <button onClick={() => setSkipIos(true)} className="w-full text-sm text-gray-500 underline">不加到主畫面，直接在這裡繼續</button>
      </div>
    );
  }
  if (st.step === 'waiting') {
    return (
      <div className={box}>
        {st.done ? <p className="text-xl font-black text-green-700 text-center">連上{st.label ? `「${st.label}」` : ''}了，正在打開…</p> : st.busy ? <p className="font-bold text-center">連線中…</p> : (
          <>
            <p className="text-lg font-black text-center">請對方在他的手機按「同意」</p>
            {st.label && <p className="text-center text-gray-600">要連上的是「{st.label}」</p>}
            <div className="bg-blue-50 rounded-2xl p-4 text-center">
              <div className="text-sm font-bold text-blue-900">核對數字</div>
              <div className="text-5xl font-black tracking-widest text-blue-900 my-1" aria-label={`核對數字 ${st.sas}`}>{st.sas}</div>
              <div className="text-sm text-blue-900">對方的畫面上要是同一組數字</div>
            </div>
            <button onClick={() => { run.current += 1; setSt({ step: 'enter' }); }} className="w-full bg-gray-100 text-gray-800 font-bold py-3 rounded-2xl">取消</button>
          </>
        )}
      </div>
    );
  }
  return (
    <div className={box}>
      {st.error && <div className="bg-red-50 text-red-700 rounded-xl p-3 text-sm font-bold">{st.error}</div>}
      {scan ? (
        <div className="space-y-2">
          <div className="relative rounded-2xl overflow-hidden bg-black"><video ref={videoRef} playsInline muted autoPlay className="w-full block" style={{ maxHeight: '50vh', objectFit: 'cover' }} /></div>
          <button onClick={stopScan} className="w-full bg-gray-100 text-gray-800 font-bold py-3 rounded-2xl">關閉相機</button>
        </div>
      ) : (
        <>
          <label className="block"><span className="font-bold text-gray-700">你的稱呼</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 mt-1" placeholder="例如：女兒小美、媽媽" aria-label="你的稱呼" />
          </label>
          {scanFirst && canScan && <button onClick={() => { if (!name.trim()) { setSt({ step: 'enter', error: '請先填你的稱呼，對方才知道是誰要加入' }); return; } setSt({ step: 'enter' }); openScan(); }} className="w-full bg-blue-600 text-white font-black py-3 rounded-2xl text-lg">📷 用相機掃 QR 碼</button>}
          {scanFirst && !showCode && <button onClick={() => setShowCode(true)} className="w-full text-sm text-gray-500 underline">{canScan ? '掃不到？改輸入對方畫面上的 6 位數字' : '輸入對方畫面上的 6 位數字'}</button>}
          {!showCode ? null : /^\d{0,6}$/.test(c) ? (
            <label className="block"><span className="font-bold text-gray-700">對方畫面上的 6 位數字</span>
              <input value={c} onChange={(e) => setC(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 mt-1 text-center text-3xl font-black tracking-widest" placeholder="000000" aria-label="6 位數字" />
            </label>
          ) : <p className="text-sm text-gray-600">已經讀到 QR 碼，填好稱呼後按「加入」。</p>}
          {showCode && <button onClick={() => start()} disabled={!name.trim() || (/^\d*$/.test(c) && c.length !== 6)} className={`w-full ${scanFirst ? 'bg-gray-800' : 'bg-blue-600'} disabled:bg-gray-300 text-white font-black py-3 rounded-2xl text-lg`}>加入（對方按同意後連上）</button>}
          {!scanFirst && canScan && <button onClick={openScan} className="w-full bg-blue-50 text-blue-700 font-black py-3 rounded-2xl">📷 改用相機掃 QR 碼</button>}
          {onCancel && <button onClick={onCancel} className="w-full text-sm text-gray-500 underline">取消</button>}
        </>
      )}
    </div>
  );
};
const JoinScreen = ({ initial, onCancel }) => (
  <div className="min-h-screen bg-blue-600 text-white flex flex-col items-center justify-center p-6">
    <UserIcon className="w-14 h-14 mb-3" />
    <h1 className="text-3xl font-black mb-1 text-center">加入家人的用藥小幫手</h1>
    <p className="mb-4 text-center opacity-90">不用密碼，對方按同意就連上了</p>
    <JoinPanel initial={initial} onCancel={onCancel} />
  </div>
);

// 產生 QR 碼邀請另一支手機：給自己（換手機、加平板）／給家屬／幫長輩的手機安裝
const INVITE_TEXT = {
  self: ['給自己：換手機或再加一台', '用你的另一台裝置掃這個 QR 碼，資料就會帶過去。'],
  family: ['給家屬：一起看、一起管', '請家人用他的手機掃這個 QR 碼。已經裝好 App 的人，要在 App 的「家人」頁的「加入另一位家人」裡掃或輸入數字。'],
  elder: ['幫長輩的手機安裝', '用長輩的手機相機掃這個 QR 碼。裝好後，到時間那支手機會響鈴提醒。'],
};
const InviteDialog = ({ kind, label, onClose, toast }) => {
  const [secret, setSec] = useState(() => getSecret());
  const [pass, setPass] = useState('');
  const [remote, setRemote] = useState(false);
  const [s, setS] = useState({ step: 'init' });   // init | show | hello | done | error
  const [left, setLeft] = useState(0);
  const live = useRef(null);   // { sid, ec }
  const [title, hint] = INVITE_TEXT[kind];
  const close = () => { const x = live.current; live.current = null; if (x && s.step !== 'done') api(`/api/join/s/${x.sid}`, { method: 'DELETE' }).catch(() => {}); onClose(); };
  useEffect(() => () => { const x = live.current; live.current = null; if (x) api(`/api/join/s/${x.sid}`, { method: 'DELETE' }).catch(() => {}); }, []);

  // 舊的家庭：這支手機只記得解開後的鑰匙，要交給別的手機得再輸入一次家庭密碼
  const checkPass = async () => {
    try {
      const k = await deriveKey(pass, E2E.salt);
      if ((await openWith(k, E2E.check)) !== E2E_CHECK) throw new Error('bad');
      setSecret(ACCESS_KEY, pass); setSec(pass); setS({ step: 'init' });
    } catch (e) { setS({ step: 'init', error: '家庭密碼不正確，請再試一次' }); }
  };

  const open = async (isRemote) => {
    setS({ step: 'init', busy: true });
    try {
      const old = live.current; live.current = null;
      if (old) api(`/api/join/s/${old.sid}`, { method: 'DELETE' }).catch(() => {});
      const ec = await ecNew();
      const r = await api('/api/join/new', { method: 'POST', body: JSON.stringify({ kind, pub: ec.pub, role: 'family', remote: !!isRemote }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setS({ step: 'error', error: j.error || '產生不了代碼，請再試一次' }); return; }
      live.current = { sid: j.sid, ec };
      setS({ step: 'show', sid: j.sid, code: j.code, exp: j.expiresAt, remote: !!isRemote });
    } catch (e) { setS({ step: 'error', error: '連不上伺服器，請確認網路後再試' }); }
  };
  useEffect(() => { if (secret && s.step === 'init' && !s.busy && !live.current) open(remote); }, [secret]); // eslint-disable-line

  // 等對方掃碼、倒數
  useEffect(() => {
    if (s.step !== 'show') return undefined;
    const t = setInterval(async () => {
      setLeft(Math.max(0, Math.round((s.exp - Date.now()) / 1000)));
      if (Date.now() > s.exp) { setS({ step: 'error', error: '時間到了，這個代碼已經失效。' }); live.current = null; return; }
      const x = live.current; if (!x) return;
      const j = await api(`/api/join/s/${x.sid}`).then((r) => r.json()).catch(() => null);
      if (!j || live.current !== x) return;
      if (j.error) { setS({ step: 'error', error: '這個代碼已經失效。' }); live.current = null; return; }
      if (j.state === 'hello' && j.hello) setS({ step: 'hello', hello: j.hello, sas: await joinSas(x.ec.pub, j.hello.pub) });
    }, 2000);
    setLeft(Math.max(0, Math.round((s.exp - Date.now()) / 1000)));
    return () => clearInterval(t);
  }, [s.step, s.exp]);

  const answer = async (ok) => {
    const x = live.current; if (!x) return;
    try {
      let body = { ok: false };
      if (ok) {
        const key = await ecShared(x.ec.priv, s.hello.pub);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const role = kind === 'elder' ? 'elder' : 'family';
        const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify({ key: ACCESS_KEY, secret, role, label: label || '' })));
        body = { ok: true, iv: bufToB64(iv), ct: bufToB64(ct) };
      }
      const r = await api(`/api/join/s/${x.sid}`, { method: 'POST', body: JSON.stringify(body) });
      if (!r.ok) throw new Error('fail');
      live.current = null;
      setS(ok ? { step: 'done', name: s.hello.name } : { step: 'error', error: '已拒絕，對方沒有連上。' });
    } catch (e) { setS({ step: 'error', error: '沒有送出去，請重新產生一次。' }); }
  };

  const link = s.sid ? `${window.location.origin}/?join=${s.sid}` : '';
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast?.('已複製連結'); } catch (e) { window.prompt('請手動複製：', link); } };
  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/70 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-label={title}>
      <div className="bg-white w-full sm:max-w-md rounded-t-[2rem] sm:rounded-[2rem] p-5 max-h-[94vh] overflow-y-auto space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-black text-gray-900">{kind === 'elder' && label ? `幫「${label}」的手機安裝` : title}</h2>
          <button onClick={close} className="p-2 rounded-xl bg-gray-100 shrink-0" aria-label="關閉"><XIcon className="w-6 h-6" /></button>
        </div>
        {!secret ? (
          <>
            <p className="text-gray-700">這個家庭原本是用家庭密碼。請再輸入一次，之後這支手機就能直接產生 QR 碼，別的手機<b>不用再輸入密碼</b>。</p>
            {s.error && <div className="bg-red-50 text-red-700 rounded-xl p-3 text-sm font-bold">{s.error}</div>}
            <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && pass && checkPass()} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5" placeholder="家庭密碼" aria-label="家庭密碼" autoComplete="current-password" />
            <button onClick={checkPass} disabled={!pass} className="w-full bg-blue-600 disabled:bg-gray-300 text-white font-black py-3 rounded-2xl">確認</button>
          </>
        ) : s.step === 'show' ? (
          <>
            <p className="text-gray-700">{hint}</p>
            <div className="flex justify-center"><QrSvg text={link} className="w-56 h-56" /></div>
            <div className="text-center">
              <div className="text-sm font-bold text-gray-500">掃不到時，請對方輸入這 6 位數字</div>
              <div className="text-4xl font-black tracking-widest text-gray-900">{s.code}</div>
              <div className="text-sm text-gray-500">{s.remote ? '24 小時內有效' : `還有 ${Math.floor(left / 60)} 分 ${String(left % 60).padStart(2, '0')} 秒`}・只能用一次</div>
            </div>
            {s.remote
              ? <button onClick={copy} className="w-full bg-blue-600 text-white font-black py-3 rounded-2xl">複製連結，傳給對方</button>
              : <button onClick={() => { setRemote(true); open(true); }} className="w-full bg-gray-100 text-gray-800 font-bold py-3 rounded-2xl">對方不在身邊？改用連結（24 小時有效）</button>}
            <p className="text-sm bg-amber-50 text-amber-900 rounded-xl p-3">對方掃了之後，這裡會問你要不要同意。QR 碼和數字只給要加入的人，不要截圖傳到群組。</p>
          </>
        ) : s.step === 'hello' ? (
          <>
            <p className="text-lg font-black text-gray-900">「{s.hello.name}」的 {s.hello.device || '手機'} 想{kind === 'elder' ? `設成${label ? `「${label}」` : '長輩'}的提醒手機` : kind === 'self' ? '成為你的另一台裝置' : `一起管${label ? `「${label}」的` : ''}用藥`}</p>
            <div className="bg-blue-50 rounded-2xl p-4 text-center">
              <div className="text-sm font-bold text-blue-900">對方畫面上的數字是這一組嗎？</div>
              <div className="text-5xl font-black tracking-widest text-blue-900 my-1">{s.sas}</div>
              <div className="text-sm text-blue-900">不一樣，或不認識這支手機，請按拒絕</div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => answer(false)} className="bg-gray-100 text-gray-800 font-black py-4 rounded-2xl">拒絕</button>
              <button onClick={() => answer(true)} className="bg-blue-600 text-white font-black py-4 rounded-2xl">數字一樣，同意</button>
            </div>
          </>
        ) : s.step === 'done' ? (
          <>
            <p className="text-xl font-black text-green-700 text-center py-4">「{s.name}」連上了</p>
            <button onClick={close} className="w-full bg-blue-600 text-white font-black py-3 rounded-2xl">完成</button>
          </>
        ) : s.step === 'error' ? (
          <>
            <div className="bg-red-50 text-red-700 rounded-xl p-3 font-bold">{s.error}</div>
            <button onClick={() => open(false)} className="w-full bg-blue-600 text-white font-black py-3 rounded-2xl">重新產生</button>
          </>
        ) : <p className="text-center font-bold py-6">準備中…</p>}
      </div>
    </div>
  );
};

// 這支手機連上的每一位今天的狀況：吃了幾次、有沒有漏服、藥夠不夠；點一下切換過去
const PeopleCards = ({ title, big = false }) => {
  const [profiles] = useState(getProfiles);
  const [info, setInfo] = useState({});
  useEffect(() => {
    let off = false;
    const run = () => profiles.forEach((x) => loadPerson(x).then((r) => { if (!off) setInfo((m) => ({ ...m, [x.key]: r })); }));
    run();
    const t = setInterval(run, 60000);
    return () => { off = true; clearInterval(t); };
  }, []); // eslint-disable-line
  const list = big ? profiles.filter((x) => x.key !== ACCESS_KEY) : profiles;
  if (!list.length) return null;
  const rank = (x) => { const r = info[x.key] || {}; return r.missed ? 0 : r.due ? 1 : r.refill ? 2 : 3; };
  return (
    <div className="space-y-2">
      {title && <h2 className={`${big ? 'text-2xl' : 'text-lg'} font-black text-gray-800`}>{title}</h2>}
      {[...list].sort((a, b) => rank(a) - rank(b)).map((x) => {
        const r = info[x.key];
        const here = x.key === ACCESS_KEY;
        const lines = !r ? [['讀取中…', 'text-gray-400']]
          : r.gone ? [['這位已經被移除了', 'text-gray-500']]
          : r.error ? [['讀不到，請確認網路', 'text-gray-500']]
          : r.locked ? [['這支手機還沒有他的鑰匙，請重新加入', 'text-amber-700']]
          : r.empty || !r.meds ? [['還沒設定藥', 'text-gray-500']]
          : [
            [r.total ? `今天 ${r.taken}／${r.total} 次已吃` : '今天沒有要吃的藥', r.total && r.taken === r.total ? 'text-green-700' : 'text-gray-700'],
            r.missed ? [`⚠ 漏服 ${r.missed} 次`, 'text-red-600'] : null,
            r.due ? [`有 ${r.due} 次到時間還沒吃`, 'text-amber-700'] : null,
            r.refill ? ['藥快吃完或該領藥了', 'text-amber-700'] : null,
          ].filter(Boolean);
        return (
          <button key={x.key} onClick={() => { if (!here) switchProfile(x, { manage: !big }); }} className={`w-full text-left rounded-2xl border-2 ${big ? 'p-4' : 'p-3'} flex items-center gap-3 ${here ? 'bg-blue-50 border-blue-200' : 'bg-white border-gray-200 active:scale-[0.98] transition-all'}`}>
            <span className={`${big ? 'w-14 h-14 text-2xl' : 'w-11 h-11 text-lg'} rounded-full text-white font-black flex items-center justify-center shrink-0`} style={{ backgroundColor: profileColor(x.key) }}>{(x.label || '家').slice(0, 1)}</span>
            <span className="min-w-0 flex-1">
              <span className={`block font-black text-gray-900 ${big ? 'text-2xl' : 'text-lg'}`}>{x.label || '（沒有稱呼）'}{x.role === 'self' ? '（我自己）' : ''}{here && !big ? <span className="text-sm font-bold text-blue-700 ml-2">目前在看</span> : null}</span>
              {lines.map(([t, c]) => <span key={t} className={`block font-bold ${big ? 'text-lg' : 'text-sm'} ${c}`}>{t}</span>)}
            </span>
            {!here && <span className="text-gray-400 font-black text-xl shrink-0">›</span>}
          </button>
        );
      })}
    </div>
  );
};
// LINE 是選配：想多一層保險的人，按一下就打開 LINE、綁定訊息已經帶好，按送出就完成
const LineBackup = () => {
  const [info, setInfo] = useState(null);
  useEffect(() => { api('/api/info').then((r) => r.json()).then(setInfo).catch(() => {}); }, []);
  if (!info?.line?.enabled || !info.bindCode) return null;
  const text = `綁定家屬 ${info.bindCode}`;
  const id = info.line.basicId;
  const href = id ? `https://line.me/R/oaMessage/${encodeURIComponent(id)}/?${encodeURIComponent(text)}` : '';
  return (
    <div className="bg-white rounded-[1.5rem] p-5 shadow-sm border border-gray-100 space-y-2">
      <h2 className="text-lg font-black text-gray-800">加 LINE 當備援（選配）</h2>
      <p className="text-sm text-gray-600">不加也可以，通知都會走手機 App。加了之後，{info.label && info.label !== '我' ? `「${info.label}」` : ''}漏服、該補藥時，LINE 也會再通知你一次。目前有 {info.line.family} 個 LINE 會收到。</p>
      {href ? (
        <>
          <a href={href} target="_blank" rel="noopener" className="block w-full text-center bg-green-600 text-white font-black py-3 rounded-2xl">打開 LINE 綁定</a>
          <p className="text-xs text-gray-500">會打開 LINE 並帶好「{text}」，按送出就完成。還沒加好友的話，LINE 會先請你加入。</p>
        </>
      ) : (
        <p className="text-sm text-gray-700">在 LINE 加「用藥小幫手」好友後，傳：<span className="font-mono bg-gray-100 rounded px-2 py-0.5">{text}</span></p>
      )}
    </div>
  );
};
// 另一位家人到吃藥時間，也在這支手機提醒（每一輪響一次，標題寫出是誰）
const watchOn = (pf) => rawLs.get(`medcare-watch:${pf.key.slice(0, 8)}`) === '1';
const setWatch = async (pf, on) => {
  try {
    if (!pushSupported()) return '這支手機的瀏覽器不支援通知';
    const reg = await registerSW();
    let sub = await reg?.pushManager.getSubscription();
    if (on && !sub) {
      if ((await Notification.requestPermission()) !== 'granted') return '通知被封鎖了，請到手機設定允許通知';
      const { enabled, publicKey } = await (await fetch('/api/push/key', { headers: { 'x-medcare-key': pf.key } })).json();
      if (!enabled || !reg) return '伺服器還沒開啟推播';
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(publicKey) });
    }
    if (!sub) { rawLs.set(`medcare-watch:${pf.key.slice(0, 8)}`, ''); return ''; }
    const r = await fetch(on ? '/api/push/subscribe' : '/api/push/unsubscribe', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-medcare-key': pf.key },
      body: JSON.stringify(on ? { role: 'watch', subscription: sub.toJSON(), device: navigator.userAgent.slice(0, 120), deviceId: DEVICE_ID } : { endpoint: sub.endpoint, role: 'watch' }),
    });
    if (!r.ok) return '設定沒有成功，請再試一次';
    rawLs.set(`medcare-watch:${pf.key.slice(0, 8)}`, on ? '1' : '');
    return '';
  } catch (e) { return '設定沒有成功，請再試一次'; }
};
// 大字的今天畫面：同時看到我照顧的家人今天每一次吃藥的狀況，可以幫他記錄「吃了」
const PeopleToday = ({ toast }) => {
  const [profiles] = useState(() => getProfiles().filter((x) => x.key !== ACCESS_KEY));
  const [info, setInfo] = useState({});
  const [, force] = useState(0);
  const load = useCallback(() => profiles.forEach((x) => loadPerson(x).then((r) => setInfo((m) => ({ ...m, [x.key]: r })))), [profiles]);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  if (!profiles.length) return null;
  const mark = async (pf, d) => {
    try {
      const r = await fetch('/api/taken', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-medcare-key': pf.key }, body: JSON.stringify({ slot: d.key, source: 'family' }) });
      if (!r.ok) throw new Error();
      toast?.(`已記錄：${pf.label || '家人'}${d.label}的藥吃了`);
      load();
    } catch (e) { toast?.('記錄沒有成功，請再試一次'); }
  };
  const ST = { taken: ['✓ 已吃', 'text-green-700'], missed: ['漏服', 'text-red-600'], due: ['到時間了，還沒吃', 'text-amber-700'], upcoming: ['還沒到', 'text-gray-500'], before: ['開始記錄前', 'text-gray-400'], untracked: ['', 'text-gray-400'] };
  return (
    <div className="space-y-3">
      <h2 className="text-2xl font-black text-gray-800">我照顧的家人今天</h2>
      {profiles.map((pf) => {
        const r = info[pf.key];
        const w = watchOn(pf);
        return (
          <div key={pf.key} className="bg-white rounded-[1.5rem] p-4 shadow-sm border border-gray-100 space-y-2">
            <div className="flex items-center gap-3">
              <span className="w-12 h-12 rounded-full text-white text-xl font-black flex items-center justify-center shrink-0" style={{ backgroundColor: profileColor(pf.key) }}>{(pf.label || '家').slice(0, 1)}</span>
              <span className="flex-1 min-w-0 text-2xl font-black text-gray-900">{pf.label || '家人'}</span>
              <button onClick={() => switchProfile(pf, { manage: true })} className="px-3 py-2 rounded-xl bg-gray-100 font-bold text-gray-700">打開 ›</button>
            </div>
            {!r ? <div className="text-gray-400 font-bold">讀取中…</div>
              : r.gone ? <div className="text-gray-500 font-bold">這支手機已經不能看他的藥了</div>
              : r.locked ? <div className="text-amber-700 font-bold">這支手機還沒有他的鑰匙，請重新加入</div>
              : r.error ? <div className="text-gray-500 font-bold">現在連不上，等一下會再試</div>
              : !r.doses?.length ? <div className="text-gray-500 font-bold">今天沒有要吃的藥</div>
              : r.doses.map((d) => {
                const [t, c] = ST[d.status] || ['', 'text-gray-500'];
                return (
                  <div key={d.key} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2">
                    <span className="text-lg font-black text-gray-900 w-14 shrink-0">{d.time}</span>
                    <span className="flex-1 min-w-0"><span className="block text-lg font-bold text-gray-800">{d.label}</span><span className={`block text-base font-bold ${c}`}>{t}</span></span>
                    {(d.status === 'due' || d.status === 'missed') && <button onClick={() => mark(pf, d)} className="px-3 py-2 rounded-xl bg-blue-600 text-white font-black shrink-0">他吃了</button>}
                  </div>
                );
              })}
            <label className="flex items-center gap-2 text-base font-bold text-gray-700 pt-1 cursor-pointer">
              <input type="checkbox" className="w-6 h-6" checked={w} onChange={async (e) => { const err = await setWatch(pf, e.target.checked); if (err) toast?.(err); force((n) => n + 1); }} />
              {pf.label || '家人'}到吃藥時間，也在這支手機提醒我
            </label>
          </div>
        );
      })}
    </div>
  );
};
// 設定頁的「家人和裝置」：切換這支手機連上的人、產生三種 QR 碼、新增長輩、加入另一位家人
const FamilyHub = ({ serverMode, toast }) => {
  const card = 'bg-white rounded-[1.5rem] p-5 shadow-sm border border-gray-100';
  const input = 'w-full border-2 border-gray-200 rounded-xl px-3 py-2.5 focus:border-blue-500 outline-none mt-1';
  const [profiles, setProfiles] = useState(getProfiles);
  const [invite, setInvite] = useState(() => { try { const k = sessionStorage.getItem('medcare-open-invite'); sessionStorage.removeItem('medcare-open-invite'); return k || ''; } catch (e) { return ''; } });
  const [adding, setAdding] = useState(false);
  const [joining, setJoining] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => setProfiles(getProfiles()), 1500); return () => clearTimeout(t); }, []);
  if (!serverMode || !ACCESS_KEY) return null;
  const me = profiles.find((x) => x.key === ACCESS_KEY);
  const label = me?.label || '';
  const mine = profiles.find((x) => x.role === 'self');
  // 我自己也要吃藥提醒：在同一個家庭加一份「我」的資料，這支手機就是我的提醒手機
  const addSelf = async () => {
    if (mine) { switchProfile(mine, { manage: true }); return; }
    setBusy(true);
    try {
      const r = await api('/api/family/add', { method: 'POST', body: JSON.stringify({ label: '我' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast?.(j.error || '新增沒有成功'); setBusy(false); return; }
      setSecret(j.key, newSecret());
      rawLs.set(`medcare-self:${j.key.slice(0, 8)}`, '1');
      const pf = { key: j.key, label: '我', role: 'self', noPin: true };
      saveProfile(pf);
      switchProfile(pf);
    } catch (e) { toast?.('連不上伺服器，請再試一次'); setBusy(false); }
  };
  const addElder = async () => {
    const name = newLabel.trim(); if (!name) return;
    setBusy(true);
    try {
      const r = await api('/api/family/add', { method: 'POST', body: JSON.stringify({ label: name }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast?.(j.error || '新增沒有成功'); setBusy(false); return; }
      setSecret(j.key, newSecret());
      const pf = { key: j.key, label: j.label, role: 'family', noPin: true };
      saveProfile(pf);
      switchProfile(pf, { invite: 'elder' });
    } catch (e) { toast?.('連不上伺服器，請再試一次'); setBusy(false); }
  };
  const btn = 'rounded-2xl p-3 text-left border-2 border-gray-200 bg-white active:scale-[0.98] transition-all';
  return (
    <div className={`${card} space-y-3`}>
      <h2 className="text-lg font-black text-gray-800 flex items-center gap-2"><UserIcon className="w-5 h-5" />家人和裝置</h2>
      <p className="text-sm text-gray-600">不用密碼：產生 QR 碼給對方掃，你按同意就連上了。</p>
      {!IS_SELF && (
        <button onClick={addSelf} disabled={busy} className="w-full rounded-2xl p-4 text-left bg-blue-600 text-white active:scale-[0.98] transition-all">
          <div className="font-black text-lg">{mine ? '切到我自己的吃藥提醒' : '我自己也要吃藥提醒'}</div>
          <div className="text-sm text-white/80 mt-0.5">{mine ? '看我自己今天要吃的藥' : '加一份「我」的用藥，這支手機到時間會響鈴提醒我。我的藥不會給其他家人看到'}</div>
        </button>
      )}
      <div className="grid grid-cols-1 gap-2">
        {!IS_SELF && <button onClick={() => setInvite('elder')} className={btn}><div className="font-black text-gray-900">幫{label ? `「${label}」` : '長輩'}的手機安裝</div><div className="text-xs text-gray-600 mt-0.5">把長輩的手機設成提醒手機，到時間會響鈴</div></button>}
        <button onClick={() => setInvite('family')} className={btn}><div className="font-black text-gray-900">給家屬</div><div className="text-xs text-gray-600 mt-0.5">{IS_SELF ? '讓家人也看得到我的藥（不給就只有我看得到）' : `邀請另一位家人一起看、一起管${label ? `「${label}」的藥` : ''}`}</div></button>
        <button onClick={() => setInvite('self')} className={btn}><div className="font-black text-gray-900">給自己</div><div className="text-xs text-gray-600 mt-0.5">換手機，或再加一台平板</div></button>
        <button onClick={() => setAdding(!adding)} className={btn}><div className="font-black text-gray-900">新增長輩</div><div className="text-xs text-gray-600 mt-0.5">在同一個家庭再加一位（最多 6 位），不用開通碼</div></button>
        {adding && (
          <div className="rounded-2xl bg-blue-50 p-3 space-y-2">
            <label className="block"><span className="font-bold text-gray-700 text-sm">怎麼稱呼這位長輩？（不要填全名）</span>
              <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} maxLength={20} className={input} placeholder="例如：媽媽、阿嬤" aria-label="新長輩的稱呼" />
            </label>
            <button onClick={addElder} disabled={busy || !newLabel.trim()} className="w-full bg-blue-600 disabled:bg-gray-300 text-white font-black py-3 rounded-2xl">{busy ? '新增中…' : '新增，接著幫他的手機安裝'}</button>
          </div>
        )}
        <button onClick={() => setJoining(true)} className={btn}><div className="font-black text-gray-900">加入另一位家人</div><div className="text-xs text-gray-600 mt-0.5">對方給你 QR 碼或 6 位數字時，從這裡加入</div></button>
      </div>
      {invite && <InviteDialog kind={invite} label={label} toast={toast} onClose={() => { setInvite(''); setProfiles(getProfiles()); }} />}
      {joining && (
        <div className="fixed inset-0 z-[70] bg-slate-900/70 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-label="加入另一位家人">
          <div className="bg-white w-full sm:max-w-md rounded-t-[2rem] sm:rounded-[2rem] p-5 max-h-[94vh] overflow-y-auto space-y-3">
            <h2 className="text-xl font-black text-gray-900">加入另一位家人</h2>
            <JoinPanel light onCancel={() => setJoining(false)} />
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 用家庭密碼打開家屬版：知道家庭密碼的人就不用再輸入家屬數字密碼（和「不設密碼直接開始」一樣）
const passNoPin = async () => {
  const role = IS_SELF ? 'self' : window.location.hash === '#family' ? 'family' : 'elder';
  let name = '';
  try { name = (await (await api('/api/info')).json()).label || ''; } catch (e) {}
  if (role === 'elder') return name;
  const old = getProfiles().find((x) => x.key === ACCESS_KEY);
  saveProfile({ key: ACCESS_KEY, role, label: old?.label || name, noPin: true });
  return name;
};
// 這支手機還沒連上：直接輸入家庭密碼（最主要的方式）
const PassQuick = ({ unlock }) => {
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setError(''); setBusy(true);
    await passNoPin();
    const ok = await unlock(pass).catch(() => false);
    setBusy(false);
    if (!ok) setError('家庭密碼不正確，請再試一次');
  };
  return (
    <div className="bg-white text-gray-800 rounded-[1.5rem] p-5 max-w-md w-full space-y-3">
      <p className="text-lg font-black">輸入家庭密碼</p>
      <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && pass && !busy && submit()} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5" placeholder="家庭密碼" aria-label="家庭密碼" autoComplete="current-password" />
      {error && <div className="bg-red-50 text-red-700 rounded-xl p-3 text-sm font-bold">{error}</div>}
      <button onClick={submit} disabled={busy || !pass} className="w-full bg-blue-600 disabled:bg-gray-300 text-white font-black py-3 rounded-2xl text-lg">{busy ? '處理中…' : '開啟'}</button>
    </div>
  );
};
// 第一次使用／這支手機還沒連上：預設不用密碼（鑰匙由手機產生、用掃碼交接）；舊的家庭密碼方式還留著
const PassGate = ({ mode, unlock }) => {
  const first = mode === 'setpass';
  const [legacy, setLegacy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [skipIos, setSkipIos] = useState(false);
  const quickStart = async () => {
    setStarting(true);
    // 新開通：從空白開始，稱呼用開通時填的；這支手機之後進管理畫面不用再輸入家屬密碼
    let name = '';
    try { name = (await (await api('/api/info')).json()).label || ''; } catch (e) {}
    const role = IS_SELF ? 'self' : window.location.hash === '#family' ? 'family' : 'elder';
    if (role !== 'elder') saveProfile({ key: ACCESS_KEY, role, label: name, noPin: true });
    FRESH.on = true; FRESH.name = IS_SELF ? '我' : name;
    const ok = await unlock(newSecret()).catch(() => false);
    if (!ok) setStarting(false);
  };
  if (first && !legacy) {
    const needHome = IS_IOS && !IS_STANDALONE && !skipIos;
    return (
      <div className="min-h-screen bg-blue-600 text-white flex flex-col items-center justify-center p-8">
        <LockIcon className="w-16 h-16 mb-4" />
        <h1 className="text-3xl font-black mb-3 text-center">開始使用</h1>
        <div className="bg-white text-gray-800 rounded-[1.5rem] p-5 max-w-md w-full space-y-3">
          {needHome ? (
            <>
              <p className="text-lg font-black">iPhone 請先把它加到主畫面</p>
              <ol className="space-y-2 text-gray-700">
                <li>1. 按 Safari 下方的分享圖示 <b className="inline-block border-2 border-gray-800 rounded px-1.5 leading-tight">↑</b>，選<b>「加入主畫面」</b></li>
                <li>2. 回到主畫面，點<b>「用藥小幫手」</b>圖示，再按「開始使用」</li>
              </ol>
              <p className="text-sm text-gray-500">先加到主畫面才收得到提醒，而且在這裡做的設定不會帶過去。</p>
              <button onClick={() => setSkipIos(true)} className="w-full text-sm text-gray-500 underline">不加到主畫面，直接在這裡繼續</button>
            </>
          ) : (
            <>
              <p className="font-bold">藥名、劑量、紀錄會在這支手機上加密才傳到雲端，雲端只看得到「幾點提醒、吃了沒」。</p>
              <p className="text-sm text-gray-700">建議設定一組<b>家庭密碼</b>：之後家人或長輩的手機，輸入密碼或掃 QR 碼就能連上。</p>
              <button onClick={() => setLegacy(true)} disabled={starting} className="w-full bg-blue-600 disabled:bg-gray-300 text-white font-black py-4 rounded-2xl text-lg">設定家庭密碼，開始使用</button>
              <button onClick={quickStart} disabled={starting} className="w-full bg-gray-100 text-gray-800 font-bold py-3 rounded-2xl">{starting ? '準備中…' : '不設密碼，直接開始'}</button>
              <p className="text-xs text-gray-500">不設密碼時，鑰匙只存在這支手機，其他手機要由你按「同意」才能連上。開始使用即表示您已閱讀並同意<a href="/privacy" target="_blank" rel="noopener" className="text-blue-600 underline">隱私說明與免責聲明</a>。</p>
            </>
          )}
        </div>
      </div>
    );
  }
  if (!first && !legacy) {
    return (
      <div className="min-h-screen bg-blue-600 text-white flex flex-col items-center justify-center p-6">
        <LockIcon className="w-14 h-14 mb-3" />
        <h1 className="text-3xl font-black mb-1 text-center">這支手機還沒連上</h1>
        <p className="mb-4 text-center opacity-90">輸入家庭密碼，或掃家人給你的 QR 碼</p>
        <PassQuick unlock={unlock} />
        <p className="my-3 text-sm font-bold opacity-90">沒有家庭密碼？請家人到「家人」頁產生 QR 碼</p>
        <JoinPanel scanFirst />
        <button onClick={() => setLegacy(true)} className="mt-4 text-sm underline opacity-90">忘記家庭密碼？</button>
      </div>
    );
  }
  return <PassGateLegacy mode={mode} unlock={unlock} onBack={() => setLegacy(false)} />;
};
const PassGateLegacy = ({ mode, unlock, onBack }) => {
  const first = mode === 'setpass';
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reset, setReset] = useState(false);
  const setting = first || reset;
  const submit = async () => {
    setError('');
    if (setting) {
      if (pass.length < 8) { setError('家庭密碼至少要 8 個字'); return; }
      if (pass !== pass2) { setError('兩次輸入的密碼不一樣'); return; }
    }
    setBusy(true);
    const name = await passNoPin();
    // 新開通的家庭第一次設定密碼：從空白開始，稱呼用開通時填的（不要帶範例藥）
    if (first) { FRESH.on = true; FRESH.name = IS_SELF ? '我' : name; }
    const ok = await unlock(pass, { reset }).catch(() => false);
    setBusy(false);
    if (!ok) setError('家庭密碼不正確，請再試一次');
  };
  return (
    <div className="min-h-screen bg-blue-600 text-white flex flex-col items-center justify-center p-8">
      <LockIcon className="w-16 h-16 mb-4" />
      <h1 className="text-3xl font-black mb-3 text-center">{setting ? '設定家庭密碼' : '輸入家庭密碼'}</h1>
      <div className="bg-white text-gray-800 rounded-[1.5rem] p-5 max-w-md w-full space-y-3">
        {setting ? (
          <>
            <p className="font-bold">藥名、劑量、紀錄會先用這組密碼在手機上加密，才傳到雲端；雲端只看得到「幾點提醒、吃了沒」。</p>
            <ol className="text-sm space-y-1 text-gray-700">
              <li>1. 至少 8 個字，例如一句家人才知道的話</li>
              <li>2. <b>請抄下來收好</b>：每支長輩、家人的手機第一次打開都要輸入一次</li>
              <li>3. 忘記密碼就沒辦法在新手機打開資料（舊手機上的資料還在）</li>
            </ol>
            {reset && <p className="text-sm bg-amber-50 text-amber-900 rounded-xl p-3 font-bold">重新設定會用「這支手機上的資料」覆蓋雲端，其他手機要輸入新的家庭密碼。</p>}
          </>
        ) : (
          <p className="font-bold">這支手機第一次使用，請家人輸入家庭密碼（只需要一次）。</p>
        )}
        <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5" placeholder="家庭密碼" aria-label="家庭密碼" autoComplete={setting ? 'new-password' : 'current-password'} />
        {setting && <input type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5" placeholder="再輸入一次" aria-label="再輸入一次家庭密碼" autoComplete="new-password" />}
        {error && <div className="bg-red-50 text-red-700 rounded-xl p-3 text-sm font-bold">{error}</div>}
        {setting && <p className="text-xs text-gray-500">按「設定」即表示您已閱讀並同意<a href="/privacy" target="_blank" rel="noopener" className="text-blue-600 underline">隱私說明與免責聲明</a>。為長輩設定時，請先向長輩說明。</p>}
        <button onClick={submit} disabled={busy || !pass} className="w-full bg-blue-600 disabled:bg-gray-300 text-white font-black py-3 rounded-2xl">{busy ? '處理中…' : setting ? '設定' : '開啟'}</button>
        {!first && (
          <button onClick={() => { setReset(!reset); setError(''); }} className="w-full text-sm text-gray-500 underline">{reset ? '我想起來了，回去輸入密碼' : '忘記家庭密碼？'}</button>
        )}
        {onBack && <button onClick={onBack} className="w-full text-sm text-gray-500 underline">{first ? '回上一頁，不用密碼開始' : '回上一頁，改用 QR 碼或 6 位數字加入'}</button>}
      </div>
    </div>
  );
};

// 伺服器需要存取碼，但這個畫面沒有帶到（常見：從 iPhone 主畫面圖示打開）
const KeyGate = () => {
  const [text, setText] = useState('');
  const save = () => {
    const t = text.trim();
    let key = t;
    try { const u = new URL(t); key = u.searchParams.get('key') || ''; } catch (e) {}
    if (!key) return;
    try { localStorage.setItem('medcare-key', key); } catch (e) {}
    window.location.reload();
  };
  return (
    <div className="min-h-screen bg-blue-600 text-white flex flex-col items-center justify-center p-8">
      <LockIcon className="w-16 h-16 mb-4" />
      <h1 className="text-3xl font-black mb-3 text-center">加入家人，或開通新的家庭</h1>
      <div className="bg-white text-gray-800 rounded-[1.5rem] p-5 max-w-md w-full space-y-3">
        <p className="font-bold">這支手機還沒連上任何人。</p>
        <p className="text-sm text-gray-700">家人給你 QR 碼或 6 位數字時，在下面加入；要建立新的家庭，請向提供服務的人拿開通碼，到 <a href="/start" className="text-blue-600 underline font-bold">開通頁</a> 輸入。</p>
        <JoinPanel light />
        <p className="text-sm text-gray-500 pt-2 border-t border-gray-200">舊的方式：</p>
        <ol className="text-sm space-y-1 text-gray-700">
          <li>1. 用家人傳給你的<b>完整連結</b>（含 ?key=…）在這支手機打開一次</li>
          <li>2. iPhone 要在<b>那個畫面</b>按「分享 → 加入主畫面」，舊的主畫面圖示請先刪掉</li>
        </ol>
        <p className="text-sm text-gray-600">或直接把完整連結貼在這裡：</p>
        <input value={text} onChange={(e) => setText(e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2.5" placeholder="https://…/?key=…" aria-label="連結或存取碼" />
        <button onClick={save} disabled={!text.trim()} className="w-full bg-blue-600 disabled:bg-gray-300 text-white font-black py-3 rounded-2xl">連線</button>
      </div>
    </div>
  );
};

export default function App() {
  const [data, update, dataRef, syncMode, unlock] = useSharedData();
  const serverMode = syncMode === 'server';
  // 伺服器模式：補藥提醒由手機判斷（伺服器看不到庫存與領藥日），長輩端或家屬端開著都會檢查
  const [refillTick, setRefillTick] = useState(0);
  useEffect(() => {
    if (!serverMode) return undefined;
    const t = setInterval(() => setRefillTick((x) => x + 1), 60000);
    return () => clearInterval(t);
  }, [serverMode]);
  useEffect(() => {
    if (!serverMode) return;
    const now = new Date();
    const due = dueRefillNotices(data, now);
    if (!due.length) return;
    const today = dateKey(now);
    update((d) => {
      const fresh = due.filter((r) => (d.refillNotified || {})[r.key] !== today);
      if (!fresh.length) return d;
      return {
        ...d,
        refillNotified: { ...(d.refillNotified || {}), ...Object.fromEntries(fresh.map((r) => [r.key, today])) },
        events: fresh.reduce((ev, r) => addEvent(ev, { type: 'refill', message: r.text, key: r.key }), d.events),
      };
    });
  }, [serverMode, refillTick, data.meds, data.settings.pillbox]); // eslint-disable-line
  // 網址 #elder / #family 決定角色；從主畫面圖示開啟（沒有 #）時用上次的角色
  const initial = (() => {
    if (typeof window === 'undefined') return 'elder';
    if (window.location.hash === '#family') return 'family';
    if (window.location.hash === '#elder' || window.location.hash === '#self') return 'elder';
    return lsGet('medcare-role') === 'family' ? 'family' : 'elder';
  })();
  const [mode, setMode] = useState(initial);
  // 從「家人和裝置」切換過來的：已經在家屬畫面確認過了，不用再輸入家屬密碼
  // 「幫忙管」和「我自己」的手機：進管理畫面不用輸入家屬密碼（長輩的提醒手機才要）
  const noPin = IS_SELF || !!myProfile()?.noPin;
  const [preAuthed] = useState(() => { try { const v = sessionStorage.getItem('medcare-authed') === '1'; sessionStorage.removeItem('medcare-authed'); return (v || noPin) && initial === 'family'; } catch (e) { return false; } });
  const [authed, setAuthed] = useState(preAuthed);
  const [joinOff, setJoinOff] = useState(false);
  useEffect(() => { if (serverMode) registerSW(); }, [serverMode]);   // 讓手機可「加入主畫面」
  // 加入主畫面時，讓主畫面圖示也帶著存取碼和角色（iPhone 主畫面 App 和 Safari 的資料是分開的）
  useEffect(() => {
    if (!serverMode || !ACCESS_KEY) return;
    try {
      const link = document.querySelector('link[rel="manifest"]');
      if (link) link.setAttribute('href', `manifest.webmanifest?key=${encodeURIComponent(ACCESS_KEY)}&role=${mode}`);
    } catch (e) {}
  }, [serverMode, mode]);
  const [showAuth, setShowAuth] = useState(initial === 'family' && !preAuthed);
  // 剛按完「開始使用」或剛掃碼加入：這時才知道這支手機不用家屬密碼
  useEffect(() => { if (syncMode === 'server' && mode === 'family' && !authed && (IS_SELF || myProfile()?.noPin)) { setAuthed(true); setShowAuth(false); } }, [syncMode]); // eslint-disable-line
  // 網址 #pro=代碼.金鑰：專業人員掃了個案的 QR 碼 → 專業協助設定版（不需要個案的存取碼）
  const [proHash] = useState(() => { try { return parseAssistHash(); } catch (e) { return null; } });
  // 第一次打開（沒有指定角色、這支手機也沒用過）：先選怎麼使用
  const [welcome, setWelcome] = useState(() => {
    try { return !window.location.hash && !lsGet('medcare-role') && !lsGet('sound-tip-ok') && !lsGet('elder-mute') && !lsGet('medcare-view'); } catch (e) { return false; }
  });
  const pickStart = (k) => {
    setWelcome(false);
    if (k === 'elder') { go('elder'); return; }
    lsSet('medcare-view', k === 'family' ? 'simple' : 'full');
    if (k === 'assist') lsSet('open-assist', '1');
    go('family'); setShowAuth(true);
  };

  const go = (m) => {
    setMode(m);
    lsSet('medcare-role', m);
    try { window.history.replaceState(null, '', m === 'family' ? '#family' : '#elder'); } catch (e) {}
  };

  if (proHash) return <><ProApp assist={proHash} /><ZoomHost /></>;
  // 掃了家人的 QR 碼（網址帶 ?join=…）：先加入
  if (JOIN_PARAM && !joinOff) return <JoinScreen initial={JOIN_PARAM} onCancel={() => { setJoinOff(true); try { window.history.replaceState(null, '', window.location.pathname + window.location.hash); } catch (e) {} }} />;
  if (syncMode === 'needkey') return <KeyGate />;
  if (syncMode === 'needpass' || syncMode === 'setpass') return <PassGate mode={syncMode} unlock={unlock} />;
  if (proHash) return <><ProApp assist={proHash} /><ZoomHost /></>;
  if (welcome) return <WelcomeChooser onPick={pickStart} />;
  if (mode === 'family' && authed) {
    return <><FamilyApp data={data} update={update} serverMode={serverMode} onExit={() => { setAuthed(false); go('elder'); }} /><ZoomHost /></>;
  }
  return (
    <>
      <ZoomHost />
      {mode === 'elder' && <ElderApp data={data} update={update} dataRef={dataRef} serverMode={serverMode} self={IS_SELF} onOpenFamily={() => { if (noPin) { setAuthed(true); go('family'); } else setShowAuth(true); }} />}
      {mode === 'elder' && serverMode && <DemoAutoOverlay />}
      {mode === 'family' && !authed && <div className="min-h-screen bg-slate-900" />}
      {showAuth && (
        <AuthView
          currentPassword={data.settings.pin}
          onCancel={() => { setShowAuth(false); go('elder'); }}
          onSuccess={() => { setShowAuth(false); setAuthed(true); go('family'); }}
        />
      )}
    </>
  );
}
