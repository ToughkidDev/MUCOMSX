// A macro can itself contain braced slides (or other nested definitions).
// Keep the original body and its column for the tracker and line preview.
export function readMacro(line) {
  const head = /^#[ \t]*\*[ \t]*(\d+)[ \t]*\{/.exec(line);
  if (!head) return null;
  const col = head[0].length;
  let depth = 1, quoted = false;
  for (let i = col; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === ';') break;
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return { id: head[1], text: line.slice(col, i), col };
  }
  return null;
}
