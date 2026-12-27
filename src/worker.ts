import { closeCode } from "./protocol";
import { DurableObject } from "cloudflare:workers";
import { Effect, Schema } from "effect";
import { Command, Settings, type Seat } from "./protocol";
import { frames, key, other, type Position } from "./rules";
import {
  act,
  advance,
  connect,
  create,
  deadline,
  disconnect,
  join,
  snapshot,
  type Session,
} from "./session";

type Env = { GAMES: DurableObjectNamespace<Game> };
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const cookieName = "__Host-fog";
function credential(request: Request) {
  const value = request.headers
    .get("cookie")
    ?.split(/; */)
    .find((c) => c.startsWith(cookieName + "="))
    ?.split("=")[1];
  return value && uuid.test(value) ? value : null;
}
function headers(token: string) {
  return {
    "Set-Cookie":
      cookieName +
      "=" +
      token +
      "; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax",
    "Cache-Control": "no-store",
  };
}
const parseSettings = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Settings),
  { onExcessProperty: "error" },
);
export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (request.headers.get("Origin") !== url.origin)
      return new Response(null, { status: 403 });
    const [, api, id, op, extra] = url.pathname.split("/");
    if (api !== "api" || !id || extra !== undefined)
      return new Response(null, { status: 404 });
    if (request.method === "POST" && id === "create") {
      const settings = Effect.runSync(
        Effect.option(parseSettings(await request.text())),
      );
      if (settings._tag === "None") return new Response(null, { status: 400 });
      const name = crypto.randomUUID(),
        token = credential(request) ?? crypto.randomUUID();
      await env.GAMES.getByName(name).initialize(
        settings.value,
        token,
        null,
        Date.now(),
      );
      return new Response(name, { headers: headers(token) });
    }
    if (
      !uuid.test(id) ||
      !(
        (request.method === "POST" && (!op || op === "join")) ||
        (request.method === "GET" &&
          op === "socket" &&
          request.headers.get("Upgrade") === "websocket")
      )
    )
      return new Response(null, { status: 404 });
    return env.GAMES.getByName(id).fetch(request);
  },
};

type RecordState = {
  s: Session;
  host: string;
  guest: string | null;
  tabs: Partial<Record<Seat, string>>;
  next?: { id: string; at: number; ready: boolean };
};
type Attachment = { seat: Seat; tab: string };
const parseCommand = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Command),
  { onExcessProperty: "error" },
);
function randomColor() {
  return crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? "White" : "Black";
}

export class Game extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(`
   CREATE TABLE IF NOT EXISTS game (id INTEGER PRIMARY KEY, data TEXT);
   CREATE TABLE IF NOT EXISTS positions (revision INTEGER PRIMARY KEY, position TEXT, board TEXT);
   CREATE INDEX IF NOT EXISTS occurrences ON positions(position);
   CREATE TABLE IF NOT EXISTS accepted (owner TEXT, id TEXT, payload TEXT, PRIMARY KEY(owner,id));
  `);
  }
  initialize(
    settings: Settings,
    host: string,
    guest: string | null,
    now: number,
  ) {
    if (this.read()) return;
    const s = create(settings, now);
    if (guest) join(s, now, randomColor());
    this.save({ s, host, guest, tabs: {} }, true);
  }
  private read(): RecordState | null {
    const [row] = this.sql.exec<{ data: string }>("SELECT data FROM game");
    return row ? JSON.parse(row.data) : null;
  }
  private save(
    game: RecordState,
    append = false,
    command?: { owner: string; id: string; payload: string },
  ) {
    const { s } = game;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        "INSERT OR REPLACE INTO game VALUES (1,?)",
        JSON.stringify(game),
      );
      if (append)
        this.sql.exec(
          "INSERT INTO positions VALUES (?,?,?)",
          s.revision,
          key(s.position),
          JSON.stringify(s.position.board),
        );
      if (command)
        this.sql.exec(
          "INSERT INTO accepted VALUES (?,?,?)",
          command.owner,
          command.id,
          command.payload,
        );
    });
    const at = game.next && !game.next.ready ? Date.now() + 10000 : deadline(s);
    if (at !== null) void this.ctx.storage.setAlarm(at);
  }
  private current(now: number) {
    const game = this.read();
    if (!game) return null;
    const phase = game.s.phase;
    advance(game.s, now);
    if (game.s.phase === "expired" || game.s.phase === "cancelled") {
      for (const socket of this.ctx.getWebSockets())
        socket.close(closeCode.ended, game.s.phase);
      this.sql.exec(
        "DELETE FROM game; DELETE FROM positions; DELETE FROM accepted",
      );
      void this.ctx.storage.deleteAlarm();
      return null;
    }
    if (phase !== game.s.phase) {
      this.save(game);
      this.broadcast(game, now);
    }
    return game;
  }
  alarm() {
    const game = this.current(Date.now());
    if (game) {
      if (game.next && !game.next.ready) return this.provision(game);
      const at = deadline(game.s);
      if (at !== null) return this.ctx.storage.setAlarm(at);
    }
  }
  fetch(request: Request) {
    const now = Date.now(),
      game = this.current(now);
    const url = new URL(request.url);
    if (!game) return Response.json({ status: "expired" });
    const token = credential(request);
    const seat =
      token === game.host
        ? "host"
        : token && token === game.guest
          ? "guest"
          : null;
    if (request.method === "POST") {
      if (seat) return Response.json({ status: "seated" });
      if (game.guest) return Response.json({ status: "full" });
      if (!url.pathname.endsWith("/join"))
        return Response.json(
          { status: "preview", settings: game.s.settings },
          { headers: headers(token ?? crypto.randomUUID()) },
        );
      join(game.s, now, randomColor());
      game.guest = token ?? crypto.randomUUID();
      this.save(game);
      this.broadcast(game, now);
      return Response.json(
        { status: "seated" },
        { headers: headers(game.guest) },
      );
    }
    const tab = url.searchParams.get("tab");
    if (!seat || !tab || !uuid.test(tab))
      return new Response(null, { status: 403 });
    const [client, server] = Object.values(new WebSocketPair());
    const response = new Response(null, { status: 101, webSocket: client });
    if (
      url.searchParams.has("resume") &&
      game.tabs[seat] &&
      game.tabs[seat] !== tab
    ) {
      server.accept();
      server.close(closeCode.inactive, "inactive");
      return response;
    }
    for (const old of this.ctx.getWebSockets(seat))
      old.close(closeCode.inactive, "inactive");
    game.tabs[seat] = tab;
    server.serializeAttachment({ seat, tab });
    this.ctx.acceptWebSocket(server, [seat]);
    connect(game.s, seat, now);
    this.save(game);
    this.broadcast(game, now);
    return response;
  }
  private send(
    socket: WebSocket,
    game: RecordState,
    now: number,
    extra: object = {},
  ) {
    const { seat, tab } = socket.deserializeAttachment() as Attachment;
    if (tab !== game.tabs[seat] || socket.readyState !== 1) return;
    const replay =
      game.s.phase === "ended"
        ? this.sql
            .exec<{ board: string }>(
              "SELECT board FROM positions ORDER BY revision",
            )
            .toArray()
            .map((r) => JSON.parse(r.board))
        : undefined;
    const rematch = game.next?.ready ? "/?game=" + game.next.id : undefined;
    socket.send(
      JSON.stringify({
        snapshot: snapshot(game.s, seat, now),
        replay,
        rematch,
        ...extra,
      }),
    );
  }
  private broadcast(
    game: RecordState,
    now: number,
    sender?: WebSocket,
    ack?: string,
    before?: Position,
  ) {
    for (const socket of this.ctx.getWebSockets()) {
      const self = socket === sender;
      this.send(socket, game, now, {
        ack: self ? ack : undefined,
        frames: before
          ? self
            ? []
            : frames(before, game.s.position)
          : undefined,
      });
    }
  }
  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    const now = Date.now(),
      game = this.current(now);
    if (!game) return;
    const { seat, tab } = socket.deserializeAttachment() as Attachment;
    const owner = game[seat];
    if (!owner || tab !== game.tabs[seat] || socket.readyState !== 1) return;
    const decoded = Effect.runSync(
      Effect.option(
        parseCommand(
          typeof message === "string" && message.length <= 1024 ? message : "",
        ),
      ),
    );
    if (decoded._tag === "None")
      return this.send(socket, game, now, { rejected: "invalid" });
    const { id, revision, action } = decoded.value;
    const payload = JSON.stringify([revision, action]);
    const [previous] = this.sql.exec(
      "SELECT payload FROM accepted WHERE owner=? AND id=?",
      owner,
      id,
    );
    if (previous)
      return this.send(
        socket,
        game,
        now,
        previous.payload === payload ? { ack: id } : { rejected: id },
      );
    const { s } = game,
      before = s.position;
    const count = (k: string) =>
      Number(
        this.sql
          .exec("SELECT count(*) AS n FROM positions WHERE position=?", k)
          .one().n,
      );
    if (revision !== s.revision || !act(s, seat, action, now, count))
      return this.send(socket, game, now, { rejected: id });
    if (!s.guest) {
      game.guest = null;
      delete game.tabs.guest;
      for (const guest of this.ctx.getWebSockets("guest"))
        guest.close(closeCode.left, "left");
    }
    if (s.rematch && !game.next)
      game.next = { id: crypto.randomUUID(), at: now, ready: false };
    const moved = action.type === "move";
    this.save(game, moved, { owner, id, payload });
    if (s.phase === "cancelled") return void this.current(now);
    if (game.next && !game.next.ready) return this.provision(game, socket, id);
    this.broadcast(game, now, socket, id, moved ? before : undefined);
  }
  private provision(game: RecordState, socket?: WebSocket, id?: string) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const next = game.next!;
      await this.env.GAMES.getByName(next.id).initialize(
        { color: other(game.s.hostColor!), minutes: game.s.settings.minutes },
        game.host,
        game.guest,
        next.at,
      );
      next.ready = true;
      this.save(game);
      this.broadcast(game, Date.now(), socket, id);
    });
  }
  webSocketClose(socket: WebSocket) {
    const now = Date.now(),
      game = this.current(now);
    if (!game) return;
    const { seat, tab } = socket.deserializeAttachment() as Attachment;
    if (
      tab !== game.tabs[seat] ||
      this.ctx
        .getWebSockets(seat)
        .some((ws) => ws !== socket && ws.readyState === 1)
    )
      return;
    disconnect(game.s, seat, now);
    this.save(game);
    this.broadcast(game, now);
  }
  webSocketError(socket: WebSocket) {
    this.webSocketClose(socket);
  }
}
