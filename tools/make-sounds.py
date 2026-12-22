"""Mixes the two soundtracks in extension/sounds from real crow recordings.

The caws are field recordings (see tools/crow-recordings and
THIRD_PARTY_NOTICES.md). Wingbeats, whooshes and the low swell are synthesised.
Times follow LEAVE and RETURN in src/content/flock.js.

Needs numpy, scipy and ffmpeg:  python3 tools/make-sounds.py
"""
import pathlib
import subprocess

import numpy as np
from scipy.signal import butter, fftconvolve, resample, sosfilt

ROOT = pathlib.Path(__file__).resolve().parent.parent
SR = 44100
rng = np.random.default_rng(11)


def load(name):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(ROOT / "tools/crow-recordings" / name),
                          "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def band(x, lo, hi):
    return sosfilt(butter(2, (lo, hi), btype="band", fs=SR, output="sos"), x)


def cut(x, start, end):
    clip = band(x[int(start * SR):int(end * SR)], 350, 9000)
    fade = int(0.02 * SR)
    clip[:fade] *= np.linspace(0, 1, fade)
    clip[-fade * 2:] *= np.linspace(1, 0, fade * 2)
    return clip / np.abs(clip).max()


near = load("XC484366.mp3")   # one crow, close and clean
far = load("XC482407.mp3")    # a more distant crow
CAWS = [cut(near, a, b) for a, b in ((0.18, 0.78), (1.18, 1.82), (1.9, 2.36), (2.56, 3.05))]
CAWS += [cut(far, a, b) for a, b in ((0.25, 0.62), (2.85, 3.35), (3.45, 3.95), (4.1, 4.6))]


def pitch(x, ratio):
    return resample(x, int(len(x) / ratio))


def wingbeat(size):
    """A soft leathery thump of air, bigger wings are lower and longer."""
    n = int(SR * (0.07 + 0.08 * size))
    t = np.linspace(0, 1, n)
    shape = np.sin(np.pi * t ** 0.6) ** 2
    air = band(rng.standard_normal(n), 180, 1500 - 700 * size) + 0.35 * band(rng.standard_normal(n), 2200, 6500) * (t > 0.45)
    x = air * shape
    return x / np.abs(x).max()


def whoosh(length, peak):
    """One gust of air: a single smooth hump, leaned so it crests at `peak`."""
    n = int(SR * length)
    lean = np.log(0.5) / np.log(peak)
    gust = np.sin(np.pi * np.linspace(0, 1, n) ** lean) ** 2
    air = rng.standard_normal(n)
    body, hiss = band(air, 120, 600), band(air, 600, 3200)
    x = gust * (1.4 * body + gust * hiss)
    return x / np.abs(x).max()


def swell(length, note):
    """Low, uneasy drone under the red sky."""
    t = np.arange(int(SR * length)) / SR
    x = sum(np.sin(2 * np.pi * note * m * t + 2 * np.sin(2 * np.pi * r * t)) / m for m, r in ((1, 0.7), (1.498, 0.9), (2.01, 1.3)))
    env = np.minimum(1, t / 0.35) * np.clip((length - t) / (length * 0.6), 0, 1) ** 1.5
    return x * env / np.abs(x).max()


class Mix:
    def __init__(self, length):
        self.dry = np.zeros((int(SR * length), 2))
        self.wet = np.zeros_like(self.dry)

    def add(self, x, at, gain, pan=0.0, room=0.25):
        i = int(at * SR)
        x = x[: max(0, len(self.dry) - i)]
        if not len(x):
            return
        angle = (pan + 1) * np.pi / 4
        lr = np.stack([x * np.cos(angle), x * np.sin(angle)], 1) * gain
        self.dry[i:i + len(x)] += lr * (1 - room)
        self.wet[i:i + len(x)] += lr * room

    def save(self, name):
        n = int(SR * 1.8)
        tail = rng.standard_normal((n, 2)) * np.exp(-np.arange(n) / SR * 3.6)[:, None]
        tail = np.stack([band(tail[:, c], 250, 4200) for c in (0, 1)], 1)
        tail /= np.sqrt((tail ** 2).sum(0))
        echo = np.stack([fftconvolve(self.wet[:, c], tail[:, c])[: len(self.dry)] for c in (0, 1)], 1)
        out = self.dry + echo * 1.5
        out = np.tanh(out / np.percentile(np.abs(out), 99.7) * 0.85) * 0.89
        end = int(SR * 0.5)
        out[-end:] *= np.linspace(1, 0, end)[:, None] ** 1.5
        path = ROOT / "extension/sounds" / name
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                        "-b:a", "160k", str(path)], input=out.astype(np.float32).tobytes(), check=True)
        print(path.relative_to(ROOT), f"{len(out) / SR:.1f}s")


def flutter(mix, start, end, density, loud, scatter):
    """Lots of birds, each beating its wings in its own steady rhythm."""
    for _ in range(density):
        t = rng.uniform(start, end)
        size, pan, rate = rng.random(), rng.uniform(-0.9, 0.9), rng.uniform(7, 11)
        for k in range(rng.integers(4, 9)):
            at = t + k / rate
            level = loud(at)
            if level > 0.02:
                mix.add(wingbeat(size), at, level * rng.uniform(0.5, 1), pan * (1 + scatter * k * 0.05), 0.15)


def bump(lo, peak, hi):
    return lambda t: float(np.interp(t, (lo, peak, hi), (0, 1, 0)))


def poof(length=1.7):
    """A burst of heavy smoke: a deep punch, a soft roar, then settling haze."""
    n = int(SR * length)
    t = np.arange(n) / SR
    hit = np.minimum(1, t / 0.012)
    punch = np.sin(2 * np.pi * np.cumsum(38 + 105 * np.exp(-t * 16)) / SR) * np.exp(-t * 7.5)
    roar = band(rng.standard_normal(n), 70, 420) * np.exp(-t * 3.6)
    smoke = band(rng.standard_normal(n), 500, 3000) * (np.exp(-t * 6) + 0.35 * np.exp(-((t - 0.24) / 0.13) ** 2))
    haze = band(rng.standard_normal(n), 3000, 9000) * np.exp(-((t - 0.3) / 0.28) ** 2) * 0.3
    parts = [(punch, 1.0), (roar, 0.95), (smoke, 0.6), (haze, 0.35)]
    x = hit * sum(gain * part / np.abs(part).max() for part, gain in parts)
    x[n - n // 4:] *= np.linspace(1, 0, n // 4)
    return x / np.abs(x).max()


def ignite(length=1.3):
    """The eyes: a thin metallic ring rising out of nothing."""
    t = np.arange(int(SR * length)) / SR
    x = sum(np.sin(2 * np.pi * f * t + 0.5 * np.sin(2 * np.pi * 4 * t)) / k for k, f in enumerate((1244, 1871, 2790, 4120), 1))
    return x * np.minimum(1, t / 0.28) ** 2 * np.exp(-np.maximum(0, t - 0.28) * 3.2) / 2.1


def crackle(length):
    """A failing light, for each glimpse of the red sky."""
    n = int(SR * length)
    x = band(rng.standard_normal(n), 900, 7000) * (rng.random(n) > 0.6) + np.sign(np.sin(2 * np.pi * 58 * np.arange(n) / SR)) * 0.25
    return x * np.linspace(1, 0.2, n) / np.abs(x).max()


# Leaving: eyes ignite, two flickers, the red surges, then you burst.
BURST = 1.62
m = Mix(5.6)
m.add(swell(4.6, 49), 0.0, 0.32)
m.add(ignite(), 0.03, 0.22, 0.0, 0.5)
for at, length, strength in ((0.62, 0.14, 0.8), (0.9, 0.1, 0.62)):  # FLICKER in flock.js
    m.add(crackle(length), at, 0.42 * strength, 0.0, 0.3)
m.add(whoosh(0.75, 0.85), BURST - 0.64, 0.4)        # a breath in
m.add(poof(), BURST, 1.7, 0.0, 0.16)
rise = bump(1.6, 2.5, 4.8)
flutter(m, 1.75, 3.7, 44, lambda t: 0.3 * rise(t), 1)
m.add(whoosh(1.2, 0.55), 2.07, 0.75, 0.0, 0.2)      # the crow that sweeps the lens
for i, at, gain, pan, tune in ((0, 2.05, 0.45, 0.5, 0.94), (3, 2.6, 0.5, -0.4, 1.0), (2, 3.0, 0.4, 0.4, 0.9),
                               (5, 3.45, 0.25, 0.8, 1.0), (6, 4.1, 0.15, -0.5, 1.0)):
    m.add(pitch(CAWS[i], tune), at, gain, pan, 0.35 + max(0, at - 3) * 0.25)
m.save("leave.mp3")

# Returning: far-off calls, wings closing in, a heavy gust, then stillness.
m = Mix(4.7)
m.add(swell(3.1, 41), 0.5, 0.3)
for i, at, gain, pan, tune in ((6, 0.0, 0.3, 0.8, 0.95), (4, 0.4, 0.4, -0.8, 1.0), (1, 0.85, 0.5, 0.6, 0.92),
                               (2, 1.45, 0.6, -0.5, 1.0), (3, 1.95, 0.7, 0.2, 0.95)):
    m.add(pitch(CAWS[i], tune), at, gain, pan, 0.75 - at * 0.25)
close = bump(0.0, 2.2, 2.8)
flutter(m, 0.1, 2.35, 50, lambda t: 0.4 * close(t), -1)
m.add(whoosh(1.3, 0.72), 1.48, 0.95, 0.0, 0.2)
m.add(poof(1.3), 2.5, 1.2, 0.0, 0.2)               # you, whole again
m.add(pitch(CAWS[0], 0.88), 3.0, 0.6, 0.0, 0.45)  # the last word
m.save("return.mp3")
