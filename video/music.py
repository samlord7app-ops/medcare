"""自製配樂（程式合成，沒有版權問題）。70 BPM、35 小節，剛好 120 秒。"""
import wave
import numpy as np

SR, BAR = 44100, 120 / 35
BEAT = BAR / 4
N = int(SR * 120)
rng = np.random.default_rng(7)


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def add(buf, t, sig, pan=0.0):
    i = int(t * SR)
    sig = sig[: max(0, N - i)]
    buf[0, i:i + len(sig)] += sig * (1 - pan) ** .5
    buf[1, i:i + len(sig)] += sig * (1 + pan) ** .5


def piano(m, vel, dur=4.5):
    t = np.arange(int(dur * SR)) / SR
    f = hz(m)
    s = sum(np.sin(2 * np.pi * f * k * (1 + .0004 * k * k) * t) * a * np.exp(-t * (.75 + .55 * k))
            for k, a in enumerate([1, .42, .16, .07, .03], 1))
    return s * vel * np.minimum(1, t / .012) * np.minimum(1, (dur - t) / .3)


def strings(m, vel, dur):
    t = np.arange(int((dur + 1.2) * SR)) / SR
    s = 0
    for d in (-.0035, 0, .004):
        ph = 2 * np.pi * hz(m) * (1 + d) * t + .05 * np.sin(2 * np.pi * 5.1 * t + d * 900)
        s = s + sum(np.sin(k * ph) / k ** 1.7 for k in range(1, 7))
    return s * vel * np.minimum(1, t / 1.0) * np.clip((dur + 1.2 - t) / 1.2, 0, 1)


# D 大調：低音、三個和弦音
CH = {'D': (38, 62, 66, 69), 'A': (37, 61, 64, 69), 'Bm': (35, 62, 66, 71), 'G': (31, 62, 67, 71), 'Em': (40, 64, 67, 71)}
PROG = ['D', 'A', 'Bm', 'G']
TUNE = [78, 76, 74, 71, 74, 73, 71, 69]


def main(path):
    p, s = np.zeros((2, N)), np.zeros((2, N))
    for b in range(35):
        t0 = b * BAR
        if 18 <= b < 22:                      # 62–76 秒：音樂抽掉，只剩低音心跳和單音
            tt = np.arange(int(.35 * SR)) / SR
            for q in (0, .32, 2 * BEAT, 2 * BEAT + .32):
                add(p, t0 + q, np.sin(2 * np.pi * 52 * tt) * np.exp(-tt * 14) * .5)
            if b in (19, 21):
                add(p, t0, piano(74, .16), .2)
            continue
        c = CH['D'] if b >= 33 else CH['Em'] if b == 21 else CH[PROG[(b if b < 18 else b - 22) % 4]]
        full, end = 22 <= b < 32, b >= 32
        v = .20 if b < 11 else .24 if b < 18 else .32 if full else .2
        add(p, t0, piano(c[0] + 12, v), -.2)
        if b < 34:
            pat = [1, 2, 3, 2] if b < 11 or end else [1, 2, 3, 2, 3, 2, 3, 2]
            for i, k in enumerate(pat):
                add(p, t0 + i * BAR / len(pat) + rng.uniform(0, .012), piano(c[k], v * .55), .1)
        if b % 2 == 0 and b >= 2 and b < 34:   # 主旋律
            for i in range(2):
                add(p, t0 + i * BAR, piano(TUNE[(b + i) % 8] + (12 if full else 0), v * .95), .25)
        if b >= 11:
            sv = .022 + .003 * (b - 11) if b < 18 else .05 if full else .03
            for j, k in enumerate((1, 2, 3)):
                add(s, t0, strings(c[k], sv, BAR), (-.4, 0, .4)[j])
            add(s, t0, strings(c[0] + 12, sv * 1.2, BAR), 0)
            if full:
                add(s, t0, strings(c[2 + b % 2] + 12, sv * .7, BAR), .3)
    dry = p + s
    n = int(2.4 * SR)                          # 殘響
    e = np.exp(-np.arange(n) / SR * 2.6)
    size = 1 << (N + n).bit_length()
    out = np.empty_like(dry)
    for ch in range(2):
        ir = np.convolve(rng.normal(size=n) * e, np.ones(12) / 12, 'same')
        ir /= np.sqrt((ir ** 2).sum())
        out[ch] = dry[ch] + .33 * np.fft.irfft(np.fft.rfft(dry[ch], size) * np.fft.rfft(ir, size), size)[:N]
    out[:, -3 * SR:] *= np.linspace(1, 0, 3 * SR)
    out *= .8 / np.abs(out).max()
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((out.T * 32767).astype('<i2').tobytes())
