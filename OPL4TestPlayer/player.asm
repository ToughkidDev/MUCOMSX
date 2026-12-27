; =============================================================================
; OPL4 test player: the core of a Z80 player for #opl4 stream MUBs (msPs 0101; 0100 too)
; and for the stream MUBs of OPL4 MML songs, with their rows of other chips (msPs 0102:
; write groups for the YM2608, ports 4 and 5, and MSX-MUSIC, port 6)
;
; This is the routine the timing test ran (test/sim.py). It is not a whole MSX
; program: it plays a stream that is already in memory, one call per OPL4
; timer-1 interrupt. Loading the file, finding the MoonSound and the SCC,
; putting the samples into the OPL4's RAM, hooking the interrupt and stopping
; are the host program's work (SPEC.TXT, section 7). So is loading a 0102 file's ADPCM block
; into the YM2608's RAM and stopping the YM2608's timers (SPEC.TXT, section 7.10).
; OPNA0/OPNA1 below are the YM2608 cartridge's I/O address as MucoMSX's own player writes it
; (MUBPLAY v1.6.0, read in its binary: 14h register and 15h data, 16h and 17h for port 1).
; That player waits for the busy flag (16h, bit 7) before a register; this routine counts
; cycles instead (a Z80 at 3.58 MHz). Neither was run on the cartridge here.
;
; Format: docs/OPL4_STREAM_MUB.TXT. Assembler: Pasmo 0.5.3
;   pasmo --bin player.asm player.bin player.sym
; LDMASK (below) chooses whether a wave number write is followed by a wait for
; the OPL4's LD bit before the next wave register write (0FFh, the default) or
; not (00h, the faster variant the test also measured):
;   pasmo --equ NOLDWAIT=1 --bin player.asm player_noldwait.bin
; OPNABUSY chooses how a YM2608 write waits: by counting cycles (the default: a Z80 at 3.58 MHz,
; as tested) or by reading the chip's busy flag before every register, as MUBPLAY does (16h,
; bit 7), which holds on a faster CPU too. That variant also counts the YM2413's waits (a chip
; without a flag to read) for a Z80 of up to 7.16 MHz:
;   pasmo --equ OPNABUSY=1 --bin player.asm player_opnabusy.bin
;   pasmo --equ OPNABUSY=1 --equ DOSPLAY=1 --bin player.asm player_dos.bin
; DOSPLAY is the variant inside MUBOPL4.COM (msxdos/): the stream's mapper segments come from
; a table (segtab) and need not follow each other, F2h ends the song after lmax rounds (0: never),
; port 7 has a handler more (psccd: an SCC+ song on a plain SCC), the counted waits hold for a Z80
; of up to 8.06 MHz, and the variables lie right behind the code. The other variants stay as they were.
; The host's helpers for a 0102 file (loading the ADPCM block into the YM2608's RAM, finding the
; YM2608, and making the player pass over the writes of a chip that is not there) are in
; opnaload.asm, a file of its own: the player's binaries do not hold them.
;
; Memory, as the test set it up:
;   0C000h-0C277h  this code          (page 3; the slots at 0C000h must be page aligned)
;   0D000h-0D01Eh  the variables      (page 3)
;   4000h-7FFFh    the stream's current 16 KB segment (page 1, mapper port FDh)
;   8000h-BFFFh    the SCC cartridge   (page 2, its slot selected all the time)
;
; Entry points:
;   irq   - call on every OPL4 timer-1 interrupt; every D-th call plays a tick
;   tick  - one tick; call it once before the timer runs to play tick 0 (the
;           chips' setup) and, in VSYNC mode (header flag bit 4), once a frame
;   start - call once right after starting the timer (after tick 0)
; Both return with RET. They change AF, BC, DE, HL (not IX, IY, the shadow
; registers). They use at most 6 bytes of stack. The code changes itself
; (next writes the slot's address into its JP), so it must be in RAM.
; =============================================================================

        IF DEFINED NOLDWAIT      ; pasmo --equ NOLDWAIT=1 ...
LDMASK  equ 00h                 ; don't wait for LD
        ELSE
LDMASK  equ 0FFh                ; wait for LD after a wave number (as tested)
        ENDIF

OPLFM0  equ 0C4h                ; OPL4 FM bank 0: C4h register (and status when read), C5h data
OPLFM1  equ 0C6h                ; OPL4 FM bank 1: C6h register, C7h data
OPLWAV  equ 7Eh                 ; OPL4 wave: 7Eh register, 7Fh data
PSGP    equ 0A0h                ; PSG: A0h register, A1h data
OPNA0   equ 14h                 ; YM2608 port 0: register, data at +1 (the Makoto's I/O address, as MUBPLAY writes it)
OPNA1   equ 16h                 ; YM2608 port 1: register, data at +1 (the same)
OPLLP   equ 7Ch                 ; MSX-MUSIC: 7Ch register, 7Dh data
MAPPER1 equ 0FDh                ; memory mapper, page 1 (4000h-7FFFh)

        org 0C000h

; -----------------------------------------------------------------------------
; The write group slots, one per port (16 bytes each, from 0C000h: next jumps
; to slots + port * 16 with B = 2 x pairs (the bytes) and HL at the first
; register). Ports 0, 1 and 3 are written right here: OUTI writes (HL) to port C
; and counts B down, and C goes between the register port
; and the data port (one above it); the second OUTI of a pair sets Z when B
; reaches 0. No BUSY check: on a 3.58 MHz Z80 the next OUT comes later than the
; OPL4's busy time (1.7 us FM, 2.6 us wave); the test checked every write.
; -----------------------------------------------------------------------------
slots:
        ld c,OPLFM0+1           ; port 0: OPL4 FM bank 0 (C4h register, C5h data)
fm0l:   dec c
        outi
        inc c
        outi
        jr nz,fm0l
        jp next
        ds slots+16-$
        ld c,OPLFM1+1           ; port 1: OPL4 FM bank 1 (C6h, C7h)
fm1l:   dec c
        outi
        inc c
        outi
        jr nz,fm1l
        jp next
        ds slots+32-$
        jp pwave                ; port 2: OPL4 wave
        ds slots+48-$
        ld c,PSGP+1             ; port 3: PSG (A0h, A1h)
psgl:   dec c
        outi
        inc c
        outi
        jr nz,psgl
        jp next
        ds slots+64-$
        jp popna0               ; port 4: YM2608 port 0 (msPs 0102)
        ds slots+80-$
        jp popna1               ; port 5: YM2608 port 1 (msPs 0102)
        ds slots+96-$
        jp popll                ; port 6: MSX-MUSIC (msPs 0102)
        ds slots+112-$
sccslot:
        jp pscc                 ; port 7: SCC. The host makes it JP psccp for an SCC+ (header flag bit 3)
        ds slots+128-$
        halt                    ; ports 8 to 0Dh (reserved)
        ds slots+144-$
        halt
        ds slots+160-$
        halt
        ds slots+176-$
        halt
        ds slots+192-$
        halt
        ds slots+208-$
        halt
        ds slots+224-$

; -----------------------------------------------------------------------------
; irq: one OPL4 timer-1 interrupt. Resets the timer flags (FM register 04h =
; 80h: this clears the IRQ, the timer keeps running), counts the interrupt off,
; and every D-th one plays a tick. dcount is set again after the tick, so that
; a D the tick changed (F4h) counts from the next tick on. The interrupt just
; before a tick (with D = 1 the tick's own, after it) writes the timer value a
; F6h left (wpend): the timer takes it at its next overflow, so every interval
; of the next tick runs with it.
; -----------------------------------------------------------------------------
irq:    ld a,4
        out (OPLFM0),a
        ld a,80h
        out (OPLFM0+1),a
        ld hl,dcount
        dec (hl)
        jr z,irqt
        ld a,(hl)
        dec a
        ret nz                  ; not the interrupt before a tick
        jr wpend
irqt:   call tick
        ld a,(div)
        ld (dcount),a
        dec a
        ret nz

; wpend: FM register 02h = the value of the last F6h, once.
wpend:  ld hl,pflag
        ld a,(hl)
        or a
        ret z
        ld (hl),0
        ld a,2
        out (OPLFM0),a
        ld a,(pend)
        out (OPLFM0+1),a
        ret

; start: call once right after the host starts the timer (after tick 0): with
; D = 1 the next interrupt is already a tick, so tick 0's F6h is written now.
start:  ld a,(dcount)
        dec a
        ret nz
        jr wpend

; -----------------------------------------------------------------------------
; tick: counts the wait down; when it reaches 0, plays the next frame.
; -----------------------------------------------------------------------------
tick:   ld hl,(wait)
        dec hl
        ld (wait),hl
        ld a,h
        or l
        ret nz
        ld hl,(ptr)             ; HL = the stream (in page 1) from here on

; next: one command. 00h-DFh is a write group (port in the high nibble, pairs-1
; in the low nibble), E0h-FFh a control command. A write group jumps to the
; port's 16-byte slot in the block at 0C000h (slot = port * 16), with B = the
; group's bytes (2 x pairs).
next:   ld a,(hl)
        inc hl
        cp 0E0h
        jp nc,ctrl
        ld c,a
        and 0F0h
        ld (slot+1),a           ; the slot's low byte (the block is page aligned)
        ld a,c
        and 0Fh
        inc a
        add a,a
        ld b,a                  ; B = bytes (2..32)
slot:   jp slots

; port 2: OPL4 wave. Writing a wave number (registers 08h-1Fh) starts the load
; of the wave's header (about 300 us, status bit 1 = LD). With LDMASK = 0FFh
; the player remembers that (ldwait) and, before its next wave register write,
; reads the status (port C4h) until LD is 0. FM, PSG and SCC writes go on
; meanwhile.
pwave:  srl b                   ; B = pairs
        ld a,(ldwait)
        ld e,a                  ; E = ldwait while the group lasts
pwl:    ld a,e
        or a
        jr z,pw1
ldpoll: in a,(OPLFM0)
        and 2
        jr nz,ldpoll
pw1:    ld a,(hl)
        inc hl
        out (OPLWAV),a
        ld c,a
        ld a,(hl)
        inc hl
        out (OPLWAV+1),a
        ld a,c
        sub 8
        cp 18h
        sbc a,a                 ; A = FFh when the register was 08h..1Fh
        and LDMASK
        ld e,a
        djnz pwl
        ld (ldwait),a           ; (A = E)
        jp next

; port 7: SCC. The stream's register numbers are the SCC+'s (00h-9Fh five
; waveforms, A0h-A9h frequencies, AAh-AEh volumes, AFh enable, C0h deformation).
psccp:  srl b                   ; SCC+ (header flag bit 3): B800h + register.
        ld c,b
        ld b,0                  ; BC = pairs; LDI copies the value and counts BC
        ld d,0B8h               ; down (P/V = 0 when it reaches 0)
psccp1: ld e,(hl)
        inc hl
        ldi
        jp pe,psccp1
        jp next

pscc:   srl b                   ; SCC: 00h-7Fh at 9800h+, A0h-AFh at 9880h+, C0h at 98E0h
psc1:   ld a,(hl)
        inc hl                  ; (80h-9Fh, the fifth waveform, has no place: see SPEC.TXT 7.6)
        cp 0A0h
        jr c,ps1
        cp 0C0h
        jr nc,ps2
        sub 20h
        jr ps1
ps2:    add a,20h
ps1:    ld e,a
        ld d,98h
        ld a,(hl)
        inc hl
        ld (de),a
        djnz psc1
        jp next

        IF DEFINED DOSPLAY
psccd:  srl b                   ; an SCC+ song on a plain SCC: as pscc, and the fifth waveform
pscd1:  ld a,(hl)               ; (80h-9Fh) is left out: channel 5 sounds with the fourth's
        inc hl
        cp 80h
        jr c,pscd3
        cp 0A0h
        jr c,pscd4
        cp 0C0h
        jr nc,pscd2
        sub 20h
        jr pscd3
pscd2:  add a,20h
pscd3:  ld e,a
        ld d,98h
        ld a,(hl)
        ld (de),a
pscd4:  inc hl
        djnz pscd1
        jp next
        ENDIF

;  YM2608 (msPs 0102): 17 of its master clocks (7.9872 MHz; 2.1 us, 8 T) from register to
;  data, 83 (10.4 us, 38 T) from data to the next register, and 576 (72 us, 259 T) after
;  the rhythm key (port 0's register 10h) before the next register, on either port.
;  Register -> data here: CP, LD A,(HL), INC HL = 23 T before the OUT; data -> next
;  register: JR, DEC B, DEC B, JR, LD A,(HL), INC HL = 46 T (M1 waits counted). After
;  the rhythm key the loop at prhy adds 12 x 18 T. The simulator checks every write.
        IF DEFINED OPNABUSY      ; pasmo --equ OPNABUSY=1 ...
;  The busy flag instead of the counted cycles: bit 7 of the status read on port 1 (as
;  MUBPLAY reads it), before every register. Register -> data is CP, LD A,(HL), INC HL
;  before the OUT (17 clocks needed: 8 T at 3.58 MHz, 16 T at 7.16 MHz; 23 T here).
;  Whether the flag stays up for the 576 clocks after the rhythm key was not found out,
;  so that wait is still counted: 26 x 18 T, enough at 7.16 MHz (the simulator's status
;  drops after the 83 clocks of any other write, and its check still wants the 576).
popna0: in a,(OPNA1)
        rlca
        jr c,popna0
        ld a,(hl)
        inc hl
        out (OPNA0),a
        cp 10h
        ld a,(hl)
        inc hl
        out (OPNA0+1),a
        jr z,prhy
pop0n:  dec b
        dec b
        jr nz,popna0
        jp next
        IF DEFINED DOSPLAY
prhy:   ld a,33                 ; (8.06 MHz)
        ELSE
prhy:   ld a,26
        ENDIF
prhy1:  dec a
        jr nz,prhy1
        jr pop0n
popna1: in a,(OPNA1)
        rlca
        jr c,popna1
        ld a,(hl)
        inc hl
        out (OPNA1),a
        ld a,(hl)
        inc hl
        out (OPNA1+1),a
        dec b
        dec b
        jr nz,popna1
        jp next
        ELSE
popna0: ld a,(hl)
        inc hl
        out (OPNA0),a
        cp 10h                  ; (Z stays to the JR: LD, INC HL and OUT change no flag)
        ld a,(hl)
        inc hl
        out (OPNA0+1),a
        jr z,prhy
pop0n:  dec b
        dec b
        jr nz,popna0
        jp next
prhy:   ld a,12
prhy1:  dec a
        jr nz,prhy1
        jr pop0n
popna1: ld a,(hl)
        inc hl
        out (OPNA1),a
        ld a,(hl)
        inc hl
        out (OPNA1+1),a
        dec b
        dec b
        jr nz,popna1
        jp next
        ENDIF
;  YM2413: 12 of its clocks (3.58 MHz, the Z80's) from register to data, 84 from data to
;  the next register: the two EX (SP),HL and two NOP pad the loop to 88 T.
        IF DEFINED OPNABUSY
;  The YM2413 has no flag to read, so the variant for a faster CPU counts for a Z80 of up to
;  7.16 MHz, where the chip's 12 and 84 clocks are 24 and 168 T: two NOP before the data
;  (34 T from OUT to OUT) and a loop of 7 x 18 T after it (187 T to the next register).
popll:  ld a,(hl)
        inc hl
        out (OPLLP),a
        nop
        nop
        ld a,(hl)
        inc hl
        out (OPLLP+1),a
        IF DEFINED DOSPLAY
        ld a,8                  ; (8.06 MHz)
        ELSE
        ld a,7
        ENDIF
popll1: dec a
        jr nz,popll1
        dec b
        dec b
        jr nz,popll
        jp next
        ELSE
popll:  ld a,(hl)
        inc hl
        out (OPLLP),a
        ld a,(hl)
        inc hl
        out (OPLLP+1),a
        ex (sp),hl
        ex (sp),hl
        nop
        nop
        dec b
        dec b
        jr nz,popll
        jp next
        ENDIF

pbad:   halt                    ; a reserved port or command: the stream is broken

; -----------------------------------------------------------------------------
; Control commands (A = the command byte, HL = the byte after it)
; -----------------------------------------------------------------------------
ctrl:   cp 0F0h
        jp c,cwait              ; E0h-EFh
        jp z,cwait2             ; F0h nn
        cp 0F2h
        jp c,ccall              ; F1h ss ll hh cc
        jp z,cjump              ; F2h ss ll hh
        cp 0F4h
        jp c,cend               ; F3h
        jp z,ctempo             ; F4h tt dd
        cp 0F6h
        jr z,cnext
        cp 0F5h
        jp nz,pbad
        ld a,(seg)              ; F5h: go on at the start of the next segment
        inc a
        call map1
        ld hl,4000h
        jp next

cend:   dec hl                  ; F3h: the end. Stays on the F3h; wait = FFFFh;
        ld de,0FFFFh            ; ended = 1 for the host to see (and stop)
        ld (wait),de
        ld (ptr),hl
        ld a,1
        ld (ended),a
        ret

cnext:  ld a,(hl)               ; F6h tt: FM register 02h = tt at the interrupt
        inc hl                  ; before the next tick (wpend)
        ld (pend),a
        ld a,1
        ld (pflag),a
        jp next

ctempo: ld a,2                  ; F4h tt dd: timer 1 = tt (FM register 02h),
        out (OPLFM0),a          ; dd interrupts make a tick from the next tick on
        ld a,(hl)
        inc hl
        out (OPLFM0+1),a
        ld a,(hl)
        inc hl
        ld (div),a
        jp next

cjump:
        IF DEFINED DOSPLAY
        ld a,(lmax)             ; the round the host wants the song to end with?
        or a
        jr z,cjump1
        ld c,a
        ld a,(loops)
        inc a
        cp c
        jr c,cjump1
        ld (loops),a
        jr cend                 ; then F2h is the end, as F3h
cjump1:
        ENDIF
        ld a,(hl)               ; F2h ss ll hh: the song's loop. The frame goes on
        inc hl                  ; at the loop point in this same tick.
        ld e,(hl)
        inc hl
        ld d,(hl)
        push de
        call map
        pop hl
        ld de,4000h
        add hl,de
        ld a,(loops)            ; counted for the host (fade-out after n loops)
        inc a
        ld (loops),a
        jp next

ccall:  ld a,(hl)               ; F1h ss ll hh cc: play cc+1 units at (ss, hhll),
        inc hl                  ; then come back here
        ld e,(hl)
        inc hl
        ld d,(hl)
        inc hl
        ld c,(hl)
        inc hl
        push de                 ; the target address
        ex de,hl                ; DE = the return address
        ld b,a                  ; B = the target segment
        ld hl,(stkp)            ; the new entry: segment, return address (2), units left
        ld a,(seg)
        ld (hl),a
        inc hl
        ld (hl),e
        inc hl
        ld (hl),d
        inc hl
        ld a,c
        inc a                   ; cc + 1 (cc = FFh gives 0, which counts 256)
        ld (hl),a
        inc hl
        ld (stkp),hl
        ld a,b
        call map
        pop hl
        ld de,4000h
        add hl,de
        jp next

cwait:  sub 0DFh                ; E0h-EFh: the frame ends, next one 1..16 ticks on
        ld e,a
        ld d,0
        jr frame
cwait2: ld e,(hl)               ; F0h nn: the frame ends, next one nn+1 ticks on
        inc hl
        ld d,0
        inc de
frame:  ld (wait),de

; unw: a frame is a unit. Count it off the innermost reference; a reference
; whose units are all played returns to after its F1h, and that return is in
; turn one unit of the reference around it. (stk must not cross a 256-byte
; boundary: the empty test compares the low byte of stkp only.)
unw:    ld a,(stkp)
        cp stk and 0FFh
        jr z,done               ; no reference open
        ld de,(stkp)
        dec de                  ; DE = the innermost entry's units left
        ld a,(de)
        dec a
        ld (de),a
        jr nz,done
        ex de,hl                ; close it: HL = its units left
        dec hl
        ld d,(hl)
        dec hl
        ld e,(hl)               ; DE = its return address
        dec hl
        ld (stkp),hl            ; HL = the entry, now free
        ld a,(hl)
        ex de,hl                ; HL = the return address (in page 1)
        call map
        jr unw
done:   ld (ptr),hl
        ret

; map: segment A of the stream into page 1. Changes A, C. Does nothing when
; that segment is there already (seg): the host keeps page 1 as the player left
; it between calls (SPEC.TXT, section 7.2).
map:    ld c,a
        ld a,(seg)
        cp c
        ret z
        ld a,c
map1:   ld (seg),a              ; map1: A is not the segment there now (F5h)
        IF DEFINED DOSPLAY
        push hl
        ld hl,segtab            ; (the table does not cross a 256-byte boundary)
        add a,l
        ld l,a
        ld a,(hl)
        pop hl
        ELSE
        ld c,a
        ld a,(base)
        add a,c
        ENDIF
        out (MAPPER1),a
        ret

; -----------------------------------------------------------------------------
; Variables. The host sets them before the first call (SPEC.TXT, section 5).
; -----------------------------------------------------------------------------
        IF DEFINED DOSPLAY
        org 0C300h
        ELSE
        org 0D000h
        ENDIF
wait:   dw 1                    ; ticks until the next frame (1: the next call plays)
ptr:    dw 4000h                ; where the next frame starts (in page 1)
seg:    db 0                    ; the stream segment in page 1
base:   db 0                    ; the mapper segment that holds stream segment 0
dcount: db 1                    ; interrupts left before the next tick
div:    db 1                    ; D: interrupts a tick (header 0Bh, then F4h)
ldwait: db 0                    ; nonzero: a wave number was written, wait for LD
ended:  db 0                    ; 1 after F3h
pflag:  db 0                    ; 1: an F6h value waits to be written (pend)
pend:   db 0                    ; that value (FM register 02h)
loops:  db 0                    ; F2h passed (the song's loops)
stkp:   dw stk                  ; the next free entry of stk (stk: no reference open)
stk:    ds 16                   ; 4 entries: segment, return address (2), units left
        IF DEFINED DOSPLAY
lmax:   db 0                    ; the song ends at its lmax-th F2h (0: never)
segtab: ds 64                   ; the mapper segment of each stream segment
        ENDIF
