/*
 * MedCareBox.ino — 用藥小幫手 Arduino 藥盒
 * 由 Processing（MedCareBridge）透過序列埠 9600 bps 傳入指令，一行一個：
 *   REMIND,<slot>,<phase>         時間到：該時段 LED 亮＋蜂鳴器
 *                                 slot：morning|noon|evening|bedtime
 *                                 phase（可省略）：pre 飯前＝快閃、with 隨餐＝慢閃、post 飯後＝恆亮
 *                                 （同一格分小藥杯時，看燈的閃法就知道該吃哪一杯）
 *   LATE,<slot>,<phase>           未服用再次提醒：同上的燈＋紅燈閃
 *   MISSED,<slot>                 判定漏服：紅燈恆亮＋三聲長嗶
 *   CALL                          家屬手動提醒：早中晚睡前四顆燈輪流亮＋雙響
 *   TAKEN,<slot>                  已服用：綠燈亮 3 秒
 *   STOP                          全部停止
 *   PING                          回 PONG（測試連線）
 *   SOUND,1 / SOUND,0             藥盒蜂鳴器開／關（關掉時只亮燈不響；設定存在 EEPROM，拔電也記得）
 *   REFILL,1 / REFILL,0           需要補藥：補藥燈慢閃／熄滅（和上面的提醒互不影響）
 * Arduino 回傳：
 *   BTN        長輩按下實體「我吃了」按鈕（短按）
 *   BTN_LONG   長按按鈕 2 秒：家屬補好藥盒後按，App 記錄「藥盒已補充」
 *   BOX_OPEN   藥盒被打開（選配：磁簧開關）
 *
 * 接線（Arduino UNO）：
 *   D8  蜂鳴器（無源蜂鳴器＋，另一腳接 GND）
 *   D3  早上 LED（黃）  D5 中午 LED（藍）  D6 晚上 LED（白）  D12 睡前 LED（紫）
 *   D9  警示 LED（紅）  D10 完成 LED（綠）   ← 每顆 LED 串 220Ω 電阻到 GND
 *   D11 補藥 LED（建議黃色或白色）：藥快吃完、藥盒該補時慢閃
 *   D2  按鈕：一腳接 D2，另一腳接 GND（使用內建上拉）
 *   D7  磁簧開關（選配）：一腳接 D7，另一腳接 GND；蓋子關上時導通
 */

#include <EEPROM.h>

const int PIN_BUZZER = 8;
const int PIN_LED_MORNING = 3;
const int PIN_LED_NOON = 5;
const int PIN_LED_EVENING = 6;
const int PIN_LED_BEDTIME = 12;
const int PIN_LED_ALERT = 9;
const int PIN_LED_OK = 10;
const int PIN_LED_REFILL = 11;
const int PIN_BUTTON = 2;
const int PIN_REED = 7;
const bool USE_REED = false;          // 有裝磁簧開關再改成 true

const unsigned long SOUND_LIMIT_MS = 60000;  // 單次提醒最多響 60 秒（App 會定時再提醒）
const int EEPROM_SOUND = 0;           // EEPROM 第 0 格：1＝蜂鳴器開、0＝關（全新的板子是 255，當作開）
bool buzzerOn = true;

// 所有聲音都走這裡：蜂鳴器關掉時不響
void beep(int freq, int ms) {
  if (buzzerOn) tone(PIN_BUZZER, freq, ms);
}

enum Mode { IDLE, REMIND, LATE, MISSED, CALL, DONE };
Mode mode = IDLE;
int slotPin = -1;
// 飯前／隨餐／飯後：決定時段燈的閃法
enum Phase { PH_NONE, PH_PRE, PH_WITH, PH_POST };
Phase phase = PH_NONE;
unsigned long lastBeep = 0;
unsigned long lastAlert = 0;
bool alertOn = false;
unsigned long modeStart = 0;
unsigned long lastToggle = 0;
bool blinkOn = false;
int chaseIndex = 0;

String inputLine = "";
int lastButton = HIGH;
unsigned long lastButtonChange = 0;
unsigned long buttonDownAt = 0;
bool longSent = false;
const unsigned long LONG_PRESS_MS = 2000;

bool refillOn = false;              // 需要補藥（獨立於提醒狀態）
unsigned long refillToggle = 0;
bool refillBlink = false;
int lastReed = LOW;

int slotToPin(const String &slot) {
  if (slot == "morning") return PIN_LED_MORNING;
  if (slot == "noon") return PIN_LED_NOON;
  if (slot == "evening") return PIN_LED_EVENING;
  if (slot == "bedtime") return PIN_LED_BEDTIME;
  return -1;
}

void allOff() {
  digitalWrite(PIN_LED_MORNING, LOW);
  digitalWrite(PIN_LED_NOON, LOW);
  digitalWrite(PIN_LED_EVENING, LOW);
  digitalWrite(PIN_LED_BEDTIME, LOW);
  digitalWrite(PIN_LED_ALERT, LOW);
  digitalWrite(PIN_LED_OK, LOW);
  noTone(PIN_BUZZER);
}

void setMode(Mode m, int pin) {
  allOff();
  mode = m;
  slotPin = pin;
  modeStart = millis();
  lastToggle = 0;
  lastBeep = 0;
  lastAlert = 0;
  alertOn = false;
  blinkOn = false;
  chaseIndex = 0;

  if (m == MISSED) {
    digitalWrite(PIN_LED_ALERT, HIGH);
    if (slotPin >= 0) digitalWrite(slotPin, HIGH);
    for (int i = 0; i < 3; i++) { beep(440, 600); delay(800); }
  } else if (m == DONE) {
    digitalWrite(PIN_LED_OK, HIGH);
    beep(1047, 120); delay(150);
    beep(1319, 120); delay(150);
    beep(1568, 200);
  }
}

void handleCommand(String line) {
  line.trim();
  if (line.length() == 0) return;
  int comma = line.indexOf(',');
  String cmd = comma >= 0 ? line.substring(0, comma) : line;
  String arg = comma >= 0 ? line.substring(comma + 1) : "";
  // 第三個欄位：飯前 pre／隨餐 with／飯後 post（舊版 App 沒有這欄）
  String ph = "";
  int comma2 = arg.indexOf(',');
  if (comma2 >= 0) { ph = arg.substring(comma2 + 1); arg = arg.substring(0, comma2); }
  ph.trim();
  Phase p = ph == "pre" ? PH_PRE : ph == "with" ? PH_WITH : ph == "post" ? PH_POST : PH_NONE;

  if (cmd == "REMIND") { setMode(REMIND, slotToPin(arg)); phase = p; }
  else if (cmd == "LATE") { setMode(LATE, slotToPin(arg)); phase = p; }
  else if (cmd == "MISSED") setMode(MISSED, slotToPin(arg));
  else if (cmd == "CALL") setMode(CALL, -1);
  else if (cmd == "TAKEN") setMode(DONE, -1);
  else if (cmd == "STOP") setMode(IDLE, -1);
  else if (cmd == "PING") Serial.println("PONG");
  else if (cmd == "SOUND") {
    bool on = (arg == "1");
    if (on != buzzerOn) EEPROM.write(EEPROM_SOUND, on ? 1 : 0);
    buzzerOn = on;
    if (!on) noTone(PIN_BUZZER);
    else beep(1319, 150);              // 打開時嗶一聲確認
    Serial.println(on ? "SOUND,1" : "SOUND,0");
  }
  else if (cmd == "REFILL") {
    refillOn = (arg == "1");
    if (!refillOn) digitalWrite(PIN_LED_REFILL, LOW);
  }
}

void updateSlotLed(unsigned long now);

void updateOutputs() {
  unsigned long now = millis();
  unsigned long elapsed = now - modeStart;
  bool soundOn = elapsed < SOUND_LIMIT_MS;

  switch (mode) {
    case REMIND:
    case LATE:
      // 時段燈：飯前快閃（0.15 秒）、隨餐慢閃（0.8 秒）、飯後恆亮；沒分杯維持 0.5 秒閃
      updateSlotLed(now);
      // 每秒嗶一聲（再次提醒的音比較高）
      if (soundOn && now - lastBeep >= 1000) {
        lastBeep = now;
        beep(mode == LATE ? 988 : 880, mode == LATE ? 120 : 200);
      }
      // 再次提醒：紅燈另外閃
      if (mode == LATE && now - lastAlert >= 250) {
        lastAlert = now;
        alertOn = !alertOn;
        digitalWrite(PIN_LED_ALERT, alertOn);
      }
      break;

    case CALL: {
      // 早中晚睡前四顆燈輪流亮，每一輪響一次
      if (now - lastToggle >= 300) {
        lastToggle = now;
        const int pins[4] = { PIN_LED_MORNING, PIN_LED_NOON, PIN_LED_EVENING, PIN_LED_BEDTIME };
        for (int i = 0; i < 4; i++) digitalWrite(pins[i], i == chaseIndex ? HIGH : LOW);
        if (chaseIndex == 0 && soundOn) beep(660, 150);
        chaseIndex = (chaseIndex + 1) % 4;
      }
      break;
    }

    case DONE:
      if (elapsed > 3000) setMode(IDLE, -1);
      break;

    default:
      break;
  }
}

void updateSlotLed(unsigned long now) {
  if (slotPin < 0) return;
  if (phase == PH_POST) { digitalWrite(slotPin, HIGH); return; }
  unsigned long period = phase == PH_PRE ? 150 : phase == PH_WITH ? 800 : 500;
  if (now - lastToggle >= period) {
    lastToggle = now;
    blinkOn = !blinkOn;
    digitalWrite(slotPin, blinkOn);
  }
}

// 短按（放開時）送 BTN；按住 2 秒送 BTN_LONG
void readButton() {
  int b = digitalRead(PIN_BUTTON);
  unsigned long now = millis();
  if (b != lastButton && now - lastButtonChange > 40) {   // 去彈跳
    lastButtonChange = now;
    lastButton = b;
    if (b == LOW) {                 // 按下
      buttonDownAt = now;
      longSent = false;
      beep(1200, 60);
    } else if (!longSent) {         // 放開：短按
      Serial.println("BTN");
    }
  }
  if (lastButton == LOW && !longSent && now - buttonDownAt >= LONG_PRESS_MS) {
    longSent = true;
    Serial.println("BTN_LONG");
    beep(1568, 150); delay(180); beep(1568, 150);
  }
}

// 補藥燈：每秒閃一次
void updateRefillLed() {
  if (!refillOn) return;
  unsigned long now = millis();
  if (now - refillToggle >= 1000) {
    refillToggle = now;
    refillBlink = !refillBlink;
    digitalWrite(PIN_LED_REFILL, refillBlink);
  }
}

void readReed() {
  if (!USE_REED) return;
  int r = digitalRead(PIN_REED);        // LOW = 蓋子關著（導通）
  if (r != lastReed) {
    lastReed = r;
    if (r == HIGH) Serial.println("BOX_OPEN");
  }
}

void setup() {
  Serial.begin(9600);
  buzzerOn = EEPROM.read(EEPROM_SOUND) != 0;   // 上次的設定（全新板子是 255 → 開）
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_LED_MORNING, OUTPUT);
  pinMode(PIN_LED_NOON, OUTPUT);
  pinMode(PIN_LED_EVENING, OUTPUT);
  pinMode(PIN_LED_BEDTIME, OUTPUT);
  pinMode(PIN_LED_ALERT, OUTPUT);
  pinMode(PIN_LED_OK, OUTPUT);
  pinMode(PIN_LED_REFILL, OUTPUT);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_REED, INPUT_PULLUP);
  lastReed = digitalRead(PIN_REED);
  allOff();
  // 開機自我測試：燈依序亮一次
  int pins[7] = { PIN_LED_MORNING, PIN_LED_NOON, PIN_LED_EVENING, PIN_LED_BEDTIME, PIN_LED_ALERT, PIN_LED_OK, PIN_LED_REFILL };
  for (int i = 0; i < 7; i++) { digitalWrite(pins[i], HIGH); delay(120); digitalWrite(pins[i], LOW); }
  Serial.println("READY");
  Serial.println(buzzerOn ? "SOUND,1" : "SOUND,0");
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') { handleCommand(inputLine); inputLine = ""; }
    else if (c != '\r') inputLine += c;
    if (inputLine.length() > 40) inputLine = "";
  }
  readButton();
  readReed();
  updateOutputs();
  updateRefillLed();
}
