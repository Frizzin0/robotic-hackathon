/* Field-medic mobile radar — a Dragon-Radar-style device the operator carries.
 *
 * Centred on the responding medic (red arrow = their heading), it plots every
 * active incident as a blinking blip with its severity, and draws a guide line
 * to the assigned target so the medic can walk straight to the person in need.
 * North-up world; the grid scrolls under the medic as they move. */

const Radar = {
  canvas: null,
  ctx: null,
  RANGE: 11,          // tiles from edge to edge (radius span)
  MPT: 2,             // metres per tile (for distance readout)

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    return this;
  },

  // operator = the active rescuer; falls back to its home post when idle
  medic() {
    if (window.Rescuer && Rescuer.px !== undefined && Rescuer.py !== undefined) {
      return {
        x: Rescuer.px / TILE, y: Rescuer.py / TILE,
        dir: Rescuer.dir || "up", target: Rescuer.target,
        name: Rescuer.doctor ? Rescuer.doctor.name : "STANDBY",
      };
    }
    const d = (window.Venue && Venue.doctors[0]) || { x: 2, y: 16 };
    return { x: d.x + 0.5, y: d.y + 0.5, dir: "up", target: null, name: "STANDBY" };
  },

  _heading(dir) {
    return { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0 }[dir] ?? -Math.PI / 2;
  },

  draw(t) {
    const ctx = this.ctx, cv = this.canvas;
    if (!ctx) return;
    const W = cv.width, H = cv.height;
    const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 2;
    const med = this.medic();
    const ppt = R / this.RANGE;

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    // green screen
    const g = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    g.addColorStop(0, "#86d24f");
    g.addColorStop(0.7, "#4fa83b");
    g.addColorStop(1, "#2c7a30");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // grid (scrolls with the medic's fractional tile position)
    const offx = (((med.x % 1) + 1) % 1) * ppt;
    const offy = (((med.y % 1) + 1) % 1) * ppt;
    ctx.strokeStyle = "rgba(18, 56, 18, 0.55)";
    ctx.lineWidth = 1;
    const n = Math.ceil(W / ppt) + 1;
    for (let i = -n; i <= n; i++) {
      const x = cx + i * ppt - offx;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      const y = cy + i * ppt - offy;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // radar sweep
    const sweep = (t / 1500) % (Math.PI * 2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sweep);
    const sg = ctx.createLinearGradient(0, 0, R, 0);
    sg.addColorStop(0, "rgba(220,255,200,0.0)");
    sg.addColorStop(1, "rgba(220,255,200,0.35)");
    ctx.strokeStyle = sg;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, 0); ctx.stroke();
    ctx.restore();

    // pick the target to guide toward: assigned one, else nearest incident
    const active = window.Emergencies ? [...Emergencies.active.values()] : [];
    let targetEm = med.target || null;
    if (!targetEm && active.length) {
      let bd = Infinity;
      for (const em of active) {
        const d = Math.hypot(em.x + 0.5 - med.x, em.y + 0.5 - med.y);
        if (d < bd) { bd = d; targetEm = em; }
      }
    }

    // incident blips
    const maxR = R - 14;
    for (const em of active) {
      let dx = (em.x + 0.5 - med.x) * ppt, dy = (em.y + 0.5 - med.y) * ppt;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR && dist > 0) { const k = maxR / dist; dx *= k; dy *= k; }
      const x = cx + dx, y = cy + dy;
      const isTarget = targetEm && em.id === targetEm.id;
      const blink = 0.55 + 0.45 * Math.sin(t / 250 + em.id);

      if (isTarget) {
        ctx.strokeStyle = `rgba(255, 60, 60, ${0.4 + 0.3 * blink})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
        ctx.setLineDash([]);
      }
      // blip glow + dot
      ctx.fillStyle = isTarget ? `rgba(255, 70, 70, ${blink})` : `rgba(255,255,255,${blink})`;
      ctx.shadowColor = isTarget ? "#ff3b30" : "#ffffff";
      ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(x, y, isTarget ? 6 : 5, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(0,0,0,0.45)"; ctx.lineWidth = 1; ctx.stroke();
      // severity number
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 15px monospace";
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText(String(em.severity), x + 8, y - 6);
    }

    // operator arrow (red triangle, points to heading)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this._heading(med.dir));
    ctx.fillStyle = "#d9352b";
    ctx.beginPath();
    ctx.moveTo(12, 0); ctx.lineTo(-8, -9); ctx.lineTo(-8, 9); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.45)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();

    ctx.restore(); // unclip

    // glass shine over the top
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    const shine = ctx.createLinearGradient(0, 0, 0, H * 0.5);
    shine.addColorStop(0, "rgba(255,255,255,0.18)");
    shine.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = shine;
    ctx.fillRect(0, 0, W, H * 0.5);
    ctx.restore();

    this._updateInfo(med, targetEm);
  },

  _dirHint(med, em) {
    const dx = em.x + 0.5 - med.x, dy = em.y + 0.5 - med.y;
    const bearing = Math.atan2(dy, dx);
    let rel = bearing - this._heading(med.dir);
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const a = Math.abs(rel);
    if (a < Math.PI / 4) return "↑ AHEAD";
    if (a > 3 * Math.PI / 4) return "↓ BEHIND";
    return rel > 0 ? "→ RIGHT" : "← LEFT";
  },

  _set(id, txt) { const el = document.getElementById(id); if (el) el.textContent = txt; },

  _updateInfo(med, em) {
    this._set("m-medic", med.name);
    const alert = document.getElementById("m-alert");
    if (em) {
      const dist = Math.hypot(em.x + 0.5 - med.x, em.y + 0.5 - med.y);
      const m = Math.round(dist * this.MPT);
      const eta = Math.max(1, Math.round(dist / 5.5));
      this._set("r-target", `#${em.id} ${em.type.toUpperCase()} · SEV ${em.severity}`);
      this._set("r-dist", `${m} m`);
      this._set("r-dir", med.target && med.target.id === em.id ? this._dirHint(med, em) : "—");
      this._set("r-eta", med.target && med.target.id === em.id ? `~${eta} s` : "—");
      if (alert) {
        const enroute = med.target && med.target.id === em.id;
        alert.textContent = enroute ? `● EN ROUTE → #${em.id}` : `⚠ INCIDENT #${em.id} DETECTED`;
        alert.className = enroute ? "m-alert enroute" : "m-alert detected";
      }
    } else {
      this._set("r-target", "—"); this._set("r-dist", "—");
      this._set("r-dir", "—"); this._set("r-eta", "—");
      if (alert) { alert.textContent = "◎ AWAITING DISPATCH"; alert.className = "m-alert"; }
    }
  },
};

window.Radar = Radar;
