import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import type { Update } from "../src/protocol.ts";

test(
  "hibernation preserves controlling sockets, clocks and accepted move IDs",
  { timeout: 15000 },
  async (t) => {
    const bundle = await build({
      entryPoints: ["src/worker.ts"],
      write: false,
      format: "esm",
      bundle: true,
      external: ["cloudflare:workers"],
    });
    const mf = new Miniflare(
      convertV4MiniflareOptions({
        workers: [
          {
            name: "chess",
            modules: true,
            script: bundle.outputFiles[0].text,
            compatibilityDate: "2026-06-01",
            durableObjects: { GAMES: { className: "Game", useSQLite: true } },
          },
        ],
      }),
    );
    t.after(() => mf.dispose());
    const origin = "https://game.test";
    const host = await mf.dispatchFetch(origin + "/api/create", {
      method: "POST",
      headers: { origin },
      body: JSON.stringify({ color: "White", minutes: 5 }),
    });
    const name = await host.text(),
      url = origin + "/api/" + name;
    const guest = await mf.dispatchFetch(url + "/join", {
      method: "POST",
      headers: { origin },
    });
    async function player(cookie: string) {
      const response = await mf.dispatchFetch(
        url + "/socket?tab=" + crypto.randomUUID(),
        {
          headers: {
            origin,
            Upgrade: "websocket",
            cookie: cookie.split(";")[0],
          },
        },
      );
      const socket = response.webSocket!;
      type Message = typeof Update.Type;
      const messages: Message[] = [];
      socket.addEventListener("message", (event) =>
        messages.push(JSON.parse(String(event.data))),
      );
      socket.accept();
      async function read(check: (m: Message) => boolean) {
        for (let i = 0; i < 250; i++) {
          const index = messages.findIndex(check);
          if (index >= 0) return messages.splice(0, index + 1).at(-1)!;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        throw Error("Expected update missing");
      }
      return {
        read,
        send: (command: unknown) => socket.send(JSON.stringify(command)),
        socket,
      };
    }
    const white = await player(host.headers.get("set-cookie")!),
      black = await player(guest.headers.get("set-cookie")!);
    for (const p of [white, black]) {
      await p.read((m) => m.snapshot.opponentOfflineSince === null);
      p.send({
        id: crypto.randomUUID(),
        revision: 0,
        action: { type: "ready" },
      });
    }
    await white.read((m) => m.snapshot.phase === "playing");
    const move = {
      id: crypto.randomUUID(),
      revision: 0,
      action: { type: "move", from: 12, to: 28 },
    };
    white.send(move);
    const committed = await black.read((m) => m.snapshot.revision === 1);
    white.socket.close();
    await black.read((m) => m.snapshot.opponentOfflineSince !== null);
    await mf.unsafeEvictDurableObject("chess", "Game", {
      name,
      webSockets: "hibernate",
    });
    black.send({
      id: crypto.randomUUID(),
      revision: 1,
      action: { type: "move", from: 48, to: 40 },
    });
    await black.read((m) => m.snapshot.revision === 2);
    const restored = await player(host.headers.get("set-cookie")!);
    await restored.read((m) => m.snapshot.revision === 2);
    restored.send(move);
    const retry = await restored.read((m) => m.ack === move.id);
    assert.equal(retry.snapshot.revision, 2);
    assert.equal(retry.frames, undefined);
    assert.equal(retry.snapshot.board?.[28], "P");
    assert.ok(retry.snapshot.clocks!.White <= committed.snapshot.clocks!.White);
    restored.socket.close();
    black.socket.close();
  },
);
