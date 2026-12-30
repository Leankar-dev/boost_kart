import wave
from pathlib import Path
import numpy as np

SR = 22050
OUT = Path(__file__).resolve().parent.parent / "assets" / "audio"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(42)


def save(name, x, peak=.85):
    x = np.asarray(x) / (np.max(np.abs(x)) + 1e-9) * peak
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())
    print("ok", name)


def T(d): return np.arange(int(SR * d)) / SR
def phase(f, t): return 2 * np.pi * np.cumsum(np.broadcast_to(f, t.shape)) / SR
def saw(p): return 2 * ((p / (2 * np.pi)) % 1) - 1
def sq(p, d=.5): return np.where((p / (2 * np.pi)) % 1 < d, 1., -1.)
def tri(p): return 2 * np.abs(saw(p)) - 1


def band(x, lo, hi):
    s, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(s / (1 + (f / hi) ** 4) * (1 - 1 / (1 + (f / max(lo, 1)) ** 4)), len(x))


def nz(t): return rng.standard_normal(len(t))
def env(t, a=.005, d=6.): return np.minimum(t / a, 1) * np.exp(-t * d) * np.clip((t[-1] - t) / .01, 0, 1)


t = T(1.0)
eng = sum(np.sin(2 * np.pi * 45 * k * t + k * k) / k ** .8 for k in range(1, 16)) * (1 + .35 * np.sin(2 * np.pi * 15 * t))
save("engine", band(eng, 40, 1400) + band(nz(t), 200, 900) * .3, .7)
save("drift", band(nz(t), 900, 2600) + band(nz(t), 300, 700) * .4 + .3 * np.sin(2 * np.pi * 720 * t + 2 * np.sin(2 * np.pi * 11 * t)), .6)
t = T(.9); save("boost", (band(nz(t), 300, 5000) * np.exp(-t * 3) + .5 * saw(phase(120 + 520 * t, t)) * np.exp(-t * 4)) * np.minimum(t / .02, 1))
t = T(.45); save("pickup", sum(np.where(t >= i * .07, tri(phase(f, t)) * np.exp(-np.clip(t - i * .07, 0, 9) * 12), 0) for i, f in enumerate((660, 880, 1320))))
t = T(.7); save("hit", band(nz(t), 60, 1800) * env(t, .002, 9) * 2 + np.sin(phase(260 * np.exp(-t * 6) + 50, t)) * env(t, .002, 6))
t = T(.3); save("wall", band(nz(t), 80, 1200) * env(t, .002, 16) + np.sin(phase(110 * np.exp(-t * 8) + 40, t)) * env(t, .002, 14))
t = T(.18); save("bump", np.sin(phase(190 * np.exp(-t * 14) + 60, t)) * env(t, .002, 22) + band(nz(t), 300, 1500) * env(t, .002, 40) * .4)
t = T(.3); save("land", np.sin(phase(120 * np.exp(-t * 10) + 45, t)) * env(t, .002, 12) + band(nz(t), 200, 900) * env(t, .003, 18))
t = T(.35); save("count", (sq(phase(440, t), .4) * .5 + np.sin(phase(440, t))) * env(t, .004, 8))
t = T(.9); save("go", (sq(phase(880, t), .4) * .4 + np.sin(phase(880, t)) + .5 * np.sin(phase(1320, t))) * env(t, .004, 3.5))
t = T(.6); save("shot", saw(phase(900 * np.exp(-t * 5) + 120, t)) * env(t, .004, 6) + band(nz(t), 500, 3000) * env(t, .003, 12))
t = T(.4); save("drop", np.sin(phase(500 * np.exp(-t * 9) + 90 + 40 * np.sin(60 * t), t)) * env(t, .004, 7))
t = T(.7); save("shield", (np.sin(phase(500 + 700 * t, t)) + .5 * np.sin(phase(752 + 1050 * t, t))) * env(t, .05, 3.5))
t = T(.16); save("charge", tri(phase(700 + 2400 * t, t)) * env(t, .004, 12))
t = T(.09); save("click", np.sin(phase(1150, t)) * env(t, .002, 45))
t = T(.05); save("move", np.sin(phase(720, t)) * env(t, .002, 60), .5)
t = T(.6); save("lap", sum(np.where(t >= i * .12, np.sin(phase(f, t)) * np.exp(-np.clip(t - i * .12, 0, 9) * 7), 0) for i, f in enumerate((784, 1175))))


def hz(m): return 440 * 2 ** ((m - 69) / 12)


def song(name, bpm, root, prog, lead, wave_lead, bass_pat, kick, snare, hat, swing=0., scale=(0, 2, 4, 7, 9), pad=.1):
    spb = 60 / bpm
    step = spb / 4
    n = int(round(len(prog) * 16 * step * SR))
    mix = np.zeros(n)

    def put(sig, at, gain):
        i = int(at * SR)
        idx = (i + np.arange(len(sig))) % n
        np.add.at(mix, idx, sig * gain)

    def note(m, dur, kind, d=5.):
        t = T(dur)
        p = phase(hz(m), t)
        w = {"sq": lambda: sq(p, .3) * .5 + .3 * np.sin(p), "tri": lambda: tri(p), "saw": lambda: band(saw(p) + saw(p * 1.006), 60, 2600) * .6,
             "pluck": lambda: np.sin(p + 2.2 * np.exp(-t * 14) * np.sin(p * 2))}[kind]()
        return w * env(t, .006, d)

    tk = T(.22); K = np.sin(phase(130 * np.exp(-tk * 28) + 46, tk)) * env(tk, .001, 13)
    ts = T(.2); Sn = (band(nz(ts), 700, 6000) + .6 * np.sin(phase(190, ts))) * env(ts, .001, 20)
    th = T(.05); H = band(nz(th), 5000, 10000) * env(th, .001, 70)
    for bar, (deg, minor) in enumerate(prog):
        base = root + deg
        for s in range(16):
            at = (bar * 16 + s + (swing if s % 2 else 0)) * step
            if kick[s] == "x": put(K, at, .95)
            if snare[s] == "x": put(Sn, at, .42)
            if hat[s] == "x": put(H, at, .2 if s % 4 else .3)
            b = bass_pat[s]
            if b != ".": put(note(base - 24 + {"0": 0, "5": 7, "8": 12}[b], step * 1.9, "saw", 6), at, .55)
            c = lead[bar % len(lead)][s]
            if c != ".":
                k = int(c, 16)
                m = root + 12 + scale[k % len(scale)] + 12 * (k // len(scale))
                put(note(m, step * 4, wave_lead, 5), at, .30)
                put(note(m, step * 4, wave_lead, 6), at + step * 3, .09)
        for iv in (0, 3 if minor else 4, 7):
            t = T(spb * 4)
            put(tri(phase(hz(base + iv), t)) * np.minimum(t / .08, 1) * np.minimum((t[-1] - t) / .15, 1), bar * 16 * step, pad)
    save(f"music_{name}", np.tanh(mix * 1.1), .8)


F, B = "x...x...x...x...", "....x.......x..."
A = [(0, 0), (9, 1), (5, 0), (7, 0)] * 2
song("menu", 112, 60, A, ["4..5..4.2...0...", "2..4..5.4...2...", "5..4..2.4.5.7...", "4...2...1..2...."], "pluck", "0..0..8.0..0..5.", F, B, "x.x.x.x.x.x.x.x.", .12)
song("vale", 132, 62, A, ["0.2.4.4.5.4.2...", "2.4.5.5.7.5.4...", "5.5.4.2.4...2...", "1.2.4...6.4.2..."], "sq", "0.8.0.8.0.8.5.8.", F, B, "..x...x...x...x.", 0)
song("costa", 122, 65, [(0, 0), (5, 0), (7, 0), (5, 0)] * 2, ["4..4.5.4...2....", "5..5.7.5...4....", "6..6.7.6.4.2....", "5..4..2..0......"], "pluck", "0..8..5.0..8..5.", "x..x..x.x..x..x.", "...x..x....x..x.", "xxxxxxxxxxxxxxxx", .1)
song("canion", 126, 57, [(0, 1), (0, 1), (8, 0), (7, 0)] * 2, ["0..0.2.3...2.0..", "3..3.4.5...4.3..", "5.4.3.2.3...0...", "4...3...2.1.2..."], "saw", "0.00.00.0.00.55.", "x..x..x.x..x..x.", B, "x.xxx.xxx.xxx.xx", 0, (0, 3, 5, 7, 10))
song("pico", 138, 64, [(0, 1), (8, 0), (3, 0), (10, 0)] * 2, ["5.7.5.4.2.4.5...", "7.5.4.5.7...5...", "4.2.0.2.4.5.4...", "2.4.5.7.9...7..."], "pluck", "0.0.8.0.0.0.5.8.", F, B, "x.xxx.xxx.xxx.xx", 0, (0, 3, 5, 7, 10), .13)
song("neon", 146, 57, [(0, 1), (8, 0), (5, 1), (7, 0)] * 2, ["0.35.35.7.5.3.0.", "3.57.57.8.7.5.3.", "5.35.35.7.8.a...", "a.8.7.5.7.5.3.2."], "saw", "0080008000800058", F, B, "..x...x...x...xx", 0, (0, 3, 5, 7, 10), .12)

song("fazenda", 118, 55, [(0, 0), (0, 0), (5, 0), (0, 0), (7, 0), (7, 0), (0, 0), (7, 0)], ["4.44.4.5.4.2.2..", "2.22.2.4.2.0.0..", "5.55.5.7.5.4.4..", "4.4.2.2.0...0...", "6.66.6.5.4.3.3..", "3.4.5.6.5.4.2...", "7.77.5.4.2.4....", "3.3.2.1.0......."], "pluck", "0.....5.8...5...", "x.......x.......", "....x.....x.x...", "x.xxx.xxx.xxx.xx", .16, (0, 2, 4, 5, 7, 9, 11), .08)

rng = np.random.default_rng(77)
t = T(.75)
crack = band(nz(t), 500, 6500) * env(t, .001, 26) * 1.6 + np.sin(phase(170 * np.exp(-t * 9) + 62, t)) * env(t, .001, 15)
for at, f, g in ((.03, 940, .7), (.07, 1420, .5), (.13, 760, .55), (.21, 1180, .35), (.31, 640, .3), (.42, 880, .2)):
    i = int(at * SR)
    k = t[: len(t) - i]
    crack[i:] += g * (np.sin(phase(f, k)) * np.exp(-k * 48) + .6 * np.sin(phase(f * 1.63, k)) * np.exp(-k * 70) + band(nz(k), 900, 5000) * np.exp(-k * 60))
save("fence", crack, .9)
