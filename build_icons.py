"""Generate app icons for the IPO calculator PWA (and the exam-hub app).

Draws at 8x (4096px) and downsamples to 512/192/180 with LANCZOS.
Full-bleed square canvas (no rounded corners) so iOS/Android mask cleanly.
"""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 4096          # supersampled canvas
HERE = os.path.dirname(os.path.abspath(__file__))

NAVY_DARK = (7, 16, 30)
NAVY = (11, 23, 41)          # #0b1729  theme color
NAVY_LIGHT = (23, 42, 71)
BLUE = (47, 107, 255)        # #2f6bff
CYAN = (34, 211, 238)
EMERALD = (0, 184, 163)      # #00b8a3
MINT = (52, 224, 176)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def sample(stops, t):
    t = max(0.0, min(1.0, float(t)))
    for i in range(len(stops) - 1):
        t0, c0 = stops[i]
        t1, c1 = stops[i + 1]
        if t0 <= t <= t1:
            f = 0 if t1 == t0 else (t - t0) / (t1 - t0)
            return lerp(c0, c1, f)
    return stops[-1][1]


def gradient_array(size, stops, angle="diag"):
    """RGB array with a gradient along x / y / diagonal."""
    w, h = size
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    if angle == "x":
        t = np.repeat(xs, h, axis=0)
    elif angle == "y":
        t = np.repeat(ys, w, axis=1)
    else:
        t = (np.repeat(xs, h, axis=0) + np.repeat(ys, w, axis=1)) / 2.0
    out = np.zeros((h, w, 3), dtype=np.uint8)
    for c in range(3):
        comps = [(s[0], s[1][c]) for s in stops]
        ts = np.array([c0 for c0, _ in comps], dtype=np.float32)
        vs = np.array([v for _, v in comps], dtype=np.float32)
        out[:, :, c] = np.interp(t, ts, vs).astype(np.uint8)
    return out


def linear_gradient(size, stops, angle="diag"):
    return Image.fromarray(gradient_array(size, stops, angle), "RGB")


def add_glow(base, center, radius, color, strength=1.0):
    layer = Image.new("L", base.size, 0)
    d = ImageDraw.Draw(layer)
    cx, cy = center
    steps = 40
    for i in range(steps, 0, -1):
        t = i / steps
        r = radius * t
        v = int(255 * strength * (1 - t) ** 2)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=v)
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.12))
    base.paste(Image.new("RGB", base.size, color), (0, 0), layer)
    return base


def fade_mask(mask, top_alpha, bottom_alpha):
    """Scale an L mask by a vertical alpha ramp."""
    w, h = mask.size
    ramp = np.linspace(top_alpha, bottom_alpha, h, dtype=np.float32)
    ramp = np.repeat(ramp[:, None], w, axis=1)
    arr = (np.asarray(mask, dtype=np.float32) * ramp / 255.0).clip(0, 255).astype(np.uint8)
    return Image.fromarray(arr, "L")


def new_canvas():
    return linear_gradient((S, S), [(0.0, NAVY_LIGHT), (0.45, NAVY), (1.0, NAVY_DARK)], "diag")


def save_all(img512, out_dir, prefix=""):
    os.makedirs(out_dir, exist_ok=True)
    for size, name in ((512, prefix + "icon-512.png"),
                       (192, prefix + "icon-192.png"),
                       (180, prefix + "apple-touch-icon.png")):
        r = img512.resize((size, size), Image.LANCZOS)
        if name.endswith("apple-touch-icon.png"):
            r = r.convert("RGB")   # opaque, iOS composites it itself
        p = os.path.join(out_dir, name)
        r.save(p, optimize=True)
        print("wrote", p, r.size, r.mode)


def ipo_icon():
    img = new_canvas()
    add_glow(img, (S * 0.28, S * 0.26), S * 0.55, (28, 66, 132), 0.55)
    add_glow(img, (S * 0.82, S * 0.82), S * 0.42, (0, 112, 100), 0.35)

    # faint chart grid
    grid = Image.new("L", (S, S), 0)
    gd = ImageDraw.Draw(grid)
    for i in range(1, 4):
        y = S * (0.24 + i * 0.165)
        gd.line([(S * 0.15, y), (S * 0.85, y)], fill=22, width=int(S * 0.0055))
    img.paste(Image.new("RGB", (S, S), (150, 190, 255)), (0, 0), grid)

    pts = [(0.185, 0.750), (0.355, 0.575), (0.480, 0.655), (0.660, 0.420), (0.815, 0.260)]
    pts = [(x * S, y * S) for x, y in pts]
    lw = int(S * 0.075)

    # the line itself: gradient blue -> cyan -> mint
    line = Image.new("L", (S, S), 0)
    ld = ImageDraw.Draw(line)
    ld.line(pts, fill=255, width=lw, joint="curve")
    for p in pts:
        r = lw / 2
        ld.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=255)
    img.paste(linear_gradient((S, S), [(0.10, (74, 140, 255)), (0.55, CYAN), (0.94, MINT)], "x"),
              (0, 0), line)

    # end marker: halo + white ring + emerald core
    ex, ey = pts[-1]
    halo = Image.new("L", (S, S), 0)
    hd = ImageDraw.Draw(halo)
    hr = S * 0.115
    hd.ellipse([ex - hr, ey - hr, ex + hr, ey + hr], fill=95)
    halo = halo.filter(ImageFilter.GaussianBlur(S * 0.030))
    img.paste(Image.new("RGB", (S, S), (105, 250, 220)), (0, 0), halo)

    dot = S * 0.060
    dd = ImageDraw.Draw(img)
    dd.ellipse([ex - dot, ey - dot, ex + dot, ey + dot], fill=(238, 255, 250))
    dd.ellipse([ex - dot * 0.52, ey - dot * 0.52, ex + dot * 0.52, ey + dot * 0.52], fill=(0, 198, 168))

    return img.resize((512, 512), Image.LANCZOS)


def exam_icon():
    img = new_canvas()
    add_glow(img, (S * 0.50, S * 0.34), S * 0.60, (30, 78, 150), 0.60)
    add_glow(img, (S * 0.50, S * 0.55), S * 0.40, (0, 120, 150), 0.35)

    # bolt outline (24x24 classic bolt, inset and centered for the adaptive safe zone)
    raw = [(13, 2), (3, 14), (12, 14), (11, 22), (21, 10), (12, 10)]
    def nx(x):
        return 0.5 + (x / 24 - 0.5) * 0.78
    def ny(y):
        return 0.095 + (y / 24 - 0.0833) / 0.8334 * 0.81
    bolt = [(nx(x) * S, ny(y) * S) for x, y in raw]

    # glow behind the bolt
    glow = Image.new("L", (S, S), 0)
    ImageDraw.Draw(glow).polygon(bolt, fill=160)
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.045))
    img.paste(Image.new("RGB", (S, S), (40, 190, 235)), (0, 0), glow)

    # a thin light rim so the bolt reads on dark wallpapers
    rim = Image.new("L", (S, S), 0)
    ImageDraw.Draw(rim).polygon(bolt, fill=255, outline=255)
    rim = rim.filter(ImageFilter.MaxFilter(9))
    img.paste(Image.new("RGB", (S, S), (170, 235, 255)), (0, 0), fade_mask(rim, 70, 70))

    shape = Image.new("L", (S, S), 0)
    ImageDraw.Draw(shape).polygon(bolt, fill=255)
    img.paste(linear_gradient((S, S), [(0.12, (86, 150, 255)), (0.50, (56, 189, 248)), (0.90, (34, 226, 240))], "diag"),
              (0, 0), shape)

    return img.resize((512, 512), Image.LANCZOS)


if __name__ == "__main__":
    import sys
    which = sys.argv[1] if len(sys.argv) > 1 else "ipo"
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "assets")
    if which == "ipo":
        save_all(ipo_icon(), out)
    elif which == "exam":
        save_all(exam_icon(), out)
    else:
        ipo = ipo_icon()
        exam = exam_icon()
        save_all(ipo, os.path.join(out, "ipo"))
        save_all(exam, os.path.join(out, "exam"))
