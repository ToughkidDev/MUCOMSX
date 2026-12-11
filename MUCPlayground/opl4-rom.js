// The OPL4's (YMF278B) sample ROM, yrw801.rom: Yamaha's 2 MB of wave data that its ROM
// tones play from. It is not part of this site; you open your own copy once (Open… or a drop,
// any file whose name has "yrw801" in it), and it is kept in this browser (IndexedDB) for the
// engines: the VGM engine gives it to MDPlayer's YMF278B emulator (without it an OPL4 VGM plays
// its FM part and RAM waves only), and the MUC engine keeps it for OPL4 songs.
// Used by the page and by the engine workers alike.

const DB = 'mucplayground-opl4', STORE = 'rom', KEY = 'yrw801';
export const OPL4_ROM_MAX = 0x400000;   // the YMF278B's ROM area: 4 MB at most (the YRW801 is 2 MB)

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
