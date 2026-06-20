/* The rescue unit: a medic sprite that walks the BFS shortest path to an
 * emergency, treats it, then returns to base. One active rescue at a time. */

const SPEED_TILES = 4.5;     // movement speed (tiles / second)
const TREAT_MS = 1100;       // time spent treating on arrival
const FRAME_MS = 160;        // walk animation frame duration

const Rescuer = {
  tile: { x: 0, y: 0 },
  px: 0, py: 0,
  dir: "down",
  frame: 0,
  _frameTimer: 0,
  state: "idle",            // idle | walking | treating | returning
  path: null,
  pathIndex: 0,
  target: null,             // emergency being rescued
  _treatTimer: 0,
  hooks: {},                // { onLog, onArrive, onStateChange }

  init(hooks) {
    this.hooks = hooks || {};
    this.tile = { ...World.station };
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
    const path = bfsPath(this.tile, { x: em.x, y: em.y }, World.isWalkable.bind(World), World.width, World.height);
    if (!path) {
      if (this.hooks.onLog) this.hooks.onLog(`#${em.id} UNREACHABLE — no route`);
      return false;
    }
    this.target = em;
    this.path = path;
    this.pathIndex = 0;
    this.setState("walking");
    if (this.hooks.onLog) this.hooks.onLog(`UNIT DISPATCHED → #${em.id} ${em.type.toUpperCase()} (${path.length - 1} tiles)`);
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

    // facing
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
        if (this.hooks.onArrive) this.hooks.onArrive(em);
        // head back to base
        const back = bfsPath(this.tile, World.station, World.isWalkable.bind(World), World.width, World.height);
        if (back && back.length > 1) {
          this.path = back;
          this.pathIndex = 0;
          this.setState("returning");
          if (this.hooks.onLog) this.hooks.onLog(`#${em.id} CLEARED — unit returning to base`);
        } else {
          this.target = null;
          this.setState("idle");
        }
      }
    } else if (this.state === "returning") {
      this._animate(dt);
      if (this._advanceAlongPath(dt)) {
        this.target = null;
        this.path = null;
        this.setState("idle");
        if (this.hooks.onLog) this.hooks.onLog(`UNIT READY @ BASE`);
      }
    }
  },

  draw(ctx, t) {
    // active path trail
    if ((this.state === "walking" || this.state === "returning") && this.path) {
      World.drawPath(ctx, this.path.slice(this.pathIndex), t);
    }
    const frames = RG_ASSETS.character[this.dir];
    const moving = this.state === "walking" || this.state === "returning";
    const sprite = frames[moving ? this.frame : 0];
    const size = TILE; // 32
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
