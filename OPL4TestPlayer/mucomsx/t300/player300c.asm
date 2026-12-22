; =============================================================================
; #mucomsx one-track player (msPs 0300, prototype): docs/MUCOMSX_GAME_BGM_DESIGN.TXT 8.19
;
; For a file whose track count (14h) is 1: the common track alone, absolute registers. The same
; stream as player300.asm plays, without the wheel, the track blocks and the channel offsets.
; (More tracks: player300.asm.)
;
;   00h-7Fh  0pppnnnn, nnnn+1 pairs (register, value) to port ppp (PSG, YM2608 0, YM2608 1,
;            MSX-MUSIC, SCC)
;   90h rr v0..v31   a whole SCC waveform from register rr
;   E0h-EFh, F0h nn, F6h ll hh   the frame ends; the next comes 1-16 / nn+1 / hhll+1 ticks on
;   F1h ss ll hh cc  reference: cc+1 units at (ss, hhll), then back (4 deep)
;   F2h  the song's loop (loopa, loopg: from the header's loop entry)     F3h  the end
;   F4h ss ll hh  go on at (ss, hhll)     F5h  next segment     F7h mm  YM2608 27h mode bits
;
; Entry points: irqb (YM2608 timer-B interrupt: reset its flag, play a tick), tick.
; They change AF, BC, DE, HL. The host sets the variables (see sim300.py), and for a stream of one
; segment the first byte of map to RET (with segment 0 mapped), for an SCC (no SCC+) the two
; jumps csccv and csccw.
; OPNA0/OPNA1 are placeholders: the Makoto's I/O address is to be checked.
; Assembler: Pasmo 0.5.3.  pasmo --bin player300c.asm player300c.bin player300c.sym
; =============================================================================

OPNA0   equ 14h                 ; YM2608 port 0: register, data at +1 (placeholder)
OPNA1   equ 16h                 ; YM2608 port 1 (placeholder)
OPLLP   equ 7Ch                 ; MSX-MUSIC: 7Ch register, 7Dh data
PSGP    equ 0A0h                ; PSG: A0h register, A1h data
MAPPER1 equ 0FDh                ; memory mapper, page 1

        org 0C000h

; ---- groups to the PSG, MSX-MUSIC, SCC: 16 bytes a port, ppp x 16 (page aligned), B = pairs, HL = the
; first register. (YM2608: next.)
ctab:   ld c,PSGP+1             ; 0: PSG
cg0:    ld a,(hl)
        inc hl
        out (PSGP),a
        outi
        jp nz,cg0
        jp next
        ds ctab+48-$
        jp copl                 ; 3: MSX-MUSIC
        ds ctab+64-$
csccv:  jp csccp                ; 4: SCC+ (the host makes it cscc for an SCC)

; irqb: one YM2608 timer-B interrupt = one tick. Resets the timer-B flag first.
irqb:   ld a,27h
        out (OPNA0),a
        ld a,(mode27)
        or 2Ah
        out (OPNA0+1),a

tick:   ld hl,wait              ; ticks to the next frame: low byte (0 = 256), then rounds of 256
        dec (hl)
        ret nz
        inc l
        ld a,(hl)
        or a
        jr z,tk1
        dec (hl)
        ret
tk1:    ld hl,(ptr)

; next: one command (HL = the stream in page 1). A group's register: OUT (n),A; value: OUTI (B counts).
; YM2608: 17 master clocks from register to data (here 18 T = 40), 83 (37.2 T) from data to the next
; register (here JP 11 + LD 8 + INC 7 + OUT 12 = 38 T): no wait code is needed, and no less would do
; (the simulator checks every write).
next:   ld a,(hl)
        inc hl
        or a
        jp m,ctl
        cp 20h
        jr nc,nx2
        sub 0Fh                 ; 10h-1Fh: YM2608 port 0, 1-16 pairs
        jr c,nxpsg
        jr z,nxpsg
        ld b,a
        ld c,OPNA0+1
cg1:    ld a,(hl)
        inc hl
        out (OPNA0),a
        outi
        jp nz,cg1
        ld a,(hl)               ; (next, again)
        inc hl
        or a
        jp m,ctl
        cp 20h
        jr c,nx1
nx2:    sub 1Fh                 ; 20h-2Fh: YM2608 port 1
        cp 11h
        jr nc,nx3
        ld b,a
        ld c,OPNA1+1
cg2:    ld a,(hl)
        inc hl
        out (OPNA1),a
        outi
        jp nz,cg2
        ld a,(hl)               ; (next, again)
        inc hl
        or a
        jp m,ctl
        cp 20h
        jr nc,nx2
nx1:    sub 0Fh
        jr c,nxpsg
        jr z,nxpsg
        ld b,a
        ld c,OPNA0+1
        jp cg1

nxpsg:  add a,10h               ; 00h-0Fh: PSG, 1-16 pairs
        ld b,a
        jp ctab
nx3:    add a,1Fh               ; 30h-4Fh: MSX-MUSIC, SCC
        ld c,a
        and 0Fh
        inc a
        ld b,a
        ld a,c
        and 70h
        ld (cgjp+1),a
cgjp:   jp ctab

; the frame's end first: the most frequent of 80h-FFh
ctl:    cp 0E0h
        jr c,sccw0
        cp 0F0h
        jr nc,ext
        sub 0DFh                ; E0h-EFh: 1..16 ticks
        ld c,a
        ld b,0
fend:   ld (wait),bc
        ex de,hl                ; the frame is a unit of the innermost reference (u: its units left;
        ld hl,u                 ;  outside any it only counts round)
        dec (hl)
        jr z,close
fend2:  ld (ptr),de
        ret
sccw0:  jp sccw

; a reference whose units are all played returns to after its F1h, and that return is a unit of the
; one around it
close:  ld hl,(stk)
        ld a,l
        cp stack and 0FFh
        jr z,fend2              ; (outside any)
        dec l
        ld a,(hl)               ; the outer one's units left
        ld (u),a
        dec l
        ld d,(hl)
        dec l
        ld e,(hl)               ; DE = the return address
        dec l
        ld (stk),hl
        ld a,(seg)              ; its segment
        cp (hl)
        jr nz,close2
close1: ld hl,u
        dec (hl)
        jr z,close
        ld (ptr),de
        ret

close2: ld a,(hl)
        call map
        jr close1

ext:    jr z,wait2
        cp 0F1h
        jr z,cref
        cp 0F6h
        jr z,wait3
        cp 0F7h
        jp z,cmode
        cp 0F4h
        jp z,cgoto
        cp 0F2h
        jp z,cjump
        cp 0F5h
        jp z,cseg
        cp 0F3h
        jp z,cend
        halt                    ; a broken stream

wait2:  ld c,(hl)               ; F0h nn: nn+1 ticks
        inc hl
        inc c
        ld b,0
        jp fend
wait3:  ld c,(hl)               ; F6h ll hh: hhll+1 ticks = (ll+1) + 256 x hh
        inc hl
        inc c
        ld b,(hl)
        inc hl
        jp fend

cref:   ld b,(hl)               ; F1h ss ll hh cc: B = its segment
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        set 6,d                 ; (page 1) DE = the target
        inc hl
        ld c,(hl)
        inc hl
        push de
        ex de,hl                ; DE = the return address
        ld hl,(stk)
        ld a,(seg)
        ld (hl),a
        inc l
        cp b
        jr nz,cref2
cref1:  ld (hl),e
        inc l
        ld (hl),d
        inc l
        ld a,(u)                ; the outer one's units left, kept
        ld (hl),a
        inc l
        ld (stk),hl
        ld a,c
        inc a                   ; cc + 1 (0 counts 256)
        ld (u),a
        pop hl
        jp next
cref2:  push hl
        ld a,b
        call map
        pop hl
        jr cref1

cmode:  ld a,27h                ; F7h mm: 27h = mm | 2Ah
        out (OPNA0),a
        ld a,(hl)
        inc hl
        and 0C0h
        ld (mode27),a
        or 2Ah
        out (OPNA0+1),a
        jp next

cgoto:  ld a,(hl)               ; F4h ss ll hh: go on at (ss, hhll)
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        set 6,d                 ; (page 1)
        call map
        ex de,hl
        jp next

cseg:   ld a,(seg)              ; F5h: the next segment
        inc a
        call map
        ld hl,4000h
        jp next

cjump:  ld hl,loops             ; F2h: the loop position (this tick)
        inc (hl)
        ld hl,stack
        ld (stk),hl
        ld a,(loopg)
        call map
        ld hl,(loopa)
        jp next

cend:   dec hl                  ; F3h: it stays there, asleep (65,536 ticks)
        ld (ptr),hl
        ld hl,0FF00h
        ld (wait),hl
        ld a,1
        ld (ended),a
        ret

; map: segment A into page 1 (no write when it is there). Changes AF, HL. The host makes the
; first byte RET for a stream of one segment.
map:    ld hl,seg
        cp (hl)
        ret z
        ld (hl),a
        ld hl,base
        add a,(hl)
        out (MAPPER1),a
        ret

; 90h rr v0..v31: one SCC waveform, 32 LDI
sccw:   cp 90h
        jr nz,broken
        ld e,(hl)
        inc hl
csccw:  jp sccwp                ; the host makes it sccws for an SCC
sccwp:  ld d,0B8h               ; SCC+: B800h + register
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
        jp next
sccws:  ld d,98h                ; SCC: 9800h + register; the fifth waveform has no place
        bit 7,e
        jr z,sccwl
        ld bc,32
        add hl,bc
        jp next
broken: halt

; MSX-MUSIC. YM2413: 12 clocks after the register, 84 after the data (JP 11 + LD 8 + INC 7 + OUT 12
; = 38 T, and 47 T of nothing: 85)
copl:   ld c,OPLLP+1
copll:  ld a,(hl)
        inc hl
        out (OPLLP),a
        outi
        ld a,(mode27)           ; (14 T, flags kept)
        ld a,(mode27)
        ld a,(mode27)
        nop
        jp nz,copll
        jp next

; SCC+ (B800h + register): LDI; BC counts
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

; ---- variables ----
        org 0C2C0h                  ; (after the code)
wait:   db 1,0                  ; ticks to the next frame (1: it plays at tick 0; low byte 0 = 256), rounds of 256
ptr:    dw 4000h                ; the next frame (page 1 address; the track table's start)
u:      db 0                    ; units left in the innermost reference (0 = 256)
stk:    dw stack                ; the reference stack's top
stack:  ds 16                   ; 4 entries: segment, return address, the outer one's units left
seg:    db 0FFh                 ; the stream segment in page 1
base:   db 0                    ; the mapper segment of stream segment 0
loopa:  dw 4000h                ; the loop position: page 1 address, segment (the loop table's track 0)
loopg:  db 0
mode27: db 0                    ; the YM2608's 27h mode bits
ended:  db 0                    ; 1 when the track ends
loops:  db 0                    ; the song's loops
