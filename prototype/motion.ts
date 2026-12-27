import type { Item } from "./art";
import { scenes } from "./scenes";
export const x = (i: number) => (i % 8) + 0.5,
  y = (i: number) => (i >> 3) + 0.5;
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export type Drag = { id: number; x: number; y: number };
export function frame(index: number, t: number, now: number, drag?: Drag) {
  const { before, after, from, to, piece, own } = scenes[index];
  const items: Item[] = [];
  function add(
    key: string,
    x: number,
    y: number,
    w = 1,
    h = 1,
    a = 1,
    lift = 0,
  ) {
    if (a > 0) items.push({ key, x, y, w, h, a, lift });
  }
  function man(p: string, u: number, v: number, a = 1, lift = 0) {
    const size = 0.96 + lift * 0.3;
    add(
      "shadow",
      u + 0.04 + lift * 0.25,
      v + 0.34,
      0.98 + lift,
      0.26 + lift * 0.4,
      a * (1 - lift),
    );
    add(p, u, v, size, size, a, lift);
  }
  const travel = clamp(t / 0.49),
    progress = travel * travel * (3 - 2 * travel);
  // A hidden knight has no observable path. Its drop stays on the capture square.
  const knightAmbush = !own && piece === "n" && from === to;
  const drop = clamp((t - 0.31) / 0.18);
  // Once the move lands, uncover the accepted contents with their square.
  const landed = travel === 1;
  const current = landed ? after : before;
  const fog: number[] = [];
  for (let i = 0; i < 64; i++) {
    const parity = (i + (i >> 3)) % 2;
    const delay = 0.6 + (0.17 * Math.hypot(x(i) - x(to), y(i) - y(to))) / 10;
    const change = clamp((t - delay) / 0.21);
    const opacity =
      1 -
      (Number(before.seen.has(i)) * (1 - change) +
        Number(after.seen.has(i)) * change);
    if (opacity < 1) add("t" + parity, x(i), y(i));
    add("t" + (parity + 2), x(i), y(i), 1, 1, opacity);
    fog.push(opacity);
  }
  for (const [sq, p] of Object.entries(current.pieces)) {
    const i = +sq;
    if (!landed && own && i === from) continue;
    const victim = !landed && i === to;
    man(p, x(i), y(i), victim ? 1 - clamp((t - 0.36) / 0.13) : 1 - fog[i]);
  }
  if (!landed || (!own && t < 1)) {
    if (t === 0 && own) add("target", x(to), y(to));
    const a = knightAmbush
      ? clamp(drop * 4) * (1 - fog[to])
      : own
        ? 1
        : before.pieces[to]
          ? clamp(t / 0.09) * (1 - fog[to])
          : Math.min(1, travel * 5, (1 - travel) * 5);
    man(
      piece,
      drag?.x ?? x(from) + (x(to) - x(from)) * progress,
      drag?.y ?? y(from) + (y(to) - y(from)) * progress,
      a,
      drag
        ? 0.36
        : knightAmbush
          ? 0.58 * (1 - drop * drop)
          : own
            ? Math.sin(Math.PI * progress) * (index === 0 ? 0.58 : 0.18)
            : 0,
    );
  }
  fog.forEach((a, i) => {
    if (a)
      add(
        "mist",
        x(i) + 0.32 * Math.sin(now / 1440 + i),
        y(i) + 0.14 * Math.cos(now / 950 + i),
        2.3,
        1.18,
        a * (0.56 + 0.38 * Math.sin(now / 1150 + i * 1.2)),
      );
  });
  return items;
}
