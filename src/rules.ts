// a1 = 0. Uppercase pieces belong to White and empty squares hold "".
export type Color = "White" | "Black";
export type Move = {
  from: number;
  to: number;
  victim: number; // -1 for a quiet move, different from to for en passant
  rook?: number;
};

export type Position = {
  board: string[];
  turn: Color;
  rights: string;
  ep: number;
  quiet: number;
  lost: string[];
  result: string;
  lastMove?: Move;
};

const file = (i: number) => i % 8;
const rank = (i: number) => Math.floor(i / 8);
const side = (piece: string): Color =>
  piece === piece.toUpperCase() ? "White" : "Black";
export const other = (color: Color): Color =>
  color === "White" ? "Black" : "White";

const straight = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const diagonal = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const around = straight.concat(diagonal);
const jumps = diagonal.flatMap(([x, y]) => [
  [2 * x, y],
  [x, 2 * y],
]);

function offset(i: number, x: number, y: number) {
  const a = file(i) + x,
    b = rank(i) + y;
  return a >= 0 && a < 8 && b >= 0 && b < 8 ? a + 8 * b : -1;
}

export function initial(): Position {
  const b = [
    ..."RNBQKBNRPPPPPPPP",
    ...Array<string>(32).fill(""),
    ..."pppppppprnbqkbnr",
  ];
  return {
    board: b,
    turn: "White",
    rights: "KQkq",
    ep: -1,
    quiet: 0,
    lost: [],
    result: "",
  };
}

export function view(s: Position, c: Color) {
  const seen = new Set<number>();
  const moves: Move[] = [];
  const b = s.board;
  b.forEach((p, from) => {
    if (!p || side(p) !== c) return;
    const kind = p.toLowerCase();
    seen.add(from);
    for (const [x, y] of around) {
      const i = offset(from, x, y);
      if (i >= 0) seen.add(i);
    }
    function add(to: number, extra: { victim?: number; rook?: number } = {}) {
      if (to < 0) return;
      seen.add(to);
      if (!b[to] || side(b[to]) !== c)
        moves.push({ from, to, victim: b[to] ? to : -1, ...extra });
    }
    if (kind === "p") {
      const dy = c === "White" ? 1 : -1;
      const one = offset(from, 0, dy);
      if (one >= 0 && !b[one]) {
        add(one);
        if (rank(from) === (dy === 1 ? 1 : 6)) {
          const two = offset(from, 0, 2 * dy);
          seen.add(two);
          if (!b[two]) add(two);
        }
      }
      for (const dx of [-1, 1]) {
        const i = offset(from, dx, dy);
        if (i < 0) continue;
        if (b[i]) add(i);
        else if (c === s.turn && i === s.ep) add(i, { victim: i - 8 * dy });
      }
      return;
    }
    if (kind === "k") {
      for (const sign of [-1, 1]) {
        const right = sign === 1 ? "K" : "Q";
        if (!s.rights.includes(c === "White" ? right : right.toLowerCase()))
          continue;
        const rook = from + (sign === 1 ? 3 : -4);
        if (
          !b[from + sign] &&
          !b[from + 2 * sign] &&
          (sign === 1 || !b[from - 3])
        )
          add(from + 2 * sign, { rook });
      }
    }
    const dirs =
      kind === "n"
        ? jumps
        : kind === "b"
          ? diagonal
          : kind === "r"
            ? straight
            : around;
    for (const [x, y] of dirs) {
      for (let i = offset(from, x, y); i >= 0; i = offset(i, x, y)) {
        add(i);
        if (b[i] || kind === "n" || kind === "k") break;
      }
    }
  });
  return { seen, moves };
}

// An en passant target matters for repetition only when a pawn can take it.
export function key(s: Position) {
  const ep =
    s.ep >= 0 &&
    view(s, s.turn).moves.some((m) => m.victim >= 0 && m.to === s.ep);
  return JSON.stringify([s.board, s.turn, s.rights, ep ? s.ep : -1]);
}

export function promote(s: Position, m: Move) {
  return (
    s.board[m.from].toLowerCase() === "p" &&
    [0, 7].includes(rank(m.to)) &&
    s.board[m.to].toLowerCase() !== "k"
  );
}

// The server supplies a move from view() and validates the promotion choice.
export function play(
  s: Position,
  m: Move,
  choice: string,
  priorOccurrences: (key: string) => number,
): Position {
  const b = s.board.slice(),
    { from, to, victim, rook } = m;
  const p = b[from],
    taken = b[victim],
    pawn = p.toLowerCase() === "p";
  b[from] = "";
  if (taken) b[victim] = "";
  b[to] = promote(s, m)
    ? s.turn === "White"
      ? choice.toUpperCase()
      : choice
    : p;
  if (rook !== undefined) {
    b[(from + to) / 2] = b[rook];
    b[rook] = "";
  }
  let rights = s.rights;
  for (const [i, r] of [
    [0, "Q"],
    [4, "KQ"],
    [7, "K"],
    [56, "q"],
    [60, "kq"],
    [63, "k"],
  ] as const)
    if (from === i || to === i)
      for (const ch of r) rights = rights.replace(ch, "");
  const turn = other(s.turn);
  const next = {
    board: b,
    turn,
    rights,
    ep: pawn && Math.abs(to - from) === 16 ? (to + from) / 2 : -1,
    quiet: pawn || taken ? 0 : s.quiet + 1,
    lost: taken ? [...s.lost, taken] : s.lost,
    lastMove: m,
    result: "",
  };
  if (taken?.toLowerCase() === "k")
    next.result = s.turn + " wins by king capture";
  else if (b.filter(Boolean).length === 2) next.result = "Draw · bare kings";
  else if (!view(next, turn).moves.length)
    next.result = "Draw · no legal moves";
  else if (next.quiet >= 100) next.result = "Draw · 50 moves";
  else {
    const k = key(next);
    if (priorOccurrences(k) >= 2) next.result = "Draw · repetition";
  }
  return next;
}

// Use the victim's pre-move vision even when the capture removes its only
// source. Emit neither timing gaps nor off-screen endpoints between fragments.
export function frames(before: Position, after: Position) {
  const out: { i: number; p: string }[] = [];
  if (!after.lastMove) return out;
  const { from, to, rook } = after.lastMove;
  const { seen } = view(before, after.turn);

  function travel(start: number, end: number) {
    const piece = before.board[start];
    const step =
      piece.toLowerCase() === "n"
        ? end - start
        : Math.sign(file(end) - file(start)) +
          8 * Math.sign(rank(end) - rank(start));
    for (let i = start; ; i += step) {
      if (seen.has(i)) out.push({ i, p: i === end ? after.board[end] : piece });
      if (i === end) break;
    }
  }

  travel(from, to);
  if (rook !== undefined) travel(rook, (from + to) / 2);
  return out;
}
