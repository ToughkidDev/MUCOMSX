; MUBOPL4's part in page 3 besides the player (player.asm): the H.KEYI hook. See mubopl4.asm.
        include "player.inc"
        org 0C380h
hook:   in a,(0C4h)             ; the OPL4's status: bit 7 = IRQ
        rlca
        call c,irq
oldhook: db 0C9h,0C9h,0C9h,0C9h,0C9h    ; what H.KEYI held
        ret
