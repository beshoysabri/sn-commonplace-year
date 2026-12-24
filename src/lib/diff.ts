/** What changed between two texts, word by word. */

export interface Piece {
  kind: 'same' | 'out' | 'in';
  text: string;
}

const LIMIT = 1500;

export function diffWords(before: string, after: string): Piece[] {
  const a = before.match(/\s+|[^\s]+/g) ?? [];
  const b = after.match(/\s+|[^\s]+/g) ?? [];
  const out: Piece[] = [];
  const push = (kind: Piece['kind'], text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last?.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  push('same', a.slice(0, start).join(''));
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  if (x.length > LIMIT || y.length > LIMIT) {
    push('out', x.join(''));
    push('in', y.join(''));
  } else {
    // Longest common run of words, from the end.
    const width = y.length + 1;
    const best = new Uint16Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        best[i * width + j] =
          x[i] === y[j]
            ? best[(i + 1) * width + j + 1] + 1
            : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        push('same', x[i]);
        i += 1;
        j += 1;
      } else if (i < x.length && (j === y.length || best[(i + 1) * width + j] >= best[i * width + j + 1])) {
        push('out', x[i]);
        i += 1;
      } else {
        push('in', y[j]);
        j += 1;
      }
    }
  }
  push('same', a.slice(a.length - end).join(''));
  return groupSpaces(out);
}

/** A list as it is written: a name that holds the sign itself stands in quotation marks. */
const ITEMS = { ', ': /"(?:[^"]|"")*"|[^\s,][^,]*/g, '; ': /"(?:[^"]|"")*"|[^\s;][^;]*/g };

/** The same for a list of names: a name is there or it isn't. */
export function diffItems(before: string, after: string, sign: ', ' | '; '): Piece[] {
  const [a, b] = [before, after].map((s): string[] => s.match(ITEMS[sign]) ?? []);
  const all: Piece[] = [...a.filter((x) => !b.includes(x)).map((text) => ({ kind: 'out' as const, text })), ...b.map((text) => ({ kind: a.includes(text) ? ('same' as const) : ('in' as const), text }))];
  return all.flatMap((p, i) => (i === 0 ? [p] : [{ kind: 'same' as const, text: all[i - 1].kind === 'out' ? ' ' : sign }, p]));
}

/** A lone space between two changed words would tear the change apart. */
function groupSpaces(pieces: Piece[]): Piece[] {
  const out: Piece[] = [];
  let removed = '';
  let added = '';
  const flush = () => {
    if (removed) out.push({ kind: 'out', text: removed });
    if (added) out.push({ kind: 'in', text: added });
    removed = '';
    added = '';
  };
  pieces.forEach((p, i) => {
    if (p.kind === 'out') removed += p.text;
    else if (p.kind === 'in') added += p.text;
    else if (/^\s+$/.test(p.text) && (removed || added) && i < pieces.length - 1) {
      removed += p.text;
      added += p.text;
    } else {
      flush();
      out.push(p);
    }
  });
  flush();
  return out;
}
