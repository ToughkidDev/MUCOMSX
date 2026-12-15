#!/usr/bin/env python3
"""msPa 0100 albums (docs/OPL4_STREAM_MUB.TXT section 7), read from the document alone.

  album.py check <album.mua> [folder]   the songs come back (CRC-32; the same bytes as the
                                        folder's .mub files, when it is given)
  album.py transfer <album.mua> [KB]    plays the songs in order, loading the OPL4's RAM the way
                                        section 7.3 describes (waves already there are kept);
                                        checks what each song finds in the RAM and counts the
                                        bytes sent (KB: the RAM, 640 by default)
"""
import struct, sys, os, zlib

HEADERS = 128 * 12


class Album:
    def __init__(self, data):
        if data[:8] != b'msPa0100':
            raise ValueError('not an msPa 0100 album')
        self.d = data
        self.count, self.nwaves, songs, waves = struct.unpack_from('<HHII', data, 8)
        self.waves = [struct.unpack_from('<II', data, waves + 8 * w) for w in range(self.nwaves)]
        self.songs = []
        for s in range(self.count):
            at, size, full, crc, block, k, _, ids, name = struct.unpack_from('<IIIIIHHII', data, songs + 32 * s)
            self.songs.append(dict(at=at, size=size, full=full, crc=crc, block=block,
                                   ids=list(struct.unpack_from('<%dH' % k, data, ids)) if k else [],
                                   name=data[name + 1:name + 1 + data[name]].decode('utf-8')))

    def body(self, w):
        at, size = self.waves[w]
        return self.d[at:at + size]

    def record(self, s):
        e = self.songs[s]
        return self.d[e['at']:e['at'] + e['size']]

    def song(self, s):
        e = self.songs[s]
        r = self.record(s)
        if not e['ids']:
            f = r
        else:
            keep = e['block'] + HEADERS
            f = r[:keep] + b''.join(self.body(w) for w in e['ids']) + r[keep:]
        if len(f) != e['full'] or zlib.crc32(f) != e['crc']:
            raise ValueError('song %d does not come back as it was' % (s + 1))
        return f

    def headers(self, s):
        """The song's 128 wave headers, and for each used one the piece (index in ids) it starts."""
        e = self.songs[s]
        h = self.record(s)[e['block']:e['block'] + HEADERS]
        starts, used = [], []
        for w in range(128):
            x = h[w * 12:w * 12 + 12]
            if any(x):
                a = ((x[0] & 0x3F) << 16 | x[1] << 8 | x[2]) - 0x200000
                used.append((w, a))
                starts.append(a)
        order = sorted(set(starts))
        return h, [(w, order.index(a)) for w, a in used]


def check(path, folder=None):
    a = Album(open(path, 'rb').read())
    for s in range(a.count):
        f = a.song(s)
        if folder is not None:
            g = open(os.path.join(folder, a.songs[s]['name']), 'rb').read()
            assert f == g, a.songs[s]['name']
    print('%d songs, %d waves: all come back%s' % (a.count, a.nwaves, ' (the same bytes as the folder)' if folder else ''))


def transfer(path, kb=640):
    """Section 7.3: what a player sends to the OPL4 for each song, keeping the waves in the RAM."""
    a = Album(open(path, 'rb').read())
    ram_end = kb * 1024                 # offsets from 200000h; the headers take 0-5FFh
    ram = bytearray(ram_end)
    where = {}                          # wave id -> offset in the RAM
    last_used = {}                      # wave id -> the song that last used it
    sent = full = 0
    for s in range(a.count):
        e = a.songs[s]
        if not e['ids']:
            continue
        need = set(e['ids'])
        size = lambda w: a.waves[w][1]
        full += HEADERS + sum(size(w) for w in e['ids'])
        if HEADERS + sum(size(w) for w in need) > ram_end:
            print('%s: needs more than %d KB, left out' % (e['name'], kb))
            continue
        # Waves the song does not use go, the oldest first, until each new wave has a place.
        def place(w):
            taken = sorted((where[x], where[x] + size(x)) for x in where)
            at = HEADERS
            for lo, hi in taken:
                if lo - at >= size(w):
                    return at
                at = max(at, hi)
            return at if ram_end - at >= size(w) else None
        new = [w for w in sorted(need, key=e['ids'].index) if w not in where]
        for w in new:
            at = place(w)
            while at is None:
                old = [x for x in where if x not in need]
                if not old:
                    break
                del where[min(old, key=lambda x: last_used[x])]
                at = place(w)
            if at is None:              # the free space is in pieces: start over with this song's waves
                where, o = {}, HEADERS
                for x in sorted(need, key=e['ids'].index):
                    where[x] = o
                    ram[o:o + size(x)] = a.body(x)
                    o += size(x)
                sent += sum(size(x) for x in need)
                break
            where[w] = at
            ram[at:at + size(w)] = a.body(w)
            sent += size(w)
        for w in need:
            last_used[w] = s
        # The headers, each pointing where its wave is now (bits 7-6 of byte 0, the sample bits, kept).
        h, used = a.headers(s)
        h = bytearray(h)
        for slot, piece in used:
            at = 0x200000 + where[e['ids'][piece]]
            h[slot * 12] = (h[slot * 12] & 0xC0) | (at >> 16 & 0x3F)
            h[slot * 12 + 1] = at >> 8 & 0xFF
            h[slot * 12 + 2] = at & 0xFF
        ram[0:HEADERS] = h
        sent += HEADERS
        # What the song finds: each header as in its own file but for the address, and its
        # samples at that address, the same as the song's own sample block.
        f = a.song(s)
        block = f[e['block']:e['block'] + struct.unpack_from('<I', f, 0x24)[0]]
        for slot, piece in used:
            x, y = h[slot * 12:slot * 12 + 12], block[slot * 12:slot * 12 + 12]
            assert x[3:] == y[3:] and (x[0] & 0xC0) == (y[0] & 0xC0), (e['name'], slot)
            at = ((x[0] & 0x3F) << 16 | x[1] << 8 | x[2]) - 0x200000
            own = ((y[0] & 0x3F) << 16 | y[1] << 8 | y[2]) - 0x200000
            n = size(e['ids'][piece])
            assert ram[at:at + n] == block[own:own + n], (e['name'], slot)
    print('%s: %d songs, %d KB RAM: sent %d bytes, each song whole %d bytes (%.1f%% less)'
          % (os.path.basename(path), a.count, kb, sent, full, 100 * (full - sent) / full if full else 0))
    return sent, full


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == 'check':
        check(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
    elif len(sys.argv) >= 3 and sys.argv[1] == 'transfer':
        transfer(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 640)
    else:
        print(__doc__)
