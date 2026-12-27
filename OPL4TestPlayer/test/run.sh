#!/bin/sh
# Builds the four player variants and the host's helpers (opnaload.asm) into build/ and sets up the Python environment.
#   sh run.sh                      build only
#   sh run.sh SONG.mub             build, then play one song
#   sh run.sh --all MUB_FOLDER     build, then every song (results.jsonl, summary in results.txt)
set -e
cd "$(dirname "$0")"
mkdir -p build
pasmo --bin ../player.asm build/player.bin build/player.sym
pasmo --equ NOLDWAIT=1 --bin ../player.asm build/player_noldwait.bin build/player_noldwait.sym
pasmo --equ OPNABUSY=1 --bin ../player.asm build/player_opnabusy.bin build/player_opnabusy.sym
pasmo --equ OPNABUSY=1 --equ DOSPLAY=1 --bin ../player.asm build/player_dos.bin build/player_dos.sym
pasmo --bin ../opnaload.asm build/opnaload.bin build/opnaload.sym
[ -d venv ] || { python3 -m venv venv && venv/bin/pip install -q -r requirements.txt; }
if [ "$1" = "--all" ]; then
  venv/bin/python batch.py "$2" results.jsonl
  venv/bin/python analyze.py results.jsonl | tee results.txt
elif [ -n "$1" ]; then
  venv/bin/python sim.py "$@"
fi
