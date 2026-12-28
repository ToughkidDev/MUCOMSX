// The page's own engine (engine-worker.js and its WASM) in Node: a song's .mub, compiled with these files.
// compiled(text, [{ name, bytes }]) -> { mub: Uint8Array } | { error }. One song at a time.
let engine = null;
export async function compiled(text, files) {
  if (!engine) {
    const waits = new Map();
    globalThis.onmessage = null;
    globalThis.postMessage = (m) => { const f = waits.get(m.type) || (m.type === 'error' && [...waits.values()][0]); if (f) { waits.clear(); f(m); } };
    await import('../engine-worker.js');
    engine = (m, type) => new Promise((done) => { if (type) waits.set(type, done); const r = globalThis.onmessage({ data: m }); if (!type) done(r); });
    const up = await engine({ type: 'boot', language: 'en' }, 'ready');
    if (up.type === 'error') throw new Error(`the engine: ${up.message}`);
  }
  await engine({ type: 'clearFiles' });
  for (const f of files) await engine({ type: 'setFile', name: f.name, data: Uint8Array.from(f.bytes).buffer });
  const m = await engine({ type: 'export', id: 1, kind: 'mub', text }, 'exported');
  return m.data ? { mub: new Uint8Array(m.data) } : { error: m.error || m.message || '?' };
}
