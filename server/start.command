#!/bin/bash
# =============================================================
#  用藥小幫手 一鍵啟動（macOS）
#  在 Finder 點兩下就會：
#    1. 開好伺服器（第一次會自動 npm install）
#    2. 開好 Cloudflare 連線，拿到 https 網址
#    3. 印出長輩版／家屬版連結，長輩版連結自動複製到剪貼簿
#    4. 執行期間電腦不會進入睡眠
#  要停止：在這個視窗按 Ctrl+C，或直接關掉視窗
# =============================================================

cd "$(dirname "$0")" || exit 1
SERVER_DIR="$(pwd)"
PORT="${PORT:-3000}"
LOG="$SERVER_DIR/data/cloudflared.log"
mkdir -p "$SERVER_DIR/data"

say_step() { printf "\n\033[1;34m▶ %s\033[0m\n" "$1"; }
fail() { printf "\n\033[1;31m✖ %s\033[0m\n" "$1"; echo; read -r -p "按 Enter 關閉視窗…" _; exit 1; }

echo "================================================"
echo "  用藥小幫手 一鍵啟動"
echo "================================================"

# ---- 1. 檢查 Node.js ----
say_step "檢查 Node.js"
command -v node >/dev/null 2>&1 || fail "找不到 Node.js，請先到 https://nodejs.org 安裝"
echo "Node.js $(node -v)"

# 這台電腦上已經有在跑的伺服器就先提醒
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  fail "連接埠 $PORT 已經有程式在使用（可能伺服器已經開著）。請先關掉其他跑 npm start 的終端機視窗，再重新點這個檔案。"
fi

if [ ! -d node_modules ]; then
  say_step "第一次使用：安裝需要的套件（npm install）"
  npm install || fail "npm install 失敗，請把上面的錯誤訊息貼給 Claude"
fi

# ---- 2. 找 cloudflared，沒有就自動下載 ----
say_step "準備 Cloudflare 連線程式"
CF=""
for c in "$(command -v cloudflared 2>/dev/null)" "$SERVER_DIR/cloudflared" "$SERVER_DIR/../cloudflared" "$HOME/cloudflared" /opt/homebrew/bin/cloudflared /usr/local/bin/cloudflared; do
  if [ -n "$c" ] && [ -x "$c" ]; then CF="$c"; break; fi
done
if [ -z "$CF" ]; then
  ARCH="$(uname -m)"; [ "$ARCH" = "arm64" ] && CF_ARCH="arm64" || CF_ARCH="amd64"
  echo "沒有找到 cloudflared，自動下載（$CF_ARCH）…"
  curl -fL -o "$SERVER_DIR/cloudflared.tgz" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-$CF_ARCH.tgz" \
    || fail "下載 cloudflared 失敗，請確認網路"
  tar -xzf "$SERVER_DIR/cloudflared.tgz" -C "$SERVER_DIR" && rm -f "$SERVER_DIR/cloudflared.tgz"
  chmod +x "$SERVER_DIR/cloudflared"
  CF="$SERVER_DIR/cloudflared"
fi
echo "使用：$CF"

# ---- 結束時把背景程式一起關掉 ----
cleanup() {
  echo; echo "正在關閉…"
  [ -n "$CF_PID" ] && kill "$CF_PID" 2>/dev/null
  [ -n "$CAF_PID" ] && kill "$CAF_PID" 2>/dev/null
  [ -n "$SRV_PID" ] && kill "$SRV_PID" 2>/dev/null
  echo "已停止。長輩的手機在重新啟動前不會收到提醒。"
}
trap cleanup EXIT
trap 'exit 0' INT TERM HUP

# ---- 3. 啟動連線，等它給 https 網址 ----
say_step "建立 https 連線（約 5–20 秒）"
: > "$LOG"
"$CF" tunnel --no-autoupdate --url "http://localhost:$PORT" >"$LOG" 2>&1 &
CF_PID=$!
URL=""
for i in $(seq 1 60); do
  URL="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG" | head -1)"
  [ -n "$URL" ] && break
  kill -0 "$CF_PID" 2>/dev/null || break
  sleep 1
done
[ -n "$URL" ] || { tail -20 "$LOG"; fail "沒有拿到 Cloudflare 網址（上面是連線程式的訊息）"; }
echo "網址：$URL"

# 網址跟上次不一樣 → 提醒手機要重加
LAST_FILE="$SERVER_DIR/data/last_url.txt"
LAST_URL="$(cat "$LAST_FILE" 2>/dev/null)"
echo "$URL" > "$LAST_FILE"

# ---- 4. 防止睡眠 ----
caffeinate -dims -w $$ &
CAF_PID=$!

# ---- 5. 啟動伺服器 ----
say_step "啟動伺服器"
PUBLIC_URL="$URL" node server.js &
SRV_PID=$!
sleep 2
kill -0 "$SRV_PID" 2>/dev/null || fail "伺服器沒有啟動成功，請把上面的錯誤訊息貼給 Claude"

KEY="$(node -e "try{console.log(require('./data/config.json').accessKey)}catch(e){}")"
ELDER="$URL/?key=$KEY#elder"
FAMILY="$URL/?key=$KEY#family"
printf "%s" "$ELDER" | pbcopy 2>/dev/null

echo
echo "================================================"
printf "\033[1;32m  ✔ 已啟動\033[0m\n"
echo
echo "  長輩版（已複製到剪貼簿，可以直接貼給手機）："
echo "  $ELDER"
echo
echo "  家屬版："
echo "  $FAMILY"
echo
echo "  藥盒電腦（接 Arduino 時，在這台電腦用 Chrome 打開）："
echo "  http://localhost:$PORT/?key=$KEY#elder"
echo "================================================"
if [ -n "$LAST_URL" ] && [ "$LAST_URL" != "$URL" ]; then
  printf "\n\033[1;33m  ⚠ 這次的網址跟上次不一樣：\033[0m\n"
  echo "    手機要刪掉舊的主畫面圖示，用上面的新連結在 Safari 打開，"
  echo "    重新「加入主畫面」並允許通知。"
fi
echo
echo "  電腦會保持不睡眠。要停止請按 Ctrl+C 或關掉這個視窗。"
echo

# 在電腦上順便打開家屬版
open "$FAMILY" 2>/dev/null

wait "$SRV_PID"
