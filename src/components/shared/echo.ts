/**
 * A double tap where one tap was enough. The first half opens a window, closes
 * one or takes something back; the second half, at once and at the same place,
 * was meant for what stood there before, and would press whatever has come up
 * under the finger: the cross of a name, a colour, Delete, the plus behind
 * Done. All of that is saved at once. So it presses nothing.
 */
interface Press {
  x: number;
  y: number;
  at: number;
  /** Which of all the things he has done it was. */
  count: number;
}

let done = 0;
let last: Press = { x: 0, y: 0, at: 0, count: 0 };
/** The press that has changed what is under the finger. */
let changed: Press | null = null;

if (typeof window !== 'undefined') {
  for (const type of ['keydown', 'input']) window.addEventListener(type, () => void (done += 1), true);
  window.addEventListener('pointerdown', (e) => {
    done += 1;
    last = { x: e.clientX, y: e.clientY, at: Date.now(), count: done };
  }, true);
  window.addEventListener('click', (e) => {
    const from = changed;
    changed = null;
    // Nothing else was done in between, and it is a finger or a mouse: other presses have no place.
    if (!from || done !== from.count + 1 || !(from.x > 0 || from.y > 0)) return;
    if (Date.now() - from.at >= 500 || Math.hypot(e.clientX - from.x, e.clientY - from.y) >= 30) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
}

/** Something else is under the finger now. */
export function dropEcho() {
  changed = last;
}

/** The same is under the finger again, and he may press as fast as he likes. */
export function allowEcho() {
  changed = null;
}
