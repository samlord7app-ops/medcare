// =============================================================
//  智慧藥盒 連線版：和「用藥小幫手」App 串接
//  板子：ESP32（Arduino IDE 選 "ESP32 Dev Module"）
//  需要的程式庫（程式庫管理員搜尋安裝）：
//    - Adafruit NeoPixel
//    - LiquidCrystal I2C（作者 Frank de Brabander）
//  （不用另外裝 JSON 程式庫，下面自己寫了一個小的）
//
//  第一次設定：不用改這個檔案。
//    1. 燒錄這個程式
//    2. 用電腦的 Chrome／Edge 打開 App →「設定 → Wi-Fi 智慧藥盒」
//       填 Wi-Fi、每格燈數 → 按「用 USB 寫入藥盒」
//       （或按「複製藥盒設定」，貼到 Arduino 序列埠監控視窗，結尾選 Newline，按 Enter）
//    3. 藥盒自動重開、連上 Wi-Fi，之後在 App 改設定會自己更新
//
//  連起來之後：
//    時間到：那一格黃燈閃、蜂鳴器響（時間、有沒有藥都看 App）
//    短按按鈕：吃了 → 綠燈 10 秒，App 記錄「吃了（實體按鈕）」
//    在 App／通知按「我吃了」→ 藥盒也會停
//    超過 App 設定的漏服時間（預設 30 分）沒吃 → 紅燈
//    上課示範：在 App「設定 → 上課示範模式」按一鍵自動播放，藥盒照 App 跑一輪（燈號巡禮→補藥藍燈→
//              黃燈響→按按鈕變綠→再提醒→紅燈漏服），全部是假的示範，不會記到真的服藥紀錄
//    長按 3 秒：離線示範（沒網路也能用：先跑一次燈號巡禮，下一格變成「該吃了」、響，
//              按按鈕變綠；1 分鐘沒按變紅燈。不會記到 App）
//    長按 8 秒：換 Wi-Fi（例如到學校）：藥盒開一個 Wi-Fi「Pillbox-短名」，手機連上去填新的 Wi-Fi 和密碼
//              （密碼只存在藥盒裡，不會上傳）；插電開機 45 秒還連不上 Wi-Fi，也會自動打開這個設定
//    連不上伺服器時：照上次拿到的時間自己提醒，按下去的會等連上後補送
// =============================================================
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <time.h>
#include <sys/time.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Adafruit_NeoPixel.h>
#include <esp_sleep.h>
#include <driver/rtc_io.h>
#include <driver/gpio.h>

#define FW_VERSION "10"

// ---------- 1. 腳位（和試作版一樣） ----------
#define LED_PIN     26          // 你的板子 IO16 不能用，燈條改接 IO26（跟你的 v2 一樣）
#define BUTTON_PIN  27
#define BUZZER_PIN  25
#define LED_BRIGHT  60          // 0~255，太刺眼就調小
#define BUZZER_FREQ 2700        // 無源蜂鳴器的頻率（Hz）；有源蜂鳴器請看下面 USE_ACTIVE_BUZZER
#define USE_ACTIVE_BUZZER 0     // 改用有源蜂鳴器（例如 TMB12A05）時改成 1
#define PWR_PIN     4           // 省電開關（MOS 開關模組的訊號腳）：醒著才給燈條、螢幕電；沒接模組也沒關係

// ---------- 2. 省電（電池供電時；在 App「設定 → Wi-Fi 智慧藥盒 → 供電方式」選）----------
//  電池：平常深度睡眠（幾乎不耗電），只有這些時候醒來：
//    ・到吃藥時間（連續響 RING_SEC 秒；沒吃就照 App 的「提醒間隔」再醒來響一輪，直到吃了或漏服）
//    ・每一格的時間到（就算睡前那格之前沒藥也會醒來看一下：App 剛加了藥也不會漏）
//    ・每 SLEEP_SYNC_MIN 分鐘醒來一次，跟 App 對一下（改了設定、換日）
//    ・按一下按鈕（吃了、看狀態、補藥時叫醒它亮藍燈）
//  USB 插電：一直醒著，跟之前一樣
const uint32_t SLEEP_SYNC_MIN = 30;     // 睡覺時每幾分鐘醒來跟 App 對一次（App 改了時間、加了藥，最晚這麼久藥盒就知道）
const uint32_t RING_SEC       = 15;     // 時間到：連續響幾秒（按按鈕就停）
const uint32_t REPEAT_MIN     = 5;      // 沒吃：幾分鐘後再響一輪（App 有設定「提醒間隔」就照 App 的）

const uint32_t SYNC_MS          = 10000; // 平常每 10 秒問一次伺服器
const uint32_t SYNC_GUIDE_MS    = 2000;  // 家屬正在補藥（藍燈帶路）時每 2 秒問一次
const uint32_t SYNC_FAST_MS     = 5000;  // 有格子該吃時每 5 秒問一次（App 按了吃了，藥盒很快就停）
const uint32_t SYNC_DEMO_MS     = 1000;  // 上課示範時每 1 秒問一次（按了馬上看得到）
const uint32_t DEMO_REPEAT_SEC  = 20;    // 離線示範：20 秒再響一次
const uint32_t DEMO_MISS_SEC    = 60;    // 離線示範：1 分鐘沒按變紅燈
const uint32_t ONLINE_MS        = 90000; // 超過 90 秒沒拿到伺服器資料 → 改用自己的時間表

// ---------- 以下不用改 ----------
#define MAX_CELLS 49
#define MAX_COLS  7
#define NONE_MIN  -1
const char* DAY_NAME[7] = { "SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT" };

// 資料結構放在最前面：Arduino IDE 會把函式宣告自動插到第一個函式前面，
// 結構要比那裡更早定義，不然會出現「'Layout' has not been declared」
struct Cell { uint8_t wday; uint8_t col; bool on; uint16_t first; uint8_t count; };
struct Layout {
  char     name[8] = "";          // 藥盒短名（App 設定，例如 DAD、ME），螢幕左上角顯示
  bool     battery = false;       // 供電方式：true＝電池（省電睡眠）
  uint8_t  n = 0;
  Cell     cells[MAX_CELLS];
  uint16_t total = 0;
  uint8_t  ncols = 0;
  char     colCode[MAX_COLS][11];
  int16_t  colMin[MAX_COLS];
};
struct SrvState {                 // 伺服器最後一次回覆（存在 RTC 記憶體：睡醒還記得）
  bool     ok;                    // 拿到過資料
  int16_t  yday;                  // 那份資料是哪一天的（一年第幾天）
  int8_t   wd;
  char     st[MAX_CELLS + 1];
  int16_t  pt[MAX_CELLS];
  bool     ring;
  int16_t  grace;
  char     nx[6];
  char     nc[12];
  char     v[24];
  bool     guide;                 // 家屬正在 App 補藥：照 App 亮藍燈帶路
  bool     gBlue[MAX_CELLS];      // 現在要放的格子（藍燈）
  bool     gDone[MAX_CELLS];      // 放好的格子（淡綠）
  int16_t  rp;                    // App 的「提醒間隔」（分鐘）
  int16_t  ct[MAX_COLS];          // 每一欄今天最早可能的吃藥時間（分鐘）：睡覺時照這個醒來看一下
  uint8_t  nct;
  bool     demo;                  // 上課示範中（App 按了「一鍵自動播放」）
  uint8_t  dri, drn, dcd;         // 示範「忘記吃」：第幾次提醒、總共幾次、倒數秒數
  char     ds;                    // 示範到哪一步：W 等藥盒 R 燈號巡禮 G 補藥 A/B 吃藥 M 漏服 E 結束
};

// =============================================================
//  小型 JSON 讀取（只讀不寫；夠用就好）
// =============================================================
static const char* jWs(const char* p) { while (p && (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')) p++; return p; }
// 跳過一個值，回傳它後面的位置
static const char* jSkip(const char* p) {
  p = jWs(p);
  if (!p || !*p) return p;
  if (*p == '"') {
    p++;
    while (*p && *p != '"') { if (*p == '\\' && p[1]) p++; p++; }
    return *p ? p + 1 : p;
  }
  if (*p == '{' || *p == '[') {
    int depth = 0; bool inStr = false;
    for (; *p; p++) {
      if (inStr) { if (*p == '\\' && p[1]) p++; else if (*p == '"') inStr = false; }
      else if (*p == '"') inStr = true;
      else if (*p == '{' || *p == '[') depth++;
      else if (*p == '}' || *p == ']') { if (--depth == 0) return p + 1; }
    }
    return p;
  }
  while (*p && *p != ',' && *p != '}' && *p != ']') p++;
  return p;
}
// 在物件裡找某個 key（只找這一層），回傳值的位置；找不到回傳 NULL
static const char* jGet(const char* obj, const char* key) {
  obj = jWs(obj);
  if (!obj || *obj != '{') return NULL;
  const char* p = obj + 1;
  size_t kl = strlen(key);
  while (true) {
    p = jWs(p);
    if (!*p || *p == '}') return NULL;
    if (*p == ',') { p++; continue; }
    if (*p != '"') return NULL;
    const char* ks = p + 1;
    const char* ke = jSkip(p) - 1;          // 指向 key 的結尾引號
    p = jWs(ke + 1);
    if (*p != ':') return NULL;
    p = jWs(p + 1);
    if ((size_t)(ke - ks) == kl && strncmp(ks, key, kl) == 0) return p;
    p = jSkip(p);
  }
}
static bool jStr(const char* v, char* out, size_t n) {
  if (n) out[0] = 0;
  v = jWs(v);
  if (!v || *v != '"') return false;
  size_t o = 0;
  for (v++; *v && *v != '"'; v++) {
    char c = *v;
    if (c == '\\' && v[1]) {
      v++;
      if (*v == 'n') c = '\n'; else if (*v == 't') c = '\t'; else if (*v == 'r') c = '\r';
      else if (*v == 'u' && v[1] && v[2] && v[3] && v[4]) {
        char hex[5] = { v[1], v[2], v[3], v[4], 0 };
        unsigned cp = strtoul(hex, NULL, 16);
        v += 4;
        char buf[3]; int k = 0;   // 轉成 UTF-8（Wi-Fi 名稱可能有中文）
        if (cp < 0x80) buf[k++] = (char)cp;
        else if (cp < 0x800) { buf[k++] = 0xC0 | (cp >> 6); buf[k++] = 0x80 | (cp & 0x3F); }
        else { buf[k++] = 0xE0 | (cp >> 12); buf[k++] = 0x80 | ((cp >> 6) & 0x3F); buf[k++] = 0x80 | (cp & 0x3F); }
        for (int i = 0; i < k && o + 1 < n; i++) out[o++] = buf[i];
        continue;
      } else c = *v;
    }
    if (o + 1 < n) out[o++] = c;
  }
  if (n) out[o] = 0;
  return true;
}
static long jNum(const char* v, long def) {
  v = jWs(v);
  if (!v || !(*v == '-' || (*v >= '0' && *v <= '9'))) return def;
  return strtol(v, NULL, 10);
}
static const char* jArr(const char* v) {     // 陣列第一個元素；空陣列或不是陣列 → NULL
  v = jWs(v);
  if (!v || *v != '[') return NULL;
  const char* p = jWs(v + 1);
  return *p == ']' ? NULL : p;
}
static const char* jNext(const char* p) {    // 下一個元素；沒有了 → NULL
  p = jWs(jSkip(p));
  if (p && *p == ',') return jWs(p + 1);
  return NULL;
}

// =============================================================
//  資料
// =============================================================


Layout   lay;                     // 目前用的配置
Layout   newLay;                  // 網路那邊收到的新配置（主程式換上去）
volatile bool newLayReady = false;
String   newLayJson;
RTC_DATA_ATTR SrvState srv;       // 睡醒還記得
RTC_DATA_ATTR uint32_t lastSyncEp; // 最後一次跟伺服器對到的時間（epoch 秒）
uint32_t srvAtMs = 0;             // 這次醒來後最後一次拿到資料（millis，0＝還沒）
SemaphoreHandle_t mtx;

char cfgSsid[64] = "", cfgPass[64] = "", cfgUrl[128] = "", cfgTok[64] = "";
bool hasCfg = false;
// 記得的 Wi-Fi：第 0 個是 App 用 USB 寫進來的，後面是在藥盒上設定的（最新的在前面），連不上就輪流試
#define MAX_NETS 4
char netSsid[MAX_NETS][33];
char netPass[MAX_NETS][65];
int  netN = 0, netIdx = 0;
bool netNew = false;              // 剛在藥盒上設定新的 Wi-Fi：先試它
bool portalOn = false;            // 正在「在藥盒上設定 Wi-Fi」
char apName[24] = "", apPass[9] = "";

// 每一格在本機的狀態
RTC_DATA_ATTR uint32_t takenEp[MAX_CELLS];  // 這台藥盒按下「吃了」的時間（epoch 秒，0＝沒有）
uint32_t activeSince[MAX_CELLS];  // 開始「該吃了」的時間（millis）
uint32_t demoSinceEp[MAX_CELLS];  // 示範：開始的時間（epoch 秒）
int32_t  ringRound[MAX_CELLS];    // 這一格現在響到第幾輪（-1＝還沒響）
uint32_t ringFromMs[MAX_CELLS];   // 這一輪開始響的時間（millis）
bool     demo[MAX_CELLS];         // 離線示範（長按 3 秒）
uint32_t demoTakenEp[MAX_CELLS];  // 離線示範按了「吃了」的時間（跟真的紀錄分開，不會讓真的那一格看起來吃過）
RTC_DATA_ATTR bool pending[MAX_CELLS];      // 還沒送到伺服器的「吃了」（睡醒後補送）
RTC_DATA_ATTR int  lastYday;
uint32_t wakeMs = 0;              // 這次醒來的時間
bool     wakeByButton = false;    // 是按按鈕叫醒的
bool     coldBoot = true;         // 插電／重開（不是睡醒）
bool     btnWakeHeld = false;     // 按按鈕叫醒，按鈕還按著
bool     btnWakeTap = false;      // 按按鈕叫醒，已經放開（當成短按）
uint32_t nowEp() { return (uint32_t)time(nullptr); }
bool     greenNow(int i) { return takenEp[i] && nowEp() - takenEp[i] < 10; }   // 剛按吃了：綠燈 10 秒
int      demoIdx = -1;
volatile bool demoPress = false;  // 上課示範時按了按鈕：送給伺服器（只算示範，不記到真的紀錄）
uint32_t demoPressMs = 0;
uint32_t demoRingUntil = 0;       // 示範：響到什麼時候（millis）
uint32_t demoCdAt = 0;            // 示範：倒數是什麼時候拿到的         // 示範時按下的時間（伺服器回覆前先讓燈變綠、停止響）
bool     tourDone = false;        // 離線示範：開機後第一次先跑燈號巡禮
uint32_t beepUntil = 0;
volatile bool netBusy = false;
volatile int  lastHttp = 0;       // 最後一次連伺服器的結果（200＝正常）

Preferences prefs;
Adafruit_NeoPixel strip(1, LED_PIN, NEO_GRB + NEO_KHZ800);
LiquidCrystal_I2C* lcd = nullptr;

// 把 box 物件（App 或伺服器送來的）讀成 Layout
bool parseLayout(const char* box, Layout& L) {
  if (!box) return false;
  L.n = 0; L.total = 0; L.ncols = 0;
  jStr(jGet(box, "name"), L.name, sizeof(L.name));
  char pw[10] = "";
  jStr(jGet(box, "power"), pw, sizeof(pw));
  L.battery = strcmp(pw, "usb") != 0;     // 沒寫就當電池（省電）
  for (const char* c = jArr(jGet(box, "cells")); c && L.n < MAX_CELLS; c = jNext(c)) {
    // [星期, 第幾欄, 開／關, 第一顆燈, 幾顆燈]
    const char* e = jArr(c); if (!e) continue;
    long w = jNum(e, -1); e = jNext(e); if (!e) continue;
    long col = jNum(e, -1); e = jNext(e); if (!e) continue;
    long on = jNum(e, 0); e = jNext(e); if (!e) continue;
    long first = jNum(e, -1); e = jNext(e); if (!e) continue;
    long cnt = jNum(e, 0);
    if (w < 0 || w > 6 || col < 0 || col >= MAX_COLS || first < 0 || first > 1000 || cnt < 1 || cnt > 8) continue;
    L.cells[L.n++] = { (uint8_t)w, (uint8_t)col, on != 0, (uint16_t)first, (uint8_t)cnt };
    if (first + cnt > L.total) L.total = first + cnt;
  }
  long tot = jNum(jGet(box, "total"), 0);
  if (tot > L.total && tot <= 1000) L.total = tot;
  for (const char* c = jArr(jGet(box, "cols")); c && L.ncols < MAX_COLS; c = jNext(c)) {
    jStr(jGet(c, "c"), L.colCode[L.ncols], sizeof(L.colCode[0]));
    L.colMin[L.ncols] = (int16_t)jNum(jGet(c, "t"), NONE_MIN);
    L.ncols++;
  }
  return L.n > 0;
}
// 從 JSON 文字裡切出某個值（給存到 NVS 用）
String jSlice(const char* v) { if (!v) return ""; const char* e = jSkip(v); return String(v).substring(0, e - v); }

const char* colName(uint8_t col) {
  static char buf[8];
  if (col < lay.ncols && lay.colCode[col][0]) return lay.colCode[col];
  snprintf(buf, sizeof(buf), "Slot%d", col + 1);
  return buf;
}

// =============================================================
//  設定（存在 ESP32 的 NVS，拔電也記得）
// =============================================================
void loadConfig() {
  prefs.begin("pbx", true);
  strlcpy(cfgSsid, prefs.getString("ssid", "").c_str(), sizeof(cfgSsid));
  strlcpy(cfgPass, prefs.getString("pass", "").c_str(), sizeof(cfgPass));
  strlcpy(cfgUrl,  prefs.getString("url", "").c_str(),  sizeof(cfgUrl));
  strlcpy(cfgTok,  prefs.getString("tok", "").c_str(),  sizeof(cfgTok));
  size_t n = prefs.getBytesLength("box");
  String v = prefs.getString("v", "");
  String box;
  if (n > 0 && n < 20000) {
    char* buf = (char*)malloc(n + 1);
    if (buf) { prefs.getBytes("box", buf, n); buf[n] = 0; box = buf; free(buf); }
  }
  prefs.end();
  // 記得的 Wi-Fi
  netN = 0;
  if (cfgSsid[0]) { strlcpy(netSsid[netN], cfgSsid, 33); strlcpy(netPass[netN], cfgPass, 65); netN++; }
  prefs.begin("pbx", true);
  for (int k = 1; k <= MAX_NETS - 1 && netN < MAX_NETS; k++) {
    char ks[4], kp[4]; snprintf(ks, 4, "w%ds", k); snprintf(kp, 4, "w%dp", k);
    String ss = prefs.getString(ks, ""); if (!ss.length()) continue;
    strlcpy(netSsid[netN], ss.c_str(), 33); strlcpy(netPass[netN], prefs.getString(kp, "").c_str(), 65); netN++;
  }
  netNew = prefs.getBool("wnew", false);
  int last = prefs.getInt("wlast", 0);
  prefs.end();
  netIdx = netNew && netN > (cfgSsid[0] ? 1 : 0) ? (cfgSsid[0] ? 1 : 0) : (last < netN ? last : 0);
  hasCfg = netN > 0 && parseLayout(box.c_str(), lay);
  strlcpy(srv.v, v.c_str(), sizeof(srv.v));
}
void saveBox(const String& boxJson, const char* v) {
  prefs.begin("pbx", false);
  prefs.putBytes("box", boxJson.c_str(), boxJson.length());
  prefs.putString("v", v ? v : "");
  prefs.end();
}

// App 用 USB 送來一行：PBX{"wifi":{...},"server":{...},"box":{...}}
void handleConfigLine(const String& line) {
  const char* j = line.c_str() + 3;
  Layout test;
  char ssid[64], pass[64], url[128], tok[64];
  const char* wifi = jGet(j, "wifi");
  const char* server = jGet(j, "server");
  const char* box = jGet(j, "box");
  if (!wifi || !jStr(jGet(wifi, "ssid"), ssid, sizeof(ssid)) || !ssid[0]) { Serial.println("PBX-ERR no wifi ssid"); return; }
  jStr(jGet(wifi, "password"), pass, sizeof(pass));
  url[0] = tok[0] = 0;
  if (server) { jStr(jGet(server, "url"), url, sizeof(url)); jStr(jGet(server, "token"), tok, sizeof(tok)); }
  if (!parseLayout(box, test)) { Serial.println("PBX-ERR bad box layout"); return; }
  prefs.begin("pbx", false);
  prefs.putString("ssid", ssid);
  prefs.putString("pass", pass);
  prefs.putString("url", url);
  prefs.putString("tok", tok);
  prefs.end();
  saveBox(jSlice(box), "usb");
  Serial.printf("PBX-OK cells=%d leds=%d server=%s name=%s\n", test.n, test.total, url[0] ? "yes" : "no", test.name);
  if (lcd) { lcd->clear(); lcd->setCursor(0, 0); lcd->print("Setup saved!"); lcd->setCursor(0, 1); lcd->print("Box: "); lcd->print(test.name); }
  delay(800);
  ESP.restart();
}

// 讀序列埠（開機等 Wi-Fi 時也會呼叫，App 才能隨時寫入設定）
void pollSerial() {
  static String buf;
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      buf.trim();
      // App 寫入前會先問：藥盒回報自己是誰的（短名），App 發現不是同一個人會再確認一次
      if (buf == "PBX?") Serial.printf("PBX-HELLO fw=%s cfg=%d cells=%d name=%s\n", FW_VERSION, hasCfg ? 1 : 0, lay.n, hasCfg ? lay.name : "");
      else if (buf.startsWith("PBX{")) handleConfigLine(buf);
      else if (buf.length()) Serial.println("PBX-ERR unknown command");
      buf = "";
    } else if (buf.length() < 16000) buf += c;
  }
}

// =============================================================
//  連伺服器（另一個核心在跑，不會卡住燈和蜂鳴器）
// =============================================================
// 讀伺服器回覆：今天每一格的狀態、時間；有新配置就一起收下
void applySync(const String& body) {
  const char* j = body.c_str();
  if (!jGet(j, "ok")) return;
  long ep = jNum(jGet(j, "ep"), 0);
  struct tm t;
  // 時間還沒對到、或差超過 20 秒（睡覺時時鐘會慢慢跑掉）→ 用伺服器的時間
  if (ep > 1700000000 && (!getLocalTime(&t, 0) || labs((long)ep - (long)time(nullptr)) > 20)) {
    struct timeval tv = { (time_t)ep, 0 };
    settimeofday(&tv, NULL);
  }
  const char* box = jGet(j, "box");
  if (box) {
    if (parseLayout(box, newLay)) {
      newLayJson = jSlice(box);
      newLayReady = true;
    }
  }
  xSemaphoreTake(mtx, portMAX_DELAY);
  srv.ok = true;
  srvAtMs = millis() ? millis() : 1;
  lastSyncEp = nowEp();
  srv.wd = (int8_t)jNum(jGet(j, "wd"), -1);
  if (getLocalTime(&t, 0)) srv.yday = t.tm_yday;
  jStr(jGet(j, "st"), srv.st, sizeof(srv.st));
  int i = 0;
  for (const char* p = jArr(jGet(j, "pt")); p && i < MAX_CELLS; p = jNext(p)) srv.pt[i++] = (int16_t)jNum(p, NONE_MIN);
  for (; i < MAX_CELLS; i++) srv.pt[i] = NONE_MIN;
  srv.ring = jNum(jGet(j, "ring"), 0) != 0;
  srv.guide = jNum(jGet(j, "gd"), 0) != 0;
  srv.demo = jNum(jGet(j, "dm"), 0) != 0;
  { char ds[4] = ""; jStr(jGet(j, "ds"), ds, sizeof(ds)); srv.ds = ds[0]; }
  srv.dri = jNum(jGet(j, "ri"), 0);
  srv.drn = jNum(jGet(j, "rn"), 2);
  srv.dcd = jNum(jGet(j, "cd"), 0);
  if (srv.demo) {                                      // 示範要響：藥盒自己計時響滿（網路慢也不會中途停）
    int rl = jNum(jGet(j, "rl"), 0);
    demoRingUntil = rl > 0 ? millis() + rl * 1000UL : 0;
    demoCdAt = millis();
  }
  for (int k = 0; k < MAX_CELLS; k++) { srv.gBlue[k] = false; srv.gDone[k] = false; }
  for (const char* p = jArr(jGet(j, "gb")); p; p = jNext(p)) { long id = jNum(p, -1); if (id >= 0 && id < MAX_CELLS) srv.gBlue[id] = true; }
  for (const char* p = jArr(jGet(j, "gg")); p; p = jNext(p)) { long id = jNum(p, -1); if (id >= 0 && id < MAX_CELLS) srv.gDone[id] = true; }
  srv.grace = (int16_t)jNum(jGet(j, "gr"), 30);
  srv.rp = (int16_t)jNum(jGet(j, "rp"), REPEAT_MIN);
  srv.nct = 0;
  for (const char* p = jArr(jGet(j, "ct")); p && srv.nct < MAX_COLS; p = jNext(p)) srv.ct[srv.nct++] = (int16_t)jNum(p, NONE_MIN);
  jStr(jGet(j, "nx"), srv.nx, sizeof(srv.nx));
  jStr(jGet(j, "nc"), srv.nc, sizeof(srv.nc));
  char v[24];
  if (jStr(jGet(j, "v"), v, sizeof(v)) && box) strlcpy(srv.v, v, sizeof(srv.v));
  xSemaphoreGive(mtx);
}

int httpCall(const char* path, const String& body, String& out) {
  String url = String(cfgUrl) + path + "?t=" + cfgTok + "&fw=" FW_VERSION "&v=" + srv.v + "&ps=" + (lay.battery ? String((int)SLEEP_SYNC_MIN) : String("0"));
  HTTPClient http;
  WiFiClientSecure tls;
  WiFiClient plain;
  bool https = url.startsWith("https://");
  if (https) { tls.setInsecure(); http.begin(tls, url); } else http.begin(plain, url);
  http.setTimeout(20000);                     // Render 剛睡醒要等比較久
  int code;
  if (body.length()) { http.addHeader("Content-Type", "application/json"); code = http.POST(body); }
  else code = http.GET();
  if (code == 200) out = http.getString();
  http.end();
  return code;
}

void netTask(void*) {
  uint32_t lastSync = 0;
  uint32_t retryAt = 0;
  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(200));
    if (!cfgUrl[0] || !cfgTok[0]) continue;            // 沒有伺服器：單機模式
    if (WiFi.status() != WL_CONNECTED) continue;
    if (millis() < retryAt) continue;
    // 有沒送出去的「吃了」→ 先送
    String cells;
    xSemaphoreTake(mtx, portMAX_DELAY);
    for (int i = 0; i < lay.n; i++) if (pending[i]) { if (cells.length()) cells += ","; cells += i; }
    bool anyA = false;
    for (int i = 0; i < lay.n; i++) if (activeSince[i]) anyA = true;
    xSemaphoreGive(mtx);
    String out;
    if (demoPress) {                                   // 上課示範時按的：告訴伺服器（不會記到真的服藥紀錄）
      netBusy = true;
      int code = httpCall("/api/dev/press", "{\"demo\":1}", out);
      netBusy = false;
      lastHttp = code;
      if (code == 200) { demoPress = false; applySync(out); lastSync = millis(); Serial.println("[demo] press sent"); }
      else { Serial.printf("[demo] press failed (%d)\n", code); retryAt = millis() + 2000; }
      continue;
    }
    if (cells.length()) {
      netBusy = true;
      int code = httpCall("/api/dev/press", "{\"cells\":[" + cells + "]}", out);
      netBusy = false;
      lastHttp = code;
      if (code == 200) {
        xSemaphoreTake(mtx, portMAX_DELAY);
        for (int i = 0; i < lay.n; i++) pending[i] = false;
        xSemaphoreGive(mtx);
        applySync(out);
        lastSync = millis();
        Serial.printf("[net] press sent: %s\n", cells.c_str());
      } else { Serial.printf("[net] press failed (%d), retry later\n", code); retryAt = millis() + 15000; }
      continue;
    }
    if (lastSync && millis() - lastSync < (srv.demo ? SYNC_DEMO_MS : srv.guide ? SYNC_GUIDE_MS : anyA ? SYNC_FAST_MS : SYNC_MS)) continue;
    netBusy = true;
    int code = httpCall("/api/dev/sync", "", out);
    netBusy = false;
    lastHttp = code;
    if (code == 200) { applySync(out); lastSync = millis(); }
    else {
      Serial.printf("[net] sync failed (%d)%s\n", code, code == 401 ? " -> token wrong, write setup again from the app" : "");
      retryAt = millis() + (code == 401 ? 60000 : srv.demo ? 2000 : 15000);
      lastSync = millis();
    }
  }
}

// =============================================================
//  每一格現在是什麼狀態
//  E＝不亮 W＝還沒到 A＝該吃了 T＝吃了 M＝漏服
// =============================================================
bool online() { return srvAtMs && millis() - srvAtMs < ONLINE_MS; }
// 補藥帶路模式：伺服器 20 秒內有說「正在補藥」才算（App 關掉、斷線就自動回到平常）
bool guiding() { return srv.guide && srvAtMs && millis() - srvAtMs < 20000; }
// 上課示範：伺服器 15 秒內有說「正在示範」才算（App 結束示範、斷線就自動回到真的狀態）
bool demoOn() { return srv.demo && srvAtMs && millis() - srvAtMs < 15000; }
bool demoJustPressed() { return demoPressMs && millis() - demoPressMs < 4000; }
bool syncedThisWake();
bool srvToday(const tm& t) { return srv.ok && srv.yday == t.tm_yday && srv.wd == t.tm_wday; }

char cellState(int i, const tm& t, bool timeOk) {
  const Cell& c = lay.cells[i];
  if (demoOn()) {                                      // 上課示範：照伺服器的示範畫面（不管是哪一天的格子）
    char s = i < (int)strlen(srv.st) ? srv.st[i] : 'E';
    if (s == 'A' && demoJustPressed()) s = 'T';        // 剛按：伺服器回覆前先變綠
    return s;
  }
  if (demo[i]) {                                       // 離線示範：按了綠 10 秒；1 分鐘沒按紅燈 30 秒；之後回到真的狀態
    uint32_t n = nowEp();
    if (demoTakenEp[i] && n - demoTakenEp[i] < 10) return 'T';
    if (!demoTakenEp[i] && n - demoSinceEp[i] < DEMO_MISS_SEC) return 'A';
    if (!demoTakenEp[i] && n - demoSinceEp[i] < DEMO_MISS_SEC + 30) return 'M';
    demo[i] = false; demoTakenEp[i] = 0;
  }
  if (!c.on || !timeOk || c.wday != t.tm_wday) return 'E';
  char base;
  // 最後拿到的是示範畫面（示範中斷線）→ 不用它，照自己的時間表
  if (online() && srvToday(t) && !srv.demo && i < (int)strlen(srv.st)) {
    base = srv.st[i];
  } else {
    // 連不上伺服器（或剛睡醒還沒對）：今天拿到過時間就照伺服器給的；沒有就照每欄的時間
    int tm_ = srvToday(t) ? srv.pt[i] : (c.col < lay.ncols ? lay.colMin[c.col] : NONE_MIN);
    if (tm_ < 0) return 'E';
    int nowMin = t.tm_hour * 60 + t.tm_min;
    base = nowMin < tm_ ? 'W' : nowMin < tm_ + srv.grace ? 'A' : 'M';
    if (srvToday(t) && !srv.demo && i < (int)strlen(srv.st) && (srv.st[i] == 'T' || srv.st[i] == 'M')) base = srv.st[i];
  }
  if (takenEp[i] && base != 'E') return 'T';
  return base;
}

// =============================================================
//  燈、蜂鳴器、螢幕
// =============================================================
void setCell(int i, uint32_t c) {
  for (int k = 0; k < lay.cells[i].count; k++) strip.setPixelColor(lay.cells[i].first + k, c);
}

void bootLedTest() {
  for (int i = 0; i < lay.n; i++) {
    strip.clear();
    setCell(i, strip.Color(80, 80, 80));
    strip.show();
    pollSerial();
    delay(lay.n > 16 ? 120 : 300);
  }
  strip.clear();
  strip.show();
}

void lcdShow(const char* line1, const char* line2) {
  static char shown[2][17] = { "", "" };
  if (!lcd) return;
  const char* lines[2] = { line1, line2 };
  for (uint8_t r = 0; r < 2; r++) {
    char buf[17];
    snprintf(buf, sizeof(buf), "%-16.16s", lines[r]);
    if (strcmp(buf, shown[r]) != 0) { lcd->setCursor(0, r); lcd->print(buf); strcpy(shown[r], buf); }
  }
}

void beep(uint16_t ms) { beepUntil = millis() + ms; }
bool ringingNow();
void buzzer(bool on) {
  static bool sounding = false;
  if (on == sounding) return;
  sounding = on;
#if USE_ACTIVE_BUZZER
  digitalWrite(BUZZER_PIN, on ? HIGH : LOW);
#else
  if (on) tone(BUZZER_PIN, BUZZER_FREQ); else noTone(BUZZER_PIN);
#endif
}
// 響的時候每 250 毫秒換一次音高（無源蜂鳴器）：比單一長音更像鬧鐘
void buzzerWarble() {
#if !USE_ACTIVE_BUZZER
  static uint32_t last = 0; static bool hi = false;
  if (!ringingNow() || millis() - last < 250) return;
  last = millis(); hi = !hi;
  tone(BUZZER_PIN, hi ? BUZZER_FREQ : BUZZER_FREQ - 500);
#endif
}

char states[MAX_CELLS];

// 燈號巡禮的一個畫面：照燈條順序（第幾顆燈）一格一格亮過去，後面拖兩格淡的
void tourFrame(uint32_t now) {
  if (!lay.n) return;
  int k = (now / 180) % lay.n;                         // 現在跑到燈條上第 k 格
  for (int back = 2; back >= 0; back--) {
    int want = (k - back + lay.n) % lay.n;
    // 找燈條上排第 want 的格子（照 first 由小到大）
    for (int i = 0; i < lay.n; i++) {
      int rank = 0;
      for (int j = 0; j < lay.n; j++) if (lay.cells[j].first < lay.cells[i].first) rank++;
      if (rank != want) continue;
      uint8_t lv = back == 0 ? 255 : back == 1 ? 70 : 20;
      setCell(i, strip.Color(0, lv, lv));
    }
  }
}

void renderLeds() {
  uint32_t now = millis();
  bool blinkOn = (now / 500) % 2;
  strip.clear();
  if (demoOn() && (srv.ds == 'R' || srv.ds == 'W')) {  // 示範：燈號巡禮（照燈條的順序一格一格跑；W＝剛開始，先全暗）
    if (srv.ds == 'R') tourFrame(now);
    strip.show();
    return;
  }
  if (guiding()) {                                     // 補藥：要放的格子藍燈閃、放好的淡綠
    for (int i = 0; i < lay.n; i++) {
      if (srv.gBlue[i]) setCell(i, blinkOn ? strip.Color(0, 80, 255) : strip.Color(0, 20, 70));
      else if (srv.gDone[i]) setCell(i, strip.Color(0, 40, 0));
    }
    strip.show();
    return;
  }
  for (int i = 0; i < lay.n; i++) {
    uint32_t c = 0;
    char s = states[i];
    if (s == 'A' && blinkOn)                                   c = strip.Color(255, 140, 0); // 黃燈閃：該吃了
    else if (s == 'T' && (greenNow(i) || demoOn() || demo[i])) c = strip.Color(0, 255, 0);  // 綠燈 10 秒：吃了（示範時一直亮）
    else if (s == 'M')                                         c = strip.Color(120, 0, 0);   // 紅燈：漏服
    if (c) setCell(i, c);
  }
  strip.show();
}

// 提醒間隔（分鐘）：照 App 的設定，最少 2 分鐘
uint32_t repeatSec() { int r = srv.rp > 0 ? srv.rp : REPEAT_MIN; return (uint32_t)max(2, r) * 60; }
uint32_t repeatSecOf(int i) { return demo[i] ? DEMO_REPEAT_SEC : repeatSec(); }   // 離線示範：20 秒再響
// 這一格今天的吃藥時間（epoch 秒；示範用按下的時間）；0＝不知道
uint32_t dueEpOf(int i, const tm& t) {
  if (demo[i]) return demoSinceEp[i];
  int m = srvToday(t) ? srv.pt[i] : lay.colMin[lay.cells[i].col];
  if (m < 0) return 0;
  uint32_t now = nowEp();
  return now - ((t.tm_hour * 60 + t.tm_min) * 60 + t.tm_sec) + m * 60;
}
// 現在第幾輪：吃藥時間開始算，每「提醒間隔」一輪（第 0 輪＝時間剛到）
int32_t roundOf(int i, const tm& t) {
  uint32_t due = dueEpOf(i, t), now = nowEp();
  if (!due || now < due) return 0;
  return (int32_t)((now - due) / repeatSecOf(i));
}
// 更新每一格「這一輪從什麼時候開始響」：進入新的一輪（或剛醒來）就從現在起響 RING_SEC 秒
void updateRings(const tm& t) {
  for (int i = 0; i < lay.n; i++) {
    if (states[i] != 'A') { ringRound[i] = -1; continue; }
    int32_t k = roundOf(i, t);
    if (k != ringRound[i]) { ringRound[i] = k; ringFromMs[i] = millis(); }
  }
}
bool ringingNow() {
  if (demoOn()) return demoRingUntil && (int32_t)(demoRingUntil - millis()) > 0 && !demoJustPressed();   // 示範：每一輪響滿 15 秒
  for (int i = 0; i < lay.n; i++) {
    if (states[i] != 'A' || ringRound[i] < 0) continue;
    // 在 App 按了「等一下（延後）」→ 只亮燈不響；示範和離線時照響
    if (!(demo[i] || !online() || srv.demo || srv.ring)) continue;
    if (millis() - ringFromMs[i] < RING_SEC * 1000UL) return true;
  }
  return false;
}

void renderBuzzer() {
  uint32_t now = millis();
  bool on = now < beepUntil;
  if (guiding()) { buzzer(on); return; }               // 補藥時不響
  // 時間到：連續響 RING_SEC 秒（兩個音高交替，比較像鬧鐘、比較聽得到），按按鈕就停
  if (ringingNow()) on = true;
  buzzer(on);
}

// 第 1 行：藥盒短名 星期 時間（例：DAD SAT 12:30）；第 2 行：現在要做什麼
void renderLcd(bool timeOk, const tm& t) {
  char l1[24], l2[24];
  if (!hasCfg) { lcdShow("Need setup", "Use app via USB"); return; }
  const char* nm = lay.name[0] ? lay.name : "BOX";
  if (portalOn) {                                      // 設定 Wi-Fi：手機連藥盒的 Wi-Fi，密碼看這裡
    snprintf(l1, sizeof(l1), "WiFi setup");
    if ((millis() / 2500) % 2) snprintf(l2, sizeof(l2), "%s", apName);
    else snprintf(l2, sizeof(l2), "PW %s", apPass);
    lcdShow(l1, l2);
    return;
  }
  if (demoOn() && srv.ds != 'G') {                     // 上課示範：第 1 行 DEMO 星期 時間
    if (timeOk) snprintf(l1, sizeof(l1), "DEMO %s %02d:%02d", DAY_NAME[t.tm_wday], t.tm_hour, t.tm_min);
    else snprintf(l1, sizeof(l1), "DEMO %s", nm);
    int a = -1, tk = -1, ms = -1;
    for (int i = 0; i < lay.n; i++) { if (states[i] == 'A' && a < 0) a = i; if (states[i] == 'M' && ms < 0) ms = i; if (states[i] == 'T') tk = i; }
    if (srv.ds == 'W') snprintf(l2, sizeof(l2), "Demo starting..");
    else if (srv.ds == 'R') snprintf(l2, sizeof(l2), "LED map tour");
    else if (srv.ds == 'E') snprintf(l2, sizeof(l2), "Demo finished");
    else if (srv.ds == 'B' && a >= 0) {                // 示範忘記吃：第幾次提醒、倒數
      int left = max(0, (int)srv.dcd - (int)((millis() - demoCdAt) / 1000));
      if (ringingNow()) snprintf(l2, sizeof(l2), "TAKE! %s %d/%d", colName(lay.cells[a].col), srv.dri, srv.drn);
      else snprintf(l2, sizeof(l2), "Not taken %d/%d %ds", srv.dri, srv.drn, left);   // 第 k 次提醒未服用
    }
    else if (a >= 0) snprintf(l2, sizeof(l2), "TAKE! %s", colName(lay.cells[a].col));
    else if (ms >= 0) snprintf(l2, sizeof(l2), "MISSED! %s", colName(lay.cells[ms].col));
    else if (tk >= 0) snprintf(l2, sizeof(l2), "Taken. Thanks!");
    else snprintf(l2, sizeof(l2), "Demo");
    lcdShow(l1, l2);
    return;
  }
  if (guiding()) {                                     // 補藥帶路：第 1 行 DAD REFILL，第 2 行要放哪一格
    int b = -1;
    for (int i = 0; i < lay.n; i++) if (srv.gBlue[i]) { b = i; break; }
    snprintf(l1, sizeof(l1), "%s REFILL", nm);
    if (b >= 0) snprintf(l2, sizeof(l2), "Put: %s %s", DAY_NAME[lay.cells[b].wday], colName(lay.cells[b].col));
    else snprintf(l2, sizeof(l2), "Refill done");
    lcdShow(l1, l2);
    return;
  }
  if (timeOk) snprintf(l1, sizeof(l1), "%s %s %02d:%02d", nm, DAY_NAME[t.tm_wday], t.tm_hour, t.tm_min);
  else        snprintf(l1, sizeof(l1), "%s %s", nm, WiFi.status() == WL_CONNECTED ? "Sync time" : "No WiFi");
  int a = -1, r = -1;
  uint32_t now = millis();
  for (int i = 0; i < lay.n; i++) {
    if (a < 0 && states[i] == 'A') a = i;
    if (r < 0 && states[i] == 'T' && greenNow(i)) r = i;
  }
  if (a >= 0) {
    if (timeOk && lay.cells[a].wday == t.tm_wday) snprintf(l2, sizeof(l2), "TAKE! %s", colName(lay.cells[a].col));
    else snprintf(l2, sizeof(l2), "TAKE! %s %s", DAY_NAME[lay.cells[a].wday], colName(lay.cells[a].col));
  } else if (r >= 0) {
    snprintf(l2, sizeof(l2), "Taken. Thanks!");
  } else if (online() && srv.nx[0]) {
    snprintf(l2, sizeof(l2), "Next %s %s", srv.nx, srv.nc);
  } else if (timeOk) {
    // 自己找今天下一格
    int best = -1, bestMin = 9999, nowMin = t.tm_hour * 60 + t.tm_min;
    for (int i = 0; i < lay.n; i++) {
      if (states[i] != 'W') continue;
      int m = (srv.ok && srv.wd == t.tm_wday) ? srv.pt[i] : lay.colMin[lay.cells[i].col];
      if (m >= nowMin && m < bestMin) { bestMin = m; best = i; }
    }
    if (best >= 0) snprintf(l2, sizeof(l2), "Next %02d:%02d %s", bestMin / 60, bestMin % 60, colName(lay.cells[best].col));
    else snprintf(l2, sizeof(l2), "No more today");
  } else {
    snprintf(l2, sizeof(l2), WiFi.status() == WL_CONNECTED ? "Hold 3s = demo" : "Hold 8s = WiFi");
  }
  // 右下角：* 表示連不上伺服器（照自己的時間表提醒）
  if (cfgUrl[0] && !online()) { size_t n = strlen(l2); while (n < 15) l2[n++] = ' '; l2[15] = '*'; l2[16] = 0; }
  lcdShow(l1, l2);
}

// =============================================================
//  按鈕：短按＝吃了，長按 3 秒＝示範模式
// =============================================================
void onShortPress() {
  Serial.println("[button] short press");
  if (demoOn()) {                                      // 上課示範：只告訴伺服器「示範按了」，不記到真的服藥紀錄
    bool anyA = false;
    for (int i = 0; i < lay.n; i++) if (states[i] == 'A') anyA = true;
    if (anyA && srv.ds == 'A') { demoPress = true; demoPressMs = millis(); beep(150); }   // 再提醒那一步（示範忘記吃）按了不算
    return;
  }
  bool any = false;
  xSemaphoreTake(mtx, portMAX_DELAY);
  for (int i = 0; i < lay.n; i++) {
    if (states[i] != 'A') continue;
    if (demo[i]) demoTakenEp[i] = nowEp();             // 離線示範：不送 App、不記成真的吃了
    else { takenEp[i] = nowEp(); pending[i] = true; }
    states[i] = 'T';
    any = true;
  }
  xSemaphoreGive(mtx);
  if (any) beep(150);
}
void onLongPress() {
  Serial.println("[button] long press -> demo next cell");
  if (!lay.n || demoOn()) return;                      // App 正在示範：不用離線示範
  if (!tourDone) {                                     // 第一次：先跑一圈燈號巡禮（約 n × 0.18 秒）
    tourDone = true;
    buzzer(false);
    for (uint32_t t0 = millis(); millis() - t0 < (uint32_t)lay.n * 180 + 200; ) { strip.clear(); tourFrame(millis() - t0); strip.show(); pollSerial(); delay(30); }
    strip.clear(); strip.show();
  }
  for (int k = 0; k < lay.n; k++) {          // 下一個開著的格子
    demoIdx = (demoIdx + 1) % lay.n;
    if (lay.cells[demoIdx].on) break;
  }
  demo[demoIdx] = true;
  demoSinceEp[demoIdx] = nowEp();
  demoTakenEp[demoIdx] = 0;
  ringRound[demoIdx] = -1;
  beep(80);
}
// =============================================================
//  Wi-Fi：輪流試記得的網路；在藥盒上設定新的 Wi-Fi（不用電腦）
// =============================================================
uint32_t lastWifiTry = 0;
void wifiTry() {
  if (!netN) return;
  lastWifiTry = millis();
  Serial.printf("[wifi] trying %s\n", netSsid[netIdx]);
  WiFi.begin(netSsid[netIdx], netPass[netIdx]);
}
// 在藥盒上存一個新的 Wi-Fi（放在最前面；同名的就更新密碼）
void saveNet(const String& ssid, const String& pass) {
  String ss[MAX_NETS], pp[MAX_NETS]; int n = 0;
  ss[n] = ssid; pp[n] = pass; n++;
  prefs.begin("pbx", false);
  for (int k = 1; k <= MAX_NETS - 1; k++) {
    char ks[4], kp[4]; snprintf(ks, 4, "w%ds", k); snprintf(kp, 4, "w%dp", k);
    String a = prefs.getString(ks, ""), b = prefs.getString(kp, "");
    if (a.length() && a != ssid && n < MAX_NETS - 1) { ss[n] = a; pp[n] = b; n++; }
  }
  for (int k = 1; k <= MAX_NETS - 1; k++) {
    char ks[4], kp[4]; snprintf(ks, 4, "w%ds", k); snprintf(kp, 4, "w%dp", k);
    if (k - 1 < n) { prefs.putString(ks, ss[k - 1]); prefs.putString(kp, pp[k - 1]); } else { prefs.remove(ks); prefs.remove(kp); }
  }
  prefs.putBool("wnew", true);
  prefs.end();
}
WebServer web(80);
DNSServer dns;
bool portalRoutes = false;
uint32_t portalTouch = 0;
String scanOpts;
String htmlEsc(const String& in) { String o; for (char c : in) { if (c == '<') o += "&lt;"; else if (c == '>') o += "&gt;"; else if (c == '&') o += "&amp;"; else if (c == '"') o += "&quot;"; else if (c == '\'') o += "&#39;"; else o += c; } return o; }
void portalPage() {
  portalTouch = millis();
  String h = F("<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>藥盒 Wi-Fi 設定</title>"
    "<style>body{font-family:sans-serif;max-width:420px;margin:16px auto;padding:0 16px;color:#111}input,button{width:100%;font-size:18px;padding:12px;margin:6px 0 12px;box-sizing:border-box;border:2px solid #ccc;border-radius:10px}"
    "button{background:#2563eb;color:#fff;border:0;font-weight:bold}.n{font-size:14px;color:#555}.w{background:#fef3c7;padding:10px;border-radius:10px;font-size:14px}</style></head><body>");
  h += "<h2>藥盒 Wi-Fi 設定</h2><p class='n'>藥盒：" + htmlEsc(String(lay.name[0] ? lay.name : "BOX")) + "</p>";
  h += F("<form method='post' action='/save'><label>Wi-Fi 名稱（要 2.4GHz）</label><input name='s' list='nets' required autocomplete='off' placeholder='點一下選，或自己輸入'><datalist id='nets'>");
  h += scanOpts;
  h += F("</datalist><label>Wi-Fi 密碼</label><input name='p' type='password' autocomplete='off'><button>儲存並連線</button></form>"
    "<p class='n'>密碼只存在藥盒裡，不會上傳到任何地方。</p>"
    "<p class='w'>學校的 Wi-Fi 如果要「開網頁登入」或輸入帳號（例如 eduroam），藥盒連不上，請改用手機分享熱點（熱點要選 2.4GHz 或「最大相容性」）。</p>");
  if (netN) { h += "<p class='n'>藥盒記得的 Wi-Fi："; for (int i = 0; i < netN; i++) { if (i) h += "、"; h += htmlEsc(String(netSsid[i])); } h += "</p>"; }
  h += "</body></html>";
  web.send(200, "text/html; charset=utf-8", h);
}
void portalSave() {
  portalTouch = millis();
  String ss = web.arg("s"), pp = web.arg("p");
  ss.trim();
  if (!ss.length() || ss.length() > 32 || pp.length() > 64) { web.send(400, "text/html; charset=utf-8", "<meta charset='utf-8'><p>Wi-Fi 名稱不對，請回上一頁重填</p>"); return; }
  saveNet(ss, pp);
  web.send(200, "text/html; charset=utf-8", "<!doctype html><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><body style='font-family:sans-serif;padding:16px'><h2>已儲存</h2><p>藥盒會重新開機，連上「" + htmlEsc(ss) + "」。手機可以切回原本的 Wi-Fi 了。</p></body>");
  Serial.printf("[portal] saved WiFi: %s -> restart\n", ss.c_str());
  if (lcd) { lcd->clear(); lcd->setCursor(0, 0); lcd->print("WiFi saved!"); lcd->setCursor(0, 1); lcd->print("Restarting..."); }
  delay(1500);
  ESP.restart();
}
void startPortal(const char* why) {
  if (portalOn) return;
  Serial.printf("[portal] start (%s)\n", why);
  for (int i = 0; i < MAX_CELLS; i++) demo[i] = false;
  // 先掃描附近的 Wi-Fi（給手機上的選單用）
  WiFi.mode(WIFI_AP_STA);
  int found = WiFi.scanNetworks();
  scanOpts = "";
  for (int i = 0; i < found && i < 20; i++) { String n = WiFi.SSID(i); if (n.length()) scanOpts += "<option value=\"" + htmlEsc(n) + "\">"; }
  WiFi.scanDelete();
  snprintf(apName, sizeof(apName), "Pillbox-%s", lay.name[0] ? lay.name : "BOX");
  snprintf(apPass, sizeof(apPass), "%08lu", (unsigned long)(esp_random() % 100000000UL));   // 每次都不一樣，看藥盒螢幕才知道
  WiFi.softAP(apName, apPass);
  dns.start(53, "*", WiFi.softAPIP());                 // 手機連上就自動跳出設定頁
  if (!portalRoutes) { web.on("/", portalPage); web.on("/save", HTTP_POST, portalSave); web.onNotFound(portalPage); portalRoutes = true; }
  web.begin();
  portalOn = true;
  portalTouch = millis();
  Serial.printf("[portal] join WiFi \"%s\" password %s, then open http://192.168.4.1\n", apName, apPass);
  beep(300);
}
void stopPortal() {
  if (!portalOn) return;
  web.stop(); dns.stop();
  WiFi.softAPdisconnect(true);
  WiFi.mode(WIFI_STA);
  portalOn = false;
  Serial.println("[portal] closed");
  wifiTry();
}
void portalLoop() {
  if (!portalOn) return;
  dns.processNextRequest();
  web.handleClient();
  if (millis() - portalTouch > 5 * 60000UL) stopPortal();   // 5 分鐘沒人用就關掉
}

bool btnPrevInit = HIGH;            // 按按鈕叫醒時：開機時按鈕還按著 → 當成「剛按下」
void handleButton() {
  static bool prev = btnPrevInit;
  static uint32_t downAt = 0;
  static bool longFired = false;
  static bool wifiFired = false;
  bool b = digitalRead(BUTTON_PIN);
  uint32_t now = millis();
  if (b == LOW && prev == HIGH) { downAt = now; longFired = false; wifiFired = false; }
  if (b == LOW && !longFired && now - downAt > 3000) { longFired = true; onLongPress(); }
  if (b == LOW && !wifiFired && now - downAt > 8000) { wifiFired = true; startPortal("button held 8s"); }   // 長按 8 秒：換 Wi-Fi
  if (b == HIGH && prev == LOW && !longFired && now - downAt > 50) onShortPress();
  prev = b;
}

// =============================================================
//  主程式
// =============================================================
void setupLcd() {
  Wire.begin();
  uint8_t addr = 0;
  const uint8_t tryAddr[2] = { 0x27, 0x3F };   // 1602 轉接板常見的兩個位址
  for (int k = 0; k < 2; k++) { Wire.beginTransmission(tryAddr[k]); if (Wire.endTransmission() == 0) { addr = tryAddr[k]; break; } }
  if (!addr) { Serial.println("[lcd] not found (check SDA=21, SCL=22)"); return; }
  lcd = new LiquidCrystal_I2C(addr, 16, 2);
  lcd->init();
  lcd->backlight();
  Serial.printf("[lcd] found at 0x%02X\n", addr);
}

// 換配置：燈數變了要告訴燈條；格子數變了，本機記號全部清掉（還沒送出的「吃了」保留）
void useLayout(bool cellsChanged) {
  strip.clear();
  strip.show();
  strip.updateLength(lay.total ? lay.total : 1);
  if (!cellsChanged) return;
  for (int i = 0; i < MAX_CELLS; i++) { takenEp[i] = 0; activeSince[i] = 0; demo[i] = false; demoTakenEp[i] = 0; states[i] = 'E'; }
}

// 燈條、螢幕的電：有接 MOS 開關模組時，醒著才通電（睡覺時燈條、螢幕完全不耗電）
void powerRail(bool on) {
  if (PWR_PIN < 0) return;
  gpio_hold_dis((gpio_num_t)PWR_PIN);
  pinMode(PWR_PIN, OUTPUT);
  digitalWrite(PWR_PIN, on ? HIGH : LOW);
}

void setup() {
  esp_sleep_wakeup_cause_t cause = esp_sleep_get_wakeup_cause();
  coldBoot = cause != ESP_SLEEP_WAKEUP_TIMER && cause != ESP_SLEEP_WAKEUP_EXT0;
  wakeByButton = cause == ESP_SLEEP_WAKEUP_EXT0;
  wakeMs = millis();
  if (coldBoot) {   // 插電、重開：RTC 記憶體裡的東西清掉
    memset(&srv, 0, sizeof(srv)); srv.grace = 30; srv.wd = -1; srv.yday = -1;
    memset(takenEp, 0, sizeof(takenEp)); memset(pending, 0, sizeof(pending));
    lastYday = -1; lastSyncEp = 0;
  }
  setenv("TZ", "CST-8", 1); tzset();          // 台灣時間（睡醒時時鐘還在，只要重設時區）
  Serial.setRxBufferSize(16384);
  Serial.begin(115200);
  delay(coldBoot ? 300 : 10);
  Serial.printf("\nPBX-HELLO fw=%s wake=%s\n", FW_VERSION, coldBoot ? "power" : wakeByButton ? "button" : "timer");
  rtc_gpio_deinit((gpio_num_t)BUTTON_PIN);    // 睡覺時給 RTC 用的按鈕腳，醒來還給一般用
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  if (wakeByButton && digitalRead(BUTTON_PIN) == LOW) btnPrevInit = LOW, btnWakeHeld = true;
  else if (wakeByButton) btnWakeTap = true;   // 按一下就放開了（開機比手指慢）：等一下當成短按
#if USE_ACTIVE_BUZZER
  pinMode(BUZZER_PIN, OUTPUT); digitalWrite(BUZZER_PIN, LOW);
#else
  noTone(BUZZER_PIN);
#endif
  powerRail(true);
  delay(30);
  mtx = xSemaphoreCreateMutex();
  setupLcd();
  loadConfig();
  strip.begin();
  strip.setBrightness(LED_BRIGHT);
  strip.updateLength(lay.total ? lay.total : 1);
  strip.clear(); strip.show();
  if (coldBoot) useLayout(true);
  for (int i = 0; i < MAX_CELLS; i++) { ringRound[i] = -1; ringFromMs[i] = 0; demoSinceEp[i] = 0; }
  if (!hasCfg) {
    Serial.println("[0] No setup yet: open the app -> Settings -> Wi-Fi pillbox -> write via USB");
    lcdShow("Need setup", "Use app via USB");
    return;
  }
  Serial.printf("[1] Layout: %d cells, %d LEDs, server=%s, power=%s\n", lay.n, lay.total, cfgUrl[0] ? cfgUrl : "(none, standalone)", lay.battery ? "battery (sleep)" : "USB (always on)");
  if (coldBoot) {
    Serial.printf("[1] This box belongs to: %s\n", lay.name[0] ? lay.name : "(no name)");
    lcdShow("This box is for", lay.name[0] ? lay.name : "(no name)");   // 開機先秀是誰的藥盒
    delay(1500);
    lcdShow(lay.name[0] ? lay.name : "BOX", "LED test");
    bootLedTest();
  }
  // 連 Wi-Fi 不等它：連上之前照自己的時間表，按鈕照常可以按
  Serial.printf("[2] Connecting WiFi (%d known)\n", netN);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(true);                        // 醒著的時候 Wi-Fi 也盡量省電
  wifiTry();
  xTaskCreatePinnedToCore(netTask, "net", 12288, NULL, 1, NULL, 0);
}

// =============================================================
//  省電：該做的都做完了就深度睡眠，算好下一次什麼時候醒來
// =============================================================
bool syncedThisWake() { return srvAtMs != 0; }
void goSleep(uint32_t sec, const char* why) {
  if (sec < 20) sec = 20;
  time_t wakeAt = time(nullptr) + sec;
  struct tm w; localtime_r(&wakeAt, &w);
  Serial.printf("[sleep] %lu s (%s) -> wake at %02d:%02d:%02d\n", (unsigned long)sec, why, w.tm_hour, w.tm_min, w.tm_sec);
  Serial.flush();
  buzzer(false);
  strip.clear(); strip.show();
  if (lcd) { lcd->noBacklight(); lcd->noDisplay(); }
  delay(20);
  pinMode(LED_PIN, INPUT);                    // 燈條斷電前把訊號腳放開，避免從訊號腳漏電
  Wire.end(); pinMode(21, INPUT); pinMode(22, INPUT);
  if (PWR_PIN >= 0) { powerRail(false); gpio_hold_en((gpio_num_t)PWR_PIN); gpio_deep_sleep_hold_en(); }
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
  rtc_gpio_pullup_en((gpio_num_t)BUTTON_PIN);
  rtc_gpio_pulldown_dis((gpio_num_t)BUTTON_PIN);
  esp_sleep_enable_ext0_wakeup((gpio_num_t)BUTTON_PIN, 0);   // 按按鈕叫醒
  esp_sleep_enable_timer_wakeup((uint64_t)sec * 1000000ULL);
  esp_deep_sleep_start();
}
// 電池模式：現在可以睡了嗎？可以的話睡多久
void maybeSleep(bool timeOk, const tm& t) {
  if (!lay.battery || !hasCfg || portalOn || demoOn()) return;   // 正在設定 Wi-Fi、上課示範：不睡
  uint32_t awake = millis() - wakeMs;
  bool anyA = false, anyGreen = false, anyPend = false;
  for (int i = 0; i < lay.n; i++) { if (states[i] == 'A') anyA = true; if (greenNow(i)) anyGreen = true; if (pending[i]) anyPend = true; }
  uint32_t minAwake = coldBoot ? 90000 : wakeByButton ? 20000 : 3000;   // 插電：留時間給 App 用 USB 寫設定；按鈕：讓人看一下螢幕
  if (awake < minAwake || guiding() || anyGreen || netBusy || Serial.available()) return;
  if (ringingNow()) return;                                            // 這一輪還在響
  if (anyA && awake < (RING_SEC + 5) * 1000UL) return;                 // 剛醒來還沒開始響（例如還在算）
  bool needNet = cfgUrl[0] && cfgTok[0];
  bool wifiDead = WiFi.status() != WL_CONNECTED && awake > 30000;     // 連不上 Wi-Fi：別一直耗電等
  if (needNet && !wifiDead && (!syncedThisWake() || anyPend) && awake < 60000) return;   // 還沒跟伺服器對完
  if (!timeOk) { goSleep(30 * 60, "no time yet, retry later"); return; }
  // 下一次醒來：下一個吃藥時間、沒吃的話 REPEAT_MIN 分鐘後、定時跟 App 對、過午夜
  uint32_t now = nowEp();
  int nowMin = t.tm_hour * 60 + t.tm_min;
  uint32_t dayStart = now - (nowMin * 60 + t.tm_sec);
  uint32_t next = (lastSyncEp ? lastSyncEp : now) + SLEEP_SYNC_MIN * 60;
  const char* why = "sync with app";
  if (next <= now + 60) next = now + SLEEP_SYNC_MIN * 60;
  // 沒吃：下一輪提醒（照 App 的提醒間隔），到漏服時間為止
  for (int i = 0; i < lay.n; i++) {
    if (states[i] != 'A') continue;
    uint32_t due = dueEpOf(i, t);
    if (!due) continue;
    uint32_t at = due + (uint32_t)(roundOf(i, t) + 1) * repeatSec() + 2;
    bool beforeMissed = demo[i] || at < due + (uint32_t)srv.grace * 60;
    if (beforeMissed && at > now && at < next) { next = at; why = "remind again"; }
  }
  for (int i = 0; i < lay.n; i++) {
    const Cell& c = lay.cells[i];
    if (!c.on || c.wday != t.tm_wday) continue;
    // 1) 還沒到的吃藥時間（伺服器給的；沒有就照每欄的時間）
    if (states[i] == 'W') {
      int m = srvToday(t) ? srv.pt[i] : lay.colMin[c.col];
      uint32_t at = dayStart + m * 60 + 5;    // 時間到後 5 秒醒來（伺服器那時已經算「該吃了」）
      if (m >= nowMin && at > now && at < next) { next = at; why = "next dose"; }
    }
    // 2) 現在不亮的格子也在那一欄的時間醒來看一下：睡著時 App 才加的藥、改的時間也不會漏掉
    if (states[i] == 'E' || states[i] == 'W') {
      int m = srvToday(t) && c.col < srv.nct ? srv.ct[c.col] : lay.colMin[c.col];
      uint32_t at = dayStart + m * 60 + 5;
      if (m >= 0 && m >= nowMin && at > now && at < next) { next = at; why = "check slot time"; }
    }
  }
  uint32_t midnight = dayStart + 24 * 3600 + 60;
  if (midnight < next) { next = midnight; why = "new day"; }
  goSleep(next > now ? next - now : 20, why);
}

void printStatus(bool timeOk, const tm& t) {
  static uint32_t last = 0;
  if (millis() - last < 5000) return;
  last = millis();
  if (timeOk) Serial.printf("[time] %s %02d:%02d:%02d  ", DAY_NAME[t.tm_wday], t.tm_hour, t.tm_min, t.tm_sec);
  else        Serial.print("[time] not synced yet  ");
  Serial.print("cells: ");
  for (int i = 0; i < lay.n; i++) Serial.print(states[i]);
  if (demoOn()) Serial.printf("  DEMO step=%c", srv.ds ? srv.ds : '?');
  Serial.printf("  server=%s(%d) wifi=%s button=%s\n", online() ? "online" : "offline", lastHttp,
                WiFi.status() == WL_CONNECTED ? "ok" : "no", digitalRead(BUTTON_PIN) == LOW ? "PRESSED" : "up");
}

void loop() {
  pollSerial();
  if (!hasCfg) { delay(20); return; }
  handleButton();

  // 網路收到新配置 → 換上去並存起來
  if (newLayReady) {
    xSemaphoreTake(mtx, portMAX_DELAY);
    bool changed = newLay.n != lay.n;
    for (int i = 0; !changed && i < lay.n; i++) changed = newLay.cells[i].wday != lay.cells[i].wday || newLay.cells[i].col != lay.cells[i].col;
    lay = newLay;
    newLayReady = false;
    String json = newLayJson;
    char v[24]; strlcpy(v, srv.v, sizeof(v));
    useLayout(changed);
    if (changed) for (int i = 0; i < MAX_CELLS; i++) pending[i] = false;
    xSemaphoreGive(mtx);
    saveBox(json, v);
    Serial.printf("[net] new layout from app: %d cells, %d LEDs\n", lay.n, lay.total);
  }

  // 連上 Wi-Fi 後對一次網路時間（插電後第一次；睡醒時伺服器也會給時間）
  static bool ntpStarted = false;
  if (!ntpStarted && WiFi.status() == WL_CONNECTED) { ntpStarted = true; configTzTime("CST-8", "pool.ntp.org", "time.google.com"); }
  portalLoop();
  // Wi-Fi：連不上就每 15 秒換下一個記得的網路試；連上了就記住是哪一個
  static bool rememberedNet = false;
  if (WiFi.status() == WL_CONNECTED) {
    if (!rememberedNet) {
      rememberedNet = true;
      Serial.printf("[wifi] connected: %s  IP=%s\n", netSsid[netIdx], WiFi.localIP().toString().c_str());
      prefs.begin("pbx", false); prefs.putInt("wlast", netIdx); prefs.putBool("wnew", false); prefs.end();
    }
  } else if (!portalOn && netN && millis() - lastWifiTry > 15000) {
    rememberedNet = false;
    netIdx = (netIdx + 1) % netN;
    wifiTry();
  }
  // 插電開機 45 秒還連不上 Wi-Fi（例如帶到學校）：自動打開「在藥盒上設定 Wi-Fi」
  static bool autoPortal = false;
  if (coldBoot && !autoPortal && !portalOn && WiFi.status() != WL_CONNECTED && millis() - wakeMs > 45000) { autoPortal = true; startPortal("no WiFi after power on"); }

  struct tm t;
  bool timeOk = getLocalTime(&t, 0);
  if (timeOk && t.tm_yday != lastYday) {      // 換日：本機的紀錄全部清掉
    xSemaphoreTake(mtx, portMAX_DELAY);
    for (int i = 0; i < MAX_CELLS; i++) { takenEp[i] = 0; activeSince[i] = 0; demo[i] = false; pending[i] = false; }
    xSemaphoreGive(mtx);
    lastYday = t.tm_yday;
  }

  xSemaphoreTake(mtx, portMAX_DELAY);
  for (int i = 0; i < lay.n; i++) {
    states[i] = cellState(i, t, timeOk);
    if (states[i] == 'A') { if (!activeSince[i]) activeSince[i] = millis(); }
    else activeSince[i] = 0;
  }
  xSemaphoreGive(mtx);

  // 按一下按鈕叫醒、醒來時已經放開：狀態算好後當成短按（該吃的就記吃了）
  if (btnWakeTap && (timeOk || millis() - wakeMs > 3000)) { btnWakeTap = false; onShortPress(); }

  if (timeOk) updateRings(t);
  renderBuzzer();
  buzzerWarble();
  printStatus(timeOk, t);
  static uint32_t lastLed = 0, lastLcd = 0;
  if (millis() - lastLed > 50)  { lastLed = millis(); renderLeds(); }
  if (millis() - lastLcd > 250) { lastLcd = millis(); renderLcd(timeOk, t); }
  maybeSleep(timeOk, t);
}
