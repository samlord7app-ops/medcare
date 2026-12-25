#!/usr/bin/env python3
"""把分鏡組成 2 分鐘影片。
clips/S01.mp4、clips/P01.mp4… 有檔案就用真的片段，沒有就放提示卡。
voice/V01.mp3… 有檔案就自動放到對應的秒數。
用法：python3 video/build.py   → video/out/換我記得你.mp4
"""
import subprocess
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import music

ROOT = Path(__file__).resolve().parent
OUT, TMP = ROOT / 'out', ROOT / 'out' / 'tmp'
W, H, FPS = 1920, 1080, 30
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-{}.ttc'

# 代號, 開始, 結束, 說明
SHOTS = [
    ('S01', 0, 7, '深夜，年輕爸爸守在發燒的小女孩床邊'),
    ('S02', 7, 14, '爸爸看一眼時鐘，溫柔地餵女兒吃藥'),
    ('S03', 14, 20, '三十多年後，白髮爸爸獨自坐在餐桌前'),
    ('S04', 20, 26, '特寫：手停在藥袋上，想不起來吃過沒'),
    ('S05', 26, 32, '女兒在辦公室打電話回家'),
    ('S06', 32, 38, '爸爸笑著說吃了，眼神卻看向沒動的藥'),
    ('S07', 38, 43, '女兒回到家，和爸爸相視而笑'),
    ('P01', 43, 48, '實拍：藥盒放上餐桌'),
    ('P02', 48, 53, '實拍：藥盒亮燈，手按下按鈕'),
    ('U1', 53, 57, '時間到，大字提醒'),
    ('U2', 57, 62, '吃了，家人就看得到'),
    ('S08', 62, 67, '爸爸在公園下棋，忘了時間'),
    ('P03', 67, 70, '實拍：家裡的藥盒亮起紅燈'),
    ('U3', 70, 76, '沒吃，家人也會知道'),
    ('S09', 76, 82, '女兒看到手機，立刻打電話'),
    ('S10', 82, 87, '爸爸接起電話，愣住'),
    ('S11', 87, 92, '爸爸眼眶微紅，露出感激的笑'),
    ('S12', 92, 98, '傍晚，父女一起吃晚餐'),
    ('S13', 98, 104, '女兒幫爸爸夾菜，爸爸看著她'),
    ('S14', 104, 110, '窗邊暖光，兩人笑著聊天'),
    ('END', 110, 120, ''),
]
# 代號, 開始, 結束, 字幕
LINES = [
    ('V01', 1, 6.5, '小時候我生病，爸爸整晚沒睡'),
    ('V02', 7.5, 13, '他記得我每一次吃藥的時間'),
    ('V03', 15.5, 19.7, '現在，他卻常常忘了自己的'),
    ('V03b', 21.6, 25.5, '爸爸：今天的藥……我吃過了嗎？'),
    ('V04', 29.7, 32, '女兒：爸，藥吃了沒？'),
    ('V05', 33.9, 37, '爸爸：吃了啦，妳忙妳的'),
    ('V06', 40.3, 42.9, '女兒：爸，以後讓它提醒你'),
    ('V07', 49, 53, '時間到，它會提醒'),
    ('V08', 57.5, 61.5, '吃了，我就知道'),
    ('V09', 78.3, 82, '女兒：爸，中午的藥還沒記錄，你還好嗎？'),
    ('V10', 87.75, 91.5, '爸爸：……還好有妳'),
    ('V11', 95, 99.5, '小時候，你記得我'),
    ('V12', 101, 107, '現在，換我記得你'),
]

CLICK = 50.15    # 拇指按下藥盒按鈕的時間


def font(size, bold=True):
    return ImageFont.truetype(FONT.format('Bold' if bold else 'Regular'), size, index=3)  # 3 = 繁體


def center(d, y, text, f, fill, cx=W // 2):
    d.text((cx, y), text, font=f, fill=fill, anchor='mm')


def gradient(top, bottom):
    im = Image.new('RGB', (1, H))
    for y in range(H):
        im.putpixel((0, y), tuple(int(a + (b - a) * y / H) for a, b in zip(top, bottom)))
    return im.resize((W, H))


def card(code, text):
    real = code[0] == 'P'
    im = gradient((58, 40, 30), (24, 18, 16)) if real else gradient((36, 42, 58), (16, 18, 26))
    d = ImageDraw.Draw(im)
    center(d, 370, code, font(110), (255, 196, 110))
    center(d, 510, text.replace('實拍：', ''), font(56), 'white')
    center(d, 610, f'待放入 clips/{code}.mp4（{"請實拍" if real else "AI 生成"}）', font(32, False), (170, 175, 190))
    return im


def phone(code, text):
    alert = code == 'U3'
    im = gradient((255, 238, 230), (250, 205, 190)) if alert else gradient((255, 247, 232), (246, 222, 190))
    shot = Image.open(ROOT / 'app' / f'{code}.png').convert('RGB')
    h = 940
    w = round(shot.width * h / shot.height)
    shot = shot.resize((w, h), Image.LANCZOS)
    x, y = 1230, (H - h) // 2
    shadow = Image.new('L', (W, H), 0)
    ImageDraw.Draw(shadow).rounded_rectangle((x - 10, y + 10, x + w + 30, y + h + 34), 56, fill=110)
    im.paste((90, 60, 40), mask=shadow.filter(ImageFilter.GaussianBlur(24)))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((x - 16, y - 16, x + w + 16, y + h + 16), 56, fill=(25, 25, 30))
    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w, h), 42, fill=255)
    im.paste(shot, (x, y), mask)
    big = code in ('U2', 'U3')
    center(d, 330 if big else 500, text, font(84), (150, 40, 25) if alert else (70, 45, 30), 610)
    if big:                                    # 把「中午」那一格放大，看得清楚已服用／漏服
        box = Image.open(ROOT / 'app' / f'{code}.png').convert('RGB').crop((424, 256, 792, 523 if code == 'U2' else 487))
        box = box.resize((box.width * 2, box.height * 2), Image.LANCZOS)
        mask = Image.new('L', box.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle((3, 3, box.width - 4, box.height - 4), 62, fill=255)
        im.paste(box, (242, 420), mask)
    return im


def endcard():
    im = gradient((255, 248, 236), (250, 224, 190))
    icon = Image.open(ROOT.parent / 'server/public/icon-512.png').convert('RGBA').resize((210, 210), Image.LANCZOS)
    im.paste(icon, (W // 2 - 105, 150), icon)
    d = ImageDraw.Draw(im)
    center(d, 450, '用藥小幫手', font(120), (70, 45, 30))
    center(d, 580, '讓牽掛，有回應。', font(64), (150, 85, 45))
    qr = ROOT / 'qr.png'
    if qr.exists():
        im.paste(Image.open(qr).convert('RGB').resize((250, 250), Image.NEAREST), (W // 2 - 125, 665))
    else:
        d.rounded_rectangle((W // 2 - 210, 725, W // 2 + 210, 845), 60, fill=(150, 85, 45))
        center(d, 785, '敬請期待', font(60), (255, 248, 236))
    center(d, 995, '人物畫面由 AI 生成｜本產品為生活提醒工具，不是醫療器材，用藥請遵照醫師、藥師指示', font(28, False), (110, 85, 65))
    return im


def ff(*a):
    r = subprocess.run(['ffmpeg', '-y', '-v', 'error', *map(str, a)], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr)


def segment(shot):
    code, t0, t1, text = shot
    dur, out = t1 - t0, TMP / f'{code}.mp4'
    enc = ['-an', '-frames:v', dur * FPS, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', 18, '-pix_fmt', 'yuv420p', out]
    clip = next((p for p in sorted((ROOT / 'clips').glob(f'{code}.*')) if p.suffix.lower() in ('.mp4', '.mov', '.webm')), None)
    if clip:
        have = float(subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(clip)]))
        slow = min(1.35, max(1, dur / have))   # 片段太短就放慢，最多 1.35 倍，再不夠停在最後一格
        ff('-i', clip, '-vf', f'setpts={slow}*(PTS-STARTPTS),scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},'
           f'setsar=1,fps={FPS},tpad=stop_mode=clone:stop_duration={dur}', *enc)
        return code
    im = endcard() if code == 'END' else phone(code, text) if code[0] == 'U' else card(code, text)
    png = TMP / f'{code}.png'
    im.save(png)
    ff('-loop', 1, '-framerate', FPS, '-i', png, '-t', dur, *['ultrafast' if x == 'veryfast' else x for x in enc])
    return None


def click(path):
    """按下藥盒按鈕的「喀」聲：按下與放開各一下。"""
    sr = 44100
    t = np.arange(int(sr * .05)) / sr
    x = np.zeros(int(sr * 1.3))
    rng = np.random.default_rng(1)
    for at, f, g in ((0, 1900, .34), (.98, 2500, .16)):
        n = int(at * sr)
        x[n:n + len(t)] += g * (np.sin(2 * np.pi * f * t) * np.exp(-t * 190) + .5 * np.sin(2 * np.pi * 320 * t) * np.exp(-t * 90)
                                + .5 * rng.standard_normal(len(t)) * np.exp(-t * 420))
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(sr)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


def stamp(t):
    return f'{int(t // 3600)}:{int(t // 60) % 60:02d}:{t % 60:05.2f}'


def main():
    assert SHOTS[0][1] == 0 and SHOTS[-1][2] == 120 and all(a[2] == b[1] for a, b in zip(SHOTS, SHOTS[1:]))
    TMP.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as ex:
        wav = TMP / 'music.wav'                # 配樂沒改就沿用，組片比較快
        fresh = wav.exists() and wav.stat().st_mtime > (ROOT / 'music.py').stat().st_mtime
        m = ex.submit((lambda _: None) if fresh else music.main, wav)
        used = [c for c in ex.map(segment, SHOTS) if c]
        m.result()
    click(TMP / 'click.wav')
    (TMP / 'list.txt').write_text(''.join(f"file '{s[0]}.mp4'\n" for s in SHOTS))
    (TMP / 'sub.ass').write_text(
        f'[Script Info]\nPlayResX: {W}\nPlayResY: {H}\n[V4+ Styles]\n'
        'Format: Name,Fontname,Fontsize,PrimaryColour,OutlineColour,BackColour,Bold,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV\n'
        'Style: D,Noto Sans CJK TC,58,&H00FFFFFF,&H00202020,&H80000000,-1,1,4,1,2,80,80,70\n'
        '[Events]\nFormat: Start,End,Style,Text\n' +
        ''.join(f'Dialogue: {stamp(a)},{stamp(b)},D,{{\\fad(250,250)}}{t}\n' for _, a, b, t in LINES), encoding='utf-8')
    voices = [(p, a) for c, a, _, _ in LINES for p in sorted((ROOT / 'voice').glob(f'{c}.*'))[:1]]
    args, fc = [], []
    for i, (p, a) in enumerate(voices, 2):
        args += ['-i', p]
        fc.append(f'[{i}:a]aresample=44100,aformat=channel_layouts=stereo,adelay={int(a * 1000)}:all=1[v{i}];')
    if voices:
        fc.append(''.join(f'[v{i}]' for i in range(2, 2 + len(voices))) + f'amix={len(voices)}:normalize=0,apad=whole_dur=120,asplit[vo][key];'
                  '[1:a][key]sidechaincompress=threshold=0.012:ratio=9:attack=60:release=700[bg];[bg][vo]amix=2:normalize=0,')
    else:
        fc.append('[1:a]anull,')
    args += ['-i', TMP / 'click.wav']
    k = 2 + len(voices)
    fc[-1] = fc[-1].rstrip(',') + f"[mx];[{k}:a]aformat=channel_layouts=stereo,adelay={int(CLICK * 1000)}:all=1,apad=whole_dur=120[ck];[mx][ck]amix=2:normalize=0,"
    sub = str(TMP / 'sub.ass').replace('\\', '/').replace(':', '\\:')
    fc.append(f"alimiter=limit=0.85:level=false[a];[0:v]subtitles='{sub}',fade=in:0:20,fade=out:st=119:d=1[v]")
    out = OUT / '換我記得你.mp4'
    ff('-f', 'concat', '-i', TMP / 'list.txt', '-i', TMP / 'music.wav', *args, '-filter_complex', ''.join(fc), '-map', '[v]', '-map', '[a]',
       '-t', 120, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', 21, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out)
    miss = [s[0] for s in SHOTS if s[0][0] in 'SP' and s[0] not in used]
    print(out, '\n已放入：', ' '.join(used) or '無', '\n還缺：', ' '.join(miss) or '無', '\n旁白：', len(voices), '/', len(LINES))


if __name__ == '__main__':
    main()
