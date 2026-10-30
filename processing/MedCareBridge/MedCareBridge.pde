/*
 * MedCareBridge.pde — 用藥小幫手 Processing 橋接器
 *
 *   網頁 App  ⇄  WebSocket (ws://localhost:8025/medcare)  ⇄  Processing  ⇄  Serial  ⇄  Arduino
 *
 * 需要的程式庫（Sketch → Import Library → Manage Libraries 搜尋安裝）：
 *   - Websockets（作者 Lasse Steenbock Vestergaard）
 *   - Serial 為 Processing 內建
 *
 * 畫面：顯示四格藥盒（早、中、晚、睡前）狀態、連線狀態與訊息紀錄，可投影在展示現場當作第二螢幕。
 * 鍵盤測試（沒接 Arduino 也能展示）：
 *   B = 模擬按下實體按鈕（送 BTN 給 App）
 *   L = 模擬長按按鈕（送 BTN_LONG 給 App：藥盒已補充）
 *   O = 模擬打開藥盒（送 BOX_OPEN 給 App）
 *   S = 送 STOP 給 Arduino
 *   P = 送 PING 給 Arduino
 */

import processing.serial.*;
import websockets.*;

// ====== 設定 ======
int SERIAL_INDEX = -1;        // -1 = 自動挑選（Mac 會找 usbmodem / usbserial），也可填 Serial.list() 的序號
int WS_PORT = 8025;
String WS_PATH = "/medcare";
// ==================

Serial arduino;
WebsocketServer ws;
PFont font;

String[] SLOT_KEYS = { "morning", "noon", "evening", "bedtime" };
String[] SLOT_NAMES = { "早上", "中午", "晚上", "睡前" };
color[] SLOT_COLORS = { #F59E0B, #0EA5E9, #6366F1, #8B5CF6 };

String state = "IDLE";
boolean buzzerOn = true;      // 藥盒蜂鳴器開關（家屬版設定 → SOUND,1／SOUND,0）
boolean refillOn = false;     // 需要補藥（和提醒狀態分開）        // IDLE / REMIND / LATE / MISSED / CALL / TAKEN
int activeSlot = -1;
String activePhase = "";      // pre 飯前（快閃）／with 隨餐（慢閃）／post 飯後（恆亮）；空白＝沒分杯
String[] PHASE_KEYS = { "pre", "with", "post" };
String[] PHASE_NAMES = { "飯前", "隨餐", "飯後" };
color[] PHASE_COLORS = { #2563EB, #FACC15, #16A34A };
int stateSince = 0;
boolean appConnected = false;
int lastAppMsg = -100000;
final ArrayList<String> logs = new ArrayList<String>();

void setup() {
  size(900, 560);
  surface.setTitle("用藥小幫手 — Processing 橋接器");
  font = pickFont();
  textFont(font);

  ws = new WebsocketServer(this, WS_PORT, WS_PATH);
  addLog("WebSocket 伺服器啟動：ws://localhost:" + WS_PORT + WS_PATH);

  openSerial();
}

PFont pickFont() {
  String[] candidates = { "PingFang TC", "PingFangTC-Regular", "Heiti TC", "Microsoft JhengHei", "Noto Sans CJK TC", "Noto Sans TC" };
  String[] all = PFont.list();
  for (String c : candidates) {
    for (String f : all) if (f.equals(c)) return createFont(c, 20, true);
  }
  return createFont("SansSerif", 20, true);
}

void openSerial() {
  String[] ports = Serial.list();
  for (int i = 0; i < ports.length; i++) println("[" + i + "] " + ports[i]);
  int idx = SERIAL_INDEX;
  if (idx < 0) {
    for (int i = 0; i < ports.length; i++) {
      String p = ports[i].toLowerCase();
      if (p.contains("usbmodem") || p.contains("usbserial") || p.contains("ttyacm") || p.contains("ttyusb") || p.startsWith("com")) {
        if (p.contains("/dev/tty.") && ports.length > 1) continue;   // Mac 優先用 /dev/cu.*
        idx = i;
        break;
      }
    }
  }
  if (idx < 0 || idx >= ports.length) {
    addLog("找不到 Arduino，進入模擬模式（可用鍵盤 B / O 測試）");
    return;
  }
  try {
    arduino = new Serial(this, ports[idx], 9600);
    arduino.bufferUntil('\n');
    addLog("已連接 Arduino：" + ports[idx]);
  } catch (Exception e) {
    arduino = null;
    addLog("序列埠開啟失敗：" + ports[idx] + "（請關閉 Arduino IDE 的序列埠監控視窗）");
  }
}

// ---------- App → Processing ----------
void webSocketServerEvent(String msg) {
  msg = trim(msg);
  if (msg.length() == 0) return;
  appConnected = true;
  lastAppMsg = millis();
  addLog("App → " + msg);
  if (msg.startsWith("HELLO")) return;
  applyState(msg);
  toArduino(msg);
}

// ---------- Arduino → Processing ----------
void serialEvent(Serial p) {
  String line = trim(p.readStringUntil('\n'));
  if (line == null || line.length() == 0) return;
  addLog("Arduino → " + line);
  if (line.startsWith("SOUND,")) buzzerOn = line.endsWith("1");
  // READY：Arduino 剛開機（插上 USB 會重開），請 App 重送蜂鳴器、補藥燈設定
  if (line.equals("BTN") || line.equals("BTN_LONG") || line.equals("BOX_OPEN") || line.equals("READY")) toApp(line);
}

void toArduino(String msg) {
  if (arduino != null) arduino.write(msg + "\n");
}

void toApp(String msg) {
  ws.sendMessage(msg);
  addLog("→ App " + msg);
}

void applyState(String msg) {
  String[] parts = split(msg, ',');
  String cmd = parts[0];
  if (cmd.equals("REFILL")) { refillOn = parts.length > 1 && parts[1].equals("1"); return; }
  if (cmd.equals("SOUND")) { buzzerOn = parts.length > 1 && parts[1].equals("1"); return; }
  int slot = parts.length > 1 ? slotIndex(parts[1]) : -1;
  if (cmd.equals("REMIND") || cmd.equals("LATE") || cmd.equals("MISSED")) { state = cmd; activeSlot = slot; activePhase = parts.length > 2 ? trim(parts[2]) : ""; }
  else if (cmd.equals("CALL")) { state = "CALL"; activeSlot = -1; }
  else if (cmd.equals("TAKEN")) { state = "TAKEN"; activeSlot = slot; }
  else if (cmd.equals("STOP")) { state = "IDLE"; activeSlot = -1; }
  stateSince = millis();
}

int phaseIndex(String key) {
  for (int i = 0; i < PHASE_KEYS.length; i++) if (PHASE_KEYS[i].equals(key)) return i;
  return -1;
}

int slotIndex(String key) {
  for (int i = 0; i < SLOT_KEYS.length; i++) if (SLOT_KEYS[i].equals(key)) return i;
  return -1;
}

void addLog(String s) {
  String t = nf(hour(), 2) + ":" + nf(minute(), 2) + ":" + nf(second(), 2) + "  " + s;
  println(t);
  synchronized (logs) {
    logs.add(0, t);
    while (logs.size() > 12) logs.remove(logs.size() - 1);
  }
}

// ---------- 畫面 ----------
void draw() {
  background(#F1F5F9);
  if (state.equals("TAKEN") && millis() - stateSince > 3000) { state = "IDLE"; activeSlot = -1; }
  // 和 Arduino 一樣：飯前快閃、隨餐慢閃、飯後恆亮
  int ph = phaseIndex(activePhase);
  boolean blink = ph == 2 ? true : (millis() / (ph == 0 ? 150 : ph == 1 ? 800 : (state.equals("LATE") ? 250 : 500))) % 2 == 0;

  // 標題列
  fill(#0F172A); noStroke(); rect(0, 0, width, 64);
  fill(255); textSize(24); textAlign(LEFT, CENTER);
  text("用藥小幫手｜實體藥盒", 24, 32);
  textSize(15);
  drawDot(width - 330, 32, arduino != null ? #22C55E : #94A3B8);
  fill(255); text(arduino != null ? "Arduino 已連線" : "Arduino 模擬模式", width - 318, 32);
  boolean appAlive = appConnected && millis() - lastAppMsg < 120000;
  drawDot(width - 160, 32, appAlive ? #22C55E : #F59E0B);
  fill(255); text(appAlive ? "App 已連線" : "等待 App", width - 148, 32);

  // 狀態文字
  textAlign(LEFT, TOP); fill(#0F172A); textSize(30);
  text(stateText(), 24, 88);

  // 四格藥盒（早、中、晚、睡前）
  int n = SLOT_KEYS.length;
  int gap = 16, x0 = 24, y0 = 150, boxH = 190;
  int boxW = (width - x0 * 2 - gap * (n - 1)) / n;
  for (int i = 0; i < n; i++) {
    int x = x0 + i * (boxW + gap);
    boolean active = (i == activeSlot) || state.equals("CALL");
    color c = SLOT_COLORS[i];
    if (state.equals("CALL")) active = ((millis() / 300) % n) == i;
    stroke(c); strokeWeight(4);
    if (active && (blink || state.equals("MISSED") || state.equals("TAKEN") || state.equals("CALL"))) fill(state.equals("MISSED") ? #FECACA : state.equals("TAKEN") ? #BBF7D0 : c);
    else fill(255);
    rect(x, y0, boxW, boxH, 24);
    noStroke();
    fill(active && blink && !state.equals("MISSED") && !state.equals("TAKEN") ? 255 : c);
    textSize(40); textAlign(CENTER, CENTER);
    text(SLOT_NAMES[i], x + boxW / 2, y0 + boxH / 2);
    // 這一杯是飯前／隨餐／飯後
    if (i == activeSlot && ph >= 0 && (state.equals("REMIND") || state.equals("LATE"))) {
      fill(PHASE_COLORS[ph]); rect(x + 16, y0 + boxH - 46, boxW - 32, 32, 10);
      fill(ph == 1 ? #422006 : 255); textSize(18);
      text(PHASE_NAMES[ph], x + boxW / 2, y0 + boxH - 30);
    }
  }

  // 紀錄
  fill(#334155); textSize(14); textAlign(LEFT, TOP);
  // 補藥燈
  boolean rb = refillOn && (millis() / 1000) % 2 == 0;
  fill(rb ? #FACC15 : (refillOn ? #FEF08A : #E2E8F0)); noStroke();
  ellipse(width - 60, 100, 34, 34);
  fill(#334155); textSize(14); textAlign(RIGHT, CENTER);
  text(refillOn ? "需要補藥" : "藥量充足", width - 86, 100);
  fill(buzzerOn ? #334155 : #DC2626);
  text(buzzerOn ? "蜂鳴器：開" : "蜂鳴器：關（只亮燈）", width - 86, 130);
  textAlign(LEFT, TOP);
  text("訊息紀錄（鍵盤 B=按鈕  L=長按（藥盒已補充）  O=開盒  S=停止  P=PING）", 24, 365);
  synchronized (logs) {
    for (int i = 0; i < logs.size(); i++) {
      fill(i == 0 ? #0F172A : #64748B);
      text(logs.get(i), 24, 390 + i * 14);
    }
  }
}

String stateText() {
  int ph = phaseIndex(activePhase);
  String slot = (activeSlot >= 0 ? SLOT_NAMES[activeSlot] : "") + (ph >= 0 && !state.equals("MISSED") ? "・" + PHASE_NAMES[ph] : "");
  if (state.equals("REMIND")) return slot + "吃藥時間到了";
  if (state.equals("LATE")) return slot + "的藥還沒吃（再次提醒）";
  if (state.equals("MISSED")) return slot + "的藥漏服，已通知家屬";
  if (state.equals("CALL")) return "家屬來的提醒";
  if (state.equals("TAKEN")) return "已服用，辛苦了！";
  return "待機中";
}

void drawDot(float x, float y, color c) { fill(c); noStroke(); ellipse(x, y, 12, 12); }

void keyPressed() {
  if (key == 'b' || key == 'B') { addLog("[測試] 模擬按鈕"); toApp("BTN"); }
  if (key == 'l' || key == 'L') { addLog("[測試] 模擬長按（藥盒已補充）"); toApp("BTN_LONG"); }
  if (key == 'o' || key == 'O') { addLog("[測試] 模擬開盒"); toApp("BOX_OPEN"); }
  if (key == 's' || key == 'S') { toArduino("STOP"); applyState("STOP"); }
  if (key == 'p' || key == 'P') { toArduino("PING"); }
}
