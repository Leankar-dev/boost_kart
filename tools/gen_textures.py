"""Gera todas as texturas do jogo (Pillow + NumPy). Uso: python tools/gen_textures.py"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "assets" / "textures"
OUT.mkdir(parents=True, exist_ok=True)


def rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def noise(h, w, beta, seed, stretch=1.0):
    """Ruído fractal por FFT: periódico nas duas direções, logo repete sem emendas."""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None] * h
    fx = np.fft.fftfreq(w)[None, :] * w * stretch
    f = np.sqrt(fx ** 2 + fy ** 2)
    f[0, 0] = 1
    spec = np.fft.fft2(rng.standard_normal((h, w))) / f ** beta
    spec[0, 0] = 0
    n = np.real(np.fft.ifft2(spec))
    lo, hi = np.percentile(n, [1, 99])
    return np.clip((n - lo) / (hi - lo), 0, 1)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t)[..., None]
    return a * (1 - t) + b * t


def save(arr, name, q=88):
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    im.save(OUT / name, **({"quality": q} if name.endswith("jpg") else {"optimize": True}))
    print("ok", name)


# ------------------------------------------------------------------ solo
def ground(name, dark, mid, light, speck=None, seed=1):
    n1, n2, n3 = noise(512, 512, 1.5, seed), noise(512, 512, .7, seed + 1), noise(512, 512, .1, seed + 2)
    img = mix(rgb(dark), rgb(mid), smooth(.2, .6, n1 * .6 + n2 * .4))
    img = mix(img, rgb(light), smooth(.55, .95, n1 * .4 + n2 * .6) * .8)
    img = img * (1 + (n3 - .5)[..., None] * .16)
    if speck:
        img = mix(img, rgb(speck), smooth(.9, .97, noise(512, 512, .45, seed + 3)) * .75)
    save(img, f"ground_{name}.jpg")


ground("vale", "#5f9a3c", "#78b14a", "#96c75c", "#f3f0c8", 10)
ground("costa", "#e2c489", "#efd7a0", "#f8e7bd", "#fff6df", 20)
ground("canion", "#b5633a", "#cd7b4a", "#de9660", "#8f4a2e", 30)
ground("pico", "#d3e0ee", "#e8f0f8", "#fbfdff", None, 40)

# Cidade: lajes de concreto com juntas
y, x = np.mgrid[0:512, 0:512]
slab = mix(rgb("#4a4a60"), rgb("#5b5b74"), noise(512, 512, 1.2, 50))
tone = np.random.default_rng(5).uniform(.88, 1.1, (4, 4))
slab = slab * tone[y // 128, x // 128][..., None]
joint = (x % 128 < 3) | (y % 128 < 3)
slab[joint] *= .6
save(slab, "ground_neon.jpg")


# -------------------------------------------------------------- asfalto
def road(name, base, line, dash, seed, glow=False, grit=.2):
    S = 1024
    x = (np.arange(S)[None, :] + .5) / S * np.ones((S, 1))
    y = (np.arange(S)[:, None] + .5) / S * np.ones((1, S))
    n = noise(S, S, 1.1, seed)
    fine = noise(S, S, 0, seed + 1)
    img = rgb(base) * (0.9 + n[..., None] * .2) * (1 - grit / 2 + fine[..., None] * grit)
    for c in (.3, .7):  # faixas escurecidas por onde passam os pneus
        img *= (1 - .13 * np.exp(-((x - c) / .07) ** 2))[..., None]
    cracks = smooth(.012, .0, np.abs(noise(S, S, 1.4, seed + 2) - .5)) * smooth(.55, .8, noise(S, S, 1.6, seed + 3))
    img *= (1 - cracks * .3)[..., None]
    wear = .75 + .25 * smooth(.2, .5, noise(S, S, .8, seed + 4))
    edge = ((np.abs(x - .035) < .009) | (np.abs(x - .965) < .009))
    mid = (np.abs(x - .5) < .008) & (((y * 2) % 1) < .5)
    img = mix(img, rgb(line), edge * wear)
    img = mix(img, rgb(dash), mid * wear)
    save(img, f"road_{name}.jpg")
    if glow:
        e = np.zeros((S, S, 3))
        e[edge] = rgb(line)
        e[mid] = rgb(dash)
        save(e, f"road_{name}_glow.jpg")


road("vale", "#575a63", "#f7f3e8", "#f7f3e8", 100)
road("costa", "#6a6d75", "#fffaf0", "#ffcf4a", 110)
road("canion", "#7b6157", "#f3dfc4", "#f3dfc4", 120, grit=.3)
road("pico", "#667384", "#ffffff", "#ff8a3c", 130)
road("neon", "#33334a", "#2ff0df", "#ffb02e", 140, glow=True)


# -------------------------------------------------- faixas e elementos
def stripes(name, a, b):
    img = np.where((np.arange(128)[:, None] < 64)[..., None] * np.ones((1, 32, 1)), rgb(a), rgb(b))
    img = img * (.93 + noise(128, 32, .8, 3)[..., None] * .1)
    save(img, f"curb_{name}.png")


stripes("vale", "#e2392b", "#fbf6ea")
stripes("costa", "#13a99c", "#fbf6ea")
stripes("canion", "#f2a21c", "#4a2c20")
stripes("pico", "#1f6fd1", "#ffffff")
stripes("neon", "#ff3d7f", "#22223a")

checker = np.indices((8, 8)).sum(0) % 2
save(np.kron(checker, np.ones((32, 32)))[..., None] * np.ones(3) * 225 + 20, "checker.png")

# Pad de turbo: divisas apontando para cima (sentido da pista)
S = 256
im = Image.new("RGBA", (S * 2, S * 2), (255, 92, 20, 255))
d = ImageDraw.Draw(im)
for k in range(-1, 3):
    y0 = k * 256
    d.polygon([(0, y0 + 200), (256, y0 + 40), (512, y0 + 200), (512, y0 + 320), (256, y0 + 160), (0, y0 + 320)], fill=(255, 214, 64, 255))
im = im.resize((S, S), Image.LANCZOS)
im.save(OUT / "boost.png", optimize=True)

im = Image.new("RGB", (512, 512), (240, 236, 224))
d = ImageDraw.Draw(im)
for k in range(-2, 8):
    d.polygon([(k * 128, 512), (k * 128 + 64, 512), (k * 128 + 64 + 256, 0), (k * 128 + 256, 0)], fill=(255, 122, 26))
im.resize((256, 256), Image.LANCZOS).save(OUT / "ramp.png", optimize=True)

# Gelo com borda irregular em alfa
n = noise(512, 512, 1.5, 60)
yy, xx = np.mgrid[-1:1:512j, -1:1:512j]
r = np.maximum(np.abs(xx), np.abs(yy)) ** 3 + (n - .5) * .55
veins = smooth(.02, 0, np.abs(noise(512, 512, 1.3, 61) - .5))
col = mix(mix(rgb("#8fd0f0"), rgb("#c9eefc"), n), rgb("#ffffff"), veins * .8)
save(np.dstack([col, smooth(.95, .75, r) * 225]), "ice.png")

# Mapa de normais da água
h = noise(256, 256, 1.4, 70)
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 7
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 7
nz = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1)
save(np.dstack([-gx * nz, -gy * nz, nz]) * 127.5 + 127.5, "water_normal.png")

# Partícula e sombra de contato
yy, xx = np.mgrid[-1:1:64j, -1:1:64j]
r = np.hypot(xx, yy)
white = np.ones((64, 64, 3)) * 255
save(np.dstack([white, smooth(1, .1, r) * 255]), "particle.png")
yy, xx = np.mgrid[-1:1:128j, -1:1:128j]
r = np.maximum(np.abs(xx) ** 3 + np.abs(yy) ** 3, 0) ** (1 / 3)
save(np.dstack([np.zeros((128, 128, 3)), smooth(1, .35, r) * 150]), "shadow.png")


# ------------------------------------------------------------------ céus
def sky(name, top, mid, horizon, cloud, cover, az, el, sun, layers, seed, stars=False, sun_size=.035):
    """Panorama equirretangular. az/el (radianos) devem bater com env.sun em tracks.js."""
    H, W = 1024, 2048
    v = np.arange(H)[:, None] / H
    alt = (.5 - v) * np.pi * np.ones((1, W))
    lon = (np.arange(W)[None, :] / W - .5) * 2 * np.pi * np.ones((H, 1))
    img = mix(mix(rgb(horizon), rgb(mid), smooth(0, .45, alt)), rgb(top), smooth(.3, 1.4, alt))

    cosd = np.sin(alt) * np.sin(el) + np.cos(alt) * np.cos(el) * np.cos(lon - az)
    ang = np.arccos(np.clip(cosd, -1, 1))
    img = mix(img, rgb(sun), np.exp(-ang * 3.2) * .55)

    if stars:
        rng = np.random.default_rng(seed)
        for _ in range(1300):
            sy, sx, b = int(rng.uniform(40, 480)), int(rng.uniform(0, W)), rng.uniform(.3, 1)
            img[sy, sx] = img[sy, sx] * (1 - b) + 255 * b
    if cover:
        n = noise(H, W, 1.75, seed, .55) * .75 + noise(H, W, 1.1, seed + 1, .6) * .25
        c = smooth(1 - cover, 1 - cover + .22, n) * smooth(.04, .22, alt) * smooth(1.5, .9, alt)
        shade = smooth(.0, .5, np.roll(n, 14, 0) - n + .25)
        img = mix(img, mix(rgb(cloud), rgb(cloud) * .86, shade), c * .92)
    img = mix(img, np.array([255., 255, 250]), smooth(sun_size, sun_size * .75, ang))

    # Silhuetas em camadas, da mais distante para a mais próxima
    for i, (color, base, amp, beta, step) in enumerate(layers):
        r1 = noise(4, W, beta, seed + 20 + i)[0]
        if step:  # platôs / prédios
            blocks = np.repeat(np.random.default_rng(seed + i).random(W // step), step)[:W]
            r1 = np.round(blocks * 5) / 5 if beta > 1 else blocks
        ridge = (base + amp * r1)[None, :]
        m = smooth(-.004, .004, ridge - alt)
        img = mix(img, rgb(color), m * (alt > -.02))
        if stars and step:  # janelas acesas na cidade distante
            win = (np.arange(H)[:, None] % 6 < 2) & (np.arange(W)[None, :] % 7 < 3)
            lit = np.random.default_rng(seed + 9 + i).random((H // 6 + 1, W // 7 + 1))[np.arange(H)[:, None] // 6, np.arange(W)[None, :] // 7] > .72
            img = mix(img, rgb("#ffc56b"), (m > .9) * (alt > .01) * win * lit * .7)
    img = mix(img, rgb(horizon), smooth(.03, -.01, alt))
    save(img, f"sky_{name}.jpg", 90)


sky("vale", "#2f86d6", "#7fc0ec", "#cfe9f2", "#ffffff", .42, .7, .85, "#fff6d8",
    [("#a9cfc6", .04, .10, 1.5, 0), ("#86b98f", .02, .07, 1.3, 0)], 200)
sky("costa", "#1583cf", "#66c7ea", "#d6f1f0", "#ffffff", .32, .5, .95, "#fff4d0",
    [("#a5d3d8", -.02, .08, 1.7, 0)], 210)
sky("canion", "#3d7fb8", "#a8c4c4", "#f6d3a4", "#fff0dc", .26, 2.4, .6, "#ffe2a8",
    [("#dfa67c", .03, .13, 2, 64), ("#c67f58", .01, .09, 2, 128)], 220)
sky("pico", "#4d86bf", "#a6c8e4", "#dbe7f3", "#ffffff", .36, 1.9, .5, "#fff0dc",
    [("#b4cade", .05, .24, 1.15, 0), ("#93b0cb", .02, .14, 1.05, 0)], 230)
sky("neon", "#0d0e2a", "#1d1a45", "#2c2350", "#3d2f66", .25, 2.2, .9, "#8d86d8",
    [("#231d47", .02, .20, .5, 32), ("#17132f", .01, .12, .5, 16)], 240, stars=True, sun_size=.05)
