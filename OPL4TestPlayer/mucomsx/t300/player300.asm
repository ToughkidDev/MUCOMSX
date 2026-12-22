; =============================================================================
; #mucomsx track player (msPs 0300, prototype): docs/MUCOMSX_GAME_BGM_DESIGN.TXT
;
; A file with one track plays much lighter with player300c.asm. One call of tick plays one tick. A timing wheel of 256 slots holds, for each slot, a bit
; for every track (up to 32) whose next frame comes at that tick; idle tracks cost nothing.
; Within a tick the tracks play in table order (the common track, track 0, first). A track
; whose frame ends with a wait of D ticks goes into slot (tick + D) mod 256 with D-1 >> 8
; extra rounds (T_WH).
;
;   00h-3Fh  n+1 pairs (register relative to the track's channel, value)
;   00h-7Fh  in the common track and in a chip track (all the writes of one chip not in a
;            channel track): 0pppnnnn, nnnn+1 pairs to port ppp (PSG, YM2608 0, YM2608 1,
;            MSX-MUSIC, SCC), absolute registers. 50h (no pairs): the rhythm key's wait, after a
;            YM2608 port 0 group that ends with register 10h, so that 576 master clocks (259 T)
;            pass before the next YM2608 register: from that group's last OUTI through cgr3,
;            ctab + 80 and next to the next group's first OUT it is 294 T at the least. (A 10h
;            that is a frame's last YM2608 write has no 50h: the frame's end takes longer.)
;   80h-8Fh  FM track: key, YM2608 28h = (low nibble << 4) | the channel's code
;   90h rr v0..v31   a whole SCC waveform from register rr (+ the channel's 32 x channel)
;   E0h-EFh, F0h nn   the frame ends; the track's next frame comes 1-16 / nn+1 ticks on
;   F6h ll hh         the frame ends; the next one hhll+1 ticks on (a long wait)
;   F1h ss ll hh cc   reference: play cc+1 units at (ss, hhll), then come back (4 deep)
;   F2h               common track: the song's loop. Every track goes to its loop position
;                     and comes at its loop time (loop table, from the header)
;   F3h the track's end; F5h next segment
;   F4h ss ll hh      go on at (ss, hhll): ends a re-entry block (the loop table points there for a
;                     track with restore writes: played only on the way back from F2h)
;   F7h mm            YM2608 27h mode bits (common track)
;
; Entry points: start (tick 0: the YM2608's mode, 29h and 26h, the stream's tick 0, then timer B),
; irqb (YM2608 timer-B interrupt: reset its flag, play a tick), tick (a tick, no chip set-up).
; They change AF, BC, DE, HL, IX, IY. The host sets the variables, the track blocks, the loop
; table and slot 0 of the wheel (all tracks) (see sim300.py). When an entry returns the YM2608
; takes a new register at once (every wait is over).
; OPNB = 1 (pasmo --equ OPNB=1): 155 master clocks (70 T) after each YM2608 value instead of 83 (38 T),
; for a chip that needs them (the YM2608B's data sheet, p. 2-27: after FM 21h-9Eh and rhythm 11h-1Dh;
; this build waits after every YM2608 value, more than that table asks).
; OPNA0/OPNA1 are placeholders: the Makoto's I/O address is to be checked.
; Assembler: Pasmo 0.5.3.  pasmo --bin player300.asm player300.bin player300.sym
; =============================================================================

  if defined OPNB
  else
OPNB    equ 0
  endif
OPNA0   equ 14h                 ; YM2608 port 0: register, data at +1 (placeholder)
OPNA1   equ 16h                 ; YM2608 port 1 (placeholder)
OPLLP   equ 7Ch                 ; MSX-MUSIC: 7Ch register, 7Dh data
PSGP    equ 0A0h                ; PSG: A0h register, A1h data
MAPPER1 equ 0FDh                ; memory mapper, page 1
TRK     equ 0D100h              ; track blocks: 32 bytes each, track i at D100h + 32 x i (page D1h+i/8)
T_WH    equ 0                   ; 1: extra rounds of 256 ticks          (0-10 in the order play and fend read them)
T_SEG   equ 1                   ; 1: its stream segment
T_PTR   equ 2                   ; 2: the next frame (page 1 address)
T_SLOT  equ 4                   ; 1: the wheel slot it waits in
T_BIT   equ 5                   ; 1: its bit there (1 << track mod 8)
T_PG    equ 6                   ; 1: the page of its byte in the wheel (WHL / 256 + T_K)
T_H     equ 7                   ; 2: the write handler
T_E     equ 9                   ; 1: offset in E (FM: channel mod 3, SSG/PSG/MSX-MUSIC: channel, SCC: 32 x channel)
T_D     equ 10                  ; 1: offset in D (SSG/PSG: 2 x channel, SCC: the page of its table)
T_KEY   equ 11                  ; 1: FM: the channel's code in 28h
T_COM   equ 12                  ; 1: 1 for the common track
T_K     equ 13                  ; 1: its byte in a wheel slot (track / 8)
T_STK   equ 14                  ; 16: 4 entries (segment, return address, the outer reference's units left)
T_U     equ 30                  ; 1: units left in the innermost reference (0 = 256; outside any it only counts round)
T_SP    equ 31                  ; 1: reference stack: the next entry's offset in the block (T_STK: empty)
LSB     equ 0C600h              ; 32 x the lowest set bit of a byte (a page)
SCCT    equ 0C700h              ; SCC+ channel c: register of each relative register (5 pages)
TKPG    equ 0D1h-008h           ; from an address in mbuf (low byte) to that byte's block page
LOOPT   equ 0D500h              ; loop table: 6 bytes a track (address, segment, D low, rounds, D = 0)
WHL     equ 0D800h              ; the wheel: 4 pages, byte k of slot s at WHL + 256 x k + s

        org 0C000h

; start: tick 0. The host has set the variables (r29, timer0 too), the track blocks, the loop table
; and the wheel. Timer B is stopped and the FM3 mode cleared (27h = 20h), 29h (six FM channels, the
; interrupt mask) and 26h (the header's 0Ah) written, then the stream's tick 0 played with its F7h
; commands writing the mode bits only; timer B is loaded and its interrupt let through when that is
; done, so the first tick lasts what the last 26h of tick 0 says.
start:  ld a,27h
        ld c,20h
        call wr0
        ld a,(r29)
        ld c,a
        ld a,29h
        call wr0
        ld a,(timer0)
        ld c,a
        ld a,26h
        call wr0
        xor a
        ld (cmor+1),a
        call tick
        ld a,2Ah
        ld (cmor+1),a
        ld a,(mode27)
        or 2Ah
        ld c,a
        ld a,27h
wr0:    out (OPNA0),a           ; (register A, value C; 97 T to the next register and 53 T to the return)
        ld a,c
        out (OPNA0+1),a
        ex (sp),hl
        ex (sp),hl
  if OPNB
        ex (sp),hl
        ex (sp),hl
  endif
        ret

; irqb: one YM2608 timer-B interrupt = one tick. Resets the timer-B flag first.
irqb:   ld a,27h
        out (OPNA0),a
        ld a,(mode27)
        or 2Ah
        out (OPNA0+1),a
  if OPNB
        ex (sp),hl              ; (27h is one of the registers with the longer wait: over when a tick with no frame returns)
        ex (sp),hl
  else
        nop                     ; (the wait after 27h is over when a tick with no frame returns)
  endif

; tick: the tracks of this tick's slot, in table order. The slot's bits go to mbuf (cjump may add to them).
tick:   ld iyh,TRK shr 8
        ld hl,(now)             ; (L: the slot, H: WHL's page)
        ld a,(hl)
        ld (hl),0
        ld (mbuf),a
tkn:    jp tk1a                 ; the host makes it JP tkm for more than 8 tracks
tk1:    ld a,(mbuf)             ; (operand: this byte of track bits)
tk1a:   or a
        jr nz,tk2
tkx:    jp tk9                  ; no more in it (the host: JP tkb for more than 8 tracks)
tk9:    ld hl,now
        inc (hl)
        ret
tk2:    ld e,a                  ; the lowest bit: cleared, its block played
        dec a
        and e
tk3:    ld (mbuf),a
        ld d,LSB shr 8
        ld a,(de)
        ld iyl,a
        ld l,a
tk4:    ld h,TRK shr 8          ; HL, IY = the block

; play: a round left: wait another 256 ticks. Else the track's next frame.
        ld a,(hl)
        or a
        jr nz,plw
        inc l
        ld a,(seg)              ; its segment in page 1
        cp (hl)
        jr nz,plm
pl1:    inc l
        ld e,(hl)
        inc l
        ld d,(hl)               ; DE = the frame
        inc l
        inc l
        inc l
        inc l
        ld c,(hl)
        inc l
        ld b,(hl)
        ld (hjp+1),bc           ; the write handler
        inc l
        ld a,(hl)
        inc l
        ld h,(hl)
        ld l,a
        ex de,hl                ; DE = the offsets, HL = the stream

; next: one command (HL = the stream in page 1). 00h-7Fh go to the track's handler (set by
; play) with A = the byte: a write handler (00h-3Fh) or cgrp for the common track. (A channel
; track has no 40h-7Fh; a broken stream is not checked for.)
next:   ld a,(hl)
        inc hl
        or a
hjp:    jp p,0
        cp 0E0h
        jr nc,ctrl
        cp 90h
        jp c,key
        jp z,sccw
        halt                    ; a broken stream

plw:    dec (hl)                ; the same slot, 256 ticks on
        ld c,0
        inc l
        inc l
        inc l
        inc l
        jr ins
plm:    ld a,(hl)               ; another segment
        ld (seg),a
        ld b,a
        ld a,(base)
        add a,b
        out (MAPPER1),a
        jr pl1

ctrl:   cp 0F0h
        jp nc,ext
        sub 0DFh                ; E0h-EFh: 1..16 ticks
        ld c,a
        ld b,0

; fend (C = the wait, 0 = 256; B = rounds): the frame is a unit of the innermost reference; a
; reference whose units are all played returns to after its F1h, and that return is a unit of the
; one around it.
fend:   dec (iy+T_U)
        jr z,close
fend2:  ex de,hl                ; DE = the next frame
        ld a,iyl
        ld l,a
tk5:    ld h,TRK shr 8
        ld (hl),b
        inc l
        ld a,(seg)
        ld (hl),a
        inc l
        ld (hl),e
        inc l
        ld (hl),d
        inc l
ins:    ld a,(now)              ; HL = T_SLOT of its block: into slot (now + C) mod 256
        add a,c
        ld (hl),a
        inc l
        ld b,(hl)               ; its bit
        inc l
        ld d,(hl)               ; its page of the wheel
        ld e,a
        ld a,(de)
        or b
        ld (de),a
        jp tk1

close:  ld a,(iy+T_SP)
        cp T_STK
        jr z,fend2              ; (outside any)
        dec a                   ; its entry (blocks are 32-byte aligned)
        add a,iyl
        ld l,a
        ld a,iyh
        ld h,a
        ld a,(hl)               ; the outer reference's units left
        ld (iy+T_U),a
        dec l
        ld d,(hl)
        dec l
        ld e,(hl)               ; DE = its return address
        dec l
        ld a,l                  ; the entry's offset: the stack's new top
        and 1Fh
        ld (iy+T_SP),a
        ld a,(seg)              ; its segment
        cp (hl)
        ld a,(hl)
        call nz,map
        ex de,hl
        jr fend

; more than 8 tracks: the other bytes of the slot to mbuf + 1.., then byte by byte: the operands of
; tk1, tk3 (mbuf + k) and tk4, tk5 (the blocks' page) and IYH go with it
tkm:    ld de,mbuf+1
        ld a,(nbyte)
        dec a
        ld b,a
tkm1:   inc h
        ld a,(hl)
        ld (hl),0
        ld (de),a
        inc de
        djnz tkm1
        jp tk1
tkb:    ld a,(tk1+1)
        inc a
        ld hl,nbyte
        ld b,a
        ld a,mbuf and 0FFh
        add a,(hl)
        cp b
        ld a,b
        jr nz,tkb1
        ld a,mbuf and 0FFh      ; all done: back to byte 0
        call tkb1a
        jp tk9
tkb1:   call tkb1a
        jp tk1
tkb1a:  ld (tk1+1),a
        ld (tk3+1),a
        add a,TKPG
        ld (tk4+1),a
        ld (tk5+1),a
        ld iyh,a
        ret

; 90h rr v0..v31: one SCC waveform, 32 LDI (T_E = 32 x channel; 0 in the common track)
sccw:   ld a,(hl)
        inc hl
        add a,(iy+T_E)
csccw:  jp sccwp                ; the host makes it sccws for an SCC
sccwp:  ld e,a                  ; SCC+: B800h + register
        ld d,0B8h
sccwl:
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        ldi
        jr sccw9
sccws:  cp 80h                  ; SCC: 9800h + register; the fifth waveform has no place
        jr nc,sccw8
        ld e,a
        ld d,98h
        jp sccwl
sccw8:  ld bc,32
        add hl,bc
sccw9:  ld e,(iy+T_E)           ; the offsets again
        ld d,(iy+T_D)
        jp next

; 00h-7Fh (common track, A = the byte): 0pppnnnn, B = pairs; YM2608 port 0, port 1, the others
; (ctab + ppp x 16). Data to the next register here: JP 11 + LD 8 + INC 7 + OUT 12 = 38 T.
cgrp:   cp 20h
        jr nc,cgr2
        sub 0Fh                 ; 10h-1Fh
        jr c,cgrps
        jr z,cgrps
        ld b,a
        ld c,OPNA0+1
cg1:    ld a,(hl)
        inc hl
        out (OPNA0),a
        outi
  if OPNB
        ld a,(hl)
        ld a,(hl)
        ld a,(hl)
        ld a,(hl)
  endif
        jp nz,cg1
        jp next
cgr2:   sub 1Fh                 ; 20h-2Fh
        cp 11h
        jr nc,cgr3
        ld b,a
        ld c,OPNA1+1
cg2:    ld a,(hl)
        inc hl
        out (OPNA1),a
        outi
  if OPNB
        ld a,(hl)
        ld a,(hl)
        ld a,(hl)
        ld a,(hl)
  endif
        jp nz,cg2
        jp next
cgrps:  add a,10h               ; 00h-0Fh: PSG
        ld b,a
        jp ctab
cgr3:   add a,1Fh               ; 30h-4Fh
        ld c,a
        and 0Fh
        inc a
        ld b,a
        ld a,c
        and 70h
        ld (cgjp+1),a
cgjp:   jp ctab

; 80h-8Fh: key. YM2608 28h = slots << 4 | the channel's code.
key:    add a,a                 ; (80h goes out)
        add a,a
        add a,a
        add a,a
        or (iy+T_KEY)           ; the channel's code
        ld c,a
        ld a,28h
        out (OPNA0),a
        ld a,c
        out (OPNA0+1),a
        jp next

; ---- write handlers of the channel tracks: A + 1 = pairs, HL = the first register, D/E = the track's
; offsets. Register: OUT (n),A; value: OUTI (B counts the pairs, C = the data port).
; YM2608: 17 master clocks from register to data (here 18 T = 40), 83 (37.2 T) from data to the next
; register: JP 11 + LD 8 + INC 7 + ADD 5 + OUT 12 = 43 T (the common track, without the ADD: 38 T).
; No wait code is needed; the simulator checks every write.
hfm0:   inc a                   ; B = pairs
        ld b,a
        ld c,OPNA0+1
hfm0l:  ld a,(hl)
        inc hl
        add a,e
        out (OPNA0),a
        outi
  if OPNB
        ld a,(hl)
        ld a,(hl)
        ld a,(hl)
        ld a,(hl)
  endif
        jp nz,hfm0l
        jp next
hfm1:   inc a                   ; B = pairs
        ld b,a
        ld c,OPNA1+1
hfm1l:  ld a,(hl)
        inc hl
        add a,e
        out (OPNA1),a
        outi
  if OPNB
        ld a,(hl)
        ld a,(hl)
        ld a,(hl)
        ld a,(hl)
  endif
        jp nz,hfm1l
        jp next
; YM2608 SSG: tone registers (0, 1) + 2 x channel, volume (8) + channel
hssg:   inc a                   ; B = pairs
        ld b,a
        ld c,OPNA0+1
hssgl:  ld a,(hl)
        inc hl
        cp 8
        jr nc,hss1
        add a,d
        out (OPNA0),a
        outi
        jp nz,hssgl
        jp next
hss1:   add a,e
        out (OPNA0),a
        outi
        jp nz,hssgl
        jp next
; MSX PSG: the same on A0h/A1h
hpsg:   inc a                   ; B = pairs
        ld b,a
        ld c,PSGP+1
hpsgl:  ld a,(hl)
        inc hl
        cp 8
        jr nc,hps1
        add a,d
        out (PSGP),a
        outi
        jp nz,hpsgl
        jp next
hps1:   add a,e
        out (PSGP),a
        outi
        jp nz,hpsgl
        jp next
; MSX-MUSIC: register + channel. YM2413: 12 clocks after the register, 84 after the data: 43 T
; as above and 42 T of nothing (three 14 T loads that keep the flags) = 85.
hopl:   inc a                   ; B = pairs
        ld b,a
        ld c,OPLLP+1
hopll:  ld a,(hl)
        inc hl
        add a,e
        out (OPLLP),a
        outi
        ld a,(now)
        ld a,(now)
        ld a,(now)
        jp nz,hopll
        jp next
; SCC+ (B800h + register) and SCC (9800h + register) channel track: the address's low byte from the
; channel's table (D = its page: SCCT + 256 x channel; for an SCC the host takes 20h off the entries
; at A0h, A1h, AAh and makes hsccb's value 98h); IXL counts
hsccc:  inc a                   ; pairs
        ld ixl,a
hsccb:  ld b,0B8h               ; (the page: the byte after the opcode)
hscl:   ld e,(hl)
        inc hl
        ld a,(de)
        ld c,a
        ld a,(hl)
        inc hl
        ld (bc),a
        dec ixl
        jp nz,hscl
        jp next
; SCC, the fifth channel's track: its waveform (80h-9Fh) has no place, frequency and volume have
hscc5:  inc a                   ; B = pairs
        ld b,a
hsc5l:  ld a,(hl)
        inc hl
        cp 0A0h
        jr nc,hsc51
        inc hl                  ; the waveform: skip the value
        djnz hsc5l
        jp next
hsc51:  cp 0AAh                 ; A0h, A1h -> 88h, 89h; AAh -> 8Eh
        jr c,hsc52
        sub 4
hsc52:  sub 18h
        ld (hsc53+1),a
        ld a,(hl)
        inc hl
hsc53:  ld (09800h),a
        djnz hsc5l
        jp next

; ---- the common track's groups that do not fit in ctab (B = pairs) ----
; MSX-MUSIC: 38 T as the YM2608 and 47 T of nothing
copl:   ld c,OPLLP+1
copll:  ld a,(hl)
        inc hl
        out (OPLLP),a
        outi
        ld a,(now)
        ld a,(now)
        ld a,(now)
        nop
        jp nz,copll
        jp next
; SCC+ (B800h + register): LDI, BC counts
csccp:  ld c,b
        ld b,0
        ld d,0B8h
cscpl:  ld e,(hl)
        inc hl
        ldi
        jp pe,cscpl
        jp next
; SCC (9800h + register): waveforms 00h-7Fh, the fifth (80h-9Fh) left out, A0h-AFh at 80h, C0h at E0h
cscc:   ld c,b
        ld b,0
        ld d,98h
cscl:   ld a,(hl)
        inc hl
        cp 0A0h
        jr c,csc2
        sub 20h
        cp 0A0h
        jr nc,csc3
csc1:   ld e,a
        ldi
        jp pe,cscl
        jp next
csc3:   add a,40h
        jr csc1
csc2:   cp 80h
        jr c,csc1
        inc hl                  ; the fifth waveform: skip the value
        dec bc
        ld a,c
        or a
        jp nz,cscl
        jp next

; ---- the other control commands (A = the command, HL = after it) ----
ext:    jr z,cwait2
        cp 0F1h
        jr z,cref
        cp 0F6h
        jr z,cwait3
        cp 0F7h
        jr z,cmode
        cp 0F2h
        jp z,cjump
        cp 0F4h
        jr z,cgoto
        cp 0F5h
        jr z,cseg
        cp 0F3h
        jr z,cend
        halt                    ; a broken stream

cwait2: ld c,(hl)               ; F0h nn: nn+1 ticks (C = 0: 256)
        inc hl
        inc c
        ld b,0
        jp fend
cwait3: ld c,(hl)               ; F6h ll hh: hhll+1 ticks = (ll+1) + 256 x hh
        inc hl
        inc c
        ld b,(hl)
        inc hl
        jp fend

cmode:  ld a,27h                ; F7h mm: 27h = mm | 2Ah
        out (OPNA0),a
        ld a,(hl)
        inc hl
        and 0C0h
        ld (mode27),a
cmor:   or 2Ah                  ; (start: 0 in tick 0)
        out (OPNA0+1),a
        jp next

cgoto:  ld a,(hl)               ; F4h ss ll hh: go on at (ss, hhll)
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)
        set 6,b                 ; (page 1)
        ld h,b
        ld l,c
        call map
        jp next

cseg:   ld a,(seg)              ; F5h: the next segment
        inc a
        call map
        ld hl,4000h
        jp next

cend:   dec hl                  ; F3h: the track stays on its F3h, asleep (255 rounds)
        ld a,(iy+T_COM)
        or a
        jr z,cend1
        ld (ended),a
cend1:  ld bc,0FF00h
        jp fend2

cref:   push de                 ; (the track's offsets)
        ld b,(hl)               ; F1h ss ll hh cc: B = its segment
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        set 6,d                 ; (page 1)
        inc hl
        ld c,(hl)
        inc hl
        push de                 ; the target
        ex de,hl                ; DE = the return address
        ld a,iyl
        add a,(iy+T_SP)
        ld l,a
        ld a,iyh
        ld h,a                  ; HL = the new entry
        ld a,(seg)
        ld (hl),a
        inc l
        cp b
        ld a,b
        call nz,map
        ld (hl),e
        inc l
        ld (hl),d
        inc l
        ld a,(iy+T_U)           ; the outer reference's units left, kept
        ld (hl),a
        inc c                   ; cc + 1 (0 counts 256)
        ld (iy+T_U),c
        ld a,l
        inc a
        and 1Fh
        ld (iy+T_SP),a
        pop hl
        pop de
        jp next

; cjump: F2h (common track): the song's loop. Every track leaves its slot and goes to its loop
; position, coming D ticks from now (loop table); D = 0: now (the common track plays on, the
; others join this tick's bits in mbuf).
cjump:  ld hl,loops
        inc (hl)
        ld ix,LOOPT
        ld iy,TRK
        ld a,(ntrk)
        ld b,a
cj1:    push bc
        ld l,(iy+T_SLOT)        ; out of its slot
        ld h,(iy+T_PG)
        ld a,(iy+T_BIT)
        cpl
        ld c,a
        and (hl)
        ld (hl),a
        ld a,(iy+T_COM)         ; and out of this tick's bits (a track due now would play its old frame)
        or a
        jr nz,cj7
        call mbit
        ld a,c
        and (hl)
        ld (hl),a
cj7:    ld a,(ix+0)             ; its loop position
        ld (iy+T_PTR),a
        ld a,(ix+1)
        ld (iy+T_PTR+1),a
        ld a,(ix+2)
        ld (iy+T_SEG),a
        ld (iy+T_SP),T_STK
        ld a,(ix+4)
        ld (iy+T_WH),a
        ld a,(ix+5)
        or a
        jr nz,cj2
        ld a,(now)              ; D ticks on
        add a,(ix+3)
        ld (iy+T_SLOT),a
        ld l,a
        ld h,(iy+T_PG)
        ld a,(iy+T_BIT)
        or (hl)
        ld (hl),a
        jr cj3
cj2:    ld a,(iy+T_COM)         ; D = 0
        or a
        jr nz,cj3               ; (the common track: below)
        call mbit               ; join this tick: its bit in mbuf
        ld a,(iy+T_BIT)
        or (hl)
        ld (hl),a
cj3:    ld de,6
        add ix,de
        ld de,32
        add iy,de
        pop bc
        djnz cj1
        ld iy,TRK               ; the common track
        ld a,(LOOPT+5)
        or a
        jp z,tk1                ; (it is in its slot already)
        ld l,(iy+T_PTR)         ; D = 0: it plays its loop frame now
        ld h,(iy+T_PTR+1)
        ld a,(iy+T_SEG)
        call map
        jp next

; mbit: -> HL = the track's byte in mbuf
mbit:   ld a,(iy+T_K)
        ld hl,mbuf
        add a,l
        ld l,a
        ret

; map: segment A into page 1 (no write when it is there). Changes A only. The host makes the
; first byte RET for a stream of one segment.
map:    push hl
        ld hl,seg
        cp (hl)
        jr z,map1
        ld (hl),a
        ld hl,base
        add a,(hl)
        out (MAPPER1),a
map1:   pop hl
        ret

; the common track's ports: 16 bytes each, page aligned (B = pairs; D, E are free there)
        org 0C500h
ctab:   ld c,PSGP+1             ; 0: PSG
cg0:    ld a,(hl)
        inc hl
        out (PSGP),a
        outi
        jp nz,cg0
        jp next
        ds ctab+16-$
        ds ctab+48-$
        jp copl                 ; 3: MSX-MUSIC
        ds ctab+64-$
csccv:  jp csccp                ; 4: SCC+ (the host makes it cscc for an SCC)
        ds ctab+80-$
        jp next                 ; 5 (50h): the rhythm key's wait: this way round is the wait

; LSB: 32 x the lowest set bit (the block's low byte)
        org LSB
lsbt:
        db 000h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 080h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 0A0h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 080h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 0C0h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 080h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 0A0h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 080h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 0E0h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 080h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 0A0h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 080h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 0C0h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 080h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 0A0h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h
        db 080h,000h,020h,000h,040h,000h,020h,000h,060h,000h,020h,000h,040h,000h,020h,000h

; SCCT: SCC+ registers by channel (waveform 32 x c + r, frequency A0h/A1h + 2 x c, volume AAh + c)
        org SCCT
        db 000h,001h,002h,003h,004h,005h,006h,007h,008h,009h,00Ah,00Bh,00Ch,00Dh,00Eh,00Fh
        db 010h,011h,012h,013h,014h,015h,016h,017h,018h,019h,01Ah,01Bh,01Ch,01Dh,01Eh,01Fh
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 0A0h,0A1h,000h,000h,000h,000h,000h,000h,000h,000h,0AAh,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 020h,021h,022h,023h,024h,025h,026h,027h,028h,029h,02Ah,02Bh,02Ch,02Dh,02Eh,02Fh
        db 030h,031h,032h,033h,034h,035h,036h,037h,038h,039h,03Ah,03Bh,03Ch,03Dh,03Eh,03Fh
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 0A2h,0A3h,000h,000h,000h,000h,000h,000h,000h,000h,0ABh,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 040h,041h,042h,043h,044h,045h,046h,047h,048h,049h,04Ah,04Bh,04Ch,04Dh,04Eh,04Fh
        db 050h,051h,052h,053h,054h,055h,056h,057h,058h,059h,05Ah,05Bh,05Ch,05Dh,05Eh,05Fh
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 0A4h,0A5h,000h,000h,000h,000h,000h,000h,000h,000h,0ACh,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 060h,061h,062h,063h,064h,065h,066h,067h,068h,069h,06Ah,06Bh,06Ch,06Dh,06Eh,06Fh
        db 070h,071h,072h,073h,074h,075h,076h,077h,078h,079h,07Ah,07Bh,07Ch,07Dh,07Eh,07Fh
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 0A6h,0A7h,000h,000h,000h,000h,000h,000h,000h,000h,0ADh,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 080h,081h,082h,083h,084h,085h,086h,087h,088h,089h,08Ah,08Bh,08Ch,08Dh,08Eh,08Fh
        db 090h,091h,092h,093h,094h,095h,096h,097h,098h,099h,09Ah,09Bh,09Ch,09Dh,09Eh,09Fh
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 0A8h,0A9h,000h,000h,000h,000h,000h,000h,000h,000h,0AEh,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h
        db 000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h,000h

; ---- variables ----
        org 0D000h
ntrk:   db 0                    ; tracks
seg:    db 0                    ; the stream segment in page 1
base:   db 0                    ; the mapper segment of stream segment 0
ended:  db 0                    ; 1 when the common track ends
loops:  db 0                    ; the common track's loops
mode27: db 0                    ; the YM2608's 27h mode bits
now:    db 0                    ; the tick (low byte): the wheel slot; with the next byte
        db WHL shr 8            ;  the address of the slot's byte 0
mbuf:   ds 4                    ; this tick's track bits (at xx08h: TKPG)
nbyte:  db 1                    ; bytes of track bits: (tracks + 7) / 8
r29:    db 82h                  ; start: the YM2608's 29h (bit 7: six FM channels; bit 1: timer B's interrupt)
timer0: db 0C8h                 ; start: 26h before tick 0 (the header's 0Ah)
