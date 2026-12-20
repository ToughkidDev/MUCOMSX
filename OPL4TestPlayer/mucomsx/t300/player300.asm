; =============================================================================
; #mucomsx track player (msPs 0300, prototype): docs/MUCOMSX_GAME_BGM_DESIGN.TXT
;
; One call of tick plays one tick: every track's wait counts down, and a track whose
; wait runs out plays its next frame. The common track (track 0) goes first, then the
; others in table order. A frame is write groups and short commands, ended by a wait.
;
;   00h-3Fh  n+1 pairs (register relative to the track's channel, value)
;   00h-7Fh  in the common track: 0pppnnnn, nnnn+1 pairs to port ppp (PSG, YM2608 0,
;            YM2608 1, MSX-MUSIC, SCC), absolute registers
;   80h-8Fh  FM track: key, YM2608 28h = (low nibble << 4) | the channel's code
;   E0h-EFh, F0h nn   the frame ends; the track's next frame comes 1-16 / nn+1 ticks on
;   F1h ss ll hh cc   reference: play cc+1 units at (ss, hhll), then come back (4 deep)
;   F6h ll hh         the frame ends; the next one hhll+1 ticks on (a long wait)
;   F2h               common track: the song's loop. Every track goes to its loop position
;                     with its loop wait (loop table, from the header)
;   F3h the track's end; F5h next segment
;   F7h mm            YM2608 27h mode bits (common track)
;
; Entry points: irqb (YM2608 timer-B interrupt: reset its flag, play a tick), tick.
; Both change AF, BC, DE, HL. The host sets the variables and the track blocks
; (see sim300.py, setup()).
; OPNA0/OPNA1 are placeholders: the Makoto's I/O address is to be checked.
; Assembler: Pasmo 0.5.3.  pasmo --bin player300.asm player300.bin player300.sym
; =============================================================================

OPNA0   equ 14h                 ; YM2608 port 0: register, data at +1 (placeholder)
OPNA1   equ 16h                 ; YM2608 port 1 (placeholder)
OPLLP   equ 7Ch                 ; MSX-MUSIC: 7Ch register, 7Dh data
PSGP    equ 0A0h                ; PSG: A0h register, A1h data
MAPPER1 equ 0FDh                ; memory mapper, page 1
TRK     equ 0D100h              ; track block (32 bytes, at 32-byte boundaries: offsets are added to the low byte only)
T_WAIT  equ 0                   ; 1: wait (0 = 256)
T_H     equ 1                   ; 2: the write handler
T_E     equ 3                   ; 1: offset in E (FM: channel mod 3, SSG/PSG/MSX-MUSIC: channel, SCC: 32 x channel)
T_D     equ 4                   ; 1: offset in D (SSG/PSG/SCC: 2 x channel)
T_KEY   equ 5                   ; 1: FM: the channel's code in 28h
T_PTR   equ 6                   ; 2: the next frame (page 1 address)
T_SEG   equ 8                   ; 1: its stream segment
T_COM   equ 9                   ; 1: 1 for the common track
T_SP    equ 10                  ; 1: reference stack: bytes used (0, 4, 8, 12, 16)
T_STK   equ 11                  ; 16: 4 entries (segment, return address, units left)
T_WH    equ 27                  ; 1: wait, high part (wait = low (1..256) + 256 x high)
LOOPT   equ 0D500h              ; loop table (after 32 track blocks): 6 bytes a track (address, segment, wait low, high, -)

        org 0C000h

; irqb: one YM2608 timer-B interrupt = one tick. Resets the timer-B flag first.
irqb:   ld a,27h
        out (OPNA0),a
        ld a,(mode27)
        or 2Ah
        out (OPNA0+1),a

; tick: count every track's wait down (the first byte of its block); a track whose wait
; reaches 0 plays a frame.
tick:   ld hl,TRK
        ld a,(ntrk)
        ld b,a
        ld de,32
tl:     dec (hl)
        jr z,tz
tn:     add hl,de
        djnz tl
        ret
tz:     push hl                 ; a long wait: 256 more ticks while the high part lasts
        ld a,l
        add a,T_WH
        ld l,a
        ld a,(hl)
        or a
        jr z,tz1
        dec (hl)
        pop hl
        jr tn
tz1:    pop hl
tp:     push bc
        ld (cur),hl
        call play               ; -> A = the wait
        ld hl,(cur)
        ld (hl),a
        pop bc
        ld de,32
        jr tn

; play: the track's next frame. HL = its block. -> A = its next wait.
play:   inc hl
        ld a,(hl)               ; the handler goes into the JP below
        ld (hjp+1),a
        inc hl
        ld a,(hl)
        ld (hjp+2),a
        inc hl
        ld e,(hl)               ; E, D: the offsets
        inc hl
        ld d,(hl)
        inc hl
        ld a,(hl)
        ld (kcode),a
        inc hl
        ld c,(hl)               ; BC: the frame
        inc hl
        ld b,(hl)
        inc hl
        inc hl
        ld a,(hl)               ; T_COM: the command loop of the common track
        ld (iscom),a
        dec hl
        ld a,(hl)               ; its segment
        ld hl,seg
        cp (hl)
        jr z,pl1
        ld (hl),a
        ld hl,base
        add a,(hl)
        out (MAPPER1),a
pl1:    ld h,b
        ld l,c

; next: one command (HL = the stream in page 1)
next:   ld a,(hl)
        inc hl
        cp 80h
        jr nc,next1
        ld c,a
        ld a,(iscom)
        or a
        jr nz,cgrp
        ld a,c
        cp 40h
        jr c,grp
        halt                    ; 40h-7Fh in a channel track: broken
next1:  cp 90h
        jp c,key
        jp ctrl

grp:    inc a
        ld b,a                  ; B = pairs
hjp:    jp 0                    ; the track's handler (set by play)

; 00h-7Fh (common track, C = the byte): 0pppnnnn. The handlers' offsets (D, E) are 0 there.
cgrp:   ld a,c
        and 0Fh
        inc a
        ld b,a                  ; B = pairs
        ld a,c
        rrca
        rrca                    ; ppp x 4 (bits 6-4 -> 4-2)
        and 1Ch
        ld (cgjp+1),a
cgjp:   jp ctab                 ; (ctab is page aligned: the low byte is ppp x 4)

; 80h-8Fh: key. YM2608 28h = slots << 4 | the channel's code.
key:    and 0Fh
        rlca
        rlca
        rlca
        rlca
        ld c,a
        ld a,28h
        out (OPNA0),a
        ld a,(kcode)
        or c
        out (OPNA0+1),a
        jp next

; ---- write handlers: B = pairs, HL = the first register, D/E = the track's offsets ----
; YM2608: 17 master clocks from register to data, 83 (37 T) from data to the next register.
; Register -> data here: LD A,(HL) + INC HL = 15 T; data -> next register: DJNZ, LD, INC, ADD = 34 T
; plus the OUT's own cycles before its I/O (the simulator checks every write).
hfm0:   ld a,(hl)
        inc hl
        add a,e
        out (OPNA0),a
        ld a,(hl)
        inc hl
        out (OPNA0+1),a
        djnz hfm0
        jp next
hfm1:   ld a,(hl)
        inc hl
        add a,e
        out (OPNA1),a
        ld a,(hl)
        inc hl
        out (OPNA1+1),a
        djnz hfm1
        jp next
; YM2608 SSG: tone registers (0, 1) + 2 x channel, volume (8) + channel
hssg:   ld a,(hl)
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
        djnz hssg
        jp next
; MSX PSG: the same on A0h/A1h
hpsg:   ld a,(hl)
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
        djnz hpsg
        jp next
; MSX-MUSIC: register + channel. YM2413: 12 clocks after the register, 84 after the data:
; two EX (SP),HL and a NOP pad the loop to 34 + 40 + 5 = 79 T plus the OUT's cycles.
hopl:   ld a,(hl)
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
        djnz hopl
        jp next
; SCC+ (B800h + register): waveform (00h-1Fh) + 32 x channel, frequency (A0h, A1h) + 2 x
; channel, volume (AAh) + channel (= D / 2); absolute registers in the common track (D = E = 0)
hsccp:  ld a,(hl)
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
        djnz hsccp
        jp next
; SCC: waveforms 00h-7Fh at 9800h+, the fifth (80h-9Fh) has no place (left out), A0h-AFh at
; 9880h+, C0h at 98E0h
hscc0:  ld d,0
        ld e,0
hscc:   ld a,(hl)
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
        djnz hscc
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
        djnz hscc
        jp next

; ---- control commands (A = the command, HL = after it) ----
ctrl:   cp 0F0h
        jr c,cwait
        jr z,cwait2
        cp 0F1h
        jp z,cref
        cp 0F2h
        jp z,cjump
        cp 0F3h
        jr z,cend
        cp 0F5h
        jr z,cseg
        cp 0F7h
        jr z,cmode
        cp 0F6h
        jr z,cwait3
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

cseg:   ld a,(seg)              ; F5h: the next segment
        inc a
        call map
        ld hl,4000h
        jp next

cend:   dec hl                  ; F3h: the track stays on its F3h, every 256 ticks
        push hl
        ld hl,(cur)
        ld a,l
        add a,T_COM
        ld l,a
        ld a,(hl)
        pop hl
        or a
        jr z,cend1
        ld a,1
        ld (ended),a
cend1:  ld a,0FFh               ; asleep (256 x 256 ticks, and again)
        ld (wh),a
        xor a
        jr save

cwait:  sub 0DFh                ; E0h-EFh: 1..16 ticks
        jr cw0
cwait2: ld a,(hl)               ; F0h nn: nn+1 ticks (0 = 256)
        inc hl
        inc a
cw0:    ld c,a
        xor a
        ld (wh),a
        ld a,c
        jr unw
cwait3: ld a,(hl)               ; F6h ll hh: hhll+1 ticks = (ll+1) + 256 x hh
        inc hl
        inc a
        ld c,a
        ld a,(hl)
        inc hl
        ld (wh),a
        ld a,c

; unw: the frame is a unit. Count it off the innermost reference; a reference whose units are
; all played returns to after its F1h, and that return is a unit of the reference around it.
unw:    ld c,a                  ; C = the wait
unw1:   push hl
        ld hl,(cur)
        ld a,l
        add a,T_SP
        ld l,a
        ld a,(hl)               ; bytes used
        or a
        jr z,unwx
        add a,l                 ; the innermost entry's units left: T_SP + used
        ld l,a
        dec (hl)
        jr nz,unwx
        dec hl                  ; close it
        ld d,(hl)
        dec hl
        ld e,(hl)               ; DE = its return address
        dec hl
        ld b,(hl)               ; B = its segment
        ld hl,(cur)
        ld a,l
        add a,T_SP
        ld l,a
        ld a,(hl)
        sub 4
        ld (hl),a
        ld a,b
        call map
        pop hl
        ex de,hl
        jr unw1
unwx:   pop hl
        ld a,c
save:   ld c,a                  ; the frame's position and segment into the block
        ex de,hl
        ld hl,(cur)
        ld a,l
        add a,T_PTR
        ld l,a
        ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        ld a,(seg)
        ld (hl),a
        ld a,l
        add a,T_WH-T_SEG
        ld l,a
        ld a,(wh)
        ld (hl),a
        ld a,c
        ret

cref:   ld a,(hl)               ; F1h ss ll hh cc
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld c,(hl)
        inc hl
        push de                 ; the target
        ld b,a                  ; B = its segment
        ex de,hl                ; DE = the return address
        ld hl,(cur)
        ld a,l
        add a,T_SP
        ld l,a
        ld a,(hl)
        add a,4
        ld (hl),a               ; the new entry: T_SP + used - 3 .. T_SP + used
        sub 3
        add a,l
        ld l,a
        ld a,(seg)
        ld (hl),a
        inc hl
        ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        ld a,c
        inc a                   ; cc + 1 (0 counts 256)
        ld (hl),a
        ld a,b
        call map
        pop hl
        ld de,4000h
        add hl,de
reld:   push hl                 ; the address work took D, E: the track's offsets again
        ld hl,(cur)
        inc hl
        inc hl
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        pop hl
        jp next

cjump:  ld a,(loops)            ; F2h (common track): the song's loop
        inc a
        ld (loops),a
        ld hl,TRK
        ld de,LOOPT
        ld a,(ntrk)
        ld b,a
cj1:    push hl
        ld a,(de)               ; address
        inc de
        inc hl
        inc hl
        inc hl
        inc hl
        inc hl
        inc hl                  ; T_PTR
        ld (hl),a
        inc hl
        ld a,(de)
        inc de
        ld (hl),a
        inc hl
        ld a,(de)               ; segment
        inc de
        ld (hl),a
        inc hl
        inc hl                  ; T_SP
        ld (hl),0
        pop hl
        ld a,(de)               ; wait low
        inc de
        ld (hl),a
        push hl
        ld a,l
        add a,T_WH
        ld l,a
        ld a,(de)               ; wait high
        inc de
        inc de
        ld (hl),a
        pop hl
        ld a,l
        add a,32
        ld l,a
        jr nc,cj2
        inc h
cj2:    djnz cj1
        ld hl,(cur)             ; the common track (track 0) has counted this tick already:
        ld a,(hl)               ; its wait one less; 1 = play its loop frame now
        cp 1
        jr nz,cj3
        push hl
        ld a,l
        add a,T_WH
        ld l,a
        ld a,(hl)
        pop hl
        or a
        jr nz,cj4
        ld a,l                  ; play now: its position and segment
        add a,T_PTR
        ld l,a
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld a,(hl)
        call map
        ex de,hl
        ld e,0
        ld d,0
        jp next
cj3:    dec a                   ; low 2..256 (0 = 256): one less
        ret
cj4:    push hl                 ; low 1, high > 0: 256 x high -> low 256, high - 1
        ld a,l
        add a,T_WH
        ld l,a
        dec (hl)
        pop hl
        xor a
        ret                     ; A = the common track's wait (its block is set)

; map: segment A into page 1 (no write when it is there). Changes A only.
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
ctab:   jp hpsg
        nop
        jp hfm0
        nop
        jp hfm1
        nop
        jp hopl
        nop
csccv:  jp hscc0                ; the host makes it hsccp for an SCC+
        nop

; ---- variables ----
        org 0D000h
ntrk:   db 0                    ; tracks
seg:    db 0                    ; the stream segment in page 1
base:   db 0                    ; the mapper segment of stream segment 0
ended:  db 0                    ; 1 when the common track ends
loops:  db 0                    ; the common track's loops
mode27: db 0                    ; the YM2608's 27h mode bits
kcode:  db 0                    ; the playing FM track's code in 28h
cur:    dw 0                    ; the playing track's block
wh:     db 0                    ; the wait's high part, for save
iscom:  db 0                    ; 1 while the common track plays
