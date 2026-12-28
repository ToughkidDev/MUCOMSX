// Where what an editor has open comes from, for the editors of tables, OPL voices and OPL4 wave
// instruments (docs/OPL4_MML.TXT 3.6 (5)): the song, a file, or its package of OPL4 waves (.o4w),
// which other songs may share. For the package: who takes it, the name it has there, and "Change
// in this song only", which writes the song's own under the same number.
//
// place: { kind: 'table' | 'voice' | 'wave', pack: the package's name | null, file: another file's | null,
//   users: [text], over: the song has its own of that number, name }

import { fitName } from './opl4-pack.js';

const TEXT = {
  nameLong: { en: (n) => `That name takes ${n} bytes; the package has room for 32. In the file it would be:`, ko: (n) => `그 이름은 ${n}바이트입니다. 패키지에는 32바이트까지라 이렇게 저장됩니다:`, ja: (n) => `その名前は${n}バイトです。パッケージは32バイトまでなので、こう保存されます:` },
  nameBytes: { en: (n) => `${n} of 32 bytes`, ko: (n) => `${n}/32바이트`, ja: (n) => `${n}/32バイト` },
  song: { en: { table: 'the song\'s', voice: 'the song\'s', wave: 'the song\'s' }, ko: { table: '곡의 표', voice: '곡의 음색', wave: '곡의 악기' }, ja: { table: '曲の表', voice: '曲の音色', wave: '曲の楽器' } },
  of: { en: (f) => `in ${f}`, ko: (f, w) => `${f}의 ${w}`, ja: (f, w) => `${f}の${w}` },
  what: { en: { table: 'table', voice: 'voice', wave: 'instrument' }, ko: { table: '표', voice: '음색', wave: '악기' }, ja: { table: '表', voice: '音色', wave: '楽器' } },
  shared: { en: 'Apply and Done write to the package: other songs that use it change too.', ko: '적용과 완료는 패키지에 씁니다. 이 패키지를 쓰는 다른 곡도 함께 달라집니다.', ja: '適用と完了はパッケージに書き込みます。このパッケージを使う他の曲も変わります。' },
  over: { en: 'This song has its own under this number and plays that one.', ko: '이 곡에는 같은 번호의 것이 따로 있어 그것으로 연주합니다.', ja: 'この曲には同じ番号のものが別にあり、そちらで演奏します。' },
  users: { en: (l) => `Taken by ${l}.`, ko: (l) => `쓰는 악기: ${l}.`, ja: (l) => `使う楽器: ${l}。` },
  only: { en: 'Change in this song only', ko: '이 곡에서만 바꾸기', ja: 'この曲だけ変える' },
  onlyTip: { en: 'Write what is edited here into the song, under the same number, and leave the package as it is (the song\'s own is the one it plays)', ko: '고친 것을 같은 번호로 곡에 적고 패키지는 그대로 둡니다 (곡에 적은 것이 이깁니다)', ja: '編集したものを同じ番号で曲に書き、パッケージはそのままにします（曲に書いたものが優先）' },
  name: { en: 'Name', ko: '이름', ja: '名前' },
  nameTip: { en: 'Shown in the lists; up to 32 bytes. Not part of the MML', ko: '목록에 보이는 이름, 32바이트까지. MML에는 나오지 않습니다', ja: '一覧に出る名前、32バイトまで。MMLには出ません' },
  applyPack: { en: 'Write it into the package and keep editing', ko: '패키지에 쓰고 편집을 계속합니다', ja: 'パッケージに書き込んで編集を続けます' },
  donePack: { en: 'Write it into the package and close', ko: '패키지에 쓰고 닫습니다', ja: 'パッケージに書き込んで閉じます' },
  // ?KEn,speed,depth,start: the start is counted in the base speed (Opl4Mml.cs Env).
  clocks: { en: (at, base) => (at ? `= ${+(at / base).toFixed(2)} clocks in` : ''), ko: (at, base) => (at ? `= ${+(at / base).toFixed(2)}클럭 위치` : ''), ja: (at, base) => (at ? `= ${+(at / base).toFixed(2)}クロックの位置` : '') },
  // Names of controls without a text, for screen readers.
  octave: { en: 'Octave', ko: '옥타브', ja: 'オクターブ' },
  pattern: { en: 'What Listen plays', ko: '시험 재생의 형식', ja: '試聴の形' },
  language: { en: 'Language', ko: '언어', ja: '言語' }, editor: { en: 'Editor', ko: '편집기', ja: 'エディタ' },
  source: { en: 'MUC source', ko: 'MUC 텍스트', ja: 'MUCテキスト' }, source2: { en: 'MUC source (second view)', ko: 'MUC 텍스트 (둘째 창)', ja: 'MUCテキスト（2つ目の表示）' },
  suggestions: { en: 'Suggestions', ko: '입력 제안', ja: '入力候補' }, playlist: { en: 'Playlist', ko: '재생 목록', ja: 'プレイリスト' }, parts: { en: 'Parts', ko: '파트', ja: 'パート' },
  search: { en: 'Search', ko: '검색', ja: '検索' }, close: { en: 'Close', ko: '닫기', ja: '閉じる' },
};
export const placeText = (lang, key, ...a) => { const v = TEXT[key][lang] ?? TEXT[key].en; return typeof v === 'function' ? v(...a) : v; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// A name with no room for all of it (UTF-8, fit: what is kept): as the file would have it, to take or to change.
// -> the name, null: given up. say(bytes): the question.
export function askFit(name, fit, say) {
  for (let fits; name !== null && (fits = fit(name)) !== name.trim(); ) name = prompt(say(new TextEncoder().encode(name.trim()).length), fits);
  return name;
}
// The bytes beside such a field, of what is in it now (its editor calls this where it fills the field itself).
export function countName(input, lang) {
  const room = input.parentElement.querySelector('.nm-room'), n = new TextEncoder().encode(input.value.trim()).length;
  if (room) { room.textContent = placeText(lang, 'nameBytes', n); room.classList.toggle('over', n > 32); }
}
// The field of a name kept in a package: its bytes beside it while it is typed, and a longer one is asked about.
// get: the name entered last, which giving up goes back to; set: a new one is entered.
export function wireName(input, { lang, get, set }) {
  const count = () => countName(input, lang());
  input.removeAttribute('maxlength');
  input.addEventListener('input', count);
  input.addEventListener('focus', count);
  input.addEventListener('change', () => {
    const name = askFit(input.value, fitName, (n) => placeText(lang(), 'nameLong', n));
    if (name === null) input.value = get(); else { input.value = name.trim(); if (name.trim() !== get()) set(name.trim()); }
    count();
  });
  count();
}
export const nameRoom = '<output class="nm-room"></output>';
// "MH.o4w의 표", "곡의 표" for the title.
export function placeTitle(lang, place) {
  if (!place) return '';
  const file = place.pack || place.file;
  return file ? placeText(lang, 'of', file, placeText(lang, 'what')[place.kind]) : placeText(lang, 'song')[place.kind];
}
// The button and the line under the bar (nothing for what is not the package's).
export const onlyButton = (lang, place) => (place?.pack ? `<button type="button" class="btn small" data-act="only" title="${esc(placeText(lang, 'onlyTip'))}">${placeText(lang, 'only')}</button>` : '');
export function placeLine(lang, place, name) {
  if (!place?.pack) return '';
  const T = (k, ...a) => placeText(lang, k, ...a), list = place.users || [];
  const users = list.length ? T('users', list.slice(0, 12).join(', ') + (list.length > 12 ? ' …' : '')) : '';
  return `<div class="ep-line">${name === undefined ? '' : `<label title="${esc(T('nameTip'))}">${T('name')} <input type="text" class="ep-name" spellcheck="false" value="${esc(name)}">${nameRoom}</label>`}<span>${esc([users, place.over ? T('over') : '', T('shared')].filter(Boolean).join(' '))}</span></div>`;
}
