import {
  WebGLRenderer,
  Scene,
  OrthographicCamera,
  Mesh,
  PlaneGeometry,
  MeshBasicMaterial,
  CanvasTexture,
  SRGBColorSpace,
  BoxGeometry,
} from "three";
import { art, type Renderer } from "./art";
export async function mount(host: HTMLElement): Promise<Renderer> {
  const gpu = new WebGLRenderer({ alpha: true, antialias: true });
  gpu.setSize(800, 800, false);
  host.append(gpu.domElement);
  const scene = new Scene(),
    camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 60);
  camera.position.set(0, 16, 8);
  camera.lookAt(0, 0, 0);
  const base = new Mesh(
    new BoxGeometry(8, 0.24, 8),
    new MeshBasicMaterial({ color: 0x815b3b }),
  );
  base.position.y = -0.13;
  scene.add(base);
  const textures = Object.fromEntries(
    Object.entries(art).map(([k, v]) => {
      const t = new CanvasTexture(v);
      t.colorSpace = SRGBColorSpace;
      return [k, t];
    }),
  );
  const plane = new PlaneGeometry(),
    pool: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
  return {
    draw(items) {
      items.forEach(({ key, x, y, w, h, a, lift }, i) => {
        let mesh = pool[i];
        if (!mesh) {
          mesh = pool[i] = new Mesh(
            plane,
            new MeshBasicMaterial({ transparent: true, depthWrite: false }),
          );
          mesh.renderOrder = i;
          scene.add(mesh);
        }
        mesh.visible = true;
        mesh.material.map = textures[key];
        mesh.material.opacity = a;
        const upright = key.length === 1;
        mesh.rotation.x = upright ? -Math.atan2(2, 1) : -Math.PI / 2;
        mesh.position.set(
          x - 4,
          upright ? 0.42 + lift : 0,
          y - 4 + (upright ? 0.16 : 0),
        );
        mesh.scale.set(w, h, 1);
      });
      for (let i = items.length; i < pool.length; i++) pool[i].visible = false;
      gpu.render(scene, camera);
    },
    dispose() {
      pool.forEach((m) => m.material.dispose());
      plane.dispose();
      base.geometry.dispose();
      base.material.dispose();
      Object.values(textures).forEach((t) => t.dispose());
      gpu.dispose();
      gpu.forceContextLoss();
      gpu.domElement.remove();
    },
  };
}
