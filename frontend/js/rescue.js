/* The rescue unit: a field medic that runs the planned itinerary —
 * nearest medic post -> patient -> nearest extraction (drone landing zone) —
 * then returns to that post. Consumes a supply from the responding medic on
 * treatment, which can trip the low-stock warning live. One rescue at a time. */

const SPEED_TILES = 5.5;     // movement speed (tiles / second)
const TREAT_MS = 1100;       // time spent treating on arrival
const FRAME_MS = 160;        // walk animation frame duration

const Rescuer = {
  tile: { x: 0, y: 0 },
  px: 0, py: 0,
  dir: "down",
  frame: 0,
  _frameTimer: 0,
  state: "idle",            // idle | walking | treating | extracting | returning
  path: null,
  pathIndex: 0,
  target: null,             // emergency being rescued
  plan: null,               // current itinerary
  doctor: null,             // responding medic post
  _treatTimer: 0,
  _spawn: 0,                // spawn-ring decay (1 -> 0)
  hooks: {},                // { onLog, onArrive, onStateChange, onInventory }

  init(hooks) {
    this.hooks = hooks || {};
    this.doctor = Venue.doctors[0];
    this.tile = { x: this.doctor.x, y: this.doctor.y };
    this.px = World.centerX(this.tile.x);
    this.py = World.centerY(this.tile.y);
    this.setState("idle");
  },

  isBusy() { return this.state !== "idle"; },

  setState(s) {
    this.state = s;
    if (this.hooks.onStateChange) this.hooks.onStateChange(s, this.target);
  },

  startRescue(em) {
    if (this.isBusy()) return false;
    const plan = Venue.planItinerary({ x: em.x, y: em.y });
    if (!plan) {
      if (this.hooks.onLog) this.hooks.onLog(`#${em.id} UNREACHABLE — no route`);
      return false;
    }
    this.target = em;
    this.plan = plan;
    this.doctor = plan.doctor;
    // dispatch the nearest on-duty medic from their post
    this.tile = { x: plan.doctor.x, y: plan.doctor.y };
    this.px = World.centerX(this.tile.x);
    this.py = World.centerY(this.tile.y);
    this._spawn = 1;
    this.path = plan.toPatient;
    this.pathIndex = 0;
    this.setState("walking");
    if (this.hooks.onLog) {
      this.hooks.onLog(`${plan.doctor.name} DISPATCHED → #${em.id} ${em.type.toUpperCase()} (${plan.tiles} tiles)`);
    }
    return true;
  },

  _advanceAlongPath(dt) {
    const next = this.path[this.pathIndex + 1];
    if (!next) return true; // reached end
    const tx = World.centerX(next.x);
    const ty = World.centerY(next.y);
    const dx = tx - this.px;
    const dy = ty - this.py;
    const dist = Math.hypot(dx, dy);
    const step = SPEED_TILES * TILE * dt;

    if (Math.abs(dx) > Math.abs(dy)) this.dir = dx < 0 ? "left" : "right";
    else this.dir = dy < 0 ? "up" : "down";

    if (dist <= step) {
      this.px = tx; this.py = ty;
      this.tile = { x: next.x, y: next.y };
      this.pathIndex++;
      return this.pathIndex >= this.path.length - 1;
    }
    this.px += (dx / dist) * step;
    this.py += (dy / dist) * step;
    return false;
  },

  _animate(dt) {
    this._frameTimer += dt * 1000;
    if (this._frameTimer >= FRAME_MS) {
      this._frameTimer = 0;
      this.frame = (this.frame + 1) % 2;
    }
  },

  update(dt) {
    if (this._spawn > 0) this._spawn = Math.max(0, this._spawn - dt * 2.2);

    if (this.state === "walking") {
      this._animate(dt);
      if (this._advanceAlongPath(dt)) {
        this.setState("treating");
        this._treatTimer = 0;
        this.frame = 0;
        if (this.hooks.onLog) this.hooks.onLog(`ON SCENE @ #${this.target.id} — treating…`);
      }
    } else if (this.state === "treating") {
      this._treatTimer += dt * 1000;
      if (this._treatTimer >= TREAT_MS) {
        const em = this.target;
        // consume a supply from the responding medic
        const used = Venue.consume(this.doctor, em.type);
        if (this.hooks.onArrive) this.hooks.onArrive(em);
        if (this.hooks.onLog) {
          this.hooks.onLog(used
            ? `#${em.id} STABILISED — ${this.doctor.name} used 1× ${used}`
            : `#${em.id} STABILISED — ⚠ ${this.doctor.name} OUT OF SUPPLY`);
        }
        // carry patient to the extraction point
        this.path = this.plan.toExtraction;
        this.pathIndex = 0;
        if (this.path && this.path.length > 1) {
          this.setState("extracting");
          if (this.hooks.onLog) this.hooks.onLog(`CARRYING #${em.id} → ${this.plan.extraction.id} EXTRACTION`);
        } else {
          this._returnToPost();
        }
      }
    } else if (this.state === "extracting") {
      this._animate(dt);
      if (this._advanceAlongPath(dt)) {
        if (this.hooks.onLog) {
          this.hooks.onLog(`#${this.target.id} EXTRACTED @ ${this.plan.extraction.id} — drone inbound 🚁`);
        }
        this._returnToPost();
      }
    } else if (this.state === "returning") {
      this._animate(dt);
      if (this._advanceAlongPath(dt)) {
        this.target = null;
        this.plan = null;
        this.path = null;
        this.setState("idle");
        if (this.hooks.onLog) this.hooks.onLog(`${this.doctor.name} READY @ POST`);
      }
    }
  },

  _returnToPost() {
    const back = bfsPath(this.tile, { x: this.doctor.x, y: this.doctor.y },
      World.isWalkable.bind(World), World.width, World.height);
    if (back && back.length > 1) {
      this.path = back;
      this.pathIndex = 0;
      this.setState("returning");
    } else {
      this.target = null;
      this.plan = null;
      this.path = null;
      this.setState("idle");
    }
  },

  draw(ctx, t) {
    // active route trail, coloured by current leg
    if (this.path) {
      const remaining = this.path.slice(this.pathIndex);
      if (this.state === "walking") World.drawPath(ctx, remaining, t, "255, 176, 0");      // amber: to patient
      else if (this.state === "extracting") World.drawPath(ctx, remaining, t, "25, 224, 255"); // cyan: to extraction
      else if (this.state === "returning") World.drawPath(ctx, remaining, t, "57, 255, 20");   // green: home
    }

    // spawn ring at the responding post
    if (this._spawn > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(57, 255, 20, ${this._spawn})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.px, this.py, (1 - this._spawn) * 22 + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const frames = RG_ASSETS.character[this.dir];
    const moving = this.state === "walking" || this.state === "extracting" || this.state === "returning";
    const sprite = frames[moving ? this.frame : 0];
    const size = TILE;
    // shadow
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(this.px, this.py + 12, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.drawImage(sprite, this.px - size / 2, this.py - size / 2 - 2, size, size);

    // treating sparkle
    if (this.state === "treating") {
      const blink = Math.sin(t / 80) > 0;
      if (blink) {
        ctx.fillStyle = "#39ff14";
        ctx.font = "bold 16px monospace";
        ctx.textAlign = "center";
        ctx.fillText("+", this.px, this.py - 16);
      }
    }
  },
};

window.Rescuer = Rescuer;
