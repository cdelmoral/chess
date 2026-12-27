import { observeBoard, simpleMotion } from "./board-effects";
import { Command, Subscription, UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Effect, Layer, Schema as S, Stream, Queue } from "effect";
import { createGame, joinGame, send, start, takeControl } from "./network";
import {
  disconnectGrace,
  Action,
  Settings,
  type Snapshot,
  type ClientState,
} from "./protocol";

// The network layer decodes the server payload before it reaches the component.
const State = S.declare<ClientState>(
  (value): value is ClientState =>
    typeof value === "object" && value !== null && "status" in value,
);
const Model = S.Struct({
  state: State,
  now: S.Number,
  setup: S.Boolean,
  sound: S.Boolean,
  settings: Settings,
  selected: S.Int,
  promotion: S.Int,
  resigning: S.Boolean,
  step: S.Int,
  notice: S.String,
  waiting: S.Boolean,
  frame: S.Int,
  previous: S.Array(S.String),
});
type Model = typeof Model.Type;
const Msg = UiSchema.TaggedEnum({
  Received: { state: State, now: S.Number },
  Tick: { now: S.Number },
  Frame: { frame: S.Int },
  Setup: {},
  Sound: {},
  Settings: { settings: Settings },
  Create: {},
  Join: {},
  TakeControl: {},
  Share: { copy: S.Boolean },
  Notice: { text: S.String },
  Resign: {},
  Cancel: {},
  Choose: { selected: S.Int },
  Promote: { to: S.Int },
  Submit: { action: Action },
  Replay: { step: S.Int },
  Wait: {},
});
type Msg = typeof Msg.Type;
const done = () => Msg.Notice({ text: "" });
const submit = Command.make(
  "Submit",
  { args: { action: Action } },
  ({ action }) =>
    Effect.sync(() => {
      send(action);
      return done();
    }),
);
const create = Command.make(
  "Create",
  { args: { settings: Settings } },
  ({ settings }) =>
    Effect.sync(() => {
      createGame(settings);
      return done();
    }),
);
const join = Command.make("Join", {}, () =>
  Effect.sync(() => {
    joinGame();
    return done();
  }),
);
const control = Command.make("Control", {}, () =>
  Effect.sync(() => {
    takeControl();
    return done();
  }),
);
const share = Command.make("Share", { args: { copy: S.Boolean } }, ({ copy }) =>
  Effect.promise(async () => {
    const url = location.href;
    try {
      if (!copy && navigator.share) {
        await navigator.share({ title: "Fog of War Chess", url });
        return done();
      }
      await navigator.clipboard.writeText(url);
      return Msg.Notice({ text: "Link copied" });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        return done();
      return Msg.Notice({ text: "Copy the invitation from your address bar." });
    }
  }),
);

function subscribe(publish: (msg: Msg) => void) {
  let audio: AudioContext | undefined;
  const stopEffects = observeBoard(document.getElementById("app")!);
  // Unlock Web Audio within the user's tap, including on mobile Safari.
  function enableSound(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const toggle = event.target.closest(".sound");
    if (!toggle) return;
    if (toggle.getAttribute("aria-pressed") === "true") {
      void audio?.close();
      audio = undefined;
      return;
    }
    try {
      audio = new AudioContext();
      void audio
        .resume()
        .catch(() => publish(Msg.Notice({ text: "Sound unavailable" })));
    } catch {
      publish(Msg.Notice({ text: "Sound unavailable" }));
    }
  }
  document.addEventListener("click", enableSound, true);
  let timer: number | undefined;
  const stop = start((state: ClientState) => {
    if (state.frames || state.status !== "connected")
      window.clearTimeout(timer);
    publish(Msg.Received({ state, now: Date.now() }));
    if (state.status !== "connected" || !state.frames) return;
    // Use the same cue even when a move is entirely in fog.
    if (audio?.state === "running") {
      const note = audio.createOscillator(),
        gain = audio.createGain();
      note.frequency.value = 380;
      gain.gain.setValueAtTime(0.08, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.09);
      note.connect(gain).connect(audio.destination);
      note.start();
      note.stop(audio.currentTime + 0.1);
    }
    const frames = state.frames;
    const reduced = simpleMotion();
    function show(index: number) {
      publish(Msg.Frame({ frame: index }));
      if (index < frames.length)
        timer = window.setTimeout(
          () => show(index + 1),
          reduced || index === frames.length - 1 ? 300 : 145,
        );
    }
    if (frames.length) show(reduced ? frames.length - 1 : 0);
  });
  return () => {
    stop();
    window.clearTimeout(timer);
    stopEffects();
    document.removeEventListener("click", enableSound, true);
    void audio?.close();
  };
}
const session = Subscription.make(
  "session",
  Stream.callback<Msg>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => subscribe((msg) => Queue.offerUnsafe(queue, msg))),
      (stop) => Effect.sync(stop),
    ),
  ),
);
const ticker = Subscription.make(
  "time",
  Stream.callback<Msg>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() =>
        window.setInterval(
          () => Queue.offerUnsafe(queue, Msg.Tick({ now: Date.now() })),
          250,
        ),
      ),
      (id) => Effect.sync(() => window.clearInterval(id)),
    ),
  ),
);

const shapes: Record<string, string> = {
  p: '<path d="M14 37Q21 32 21 24A8 8 0 1 1 29 24Q29 32 36 37Z M19 25H31"/>',
  r: '<path d="M14 37L17 19 12 16V7H18V12H22V7H28V12H32V7H38V16L33 19 36 37Z M17 19H33 M16 23H34"/>',
  n: '<path d="M12 37Q14 31 22 25L25 19 16 25Q9 28 8 21L17 10 17 4 24 8Q40 8 38 37Z M26 10Q35 15 34 28"/><circle cx="19" cy="15" r="1" fill="currentColor"/>',
  b: '<path d="M13 37Q21 31 18 27Q7 20 25 6Q43 20 32 27Q29 31 37 37Z M18 27H32 M30 11L24 20"/><circle cx="25" cy="6" r="3"/>',
  q: '<path d="M14 36L8 13 18 23 25 8 32 23 42 13 36 36Z M14 30H36"/><circle cx="8" cy="12" r="3"/><circle cx="25" cy="8" r="3"/><circle cx="42" cy="12" r="3"/>',
  k: '<path d="M25 3V15M20 8H30 M14 36L10 22Q8 12 19 15L25 18 31 15Q42 12 40 22L36 36Z M14 30H36 M25 18V30"/>',
};
const names: Record<string, string> = {
  p: "Pawn",
  q: "Queen",
  n: "Knight",
  r: "Rook",
  b: "Bishop",
  k: "King",
};
function piece(p: string) {
  const white = p === p.toUpperCase(),
    ink = white ? "#201b24" : "#fff2d3",
    color = white ? "#fffdf0" : "#172135",
    shape = shapes[p.toLowerCase()];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50" width="180" height="180">
 <defs><linearGradient id="g" x2="1" y2=".4"><stop stop-color="${color}"/><stop offset=".42" stop-color="${white ? "#fff0ce" : "#453955"}"/><stop offset=".8" stop-color="${white ? "#d6a469" : "#171628"}"/><stop offset="1" stop-color="${white ? "#f6daab" : "#594769"}"/></linearGradient></defs>
 <g fill="url(#g)" stroke="${ink}" color="${ink}" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round">
 ${shape}<path d="M13 36H37L41 43H9Z"/>
 <path stroke="#ad7229" d="M15 39.5H35"/><path fill="#f6bd54" stroke-width="1.3" d="M25 28l4 4-4 4-4-4Z"/>
 </g></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
const images = Object.fromEntries(
  [..."PpKkQqNnBbRr"].map((p) => [p, piece(p)]),
);
type H = Html.H<Msg>;
const icon = (h: H, p: string) =>
  h.img.attrs({ src: images[p], alt: "" }).class("piece");
const button = (h: H, text: string, msg: Msg, style = "", disabled = false) =>
  h.button.class(style).disabled(disabled).on("click", msg).children(text);
const action = (
  h: H,
  text: string,
  type: Exclude<Action["type"], "move">,
  style = "",
  disabled = false,
) => button(h, text, Msg.Submit({ action: { type } }), style, disabled);
const home = (h: H) => h.a.attr("href", "/").children("New game");
const duration = (minutes: number) => (minutes ? minutes + " min" : "Untimed");
const position = (i: number) => "abcdefgh"[i % 8] + (Math.floor(i / 8) + 1);
const side = (piece: string) =>
  piece === piece.toUpperCase() ? "White" : "Black";
const rules = (h: H) =>
  h.details(
    h.summary("How to play"),
    h.p(
      "Tap a piece, then a dot to move or a ring to capture. You see nearby squares and where your pieces can move. Fog hides everything else.",
    ),
    h.p(
      "Capture the king to win. There is no check or checkmate. Clocks keep running during disconnects.",
    ),
    h.p("Artwork and mist by the Fog of War Chess project."),
  );
const art = (h: H) =>
  h.div
    .class("art")
    .attr("aria-hidden", "true")
    .children(icon(h, "n"), icon(h, "K"), icon(h, "p"));

function welcome(h: H, m: Model) {
  const settings = m.settings;
  return h.section
    .class("welcome")
    .children(
      art(h),
      !m.setup
        ? [
            h.small("Private match · Two players"),
            h.h1("Fog of War Chess"),
            h.p(
              "Find their king before they find yours. Invite a friend to play on a board only half revealed.",
            ),
            button(h, "Play with a friend", Msg.Setup(), "primary wide"),
          ]
        : [
            h.h1("Set up a game"),
            h.h2("Your color"),
            h.div
              .class("row")
              .children(
                (["Random", "White", "Black"] as const).map((color) =>
                  button(
                    h,
                    color,
                    Msg.Settings({ settings: { ...settings, color } }),
                    settings.color === color ? "chosen" : "",
                  ),
                ),
              ),
            h.h2("Time per player"),
            h.div
              .class("row")
              .children(
                ([0, 5, 10] as const).map((minutes) =>
                  button(
                    h,
                    duration(minutes),
                    Msg.Settings({ settings: { ...settings, minutes } }),
                    settings.minutes === minutes ? "chosen" : "",
                  ),
                ),
              ),
            button(h, "Create game", Msg.Create(), "primary wide"),
          ],
      rules(h),
    );
}
function clock(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
function offline(h: H, m: Model, s: Snapshot, now: number) {
  if (s.opponentOfflineSince === null || s.phase === "ended") return null;
  const left = s.opponentOfflineSince + disconnectGrace - now;
  return h.aside(
    h.strong("Opponent disconnected"),
    left > 0
      ? " · " + clock(left)
      : s.phase === "playing"
        ? h.div
            .class("row")
            .children(
              action(h, "Claim victory", "claim"),
              !m.waiting && button(h, "Keep waiting", Msg.Wait()),
            )
        : s.seat === "host" && action(h, "Remove guest", "remove"),
  );
}
function lobby(h: H, m: Model, s: Snapshot, now: number) {
  const host = s.seat === "host";
  return h.section
    .class("welcome")
    .children(
      art(h),
      h.small("Private match · " + duration(s.settings.minutes)),
      h.h1(
        s.startsAt
          ? "Starting in " + Math.max(0, Math.ceil((s.startsAt - now) / 1000))
          : s.guest
            ? "Both seats taken"
            : "Invite a friend",
      ),
      h.p(
        s.color
          ? "You play " + s.color + "."
          : "Colors will be drawn when your friend joins.",
      ),
      host &&
        !s.guest && [
          h.div
            .class("row")
            .children(
              button(h, "Share", Msg.Share({ copy: false }), "primary"),
              button(h, "Copy Link", Msg.Share({ copy: true })),
            ),
          h.p(
            "Anyone with the link can take the open seat. This invitation lasts 24 hours.",
          ),
        ],
      s.guest && [
        h.p(
          s.opponentReady
            ? "Your opponent is ready."
            : "Waiting for your opponent to get ready.",
        ),
        button(
          h,
          s.ready ? "Not ready" : "Ready",
          Msg.Submit({ action: { type: "ready" } }),
          "primary wide",
          s.startsAt !== null || s.opponentOfflineSince !== null,
        ),
      ],
      offline(h, m, s, now),
      host
        ? action(h, "Cancel game", "cancel", "quiet")
        : action(h, "Leave game", "leave", "quiet"),
      rules(h),
    );
}

function board(h: H, m: Model, s: Snapshot) {
  const current = m.state.frames?.[m.frame];
  const cells = current
    ? m.previous
    : (m.state.replay?.[m.step] ?? s.board ?? []);
  const passed = m.state.frames?.slice(0, m.frame) ?? [];
  const prior = passed.at(-1);
  const direction = s.color === "White" ? 1 : -1;
  const destinations = s.moves?.filter((move) => move.from === m.selected);
  const live =
    !current &&
    !m.state.pending &&
    s.phase === "playing" &&
    s.turn === s.color &&
    m.state.status === "connected";
  return h.div.class("board").children(
    h.canvas.class("mist").attrs({
      width: "320",
      height: "320",
      "aria-hidden": "true",
      hidden: s.phase !== "playing" && !current ? "" : undefined,
    }),
    Array.from({ length: 64 }, (_, pos) => {
      const i = s.color === "White" ? pos ^ 56 : pos ^ 7;
      const flash = current?.i === i;
      const p = flash
        ? current.p
        : passed.some((f) => f.i === i) && current
          ? ""
          : cells[i];
      const sq = position(i);
      const dx = prior ? direction * ((prior.i % 8) - (i % 8)) : 0;
      const dy = prior ? direction * ((i >> 3) - (prior.i >> 3)) : 0;
      // Never interpolate between disconnected fragments of movement vision.
      const adjacent =
        prior?.p === p && Math.max(Math.abs(dx), Math.abs(dy)) === 1;
      const victim =
        flash && cells[i] && cells[i] !== "?" && side(cells[i]) === s.color;
      const arrival =
        flash && adjacent
          ? dx + "," + dy
          : victim && p.toLowerCase() === "n" && !prior
            ? "drop"
            : undefined;
      const target = destinations?.find((move) => move.to === i);
      const label =
        p === "?"
          ? "fog"
          : !p
            ? "empty"
            : side(p) + " " + names[p.toLowerCase()].toLowerCase();
      const choose = Msg.Choose({
        selected:
          m.selected !== i && p && p !== "?" && side(p) === s.color ? i : -1,
      });
      const msg = !target
        ? choose
        : target.promotion
          ? Msg.Promote({ to: i })
          : Msg.Submit({ action: { type: "move", from: m.selected, to: i } });
      return h.button
        .attrs({
          "aria-label":
            sq +
            " " +
            label +
            (target ? (target.capture ? " capture" : " destination") : ""),
          "data-square": sq,
          "data-arrival": arrival,
        })
        .class(
          "cell",
          !!(((i % 8) + Math.floor(i / 8)) % 2) && "light",
          p === "?" && "fog",
          m.selected === i && "selected",
          target && (target.capture ? "capture" : "target"),
          flash && "flash",
        )
        .disabled(!live)
        .on("click", msg)
        .children(
          pos % 8 === 0 && h.i(sq[1]),
          pos >= 56 && h.em(sq[0]),
          victim &&
            arrival &&
            h.img
              .attrs({ src: images[cells[i]], alt: "" })
              .class("piece victim"),
          p && p !== "?" && icon(h, p),
        );
    }),
  );
}

function play(h: H, m: Model, s: Snapshot, now: number) {
  const ended = s.phase === "ended",
    mine = s.color === "White" ? "White" : "Black",
    other = mine === "White" ? "Black" : "White";
  const last = (m.state.replay?.length ?? 1) - 1,
    step = m.step < 0 ? last : m.step;
  function player(color: "White" | "Black") {
    const active = s.turn === color && !ended;
    const lost = (s.lost ?? []).filter((p) => side(p) === color);
    return h.div.class("player", active && "active").children(
      icon(h, color === "White" ? "K" : "k"),
      h.strong(color === mine ? "You" : "Opponent"),
      h.span
        .class("losses")
        .attr("aria-label", "Lost pieces")
        .children(
          lost.map((p) =>
            h.img.attrs({
              src: images[p],
              alt: color + " " + names[p.toLowerCase()],
            }),
          ),
        ),
      s.clocks && h.time(clock(s.clocks[color] - (active ? now - s.now : 0))),
    );
  }
  return h.section.class("match").children(
    h.header(
      h.small(
        ended ? (m.step < 0 ? "Game over" : "Full replay") : "Fog of War Chess",
      ),
      h.span(duration(s.settings.minutes)),
    ),
    h.h1
      .attr("role", "status")
      .children(
        ended ? s.result : s.turn === s.color ? "Your turn" : "Opponent’s turn",
      ),
    offline(h, m, s, now),
    !ended && player(other),
    board(h, m, s),
    !ended && player(mine),
    ended
      ? [
          m.state.rematch
            ? h.a
                .class("primary wide")
                .attr("href", m.state.rematch)
                .children("Open rematch")
            : action(
                h,
                s.requested
                  ? "Rematch requested"
                  : s.opponentRequested
                    ? "Accept rematch"
                    : "Request rematch",
                "rematch",
                "primary wide",
                s.requested,
              ),
          m.step >= 0 &&
            h.div(
              h.nav
                .class("row")
                .children(
                  button(
                    h,
                    "Previous",
                    Msg.Replay({ step: step - 1 }),
                    "",
                    step === 0,
                  ),
                  h.span("Move " + step + " / " + last),
                  button(
                    h,
                    "Next",
                    Msg.Replay({ step: step + 1 }),
                    "",
                    step === last,
                  ),
                ),
              h.p("Private replay available for seven days."),
            ),
          h.details(
            h.summary("More options"),
            h.div
              .class("row")
              .children(
                button(h, "Replay", Msg.Replay({ step: 0 })),
                h.a.attr("href", "/").children("New invitation"),
              ),
          ),
        ]
      : [
          s.offer && s.offer !== mine
            ? h.div(
                h.p("Opponent offers a draw"),
                h.div
                  .class("row")
                  .children(
                    action(h, "Accept draw", "accept", "primary"),
                    action(h, "Decline", "decline"),
                    button(h, "Resign", Msg.Resign()),
                  ),
              )
            : h.div
                .class("row")
                .children(
                  action(
                    h,
                    s.offer ? "Draw offered" : "Offer draw",
                    "offer",
                    "",
                    !s.canOffer,
                  ),
                  button(h, "Resign", Msg.Resign()),
                ),
          h.div.class("tools").children(
            h.button
              .class("sound")
              .attr("aria-pressed", m.sound ? "true" : "false")
              .on("click", Msg.Sound())
              .children(m.sound ? "Sound on" : "Sound off"),
            rules(h),
          ),
          h.dialog
            .modal(m.resigning || m.promotion >= 0)
            .on("cancel", Msg.Cancel())
            .children(
              m.resigning
                ? [
                    h.h2("Resign this game?"),
                    h.p("Your opponent will win."),
                    action(h, "Confirm resignation", "resign", "primary wide"),
                  ]
                : [
                    h.h2("Promote your pawn"),
                    h.div.class("choices").children(
                      (["q", "r", "b", "n"] as const).map((choice) =>
                        button(
                          h,
                          names[choice],
                          Msg.Submit({
                            action: {
                              type: "move",
                              from: m.selected,
                              to: m.promotion,
                              choice,
                            },
                          }),
                        ),
                      ),
                    ),
                  ],
              button(h, "Cancel", Msg.Cancel(), "quiet"),
            ),
        ],
  );
}

function screen(h: H, m: Model) {
  const { status, snapshot: s, settings, receivedAt } = m.state;
  const message = (title: string) =>
    h.section.class("welcome").children(art(h), h.h1(title), home(h));
  if (status === "home") return welcome(h, m);
  if (status === "inactive")
    return h.section
      .class("welcome")
      .children(
        h.h1("Game active in another tab"),
        button(h, "Take control", Msg.TakeControl(), "primary"),
      );
  if (status === "full") return message("This game is full");
  if (status === "error") return message("Couldn’t open game");
  if (status === "expired" || s?.phase === "expired")
    return message("This link has expired");
  if (status === "cancelled" || s?.phase === "cancelled")
    return message("Game cancelled");
  if (status === "preview" && settings)
    return h.section
      .class("welcome")
      .children(
        art(h),
        h.small("Private invitation"),
        h.h1("Fog of War Chess"),
        h.p(
          "Host color · " +
            settings.color +
            "  /  " +
            duration(settings.minutes),
        ),
        button(h, "Join game", Msg.Join(), "primary wide"),
        rules(h),
      );
  if (!s) return h.p("Opening the board…");
  const now = s.now + Math.max(0, m.now - (receivedAt ?? m.now));
  return s.phase === "playing" || s.phase === "ended"
    ? play(h, m, s, now)
    : lobby(h, m, s, now);
}
const reset = { selected: -1, promotion: -1, resigning: false };
const App = Html.component({ name: "Chess", message: Msg, model: Model }).make({
  init: () => ({
    state: { status: "loading" },
    settings: { color: "Random", minutes: 0 },
    now: 0,
    setup: false,
    sound: false,
    ...reset,
    notice: "",
    waiting: false,
    step: -1,
    frame: -1,
    previous: [],
  }),
  update: {
    Received: ($, { state, now }) => {
      const before = $.model.state.snapshot,
        after = state.snapshot;
      const changed =
        before?.revision !== after?.revision ||
        before?.phase !== after?.phase ||
        state.status !== "connected";
      // A connection or draw update may arrive during a visible capture.
      const continuing = !changed && $.model.state.frames?.[$.model.frame];
      return $.evolve({
        state: continuing ? { ...state, frames: $.model.state.frames! } : state,
        previous: changed ? (before?.board ?? []) : $.model.previous,
        now,
        notice: state.rejected
          ? "Action unavailable. Try again."
          : (state.error ?? ""),
        frame: continuing ? $.model.frame : state.frames?.length ? 0 : -1,
        waiting: after?.opponentOfflineSince != null && $.model.waiting,
        ...(changed ? reset : {}),
      });
    },
    Tick: ($, { now }) => $.evolve({ now }),
    Frame: ($, { frame }) => $.evolve({ frame }),
    Sound: ($) => $.evolve({ sound: !$.model.sound }),
    Setup: ($) => $.evolve({ setup: true }),
    Settings: ($, { settings }) => $.evolve({ settings }),
    Create: ($) => $.run(create.make({ settings: $.model.settings })),
    Join: ($) => $.run(join.make()),
    TakeControl: ($) => $.run(control.make()),
    Share: ($, { copy }) => $.run(share.make({ copy })),
    Notice: ($, { text }) => $.evolve({ notice: text }),
    Choose: ($, { selected }) => $.evolve({ selected }),
    Promote: ($, { to }) => $.evolve({ promotion: to }),
    Resign: ($) => $.evolve({ resigning: true }),
    Cancel: ($) => $.evolve(reset),
    Submit: ($, { action }) => $.evolve(reset).run(submit.make({ action })),
    Wait: ($) => $.evolve({ waiting: true }),
    Replay: ($, { step }) => $.evolve({ step }),
  },
  subscriptions: ({ model }) => [
    session,
    !!model.state.snapshot &&
      (model.state.snapshot.startsAt !== null ||
        !!model.state.snapshot.clocks ||
        model.state.snapshot.opponentOfflineSince !== null) &&
      ticker,
  ],
  view: (h, m) =>
    h.div(
      h.div
        .attr(
          "inert",
          m.state.pending || m.state.status === "reconnecting" ? "" : undefined,
        )
        .children(screen(h, m)),
      m.notice && h.aside.attr("role", "status").children(m.notice),
      m.state.status === "reconnecting" &&
        h.div.class("overlay").attr("role", "status").children("Reconnecting…"),
    ),
});
Layer.launch(BrowserHost.mount(App, {}, document.getElementById("app")!)).pipe(
  Effect.runFork,
);
