"""The traffic vehicle atlas: flat, bold detail that multiplies the vertex colour, drawn procedurally.

`CELLS` is the one source of the cell rectangles (pixels, origin bottom-left, as UVs run) that
tools/art/vehicles.py maps into. White means unchanged, darker texels draw lines. Every cell is surrounded by a
`GUTTER` of its own edge texels, so mip-maps and the 256 px sheet do not bleed one cell into the next.

`write(sides, png, textures)` draws the sheet, saves the lossless PNG and encodes `vehicles-512.ktx2` and
`vehicles-256.ktx2` through tools/art/ktx2.sh. `sides` maps a car to its side panel: the frame (x0, z0, x1, z1)
in metres that its side cell spans, and dark marks (x0, z0, x1, z1, value) in the same metres.
"""

import math
import os
import struct
import subprocess
import zlib

SIZE = 512
GUTTER = 4
LINE = 3
KTX2_SIZES = (512, 256)
KTX2_ENCODER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ktx2.sh")

CELLS = {
    "side_van": (4, 4, 196, 128),
    "side_sedan": (4, 140, 196, 88),
    "side_estate": (4, 236, 196, 96),
    "side_hatchback": (208, 4, 196, 104),
    "side_compact": (208, 116, 196, 104),
    "side_blackcab": (208, 228, 196, 104),
    "white": (412, 4, 40, 40),
    "dark": (460, 4, 48, 40),
    "glass": (412, 52, 96, 40),
    "plate": (412, 100, 96, 20),
    "grille": (412, 128, 96, 32),
    "grille_cab": (412, 168, 96, 32),
    "bumper": (412, 208, 96, 20),
    "rim": (412, 236, 96, 96),
    "head": (172, 344, 44, 44),
    "tail": (224, 344, 44, 44),
    "bus_blind": (4, 344, 160, 80),
    "bus_cream": (172, 400, 336, 24),
    "bus_panes": (4, 432, 504, 76),
}


def at(cell, s, t):
    """The UV of the point (s, t) of a cell, both 0..1 and clamped, half a texel inside its edge."""
    x, y, w, h = CELLS[cell]
    s = min(max(s, 0.0), 1.0)
    t = min(max(t, 0.0), 1.0)
    return ((x + 0.5 + s * (w - 1)) / SIZE, (y + 0.5 + t * (h - 1)) / SIZE)


def centre(cell):
    return at(cell, 0.5, 0.5)


class Sheet:
    def __init__(self):
        self.grey = bytearray([255]) * (SIZE * SIZE)

    def fill(self, cell, value, s0=0.0, t0=0.0, s1=1.0, t1=1.0):
        """Fills a part of a cell, at least `LINE` texels thick each way."""
        x, y, w, h = CELLS[cell]
        x0, x1 = self.span(x, w, s0, s1)
        y0, y1 = self.span(y, h, t0, t1)
        shade = round(value * 255)
        for row in range(y0, y1):
            self.grey[row * SIZE + x0 : row * SIZE + x1] = bytes([shade]) * (x1 - x0)

    @staticmethod
    def span(start, length, a, b):
        a, b = sorted((min(max(a, 0.0), 1.0), min(max(b, 0.0), 1.0)))
        lo, hi = start + round(a * length), start + round(b * length)
        if hi - lo < LINE:
            mid = (lo + hi) // 2
            lo = min(max(mid - LINE // 2, start), start + length - LINE)
            hi = lo + LINE
        return lo, hi

    def paint(self, cell, shade):
        """Sets every texel of a cell to shade(s, t)."""
        x, y, w, h = CELLS[cell]
        for row in range(h):
            for col in range(w):
                self.grey[(y + row) * SIZE + x + col] = round(shade((col + 0.5) / w, (row + 0.5) / h) * 255)

    def border(self, cell, value):
        for s0, t0, s1, t1 in ((0, 0, 1, 0), (0, 1, 1, 1), (0, 0, 0, 1), (1, 0, 1, 1)):
            self.fill(cell, value, s0, t0, s1, t1)

    def gutters(self):
        for x, y, w, h in CELLS.values():
            for row in range(y, y + h):
                left, right = self.grey[row * SIZE + x], self.grey[row * SIZE + x + w - 1]
                for k in range(1, GUTTER + 1):
                    self.grey[row * SIZE + x - k] = left
                    self.grey[row * SIZE + x + w - 1 + k] = right
            for k in range(1, GUTTER + 1):
                below, above = (y - k) * SIZE, (y + h - 1 + k) * SIZE
                self.grey[below + x - GUTTER : below + x + w + GUTTER] = self.grey[
                    y * SIZE + x - GUTTER : y * SIZE + x + w + GUTTER
                ]
                self.grey[above + x - GUTTER : above + x + w + GUTTER] = self.grey[
                    (y + h - 1) * SIZE + x - GUTTER : (y + h - 1) * SIZE + x + w + GUTTER
                ]

    def png(self, path):
        rows = b"".join(
            b"\x00" + bytes(v for g in self.grey[row * SIZE : (row + 1) * SIZE] for v in (g, g, g))
            for row in reversed(range(SIZE))
        )

        def chunk(kind, data):
            return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

        header = struct.pack(">IIBBBBB", SIZE, SIZE, 8, 2, 0, 0, 0)
        with open(path, "wb") as file:
            file.write(b"\x89PNG\r\n\x1a\n")
            file.write(chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def side(sheet, cell, frame, marks):
    x0, z0, x1, z1 = frame
    for mx0, mz0, mx1, mz1, value in marks:
        s0, s1 = (mx0 - x0) / (x1 - x0), (mx1 - x0) / (x1 - x0)
        t0, t1 = (mz0 - z0) / (z1 - z0), (mz1 - z0) / (z1 - z0)
        sheet.fill(cell, value, s0, t0, s1, t1)


def glass(s, t):
    if t < 0.12:
        return 0.6
    if 0.55 < s + t * 0.6 < 0.75:
        return 1.0
    if 0.85 < s + t * 0.6 < 0.92:
        return 0.95
    return 0.78


def rim(s, t):
    dx, dy = s - 0.5, t - 0.5
    radius = math.hypot(dx, dy) * 2
    if radius > 0.9:
        return 0.8
    if radius < 0.1:
        return 0.75
    if radius < 0.26:
        return 0.3
    spoke = (math.degrees(math.atan2(dy, dx)) + 90) % 72
    width = 13 - 5 * radius
    if min(spoke, 72 - spoke) < width:
        return 1.0
    return 0.18


def lens(s, t):
    for cx in (0.28, 0.72):
        d = math.hypot(s - cx, (t - 0.5) * 0.7)
        if d < 0.16:
            return 1.0
        if d < 0.21:
            return 0.5
    return 0.72


def draw(sides):
    sheet = Sheet()
    for name, (frame, marks) in sides.items():
        side(sheet, f"side_{name}", frame, marks)
    sheet.fill("dark", 0.15)
    sheet.paint("glass", glass)
    sheet.paint("rim", rim)
    sheet.paint("head", lens)
    sheet.fill("plate", 1.0)
    for i in range(7):
        sheet.fill("plate", 0.2, 0.12 + i * 0.11, 0.28, 0.18 + i * 0.11, 0.72)
    sheet.border("plate", 0.25)
    sheet.fill("grille", 0.6)
    for i in range(4):
        sheet.fill("grille", 0.12, 0.04, 0.12 + i * 0.22, 0.96, 0.22 + i * 0.22)
    sheet.border("grille", 0.35)
    for i in range(12):
        sheet.fill("grille_cab", 0.25, 0.06 + i * 0.078, 0.1, 0.09 + i * 0.078, 0.9)
    sheet.fill("bumper", 0.35, 0, 0.42, 1, 0.6)
    sheet.fill("bumper", 0.55, 0, 0, 1, 0.16)
    sheet.fill("tail", 0.55)
    for t in (0.18, 0.44, 0.7):
        sheet.fill("tail", 1.0, 0.1, t, 0.9, t + 0.14)
    sheet.border("tail", 0.3)
    sheet.fill("bus_blind", 0.2)
    sheet.fill("bus_blind", 1.0, 0.06, 0.3, 0.2, 0.7)
    for i in range(7):
        sheet.fill("bus_blind", 1.0, 0.28 + i * 0.095, 0.38, 0.34 + i * 0.095, 0.62)
    sheet.border("bus_cream", 0.55)
    sheet.fill("bus_panes", 0.35)
    for i in range(8):
        sheet.fill("bus_panes", 1.0, 0.01 + i * 0.124, 0.12, 0.125 + i * 0.124, 0.88)
    sheet.gutters()
    return sheet


def write(sides, png, textures):
    os.makedirs(os.path.dirname(png), exist_ok=True)
    os.makedirs(textures, exist_ok=True)
    draw(sides).png(png)
    for size in KTX2_SIZES:
        path = os.path.join(textures, f"vehicles-{size}.ktx2")
        subprocess.run([KTX2_ENCODER, "color", png, path, str(size)], check=True)
        print(f"wrote {path} ({os.path.getsize(path)} bytes)")
