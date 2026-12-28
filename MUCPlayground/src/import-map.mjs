// node import-map.mjs [--check] : the page's modules by what is in them, so that a browser never puts one it kept
// from an earlier build together with new ones. Run it after any change to a .js file of the page.
//
// index.html's import map gives every module the page loads the URL file.js?h=<its content>. Workers and worklets
// have no import map: they are started by the same map (asset() in playground.js), and what they import themselves
// is written with its ?h= in them. --check changes nothing and says whether all is as it should be (page-rules.mjs).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const START = 'playground.js';                                           // (its own version is ?v= in index.html)
const WORKERS = ['engine-worker.js', 'notes-worker.js', 'audio-encoder.js', 'pcm-worklet.js', 'keys-worklet.js'];
const FROM = /((?:^|\n)[ \t]*(?:import|export)\b[^;'"]*?(?:from[ \t]*)?')(\.{1,2}\/[^'?]+)((?:\?[^']*)?)(')/g;

export function importMap(check = false) {
  const wrong = [], text = new Map(), read = (f) => { if (!text.has(f)) text.set(f, readFileSync(path.join(ROOT, f), 'utf8')); return text.get(f); };
  const hash = (f) => createHash('sha256').update(read(f)).digest('hex').slice(0, 10);
  const put = (f, now) => { if (now === read(f)) return; if (check) wrong.push(f); else writeFileSync(path.join(ROOT, f), now); text.set(f, now); };
  const at = (file, spec) => path.posix.join(path.posix.dirname(file), spec);
  for (const w of WORKERS) put(w, read(w).replace(FROM, (all, a, spec, q, z) => `${a}${spec}?h=${hash(at(w, spec))}${z}`));
  // All that playground.js comes to, and the channel views, which are loaded by name.
  const seen = new Set(), visit = (f) => {
    if (seen.has(f)) return;
    if (!existsSync(path.join(ROOT, f))) { wrong.push(`${f}: not there`); return; }
    seen.add(f);
    for (const m of read(f).matchAll(FROM)) {
      if (m[3] && !WORKERS.includes(f)) wrong.push(`${f}: ${m[2]}${m[3]} (the import map gives the version)`);
      visit(at(f, m[2]));
    }
  };
  visit(START);
  for (const f of readdirSync(path.join(ROOT, 'chview'))) if (f.endsWith('.js')) visit(`chview/${f}`);
  for (const w of WORKERS) visit(w);
  seen.delete(START);
  const imports = Object.fromEntries([...seen].sort().map((f) => [`./${f}`, `./${f}?h=${hash(f)}`]));
  const html = read('index.html'), block = /(<script type="importmap" id="modules">\n)[\s\S]*?(\n<\/script>)/;
  if (!block.test(html)) throw new Error('index.html has no import map');
  put('index.html', html.replace(block, (all, a, z) => a + JSON.stringify({ imports }, null, 1) + z));
  return { wrong, count: seen.size };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'), { wrong, count } = importMap(check);
  console.log(wrong.length ? `${check ? 'out of date' : 'look at'}: ${wrong.join(', ')}` : `${count} modules OK`);
  process.exit(wrong.length ? 1 : 0);
}
