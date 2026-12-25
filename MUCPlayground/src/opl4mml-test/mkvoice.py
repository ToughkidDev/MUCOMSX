# A test voice file for the OP3 rows that pick YM2608 voices by number (#voice): made here from
# formulas (no outside material), in MUCOM88's voice.dat format: 256 voices of 32 bytes; from
# byte 1 the registers 30h, 40h, 50h, 60h, 70h, 80h of the four operators (in the chip's order:
# 1, 3, 2, 4) and B0h; a name of 6 bytes.
import sys
CARRIERS = [(3,), (3,), (3,), (3,), (2, 3), (1, 2, 3), (1, 2, 3), (0, 1, 2, 3)]   # by algorithm, as slots
data = bytearray()
for n in range(256):
    alg, fb = n % 8, (n * 3) % 8
    v = bytearray(32)
    for slot in range(4):
        v[1 + slot] = ((n + slot) % 4) << 4 | (1 + (n + 2 * slot) % 3)          # DT, ML
        v[5 + slot] = 0 if slot in CARRIERS[alg] else 20 + (n * 7 + slot * 5) % 16    # TL
        v[9 + slot] = (slot % 3) << 6 | (31 - slot * 2)                         # KS, AR
        v[13 + slot] = 8 + slot                                                 # DR
        v[17 + slot] = slot                                                     # SR
        v[21 + slot] = 2 << 4 | 7                                               # SL, RR
    v[25] = fb << 3 | alg
    v[26:32] = b'V%03d  ' % n
    data += v
open(sys.argv[1] + '/opna.dat', 'wb').write(data)
