#!/usr/bin/env python3
"""Compare raw 1920x1080 NV12 captures (video range): brightness, colour, noise, detail.

usage: measure.py NAME=FILE [NAME=FILE ...]
Colour: 128 is neutral. noiseY/noiseUV = median over pixels of the deviation between frames, so
small moving parts do not count; most of the scene must be still. detail = high-frequency energy of the frame average, so noise does
not count as detail. Only comparable for the same framing and light.
"""
import sys
import numpy as np

W, H = 1920, 1080
N = W * H * 3 // 2


def box(a, r):
    k = 2 * r + 1
    p = np.pad(a, ((r + 1, r), (r + 1, r)), mode="edge").cumsum(0).cumsum(1)
    return (p[k:, k:] - p[:-k, k:] - p[k:, :-k] + p[:-k, :-k]) / (k * k)


print(f"{'name':12}{'frames':>7}{'Y':>7}{'p5':>5}{'p95':>5}{'clip%':>7}{'U':>7}{'V':>7}"
      f"{'noiseY':>8}{'noiseUV':>8}{'grain':>7}{'detail':>8}{'corner':>7}")
for arg in sys.argv[1:]:
    name, path = arg.split("=", 1)
    d = np.fromfile(path, np.uint8)
    n = len(d) // N
    if n < 2:
        sys.exit(f"{path}: need at least 2 frames")
    d = d[: n * N].reshape(n, N)
    y = d[:, : W * H].reshape(n, H, W).astype(np.float32)
    uv = d[:, W * H:].reshape(n, H // 2, W // 2, 2).astype(np.float32)
    m = y.mean(0)
    one = y[n // 2]
    q = np.s_[H // 4: 3 * H // 4, W // 4: 3 * W // 4]
    c = [m[:108, :192], m[:108, -192:], m[-108:, :192], m[-108:, -192:]]
    print(f"{name:12}{n:7}{m.mean():7.1f}{np.percentile(one, 5):5.0f}{np.percentile(one, 95):5.0f}"
          f"{(one >= 235).mean() * 100:7.2f}{uv[..., 0].mean():7.1f}{uv[..., 1].mean():7.1f}"
          f"{np.median(y.std(0)):8.2f}{np.median(uv.std(0)):8.2f}"
          f"{(one - box(one, 4))[q].std():7.2f}{(m - box(m, 1))[q].std():8.3f}"
          f"{np.mean(c) / m[486:594, 864:1056].mean():7.2f}")
