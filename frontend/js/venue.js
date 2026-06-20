/* Concert venue overlay: the crowd (a NO-FLY block), field medics (+inventory),
 * drone landing zones / extraction points, and the drone-flyable perimeter.
 *
 * Concert-specific layer drawn over the generic tile world. All positions are
 * authored client-side and validated to be walkable (ground) and, for anything
 * a drone must reach, flyable (in the perimeter around the crowd). */

const LOW_STOCK = 2;   // count at or below this is flagged low; 0 is "OUT"
const MAX_STOCK = 8;   // drone resupply ceiling
const RESTOCK_TO = 6;  // drones top low items up to this

// Which supply each emergency type consumes when treated.
const CONSUMES = {
  medical: "MEDKIT",
  faint: "O2",
  fall: "SPLINT",
  fire: "BURN",
};

const Venue = {
  // The crowd: a dense block of people. This is the drone NO-FLY zone.
  crowdBlock: { x0: 8, y0: 7, x1: 17, y1: 14 },

  // Stage footprint (matches the BUILDING block in world.py); also no-fly.
  stage: { x0: 9, y0: 2, x1: 15, y1: 5 },

  // Field medic posts — stationed AROUND the crowd (flyable perimeter) so
  // drones can land and resupply them. Each carries an inventory.
  doctors: [
    { id: "A", name: "MEDIC α", x: 5, y: 10,
      stock: { MEDKIT: 6, O2: 5, SPLINT: 4, BURN: 3, AED: 2 } },
    { id: "B", name: "MEDIC β", x: 20, y: 10,
      stock: { MEDKIT: 5, O2: 4, SPLINT: 3, BURN: 2, AED: 3 } },
    { id: "C", name: "MEDIC γ", x: 12, y: 6,
      stock: { MEDKIT: 4, O2: 2, SPLINT: 3, BURN: 2, AED: 1 } },
  ],

  // Drone landing zones = patient extraction points, OUTSIDE the perimeter.
  landingZones: [
    { id: "LZ1", x: 22, y: 15 },
    { id: "LZ2", x: 3, y: 15 },
    { id: "LZ3", x: 22, y: 4 },
  ],

  // Crowd people (built once at init).
  _crowd: [],

  onInventory: null, // callback fired when stock changes

  init() {
    this._buildCrowd();
    return this;
  },

  /* ---------------- No-fly / flyable ---------------- */

  _inBlock(x, y, b) { return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; },

  // Drones may NOT fly over the crowd or the stage.
  isNoFly(x, y) {
    return this._inBlock(x, y, this.crowdBlock) || this._inBlock(x, y, this.stage);
  },

  // A tile a drone may fly over (the perimeter around the crowd). Drones are
  // airborne, so ground obstacles (water/trees) don't matter — only people.
  isFlyable(x, y) {
    if (x < 0 || y < 0 || x >= World.width || y >= World.height) return false;
    return !this.isNoFly(x, y);
  },

  /* ---------------- Inventory ---------------- */

  isLow(d) { return Object.values(d.stock).some((c) => c <= LOW_STOCK); },

  // All low/out items across every medic: [{ doctor, item, count, out }].
  lowStock() {
    const out = [];
    for (const d of this.doctors) {
      for (const item of Object.keys(d.stock)) {
        const count = d.stock[item];
        if (count <= LOW_STOCK) out.push({ doctor: d, item, count, out: count <= 0 });
      }
    }
    return out.sort((a, b) => a.count - b.count); // most critical first
  },

  // Consume the supply matching an emergency type from a given medic.
  consume(doctor, type) {
    const item = CONSUMES[type] || "MEDKIT";
    let used = null;
    if (doctor.stock[item] > 0) { doctor.stock[item] -= 1; used = item; }
    if (this.onInventory) this.onInventory();
    return used;
  },

  // Drone delivery: top up every low item on a medic. Returns items restocked.
  restock(doctor) {
    const filled = [];
    for (const item of Object.keys(doctor.stock)) {
      if (doctor.stock[item] <= LOW_STOCK) {
        doctor.stock[item] = Math.min(MAX_STOCK, RESTOCK_TO);
        filled.push(item);
      }
    }
    if (this.onInventory) this.onInventory();
    return filled;
  },

  /* ---------------- Routing (ground medic) ---------------- */

  // Most efficient itinerary: nearest medic -> patient -> nearest extraction.
  planItinerary(person) {
    const walk = World.isWalkable.bind(World);
    const W = World.width, H = World.height;

    let best = null;
    for (const d of this.doctors) {
      const p = bfsPath({ x: d.x, y: d.y }, person, walk, W, H);
      if (p && (!best || p.length < best.path.length)) best = { doctor: d, path: p };
    }
    let ex = null;
    for (const lz of this.landingZones) {
      const p = bfsPath(person, { x: lz.x, y: lz.y }, walk, W, H);
      if (p && (!ex || p.length < ex.path.length)) ex = { lz, path: p };
    }
    if (!best || !ex) return null;
    return {
      doctor: best.doctor,
      toPatient: best.path,
      extraction: ex.lz,
      toExtraction: ex.path,
      tiles: (best.path.length - 1) + (ex.path.length - 1),
    };
  },

  /* ---------------- Crowd ---------------- */

  _buildCrowd() {
    const b = this.crowdBlock;
    const skin = ["#e8b890", "#c98a5c", "#f0c9a0", "#a86b3c", "#d8a070", "#8a5a34"];
    const shirt = ["#e85a8a", "#19e0ff", "#ffd000", "#9a6bff", "#5bff44", "#ff6a00",
      "#f5f5f5", "#ff4d6d", "#42d6a4", "#ffa94d"];
    this._crowd = [];
    for (let ty = b.y0; ty <= b.y1; ty++) {
      for (let tx = b.x0; tx <= b.x1; tx++) {
        if (!World.isWalkable(tx, ty)) continue; // skip the path strip etc.
        const n = 5 + Math.floor(Math.random() * 3); // 5-7 people per tile
        for (let i = 0; i < n; i++) {
          this._crowd.push({
            px: tx * TILE + 3 + Math.random() * (TILE - 6),
            py: ty * TILE + 4 + Math.random() * (TILE - 7),
            s: skin[(Math.random() * skin.length) | 0],
            c: shirt[(Math.random() * shirt.length) | 0],
            phase: Math.random() * Math.PI * 2,
          });
        }
      }
    }
    // draw back-to-front so nearer people overlap farther ones cleanly
    this._crowd.sort((a, b2) => a.py - b2.py);
  },

  drawCrowd(ctx, t) {
    for (const p of this._crowd) {
      const sway = Math.sin(t / 260 + p.phase) * 0.9;
      const x = p.px + sway, y = p.py;
      // ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(x - 2, y + 5, 5, 2);
      // body (shirt) with dark outline for legibility
      ctx.fillStyle = "#16100a";
      ctx.fillRect(x - 2, y, 5, 6);
      ctx.fillStyle = p.c;
      ctx.fillRect(x - 1, y, 3, 5);
      // head with outline
      ctx.fillStyle = "#16100a";
      ctx.fillRect(x - 2, y - 4, 5, 4);
      ctx.fillStyle = p.s;
      ctx.fillRect(x - 1, y - 3, 3, 3);
    }
  },

  /* ---------------- Map markers ---------------- */

  draw(ctx, t) {
    this._drawNoFly(ctx, t);
    this.drawCrowd(ctx, t);
    this._drawStageLabel(ctx);
    this._drawLandingZones(ctx, t);
    this._drawDoctors(ctx, t);
  },

  _drawNoFly(ctx, t) {
    const b = this.crowdBlock;
    const x = b.x0 * TILE, y = b.y0 * TILE;
    const w = (b.x1 - b.x0 + 1) * TILE, h = (b.y1 - b.y0 + 1) * TILE;
    ctx.save();
    // hatched no-fly fill under the crowd
    ctx.fillStyle = "rgba(255, 46, 63, 0.10)";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "rgba(255, 46, 63, 0.18)";
    ctx.lineWidth = 1;
    for (let i = -h; i < w; i += 10) {
      ctx.beginPath();
      ctx.moveTo(x + i, y);
      ctx.lineTo(x + i + h, y + h);
      ctx.stroke();
    }
    // no-fly border
    ctx.strokeStyle = "rgba(255, 46, 63, 0.7)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    // drone corridor boundary (dashed, just outside the crowd)
    ctx.strokeStyle = "rgba(25, 224, 255, 0.45)";
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -t / 40;
    ctx.strokeRect(x - 7, y - 7, w + 14, h + 14);
    ctx.setLineDash([]);
    // labels
    ctx.fillStyle = "rgba(8, 4, 4, 0.8)";
    ctx.fillRect(x + 6, y + 5, 150, 14);
    ctx.fillStyle = "#ff5a68";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("✈ NO-FLY · CROWD", x + 11, y + 12);
    ctx.fillStyle = "#19e0ff";
    ctx.fillText("DRONE CORRIDOR ↺", x - 2, y - 13);
    ctx.restore();
  },

  _drawStageLabel(ctx) {
    const s = this.stage;
    const cx = (s.x0 + s.x1 + 1) / 2 * TILE;
    const cy = (s.y0 + s.y1 + 1) / 2 * TILE;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(cx - 30, cy - 7, 60, 14);
    ctx.fillStyle = "#ffd000";
    ctx.font = "bold 10px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("♪ STAGE ♪", cx, cy);
    ctx.restore();
  },

  _drawLandingZones(ctx, t) {
    for (const lz of this.landingZones) {
      const cx = World.centerX(lz.x), cy = World.centerY(lz.y);
      const pulse = 0.5 + 0.5 * Math.sin(t / 300 + lz.x);
      ctx.save();
      ctx.fillStyle = "rgba(25, 224, 255, 0.12)";
      ctx.fillRect(cx - 13, cy - 13, 26, 26);
      ctx.strokeStyle = `rgba(25, 224, 255, ${0.5 + 0.4 * pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(cx - 13, cy - 13, 26, 26);
      ctx.setLineDash([]);
      ctx.fillStyle = "#19e0ff";
      ctx.font = "bold 13px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("H", cx, cy + 1);
      ctx.fillStyle = "rgba(8, 20, 28, 0.8)";
      ctx.fillRect(cx - 22, cy + 13, 44, 11);
      ctx.fillStyle = "#19e0ff";
      ctx.font = "bold 8px monospace";
      ctx.fillText("EXTRACTION", cx, cy + 19);
      ctx.restore();
    }
  },

  _drawDoctors(ctx, t) {
    for (const d of this.doctors) {
      const cx = World.centerX(d.x), cy = World.centerY(d.y);
      const low = this.isLow(d);
      ctx.save();
      ctx.fillStyle = "#f5f5f5";
      ctx.fillRect(cx - 8, cy - 8, 16, 16);
      ctx.fillStyle = "#d23b3b";
      ctx.fillRect(cx - 2, cy - 6, 4, 12);
      ctx.fillRect(cx - 6, cy - 2, 12, 4);
      ctx.strokeStyle = "#1a1208";
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - 8, cy - 8, 16, 16);
      ctx.fillStyle = "#0b0f0a";
      ctx.fillRect(cx - 8, cy - 16, 16, 8);
      ctx.fillStyle = "#39ff14";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(d.id, cx, cy - 12);
      if (low) {
        const blink = Math.sin(t / 200) > 0;
        ctx.fillStyle = blink ? "#ff2e3f" : "#ffb000";
        ctx.font = "bold 11px monospace";
        ctx.fillText("⚠", cx + 12, cy - 10);
      }
      ctx.restore();
    }
  },

  /* ---------------- Itinerary overlay (ground medic) ---------------- */

  drawItinerary(ctx, plan, t, dim) {
    if (!plan) return;
    const a = dim ? 0.4 : 1;
    this._leg(ctx, plan.toPatient, t, `rgba(255, 176, 0, ${0.85 * a})`);
    this._leg(ctx, plan.toExtraction, t, `rgba(25, 224, 255, ${0.85 * a})`);
  },

  _leg(ctx, path, t, color) {
    if (!path || path.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -t / 25;
    ctx.beginPath();
    ctx.moveTo(World.centerX(path[0].x), World.centerY(path[0].y));
    for (let i = 1; i < path.length; i++) {
      ctx.lineTo(World.centerX(path[i].x), World.centerY(path[i].y));
    }
    ctx.stroke();
    ctx.restore();
  },
};

window.Venue = Venue;
window.VENUE_LOW_STOCK = LOW_STOCK;
