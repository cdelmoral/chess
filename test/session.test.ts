import assert from "node:assert/strict";
import { test } from "node:test";
import type { Action, Seat, Settings } from "../src/protocol.ts";
import {
  act,
  disconnect,
  type Session,
  advance,
  connect,
  create,
  deadline,
  join,
  snapshot,
} from "../src/session.ts";

const minute = 60_000;
const day = 24 * 60 * minute;

test("a random invitation keeps the board private, then expires 24 hours after creation", () => {
  const s = create({ color: "Random", minutes: 0 }, 0);
  connect(s, "host", 10);
  assert.equal(s.hostColor, null);
  join(s, 100, "Black");
  assert.equal(s.hostColor, "Black");
  assert.equal(snapshot(s, "host", 100).board, undefined);
  assert.equal(deadline(s), day);
  advance(s, day);
  assert.equal(s.phase, "expired");
  assert.equal(deadline(s), null);
});

function send(s: Session, seat: Seat, action: Action, now: number) {
  advance(s, now);
  return act(s, seat, action, now, () => 0);
}

function countdown(minutes: Settings["minutes"] = 5) {
  const s = create({ color: "White", minutes }, 0);
  join(s, 0, "Black");
  connect(s, "host", 0);
  connect(s, "guest", 0);
  send(s, "host", { type: "ready" }, 0);
  send(s, "guest", { type: "ready" }, 0);
  return s;
}

test("disconnect cancels the countdown and removal requires two uninterrupted minutes away", () => {
  const s = countdown();
  assert.equal(deadline(s), 3000);
  assert.equal(snapshot(s, "guest", 2000).board, undefined);
  disconnect(s, "guest", 2999);
  assert.equal(s.phase, "lobby");
  assert.equal(snapshot(s, "host", 3000).ready, false);
  assert.equal(snapshot(s, "guest", 3000).ready, false);
  assert.equal(send(s, "host", { type: "remove" }, 122998), false);
  connect(s, "guest", 122999);
  assert.equal(send(s, "host", { type: "remove" }, 123000), false);
  disconnect(s, "guest", 123001);
  assert.equal(send(s, "host", { type: "remove" }, 243001), true);
  assert.equal(s.guest, false);
  assert.equal(snapshot(s, "host", 243001).opponentOfflineSince, null);
  join(s, 243002, "Black");
  connect(s, "guest", 243002);
  assert.equal(send(s, "guest", { type: "leave" }, 243002), true);
  assert.equal(send(s, "host", { type: "cancel" }, 243002), true);
  assert.equal(s.phase, "cancelled");
});

test("only a timely legal move switches clocks and changes the permitted view", () => {
  const s = countdown();
  advance(s, 4000);
  assert.equal(deadline(s), 303000);
  const white = snapshot(s, "host", 4000);
  assert.deepEqual(white.clocks, { White: 299000, Black: 300000 });
  assert.equal(white.moves?.length, 20);
  assert.equal(white.board?.[63], "?");
  const black = snapshot(s, "guest", 4000);
  assert.deepEqual(black.moves, []);
  assert.equal(black.board?.[12], "?");
  assert.equal(
    send(s, "guest", { type: "move", from: 52, to: 36 }, 4500),
    false,
  );
  assert.equal(
    send(s, "host", { type: "move", from: 12, to: 36 }, 5000),
    false,
  );
  assert.equal(
    send(s, "host", { type: "move", from: 12, to: 28, choice: "q" }, 5500),
    false,
  );
  assert.equal(deadline(s), 303000);
  assert.equal(send(s, "host", { type: "move", from: 12, to: 28 }, 6000), true);
  assert.equal(s.revision, 1);
  const reply = snapshot(s, "guest", 7000);
  assert.deepEqual(reply.clocks, { White: 297000, Black: 299000 });
  assert.deepEqual(reply.board, black.board);
  assert.equal(reply.moves?.length, 20);
  assert.equal(deadline(s), 306000);
  assert.equal(
    send(s, "guest", { type: "move", from: 52, to: 36 }, 306000),
    false,
  );
  assert.equal(s.revision, 1);
  const ended = snapshot(s, "guest", 400000);
  assert.equal(ended.result, "White wins on time");
  assert.deepEqual(ended.clocks, { White: 297000, Black: 0 });
  assert.equal(ended.board?.[28], "P");
  assert.equal(deadline(s), 306000 + 7 * day);
  advance(s, 306000 + 7 * day);
  assert.equal(snapshot(s, "guest", 306000 + 7 * day).board, undefined);
});

test("reconnection revokes a claim and a later claim ends play for a private rematch", () => {
  const s = countdown(0);
  disconnect(s, "guest", 5000);
  assert.equal(send(s, "host", { type: "claim" }, 124999), false);
  connect(s, "guest", 125001);
  assert.equal(send(s, "host", { type: "claim" }, 125001), false);
  disconnect(s, "guest", 130000);
  assert.equal(send(s, "host", { type: "claim" }, 250000), true);
  assert.equal(snapshot(s, "host", 250000).result, "White wins by abandonment");
  assert.equal(send(s, "host", { type: "rematch" }, 250001), true);
  assert.equal(s.rematch, false);
  connect(s, "guest", 250002);
  assert.equal(snapshot(s, "guest", 250002).opponentRequested, true);
  assert.equal(send(s, "guest", { type: "rematch" }, 250003), true);
  assert.equal(s.rematch, true);
});

test("both offline for 15 minutes abandons an untimed game, while a timed game ends at zero", () => {
  for (const minutes of [0, 10] as const) {
    const s = countdown(minutes);
    disconnect(s, "host", 4000);
    disconnect(s, "guest", 30000);
    const end = minutes ? 603000 : 930000;
    assert.equal(deadline(s), end);
    advance(s, day);
    assert.equal(
      snapshot(s, "host", day).result,
      minutes ? "Black wins on time" : "Abandoned game",
    );
    assert.equal(deadline(s), end + 7 * day);
  }
});

test("an untimed game expires 24 hours after its last move even when connected", () => {
  const s = countdown(0);
  assert.equal(send(s, "host", { type: "move", from: 8, to: 24 }, day), true);
  assert.equal(deadline(s), 2 * day);
  advance(s, 2 * day);
  assert.equal(snapshot(s, "guest", 2 * day).result, "Abandoned game");
});

test("the recipient can decline or move and the sender must move before reoffering", () => {
  const s = countdown();
  assert.equal(send(s, "host", { type: "offer" }, 4000), true);
  assert.equal(send(s, "host", { type: "accept" }, 4000), false);
  assert.equal(send(s, "guest", { type: "decline" }, 4000), true);
  assert.equal(send(s, "host", { type: "offer" }, 4001), false);
  assert.equal(deadline(s), 303000);
  assert.equal(send(s, "host", { type: "move", from: 12, to: 28 }, 5000), true);
  assert.equal(send(s, "host", { type: "offer" }, 5500), true);
  assert.equal(snapshot(s, "guest", 5500).offer, "White");
  assert.equal(
    send(s, "guest", { type: "move", from: 52, to: 36 }, 6000),
    true,
  );
  assert.equal(snapshot(s, "guest", 6000).offer, null);
  assert.equal(send(s, "guest", { type: "offer" }, 7000), true);
  assert.equal(send(s, "host", { type: "accept" }, 8000), true);
  assert.equal(snapshot(s, "host", 9000).result, "Draw by agreement");
  assert.deepEqual(snapshot(s, "guest", 9000).clocks, {
    White: 296000,
    Black: 299000,
  });
});

test("a player may resign on the other player's turn", () => {
  const s = countdown();
  assert.equal(send(s, "guest", { type: "resign" }, 3000), true);
  assert.equal(snapshot(s, "guest", 3000).result, "White wins by resignation");
});

test("an expired invitation cannot be joined or started by a late countdown alarm", () => {
  const s = create({ color: "White", minutes: 0 }, 0);
  join(s, day, "White");
  assert.equal(s.guest, false);
  assert.equal(s.phase, "expired");

  const late = create({ color: "White", minutes: 0 }, 0);
  connect(late, "host", day - 2000);
  join(late, day - 2000, "White");
  connect(late, "guest", day - 2000);
  send(late, "host", { type: "ready" }, day - 2000);
  send(late, "guest", { type: "ready" }, day - 2000);
  assert.equal(deadline(late), day);
  advance(late, day + 5000);
  assert.equal(late.phase, "expired");
});
