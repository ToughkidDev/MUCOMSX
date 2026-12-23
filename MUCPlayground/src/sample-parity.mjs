// node MUCPlayground/src/sample-parity.mjs <MSX-reference-root> [first] [end]
// Mirror Samples/Muc in the reference tree, naming MUC2MUB /P outputs *.MUB.
// The optional half-open range of sorted paths lets several processes share the work.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { dotnet } from '../engine/dotnet.js';
import { CHIP_LEVELS } from '../chip-levels.js';

const root = fileURLToPath(new URL('../../Samples/Muc/', import.meta.url));
const files = readdirSync(root, { recursive: true }).filter(name => /\.muc$/i.test(name)).sort();
const [reference, first = '0', end = String(files.length)] = process.argv.slice(2);
if (!reference || !Number.isInteger(+first) || !Number.isInteger(+end) ||
    +first < 0 || +first >= +end || +end > files.length)
  throw Error('Expected a reference directory and an optional valid [first, end) range');

const { getAssemblyExports, getConfig } = await dotnet.create();
const engine = (await getAssemblyExports(getConfig().mainAssemblyName)).MucPlayground.Interop;
engine.Init('en');
engine.SetChipLevels(Object.entries(CHIP_LEVELS).map(([k, v]) => k + '=' + v).join(';'));

function check(message) {
  const info = JSON.parse(message);
  if (!info.ok) throw Error(info.error || JSON.stringify(info.errors));
  return info;
}

function capture(start) {
  const { chips } = check(start);
  const pcm = createHash('sha256'), writes = createHash('sha256');
  let frames = 0;
  try {
    while (frames < 44100 * 3) {
      const audio = engine.Render(Math.min(8192, 44100 * 3 - frames));
      const state = JSON.parse(engine.Status());
      if (state.error) throw Error(state.error);
      if (!audio.length && !state.stopped) throw Error('No playback progress');
      frames += audio.length / 4;
      pcm.update(audio);
      writes.update(engine.TakeChipLog());
      engine.TakeTrace();
      engine.TakeLevels();
      engine.TakeScope();
      if (state.stopped) break;
    }
    if (!frames) throw Error('Empty playback');
    return { frames, chips, pcm: pcm.digest('hex'), log: writes.digest('hex') };
  } finally {
    engine.Stop();
  }
}

let failures = 0;
for (let k = +first; k < +end; k++) {
  const name = files[k], result = { k, name };
  try {
    const file = join(root, name), dir = dirname(file);
    const source = new TextDecoder('shift_jis').decode(readFileSync(file));
    const text = source.replace(/\r\n?/g, '\n'); // editor textarea
    engine.ClearFiles();
    for (const bank of readdirSync(dir).filter(n => /\.(dat|bin|pcm)$/i.test(n)))
      engine.SetFile(bank, readFileSync(join(dir, bank)));
    const ref = readFileSync(join(reference, name.replace(/\.muc$/i, '.MUB')));
    check(engine.Compile(text));
    result.src = capture(engine.Start());
    result.ref = capture(engine.StartFile(ref));
    result.same = result.src.pcm === result.ref.pcm;
    result.log = result.src.log === result.ref.log;
    const mub = engine.ExportMub(text);
    if (!mub?.length) throw Error(engine.ExportError());
    result.size = mub.length;
    result.mub = createHash('sha256').update(mub).digest('hex');
    result.bytes = ref.equals(mub);
    if (!result.bytes) {
      const changed = ref.findIndex((b, i) => b !== mub[i]);
      result.offset = changed < 0 ? ref.length : changed;
    }
    if (!result.bytes || !result.same || !result.log || result.src.chips !== result.ref.chips) failures++;
  } catch (e) {
    result.error = String(e);
    failures++;
  }
  console.log(JSON.stringify(result));
}
console.error(+end - +first, 'samples,', failures, 'failures');
process.exitCode = failures ? 1 : 0;
