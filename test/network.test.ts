import { test } from "node:test";
import assert from "node:assert/strict";
import { Schema } from "effect";
import { Command } from "../src/protocol.ts";
test("commands cannot claim a different seat or smuggle additional fields", () => {
  const decode = Schema.decodeUnknownSync(Command, {
    onExcessProperty: "error",
  });
  const move = {
    id: crypto.randomUUID(),
    revision: 0,
    action: { type: "move", from: 12, to: 28 },
  };
  assert.deepEqual(decode(move), move);
  assert.throws(() => decode({ ...move, seat: "host" }));
  assert.throws(() =>
    decode({ ...move, action: { ...move.action, choice: "k" } }),
  );
});
