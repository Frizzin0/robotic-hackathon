/* Drone fleet: CV monitoring drones.
 *
 * Default behaviour is to PATROL a closed loop around the crowd (never over
 * people), scanning with onboard cameras + a computer-vision model that looks
 * for people feeling unwell. When the CV model flags an incident (an emergency
 * event), the nearest patrolling drone peels off and flies to that incident's
 * extraction point to stand by for air-evac, then returns to patrol.
 *
 * Routing uses BFS over Venue.isFlyable, so the crowd and stage are hard
 * no-fly obstacles. Each drone's live position is tracked and drawn. */

const PATROL_SPEED = 4.2;   // tiles / second while orbiting
const DISPATCH_SPEED = 7.5; // tiles / second when responding
const STANDBY_MS = 4500;    // air-evac standby time at extraction

const Drones = {
  fleet: [],
  ring: [],                 // ordered patrol loop (tile coords)
  onStatus: null,
  grounded: false,          // set by Telemetry when gusts force NO-GO

  init() {
    this.ring = this._buildRing();
    const N = 3;
    const span = Math.max(1, Math.floor(this.ring.length / N));
    this.fleet = [];
    for (let i = 0; i < N; i++) {
      const idx = (i * span) % this.ring.length;
      const tile = this.ring[idx];
      this.fleet.push({
        id: `D${i + 1}`,
        state: "patrol",      // patrol | toExtraction | standby | return
        path: this.ring,
        pathIndex: idx,
        tile: { x: tile.x, y: tile.y },
        px: World.centerX(tile.x),
        py: World.centerY(tile.y),
        target: null,         // emergency being supported
        lz: null,             // extraction point
        batt: 82 + i * 6,     // battery %
        scan: Math.random() * Math.PI * 2,
        _bob: Math.random() * Math.PI * 2,
        _cam: [],             // procedural "people" seen by the camera
        _timer: 0,
      });
    }
    if (this.onStatus) this.onStatus();
    return this;
  },

  // Closed loop of flyable tiles one ring outside the crowd block (clockwise).
  _buildRing() {
    const b = Venue.crowdBlock;
    const x0 = b.x0 - 1, y0 = b.y0 - 1, x1 = b.x1 + 1, y1 = b.y1 + 1;
    const ring = [];
    const add = (x, y) => { if (Venue.isFlyable(x, y)) ring.push({ x, y }); };
    for (let x = x0; x <= x1; x++) add(x, y0);          // top L→R
    for (let y = y0 + 1; y <= y1; y++) add(x1, y);      // right T→B
    for (let x = x1 - 1; x >= x0; x--) add(x, y1);      // bottom R→L
    for (let y = y1 - 1; y >= y0 + 1; y--) add(x0, y);  // left B→T
    return ring;
  },

  _flyPath(from, to) {
    return bfsPath(from, { x: to.x, y: to.y },
      Venue.isFlyable.bind(Venue), World.width, World.height);
  },

  // CV detection → send the nearest patrolling drone to the incident's LZ.
  dispatch(em, lz) {
    let best = null;
    for (const d of this.fleet) {
      if (d.state !== "patrol") continue;
      const dist = Math.hypot(World.centerX(lz.x) - d.px, World.centerY(lz.y) - d.py);
      if (!best || dist < best.dist) best = { drone: d, dist };
    }
    if (!best) return null; // all drones already responding
    const d = best.drone;
    const path = this._flyPath(d.tile, lz);
    if (!path) return null;
    d.path = path;
    d.pathIndex = 0;
    d.target = em;
    d.lz = lz;
    d.state = "toExtraction";
    this._log(`${d.id} CV-LOCK #${em.id} → ${lz.id} (air-evac standby)`);
    if (this.onStatus) this.onStatus();
    return d;
  },

  _step(drone, dt, speed) {
    const path = drone.path;
    if (!path || path.length < 2) return true;
    const loop = drone.state === "patrol";
    let ni = drone.pathIndex + 1;
    if (ni >= path.length) { if (loop) ni = 0; else return true; }
    const next = path[ni];
    const tx = World.centerX(next.x), ty = World.centerY(next.y);
    const dx = tx - drone.px, dy = ty - drone.py;
    const dist = Math.hypot(dx, dy);
    const step = speed * TILE * dt;
    if (dist <= step) {
      drone.px = tx; drone.py = ty;
      drone.tile = { x: next.x, y: next.y };
      drone.pathIndex = ni;
      return !loop && ni >= path.length - 1;
    }
    drone.px += (dx / dist) * step;
    drone.py += (dy / dist) * step;
    return false;
  },

  _resumePatrol(drone) {
    // snap onto the nearest ring node and orbit from there
    let bi = 0, bd = Infinity;
    for (let i = 0; i < this.ring.length; i++) {
      const r = this.ring[i];
      const d = Math.hypot(World.centerX(r.x) - drone.px, World.centerY(r.y) - drone.py);
      if (d < bd) { bd = d; bi = i; }
    }
    drone.path = this.ring;
    drone.pathIndex = bi;
    drone.target = null;
    drone.lz = null;
    drone.state = "patrol";
    if (this.onStatus) this.onStatus();
  },

  update(dt) {
    for (const drone of this.fleet) {
      drone.scan += dt;
      // battery: charges on the extraction pad, drains in flight
      const drain = drone.state === "standby" ? 1.6 : drone.state === "patrol" ? -0.25 : -0.8;
      drone.batt = Math.max(3, Math.min(100, drone.batt + drain * dt));

      if (drone.state === "patrol") {
        if (!this.grounded) this._step(drone, dt, PATROL_SPEED); // hold position in high wind
      } else if (drone.state === "toExtraction") {
        if (this._step(drone, dt, DISPATCH_SPEED)) {
          drone.state = "standby";
          drone._timer = 0;
          if (this.onStatus) this.onStatus();
        }
      } else if (drone.state === "standby") {
        drone._timer += dt * 1000;
        if (drone._timer >= STANDBY_MS) {
          const back = this._flyPath(drone.tile, this.ring[0]);
          this._log(`${drone.id} EVAC CLEAR @ ${drone.lz.id} — resuming patrol`);
          drone.path = back && back.length > 1 ? back : this.ring;
          drone.pathIndex = 0;
          drone.state = back && back.length > 1 ? "return" : "patrol";
          if (drone.state === "patrol") this._resumePatrol(drone);
          else if (this.onStatus) this.onStatus();
        }
      } else if (drone.state === "return") {
        if (this._step(drone, dt, DISPATCH_SPEED)) this._resumePatrol(drone);
      }
    }
  },

  _log(m) { if (window.Game) Game.logEvent(`<span class="drone">🚁 ${m}</span>`); },

  statusLabel(d) {
    return {
      patrol: "CV PATROL ◎",
      toExtraction: `→ ${d.lz ? d.lz.id : ""} (#${d.target ? d.target.id : "?"})`,
      standby: `STANDBY @ ${d.lz ? d.lz.id : ""}`,
      return: "RETURN TO PATROL",
    }[d.state] || d.state;
  },

  draw(ctx, t) {
    // faint patrol loop
    if (this.ring.length > 1) {
      ctx.save();
      ctx.strokeStyle = "rgba(25, 224, 255, 0.22)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(World.centerX(this.ring[0].x), World.centerY(this.ring[0].y));
      for (let i = 1; i < this.ring.length; i++) {
        ctx.lineTo(World.centerX(this.ring[i].x), World.centerY(this.ring[i].y));
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    for (const drone of this.fleet) {
      const moving = drone.state === "toExtraction" || drone.state === "return";
      if (moving && drone.path) this._drawFlight(ctx, drone, t);
      if (drone.state === "patrol" || drone.state === "standby") this._drawScan(ctx, drone, t);
      this._drawDrone(ctx, drone, t);
    }
  },

  _drawFlight(ctx, drone, t) {
    const rem = drone.path.slice(drone.pathIndex);
    if (rem.length < 2) return;
    ctx.save();
    ctx.strokeStyle = "rgba(25, 224, 255, 0.7)";
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 5]);
    ctx.lineDashOffset = -t / 20;
    ctx.beginPath();
    ctx.moveTo(drone.px, drone.py);
    for (let i = 1; i < rem.length; i++) {
      ctx.lineTo(World.centerX(rem[i].x), World.centerY(rem[i].y));
    }
    ctx.stroke();
    ctx.restore();
  },

  // camera / CV scan cone aimed inward at the crowd, sweeping.
  _drawScan(ctx, drone, t) {
    const b = Venue.crowdBlock;
    const ccx = (b.x0 + b.x1 + 1) / 2 * TILE;
    const ccy = (b.y0 + b.y1 + 1) / 2 * TILE;
    const base = Math.atan2(ccy - drone.py, ccx - drone.px);
    const ang = base + Math.sin(t / 500 + drone.scan) * 0.5;
    const len = 58, half = 0.34;
    ctx.save();
    const grad = ctx.createRadialGradient(drone.px, drone.py, 4, drone.px, drone.py, len);
    grad.addColorStop(0, "rgba(57, 255, 20, 0.22)");
    grad.addColorStop(1, "rgba(57, 255, 20, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(drone.px, drone.py);
    ctx.arc(drone.px, drone.py, len, ang - half, ang + half);
    ctx.closePath();
    ctx.fill();
    // scan edge line
    ctx.strokeStyle = "rgba(57, 255, 20, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(drone.px, drone.py);
    ctx.lineTo(drone.px + Math.cos(ang) * len, drone.py + Math.sin(ang) * len);
    ctx.stroke();
    ctx.restore();
  },

  _drawDrone(ctx, drone, t) {
    const bob = Math.sin(t / 180 + drone._bob) * 2;
    const x = drone.px, y = drone.py + bob;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(drone.px, drone.py + 10, 7, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    if (drone.state === "standby") {
      const p = 0.5 + 0.5 * Math.sin(t / 120);
      ctx.strokeStyle = `rgba(25, 224, 255, ${0.4 + 0.4 * p})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(drone.px, drone.py, 8 + p * 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // arms
    ctx.strokeStyle = "#3a4048";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 7, y - 5); ctx.lineTo(x + 7, y + 5);
    ctx.moveTo(x + 7, y - 5); ctx.lineTo(x - 7, y + 5);
    ctx.stroke();
    // rotors
    const blades = Math.sin(t / 18) > 0;
    ctx.strokeStyle = "rgba(220,230,240,0.85)";
    ctx.lineWidth = 1;
    for (const [rx, ry] of [[-7, -5], [7, -5], [-7, 5], [7, 5]]) {
      ctx.beginPath();
      if (blades) { ctx.moveTo(x + rx - 3, y + ry); ctx.lineTo(x + rx + 3, y + ry); }
      else { ctx.moveTo(x + rx, y + ry - 3); ctx.lineTo(x + rx, y + ry + 3); }
      ctx.stroke();
    }
    // body
    ctx.fillStyle = "#cfd6dd";
    ctx.fillRect(x - 4, y - 3, 8, 6);
    // camera lens (green = scanning, cyan when responding)
    ctx.fillStyle = (drone.state === "patrol" || drone.state === "standby") ? "#39ff14" : "#19e0ff";
    ctx.fillRect(x - 1, y - 1, 2, 2);
    // id label
    ctx.fillStyle = "#19e0ff";
    ctx.font = "bold 8px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(drone.id, x, y - 9);
    ctx.restore();
  },

  /* ---------------- CV camera feed (Game Boy Camera look) ---------------- */

  // GB DMG 4-tone palette (dark → light) + 4×4 ordered-dither matrix.
  _PAL: [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]],
  _BAYER: [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]],

  // Render a drone's camera into a 128×112 canvas, dithered to the GB palette.
  renderCam(canvas, drone, t) {
    const W = 128, H = 112;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(W, H);
    const data = img.data;
    const PAL = this._PAL, BAYER = this._BAYER;
    const responding = drone.state === "toExtraction" || drone.state === "standby";

    if (!drone._cam.length) {
      for (let i = 0; i < 12; i++) {
        drone._cam.push({ x: Math.random(), y: Math.random(), spd: 0.25 + Math.random() * 0.6 });
      }
    }
    // crowd head positions for the scanning (top-down) view
    const ppl = drone._cam.map((p) => ({
      x: (((p.x + Math.sin(t / 1400 * p.spd + p.y * 9) * 0.05) % 1) + 1) % 1 * W,
      y: ((p.y + t / 9000 * p.spd) % 1) * H,
    }));
    const cx = W * 0.5, cy = H * 0.55, rx = 25, ry = 31;
    const scanY = ((t / 1700) % 1) * H;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let b;
        if (responding) {
          // close-up of the flagged subject (a face)
          const nx = (x - cx) / rx, ny = (y - cy) / ry;
          if (nx * nx + ny * ny < 1) {
            b = 0.74;
            if (ny < -0.42) b = 0.18;                                   // hair
            if (y >= cy - 12 && y <= cy - 9 && Math.abs(x - cx) < 13) b = 0.22; // brows
            if (((x > cx - 12 && x < cx - 5) || (x > cx + 5 && x < cx + 12)) &&
                y > cy - 9 && y < cy - 3) b = 0.10;                      // eyes
            if (Math.abs(x - cx) < 2 && y > cy - 3 && y < cy + 7) b = 0.5; // nose
            if (Math.abs(x - cx) < 8 && y > cy + 10 && y < cy + 13) b = 0.28; // mouth
          } else {
            b = 0.20 + 0.12 * (1 - y / H);
          }
        } else {
          // top-down crowd: light heads on darker ground
          b = 0.30 + 0.16 * (1 - y / H) + 0.05 * Math.sin(x * 0.5 + t * 0.02);
          for (let k = 0; k < ppl.length; k++) {
            const dx = x - ppl[k].x, dy = y - ppl[k].y, d2 = dx * dx + dy * dy;
            if (d2 < 22) b += 0.55 * Math.exp(-d2 / 9);
          }
        }
        // scan band + vignette + dither noise
        const sd = Math.abs(y - scanY); if (sd < 3) b += 0.16 * (1 - sd / 3);
        const vx = (x - W / 2) / (W / 2), vy = (y - H / 2) / (H / 2);
        b *= 1 - 0.32 * (vx * vx + vy * vy);
        b += (((x * 7 + y * 13 + (t | 0)) % 5) - 2) * 0.012;
        if (b < 0) b = 0; else if (b > 1) b = 1;
        // ordered dithering → 4 levels
        const thr = (BAYER[y & 3][x & 3] + 0.5) / 16;
        const lvl = b * 3, lo = Math.floor(lvl);
        let idx = lo + ((lvl - lo) > thr ? 1 : 0);
        if (idx > 3) idx = 3; else if (idx < 0) idx = 0;
        const c = PAL[idx], o = (y * W + x) * 4;
        data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // crisp GB-green HUD overlay
    ctx.font = "7px monospace";
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = "#9bbc0f";
    ctx.fillText(drone.id, 3, 3);
    const rec = Math.sin(t / 400) > 0;
    ctx.fillText("REC", W - 32, 3);
    ctx.fillStyle = rec ? "#9bbc0f" : "#0f380f";
    ctx.fillRect(W - 11, 3, 5, 5);
    ctx.fillStyle = "#9bbc0f";
    ctx.textBaseline = "alphabetic";
    if (responding) {
      const conf = (84 + 8 * Math.abs(Math.sin(t / 500))).toFixed(0);
      ctx.fillText(`DISTRESS ${conf}%`, 3, H - 4);
      ctx.strokeStyle = "#9bbc0f";
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - rx - 2, cy - ry - 2, (rx + 2) * 2, (ry + 2) * 2);
    } else {
      ctx.fillText("SCANNING", 3, H - 4);
    }
  },
};

window.Drones = Drones;
