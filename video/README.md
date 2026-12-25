# 《換我記得你》2 分鐘推銷影片

不用付費 API：AI 片段用影片工具**網頁版的免費額度**生成，剪輯、字幕、配樂由 `build.py` 完成。
免費額度、浮水印和**能不能商用**各網站不同，也常改，生成前請先看該網站的說明。

## 流程
1. 先做兩張「定裝照」：用下面的人物描述各生成一張圖。之後每一鏡都用圖片生影片（或參考圖），臉才會一致。
2. 照下表生成 14 段（橫式 16:9），檔名存成 `S01.mp4`…放進 `clips/`。
3. 用手機橫拍 `P01`、`P02`、`P03` 三段真的藥盒，也放進 `clips/`。
4. 旁白（選配）：手機錄音，存成 `V01.m4a`…放進 `voice/`，會自動對到秒數，音樂會自動變小聲。目前用的是免費離線語音 Kokoro v1.1-zh（Apache 2.0；女兒 zf_094、爸爸 zm_055），放入同名錄音即可換掉。
5. 購買或預購頁的 QR 碼存成 `qr.png`，放在這個資料夾；沒有這個檔案時，片尾顯示「敬請期待」。
6. 執行 `python3 video/build.py`，成片在 `video/out/`。缺的片段會先用提示卡代替。

需要 ffmpeg、Python 套件 numpy 和 Pillow、Noto Sans CJK 字型（Ubuntu：`apt-get install fonts-noto-cjk`）。

片段的原音不會用到，所以人物嘴型不用對準台詞；遠景、側臉、講電話的角度最自然。

## 人物（貼在每一鏡最前面）
- **OLD DAD**：`A 72-year-old Taiwanese man, short white hair, thin-framed glasses, kind tired eyes, beige knitted cardigan over a light blue shirt`
- **DAUGHTER**：`A 40-year-old Taiwanese woman, shoulder-length black hair, white blouse, gentle expression`
- **YOUNG DAD**：`A 38-year-old Taiwanese man, short black hair, thin-framed glasses, kind eyes, light blue shirt`

## 共同風格（貼在每一鏡最後面）
`Photorealistic cinematic live action, warm soft light, 35mm lens, shallow depth of field, subtle natural acting, slow camera push-in, 16:9, no earphones, no earbuds, no text, no subtitles, no logos`

## AI 鏡頭
| 檔名 | 影片中秒數 | 人物 | 提示詞（英文，直接貼） |
|---|---|---|---|
| S01 | 7 | YOUNG DAD | sits beside the bed of his feverish 6-year-old daughter late at night, gently placing a cool towel on her forehead, 1990s Taiwanese bedroom, one small bedside lamp |
| S02 | 7 | YOUNG DAD | glances at a wall clock, then gently offers a small clear medicine cup of pale pink liquid medicine to his 6-year-old daughter who sits up in bed under a blanket, 1990s Taiwanese bedroom at night |
| S03 | 6 | OLD DAD | sits alone at a small dining table in a quiet modest Taiwanese apartment, an empty chair opposite him, pale morning light |
| S04 | 6 | OLD DAD | close-up of his wrinkled hand hovering over plain white paper medicine bags on a wooden table, hesitating, then his puzzled face as he tries to remember |
| S05 | 6 | DAUGHTER | at a busy office desk, holding a phone to her ear, looking out of the window with quiet worry |
| S06 | 6 | OLD DAD | at home on the phone, smiling reassuringly, then his smile fades as he looks down at untouched pills on the table |
| S07 | 5 | DAUGHTER + OLD DAD | she steps through the apartment door and he turns, both smile warmly at each other, late afternoon light |
| S08 | 5 | OLD DAD | playing chess with a wooden Western chess set at an outdoor park table, late afternoon golden light, smiling, completely absorbed in the game, other chess players blurred behind him |
| S09 | 6 | DAUGHTER | in an office corridor, looks at her phone, her expression turns to concern, she quickly raises the phone to her ear, phone screen not visible |
| S10 | 5 | OLD DAD | at the park chess table, answers his phone and suddenly goes still, chess players blurred behind him |
| S11 | 5 | OLD DAD | close-up, phone to his ear, his eyes slowly become moist, then a small grateful smile, park background blurred |
| S12 | 6 | OLD DAD + DAUGHTER | sharing a simple home-cooked dinner at the same small dining table, steam rising from the dishes, warm evening light |
| S13 | 6 | DAUGHTER + OLD DAD | she places food into his bowl with chopsticks, he looks at her with quiet affection |
| S14 | 6 | OLD DAD + DAUGHTER | sitting side by side by a window at golden hour, talking and laughing softly, camera slowly pulling back |

S10、S11 是全片高潮，**先做這兩鏡**，滿意再做其他的。S11 用 S10 的最後一格當起始圖，接起來最順。

## 實拍藥盒
| 檔名 | 秒數 | 拍什麼 |
|---|---|---|
| P01 | 5 | 兩隻手把藥盒放到木頭餐桌上 |
| P02 | 5 | 藥盒亮黃燈 → 手指按下按鈕 → 變綠燈 |
| P03 | 3 | 沒有人的餐桌，藥盒亮紅燈 |

用 App「設定 → 上課示範模式」就能讓燈號照順序亮，不會寫入真的紀錄。
拍攝時手機橫放、用支架固定、關掉閃光燈，不要拍到真的藥袋和姓名。

## 旁白與對白
| 檔名 | 開始秒數 | 誰 | 台詞 |
|---|---|---|---|
| V01 | 1 | 女兒旁白 | 小時候我生病，爸爸整晚沒睡 |
| V02 | 7.5 | 女兒旁白 | 他記得我每一次吃藥的時間 |
| V03 | 15.5 | 女兒旁白 | 現在，他卻常常忘了自己的 |
| V03b | 21 | 爸爸 | 今天的藥……我吃過了嗎？ |
| V04 | 29 | 女兒 | 爸，藥吃了沒？ |
| V05 | 33 | 爸爸 | 吃了啦，妳忙妳的 |
| V06 | 40 | 女兒 | 爸，以後讓它提醒你 |
| V07 | 49 | 女兒旁白 | 時間到，它會提醒 |
| V08 | 57.5 | 女兒旁白 | 吃了，我就知道 |
| V09 | 78 | 女兒 | 爸，中午的藥還沒記錄，你還好嗎？ |
| V10 | 87.5 | 爸爸 | ……還好有妳 |
| V11 | 95 | 女兒旁白 | 小時候，你記得我 |
| V12 | 101 | 女兒旁白 | 現在，換我記得你 |

## 其他
- `app/` 是單機展示版的真實截圖（稱呼改成「爸爸」、庫存調高，藥是範例）。畫面上有「單機展示」小字；正式版可換成雲端模式的截圖，檔名相同、同樣 824×1720 即可。
- 配樂由 `music.py` 合成，沒有用到別人的音樂。
