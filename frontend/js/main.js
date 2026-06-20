/* Bootstrap: load world, wire UI, run the render loop. */

const Game = {
  ctx: null,
  lastT: 0,

  isBusy() { return Rescuer.isBusy(); },

  requestRescue(id) {
    const em = Emergencies.get(id);
    if (!em || this.isBusy()) return;
    Rescuer.startRescue(em);
    Emergencies.renderHUD();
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
    } else {
      const label = {
        walking: "EN ROUTE",
        treating: "TREATING",
        returning: "RETURNING",
      }[state] || state.toUpperCase();
      el.textContent = target ? `${label} → #${target.id} ${target.type.toUpperCase()}` : label;
      el.classList.add("busy");
    }
    Emergencies.renderHUD();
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

    Rescuer.update(dt);

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    World.draw(ctx);
    Emergencies.draw(ctx, t);
    Rescuer.draw(ctx, t);

    requestAnimationFrame((tt) => this.loop(tt));
  },

  async start() {
    const canvas = document.getElementById("game");
    this.ctx = canvas.getContext("2d");

    await World.load();
    canvas.width = World.width * TILE;
    canvas.height = World.height * TILE;

    Rescuer.init({
      onLog: (m) => this.logEvent(m),
      onArrive: (em) => Emergencies.resolve(em.id),
      onStateChange: (s, target) => this.setUnitStatus(s, target),
    });

    Emergencies.onNew = (em) => {
      this.flashBanner();
      this.logEvent(`<span class="sev-${em.severity}">⚠ ALERT</span> #${em.id} ${em.type.toUpperCase()} SEV${em.severity} @ X${em.x} Y${em.y}`);
    };
    Emergencies.connect();
    Emergencies.renderHUD();

    document.getElementById("loading").classList.add("hidden");
    this.logEvent("RESCUEGRID ONLINE — monitoring venue");

    requestAnimationFrame((t) => { this.lastT = t; this.loop(t); });
  },
};

window.Game = Game;

window.addEventListener("DOMContentLoaded", () => Game.start());
