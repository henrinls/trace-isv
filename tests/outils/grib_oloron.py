import struct, math, sys
def sec(num, body): return struct.pack('>IB', 5 + len(body), num) + body
def s1(y, mo, d, h): return sec(1, struct.pack('>HHBBBHBBBBBBB', 255, 0, 2, 0, 1, y, mo, d, h, 0, 0, 0, 1))
def sm32(v): return (abs(v) | 0x80000000) if v < 0 else v
def s3(la1, lo1, ni, nj, dd):
    U = 1e6; la2 = la1 + (nj - 1) * dd; lo2 = lo1 + (ni - 1) * dd
    b = struct.pack('>BIBBH', 0, ni * nj, 0, 0, 0) + struct.pack('>BBIBIBI', 6, 0, 0, 0, 0, 0, 0)
    b += struct.pack('>IIII', ni, nj, 0, 0xffffffff) + struct.pack('>II', sm32(round(la1 * U)), round((lo1 % 360) * U)) + struct.pack('>B', 48)
    b += struct.pack('>II', sm32(round(la2 * U)), round((lo2 % 360) * U)) + struct.pack('>II', round(dd * U), round(dd * U)) + struct.pack('>B', 0x40)
    return sec(3, b)
def s4(cat, num, lt, lv, lscale, fh):
    return sec(4, struct.pack('>HH', 0, 0) + struct.pack('>BBBBBHBB', cat, num, 2, 0, 0, 0, 0, 1) + struct.pack('>I', fh) + struct.pack('>BBI', lt, lscale, lv) + struct.pack('>BBI', 255, 0, 0))
def pack(vals, D):
    sc = [v * 10 ** D for v in vals]; R = min(sc); X = [round(v - R) for v in sc]; mx = max(X); nb = max(1, mx.bit_length()) if mx > 0 else 0
    bits = ''.join(format(x, f'0{nb}b') for x in X) if nb else ''; bits += '0' * (-len(bits) % 8)
    data = int(bits, 2).to_bytes(len(bits) // 8, 'big') if bits else b''
    s5 = sec(5, struct.pack('>IH', len(vals), 0) + struct.pack('>f', R) + struct.pack('>hh', 0, D) + struct.pack('>BB', nb, 0))
    return s5, sec(6, b'\xff'), sec(7, data)
def msg(disc, S1, S3, cat, num, lt, lv, lscale, fh, vals, D):
    s5, s6, s7 = pack(vals, D); body = S1 + S3 + s4(cat, num, lt, lv, lscale, fh) + s5 + s6 + s7
    tot = 16 + len(body) + 4; return b'GRIB' + b'\x00\x00' + bytes([disc, 2]) + struct.pack('>Q', tot) + body + b'7777'
# --- conditions ---
DIR, VMAX, GND = float(sys.argv[1]), float(sys.argv[2]), 250.0
OUT = sys.argv[3]; Y, MO, D0 = 2026, 12, 23
PL = [1000, 950, 925, 900, 850, 800, 750, 700, 650, 600, 550, 500, 450, 400, 350, 300, 250, 200]
Zp = lambda p: 44330 * (1 - (p / 1013.25) ** 0.19)
spd = lambda z: VMAX * (0.15 + 0.85 * min(1.0, max(0.0, z / 9000)))
uv = lambda s: (-s * math.sin(math.radians(DIR)), -s * math.cos(math.radians(DIR)))
la1, lo1, dd, ni, nj = 42.6, -1.5, 0.1, 19, 13; N = ni * nj
S3 = s3(la1, lo1, ni, nj, dd); out = b''
for h in range(6, 18):  # UTC (7 h à 18 h à Paris)
    S1 = s1(Y, MO, D0, h)
    out += msg(0, S1, S3, 3, 6, 1, 0, 0, 0, [GND] * N, 0)
    u10, v10 = uv(spd(10)); out += msg(0, S1, S3, 2, 2, 103, 10, 0, 0, [u10] * N, 2) + msg(0, S1, S3, 2, 3, 103, 10, 0, 0, [v10] * N, 2)
    out += msg(0, S1, S3, 0, 0, 103, 2, 0, 0, [281.15] * N, 2) + msg(0, S1, S3, 1, 1, 103, 2, 0, 0, [70.0] * N, 1)
    for p in PL:
        z = Zp(p); u, v = uv(spd(z)); T = 288.15 - 0.0065 * min(z, 11000)
        out += msg(0, S1, S3, 2, 2, 100, p * 100, 0, 0, [u] * N, 2) + msg(0, S1, S3, 2, 3, 100, p * 100, 0, 0, [v] * N, 2)
        out += msg(0, S1, S3, 0, 0, 100, p * 100, 0, 0, [T] * N, 2) + msg(0, S1, S3, 1, 1, 100, p * 100, 0, 0, [50.0] * N, 1) + msg(0, S1, S3, 3, 5, 100, p * 100, 0, 0, [z] * N, 1)
open(OUT, 'wb').write(out); print(OUT, len(out))
