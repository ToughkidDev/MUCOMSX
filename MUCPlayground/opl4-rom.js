// The OPL4's (YMF278B) sample ROM, yrw801.rom: Yamaha's 2 MB of wave data that its ROM
// tones play from. It is not part of this site; you open your own copy once (Open… or a drop,
// any file whose name has "yrw801" in it), and it is kept in this browser (IndexedDB) for the
// engines: the VGM engine gives it to MDPlayer's YMF278B emulator (without it an OPL4 VGM plays
// its FM part and RAM waves only), and the MUC engine keeps it for OPL4 songs.
// Used by the page and by the engine workers alike.

import { crc32 } from './zip.js';

const DB = 'mucplayground-opl4', STORE = 'rom', KEY = 'yrw801';
export const OPL4_ROM_MAX = 0x400000;   // the YMF278B's ROM area: 4 MB at most (the YRW801 is 2 MB)

// What is wrong with a ROM (null: nothing seen): 'size' (the YRW801 is 2 MB; a dump may go on after
// it, up to 4 MB) or 'data'. It opens with the 12-byte headers of its waves: bits and start, loop,
// end. Of its first 330 (the last few of the 384 are unused) nearly all must be a wave inside the
// file, with its loop inside the wave, and not be one value throughout as a part that is missing
// is. Silence in a song says nothing about the ROM, so what it sounds like is not looked at.
const ROM_SIZE = 0x200000, HEADERS = 384 * 12, WAVES = 330, WAVES_BAD = 4;
export function opl4RomFault(data) {
  const b = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength);
  if (b.length < ROM_SIZE || b.length > OPL4_ROM_MAX) return 'size';
  let bad = 0;
  for (let i = 0; i < WAVES; i++) {
    const h = i * 12, bits = b[h] >> 6, start = (b[h] & 63) << 16 | b[h + 1] << 8 | b[h + 2];
    const loop = b[h + 3] << 8 | b[h + 4], length = 0x10000 - (b[h + 5] << 8 | b[h + 6]);
    const end = start + [length, Math.ceil(length * 1.5), length * 2, 0][bits];
    let good = bits < 3 && start >= HEADERS && end <= b.length && loop <= length;
    if (good) {
      let at = start + 1;
      while (at < end && b[at] === b[start]) at++;
      good = at < end;
    }
    if (!good && ++bad > WAVES_BAD) return 'data';
  }
  return null;
}
// The free wave set of this build (opl4/opl4-gm-free.rom; change this with the file).
const FREE_CRC = 0x0c58e26d;
export const isFreeOpl4Rom = (data) => data.byteLength === ROM_SIZE && (crc32(new Uint8Array(data)) >>> 0) === FREE_CRC;

// A file meant as the OPL4 ROM, by its name.
export const isOpl4RomName = (name) => /yrw801/i.test(name.split(/[\\/]/).pop());

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function run(mode, op) {
  const db = await open();
  try {
    const store = db.transaction(STORE, mode).objectStore(STORE);
    return await new Promise((resolve, reject) => {
      const req = op(store);
      store.transaction.oncomplete = () => resolve(req.result);
      store.transaction.onerror = store.transaction.onabort = () => reject(store.transaction.error);
    });
  } finally { db.close(); }
}

// { name, data: ArrayBuffer, size } or null. Storage can be unavailable (private windows,
// blocked site data): then there is no ROM, and saving one keeps it for this page only.
export const loadOpl4Rom = () => run('readonly', (s) => s.get(KEY)).then((v) => v || null).catch(() => null);
export const saveOpl4Rom = (name, data) => run('readwrite', (s) => s.put({ name, data, size: data.byteLength }, KEY)).then(() => true).catch(() => false);
export const removeOpl4Rom = () => run('readwrite', (s) => s.delete(KEY)).then(() => true).catch(() => false);
