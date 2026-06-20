/* Procedural 16-bit pixel-art generator.
 * Everything is drawn into 16x16 offscreen canvases at load time, then blitted
 * (scaled, with smoothing off) onto the main canvas for a crisp retro look.
 * No external image downloads required. */

const SRC = 16; // native sprite resolution

function makeCanvas(size = SRC) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return c;
}

function px(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

function fill(ctx, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, SRC, SRC);
}

function dots(ctx, coords, color) {
  ctx.fillStyle = color;
  for (const [x, y] of coords) ctx.fillRect(x, y, 1, 1);
}

/* ---------------- Tiles ---------------- */

function tileGrass() {
  const c = makeCanvas(), x = c.getContext("2d");
  fill(x, "#4a7a3a");
  dots(x, [[2,3],[6,1],[10,5],[14,2],[4,9],[9,11],[13,9],[1,13],[7,14],[12,14]], "#3c6630");
  dots(x, [[3,2],[7,6],[11,4],[5,10],[10,12],[2,7],[14,11]], "#5c9248");
  px(x, 5, 5, "#e8e64a"); // tiny flower
  px(x, 12, 8, "#e85a8a");
  return c;
}

function tilePath() {
  const c = makeCanvas(), x = c.getContext("2d");
  fill(x, "#b58b54");
  dots(x, [[2,2],[6,4],[11,2],[14,6],[3,9],[8,11],[13,12],[5,14],[10,7]], "#9c7444");
  dots(x, [[4,3],[9,5],[12,9],[2,11],[7,13]], "#cda06a");
  return c;
}

function tileWater() {
  const c = makeCanvas(), x = c.getContext("2d");
  fill(x, "#2a6fb0");
  for (let yy = 1; yy < SRC; yy += 4) {
    for (let xx = 0; xx < SRC; xx += 6) {
      px(x, (xx + yy) % SRC, yy, "#3d8fd6");
      px(x, (xx + yy + 1) % SRC, yy, "#3d8fd6");
    }
  }
  dots(x, [[3,3],[10,7],[6,12]], "#9fd4ff");
  return c;
}

function tileTree() {
  const c = makeCanvas(), x = c.getContext("2d");
  // grass under
  fill(x, "#4a7a3a");
  dots(x, [[1,14],[14,13],[3,12]], "#3c6630");
  // trunk
  x.fillStyle = "#6b4a2b";
  x.fillRect(7, 11, 2, 4);
  // canopy
  x.fillStyle = "#2f6b2c";
  x.fillRect(3, 2, 10, 8);
  x.fillRect(2, 4, 12, 4);
  x.fillStyle = "#3f8a3a";
  dots(x, [[5,3],[8,4],[10,3],[6,6],[9,7],[4,6]], "#3f8a3a");
  x.fillStyle = "#235021";
  dots(x, [[4,8],[11,8],[7,9]], "#235021");
  return c;
}

function tileBuilding() {
  const c = makeCanvas(), x = c.getContext("2d");
  fill(x, "#555a66");
  // roof band
  x.fillStyle = "#7a3b3b";
  x.fillRect(0, 0, SRC, 4);
  x.fillStyle = "#8f4a4a";
  for (let xx = 0; xx < SRC; xx += 2) px(x, xx, 1, "#8f4a4a");
  // wall shading + windows
  x.fillStyle = "#3a3e47";
  dots(x, [[1,15],[8,15],[15,15]], "#3a3e47");
  x.fillStyle = "#19e0ff";
  x.fillRect(3, 7, 3, 3);
  x.fillRect(10, 7, 3, 3);
  x.fillStyle = "#11308f";
  x.fillRect(7, 11, 3, 5); // door
  return c;
}

function tileStation() {
  const c = makeCanvas(), x = c.getContext("2d");
  // grass base
  fill(x, "#4a7a3a");
  dots(x, [[1,14],[14,2],[3,3]], "#3c6630");
  // medical tent
  x.fillStyle = "#d23b3b";
  x.fillRect(2, 5, 12, 9);
  x.fillStyle = "#b02e2e";
  x.fillRect(2, 12, 12, 2);
  // white cross
  x.fillStyle = "#ffffff";
  x.fillRect(7, 7, 2, 6);
  x.fillRect(5, 9, 6, 2);
  // poles
  x.fillStyle = "#caa46a";
  x.fillRect(2, 5, 1, 9);
  x.fillRect(13, 5, 1, 9);
  // flag
  x.fillStyle = "#ffb000";
  x.fillRect(8, 1, 4, 3);
  x.fillStyle = "#caa46a";
  x.fillRect(8, 1, 1, 5);
  return c;
}

/* ---------------- Emergency icons ---------------- */

function iconBase() {
  const c = makeCanvas(), x = c.getContext("2d");
  return { c, x };
}

function iconMedical() {
  const { c, x } = iconBase();
  x.fillStyle = "#ffffff";
  x.beginPath(); x.arc(8, 8, 7, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#d23b3b";
  x.fillRect(7, 3, 2, 10);
  x.fillRect(3, 7, 10, 2);
  return c;
}

function iconFire() {
  const { c, x } = iconBase();
  x.fillStyle = "#ff6a00";
  x.fillRect(5, 6, 6, 9);
  x.fillRect(6, 3, 4, 4);
  x.fillStyle = "#ffd000";
  x.fillRect(7, 8, 3, 6);
  x.fillStyle = "#ff2e00";
  dots(x, [[6,5],[10,7],[8,2]], "#ff2e00");
  return c;
}

function iconFall() {
  const { c, x } = iconBase();
  x.fillStyle = "#ffb000";
  x.beginPath(); x.arc(8, 8, 7, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#1a1a1a";
  // a person lying down
  x.fillRect(3, 9, 8, 2);    // body
  x.beginPath(); x.arc(12, 10, 2, 0, Math.PI * 2); x.fill(); // head
  return c;
}

function iconFaint() {
  const { c, x } = iconBase();
  x.fillStyle = "#19e0ff";
  x.beginPath(); x.arc(8, 8, 7, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#0b2a4a";
  // "Z Z"
  x.fillRect(4, 5, 4, 1); x.fillRect(7, 6, 1, 1); x.fillRect(6, 7, 1, 1); x.fillRect(4, 8, 4, 1);
  x.fillRect(9, 8, 3, 1); x.fillRect(11, 9, 1, 1); x.fillRect(9, 11, 3, 1);
  return c;
}

/* ---------------- Character (medic) ---------------- */
/* 4 directions x 2 walk frames. */

const SKIN = "#e8b890";
const CAP = "#d23b3b";
const SHIRT = "#f5f5f5";
const CROSS = "#d23b3b";
const PANTS = "#2a3a8a";
const SHOE = "#1a1a1a";
const OUTLINE = "#1a1208";

function charBody(x) {
  // shared torso (white shirt + red cross), drawn centered
  x.fillStyle = SHIRT;
  x.fillRect(5, 7, 6, 5);
  x.fillStyle = CROSS;
  x.fillRect(7, 8, 2, 3);
  x.fillRect(6, 9, 4, 1);
}

function charLegs(x, frame, dir) {
  x.fillStyle = PANTS;
  if (frame === 0) {
    x.fillRect(5, 12, 2, 3);
    x.fillRect(9, 12, 2, 2);
  } else {
    x.fillRect(5, 12, 2, 2);
    x.fillRect(9, 12, 2, 3);
  }
  x.fillStyle = SHOE;
  if (frame === 0) { px(x, 5, 15, SHOE); px(x, 6, 15, SHOE); }
  else { px(x, 9, 15, SHOE); px(x, 10, 15, SHOE); }
}

function charDown(frame) {
  const c = makeCanvas(), x = c.getContext("2d");
  // head + cap
  x.fillStyle = CAP; x.fillRect(5, 2, 6, 3);
  x.fillStyle = SKIN; x.fillRect(5, 5, 6, 3);
  px(x, 6, 6, OUTLINE); px(x, 9, 6, OUTLINE); // eyes
  charBody(x);
  // arms
  x.fillStyle = SKIN; px(x, 4, 8, SKIN); px(x, 4, 9, SKIN); px(x, 11, 8, SKIN); px(x, 11, 9, SKIN);
  charLegs(x, frame, "down");
  return c;
}

function charUp(frame) {
  const c = makeCanvas(), x = c.getContext("2d");
  // back of head: all cap
  x.fillStyle = CAP; x.fillRect(5, 2, 6, 5);
  x.fillStyle = "#b02e2e"; x.fillRect(5, 6, 6, 1);
  charBody(x);
  x.fillStyle = SKIN; px(x, 4, 8, SKIN); px(x, 4, 9, SKIN); px(x, 11, 8, SKIN); px(x, 11, 9, SKIN);
  charLegs(x, frame, "up");
  return c;
}

function charSide(frame, facingLeft) {
  const c = makeCanvas(), x = c.getContext("2d");
  // head
  x.fillStyle = CAP; x.fillRect(5, 2, 6, 3);
  x.fillStyle = SKIN; x.fillRect(5, 5, 6, 3);
  // eye toward facing side
  px(x, facingLeft ? 6 : 9, 6, OUTLINE);
  charBody(x);
  // one visible arm forward
  x.fillStyle = SKIN;
  if (facingLeft) { px(x, 4, 8, SKIN); px(x, 4, 9, SKIN); }
  else { px(x, 11, 8, SKIN); px(x, 11, 9, SKIN); }
  charLegs(x, frame, "side");
  if (facingLeft) {
    // mirror horizontally
    const m = makeCanvas(), mx = m.getContext("2d");
    mx.translate(SRC, 0); mx.scale(-1, 1); mx.drawImage(c, 0, 0);
    return m;
  }
  return c;
}

/* ---------------- Build + export ---------------- */

const RG_ASSETS = {
  tiles: {
    0: tileGrass(),
    1: tilePath(),
    2: tileWater(),
    3: tileTree(),
    4: tileBuilding(),
    5: tileStation(),
  },
  icons: {
    medical: iconMedical(),
    fire: iconFire(),
    fall: iconFall(),
    faint: iconFaint(),
  },
  character: {
    down: [charDown(0), charDown(1)],
    up: [charUp(0), charUp(1)],
    left: [charSide(0, true), charSide(1, true)],
    right: [charSide(0, false), charSide(1, false)],
  },
  SRC,
};

window.RG_ASSETS = RG_ASSETS;
