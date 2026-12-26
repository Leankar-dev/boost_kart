"""Separa o logo oficial em símbolo e nome. Uso: python tools/gen_brand.py (depois: node tools/gen-ui.mjs ads)"""
from pathlib import Path
import numpy as np
from PIL import Image

D = Path(__file__).resolve().parent.parent / "assets" / "ui" / "brand"
src = Image.open(D / "logo_leankar.jpeg").convert("RGB")
k = src.width / 1254  # coordenadas medidas no original de 1254 px
bg = np.median(np.asarray(src)[: int(80 * k)].reshape(-1, 3), axis=0)
print("tamanho", src.size, "fundo #%02x%02x%02x" % tuple(int(v) for v in bg))


def crop(name, box, width, square=False):
    im = src.crop([int(v * k) for v in box])
    a = np.asarray(im).astype(float)
    a[np.abs(a - bg).max(axis=2) < 14] = bg  # limpa o ruído do JPEG para a borda não aparecer
    im = Image.fromarray(a.astype(np.uint8))
    if square:
        s = int(max(im.size) * 1.16)
        tile = Image.new("RGB", (s, s), tuple(int(v) for v in bg))
        tile.paste(im, ((s - im.width) // 2, (s - im.height) // 2))
        im = tile
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(D / name, optimize=True)
    print("ok", name, im.size)


crop("symbol.png", (345, 260, 875, 746), 512, square=True)
crop("wordmark.png", (112, 772, 1152, 930), 1024)
crop("logo.png", (100, 250, 1160, 1000), 640)

# ".dev" clareado, mantendo o degradê, para ler bem em movimento e em tamanho pequeno.
LIGHTEN = 0.5


def lighten_dev(source, target, box):
    """`box` é o recorte usado em `source`; a área de ".dev" é medida no original."""
    im = np.asarray(Image.open(D / source)).astype(float)
    f = im.shape[1] / (box[2] - box[0])
    x0, y0, y1 = (max(0, int(v * f)) for v in (848 - box[0], 772 - box[1], 930 - box[1]))
    part = im[y0:y1, x0:]
    ink = np.clip((part.max(axis=2, keepdims=True) - 40) / 160, 0, 1)  # o desconto exclui o fundo
    im[y0:y1, x0:] = part + (255 - part) * LIGHTEN * ink
    Image.fromarray(im.astype(np.uint8)).save(D / target, optimize=True)
    print("ok", target)


lighten_dev("wordmark.png", "wordmark_light.png", (112, 772, 1152, 930))  # kart e outdoors
lighten_dev("logo.png", "logo_light.png", (100, 250, 1160, 1000))  # tela de carregamento
