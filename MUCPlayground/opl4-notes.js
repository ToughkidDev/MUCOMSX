// The notes a YMF278B (OPL4) plays, from its register writes, for chip-notes.js: 18 OPL3
// channels (two joined by register 104h are one channel of four operators, named by the
// first), the rhythm sounds of BDh, and 24 wave channels. The channels are named as on the
// oscilloscope: FM1-FM18, WAV1-WAV24 by the chip's own numbers, and RHY.
//
// A note starts at a key-on (the same pitch again too) and lasts to the key-off or the next
// key-on. Its pitch moves while it sounds: ?KE tables, LFOs, slides. So a key-on's whole pitch
// is read first and then cut into the fewest notes that follow it (settle): a wobble or a bend
// back stays one note, also when it crosses the line between two semitones; a tied note of
// another pitch (c&d) and a slide that arrives somewhere are notes of their own.
//
// What a wave's F-number means depends on the wave. The YRW801's waves are read back through
// the General MIDI table (its drums as the drum's key), or, for a wave that is not in it, as
// ?WT plays it (44,100 Hz is o4a). For waves in the wave RAM (#opl4wav, a converted song) the
// file does not say which note they were recorded at: played at 44,100 Hz they are shown as
// o4c, tuned to the semitone the song plays them at. The steps between a wave's notes are
// right; the octave may not be the one written in the MML.
//
// The tables are Linux's OPL4 driver's, as src/Engine/Opl4Gm.cs has them
// (LICENSES/yrw801-table-BSD.txt): wave:lowest key-highest key@pitch, and wave:drum key@pitch
// (1/128 semitone). MUCPlayground's own Opl4Gm.cs is what plays them.
const TONES = `
  2:5-113@4513/5-113@6045 4:21-48@8053 5:49-108@4754 6:21-76@4261 7:77-108@1530 11:21-108@6570/21-116@2474 12:21-49@6937
  13:50-56@5410 14:57-71@4379 15:72-108@2843 18:57-60@4520 19:21-52@5685 20:53-56@5009 21:61-68@3622 22:77-109@1632
  23:69-76@2661 24:21-58@5010 25:59-64@4370 26:65-71@3478 27:72-108@2197 39:21-81@5009 40:82-108@3495 41:21-108@3596
  42:21-108@3482 43:21-108@3267 51:66-71@3129 52:72-82@2625 53:60-65@4035 56:21-34@7833 57:47-108@6302 58:35-46@7070
  59:57-62@4291 60:21-56@5098 61:63-108@3540 63:0-127@4236 64:0-127@4236 65:21-108@8479/21-108@6946 66:21-60@4493 67:68-73@2956
  68:61-67@3702 69:80-85@1420 70:74-79@2166 71:86-108@630 73:21-108@4394 74:1-32@8762 75:33-37@8114 76:38-42@7475
  77:43-127@6841 78:1-127@5297/1-127@9345 79:21-35@7954 80:36-42@7318 81:21-42@6928 82:43-46@6433 83:47-50@5944 84:51-54@5391
  85:55-58@4897 86:59-62@4408 87:63-66@3892 88:67-70@3361 89:71-108@2784 90:21-49@6832 91:50-63@4897 92:64-108@3218
  93:69-73@4850 94:21-68@5499 95:74-108@4259 96:45-49@6434 97:21-44@7053 98:57-63@4627 99:50-56@5764 100:69-75@3313
  101:64-68@3963 102:76-84@2462 103:85-108@1307 104:1-127@4408 105:48-71@6031 106:72-108@5393 107:43-47@6654 108:0-127@6375
  109:21-44@7454 110:45-54@5925 111:55-108@4403 112:21-108@4391 113:21-64@4803 114:65-77@3314 115:78-108@1731 116:84-95@2085
  117:96-108@1421 118:21-108@3716 119:21-108@2359 124:21-73@3624 125:74-108@2664 126:21-70@3740 127:71-108@2319 128:21-57@5158
  129:58-63@4408 130:64-69@3622 131:70-77@2843 132:78-108@1307 133:21-45@7096 134:46-108@6014 135:21-41@7466 136:42-48@6456
  137:49-56@5428 138:57-65@4408 139:66-108@3406 140:21-59@6062 141:60-108@2984 142:1-127@4394 143:59-59@5076 144:69-71@3497
  145:81-83@2088 146:21-50@6204 147:60-62@4706 148:72-74@3119 149:84-108@1732 150:51-53@5812 151:63-65@4321 152:75-77@2726
  153:54-58@5318 154:66-68@3893 155:78-80@2393 158:21-59@5900 159:66-74@4260 160:60-65@5158 161:75-108@2957 162:1-127@6694
  163:21-108@7606 164:21-57@7683 165:0-64@6589 166:65-127@5428 167:21-57@7680 168:58-108@3697 169:0-127@4033 170:0-127@1731
  171:0-127@4548 172:0-83@5570 173:84-127@2497 174:21-108@3261 175:83-108@936 176:21-59@4810 177:21-69@4135 178:70-108@2599
  179:21-47@6964 180:61-67@3892 181:55-60@4653 182:68-96@2723 183:48-54@5567 184:21-50@6186 185:51-59@5031 186:67-72@3245
  187:60-66@4146 188:73-108@2352 189:21-111@4897 190:21-108@7466 202:55-66@5248 203:91-127@640 204:1-42@9853 205:43-54@6785
  206:79-90@2176 207:67-78@3713 211:1-39@9094 212:46-51@7558 213:58-63@6042 214:70-75@4493 215:82-87@3012 216:94-99@1421
  217:100-127@-115 218:40-45@8335 219:52-57@6785 220:64-69@5257 221:76-81@3741 222:88-93@2167 223:21-45@6714 224:58-108@4437
  225:46-52@5552 226:53-57@5178 227:21-63@4228 228:64-69@3495 229:70-75@2660 230:76-81@2002 231:82-89@1186 232:89-108@1730
  233:36-48@6301 234:49-52@5781 235:53-58@5053 236:66-71@3218 237:59-65@4165 238:72-81@2462 239:82-108@1421 240:21-58@5053
  241:59-63@4290 242:64-108@3580 243:21-115@1826/21-120@285/21-108@3362/21-108@4253/21-108@1160 244:21-63@4778 245:64-127@3217
  246:21-60@4706 247:68-72@3118 248:61-67@3894 249:79-85@1634 250:73-78@2322 251:86-108@786 252:21-66@4375 253:67-108@2854
  254:1-127@3660 255:1-127@3999 256:21-108@6570/21-108@9602 257:21-108@4773 258:57-63@4754 259:21-50@5780 260:51-53@5534
  261:21-58@5158 262:62-65@4132 263:64-68@4033 264:67-71@3580 265:80-108@1825 266:70-74@2957 267:73-76@2724 268:75-78@2530
  269:77-81@2166 270:21-108@3273 271:0-127@4408 272:21-41@7713 273:42-108@6162 274:21-45@6545 275:46-55@5764 276:69-108@3218
  277:56-62@4378 278:63-68@3998 279:0-127@8103 280:1-39@9103/1-39@8468 281:40-45@8340/40-45@7705 282:46-51@7565/46-51@6930
  283:52-57@6804/52-57@6169 284:58-63@6042/58-63@5407 285:64-69@5277/64-69@4642 286:70-75@4520/70-75@3885
  287:76-81@3741/76-81@3106 288:82-87@3012/82-87@2377 289:88-93@2166/88-93@1531 290:94-102@1421/94-100@786
  291:101-127@-115/101-127@-750 292:0-127@4034 293:1-127@7372/1-127@4269 295:85-108@423 296:21-48@6574 297:49-60@5040
  298:61-72@3498 299:73-84@1957 300:20-45@7474 301:40-51@6816 302:46-57@5899 303:52-63@5290 304:58-69@4260 305:64-75@3625
  306:70-82@3116 307:76-88@2081 308:83-94@1444 309:89-109@1915 310:0-127@1729 311:0-127@5285/0-127@3749/0-127@5669
  312:21-108@5266 314:0-127@3665 316:21-59@4806 317:66-71@3122 318:60-65@4035 319:72-82@2629 320:83-108@950`;
const DRUMS = `
  10:39@4403 11:67@4739 11:68@4179 17:33@3842 17:35@4098 17:36@4370 28:60@4769 28:61@4611 29:56@4395 30:62@4402 31:63@4387
  31:64@3983 32:75@4001 33:53@4522 34:78@4129 35:79@4147 36:73@6408 36:74@4144 37:54@5163 44:76@4402 44:77@3612 46:51@4391
  46:59@4659 47:69@4787 47:82@5935 48:70@4665 49:49@4395 49:55@5287 49:57@4647 50:80@4412 50:81@4385 121:42@6160 122:46@5690
  122:52@3009 123:44@6039 156:65@4526 156:66@4016 157:58@4426 195:30@4783 196:25@3714 196:26@3519 196:27@3586 196:28@3586
  199:47@5185 199:48@5650 199:50@6162 200:41@4242 200:43@4626 200:45@5394 203:24@6397 209:31@4042 209:38@4298 209:40@4554
  210:32@5943 210:37@4404 324:71@4519 324:72@4111`;

const toneOf = new Map(TONES.trim().split(/\s+/).map((s) => {
  const [wave, list] = s.split(':');
  return [+wave, list.split('/').map((x) => x.split(/[-@]/).map(Number))];
}));
const drumsOf = new Map();
for (const s of DRUMS.trim().split(/\s+/)) {
  const [wave, key, pitch] = s.split(/[:@]/).map(Number);
  if (!drumsOf.has(wave)) drumsOf.set(wave, []);
  drumsOf.get(wave).push([key, pitch]);
}

const ROM_WAVES = 384;
const PADS = ['BD', 'SD', 'TOM', 'TOP', 'HH'];     // bits 4 to 0 of BDh
const OPL_CLOCK = 33868800;

// The first note number of a wave's pitch (semitones above 44,100 Hz), as an offset to add.
function romOffset(wave, semis) {
  const units = (semis + 12) * 128 + 12288;        // 1536 x (8 + log2(rate / 22050))
  const drum = drumsOf.get(wave)?.find(([, pitch]) => Math.abs(units - 7680 - pitch) < 3);
  if (drum) return drum[0] - semis;
  const list = toneOf.get(wave);
  if (!list) return 69;
  const at = (g) => (units - g[2]) / 128;
  const g = list.find((x) => at(x) > x[0] - 1 && at(x) < x[1] + 1) || list[0];
  return at(g) - semis;
}

// The notes of a pitch that moves: for each step the note number it belongs to, so that the
// distance to the note, added up, and a price for every change of note are least. A change where
// the pitch jumps and stays for three steps is cheap (a tied note), one while it glides is dear
// (a vibrato or a bend is no new note; where a slide has arrived and stays, it is).
const JUMP = 0.6, JUMP_PRICE = 2.5, GLIDE_PRICE = 12;
export function settle(pitch) {
  let lo = Infinity, hi = -Infinity;
  for (const p of pitch) { lo = Math.min(lo, p); hi = Math.max(hi, p); }
  lo = Math.round(lo); hi = Math.round(hi);
  const n = hi - lo + 1, len = pitch.length;
  if (n === 1) return new Array(len).fill(lo);
  let cost = new Float64Array(n);
  const from = new Uint8Array(n * len);             // the note before (0-127 semitones above lo)
  for (let t = 0; t < len; t++) {
    let best = 0;
    for (let k = 1; k < n; k++) if (cost[k] < cost[best]) best = k;
    const near = (i) => i >= len || Math.abs(pitch[i] - pitch[t]) < JUMP;
    const jump = t && !near(t - 1) && near(t + 1) && near(t + 2);
    const price = jump ? JUMP_PRICE : GLIDE_PRICE;
    const next = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const change = t > 0 && cost[best] + price < cost[k];
      from[t * n + k] = change ? best : k;
      next[k] = (change ? cost[best] + price : cost[k]) + Math.abs(pitch[t] - lo - k);
    }
    cost = next;
  }
  let k = 0;
  for (let i = 1; i < n; i++) if (cost[i] < cost[k]) k = i;
  const out = new Array(len);
  for (let t = len - 1; t >= 0; t--) { out[t] = lo + k; k = from[t * n + k]; }
  // A slide that is let go on its way ({c e}) passes its middle as it does the rest: it is
  // named by the note it starts at.
  let end = 1, near = 0;
  while (end < len && out[end] === out[0]) end++;
  for (let t = 0; t < end; t++) if (Math.abs(pitch[t] - out[0]) <= 0.5) near++;
  if (near * 3 < end) out.fill(Math.round(pitch[0]), 0, end);
  return out;
}

export class Opl4Notes {
  constructor(clock) {
    this.fmTune = 12 * Math.log2((clock || OPL_CLOCK) / OPL_CLOCK);
    this.reg = [new Uint8Array(256), new Uint8Array(256), new Uint8Array(256)];
    // a channel: spans of { tick, wave, pitch: [a number for every tick] } from key-on to key-off
    this.channels = Array.from({ length: 42 }, () => ({ on: false, struck: false, span: null, spans: [] }));
    this.rhythm = 0;        // the drums keyed since the last tick
    this.drum = [];
  }

  write(port, addr, data) {
    if (port > 2) return;
    const old = this.reg[port][addr];
    this.reg[port][addr] = data;
    if (port < 2 && addr >= 0xb0 && addr <= 0xb8) this.key(port * 9 + addr - 0xb0, !!(data & 0x20));
    else if (port === 2 && addr >= 0x68 && addr <= 0x7f) this.key(18 + addr - 0x68, !!(data & 0x80));
    else if (port === 0 && addr === 0xbd && (data & 0x20)) this.rhythm |= data & 0x1f & ~(old & 0x20 ? old : 0);
  }

  key(channel, on) {
    const ch = this.channels[channel];
    if (on && !ch.on) ch.struck = true;
    ch.on = on;
  }

  // The pitch a channel is set to, in semitones: a note number of the FM channels, above
  // 44,100 Hz of a wave channel. null: not a channel of its own now.
  pitchOf(channel) {
    const { reg } = this;
    if (channel < 18) {
      const port = channel < 9 ? 0 : 1, c = channel % 9;
      if (c >= 3 && c < 6 && reg[1][0x04] & (1 << (port * 3 + c - 3))) return null;      // the second half of a pair
      if (port === 0 && c >= 6 && reg[0][0xbd] & 0x20) return null;                      // the drums'
      const f = reg[port][0xa0 + c] | (reg[port][0xb0 + c] & 3) << 8;
      const hz = f * (OPL_CLOCK / 684) * 2 ** ((reg[port][0xb0 + c] >> 2 & 7) - 20);
      return f ? 69 + 12 * Math.log2(hz / 220) + this.fmTune : null;     // (o4a of MUCOM88's FM is 220 Hz)
    }
    const n = channel - 18, high = reg[2][0x38 + n];
    const f = reg[2][0x20 + n] >> 1 | (high & 7) << 7, octave = (high >> 4 ^ 8) - 8;
    return 12 * (octave - 1 + Math.log2((1024 + f) / 1024));
  }

  // The state after a tick's writes.
  tick(tick) {
    this.channels.forEach((ch, i) => {
      if (!ch.on && !ch.struck) { ch.span = null; return; }
      const pitch = this.pitchOf(i);
      if (pitch === null) { ch.span = null; ch.struck = false; return; }
      if (ch.struck || !ch.span) {
        const n = i - 18;
        ch.span = { tick, wave: n < 0 ? -1 : this.reg[2][0x08 + n] | (this.reg[2][0x20 + n] & 1) << 8, pitch: [] };
        ch.spans.push(ch.span);
      }
      ch.span.pitch.push(pitch);
      if (!ch.on) ch.span = null;          // struck and let go within the tick
      ch.struck = false;
    });
    if (this.rhythm) this.drum.push({ tick, len: 1, kind: 'note', pads: PADS.flatMap((_, i) => (this.rhythm & (16 >> i) ? [i] : [])) });
    this.rhythm = 0;
  }

  // How far a wave of the wave RAM is off the semitones, over all its key-ons.
  tunings() {
    const sums = new Map();
    for (let i = 18; i < 42; i++) for (const s of this.channels[i].spans) {
      if (s.wave < ROM_WAVES) continue;
      let v = sums.get(s.wave);
      if (!v) sums.set(s.wave, v = [0, 0]);
      const a = 2 * Math.PI * middle(s.pitch);
      v[0] += Math.cos(a); v[1] += Math.sin(a);
    }
    return new Map([...sums].map(([wave, [x, y]]) => [wave, Math.atan2(y, x) / (2 * Math.PI)]));
  }

  // [{ name, chip, events }] of the channels that played, in the chip's order.
  tracks() {
    const tuning = this.tunings(), out = [];
    this.channels.forEach((ch, i) => {
      if (!ch.spans.length) return;
      const events = [];
      for (const s of ch.spans) {
        const offset = s.wave < 0 ? 0 : s.wave < ROM_WAVES ? romOffset(s.wave, middle(s.pitch)) : 60 - tuning.get(s.wave);
        const notes = settle(s.pitch.map((p) => Math.max(0, Math.min(127, p + offset))));
        notes.forEach((midi, k) => {
          const last = events[events.length - 1];
          if (k && last.midi === midi) last.len++;
          else events.push({ tick: s.tick + k, len: 1, kind: 'note', midi });
        });
      }
      out.push({ name: i < 18 ? `FM${i + 1}` : `WAV${i - 17}`, chip: i < 18 ? 'OPL3' : 'OPL4', events });
    });
    return out;
  }

  static pads = PADS;
}

// The pitch a key-on spends the most of its time around.
function middle(pitch) {
  if (pitch.length < 3) return pitch[pitch.length - 1];
  return [...pitch].sort((a, b) => a - b)[pitch.length >> 1];
}
