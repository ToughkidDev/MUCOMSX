After Burner II (Sega 1987, X Board 아케이드) -> OPL4 MML 변환  (2026-12-27)

연주: MUCPlayground (https://toughkiddev.github.io/MUCOMSX/MUCPlayground/)
  "Folder..."로 이 폴더를 열고 곡을 고르면 샘플 패키지 AB2.o4w까지 함께 읽습니다.
  MUB 폴더의 .mub(msPs 0102)는 샘플이 들어 있어 파일 하나로 열립니다.
  필요한 음원: YM2608(FM 2채널) + OPL4. MSX 툴체인은 아직 이 형식을 지원하지 않습니다.

곡 (ROM의 사운드 명령 -> 곡 이름은 루프 길이를 VGMRips 팩과 대조해 확인)
  01 Maximum Power   92h   루프  9.88초      04 Super Stripe  93h   루프 99.9초
  02 Final Take Off  91h   루프 194.3초      05 After Burner  95h   305초 + 끝부분 루프 2.7초
  03 Red Out         94h   루프 92.2초       06 City 202      96h (97h도 같은 데이터)  루프 22.0초

줄 배치
  A B        FM 베이스 두 트랙 -> YM2608 FM 1, 2 (알고리즘 1, 3)
  OP3A-OP3F  나머지 FM 여섯 트랙 -> OPL4 FM (YM2151 음색을 4오퍼레이터 음색으로 그대로)
  WAVA-      SegaPCM 트랙 -> OPL4 웨이브 (ROM의 8비트 샘플 그대로)
  WAVX       템포만. t226 12틱 + t227 4틱 = 평균 8.58 ms (드라이버 틱 8.576 ms)
  1클럭 = 드라이버 1틱

드라이버 명령 -> MUC
  길이 배수 81h          C와 음 길이          호출/복귀 88h 89h     #*n{ } / *n
  반복 8Ch               [ ]n                 점프 8Ah              L
  이조 8Bh               K                    FM 음색 91h           @n:{ }
  FM 팬 95h-97h          p1 p2 p3             슬라이드 8Dh 8Eh      { }
  키온 없음 94h          &                    FM 피치 표 87h        D M
  PCM 악기 9Ah           @n (#opl4wav)        PCM 좌우 음량 82h     ?TL ?PA
  PCM 스텝 표            ?KT                  PCM 피치 표 87h       ?KE
  PCM 채널 찾기          ?PY                  샘플 반복 9Bh 9Ch     루프가 있는 샘플 (패키지 @124)
  * PCM의 쉼표는 드럼 소리를 끊지 않습니다. 그래서 드럼은 릴리스 0({?HE...,0}),
    ?PY 줄에서는 ^ 로 적었습니다.

확인 (검증도 모두 MUCPlayground 엔진. ROM의 Z80 프로그램이 칩에 쓴 기록과 대조)
  키온 시각   6곡 90줄, 루프 포함 빠진 음 0, 틱 차이 0
  음높이      PCM 1센트 이내. FM 줄별 중앙값 6센트 이내, 95%점 13센트 이내
  PCM 음량    +-0.2 dB
  음량 균형   MAME의 X 보드 혼합비(FM 0.15 : PCM 0.35)에 맞춤

원곡과 다른 점
  - 원본은 PCM 채널이 모자라면 드럼 음을 버립니다. 여기서는 그 음도 납니다 (검사 구간에서 46개).
  - OPL4 FM은 근사입니다. 알고리즘 2, 3, 5와 피드백이 큰 음색은 음색이 조금 다릅니다.
  - PCM의 10 kHz 위 성분은 원본보다 약합니다 (OPL4는 샘플 사이를 이어서 냄).
  - 실제 기기에서 YM2608과 OPL4 카트리지의 음량 비율은 재지 않았습니다.
    베이스는 A, B 줄의 vm2v113, FM은 OP3 줄의 vm2v116-120 숫자로 조절하십시오.
