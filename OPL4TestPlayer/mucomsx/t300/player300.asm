; =============================================================================
; #mucomsx track player (msPs 0300, prototype): docs/MUCOMSX_GAME_BGM_DESIGN.TXT
;
; One call of tick plays one tick. A timing wheel of 256 slots holds, for each slot, a bit
; for every track (up to 32) whose next frame comes at that tick; idle tracks cost nothing.
; Within a tick the tracks play in table order (the common track, track 0, first). A track
; whose frame ends with a wait of D ticks goes into slot (tick + D) mod 256 with D-1 >> 8
; extra rounds (T_WH).
;
;   00h-3Fh  n+1 pairs (register relative to the track's channel, value)
;   00h-7Fh  in the common track and in a chip track (all the writes of one chip not in a
;            channel track): 0pppnnnn, nnnn+1 pairs to port ppp (PSG, YM2608 0, YM2608 1,
;            MSX-MUSIC, SCC), absolute registers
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
; Entry points: irqb (YM2608 timer-B interrupt: reset its flag, play a tick), tick.
; They change AF, BC, DE, HL, IY. The host sets the variables, the track blocks, the loop
; table and slot 0 of the wheel (all tracks) (see sim300.py).
; OPNA0/OPNA1 are placeholders: the Makoto's I/O address is to be checked.
; Assembler: Pasmo 0.5.3.  pasmo --bin player300.asm player300.bin player300.sym
; =============================================================================

OPNA0   equ 14h                 ; YM2608 port 0: register, data at +1 (placeholder)
OPNA1   equ 16h                 ; YM2608 port 1 (placeholder)
OPLLP   equ 7Ch                 ; MSX-MUSIC: 7Ch register, 7Dh data
PSGP    equ 0A0h                ; PSG: A0h register, A1h data
MAPPER1 equ 0FDh                ; memory mapper, page 1
TRK     equ 0D100h              ; track blocks: 32 bytes each, track i at D100h + 32 x i (page D1h+i/8)
T_SLOT  equ 0                   ; 1: the wheel slot it waits in
T_WH    equ 1                   ; 1: extra rounds of 256 ticks
T_PTR   equ 2                   ; 2: the next frame (page 1 address)
T_SEG   equ 4                   ; 1: its stream segment
T_SP    equ 5                   ; 1: reference stack: the next entry's offset in the block (T_STK: empty)
T_H     equ 6                   ; 2: the write handler
T_E     equ 8                   ; 1: offset in E (FM: channel mod 3, SSG/PSG/MSX-MUSIC: channel, SCC: 32 x channel)
T_D     equ 9                   ; 1: offset in D (SSG/PSG/SCC: 2 x channel)
T_KEY   equ 10                  ; 1: FM: the channel's code in 28h
T_COM   equ 11                  ; 1: 1 for the common track
T_K     equ 12                  ; 1: its byte in a wheel slot (track / 8)
T_BIT   equ 13                  ; 1: its bit there (1 << track mod 8)
T_STK   equ 14                  ; 16: 4 entries (segment, return address, the outer reference's units left)
T_PG    equ 30                  ; 1: the page of its byte in the wheel (WHL / 256 + T_K)
T_U     equ 31                  ; 1: units left in the innermost reference (0 = 256)
LSB     equ 0C600h              ; 32 x the lowest set bit of a byte (a page)
SCCT    equ 0C700h              ; SCC+ channel c: register of each relative register (5 pages)
LOOPT   equ 0D500h              ; loop table: 6 bytes a track (address, segment, D low, rounds, D = 0)
WHL     equ 0D800h              ; the wheel: 4 pages, byte k of slot s at WHL + 256 x k + s

        org 0C000h

; irqb: one YM2608 timer-B interrupt = one tick. Resets the timer-B flag first.
irqb:   ld a,27h
        out (OPNA0),a
        ld a,(mode27)
        or 2Ah
        out (OPNA0+1),a

; tick: the tracks of this tick's slot, in table order (nbyte = bytes of track bits in use)
tick:   ld a,(now)
        ld l,a
        ld h,WHL shr 8          ; HL = byte 0 of the slot
        ld de,mbuf
        ld a,(nbyte)
        ld b,a
        ld c,0                  ; C: any bit
tk0:    ld a,(hl)               ; the slot's bits to mbuf, the slot cleared
        ld (de),a
        ld (hl),0
        or c
        ld c,a
        inc h
        inc de
        djnz tk0
        ld a,c
        or a
        jr z,tk9                ; nobody this tick
        ld hl,mbuf
        ld b,TRK shr 8          ; B = the blocks' page of these 8 tracks
tk1:    ld a,(hl)
        or a
        jr z,tk4
tk2:    ld e,a                  ; the lowest bit: cleared, its block played
        ld d,LSB shr 8
        dec a
        and e
        ld (hl),a
        ld a,(de)
        push hl
        push bc
        ld iyh,b
        ld iyl,a
        call play
        pop bc
        pop hl
        ld a,(hl)               ; (read again: cjump may add bits)
        or a
        jr nz,tk2
tk4:    inc hl
        inc b
        ld a,(nbyte)
        add a,mbuf and 0FFh
        cp l
        jr nz,tk1
tk9:    ld hl,now
        inc (hl)
        ret

; play: the track at IY. A round left: wait another 256 ticks. Else its next frame.
play:   ld a,(iy+T_WH)
        or a
        jr z,pl0
        dec (iy+T_WH)
        xor a                   ; the same slot, 256 ticks on
        jp ins
pl0:    ld l,(iy+T_H)
        ld h,(iy+T_H+1)
        ld (hjp+1),hl
        ld e,(iy+T_E)
        ld d,(iy+T_D)
pseg:   jr pseg1                ; the host makes it JR pl1 for a stream of one segment
pseg1:  ld a,(iy+T_SEG)
        ld hl,seg
        cp (hl)
        jr z,pl1
        ld (hl),a
        ld hl,base
        add a,(hl)
        out (MAPPER1),a
pl1:    ld l,(iy+T_PTR)
        ld h,(iy+T_PTR+1)

; next: one command (HL = the stream in page 1). 00h-7Fh go to the track's handler (set by
; play) with A = the byte: a write handler (00h-3Fh) or cgrp for the common track. (A channel
; track has no 40h-7Fh; a broken stream is not checked for.)
next:   ld a,(hl)
        inc hl
        cp 80h
hjp:    jp c,0
        cp 0E0h
        jp nc,ctrl
        cp 90h
        jp c,key
        jr z,sccw
        halt                    ; a broken stream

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

; 00h-7Fh (common track, A = the byte): 0pppnnnn. The handlers' offsets (D, E) are 0 there.
cgrp:   ld c,a
        and 0Fh
        inc a
        ld b,a
        ld a,c
        rrca
        rrca
        and 1Ch
        ld (cgjp+1),a
cgjp:   jp ctab

; 80h-8Fh: key. YM2608 28h = slots << 4 | the channel's code.
key:    and 0Fh
        rlca
        rlca
        rlca
        rlca
        or (iy+T_KEY)           ; the channel's code
        ld c,a
        ld a,28h
        out (OPNA0),a
        ld a,c
        out (OPNA0+1),a
        jp next

; ---- write handlers: B = pairs, HL = the first register, D/E = the track's offsets ----
; YM2608: 17 master clocks from register to data, 83 (37 T) from data to the next register.
; Register -> data here: LD A,(HL) + INC HL = 15 T; data -> next register: DJNZ, LD, INC, ADD = 34 T
; plus the OUT's own cycles before its I/O (the simulator checks every write).
hfm0:   inc a                   ; B = pairs
        ld b,a
hfm0l:  ld a,(hl)
        inc hl
        add a,e
        out (OPNA0),a
        ld a,(hl)
        inc hl
        out (OPNA0+1),a
        djnz hfm0l
        jp next
hfm1:   inc a                   ; B = pairs
        ld b,a
hfm1l:  ld a,(hl)
        inc hl
        add a,e
        out (OPNA1),a
        ld a,(hl)
        inc hl
        out (OPNA1+1),a
        djnz hfm1l
        jp next
; YM2608 SSG: tone registers (0, 1) + 2 x channel, volume (8) + channel
hssg:   inc a                   ; B = pairs
        ld b,a
hssgl:  ld a,(hl)
        inc hl
        cp 8
        jr nc,hss1
        add a,d
        jr hss2
hss1:   add a,e
hss2:   out (OPNA0),a
        ld a,(hl)
        inc hl
        out (OPNA0+1),a
        djnz hssgl
        jp next
; MSX PSG: the same on A0h/A1h
hpsg:   inc a                   ; B = pairs
        ld b,a
hpsgl:  ld a,(hl)
        inc hl
        cp 8
        jr nc,hps1
        add a,d
        jr hps2
hps1:   add a,e
hps2:   out (PSGP),a
        ld a,(hl)
        inc hl
        out (PSGP+1),a
        djnz hpsgl
        jp next
; MSX-MUSIC: register + channel. YM2413: 12 clocks after the register, 84 after the data:
; two EX (SP),HL and a NOP pad the loop to 34 + 40 + 5 = 79 T plus the OUT's cycles.
hopl:   inc a                   ; B = pairs
        ld b,a
hopll:  ld a,(hl)
        inc hl
        add a,e
        out (OPLLP),a
        ld a,(hl)
        inc hl
        out (OPLLP+1),a
        ex (sp),hl
        ex (sp),hl
        nop
        nop
        djnz hopll
        jp next
; SCC+ (B800h + register): waveform (00h-1Fh) + 32 x channel, frequency (A0h, A1h) + 2 x
; channel, volume (AAh) + channel (= D / 2); absolute registers in the common track (D = E = 0)
; SCC+ channel track: the register from the channel's table (D = its page: SCCT + 256 x channel)
hsccc:  inc a                   ; B = pairs
        ld b,a
hscl:   ld e,(hl)
        inc hl
        ld a,(de)
        ld (hsc7+1),a
        ld a,(hl)
        inc hl
hsc7:   ld (0B800h),a
        djnz hscl
        jp next
hsccp:  inc a                   ; B = pairs
        ld b,a
hsccpl: ld a,(hl)
        inc hl
        cp 0A0h
        jr c,hsp1
        cp 0AAh
        jr c,hsp2
        ld c,a
        ld a,d
        rrca
        add a,c
        jr hsp3
hsp2:   add a,d
        jr hsp3
hsp1:   add a,e
hsp3:   ld (hsp4+1),a
        ld a,(hl)
        inc hl
hsp4:   ld (0B800h),a
        djnz hsccpl
        jp next
; SCC: waveforms 00h-7Fh at 9800h+, the fifth (80h-9Fh) has no place (left out), A0h-AFh at
; 9880h+, C0h at 98E0h
hscc0:  ld de,0                 ; (the common track)
        jr hsccl
hscc:   inc a                   ; B = pairs
        ld b,a
hsccl:  ld a,(hl)
        inc hl
        cp 0A0h
        jr c,hsc1
        cp 0AAh
        jr c,hsc2
        ld c,a
        ld a,d
        rrca
        add a,c
        jr hsc3
hsc2:   add a,d
        jr hsc3
hsc1:   add a,e
        cp 80h
        jr c,hsc5
        inc hl                  ; the fifth waveform: skip the value
        djnz hsccl
        jp next
hsc3:   cp 0C0h
        jr nc,hsc6
        sub 20h                 ; A0h-AFh -> 80h-8Fh
        jr hsc5
hsc6:   add a,20h               ; C0h -> E0h
hsc5:   ld (hsc4+1),a
        ld a,(hl)
        inc hl
hsc4:   ld (09800h),a
        djnz hsccl
        jp next

; ---- control commands (A = the command, HL = after it) ----
ctrl:   cp 0F0h
        jr c,cwait
        jr z,cwait2
        cp 0F6h
        jr z,cwait3
        cp 0F1h
        jp z,cref
        cp 0F2h
        jp z,cjump
        cp 0F3h
        jr z,cend
        cp 0F4h
        jr z,cgoto
        cp 0F5h
        jr z,cseg
        cp 0F7h
        jr z,cmode
        halt                    ; a broken stream

cmode:  ld a,(hl)               ; F7h mm: 27h = mm | 2Ah
        inc hl
        and 0C0h
        ld (mode27),a
        ld c,a
        ld a,27h
        out (OPNA0),a
        ld a,c
        or 2Ah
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
        ld a,1
        ld (ended),a
cend1:  ld (iy+T_WH),0FFh
        xor a
        jr save

cwait:  sub 0DFh                ; E0h-EFh: 1..16 ticks
cw0:    ld c,a
        ld (iy+T_WH),0
        jr unw
cwait2: ld a,(hl)               ; F0h nn: nn+1 ticks (0 = 256)
        inc hl
        inc a
        jr cw0
cwait3: ld a,(hl)               ; F6h ll hh: hhll+1 ticks = (ll+1) + 256 x hh
        inc hl
        inc a
        ld c,a
        ld a,(hl)
        inc hl
        ld (iy+T_WH),a

; unw (C = the wait): the frame is a unit of the innermost reference; a reference whose units
; are all played returns to after its F1h, and that return is a unit of the one around it.
unw:    ld a,(iy+T_SP)
        cp T_STK
        jr z,save0
        dec (iy+T_U)
        jr nz,save0
        dec a                   ; close it: its entry (blocks are 32-byte aligned)
        add a,iyl
        ld l,a
        ld a,iyh
        ld h,a
        ld a,(hl)               ; the outer reference's units left
        ld (iy+T_U),a
        dec hl
        ld d,(hl)
        dec hl
        ld e,(hl)               ; DE = its return address
        dec hl
        ld a,l                  ; the entry's offset: the stack's new top
        and 1Fh
        ld (iy+T_SP),a
        ld a,(hl)               ; its segment
        call map
        ex de,hl
        jr unw
save0:  ld a,c
save:   ld (iy+T_PTR),l         ; A = the wait (0 = 256); T_WH = rounds (set by the wait)
        ld (iy+T_PTR+1),h
sseg:   jr sseg1                ; the host makes it JR ins for a stream of one segment
sseg1:  ld c,a
        ld a,(seg)
        ld (iy+T_SEG),a
        ld a,c

; ins: the track at IY into slot (now + A) mod 256
ins:    ld hl,now
        add a,(hl)
        ld (iy+T_SLOT),a
        ld l,a
        ld h,(iy+T_PG)
        ld a,(iy+T_BIT)
        or (hl)
        ld (hl),a
        ret

cref:   push de                 ; (the track's offsets)
        ld b,(hl)               ; F1h ss ll hh cc: B = its segment
        inc hl
        ld e,(hl)
        inc hl
        ld a,(hl)
        or 40h                  ; (page 1)
        ld d,a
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
        inc hl
        ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        ld a,(iy+T_U)           ; the outer reference's units left, kept
        ld (hl),a
        ld a,l
        inc a
        and 1Fh
        ld (iy+T_SP),a
        ld a,c
        inc a                   ; cc + 1 (0 counts 256)
        ld (iy+T_U),a
        ld a,b
        call map
        pop hl
        pop de
        jp next

; cjump: F2h (common track): the song's loop. Every track leaves its slot and goes to its loop
; position, coming D ticks from now (loop table); D = 0: now (the common track plays on, the
; others join this tick's bits in mbuf).
cjump:  ld a,(loops)
        inc a
        ld (loops),a
        push hl
        ld ix,LOOPT
        ld iy,TRK
        ld a,(ntrk)
        ld b,a
cj1:    push bc
        ld l,(iy+T_SLOT)        ; out of its slot
        ld h,(iy+T_PG)
        ld a,(iy+T_BIT)
        cpl
        and (hl)
        ld (hl),a
        ld a,(iy+T_COM)         ; and out of this tick's bits (a track due now would play its old frame)
        or a
        jr nz,cj7
        call mbit
        cpl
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
        ld a,(ix+3)
        call ins                ; D ticks on
        jr cj3
cj2:    ld a,(iy+T_COM)         ; D = 0
        or a
        jr nz,cj3               ; (the common track: below)
        call mbit               ; join this tick: its bit in mbuf
        or (hl)
        ld (hl),a
cj3:    ld de,6
        add ix,de
        ld de,32
        add iy,de
        pop bc
        djnz cj1
        pop hl
        ld iy,TRK               ; the common track
        ld a,(LOOPT+5)
        or a
        jr z,cj5
        ld l,(iy+T_PTR)         ; D = 0: it plays its loop frame now
        ld h,(iy+T_PTR+1)
        ld a,(iy+T_SEG)
        call map
        ld de,0
        jp next
cj5:    ret                     ; (it is in its slot already)

; mbit: -> HL = the track's byte in mbuf, A = its bit there
mbit:   ld a,(iy+T_K)
        ld hl,mbuf
        add a,l
        ld l,a
        ld a,(iy+T_BIT)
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

; the common track's ports (4 bytes each, page aligned)
        org 0C500h
ctab:   jp hpsgl
        nop
        jp hfm0l
        nop
        jp hfm1l
        nop
        jp hopll
        nop
csccv:  jp hscc0                ; the host makes it hsccpl for an SCC+
        nop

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
now:    db 0                    ; the tick (low byte): the wheel slot
mbuf:   ds 4                    ; this tick's track bits
nbyte:  db 1                    ; bytes of track bits: (tracks + 7) / 8
