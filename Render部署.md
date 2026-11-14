# 免費上線：Render＋Upstash＋UptimeRobot＋Better Stack（全程用瀏覽器，不用終端機）

完成後會有一個固定的 https 網址，長輩和家人的手機都能用，App 沒打開也會收到提醒；有設定 LINE 的話也會傳 LINE。

| 服務 | 用途 | 費用 |
|---|---|---|
| GitHub | 放程式碼 | 免費 |
| Render | 跑伺服器（定時提醒、判定漏服、推播） | 免費方案 |
| Upstash | 存資料（藥單、紀錄、通知訂閱、LINE 綁定） | 免費方案 |
| UptimeRobot | 每 5 分鐘叫醒伺服器；伺服器掛掉時通知你 | 免費方案 |
| Better Stack | 每 3 分鐘再檢查一次，當備援；掛掉時也會通知你 | 免費方案 |
| LINE 官方帳號 | LINE 提醒 | 輕用量方案免費（每月 200 則） |

> **用藥資料不會被雲端看到**：藥名、劑量、庫存、備註、長輩稱呼、家屬密碼、家人提醒的內容，都會先在手機上用「家庭密碼」加密才上傳。Render 和 Upstash 只拿到看不懂的密文，看得懂的只有：早中晚幾點提醒、每一餐吃了沒、每種藥的療程起訖日（不含藥名）。手機跳通知時，藥名是手機自己從本機資料補上的；LINE 訊息只寫「早上吃藥時間到了」，不寫藥名。

> **為什麼一定要 Upstash？** Render 免費版沒有硬碟，而且隨時可能重開。重開後伺服器上的檔案會全部清空，長輩手機上仍顯示「通知已開啟」，伺服器卻已經不知道要推給誰，提醒就這樣默默停了。資料改存在 Upstash，重開後會自動讀回來。

---

## 1. 建立 Upstash 資料庫（約 3 分鐘）

1. 到 https://upstash.com → **Sign Up**（可用 Google 或 GitHub 帳號登入）。
2. 選 **Redis** → **Create Database**。
   - Name：`medcare`
   - Primary Region：選 **Singapore**（和 Render 同一區，比較快）
   - Plan：**Free**
3. 建好後進入資料庫頁面，往下找 **REST API** 區塊，複製兩個值，先貼到記事本：
   - `UPSTASH_REDIS_REST_URL`（`https://….upstash.io`）
   - `UPSTASH_REDIS_REST_TOKEN`（一長串）

## 2. 把專案放上 GitHub

1. 到 https://github.com 登入 → 右上角 **＋** → **New repository**。
   - Repository name：`medcare`，選 **Private** → **Create repository**。
2. 點 **uploading an existing file**。
3. 打開電腦上的 `medcare` 資料夾，**把裡面所有東西**（`server`、`arduino`、`processing`、`wokwi` 資料夾和其他檔案）一起拖進網頁。
   - 不要拖 `server/data`、`node_modules`（如果有的話）。`data` 裡有存取碼。
4. 按 **Commit changes**。完成後 repo 首頁要直接看到 `render.yaml` 和 `server` 資料夾。

## 3. 在 Render 建立伺服器

1. 到 https://render.com → 用 **GitHub** 登入，允許 Render 讀取 `medcare` repo。
2. 右上角 **New** → **Blueprint** → 選 `medcare`。
3. 會出現要填的值：
   - `UPSTASH_REDIS_REST_URL`、`UPSTASH_REDIS_REST_TOKEN`：貼上第 1 步複製的值（**一定要填**）
   - `LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN`：還沒有就**先留空**
   - `GEMINI_API_KEY`：**建議留空**。設定後處方箋照片可以選擇上傳給 Google Gemini 辨識，照片就會離開手機（App 預設關閉這個選項）
4. 按 **Apply**，等 3～5 分鐘，狀態變成 **Live**。
5. 點進 medcare 服務 → 左邊 **Logs**，找到這幾行，複製下來：
   - `管理頁（新增長輩、取得連結與綁定碼；只給自己用）：https://medcare-xxxx.onrender.com/admin?admin=…`
   - `叫醒網址：https://medcare-xxxx.onrender.com/healthz`
   - 還要看到 `資料保存：Upstash 雲端備份（重開不會遺失）`。如果出現 ⚠，代表 Upstash 的值沒填對。

存取碼和推播金鑰是伺服器第一次啟動時自動產生的，會存進 Upstash，之後重開也不會變。**不用再執行 gen-env.js。**

### 管理頁：照顧好幾位長輩

用電腦打開 Logs 裡的**管理頁**網址（打開一次後，這台電腦就會記住管理密碼）。管理頁上可以：
- **新增長輩**：填一個**代稱**（例如「A家外公」，會出現在家屬通知和 LINE 漏服通知，不要用全名）→ 新增。
- 每位長輩都有自己的 **長輩版連結**、**家屬版連結**、**LINE 綁定碼**，可以複製或顯示 QR Code。
- 改代稱、換新綁定碼、換新存取碼（連結外流時用）、刪除。

每位長輩完全獨立：各自的藥單、紀錄、家庭密碼。不同家庭只拿得到自家長輩的連結，看不到別家的資料；藥名等內容是各家用自己的家庭密碼加密的，連管理者也看不到。

管理頁網址等於管理者的鑰匙，**只給自己用，不要分享**。

### 開放給大家：用 LINE 申請新增長輩

1. **管理者先綁定 LINE**：管理頁上有「管理者 LINE 通知」的 8 位數綁定碼，用你自己的 LINE 對官方帳號傳 `綁定管理者 12345678`。之後有人申請會用 LINE 通知你。
2. **使用者申請**：加官方帳號好友後，傳 `申請 王家阿嬤`（王家阿嬤是長輩的代稱）。同一個人一次只能有一筆申請在等待。
3. **管理者核准**：打開管理頁，「LINE 申請」區塊會列出待處理的申請。可以先改代稱，再按 **核准**；不同意就按 **婉拒**（可附原因）。
4. **核准後自動完成**：系統建立這位長輩，用 LINE 把綁定碼、家屬版連結、長輩版連結和設定教學傳給申請人，並把申請人綁定成家屬。

申請人後續自己設定家庭密碼、藥單、長輩手機，跟一般流程一樣。

## 4. 設定叫醒服務：UptimeRobot＋Better Stack（兩個都開）

Render 免費版閒置 15 分鐘就會休眠，休眠時不會提醒。兩個服務一起叫醒，一個出問題另一個還頂得住。

### 4-1. UptimeRobot（主力：每 5 分鐘叫醒，掛掉會通知你）

1. 到 https://uptimerobot.com → **Register for FREE** 註冊並登入。
2. 按 **New Monitor**（或 **+ Add New Monitor**）：
   - Monitor Type：**HTTP(s)**
   - Friendly Name：`用藥小幫手`
   - URL：第 3 步的「叫醒網址」（結尾是 `/healthz`）
   - Monitoring Interval：**5 minutes**
3. 在 **Alert Contacts／Notifications** 勾選你的 Email。
4. 按 **Create Monitor**。
5. 建議在手機裝 **UptimeRobot** App，用同一個帳號登入並允許通知。伺服器掛掉時，手機會跳通知；恢復時也會通知。

偶爾收到一次「Down」又馬上「Up」，通常是 Render 重開，等 1 分鐘就好。如果一直是 Down，請到 Render 的 Logs 查看原因。

### 4-2. Better Stack（備援：每 3 分鐘檢查，掛掉也會通知你）

1. 到 https://betterstack.com → 註冊免費帳號並登入，進入 **Uptime**。
2. 按 **Create monitor**：
   - Alert us when：**URL becomes unavailable**
   - URL to monitor：同一個「叫醒網址」（結尾是 `/healthz`）
   - Check frequency：**3 minutes**（免費方案最短 3 分鐘）
3. 在 **On-call escalation** 勾選 **E-mail**；想要手機通知的話，可以另外裝 Better Stack App 並登入同一個帳號。
4. 按 **Create monitor**。之後在 Better Stack 的監測頁，應該每 3 分鐘看到一次成功（Up）。

> 偶爾收到一次「Incident」又馬上「Resolved」，通常是 Render 重開，等 1 分鐘就好。

兩個服務都只呼叫 `/healthz`，不會讀到任何用藥資料，也不會多用 Render 的免費時數。

## 5. 串接 LINE

1. https://manager.line.biz → 建立 LINE 官方帳號 → **設定 → Messaging API → 啟用 Messaging API**。
2. https://developers.line.biz → Console → 點進這個 Channel：
   - **Basic settings**：複製 **Channel secret**
   - **Messaging API**：Channel access token 按 **Issue**，複製
3. 回 Render → medcare → **Environment**，填入 `LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN` → **Save, rebuild, and deploy**。資料存在 Upstash，重新部署不會遺失。
4. 回 LINE Developers → **Messaging API**：
   - **Webhook URL**：`https://medcare-xxxx.onrender.com/api/line/webhook` → Update
   - 打開 **Use webhook** → 按 **Verify**，要出現 **Success**（伺服器剛好在休眠時第一次可能失敗，等 1 分鐘再按一次）
5. manager.line.biz → **設定 → 回應設定**：**關閉「自動回應訊息」**，Webhook 打開。
6. 長輩和家人用 LINE 加官方帳號好友（manager.line.biz 首頁「增加好友」有 QR Code）。
7. 綁定碼在管理頁，或家屬版 App「設定 → 手機通知」。每位長輩的綁定碼都不一樣。在 LINE 傳：
   - 長輩：`綁定長輩 123456`
   - 家人：`綁定家屬 123456`（照顧好幾位長輩，就每位各傳一次）

**LINE 只發「漏服通知」給家屬**，訊息會寫是哪一位長輩（管理頁上的代稱）。每日吃藥提醒、家人提醒、補藥提醒都走手機 App 通知（免費、沒有上限）。
- 長輩在 LINE 回「我吃了」會記錄、回「今天」查今天的狀況（回覆不扣 LINE 額度）。
- 家屬回「今天」會列出所綁定的每位長輩的狀況。
- 不想再收：傳「解除綁定」（全部解除），或「解除綁定 123456」（只解除這位長輩）；封鎖官方帳號也會自動解除。

## 6. 裝到長輩手機上

從管理頁複製這位長輩的「長輩版」連結，用 LINE 私訊傳給長輩（不要傳到群組）。家人用「家屬版」連結。

**第一次打開會要求「家庭密碼」：**
- **最先打開的那支手機**（建議是家屬自己）會看到「設定家庭密碼」：至少 8 個字，**抄下來收好**。每位長輩各有一組家庭密碼（同一個家庭也可以用同一組）。
- 之後每支手機（長輩的、其他家人的）第一次打開都會看到「輸入家庭密碼」，輸入同一組就好，之後不用再輸入。
- iPhone 加入主畫面後，從主畫面圖示打開時還要再輸入一次（iPhone 的主畫面 App 和 Safari 是分開存的）。
- 忘記家庭密碼：按「忘記家庭密碼？」可以用**這支手機上的資料**重新設定，其他手機再輸入新密碼即可。

**iPhone**（iOS 16.4 以上）：用 **Safari** 打開連結 → 下方「分享」→ **加入主畫面** → **從主畫面的新圖示打開** → 開始使用 → 開啟手機通知 → 允許。

**Android**：用 **Chrome** 打開 → 右上角「⋮」→ **安裝應用程式**或**加到主畫面** → 從圖示打開 → 開始使用 → 開啟手機通知 → 允許。建議再到 設定 → 應用程式 → Chrome → 電池，選「不限制」。

家人一樣做，開「家屬版」連結，輸入家屬密碼（預設 1234，**請到設定改掉**）。

**照顧好幾位長輩的家人**：每位長輩的家屬版連結各加一次主畫面，手機上會有好幾個圖示（例如「用藥家屬版－A家外公」「用藥家屬版－B家外婆」），彼此資料分開；手機通知也會寫是哪一位。

## 7. 測試

家屬版 → **設定**：
1. 「傳測試通知到長輩手機」→ 長輩手機跳通知。
2. 「把『中午』設為現在」→ 1 分鐘內長輩手機收到中午第一杯的提醒（會自動調整午餐時間；每日提醒不走 LINE）。
3. 「超過（分）判定漏服」改成 2，不要按我吃了 → 2 分鐘後家人手機和 LINE 收到漏服通知。
4. **重開測試**：Render → medcare → 右上角 **Manual Deploy → Deploy latest commit**。重開後打開 App，藥單和紀錄都還在，再按一次「傳測試通知」，長輩手機仍然收得到。
5. 測完把時間和分鐘數改回來。

## 藥盒電腦（接 Arduino 的那台）

用 Chrome 打開那位長輩的長輩版連結，在 `?key=…` 後面加上 `&hw=1` 開一次（例如 `…/?key=abc123&hw=1#elder`），之後這台電腦就會記得要連藥盒。

---

## 免費方案的限制

- **偶爾會晚到**：Render 免費版「隨時可能重開」，重開要 30～60 秒；兩個叫醒服務都失敗的那段時間也不會提醒（UptimeRobot 和 Better Stack 都會通知你）。伺服器醒來後會補判定，但「時間到」那一則可能晚幾分鐘。
- **每月 750 小時**：一個服務整個月開著約 744 小時，剛好夠。**不要在同一個 Render 帳號再開第二個免費服務**，不然時數會不夠，月底會被暫停。
- **Upstash 免費**：每月 50 萬次指令、250MB。這個 App 一天大約幾百次，用不完。
- **LINE 免費**：每月 200 則主動推播，所有長輩共用。只有漏服通知會用 LINE（每位綁定的家屬各算一則；同一餐飯前、隨餐、飯後合併成一則）；長輩回「我吃了」「今天」不算。

真的很在意準時，之後再改成 Render Starter（約 US$7／月），Upstash 繼續用就好，不用搬資料。
