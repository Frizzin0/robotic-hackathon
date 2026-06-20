/* Tile world: holds the fetched map, renders tiles + the path overlay. */

const TILE = 32; // on-screen tile size (16px native, drawn x2)

const World = {
  width: 0,
  height: 0,
  tiles: [],
  walkable: new Set(),
  station: { x: 0, y: 0 },

  async load() {
    const res = await fetch("/map");
    const data = await res.json();
    this.width = data.width;
    this.height = data.height;
    this.tiles = data.tiles;
    this.walkable = new Set(data.walkable);
    this.station = data.station;
    return this;
  },

  isWalkable(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    return this.walkable.has(this.tiles[y][x]);
  },

  // tile -> pixel (top-left corner)
  px(tx) { return tx * TILE; },
  py(ty) { return ty * TILE; },
  centerX(tx) { return tx * TILE + TILE / 2; },
  centerY(ty) { return ty * TILE + TILE / 2; },

  draw(ctx) {
    const tiles = RG_ASSETS.tiles;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const code = this.tiles[y][x];
        const sprite = tiles[code] || tiles[0];
        ctx.drawImage(sprite, x * TILE, y * TILE, TILE, TILE);
      }
    }
  },

  // Draw a glowing trail over the given path of {x,y} tiles.
  drawPath(ctx, path, t, rgb = "57, 255, 20") {
    if (!path || path.length < 2) return;
    ctx.save();
    const pulse = 0.45 + 0.25 * Math.sin(t / 150);
    ctx.strokeStyle = `rgba(${rgb}, ${pulse})`;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = `rgb(${rgb})`;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(this.centerX(path[0].x), this.centerY(path[0].y));
    for (let i = 1; i < path.length; i++) {
      ctx.lineTo(this.centerX(path[i].x), this.centerY(path[i].y));
    }
    ctx.stroke();
    // animated dashes on top
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 8]);
    ctx.lineDashOffset = -t / 30;
    ctx.stroke();
    ctx.restore();
  },
};

window.World = World;
window.TILE = TILE;
