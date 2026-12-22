"""Draws the icon, a crow crossing a red moon. Standard library only."""
import math
import pathlib
import struct
import zlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "extension" / "icons"
WING = [(.50, .47), (.40, .37), (.27, .29), (.07, .30), (.15, .36), (.08, .41), (.18, .44), (.14, .50), (.25, .50),
        (.24, .57), (.34, .54), (.36, .61), (.44, .57)]
BODY = [(.50, .33), (.535, .38), (.555, .47), (.55, .58), (.60, .76), (.54, .72), (.50, .79), (.46, .72), (.40, .76),
        (.45, .58), (.445, .47), (.465, .38)]
SHAPES = [WING, [(1 - x, y) for x, y in WING], BODY]


def inside(poly, x, y):
    hit = False
    for (ax, ay), (bx, by) in zip(poly, poly[1:] + poly[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            hit = not hit
    return hit


def colour(x, y):
    corner = [max(abs(v - .5) - .28, 0) for v in (x, y)]
    if math.hypot(*corner) > .2:
        return None
    if any(inside(s, x, y) for s in SHAPES):
        return (16, 15, 22)
    if math.hypot(x - .5, y - .46) < .34:
        return (240, 72, 44)
    return (84, 10, 18)


def png(size, scale=4):
    rows = b""
    for py in range(size):
        rows += b"\0"
        for px in range(size):
            hits = [colour((px + (i + .5) / scale) / size, (py + (j + .5) / scale) / size)
                    for i in range(scale) for j in range(scale)]
            solid = [h for h in hits if h]
            rgb = [round(sum(c[k] for c in solid) / len(solid)) for k in range(3)] if solid else [0, 0, 0]
            rows += bytes(rgb + [round(255 * len(solid) / len(hits))])
    chunk = lambda tag, data: struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


for s in (16, 32, 48, 128):
    (OUT / f"icon-{s}.png").write_bytes(png(s))
