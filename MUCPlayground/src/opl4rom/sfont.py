"""Minimal SoundFont 2 / SF3 reader: presets, instruments, zones, samples."""
import struct, io
import numpy as np

GEN = dict(startAddrsOffset=0, endAddrsOffset=1, startloopAddrsOffset=2, endloopAddrsOffset=3,
           startAddrsCoarseOffset=4, endAddrsCoarseOffset=12, pan=17, attackVolEnv=34, holdVolEnv=35,
           decayVolEnv=36, sustainVolEnv=37, releaseVolEnv=38, instrument=41, keyRange=43, velRange=44,
           startloopAddrsCoarseOffset=45, initialAttenuation=48, endloopAddrsCoarseOffset=50, coarseTune=51,
           fineTune=52, sampleID=53, sampleModes=54, scaleTuning=56, exclusiveClass=57, overridingRootKey=58)

def _chunks(data, pos, end):
    while pos + 8 <= end:
        cid = data[pos:pos + 4].decode('latin1'); size = struct.unpack_from('<I', data, pos + 4)[0]
        yield cid, pos + 8, size
        nxt = pos + 8 + size
        # RIFF pads odd chunks; some SF3 writers do not, so pad only when the next id lines up
        if size & 1 and not data[nxt:nxt + 4].isalpha(): nxt += 1
        pos = nxt

class SoundFont:
    def __init__(self, path):
        d = open(path, 'rb').read(); self.data = d
        assert d[:4] == b'RIFF' and d[8:12] == b'sfbk'
        self.smpl = None; pd = {}
        for cid, p, n in _chunks(d, 12, len(d)):
            if cid != 'LIST': continue
            kind = d[p:p + 4]
            for sid, sp, sn in _chunks(d, p + 4, p + n):
                if kind == b'sdta' and sid == 'smpl': self.smpl = (sp, sn)
                if kind == b'pdta': pd[sid] = d[sp:sp + sn]
        rec = lambda name, fmt: [struct.unpack_from(fmt, pd[name], i) for i in range(0, len(pd[name]), struct.calcsize(fmt))]
        self.phdr = [(r[0].split(b'\0')[0].decode('latin1'), r[1], r[2], r[3]) for r in rec('phdr', '<20sHHHIII')]
        self.pbag = rec('pbag', '<HH'); self.pgen = rec('pgen', '<Hh')
        self.inst = [(r[0].split(b'\0')[0].decode('latin1'), r[1]) for r in rec('inst', '<20sH')]
        self.ibag = rec('ibag', '<HH'); self.igen = rec('igen', '<Hh')
        self.shdr = [dict(name=r[0].split(b'\0')[0].decode('latin1'), start=r[1], end=r[2], loopStart=r[3], loopEnd=r[4],
                          rate=r[5], pitch=r[6], corr=r[7], link=r[8], type=r[9]) for r in rec('shdr', '<20sIIIIIBbHH')]
        self._cache = {}

    @staticmethod
    def _zones(bags, gens, first, last):
        zones = []
        for b in range(first, last):
            g0, g1 = bags[b][0], bags[b + 1][0]
            z = {}
            for i in range(g0, g1):
                op, amt = gens[i]
                if op in (GEN['keyRange'], GEN['velRange']):
                    lo, hi = amt & 0xFF, (amt >> 8) & 0xFF; z[op] = (lo, hi)
                else: z[op] = amt
            zones.append(z)
        return zones

    def preset_zones(self, bank, prog):
        for i, (name, p, b, bag, *_ ) in enumerate(self.phdr[:-1]):
            if p == prog and b == bank:
                return name, self._zones(self.pbag, self.pgen, bag, self.phdr[i + 1][3])
        return None, None

    def inst_zones(self, idx):
        name, bag = self.inst[idx]
        return name, self._zones(self.ibag, self.igen, bag, self.inst[idx + 1][1])

    def regions(self, bank, prog, key, vel=100):
        """Flattened (instrument zone + preset zone) parameter dicts that sound for key/vel."""
        pname, pz = self.preset_zones(bank, prog)
        if pz is None: return pname, []
        pglobal = pz[0] if pz and GEN['instrument'] not in pz[0] else {}
        out = []
        for z in pz:
            if GEN['instrument'] not in z: continue
            kr = z.get(GEN['keyRange'], (0, 127)); vr = z.get(GEN['velRange'], (0, 127))
            if not (kr[0] <= key <= kr[1] and vr[0] <= vel <= vr[1]): continue
            iname, iz = self.inst_zones(z[GEN['instrument']])
            iglobal = iz[0] if iz and GEN['sampleID'] not in iz[0] else {}
            for zz in iz:
                if GEN['sampleID'] not in zz: continue
                kr = zz.get(GEN['keyRange'], (0, 127)); vr = zz.get(GEN['velRange'], (0, 127))
                if not (kr[0] <= key <= kr[1] and vr[0] <= vel <= vr[1]): continue
                g = dict(iglobal); g.update(zz)
                pg = dict(pglobal); pg.update(z)
                for op in (GEN['coarseTune'], GEN['fineTune'], GEN['initialAttenuation'], GEN['pan']):
                    if op in pg: g[op] = g.get(op, 0) + pg[op]
                out.append(dict(preset=pname, inst=iname, gens=g, sample=self.shdr[g[GEN['sampleID']]]))
        return pname, out

    def pcm(self, sh):
        """Decoded mono float samples of a sample header (SF2 16-bit or SF3 Ogg Vorbis)."""
        key = (sh['start'], sh['end'])
        if key in self._cache: return self._cache[key]
        base, _ = self.smpl
        if sh['type'] & 0x10:   # SF3: start/end are byte offsets of an Ogg Vorbis stream
            import soundfile as sf
            x, _ = sf.read(io.BytesIO(self.data[base + sh['start']:base + sh['end']]), dtype='float32', always_2d=True)
            x = x[:, 0]
        else:
            x = np.frombuffer(self.data, '<i2', sh['end'] - sh['start'], base + sh['start'] * 2).astype(np.float32) / 32768
        self._cache[key] = x
        return x
