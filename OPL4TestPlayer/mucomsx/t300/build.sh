#!/bin/sh
# the four players: YM2608 (83 clocks after a value) and OPNB = 1 (155 clocks)
cd "$(dirname "$0")"
pasmo --bin player300c.asm player300c.bin player300c.sym && pasmo --equ OPNB=1 --bin player300c.asm player300cb.bin player300cb.sym &&
pasmo --bin player300.asm player300.bin player300.sym && pasmo --equ OPNB=1 --bin player300.asm player300b.bin player300b.sym
