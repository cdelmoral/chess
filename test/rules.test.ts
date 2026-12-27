import assert from "node:assert/strict";
import { test } from "node:test";
import {
  initial,
  view,
  play,
  promote,
  key,
  frames,
  type Color,
  type Position,
} from "../src/rules.ts";

function square(name: string) {
  return "abcdefgh".indexOf(name[0]) + 8 * (Number(name[1]) - 1);
}

function position(pieces: string, turn: Color = "White"): Position {
  const b = Array<string>(64).fill("");
  for (const piece of pieces.split(" ")) b[square(piece.slice(1))] = piece[0];
  return { ...initial(), board: b, rights: "", turn };
}

test("each player sees only their half at the opening", () => {
  const start = initial();
  assert.equal(start.turn, "White");
  for (const color of ["White", "Black"] as const) {
    const { seen, moves } = view(start, color);
    assert.equal(seen.size, 32);
    assert.equal(moves.length, 20);
    assert.equal(seen.has(square("e4")), color === "White");
  }
});

function legal(s: Position, move: string) {
  return view(s, s.turn).moves.find(
    (m) =>
      m.from === square(move.slice(0, 2)) && m.to === square(move.slice(2)),
  );
}

function advance(
  s: Position,
  move: string,
  choice = "",
  occurrences = (_: string) => 0,
) {
  const m = legal(s, move);
  assert.ok(m, move);
  return play(s, m, choice, occurrences);
}

test("movement vision stops at the first blocker even on a pawn double step", () => {
  const s = position("Ka1 Rd4 pd7 qd8 kh8");
  assert.ok(view(s, "White").seen.has(square("d7")));
  assert.ok(!view(s, "White").seen.has(square("d8")));
  const pawn = position("Ka1 Pe2 ne4 kh8");
  assert.ok(view(pawn, "White").seen.has(square("e4")));
  assert.ok(!view(pawn, "Black").seen.has(square("e2")));
  assert.ok(!legal(pawn, "e2e4"));
  pawn.board[square("e3")] = "p";
  assert.ok(!view(pawn, "White").seen.has(square("e4")));
});

test("king capture ends play even on the promotion rank", () => {
  const s = position("Ka1 Pb7 ka8");
  const m = legal(s, "b7a8");
  assert.ok(m);
  assert.equal(promote(s, m), false);
  assert.equal(advance(s, "b7a8").result, "White wins by king capture");
  assert.equal(s.board[square("a8")], "k");
});

test("available en passant changes repetition identity for one reply only", () => {
  const s = advance(position("Ka1 Pe2 pd4 kh8"), "e2e4");
  assert.notEqual(key(s), key({ ...s, ep: -1 }));
  const captured = advance(s, "d4e3");
  assert.equal(captured.board[square("e4")], "");
  assert.deepEqual(captured.lost, ["P"]);
  assert.ok(!legal(advance(advance(s, "h8g8"), "a1b1"), "d4e3"));
  const opening = advance(initial(), "e2e4");
  assert.equal(key(opening), key({ ...opening, ep: -1 }));
});

test("only observable fragments reach the opponent, including a capture before fog returns", () => {
  const s = position("Ka1 Pd4 rd8 kh8", "Black");
  const next = advance(s, "d8d4");
  assert.deepEqual(frames(s, next), [
    { i: square("d5"), p: "r" },
    { i: square("d4"), p: "r" },
  ]);
  assert.ok(!view(next, "White").seen.has(square("d4")));
  const corridor = position("Kh1 Rc4 ra8 kh8", "Black");
  assert.deepEqual(frames(corridor, advance(corridor, "a8a1")), [
    { i: square("a4"), p: "r" },
  ]);
  const jump = position("Ka1 Nd4 Pe4 Pe5 pg6 kh8");
  assert.deepEqual(frames(jump, advance(jump, "d4f5")), [
    { i: square("f5"), p: "N" },
  ]);
});

test("a wholly unseen promotion discloses neither the move nor the choice", () => {
  const s = position("Ka1 Pb7 kh8");
  for (const choice of ["q", "r", "b", "n"]) {
    const next = advance(s, "b7b8", choice);
    assert.equal(next.board[square("b8")], choice.toUpperCase());
    assert.deepEqual(frames(s, next), []);
  }
});

test("castling through attack is legal until the rook moves", () => {
  const s = { ...position("Ke1 Rh1 rf8 ka8"), rights: "K" };
  const castled = advance(s, "e1g1");
  assert.equal(castled.board[square("f1")], "R");
  assert.equal(castled.rights, "");
  assert.equal(advance(s, "h1h2").rights, "");
  assert.notEqual(key(s), key({ ...s, rights: "" }));
});

test("the king can ignore attack, move next to the opposing king and capture it", () => {
  const s = position("Ke1 Pa2 ke3 nf3");
  assert.equal(
    advance(advance(s, "a2a3"), "f3e1").result,
    "Black wins by king capture",
  );
  assert.equal(
    advance(advance(s, "e1e2"), "e3e2").result,
    "Black wins by king capture",
  );
});

test("automatic draws use full position and only bare kings count as insufficient material", () => {
  assert.equal(
    advance(position("Ka1 pb2 kc3"), "a1b2").result,
    "Draw · bare kings",
  );
  const s = position("Ka1 Nb1 kh8");
  assert.equal(advance(s, "b1c3").result, "");
  assert.equal(advance({ ...s, quiet: 99 }, "b1c3").result, "Draw · 50 moves");
  const repeated = key(advance(s, "b1c3"));
  assert.equal(
    advance(s, "b1c3", "", (k) => (k === repeated ? 2 : 0)).result,
    "Draw · repetition",
  );
  const trapped = position("Ka1 Rb1 Bc1 Ba2 Pb2 Pb3 Pd2 pb4 pd3 kh1", "Black");
  assert.equal(advance(trapped, "h1g1").result, "Draw · no legal moves");
});
