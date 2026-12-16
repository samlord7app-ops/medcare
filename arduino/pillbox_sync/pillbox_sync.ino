// =============================================================
//  智慧藥盒 v2：7 天 × 6 時段（三餐飯前、飯後）＝ 42 格
//  板子：ESP32 MiniKit（Arduino IDE 選 "ESP32 Dev Module"）
//  需要的程式庫（程式庫管理員搜尋安裝）：
//    - Adafruit NeoPixel
//    - LiquidCrystal I2C（作者 Frank de Brabander）
//  螢幕：1602 LCD + I2C 轉接板（位址 0x27）
// =============================================================
#include <WiFi.h>
#include <time.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Adafruit_NeoPixel.h>

// ---------- 1. 改成你的 Wi-Fi（用來自動對時） ----------
const char* WIFI_SSID = "CHT9259_mesh";
const char* WIFI_PASS = "0919849428";

// ---------- 2. 腳位 ----------
#define LED_PIN     26          // IO16 在這塊板子上不能用，改用 IO26
#define BUTTON_PIN  27
#define BUZZER_PIN  25
#define LED_BRIGHT  60          // 0~255，太刺眼就調小
#define BUZZER_FREQ 2700        // 無源蜂鳴器頻率，可試 2000~4000

// ---------- 3. 服藥時段（24 小時制） ----------
#define NUM_SLOTS 6
//                         早飯前 早飯後 午飯前 午飯後 晚飯前 晚飯後
const uint8_t SLOT_HOUR[NUM_SLOTS] = {  7,     8,    11,    12,    17,    18 };
const uint8_t SLOT_MIN[NUM_SLOTS]  = { 30,    30,    30,    30,    30,    30 };
const char*   SLOT_NAME[NUM_SLOTS] = { "BrkBef", "BrkAft", "LunBef", "LunAft", "DinBef", "DinAft" };
const char*   DAY_NAME[7] = { "SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT" };

const uint32_t REMIND_AGAIN_MIN = 30;   // 超過 30 分鐘沒按，改成急促提醒
const uint32_t MISSED_MIN       = 60;   // 超過 60 分鐘沒按，記為漏吃（紅燈）

// ---------- 4. 燈條排法 ----------
// 週日、二、四、六：由左往右，順序 早飯前→早飯後→午飯前→午飯後→晚飯前→晚飯後
const uint8_t FWD_LEDS[NUM_SLOTS] = { 1, 2, 2, 1, 2, 2 };
// 週一、三、五：由右往左，順序 晚飯後→晚飯前→午飯後→午飯前→早飯後→早飯前
const uint8_t REV_LEDS[NUM_SLOTS] = { 1, 2, 2, 2, 1, 1 };
// 燈條開頭先跳過幾顆，才是週日第一格
const uint8_t START_SKIP = 2;
// 每天之間轉彎跳過幾顆：日→一、一→二、二→三、三→四、四→五、五→六
const uint8_t TURN_SKIP[6] = { 3, 2, 3, 13, 3, 3 };

// ---------- 以下不用改 ----------
#define NUM_CELLS (7 * NUM_SLOTS)
struct Cell { uint8_t wday; uint8_t slot; uint8_t first; uint8_t count; };
Cell cells[NUM_CELLS];          // 依時間順序排：cells[星期 * 6 + 時段]

enum State : uint8_t { WAITING, ACTIVE, TAKEN, MISSED };
State    state[NUM_CELLS];
uint32_t activeSince[NUM_CELLS];
uint32_t takenAt[NUM_CELLS];

Adafruit_NeoPixel strip(0, LED_PIN, NEO_GRB + NEO_KHZ800);
LiquidCrystal_I2C lcd(0x27, 16, 2);

uint16_t numLeds   = 0;
int      lastYday  = -1;
int      demoIdx   = -1;
uint32_t beepUntil = 0;

// ---------- 依排法算出每一格對應的燈 ----------
uint16_t buildCells() {
  uint16_t pos = START_SKIP;
  for (uint8_t d = 0; d < 7; d++) {
    bool fwd = (d % 2 == 0);
    for (uint8_t k = 0; k < NUM_SLOTS; k++) {
      uint8_t slot = fwd ? k : (NUM_SLOTS - 1 - k);
      uint8_t n    = fwd ? FWD_LEDS[k] : REV_LEDS[k];
      Cell& c = cells[d * NUM_SLOTS + slot];
      c.wday = d; c.slot = slot; c.first = pos; c.count = n;
      pos += n;
    }
    if (d < 6) pos += TURN_SKIP[d];
  }
  return pos;                   // 總共需要幾顆燈
}

void printLedMap() {
  Serial.printf("LED map (total %u LEDs):\n", numLeds);
  for (uint8_t i = 0; i < NUM_CELLS; i++) {
    const Cell& c = cells[i];
    if (c.count == 1) Serial.printf("  %s %s : %u\n", DAY_NAME[c.wday], SLOT_NAME[c.slot], c.first);
    else Serial.printf("  %s %s : %u-%u\n", DAY_NAME[c.wday], SLOT_NAME[c.slot], c.first, c.first + c.count - 1);
  }
}

// ---------- 小工具 ----------
int slotMinutes(uint8_t slot) { return SLOT_HOUR[slot] * 60 + SLOT_MIN[slot]; }

void beep(uint16_t ms) { beepUntil = millis() + ms; }

void setCell(uint8_t i, uint32_t color) {
  for (uint8_t j = 0; j < cells[i].count; j++) strip.setPixelColor(cells[i].first + j, color);
}

// 只在文字有變時才寫入 LCD，避免畫面閃爍
void lcdShow(const char* line1, const char* line2) {
  static char shown[2][17] = { "", "" };
  const char* lines[2] = { line1, line2 };
  for (uint8_t r = 0; r < 2; r++) {
    char buf[17];
    snprintf(buf, sizeof(buf), "%-16.16s", lines[r]);
    if (strcmp(buf, shown[r]) != 0) {
      lcd.setCursor(0, r);
      lcd.print(buf);
      strcpy(shown[r], buf);
    }
  }
}

// ---------- 開機自我檢查：每一格依時間順序輪流亮白燈 ----------
void bootLedTest() {
  char buf[20];
  for (uint8_t i = 0; i < NUM_CELLS; i++) {
    strip.clear();
    setCell(i, strip.Color(80, 80, 80));
    strip.show();
    snprintf(buf, sizeof(buf), "%s %s", DAY_NAME[cells[i].wday], SLOT_NAME[cells[i].slot]);
    lcdShow("LED test", buf);
    delay(300);
  }
  strip.clear();
  strip.show();
}

// ---------- 按鈕：短按＝已吃藥，長按 3 秒＝示範模式 ----------
int firstActive() {
  for (uint8_t i = 0; i < NUM_CELLS; i++) if (state[i] == ACTIVE) return i;
  return -1;
}

void onShortPress() {
  Serial.println("[button] short press");
  int a = firstActive();        // 一次只確認最早的那一格
  if (a >= 0) {
    state[a] = TAKEN;
    takenAt[a] = millis();
    beep(150);
  }
}

void onLongPress() {
  Serial.println("[button] long press -> demo next cell");
  demoIdx = (demoIdx + 1) % NUM_CELLS;     // 依時間順序一格一格往下
  state[demoIdx] = ACTIVE;
  activeSince[demoIdx] = millis();
  beep(80);
}

void handleButton() {
  static bool     prev      = HIGH;
  static uint32_t downAt    = 0;
  static bool     longFired = false;
  bool b = digitalRead(BUTTON_PIN);
  uint32_t now = millis();

  if (b == LOW && prev == HIGH) { downAt = now; longFired = false; }
  if (b == LOW && !longFired && now - downAt > 3000) { longFired = true; onLongPress(); }
  if (b == HIGH && prev == LOW && !longFired && now - downAt > 50) onShortPress();
  prev = b;
}

// ---------- 依時間更新每一格的狀態 ----------
void updateSchedule(const tm& t) {
  if (t.tm_yday != lastYday) {            // 換日：全部重設
    for (uint8_t i = 0; i < NUM_CELLS; i++) state[i] = WAITING;
    lastYday = t.tm_yday;
  }
  int nowMin = t.tm_hour * 60 + t.tm_min;
  for (uint8_t i = 0; i < NUM_CELLS; i++) {
    if (cells[i].wday != t.tm_wday || state[i] != WAITING) continue;
    int s = slotMinutes(cells[i].slot);
    if (nowMin >= s && nowMin < s + (int)MISSED_MIN) {
      state[i] = ACTIVE;
      activeSince[i] = millis() - (uint32_t)(nowMin - s) * 60000UL;
    }
  }
}

void checkMissed() {
  for (uint8_t i = 0; i < NUM_CELLS; i++) {
    if (state[i] == ACTIVE && millis() - activeSince[i] > MISSED_MIN * 60000UL) state[i] = MISSED;
  }
}

int recentlyTaken() {
  for (uint8_t i = 0; i < NUM_CELLS; i++)
    if (state[i] == TAKEN && millis() - takenAt[i] < 10000) return i;
  return -1;
}

// 找下一次要吃藥的格子（往後找 7 天）
int nextCell(const tm& t) {
  int nowMin = t.tm_hour * 60 + t.tm_min;
  int best = -1;
  long bestKey = 999999;
  for (uint8_t i = 0; i < NUM_CELLS; i++) {
    int d = (cells[i].wday - t.tm_wday + 7) % 7;
    int s = slotMinutes(cells[i].slot);
    if (d == 0 && (state[i] != WAITING || s <= nowMin)) d = 7;
    long key = (long)d * 1440 + s;
    if (key < bestKey) { bestKey = key; best = i; }
  }
  return best;
}

// ---------- 燈、蜂鳴器、螢幕 ----------
void renderLeds() {
  uint32_t now = millis();
  bool blinkOn = (now / 500) % 2;
  strip.clear();
  for (uint8_t i = 0; i < NUM_CELLS; i++) {
    uint32_t c = 0;
    if (state[i] == ACTIVE && blinkOn)                       c = strip.Color(255, 140, 0); // 黃燈閃：該吃了
    else if (state[i] == TAKEN && now - takenAt[i] < 10000)  c = strip.Color(0, 255, 0);   // 綠燈 10 秒：已吃
    else if (state[i] == MISSED)                             c = strip.Color(120, 0, 0);   // 紅燈：漏吃
    if (c) setCell(i, c);
  }
  strip.show();
}

void renderBuzzer() {
  uint32_t now = millis();
  bool on = (now < beepUntil);
  uint32_t longest = 0;
  bool anyActive = false;
  for (uint8_t i = 0; i < NUM_CELLS; i++) {
    if (state[i] == ACTIVE) {
      anyActive = true;
      longest = max(longest, now - activeSince[i]);
    }
  }
  if (anyActive) {
    if (longest < REMIND_AGAIN_MIN * 60000UL) {
      uint32_t p = now % 10000;                 // 每 10 秒「嗶嗶」兩聲
      on = on || (p < 600 && (p % 300) < 150);
    } else {
      on = on || (now % 3000) < 300;            // 超過 30 分鐘：每 3 秒嗶一聲
    }
  }
  static bool sounding = false;
  if (on && !sounding)      { tone(BUZZER_PIN, BUZZER_FREQ); sounding = true; }
  else if (!on && sounding) { noTone(BUZZER_PIN);            sounding = false; }
}

// 第 1 行：星期 時間 狀態；第 2 行：細節
void renderLcd(bool timeOk, const tm& t) {
  char l1[24], l2[24];
  if (timeOk) snprintf(l1, sizeof(l1), "%s %02d:%02d", DAY_NAME[t.tm_wday], t.tm_hour, t.tm_min);
  else        snprintf(l1, sizeof(l1), "Syncing time");

  int a = firstActive();
  int r = recentlyTaken();
  if (a >= 0) {
    strncat(l1, " TAKE!", sizeof(l1) - strlen(l1) - 1);
    snprintf(l2, sizeof(l2), "%s %s PRESS", DAY_NAME[cells[a].wday], SLOT_NAME[cells[a].slot]);
  } else if (r >= 0) {
    snprintf(l2, sizeof(l2), "Taken. Thanks!");
  } else if (timeOk) {
    int n = nextCell(t);
    strncat(l1, "  Next", sizeof(l1) - strlen(l1) - 1);
    if (n >= 0) {
      uint8_t s = cells[n].slot;
      snprintf(l2, sizeof(l2), "%s %s %02d:%02d", DAY_NAME[cells[n].wday], SLOT_NAME[s], SLOT_HOUR[s], SLOT_MIN[s]);
    } else {
      l2[0] = '\0';
    }
  } else {
    snprintf(l2, sizeof(l2), "Hold 3s = demo");
  }
  lcdShow(l1, l2);
}

// 每 5 秒在序列埠印一次狀態，方便除錯
void printStatus(bool timeOk, const tm& t) {
  static uint32_t last = 0;
  if (millis() - last < 5000) return;
  last = millis();
  if (timeOk) Serial.printf("[time] %s %02d:%02d:%02d  ", DAY_NAME[t.tm_wday], t.tm_hour, t.tm_min, t.tm_sec);
  else        Serial.print("[time] not synced yet  ");
  const char* S = "WATM";   // W=等待 A=該吃 T=已吃 M=漏吃
  for (uint8_t i = 0; i < NUM_CELLS; i++) {
    if (i % NUM_SLOTS == 0) Serial.print(' ');
    Serial.print(S[state[i]]);
  }
  Serial.printf("  button=%s\n", digitalRead(BUTTON_PIN) == LOW ? "PRESSED" : "up");
}

// ---------- 主程式 ----------
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n[0] Pillbox v2 start");
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  noTone(BUZZER_PIN);

  numLeds = buildCells();
  printLedMap();

  strip.updateLength(numLeds);
  strip.begin();
  strip.setBrightness(LED_BRIGHT);
  strip.clear();
  strip.show();

  lcd.init();
  lcd.backlight();

  for (uint8_t i = 0; i < NUM_CELLS; i++) state[i] = WAITING;

  Serial.println("[1] LCD init done, starting LED test");
  bootLedTest();
  Serial.println("[2] LED test done");

  lcdShow("Connecting WiFi", WIFI_SSID);
  Serial.print("[3] Connecting WiFi: ");
  Serial.println(WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  uint32_t st = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - st < 15000) delay(250);
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("[4] WiFi OK, IP = ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("[4] WiFi FAILED (check name/password, must be 2.4GHz)");
  }
  configTzTime("CST-8", "pool.ntp.org", "time.google.com");   // 台灣時間 UTC+8
}

void loop() {
  handleButton();

  struct tm t;
  bool timeOk = getLocalTime(&t, 10);
  if (timeOk) updateSchedule(t);
  checkMissed();
  renderBuzzer();
  printStatus(timeOk, t);

  static uint32_t lastLed = 0, lastLcd = 0;
  if (millis() - lastLed > 50)  { lastLed = millis(); renderLeds(); }
  if (millis() - lastLcd > 250) { lastLcd = millis(); renderLcd(timeOk, t); }
}
