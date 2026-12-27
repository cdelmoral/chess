// Scripted observations only. Indices start at a8. No position behind live fog.
type Pieces = Record<number, string>;
function view(pieces: Pieces, ended = false) {
  const seen = new Set<number>();
  for (let i = 0; i < 64; i++) {
    if (ended) seen.add(i);
    for (const [square, p] of Object.entries(pieces)) {
      if (p === p.toLowerCase()) continue;
      const j = +square,
        dx = Math.abs((i % 8) - (j % 8)),
        dy = Math.abs((i >> 3) - (j >> 3));
      if (
        Math.max(dx, dy) <= 1 ||
        (p === "N" && dx * dy === 2) ||
        (p === "P" && j >> 3 === 6 && i === j - 16 && !pieces[j - 8])
      )
        seen.add(i);
      if (p === "R" && (!dx || !dy) && i !== j) {
        const step = Math.sign(i - j) * (dx ? 1 : 8);
        let k = j + step;
        while (k !== i && !pieces[k]) k += step;
        if (k === i) seen.add(i);
      }
    }
  }
  return { pieces, seen };
}
const home = {
  56: "R",
  49: "P",
  50: "P",
  53: "P",
  54: "P",
  55: "P",
  60: "K",
  63: "R",
  16: "p",
  23: "p",
};
const outpost = { ...home, 35: "P" };
export const scenes = [
  {
    name: "Jump",
    hint: "Drag the knight from d4 to f5. Release elsewhere to cancel.",
    before: view({ ...home, 35: "N" }),
    after: view({ ...home, 29: "N", 22: "p" }),
    piece: "N",
    from: 35,
    to: 29,
    own: true,
  },
  {
    name: "Capture",
    hint: "Watch the rook cross d5 and take the pawn on d4 before fog returns.",
    before: view(outpost),
    after: view(home),
    piece: "r",
    from: 27,
    to: 35,
    own: false,
  },
  {
    name: "Crossing",
    hint: "Watch the strip above the pawn. Both endpoints stay hidden.",
    before: view(outpost),
    after: view(outpost),
    piece: "r",
    from: 26,
    to: 28,
    own: false,
  },
  {
    name: "Reveal",
    hint: "Drag the rook from d4 to the king on d7 to reveal the board.",
    before: view({ ...home, 35: "R", 11: "k" }),
    after: view(
      {
        ...home,
        11: "R",
        2: "b",
        3: "q",
        5: "b",
        6: "n",
        9: "p",
        12: "p",
        13: "p",
        20: "n",
      },
      true,
    ),
    piece: "R",
    from: 35,
    to: 11,
    own: true,
  },
  {
    name: "Ambush",
    hint: "Watch d4. The attacker appears only at the capture.",
    before: view(outpost),
    after: view(home),
    piece: "n",
    from: 35,
    to: 35,
    own: false,
  },
];
