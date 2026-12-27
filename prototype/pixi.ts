import { Application, Sprite, Texture } from "pixi.js";
import { art, type Renderer } from "./art";
export async function mount(host: HTMLElement): Promise<Renderer> {
  const app = new Application();
  await app.init({
    width: 800,
    height: 800,
    autoStart: false,
    preference: "webgl",
    backgroundAlpha: 0,
  });
  host.append(app.canvas);
  const tex = Object.fromEntries(
    Object.entries(art).map(([k, v]) => [k, Texture.from(v, true)]),
  );
  const pool: Sprite[] = [];
  return {
    draw(items) {
      items.forEach(({ key, x, y, w, h, a, lift }, i) => {
        const sprite = (pool[i] ??= app.stage.addChild(new Sprite()));
        sprite.visible = true;
        sprite.texture = tex[key];
        sprite.anchor.set(0.5);
        sprite.position.set(x * 100, (y - lift) * 100);
        sprite.width = w * 100;
        sprite.height = h * 100;
        sprite.alpha = a;
      });
      for (let i = items.length; i < pool.length; i++) pool[i].visible = false;
      app.render();
    },
    dispose() {
      app.destroy(true, { children: true });
      Object.values(tex).forEach((t) => t.destroy(true));
    },
  };
}
