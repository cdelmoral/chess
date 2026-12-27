// Decorative layer. The opaque wooden cells mask the canvas, so mist needs
// neither a position nor a second copy of the player's visibility rules.
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let fallback = false;
export const simpleMotion = () =>
  fallback || reduced.matches || document.hidden;

export function observeBoard(root: HTMLElement) {
  let canvas: HTMLCanvasElement | null = null;
  let request = 0;
  function mist() {
    cancelAnimationFrame(request);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx || !Element.prototype.animate) {
      fallback = true;
      return;
    }
    ctx.clearRect(0, 0, 320, 320);
    if (simpleMotion()) return;
    let previous = 0,
      missed = 0,
      painted = 0;
    function draw(now: number) {
      if (!ctx || ctx.isContextLost?.()) {
        fallback = true;
        return;
      }
      if (previous && now - previous > 35) missed++;
      else missed = Math.max(0, missed - 1);
      previous = now;
      if (missed >= 6) {
        fallback = true;
        ctx.clearRect(0, 0, 320, 320);
        return;
      }
      // Mist moves slowly enough to redraw independently at 15 Hz.
      if (now - painted >= 65) {
        painted = now;
        ctx.clearRect(0, 0, 320, 320);
        ctx.save();
        ctx.scale(1, 0.5);
        for (let i = 0; i < 16; i++) {
          const x = 160 + Math.sin(now / 14000 + i * 7) * 180;
          const y = ((i * 179) % 640) + 22 * Math.cos(i + now / 9000);
          const haze = ctx.createRadialGradient(x, y, 0, x, y, 110);
          haze.addColorStop(0, "#c2edf642");
          haze.addColorStop(1, "#c2edf600");
          ctx.fillStyle = haze;
          ctx.fillRect(x - 110, y - 110, 220, 220);
        }
        ctx.restore();
      }
      request = requestAnimationFrame(draw);
    }
    request = requestAnimationFrame(draw);
  }

  function refresh() {
    const next = root.querySelector<HTMLCanvasElement>(".mist:not([hidden])");
    if (canvas !== next) {
      canvas = next;
      mist();
    }
  }
  const observer = new MutationObserver((changes) => {
    refresh();
    for (const change of changes) {
      const cell = change.target;
      if (
        !(cell instanceof HTMLButtonElement) ||
        !cell.classList.contains("cell")
      )
        continue;
      if (
        change.attributeName === "class" &&
        change.oldValue?.split(" ").includes("fog") &&
        !cell.classList.contains("fog") &&
        !simpleMotion()
      ) {
        // Composite the whole square, including its piece and shadow.
        cell.animate?.([{ opacity: 0 }, { opacity: 1 }], 210);
      }
      if (change.attributeName !== "data-arrival") continue;
      for (const animation of cell.getAnimations?.({ subtree: true }) ?? [])
        animation.cancel();
      if (!cell.dataset.arrival || simpleMotion()) continue;
      const drop = cell.dataset.arrival === "drop";
      const [x, y] = drop
        ? [0, -0.55]
        : cell.dataset.arrival.split(",").map(Number);
      const piece = cell.querySelector(".piece:last-child");
      const duration = drop ? 210 : 125;
      piece?.animate?.(
        [
          {
            transform: `translate(${x * cell.offsetWidth}px, ${y * cell.offsetHeight}px)`,
          },
          { transform: "none" },
        ],
        { duration, easing: "ease-out" },
      );
      cell
        .querySelector(".victim")
        ?.animate?.([{ opacity: 1, offset: 0.6 }, { opacity: 0 }], {
          duration,
          fill: "both",
        });
    }
  });
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributeFilter: ["class", "data-arrival", "hidden"],
    attributeOldValue: true,
  });
  refresh();
  document.addEventListener("visibilitychange", mist);
  reduced.addEventListener("change", mist);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(request);
    document.removeEventListener("visibilitychange", mist);
    reduced.removeEventListener("change", mist);
  };
}
