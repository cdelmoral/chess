import { art, type Renderer } from "./art";
export async function mount(host: HTMLElement): Promise<Renderer> {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 800 800");
  const mist = document.createElement("canvas");
  mist.width = mist.height = 800;
  const ctx = mist.getContext("2d")!;
  host.append(svg, mist);
  const urls = Object.fromEntries(
    Object.entries(art).map(([k, v]) => [k, v.toDataURL()]),
  );
  const nodes: SVGImageElement[] = [];
  // Scrub Web Animations on the same clock as the Canvas mist and drag.
  const fades: Animation[] = [];
  return {
    draw(items) {
      ctx.clearRect(0, 0, 800, 800);
      let n = 0;
      for (const { key, x, y, w, h, a, lift } of items) {
        if (key === "mist") {
          ctx.globalAlpha = a;
          ctx.drawImage(
            art.mist,
            (x - w / 2) * 100,
            (y - h / 2) * 100,
            w * 100,
            h * 100,
          );
          continue;
        }
        let el = nodes[n];
        if (!el) {
          el = nodes[n] = document.createElementNS(ns, "image");
          el.setAttribute("preserveAspectRatio", "none");
          svg.append(el);
          const anim = (fades[n] = el.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { duration: 1000, fill: "both" },
          ));
          anim.pause();
        }
        if (el.dataset.key !== key) {
          el.dataset.key = key;
          el.setAttribute("href", urls[key]);
        }
        const attrs = {
          x: (x - w / 2) * 100,
          y: (y - h / 2 - lift) * 100,
          width: w * 100,
          height: h * 100,
        };
        for (const [k, v] of Object.entries(attrs))
          if (el.getAttribute(k) !== String(v)) el.setAttribute(k, String(v));
        if (fades[n].currentTime !== a * 1000) fades[n].currentTime = a * 1000;
        n++;
      }
      while (nodes.length > n) {
        fades.pop()!.cancel();
        nodes.pop()!.remove();
      }
    },
    dispose() {
      fades.forEach((f) => f.cancel());
      host.replaceChildren();
    },
  };
}
