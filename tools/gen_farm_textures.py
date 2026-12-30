import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "assets" / "textures"
CACHE = HERE / ".cache"
CACHE.mkdir(exist_ok=True)
API = "https://api.polyhaven.com/files/"
SKY = "kloofendal_48d_partly_cloudy_puresky"
WANT = {
    "gravel_road": ["Diffuse", "nor_gl"], "red_dirt_mud_01": ["Diffuse", "nor_gl"], "leafy_grass": ["Diffuse"],
    "farm_soil": ["Diffuse"], "forest_leaves_03": ["Diffuse"], "weathered_brown_planks": ["Diffuse", "nor_gl"],
    "weathered_planks": ["Diffuse"], "tree_small_02": ["Diffuse"], "clay_roof_tiles_02": ["Diffuse"],
    "island_tree_01": ["leaves_diff"], "jacaranda_tree": ["leaves_diff"], "fern_02": ["Diffuse", "Alpha"],
    "fir_tree_01": ["twig_diff", "twig_alpha"], "grass_medium_02": ["Diffuse"],
}


def fetch(url, *extra):
    return subprocess.run(["curl", "-sfL", "-A", "asset-fetch/1.0", url, *extra], capture_output=True, check=True).stdout


def grab(item):
    name, maps = item
    if all((CACHE / f"{name}_{m}.png").exists() or (CACHE / f"{name}_{m}.jpg").exists() for m in maps):
        return
    info = json.loads(fetch(API + name))
    for m in maps:
        f = info[m]["1k"]
        ext = "png" if any(k in m for k in ("leaves", "twig", "Alpha")) or name == "grass_medium_02" or name == "fern_02" else "jpg"
        fetch(f[ext]["url"], "-o", str(CACHE / f"{name}_{m}.{ext}"))


with ThreadPoolExecutor(8) as pool:
    list(pool.map(grab, WANT.items()))
if not (CACHE / "sky.jpg").exists():
    fetch(f"https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/{SKY}.jpg", "-o", str(CACHE / "sky.jpg"))


def load(name, mode="RGB"):
    f = next(CACHE.glob(name + ".*"))
    return np.asarray(Image.open(f).convert(mode), float)


def save(arr, name, size=None, q=84):
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    if size:
        im = im.resize(size, Image.LANCZOS)
    im.save(OUT / name, **({"quality": q, "exact": True, "method": 4} if name.endswith("webp") else {"quality": q}))
    print("ok", name, (OUT / name).stat().st_size // 1024, "KB")


def tone(img, target, keep=.35, contrast=1.0):
    mean = img.mean((0, 1))
    lum = img.mean(2, keepdims=True) / mean.mean()
    out = np.array(target, float) * (1 + (lum - 1) * contrast)
    return out * (1 - keep) + img / mean * np.array(target, float) * keep


def noise(h, w, beta, seed):
    rng = np.random.default_rng(seed)
    f = np.hypot(np.fft.fftfreq(h)[:, None] * h, np.fft.fftfreq(w)[None, :] * w)
    f[0, 0] = 1
    n = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((h, w))) / f ** beta))
    lo, hi = np.percentile(n, [1, 99])
    return np.clip((n - lo) / (hi - lo), 0, 1)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


pebbles = smooth(.5, .72, noise(1024, 1024, 1.1, 4))[..., None]
dirt = tone(load("gravel_road_Diffuse"), (168, 104, 66), .3, 1.5) * (1 - pebbles) + tone(load("red_dirt_mud_01_Diffuse"), (156, 95, 60), .55, 1.0) * pebbles
save(dirt, "farm_dirt.jpg")
save(load("gravel_road_nor_gl") * (1 - pebbles) + load("red_dirt_mud_01_nor_gl") * pebbles, "farm_dirt_n.jpg")
save(tone(load("leafy_grass_Diffuse"), (112, 128, 58), .5, 1.25), "farm_grass.jpg")
save(tone(load("farm_soil_Diffuse"), (118, 72, 46), .5, 1.2), "farm_soil.jpg")
save(tone(load("forest_leaves_03_Diffuse"), (92, 78, 48), .6, 1.0), "farm_forest.jpg")
save(load("weathered_brown_planks_Diffuse") * 1.38, "farm_wood.jpg")
save(load("weathered_brown_planks_nor_gl"), "farm_wood_n.jpg", (512, 512))
save(load("tree_small_02_Diffuse") * 1.3, "farm_bark.jpg", (512, 1024))
save(load("clay_roof_tiles_02_Diffuse") * np.array([.86, .84, .9]), "farm_roof.jpg", (512, 512))

mask = np.dstack([noise(512, 512, 1.6, 90), noise(512, 512, .9, 91), noise(512, 512, 2.2, 92)]) * 255
save(mask, "farm_noise.jpg", q=92)


def bleed(im, fill):
    a = np.asarray(im, float)
    rgb, al = a[..., :3], a[..., 3:] / 255
    acc, wt = rgb * al, al.copy()
    for r in (4, 16, 64):
        bl = lambda c: np.asarray(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), float)
        b = bl(rgb * al)
        w = bl(np.repeat(al, 3, 2) * 255)[..., :1] / 255
        k = np.clip(1 - wt, 0, 1) * (w > .02)
        acc, wt = acc + b / np.maximum(w, .02) * k, wt + k
    rgb = acc + np.array(fill, float) * np.clip(1 - wt, 0, 1)
    return np.dstack([rgb, al * 255])


def crop(src, box):
    im = src.crop(box)
    return im.crop(im.getchannel("A").getbbox())


def paste(canvas, sprite, x, y, length, angle, shade=1.0, pivot=(.5, 1.0)):
    s = length / sprite.height
    im = sprite.resize((max(2, int(sprite.width * s)), max(2, int(sprite.height * s))), Image.LANCZOS)
    if shade != 1:
        r, g, b, a = im.split()
        im = Image.merge("RGBA", [c.point(lambda v: min(255, int(v * shade))) for c in (r, g, b)] + [a])
    pad = int(np.hypot(*im.size)) + 2
    big = Image.new("RGBA", (pad * 2, pad * 2))
    big.paste(im, (int(pad - im.width * pivot[0]), int(pad - im.height * pivot[1])))
    big = big.rotate(angle, Image.BICUBIC)
    ox, oy = int(x) - pad, int(y) - pad
    canvas.paste(Image.alpha_composite(canvas.crop((ox, oy, ox + pad * 2, oy + pad * 2)), big), (ox, oy))


rng = np.random.default_rng(7)
leaves = Image.open(CACHE / "island_tree_01_leaves_diff.png").convert("RGBA")
W = leaves.width / 200
singles = [crop(leaves, [int(v * W) for v in b]) for b in ((0, 4, 33, 80), (34, 4, 68, 78), (69, 4, 97, 72), (98, 4, 128, 78), (134, 4, 166, 84), (0, 118, 36, 198), (38, 114, 72, 196), (80, 118, 112, 196))]


def broad(seed, tint):
    r = np.random.default_rng(seed)
    S = 1024
    im = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(im)
    twigs = []
    for a in np.linspace(-68, 68, 7) + r.uniform(-6, 6, 7):
        L = r.uniform(.62, .8) * S * (1 - abs(a) / 240)
        rad = np.radians(a)
        end = (S / 2 + np.sin(rad) * L * .72, S * .95 - np.cos(rad) * L)
        d.line([(S / 2, S * .97), end], fill=(84, 66, 46, 255), width=9)
        twigs.append((rad, a, L))
    for layer, shade in ((0, .55), (1, .8), (2, 1.08)):
        for rad, a, L in twigs:
            for t in np.linspace(.22, 1, 10):
                for side in (-1, 1):
                    if r.random() < .22:
                        continue
                    x, y = S / 2 + np.sin(rad) * L * t * .72 + r.uniform(-22, 22), S * .95 - np.cos(rad) * L * t + r.uniform(-22, 22)
                    paste(im, singles[r.integers(len(singles))], x, y, r.uniform(105, 165), -(a + side * r.uniform(20, 75)), shade * r.uniform(.85, 1.15))
    out = bleed(im, (60, 80, 34))
    out[..., :3] *= tint
    return out


save(broad(3, np.array([.98, 1.08, .82])), "leaf_broad.webp", (512, 512), 82)

jac = Image.open(CACHE / "jacaranda_tree_leaves_diff.png").convert("RGBA")
J = jac.width / 200
frond = crop(jac.rotate(90, expand=True), (0, 0, jac.width, jac.height))
fr = [jac.crop([int(v * J) for v in b]).rotate(r, expand=True, resample=Image.BICUBIC) for b, r in (((30, 4, 200, 92), 90), ((50, 114, 200, 196), -90))]
fr = [f.crop(f.getchannel("A").getbbox()) for f in fr]
im = Image.new("RGBA", (1024, 1024))
for shade in (.55, .8, 1.05):
    for k, a in enumerate(rng.permutation(np.linspace(-85, 85, 8))):
        paste(im, fr[k % 2].rotate(180) if k % 2 else fr[0], 512 + a * .55, 930 - rng.uniform(0, 230), rng.uniform(430, 600) * (1 - abs(a) / 300), -a, shade * rng.uniform(.9, 1.1))
jo = bleed(im, (66, 88, 36))
jo[..., :3] *= np.array([1.02, 1.16, .8])
save(jo, "leaf_fine.webp", (512, 512), 82)

fern = np.dstack([load("fern_02_Diffuse"), load("fern_02_Alpha", "L")]).astype(np.uint8)
F = fern.shape[0] / 200
fi = Image.fromarray(fern)
ferns = [crop(fi, [int(v * F) for v in b]) for b in ((18, 20, 48, 194), (62, 8, 96, 170), (106, 2, 134, 104))]
im = Image.new("RGBA", (1024, 1024))
for shade in (.6, .85, 1.05):
    for a in np.linspace(-78, 78, 7) + rng.uniform(-9, 9, 7):
        paste(im, ferns[rng.integers(3)], 512 + a, 990, rng.uniform(640, 880) * (1 - abs(a) / 260), -a, shade * rng.uniform(.85, 1.1))
save(bleed(im, (60, 84, 34)), "leaf_fern.webp", (512, 512), 82)

g = Image.open(CACHE / "grass_medium_02_Diffuse.png").convert("RGBA")
G = g.width / 200
blades = [crop(g, [int(v * G) for v in b]) for b in ((0, 4, 18, 190), (18, 34, 38, 192), (52, 48, 70, 148), (120, 46, 142, 184), (180, 4, 199, 194))]


def tuft(seed, n, tint, lo, hi, spread):
    r = np.random.default_rng(seed)
    im = Image.new("RGBA", (1024, 1024))
    for i in range(n):
        x = 512 + r.normal(0, spread)
        paste(im, blades[r.integers(len(blades))], np.clip(x, 60, 964), 1010, r.uniform(lo, hi), np.clip(-(x - 512) / 11 + r.uniform(-14, 14), -60, 60), .55 + .6 * i / n)
    out = bleed(im, (100, 110, 50))
    out[..., :3] *= tint
    return out


save(tuft(1, 80, np.array([.96, 1.12, .72]), 330, 860, 190), "grass_tuft.webp", (512, 512), 80)
save(tuft(2, 65, np.array([1.12, 1.02, .78]), 420, 900, 150), "grass_dry.webp", (512, 512), 80)

corn = Image.new("RGBA", (512, 1024))
stalk = ImageDraw.Draw(corn)
long_leaf = blades[4]
for shade in (.65, .95):
    for k in range(11):
        y = 940 - k * 72
        side = -1 if (k + (shade > .9)) % 2 else 1
        leaf = long_leaf.resize((long_leaf.width * 2, long_leaf.height), Image.LANCZOS)
        arr = np.asarray(leaf, float)
        h, w = arr.shape[:2]
        L = int(rng.uniform(210, 250))
        for t in np.linspace(0, 1, 90):
            px = 256 + side * L * t
            py = y - 190 * t + 260 * t * t
            half = 17 * np.sin(np.pi * min(1, t * .92 + .1)) + 2
            c = arr[int((1 - t) * (h - 1) * .8 + h * .1), w // 2, :3] * np.array([.8, 1.15, .6]) * shade
            stalk.line([(px, py - half), (px + side * 3, py + half)], fill=tuple(int(np.clip(v, 0, 255)) for v in c) + (255,), width=5)
    stalk.line([(256, 1023), (256, 130)], fill=(118, 140, 66, 255), width=13)
for a in np.linspace(-32, 32, 7):
    rad = np.radians(a)
    stalk.line([(256, 150), (256 + np.sin(rad) * 150, 150 - np.cos(rad) * 140)], fill=(196, 168, 96, 255), width=6)
save(bleed(corn, (92, 116, 46)), "corn.webp", (256, 512), 84)

straw = Image.new("RGB", (1024, 1024), (120, 92, 48))
pen = ImageDraw.Draw(straw)
for i in range(15000):
    x, y, L, a = rng.uniform(-60, 1084), rng.uniform(-20, 1044), rng.uniform(40, 170), rng.normal(0, .22)
    k = rng.uniform(.55, 1.12) * (.6 + .4 * i / 15000)
    base = np.array([[206, 170, 100], [186, 148, 82], [222, 194, 130], [160, 124, 66]][rng.integers(4)]) * k
    pen.line([(x, y), (x + np.cos(a) * L, y + np.sin(a) * L)], fill=tuple(int(min(255, v)) for v in base), width=int(rng.integers(1, 4)))
save(np.asarray(straw, float), "farm_straw.jpg", (512, 512))

sky = Image.open(CACHE / "sky.jpg").convert("RGB")
sky = np.asarray(sky.resize((4096, 2048), Image.LANCZOS), float)
H, WW = sky.shape[:2]
small = np.asarray(Image.fromarray(sky.astype(np.uint8)).resize((512, 256), Image.BOX), float).sum(2)
sy, sx = np.argwhere(small[:128] > np.percentile(small[:128], 99.9)).mean(0)
print("sol az", round((sx / 512 - .5) * 2 * np.pi, 3), "el", round((.5 - sy / 256) * np.pi, 3))
alt = (.5 - (np.arange(H) + .5) / H)[:, None] * np.pi
hz = sky[int(H * .47):int(H * .485)].mean((0, 1))
print("horizonte", "#%02x%02x%02x" % tuple(int(v) for v in hz))
sky = np.where(alt[..., None] < .02, hz, sky)
haze = smooth(.16, .0, alt)[..., None] * .55
sky = sky * (1 - haze) + hz * haze
for i, (col, base, amp, beta, fade) in enumerate((((74, 100, 104), .030, .062, 1.5, .62), ((66, 92, 72), .016, .044, 1.3, .42), ((58, 80, 44), .004, .030, 1.1, .2))):
    ridge = base + amp * noise(4, WW, beta, 300 + i)[0]
    tree = noise(8, WW, .35, 320 + i)[0] * .0045 * (i + .6)
    m = smooth(-.0012, .0012, (ridge + tree)[None, :] - alt)[..., None]
    tex = .72 + .56 * noise(H // 4, WW, .75, 340 + i)
    tex = np.vstack([tex] * 4)[:H, :, None]
    c = np.array(col, float) * tex * (1 - fade) + hz * fade
    sky = sky * (1 - m) + c * m
save(sky, "sky_fazenda.jpg", q=86)
