const shapes: Record<string, string> = {
  p: '<path d="M16 37Q22 31 21 23A8 8 0 1 1 29 23Q28 31 34 37Z"/>',
  r: '<path d="M14 37L17 19 12 16V7H18V12H22V7H28V12H32V7H38V16L33 19 36 37Z M17 19H33"/>',
  n: '<path d="M12 37Q14 31 22 25L25 19 16 25Q9 28 8 21L17 10 17 4 24 8Q39 9 37 37Z"/><circle cx="19" cy="15" r="1" fill="currentColor"/>',
  b: '<path d="M13 37Q21 31 18 27Q7 20 25 6Q43 20 32 27Q29 31 37 37Z M18 27H32 M30 11L24 20"/><circle cx="25" cy="6" r="3"/>',
  q: '<path d="M14 36L8 13 18 23 25 8 32 23 42 13 36 36Z M14 30H36"/><circle cx="8" cy="12" r="3"/><circle cx="25" cy="8" r="3"/><circle cx="42" cy="12" r="3"/>',
  k: '<path d="M25 3V15M20 8H30 M14 36L10 22Q8 12 19 15L25 18 31 15Q42 12 40 22L36 36Z M14 30H36 M25 18V30"/>',
};
// Illustrated silhouettes from prototype/mobile-boards.
export const art: Record<string, HTMLCanvasElement> = {};
function tile(key: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 144;
  art[key] = c;
  return c.getContext("2d")!;
}
export async function prepare() {
  for (const [i, color] of [
    "#eed8b1",
    "#ae8059",
    "#293e54",
    "#203347",
  ].entries()) {
    const g = tile("t" + i);
    g.fillStyle = color;
    g.fillRect(0, 0, 144, 144);
    for (let j = 0; j < 40; j++) {
      g.fillStyle = "#ffffff08";
      g.fillRect((j * 31) % 144, (j * 47) % 144, 30, 2);
    }
    if (i > 1) {
      g.fillStyle = "#a8ced54a";
      g.beginPath();
      g.moveTo(72, 62);
      g.lineTo(75, 69);
      g.lineTo(82, 72);
      g.lineTo(75, 75);
      g.lineTo(72, 82);
      g.lineTo(69, 75);
      g.lineTo(62, 72);
      g.lineTo(69, 69);
      g.fill();
    }
  }
  for (const [k, color] of [
    ["mist", "#acd6eb47"],
    ["shadow", "#120d17ce"],
  ]) {
    const g = tile(k),
      grad = g.createRadialGradient(72, 72, 0, 72, 72, 72);
    grad.addColorStop(0, color);
    grad.addColorStop(1, color.slice(0, 7) + "00");
    g.fillStyle = grad;
    g.fillRect(0, 0, 144, 144);
  }
  const ring = tile("target");
  ring.strokeStyle = "#734623";
  ring.lineWidth = 16;
  ring.beginPath();
  ring.arc(72, 72, 62, 0, 7);
  ring.stroke();
  ring.strokeStyle = "#ffdf80";
  ring.lineWidth = 8;
  ring.stroke();
  await Promise.all(
    [..."KQRBNPkqrbnp"].map(async (p) => {
      const white = p === p.toUpperCase(),
        ink = white ? "#201b24" : "#fff2d3";
      const img = new Image();
      img.src =
        "data:image/svg+xml," +
        encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50" width="144" height="144">
 <defs><linearGradient id="g" x2="1" y2=".4"><stop stop-color="${white ? "#fffdf0" : "#172135"}"/><stop offset="1" stop-color="${white ? "#dfbd87" : "#594769"}"/></linearGradient></defs>
 <g fill="url(#g)" stroke="${ink}" color="${ink}" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round">
 ${shapes[p.toLowerCase()]}<path d="M13 36H37L41 43H9Z"/><path stroke="#ad7229" d="M15 39.5H35"/><path fill="#f6bd54" stroke-width="1.3" d="M25 28l4 4-4 4-4-4Z"/></g></svg>`);
      await img.decode();
      tile(p).drawImage(img, 0, 0);
    }),
  );
}
export type Item = {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
  lift: number;
};
export interface Renderer {
  draw(items: Item[]): void;
  dispose(): void;
}
