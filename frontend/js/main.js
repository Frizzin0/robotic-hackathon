/* Bootstrap: load world, wire UI, run the render loop. */

const Game = {
  ctx: null,
  lastT: 0,
  view: "command",

  isBusy() { return Rescuer.isBusy(); },

  setView(v) {
    this.view = v;
    const layout = document.querySelector(".layout");
    const mobile = document.querySelector(".mobile-view");
    if (layout) layout.classList.toggle("hidden", v !== "command");
    if (mobile) mobile.classList.toggle("hidden", v !== "radar");
    if (this._tabs) this._tabs.forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  },

  rescueQueue: [],

  // Manual button: jump this incident to the front of the dispatch queue.
  requestRescue(id) {
    if (!Emergencies.get(id)) return;
    this.rescueQueue = [id, ...this.rescueQueue.filter((x) => x !== id)];
    this.processRescueQueue();
  },

  // Auto-dispatch: every detected incident becomes a real rescue.
  enqueueRescue(id) {
    if (!this.rescueQueue.includes(id)) this.rescueQueue.push(id);
    this.processRescueQueue();
  },

  processRescueQueue() {
    if (Rescuer.isBusy()) return;
    while (this.rescueQueue.length) {
      const id = this.rescueQueue.shift();
      const em = Emergencies.get(id);
      if (em && Rescuer.startRescue(em)) { Emergencies.renderHUD(); return; }
    }
  },

  logEvent(msg) {
    const log = document.getElementById("log");
    const li = document.createElement("li");
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    li.className = "new";
    li.innerHTML = `<span class="t">${hh}:${mm}:${ss}</span> ${msg}`;
    log.prepend(li);
    // cap log length
    while (log.children.length > 40) log.removeChild(log.lastChild);
  },

  setUnitStatus(state, target) {
    const el = document.getElementById("unit-status");
    if (state === "idle") {
      el.textContent = "STANDBY @ BASE";
      el.classList.remove("busy");
      this.processRescueQueue(); // pick up the next queued rescue
    } else {
      const label = {
        walking: "EN ROUTE",
        treating: "TREATING",
        extracting: "TO EXTRACTION",
        returning: "RETURNING",
      }[state] || state.toUpperCase();
      el.textContent = target ? `${label} → #${target.id} ${target.type.toUpperCase()}` : label;
      el.classList.add("busy");
    }
    Emergencies.renderHUD();
  },

  renderMedics() {
    const el = document.getElementById("medics");
    if (!el) return;
    el.innerHTML = "";
    for (const d of Venue.doctors) {
      const li = document.createElement("li");
      const pips = Object.keys(d.stock).map((item) => {
        const c = d.stock[item];
        const cls = c <= 0 ? "out" : c <= window.VENUE_LOW_STOCK ? "low" : "ok";
        return `<span class="pip ${cls}">${item} ${c}</span>`;
      }).join("");
      li.innerHTML = `
        <div class="medic-head">
          <span class="medic-name">▣ ${d.name}</span>
          <span class="medic-loc">X${d.x} Y${d.y}</span>
        </div>
        <div class="medic-stock">${pips}</div>
      `;
      el.appendChild(li);
    }
  },

  renderDrones() {
    const el = document.getElementById("drones");
    if (!el) return;
    el.innerHTML = "";
    for (const d of Drones.fleet) {
      const li = document.createElement("li");
      const active = d.state !== "patrol";
      li.className = active ? "drone-row active" : "drone-row";
      li.innerHTML = `<span class="drone-id">🚁 ${d.id}</span>
        <span class="drone-state">${Drones.statusLabel(d)}</span>`;
      el.appendChild(li);
    }
  },

  renderDensity() {
    const el = document.getElementById("density");
    if (!el || !Telemetry.sectors.length) return;
    const cells = Telemetry.sectors.map((s) =>
      `<div class="dcell ${s.risk.toLowerCase()}" title="${s.density.toFixed(1)} ppl/m²"></div>`).join("");
    const z = Telemetry.zones();
    const peak = Telemetry.peak();
    const row = (name, v) => {
      const risk = Telemetry.riskOf(v);
      return `<div class="zrow"><span>${name}</span>
        <span class="bar"><i class="${risk.toLowerCase()}" style="width:${Math.min(100, v / 5 * 100).toFixed(0)}%"></i></span>
        <span class="zr ${risk.toLowerCase()}">${risk}</span></div>`;
    };
    el.innerHTML = `
      <div class="dgrid">${cells}</div>
      <div class="zones">
        ${row("FRONT-PIT", z.PIT)}
        ${row("LEFT", z.LEFT)}
        ${row("RIGHT", z.RIGHT)}
        ${row("REAR", z.REAR)}
      </div>
      <div class="peak">PEAK ${peak.value.toFixed(1)} ppl/m² <span class="${Telemetry.riskOf(peak.value).toLowerCase()}">${Telemetry.riskOf(peak.value)}</span></div>
    `;
  },

  renderWeather() {
    const el = document.getElementById("weather");
    if (!el) return;
    const w = Telemetry.weather;
    const opsClass = w.ops === "NO-GO" ? "danger" : w.ops === "WATCH" ? "watch" : "safe";
    const heat = w.temp >= 30 ? ' <span class="watch">↑ faint risk</span>' : "";
    el.innerHTML = `
      <div class="wrow"><span>WIND</span><span>${w.wind.toFixed(0)} km/h</span></div>
      <div class="wrow"><span>GUST</span><span class="${w.gust >= 22 ? "watch" : ""}">${w.gust.toFixed(0)} km/h</span></div>
      <div class="wrow"><span>TEMP</span><span>${w.temp.toFixed(0)}°C${heat}</span></div>
      <div class="wrow ops"><span>DRONE OPS</span><span class="ops-badge ${opsClass}">● ${w.ops}</span></div>
    `;
  },

  buildCams() {
    const el = document.getElementById("cvcam");
    if (!el) return;
    el.innerHTML = "";
    this._camSel = 0;
    // camera selector tabs
    const tabs = document.createElement("div");
    tabs.className = "cam-tabs";
    this._camTabs = [];
    Drones.fleet.forEach((d, i) => {
      const b = document.createElement("button");
      b.className = "cam-tab" + (i === 0 ? " active" : "");
      b.textContent = d.id;
      b.onclick = () => this.selectCam(i);
      tabs.appendChild(b);
      this._camTabs.push(b);
    });
    // single feed
    const screen = document.createElement("div");
    screen.className = "cam-screen";
    const cv = document.createElement("canvas");
    cv.width = 128; cv.height = 112; cv.className = "cam-feed";
    screen.appendChild(cv);
    const meta = document.createElement("div");
    meta.className = "cam-meta";
    el.appendChild(tabs);
    el.appendChild(screen);
    el.appendChild(meta);
    this._cam = { canvas: cv, meta };
  },

  selectCam(i) {
    this._camSel = i;
    if (this._camTabs) this._camTabs.forEach((b, j) => b.classList.toggle("active", j === i));
  },

  drawCams(t) {
    if (!this._cam || !Drones.fleet.length) return;
    const d = Drones.fleet[this._camSel] || Drones.fleet[0];
    Drones.renderCam(this._cam.canvas, d, t);
    const b = d.batt;
    const bc = b <= 20 ? "danger" : b <= 40 ? "watch" : "safe";
    this._cam.meta.innerHTML = `<span>${Drones.statusLabel(d)}</span>
      <span class="batt ${bc}">▮ ${b.toFixed(0)}%</span>`;
  },

  renderStockWarning() {
    const el = document.getElementById("stock-warning");
    if (!el) return;
    const low = Venue.lowStock();
    if (low.length === 0) {
      el.classList.add("hidden");
      return;
    }
    const parts = low.slice(0, 4).map((s) =>
      `${s.doctor.id}:${s.item} ${s.out ? "OUT" : s.count}`);
    const extra = low.length > 4 ? ` +${low.length - 4}` : "";
    el.innerHTML = `&#9888; LOW STOCK — ${parts.join("  ·  ")}${extra}`;
    el.classList.remove("hidden");
  },

  refreshInventory() {
    this.renderMedics();
    this.renderStockWarning();
  },

  setFeedState(open) {
    const label = document.getElementById("feed-label");
    const replay = document.getElementById("replay");
    const dot = document.querySelector(".status .dot");
    if (label) label.textContent = open ? "LIVE FEED" : "FEED CLOSED";
    if (replay) replay.classList.toggle("hidden", open);
    if (dot) dot.classList.toggle("off", !open);
  },

  // Reset the capped simulation and reopen the feed without a page reload.
  replaySim() {
    if (Emergencies._es) Emergencies._es.close();
    Emergencies.active.clear();
    Emergencies._received = 0;
    Emergencies.renderHUD();
    this.rescueQueue = [];
    Emergencies.connect();
    this.logEvent("▶ SIMULATION REPLAY — feed reopened, awaiting CV events");
  },

  flashBanner() {
    const b = document.getElementById("banner");
    b.classList.remove("hidden");
    clearTimeout(this._bannerT);
    this._bannerT = setTimeout(() => b.classList.add("hidden"), 2200);
  },

  loop(t) {
    const dt = Math.min((t - this.lastT) / 1000, 0.05); // clamp for tab-switch
    this.lastT = t;

    Emergencies._now = t;
    Rescuer.update(dt);
    Drones.update(dt);
    Telemetry.update(dt, t);

    if (this.view === "radar") {
      Radar.draw(t);
    } else {
      const ctx = this.ctx;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      World.draw(ctx);
      Venue.draw(ctx, t);
      Telemetry.drawOverlay(ctx);   // crowd-density heat tint
      Emergencies.draw(ctx, t);
      Rescuer.draw(ctx, t);
      Drones.draw(ctx, t); // airborne — drawn on top
      this.drawCams(t);
    }

    requestAnimationFrame((tt) => this.loop(tt));
  },

  async start() {
    const canvas = document.getElementById("game");
    this.ctx = canvas.getContext("2d");

    await World.load();
    canvas.width = World.width * TILE;
    canvas.height = World.height * TILE;

    Venue.init();
    Venue.onInventory = () => this.refreshInventory();
    this.refreshInventory();

    Drones.init();
    Drones.onStatus = () => this.renderDrones();
    this.renderDrones();
    this.buildCams();

    Telemetry.init();
    Telemetry.onHud = () => { this.renderDensity(); this.renderWeather(); };
    this.renderDensity();
    this.renderWeather();

    Rescuer.init({
      onLog: (m) => this.logEvent(m),
      onArrive: (em) => Emergencies.resolve(em.id),
      onStateChange: (s, target) => this.setUnitStatus(s, target),
    });

    Emergencies.onNew = (em) => {
      this.flashBanner();
      this.logEvent(`<span class="sev-${em.severity}">⚠ CV ALERT</span> #${em.id} ${em.type.toUpperCase()} SEV${em.severity} @ X${em.x} Y${em.y}`);
      // CV detection: peel a patrol drone off to the incident's extraction point.
      const plan = Emergencies.planFor(em);
      if (plan) Drones.dispatch(em, plan.extraction);
      // and dispatch an actual ground rescue (auto-run, queued if a unit is busy).
      this.enqueueRescue(em.id);
    };
    Emergencies.connect();
    Emergencies.renderHUD();

    const replayBtn = document.getElementById("replay");
    if (replayBtn) replayBtn.onclick = () => this.replaySim();

    Radar.init(document.getElementById("radar"));
    this._tabs = [...document.querySelectorAll(".tab")];
    this._tabs.forEach((b) => (b.onclick = () => this.setView(b.dataset.view)));

    document.getElementById("loading").classList.add("hidden");
    this.logEvent("RESCUEGRID ONLINE — monitoring venue");

    requestAnimationFrame((t) => { this.lastT = t; this.loop(t); });
  },
};

window.Game = Game;

window.addEventListener("DOMContentLoaded", () => Game.start());
