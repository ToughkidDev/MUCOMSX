; =============================================================================
; OPL4 test player: the core of a Z80 player for #opl4 stream MUBs (msPs 0100)
;
; This is the routine the timing test ran (test/sim.py). It is not a whole MSX
; program: it plays a stream that is already in memory, one call per OPL4
; timer-1 interrupt. Loading the file, finding the MoonSound and the SCC,
; putting the samples into the OPL4's RAM, hooking the interrupt and stopping
; are the host program's work (SPEC.TXT, section 7).
;
; Format: docs/OPL4_STREAM_MUB.TXT. Assembler: Pasmo 0.5.3
;   pasmo --bin player.asm player.bin player.sym
; LDMASK (below) chooses whether a wave number write is followed by a wait for
; the OPL4's LD bit before the next wave register write (0FFh, the default) or
; not (00h, the faster variant the test also measured):
;   pasmo --equ NOLDWAIT=1 --bin player.asm player_noldwait.bin
;
; Memory, as the test set it up:
;   0C000h-0C1C2h  this code          (page 3)
;   0D000h-0D01Bh  the variables      (page 3)
;   4000h-7FFFh    the stream's current 16 KB segment (page 1, mapper port FDh)
;   8000h-BFFFh    the SCC cartridge   (page 2, its slot selected all the time)
;
; Entry points:
;   irq   - call on every OPL4 timer-1 interrupt; every D-th call plays a tick
;   tick  - one tick; call it once before the timer runs to play tick 0 (the
;           chips' setup) and, in VSYNC mode (header flag bit 4), once a frame
; Both return with RET. They change AF, BC, DE, HL (not IX, IY, the shadow
; registers). They use at most 8 bytes of stack.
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
MAPPER1 equ 0FDh                ; memory mapper, page 1 (4000h-7FFFh)

        org 0C000h

; -----------------------------------------------------------------------------
; irq: one OPL4 timer-1 interrupt. Resets the timer flags (FM register 04h =
; 80h: this clears the IRQ, the timer keeps running), counts the interrupt off,
; and every D-th one plays a tick. dcount is set again after the tick, so that
; a D the tick changed (F4h) counts from the next tick on.
; -----------------------------------------------------------------------------
irq:    ld a,4
        out (OPLFM0),a
        ld a,80h
        out (OPLFM0+1),a
        ld hl,dcount
        dec (hl)
        ret nz
        call tick
        ld a,(div)
        ld (dcount),a
        ret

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
; in the low nibble), E0h-FFh a control command.
next:   ld a,(hl)
        inc hl
        cp 0E0h
        jp nc,ctrl
        ld c,a
        and 0Fh
        inc a
        ld b,a                  ; B = pairs (1..16)
        ld a,c
        rrca
        rrca
        rrca
        and 1Eh                 ; A = port * 2
        ld e,a
        ld d,0
        push hl
        ld hl,ports
        add hl,de
        ld a,(hl)
        inc hl
        ld h,(hl)
        ld l,a
        ex (sp),hl              ; the handler's address on the stack, HL = stream again
        ret                     ; jump to the handler

; Port handlers: B pairs of (register, value) at HL. Each ends with JP next.
; No BUSY check: on a 3.58 MHz Z80 the next OUT comes later than the OPL4's
; busy time (1.7 us FM, 2.6 us wave); the test checked every write.

pfm0:   ld a,(hl)               ; port 0: OPL4 FM bank 0
        inc hl
        out (OPLFM0),a
        ld a,(hl)
        inc hl
        out (OPLFM0+1),a
        djnz pfm0
        jp next

pfm1:   ld a,(hl)               ; port 1: OPL4 FM bank 1
        inc hl
        out (OPLFM1),a
        ld a,(hl)
        inc hl
        out (OPLFM1+1),a
        djnz pfm1
        jp next

ppsg:   ld a,(hl)               ; port 3: PSG
        inc hl
        out (PSGP),a
        ld a,(hl)
        inc hl
        out (PSGP+1),a
        djnz ppsg
        jp next

; port 2: OPL4 wave. Writing a wave number (registers 08h-1Fh) starts the load
; of the wave's header (about 300 us, status bit 1 = LD). With LDMASK = 0FFh
; the player remembers that (ldwait) and, before its next wave register write,
; reads the status (port C4h) until LD is 0. FM, PSG and SCC writes go on
; meanwhile.
pwave:  ld a,(ldwait)
        or a
        jr z,pw1
ldpoll: in a,(OPLFM0)
        and 2
        jr nz,ldpoll
        ld (ldwait),a           ; A = 0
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
        ld (ldwait),a
        djnz pwave
        jp next

; port 7: SCC. The stream's register numbers are the SCC+'s (00h-9Fh five
; waveforms, A0h-A9h frequencies, AAh-AEh volumes, AFh enable, C0h deformation).
psccp:  ld e,(hl)               ; SCC+ (header flag bit 3): B800h + register
        inc hl
        ld d,0B8h
        ld a,(hl)
        inc hl
        ld (de),a
        djnz psccp
        jp next

pscc:   ld a,(hl)               ; SCC: 00h-7Fh at 9800h+, A0h-AFh at 9880h+, C0h at 98E0h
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
        djnz pscc
        jp next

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
        cp 0F5h
        jp nz,pbad
        ld a,(seg)              ; F5h: go on at the start of the next segment
        inc a
        call map
        ld hl,4000h
        jp next

cend:   dec hl                  ; F3h: the end. Stays on the F3h; wait = FFFFh;
        ld de,0FFFFh            ; ended = 1 for the host to see (and stop)
        ld (wait),de
        ld (ptr),hl
        ld a,1
        ld (ended),a
        ret

ctempo: ld a,2                  ; F4h tt dd: timer 1 = tt (FM register 02h),
        out (OPLFM0),a          ; dd interrupts make a tick from the next tick on
        ld a,(hl)
        inc hl
        out (OPLFM0+1),a
        ld a,(hl)
        inc hl
        ld (div),a
        jp next

cjump:  ld a,(hl)               ; F2h ss ll hh: the song's loop. The frame goes on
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
        push af                 ; the target segment
        ld a,(depth)            ; DE = stk + depth * 4
        add a,a
        add a,a
        ld e,a
        ld d,0
        push hl
        ld hl,stk
        add hl,de
        ex de,hl
        pop hl
        ld a,(seg)              ; entry: segment, return address (2), units left
        ld (de),a
        inc de
        ld a,l
        ld (de),a
        inc de
        ld a,h
        ld (de),a
        inc de
        ld a,c
        inc a                   ; cc + 1 (cc = FFh gives 0, which counts 256)
        ld (de),a
        ld a,(depth)
        inc a
        ld (depth),a
        pop af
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
; turn one unit of the reference around it.
unw:    ld a,(depth)
        or a
        jr z,done
        dec a
        add a,a
        add a,a
        ld e,a
        ld d,0
        push hl
        ld hl,stk+3
        add hl,de
        dec (hl)
        pop hl                  ; (POP keeps the flags of DEC)
        jr nz,done
        ld hl,stk
        add hl,de
        ld a,(hl)
        inc hl
        ld e,(hl)
        inc hl
        ld d,(hl)
        push de
        call map
        pop hl
        ld a,(depth)
        dec a
        ld (depth),a
        jr unw
done:   ld (ptr),hl
        ret

; map: segment A of the stream into page 1. Changes A, C.
map:    ld (seg),a
        ld c,a
        ld a,(base)
        add a,c
        out (MAPPER1),a
        ret

; Port handlers by port number 0..15. The host puts psccp in entry 7 when the
; header's flag bit 3 (SCC+) is set.
ports:  dw pfm0, pfm1, pwave, ppsg, pbad, pbad, pbad, pscc
        dw pbad, pbad, pbad, pbad, pbad, pbad, pbad, pbad

; -----------------------------------------------------------------------------
; Variables. The host sets them before the first call (SPEC.TXT, section 5).
; -----------------------------------------------------------------------------
        org 0D000h
wait:   dw 1                    ; ticks until the next frame (1: the next call plays)
ptr:    dw 4000h                ; where the next frame starts (in page 1)
seg:    db 0                    ; the stream segment in page 1
base:   db 0                    ; the mapper segment that holds stream segment 0
depth:  db 0                    ; references open (0..4)
dcount: db 1                    ; interrupts left before the next tick
div:    db 1                    ; D: interrupts a tick (header 0Bh, then F4h)
ldwait: db 0                    ; nonzero: a wave number was written, wait for LD
ended:  db 0                    ; 1 after F3h
loops:  db 0                    ; F2h passed (the song's loops)
stk:    ds 16                   ; 4 entries: segment, return address (2), units left
