"""Render a seamless, vertically loopable tile of a rusty spiral staircase.

Usage:
    python tools/stair-tile/make_stair.py [out.png] [--seed N] [--check sheet.png]

One tile = exactly one full turn of the helix, so stacking tiles vertically
continues the staircase with no seam. The rust texture uses wrap-around noise
with the same period, so the texture loops too.

The page (portfolio/index.html) shows it as a repeating background in a column
at the right edge; darkness by depth is done in CSS, not baked in here.
"""
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# Tile size in pixels. Rendered at 2x the CSS column width for sharp HiDPI.
W = 320
TREADS_PER_TURN = 20
RISE = 34                      # px of height per tread (look value, my pick)
H = TREADS_PER_TURN * RISE     # one full turn = one tile, so the tile loops

CX = W / 2
R_OUT = W / 2 - 22             # tread outer radius, leaves room for the rail
R_POLE = 13
TILT = 0.42                    # how much we look down onto the treads (look value)
THICK = 9                      # tread plate thickness in px
RAIL_H = 78                    # handrail height above a tread
GAP = 0.07                     # fraction of each tread's angle left open


def wrap_noise(rng, shape, cell, octaves=4):
    """Value noise that tiles in both axes (period = shape)."""
    h, w = shape
    out = np.zeros(shape, np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        c = max(2, cell >> o)
        gh, gw = max(2, h // c), max(2, w // c)
        grid = rng.random((gh, gw)).astype(np.float32)
        img = Image.fromarray((grid * 255).astype(np.uint8))
        # tile 3x3 before resizing so the bilinear edges wrap, then crop centre
        big = Image.fromarray(np.tile(np.asarray(img), (3, 3)))
        big = big.resize((w * 3, h * 3), Image.BICUBIC)
        layer = np.asarray(big, np.float32)[h:2 * h, w:2 * w] / 255.0
        out += layer * amp
        total += amp
        amp *= 0.5
    return out / total


def project(r, ang, h, y0):
    x = CX + r * math.cos(ang)
    d = r * math.sin(ang)          # +d = away from the viewer
    y = y0 - h - TILT * d
    return x, y


def shade(base, k):
    return tuple(int(max(0, min(255, c * k))) for c in base)


def render(seed=7):
    rng = np.random.default_rng(seed)
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)

    rust = (150, 78, 38)
    steel = (120, 108, 98)
    step_ang = 2 * math.pi / TREADS_PER_TURN

    # Treads from several turns so the whole tile is covered; heights below 0
    # or above H fall outside and get clipped. y0 puts height 0 at the bottom.
    y0 = H
    items = []
    for i in range(-TREADS_PER_TURN * 2, TREADS_PER_TURN * 3):
        a0 = i * step_ang
        a1 = a0 + step_ang * (1 - GAP)
        h = i * RISE
        am = (a0 + a1) / 2
        items.append((math.sin(am) * R_OUT, i, a0, a1, h))

    def draw_tread(a0, a1, h):
        am = (a0 + a1) / 2
        d = math.sin(am)                       # -1 near .. +1 far
        light = 0.95 - 0.45 * (d + 1) / 2      # near side brighter
        side = 0.55 + 0.35 * max(0.0, math.cos(am))  # one side lit (key light)
        k = light * side
        n = 10
        arc_out = [project(R_OUT, a0 + (a1 - a0) * t / n, h, y0) for t in range(n + 1)]
        arc_in = [project(R_POLE, a0 + (a1 - a0) * t / n, h, y0) for t in range(n + 1)]
        top = arc_out + arc_in[::-1]
        bottom = [(x, y + THICK) for x, y in top]
        dr.polygon(bottom, fill=shade(rust, k * 0.45))
        # front lip: the outer edge strip between bottom and top
        for t in range(n):
            (x0_, y0_), (x1_, y1_) = arc_out[t], arc_out[t + 1]
            dr.polygon([(x0_, y0_), (x1_, y1_), (x1_, y1_ + THICK), (x0_, y0_ + THICK)],
                       fill=shade(rust, k * 0.62))
        dr.polygon(top, fill=shade(rust, k))
        # grating lines across the tread top
        for g in range(1, 6):
            rr = R_POLE + (R_OUT - R_POLE) * g / 6
            pts = [project(rr, a0 + (a1 - a0) * t / n, h, y0) for t in range(n + 1)]
            dr.line(pts, fill=shade(rust, k * 0.55), width=1)
        # baluster at the outer leading corner
        bx, by = project(R_OUT - 3, a0 + 0.02, h, y0)
        dr.line([(bx, by), (bx, by - RAIL_H)], fill=shade(steel, k * 0.9), width=3)
        # handrail segment to the next tread's baluster
        pts = [project(R_OUT - 3, a0 + step_ang * t / n, h + RAIL_H + RISE * t / n, y0)
               for t in range(n + 1)]
        dr.line(pts, fill=shade(steel, k * 1.05), width=5, joint="curve")

    far = sorted([it for it in items if it[0] > 0], key=lambda it: -it[0])
    near = sorted([it for it in items if it[0] <= 0], key=lambda it: -it[0])
    for _, _, a0, a1, h in far:
        draw_tread(a0, a1, h)
    # centre pole, a vertical shaded cylinder
    for x in range(int(CX - R_POLE), int(CX + R_POLE) + 1):
        t = (x - (CX - R_POLE)) / (2 * R_POLE)
        k = 0.25 + 0.6 * math.sin(math.pi * t) * (0.6 + 0.4 * (1 - t))
        dr.line([(x, 0), (x, H)], fill=shade(steel, k))
    for _, _, a0, a1, h in near:
        draw_tread(a0, a1, h)

    # rust texture: multiply by looping noise, add darker pits and drip streaks
    arr = np.asarray(img, np.float32)
    n1 = wrap_noise(rng, (H, W), 64)
    n2 = wrap_noise(rng, (H, W), 8, octaves=2)
    tex = 0.55 + 0.7 * n1 * (0.7 + 0.3 * n2)
    pits = (wrap_noise(rng, (H, W), 4, octaves=1) > 0.82).astype(np.float32)
    tex *= 1.0 - 0.45 * pits
    # vertical streaks: noise stretched along y, wraps in both axes
    streak = wrap_noise(rng, (H // 16, W), 2, octaves=1)
    streak = np.asarray(Image.fromarray((streak * 255).astype(np.uint8))
                        .resize((W, H), Image.BICUBIC), np.float32) / 255.0
    tex *= 0.8 + 0.35 * streak
    # warm the bright rust a little where the noise is high (orange flakes)
    for c, gain in enumerate((1.10, 0.95, 0.80)):
        arr[..., c] *= tex * gain
    arr[..., :3] = np.clip(arr[..., :3], 0, 255)
    out = Image.fromarray(arr.astype(np.uint8), "RGBA")
    # slight softening so the 2x tile does not look like vector art
    rgb = out.convert("RGB").filter(ImageFilter.GaussianBlur(0.4))
    out = Image.merge("RGBA", (*rgb.split(), out.getchannel("A")))
    return out


def main():
    args = sys.argv[1:]
    out_path = "assets/rusty-stair-tile.png"
    seed, check = 7, None
    i = 0
    while i < len(args):
        if args[i] == "--seed":
            seed = int(args[i + 1]); i += 2
        elif args[i] == "--check":
            check = args[i + 1]; i += 2
        else:
            out_path = args[i]; i += 1
    tile = render(seed)
    tile.save(out_path, optimize=True)
    print(f"wrote {out_path} {tile.size}")
    if check:
        sheet = Image.new("RGBA", (W, H * 3), (20, 16, 14, 255))
        for k in range(3):
            sheet.alpha_composite(tile, (0, H * k))
        sheet.save(check)
        print(f"wrote {check} (3 tiles stacked, look for a seam at y={H} and {2 * H})")


if __name__ == "__main__":
    main()
