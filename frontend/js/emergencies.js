/* Live emergencies: SSE client, marker rendering, and HUD alert list. */

const Emergencies = {
  active: new Map(),     // id -> { id, x, y, type, severity, ts, bornAt }
  onNew: null,           // callback(emergency) set by main
  _now: 0,

  connect() {
    const es = new EventSource("/events");
    es.addEventListener("emergency", (e) => {
      const em = JSON.parse(e.data);
      em.bornAt = this._now;
      this.active.set(em.id, em);
      this.renderHUD();
      if (this.onNew) this.onNew(em);
    });
    es.onerror = () => {
      // EventSource auto-reconnects; nothing to do.
    };
  },

  get(id) { return this.active.get(id); },

  resolve(id) {
    this.active.delete(id);
    this.renderHUD();
  },

  draw(ctx, t) {
    this._now = t;
    const icons = RG_ASSETS.icons;
    for (const em of this.active.values()) {
      const cx = World.centerX(em.x);
      const cy = World.centerY(em.y);
      const bob = Math.sin((t + em.id * 300) / 200) * 3;
      const pulse = 0.5 + 0.5 * Math.sin((t + em.id * 200) / 180);

      // pulsing alarm ring on the ground
      ctx.save();
      ctx.strokeStyle = `rgba(255, 46, 63, ${0.3 + 0.5 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy + 8, 8 + pulse * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // icon
      const size = 22;
      const icon = icons[em.type] || icons.medical;
      ctx.drawImage(icon, cx - size / 2, cy - size / 2 + bob - 4, size, size);

      // severity exclamation
      if (em.severity >= 3) {
        ctx.fillStyle = pulse > 0.5 ? "#fff" : "#ff2e3f";
        ctx.font = "bold 14px monospace";
        ctx.textAlign = "center";
        ctx.fillText("!", cx + 12, cy - 8 + bob);
      }
    }
  },

  renderHUD() {
    const list = document.getElementById("alerts");
    list.innerHTML = "";
    if (this.active.size === 0) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "— no active alerts —";
      list.appendChild(li);
      return;
    }
    // newest first
    const items = [...this.active.values()].sort((a, b) => b.id - a.id);
    const busy = window.Game && window.Game.isBusy();
    for (const em of items) {
      const li = document.createElement("li");
      const sevClass = `sev-${em.severity}`;
      li.innerHTML = `
        <div class="alert-row">
          <span class="alert-type">#${em.id} ${em.type.toUpperCase()}</span>
          <span class="${sevClass}">SEV ${em.severity}</span>
        </div>
        <div class="alert-coords">@ X${em.x} Y${em.y}</div>
      `;
      const btn = document.createElement("button");
      btn.className = "rescue-btn";
      btn.textContent = busy ? "UNIT BUSY" : "▶ START RESCUE";
      btn.disabled = busy;
      btn.onclick = () => window.Game.requestRescue(em.id);
      li.appendChild(btn);
      list.appendChild(li);
    }
  },
};

window.Emergencies = Emergencies;
