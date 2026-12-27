#!/bin/sh
# Builds MUBOPL4.COM (Pasmo 0.5.3, Python 3). The parts go to build/.
set -e
cd "$(dirname "$0")"
mkdir -p build
cat > build/inc.py <<'PY'
"""inc.py IN.sym OUT.inc name ...: the named symbols of a Pasmo symbol file, as EQUs"""
import sys
sym = {l.split()[0]: l for l in open(sys.argv[1]) if l.strip()}
open(sys.argv[2], 'w').write(''.join(sym[n] for n in sys.argv[3:]))
if len(sys.argv) == 4: print('0x' + sym[sys.argv[3]].split()[2].rstrip('Hh')[-4:])
PY
cd build
pasmo --equ OPNABUSY=1 --equ DOSPLAY=1 --bin ../../player.asm player.bin player.sym
python3 inc.py player.sym player.inc irq tick start seg dcount div ended loops lmax segtab sccslot psccp psccd
NEXT=$(python3 inc.py player.sym next.inc next)
pasmo -I . --bin ../resident.asm resident.bin resident.sym
python3 inc.py resident.sym resident.inc hook oldhook
# The YM2608's helpers lie inside the program: once to know where, once for there.
HELP=0x3000
for i in 1 2; do
  pasmo --equ HELPORG=$HELP --equ HELPNEXT=$NEXT --bin ../../opnaload.asm help.bin help.sym
  python3 inc.py help.sym help.inc opnaid adbeg adput adend drop
  pasmo -I . --bin ../mubopl4.asm ../MUBOPL4.COM mubopl4.sym
  HELP=$(python3 inc.py mubopl4.sym helpimg.inc helpimg)
done
python3 - <<'PY'
s = {l.split()[0]: int(l.split()[2].rstrip('Hh'), 16) for l in open('mubopl4.sym') if l.strip()}
h = {l.split()[0]: int(l.split()[2].rstrip('Hh'), 16) for l in open('help.sym') if l.strip()}
p = {l.split()[0]: int(l.split()[2].rstrip('Hh'), 16) for l in open('player.sym') if l.strip()}
assert h['opnaid'] == s['helpimg'], 'the helpers are not where they were assembled for'
assert s['last'] < 0x4000 and p['segtab'] + 64 <= 0xC380, 'too long'
print('MUBOPL4.COM: %d bytes, up to %04Xh in memory' % (s['ALLSEG'] - 0x100 if 'ALLSEG' in s else s['maptab'] - 0x100, s['last']))
PY
