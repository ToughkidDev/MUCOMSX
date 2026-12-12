// YMF278B (OPL4) panel: MDPlayer4Mac's Ymf278bVisualizer + DrawBuffYmf278b (a port of
// MDPlayer's frmYMF278B) and the YMF278B part of its ChipRegister (registers and key-on
// tracking), ported from MDPlayer / MDPlayer4Mac (GPL-3.0). 18 FM channels (two register
// ports, pairs joined as four-operator channels), the 5 rhythm sounds, and 24 PCM (wave)
// channels on register port 2.
import * as D from './draw.js';

const div = (a, b) => Math.trunc(a / b);

// frmYMF278B: the operators of each FM channel, and the register order of the channels.
const slot1Tbl = [0, 6, 1, 7, 2, 8, 12, 13, 14, 18, 24, 19, 25, 20, 26, 30, 31, 32];
const slot2Tbl = [3, 9, 4, 10, 5, 11, 15, 16, 17, 21, 27, 22, 28, 23, 29, 33, 34, 35];
const chTbl = [0, 3, 1, 4, 2, 5, 6, 7, 8];
// The rhythm sounds: key bit of BDh, register of the level shown (BD, SD, TOM, CYM, HH).
const RHYTHM = [[0x10, 0x53], [0x08, 0x54], [0x04, 0x52], [0x02, 0x55], [0x01, 0x51]];

export class YMF278B {
  static plane = 'planeYMF278B';

  constructor(clock) {
    this.clock = clock;
    // ChipRegister state
    this.reg = [new Array(0x100).fill(0), new Array(0x100).fill(0), new Array(0x100).fill(0)];
    this.fmKeyOn = 0;                           // one bit a channel, live
    this.rhythmKeyOn = 0;                       // key-ons since the last screen, cleared when read
    this.rhythmB = 0;
    this.pcmKey = new Array(24).fill(0);        // 1 key on, 2 key off since the last screen
    // form state: channels 0-17 FM, 18-22 rhythm, 23-46 PCM
    this.oldParam = { channels: D.channels(47) };
    this.newParam = { channels: D.channels(47) };
    for (const c of this.newParam.channels) c.dda = false;
  }

  // ChipRegister.setYMF278BRegister
  write(dPort, dAddr, dData) {
    if (dPort < 0 || dPort > 2 || dAddr < 0 || dAddr > 0xff) return;
    this.reg[dPort][dAddr] = dData;

    if (dPort < 2 && dAddr >= 0xb0 && dAddr <= 0xb8) {
      const ch = dAddr - 0xb0 + dPort * 9;
      if (((dData >> 5) & 1) === 0) this.fmKeyOn &= ~(1 << ch);
      else this.fmKeyOn |= 1 << ch;
      this.fmKeyOn &= 0x3ffff;
    }

    if (dAddr === 0xbd && dPort === 0) {
      for (const [bit] of RHYTHM) if ((this.rhythmB & bit) === 0 && (dData & bit) !== 0) this.rhythmKeyOn |= bit;
      this.rhythmB = dData;
    }

    if (dPort === 2 && dAddr >= 0x68 && dAddr <= 0x7f) this.pcmKey[dAddr - 0x68] = (dData >> 7) === 0 ? 2 : 1;
  }

  updateVol() {}

  // The Mac visualizer only draws the plane (already on the FrameBuffer); the first
  // screenDrawParams fills in everything that differs from the initial state.
  screenInit(fb) {}

  screenChangeParams() {
    const newParam = this.newParam;
    const ymf278bRegister = this.reg;

    //FM
    for (let c = 0; c < 18; c++) {
      const nyc = newParam.channels[c];
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? slot1Tbl[c] : slot2Tbl[c];
        let slot = s % 18;
        const slotP = div(s, 18);
        slot = (slot % 6) + 8 * div(slot, 6);

        nyc.inst[0 + i * 17] = ymf278bRegister[slotP][0x60 + slot] >> 4; //AR
        nyc.inst[1 + i * 17] = ymf278bRegister[slotP][0x60 + slot] & 0xf; //DR
        nyc.inst[2 + i * 17] = ymf278bRegister[slotP][0x80 + slot] >> 4; //SL
        nyc.inst[3 + i * 17] = ymf278bRegister[slotP][0x80 + slot] & 0xf; //RR
        nyc.inst[4 + i * 17] = ymf278bRegister[slotP][0x40 + slot] >> 6; //KL
        nyc.inst[5 + i * 17] = ymf278bRegister[slotP][0x40 + slot] & 0x3f; //TL
        nyc.inst[6 + i * 17] = ymf278bRegister[slotP][0x20 + slot] & 0xf; //MT
        nyc.inst[7 + i * 17] = ymf278bRegister[slotP][0x20 + slot] >> 7; //AM
        nyc.inst[8 + i * 17] = (ymf278bRegister[slotP][0x20 + slot] >> 6) & 1; //VB
        nyc.inst[9 + i * 17] = (ymf278bRegister[slotP][0x20 + slot] >> 5) & 1; //EG
        nyc.inst[10 + i * 17] = (ymf278bRegister[slotP][0x20 + slot] >> 4) & 1; //KR
        nyc.inst[13 + i * 17] = ymf278bRegister[slotP][0xe0 + slot] & 7; //WS
      }
    }

    newParam.channels[18].dda = ((ymf278bRegister[1][0xbd] >> 7) & 0x01) !== 0; //DA
    newParam.channels[19].dda = ((ymf278bRegister[1][0xbd] >> 6) & 0x01) !== 0; //DV
    newParam.channels[20].freq = ymf278bRegister[2][0xf8] & 0x7; //FM MIX_L
    newParam.channels[21].freq = ymf278bRegister[2][0xf8] >> 3; //FM MIX_R
    newParam.channels[22].freq = ymf278bRegister[2][0xf9] & 0x7; //PCM MIX_L
    newParam.channels[23].freq = ymf278bRegister[2][0xf9] >> 3; //PCM MIX_R

    // ConnectSelect: joins two channels as one of four operators
    for (let c = 0; c < 6; c++) {
      const cc = newParam.channels[c];
      cc.dda = (ymf278bRegister[1][0x04] & (0x1 << c)) !== 0;
      cc.inst[34] = cc.dda ? 1 : 0;
      cc.inst[35] = cc.dda ? 2 : 0;
      if (cc.dda) {
        const ch = c < 3 ? c * 2 : ((c - 3) * 2 + 9); //OP4 mode
        const a = newParam.channels[ch].inst[14] * 2 + newParam.channels[ch].inst[14 + 17]; //cnt=14
        const mod = [[0, 0, 0, 1], [0, 1, 0, 1], [1, 0, 0, 1], [1, 0, 1, 1]][a]; //mod=16
        if (mod) {
          newParam.channels[ch].inst[16] = mod[0];
          newParam.channels[ch].inst[16 + 17] = mod[1];
          newParam.channels[ch + 1].inst[16] = mod[2];
          newParam.channels[ch + 1].inst[16 + 17] = mod[3];
        }
      }
    }

    const ko = this.fmKeyOn;

    for (let c = 0; c < 18; c++) {
      const nyc = newParam.channels[c];

      const p = div(c, 9);
      const cadr = c % 9;
      const adr = chTbl[cadr];

      nyc.inst[11] = (ymf278bRegister[p][0xb0 + adr] >> 2) & 7; //BL
      nyc.inst[12] = ymf278bRegister[p][0xa0 + adr] + ((ymf278bRegister[p][0xb0 + adr] & 3) << 8); //FNUM

      nyc.inst[15] = (ymf278bRegister[p][0xc0 + adr] >> 1) & 7; //FB
      nyc.inst[14] = ymf278bRegister[p][0xc0 + adr] & 1; //CN
      nyc.inst[36] = ymf278bRegister[p][0xc0 + adr] & 0x30; //PAN
      nyc.inst[36] = ((nyc.inst[36] >> 5) & 1) | ((nyc.inst[36] >> 3) & 2); //00RL0000 -> 000000LR

      const n = ymf278bRegister[p][0xc0 + adr] & 1; //modFlg
      nyc.inst[16] = n === 0 ? 0 : 1;
      nyc.inst[33] = 1;

      const nt = D.Common.searchSegaPCMNote(nyc.inst[12] / 344.0) + (nyc.inst[11] - 4) * 12;

      const fouropChannel = cadr < 6;
      const fouropControl = fouropChannel && cadr % 2 === 0;

      // (the four-operator flags are not in the order of the keyboards)
      const ccnt = fouropChannel ? newParam.channels[(p * 3) + div(cadr, 2)] : null;
      const csub = fouropControl ? newParam.channels[c + 1] : null;
      const fouropMode = ccnt !== null && ccnt.dda;

      const cnt2 = fouropControl ? ymf278bRegister[p][0xc3 + adr] & 1 : 0;

      const chmask = fouropMode && !fouropControl;

      if ((ko & (1 << (adr + p * 9))) !== 0) {
        if (nyc.note !== nt && !chmask) {
          nyc.note = nt;

          const tl1 = nyc.inst[5 + 0 * 17];
          const tl2 = nyc.inst[5 + 1 * 17];
          let tl;
          if (fouropMode && csub !== null) {
            const tl3 = csub.inst[5 + 0 * 17];
            const tl4 = csub.inst[5 + 1 * 17];

            tl = tl4; // cnt == 0: TL4
            switch ((n << 1) + cnt2) {
              case 1: tl = Math.min(tl2, tl4); break;
              case 2: tl = Math.min(tl1, tl4); break;
              case 3: tl = Math.min(tl1, Math.min(tl3, tl4)); break;
            }
          } else {
            tl = tl2;
            if (n !== 0) tl = Math.min(tl1, tl2);
          }
          nyc.volumeL = (nyc.inst[36] & 2) !== 0 ? div(19 * (64 - tl), 64) : 0;
          nyc.volumeR = (nyc.inst[36] & 1) !== 0 ? div(19 * (64 - tl), 64) : 0;
        } else {
          nyc.volumeL--; if (nyc.volumeL < 0) nyc.volumeL = 0;
          nyc.volumeR--; if (nyc.volumeR < 0) nyc.volumeR = 0;
        }
      } else {
        nyc.note = -1;
        nyc.volumeL--; if (nyc.volumeL < 0) nyc.volumeL = 0;
        nyc.volumeR--; if (nyc.volumeR < 0) nyc.volumeR = 0;
      }
    }

    // Rhythm: BD, SD, TOM, CYM, HH (ChipRegister.getYMF278BRyhthmKeyON, then its reset)
    const r = this.rhythmKeyOn;
    for (let i = 0; i < 5; i++) {
      const c = newParam.channels[18 + i];
      if ((r & RHYTHM[i][0]) !== 0) {
        c.volume = 19 - ((ymf278bRegister[0][RHYTHM[i][1]] & 0x3f) >> 2);
      } else {
        c.volume--;
        if (c.volume < 0) c.volume = 0;
      }
    }
    this.rhythmKeyOn = 0;

    //PCM (ChipRegister.getYMF278BPCMKeyON, then its reset)
    const pcmKey = this.pcmKey;

    for (let c = 23; c < 23 + 24; c++) {
      const nyc = newParam.channels[c];
      const idx = c - 23;

      nyc.pan = ymf278bRegister[2][0x68 + idx] & 0xf;
      nyc.pan = nyc.pan === 8 ? 0 :
        ((nyc.pan < 8 ? (15 - nyc.pan * 2) : 15)
          + ((nyc.pan > 8 ? (nyc.pan * 2 - 18) : 15) << 4));

      nyc.inst[13] = ymf278bRegister[2][0x38 + idx] >> 4; //Oct
      nyc.inst[14] = (ymf278bRegister[2][0x20 + idx] >> 1) + ((ymf278bRegister[2][0x38 + idx] & 0x7) << 7); //F-Num

      if (pcmKey[idx] === 1) {
        nyc.note = ((nyc.inst[13] + 7) & 0xf) * 12 + D.Common.searchPCMNote(nyc.inst[14], 1) - 5;
        nyc.volumeL = div(div((127 - (ymf278bRegister[2][0x50 + idx] >> 1)) * (nyc.pan & 0xf), 16), 6);
        nyc.volumeR = div(div((127 - (ymf278bRegister[2][0x50 + idx] >> 1)) * (nyc.pan >> 4), 16), 6);
      } else {
        if (pcmKey[idx] === 2) nyc.note = -1;
        nyc.volumeL--; if (nyc.volumeL < 0) nyc.volumeL = 0;
        nyc.volumeR--; if (nyc.volumeR < 0) nyc.volumeR = 0;
      }

      nyc.inst[0] = ymf278bRegister[2][0x98 + idx] >> 4; //AR
      nyc.inst[1] = ymf278bRegister[2][0x98 + idx] & 0xf; //D1
      nyc.inst[2] = ymf278bRegister[2][0xb0 + idx] >> 4; //DL
      nyc.inst[3] = ymf278bRegister[2][0xb0 + idx] & 0xf; //D2
      nyc.inst[4] = ymf278bRegister[2][0xc8 + idx] >> 4; //RC
      nyc.inst[5] = ymf278bRegister[2][0xc8 + idx] & 0xf; //RR
      nyc.inst[6] = ymf278bRegister[2][0xe0 + idx] & 0x7; //AM
      nyc.inst[7] = ymf278bRegister[2][0x80 + idx] & 0x7; //Vib
      nyc.inst[8] = (ymf278bRegister[2][0x80 + idx] >> 3) & 0x7; //Lfo
      nyc.inst[9] = (ymf278bRegister[2][0x38 + idx] >> 3) & 0x1; //Reverb
      nyc.inst[10] = ymf278bRegister[2][0x50 + idx] & 0x1; //LD
      nyc.inst[11] = ymf278bRegister[2][0x50 + idx] >> 1; //TL
      nyc.inst[12] = ymf278bRegister[2][0x08 + idx] + ((ymf278bRegister[2][0x20 + idx] & 0x1) << 8); //Wav
    }

    pcmKey.fill(0);
  }

  screenDrawParams(fb) {
    const tp = 0;
    const oldParam = this.oldParam, newParam = this.newParam;

    for (let c = 0; c < 18; c++) {
      const oyc = oldParam.channels[c];
      const nyc = newParam.channels[c];

      for (let i = 0; i < 2; i++) {
        const k = i * 17, x = 336 + i * 136, y = c * 8 + 8;
        D.SUSFlag(fb, 81 + i * 34, c * 2 + 2, 1, oyc.inst, 16 + k, nyc.inst[16 + k]);
        D.font4Int2(fb, x + 4, y, 0, 0, oyc.inst, 0 + k, nyc.inst[0 + k]); //AR
        D.font4Int2(fb, x + 12, y, 0, 0, oyc.inst, 1 + k, nyc.inst[1 + k]); //DR
        D.font4Int2(fb, x + 20, y, 0, 0, oyc.inst, 2 + k, nyc.inst[2 + k]); //SL
        D.font4Int2(fb, x + 28, y, 0, 0, oyc.inst, 3 + k, nyc.inst[3 + k]); //RR

        D.font4Int2(fb, x + 40, y, 0, 0, oyc.inst, 4 + k, nyc.inst[4 + k]); //KL
        D.font4Int2(fb, x + 48, y, 0, 0, oyc.inst, 5 + k, nyc.inst[5 + k]); //TL

        D.font4Int2(fb, x + 60, y, 0, 0, oyc.inst, 6 + k, nyc.inst[6 + k]); //MT

        D.font4Int2(fb, x + 72, y, 0, 0, oyc.inst, 7 + k, nyc.inst[7 + k]); //AM
        D.font4Int2(fb, x + 80, y, 0, 0, oyc.inst, 8 + k, nyc.inst[8 + k]); //VB
        D.font4Int2(fb, x + 88, y, 0, 0, oyc.inst, 9 + k, nyc.inst[9 + k]); //EG
        D.font4Int2(fb, x + 96, y, 0, 0, oyc.inst, 10 + k, nyc.inst[10 + k]); //KR
        D.font4Int2(fb, x + 108, y, 0, 0, oyc.inst, 13 + k, nyc.inst[13 + k]); //WS
      }

      D.font4Int2(fb, 336 + 4 * 65, c * 8 + 8, 0, 0, oyc.inst, 11, nyc.inst[11]); //BL
      D.font4Hex12Bit(fb, 336 + 4 * 69, c * 8 + 8, 0, oyc.inst, 12, nyc.inst[12]); //F-Num
      D.font4Int2(fb, 336 + 4 * 73, c * 8 + 8, 0, 0, oyc.inst, 14, nyc.inst[14]); //CN
      D.font4Int2(fb, 336 + 4 * 76, c * 8 + 8, 0, 0, oyc.inst, 15, nyc.inst[15]); //FB
      D.Pan(fb, 24, 8 + c * 8, oyc.inst, 36, nyc.inst[36], oyc, 'pantp', tp);
      D.KeyBoard(fb, c, oyc, 'note', nyc.note, tp);
      D.VolumeXY(fb, 64, c * 2 + 2, 1, oyc, 'volumeL', nyc.volumeL, tp);
      D.VolumeXY(fb, 64, c * 2 + 3, 1, oyc, 'volumeR', nyc.volumeR, tp);
    }

    for (let c = 0; c < 6; c++) {
      const oc = oldParam.channels[c], nc = newParam.channels[c];
      D.drawNESSw(fb, 79 * 4 + c * 4, 19 * 8, oc, 'dda', nc.dda); //CS
      D.Kakko(fb, 4 * 80, (c < 3 ? 0 : 24) + c * 16 + 8, 0, oc.inst, 34, nc.inst[34]);
      D.Kakko(fb, 4 * 162, (c < 3 ? 0 : 24) + c * 16 + 8, 0, oc.inst, 35, nc.inst[35]);
    }
    D.drawNESSw(fb, 88 * 4, 19 * 8, oldParam.channels[18], 'dda', newParam.channels[18].dda); //DA
    D.drawNESSw(fb, 92 * 4, 19 * 8, oldParam.channels[19], 'dda', newParam.channels[19].dda); //DV
    D.font4Int1(fb, 109 * 4, 19 * 8, oldParam.channels[20], 'freq', newParam.channels[20].freq); //FM MIX_L
    D.font4Int1(fb, 111 * 4, 19 * 8, oldParam.channels[21], 'freq', newParam.channels[21].freq); //FM MIX_R
    D.font4Int1(fb, 100 * 4, 19 * 8, oldParam.channels[22], 'freq', newParam.channels[22].freq); //PCM MIX_L
    D.font4Int1(fb, 102 * 4, 19 * 8, oldParam.channels[23], 'freq', newParam.channels[23].freq); //PCM MIX_R

    for (let c = 18; c < 23; c++) {
      D.VolumeXY(fb, 12 + (c - 18) * 13, 19 * 2, 0, oldParam.channels[c], 'volume', newParam.channels[c].volume, tp);
    }

    //PCM
    for (let c = 23; c < 23 + 24; c++) {
      const oyc = oldParam.channels[c];
      const nyc = newParam.channels[c];
      const y = (c - 3) * 8;

      D.PanType2(fb, c - 4, oyc, 'pan', nyc.pan);
      D.font4Int2(fb, 516 + 0, y, 0, 0, oyc.inst, 0, nyc.inst[0]); //AR
      D.font4Int2(fb, 516 + 8, y, 0, 0, oyc.inst, 1, nyc.inst[1]); //D1
      D.font4Int2(fb, 516 + 16, y, 0, 0, oyc.inst, 2, nyc.inst[2]); //DL
      D.font4Int2(fb, 516 + 24, y, 0, 0, oyc.inst, 3, nyc.inst[3]); //D2
      D.font4Int2(fb, 516 + 32, y, 0, 0, oyc.inst, 4, nyc.inst[4]); //RC
      D.font4Int2(fb, 516 + 40, y, 0, 0, oyc.inst, 5, nyc.inst[5]); //RR
      D.font4Int2(fb, 516 + 48, y, 0, 0, oyc.inst, 6, nyc.inst[6]); //AM
      D.font4Int2(fb, 516 + 56, y, 0, 0, oyc.inst, 7, nyc.inst[7]); //VB
      D.font4Int2(fb, 516 + 64, y, 0, 0, oyc.inst, 8, nyc.inst[8]); //Lfo
      D.font4Int2(fb, 516 + 72, y, 0, 0, oyc.inst, 9, nyc.inst[9]); //RV
      D.font4Int2(fb, 516 + 80, y, 0, 0, oyc.inst, 10, nyc.inst[10]); //LD
      D.font4Int2(fb, 516 + 88, y, 0, 3, oyc.inst, 11, nyc.inst[11]); //TL
      D.font4Int2(fb, 516 + 100, y, 0, 3, oyc.inst, 12, nyc.inst[12]); //WV
      D.font4Int2(fb, 516 + 112, y, 0, 0, oyc.inst, 13, nyc.inst[13]); //Oct
      D.font4Hex12Bit(fb, 516 + 128, y, 0, oyc.inst, 14, nyc.inst[14]); //F-Num

      D.VolumeXY(fb, 113, (c - 3) * 2 + 0, 1, oyc, 'volumeL', nyc.volumeL, tp);
      D.VolumeXY(fb, 113, (c - 3) * 2 + 1, 1, oyc, 'volumeR', nyc.volumeR, tp);
      D.KeyBoardToYMF278BPCM(fb, c - 4, oyc, 'note', nyc.note, tp);
    }
  }
}
