// Run with Node 22+ from the repository: node MUCPlayground/src/macro-slides.mjs
// Exercise the shipped browser engine, including its separate playback and export compiles.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dotnet } from '../engine/dotnet.js';
import { timeline } from '../mml-timeline.js';
import { lineSnippet } from '../line-play.js';
import { readMacro } from '../mml-macro.js';

const { getAssemblyExports, getConfig } = await dotnet.create();
const engine = (await getAssemblyExports(getConfig().mainAssemblyName)).MucPlayground.Interop;
engine.Init('en');

function exportSong(text) {
  const bytes = engine.ExportMub(text);
  assert.ok(bytes?.length, engine.ExportError());
  return bytes;
}

function play(text) {
  const result = JSON.parse(engine.Compile(text));
  assert.ok(result.ok, JSON.stringify(result.errors));
  const started = JSON.parse(engine.Start());
  assert.ok(started.ok, started.error);
  const pcm = engine.Render(44100);
  const writes = engine.TakeChipLog();
  engine.Stop();
  assert.ok(pcm.some(x => x !== 0));
  return { pcm, writes };
}

// A brace inside the macro does not end the definition. A trailing length applies to
// that slide only. The caller's default length and the rest of the macro survive.
const fixture = '#driver mucomDotNET\nA ; header ends here\n#*1{{g+f}%3&{fc}%5d}\n#*2{*1 e}\nD @0 v12 t197 C128 l16 o4 *2 g4';
const canonical = fixture.replace('{g+f}%3&{fc}%5', '{g+%3f}&{f%5c}');
assert.deepEqual(exportSong(fixture), exportSong(canonical));
assert.deepEqual(play(fixture), play(canonical));
const vgm = engine.ExportVgm(fixture, 2);
assert.ok(vgm?.length, engine.ExportError());
assert.deepEqual(vgm, engine.ExportVgm(canonical, 2));
const psg = '\nMSXD @0 v10 o4 l8 cdef';
assert.deepEqual(exportSong(fixture + psg), exportSong(canonical + psg));
assert.deepEqual(exportSong(fixture.replace('{g+f}%3', '{g+f} 16.')),
  exportSong(canonical.replace('{g+%3f}', '{g+16.f} ')));
assert.deepEqual(timeline(fixture).find(t => t.events.length).events.map(e => e.len), [3, 5, 8, 8, 32]);
assert.equal(readMacro('#title {cf}%3'), null);
assert.equal(readMacro('#*7{@"{ab}4" {cd}%3v10} ; }').text, '@"{ab}4" {cd}%3v10');
assert.equal(readMacro('#*7{{cd}%3 ; }'), null);
assert.ok(lineSnippet('#*1{{cd}%3v10}\nA *1\nA f', 3, 3).includes('v10'));
// The rows before the played one: an echo note (\\) goes, **n stays and moves the macro numbers after it,
// [| a | b |] keeps a text for each channel, a macro over several lines stays whole; a volume that a
// later one replaces and a memo go.
assert.equal(lineSnippet('#*3{v9}\n#*4{v11\nq2 c}\nWAVAB @1 c \\ \\=2,1 **2 *1 *2 [| p1 d | p2 |] \'a memo\'\nWAVAB *1 c', 5, 5).split('\n')[3],
  'WAVAB @1 \\=2,1 **2 v11 q2 [| p1 | p2 |]');
assert.equal(lineSnippet('#*3{v9}\nA **2 c\nA *1 d\nA e', 4, 4).split('\n')[2], 'A v9');
const [track] = timeline('A C128 l16 L f+ [x%1]3 yTL,2,14 >x');
assert.equal(track.loopTick, 0);
assert.deepEqual(track.events.map(e => e.len), [8, 1, 1, 1, 8]);
assert.equal(track.events[1].midi, track.events[0].midi);
assert.equal(track.events[4].midi, track.events[0].midi + 12);

const song = readFileSync(new URL('../../Samples/Muc/MucoMSXChipExtension(msPb)Format/Various/Is_This_What_You_Desired.muc', import.meta.url), 'utf8');
const tracks = timeline(song);
assert.equal(tracks.length, 12);
for (const t of tracks) {
  assert.equal(t.end, 12672, t.name);
  assert.equal(t.loopTick, null, t.name);      // the song plays once (its rows have no L)
}
// Compare with the unambiguous MUCOM88 spelling, independent of header layout.
const explicit = song.replace(/\{([a-g][+-]?)([<>]*[a-g][+-]?)\}(%\d+|\d+\.?)/g, '{$1$3$2}');
assert.notEqual(explicit, song);
const actual = exportSong(song);
assert.deepEqual(actual, exportSong(explicit));
assert.deepEqual(actual, exportSong(song.replaceAll('\r', '')));
assert.equal(actual.length, 35215);
assert.equal(new DataView(actual.buffer, actual.byteOffset).getUint16(12, true), 20);
assert.equal(createHash('sha256').update(actual).digest('hex'),
  '1d1487a09458a503d183f184f0441dd9c48c64efee19bfa045cef11271fbe1be');

// Shorten the wait for the second loop. MT is still enabled when the
// portamento begins. All 37 pitch steps, including the last, must reach A0.
const intro = song.slice(0, song.indexOf('\nA C128'));
const mt = intro + '\nA C128 q0 t197 vm2 @5 v121p3D0o2 MT10,22 c%2&{cf}%38&f%106';
const { writes } = play(mt);
const slide = [];
for (let i = 0; i < writes.length; i += 2) {
  const frame = writes[i], event = writes[i + 1];
  if (frame > 0 && frame < 30000 && event >>> 24 === 0x56 && (event >>> 8 & 255) === 0xa0)
    slide.push(event & 255);
}
assert.equal(slide.length, 37);
assert.equal(slide[0], 32);
assert.equal(slide.at(-1), 228);

// MSX MUC2MUB v1.6.0 /P reference files. These exercise the SSG timer
// before/after macro depth five, slide ties, tagged PCM and a classic song.
const root = new URL('../../Samples/Muc/', import.meta.url);
const cases = [
  ['MucoMSXChipExtension(msPb)Format/Gradius2_2xPSG/01 Above the Horizon (Opening Theme).MUC',
    'df238fb3fd7e4f7c5c73472b9f02fc604ca1a5ea4996b059b99e12ba8db2638f'],
  ['MucoMSXChipExtension(msPb)Format/Gradius2_2xPSG/16 A Dream of Dreamer (Ending Theme).MUC',
    '4d1754f2a05e9508963a77f0b39aec5be8fa01d1a011aff1593516b1b14d6de9'],
  ['PC98/Black_Bird_Toritachi_no_Tooboe/05 Violence Energy.MUC',
    '0c8d6d5d7c44131f9fe8ea0da0556c63191c1eddac0d69e3bf0ba094fdc4d769'],
  ['PC98/Black_Bird_Toritachi_no_Tooboe/08 Danbai.MUC',
    '5f31e0c12eaeac5996ef16820c2f569f936733398b272eb6beacbd97163db8c3'],
  ['Arcade/FantasyZone2DX/29 Hidden B [Ranking D] (from Mister Viking).MUC',
    '4e96d20550279557c8265ded4c0c19217f5a6e13f4403b85e59b445d58d76c45'],
  ['YuzoKoshiro/SLAP_FIGHT_MD_MML/slp005b.muc',
    '5c925d9c7a0b0a345af5f56bb6e5f8759916d7210a5c46b3e41f77435ae84b1e'],
];
for (const [name, expected] of cases) {
  const file = new URL(name, root);
  const text = new TextDecoder('shift_jis').decode(readFileSync(file));
  engine.ClearFiles();
  for (const bank of readdirSync(new URL('.', file)).filter(n => /\.(dat|bin|pcm)$/i.test(n)))
    engine.SetFile(bank, readFileSync(new URL(bank, file)));
  const bytes = exportSong(text);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, name);
  if (name.startsWith('Arcade/')) {
    const compiled = play(text);
    assert.ok(JSON.parse(engine.StartFile(bytes)).ok);
    assert.deepEqual(engine.Render(44100), compiled.pcm);
    assert.deepEqual(engine.TakeChipLog(), compiled.writes);
    engine.Stop();
  }
}
console.log('Macro slides, MSX binary fixtures, playback and tracker timing OK');
