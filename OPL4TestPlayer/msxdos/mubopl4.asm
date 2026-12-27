; =============================================================================
; MUBOPL4.COM: plays a #opl4 stream MUB (msPs 0100, 0101, 0102; docs/OPL4_STREAM_MUB.TXT)
; under MSX-DOS 2 / Nextor on a MoonSound (OPL4). No Makoto (YM2608) is needed: a song of
; 0100 or 0101 never touches one, and a 0102 song's YM2608 rows are left out when there is none.
;
;   MUBOPL4 FILE[.MUB] [/Ln] [/T]     /Ln: n rounds of a repeating song (1; /L0, /L: for ever)
;                                     /T: load only
;
; Assembler: Pasmo 0.5.3, by build.sh. How it works: README.TXT.
;
; Memory while playing:
;   0100h-        this program (page 0; it must end below 4000h)
;   4000h-7FFFh   the stream's current segment (page 1, through the mapper)
;   8000h-BFFFh   the SCC cartridge (page 2), when the song has one; before that the file buffer
;   C000h-C35Fh   the player (player.asm, DOSPLAY) and its variables
;   C380h-        the interrupt hook (resident.asm)
;         -C600h  the stack
; The OPL4's timer 1 is the song's clock. Its interrupt comes in by H.KEYI; besides, the main loop
; reads the timer's flag itself, so a cartridge whose interrupt does not reach the CPU plays too.
; =============================================================================
        include "player.inc"
        include "resident.inc"
        include "help.inc"

BDOS    equ 5
RDSLT   equ 0Ch
WRSLT   equ 14h
CALSLT  equ 1Ch
ENASLT  equ 24h
CHGCPU  equ 180h                ; turbo R BIOS
GETCPU  equ 183h
RAMAD2  equ 0F342h
PUTPNT  equ 0F3F8h
GETPNT  equ 0F3FAh
EXPTBL  equ 0FCC1h
HKEYI   equ 0FD9Ah
EXTBIO  equ 0FFCAh
STACK   equ 0C600h
RESID   equ 0C380h
CORE    equ 0C000h
BUF     equ 8000h

        org 100h
        ld de,m_hello
        call print
        ld hl,(6)
        ld de,STACK
        or a
        sbc hl,de
        ld de,m_tpa
        jr nc,ok0
        ld c,9
        jp BDOS
ok0:    ld sp,STACK
        ld c,6Fh                ; DOS version
        call BDOS
        ld a,b
        cp 2
        jr nc,ok1
        ld de,m_dos2            ; (DOS 1 knows no return code either)
        call print
        jp 0
ok1:    call args
        call turbor
        ld de,aborted           ; a disk error's "Abort", Ctrl+C
        ld c,63h
        call BDOS

; --- the mapper support and the file ------------------------------------------
        xor a
        ld de,0402h
        call EXTBIO
        or a
        ld de,m_map
        jp z,fail
        ld de,maptab
        ld bc,48
        ldir
        call GETP1
        ld (oldp1),a
        ld a,1
        ld (havemap),a
        ld de,(fname)
        ld a,1                  ; read only
        ld c,43h
        call BDOS
        ld de,m_open
        jp nz,fail
        ld a,b
        ld (fh),a
        ld de,hdr
        ld hl,64
        call fread
        jp nz,badfile
        ld hl,hdr
        ld de,magic
        ld b,4
ck:     ld a,(de)
        cp (hl)
        jp nz,badfile
        inc hl
        inc de
        djnz ck
        ld b,3
ck1:    ld a,(de)               ; 010, then 0 to 2
        cp (hl)
        jp nz,badver
        inc hl
        inc de
        djnz ck1
        ld a,(hl)
        ld (ver),a
        sub '0'
        cp 3
        jp nc,badver
        ld a,(hdr+15h)
        dec a
        cp 64
        jp nc,badver

; --- the chips ----------------------------------------------------------------
        call findopl4
        ld de,m_opl4
        jp nz,fail
        call showtags
        ld a,(hdr+9)
        bit 5,a
        call nz,findscc
        ld a,(ver)
        cp '2'
        jr nz,chips
        ld a,(hdr+9)
        bit 3,a
        call nz,findopna
        ld a,(hdr+9)
        bit 4,a
        call nz,findopll
chips:

; --- the stream, into mapper segments -----------------------------------------
        ld hl,(hdr+18h)
        ld de,(hdr+1Ah)
        call fseek
        jp nz,rfail
        ld hl,(hdr+1Ch)
        ld (remain),hl
        ld hl,(hdr+1Eh)
        ld (remain+2),hl
sl:     xor a
        ld b,a
        call ALLSEG             ; a user segment of the primary mapper: freed when the program ends
        ld de,m_seg
        jp c,fail
        ld e,a
        ld hl,(iseg)
        ld h,0
        ld bc,segs
        add hl,bc
        ld (hl),e
        ld a,e
        call PUTP1
        call chunk
        ld de,4000h
        call fread
        jp nz,rfail
        ld hl,iseg
        inc (hl)
        ld a,(hdr+15h)
        cp (hl)
        jr nz,sl
        ld a,(oldp1)
        call PUTP1

; --- the samples, into the OPL4's RAM -----------------------------------------
        ld a,(hdr+8)
        bit 1,a
        jp z,nosmp
        call ramsize
        ld a,(hdr+27h)          ; the block's size in KB, up
        or a
        jr nz,small
        ld hl,(hdr+24h)
        ld a,(hdr+26h)
        ld de,3FFh
        add hl,de
        adc a,0
        ld l,h
        ld h,a
        srl h
        rr l
        srl h
        rr l
        ld (needkb),hl
        ex de,hl
        ld hl,(ramkb)
        or a
        sbc hl,de
        jr nc,smfit
small:  ld a,1
        ld (errsaid),a
        ld de,m_small
        call print
        ld de,m_need
        call print
        ld hl,(needkb)
        call dec16
        ld de,m_found
        call print
        ld hl,(ramkb)
        call dec16
        ld de,m_kb
        jp fail
smfit:  ld hl,(hdr+20h)
        ld de,(hdr+22h)
        call fseek
        jp nz,rfail
        ld hl,(hdr+24h)
        ld (remain),hl
        ld hl,(hdr+26h)
        ld (remain+2),hl
        call pieces
        ld de,m_wave
        ld (pmsg),de
        ld h,20h                ; from 200000h
        call wavmem
sm:     call percent
        call left
        jr z,smend
        call chunk
        push hl
        ld de,BUF
        call fread
        pop bc
        jp nz,rfail
        ld a,6
        out (7Eh),a
        ld hl,BUF
        ld a,c                  ; BC bytes: B' = C, D = pages
        or a
        ld a,b
        jr z,sm1
        inc a
sm1:    ld d,a
        ld b,c
        ld c,7Fh
smo:    otir                    ; (23 T a byte: 2.8 us at 8 MHz, the OPL4 wants 0.8)
        dec d
        jr nz,smo
        jr sm
smend:  call wavrun
        call crlf
nosmp:

; --- msPs 0102: the YM2608's ADPCM block --------------------------------------
        ld a,(opnaon)
        or a
        jr z,noad
        ld hl,(hdr+3Ch)
        ld (remain),hl
        ld hl,(hdr+3Eh)
        ld (remain+2),hl
        call left
        jr z,noad
        ld hl,(hdr+38h)
        ld de,(hdr+3Ah)
        call fseek
        jp nz,rfail
        call pieces
        ld de,m_pcm
        ld (pmsg),de
        ld a,29h                ; the chip's interrupts off: its BRDY flag comes with every byte (opnaload.asm)
        out (14h),a
        ex (sp),hl
        ex (sp),hl
        ld a,80h
        out (15h),a
        call adbeg
adl:    call percent
        call left
        jr z,adlend
        call chunk
        push hl
        ld de,BUF
        call fread
        pop bc
        jp nz,rfail
        ld hl,BUF
        call adput
        jr adl
adlend: call adend
        call crlf
noad:   ld a,(fh)
        ld b,a
        ld c,45h
        call BDOS

; --- /T: loaded, not played ---------------------------------------------------
        ld a,(testonly)
        or a
        jr z,play
        ld de,m_t1
        call print
        ld a,(ver)
        call putc
        ld de,m_t2
        call print
        ld hl,(hdr+15h)
        ld h,0
        call dec16
        ld de,m_t3
        call print
        ld a,(hdr+8)
        bit 1,a
        jr z,quit
        ld de,m_t4
        call print
        ld hl,(hdr+35h)
        ld h,0
        call dec16
        ld de,m_t5
        call print
        ld hl,(needkb)
        call dec16
        ld de,m_t6
        call print
        ld hl,(ramkb)
        call dec16
        ld de,m_t7
        call print
quit:   call sccoff
        call restore
        ld bc,0062h
        jp BDOS

; --- playing ------------------------------------------------------------------
play:   ld de,m_play
        call print
        call sccon2             ; (print needs page 2 as DOS left it: the SCC goes in now)
        di
        ld hl,coreimg
        ld de,CORE
        ld bc,coreend-coreimg
        ldir
        ld hl,resimg
        ld de,RESID
        ld bc,resend-resimg
        ldir
        ld hl,segs
        ld de,segtab
        ld bc,64
        ldir
        ld a,(hdr+0Bh)
        ld (dcount),a
        ld (div),a
        ld a,(rounds)
        ld (lmax),a
        call ports
        ld a,(segs)
        call PUTP1
        di
        call silence            ; what another program left sounding
        call tick               ; tick 0: the chips' setup
        ld a,(div)
        ld (dcount),a
        ld hl,HKEYI
        ld de,oldhook
        ld bc,5
        ldir
        ld a,0C3h
        ld (HKEYI),a
        ld hl,hook
        ld (HKEYI+1),hl
        ld hl,(PUTPNT)          ; keys pressed before now do not count
        ld (GETPNT),hl
        ld de,0480h             ; timer 1 = the header's T; flags off; start
        call fmw
        ld a,(hdr+0Ah)
        ld e,a
        ld d,2
        call fmw
        ld de,0421h
        call fmw
        call start
main:   ei
        nop
        ld a,(ended)
        or a
        jr nz,over
        ld hl,(PUTPNT)
        ld de,(GETPNT)
        or a
        sbc hl,de
        jr nz,over              ; a key
        di                      ; the timer's flag, if no interrupt took it
        in a,(0C4h)
        rlca
        call c,irq
        jr main
over:   di
        ld de,0460h             ; both timers off
        call fmw
        ld de,0480h
        call fmw
        ld hl,oldhook
        ld de,HKEYI
        ld bc,5
        ldir
        call silence
        call sccoff
        call restore
        ld hl,(PUTPNT)
        ld (GETPNT),hl
        ei
        ld de,m_done
        call print
        ld bc,0062h
        jp BDOS

; =============================================================================
; The player's port slots for the chips that are there
; =============================================================================
ports:  ld a,(sccon)            ; 0 none, 1 SCC, 2 SCC+
        or a
        jr nz,po1
        ld a,7
        call drop
        jr po3
po1:    ld b,a
        ld a,(hdr+8)
        bit 3,a
        jr z,po3                ; a plain SCC song: pscc, as built
        ld hl,psccp
        dec b
        jr nz,po2
        ld hl,psccd
po2:    ld (sccslot+1),hl
po3:    ld a,(opnaon)
        or a
        jr nz,po4
        ld a,4
        call drop
        ld a,5
        call drop
po4:    ld a,(opllon)
        or a
        ret nz
        ld a,6
        jp drop

; =============================================================================
; Silence: every chip the song uses (docs/OPL4_MUBPLAY_MUBSCOPE_SPEC.TXT, 7.1)
; =============================================================================
silence:
        ld c,0C4h
        call fmoff
        ld c,0C6h
        call fmoff
        ld de,0BD00h            ; the rhythm keys
        call fmw
        ld a,68h                ; the 24 wave channels
wo:     out (7Eh),a
        ld b,a
        xor a
        out (7Fh),a
        ld a,b
        inc a
        cp 80h
        jr nz,wo
        ld a,8                  ; the PSG's volumes
psgo:   out (0A0h),a
        ld b,a
        xor a
        out (0A1h),a
        ld a,b
        inc a
        cp 11
        jr nz,psgo
        ld a,(sccon)
        or a
        jr z,si1
        xor a
        ld (988Fh),a
        ld a,(sccon)
        dec a
        jr z,si1
        xor a
        ld (0B8AFh),a
si1:    ld a,(opnaon)
        or a
        jr z,si2
        ld hl,qopna
        ld c,14h
        call qout
        ld hl,qopnb
        ld c,16h
        call qout
si2:    ld a,(opllon)
        or a
        ret z
        ld hl,qopll
        ld c,7Ch
; (HL): register, value pairs to port C (the value to C+1), FFh ends. Slow enough for either chip.
qout:   ld a,(hl)
        inc hl
        cp 0FFh
        ret z
        out (c),a
        ex (sp),hl
        ex (sp),hl
        inc c
        ld a,(hl)
        inc hl
        out (c),a
        dec c
        ld b,60
qw:     djnz qw
        jr qout
qopna:  db 28h,0,28h,1,28h,2,28h,4,28h,5,28h,6,8,0,9,0,10,0,7,3Fh,10h,0BFh,0FFh
qopnb:  db 0,1,0FFh
qopll:  db 20h,0,21h,0,22h,0,23h,0,24h,0,25h,0,26h,0,27h,0,28h,0,0Eh,0,0FFh

fmoff:  ld a,0B0h               ; C = the bank's register port
fo1:    out (c),a
        inc c
        ld b,a
        xor a
        out (c),a
        ld a,b
        dec c
        inc a
        cp 0B9h
        jr nz,fo1
        ret

fmw:    ld a,d                  ; FM bank 0: register D = E
        out (0C4h),a
        ex (sp),hl
        ex (sp),hl
        ld a,e
        out (0C5h),a
        ex (sp),hl
        ex (sp),hl
        ret

; =============================================================================
; The OPL4
; =============================================================================
; Z when an OPL with a running timer 1 answers at C4h (what the player needs for its clock).
; Then the wave part is opened (bank 1, 05h = 03h: NEW, NEW2).
findopl4:
        di
        in a,(0C4h)
        inc a
        jr z,fo9                ; nothing drives the bus
        ld de,0460h
        call fmw
        ld de,0480h
        call fmw
        in a,(0C4h)
        and 0E0h
        jr nz,fo9
        ld de,02FFh             ; timer 1: one step, 81 us
        call fmw
        ld de,0421h
        call fmw
        ld b,0                  ; at least 400 us at 8 MHz
fo2:    djnz fo2
        in a,(0C4h)
        and 0E0h
        ld b,a
        ld de,0460h
        call fmw
        ld de,0480h
        call fmw
        ld a,b
        cp 0C0h
        jr nz,fo9
        ld a,5
        out (0C6h),a
        ex (sp),hl
        ex (sp),hl
        ld a,3
        out (0C7h),a
        ex (sp),hl
        ex (sp),hl
        ei
        xor a
        ret
fo9:    ei
        or 1
        ret

; The memory access mode, with the address H0000h.
wavmem: ld a,2
        out (7Eh),a
        ld a,1
        out (7Fh),a
        ld a,3
        out (7Eh),a
        ld a,h
        out (7Fh),a
        ld a,4
        out (7Eh),a
        xor a
        out (7Fh),a
        ld a,5
        out (7Eh),a
        xor a
        out (7Fh),a
        ret
; Back to sound: 02h = 10h (the headers of waves 384-511 come from the RAM)
wavrun: ld a,2
        out (7Eh),a
        ld a,10h
        out (7Fh),a
        ret

; ramkb = the RAM that follows from 200000h without a gap, in 64 KB steps. Every step gets its
; number, the last first; a step that is not there, or is another one again, reads something else.
ramsize:
        ld h,3Fh
rs1:    call wavmem
        ld a,6
        out (7Eh),a
        ld a,h
        xor 5Ah
        out (7Fh),a
        dec h
        ld a,h
        cp 1Fh
        jr nz,rs1
rs2:    inc h                   ; from 20h
        ld a,h
        cp 40h
        jr z,rs3
        call wavmem
        ld a,6
        out (7Eh),a
        ex (sp),hl
        ex (sp),hl
        in a,(7Fh)
        xor 5Ah
        cp h
        jr z,rs2
rs3:    ld a,h
        sub 20h
        ld l,0
        ld h,a                  ; steps x 256
        srl h
        rr l
        srl h
        rr l                    ; x 64
        ld (ramkb),hl
        jp wavrun

; =============================================================================
; The other chips
; =============================================================================
; Looks for an SCC in every slot. sccon = 1 (SCC) or 2 (SCC+, when the song wants it and it is there).
findscc:
        ld b,0                  ; the primary slot
fs1:    ld c,0                  ; the secondary
fs2:    call slotof
        ld (sccslt),a
        push bc
        ld h,80h
        call ENASLT
        call isscc
        jr nz,fs3
        ld a,1
        ld (sccon),a
        ld a,(hdr+8)
        bit 3,a
        call nz,isplus
        pop bc
        jr fs9
fs3:    pop bc
        call nextslot
        jr c,fs2
        ld de,m_noscc
        call page2
        jp print
fs9:    call page2
        ret
page2:  push de                 ; page 2 back to the RAM
        ld a,(RAMAD2)
        ld h,80h
        call ENASLT
        ei
        pop de
        ret
; B, C = a slot -> A = its number for the BIOS (FxxxSSPP)
slotof: ld hl,EXPTBL
        ld e,b
        ld d,0
        add hl,de
        ld a,(hl)
        and 80h
        jr z,so1
        ld a,c
        rlca
        rlca
        or 80h
so1:    or b
        ret
; the slot after B, C: carry set, or clear when there is none
nextslot:
        ld hl,EXPTBL
        ld e,b
        ld d,0
        add hl,de
        bit 7,(hl)
        jr z,ns1
        inc c
        ld a,c
        cp 4
        ret c
ns1:    ld c,0
        inc b
        ld a,b
        cp 4
        ret
; Z when the slot in page 2 has an SCC (left on). Two values go to 9800h: both must stay with the
; SCC on, and one of them at least must be gone with it off (a ROM's byte can equal one, RAM keeps both).
isscc:  di
        ld hl,9000h
        ld b,(hl)
        ld (hl),3Fh
        ld a,(9800h)
        ld c,a
        ld de,5500h             ; D = the value, E = what the two differed by
        call is1
        jr nz,is9               ; not writable: no SCC
        ld d,0AAh
        call is1
        jr nz,is9
        ld (hl),3Fh
        ld a,c
        ld (9800h),a
        ld a,e
        or a
        jr z,is9                ; there with the SCC off too: RAM
        xor a
        ret
is9:    ld (hl),b
        or 1
        ret
is1:    ld (hl),3Fh
        ld a,d
        ld (9800h),a
        ld a,(9800h)
        cp d
        ret nz
        ld (hl),0
        ld a,(9800h)
        xor d
        or e
        ld e,a
        xor a
        ret
; sccon = 2 when the SCC in page 2 has the SCC+ mode (left on)
isplus: ld a,20h
        ld (0BFFEh),a
        ld a,80h
        ld (0B000h),a
        ld a,(0B800h)
        ld c,a
        cpl
        ld (0B800h),a
        ld b,a
        ld a,(0B800h)
        cp b
        ld a,c
        ld (0B800h),a
        jr nz,ip1
        ld a,2
        ld (sccon),a
        ret
ip1:    xor a
        ld (0BFFEh),a
        ld a,3Fh
        ld (9000h),a
        ret
; the SCC into page 2 for the song / out of it
sccon2: ld a,(sccon)
        or a
        ret z
        ld a,(sccslt)
        ld h,80h
        call ENASLT
        ld a,1
        ld (sccin),a
        ret
sccoff: ld a,(sccon)            ; back to the plain mode
        cp 2
        jr nz,sf1
        ld a,(sccin)
        or a
        call z,sccon2
        xor a
        ld (0BFFEh),a
sf1:    ld a,(sccin)
        or a
        ret z
        xor a
        ld (sccin),a
        jp page2

findopna:
        di
        call opnaid
        ei
        ld de,m_noopna
        jp nz,print
        ld a,1
        ld (opnaon),a
        ret

; MSX-MUSIC: "OPLL" at 401Ch of a slot. A cartridge (no "APRL" before it) has its ports opened (7FF6h bit 0).
findopll:
        ld b,0
fl1:    ld c,0
fl2:    push bc
        call slotof
        ld (opllslt),a
        ld hl,401Ch
        ld de,m_opll4
        call cmp4
        jr nz,fl3
        ld a,1
        ld (opllon),a
        ld hl,4018h
        ld de,m_aprl
        call cmp4
        jr z,fl4                ; inside the machine
        ld a,(opllslt)
        ld hl,7FF6h
        call RDSLT
        or 1
        ld e,a
        ld a,(opllslt)
        ld hl,7FF6h
        call WRSLT
        ei
fl4:    pop bc
        ret
fl3:    pop bc
        call nextslot
        jr c,fl2
        ld de,m_noopll
        jp print
; Z when the 4 bytes at HL of slot opllslt are those at DE
cmp4:   ld b,4
cm1:    push bc
        push de
        push hl
        ld a,(opllslt)
        call RDSLT
        ei
        pop hl
        pop de
        pop bc
        ex de,hl
        cp (hl)
        ex de,hl
        ret nz
        inc hl
        inc de
        djnz cm1
        ret

; =============================================================================
; The CPU: a turbo R plays in Z80 mode (the player counts on the Z80's time between two writes)
; =============================================================================
turbor: ld a,(EXPTBL)
        ld hl,2Dh
        call RDSLT
        ei
        cp 3
        ret c
        ld ix,GETCPU
        call bios
        ld (oldcpu),a
        xor a
        ld (cpuset),a
        ld a,80h                ; Z80, the R800 light with it
        jr tr1
bios:   ld iy,(EXPTBL-1)
        call CALSLT
        ei
        ret
cpuback:
        ld a,(cpuset)
        or a
        ret nz
        inc a
        ld (cpuset),a
        ld a,(oldcpu)
        or 80h
tr1:    ld ix,CHGCPU
        jr bios

; =============================================================================
; The command line
; =============================================================================
args:   ld a,(80h)
        ld e,a
        ld d,0
        ld hl,81h
        add hl,de
        ld (hl),0
        ld hl,81h
ar1:    ld a,(hl)
        or a
        jr z,ar9
        cp ' '
        jr z,ar2
        cp 9
        jr z,ar2
        cp '/'
        jr z,ar5
        ld de,(fname)           ; a name (the first one counts)
        ld a,d
        or e
        jr nz,ar3
        ld (fname),hl
ar3:    ld a,(hl)
        or a
        jr z,ar9
        cp '/'
        jr z,ar5
        cp ' '
        jr z,ar4
        cp 9
        jr z,ar4
        inc hl
        jr ar3
ar4:    ld (hl),0
ar2:    inc hl
        jr ar1
ar5:    ld (hl),0
        inc hl
        ld a,(hl)
        and 0DFh
        cp 'L'
        jr z,ar6
        cp 'T'
        jr z,ar8
        cp 'N'                  ; MUBPLAY's /N: no speeding up. There is none here
        jr z,ar7
        jr usage
ar8:    ld a,1
        ld (testonly),a
ar7:    inc hl
        jr ar1
ar6:    inc hl
        ld c,0                  ; /L alone: for ever
ar6a:   ld a,(hl)
        sub '0'
        jr c,ar6b
        cp 10
        jr nc,ar6b
        ld b,a
        ld a,c
        cp 26
        jr nc,usage
        add a,a
        ld e,a
        add a,a
        add a,a
        add a,e
        add a,b
        jr c,usage
        ld c,a
        inc hl
        jr ar6a
ar6b:   ld a,c
        ld (rounds),a
        jr ar1
ar9:    ld hl,(fname)
        ld a,h
        or l
        jr z,usage
        ld de,namebuf           ; .MUB when the name has no extension
        ld b,0
ar10:   ld a,(hl)
        ld (de),a
        or a
        jr z,ar12
        cp '.'
        jr nz,ar11
        ld b,1
ar11:   cp 5Ch                  ; a directory's dot does not count
        jr nz,ar13
        ld b,0
ar13:   inc hl
        inc de
        jr ar10
ar12:   ld hl,namebuf
        ld (fname),hl
        dec b
        ret z
        ld hl,m_ext
        ld bc,5
        ldir
        ret
usage:  ld de,m_usage
        call print
        ld bc,0062h
        jp BDOS

; =============================================================================
; The tag block: #title and #composer
; =============================================================================
showtags:
        ld hl,(hdr+2Ch)
        ld a,h
        or l
        ret z
        ld hl,(hdr+28h)
        ld de,(hdr+2Ah)
        call fseek
        ret nz
        ld hl,(hdr+2Ch)
        ld a,(hdr+2Eh)
        or a
        jr nz,st1
        ld a,h
        cp 3Fh
        jr c,st2
st1:    ld hl,3F00h
st2:    ld de,BUF
        call fread
        ret nz
        ld de,BUF
        add hl,de
        ld (hl),0
        ld de,t_title
        ld bc,m_title
        call tag
        ld de,t_comp
        ld bc,m_comp
; DE = a tag, BC = what to print before its text
tag:    ld (tagp),de
        ld (tagm),bc
        ld hl,BUF
tg1:    ld a,(hl)               ; a line's start
        or a
        ret z
        cp ' '
        jr z,tg2
        cp 9
        jr z,tg2
        ld de,(tagp)
tg3:    ld a,(de)
        or a
        jr z,tg4
        ld c,a
        ld a,(hl)
        cp 'A'
        jr c,tg5
        cp 'Z'+1
        jr nc,tg5
        or 20h
tg5:    cp c
        jr nz,tg7
        inc hl
        inc de
        jr tg3
tg2:    inc hl
        jr tg1
tg4:    ld a,(hl)               ; the tag's name ends here?
        cp ' '
        jr z,tg6
        cp 9
        jr nz,tg7
tg6:    inc hl
        ld a,(hl)
        cp ' '
        jr z,tg6
        cp 9
        jr z,tg6
        push hl
        ld de,(tagm)
        call print
        pop hl
tg8:    ld a,(hl)
        cp 20h
        jr c,crlf
        push hl
        call putc
        pop hl
        inc hl
        jr tg8
tg7:    ld a,(hl)               ; on to the next line
        or a
        ret z
        inc hl
        cp 10
        jr nz,tg7
        jr tg1

crlf:   xor a
        ld (online),a
        ld de,m_crlf
print:  ld c,9
        jp BDOS
putc:   ld e,a
        ld c,2
        jp BDOS
; HL in decimal
dec16:  ld b,0
        ld de,10000
        call dg
        ld de,1000
        call dg
        ld de,100
        call dg
        ld de,10
        call dg
        ld a,l
        add a,'0'
        jr putc
dg:     ld a,'0'-1
dg1:    inc a
        or a
        sbc hl,de
        jr nc,dg1
        add hl,de
        cp '0'
        jr nz,dg2
        inc b
        dec b
        ret z                   ; a leading zero
dg2:    ld b,1
        push hl
        push bc
        call putc
        pop bc
        pop hl
        ret

; =============================================================================
; The file
; =============================================================================
; Z when `remain` is 0
left:   ld hl,(remain)
        ld a,h
        or l
        ld hl,(remain+2)
        or h
        or l
        ret
; HL = the next piece (16 KB or what is left), taken off `remain`
chunk:  ld hl,(remain+2)
        ld a,h
        or l
        ld hl,(remain)
        jr nz,ch1
        ld a,h
        cp 40h
        jr nc,ch1
        ld de,0
        ld (remain),de
        ret
ch1:    ld de,4000h
        or a
        sbc hl,de
        ld (remain),hl
        jr nc,ch2
        ld hl,(remain+2)
        dec hl
        ld (remain+2),hl
ch2:    ld hl,4000h
        ret
; npiece = how many pieces `remain` makes (4 MB at most), ipiece = 0
pieces: ld hl,(remain)
        ld a,(remain+2)
        ld de,3FFFh
        add hl,de
        adc a,0
        add hl,hl
        adc a,a
        add hl,hl
        adc a,a
        ld (npiece),a
        xor a
        ld (ipiece),a
        ret
; "Wave nn%" on the line, for ipiece of npiece; then the next one
percent:
        ld a,1
        ld (online),a
        ld de,(pmsg)
        call print
        ld a,(ipiece)
        ld hl,0
        ld de,100
        or a
        jr z,pc2
        ld b,a
pc1:    add hl,de
        djnz pc1
pc2:    ld a,(npiece)
        ld e,a
        ld d,0
        ld b,d
        ld c,d
pc3:    or a
        sbc hl,de
        jr c,pc4
        inc bc
        jr pc3
pc4:    ld h,b
        ld l,c
        call dec16
        ld a,'%'
        call putc
        ld hl,ipiece
        inc (hl)
        ret

; HL bytes to DE. Z when all of them came
fread:  push hl
        ld a,(fh)
        ld b,a
        ld c,48h
        call BDOS
        pop de
        or a
        ret nz
        sbc hl,de
        add hl,de               ; (the Z flag stays)
        ret
fseek:  ld a,(fh)
        ld b,a
        xor a
        ld c,4Ah
        call BDOS
        or a
        ret

; =============================================================================
; The end
; =============================================================================
badver: ld de,m_ver
        jr fail
badfile:
        ld de,m_bad
        jr fail
rfail:  ld de,m_read
fail:   push de
        ld a,(online)           ; behind "Wave nn%": a new line first
        or a
        call nz,crlf
        ld de,m_error
        ld a,(errsaid)
        or a
        call z,print
        call sccoff
        call restore
        pop de
        call print
        ld bc,0162h
        jp BDOS
aborted:
        push af
        push bc
        call sccoff
        call restore
        pop bc
        pop af
        ret
restore:
        ld a,(havemap)
        or a
        jr z,re1
        ld a,(oldp1)
        call PUTP1
re1:    jp cpuback

magic:  db "msPs010"
m_hello: db "MUBOPL4 - #opl4 MUB Player (OPL4)",13,10,"$"
m_usage: db "MUBOPL4 file.mub [/Ln] [/T]",13,10
        db " /Ln repeat n times (/L0 endless)",13,10
        db " /T  load only",13,10,"$"
m_error: db "ERROR: $"
m_tpa:  db "TPA too small.",13,10,"$"
m_dos2: db "MSX-DOS 2 or Nextor needed.",13,10,"$"
m_map:  db "No memory mapper.",13,10,"$"
m_open: db "Cannot open the file.",13,10,"$"
m_read: db "Read error.",13,10,"$"
m_bad:  db "Not a #opl4 stream MUB.",13,10,"$"
m_ver:  db "Unsupported stream version.",13,10,"$"
m_opl4: db "OPL4 (MoonSound) not found.",13,10,"$"
m_seg:  db "Not enough mapper memory.",13,10,"$"
m_small: db "ERROR: OPL4 RAM too small.",13,10,"$"
m_need: db "Need $"
m_found: db "KB, found $"
m_kb:   db "KB.",13,10,"$"
m_noscc: db "SCC/SCC+ not detected.",13,10,"$"
m_noopna: db "Makoto (OPNA) not detected.",13,10,"$"
m_noopll: db "MSX-MUSIC (OPLL) not detected.",13,10,"$"
m_wave: db 13,"Wave $"
m_pcm:  db 13,"PCM $"
m_t1:   db "OPL4 stream 010$"
m_t2:   db ", $"
m_t3:   db " segments",13,10,"$"
m_t4:   db "Waves $"
m_t5:   db ", $"
m_t6:   db "KB of $"
m_t7:   db "KB RAM"
m_crlf: db 13,10,"$"
m_play: db "Press any key to stop.",13,10,"$"
m_done: db "Done.",13,10,"$"
m_title: db "Title : $"
m_comp: db "Composer : $"
t_title: db "#title",0
t_comp: db "#composer",0
m_ext:  db ".MUB",0
m_opll4: db "OPLL"
m_aprl: db "APRL"

rounds: db 1
testonly: db 0
errsaid: db 0
online: db 0                    ; 1: the cursor stands behind "Wave nn%"
cpuset: db 1                    ; 0: the turbo R's CPU has to be set back
oldcpu: db 0
havemap: db 0
oldp1:  db 0
sccon:  db 0
sccin:  db 0
sccslt: db 0
opnaon: db 0
opllon: db 0
opllslt: db 0
ver:    db 0
iseg:   db 0,0
fname:  dw 0
fh:     db 0
npiece: db 0
ipiece: db 0
pmsg:   dw 0
tagp:   dw 0
tagm:   dw 0
needkb: dw 0
ramkb:  dw 0
remain: dw 0,0

coreimg: incbin "player.bin"
coreend:
resimg: incbin "resident.bin"
resend:
helpimg: incbin "help.bin"      ; opnaload.asm, assembled for this place

; not in the file
ALLSEG  equ $                   ; the mapper support's jump table
PUTP1   equ ALLSEG+1Eh
GETP1   equ ALLSEG+21h
maptab  equ ALLSEG
hdr     equ maptab+48
segs    equ hdr+64
namebuf equ segs+64
last    equ namebuf+140
