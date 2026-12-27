import { test, expect } from "@playwright/test";
import WebSocket from "ws";

const origin = "http://localhost:8787";
async function post(path: string, cookie = "", data?: unknown) {
  return fetch(origin + path, {
    method: "POST",
    headers: { origin, cookie },
    body: JSON.stringify(data) ?? "",
  });
}
const token = (response: Response) =>
  response.headers.get("set-cookie")!.split(";")[0];
test("only the first independent guest can take the seat", async () => {
  const created = await post("/api/create", "", { color: "White", minutes: 5 });
  const id = await created.text();
  expect(created.headers.get("set-cookie")).toMatch(/HttpOnly/);
  const path = "/api/" + id;
  expect(await (await post(path)).json()).toEqual({
    status: "preview",
    settings: { color: "White", minutes: 5 },
  });
  const guests = await Promise.all([
    post(path + "/join"),
    post(path + "/join"),
  ]);
  expect(await Promise.all(guests.map((r) => r.json()))).toEqual(
    expect.arrayContaining([{ status: "seated" }, { status: "full" }]),
  );
  expect(await (await post(path, token(created))).json()).toEqual({
    status: "seated",
  });
});

function player(path: string, cookie: string) {
  const socket = new WebSocket(
    "ws://localhost:8787" + path + "/socket?tab=" + crypto.randomUUID(),
    { origin, headers: { cookie } },
  );
  const messages: any[] = [];
  socket.on("message", (data) => messages.push(JSON.parse(data.toString())));
  const send = (command: unknown) => socket.send(JSON.stringify(command));
  async function receive(check: (update: any) => boolean) {
    await expect
      .poll(() => messages.some(check), {
        timeout: 8000,
        intervals: [20, 50, 100],
      })
      .toBe(true);
    return messages.splice(0, messages.findIndex(check) + 1).at(-1);
  }
  return { socket, send, receive };
}
const ready = () => ({
  id: crypto.randomUUID(),
  revision: 0,
  action: { type: "ready" },
});
const move = (revision: number, from: number, to: number) => ({
  id: crypto.randomUUID(),
  revision,
  action: { type: "move", from, to },
});
test("private streams, racing moves and retry after a lost acknowledgement", async () => {
  const created = await post("/api/create", "", { color: "White", minutes: 5 });
  const path = "/api/" + (await created.text());
  const guest = await post(path + "/join");
  const white = player(path, token(created)),
    black = player(path, token(guest));
  const online = (u: any) => u.snapshot.opponentOfflineSince === null;
  for (const client of [white, black]) {
    const lobby = await client.receive(online);
    expect(lobby.snapshot.board).toBeUndefined();
    client.send(ready());
  }
  const playing = (u: any) => u.snapshot.phase === "playing";
  const opening = await black.receive(playing);
  const own = await white.receive(playing);
  expect(own.snapshot.board[60]).toBe("?");
  expect(opening.snapshot.board[4]).toBe("?");
  const a = move(0, 12, 28),
    b = move(0, 11, 27);
  white.send(a);
  white.send(b);
  const unseen = await black.receive((u) => u.snapshot.revision === 1);
  expect(unseen.frames).toEqual([]);
  expect(unseen.snapshot.board).toEqual(opening.snapshot.board);
  expect(unseen.snapshot.moves.every((m: any) => m.from >= 48)).toBe(true);
  expect(Object.keys(unseen).sort()).toEqual(["frames", "snapshot"]);
  expect(Object.keys(unseen.snapshot).sort()).toEqual(
    [
      "phase",
      "settings",
      "seat",
      "color",
      "revision",
      "ready",
      "opponentReady",
      "guest",
      "opponentOfflineSince",
      "startsAt",
      "now",
      "board",
      "turn",
      "moves",
      "lost",
      "clocks",
      "offer",
      "canOffer",
    ].sort(),
  );
  expect(
    (await white.receive((u) => u.rejected === b.id)).snapshot.revision,
  ).toBe(1);
  const reply = move(1, 52, 36);
  black.send(reply);
  const response = await white.receive((u) => u.snapshot.revision === 2);
  expect(response.frames).toEqual([{ i: 36, p: "p" }]);
  // Discard the acknowledgment and reconnect with the original command.
  black.socket.terminate();
  const restored = player(path, token(guest));
  await restored.receive((u) => u.snapshot.revision === 2);
  const next = move(2, 6, 21);
  white.send(next);
  const after = await restored.receive((u) => u.snapshot.revision === 3);
  restored.send(reply);
  const retry = await restored.receive((u) => u.ack === reply.id);
  expect(retry.snapshot.revision).toBe(3);
  expect(retry.snapshot.clocks.White).toBe(after.snapshot.clocks.White);
  expect(retry.frames).toBeUndefined();
  restored.send({ ...reply, action: { ...reply.action, to: 44 } });
  expect(
    (await restored.receive((u) => u.rejected === reply.id)).snapshot.revision,
  ).toBe(3);
  const stale = move(1, 57, 42);
  restored.send(stale);
  expect(
    (await restored.receive((u) => u.rejected === stale.id)).snapshot.turn,
  ).toBe("Black");
  white.socket.close();
  restored.socket.close();
});
