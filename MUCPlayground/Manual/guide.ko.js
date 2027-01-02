// MUCPlayground 사용 설명서 — 1부 사용 안내 (한국어).
// 각 장: { id, title, html }. html 안의 <h3>은 목차에 들어가고,
// <pre data-ex="이름"></pre>은 examples.js의 예제(색칠 + 열기 버튼)로 바뀝니다.
export default [
  {
    id: 'start',
    title: '시작하기',
    html: `
<p class="lead"><b>MUCPlayground</b>는 MUCOM88 MML(MUC 파일)을 브라우저에서 쓰고 바로 들어 볼 수 있는 연습 공간입니다. 설치할 것이 없고, 쓴 곡은 내 브라우저 안에만 저장되며 어디에도 올라가지 않습니다.</p>
<p>주소: <a href="https://toughkiddev.github.io/MUCOMSX/MUCPlayground/">https://toughkiddev.github.io/MUCOMSX/MUCPlayground/</a></p>

<h3>무엇을 할 수 있나요</h3>
<ul>
  <li><b>MML 쓰기와 재생</b>: YM2608(OPNA)의 FM 6채널, SSG 3채널, 리듬, ADPCM과 MUCOMSX의 MSX 음원(MSX-MUSIC, MSX PSG, SCC/SCC+)을 위한 곡을 쓰고 <kbd>Ctrl+Enter</kbd>로 바로 듣습니다.</li>
  <li><b>도와주는 편집기</b>: 문법 색칠, 입력 중 명령 제안, 입력하는 동안의 자동 검사, 오류마다 "무슨 뜻·고치는 법" 설명이 있습니다.</li>
  <li><b>보는 도구</b>: 트래커(패턴·피아노 롤·연주 중인 MML), 채널별 오실로스코프, 채널별 건반, MDPlayer4Mac과 같은 채널 뷰가 있습니다.</li>
  <li><b>음색·파형·PCM 편집</b>: FM 음색 편집기, SCC 파형 편집기, PCM 샘플 편집기(모두 Furnace 스타일)와 음색 뱅크가 있습니다.</li>
  <li><b>파일</b>: <code>.muc</code>를 열고 저장하며, MGSDRV의 <code>.mgs</code>와 MXDRV의 <code>.mdx</code>를 MUC로 변환해 열고, <code>.mub</code>·<code>.vgm</code>으로 내보내고, <code>.mub</code>·<code>.vgm</code>·<code>.vgz</code>를 재생합니다. 플레이리스트와 저장소 샘플도 씁니다.</li>
  <li><b>공유</b>: 서버 없이 링크 하나에 곡(과 작은 첨부 파일)을 담아 보냅니다.</li>
</ul>

<h3>5분 만에 첫 곡</h3>
<ol>
  <li>도구 막대의 <b>새로</b>를 누르고 템플릿을 하나 고릅니다(처음이면 맨 위 템플릿).</li>
  <li><b>▶ 재생</b>(<kbd>Ctrl+Enter</kbd>)을 누릅니다. 연주되는 위치가 편집기에서 파트별 색으로 표시됩니다.</li>
  <li>멜로디 줄의 음표(<code>c d e</code> …)를 바꾸고 다시 재생합니다. 입력을 멈추면 곡이 뒤에서 자동으로 검사되어, 틀린 곳에 밑줄이 그어집니다.</li>
  <li>마음에 들면 <b>저장</b>(<kbd>Ctrl+S</kbd>)으로 <code>.muc</code> 파일을 받습니다. 저장하지 않아도 브라우저가 기억하므로, 다음에 열면 그대로 있습니다.</li>
</ol>
<p>아무것도 없는 곳에서 시작하려면 편집기를 비우고 아래처럼 한 줄만 써 보세요.</p>
<pre data-ex="first"></pre>
<div class="note">처음 접속한 페이지는 브라우저 정책 때문에 한 번 누르기 전까지 소리를 낼 수 없습니다. "아무 곳이나 클릭하면 소리가 나옵니다"가 보이면 화면을 한 번 누르세요.</div>

<h3>필요한 환경</h3>
<ul>
  <li>최근의 Chrome, Edge, Safari, Firefox(PC·Mac)와 iPhone·iPad(iOS/iPadOS 16.4 이상)에서 동작합니다.</li>
  <li>처음 열 때 음원 엔진(약 4 MB, 압축)을 내려받습니다. VGM 재생 엔진(약 7 MB)은 VGM을 처음 재생할 때 받습니다. 한 번 받으면 브라우저가 기억합니다.</li>
  <li>쓴 곡과 첨부 파일, 설정은 그 브라우저에만 저장됩니다. 다른 기기로 옮기려면 저장한 파일이나 공유 링크를 쓰세요.</li>
</ul>
`,
  },
  {
    id: 'screen',
    title: '화면 구성',
    html: `
<h3>위쪽 머리글</h3>
<table>
  <tr><th>항목</th><th>하는 일</th></tr>
  <tr><td>🔗 공유</td><td>지금 열려 있는 곡·파일·플레이리스트를 여는 링크를 만듭니다. <a href="#share">공유 링크</a> 참고.</td></tr>
  <tr><td>🎧 플레이어 모드</td><td>편집기 자리에 MDPlayer4Web 플레이어를 띄웁니다. 다시 누르면 편집기로 돌아옵니다.</td></tr>
  <tr><td>📘 사용 설명서</td><td>이 문서를 새 탭으로 엽니다.</td></tr>
  <tr><td>글자</td><td>편집기 글자 크기(10–24 px). 트래커도 따라갑니다.</td></tr>
  <tr><td>메뉴</td><td>머리글·도구 막대·옆 패널 등 화면 요소 크기(100–200 %). 화면이 좁으면 자동으로 제한됩니다.</td></tr>
  <tr><td>EN / 한국어 / 日本語</td><td>화면 언어. 설명, 메시지, 문법 가이드가 모두 바뀝니다.</td></tr>
</table>

<h3>도구 막대</h3>
<table>
  <tr><th>항목</th><th>하는 일</th></tr>
  <tr><td>⏮ ▶ ⏭</td><td>이전 곡·재생·다음 곡. 이전/다음은 2곡 이상인 플레이리스트가 열려 있을 때만 켜집니다.</td></tr>
  <tr><td>❚❚ 일시정지 / ■ 정지</td><td>그 자리에서 멈춤(<kbd>F8</kbd>, 다시 누르면 이어서) / 정지(<kbd>Esc</kbd>).</td></tr>
  <tr><td>루프 버튼</td><td>곡이 끝날 때의 동작: 한 번 / 반복 / 랜덤. <a href="#play">재생</a> 참고.</td></tr>
  <tr><td>시계</td><td>연주 시간과 루프 횟수.</td></tr>
  <tr><td>▦ 채널 뷰</td><td>편집기 자리에 MDPlayer4Mac식 칩 패널을 보여 줍니다.</td></tr>
  <tr><td>☰ 플레이리스트</td><td>오른쪽에 곡 목록을 엽니다.</td></tr>
  <tr><td>음량 / 속도</td><td>전체 음량, 재생 속도(25–200 %, 음 높이는 그대로).</td></tr>
  <tr><td>예제 목록</td><td>데모, 템플릿, 최근 곡을 고릅니다.</td></tr>
  <tr><td>새로 / 샘플… / 열기… / 폴더…</td><td>템플릿으로 시작, 저장소 샘플 열기, 내 파일 열기, 내 컴퓨터 폴더 열기.</td></tr>
  <tr><td>💾 저장…</td><td>곡을 <code>.muc</code>, <code>.mub</code>, <code>.vgm</code>, <code>.mp3</code>, <code>.wav</code> 중 하나로 저장합니다(대화상자에서 고름).</td></tr>
</table>

<h3>편집기와 아래 막대</h3>
<p>가운데가 MML 편집기입니다. 아래 막대에는 다음 버튼이 있습니다.</p>
<ul>
  <li><b>분할</b> ▯ ◫ ⊟: 같은 곡을 한 번 / 좌우 / 위아래로 두 번 보여 줍니다.</li>
  <li><b>🎼 트래커</b>, <b>∿ 스코프</b>, <b>📖 문법</b>, <b>🎹 건반</b>: 오른쪽 프레임에 각 뷰를 엽니다(건반은 편집 중에는 아래쪽 피아노).</li>
  <li>커서 위치(줄, 칸), 곡 크기, <kbd>Ctrl+Space</kbd> 안내, <b>커서 툴팁</b>과 <b>재생 위치 따라가기</b> 체크.</li>
  <li>채널 뷰일 때는 <b>크기</b>(맞춤/100/75/50/25 %) 버튼이 나옵니다.</li>
</ul>

<h3>오른쪽 패널</h3>
<ul>
  <li><b>재생 중</b>: 곡 제목·작곡자·칩, 파트 목록(눌러서 따라갈 파트 고르기), 출력 파형.</li>
  <li><b>컴파일 메시지</b>: 오류·경고 목록. 누르면 그 줄로 갑니다.</li>
  <li><b>음색 / PCM 파일</b>: 곡이 쓰는 파일(<code>#voice</code>, <code>#sccvoice</code>, <code>#pcm</code>)의 첨부 상태와 FM/SCC/PCM 뱅크 버튼.</li>
  <li><b>빠른 참조</b>: 문법 가이드 전체의 짧은 목록. 커서가 있는 명령을 따라갑니다.</li>
</ul>
`,
  },
  {
    id: 'play',
    title: '재생',
    html: `
<h3>재생·일시정지·정지</h3>
<table>
  <tr><th>동작</th><th>버튼</th><th>키</th></tr>
  <tr><td>처음부터 재생(컴파일 후)</td><td>▶ 재생</td><td><kbd>Ctrl+Enter</kbd></td></tr>
  <tr><td>그 자리에서 멈춤 / 이어서</td><td>❚❚ 일시정지 / ▶ 계속</td><td><kbd>F8</kbd></td></tr>
  <tr><td>정지</td><td>■ 정지</td><td><kbd>Esc</kbd></td></tr>
  <tr><td>커서가 있는 줄(또는 선택한 줄)만 재생</td><td>줄 끝의 ▶</td><td><kbd>Ctrl+Shift+Enter</kbd></td></tr>
</table>
<p>일시정지는 연주 위치 표시, 채널 뷰, 시계를 그대로 둡니다. 재생은 항상 처음부터 다시 컴파일해서 시작합니다.</p>
<p>채널 뷰에 <code>.mub</code>/<code>.vgm</code> 파일이 열려 있는 동안 ▶은 그 파일을 재생합니다. ▦ 채널 뷰를 꺼서 편집기로 돌아가면 다시 MUC를 재생합니다.</p>

<h3>루프 버튼: 한 번 · 반복 · 랜덤</h3>
<p>정지 버튼 오른쪽의 버튼을 누를 때마다 모드가 바뀌고, 고른 모드는 기억됩니다.</p>
<table>
  <tr><th>모드</th><th>아이콘</th><th>동작</th></tr>
  <tr><td>한 번(기본)</td><td>⇥ 막대에 닿는 화살표</td><td>루프(<code>L</code>)가 있는 곡은 끝까지 한 번 + 루프 구간 한 번 더(1+1) 연주한 뒤 3초 동안 줄어들며 끝납니다. 루프가 없는 곡은 끝까지 연주합니다. 그다음 플레이리스트의 다음 곡으로 넘어가고, 마지막 곡이 끝나면 멈춥니다.</td></tr>
  <tr><td>반복</td><td>🔁</td><td>정지할 때까지 계속 반복합니다. 루프가 없는 곡은 끝나면 처음부터 다시.</td></tr>
  <tr><td>랜덤</td><td>🔀</td><td>플레이리스트 곡을 무작위 순서로 하나씩, 각각 한 번("한 번"과 같은 1+1) 연주합니다. 곡이 끝나면 다른 곡이 무작위로 이어지고, 모든 곡을 한 바퀴 돌기 전에는 같은 곡이 다시 나오지 않습니다.</td></tr>
</table>
<div class="note">루프 버튼과 ⏮ ⏭는 <b>2곡 이상인 플레이리스트</b>가 열려 있을 때만 켜집니다. 그렇지 않으면 흐리게 꺼지고, 곡은 "한 번"으로 연주됩니다. 재생 중 모드를 바꾸면 그 곡의 다음 루프 지점부터 적용됩니다.</div>

<h3>이전 곡 / 다음 곡</h3>
<p>⏮ ⏭는 플레이리스트 순서대로 넘어가고, 끝과 처음이 이어집니다. 랜덤 모드에서는 ⏭가 무작위로 다른 곡을, ⏮가 방금 들었던 곡을 순서대로 거슬러 갑니다.</p>

<h3>음량과 속도</h3>
<ul>
  <li><b>음량</b>: 전체 출력 음량입니다. 채널별 음량은 <a href="#channels">채널 뷰</a>의 페이더로 조절합니다.</li>
  <li><b>속도</b>: 25–200 %로 재생하며 음 높이는 바뀌지 않습니다. 끌다 보면 100 %에서 잠깐 멈추고, 두 번 누르면 100 %로 돌아갑니다. 저장하는 <code>.mub</code>/<code>.vgm</code>은 항상 원래 속도입니다.</li>
</ul>

<h3>연주 위치 표시</h3>
<p>재생 중에는 각 파트가 지금 연주하는 명령이 편집기에서 파트 색으로 표시됩니다(MSX·SCC 파트 포함). 편집기는 오른쪽 "재생 중" 목록에서 고른 파트를 따라 스크롤되며, 아래 막대의 <b>재생 위치 따라가기</b>를 끄면 멈춥니다. 분할 편집 중에는 작업하는 쪽은 그대로 있고 다른 쪽이 따라갑니다. 매크로(<code>*n</code>)를 연주하는 동안에는 화면이 매크로의 정의로 가지 않고 파트 줄의 <code>*n</code>이 표시됩니다. <b>재생 위치 따라가기</b>가 켜져 있으면 연주 중인 매크로의 정의도 통째로 칠해집니다.</p>
<p><b>커서 툴팁</b>이 켜져 있으면 마우스가 가리키는 낱말이나 커서가 놓인 낱말의 뜻이 상자로 나옵니다: 명령, 음표(음이름과 길이), 채널 이름, 태그, 매크로, 음색과 표의 숫자. 📖를 누르면 문법 안내의 그 항목이 열리고, <kbd>Esc</kbd>로 상자를 닫습니다.</p>

<h3>한 줄 재생</h3>
<p>음표가 있는 파트 줄에 커서를 두면 줄 끝에 ▶가 나타납니다. 그 줄만 재생하며, 그 지점까지의 설정(음색, 음량, 옥타브, 길이, 템포 등)은 앞 줄에서 그대로 가져옵니다. 여러 줄을 선택하고 <kbd>Ctrl+Shift+Enter</kbd>를 누르면 그 줄들을 재생합니다. 재생 중에는 버튼이 ■로 바뀌어 정지할 수 있습니다.</p>
`,
  },
  {
    id: 'mml',
    title: 'MML 첫걸음',
    html: `
<p>MUC 파일은 일반 텍스트입니다. 맨 위에 태그(<code>#title</code> 등), 그다음 음색 정의, 그리고 파트마다 연주 줄을 씁니다. 연주 줄은 <b>파트 문자 + 공백 + MML</b>입니다. 아래 예제마다 ▶ 버튼을 누르면 MUCPlayground에서 바로 열립니다. 모든 명령의 자세한 설명은 <a href="#part-ref">2부 MML 문법 레퍼런스</a>에 있습니다.</p>

<h3>파트</h3>
<table>
  <tr><th>파트</th><th>음원</th><th>비고</th></tr>
  <tr><td><code>A B C H I J</code></td><td>YM2608 FM 1–6</td><td>음색 <code>@n</code> 정의가 필요합니다.</td></tr>
  <tr><td><code>D E F</code></td><td>SSG 1–3 (사각파·노이즈)</td><td><code>@</code>나 <code>E</code>, 그리고 <code>v</code>가 없으면 소리가 나지 않습니다.</td></tr>
  <tr><td><code>G</code></td><td>리듬(BD SD TOP HH TOM RIM)</td><td><code>@</code>로 드럼 선택.</td></tr>
  <tr><td><code>K</code></td><td>ADPCM</td><td>PCM 파일(<code>#pcm</code>)이나 <code>#@pcm</code>이 필요합니다.</td></tr>
  <tr><td><code>MSXA–MSXC</code>, <code>MSXH–MSXJ</code></td><td>MSX-MUSIC (YM2413)</td><td>MUCOMSX.</td></tr>
  <tr><td><code>MSXG</code></td><td>MSX-MUSIC 드럼</td><td>MUCOMSX.</td></tr>
  <tr><td><code>MSXD–MSXF</code></td><td>MSX PSG</td><td>MUCOMSX.</td></tr>
  <tr><td><code>SCCA–SCCE</code></td><td>SCC / SCC+</td><td>MUCOMSX. 파형 <code>@Wn</code>.</td></tr>
</table>
<p>한 줄에 <code>ABC</code>처럼 파트 문자를 여러 개 쓰면 같은 MML이 각 파트에 들어가고, 같은 파트의 줄은 위에서 아래로 이어집니다. <code>;</code>부터 줄 끝까지는 주석, <code>|</code>는 읽기 위한 마디 표시입니다.</p>

<h3>음표, 길이, 쉼표</h3>
<p>음표는 <code>c d e f g a b</code>, 쉼표는 <code>r</code>입니다. 뒤의 숫자가 길이(4 = 4분음표, 8 = 8분음표)이고, 점(<code>.</code>)은 절반을 더합니다. <code>l</code>은 숫자를 생략했을 때의 기본 길이, <code>o</code>는 옥타브, <code>&gt;</code> <code>&lt;</code>는 한 옥타브 위·아래입니다. <code>&amp;</code>는 붙임줄, <code>^</code>는 앞 음에 길이를 더합니다.</p>
<pre data-ex="notes"></pre>
<pre data-ex="sharps"></pre>
<div class="tip">길이를 클럭 수로 바로 쓰려면 <code>c%24</code>처럼 <code>%</code>를 씁니다. 온음표가 128클럭(<code>C128</code>)일 때 4분음표는 32클럭입니다.</div>

<h3>템포</h3>
<p><code>T</code>는 분당 박자 수(BPM)이며 보통 A 파트에 한 번 씁니다. <code>t</code>는 타이머 값을 직접 지정합니다.</p>
<pre data-ex="tempo"></pre>

<h3>FM 음색</h3>
<p>FM 파트는 음색 <code>@n</code>이 있어야 소리가 납니다. 곡 안에 직접 정의하거나(아래처럼), 음색 파일(<code>#voice</code>)을 첨부합니다. 정의는 두 칸 들여 쓴 <code>@n</code> 다음에 <code>FB,ALG</code> 한 줄, 그리고 오퍼레이터마다 <code>AR,D1R,D2R,RR,D1L,TL,KS,ML,DT</code> 한 줄씩입니다.</p>
<pre data-ex="fmvoice"></pre>
<p>음색 줄에 커서를 두면 알고리즘·파형·엔벨로프 미리보기가 나오고, <b>✎ 편집</b>으로 <a href="#banks">FM 음색 편집기</a>를 엽니다.</p>

<h3>여러 파트 함께</h3>
<pre data-ex="parts"></pre>

<h3>SSG 소리</h3>
<p>SSG 파트(<code>D E F</code>)는 MUCOM88 원래 동작대로 소리 없는 엔벨로프로 시작합니다. <code>@0</code>–<code>@9</code> 프리셋이나 소프트웨어 엔벨로프 <code>E</code>를 주고, <code>v</code>로 음량을 정하세요. <code>P</code>는 톤/노이즈 선택입니다.</p>
<pre data-ex="ssg"></pre>

<h3>리듬 파트</h3>
<pre data-ex="rhythm"></pre>

<h3>반복, 루프, 매크로</h3>
<p><code>[ … ]n</code>은 n번 반복, 그 안의 <code>/</code>는 마지막 회에 거기서 빠져나옵니다. <code>L</code>은 곡이 끝난 뒤 돌아갈 루프 지점입니다. <code>#*n{ … }</code>로 구절을 한 번 정의해 두고 <code>*n</code>으로 부릅니다.</p>
<pre data-ex="repeat"></pre>
<pre data-ex="macro"></pre>

<h3>게이트와 디튠</h3>
<pre data-ex="effects"></pre>

<h3>MSX 음원 (MUCOMSX)</h3>
<p>MUCOMSX 파트로 MSX-MUSIC, MSX PSG, SCC를 OPNA와 함께 또는 따로 쓸 수 있습니다. SCC 파형은 32개 샘플(-128–127)로 된 <code>@Wn:{ … }</code>로 정의합니다.</p>
<pre data-ex="msx"></pre>
<p>MDPlayer4Mac v0.2.4 이후의 <b>MucoMSX 칩 확장 명령</b>(<code>?</code>로 시작하는 두 글자 명령)으로 엔벨로프, 비브라토, 공유 구절, 효과 프로그램 등을 쓸 수 있습니다. 압축 줄은 <code>?XU</code>로 시작해 <code>!</code>로 끝납니다.</p>
<pre data-ex="ext"></pre>
<p>더 많은 예는 <b>새로</b>의 MSX 확장 템플릿 다섯 개와 <a href="#ref-msx">MucoMSX 칩 확장 레퍼런스</a>를 보세요.</p>
`,
  },
  {
    id: 'editor',
    title: '편집기',
    html: `
<h3>색칠과 입력 제안</h3>
<p>파트(연주 색과 같은 색), 음표, 명령, 숫자, 반복·괄호, 매크로, 태그, 주석이 각각 다른 색으로 표시됩니다.</p>
<p>명령 문자, <code>@</code>, <code>*</code>, 줄 첫머리의 <code>#</code>이나 파트 문자를 치면 제안 목록이 나옵니다. 각 명령의 인수 형식과 한 줄 설명이 함께 나오며, 그 파트 종류(FM, SSG, 리듬, ADPCM, MSX 칩)에 맞는 명령만 보입니다. <code>@</code>는 곡에 정의된 음색(SCC 파트에서는 파형)을, <code>*</code>는 매크로를 보여 줍니다. MSX·SCC 파트에서 <code>?</code>를 치면 그 칩의 확장 명령이, 줄 첫머리에서 <code>?</code>를 치면 전역 자원(<code>?WD</code> 파형 등)이 예제와 함께 나옵니다.</p>
<ul>
  <li><kbd>Ctrl+Space</kbd>: 어디서나 목록 열기</li>
  <li><kbd>Tab</kbd> / <kbd>Enter</kbd>: 넣기, <kbd>Esc</kbd>: 닫기</li>
  <li>음표를 칠 때는 목록이 열리지 않습니다.</li>
</ul>

<h3>입력하는 동안 검사</h3>
<p>입력을 잠깐 멈추면 곡이 뒤에서 컴파일됩니다(재생은 끊기지 않습니다). 오류와 경고는 밑줄과 줄 번호 옆 표시로 나타나고, 오른쪽 <b>컴파일 메시지</b>에 목록으로 나옵니다.</p>

<h3>컴파일 메시지 읽기</h3>
<p>메시지마다 코드(E0498, W0412 …), 줄·칸·파트, 해당 줄과 위치를 가리키는 <code>^</code>, 컴파일러 원문, 그리고 <b>무슨 뜻</b>, <b>고치는 법</b>, 명령이면 <b>올바른 형식</b>이 나옵니다. 메시지를 누르면 그 줄로 가고, 빨간 줄(오류)이나 노란 줄(경고)로 표시됩니다. 컴파일러가 위치를 알려 주지 않고 실패하면 MUCPlayground가 곡을 줄여 가며 다시 컴파일해 그 줄을 찾아 줍니다.</p>
<p>컴파일러 메시지 외에 MUCPlayground 자체 검사도 있습니다.</p>
<ul>
  <li><b>PG01 / PG02</b>: 첫 음들의 소리가 나지 않는 파트(SSG/PSG에 <code>@</code>·<code>E</code>가 없음, <code>v</code>가 없음).</li>
  <li><b>PG03</b>: 곡이 지정한 파일(<code>#voice</code>, <code>#pcm</code> 등)이 첨부되지 않음. <b>파일 첨부…</b>와 <b>폴더에서 찾기</b> 버튼이 함께 나옵니다.</li>
  <li><b>MSX19</b>: <code>#pcm</code> 태그의 파일이 없으면 MucoMSX와 같이 컴파일하지 않습니다.</li>
</ul>
<p>모든 코드의 설명은 <a href="#messages">3부 메시지 설명</a>에 있습니다.</p>

<h3>분할 편집</h3>
<p>아래 막대의 <b>분할</b> 버튼으로 같은 곡을 좌우(◫) 또는 위아래(⊟)로 두 번 보여 줍니다. 긴 곡의 두 곳을 동시에 고칠 때 편리하며, 어느 쪽에서 고쳐도 양쪽이 바뀝니다. 가운데 막대를 끌어 크기를 바꾸고, 두 번 누르면 반반이 됩니다.</p>

<h3>미리보기</h3>
<ul>
  <li><b>SCC 파형</b>: <code>@Wn:{…}</code>, <code>?WDn={…}</code> 줄에 커서를 두면 파형 그림이 나오고, 값 개수나 범위가 틀리면 빨간색으로 표시됩니다.</li>
  <li><b>FM 음색</b>: 음색 정의 줄에 커서를 두면 알고리즘, 출력 파형, 오퍼레이터별 엔벨로프가 나옵니다.</li>
  <li>두 미리보기 모두 <b>✎ 편집</b> 버튼으로 편집기를 엽니다(<a href="#banks">음색·파형·PCM</a> 참고).</li>
</ul>

<h3>글자 크기, 메뉴 크기, 도움말</h3>
<p>머리글의 <b>글자</b>로 편집기 글자 크기를, <b>메뉴</b>로 나머지 화면 요소의 크기를 바꿉니다. 모든 버튼에는 하는 일과 단축키를 알려 주는 툴팁이 있습니다(3개 언어).</p>
`,
  },
  {
    id: 'views',
    title: '오른쪽 프레임: 트래커·스코프·문법·건반',
    html: `
<p>편집기 아래의 <b>🎼 트래커</b>, <b>∿ 스코프</b>, <b>📖 문법</b>, <b>🎹 건반</b>은 화면을 나눠 오른쪽 프레임에 각 뷰를 엽니다(좁은 화면에서는 위아래). 가운데 막대를 끌어 폭을 바꿉니다. 채널 뷰가 열려 있을 때도 같은 오른쪽 프레임을 씁니다.</p>

<h3>트래커: 패턴</h3>
<p>곡을 Furnace 스타일의 트래커 패턴으로 보여 줍니다. 파트마다 열이 하나이고, 한 행은 <b>행</b> 설정(온음표의 1/4–1/64)만큼의 길이입니다. 칸에는 그 행에서 시작하는 음(<code>C#4</code>), 음색(<code>@</code>)과 음량(<code>v</code>, 16진수)이 나오고, 음 뒤의 쉼표는 <code>OFF</code>, 이어지는 음은 막대로 표시됩니다. 반복이나 매크로에서 온 음은 흐리게 나옵니다.</p>
<ul>
  <li>텍스트와 트래커는 서로 따라갑니다. 커서를 옮기면 트래커 커서가, 칸을 누르면 텍스트의 해당 토큰이 표시됩니다.</li>
  <li><b>직접 편집</b>: 칸을 누르고 보이는 형식대로 입력합니다. <code>C#4</code>, <code>D-5</code>, <code>OFF</code>, <code>...</code>(쉼표), <code>@</code>/<code>v</code> 칸은 16진수 두 자리입니다(WAV 파트의 <code>@</code>는 세 자리, <code>001</code>–<code>400</code>). <b>입력</b>을 트래커식으로 바꾸면 <kbd>Z S X D C</kbd> … / <kbd>Q 2 W 3 E</kbd> … 한 키로 음을 넣습니다.</li>
  <li><kbd>Delete</kbd>: 쉼표로, <kbd>1</kbd>: 음 끄기(OFF), <b>간격</b>: 입력 후 커서가 내려가는 행 수.</li>
  <li><kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd>: 트래커 편집 되돌리기/다시, <kbd>?</kbd>: 키 목록.</li>
  <li>재생 중에는 연주하는 행이 가운데 오도록 스크롤됩니다. 손으로 스크롤하면 잠깐 멈춥니다.</li>
</ul>

<h3>트래커: 롤</h3>
<p><b>보기: 롤</b>은 같은 음을 피아노 롤로 보여 줍니다. 시간은 고정된 빨간 연주선을 지나 왼쪽으로 흐르고, 음은 파트 색 막대로, 지금 울리는 음은 흰색으로 표시됩니다. 리듬·드럼·효과 파트는 맨 위 줄에 회색 표시로 나옵니다. <b>행</b>이 확대 정도이고, 멈춘 동안 휠이나 <kbd>←</kbd> <kbd>→</kbd>로 둘러봅니다. 음을 누르면 텍스트에서 그 위치를 보여 줍니다. 롤은 보기 전용이고 편집은 패턴에서 합니다.</p>

<h3>트래커: MML</h3>
<p><b>보기: MML</b>은 지금 연주되는 MML 줄만 파트마다 한 줄씩 보여 줍니다. 행 번호, 파트, 적힌 그대로의 MML이 나오고, 연주 중인 음표는 노란색, 쉼표는 파란색으로 표시됩니다. 파트가 다음 줄로 넘어가면 줄이 바뀝니다. 음표가 없는 파트와 먼저 끝난 파트는 나오지 않습니다. 매크로 안의 음은 파트 줄의 <code>*n</code>에 표시됩니다. 위에는 곡 제목, 마디와 박, 진행 막대가 있습니다. 화면보다 긴 줄은 연주 중인 음이 보이도록 옆으로 움직입니다. 멈춘 동안에는 <kbd>←</kbd> <kbd>→</kbd>로 한 박자씩(<kbd>Shift</kbd>와 함께면 한 마디씩) 옮기고, 음을 누르면 텍스트에서 그 위치를 보여 줍니다.</p>

<h3>오실로스코프</h3>
<p>연주 중인 곡의 채널마다 오실로스코프를 하나씩 그립니다. 패널마다 파트 이름과 칩, 지금 연주하는 음이나 명령이 나오고, 파형은 흔들리지 않도록 상승 지점에 맞춰집니다.</p>
<ul>
  <li><b>시간폭</b>: 보여 줄 파형 길이(5–100 ms).</li>
  <li><b>레벨</b>: 패널 아래의 흰 막대가 채널의 음량을 나타냅니다.</li>
  <li><b>모든 채널</b>: 아직 소리 내지 않은 채널까지 모두 보여 줍니다.</li>
  <li><b>믹스</b>: 모든 채널이 섞여 나가는 소리를 맨 아래에 함께 그립니다.</li>
</ul>
<p>MUC, MUB, VGM 모두 채널별로 나옵니다(VGM은 YM2608·YM2203·YM2610·YM2151·YM2612·SN76489·AY8910·YM2413·SCC). 파형은 에뮬레이터 안의 채널 출력을 직접 읽은 것입니다.</p>

<h3>문법 가이드와 빠른 참조</h3>
<p><b>📖 문법</b>은 오른쪽에 MML 가이드를 엽니다. 위쪽에서 책(MUCOM88 / mucomDotNET 확장 / MucoMSX 칩 확장)을 고르고, 장 버튼이나 검색으로 찾습니다. 항목마다 형식, 설명, 색칠된 예제가 있고 <b>넣기</b>로 예제를 곡에 넣습니다. <b>커서 따라가기</b>를 켜 두면 커서가 있는 명령의 항목이 자동으로 펼쳐집니다(파트에 맞게: 예를 들어 FM 파트의 <code>@</code>는 FM 음색, G 파트의 <code>@</code>는 드럼). 같은 내용이 이 문서의 <a href="#part-ref">2부</a>에 있습니다.</p>
<p>오른쪽 패널의 <b>빠른 참조</b>는 모든 항목을 한 줄씩 보여 주며, 마찬가지로 커서를 따라갑니다. 줄을 누르면 문법 가이드의 그 항목이 열립니다.</p>

<h3>건반: 편집할 때</h3>
<p>편집 중에 <b>🎹 건반</b>을 누르면 편집기 아래에 피아노(3옥타브)가 열립니다. 마우스·터치로 치거나, 피아노를 한 번 누른 뒤 컴퓨터 키보드로 칩니다(<kbd>Z S X D C V G B H N J M</kbd> 아래 옥타브, <kbd>Q 2 W 3 E R 5 T</kbd> … 위 옥타브). <kbd>↑</kbd> <kbd>↓</kbd>나 − / +로 옥타브를 옮깁니다. 소리는 커서가 있는 파트의 FM 음색, SCC 파형, SSG 사각파, 리듬 노이즈를 따라가며, 곡의 다른 음색을 고를 수도 있습니다. 트래커가 열려 있으면 피아노로 친 음이 트래커에 들어갑니다.</p>

<h3>건반: 연주할 때</h3>
<p>건반 모드를 켠 채 곡을 재생하면 피아노 대신 오른쪽 프레임에 <b>파트마다 건반이 한 줄씩</b> 나오고, 연주하는 건반이 파트 색으로 눌립니다. 리듬·드럼 파트는 맨 아래에 드럼 패드(<code>BD SD TOP HH TOM RIM</code> 등, 효과 트랙은 <code>XD0–XD9</code>)로 나와 칠 때마다 반짝입니다. 정지하면 피아노와 원래 오른쪽 뷰가 돌아옵니다.</p>
`,
  },
  {
    id: 'channels',
    title: '채널 뷰',
    html: `
<p><b>▦ 채널 뷰</b>는 편집기 자리에 MDPlayer4Mac과 같은 칩 패널을 보여 줍니다. 채널마다 건반, 음 이름, 주파수, 레벨 미터, 팬, 음색 레지스터가 있고, SCC는 파형 표도 나옵니다. 지원 칩: YM2608, YM2610, YM2203, YM2151, YM2612(DAC 포함), YM2413, SN76489, AY-3-8910, K051649/K052539(SCC/SCC+).</p>

<h3>크기</h3>
<p>아래 막대의 <b>크기</b>는 맞춤 → 100 → 75 → 50 → 25 % 순으로 바뀝니다. 맞춤은 모든 패널이 화면에 들어가는 가장 큰 크기로, 창 크기를 따라갑니다.</p>

<h3>채널별 음량 (페이더)</h3>
<p>MUC와 MUB를 재생할 때는 칩 패널 옆에 채널마다 페이더가 있습니다(MDPlayer4Mac 믹서와 같은 단위, 0.5 dB 단계, −32(−16 dB)부터 +20(+10 dB)까지, 그 아래는 OFF).</p>
<ul>
  <li>끌어서 조절(0에서 잠깐 멈춤), 휠로 0.5 dB씩.</li>
  <li>숫자를 누르면 그 채널을 끄고 켭니다. 페이더를 두 번 누르면 0, VOL을 두 번 누르면 그 칩 전체가 0.</li>
  <li><b>RESET VOL</b>: 모든 채널을 0으로.</li>
  <li>설정은 다음 곡에도 유지되고, 저장하는 파일은 바뀌지 않습니다. VGM은 채널별 음량을 지원하지 않습니다.</li>
</ul>

<h3>VGM·MUB와 오른쪽 프레임</h3>
<p><code>.mub</code>·<code>.vgm</code>을 재생하면 채널 뷰가 자동으로 열립니다. 채널 뷰 옆에서도 트래커·스코프·건반을 열 수 있습니다. MML이 없는 파일은 칩 레지스터 기록에서 음을 읽어 트래커(읽기 전용, 열 이름은 <code>OPNA FM1</code>처럼 칩과 채널)와 채널별 건반에 보여 줍니다. 이 작업은 트래커나 건반을 열었을 때만, 별도 스레드에서 합니다.</p>
`,
  },
  {
    id: 'files',
    title: '파일 열기·저장',
    html: `
<h3>열기</h3>
<ul>
  <li><b>열기…</b>: <code>.muc</code>, <code>.mgs</code>, <code>.mdx</code>(<code>.pdx</code>와 함께), <code>.mub</code>, <code>.vgm</code>, <code>.vgz</code>와 음색·PCM 파일(<code>.dat</code>, <code>.pcm</code>, <code>.bin</code>, <code>.wav</code>)을 엽니다. 곡과 그 파일들을 함께 고르면(<kbd>Ctrl</kbd>/<kbd>⌘</kbd> 또는 <kbd>Shift</kbd>+클릭) 파일이 먼저 첨부된 뒤 곡이 열립니다.</li>
  <li><b>끌어다 놓기</b>: 파일을 페이지에 놓으면 됩니다. <code>.muc</code>는 편집기에 열리고 재생되며(<code>.mgs</code>와 <code>.mdx</code>도 변환되어 같게), <code>.mub</code>/<code>.vgm</code>은 재생됩니다. 폴더를 놓으면 플레이리스트로 열립니다.</li>
  <li><b>폴더…</b>: 내 컴퓨터의 폴더를 열어 곡 목록을 보여 줍니다(이름 검색, 하위 폴더별). 곡을 열면 그 곡이 지정한 파일을 폴더에서 찾아 자동으로 첨부합니다. Chrome·Edge는 폴더를 기억합니다.</li>
</ul>

<h3>음색·PCM 파일 첨부</h3>
<p>곡이 <code>#voice</code>(FM 음색), <code>#sccvoice</code>(SCC 파형), <code>#pcm</code>(ADPCM 샘플), <code>#opl4wavs</code>(OPL4 패키지) 등의 태그로 파일을 지정하거나 기본 파일(<code>voice.dat</code>, <code>SCCVOICE.DAT</code>)을 쓰면 그 파일이 필요합니다. 이름 없는 <code>#pcm</code>은 <code>MUCOMPCM.BIN</code>을 뜻하고, <code>#pcm</code> 태그가 없으면 PCM 파일을 읽지 않습니다. K 파트에 음표가 있으면 태그가 꼭 있어야 합니다(오류 MSX20, MucoMSX와 같음). 긴 이름의 파일은 MSX의 SD 카드처럼 8.3 이름(<code>bosco_pcm.bin</code> → <code>BOSCO_PC.BIN</code>)으로도 찾습니다. 브라우저는 내가 연 파일 옆의 파일을 읽을 수 없으므로 다음 중 하나로 첨부합니다.</p>
<ol>
  <li><b>열기…</b>에서 곡과 함께 고르기</li>
  <li><b>폴더…</b>로 폴더째 열기</li>
  <li>오른쪽 <b>음색 / PCM 추가</b>나 끌어다 놓기</li>
</ol>
<p>첨부되지 않은 파일은 경고 PG03과 함께 <b>파일 첨부…</b>, <b>폴더에서 찾기</b> 버튼으로 알려 줍니다. 저장소 샘플은 같은 폴더에서 자동으로 가져옵니다.</p>

<h3>자동 저장과 내 곡 보호</h3>
<p>편집 중인 곡은 첨부 파일과 함께 브라우저에 자동 저장되어, 다음에 열면 그대로 이어집니다. 샘플이나 다른 파일이 내 곡을 대신하려 할 때 저장하지 않은 변경이 있으면 먼저 묻습니다: <b>.muc로 저장하고 계속</b>, <b>저장하지 않고 계속</b>, <b>취소</b>. 계속하더라도 내 곡은 따로 보관되어 <b>되돌리기</b>로 다시 불러올 수 있습니다.</p>

<h3>저장과 내보내기</h3>
<p><b>💾 저장…</b>을 누르면 아래 다섯 형식을 고르는 대화상자가 열립니다. 마지막으로 고른 형식이 맨 앞에 옵니다. <kbd>Ctrl+S</kbd>는 대화상자 없이 바로 <code>.muc</code>로 저장합니다.</p>
<p><b>2곡 이상인 플레이리스트</b>가 열려 있으면 이어서 어떤 곡을 저장할지 묻습니다. <b>지금 곡만</b>(편집기에 있는 그대로) 또는 <b>플레이리스트 전체</b>이며, <code>.vgm</code>과 <code>.mp3</code>일 때만 묻습니다(<code>.muc</code>, <code>.mub</code>, <code>.wav</code>는 항상 지금 곡만 저장합니다). 전체를 고르면 ZIP 하나로 저장합니다. 각 곡을 편집기에 열지 않고 파일에서 직접 읽어, 그 곡이 지정한 음색·PCM 파일(곡을 열 때처럼 같은 폴더에서 찾음)과 함께 변환하고, <code>.mgs</code>·<code>.mdx</code>는 MUC로 변환해서 씁니다. 목록의 <code>.mub</code>도 <code>.vgm</code>이나 MP3로 만들고, <code>.vgm</code>/<code>.vgz</code>는 그대로 또는 MP3로 저장합니다. 실패한 곡은 빼고, 어떤 곡을 왜 뺐는지 상태 표시줄에 알려 줍니다. 진행 창에 지금 처리 중인 곡이 보이고, 취소로 멈출 수 있습니다.</p>
<table>
  <tr><th>형식</th><th>내용</th></tr>
  <tr><td>.muc (<kbd>Ctrl+S</kbd>)</td><td>곡을 Shift-JIS, CR+LF로 저장합니다(MSX에서 바로 쓸 수 있는 형식). Shift-JIS로 쓸 수 없는 글자(한글, 이모지 등)가 있으면 <code>?</code>로 바뀌므로 먼저 알려 줍니다.</td></tr>
  <tr><td>.mub</td><td>MUCPlayground 컴파일러의 출력(MDPlayer4Mac과 같음). 실기에서 쓰기 전에는 확인하세요. MUC에 <code>#pcm</code> 태그가 있으면 저장할 때 PCM을 <b>.mub 안에 넣을지</b>(한 파일, MUC2MUB <code>/P</code>와 같음), <b>따로 저장할지</b>(MUC2MUB에서 <code>/P</code>를 뺀 것과 같음) 묻습니다. 따로 저장하면 PCM을 뺀 .mub와 <code>#pcm</code> 파일(이름이 없으면 <code>MUCOMPCM.BIN</code>)을 ZIP 하나로 받으며, 두 파일을 같은 폴더에 두면 플레이어가 PCM을 읽습니다. <code>#pcm</code> 태그가 없으면 묻지 않고 컴파일한 .mub를 그대로 저장합니다.</td></tr>
  <tr><td>.vgm</td><td>모든 칩 쓰기를 기록한 VGM 1.71. 루프가 있는 곡은 처음부터 한 번 + 루프 한 번 더, 최대 60분.</td></tr>
  <tr><td>.mp3</td><td>여기서 들리는 그대로의 소리입니다. 칩 음량 보정과 채널 뷰 믹서에서 줄이거나 끈 채널이 반영되고, 속도 슬라이더와 상관없이 100% 속도로 만듭니다. 루프(<code>L</code>)가 있는 곡은 끝까지 한 번 + 루프 한 번 더(1+1) 연주한 뒤 3초 동안 페이드아웃하고, 루프가 없는 곡은 끝까지 한 번 연주합니다. 최대 60분입니다. 음질은 고정 192·320·128 kbps 또는 가변 VBR V0(평균 약 245 kbps)·V2(약 190 kbps) 중에서 고릅니다. 제목과 작곡가(<code>#title</code>, <code>#composer</code>)는 파일 태그에 들어갑니다. 재생 중인 곡을 멈추지 않고 따로, 실시간보다 훨씬 빠르게 만듭니다(1분 반 곡이 약 6초). 진행 창에서 취소(<kbd>Esc</kbd>)할 수 있습니다. 인코더는 LAME 3.100이고, MP3를 만들 때만 불러옵니다.</td></tr>
  <tr><td>.wav</td><td>같은 소리를 압축하지 않고 저장합니다. 44.1 kHz 16비트 스테레오, 1분에 약 10 MB이며 엔진이 내는 소리와 샘플 단위로 같습니다.</td></tr>
</table>
<p>원래 음원을 유지한 스트림MUB를 저장하려면 MUC에 <code>#mucomsx</code>를 한 줄로 추가하세요.</p>
<p><strong>▶ 영상으로 배우기</strong> <a href="https://www.youtube.com/watch?v=PYAtXS7C0qo" target="_blank" rel="noopener noreferrer">#mucomsx 태그의 용도와 사용법</a></p>
<div class="warn">주석에 한글을 쓰면 편집기에서는 보이지만 <code>.muc</code>로 저장할 때 <code>?</code>로 바뀝니다. 오래 보관할 메모는 영어나 일본어로 쓰거나 공유 링크로 보관하세요.</div>

<h3>.mgs(MGSDRV) 열기</h3>
<p><code>.mgs</code>는 MSX의 PSG, SCC, MSX-MUSIC용 MGSDRV 음악 데이터입니다. 하나만 열거나 놓아도 되고 플레이리스트에 넣어도 됩니다. MUC로 변환되어 <code>이름.MUC</code>로 편집기에 들어가고 재생되며, 그 뒤로는 보통의 MUC처럼 편집하고 저장합니다. 압축된 파일과 MGSDRV 3.04 이전 파일도 읽습니다.</p>
<p>결과는 원곡의 복사본이 아니라 <b>OPNA용 편곡</b>입니다. PSG 트랙은 SSG(<code>D E F</code>)로, MSX-MUSIC 음색은 OPNA FM 음색(<code>A B C H I J</code>)으로, 리듬은 OPNA 리듬(<code>G</code>)으로 가고, SCC는 그대로(<code>SCCA</code>–<code>SCCE</code>) 둡니다. FM 트랙이 7–9개인 곡은 최대 3개를 MSX-MUSIC 파트(<code>MSXA</code>–<code>MSXC</code>)에 남깁니다. 음표, 길이, 반복, 템포는 그대로 옮기고, 음색·엔벨로프·비브라토·슬라이드는 원곡에 맞춘 근사입니다. <code>?</code> 명령을 쓰지 않으므로 곡 크기 한도는 보통의 65,536바이트입니다.</p>
<p><b>클럭.</b> MGS는 온음표를 192스텝으로 세고, MUC는 보통 스텝마다 한 클럭을 씁니다(<code>C192</code>). 파트가 많고 템포가 빠른 곡은 그대로면 3.58MHz Z80의 MUCPLAY·MUBPLAY가 제때 연주하지 못하므로, 그런 곡은 클럭을 성기게 잡습니다(<code>C96</code>, <code>C64</code>, <code>C48</code>: 2, 3, 4스텝에 한 클럭, 초당 30클럭 아래로는 내리지 않음). 이때 MUC 머리의 주석 줄에 표시됩니다. 클럭에 딱 맞지 않는 길이는 그 자리에서 반올림하므로 파트끼리 어긋나지 않고, 엔벨로프와 비브라토의 빠르기는 그대로입니다. MGSDRV 자체는 초당 60번 움직입니다. 파트들의 비브라토가 합쳐서 초당 700스텝을 넘는 곡은 비브라토를 클럭마다가 아니라 2클럭마다 움직이게 씁니다(폭은 그대로이고 주기는 그 조건에서 가장 가까운 값). 이것도 주석 줄에 표시됩니다.</p>
<p>옮기지 못한 것은 상태 줄과 MUC 맨 위의 주석 줄에 적힙니다. 레지스터 직접 쓰기(<code>y</code>, 대부분 드럼 음높이), PSG 하드웨어 엔벨로프, MSX-MUSIC 파트의 엔벨로프입니다. 손상된 파일이나 MUC로 바꾸면 너무 길어지는 파일은 열지 않고 상태 줄에 이유를 보여 줍니다.</p>

<h3>.mdx(MXDRV) 열기</h3>
<p><code>.mdx</code>는 샤프 X68000의 드라이버 MXDRV의 음악 데이터입니다. YM2151용 FM 8트랙과 ADPCM 트랙이 있고, ADPCM 샘플은 <code>.pdx</code> 파일에 들어 있습니다. <code>.mdx</code>를 그 <code>.pdx</code>와 함께 열거나 놓으면(폴더에서는 PDX를 이름으로 찾습니다) MUC로 변환되어 <code>이름.MUC</code>로 편집기에 들어가고 재생됩니다. 모음집에 많은 LZX(0.32, 0.42) 압축 파일은 읽을 때 풀립니다.</p>
<p>OPNA용 편곡입니다. FM 6트랙은 음색과 함께 OPNA의 FM으로 가고, 7~8트랙을 쓰는 곡은 파형으로 가장 잘 담기는 두 트랙이 SCC(<code>SCCA</code>, <code>SCCB</code>)로 가며 그 음색은 32샘플 파형이 됩니다. 그중 한 트랙은, 원본에 더 가깝고 곡이 허락하면 MSX-MUSIC(<code>MSXA</code>, 사용자 음색 <code>?IU</code>)으로 갑니다. 이런 MUC는 14,976바이트까지만 되고 Z80에 더 부담이 되므로, 긴 곡이나 그 때문에 클럭을 낮춰야 하는 곡은 SCC에 둡니다. 그래도 MSX-MUSIC을 쓰려면 페이지 주소에 <code>?spare=opll</code>을 붙이세요(SCC로 고정하려면 <code>?spare=scc</code>). OPNA 자체의 여섯 드럼(베이스 드럼, 스네어, 심벌, 하이햇, 탐, 림 쇼트)과 소리가 비슷한 샘플은, 곡에 도움이 될 때 OPNA의 리듬 파트 <code>G</code>로 연주합니다: 샘플이 PCM 뱅크에 담을 수 있는 것(32개, 256KB)보다 많거나, ADPCM 채널 하나로는 함께 낼 수 없는 겹치는 타격이 있을 때입니다. 이때 드럼은 곡의 샘플이 아니라 OPNA의 소리로 납니다. 페이지 주소에 <code>?drums=never</code>를 붙이면 모든 샘플을 <code>K</code> 파트에 두고, <code>?drums=always</code>를 붙이면 그런 샘플이 있을 때 항상 리듬 파트를 씁니다. 샘플이 뱅크에 담을 수 있는 것(32개, 256KB, 개당 64KB)보다 많아도 곡은 그대로 변환됩니다: 상태 줄에 <i>PCM 일부 실패</i>가 나오고, 들어가지 못한 샘플은 무음이 되며 MUC 머리 주석에 나열되고, 그 소리는 WAV 파일로 첨부됩니다. <b>PCM</b> 탭에서 자리를 만들고(편집: 자르기, 리샘플) 가져오면 됩니다. ADPCM 트랙은 <code>K</code> 파트가 되고, 곡이 쓰는 샘플은 PCM 뱅크(<code>이름.BIN</code>, <code>#pcm</code>이 가리킴)가 됩니다. 뱅크는 첨부되므로 MUC와 함께 저장하세요. PCM8(ADPCM 여러 트랙)은 트랙들을 한 채널에 겹쳐 놓고, 샘플이 겹치는 곳은 미리 섞어 별도의 샘플로 만듭니다.</p>
<p>옮기지 못하는 것: DT2, YM2151 자체의 LFO와 노이즈, 레지스터 직접 쓰기, SCC로 간 트랙의 팬. 곡마다 빠진 것은 MUC 머리의 주석 줄에 적힙니다. PDX가 없으면 ADPCM 파트 없이 열립니다. 3.58MHz Z80의 MUCPLAY·MUBPLAY가 제때 연주하지 못할 곡은 2틱에 한 클럭으로 잡습니다.</p>
<h3>.mub · .vgm · .vgz 재생</h3>
<p><b>열기…</b>나 끌어다 놓기로 재생합니다. <code>.mub</code>는 편집기 엔진으로, <code>.vgm</code>/<code>.vgz</code>는 MDPlayer4Mac의 VGM 플레이어로 재생합니다(처음 한 번 약 7 MB를 받습니다). 재생하면 채널 뷰가 자동으로 열립니다.</p>
<p><b>OPL4(YMF278B) 곡의 ROM 음색</b>: OPL4의 웨이브 음색 중 ROM 음색은 야마하의 샘플 ROM <code>yrw801.rom</code>(2 MB)에서 나옵니다. 이 ROM은 이 사이트에 들어 있지 않습니다. 가지고 있는 파일을 <b>열기…</b>나 끌어다 놓기로 한 번 넣으면(이름에 <code>yrw801</code>이 들어간 파일) 이 브라우저에 저장되어 다음부터 OPL4 곡에 쓰입니다. 곡이나 공유 링크에는 들어가지 않습니다. 넣지 않았으면 대신 내장된 <b>무료 GM 웨이브 세트</b>(<code>opl4/opl4-gm-free.rom</code>)로 냅니다. 무료 사운드폰트 FluidR3Mono(MIT)의 소리로 만든 것으로, 음색 번호마다 같은 종류의 악기가 같은 음높이로 나지만 야마하 원본 소리는 아닙니다. 이때는 재생할 때 상태 줄에 그렇다고 알려 줍니다. 예제 메뉴의 <b>OPL4_GM_FreeWaveSet</b>에서 GM 악기 128개와 드럼을 차례로 들어 보거나(OPL4 GM Tour) 짧은 데모 곡(OPL4 GM Demo)을 들을 수 있습니다. 다른 파일을 넣으면 바뀌고, 브라우저의 사이트 데이터를 지우면 없어집니다.</p>
`,
  },
  {
    id: 'samples',
    title: '샘플과 템플릿',
    html: `
<h3>샘플…</h3>
<p>저장소의 <a href="https://github.com/ToughkidDev/MUCOMSX/tree/main/Samples">Samples</a> 폴더를 트리로 보여 줍니다. 폴더를 누르면 열리고 닫히며(숫자는 그 폴더와 하위 폴더의 곡 수, 연 폴더는 페이지가 열려 있는 동안 유지됩니다), 위의 검색 상자로 이름을 찾으면 맞는 곡이 있는 폴더가 모두 열립니다. 곡을 누르면 <code>.muc</code>는 편집기에 열리고(음색·PCM 파일도 같은 폴더에서 가져옴) <code>.mub</code>/<code>.vgm</code>/<code>.vgz</code>는 재생됩니다.</p>
<ul>
  <li>폴더 옆의 <b>📂</b>는 그 폴더의 곡 전체를 플레이리스트로 엽니다.</li>
  <li>목록은 GitHub에서 실시간으로 읽으므로, 저장소에 올린 곡이 바로 나옵니다. 10분 동안 기억하며 <b>새로고침</b>으로 다시 읽습니다.</li>
  <li>GitHub에 연결되지 않으면(시간당 약 60회 제한 등) 페이지에 내장된 목록을 씁니다.</li>
  <li>VGM 앨범은 <code>Samples/VGMs</code>에 있고 MUC 폴더 뒤에 나옵니다.</li>
</ul>

<h3>새로 만들기: 템플릿</h3>
<p><b>새로</b>는 곡을 시작할 템플릿 목록을 엽니다. 모든 템플릿은 영어·일본어 주석이 달려 있고, 메시지 없이 컴파일되며, 모든 파트가 8마디입니다. 저장하지 않은 곡이 있으면 다른 곡을 열 때처럼 먼저 묻고, 앞의 곡은 <b>되돌리기</b>로 되돌릴 수 있습니다.</p>
<table>
  <tr><th>템플릿</th><th>내용</th></tr>
  <tr><td>OPNA + MSX 칩</td><td>일반 MML로 OPNA FM·리듬과 MSX-MUSIC, MSX PSG, SCC 다섯 파트를 함께 씁니다.</td></tr>
  <tr><td>MSX 확장: 모든 칩</td><td>MucoMSX 칩 확장 명령으로 모든 MSX 칩을 함께.</td></tr>
  <tr><td>MSX 확장: OPNA + MSX</td><td>OPNA FM·리듬과 확장 명령 MSX 파트(<code>C112</code>, <code>t198</code>로 맞춤).</td></tr>
  <tr><td>MSX 확장: SCC</td><td><code>?WD</code> 파형, <code>?EP</code> 엔벨로프, <code>?MV</code> 비브라토, <code>?DB</code> 코러스, <code>?FD</code> 구절, <code>?FB</code> 반복, <code>?FJ</code> 루프.</td></tr>
  <tr><td>MSX 확장: PSG</td><td><code>?XD</code> 효과로 만든 드럼 파트.</td></tr>
  <tr><td>MSX 확장: MSX-MUSIC</td><td><code>@n</code>·<code>?IU</code> 악기, <code>?QP</code> 게이트, <code>?IS</code> 서스테인, <code>?ID</code> 드럼과 <code>?IT</code> 키트.</td></tr>
</table>
<p>저장소의 <code>Samples/Muc/Templates</code>에는 기초, 칩별, 드럼 라이브러리, 장르별 반주, SCC 파형 모음, 완성된 데모(<i>Midnight Pier</i>)도 있습니다.</p>
`,
  },
  {
    id: 'playlist',
    title: '플레이리스트',
    html: `
<p><b>☰ 플레이리스트</b>는 오른쪽에 곡 목록(<code>.muc</code>, <code>.mgs</code>, <code>.mdx</code>, <code>.mub</code>, <code>.vgm</code>, <code>.vgz</code>)을 엽니다. 곡을 누르면 재생하고, ✕로 빼고, <b>비우기</b>로 목록을 비웁니다. 가운데 막대로 폭을 바꿉니다.</p>

<h3>곡 넣기</h3>
<ul>
  <li><b>목록 위에 끌어다 놓기</b>: 끝에 추가만 합니다.</li>
  <li><b>다른 곳에 끌어다 놓기</b>: 추가하고 바로 재생합니다(함께 놓은 음색·PCM 파일도 같이 갑니다).</li>
  <li><b>폴더 놓기</b>: 플레이리스트가 켜지고 그 폴더의 모든 곡이 들어갑니다.</li>
  <li><b>샘플의 📂</b>: 그 저장소 폴더의 곡을 엽니다. 목록에 이미 곡이 있으면 <b>새 플레이리스트</b>로 할지 <b>끝에 추가</b>할지 묻습니다.</li>
</ul>

<h3>연속 재생</h3>
<p>2곡 이상이면 ⏮ ⏭와 루프 버튼이 켜집니다. <b>한 번</b> 모드에서는 곡이 끝날 때마다(루프가 있는 곡은 1+1 뒤) 다음 곡으로 넘어가 마지막 곡까지 연주하고, <b>랜덤</b> 모드에서는 다른 곡이 무작위로 이어집니다. 자세한 내용은 <a href="#play">재생</a>을 보세요.</p>

<h3>플레이리스트 공유</h3>
<p>저장소 폴더 하나로 만든 플레이리스트는 위쪽 <b>🔗 공유</b>나 머리글의 공유 버튼으로 링크를 만들 수 있습니다(<code>?playlist=VGMs/MSX_VampireKiller_Enhanced&amp;song=…</code>). 나중에 그 폴더에 추가된 곡도 링크를 열 때 함께 나옵니다.</p>
`,
  },
  {
    id: 'banks',
    title: '음색·파형·PCM 뱅크와 편집기',
    html: `
<h3>FM 뱅크</h3>
<p><strong>▶ 영상으로 배우기</strong> <a href="https://youtu.be/shzcwZWtg9w" target="_blank" rel="noopener noreferrer">FM 음색 만들기</a></p>
<p>오른쪽 <b>🎛 FM 뱅크</b>는 오른쪽 프레임에 곡의 FM 음색 목록을 엽니다. 음색 파일(<code>#voice</code>)의 음색과 MUC 안에 정의한 음색이 함께 나오고, 각각 <code>DAT</code>, <code>MUC</code>, <code>MUC▸DAT</code>(같은 번호가 둘 다 있으면 MUC가 이김)로 표시됩니다. 이름, 알고리즘, 피드백, 곡에서 쓰인 횟수가 나옵니다.</p>
<table>
  <tr><th>버튼</th><th>키</th><th>하는 일</th></tr>
  <tr><td>추가</td><td><kbd>Insert</kbd> <kbd>N</kbd></td><td>빈 번호에 Furnace 기본 음색 추가</td></tr>
  <tr><td>삭제</td><td><kbd>Delete</kbd></td><td>음색 삭제(쓰이고 있으면 물음)</td></tr>
  <tr><td>편집</td><td><kbd>Enter</kbd> <kbd>E</kbd></td><td>FM 음색 편집기 열기</td></tr>
  <tr><td>이름</td><td><kbd>F2</kbd> <kbd>R</kbd></td><td>파일 음색 이름(6자)</td></tr>
  <tr><td>→DAT / →MUC</td><td><kbd>D</kbd> / <kbd>M</kbd></td><td>MUC 음색을 파일로 옮기기 / 파일 음색을 MUC로 복사</td></tr>
  <tr><td>가져오기</td><td><kbd>I</kbd></td><td><code>.dat</code>, <code>.muc</code>, <code>.mub</code>, <code>.vgm</code>/<code>.vgz</code>에서 음색 가져오기(VGM은 키온 때의 음색)</td></tr>
  <tr><td>불러오기 / 저장</td><td><kbd>L</kbd> / <kbd>S</kbd></td><td>음색 파일 쓰기 / 내려받기</td></tr>
  <tr><td>↶</td><td><kbd>U</kbd> <kbd>Ctrl+Z</kbd></td><td>파일 변경 되돌리기 (곡의 글도 함께 바꾼 단계는 둘 다)</td></tr>
  <tr><td>↷</td><td><kbd>Y</kbd> <kbd>Ctrl+Shift+Z</kbd></td><td>되돌린 것을 다시 하기</td></tr>
  <tr><td>듣기 / @n 넣기</td><td><kbd>Space</kbd> / <kbd>@</kbd></td><td>음색 듣기 / 커서 위치에 <code>@n</code> 쓰기</td></tr>
</table>
<p><kbd>Ctrl</kbd>/<kbd>⌘</kbd>+클릭, <kbd>Shift</kbd>+클릭으로 여러 개를 골라 한꺼번에 삭제·이동할 수 있습니다. <kbd>F6</kbd>는 텍스트와 뱅크 사이를 오가고, <kbd>?</kbd>는 키 목록을 보여 줍니다. <b>대상</b>으로 추가·가져온 음색이 파일로 갈지 MUC로 갈지 정합니다.</p>

<h3>SCC 뱅크</h3>
<p><strong>▶ 영상으로 배우기</strong> <a href="https://youtu.be/_j-AyaMZ8ek" target="_blank" rel="noopener noreferrer">SCC 파형 만들기</a></p>
<p><b>〰 SCC 뱅크</b>는 SCC 파형(<code>#sccvoice</code> 파일, MUC의 <code>@Wn:{…}</code>, <code>?WDn={…}</code>)을 같은 방식으로 다룹니다. 파형 그림과 모양(사인, 톱니, 사각, 펄스, 삼각)이 나오며, <code>.dat</code>(SCWD), <code>.muc</code>, <code>.vgm</code>/<code>.vgz</code>, Furnace <code>.fur</code>/<code>.fuw</code>에서 가져올 수 있습니다.</p>

<h3>PCM 뱅크</h3>
<p><strong>▶ 영상으로 배우기</strong> <a href="https://youtu.be/jhM0_JX8Ucg" target="_blank" rel="noopener noreferrer">PCM 뱅크 만들기</a></p>
<p><b>🥁 PCM 뱅크</b>는 ADPCM 파트(<code>K</code>)의 샘플 <code>@1</code>–<code>@32</code>를 보여 줍니다. PCM 파일(<code>#pcm</code>, 이름이 없으면 <code>MUCOMPCM.BIN</code>)이나 MUC의 <code>#@pcm</code> 줄에서 읽으며, 파형, 길이, 크기, 쓰인 횟수와 칩 용량(256 KB) 중 사용량이 나옵니다. 누르면 칩과 같은 소리로 들립니다. <code>.wav</code>, mp3·ogg·flac 등 브라우저가 읽을 수 있는 소리, PCM 뱅크, <code>.mub</code>, <code>.vgm</code>/<code>.vgz</code>에서 가져올 수 있습니다.</p>

<h3>OPL4 뱅크 (웨이브 패키지)</h3>
<p>기존 MUC를 OPL4용으로 변환하려면 <code>#opl4</code>만 한 줄로 추가하세요. MoonSound용 FM·PCM 파트를 직접 쓸 때는 두 태그를 생략하고 <code>OP3A</code>·<code>WAVA</code> 같은 전용 채널을 사용하세요.</p>
<p><strong>▶ 영상으로 배우기</strong> <a href="https://www.youtube.com/watch?v=r5zDSzlPO6M" target="_blank" rel="noopener noreferrer">MSX MoonSound MML(OPL4) 지원</a></p>
<p><b>🌊 OPL4 웨이브</b>는 OPL4 MML 곡(<code>WAVA</code>, <code>OP3A</code> 등의 줄이 있는 곡)이 쓰는 것을 보여 줍니다. 곡에 적은 것과 <code>#opl4wavs</code>로 지정한 패키지(<code>.o4w</code>)의 것이 함께 나오고, 같은 번호가 둘 다 있으면 곡의 것이 이깁니다. 탭은 셋입니다.</p>
<table>
  <tr><th>탭</th><th>담긴 것</th><th>가져올 수 있는 것</th></tr>
  <tr><td>웨이브</td><td><code>WAV</code> 줄의 악기 <code>@1</code>–<code>@1024</code>. 샘플, 엔벨로프, 악기에 딸린 명령</td><td><code>.wav</code>(루프와 기준음 유지), Furnace <code>.fui</code>, mp3·ogg·flac, 다른 <code>.o4w</code></td></tr>
  <tr><td>OPL 음색</td><td><code>OP3</code> 줄의 음색 <code>@0</code>–<code>@255</code></td><td>Furnace OPL <code>.fui</code>, 텍스트 음색 파일, <code>.muc</code>, <code>.o4w</code></td></tr>
  <tr><td>표</td><td><code>?VE</code> 음량, <code>?KE</code> 피치, <code>?PE</code> 팬, <code>?KT</code> 음높이</td><td><code>.muc</code>, <code>.o4w</code></td></tr>
</table>
<p><strong>▶ 영상으로 배우기</strong> <a href="https://www.youtube.com/watch?v=9sxNIpm2FIk" target="_blank" rel="noopener noreferrer">OPL4 웨이브 패키지(.o4w) 만들기</a></p>
<ol>
  <li><b>새로</b>를 누르고 이름을 정하면 빈 패키지가 생기고 <code>#opl4wavs</code> 줄이 곡에 들어갑니다. 있는 패키지는 <b>로드</b>로 엽니다.</li>
  <li><b>가져오기</b>나 <b>폴더</b>로 악기를 넣거나, 곡에 이미 적은 것을 골라 <b>→O4W</b>로 옮깁니다. 악기를 옮기면 그 명령이 고른 표도 함께 갑니다.</li>
  <li><b>저장</b>을 눌러 <code>.o4w</code>를 내려받아 곡과 같은 폴더에 둡니다. 고친 패키지는 바로 재생에 쓰이지만, 디스크의 파일은 저장해야 바뀝니다.</li>
</ol>
<p>OPL4의 샘플은 65,534개까지입니다. 더 긴 WAV는 레이트를 낮춰 길이와 루프를 지킬지, 그대로 자를지 묻습니다. <code>.fui</code>와 <code>.wav</code>에는 악기의 음량과 명령, 표가 들어가지 않으므로 <b>꺼내기</b>와 <b>.fui 저장</b>은 빠지는 것이 있으면 먼저 알려 줍니다. 모두 간직하려면 <code>.o4w</code>로 저장하세요.</p>
<p><b>→O4W</b>에서 번호가 겹치면 빈 번호를 주고 곡에서 고르는 곳도 함께 고칩니다. 옮기기 전후의 <code>.mub</code>를 비교해 연주가 달라지면 옮기지 않습니다. 뱅크의 <b>↶</b>나 글의 <kbd>Ctrl+Z</kbd> 한 번으로 곡과 패키지가 함께 돌아옵니다. <b>번호</b>를 바꿀 때는 이 곡에서 그 번호를 쓰는 곳도 함께 바꿀지 묻습니다. <code>#opl4wavs</code>가 있는 곡은 <code>#opl3voice</code> 파일을 읽지 않습니다. 그래서 그 파일을 쓰던 곡에 첫 패키지를 만들면 음색을 패키지에 함께 넣을지 묻습니다. MML에서 쓰는 법은 레퍼런스의 OPL4 MML에 있습니다.</p>

<h3>FM 음색 편집기</h3>
<p><strong>▶ 영상으로 배우기</strong> <a href="https://youtu.be/shzcwZWtg9w?t=39s" target="_blank" rel="noopener noreferrer">FM 알고리즘과 MULT·TL 조절 (0:39)</a></p>
<p>FM 음색 미리보기나 FM 뱅크의 <b>편집</b>으로 엽니다. Furnace의 FM 악기 편집기를 본뜬 화면으로 알고리즘 8가지 그림, OP1 피드백, 오퍼레이터마다 AR, DR(D1R), SL(D1L), D2R, RR, TL, KS, MULT, DT 슬라이더와 엔벨로프 그림이 있습니다. 캐리어의 TL이 0이 아니면 알려 줍니다. 그 크기는 <code>v</code>가 정하므로, 헤더에 <code>#CarrierCorrection Yes</code>가 없으면 그 TL은 쓰이지 않습니다. <b>▶ 듣기</b>(o1–o7, 근사 소리), 오퍼레이터 복사·붙여넣기, <b>초기화</b>, 되돌리기를 쓸 수 있고, <b>적용</b>/<b>완료</b>는 원래 줄 모양과 주석을 지키며 다시 씁니다.</p>

<h3>SCC 파형 편집기</h3>
<p><strong>▶ 영상으로 배우기</strong> <a href="https://youtu.be/_j-AyaMZ8ek?t=58s" target="_blank" rel="noopener noreferrer">삼각파 그리기와 펄스파 듀티 조절 (0:58)</a></p>
<p>파형 미리보기의 <b>✎ 편집</b>으로 엽니다. 마우스나 손가락으로 그리거나, <i>모양</i> 탭(사인·삼각·톱니·펄스, 배음 16개)이나 <i>FM</i> 탭(오퍼레이터 4개)으로 만들고, <i>도구</i>(이동, 부드럽게, 증폭, 정규화, 반전, 뒤집기 등)로 다듬습니다. 값을 10진수·16진수로 직접 칠 수도 있고, <b>▶ 듣기</b>로 o2–o6에서 들어 봅니다. <b>적용</b>은 <code>@Wn:{…}</code>(MucoMSX 파형은 <code>?WDn={…}</code>) 한 줄로 다시 씁니다.</p>

<h3>PCM 샘플 편집기</h3>
<p><strong>▶ 영상으로 배우기</strong> <a href="https://youtu.be/jhM0_JX8Ucg?t=54s" target="_blank" rel="noopener noreferrer">킥 샘플의 파형 편집 (0:54)</a></p>
<p>PCM 뱅크의 <b>편집</b>으로 엽니다(Furnace 샘플 편집기 스타일). 파형을 끌어 선택하고 휠로 확대하며, <b>자르기</b>, <b>삭제</b>, <b>무음</b>, <b>페이드 인/아웃</b>, <b>정규화</b>, <b>증폭 %</b>, <b>뒤집기</b>, <b>반전</b>, <b>DC 제거</b>, <b>리샘플</b>(o1 c 16.1 kHz 등)을 씁니다. <b>▶ 듣기</b>는 원래 속도나 음 높이로, <i>칩처럼</i>을 켜면 ADPCM-B로 인코딩했다 되살린 소리로 들려줍니다.</p>

<h3>OPL4의 편집기</h3>
<p>OPL4 뱅크의 <b>편집</b>이나, 줄의 <code>@5</code>, <code>?VE3</code>에 커서를 두었을 때 나오는 미리보기의 <b>편집</b>으로 엽니다. 편집기 위쪽에 곡의 것인지 패키지의 것인지 나옵니다. 패키지의 것이면 <b>이 곡에서만 바꾸기</b>로 고친 것을 같은 번호로 곡에 적고 패키지는 그대로 둘 수 있습니다.</p>
<ul>
  <li><b>웨이브 악기 편집기</b>: 샘플과 루프, 엔벨로프, LFO, 음역. 음역에 없는 음은 가장 가까운 음역의 샘플로 나고, 빈 곳은 버튼 하나로 채웁니다. 기준음은 <code>o4a</code>나 <code>A4</code>처럼 적습니다. <i>움직임과 명령</i>에서 악기에 걸 표와 명령을 고릅니다.</li>
  <li><b>OPL FM 음색 편집기</b>: 오퍼레이터 2개나 4개의 음색.</li>
  <li><b>표 편집기</b>: 점을 끌어 음량, 피치, 팬의 모양을 그리고, <code>?KT</code>는 음마다 막대로 조율합니다. <b>▶ 듣기</b>는 고른 악기나 OPL 음색에 표를 걸어, 곡과 같은 컴파일러로 들려줍니다.</li>
</ul>
<p>적용하지 않은 변경이 있을 때 다른 곡이나 패키지를 열면 <b>적용하고 계속</b>, <b>버리고 계속</b>, <b>취소</b> 가운데 고르게 묻습니다. 취소하면 편집기는 그대로입니다. 패키지에 쓰지 못한 때(명령이 너무 긴 때 등)도 편집기가 닫히지 않고 까닭을 알려 줍니다.</p>
`,
  },
  {
    id: 'share',
    title: '공유 링크',
    html: `
<p>머리글의 <b>🔗 공유</b>는 지금 열려 있는 것을 여는 링크를 만듭니다. 서버가 없으므로 링크 자체에 곡이 담기며, 아무것도 업로드되지 않습니다.</p>

<h3>무엇이 공유되나</h3>
<table>
  <tr><th>지금 열려 있는 것</th><th>링크</th></tr>
  <tr><td>저장소 폴더로 만든 플레이리스트</td><td><code>?playlist=폴더&amp;song=곡</code></td></tr>
  <tr><td>채널 뷰의 저장소 <code>.mub</code>/<code>.vgm</code></td><td><code>?sample=VGMs/…/곡.vgz</code></td></tr>
  <tr><td>채널 뷰의 내 <code>.mub</code>/<code>.vgm</code></td><td>파일을 링크에 담음 <code>#f=…</code>(압축 후 최대 96 KB)</td></tr>
  <tr><td>고치지 않은 저장소 샘플</td><td><code>?sample=Muc/…/곡.muc</code></td></tr>
  <tr><td>고치지 않은 내장 예제·템플릿</td><td><code>?ex=demo</code>, <code>?ex=template</code>, <code>?ex=extScc</code> …</td></tr>
  <tr><td>그 밖의 곡</td><td>텍스트를 압축해 링크에 담음 <code>#s=…</code>. 저장소에서 온 첨부 파일은 경로로, 내 작은 파일(합계 24 KB까지)은 링크 안에 담깁니다.</td></tr>
</table>

<h3>함께 담기는 것</h3>
<ul>
  <li>트래커나 스코프가 열려 있으면 <code>&amp;view=tracker</code> / <code>&amp;view=scope</code>가 붙어, 링크를 열 때 같은 뷰가 열립니다.</li>
  <li>재생·일시정지 중에 만든 링크에는 <code>&amp;play=1</code>이 붙어, 열자마자 재생을 시작합니다(브라우저가 첫 클릭을 요구할 수 있음). 정지 중에 만든 링크는 열기만 합니다.</li>
</ul>
<p>공유 창에는 링크와 <b>복사</b> 버튼(휴대폰은 시스템 공유)이 있고, 링크에 무엇이 담겼는지 알려 줍니다. 8,000자가 넘으면 일부 메신저가 링크를 자를 수 있다고 경고합니다.</p>

<h3>링크를 열었을 때</h3>
<p>링크로 열면 주소는 바로 정리되고, 내가 쓰던 곡은 따로 보관됩니다. 위쪽 안내의 <b>되돌리기</b>로 첨부 파일과 함께 다시 불러옵니다.</p>
`,
  },
  {
    id: 'player',
    title: '플레이어 모드',
    html: `
<p>머리글의 <b>🎧 플레이어 모드</b>는 곡을 멈추고 편집기 자리에 <a href="https://toughkiddev.github.io/MDPlayer4Mac/MDPlayer4Web/">MDPlayer4Web</a>을 띄웁니다. MDPlayer4Mac의 웹판으로, 여러 형식의 음악 파일을 재생합니다. 그동안 나머지 화면은 흐리게 잠기고, 버튼을 다시 누르면 플레이어가 닫히고 편집기가 원래대로 돌아옵니다.</p>
`,
  },
  {
    id: 'keys',
    title: '단축키',
    html: `
<h3>전체</h3>
<table>
  <tr><th>키</th><th>동작</th></tr>
  <tr><td><kbd>Ctrl+Enter</kbd></td><td>재생</td></tr>
  <tr><td><kbd>Ctrl+Shift+Enter</kbd></td><td>커서 줄(선택한 줄) 재생</td></tr>
  <tr><td><kbd>F8</kbd></td><td>일시정지 / 계속</td></tr>
  <tr><td><kbd>Esc</kbd></td><td>정지(제안 목록이 열려 있으면 닫기)</td></tr>
  <tr><td><kbd>Ctrl+S</kbd></td><td>.muc 저장</td></tr>
  <tr><td><kbd>Ctrl+Space</kbd></td><td>입력 제안 열기</td></tr>
  <tr><td><kbd>Tab</kbd> / <kbd>Enter</kbd></td><td>제안 넣기</td></tr>
  <tr><td><kbd>F6</kbd></td><td>텍스트 ↔ 뱅크 이동(뱅크가 열려 있을 때)</td></tr>
</table>
<p>Mac에서는 <kbd>Ctrl</kbd> 대신 <kbd>⌘</kbd>도 됩니다.</p>

<h3>트래커</h3>
<table>
  <tr><th>키</th><th>동작</th></tr>
  <tr><td>방향키, <kbd>PgUp</kbd> <kbd>PgDn</kbd>, <kbd>Home</kbd> <kbd>End</kbd></td><td>이동</td></tr>
  <tr><td><kbd>Ctrl+↑</kbd> / <kbd>Ctrl+↓</kbd></td><td>그 파트의 이전 / 다음 음</td></tr>
  <tr><td><kbd>Enter</kbd> / <kbd>F2</kbd></td><td>칸 입력 열기</td></tr>
  <tr><td><kbd>Delete</kbd></td><td>쉼표로</td></tr>
  <tr><td><kbd>1</kbd></td><td>음 끄기(OFF, 트래커 입력)</td></tr>
  <tr><td>숫자패드 <kbd>/</kbd> <kbd>*</kbd></td><td>옥타브 내리기 / 올리기</td></tr>
  <tr><td><kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd></td><td>되돌리기 / 다시</td></tr>
  <tr><td><kbd>?</kbd></td><td>키 목록</td></tr>
</table>

<h3>건반(피아노)</h3>
<p>피아노를 한 번 누른 뒤: <kbd>Z S X D C V G B H N J M</kbd> 아래 옥타브, <kbd>Q 2 W 3 E R 5 T 6 Y 7 U I 9 O 0 P [ = ]</kbd> 위 옥타브, <kbd>↑</kbd> <kbd>↓</kbd> 옥타브 이동.</p>
`,
  },
  {
    id: 'mobile',
    title: 'iPhone·iPad와 브라우저',
    html: `
<ul>
  <li>소리는 탭으로 시작합니다(재생 버튼, 또는 안내가 나오면 아무 곳이나 탭).</li>
  <li>페이지가 미디어 플레이어로 등록되므로 무음 스위치나 iPad 무음 모드에서도 소리가 납니다.</li>
  <li>엔진에는 iOS/iPadOS 16.4 이상이 필요합니다(WebAssembly SIMD, 예외 처리).</li>
  <li>연주 중에도 버튼이 한 번에 눌리도록 터치를 따로 처리합니다.</li>
  <li>좁은 화면에서는 오른쪽 프레임이 아래로 내려가고, 트래커를 열면 편집기 영역이 커집니다.</li>
  <li><b>폴더…</b>로 폴더를 열 때 Chrome·Edge는 폴더를 기억하고, Safari·Firefox는 매번 고릅니다.</li>
</ul>
`,
  },
  {
    id: 'faq',
    title: '문제 해결',
    html: `
<h3>소리가 나지 않아요</h3>
<ul>
  <li>처음 접속했다면 화면을 한 번 누르세요. 브라우저는 클릭 전에는 소리를 막습니다.</li>
  <li>SSG/PSG 파트에 <code>@</code>(또는 <code>E</code>)와 <code>v</code>가 있는지 보세요(경고 PG01/PG02).</li>
  <li>FM 파트에 음색 <code>@n</code>이 정의되어 있는지, 음색 파일이 첨부됐는지 보세요(PG03).</li>
  <li>음량 슬라이더, 채널 뷰의 채널 페이더(OFF)를 확인하세요.</li>
</ul>

<h3>컴파일되지 않아요</h3>
<p>오른쪽 <b>컴파일 메시지</b>에서 빨간 메시지를 누르면 그 줄로 가고, 무슨 뜻과 고치는 법이 나옵니다. <code>#pcm</code> 태그의 파일이 첨부되지 않으면 MSX19로 컴파일하지 않습니다. 파일을 첨부하거나 태그를 지우세요. 코드별 설명은 <a href="#messages">3부</a>에 있습니다.</p>

<h3>음색이나 PCM이 빠진 채 연주돼요</h3>
<p>곡이 쓰는 파일이 첨부되지 않은 경우입니다. 곡을 <b>폴더…</b>로 열거나, <b>열기…</b>에서 곡과 파일을 함께 고르거나, 메시지의 <b>폴더에서 찾기</b>를 누르세요.</p>

<h3>소리가 끊겨요</h3>
<p>"렌더링이 재생을 따라잡는 중입니다" 안내가 나오면 기기가 실시간으로 소리를 만들기 버거운 상태입니다. 다른 탭이나 앱을 줄이고, 스코프·트래커처럼 그리는 뷰를 닫아 보세요. VGM 스코프는 연산을 조금 더 씁니다.</p>

<h3>샘플 목록이 오래됐거나 비어 있어요</h3>
<p>목록은 10분간 기억됩니다. 샘플 창의 <b>새로고침</b>을 누르세요. GitHub API 한도(시간당 약 60회)에 걸리면 페이지에 내장된 목록을 씁니다.</p>

<h3>저장한 .muc에서 글자가 ?로 바뀌었어요</h3>
<p><code>.muc</code>는 Shift-JIS로 저장되어 한글 등은 쓸 수 없습니다. 주석은 영어나 일본어로 쓰세요.</p>

<h3>링크로 연 뒤 내 곡이 사라졌어요</h3>
<p>사라지지 않고 따로 보관됩니다. 위쪽 안내의 <b>되돌리기</b>를 누르세요.</p>
`,
  },
  {
    id: 'about',
    title: '만든 사람과 라이선스',
    html: `
<p>MUCPlayground — Written by ToughkidCST. 소스: <a href="https://github.com/ToughkidDev/MUCOMSX/tree/main/MUCPlayground">github.com/ToughkidDev/MUCOMSX</a></p>
<ul>
  <li><b>MDPlayer4Mac</b>(ToughkidCST): 컴파일러, 드라이버, 칩 에뮬레이터, 채널 뷰. GPL-3.0.</li>
  <li><b>MUCOM88</b> © 古代祐三. CC BY-NC-SA 4.0.</li>
  <li><b>mucomDotNET</b>(kuma4649), <b>MDSound</b>, <b>MDPlayer</b>.</li>
  <li><b>Furnace</b>: 트래커·편집기 화면의 본보기.</li>
</ul>
<p>엔진은 MDPlayer4Mac을 WebAssembly로 빌드한 것이며, 데스크톱 MDPlayer4Mac과 같은 소리를 냅니다.</p>
`,
  },
];
