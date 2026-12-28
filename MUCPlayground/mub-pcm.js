// The ADPCM bank a MUB carries, and the same MUB without it. MucoMSX's MUC2MUB puts the
// #pcm file into the MUB only with /P; without it the MUB has no PCM block and the player
// (MUBPLAY, MUBScope, MDPlayer4Mac) reads the file its #pcm tag names from the MUB's folder
// (MUCOMPCM.BIN for a #pcm without a name). The PCM block is the file's own bytes.
//   MUB8 / MUC8  header: data 0x04/0x08, tags 0x0C/0x10, PCM 0x14/0x18 (offset, size)
//   muPb         mucomDotNET's paged layout (MUBHeader.cs): PCM set sizes after the
//                instrument sizes, PCM data after the instruments, tags at 0x12/0x16
//   msPb         MUCOMSX's MSX scores use the muPb layout too
//
// mubPcm(bytes) -> null when the MUB has no PCM, else
//   { kind, pcm: Uint8Array, withoutPcm(): Uint8Array }
// mubPcmName(bytes) -> the bank such a MUB without its PCM plays from (its #pcm tag), or null:
//   it has its PCM, names none, or its K part (the YM2608's ADPCM) has no note
// mubWithPcm(bytes, bank) -> the MUB with that file inside, or null when it has no place for one:
//   of a MUB made by withoutPcm(), the MUB it was made from

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const put32 = (b, o, v) => { b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; b[o + 2] = (v >>> 16) & 255; b[o + 3] = (v >>> 24) & 255; };
const magic = (b) => String.fromCharCode(b[0], b[1], b[2], b[3]);


function mub8(bytes) {
  const pcmOffset = u32(bytes, 0x14), pcmSize = u32(bytes, 0x18);
  if (!pcmSize || pcmOffset + pcmSize > bytes.length) return null;
  return {
    kind: 'mub8',
    pcm: bytes.slice(pcmOffset, pcmOffset + pcmSize),
    withoutPcm() {
      const out = new Uint8Array(bytes.length - pcmSize);
      out.set(bytes.subarray(0, pcmOffset));
      out.set(bytes.subarray(pcmOffset + pcmSize), pcmOffset);
      // the PCM fields cleared; anything that came after the block moves up
      put32(out, 0x14, 0); put32(out, 0x18, 0);
      for (const at of [0x04, 0x0c]) if (u32(out, at) >= pcmOffset + pcmSize) put32(out, at, u32(out, at) - pcmSize);
      return out;
    },
  };
}

// Where things are in the paged layout.
function layout(bytes) {
  const chips = bytes[0x09], parts = u16(bytes, 0x0a), pages = u16(bytes, 0x0c), insts = u16(bytes, 0x0e), pcms = u16(bytes, 0x10);
  let p = 0x22, first = 0;                // first: the parts of the first chip
  for (let c = 0; c < chips; c++) {
    p += 2 + 4 * 5;
    if (!c) first = bytes[p];
    p += 1;                               // part count
    p += 1 + 2 * bytes[p];                // instrument numbers
    p += 1 + 2 * bytes[p];                // PCM numbers
  }
  const perPart = p;
  p += parts;                             // pages per part
  const pageSizes = [];
  for (let i = 0; i < pages; i++, p += 8) pageSizes.push(u32(bytes, p));
  let instBytes = 0;
  for (let i = 0; i < insts; i++, p += 4) instBytes += u32(bytes, p);
  const sizeFields = [];
  let pcmBytes = 0;
  for (let i = 0; i < pcms; i++, p += 4) { sizeFields.push(p); pcmBytes += u32(bytes, p); }
  return { first, perPart, pageSizes, sizeFields, pcmBytes, pagesAt: p, pcmStart: p + pageSizes.reduce((a, b) => a + b, 0) + instBytes, tagOffset: u32(bytes, 0x12) };
}

function paged(bytes) {
  const { sizeFields, pcmBytes, pcmStart, tagOffset } = layout(bytes);
  if (!pcmBytes || pcmStart + pcmBytes > bytes.length) return null;
  return {
    kind: magic(bytes) === 'msPb' ? 'mspb' : 'mupb',
    pcm: bytes.slice(pcmStart, pcmStart + pcmBytes),
    withoutPcm() {
      const out = new Uint8Array(bytes.length - pcmBytes);
      out.set(bytes.subarray(0, pcmStart));
      out.set(bytes.subarray(pcmStart + pcmBytes), pcmStart);
      for (const at of sizeFields) put32(out, at, 0);
      if (tagOffset >= pcmStart + pcmBytes) put32(out, 0x12, tagOffset - pcmBytes);
      return out;
    },
  };
}

// Whether part data has a note: it is read command by command, up to the 0 that ends it. A command
// that is not in the table (its size varies) counts as a note.
const SIZES = { 0xf0: 1, 0xf1: 1, 0xf2: 3, 0xf3: 1, 0xf5: 2, 0xf6: 4, 0xf8: 1, 0xf9: 1, 0xfa: 2, 0xfb: 1, 0xfe: 2 };
const SIZES2 = { 0xf0: 1, 0xf3: 1, 0xf4: 1, 0xf5: 1 };        // after FFh
function hasNote(b, at, end) {
  while (at < end) {
    const c = b[at++];
    if (!c) return false;
    if (c >= 0xf0) {
      const n = c === 0xff ? SIZES2[b[at++]] : SIZES[c];
      if (n === undefined) return true;
      at += n;
    } else if (c < 0x80) return true;     // (80h and up: a rest)
  }
  return false;
}
// The K part of the first YM2608, its 11th part.
const K_PART = 10, DATA_TOP = 5;
function playsPcm(bytes, paged) {
  if (paged) {
    const { first, perPart, pageSizes, pagesAt } = layout(bytes);
    if (first <= K_PART) return false;
    let page = 0, at = pagesAt;
    for (let part = 0; part <= K_PART; part++) {
      for (let k = 0; k < bytes[perPart + part]; k++, page++) {
        if (part === K_PART && hasNote(bytes, at, at + pageSizes[page])) return true;
        at += pageSizes[page];
      }
    }
    return false;
  }
  const data = bytes.subarray(u32(bytes, 0x04), u32(bytes, 0x04) + u32(bytes, 0x08));
  let at = DATA_TOP, past = -1;            // (the parts' places are 16 bits, and go on past 64 KB)
  for (let part = 0; part <= K_PART; part++) {
    const from = u16(data, DATA_TOP + 1 + part * 4);
    if (from < past) at += 0x10000;
    past = from;
  }
  at += past;
  return at >= data.length || at <= DATA_TOP || hasNote(data, at, data.length);
}

const isPaged = (b) => /^(mu|ms)Pb$/.test(magic(b)), isMub8 = (b) => /^MU[BC]8$/.test(magic(b));

export function mubPcmName(bytes) {
  if (!bytes || bytes.length < 0x22 || !(isPaged(bytes) || isMub8(bytes))) return null;
  try {
    if (mubPcm(bytes)) return null;
    const [at, size] = isPaged(bytes) ? [0x12, 0x16] : [0x0c, 0x10], from = u32(bytes, at);
    let tags = from ? bytes.subarray(from, from + u32(bytes, size)) : bytes.subarray(0, 0);
    if (tags.includes(0)) tags = tags.subarray(0, tags.indexOf(0));        // (MUCOMSX's own block follows)
    let name = null;
    for (const row of new TextDecoder('shift_jis').decode(tags).split(/[\r\n]+/)) {
      const m = /^#(pcm|pcm_1st|pcmopna_p)(?:[ \t]+(.*))?$/i.exec(row.trimEnd());
      if (m) name = (m[2] || '').trim() || (/^pcm$/i.test(m[1]) ? name || 'MUCOMPCM.BIN' : name);
    }
    if (!name || !playsPcm(bytes, isPaged(bytes))) return null;
    return name.replace(/^"|"$/g, '').split(/[\\/]/).pop() || null;
  } catch { return null; }
}

export function mubWithPcm(bytes, bank) {
  if (!bytes || !bank?.length || mubPcm(bytes)) return null;
  if (isMub8(bytes)) {
    const out = new Uint8Array(bytes.length + bank.length);
    out.set(bytes); out.set(bank, bytes.length);
    put32(out, 0x14, bytes.length); put32(out, 0x18, bank.length);
    return out;
  }
  if (!isPaged(bytes)) return null;
  const { sizeFields, pcmStart, tagOffset } = layout(bytes);
  if (!sizeFields.length || pcmStart > bytes.length) return null;
  const out = new Uint8Array(bytes.length + bank.length);
  out.set(bytes.subarray(0, pcmStart)); out.set(bank, pcmStart); out.set(bytes.subarray(pcmStart), pcmStart + bank.length);
  put32(out, sizeFields[0], bank.length);
  if (tagOffset >= pcmStart) put32(out, 0x12, tagOffset + bank.length);
  return out;
}

export function mubPcm(bytes) {
  if (!bytes || bytes.length < 0x22) return null;
  const m = magic(bytes);
  try {
    if (m === 'MUB8' || m === 'MUC8') return mub8(bytes);
    if (m === 'muPb' || m === 'msPb') return paged(bytes);
  } catch { /* not a layout this reads */ }
  return null;
}
