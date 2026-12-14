"""Standalone QR code generator for website links.

Usage:
    py qr.py https://example.com
    py qr.py example.com -o my_qr.png
    py qr.py https://example.com -o my_qr.svg
"""

from __future__ import annotations

import argparse
import ipaddress
import os
import struct
import sys
import urllib.parse
import zlib
from pathlib import Path

# Galois Field GF(256) lookup tables with primitive polynomial 0x11D.
_GF_EXP = [0] * 512
_GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    _GF_EXP[_i] = _x
    _GF_EXP[_i + 255] = _x
    _GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
del _i, _x

_EC_FORMAT_BITS = {"L": 1, "M": 0, "Q": 3, "H": 2}
_BCH_G15 = 0b10100110111
_BCH_G15_MASK = 0b101010000010010
_BCH_G18 = 0b1111100100101

_MASK_FUNCTIONS = (
    lambda r, c: (r + c) % 2 == 0,
    lambda r, c: r % 2 == 0,
    lambda r, c: c % 3 == 0,
    lambda r, c: (r + c) % 3 == 0,
    lambda r, c: (r // 2 + c // 3) % 2 == 0,
    lambda r, c: (r * c) % 2 + (r * c) % 3 == 0,
    lambda r, c: ((r * c) % 2 + (r * c) % 3) % 2 == 0,
    lambda r, c: ((r * c) % 3 + (r + c) % 2) % 2 == 0,
)

# Alignment pattern center coordinates for QR versions 1..40 (ISO/IEC 18004).
_ALIGNMENT_POSITIONS = (
    (),
    (6, 18),
    (6, 22),
    (6, 26),
    (6, 30),
    (6, 34),
    (6, 22, 38),
    (6, 24, 42),
    (6, 26, 46),
    (6, 28, 50),
    (6, 30, 54),
    (6, 32, 58),
    (6, 34, 62),
    (6, 26, 46, 66),
    (6, 26, 48, 70),
    (6, 26, 50, 74),
    (6, 30, 54, 78),
    (6, 30, 56, 82),
    (6, 30, 58, 86),
    (6, 34, 62, 90),
    (6, 28, 50, 72, 94),
    (6, 26, 50, 74, 98),
    (6, 30, 54, 78, 102),
    (6, 28, 54, 80, 106),
    (6, 32, 58, 84, 110),
    (6, 30, 58, 86, 114),
    (6, 34, 62, 90, 118),
    (6, 26, 50, 74, 98, 122),
    (6, 30, 54, 78, 102, 126),
    (6, 26, 52, 78, 104, 130),
    (6, 30, 56, 82, 108, 134),
    (6, 34, 60, 86, 112, 138),
    (6, 30, 58, 86, 114, 142),
    (6, 34, 62, 90, 118, 146),
    (6, 30, 54, 78, 102, 126, 150),
    (6, 24, 50, 76, 102, 128, 154),
    (6, 28, 54, 80, 106, 132, 158),
    (6, 32, 58, 84, 110, 136, 162),
    (6, 26, 54, 82, 110, 138, 166),
    (6, 30, 58, 86, 114, 142, 170),
)

# Reed-Solomon block layouts per version (1..40) and EC level (L, M, Q, H).
# Each entry is (count1, total_cw1, data_cw1[, count2, total_cw2, data_cw2]).
_RS_BLOCK_TABLE = (
    # Version 1
    (1, 26, 19), (1, 26, 16), (1, 26, 13), (1, 26, 9),
    # Version 2
    (1, 44, 34), (1, 44, 28), (1, 44, 22), (1, 44, 16),
    # Version 3
    (1, 70, 55), (1, 70, 44), (2, 35, 17), (2, 35, 13),
    # Version 4
    (1, 100, 80), (2, 50, 32), (2, 50, 24), (4, 25, 9),
    # Version 5
    (1, 134, 108), (2, 67, 43), (2, 33, 15, 2, 34, 16), (2, 33, 11, 2, 34, 12),
    # Version 6
    (2, 86, 68), (4, 43, 27), (4, 43, 19), (4, 43, 15),
    # Version 7
    (2, 98, 78), (4, 49, 31), (2, 32, 14, 4, 33, 15), (4, 39, 13, 1, 40, 14),
    # Version 8
    (2, 121, 97), (2, 60, 38, 2, 61, 39), (4, 40, 18, 2, 41, 19), (4, 40, 14, 2, 41, 15),
    # Version 9
    (2, 146, 116), (3, 58, 36, 2, 59, 37), (4, 36, 16, 4, 37, 17), (4, 36, 12, 4, 37, 13),
    # Version 10
    (2, 86, 68, 2, 87, 69), (4, 69, 43, 1, 70, 44), (6, 43, 19, 2, 44, 20), (6, 43, 15, 2, 44, 16),
    # Version 11
    (4, 101, 81), (1, 80, 50, 4, 81, 51), (4, 50, 22, 4, 51, 23), (3, 36, 12, 8, 37, 13),
    # Version 12
    (2, 116, 92, 2, 117, 93), (6, 58, 36, 2, 59, 37), (4, 46, 20, 6, 47, 21), (7, 42, 14, 4, 43, 15),
    # Version 13
    (4, 133, 107), (8, 59, 37, 1, 60, 38), (8, 44, 20, 4, 45, 21), (12, 33, 11, 4, 34, 12),
    # Version 14
    (3, 145, 115, 1, 146, 116), (4, 64, 40, 5, 65, 41), (11, 36, 16, 5, 37, 17), (11, 36, 12, 5, 37, 13),
    # Version 15
    (5, 109, 87, 1, 110, 88), (5, 65, 41, 5, 66, 42), (5, 54, 24, 7, 55, 25), (11, 36, 12, 7, 37, 13),
    # Version 16
    (5, 122, 98, 1, 123, 99), (7, 73, 45, 3, 74, 46), (15, 43, 19, 2, 44, 20), (3, 45, 15, 13, 46, 16),
    # Version 17
    (1, 135, 107, 5, 136, 108), (10, 74, 46, 1, 75, 47), (1, 50, 22, 15, 51, 23), (2, 42, 14, 17, 43, 15),
    # Version 18
    (5, 150, 120, 1, 151, 121), (9, 69, 43, 4, 70, 44), (17, 50, 22, 1, 51, 23), (2, 42, 14, 19, 43, 15),
    # Version 19
    (3, 141, 113, 4, 142, 114), (3, 70, 44, 11, 71, 45), (17, 47, 21, 4, 48, 22), (9, 39, 13, 16, 40, 14),
    # Version 20
    (3, 135, 107, 5, 136, 108), (3, 67, 41, 13, 68, 42), (15, 54, 24, 5, 55, 25), (15, 43, 15, 10, 44, 16),
    # Version 21
    (4, 144, 116, 4, 145, 117), (17, 68, 42), (17, 50, 22, 6, 51, 23), (19, 46, 16, 6, 47, 17),
    # Version 22
    (2, 139, 111, 7, 140, 112), (17, 74, 46), (7, 54, 24, 16, 55, 25), (34, 37, 13),
    # Version 23
    (4, 151, 121, 5, 152, 122), (4, 75, 47, 14, 76, 48), (11, 54, 24, 14, 55, 25), (16, 45, 15, 14, 46, 16),
    # Version 24
    (6, 147, 117, 4, 148, 118), (6, 73, 45, 14, 74, 46), (11, 54, 24, 16, 55, 25), (30, 46, 16, 2, 47, 17),
    # Version 25
    (8, 132, 106, 4, 133, 107), (8, 75, 47, 13, 76, 48), (7, 54, 24, 22, 55, 25), (22, 45, 15, 13, 46, 16),
    # Version 26
    (10, 142, 114, 2, 143, 115), (19, 74, 46, 4, 75, 47), (28, 50, 22, 6, 51, 23), (33, 46, 16, 4, 47, 17),
    # Version 27
    (8, 152, 122, 4, 153, 123), (22, 73, 45, 3, 74, 46), (8, 53, 23, 26, 54, 24), (12, 45, 15, 28, 46, 16),
    # Version 28
    (3, 147, 117, 10, 148, 118), (3, 73, 45, 23, 74, 46), (4, 54, 24, 31, 55, 25), (11, 45, 15, 31, 46, 16),
    # Version 29
    (7, 146, 116, 7, 147, 117), (21, 73, 45, 7, 74, 46), (1, 53, 23, 37, 54, 24), (19, 45, 15, 26, 46, 16),
    # Version 30
    (5, 145, 115, 10, 146, 116), (19, 75, 47, 10, 76, 48), (15, 54, 24, 25, 55, 25), (23, 45, 15, 25, 46, 16),
    # Version 31
    (13, 145, 115, 3, 146, 116), (2, 74, 46, 29, 75, 47), (42, 54, 24, 1, 55, 25), (23, 45, 15, 28, 46, 16),
    # Version 32
    (17, 145, 115), (10, 74, 46, 23, 75, 47), (10, 54, 24, 35, 55, 25), (19, 45, 15, 35, 46, 16),
    # Version 33
    (17, 145, 115, 1, 146, 116), (14, 74, 46, 21, 75, 47), (29, 54, 24, 19, 55, 25), (11, 45, 15, 46, 46, 16),
    # Version 34
    (13, 145, 115, 6, 146, 116), (14, 74, 46, 23, 75, 47), (44, 54, 24, 7, 55, 25), (59, 46, 16, 1, 47, 17),
    # Version 35
    (12, 151, 121, 7, 152, 122), (12, 75, 47, 26, 76, 48), (39, 54, 24, 14, 55, 25), (22, 45, 15, 41, 46, 16),
    # Version 36
    (6, 151, 121, 14, 152, 122), (6, 75, 47, 34, 76, 48), (46, 54, 24, 10, 55, 25), (2, 45, 15, 64, 46, 16),
    # Version 37
    (17, 152, 122, 4, 153, 123), (29, 74, 46, 14, 75, 47), (49, 54, 24, 10, 55, 25), (24, 45, 15, 46, 46, 16),
    # Version 38
    (4, 152, 122, 18, 153, 123), (13, 74, 46, 32, 75, 47), (48, 54, 24, 14, 55, 25), (42, 45, 15, 32, 46, 16),
    # Version 39
    (20, 147, 117, 4, 148, 118), (40, 75, 47, 7, 76, 48), (43, 54, 24, 22, 55, 25), (10, 45, 15, 67, 46, 16),
    # Version 40
    (19, 148, 118, 6, 149, 119), (18, 75, 47, 31, 76, 48), (34, 54, 24, 34, 55, 25), (20, 45, 15, 61, 46, 16),
)


def normalize_url(raw_input: str) -> str:
    """Validate and normalize a website link so scanning the QR opens the site."""
    text = raw_input.strip()
    if not text:
        raise ValueError("URL cannot be empty.")
    if any(ch.isspace() for ch in text):
        raise ValueError("URL cannot contain whitespace.")

    if "://" in text:
        parsed = urllib.parse.urlparse(text)
        scheme = parsed.scheme.lower()
        if scheme not in ("http", "https"):
            raise ValueError(f"Unsupported URL scheme '{parsed.scheme}'. Use http:// or https://.")
        if not parsed.netloc:
            raise ValueError("URL must include a valid host name.")
        return parsed._replace(scheme=scheme).geturl()

    host_part = text.split("/", 1)[0].split("?", 1)[0].split("#", 1)[0]
    host_only = host_part.split(":", 1)[0].lower()
    is_local = host_only in ("localhost", "127.0.0.1", "::1")
    if not is_local and "." not in host_only:
        try:
            ipaddress.ip_address(host_only)
        except ValueError as exc:
            raise ValueError(f"'{text}' does not look like a valid website URL.") from exc

    default_scheme = "http" if is_local else "https"
    candidate = f"{default_scheme}://{text}"
    parsed = urllib.parse.urlparse(candidate)
    if not parsed.netloc:
        raise ValueError("URL must include a valid host name.")
    return candidate


def _bch_encode(value: int, data_shift: int, poly: int) -> int:
    """Compute BCH remainder bits appended to value."""
    poly_bits = poly.bit_length()
    shifted = value << data_shift
    rem = shifted
    while rem.bit_length() >= poly_bits:
        rem ^= poly << (rem.bit_length() - poly_bits)
    return shifted | rem


def _get_rs_blocks(version: int, ec_level: str) -> list[tuple[int, int]]:
    """Return [(total_codewords, data_codewords), ...] for version and EC level."""
    ec_idx = {"L": 0, "M": 1, "Q": 2, "H": 3}[ec_level]
    spec = _RS_BLOCK_TABLE[(version - 1) * 4 + ec_idx]
    blocks: list[tuple[int, int]] = []
    for i in range(0, len(spec), 3):
        count, total_cw, data_cw = spec[i], spec[i + 1], spec[i + 2]
        blocks.extend([(total_cw, data_cw)] * count)
    return blocks


def _rs_generator_poly(degree: int) -> list[int]:
    """Build Reed-Solomon generator polynomial coefficients of given degree."""
    poly = [1]
    for i in range(degree):
        # Multiply poly by (x - alpha^i), which in GF(2^8) is (x + _GF_EXP[i]).
        next_poly = [0] * (len(poly) + 1)
        root = _GF_EXP[i]
        for j, coef in enumerate(poly):
            next_poly[j] ^= coef
            if coef != 0:
                next_poly[j + 1] ^= _GF_EXP[_GF_LOG[coef] + _GF_LOG[root]]
        poly = next_poly
    return poly


def _rs_remainder(data: list[int], ec_count: int) -> list[int]:
    """Compute Reed-Solomon error-correction codewords for a single block."""
    gen = _rs_generator_poly(ec_count)
    buf = list(data) + [0] * ec_count
    for i in range(len(data)):
        coef = buf[i]
        if coef != 0:
            log_coef = _GF_LOG[coef]
            for j, g in enumerate(gen):
                if g != 0:
                    buf[i + j] ^= _GF_EXP[log_coef + _GF_LOG[g]]
    return buf[len(data):]


def _encode_codewords(payload: bytes, version: int, ec_level: str) -> list[int]:
    """Encode UTF-8 payload into interleaved data + EC codewords."""
    rs_blocks = _get_rs_blocks(version, ec_level)
    total_data_cw = sum(dc for _, dc in rs_blocks)
    len_bits = 8 if version < 10 else 16

    bits: list[int] = []

    def push_bits(val: int, width: int) -> None:
        for shift in range(width - 1, -1, -1):
            bits.append((val >> shift) & 1)

    push_bits(0b0100, 4)  # Byte mode indicator
    push_bits(len(payload), len_bits)
    for byte in payload:
        push_bits(byte, 8)

    max_bits = total_data_cw * 8
    terminator_len = min(4, max_bits - len(bits))
    if terminator_len > 0:
        bits.extend([0] * terminator_len)
    while len(bits) % 8 != 0:
        bits.append(0)

    data_cw = [
        int("".join(str(b) for b in bits[i : i + 8]), 2)
        for i in range(0, len(bits), 8)
    ]
    pad_bytes = (0xEC, 0x11)
    pad_idx = 0
    while len(data_cw) < total_data_cw:
        data_cw.append(pad_bytes[pad_idx % 2])
        pad_idx += 1

    dc_blocks: list[list[int]] = []
    ec_blocks: list[list[int]] = []
    offset = 0
    for total_cw, dc_count in rs_blocks:
        block = data_cw[offset : offset + dc_count]
        offset += dc_count
        dc_blocks.append(block)
        ec_blocks.append(_rs_remainder(block, total_cw - dc_count))

    interleaved: list[int] = []
    max_dc = max(len(b) for b in dc_blocks)
    max_ec = max(len(b) for b in ec_blocks)
    for i in range(max_dc):
        for b in dc_blocks:
            if i < len(b):
                interleaved.append(b[i])
    for i in range(max_ec):
        for b in ec_blocks:
            if i < len(b):
                interleaved.append(b[i])
    return interleaved


def _place_finder(grid: list[list[bool | None]], row: int, col: int) -> None:
    """Place a 7x7 finder pattern and its 1-module white separator."""
    size = len(grid)
    for dr in range(-1, 8):
        r = row + dr
        if not (0 <= r < size):
            continue
        for dc in range(-1, 8):
            c = col + dc
            if not (0 <= c < size):
                continue
            is_border = 0 <= dr <= 6 and (dc in (0, 6))
            is_horiz = 0 <= dc <= 6 and (dr in (0, 6))
            is_center = 2 <= dr <= 4 and 2 <= dc <= 4
            grid[r][c] = is_border or is_horiz or is_center


def _place_function_patterns(grid: list[list[bool | None]], version: int) -> None:
    """Populate finder, alignment, timing, and reserved format/version modules."""
    size = len(grid)
    _place_finder(grid, 0, 0)
    _place_finder(grid, size - 7, 0)
    _place_finder(grid, 0, size - 7)

    centers = _ALIGNMENT_POSITIONS[version - 1]
    for r_center in centers:
        for c_center in centers:
            if grid[r_center][c_center] is not None:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    grid[r_center + dr][c_center + dc] = (
                        abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)
                    )

    for i in range(8, size - 8):
        if grid[i][6] is None:
            grid[i][6] = i % 2 == 0
        if grid[6][i] is None:
            grid[6][i] = i % 2 == 0

    grid[size - 8][8] = True  # Fixed dark module

    # Reserve format info modules before data placement.
    for i in range(15):
        r_vert = i if i < 6 else (i + 1 if i < 8 else size - 15 + i)
        grid[r_vert][8] = False
        c_horiz = size - 1 - i if i < 8 else (15 - i if i == 8 else 14 - i)
        grid[8][c_horiz] = False

    if version >= 7:
        ver_bits = _bch_encode(version, 12, _BCH_G18)
        for i in range(18):
            bit = bool((ver_bits >> i) & 1)
            grid[i // 3][size - 11 + (i % 3)] = bit
            grid[size - 11 + (i % 3)][i // 3] = bit


def _write_format_info(grid: list[list[bool]], ec_level: str, mask_idx: int) -> None:
    """Write 15-bit BCH-encoded format information around the finder patterns."""
    size = len(grid)
    fmt_data = (_EC_FORMAT_BITS[ec_level] << 3) | mask_idx
    fmt_bits = _bch_encode(fmt_data, 10, _BCH_G15) ^ _BCH_G15_MASK

    for i in range(15):
        bit = bool((fmt_bits >> i) & 1)
        r_vert = i if i < 6 else (i + 1 if i < 8 else size - 15 + i)
        grid[r_vert][8] = bit
        c_horiz = size - 1 - i if i < 8 else (15 - i if i == 8 else 14 - i)
        grid[8][c_horiz] = bit


def _penalty_score(grid: list[list[bool]]) -> int:
    """Calculate ISO/IEC 18004 mask evaluation penalty score."""
    size = len(grid)
    score = 0

    # N1: 5+ consecutive same-color modules in rows and columns.
    for r in range(size):
        run = 1
        for c in range(1, size):
            if grid[r][c] == grid[r][c - 1]:
                run += 1
                if run == 5:
                    score += 3
                elif run > 5:
                    score += 1
            else:
                run = 1

    for c in range(size):
        run = 1
        for r in range(1, size):
            if grid[r][c] == grid[r - 1][c]:
                run += 1
                if run == 5:
                    score += 3
                elif run > 5:
                    score += 1
            else:
                run = 1

    # N2: 2x2 same-color blocks.
    for r in range(size - 1):
        for c in range(size - 1):
            val = grid[r][c]
            if val == grid[r][c + 1] == grid[r + 1][c] == grid[r + 1][c + 1]:
                score += 3

    # N3: finder-like 1:1:3:1:1 patterns with 4 light modules on either side.
    p1 = (True, False, True, True, True, False, True, False, False, False, False)
    p2 = (False, False, False, False, True, False, True, True, True, False, True)
    for r in range(size):
        row = tuple(grid[r])
        for c in range(size - 10):
            seg = row[c : c + 11]
            if seg == p1 or seg == p2:
                score += 40
    for c in range(size):
        col = tuple(grid[r][c] for r in range(size))
        for r in range(size - 10):
            seg = col[r : r + 11]
            if seg == p1 or seg == p2:
                score += 40

    # N4: dark module ratio deviation from 50%.
    dark_count = sum(1 for row in grid for cell in row if cell)
    percent = (dark_count * 100) / (size * size)
    score += int(abs(percent - 50) // 5) * 10
    return score


def generate_qr_matrix(text: str, ec_level: str = "M") -> list[list[bool]]:
    """Encode text into a boolean QR code matrix (True = dark module)."""
    payload = text.encode("utf-8")
    selected_version = None
    for version in range(1, 41):
        rs_blocks = _get_rs_blocks(version, ec_level)
        total_data_bits = sum(dc for _, dc in rs_blocks) * 8
        len_bits = 8 if version < 10 else 16
        if 4 + len_bits + len(payload) * 8 <= total_data_bits:
            selected_version = version
            break
    if selected_version is None:
        raise ValueError("URL is too long to fit inside a QR code.")

    codewords = _encode_codewords(payload, selected_version, ec_level)
    size = selected_version * 4 + 17
    base_grid: list[list[bool | None]] = [[None] * size for _ in range(size)]
    _place_function_patterns(base_grid, selected_version)

    best_grid: list[list[bool]] | None = None
    best_score: int | None = None

    for mask_idx, mask_fn in enumerate(_MASK_FUNCTIONS):
        grid: list[list[bool]] = [[bool(cell) for cell in row] for row in base_grid]
        bit_idx = 7
        cw_idx = 0
        row = size - 1
        step = -1
        col = size - 1

        while col > 0:
            if col == 6:
                col -= 1
            while 0 <= row < size:
                for dc in (0, 1):
                    c = col - dc
                    if base_grid[row][c] is None:
                        dark = False
                        if cw_idx < len(codewords):
                            dark = bool((codewords[cw_idx] >> bit_idx) & 1)
                        if mask_fn(row, c):
                            dark = not dark
                        grid[row][c] = dark
                        bit_idx -= 1
                        if bit_idx < 0:
                            bit_idx = 7
                            cw_idx += 1
                row += step
            row -= step
            step = -step
            col -= 2

        _write_format_info(grid, ec_level, mask_idx)
        score = _penalty_score(grid)
        if best_score is None or score < best_score:
            best_score = score
            best_grid = grid

    assert best_grid is not None
    return best_grid


def _png_chunk(tag: bytes, data: bytes) -> bytes:
    """Serialize a PNG chunk with length and CRC32."""
    return (
        struct.pack("!I", len(data))
        + tag
        + data
        + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


def write_qr_png(matrix: list[list[bool]], output_path: Path, scale: int = 10, border: int = 4) -> None:
    """Write QR matrix to an 8-bit grayscale PNG file."""
    modules = len(matrix)
    img_size = (modules + border * 2) * scale
    white_row = b"\x00" + (b"\xff" * img_size)
    raw_rows: list[bytes] = [white_row] * (border * scale)

    for row in matrix:
        pixels = bytearray(b"\xff" * (border * scale))
        for is_dark in row:
            pixels.extend((b"\x00" if is_dark else b"\xff") * scale)
        pixels.extend(b"\xff" * (border * scale))
        scanline = b"\x00" + bytes(pixels)
        raw_rows.extend([scanline] * scale)

    raw_rows.extend([white_row] * (border * scale))
    ihdr = struct.pack("!IIBBBBB", img_size, img_size, 8, 0, 0, 0, 0)
    idat = zlib.compress(b"".join(raw_rows), level=9)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", idat)
        + _png_chunk(b"IEND", b"")
    )
    output_path.write_bytes(png_bytes)


def write_qr_svg(matrix: list[list[bool]], output_path: Path, scale: int = 10, border: int = 4) -> None:
    """Write QR matrix to a crisp SVG file."""
    modules = len(matrix)
    total = modules + border * 2
    rects = []
    for r, row in enumerate(matrix):
        for c, is_dark in enumerate(row):
            if is_dark:
                rects.append(f'<rect x="{c + border}" y="{r + border}" width="1" height="1"/>')
    size_px = total * scale
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total} {total}" '
        f'width="{size_px}" height="{size_px}" shape-rendering="crispEdges">\n'
        f'<rect width="100%" height="100%" fill="#ffffff"/>\n'
        f'<g fill="#000000">{"".join(rects)}</g>\n'
        f"</svg>\n"
    )
    output_path.write_text(svg, encoding="utf-8")


def render_terminal_qr(matrix: list[list[bool]], border: int = 2) -> str:
    """Render a compact terminal preview using Unicode half-blocks with ASCII fallback."""
    modules = len(matrix)
    padded_size = modules + border * 2
    padded = [[False] * padded_size for _ in range(padded_size)]
    for r in range(modules):
        for c in range(modules):
            padded[r + border][c + border] = matrix[r][c]

    encoding = sys.stdout.encoding or "utf-8"
    try:
        "█▀▄".encode(encoding)
        use_unicode = True
    except (LookupError, UnicodeEncodeError):
        use_unicode = False

    lines: list[str] = []
    if use_unicode:
        for r in range(0, padded_size, 2):
            top = padded[r]
            bot = padded[r + 1] if r + 1 < padded_size else [False] * padded_size
            chars = []
            for t, b in zip(top, bot):
                if t and b:
                    chars.append("█")
                elif t:
                    chars.append("▀")
                elif b:
                    chars.append("▄")
                else:
                    chars.append(" ")
            lines.append("".join(chars))
    else:
        for row in padded:
            lines.append("".join("##" if cell else "  " for cell in row))
    return "\n".join(lines)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse CLI arguments."""
    parser = argparse.ArgumentParser(description="Generate a QR code for a website URL.")
    parser.add_argument("url", nargs="?", help="Website link to encode (e.g. https://example.com)")
    parser.add_argument("-o", "--output", default="qr.png", help="Output file path (.png or .svg, default: qr.png)")
    parser.add_argument("-e", "--ec", choices=("L", "M", "Q", "H"), default="M", help="Error correction level (default: M)")
    parser.add_argument("--scale", type=int, default=10, help="Pixels per QR module (default: 10)")
    parser.add_argument("--no-preview", action="store_true", help="Do not print QR preview in terminal")
    parser.add_argument("--open", action="store_true", help="Open generated QR image after saving")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint."""
    args = parse_args(argv)
    if args.scale < 1:
        print("Error: --scale must be at least 1.", file=sys.stderr)
        return 1

    raw_url = args.url
    if not raw_url:
        if sys.stdin.isatty():
            raw_url = input("Enter website URL: ")
        else:
            print("Usage: py qr.py <url>", file=sys.stderr)
            return 1

    try:
        url = normalize_url(raw_url)
        matrix = generate_qr_matrix(url, ec_level=args.ec)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if out_path.suffix.lower() == ".svg":
        write_qr_svg(matrix, out_path, scale=args.scale)
    else:
        write_qr_png(matrix, out_path, scale=args.scale)

    if not args.no_preview:
        print(render_terminal_qr(matrix))
    print(f"URL: {url}")
    print(f"QR code saved to: {out_path.resolve()}")

    if args.open and hasattr(os, "startfile"):
        os.startfile(str(out_path.resolve()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
