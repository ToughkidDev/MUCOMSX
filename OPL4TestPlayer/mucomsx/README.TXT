#mucomsx 스트림 MUB(msPs 0200)의 시뮬레이터 (시제품)

docs/MUCOMSX_STREAM_PERF.TXT의 "시뮬레이터로 확정" 절을 다시 하는 도구입니다. 형식은
docs/MUCOMSX_STREAM_MUB.TXT, 사양은 docs/MUCOMSX_TAG_SPEC.TXT (모두 초안).

  player200.asm   ../player.asm에 YM2608(포트 4, 5), MSX-MUSIC(포트 6)의 쓰기 그룹, F7h,
                  irqb(YM2608 타이머 B 인터럽트 한 번 = 한 틱)를 더한 것. Makoto의 I/O 주소
                  (OPNA0, OPNA1)는 자리만 잡아 둔 값입니다 (확인 필요).
  sim200.py       player200을 Z80 에뮬레이터(../test의 z80 모듈, MSX의 M1 대기)에서 돌림.
                  YM2608의 쓰기 대기(주소 -> 데이터 17, 데이터 -> 다음 주소 83 마스터 클록,
                  7.9872 MHz)와 YM2413의 대기(12, 84 클록)를 어긴 쓰기를 세고, 쓴 열을
                  ../test/msps.py(0200과 F7h를 읽음)와 비교. 타이머 B는 넘칠 때마다 26h의
                  값을 다시 읽음.
  nsproto/        변환기 시제품 (C#). MUCPlayground의 엔진으로 곡을 돌린 칩 로그에서
                  0200 스트림을 만듭니다. #opl4 변환기(Opl4Stream.cs)의 프레임, 참조,
                  세그먼트 코드를 그대로 쓰고, ADPCM 올리기와 27h, 29h를 빼고 F7h를
                  넣습니다. 세 번째 인수 d5면 같은 값을 다시 쓰는 쓰기를 뺍니다 (키 등은
                  남김. FM 주파수는 YM2608의 래치 때문에 상위·하위를 짝으로 남김: 형식
                  문서 6절). 주기를 못 찾은 반복 곡은 반복 구간 첫 틱의 머리에 반복 지점의
                  상태로 되돌리는 쓰기를 넣고 머리말 bit7을 켭니다 (키 등은 빼고. 그 수는
                  헤더 20h. 형식 문서 6.1절). 드라이버가 ADPCM RAM에 올린 바이트는 ADPCM
                  블록에 넣습니다 (주소 단위 4바이트, 마지막 샘플의 끝까지 00h로 채움, 곡이
                  읽는 256바이트 페이지의 범위 표와 CRC-32. OK 줄 adpad=, adruns=, adup=. 형식
                  문서 4절). 끝나는 곡은 엔진을 칩 에뮬레이터와 한 번 더 돌려 끝음 시간을
                  잽니다 (헤더 22h, OK 줄 tail=, ms. 환경 변수 NSTAIL이 있으면 100 ms마다의
                  피크를 표준 오류로). 세 번째 인수 both면 두 판을 한 번에 (D5판은 곡.d5.mub).
                  MSX 파트(msPb)가 반복 없이 끝나고 YM2608 파트만 반복하는 곡은 YM2608의
                  반복으로 끝을 정합니다 (엔진의 반복 횟수는 둘 중 작은 값이라 0에 머물러
                  1,800초까지 돌았음). 반복: 엔진을 한 바퀴보다 길게(두 바퀴 더, 600초
                  이상) 돌린 로그에서 끝부분이 되풀이되는 가장 짧은 주기를 찾아, 되풀이가
                  거슬러 올라가는 가장 이른 틱부터를 반복 구간으로 삼습니다. 출력의 OK 줄
                  pass=는 엔진의 한 바퀴, period=는 찾은 주기(0: 못 찾음), replay=는 스트림을
                  반복해 튼 것이 로그와 같은 틱 수 / 로그의 틱 수입니다. 주기가 없으면 엔진의
                  한 바퀴를 씁니다. 소리 없는 구간만 반복하는 곡은 마지막 소리 2초 뒤에서
                  자르고 끝냅니다 (OK 줄 silentcut=는 잘라낸 틱 수).
                  3,600초까지 반복도 끝도 없고 주기도 없으면 1,800초에서 자르고 머리말
                  플래그 bit6 (형식 문서 6.1절). 환경 변수 NSDUMP=파일이면 로그를 글자로
                  씁니다 (틱 번호, 샘플 위치, 쓰기). 실제 변환기가 아닙니다.

  준비:  pasmo --bin player200.asm build/player200.bin build/player200.sym
         (cd nsproto && dotnet build -c Release -p:Mdp4MacDir=<MDPlayer4Mac> -o out)
  한 곡: nsproto/out/nsproto 곡.MUC 곡.mub [d5]
         ../test/venv/bin/python sim200.py 곡.mub [초]

t300/  msPs 0300 (트랙 형식) 시제품. docs/MUCOMSX_GAME_BGM_DESIGN.TXT 8절.
  conv300.py   0200 스트림 -> 0300 (--level 부하 고르기, --minsave=n 참조 기준, --chip 칩 단위).
               ADPCM 블록을 옮기고, 헤더 36h에 변환기의 판(GENERATOR), 35h에 끝음 시간을 적음.
               0200 헤더 20h의 되돌리기 쓰기를 트랙마다 재진입 묶음(F4h로 끝남)으로 떼어 냄
               (F2h로 돌아올 때만 씀. 형식 문서 6.1절)
  adaptive.py  곡마다 묶음 고르기 (공통 트랙 하나에서 시작해 크기가 3배를 넘으면 칩 트랙이나
               채널 트랙을 하나씩 늘림. 설계서 8.6, 8.9. 부하 고르기는 하지 않음: 모든 쓰기가
               0200과 같은 틱에 남음. 설계서 8.13)
  msps300.py   0300 판독기,  check300.py  변환기가 뜻한 쓰기와 판독기 비교
  adpcheck.py  ADPCM 블록: 곡이 시작하는 모든 샘플이 데이터와 범위 표 안인지(두 바퀴), CRC-32
  latchcheck.py  YM2608 주파수 래치를 넣은 칩 상태 비교 (원본 0200과 D5판, --notes: 0300의
               FM 키 온마다 음정, --bychannel: D5판과 0300을 모든 틱에서. 키 같은 이벤트는
               채널마다 순서대로)
  frameload.py   화면 부하: 어느 1/59.94초 구간이든 재생기가 쓰는 시간의 최대 비율
  player300.asm  Z80 트랙 재생기,  sim300.py  시뮬레이터,  prof300.py  루틴별 시간
  player300a.asm, sim300a.py  미리 풀어 두기 재생기와 시뮬레이터 (설계서 8.5: 쓰지 않기로 함.
               F4h를 모름: 일곱 번째 판의 되돌리기 있는 14곡은 틀지 못함)
  dictsize.py, phrasesize.py  버린 두 배치의 크기 어림 (조각 사전: Danbai 48 KB, 고정 블록 악구: 78~112 KB)
  준비: pasmo --bin player300.asm player300.bin player300.sym (player300a도 같게)
