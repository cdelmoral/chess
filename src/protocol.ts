import { Schema as S } from "effect";
export const disconnectGrace = 120_000;
export const closeCode = { inactive: 4001, ended: 4002, left: 4003 } as const;
export type Seat = "host" | "guest";
const Color = S.Literals(["White", "Black"]);
export const Settings = S.Struct({
  color: S.Literals(["White", "Black", "Random"]),
  minutes: S.Literals([0, 5, 10]),
});
export type Settings = typeof Settings.Type;
export const Action = S.Union([
  S.Struct({
    type: S.Literal("move"),
    from: S.Int,
    to: S.Int,
    choice: S.optional(S.Literals(["q", "r", "n", "b"])),
  }),
  S.Struct({
    type: S.Literals([
      "ready",
      "leave",
      "remove",
      "cancel",
      "offer",
      "accept",
      "decline",
      "resign",
      "claim",
      "rematch",
    ]),
  }),
]);
export type Action = typeof Action.Type;
export const Snapshot = S.Struct({
  phase: S.Literals([
    "lobby",
    "countdown",
    "playing",
    "ended",
    "expired",
    "cancelled",
  ]),
  settings: Settings,
  seat: S.Literals(["host", "guest"]),
  color: S.NullOr(Color),
  revision: S.Int,
  ready: S.Boolean,
  opponentReady: S.Boolean,
  guest: S.Boolean,
  opponentOfflineSince: S.NullOr(S.Number),
  startsAt: S.NullOr(S.Number),
  now: S.Number,
  board: S.optional(S.Array(S.String)),
  turn: S.optional(Color),
  moves: S.optional(
    S.Array(
      S.Struct({
        from: S.Int,
        to: S.Int,
        capture: S.Boolean,
        promotion: S.Boolean,
      }),
    ),
  ),
  lost: S.optional(S.Array(S.String)),
  clocks: S.optional(S.Struct({ White: S.Number, Black: S.Number })),
  offer: S.optional(S.NullOr(Color)),
  canOffer: S.optional(S.Boolean),
  result: S.optional(S.String),
  requested: S.optional(S.Boolean),
  opponentRequested: S.optional(S.Boolean),
});
export type Snapshot = typeof Snapshot.Type;
export const Update = S.Struct({
  snapshot: Snapshot,
  frames: S.optional(S.Array(S.Struct({ i: S.Int, p: S.String }))),
  replay: S.optional(S.Array(S.Array(S.String))),
  rematch: S.optional(S.String),
  ack: S.optional(S.String),
  rejected: S.optional(S.String),
});
export type ClientState = {
  status:
    | "cancelled"
    | "home"
    | "loading"
    | "preview"
    | "full"
    | "expired"
    | "inactive"
    | "connected"
    | "reconnecting"
    | "error";
  settings?: Settings;
  error?: string;
  receivedAt?: number;
  pending?: boolean;
} & Partial<typeof Update.Type>;

export const Command = S.Struct({
  id: S.String.check(S.isUUID()),
  revision: S.Int,
  action: Action,
});
export type Command = typeof Command.Type;
export const Preview = S.Union([
  S.Struct({ status: S.Literal("preview"), settings: Settings }),
  S.Struct({ status: S.Literals(["seated", "full", "expired"]) }),
]);
