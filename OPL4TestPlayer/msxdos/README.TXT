MUBOPL4.COM - MoonSound(OPL4)로 #opl4 MUB를 연주하는 MSX-DOS 재생기

MUCPlayground에서 #opl4 태그로 저장한 MUB(msPs 0100, 0101)를 연주합니다. YM2608(Makoto)은
필요 없고, 꽂혀 있어도 건드리지 않습니다. MUBPLAY와 MUBSCOPE(v1.6.1)는 이 파일을 아직 연주하지
못하므로 따로 만든 것입니다. 두 도구의 소스가 이 저장소에 없어 그 안에 넣지는 못했습니다.

1. 필요한 것
  - MSX-DOS 2 또는 Nextor, 메모리 매퍼 (스트림 16 KB마다 빈 세그먼트 하나)
  - MoonSound (OPL4). 샘플이 든 곡은 그만큼의 OPL4 RAM
  - SCC를 쓰는 곡은 SCC 또는 SCC+ 카트리지 (없으면 그 줄만 빠짐)

2. 쓰는 법
    MUBOPL4 파일[.MUB] [/Ln] [/T]
      /Ln  반복하는 곡을 n바퀴 (없으면 1. /L0과 /L은 끝없이)
      /T   올리기만 하고 연주하지 않음 (세그먼트 수, 웨이브 수, OPL4 RAM의 크기를 보임)
      /N   MUBPLAY와 맞추려고 받기만 함 (이 재생기는 CPU를 빠르게 하지 않음)
  아무 키나 누르면 멈춥니다.

3. 칩이 없을 때
  - MoonSound가 없으면 "ERROR: OPL4 (MoonSound) not found."로 끝납니다 (박자를 OPL4의 타이머로 셈).
  - SCC, SCC+가 없으면 "SCC/SCC+ not detected."를 보이고 나머지를 연주합니다. 보통 SCC만 있고 곡이
    SCC+용이면 다섯째 파형을 빼고 연주합니다 (5번 채널이 4번 채널의 파형으로 울림).
  - OPNA나 MSX-MUSIC의 줄이 있는 OPL4 MML 곡(msPs 0102)도 연주합니다. Makoto나 MSX-MUSIC이 없으면
    알리고 그 줄만 뺍니다.
  - OPL4 RAM이 모자라면 필요한 크기와 있는 크기를 보이고 끝냅니다.

4. 동작
  - 핵심 루틴은 ../player.asm의 DOSPLAY 변형입니다. 세그먼트를 표로 찾고(이어지지 않아도 됨),
    lmax 바퀴에서 끝내고, 변수가 코드 바로 뒤에 있습니다. 나머지 변형의 기계어는 그대로입니다.
  - 타이머 1의 인터럽트를 H.KEYI에서 받고, 쉬는 동안에는 상태(C4h)의 bit7을 직접 읽습니다.
    그래서 카트리지의 인터럽트가 CPU에 닿지 않아도 연주됩니다.
  - turbo R에서는 Z80 모드로 바꿔 연주하고 끝나면 되돌립니다 (R800에서 쓰기 간격을 확인하지
    못했으므로). Panasonic 5.37 MHz와 OCM 8.06 MHz는 지금의 속도 그대로 연주합니다.
  - 페이지 3은 C000h~C5FFh만 씁니다 (메모리 끝이 낮은 MSX-DOS 2를 위해).

5. 만들기
    sh build.sh        (Pasmo 0.5.3, Python 3)

6. 확인한 것 (2026-12-27)
  - 시뮬레이터(../test/sim.py --dos): 206곡을 3.58 MHz와 8.06 MHz에서. 칩에 쓰는 값이 스트림과
    같고, OPL4·YM2608·YM2413의 대기를 어긴 쓰기가 없음. 가장 무거운 틱은 주기의 39.2%, 19.0%.
  - WebMSX(Nextor): 아래 모든 경우에 틱마다의 쓰기, 올린 샘플, 타이머의 시각이 스트림과 같음.
      Makoto 없는 MSX2+에서 14곡, Makoto를 꽂고 7곡 (Makoto 포트에 쓴 횟수 0)
      MSX1, 5.37 MHz, turbo R, PAL 기기에서 4곡씩
      OPL4의 인터럽트를 끊은 기기에서 7곡 (가장 늦은 틱 3.14 ms. 이어져 있으면 1.7 ms)
      SCC 없음, SCC+가 아닌 SCC, OPL4 없음, RAM 64·128·512 KB, 잘린 파일, 키로 멈춤,
      msPs 0102 (Makoto가 있을 때와 없을 때)
  - 확인하지 못한 것: 실기 전부, 귀로 듣는 것. WebMSX는 OPL4의 BUSY·LD를 흉내 내지 않습니다.

English: plays #opl4 stream MUBs (msPs) on a MoonSound under MSX-DOS 2 / Nextor. No YM2608
(Makoto) is needed or touched. MUBOPL4 file[.MUB] [/Ln rounds, /L0 endless] [/T load only]. Any key
stops. Tested in a simulator and in WebMSX, not on real hardware.
