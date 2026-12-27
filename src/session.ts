import { disconnectGrace } from "./protocol";
import type { Action, Seat, Settings, Snapshot } from "./protocol.ts";
import {
  initial,
  other,
  view,
  play,
  promote,
  type Color,
  type Position,
} from "./rules.ts";

const minute = 60_000;
const day = 24 * 60 * minute;

export type Session = {
  settings: Settings;
  phase: Snapshot["phase"];
  guest: boolean;
  hostColor: Color | null;
  offline: Record<Seat, number | null>;
  expiresAt: number;
  startsAt: number | null;
  ready: Record<Seat, boolean>;
  position: Position;
  revision: number;
  turnSince: number;
  remaining: Record<Color, number>;
  offer: Color | null;
  offeredSinceMove: Record<Color, boolean>;
  requested: Record<Seat, boolean>;
  rematch: boolean;
};

export function create(settings: Settings, now: number): Session {
  return {
    settings,
    phase: "lobby",
    guest: false,
    hostColor: settings.color === "Random" ? null : settings.color,
    offline: { host: now, guest: null },
    expiresAt: now + day,
    startsAt: null,
    ready: { host: false, guest: false },
    position: initial(),
    revision: 0,
    turnSince: now,
    remaining: {
      White: settings.minutes * minute,
      Black: settings.minutes * minute,
    },
    offer: null,
    offeredSinceMove: { White: false, Black: false },
    requested: { host: false, guest: false },
    rematch: false,
  };
}

export function join(s: Session, now: number, randomColor: Color) {
  advance(s, now);
  if (s.phase !== "lobby" || s.guest) return;
  s.guest = true;
  s.hostColor ??= randomColor;
  s.offline.guest = now;
}

export function connect(s: Session, seat: Seat, now: number) {
  advance(s, now);
  s.offline[seat] = null;
}

function clocks(s: Session, now: number) {
  const times = { ...s.remaining };
  if (s.phase === "playing" && s.settings.minutes) {
    times[s.position.turn] -= now - s.turnSince;
  }
  return times;
}

function finish(s: Session, result: string, at: number) {
  s.remaining = clocks(s, at);
  s.position = { ...s.position, result };
  s.phase = "ended";
  s.expiresAt = at + 7 * day;
}

export function deadline(s: Session): number | null {
  if (s.phase === "expired" || s.phase === "cancelled") return null;
  if (s.phase === "playing") {
    const { host, guest } = s.offline;
    const abandonAt =
      host !== null && guest !== null
        ? Math.max(host, guest) + 15 * minute
        : Infinity;
    const turnEnds =
      s.turnSince + (s.settings.minutes ? s.remaining[s.position.turn] : day);
    return Math.min(turnEnds, abandonAt);
  }
  return Math.min(s.startsAt ?? Infinity, s.expiresAt);
}

// A delayed alarm may cross several deadlines. Use each scheduled instant
// (including the start of White's clock), never the time the alarm woke up.
export function advance(s: Session, now: number) {
  if (s.startsAt !== null && s.startsAt < s.expiresAt && now >= s.startsAt) {
    s.phase = "playing";
    s.turnSince = s.startsAt;
    s.startsAt = null;
  }
  if (s.phase === "playing") {
    const at = deadline(s)!;
    if (now >= at) {
      const turn = s.position.turn;
      const timeout =
        s.settings.minutes && at >= s.turnSince + s.remaining[turn];
      finish(s, timeout ? other(turn) + " wins on time" : "Abandoned game", at);
    }
  }
  if (s.phase !== "playing" && s.phase !== "cancelled" && now >= s.expiresAt) {
    s.phase = "expired";
    s.startsAt = null;
  }
}

function opponent(seat: Seat): Seat {
  return seat === "host" ? "guest" : "host";
}

function colorOf(s: Session, seat: Seat) {
  return seat === "host" || !s.hostColor ? s.hostColor : other(s.hostColor);
}

export function snapshot(s: Session, seat: Seat, now: number): Snapshot {
  const them = opponent(seat);
  const color = colorOf(s, seat);
  const base = {
    phase: s.phase,
    settings: s.settings,
    seat,
    color,
    revision: s.revision,
    guest: s.guest,
    ready: s.ready[seat],
    opponentReady: s.ready[them],
    opponentOfflineSince: s.offline[them],
    startsAt: s.startsAt,
    now,
  };
  if (!color || (s.phase !== "ended" && s.phase !== "playing")) return base;
  const p = s.position;
  const common = {
    ...base,
    lost: [...p.lost].sort(),
    turn: p.turn,
    ...(s.settings.minutes ? { clocks: clocks(s, now) } : {}),
  };
  if (s.phase === "ended")
    return {
      ...common,
      board: p.board,
      result: p.result,
      requested: s.requested[seat],
      opponentRequested: s.requested[them],
    };
  const { seen, moves } = view(p, color);
  return {
    ...common,
    offer: s.offer,
    canOffer: !s.offer && !s.offeredSinceMove[color],
    board: p.board.map((piece, i) => (seen.has(i) ? piece : "?")),
    moves:
      p.turn !== color
        ? []
        : moves.map((m) => ({
            from: m.from,
            to: m.to,
            capture: m.victim >= 0,
            promotion: promote(p, m),
          })),
  };
}

function resetLobby(s: Session) {
  s.phase = "lobby";
  s.ready = { host: false, guest: false };
  s.startsAt = null;
}

export function disconnect(s: Session, seat: Seat, now: number) {
  advance(s, now);
  s.offline[seat] ??= now;
  if (s.phase === "countdown") resetLobby(s);
}

function awayLongEnough(s: Session, seat: Seat, now: number) {
  const since = s.offline[seat];
  return since !== null && now - since >= disconnectGrace;
}

function lobbyAction(
  s: Session,
  seat: Seat,
  type: Action["type"],
  now: number,
) {
  if (type === "cancel" && seat === "host") {
    s.phase = "cancelled";
    s.startsAt = null;
    return true;
  }
  if (!s.guest) return false;
  if (
    (type === "leave" && seat === "guest") ||
    (type === "remove" && seat === "host" && awayLongEnough(s, "guest", now))
  ) {
    resetLobby(s);
    s.guest = false;
    s.offline.guest = null;
    if (s.settings.color === "Random") s.hostColor = null;
    return true;
  }
  if (
    type !== "ready" ||
    s.phase !== "lobby" ||
    s.offline[opponent(seat)] !== null
  )
    return false;
  s.ready[seat] = !s.ready[seat];
  if (s.ready.host && s.ready.guest) {
    s.phase = "countdown";
    s.startsAt = now + 3000;
  }
  return true;
}

export function act(
  s: Session,
  seat: Seat,
  action: Action,
  now: number,
  priorOccurrences: (key: string) => number,
) {
  advance(s, now);
  if (s.offline[seat] !== null || (seat === "guest" && !s.guest)) return false;
  if (s.phase === "lobby" || s.phase === "countdown")
    return lobbyAction(s, seat, action.type, now);
  if (s.phase === "ended" && action.type === "rematch" && !s.requested[seat]) {
    s.requested[seat] = true;
    s.rematch = s.requested[opponent(seat)];
    return true;
  }
  if (s.phase !== "playing") return false;
  const color = colorOf(s, seat)!;
  if (action.type === "resign") {
    finish(s, other(color) + " wins by resignation", now);
    return true;
  }
  if (action.type === "offer" && !s.offer && !s.offeredSinceMove[color]) {
    s.offer = color;
    s.offeredSinceMove[color] = true;
    return true;
  }
  if (
    (action.type === "accept" || action.type === "decline") &&
    s.offer === other(color)
  ) {
    s.offer = null;
    if (action.type === "accept") finish(s, "Draw by agreement", now);
    return true;
  }
  if (action.type === "claim" && awayLongEnough(s, opponent(seat), now)) {
    finish(s, color + " wins by abandonment", now);
    return true;
  }
  if (action.type === "move") {
    const p = s.position;
    if (p.turn !== color) return false;
    const m = view(p, color).moves.find(
      (m) => m.from === action.from && m.to === action.to,
    );
    if (!m || promote(p, m) !== (action.choice !== undefined)) return false;
    const next = play(p, m, action.choice ?? "", priorOccurrences);
    s.remaining = clocks(s, now);
    s.turnSince = now;
    s.position = next;
    s.offeredSinceMove[color] = false;
    if (s.offer === other(color)) s.offer = null;
    s.revision++;
    if (next.result) finish(s, next.result, now);
    return true;
  }
  return false;
}
