// Runs an engine (MDPlayer4Mac's compiler, driver and chip emulators, compiled to
// WebAssembly) off the main thread. Audio goes straight to the AudioWorklet over a
// MessagePort, so a busy editor never starves playback.
//   engine-worker.js             MUC editor engine: compile, MUB playback, exports
//   engine-worker.js?engine=vgm  VGM/VGZ playback (separate, loaded on first use)
//   a second engine-worker.js   only exportFile: a .mub's VGM for the note views (on first use)
//   a third, for a while         renderSong / renderFile: a song as PCM for an MP3 / WAV file (audio-encoder.js),
//                                and export for the songs of a playlist saved together
import { CHIP_LEVELS } from './chip-levels.js?h=e24f347f3b';
import { loadOpl4Rom, opl4RomFault, isFreeOpl4Rom } from './opl4-rom.js?h=79d6d79a2b';

const VGM_ENGINE = new URL(import.meta.url).searchParams.get('engine') === 'vgm';
const ENGINE_DIR = VGM_ENGINE ? './engine-vgm/' : './engine/';

// The OPL4 sample ROM when you have not opened your own yrw801.rom: the free GM-compatible
// wave set (opl4/opl4-gm-free.rom, made from FluidR3Mono; see opl4/README.md). The VGM engine
// fetches it as it starts; the MUC engine when it first plays a #opl4 song or a #opl4 stream
// MUB (wantOpl4Rom). The browser caches it.
let freeOpl4Rom = null;
let romLoaded = false;   // the engine has a ROM (yours or the free set)
let freeFailed = false;  // the last fetch brought something else: past the browser's cache next time
function fetchFreeOpl4Rom() {
  if (freeOpl4Rom) return freeOpl4Rom;
  // (checked to be the file this build was made with: a page of a proxy's, or half of it, is none)
  const asked = freeOpl4Rom = fetch(new URL('./opl4/opl4-gm-free.rom?v=20261215', import.meta.url), freeFailed ? { cache: 'reload' } : {})
    .then((r) => (r.ok ? r.arrayBuffer() : null)).then((rom) => (rom && isFreeOpl4Rom(rom) ? rom : null)).catch(() => null);
  // A fetch that failed is not kept: the next song that needs the ROM asks again.
  asked.then((rom) => { freeFailed = !rom; if (!rom && freeOpl4Rom === asked) freeOpl4Rom = null; });
  return asked;
}
function setOpl4Rom(bytes) {
  E.SetOpl4Rom?.(bytes);
  romLoaded = bytes.length > 0;
}
async function useFreeOpl4Rom() {
  const rom = await fetchFreeOpl4Rom();
  // (a ROM of yours opened while the free one was fetched stays)
  if (rom && !romLoaded && E?.SetOpl4Rom) setOpl4Rom(new Uint8Array(rom.slice(0)));
}
// Before a song starts, the ROM it may read its tones from when the engine has none: for the
// MUC engine a #opl4 song (text) or a stream MUB (data), for the VGM engine any file (the ROM
// is fetched as the engine starts; this asks again after a fetch that failed). False when
// playback was stopped or restarted while it was fetched.
const NO_BYTES = new Uint8Array(0);
async function wantOpl4Rom(text, data) {
  if (!E.SetOpl4Rom || romLoaded) return true;
  if (!VGM_ENGINE && (!E.WantsOpl4Rom || !E.WantsOpl4Rom(text || '', data || NO_BYTES))) return true;
  const mine = session;
  await useFreeOpl4Rom();
  return mine === session;
}
// A started song that plays OPL4 ROM tones while the engine has no ROM: those tones are
// silent. The MUC engine knows it from the stream; a VGM is not looked into, so one with a
// YMF278B counts.
const romMissing = (start) => (VGM_ENGINE ? !romLoaded && /YMF278B|OPL4/i.test(start.chips || '') : !!start.opl4RomMissing);

const SAMPLE_RATE = 44100;
const CHUNK = 2048;                 // frames per render call
const AHEAD = SAMPLE_RATE * 1.2;    // keep about this much rendered ahead of playback

let E = null;          // MucPlayground.Interop exports
let audio = null;      // MessagePort to the AudioWorklet
let session = 0;       // bumps on every play/stop so stale loops exit
let rendered = 0;      // frames sent to the worklet in this session
let played = 0;        // frames the worklet reports as played
let wake = null;       // resolves when the worklet reports progress
// The loop button: after this many loops (0: never) the song fades out and ends. With 2,
// a song with a loop plays through, then its loop once more (1+1).
let maxLoops = 2;
const FADE = SAMPLE_RATE * 3;   // frames the fade-out takes
// File exports need a guard for malformed scores that neither stop nor loop.
// Some normal 1+1 passes exceed ten minutes. Live playback has no time limit.
const EXPORT_MAX_SECONDS = 60 * 60;

const mixerSpec = levels => Object.entries(levels).map(([k, v]) => `${k}=${v}`).join(';');
const DEFAULT_MIX = mixerSpec(CHIP_LEVELS);
const OPNA_HEADROOM = mixerSpec({
  ...CHIP_LEVELS, 'YM2608 FM': -12, 'YM2608 SSG': -24, 'YM2608 RHYTHM': -12, 'YM2608 ADPCM': -12,
});
let headroom = false;

// OPL4 conversion reads the OPNA mixer when building the stream itself.
// Apply the optional trim only to MUC/MUB audio, never to a saved score.
function originalMix(action) {
  if (!headroom) return action();
  E.SetChipLevels(DEFAULT_MIX);
  try { return action(); } finally { E.SetChipLevels(OPNA_HEADROOM); }
}
function startSong(start, score) {
  const opl4 = headroom && (typeof score === 'string'
    ? /^\s*#opl4(?![\p{L}\p{Nd}])/imu.test(score.split('\x1a')[0])
    // (a #mucomsx stream, msPs 0200, plays the song's own chips: mixed as any MUB)
    : String.fromCharCode(...score.subarray(0, 4)) === 'msPs' && String.fromCharCode(...score.subarray(4, 8)) !== '0200');
  return JSON.parse(opl4 ? originalMix(start) : start());
}

async function boot(language, mucomHeadroom) {
  const { dotnet } = await import(ENGINE_DIR + 'dotnet.js');
  const { getAssemblyExports, getConfig } = await dotnet.create();
  E = (await getAssemblyExports(getConfig().mainAssemblyName)).MucPlayground.Interop;
  E.Init(language);
  // chip-levels.js: applied by the engine to every song it opens
  headroom = !VGM_ENGINE && mucomHeadroom === true;
  E.SetChipLevels?.(headroom ? OPNA_HEADROOM : DEFAULT_MIX);
  // the OPL4's sample ROM: yours when you have opened one (opl4-rom.js), else the free set
  if (E.SetOpl4Rom) {
    const rom = await loadOpl4Rom();
    // (a damaged one that an earlier build kept is not used; the page removes it)
    if (rom && !opl4RomFault(rom.data)) setOpl4Rom(new Uint8Array(rom.data));
    else if (VGM_ENGINE) await useFreeOpl4Rom();
  }
  postMessage({ type: 'ready' });
}

function stopPlayback() {
  session++;
  if (E) E.Stop();
  if (audio) audio.postMessage({ type: 'reset', session });
  if (wake) { wake(); wake = null; }
}

// A one-shot can leave a clock track or silent rests repeating. Their hidden
// count appears all at once when the last musical part ends. Check the score
// before hiding it. Real short loops can also repeat within a single block.
function silentTail(start, score, previous, next, trace) {
  if (VGM_ENGINE || start.opl4 || previous > 0 || next < 2) return false;
  // A packed musical part can still be looping beside the OPNA clock.
  // Each packed tick has a five-field trace entry with channel -1.
  if (trace?.[1] === -1 && next <= trace.length / 5) return false;
  if (typeof score === 'string') {
    const parts = new Map();
    for (const row of score.split(/\r\n?|\n/)) {
      const line = row.split(';', 1)[0];
      if (/^[A-K][ \t]/.test(line)) parts.set(line[0], (parts.get(line[0]) || '') + line.slice(1).replace(/\s/g, ''));
      else if (line.includes('L') && (!line.startsWith('#') || line.startsWith('#*'))) return false;
    }
    let found = false;
    for (const part of parts.values()) {
      const at = part.lastIndexOf('L');
      if (at < 0) continue;
      const tail = part.slice(at + 1);
      if (!tail.includes('r') || !/^(?:t\d+|r%?\d*\.*)+(?:v0)?$/.test(tail)) return false;
      found = true;
    }
    return found;
  }

  // For direct MUB playback check the loop destinations in the file itself.
  // Unknown layouts and commands leave the displayed count alone.
  if (!score || score.length < 0x50) return false;
  const header = String.fromCharCode(...score.subarray(0, 8));
  const view = new DataView(score.buffer, score.byteOffset, score.byteLength);
  const word = at => view.getUint16(at, true);
  const size = at => view.getUint32(at, true);
  const rest = at => score[at] > 0x80 && score[at] < 0xf0;
  let found = false;
  if (header.startsWith('MUB8')) {
    const data = size(4);
    if (data + 50 > score.length) return false;
    for (let i = 0; i < 11; i++) {
      const loop = word(data + 8 + i * 4);
      if (!loop) continue;
      let pos = data + 5 + loop;
      if (!rest(pos++)) return false;
      if (score[pos] === 0xf1) pos += 2; // final volume
      if (score[pos] !== 0) return false;
      found = true;
    }
    return found;
  }
  // MucoMSX's 11 OPNA parts and an optional packed MSX page before F.
  if (!/^m[us]Pb01/.test(header) || score[9] !== 5 || word(10) !== 55 || word(14) !== 1 || word(16) !== 1) return false;
  const pages = word(12);
  if (pages !== 11 && pages !== 12) return false;
  const directory = 218; // header, five chip descriptors and 55 part counts
  let pos = directory + pages * 8 + 8;
  if (pos > score.length) return false;
  for (let i = 0; i < pages; i++) {
    const entry = directory + 8 * i, end = pos + size(entry);
    if (end > score.length) return false;
    const loop = size(entry + 4);
    if (loop !== 0xffffffff) {
      if (i !== pages - 6 || loop !== 0 || score[end - 1] !== 0) return false;
      while (pos < end - 1) {
        if (rest(pos)) { pos++; found = true; continue; }
        // Extended Timer B write FF F7 00 00 26 tt.
        if (pos + 6 >= end || view.getUint32(pos) !== 0xfff70000 || score[pos + 4] !== 0x26) return false;
        pos += 6;
      }
    }
    pos = end;
  }
  return found;
}

// play and renderSong run on beside the messages: what they throw is told like any other error,
// and the engine is left stopped, ready for the next song.
const fault = (error) => String(error && error.message || error);
// Has the runtime itself ended (out of memory, say)? Everything asked of it fails from then on, however good the song:
// the page starts another worker (dead: true in the message).
function dead() {
  if (VGM_ENGINE || !E?.Check) return false;
  try { return !E.Check('A c4'); } catch { return true; }
}
function begin(job, id, onFault) {
  job.catch((error) => {
    if (id !== null && id !== session) return;
    try { E.Stop(); } catch { /* it is being given up */ }
    if (audio) audio.postMessage({ type: 'end' });
    onFault(fault(error));
  });
}
const playing = (id, start, score) => begin(play(id, start, score), id, (message) => postMessage({ type: 'error', message, dead: dead() }));
const rendering = (id, start, score, most) => begin(renderSong(id, start, score, most), null, (error) => postMessage({ type: 'renderDone', id, error, dead: dead() }));

// `start` begins the song in the engine and returns its JSON status.
async function play(id, start, score) {
  start = startSong(start, score);
  if (!start.ok) { postMessage({ type: 'error', message: start.error }); return; }
  start.opl4RomMissing = romMissing(start);
  postMessage({ type: 'started', info: start, session: id });
  // The channels the oscilloscope view can show (none for a VGM file).
  postMessage({ type: 'scopeChannels', session: id, channels: E.ScopeChannels ? JSON.parse(E.ScopeChannels()) : null });
  rendered = 0;
  played = 0;
  audio.postMessage({ type: 'reset', session: id });
  let loop = -1;
  let fadeFrom = -1;   // the rendered frame the fade-out starts at
  while (id === session) {
    if (rendered - played >= AHEAD) {
      await new Promise((resolve) => { wake = resolve; setTimeout(resolve, 50); });
      continue;
    }
    const bytes = E.Render(fadeFrom < 0 ? CHUNK : Math.min(CHUNK, fadeFrom + FADE - rendered));
    if (id !== session) return;
    if (bytes.length === 0) {
      audio.postMessage({ type: 'end' });
      const status = JSON.parse(E.Status());
      if (status.error) postMessage({ type: 'error', message: status.error });
      return;
    }
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length >> 1);
    const frames = pcm.length >> 1;
    const data = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) data[i] = pcm[i] / 32768;
    let faded = false;
    if (fadeFrom >= 0) {
      for (let f = 0; f < frames; f++) {
        const g = Math.max(0, 1 - (rendered + f - fadeFrom) / FADE);
        data[f * 2] *= g; data[f * 2 + 1] *= g;
      }
      faded = rendered + frames - fadeFrom >= FADE;
    }
    audio.postMessage({ type: 'pcm', data }, [data.buffer]);
    rendered += frames;
    if (faded) { audio.postMessage({ type: 'end' }); return; }
    // Where each part is in the source, for highlighting as the audio is heard.
    const trace = E.TakeTrace();
    if (trace.length) {
      const events = Int32Array.from(trace);
      postMessage({ type: 'trace', session: id, events }, [events.buffer]);
    }
    // Each channel's own output, for the oscilloscope view (only while it is open).
    if (E.TakeScope) {
      const scope = E.TakeScope();
      if (scope.length) {
        const copy = scope.slice();
        postMessage({ type: 'scope', session: id, data: copy.buffer }, [copy.buffer]);
      }
    }
    // Chip register writes and live output levels, for the channel view.
    for (const [type, take] of [['chips', E.TakeChipLog], ['levels', E.TakeLevels]]) {
      if (!take) continue;
      const log = take();
      if (log.length) {
        const events = Int32Array.from(log);
        postMessage({ type, session: id, events }, [events.buffer]);
      }
    }
    const status = JSON.parse(E.Status());
    // A short loop may repeat inside the fade. It is still the tail of the
    // pass already counted, not a new pass in the displayed total.
    if (fadeFrom < 0 && status.loop !== loop) {
      const tail = silentTail(start, score, loop, status.loop, trace);
      loop = status.loop;
      if (!tail) postMessage({ type: 'loop', session: id, loop, at: rendered });
      // at a loop point: enough loops played, fade out from here
      if (tail || (maxLoops && loop >= maxLoops)) fadeFrom = rendered;
    }
    // Yield so stop/compile messages are handled between chunks.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

// The song in the editor as PCM for a file, as fast as the engine goes: to its end, or for a
// song with a loop through it and its loop once more (1+1) with the 3-second fade-out the
// loop button's Once plays. At most maxSeconds (then faded out at the end too). Pieces go
// out as { type: 'pcm', id, data }, with how far it is; 'stop' (or a new job) ends it.
async function renderSong(id, start, score, maxSeconds = EXPORT_MAX_SECONDS) {
  start = startSong(start, score);
  if (!start.ok) { postMessage({ type: 'renderDone', id, error: start.error }); return; }
  // Not a file with its ROM tones silent: the page says so, and the next try asks for the ROM again.
  if (romMissing(start)) { E.Stop(); postMessage({ type: 'renderDone', id, error: 'opl4RomMissing' }); return; }
  const mine = ++session;
  // Keep the same loop observation boundaries as live playback. Batch the
  // messages without changing the size of the engine's render calls.
  const PIECE = CHUNK * 11;
  const limit = maxSeconds > 0 ? Math.min(maxSeconds, EXPORT_MAX_SECONDS) : EXPORT_MAX_SECONDS;
  const most = Math.max(FADE, Math.round(limit * SAMPLE_RATE));
  let done = 0, loop = 0, fadeFrom = -1, capped = false, last = 0;
  const drain = [E.TakeChipLog, E.TakeLevels, E.TakeScope].filter(Boolean);
  while (mine === session) {
    const out = new Int16Array(PIECE * 2);
    let n = 0, ended = false;
    while (n < PIECE) {
      const end = fadeFrom < 0 ? most : fadeFrom + FADE;
      const bytes = E.Render(Math.min(CHUNK, PIECE - n, end - done - n));
      if (bytes.length === 0) { ended = true; break; }
      const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length >> 1);
      out.set(pcm, n * 2);
      const frames = pcm.length >> 1;
      const trace = E.TakeTrace();
      for (const take of drain) take();          // (kept for the views; nobody asks here)
      const status = JSON.parse(E.Status());
      if (fadeFrom < 0 && status.loop !== loop) {
        loop = silentTail(start, score, loop, status.loop, trace) ? 0 : status.loop;
        if (status.loop >= 2) fadeFrom = done + n + frames;
      }
      n += frames;
      if ((fadeFrom < 0 || fadeFrom > most - FADE) && done + n >= most - FADE) {
        fadeFrom = most - FADE;
        capped = true;
      }
      if (fadeFrom >= 0 && done + n >= fadeFrom + FADE) { ended = true; break; }
    }
    if (fadeFrom >= 0) {
      for (let f = 0; f < n; f++) {
        const g = Math.max(0, 1 - (done + f - fadeFrom) / FADE);
        if (g < 1) { out[2 * f] = Math.round(out[2 * f] * g); out[2 * f + 1] = Math.round(out[2 * f + 1] * g); }
      }
    }
    const piece = out.slice(0, n * 2);
    done += n;
    postMessage({ type: 'pcm', id, data: piece.buffer, seconds: done / SAMPLE_RATE, loop }, [piece.buffer]);
    if (ended) break;
    // let a 'stop' in between pieces (every second or so)
    if (done - last >= SAMPLE_RATE) { last = done; await new Promise((resolve) => setTimeout(resolve, 0)); }
  }
  if (mine !== session) return;
  const status = JSON.parse(E.Status());
  postMessage({ type: 'renderDone', id, seconds: done / SAMPLE_RATE, loops: loop, capped, error: status.error || '',
    title: start.title || '', composer: start.composer || '' });
  E.Stop();
}

let booted = null;

onmessage = async (event) => {
  const m = event.data;
  try {
    if (m.type === 'boot') {
      booted = boot(m.language, m.mucomHeadroom);
      await booted;
      return;
    }
    // Messages sent while the runtime is still loading wait for it, in order.
    await booted;
    switch (m.type) {
      case 'language':
        E.Init(m.language);
        break;
      case 'audioPort':
        audio = m.port;
        audio.onmessage = (e) => {
          if (e.data.type === 'played' && e.data.session === session) {
            played = e.data.frames;
            if (wake) { wake(); wake = null; }
          }
        };
        break;
      case 'setFile':
        E.SetFile(m.name, new Uint8Array(m.data));
        break;
      case 'removeFile':
        E.RemoveFile(m.name);
        break;
      case 'clearFiles':
        E.ClearFiles();
        break;
      case 'opl4Rom':   // opened or removed on the page: songs started after this use it
        if (m.data && m.data.byteLength) setOpl4Rom(new Uint8Array(m.data));
        else { setOpl4Rom(NO_BYTES); if (VGM_ENGINE) await useFreeOpl4Rom(); }
        break;
      case 'compile': {
        stopPlayback();
        const t = performance.now();
        const result = JSON.parse(E.Compile(m.text));
        result.ms = Math.round(performance.now() - t);
        postMessage({ type: 'compiled', id: m.id, result, play: m.play });
        if (result.ok && m.play && await wantOpl4Rom(m.text, null)) playing(session, () => E.Start(), m.text);
        break;
      }
      case 'playFile': {
        stopPlayback();
        const data = new Uint8Array(m.data);
        if (await wantOpl4Rom('', data)) playing(session, () => E.StartFile(data), data);
        break;
      }
      case 'scope':
        E.SetScope?.(m.on);
        break;
      case 'channelVolume':
        E.SetChannelVolume(m.chip, m.id, m.ch, m.vol);
        break;
      case 'loops':
        maxLoops = Math.max(0, m.value | 0);
        break;
      case 'speed':
        E.SetSpeed(m.value);
        break;
      case 'check':
        postMessage({ type: 'checked', id: m.id, result: JSON.parse(E.Check(m.text)) });
        break;
      case 'stop':
        stopPlayback();
        postMessage({ type: 'stopped' });
        break;
      case 'renderSong': {
        stopPlayback();
        const result = JSON.parse(E.Compile(m.text));
        if (!result.ok) { postMessage({ type: 'renderDone', id: m.id, error: (result.errors || []).map((x) => (x.code ? x.code + ' ' : '') + (x.text || x.message || '')).join('; ') || 'compile error' }); break; }
        if (await wantOpl4Rom(m.text, null)) rendering(m.id, () => E.Start(), m.text, m.maxSeconds);
        else postMessage({ type: 'renderDone', id: m.id, error: 'stopped' });
        break;
      }
      case 'renderFile': {
        // a .mub (this engine) or a .vgm / .vgz (the VGM engine) as PCM, as renderSong does a MUC
        stopPlayback();
        const data = new Uint8Array(m.data);
        if (await wantOpl4Rom('', data)) rendering(m.id, () => E.StartFile(data), data, m.maxSeconds);
        else postMessage({ type: 'renderDone', id: m.id, error: 'stopped' });
        break;
      }
      case 'export': {
        let bytes = null, failed = '', gone = false;
        try { bytes = originalMix(() => m.kind === 'vgm' ? E.ExportVgm(m.text, EXPORT_MAX_SECONDS) : E.ExportMub(m.text)); } catch (error) { failed = fault(error); gone = dead(); }
        if (!bytes) {
          postMessage({ type: 'exported', id: m.id, kind: m.kind, error: failed || E.ExportError(), dead: gone });
        } else {
          const copy = bytes.slice();
          postMessage({ type: 'exported', id: m.id, kind: m.kind, data: copy.buffer }, [copy.buffer]);
        }
        break;
      }
      // A .mub's chip writes as VGM, for the note views (chip-notes.js). Asked of a second
      // copy of this worker, so the one playing is never held up by it.
      case 'exportFile': {
        let vgm = null;
        try { vgm = E.ExportVgmFile ? E.ExportVgmFile(new Uint8Array(m.data), EXPORT_MAX_SECONDS) : null; } catch { vgm = null; }
        const copy = vgm ? vgm.slice() : null;
        postMessage({ type: 'exportedFile', id: m.id, data: copy?.buffer || null }, copy ? [copy.buffer] : []);
        break;
      }
      case 'encode': {
        const bytes = E.EncodeShiftJis(m.text);
        const copy = bytes.slice();
        postMessage({ type: 'encoded', id: m.id, data: copy.buffer }, [copy.buffer]);
        break;
      }
    }
  } catch (error) {
    postMessage({ type: 'error', message: fault(error), dead: dead() });
  }
};
