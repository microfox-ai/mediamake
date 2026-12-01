#!/usr/bin/env python3
"""Design checks: measure what the principles of design can measure on a picture.

Runs on a still image (PNG, JPG, WebP): a logo, a thumbnail, a poster, a banner, a guide page or a
frame of a video. It never judges taste. It gives numbers and a contact sheet that the critique reads,
each tied to the principle it serves:

  value       the greyscale test: how far light and dark are apart            (contrast, hierarchy)
  focus       where the eye lands (saliency) and how many places compete      (emphasis, hierarchy)
  balance     where the visual weight sits against the frame's centre         (balance)
  clutter     edge density and the share of quiet space                       (white space, unity)
  colour      the palette by share, colourfulness, distance from the brand's  (unity, proportion)
  colourblind palette colours that collapse under red-green colour blindness  (contrast, accessibility)
  safe areas  weight under a platform's covered zones; words and the focal point
              outside a banner's safe area                                    (hierarchy)
  small sizes the picture at the sizes people really see it, with OCR         (hierarchy, contrast)
  logo        one colour, reverse, favicon sizes and the profile circle       (logo: simplicity, scalability)
  pairs       WCAG 2 ratio and APCA Lc for every pair of brand colours        (contrast, accessibility)

The thresholds are heuristics to start a conversation, not rules: a "warn" asks the critique to look,
it does not fail the design. Run with uv, nothing to install:

  uv run --with numpy --with pillow python scripts/design_checks.py <image>... \
      [--kind=thumbnail|logo|banner|social|story|reel|pin|dribbble|frame|poster|guide|any] \
      [--palette=#111111,#e11d48,... | --palette=path/to/colors.json] \
      [--out=<folder>] [--no-ocr] [--json]

  uv run --with numpy --with pillow python scripts/design_checks.py --pairs \
      --palette=path/to/colors.json [--out=<folder>]

Writes <out>/<image>.checks.json and <out>/<image>.sheet.jpg (default out: a `checks/` folder beside
the image) and prints a short summary. OCR uses the `tesseract` command when it is installed; without
it the small-size test still renders, with no word counts.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

# ---------------------------------------------------------------------------------------------
# What each kind of picture is checked against: the sizes people see it at, and its covered zones.
# Zones are (x0, y0, x1, y1) as fractions of the frame. "covered" zones are where the platform
# draws over the picture; "safe" is the area every device shows.
# ---------------------------------------------------------------------------------------------

KINDS = {
    "thumbnail": {
        # YouTube publishes no display sizes; these are third-party measurements and they conflict
        "views": [("desktop home / search", 360), ("phone home / search", 246), ("desktop sidebar", 168)],
        "covered": [("duration badge", (0.82, 0.84, 1.0, 1.0))],
    },
    "banner": {
        # what each screen shows: phones the safe area, desktops a full-width strip, TVs everything
        "views": [("phone (safe area)", 400, (0.198, 0.353, 0.802, 0.647)),
                  ("desktop strip", 1280, (0.0, 0.353, 1.0, 0.647)), ("TV", 640, None)],
        # 1546x423 centred in 2560x1440: shown on every device
        "safe": (0.198, 0.353, 0.802, 0.647),
    },
    # Platform numbers checked 2026-12 (references/layout-and-small-sizes.md § 8 has each one's source).
    # A phone is ~393 pt wide, a profile-grid tile ~130 pt, a two-column pin ~185 pt (derived).
    # A view's crop is a box of fractions, or {"aspect": "w:h"}: the centred part of that shape the
    # view shows ("only": "taller" or "wider" crops only a picture of that shape; "skip_if_whole"
    # leaves the view out when nothing is cut).
    "social": {
        "views": [
            ("feed", 393),
            # the API takes 4:5 at most: a 3:4 post sent by a scheduler loses 45 px top and bottom
            ("API 4:5", 393, {"aspect": "4:5", "only": "taller", "skip_if_whole": True}),
            # Instagram's profile grid: 3:4 tiles since Jan 2025, every post centre-cropped to them
            ("grid 3:4", 130, {"aspect": "3:4"}),
        ],
        # Instagram's "1/N" pill on a carousel; observed in the app, the box is an estimate
        "covered": [("carousel counter (1/N)", (0.85, 0.0, 1.0, 0.09))],
    },
    "story": {
        "views": [("phone", 393), ("small preview", 120)],
        # Meta's 9:16 figures (third-party): top 14 %, bottom 20 % on Stories, 6 % a side
        "covered": [
            ("top bar", (0.0, 0.0, 1.0, 0.14)),
            ("reply bar", (0.0, 0.80, 1.0, 1.0)),
            ("left edge", (0.0, 0.14, 0.06, 0.80)),
            ("right edge", (0.94, 0.14, 1.0, 0.80)),
        ],
    },
    "reel": {
        # the cover shows its centre 1080x1440 on the profile grid
        "views": [("phone", 393), ("grid cover 3:4", 130, {"aspect": "3:4"})],
        # the same, with the caption and buttons taking up to 35 % at the bottom
        "covered": [
            ("top bar", (0.0, 0.0, 1.0, 0.14)),
            ("caption + buttons", (0.0, 0.65, 1.0, 1.0)),
            ("left edge", (0.0, 0.14, 0.06, 0.65)),
            ("right edge", (0.94, 0.14, 1.0, 0.65)),
        ],
    },
    "pin": {
        # 2:3, 1000x1500 (official); a taller pin "might get cut off" in the feed (where is unpublished)
        "views": [("2-col feed", 185, {"aspect": "2:3", "only": "taller"}), ("close-up", 393)],
        "covered": [],
    },
    "dribbble": {
        # the feed thumbnail is 4:3 (third-party); no published display size, so a phone and an eighth
        "views": [("4:3 thumb, phone", 393, {"aspect": "4:3"}), ("4:3 thumb, small", None, {"aspect": "4:3"})],
        "covered": [],
        "min_width": (1600, "Dribbble"),  # official
    },
    "frame": {"views": [("phone landscape", 640), ("small player", 320)], "covered": []},
    "poster": {"views": [("feed", 360), ("thumbnail", 150)], "covered": []},
    "guide": {"views": [("laptop", 960), ("phone", 375)], "covered": []},
    "logo": {"views": [("favicon", 16), ("tab @2x", 32), ("icon", 48), ("avatar", 98)], "covered": []},
    "any": {"views": [("quarter", None), ("eighth", None)], "covered": []},
}

# kinds seen small in a feed: every word counts as large text, with a note under 4.5:1
SEEN_SMALL = ("thumbnail", "story", "reel", "social", "poster", "pin", "dribbble")

# ---------------------------------------------------------------------------------------------
# Colour maths (sRGB, CIE Lab D65, CIEDE2000, WCAG 2 ratio, APCA 0.0.98G-4g)
# ---------------------------------------------------------------------------------------------


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def rel_luminance(rgb01):
    lin = srgb_to_linear(rgb01)
    return lin[..., 0] * 0.2126 + lin[..., 1] * 0.7152 + lin[..., 2] * 0.0722


_M_XYZ = np.array(
    [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]]
)
_WHITE = np.array([0.95047, 1.0, 1.08883])


def rgb_to_lab(rgb01):
    lin = srgb_to_linear(rgb01)
    xyz = lin @ _M_XYZ.T / _WHITE
    d = 6 / 29
    f = np.where(xyz > d**3, np.cbrt(xyz), xyz / (3 * d * d) + 4 / 29)
    L = 116 * f[..., 1] - 16
    a = 500 * (f[..., 0] - f[..., 1])
    b = 200 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], axis=-1)


def delta_e2000(lab1, lab2):
    lab1 = np.asarray(lab1, dtype=np.float64)
    lab2 = np.asarray(lab2, dtype=np.float64)
    L1, a1, b1 = lab1[..., 0], lab1[..., 1], lab1[..., 2]
    L2, a2, b2 = lab2[..., 0], lab2[..., 1], lab2[..., 2]
    C1 = np.hypot(a1, b1)
    C2 = np.hypot(a2, b2)
    Cm = (C1 + C2) / 2
    G = 0.5 * (1 - np.sqrt(Cm**7 / (Cm**7 + 25.0**7)))
    a1p, a2p = (1 + G) * a1, (1 + G) * a2
    C1p, C2p = np.hypot(a1p, b1), np.hypot(a2p, b2)
    h1p = np.degrees(np.arctan2(b1, a1p)) % 360
    h2p = np.degrees(np.arctan2(b2, a2p)) % 360
    dLp = L2 - L1
    dCp = C2p - C1p
    dh = h2p - h1p
    dh = np.where(dh > 180, dh - 360, dh)
    dh = np.where(dh < -180, dh + 360, dh)
    dh = np.where(C1p * C2p == 0, 0, dh)
    dHp = 2 * np.sqrt(C1p * C2p) * np.sin(np.radians(dh) / 2)
    Lpm = (L1 + L2) / 2
    Cpm = (C1p + C2p) / 2
    hsum = h1p + h2p
    hpm = np.where(
        C1p * C2p == 0,
        hsum,
        np.where(np.abs(h1p - h2p) <= 180, hsum / 2, np.where(hsum < 360, (hsum + 360) / 2, (hsum - 360) / 2)),
    )
    T = (
        1
        - 0.17 * np.cos(np.radians(hpm - 30))
        + 0.24 * np.cos(np.radians(2 * hpm))
        + 0.32 * np.cos(np.radians(3 * hpm + 6))
        - 0.20 * np.cos(np.radians(4 * hpm - 63))
    )
    dtheta = 30 * np.exp(-(((hpm - 275) / 25) ** 2))
    Rc = 2 * np.sqrt(Cpm**7 / (Cpm**7 + 25.0**7))
    Sl = 1 + (0.015 * (Lpm - 50) ** 2) / np.sqrt(20 + (Lpm - 50) ** 2)
    Sc = 1 + 0.045 * Cpm
    Sh = 1 + 0.015 * Cpm * T
    Rt = -np.sin(np.radians(2 * dtheta)) * Rc
    return np.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))


def wcag_ratio(rgb_a, rgb_b):
    la, lb = rel_luminance(np.asarray(rgb_a)), rel_luminance(np.asarray(rgb_b))
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def floor2(v):
    """WCAG ratios are compared unrounded: 4.499 fails 4.5. Flooring keeps the shown number honest."""
    return math.floor(float(v) * 100) / 100


def apca_lc(text_rgb, bg_rgb):
    """APCA 0.0.98G-4g lightness contrast (Lc). Positive: dark text on light; negative: light on dark."""

    def y(rgb):
        r, g, b = (float(v) for v in rgb)
        Y = 0.2126729 * r**2.4 + 0.7151522 * g**2.4 + 0.0721750 * b**2.4
        return Y + (0.022 - Y) ** 1.414 if Y < 0.022 else Y

    yt, yb = y(text_rgb), y(bg_rgb)
    if abs(yb - yt) < 0.0005:
        return 0.0
    if yb > yt:
        sapc = (yb**0.56 - yt**0.57) * 1.14
        out = 0.0 if sapc < 0.1 else sapc - 0.027
    else:
        sapc = (yb**0.65 - yt**0.62) * 1.14
        out = 0.0 if sapc > -0.1 else sapc + 0.027
    return out * 100


# Machado, Oliveira & Fernandes 2009, severity 1.0, applied in linear RGB
CVD = {
    "protanopia": np.array(
        [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]]
    ),
    "deuteranopia": np.array(
        [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]]
    ),
}


def simulate_cvd(rgb01, kind):
    lin = srgb_to_linear(rgb01)
    return linear_to_srgb(lin @ CVD[kind].T)


def hex_to_rgb01(h):
    h = h.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return np.array([int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)])


def rgb01_to_hex(rgb):
    return "#" + "".join(f"{int(round(float(v) * 255)):02x}" for v in np.clip(rgb, 0, 1))


# ---------------------------------------------------------------------------------------------
# Image helpers (numpy only: no OpenCV needed)
# ---------------------------------------------------------------------------------------------


def gaussian_kernel(sigma):
    r = max(1, int(math.ceil(sigma * 3)))
    x = np.arange(-r, r + 1)
    k = np.exp(-(x**2) / (2 * sigma * sigma))
    return k / k.sum()


def blur(img, sigma):
    """Separable Gaussian blur of a 2-D or 3-D float array (edges reflected)."""
    if sigma <= 0:
        return img
    k = gaussian_kernel(sigma)
    r = len(k) // 2
    out = img.astype(np.float64)
    for axis in (0, 1):
        pad = [(0, 0)] * out.ndim
        pad[axis] = (r, r)
        p = np.pad(out, pad, mode="reflect")
        acc = np.zeros_like(out)
        for i, w in enumerate(k):
            sl = [slice(None)] * out.ndim
            sl[axis] = slice(i, i + out.shape[axis])
            acc += w * p[tuple(sl)]
        out = acc
    return out


def resize(arr01, width, resample=Image.LANCZOS):
    h, w = arr01.shape[:2]
    height = max(1, round(h * width / w))
    im = Image.fromarray((np.clip(arr01, 0, 1) * 255).astype(np.uint8))
    return np.asarray(im.resize((width, height), resample)).astype(np.float64) / 255


def sobel_mag(gray):
    p = np.pad(gray, 1, mode="edge")
    gx = (p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])
    gy = (p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])
    return np.hypot(gx, gy) / 4


def load(path):
    im = Image.open(path)
    im = ImageOps.exif_transpose(im)
    has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
    rgba = np.asarray(im.convert("RGBA")).astype(np.float64) / 255
    return rgba, has_alpha


def flatten(rgba, ground=(1.0, 1.0, 1.0)):
    a = rgba[..., 3:4]
    return rgba[..., :3] * a + np.array(ground) * (1 - a)


# ---------------------------------------------------------------------------------------------
# The checks
# ---------------------------------------------------------------------------------------------


def saliency(rgb, work_w=160):
    """Where the eye is likely to land: frequency-tuned (Achanta 2009) + spectral residual (Hou & Zhang 2007).

    Both are classic bottom-up models: they find what differs from its surroundings, not what is
    meaningful (faces and words pull harder than these models know). Good enough to say whether one
    place stands out or several compete.
    """
    small = resize(rgb, work_w)
    lab = rgb_to_lab(small)
    ft = np.linalg.norm(blur(lab, 1.0) - lab.reshape(-1, 3).mean(axis=0), axis=-1)

    gray = small.mean(axis=-1)
    F = np.fft.fft2(gray)
    logA = np.log(np.abs(F) + 1e-9)
    phase = np.angle(F)
    avg = sum(np.roll(np.roll(logA, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9
    sr = np.abs(np.fft.ifft2(np.exp((logA - avg) + 1j * phase))) ** 2
    sr = blur(sr, 2.5)

    def norm(a):
        a = a - a.min()
        return a / (a.max() + 1e-12)

    return blur(norm(ft) * 0.6 + norm(sr) * 0.4, work_w * 0.02)


def focus_check(sal):
    h, w = sal.shape
    total = sal.sum() + 1e-12
    flat = np.sort(sal.ravel())[::-1]
    top10 = flat[: max(1, len(flat) // 10)].sum() / total
    peaks = []
    s = sal.copy()
    rad = 0.24 * w
    yy, xx = np.mgrid[0:h, 0:w]
    for _ in range(4):
        idx = np.unravel_index(np.argmax(s), s.shape)
        val = s[idx]
        if val <= 0:
            break
        peaks.append({"x": round(idx[1] / w, 3), "y": round(idx[0] / h, 3), "strength": float(val)})
        s[(yy - idx[0]) ** 2 + (xx - idx[1]) ** 2 <= rad * rad] = 0
    first = peaks[0]["strength"] if peaks else 1
    for p in peaks:
        p["strength"] = round(p["strength"] / first, 3)
    rivals = [p for p in peaks[1:] if p["strength"] >= 0.85]
    third = lambda v: ["left", "centre", "right"][min(2, int(v * 3))]
    third_v = lambda v: ["top", "middle", "bottom"][min(2, int(v * 3))]
    where = f"{third_v(peaks[0]['y'])} {third(peaks[0]['x'])}" if peaks else "none"
    return {"top10_share": round(float(top10), 3), "peaks": peaks, "rivals": len(rivals), "focal_point": where}


def balance_check(sal):
    h, w = sal.shape
    yy, xx = np.mgrid[0:h, 0:w]
    total = sal.sum() + 1e-12
    cx = (sal * xx).sum() / total / (w - 1) - 0.5
    cy = (sal * yy).sum() / total / (h - 1) - 0.5
    left = sal[:, : w // 2].sum() / total
    top = sal[: h // 2, :].sum() / total
    return {
        "centre_of_weight": [round(float(cx + 0.5), 3), round(float(cy + 0.5), 3)],
        "offset": round(float(math.hypot(cx, cy) / math.hypot(0.5, 0.5)), 3),
        "left_share": round(float(left), 3),
        "top_share": round(float(top), 3),
    }


def value_check(rgb, sal):
    small = resize(rgb, 400)
    L = rgb_to_lab(small)[..., 0]
    p5, p50, p95 = np.percentile(L, [5, 50, 95])
    mid = float(((L > 35) & (L < 65)).mean())
    # figure against ground: the lightness of what draws the eye against the quietest half of the picture
    s = np.asarray(Image.fromarray((sal / (sal.max() + 1e-12) * 255).astype(np.uint8)).resize(
        (L.shape[1], L.shape[0]), Image.BILINEAR)) / 255
    fg, bg = L[s >= np.percentile(s, 90)], L[s <= np.percentile(s, 50)]
    bg_med = float(np.median(bg))
    fg_far = max(abs(float(np.percentile(fg, 90)) - bg_med), abs(float(np.percentile(fg, 10)) - bg_med))
    return {"L_p5": round(float(p5), 1), "L_median": round(float(p50), 1), "L_p95": round(float(p95), 1),
            "spread": round(float(p95 - p5), 1), "mid_grey_share": round(mid, 3),
            "figure_ground": round(fg_far, 1)}


def clutter_check(rgb):
    small = resize(rgb, 480)
    gray = rgb_to_lab(small)[..., 0] / 100  # perceptual lightness: busy darks count as busy
    mag = sobel_mag(gray)
    edges = mag > 0.08
    h, w = gray.shape
    th, tw = max(4, h // 18), max(4, w // 32)
    quiet = total = 0
    for y in range(0, h - th + 1, th):
        for x in range(0, w - tw + 1, tw):
            total += 1
            tile = gray[y : y + th, x : x + tw]
            if tile.std() < 0.025 and edges[y : y + th, x : x + tw].mean() < 0.02:
                quiet += 1
    return {"edge_density": round(float(edges.mean()), 3), "quiet_share": round(quiet / max(1, total), 3)}


def palette_check(rgb, alpha=None, k=6, seed=7):
    small = resize(rgb, 200)
    px = small.reshape(-1, 3)
    if alpha is not None:
        a = resize(np.repeat(alpha[..., None], 3, axis=-1), 200)[..., 0].ravel()
        px = px[a > 0.5]
    if len(px) == 0:
        return {"colours": [], "colourfulness": 0.0}
    rng = np.random.default_rng(seed)
    if len(px) > 20000:
        px = px[rng.choice(len(px), 20000, replace=False)]
    lab = rgb_to_lab(px)
    # k-means++ in Lab
    centres = [lab[rng.integers(len(lab))]]
    for _ in range(1, k):
        d = np.min([((lab - c) ** 2).sum(-1) for c in centres], axis=0)
        if d.sum() == 0:
            break
        centres.append(lab[rng.choice(len(lab), p=d / d.sum())])
    C = np.array(centres)
    for _ in range(20):
        lbl = np.argmin(((lab[:, None, :] - C[None]) ** 2).sum(-1), axis=1)
        newC = np.array([lab[lbl == i].mean(0) if (lbl == i).any() else C[i] for i in range(len(C))])
        if np.allclose(newC, C, atol=0.05):
            break
        C = newC
    lbl = np.argmin(((lab[:, None, :] - C[None]) ** 2).sum(-1), axis=1)
    groups = []
    for i in range(len(C)):
        m = lbl == i
        if m.any():
            groups.append({"lab": lab[m].mean(0), "rgb": px[m].mean(0), "share": m.mean()})
    # merge near-identical clusters (ΔE00 < 6)
    groups.sort(key=lambda g: -g["share"])
    merged = []
    for g in groups:
        for mg in merged:
            if delta_e2000(mg["lab"], g["lab"]) < 6:
                tot = mg["share"] + g["share"]
                mg["rgb"] = (mg["rgb"] * mg["share"] + g["rgb"] * g["share"]) / tot
                mg["lab"] = (mg["lab"] * mg["share"] + g["lab"] * g["share"]) / tot
                mg["share"] = tot
                break
        else:
            merged.append(dict(g))
    merged.sort(key=lambda g: -g["share"])
    r, g_, b = (px[:, i] * 255 for i in range(3))  # the drawing only, when a mask was given
    rg, yb = r - g_, 0.5 * (r + g_) - b
    colourfulness = math.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * math.sqrt(rg.mean() ** 2 + yb.mean() ** 2)
    return {
        "colours": [{"hex": rgb01_to_hex(m["rgb"]), "share": round(float(m["share"]), 3), "_lab": m["lab"],
                     "_rgb": m["rgb"]} for m in merged],
        "colourfulness": round(colourfulness, 1),
    }


def colourfulness_word(m):
    # Hasler & Süsstrunk's anchors (0, 15, 33, 45, 59, 82, 109) name points, not ceilings: take the nearest
    for limit, word in [(7.5, "not colourful"), (24, "slightly colourful"), (39, "moderately colourful"),
                        (52, "averagely colourful"), (70.5, "quite colourful"), (95.5, "highly colourful")]:
        if m < limit:
            return word
    return "extremely colourful"


def brand_check(colours, brand):
    if not brand:
        return None
    # a brand colour's tints (towards white) and shades (towards black) count as the brand
    base = [hex_to_rgb01(h) for h in brand]
    ramp, names = [], []
    for h, c in zip(brand, base):
        for t in (0, 0.2, 0.4, 0.6, 0.8, -0.2, -0.4, -0.6, -0.8):
            ramp.append(c + (1 - c) * t if t >= 0 else c * (1 + t))
            names.append(h if t == 0 else f"{h} {'tint' if t > 0 else 'shade'} {round(abs(t) * 100)}%")
    blabs = rgb_to_lab(np.array(ramp))
    rows, off = [], 0.0
    for c in colours:
        d = delta_e2000(np.repeat(c["_lab"][None], len(blabs), 0), blabs)
        j = int(np.argmin(d))
        rows.append({"hex": c["hex"], "share": c["share"], "nearest": names[j], "delta_e": round(float(d[j]), 1),
                     "base": " " not in names[j]})
        if d[j] > 12:
            off += c["share"]
    return {"colours": rows, "off_brand_share": round(off, 3)}


def cvd_check(colours):
    """Pairs of the picture's main colours that look alike under red-green colour blindness."""
    main = [c for c in colours if c["share"] >= 0.04]
    collapses = []
    for i in range(len(main)):
        for j in range(i + 1, len(main)):
            a, b = main[i], main[j]
            if a["_lab"][0] < 20 and b["_lab"][0] < 20:
                continue  # two near-blacks read as "dark" to everyone
            normal = float(delta_e2000(a["_lab"], b["_lab"]))
            if normal < 20:
                continue
            for kind in ("deuteranopia", "protanopia"):
                sa, sb = simulate_cvd(a["_rgb"], kind), simulate_cvd(b["_rgb"], kind)
                sim = float(delta_e2000(rgb_to_lab(sa), rgb_to_lab(sb)))
                if sim < 10 and wcag_ratio(a["_rgb"], b["_rgb"]) < 1.6:
                    collapses.append({"a": a["hex"], "b": b["hex"], "as": kind, "delta_e_normal": round(normal, 1),
                                      "delta_e_simulated": round(sim, 1)})
                    break
    return collapses


def zones_check(sal, mag, spec):
    out = []
    h, w = sal.shape
    total = sal.sum() + 1e-12
    for name, (x0, y0, x1, y1) in spec.get("covered", []):
        ys, xs = slice(int(y0 * h), int(y1 * h)), slice(int(x0 * w), int(x1 * w))
        area = (y1 - y0) * (x1 - x0)
        share = float(sal[ys, xs].sum() / total)
        out.append({"zone": name, "weight_share": round(share, 3), "area_share": round(area, 3),
                    "ratio": round(share / area, 2) if area else 0})
    if "safe" in spec:
        x0, y0, x1, y1 = spec["safe"]
        mh, mw = mag.shape
        inside = np.zeros_like(mag, dtype=bool)
        inside[int(y0 * mh) : int(y1 * mh), int(x0 * mw) : int(x1 * mw)] = True
        edges = mag > 0.08
        detail_out = float(edges[~inside].sum() / max(1, edges.sum()))
        sal_in = np.zeros_like(sal, dtype=bool)
        sal_in[int(y0 * h) : int(y1 * h), int(x0 * w) : int(x1 * w)] = True
        out.append({"zone": "outside the safe area", "weight_share": round(float(sal[~sal_in].sum() / total), 3),
                    "detail_share": round(detail_out, 3)})
    return out


OCR_LANG = "eng"


def ocr_boxes(arr01, upscale=1):
    """Words tesseract reads (confidence ≥ 50), with boxes in the given picture's pixels.

    OCR is a stand-in for a reader, and a strict one: it misses script and heavily styled lettering
    that people read fine. A word it reads at full size and loses small is the useful signal. It reads
    twice, as scattered text (--psm 11) and as one block (--psm 6), and keeps every word either finds:
    sparse mode alone loses big headlines on small pictures.
    """
    if not shutil.which("tesseract"):
        return None
    im = Image.fromarray((np.clip(arr01, 0, 1) * 255).astype(np.uint8))
    if upscale != 1:
        im = im.resize((im.width * upscale, im.height * upscale), Image.LANCZOS)
    best = {}
    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / "ocr.png"
        im.save(p)
        for psm in ("11", "6"):
            try:
                tsv = subprocess.run(["tesseract", str(p), "stdout", "-l", OCR_LANG, "--psm", psm, "tsv"],
                                     capture_output=True, text=True, timeout=90).stdout
            except Exception:
                continue
            for line in tsv.splitlines()[1:]:
                cols = line.split("\t")
                if len(cols) < 12:
                    continue
                # letters, combining marks (Devanagari and Telugu vowel signs) and digits of any script
                text = "".join(ch for ch in cols[11] if unicodedata.category(ch)[0] in "LMN" or ch in "'&!?-")
                try:
                    conf = float(cols[10])
                except ValueError:
                    continue
                short_ok = len(text) == 2 and (text.isupper() or text.isdigit()) and conf >= 70
                if conf < 50 or not (len(text) >= 3 or text.isdigit() or short_ok):
                    continue
                x, y, bw, bh = (int(int(v) / upscale) for v in cols[6:10])
                key = text.lower()
                if key not in best or conf > best[key]["conf"]:
                    best[key] = {"text": text, "box": [x, y, bw, bh], "conf": round(conf)}
    return list(best.values())


def text_contrast(rgb, words):
    """Contrast of each word read: its strokes against the ground right around them (WCAG 2 and APCA)."""
    h, w = rgb.shape[:2]
    out = []
    for wd in words:
        x, y, bw, bh = wd["box"]
        pad = max(2, int(bh * 0.25))
        x0, y0, x1, y1 = max(0, x - pad), max(0, y - pad), min(w, x + bw + pad), min(h, y + bh + pad)
        patch = rgb[y0:y1, x0:x1].reshape(-1, 3)
        if len(patch) < 16:
            continue
        lum = rel_luminance(patch)
        # Otsu split into two groups; the smaller group is the strokes
        hist, edges = np.histogram(lum, bins=64, range=(0, 1))
        best, thr = -1, 0.5
        for i in range(1, 64):
            w0, w1 = hist[:i].sum(), hist[i:].sum()
            if w0 == 0 or w1 == 0:
                continue
            m0 = (hist[:i] * edges[:i]).sum() / w0
            m1 = (hist[i:] * edges[i:-1]).sum() / w1
            var = w0 * w1 * (m0 - m1) ** 2
            if var > best:
                best, thr = var, edges[i]
        low = lum < thr
        if low.all() or not low.any():
            continue
        # the ground is the group that touches the patch's border most (the box is padded around the word)
        lm = low.reshape(y1 - y0, x1 - x0)
        border = np.concatenate([lm[0], lm[-1], lm[:, 0], lm[:, -1]])
        is_text = ~low if border.mean() > 0.5 else low
        text, ground = patch[is_text], patch[~is_text]
        tc, gc = np.median(text, axis=0), np.median(ground, axis=0)
        # the worst case: the ground pixels nearest the text in lightness (the 10 % closest), leaving out a
        # 2 px band around the strokes, where antialiasing blends the two
        m = is_text.reshape(y1 - y0, x1 - x0)
        band = m.copy()
        for _ in range(2):
            g = band.copy()
            g[1:] |= band[:-1]; g[:-1] |= band[1:]; g[:, 1:] |= band[:, :-1]; g[:, :-1] |= band[:, 1:]
            band = g
        far = patch[~band.ravel()]
        if len(far) < 8:
            far = ground
        gl, tl = rel_luminance(far), rel_luminance(tc[None])[0]
        near = far[np.argsort(np.abs(gl - tl))[: max(1, len(far) // 10)]]
        out.append({
            "text": wd["text"], "height_share": round(bh / h, 3), "box": wd["box"],
            "text_colour": rgb01_to_hex(tc), "ground_colour": rgb01_to_hex(gc),
            "wcag": floor2(wcag_ratio(tc, gc)),
            "wcag_worst": floor2(wcag_ratio(tc, np.median(near, axis=0))),
            "apca_lc": round(apca_lc(tc, gc), 1),
        })
    return out


def crop_box(crop, w, h):
    """The part of a w x h picture a view shows, as a pixel box (x0, y0, x1, y1); None for all of it.

    `crop` is a box of fractions, or {"aspect": "3:4"} for the centred part of that shape (a wider
    picture loses its sides, a taller one its top and bottom; "only" limits it to one of the two).
    """
    if not crop:
        return None
    if isinstance(crop, dict):
        aw, ah = (int(v) for v in crop["aspect"].split(":"))
        if w * ah > h * aw:  # wider than the shape: keep the full height
            if crop.get("only") == "taller":
                return None
            cw = int(h * aw / ah)
            box = ((w - cw) // 2, 0, (w - cw) // 2 + cw, h)
        else:  # taller (or the same): keep the full width
            if crop.get("only") == "wider":
                return None
            ch = int(w * ah / aw)
            box = (0, (h - ch) // 2, w, (h - ch) // 2 + ch)
        # a pixel or two of rounding is not a crop
        return None if box[2] - box[0] >= w - 2 and box[3] - box[1] >= h - 2 else box
    x0, y0, x1, y1 = crop
    return (int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h))


def small_sizes(rgb, spec, use_ocr):
    h, w = rgb.shape[:2]
    rows = []
    src = rgb if w <= 2000 else resize(rgb, 2000)
    full = ocr_boxes(src, upscale=max(1, round(1600 / src.shape[1]))) if use_ocr else None
    if full and src is not rgb:
        k = w / src.shape[1]
        for wd in full:
            wd["box"] = [int(v * k) for v in wd["box"]]
    # only words read with high confidence count as "there" at full size: the rest are often OCR misreads
    full_set = {x["text"].lower() for x in full if x["conf"] >= 75} if full else set()
    for view in spec["views"]:
        label, width, crop = (view + (None,))[:3]
        width = width or max(16, w // (4 if label == "quarter" else 8))
        if width >= w:
            continue
        box = crop_box(crop, w, h)
        if box is None and isinstance(crop, dict) and crop.get("skip_if_whole"):
            continue
        src_v = rgb if box is None else rgb[box[1] : box[3], box[0] : box[2]]
        small = resize(src_v, width)
        row = {"view": label, "width": width, "image": small}
        if box is not None:
            row["crop"] = list(box)
            row["shows"] = f"{box[2] - box[0]}×{box[3] - box[1]}"
            if full is not None:
                # a word is cut when any of its box falls outside the part shown (2 px of slack)
                row["words_cut"] = sorted({x["text"] for x in full if x["conf"] >= 75 and not (
                    x["box"][0] >= box[0] - 2 and x["box"][1] >= box[1] - 2
                    and x["box"][0] + x["box"][2] <= box[2] + 2 and x["box"][1] + x["box"][3] <= box[3] + 2)})
        if use_ocr and full_set and width >= 100:
            # what a person sees: the small picture, enlarged as a screen would show it
            words = ocr_boxes(small, upscale=max(1, round(1000 / width)))
            if words is not None:
                found = {x["text"].lower() for x in words}
                row["words_read"] = sorted(full_set & found)
                row["words_lost"] = sorted(full_set - found)
        rows.append(row)
    return full, rows


def logo_check(rgba, has_alpha):
    """One colour, reverse, favicon sizes and the circle crop: the tests a mark must pass."""
    rgb_w = flatten(rgba, (1, 1, 1))
    if has_alpha:
        shape = rgba[..., 3]
    else:
        border = np.concatenate([rgb_w[0], rgb_w[-1], rgb_w[:, 0], rgb_w[:, -1]])
        bg = np.median(border, axis=0)
        dist = np.linalg.norm(rgb_w - bg, axis=-1)
        shape = np.clip(dist / 0.25, 0, 1)
    shape = (shape > 0.5).astype(np.float64)  # one colour means one flat fill: no glow, no gradient
    ys, xs = np.where(shape > 0.5)
    if len(xs) == 0:
        return None, None
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    bw, bh = x1 - x0, y1 - y0
    side = int(max(bw, bh) * 1.1)
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2

    def square(a, fill):
        out = np.ones((side, side) + a.shape[2:]) * np.array(fill)
        sx0, sy0 = cx - side // 2, cy - side // 2
        ys0, xs0 = max(0, sy0), max(0, sx0)
        ys1, xs1 = min(a.shape[0], sy0 + side), min(a.shape[1], sx0 + side)
        out[ys0 - sy0 : ys1 - sy0, xs0 - sx0 : xs1 - sx0] = a[ys0:ys1, xs0:xs1]
        return out

    sq_shape = square(shape[..., None], [0.0])[..., 0]
    one_black = 1 - sq_shape[..., None] * np.ones(3)
    one_white = sq_shape[..., None] * np.ones(3)
    colour_on_dark = square(flatten(rgba, (0.07, 0.07, 0.08)), [0.07, 0.07, 0.08])
    colour_on_light = square(rgb_w, [1.0, 1.0, 1.0])

    # how much of the drawing survives at 16 px: correlation of the 64 px mark with 64→16→64
    m64 = resize(one_black, 64)[..., 0]
    back = resize(resize(one_black, 16), 64, Image.BILINEAR)[..., 0]
    a, b = m64 - m64.mean(), back - back.mean()
    kept = float((a * b).sum() / (np.sqrt((a * a).sum() * (b * b).sum()) + 1e-12))
    # thin strokes: share of the mark's pixels within 1 px of its edge at 64 px
    filled = m64 < 0.5
    er = filled.copy()
    er[1:-1, 1:-1] = filled[1:-1, 1:-1] & filled[:-2, 1:-1] & filled[2:, 1:-1] & filled[1:-1, :-2] & filled[1:-1, 2:]
    thin = float((filled & ~er).sum() / max(1, filled.sum()))
    # one colour: how much of the coloured mark's drawing sits inside its silhouette (facets, overlaps,
    # letters drawn by colour alone). A flat one-colour version loses exactly that part.
    col_e = sobel_mag(rel_luminance(resize(colour_on_light, 256))) > 0.06
    inside = resize(one_black, 256)[..., 0] < 0.5
    for _ in range(3):
        e = inside.copy()
        e[1:] &= inside[:-1]; e[:-1] &= inside[1:]; e[:, 1:] &= inside[:, :-1]; e[:, :-1] &= inside[:, 1:]
        inside = e
    inner = float((col_e & inside).sum() / max(1, col_e.sum()))
    aspect = round(float(bw) / float(bh), 2)
    info = {"aspect": aspect, "detail_kept_16px": round(kept, 3), "edge_share_64px": round(thin, 3),
            "inner_drawing": round(inner, 3),
            "wide_lockup": aspect > 2.2}
    n = sq_shape.shape[0]
    yy, xx = np.mgrid[0:n, 0:n]
    outside = (yy - (n - 1) / 2) ** 2 + (xx - (n - 1) / 2) ** 2 > (n / 2) ** 2
    info["circle_cut"] = round(float((sq_shape * outside).sum() / max(1, sq_shape.sum())), 3)
    tiles = {"one colour (black)": one_black, "one colour (reversed)": one_white, "colour on dark": colour_on_dark,
             "colour on light": colour_on_light}
    return info, tiles


def pairs_table(brand):
    rows = []
    for i, a in enumerate(brand):
        for j, b in enumerate(brand):
            if i == j:
                continue
            ra, rb = hex_to_rgb01(a), hex_to_rgb01(b)
            r = floor2(wcag_ratio(ra, rb))
            lc = apca_lc(ra, rb)
            use = ("body text" if r >= 4.5 else "large text, icons" if r >= 3 else "decoration only")
            if r >= 3 and abs(lc) < 45:
                use += " (APCA weak: test it)"
            rows.append({"text": a, "on": b, "wcag": r, "apca_lc": round(lc, 1), "use": use})
    return rows


# ---------------------------------------------------------------------------------------------
# Flags: numbers → what the critique should look at, by principle
# ---------------------------------------------------------------------------------------------


def make_flags(kind, r):
    f = []

    def add(level, principle, msg):
        f.append({"level": level, "principle": principle, "message": msg})

    v = r["value"]
    if v["figure_ground"] < 25:
        add("warn", "contrast", f"What draws the eye is only {v['figure_ground']} L* from its ground. Check the greyscale "
            "tile: does the main thing still separate when the colour is gone?")
    if v["mid_grey_share"] > 0.6:
        add("warn", "contrast", f"{round(v['mid_grey_share'] * 100)}% of the picture is mid-grey in value: it may read as mud when small.")
    fo = r["focus"]
    if kind not in ("logo", "guide"):
        # saliency models are a weak signal (they miss faces and meaning): these only point the critique at the heat map
        if fo["rivals"] >= 2:
            add("info", "emphasis", f"{fo['rivals'] + 1} places pull about as hard as each other: check the heat map. "
                "If nothing leads, pick one and quieten the rest.")
        elif fo["rivals"] == 1:
            add("info", "emphasis", "Two places pull about as hard: fine for a deliberate pair (face + word), otherwise rank them.")
        if fo["top10_share"] < 0.15 and kind != "banner":
            add("info", "emphasis", f"Attention is spread thin (the top 10% of the picture holds {round(fo['top10_share'] * 100)}% "
                "of the weight). Is there a focal point?")
    tc = r.get("text_contrast", [])
    if kind == "thumbnail" and tc:
        top = max(tc, key=lambda t: t["height_share"])
        if top["height_share"] < 0.12:
            add("warn", "hierarchy", f"The biggest words read (\"{top['text']}\") are {round(top['height_share'] * 100, 1)}% of the "
                "frame's height: a headline seen at 168–360 px wide wants 12% or more (about 86 px on 720).")
    for t in tc:
        large = t["height_share"] >= 0.035 or kind in SEEN_SMALL
        need = 3.0 if large else 4.5
        if t["wcag"] < need:
            add("warn", "contrast", f"\"{t['text']}\": {t['text_colour']} on {t['ground_colour']} is {t['wcag']}:1 "
                f"(APCA Lc {t['apca_lc']}); {'large' if large else 'small'} text wants {need}:1 or more.")
        elif kind in SEEN_SMALL and t["wcag"] < 4.5:
            add("info", "contrast", f"\"{t['text']}\" passes as large text ({t['wcag']}:1) but this is seen small: "
                "4.5:1 or more holds up better in a feed, 7:1 for the headline.")
        elif t["wcag_worst"] < need:
            add("info", "contrast", f"\"{t['text']}\" passes on average ({t['wcag']}:1) but dips to {t['wcag_worst']}:1 "
                "where the ground is busiest: an outline, shadow or plate would make it safe.")
    cl = r["clutter"]
    if cl["edge_density"] > 0.22:
        add("warn", "white space", f"Busy: {round(cl['edge_density'] * 100)}% of the picture is edges. Busy pictures get skipped at scroll speed.")
    if cl["quiet_share"] < 0.08 and kind in SEEN_SMALL + ("frame",):
        add("info", "white space", "Almost no quiet space: the main element has nothing to stand out from.")
    b = r["balance"]
    if b["offset"] > 0.45:
        add("info", "balance", f"The visual weight sits far from the centre ({b['centre_of_weight']}). Fine when it is "
            "asymmetrical on purpose with a counterweight; check the other side isn't empty by accident.")
    safe = KINDS[kind].get("safe")
    if safe:
        W, H = r["size"]
        x0, y0, x1, y1 = safe
        out = [t["text"] for t in tc if not (x0 <= (t["box"][0] + t["box"][2] / 2) / W <= x1
                                            and y0 <= (t["box"][1] + t["box"][3] / 2) / H <= y1)]
        if out:
            add("warn", "hierarchy", f"Words outside the area every device shows: {', '.join(out[:8])}. Phones crop them.")
        if fo["peaks"]:
            px, py = fo["peaks"][0]["x"], fo["peaks"][0]["y"]
            if not (x0 <= px <= x1 and y0 <= py <= y1):
                add("warn", "hierarchy", "The strongest focal point is outside the safe area: on a phone the banner shows "
                    "something else first.")
    for z in r.get("zones", []):
        if z["zone"] == "outside the safe area":
            continue
        elif z.get("words"):
            add("warn", "hierarchy", f"Words under the {z['zone']}: {', '.join(z['words'][:8])}. The platform draws over them.")
        elif z["weight_share"] >= 0.04 and z["ratio"] > 1.5:
            add("warn", "hierarchy", f"Important weight under the {z['zone']} ({round(z['weight_share'] * 100)}% of it): "
                "the platform draws over it.")
    if not safe:
        # the views that show only part of the picture (a banner's are its safe area, flagged above)
        W, H = r["size"]
        for s in r.get("small", []):
            if "crop" not in s:
                continue
            if s.get("words_cut"):
                add("warn", "hierarchy", f"The {s['view']} view shows {s['shows']} of {W}×{H} and cuts: "
                    f"{', '.join(s['words_cut'][:8])}. Move them inside it.")
            else:
                add("info", "hierarchy", f"The {s['view']} view shows {s['shows']} of {W}×{H}: keep words, faces "
                    "and logos inside it (the orange box on the sheet).")
    mw = KINDS[kind].get("min_width")
    if mw and r["size"][0] < mw[0]:
        add("warn", "platform", f"{r['size'][0]} px wide: {mw[1]} asks for at least {mw[0]} px.")
    for c in r.get("colourblind", []):
        add("warn", "contrast", f"{c['a']} and {c['b']} look alike with {c['as']} (ΔE {c['delta_e_normal']} → "
            f"{c['delta_e_simulated']}) and differ little in lightness: separate them by value too.")
    br = r.get("brand")
    if br and kind in ("logo", "guide"):
        drift = [c for c in br["colours"] if c["base"] and 3 < c["delta_e"] <= 12 and c["share"] >= 0.05]
        for c in drift[:3]:
            add("info", "unity", f"{c['hex']} ({round(c['share'] * 100)}%) is close to {c['nearest']} but not it "
                f"(ΔE {c['delta_e']}): a flat fill should be the brand's exact value (ΔE ≤ 2). Gradients and glows explain some drift.")
    if br and br["off_brand_share"] > 0.15 and kind in ("logo", "banner", "guide", "frame", "social"):
        add("warn", "unity", f"{round(br['off_brand_share'] * 100)}% of the picture is in colours far from the brand palette (ΔE > 12).")
    pal = r["palette"]["colours"]
    if pal and kind != "logo":
        top = pal[0]["share"]
        if top < 0.3 and len(pal) >= 5:
            add("info", "proportion", "No dominant colour: the palette is spread evenly. A clear lead colour (often 50–70%) reads calmer.")
    for i, s in enumerate(r.get("small", [])):
        lost = s.get("words_lost")
        if lost:
            add("warn" if s["width"] >= 240 else "info", "hierarchy", f"At {s['width']} px ({s['view']}) OCR loses: {', '.join(lost[:8])}. "
                "If those words matter, they are too small, too thin or too low in contrast.")
    lg = r.get("logo")
    if lg:
        if lg["detail_kept_16px"] < 0.8:
            add("warn", "simplicity", f"Only {round(lg['detail_kept_16px'] * 100)}% of the mark's drawing survives at 16 px: "
                "a favicon needs a simpler version (drop fine detail, thicken strokes).")
        if lg["inner_drawing"] > 0.2:
            add("warn", "simplicity", f"About {round(lg['inner_drawing'] * 100)}% of the mark's drawing is colour inside its "
                "outline (facets, overlaps): a flat one-colour version loses it. Stamps, embossing, watermarks and "
                "single-colour print need a version with gaps or lines that carry the structure.")
        if lg["circle_cut"] > 0.02:
            add("warn" if not lg["wide_lockup"] else "info", "scalability",
                f"The profile circle cuts {round(lg['circle_cut'] * 100)}% of the mark: shrink it inside the circle, "
                "or use the mark alone for the avatar.")
        if lg["wide_lockup"]:
            add("info", "scalability", f"The lockup is {lg['aspect']}:1 wide: square places (favicon, avatar) need the mark alone or a stacked version.")
        if lg["edge_share_64px"] > 0.55:
            add("warn", "simplicity", "The mark is mostly thin strokes at 64 px: it will break up small.")
    return f


# ---------------------------------------------------------------------------------------------
# The contact sheet
# ---------------------------------------------------------------------------------------------


def font(size):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def to_img(arr01):
    a = np.clip(arr01, 0, 1)
    if a.ndim == 2:
        a = np.repeat(a[..., None], 3, axis=-1)
    return Image.fromarray((a * 255).astype(np.uint8))


def heat(sal, rgb):
    s = (sal - sal.min()) / (sal.max() - sal.min() + 1e-12)
    s = np.asarray(Image.fromarray((s * 255).astype(np.uint8)).resize((rgb.shape[1], rgb.shape[0]), Image.BILINEAR)) / 255
    g = rel_luminance(rgb)[..., None] * np.ones(3) * 0.45
    hot = np.stack([np.clip(s * 2, 0, 1), np.clip(s * 2 - 0.6, 0, 1), np.zeros_like(s)], axis=-1)
    return np.clip(g + hot * 0.9, 0, 1)


def build_sheet(path_out, kind, rgb, results, sal, tiles_logo, smalls, spec):
    W = 1600
    pad, lab_h = 16, 26
    tile_w = (W - pad * 4) // 3
    def fit(a):
        im = to_img(a)
        return im.resize((tile_w, max(1, round(im.height * tile_w / im.width))), Image.LANCZOS)

    tiles = []
    over = to_img(rgb).convert("RGB")
    d = ImageDraw.Draw(over)
    ow, oh = over.size
    lw = max(2, ow // 400)
    for i in (1, 2):
        d.line([(ow * i / 3, 0), (ow * i / 3, oh)], fill=(0, 220, 255), width=lw)
        d.line([(0, oh * i / 3), (ow, oh * i / 3)], fill=(0, 220, 255), width=lw)
    for name, (x0, y0, x1, y1) in spec.get("covered", []):
        d.rectangle([x0 * ow, y0 * oh, x1 * ow, y1 * oh], outline=(255, 60, 60), width=lw * 2)
    if "safe" in spec:
        x0, y0, x1, y1 = spec["safe"]
        d.rectangle([x0 * ow, y0 * oh, x1 * ow, y1 * oh], outline=(60, 255, 120), width=lw * 2)
    crops = [] if "safe" in spec else [s["crop"] for s in smalls if "crop" in s]
    for x0, y0, x1, y1 in crops:
        # what a cropped view keeps (the profile grid's 3:4, a 4:5 export, a 4:3 thumbnail)
        d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(255, 150, 0), width=lw * 2)
    for k, p in enumerate(results["focus"]["peaks"][:3]):
        r = max(6, ow // 60) * (1.6 if k == 0 else 1)
        d.ellipse([p["x"] * ow - r, p["y"] * oh - r, p["x"] * ow + r, p["y"] * oh + r], outline=(255, 230, 0), width=lw * 2)
    tiles.append(("thirds, covered zones, crops, focal points" if crops else "thirds, covered zones, focal points",
                  np.asarray(over) / 255))
    tiles.append(("greyscale (value)", rel_luminance(rgb) ** (1 / 2.2)))
    tiles.append(("squint (blurred)", blur(resize(rgb, 640), 640 * 0.012)))
    tiles.append(("where the eye lands (saliency)", heat(sal, resize(rgb, 640))))
    tiles.append(("deuteranopia (red-green)", simulate_cvd(resize(rgb, 640), "deuteranopia")))
    if tiles_logo:
        for name, a in tiles_logo.items():
            tiles.append((name, a))
    imgs = [(name, fit(a)) for name, a in tiles]

    rows = [imgs[i : i + 3] for i in range(0, len(imgs), 3)]
    row_h = [max(im.height for _, im in r) + lab_h + pad for r in rows]

    small_h = 0
    small_imgs = []
    for s in smalls:
        if kind == "logo":
            # each favicon size enlarged with hard pixels, on a light and a dark tab
            pair = []
            for ground in ("colour on light", "colour on dark"):
                im = to_img(resize(tiles_logo[ground], s["width"]) if tiles_logo else s["image"])
                scale = max(1, 96 // im.width)
                im = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
                if s["view"] == "avatar":
                    mask = Image.new("L", im.size, 0)
                    ImageDraw.Draw(mask).ellipse([0, 0, im.width - 1, im.height - 1], fill=255)
                    disc = Image.new("RGB", im.size, (70, 70, 78))  # the circle shows on a dark tab too
                    disc.paste(im, (0, 0), mask)
                    im = disc
                pair.append(im)
            both = Image.new("RGB", (pair[0].width * 2 + 6, pair[0].height), (24, 24, 27))
            both.paste(pair[0], (0, 0))
            both.paste(pair[1], (pair[0].width + 6, 0))
            label = "98 px profile circle" if s["view"] == "avatar" else f"{s['width']} px, x{max(1, 96 // s['width'])}"
            small_imgs.append((label, both))
        elif s["width"] <= 700:
            small_imgs.append((f"{s['view']} · {s['width']} px", to_img(s["image"])))
        else:
            continue
        small_h = max(small_h, small_imgs[-1][1].height)
    pal = results["palette"]["colours"]
    H = pad + sum(row_h) + (small_h + lab_h + pad if small_imgs else 0) + 90 + 40
    sheet = Image.new("RGB", (W, H), (24, 24, 27))
    d = ImageDraw.Draw(sheet)
    y = pad
    f = font(18)
    for r, rh in zip(rows, row_h):
        x = pad
        for name, im in r:
            d.text((x, y), name, fill=(230, 230, 230), font=f)
            sheet.paste(im, (x, y + lab_h))
            x += tile_w + pad
        y += rh
    if small_imgs:
        x = pad
        for name, im in small_imgs:
            if x + im.width > W - pad:
                break
            d.text((x, y), name, fill=(230, 230, 230), font=f)
            sheet.paste(im, (x, y + lab_h))
            # the next view starts after this one's picture or its label, whichever is wider
            x += max(im.width, 150, int(d.textlength(name, font=f)) + 8) + pad
        y += small_h + lab_h + pad
    d.text((pad, y), "palette by share", fill=(230, 230, 230), font=f)
    y += lab_h
    x = pad
    for c in pal:
        sw = max(40, int((W - pad * 2) * c["share"]))
        if x + sw > W - pad:
            sw = W - pad - x
        if sw <= 0:
            break
        d.rectangle([x, y, x + sw, y + 50], fill=tuple(int(v * 255) for v in hex_to_rgb01(c["hex"])))
        lum = rel_luminance(hex_to_rgb01(c["hex"]))
        d.text((x + 6, y + 16), f"{c['hex']} {round(c['share'] * 100)}%", fill=(0, 0, 0) if lum > 0.4 else (255, 255, 255), font=font(15))
        x += sw
    sheet.save(path_out, quality=88)


# ---------------------------------------------------------------------------------------------


def read_palette(arg):
    if not arg:
        return []
    p = Path(arg)
    if p.exists():
        data = json.loads(p.read_text())
        found = []

        def walk(o):
            if isinstance(o, str) and re.fullmatch(r"#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})", o.strip()):
                v = o.strip()
                found.append(v[:7] if len(v) == 9 else v)  # #RRGGBBAA: the colour, not its alpha
            elif isinstance(o, dict):
                for v in o.values():
                    walk(v)
            elif isinstance(o, list):
                for v in o:
                    walk(v)

        walk(data)
        seen = []
        for h in found:
            if h.lower() not in seen:
                seen.append(h.lower())
        return seen
    return [h if h.startswith("#") else "#" + h for h in arg.split(",") if h.strip()]


def _plain(o):
    if isinstance(o, np.generic):
        return o.item()
    if isinstance(o, np.ndarray):
        return o.tolist()
    raise TypeError(type(o).__name__)


def run_one(path, kind, brand, out_dir, use_ocr):
    spec = KINDS[kind]
    rgba, has_alpha = load(path)
    ground = (0.07, 0.07, 0.08) if kind == "logo" and has_alpha else (1, 1, 1)
    rgb = flatten(rgba, ground)
    sal = saliency(rgb)
    small_mag = sobel_mag(rgb_to_lab(resize(rgb, 480))[..., 0] / 100)
    pal = palette_check(rgb, rgba[..., 3] if has_alpha else None)
    res = {
        "image": str(path),
        "kind": kind,
        "size": [int(rgba.shape[1]), int(rgba.shape[0])],
        "value": value_check(rgb, sal),
        "focus": focus_check(sal),
        "balance": balance_check(sal),
        "clutter": clutter_check(rgb),
        "palette": pal,
        "colourblind": cvd_check(pal["colours"]),
        "zones": zones_check(sal, small_mag, spec),
    }
    res["palette"]["colourfulness_word"] = colourfulness_word(pal["colourfulness"])
    br = brand_check(pal["colours"], brand)
    if br:
        res["brand"] = br
    tiles_logo = None
    if kind == "logo":
        info, tiles_logo = logo_check(rgba, has_alpha)
        if info:
            res["logo"] = info
            smalls_src = tiles_logo["colour on light"]
        else:
            smalls_src = rgb
    else:
        smalls_src = rgb
    full_words, smalls = small_sizes(smalls_src, spec, use_ocr and kind != "logo")
    if full_words is not None:
        res["ocr_full"] = [w["text"] for w in full_words]
        res["text_contrast"] = text_contrast(smalls_src, full_words)
        # the words whose centre sits under each covered zone (covered zones come first in "zones")
        W, H = res["size"]
        for z, (_, (x0, y0, x1, y1)) in zip(res["zones"], spec.get("covered", [])):
            z["words"] = sorted({wd["text"] for wd in full_words if wd["conf"] >= 75
                                 and x0 <= (wd["box"][0] + wd["box"][2] / 2) / W <= x1
                                 and y0 <= (wd["box"][1] + wd["box"][3] / 2) / H <= y1})
    res["small"] = [{k: v for k, v in s.items() if k != "image"} for s in smalls]
    res["flags"] = make_flags(kind, res)
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = Path(path).stem
    sheet = out_dir / f"{stem}.sheet.jpg"
    build_sheet(sheet, kind, rgb, res, sal, tiles_logo, smalls, spec)
    for c in res["palette"]["colours"]:
        c.pop("_lab", None)
        c.pop("_rgb", None)
    res["sheet"] = str(sheet)
    (out_dir / f"{stem}.checks.json").write_text(json.dumps(res, indent=2, default=_plain))
    return res


def summary(res):
    v, fo, cl, pal = res["value"], res["focus"], res["clutter"], res["palette"]
    lines = [
        f"{Path(res['image']).name} · {res['kind']} · {res['size'][0]}×{res['size'][1]}",
        f"  value   figure/ground {v['figure_ground']} L*, spread {v['spread']} (p5 {v['L_p5']} → p95 {v['L_p95']}), "
        f"mid-grey {round(v['mid_grey_share'] * 100)}%",
        f"  focus   {fo['focal_point']}, top-10% holds {round(fo['top10_share'] * 100)}% of the weight, rivals {fo['rivals']}",
        f"  balance weight at {res['balance']['centre_of_weight']} (offset {res['balance']['offset']})",
        f"  clutter edges {round(cl['edge_density'] * 100)}%, quiet space {round(cl['quiet_share'] * 100)}%",
        f"  colour  {pal['colourfulness']} ({pal['colourfulness_word']}): "
        + ", ".join(f"{c['hex']} {round(c['share'] * 100)}%" for c in pal["colours"][:6]),
    ]
    if "brand" in res:
        lines.append(f"  brand   {round(res['brand']['off_brand_share'] * 100)}% off the palette (ΔE > 12)")
    if "logo" in res:
        lg = res["logo"]
        lines.append(f"  logo    aspect {lg['aspect']}:1, {round(lg['detail_kept_16px'] * 100)}% of the drawing survives at 16 px, "
                     f"{round(lg['inner_drawing'] * 100)}% of it is colour inside the outline, "
                     f"the profile circle cuts {round(lg['circle_cut'] * 100)}%")
    for s in res["small"]:
        line = f"  small   {s['view']} {s['width']} px"
        if "shows" in s:
            line += f", shows {s['shows']}" + (f" (cuts {len(s['words_cut'])} word{'s' * (len(s['words_cut']) > 1)})" if s.get("words_cut") else "")
        if "words_lost" in s:
            line += f": read {len(s['words_read'])}, lost {len(s['words_lost'])}"
        if "shows" in s or "words_lost" in s:
            lines.append(line)
    if res.get("ocr_full") is not None:
        lines.append(f"  ocr     {' '.join(res['ocr_full'][:20]) or '(no words read: script or styled type, or no text)'}")
    for t in res.get("text_contrast", [])[:8]:
        lines.append(f"  text    \"{t['text']}\" {t['text_colour']} on {t['ground_colour']}: {t['wcag']}:1 "
                     f"(worst {t['wcag_worst']}:1), APCA Lc {t['apca_lc']}, {round(t['height_share'] * 100, 1)}% of the height")
    for fl in res["flags"]:
        lines.append(f"  {fl['level'].upper():5} [{fl['principle']}] {fl['message']}")
    lines.append(f"  sheet   {res['sheet']}")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("images", nargs="*")
    ap.add_argument("--kind", default="any", choices=sorted(KINDS))
    ap.add_argument("--palette", help="brand colours: #hex,#hex or a colors.json / brand.json")
    ap.add_argument("--out", help="folder for the .checks.json and .sheet.jpg (default: checks/ beside each image)")
    ap.add_argument("--no-ocr", action="store_true")
    ap.add_argument("--ocr-lang", default="eng", help="tesseract languages, e.g. eng+hin+tel (installed traineddata)")
    ap.add_argument("--pairs", action="store_true", help="print the contrast table of the --palette colours")
    ap.add_argument("--json", action="store_true", help="print the JSON instead of the summary")
    a = ap.parse_args()
    global OCR_LANG
    OCR_LANG = a.ocr_lang
    brand = read_palette(a.palette)

    if a.pairs:
        if len(brand) < 2:
            sys.exit("--pairs needs at least two colours in --palette")
        rows = pairs_table(brand)
        if a.out:
            Path(a.out).mkdir(parents=True, exist_ok=True)
            (Path(a.out) / "contrast-pairs.json").write_text(json.dumps(rows, indent=2))
        if a.json:
            print(json.dumps(rows, indent=2))
        else:
            print(f"{'text':9} {'on':9} {'WCAG':>6} {'APCA Lc':>8}  use")
            for r in sorted(rows, key=lambda r: -r["wcag"]):
                print(f"{r['text']:9} {r['on']:9} {r['wcag']:6.2f} {r['apca_lc']:8.1f}  {r['use']}")
        if not a.images:
            return

    if not a.images:
        ap.error("give at least one image (or --pairs with --palette)")
    paths = []
    for p in a.images:
        p = Path(p)
        if p.is_dir():
            paths += sorted(x for x in p.iterdir() if x.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"))
        else:
            paths.append(p)
    results = []
    for p in paths:
        out = Path(a.out) if a.out else p.parent / "checks"
        res = run_one(p, a.kind, brand, out, not a.no_ocr)
        results.append(res)
        if not a.json:
            print(summary(res))
            print()
    if a.json:
        print(json.dumps(results if len(results) > 1 else results[0], indent=2, default=_plain))


if __name__ == "__main__":
    main()
