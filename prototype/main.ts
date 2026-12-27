// Throwaway phone comparison. ?variant=A/B/C changes only the renderer.
import { Command, Subscription, UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { Effect, Layer, Schema as S, Stream, Queue } from "effect";
import { prepare, type Renderer } from "./art";
import { frame, clamp, x, y, type Drag } from "./motion";
import { scenes } from "./scenes";
const names = ["A · SVG + Canvas", "B · PixiJS", "C · Three.js"];
const loaders = [
  () => import("./svg"),
  () => import("./pixi"),
  () => import("./three"),
];
const url = new URL(location.href);
const initial = Math.max(
  0,
  ["A", "B", "C"].indexOf(url.searchParams.get("variant") ?? ""),
);
const Model = S.Struct({ variant: S.Int, scene: S.Int, reduce: S.Boolean });
const Msg = UiSchema.TaggedEnum({
  Switch: { by: S.Int },
  Scene: { index: S.Int },
  Play: {},
  Snapshot: {},
  Reduce: {},
  Ready: {},
});
const assets = prepare();
let renderer: Renderer | undefined,
  variant = -1,
  scene = 0,
  reduce = matchMedia("(prefers-reduced-motion: reduce)").matches,
  drag: Drag | undefined;
let start = 0,
  t = 0,
  raf = 0,
  last = 0,
  load = 0,
  input = 0,
  latency = 0;
const samples: number[] = [];
const board = () => document.getElementById("board")!;
const status = (s: string) =>
  (document.getElementById("status")!.textContent = s);
const metrics = () => document.querySelector("output")!;
function paint(now: number) {
  if (!renderer) return;
  if (start) t = clamp((now - start) / 1300);
  renderer.draw(frame(scene, t, reduce ? 0 : now, drag));
  if (input) {
    latency = Math.round(performance.now() - input);
    input = 0;
  }
  if (last && now > last) {
    samples.push(now - last);
    if (samples.length > 180) samples.shift();
  }
  last = now;
  if (t === 1 && start) {
    start = 0;
    status(
      [
        "Knight on f5 · A pawn is now visible on g6.",
        "Pawn captured · d4 returns to fog.",
        "The rook has left your view.",
        "King captured · White wins. Full board revealed.",
        "Knight captured the pawn · d4 returns to fog.",
      ][scene],
    );
  }
  const sorted = samples.slice().sort((a, b) => a - b);
  metrics().textContent = `Load ${load} ms · p95 ${Math.round(sorted[Math.floor(sorted.length * 0.95)]) || "–"} ms · Drag ${latency || "–"} ms`;
  board().dataset.phase = drag
    ? "drag"
    : start
      ? "playing"
      : t
        ? "final"
        : "idle";
  if (!reduce) raf = requestAnimationFrame(paint);
}
function redraw() {
  cancelAnimationFrame(raf);
  last = 0;
  raf = requestAnimationFrame(paint);
}
function reset(final = false) {
  if (drag && board().hasPointerCapture(drag.id))
    board().releasePointerCapture(drag.id);
  drag = undefined;
  start = 0;
  t = final ? 1 : 0;
  status(
    final
      ? "Fresh snapshot · " +
          (scene === 3 ? "White wins. Board revealed." : "Animation skipped.")
      : scenes[scene].hint,
  );
  redraw();
}
function play(dropped = false) {
  reset(reduce);
  if (reduce) {
    status(
      [
        "Knight on f5.",
        "Pawn captured.",
        "Rook crossing skipped.",
        "King captured · White wins.",
        "Pawn captured by a knight.",
      ][scene],
    );
    return;
  }
  start = performance.now() - (dropped ? 570 : 0);
  status("Playing · Interrupt with Fresh snapshot.");
}
function bind(el: HTMLElement) {
  function point(e: PointerEvent) {
    const r = el.getBoundingClientRect();
    return {
      id: e.pointerId,
      x: (8 * (e.clientX - r.left)) / r.width,
      y:
        4 +
        ((8 * (e.clientY - r.top)) / r.height - 4) /
          (variant === 2 ? Math.sqrt(0.8) : 1),
    };
  }
  function hit(d: Drag, i: number) {
    return Math.abs(d.x - x(i)) < 0.5 && Math.abs(d.y - y(i)) < 0.5;
  }
  el.onpointerdown = (e) => {
    const s = scenes[scene],
      d = point(e);
    if (!renderer || drag || t || start || !s.own || !hit(d, s.from)) return;
    el.setPointerCapture(e.pointerId);
    drag = d;
    input = e.timeStamp;
    if (reduce) redraw();
  };
  el.onpointermove = (e) => {
    if (drag?.id === e.pointerId) {
      drag = point(e);
      input ||= e.timeStamp;
      if (reduce) redraw();
    }
  };
  el.onpointerup = (e) => {
    if (drag?.id === e.pointerId) {
      if (hit(point(e), scenes[scene].to)) play(true);
      else reset();
    }
  };
  el.onpointercancel = el.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) reset();
  };
}
let serial = Promise.resolve();
async function mount(v: number) {
  cancelAnimationFrame(raf);
  renderer?.dispose();
  renderer = undefined;
  variant = v;
  drag = undefined;
  start = t = latency = input = 0;
  samples.length = 0;
  url.searchParams.set("variant", "ABC"[v]);
  history.replaceState(null, "", url);
  status("Loading " + names[v] + "…");
  metrics().textContent = "";
  const begin = performance.now();
  try {
    const [module] = await Promise.all([loaders[v](), assets]);
    renderer = await module.mount(board());
    bind(board());
    renderer.draw(frame(scene, 0, 0));
    load = Math.round(performance.now() - begin);
    reset();
  } catch (error) {
    console.error(error);
    status("Renderer unavailable. Try another engine or enable WebGL.");
  }
}
const run = Command.make(
  "Board",
  { args: { model: Model, action: S.String } },
  ({ model, action }) =>
    Effect.sync(() => {
      scene = model.scene;
      reduce = model.reduce;
      if (action === "mount") serial = serial.then(() => mount(model.variant));
      else if (action === "play") play();
      else
        reset(action === "snapshot" || (action === "reduce" && !!(start || t)));
      return Msg.Ready();
    }),
);
const keys = Subscription.make(
  "keys",
  Stream.callback<typeof Msg.Type>((q) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const onkey = (e: KeyboardEvent) => {
          if (
            e.target instanceof HTMLElement &&
            e.target.closest("input,textarea,[contenteditable]")
          )
            return;
          if (e.key === "ArrowLeft" || e.key === "ArrowRight")
            Queue.offerUnsafe(
              q,
              Msg.Switch({ by: e.key === "ArrowLeft" ? -1 : 1 }),
            );
          if (e.key === "Escape" && drag) reset();
        };
        window.addEventListener("keydown", onkey);
        requestAnimationFrame(() => {
          serial = serial.then(() => mount(initial));
        });
        return () => window.removeEventListener("keydown", onkey);
      }),
      (stop) => Effect.sync(stop),
    ),
  ),
);
const App = Html.component({ name: "Motion", model: Model, message: Msg }).make(
  {
    init: () => ({
      variant: initial,
      scene: 0,
      reduce: matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    subscriptions: () => [keys],
    update: {
      Ready: ($) => $.evolve({}),
      Switch: ($, { by }) => {
        const model = { ...$.model, variant: ($.model.variant + by + 3) % 3 };
        return $.evolve(model).run(run.make({ model, action: "mount" }));
      },
      Scene: ($, { index }) => {
        const model = { ...$.model, scene: index };
        return $.evolve(model).run(run.make({ model, action: "reset" }));
      },
      Reduce: ($) => {
        const model = { ...$.model, reduce: !$.model.reduce };
        return $.evolve(model).run(run.make({ model, action: "reduce" }));
      },
      Play: ($) => $.run(run.make({ model: $.model, action: "play" })),
      Snapshot: ($) => $.run(run.make({ model: $.model, action: "snapshot" })),
    },
    view: (h, m) =>
      h.div(
        h.header(
          h.div(h.small("FOG OF WAR  /  17"), h.h1("Motion study")),
          h.button
            .attr("aria-pressed", m.reduce ? "true" : "false")
            .on("click", Msg.Reduce())
            .children(m.reduce ? "Reduced motion" : "Full motion"),
        ),
        h.section(
          ...scenes.map((s, i) =>
            h.button
              .class(i === m.scene ? "active" : "")
              .on("click", Msg.Scene({ index: i }))
              .children(s.name),
          ),
        ),
        h.div
          .attr("id", "board")
          .attr("aria-label", "White personal board")
          .children(),
        h.p.attr("id", "status").attr("role", "status").children(),
        h.footer(
          h.button.class("active").on("click", Msg.Play()).children("▶ Play"),
          h.button.on("click", Msg.Snapshot()).children("Fresh snapshot"),
          h.button.on("click", Msg.Scene({ index: m.scene })).children("Reset"),
        ),
        h.output(),
        h.nav(
          h.button
            .attr("aria-label", "Previous renderer")
            .on("click", Msg.Switch({ by: -1 }))
            .children("←"),
          h.strong(names[m.variant]),
          h.button
            .attr("aria-label", "Next renderer")
            .on("click", Msg.Switch({ by: 1 }))
            .children("→"),
        ),
      ),
  },
);
Layer.launch(BrowserHost.mount(App, {}, document.getElementById("app")!)).pipe(
  Effect.runFork,
);
