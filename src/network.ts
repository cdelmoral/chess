import { closeCode } from "./protocol";
import { Schema } from "effect";
import {
  Preview,
  Update,
  Command,
  type Action,
  type ClientState,
  type Settings,
} from "./protocol";

const game = new URLSearchParams(location.search).get("game");
const endpoint = "/api/" + encodeURIComponent(game ?? "");
const pendingKey = "pending:" + game;
const tab = crypto.randomUUID();
const decodeUpdate = Schema.decodeUnknownSync(Schema.fromJsonString(Update), {
  onExcessProperty: "error",
});
const decodePreview = Schema.decodeUnknownSync(Preview);
let socket: WebSocket | undefined;
let state: ClientState = { status: "loading" };
let publish: (value: ClientState) => void;
let retry: number | undefined;
let delay = 500;
let generation = 0;
function show(next: ClientState) {
  state = next;
  publish(next);
}
function pending() {
  const value = sessionStorage.getItem(pendingKey);
  if (value)
    try {
      return Schema.decodeUnknownSync(Schema.fromJsonString(Command))(value);
    } catch {
      sessionStorage.removeItem(pendingKey);
    }
}
export function send(action: Action) {
  if (
    socket?.readyState !== WebSocket.OPEN ||
    state.status !== "connected" ||
    !state.snapshot ||
    pending()
  )
    return;
  const command = {
    id: crypto.randomUUID(),
    revision: state.snapshot.revision,
    action,
  };
  const data = JSON.stringify(command);
  sessionStorage.setItem(pendingKey, data);
  socket.send(data);
  const { frames, ...rest } = state;
  show({ ...rest, pending: true });
}
function reset() {
  generation++;
  window.clearTimeout(retry);
  socket?.close();
  socket = undefined;
  return generation;
}
function reconnect(resume: boolean) {
  const { frames, ...last } = state;
  show({ ...last, status: "reconnecting" });
  retry = window.setTimeout(() => openGame(false, resume), delay);
  delay = Math.min(5000, delay * 2);
}
// Serialize the first cookie-setting responses across tabs of a new browser.
function browserRequest(path: string, options: RequestInit) {
  const request = () => fetch(path, options);
  return navigator.locks
    ? navigator.locks.request("fog-seat", request)
    : request();
}
async function openGame(join = false, resume = false) {
  const attempt = reset();
  if (!resume) show({ status: "loading" });
  try {
    const response = await browserRequest(endpoint + (join ? "/join" : ""), {
      method: "POST",
    });
    if (response.status === 404) return show({ status: "expired" });
    const preview = decodePreview(await response.json());
    if (attempt !== generation) return;
    if (preview.status === "preview") return show(preview);
    if (preview.status !== "seated") return show({ status: preview.status });
    const url = new URL(endpoint + "/socket", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("tab", tab);
    if (resume) url.searchParams.set("resume", "1");
    const ws = (socket = new WebSocket(url));
    let first = true;
    ws.onmessage = (e) => {
      if (ws !== socket) return;
      const update = decodeUpdate(e.data);
      const command = pending();
      if (command) {
        if (update.ack === command.id || update.rejected)
          sessionStorage.removeItem(pendingKey);
        else if (first) ws.send(JSON.stringify(command));
      }
      first = false;
      delay = 500;
      show({
        status: "connected",
        ...update,
        receivedAt: Date.now(),
        pending: !!pending(),
      });
    };
    ws.onclose = (e) => {
      if (ws !== socket) return;
      if (e.code === closeCode.inactive) return show({ status: "inactive" });
      if (e.code === closeCode.ended || e.code === closeCode.left) {
        sessionStorage.removeItem(pendingKey);
        if (e.reason === "cancelled") return show({ status: "cancelled" });
        if (e.code === closeCode.left) return location.replace("/");
        return show({ status: "expired" });
      }
      reconnect(true);
    };
  } catch {
    if (attempt !== generation) return;
    if (join)
      show({ status: "error", error: "Could not join. Reload to try again." });
    else reconnect(resume);
  }
}
export function joinGame() {
  void openGame(true);
}
export function takeControl() {
  void openGame();
}
export async function createGame(settings: Settings) {
  show({ status: "loading" });
  try {
    const response = await browserRequest("/api/create", {
      method: "POST",
      body: JSON.stringify(settings),
    });
    if (!response.ok) throw Error();
    location.assign("/?game=" + encodeURIComponent(await response.text()));
  } catch {
    show({ status: "error", error: "Could not create a game. Try again." });
  }
}
export function start(listener: typeof publish) {
  publish = listener;
  if (game) void openGame();
  else show({ status: "home" });
  const restore = (e: PageTransitionEvent) => {
    if (e.persisted && game && state.status !== "inactive")
      void openGame(false, true);
  };
  window.addEventListener("pagehide", reset);
  window.addEventListener("pageshow", restore);
  return () => {
    reset();
    window.removeEventListener("pagehide", reset);
    window.removeEventListener("pageshow", restore);
  };
}
