; =============================================================================
; OPL4 test player: the host's helpers for a stream MUB with writes for other chips
; (msPs 0102). Not part of the tick routine (player.asm): the host calls these
; before it plays. Assembler: Pasmo 0.5.3
;   pasmo --bin opnaload.asm opnaload.bin opnaload.sym
;
;   opnaid - Z set when a YM2608 answers at OPNA0 (its register FFh reads 01h).
;            Changes AF.
;   adbeg  - the YM2608's ADPCM memory in write mode, from address 0. Call once,
;            before the block's first byte.
;   adput  - HL = the bytes, BC = how many (1 to 65535). The bytes go into the
;            ADPCM RAM after those of the call before. The host calls it for each
;            piece of the block (header 38h, 3Ch) it has in memory.
;   adend  - call once after the block's last byte.
;            adbeg, adput and adend change AF, BC, DE, HL.
;   drop   - A = a port of the stream (4 or 5: YM2608, 6: MSX-MUSIC, 7: SCC). From
;            then on the player passes over that port's write groups. For a chip
;            the machine does not have (drop 4 and 5 together). Changes AF, BC, DE, HL.
;
; The registers and their order are those of docs/OPL4_STREAM_MUB.TXT, section 3.5
; (what the driver writes when it loads a bank), all on the YM2608's port 1.
; Every register is written when the busy flag is down (status, bit 7), and after
; each byte of the block the routine waits for BRDY (bit 3 of the status read at
; OPNA1) before the next. Both waits give up after 256 reads, so a chip that
; never answers does not stop the program: call opnaid first and do not load
; when it finds none.
; The chip's interrupts must be off while the block goes in: every byte sets the
; BRDY flag, and with the flags let through (10h = 00h, as the driver writes) a
; cartridge that passes the chip's IRQ on holds the MSX's INT line down from then
; on. So the host loads with interrupts disabled from adbeg to adend, or writes
; 29h = 80h on port 0 first (the chip's IRQ enables off, six FM channels), as the
; WebMSX test host does. Seen in WebMSX (2026-12-27), whose Makoto cartridge
; passes the IRQ on: without it the program never came back from the first
; interrupt after adbeg. Not known for the real cartridge.
; Not run on the cartridge: test/loadsim.py runs it against a model of the
; chip's ADPCM memory (what MAME's and fmgen's emulation of it do with the same
; writes), and checks the memory against the block.
;
; NEXT and SLOTS are the player's addresses (player.sym: next, slots; the same in
; its three variants). test/loadsim.py checks them against the built player.
; =============================================================================

OPNA0   equ 14h                 ; YM2608 port 0: register, data at +1 (as player.asm)
OPNA1   equ 16h                 ; YM2608 port 1: register (status when read), data at +1
        IF DEFINED HELPNEXT     ; pasmo --equ HELPNEXT=...: next of another variant (msxdos/build.sh)
NEXT    equ HELPNEXT
        ELSE
NEXT    equ 0C124h              ; player.asm: next
        ENDIF
SLOTS   equ 0C000h              ; player.asm: slots (16 bytes a port)

        IF DEFINED HELPORG      ; pasmo --equ HELPORG=... puts the helpers elsewhere
        org HELPORG
        ELSE
        org 0C800h              ; free in the test's layout: after the player's code, before its variables
        ENDIF

opnaid: ld a,0FFh
        out (OPNA0),a
        nop
        nop
        in a,(OPNA0+1)
        cp 01h
        ret

adbeg:  ld hl,adtab
        ld c,14
adb1:   ld d,(hl)
        inc hl
        ld e,(hl)
        inc hl
        call wr1
        dec c
        jr nz,adb1
        ret

adput:  ld d,08h                ; the memory data register
adp1:   ld e,(hl)
        inc hl
        push bc
        call wr1
        ld b,0                  ; BRDY: the byte is in the RAM
adp2:   in a,(OPNA1)
        and 08h
        jr nz,adp3
        djnz adp2
adp3:   pop bc
        dec bc
        ld a,b
        or c
        jr nz,adp1
        ret

adend:  ld de,0000h             ; 00h = 00h
        call wr1
        ld de,1080h             ; 10h = 80h: the flags reset
;  D = register, E = value, to port 1, when the chip is not busy. Register to data:
;  NOP, LD A,E and the OUT = 22 T (17 of the chip's clocks are 8 T at 3.58 MHz, 16 T at 7.16).
wr1:    ld b,0
wr1w:   in a,(OPNA1)
        rlca
        jr nc,wr1g
        djnz wr1w
wr1g:   ld a,d
        out (OPNA1),a
        nop
        ld a,e
        out (OPNA1+1),a
        ret

adtab:  db 00h,20h, 00h,21h, 00h,00h, 10h,00h, 10h,80h, 00h,61h, 00h,68h
        db 01h,00h, 02h,00h, 03h,00h, 04h,0FFh, 05h,0FFh, 0Ch,0FFh, 0Dh,0FFh

;  The slot of port A becomes: HL past the group's bytes (B of them), then the next unit.
drop:   add a,a
        add a,a
        add a,a
        add a,a
        ld e,a
        ld d,SLOTS/256
        ld hl,skip
        ld bc,skipe-skip
        ldir
        ret
skip:   ld e,b
        ld d,0
        add hl,de
        jp NEXT
skipe:
