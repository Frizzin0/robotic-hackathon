/* Venue telemetry: crowd-density / crush-risk monitor and flight conditions.
 *
 * Crowd density is binned from the rendered crowd into a sector grid and given
 * a live surge factor (the front pit swells during the show) — crowd crush is
 * the deadliest concert hazard, so this is the headline safety readout.
 *
 * Flight conditions model wind/gusts/temperature and gate drone operations
 * (high gusts ground patrolling drones; heat raises faint risk). */

const DENS_COLS = 4, DENS_ROWS = 3;
const WATCH_PPL = 2.0, DANGER_PPL = 3.5;   // ppl/m² risk thresholds
const GUST_WATCH = 22, GUST_NOGO = 27;     // km/h flight gates

const Telemetry = {
  sectors: [],        // {x0,y0,x1,y1 (px), base, amp, density, risk}
  weather: { wind: 11, gust: 16, temp: 29, ops: "GO" },
  grounded: false,
  onHud: null,
  _hudT: 0,

  init() {
    this._binCrowd();
    return this;
  },

  _binCrowd() {
    const b = Venue.crowdBlock;
    const bx0 = b.x0 * TILE, by0 = b.y0 * TILE;
    const wpx = (b.x1 - b.x0 + 1) * TILE, hpx = (b.y1 - b.y0 + 1) * TILE;
    const sw = wpx / DENS_COLS, sh = hpx / DENS_ROWS;
    const tilesPerSector = ((b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1)) / (DENS_COLS * DENS_ROWS);
    const m2PerSector = tilesPerSector * 4; // ~2m × 2m per tile

    this.sectors = [];
    for (let r = 0; r < DENS_ROWS; r++) {
      for (let c = 0; c < DENS_COLS; c++) {
        // front rows (near stage = low y = r 0) surge hardest; center cols too
        const front = (DENS_ROWS - 1 - r) / (DENS_ROWS - 1);
        const center = 1 - Math.abs((c + 0.5) / DENS_COLS - 0.5) * 2;
        this.sectors.push({
          x0: bx0 + c * sw, y0: by0 + r * sh, x1: bx0 + (c + 1) * sw, y1: by0 + (r + 1) * sh,
          r, c, base: 0, m2: m2PerSector,
          amp: 0.35 + 0.95 * front + 0.35 * center,
          phase: r * 1.3 + c * 0.7,
          density: 0, risk: "SAFE",
        });
      }
    }
    // count people per sector
    for (const p of Venue._crowd) {
      for (const s of this.sectors) {
        if (p.px >= s.x0 && p.px < s.x1 && p.py >= s.y0 && p.py < s.y1) { s.base++; break; }
      }
    }
  },

  riskOf(v) { return v >= DANGER_PPL ? "DANGER" : v >= WATCH_PPL ? "WATCH" : "SAFE"; },

  update(dt, t) {
    // --- flight conditions: smooth deterministic drift ---
    const wind = 11 + 4 * Math.sin(t / 9000) + 3 * Math.sin(t / 3300 + 1);
    const gust = wind + 5 + 5 * Math.abs(Math.sin(t / 2100 + 0.6));
    const temp = 28 + 2.5 * Math.sin(t / 22000);
    this.weather.wind = wind;
    this.weather.gust = gust;
    this.weather.temp = temp;
    this.weather.ops = gust >= GUST_NOGO ? "NO-GO" : gust >= GUST_WATCH ? "WATCH" : "GO";
    const wasGrounded = this.grounded;
    this.grounded = this.weather.ops === "NO-GO";
    if (window.Drones) Drones.grounded = this.grounded;
    if (this.grounded && !wasGrounded && window.Game) {
      Game.logEvent(`<span class="warn">⚠ HIGH GUSTS ${gust.toFixed(0)}km/h — patrol drones holding</span>`);
    }

    // --- crowd density live surge ---
    for (const s of this.sectors) {
      const surge = 1 + s.amp * (0.5 + 0.5 * Math.sin(t / 4200 + s.phase));
      s.density = (s.base / s.m2) * surge;
      s.risk = this.riskOf(s.density);
    }

    this._hudT += dt;
    if (this._hudT >= 0.4) { this._hudT = 0; if (this.onHud) this.onHud(); }
  },

  peak() {
    let m = 0, sec = null;
    for (const s of this.sectors) if (s.density > m) { m = s.density; sec = s; }
    return { value: m, sector: sec };
  },

  // named zones for the readout
  zones() {
    const avg = (pred) => {
      const xs = this.sectors.filter(pred);
      return xs.reduce((a, s) => a + s.density, 0) / (xs.length || 1);
    };
    return {
      PIT: avg((s) => s.r === 0 && s.c >= 1 && s.c <= 2),
      LEFT: avg((s) => s.c === 0),
      RIGHT: avg((s) => s.c === DENS_COLS - 1),
      REAR: avg((s) => s.r === DENS_ROWS - 1),
    };
  },

  // subtle red heat tint over high-density sectors, drawn on the map
  drawOverlay(ctx) {
    ctx.save();
    for (const s of this.sectors) {
      if (s.density < WATCH_PPL) continue;
      const a = Math.min(0.4, (s.density - WATCH_PPL) / (DANGER_PPL - WATCH_PPL) * 0.32 + 0.06);
      ctx.fillStyle = `rgba(255, 46, 63, ${a})`;
      ctx.fillRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
      if (s.risk === "DANGER") {
        ctx.strokeStyle = "rgba(255, 46, 63, 0.7)";
        ctx.lineWidth = 1;
        ctx.strokeRect(s.x0 + 0.5, s.y0 + 0.5, s.x1 - s.x0 - 1, s.y1 - s.y0 - 1);
      }
    }
    ctx.restore();
  },
};

window.Telemetry = Telemetry;
