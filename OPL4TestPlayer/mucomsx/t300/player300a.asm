; =============================================================================
; #mucomsx track player with decode-ahead (msPs 0300, prototype)
; docs/MUCOMSX_GAME_BGM_DESIGN.TXT, section 8.4
;
; The tracks are decoded ahead into a ring buffer, one record a tick; the interrupt only
; writes the records to the chips. One call a frame (screen mode, 60 Hz): vsync plays
; the ticks that are due (the timer-B length of each tick, from the song's 26h writes),
; then decodes ahead within what is left of its budget. A tick that is due and not yet
; decoded is decoded at once.
;
; Record:  NB (the timer-B value the tick's length counts with), then groups, then 00h.
; Group:   ccc nnnnn, channel, then nnnnn+1 pairs (register relative to the channel, value)
;          ccc: 1 YM2608 port 0 (+ channel), 2 YM2608 port 1 (+ channel), 3 YM2608 SSG
;          (tone + 2 x channel, volume + channel), 4 PSG (the same), 5 MSX-MUSIC (+ channel),
;          6 SCC (waveform + 32 x channel, frequency + 2 x channel, volume + channel),
;          7 the YM2608's 27h mode: one value byte follows (no channel, no pairs)
;          FFh: the record goes on at the start of the buffer
; The track stream is msPs 0300 (player300.asm describes its commands).
;
; Entry points: start (tick 0 decoded and played, then the buffer filled; not timed),
; vsync (one frame). The host sets the variables and the track blocks (sim300a.py).
; OPNA0/OPNA1 are placeholders: the Makoto's I/O address is to be checked.
; Assembler: Pasmo 0.5.3.  pasmo --bin player300a.asm player300a.bin player300a.sym
; =============================================================================

OPNA0   equ 14h                 ; YM2608 port 0: register, data at +1 (placeholder)
OPNA1   equ 16h                 ; YM2608 port 1 (placeholder)
OPLLP   equ 7Ch                 ; MSX-MUSIC: 7Ch register, 7Dh data
PSGP    equ 0A0h                ; PSG: A0h register, A1h data
MAPPER1 equ 0FDh                ; memory mapper, page 1
TRK     equ 0D100h              ; track blocks, 32 bytes each (up to 32), 32-byte aligned
T_WAIT  equ 0                   ; 1: wait (0 = 256)
T_PC    equ 1                   ; 1: the track's group code << 5
T_C     equ 2                   ; 1: its channel
T_KEY   equ 5                   ; 1: FM: the channel's code in 28h
T_PTR   equ 6                   ; 2: the next frame (page 1 address)
T_SEG   equ 8                   ; 1: its stream segment
T_COM   equ 9                   ; 1: 1 for the common track
T_SP    equ 10                  ; 1: reference stack: bytes used (0, 4, 8, 12, 16)
T_STK   equ 11                  ; 16: 4 entries (segment, return address, units left)
T_WH    equ 27                  ; 1: wait, high part
LOOPT   equ 0D500h              ; loop table: 6 bytes a track (address, segment, wait low, high, -)
BUF     equ 0E000h              ; the ring buffer
BUFEND  equ 0F000h              ; (4 KB)
RMAX    equ 1100                ; room a record may need (the header's most writes a tick x 2 + groups)
KT      equ 400                 ; decode cost estimate: a tick (the track scan)
KF      equ 450                 ; a track frame

        org 0C000h

; =============================================================================
; vsync: one frame. acc counts in timer-B steps x 256: + FRSTEP a frame (16.683 ms =
; 57.836 steps); a tick is due when acc >= (256 - NB) x 256.
; =============================================================================
vsync:  ld hl,(acc)
        ld de,(frstep)
        add hl,de
        ld (acc),hl
        ld hl,0
        ld (pcost),hl
vs1:    ld a,(ahead)
        or a
        jr nz,vs2
        ld a,(dend)             ; nothing decoded: is a tick due by the decoder's NB?
        or a
        jr nz,vs9               ; the song has ended
        ld a,(nbcur)
        call due
        jr c,vs9
        call dtick              ; due and not decoded: decode it now
        ld a,(ahead)
        or a
        jr z,vs9
vs2:    ld hl,(rp)              ; the next record's NB
        ld a,(hl)
        cp 0FFh
        jr nz,vs3
        ld hl,BUF               ; (a record never starts with FFh but the wrap mark may sit there)
        ld (rp),hl
        ld a,(hl)
vs3:    call due
        jr c,vs9
        ld (acc),hl             ; (due returned acc - length)
        call prec               ; play it
        ld hl,ahead
        dec (hl)
        ld hl,ticks
        inc (hl)
        jr vs1
vs9:    ld hl,(budget)          ; decode ahead within the rest of the budget
        ld de,(pcost)
        or a
        sbc hl,de
        ret c
        ret z
        ld (dleft),hl
vs10:   ld a,(dend)
        or a
        ret nz
        ld a,(ahead)
        cp 250
        ret nc
        call room
        ret c                   ; the buffer is full
        ld hl,0
        ld (cost),hl
        call dtick
        ld hl,(dleft)
        ld de,(cost)
        or a
        sbc hl,de
        ret c
        ret z
        ld (dleft),hl
        jr vs10

; due: A = NB. -> NC and HL = acc - (256 - NB) x 256 when the tick is due; C when not.
due:    neg                     ; 256 - NB (0 = 256)
        ld d,a
        ld e,0
        ld hl,(acc)
        or a
        jr nz,due1
        ld a,h                  ; 256 steps: due when acc >= 65536 never (16 bits): treat as 255
        cp 0FFh
        ccf
        ret
due1:   sbc hl,de
        ret

; prec: play the record at rp
prec:   ld hl,(rp)
        ld (prp),hl
        inc hl                  ; (its NB)
pr1:    ld a,(hl)
        inc hl
        or a
        jr z,pr9
        cp 0FFh
        jr nz,pr2
        ld hl,BUF
        jr pr1
pr2:    ld b,a
        and 1Fh
        inc a
        ld c,a                  ; C = pairs
        ld a,b
        and 0E0h
        cp 0E0h
        jr z,prm                ; 7: mode
        rlca
        rlca
        rlca                    ; code 1..6
        push hl
        add a,a
        ld hl,ptab-2
        add a,l
        ld l,a
        jr nc,pr3
        inc h
pr3:    ld a,(hl)
        inc hl
        ld h,(hl)
        ld l,a
        ld (pjp+1),hl
        pop hl
        ld b,c                  ; B = pairs
        ld c,(hl)               ; C = the channel
        inc hl
pjp:    jp 0
pr9:    ld (rp),hl
        ld de,(prp)             ; the interrupt's own cost for the decode budget: 100 + 40 x bytes
        or a
        sbc hl,de
        jr nc,pr10
        ld de,BUFEND-BUF        ; (the record wrapped)
        add hl,de
pr10:   add hl,hl
        add hl,hl
        add hl,hl               ; x 8
        ld d,h
        ld e,l
        add hl,hl
        add hl,hl               ; x 32
        add hl,de               ; x 40
        ld de,100
        add hl,de
        ld de,(pcost)
        add hl,de
        ld (pcost),hl
        ret
prm:    ld a,27h                ; 7: 27h = mode | 2Ah
        out (OPNA0),a
        ld a,(hl)
        inc hl
        ld (mode27),a
        or 2Ah
        nop
        out (OPNA0+1),a
        jr pr1
ptab:   dw pfm0, pfm1, pssg, ppsg, popl
psccv:  dw psccp                ; the host makes it pscc for an SCC (not SCC+)

; ---- the interrupt's write handlers: B = pairs, C = channel, HL = the pairs ----
pfm0:   ld a,(hl)
        inc hl
        add a,c
        out (OPNA0),a
        ld a,(hl)
        inc hl
        out (OPNA0+1),a
        djnz pfm0
        jp pr1
pfm1:   ld a,(hl)
        inc hl
        add a,c
        out (OPNA1),a
        ld a,(hl)
        inc hl
        out (OPNA1+1),a
        djnz pfm1
        jp pr1
pssg:   ld a,c                  ; tone + 2 x channel, volume + channel
        add a,a
        ld d,a
        ld e,c
pss0:   ld a,(hl)
        inc hl
        cp 8
        jr nc,pss1
        add a,d
        jr pss2
pss1:   add a,e
pss2:   out (OPNA0),a
        ld a,(hl)
        inc hl
        out (OPNA0+1),a
        djnz pss0
        jp pr1
ppsg:   ld a,c
        add a,a
        ld d,a
        ld e,c
pps0:   ld a,(hl)
        inc hl
        cp 8
        jr nc,pps1
        add a,d
        jr pps2
pps1:   add a,e
pps2:   out (PSGP),a
        ld a,(hl)
        inc hl
        out (PSGP+1),a
        djnz pps0
        jp pr1
popl:   ld a,(hl)
        inc hl
        add a,c
        out (OPLLP),a
        ld a,(hl)
        inc hl
        out (OPLLP+1),a
        ex (sp),hl
        ex (sp),hl
        nop
        nop
        djnz popl
        jp pr1
; SCC+ (B800h + register): waveform + 32 x channel, frequency + 2 x channel, volume + channel
psccp:  ld a,c
        add a,a
        ld d,a                  ; D = 2 x channel
        rrca
        rrca
        rrca
        rrca                    ; (2c << 4 = 32c)
        ld e,a                  ; E = 32 x channel
psp0:   ld a,(hl)
        inc hl
        cp 0A0h
        jr c,psp1
        cp 0AAh
        jr c,psp2
        add a,c
        jr psp3
psp2:   add a,d
        jr psp3
psp1:   add a,e
psp3:   ld (psp4+1),a
        ld a,(hl)
        inc hl
psp4:   ld (0B800h),a
        djnz psp0
        jp pr1
; SCC: waveforms 00h-7Fh at 9800h+, the fifth left out, A0h-AFh at 9880h+, C0h at 98E0h
pscc:   ld a,c
        add a,a
        ld d,a
        rrca
        rrca
        rrca
        rrca
        ld e,a
psc0:   ld a,(hl)
        inc hl
        cp 0A0h
        jr c,psc1
        cp 0AAh
        jr c,psc2
        add a,c
        jr psc3
psc2:   add a,d
        jr psc3
psc1:   add a,e
        cp 80h
        jr c,psc5
        inc hl
        djnz psc0
        jp pr1
psc3:   cp 0C0h
        jr nc,psc6
        sub 20h
        jr psc5
psc6:   add a,20h
psc5:   ld (psc4+1),a
        ld a,(hl)
        inc hl
psc4:   ld (09800h),a
        djnz psc0
        jp pr1

; =============================================================================
; start: tick 0 decoded and played, then the buffer filled (the host calls it before
; the song starts; it is not part of any frame)
; =============================================================================
start:  call dtick
        call prec
        ld hl,ahead
        dec (hl)
st1:    ld a,(dend)
        or a
        ret nz
        ld a,(ahead)
        cp 250
        ret nc
        call room
        ret c
        call dtick
        jr st1

; room: -> NC when a record of RMAX bytes fits at wp (wrapping to BUF when needed), C when
; the buffer is full
room:   ld hl,(wp)
        ld de,(rp)
        or a
        sbc hl,de
        jr c,rm2                ; wp < rp
        ld hl,BUFEND            ; wp >= rp: room to the end?
        ld de,(wp)
        or a
        sbc hl,de
        ld de,RMAX
        sbc hl,de
        ret nc                  ; NC: fits before the end
        ld hl,(rp)              ; wrap: is there room at the start?
        ld de,BUF+RMAX+1
        or a
        sbc hl,de
        ret c                   ; no: full
        ld hl,(wp)
        ld (hl),0FFh
        ld hl,BUF
        ld (wp),hl
        or a
        ret
rm2:    ld hl,(rp)
        ld de,(wp)
        or a
        sbc hl,de
        ld de,RMAX+1
        sbc hl,de
        ret                     ; C: full

; =============================================================================
; dtick: decode one tick into a record at wp
; =============================================================================
dtick:  ld hl,(wp)
        ld (dw0),hl
        ld a,(nbcur)
        ld (hl),a
        inc hl
        ld (wp),hl
        xor a
        ld (nframes),a
        ld hl,0
        ld (lgh),hl             ; no group to extend yet
        ld hl,TRK
        ld a,(ntrk)
        ld b,a
        ld de,32
tl:     dec (hl)
        jr z,tz
tn:     add hl,de
        djnz tl
        ld hl,(wp)              ; the record ends
        ld (hl),0
        inc hl
        ld (wp),hl
        ld hl,ahead
        inc (hl)
        ld de,(dw0)             ; cost: KT + KF x frames + KB x bytes (fitted to the simulator)
        ld hl,(wp)
        or a
        sbc hl,de
        jr nc,dt1
        ld de,BUFEND-BUF
        add hl,de
dt1:    add hl,hl
        add hl,hl
        add hl,hl
        add hl,hl               ; bytes x 16 (KB)
        ld de,(cost)
        add hl,de
        ld de,KT
        add hl,de
        ld a,(nframes)
        or a
        jr z,dt3
        ld b,a
        ld de,KF
dt2:    add hl,de
        djnz dt2
dt3:    ld (cost),hl
        ret
tz:     push hl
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
        call play
        ld hl,(cur)
        ld (hl),a
        pop bc
        ld de,32
        jr tn

; play: the track's next frame into the record. HL = its block. -> A = its next wait.
play:   ld a,(nframes)
        inc a
        ld (nframes),a
        inc hl
        ld a,(hl)
        ld (ecode),a
        inc hl
        ld a,(hl)
        ld (echan),a
        inc hl
        inc hl
        inc hl
        ld a,(hl)
        ld (kcode),a
        inc hl
        ld c,(hl)
        inc hl
        ld b,(hl)
        inc hl
        ld a,(hl)
        call map
        inc hl
        ld a,(hl)               ; T_COM: the common track's commands
        ld (iscom),a
        ld h,b
        ld l,c

next:   ld a,(hl)
        inc hl
        cp 80h
        jr nc,next1
        ld c,a
        ld a,(iscom)
        or a
        ld a,c
        jr nz,cgrp
        cp 40h
        jr c,grp
        halt
next1:  cp 90h
        jr c,key
        jp ctrl

grp:    inc a
        ld b,a                  ; B = pairs
        call emit
        jr next

; 00h-7Fh (common track): 0pppnnnn, absolute registers (channel 0)
cgrp:   ld c,a
        and 0Fh
        inc a
        ld b,a
        ld a,c
        rrca
        rrca
        rrca
        rrca
        and 7                   ; ppp: PSG, YM2608 0, YM2608 1, MSX-MUSIC, SCC
        push hl
        ld hl,ccode
        add a,l
        ld l,a
        jr nc,cg1
        inc h
cg1:    ld a,(hl)
        pop hl
        ld c,a
        ld a,(ecode)
        push af
        ld a,(echan)
        push af
        ld a,c
        ld (ecode),a
        xor a
        ld (echan),a
        ld a,c
        cp 1 shl 5
        jr nz,cg3
        push hl                 ; YM2608 port 0: the timer-B value (26h) for the records' NB
        push bc
cg2:    ld a,(hl)
        inc hl
        inc hl
        cp 26h
        jr nz,cg4
        dec hl
        ld a,(hl)
        inc hl
        ld (nbnext),a
        ld a,1
        ld (nbset),a
cg4:    djnz cg2
        pop bc
        pop hl
cg3:    call emit
        pop af
        ld (echan),a
        pop af
        ld (ecode),a
        jr next
ccode:  db 4 shl 5, 1 shl 5, 2 shl 5, 5 shl 5, 6 shl 5

; 80h-8Fh: key: YM2608 28h = slots << 4 | the channel's code. On port 0 tracks it joins the
; track's group (register 28h - channel: the interrupt adds the channel back)
key:    and 0Fh
        rlca
        rlca
        rlca
        rlca
        ld c,a
        ld a,(kcode)
        or c
        ld (kbuf+1),a
        ld a,(ecode)
        cp 1 shl 5
        jr nz,key2
        ld a,(echan)
        ld c,a
        ld a,28h
        sub c
        ld (kbuf),a
        push hl
        ld hl,kbuf
        ld b,1
        call emit
        pop hl
        jp next
key2:   ld a,28h                ; port 1 track: a port 0 group of its own
        ld (kbuf),a
        ld a,(ecode)
        push af
        ld a,(echan)
        push af
        ld a,1 shl 5
        ld (ecode),a
        xor a
        ld (echan),a
        push hl
        ld hl,kbuf
        ld b,1
        call emit
        pop hl
        pop af
        ld (echan),a
        pop af
        ld (ecode),a
        jp next

; emit: B pairs at HL into the record, HL after them. The pairs join the last group when it has
; the same code and channel and room (32 pairs at most); else a new group.
emit:   push hl
        ld hl,(lgh)
        ld a,h
        or a
        jr z,em3                ; no group in this record yet
        ld a,(ecode)
        ld c,a
        ld a,(hl)
        and 0E0h
        cp c
        jr nz,em3
        inc hl
        ld a,(echan)
        cp (hl)
        dec hl
        jr nz,em3
        ld a,(hl)
        and 1Fh
        add a,b                 ; pairs - 1 + new
        cp 32
        jr nc,em3
        ld c,a
        ld a,(hl)
        and 0E0h
        or c
        ld (hl),a               ; the group grows
        pop hl
        jr em4
em3:    pop hl                  ; a new group (B <= 32 here: stream groups are split below)
        ld a,b
        cp 33
        jr c,em5
        push bc
        ld b,32
        call emit
        pop bc
        ld a,b
        sub 32
        ld b,a
        jr emit
em5:    ld de,(wp)
        ld (lgh),de
        ld a,b
        dec a
        ld c,a
        ld a,(ecode)
        or c
        ld (de),a
        inc de
        ld a,(echan)
        ld (de),a
        inc de
        ld (wp),de
em4:    ld de,(wp)              ; the pairs
        ld c,b
        ld b,0
        sla c
        rl b
        ldir
        ld (wp),de
        ret

; ---- control commands ----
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
        halt

cmode:  ld a,(hl)               ; F7h mm
        inc hl
        and 0C0h
        push hl
        ld hl,0
        ld (lgh),hl
        ld hl,(wp)
        ld (hl),7 shl 5
        inc hl
        ld (hl),a
        inc hl
        ld (wp),hl
        pop hl
        jp next

cseg:   ld a,(seg)
        inc a
        call map
        ld hl,4000h
        jp next

cend:   dec hl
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
        ld (dend),a             ; decoding has ended
cend1:  ld a,0FFh
        ld (wh),a
        xor a
        jr save

cwait:  sub 0DFh
        jr cw0
cwait2: ld a,(hl)
        inc hl
        inc a
cw0:    ld c,a
        xor a
        ld (wh),a
        ld a,c
        jr unw
cwait3: ld a,(hl)
        inc hl
        inc a
        ld c,a
        ld a,(hl)
        inc hl
        ld (wh),a
        ld a,c

unw:    ld c,a
unw1:   push hl
        ld hl,(cur)
        ld a,l
        add a,T_SP
        ld l,a
        ld a,(hl)
        or a
        jr z,unwx
        add a,l
        ld l,a
        dec (hl)
        jr nz,unwx
        dec hl
        ld d,(hl)
        dec hl
        ld e,(hl)
        dec hl
        ld b,(hl)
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
save:   ld c,a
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
        ld a,(nbset)            ; a 26h write in this frame: the next records count with it
        or a
        jr z,sv1
        xor a
        ld (nbset),a
        ld a,(nbnext)
        ld (nbcur),a
sv1:    ld a,c
        ret

cref:   ld a,(hl)
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld c,(hl)
        inc hl
        push de
        ld b,a
        ex de,hl
        ld hl,(cur)
        ld a,l
        add a,T_SP
        ld l,a
        ld a,(hl)
        add a,4
        ld (hl),a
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
        inc a
        ld (hl),a
        ld a,b
        call map
        pop hl
        ld de,4000h
        add hl,de
        jp next

cjump:  ld a,(loops)            ; F2h (common track): the song's loop
        inc a
        ld (loops),a
        ld hl,TRK
        ld de,LOOPT
        ld a,(ntrk)
        ld b,a
cj1:    push hl
        ld a,(de)
        inc de
        inc hl
        inc hl
        inc hl
        inc hl
        inc hl
        inc hl
        ld (hl),a
        inc hl
        ld a,(de)
        inc de
        ld (hl),a
        inc hl
        ld a,(de)
        inc de
        ld (hl),a
        inc hl
        inc hl
        ld (hl),0
        pop hl
        ld a,(de)
        inc de
        ld (hl),a
        push hl
        ld a,l
        add a,T_WH
        ld l,a
        ld a,(de)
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
        ld hl,(cur)
        ld a,(hl)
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
        ld a,l
        add a,T_PTR
        ld l,a
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld a,(hl)
        call map
        ex de,hl
        jp next
cj3:    dec a
        ret
cj4:    push hl
        ld a,l
        add a,T_WH
        ld l,a
        dec (hl)
        pop hl
        xor a
        ret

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

; ---- variables ----
        org 0D000h
ntrk:   db 0
seg:    db 0
base:   db 0
dend:   db 0                    ; 1 when the decoder has met the common track's end
loops:  db 0
mode27: db 0
kcode:  db 0
cur:    dw 0
wh:     db 0
ecode:  db 0                    ; the playing track's group code << 5
echan:  db 0                    ; its channel
nbcur:  db 0                    ; the timer-B value the next decoded tick counts with
nbnext: db 0
nbset:  db 0
wp:     dw BUF                  ; the decoder writes here
rp:     dw BUF                  ; the interrupt reads here
ahead:  db 0                    ; records decoded and not played
ticks:  db 0                    ; records played (low byte)
acc:    dw 0                    ; time, timer-B steps x 256
frstep: dw 14806                ; one frame (16.683 ms = 57.836 steps) x 256
budget: dw 10500                ; the frame's budget (estimate units ~ T-states)
pcost:  dw 0
cost:   dw 0
dleft:  dw 0
prp:    dw 0
dw0:    dw 0
nframes: db 0
lgh:    dw 0                    ; the last group's header in this record (0: none)
kbuf:   ds 2
iscom:  db 0
