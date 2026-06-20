# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A hackathon project (Robotic Agents Hackathon, Milan). The shipped artifact is
**RescueGrid**: a retro 16-bit top-down RPG-style command dashboard for event
safety. Emergencies appear live on a tile-world map; an operator clicks "Start
Rescue" to send a medic unit walking the BFS shortest path to the incident.

`PLAN.md` holds the broader (descoped) product vision — drones, SkyEu medikit
drop, multi-track prize integrations. The current code implements only the
standalone dashboard. `main.py` is an unrelated Cyberwave SDK stub left from
early exploration; it is **not** part of the dashboard and is not imported by it.

## Run

```bash
python3 -m uvicorn backend.server:app --port 8000 --reload
# open http://localhost:8000
```

Dependencies: `fastapi`, `uvicorn[standard]`, `sse-starlette` (declared in
`pyproject.toml` alongside the unused `cyberwave`).

### Environment gotcha (important)

The sandbox **blocks executing the `uv`-managed interpreter** under
`~/.local/share/uv/python/` — commands fail with `command not found: python`,
and `.venv/bin/python` symlinks into that tree trip the same block. Use the
system framework interpreter on PATH instead: bare `python3` (3.14, in
`/Library/Frameworks`) runs reliably. Install deps with
`python3 -m pip install --user ...` and run via `python3 -m uvicorn ...`.
Do not recreate the venv with `uv venv` and expect to run it.

There is no test suite. Verification is done by curling endpoints
(`/map`, `/events`) and `node --check` on the frontend JS.

## Architecture

The split is deliberate: **the backend only delivers data; all game and rescue
logic lives client-side.** The backend never knows about paths, the medic, or
rescue state.

### Backend (`backend/`)

- `world.py` — **single source of truth** for the tile map. The 25×18 grid is
  built programmatically (not hand-typed) so dimensions are always correct, and
  the same definition feeds both `GET /map` and the emergency generator — this
  guarantees emergencies only ever spawn on reachable, walkable tiles. Tile
  codes: `GRASS/PATH/STATION` are walkable; `WATER/TREE/BUILDING` block.
- `emergencies.py` — `next_emergency()` picks a random walkable cell (excluding
  the station) with a type + severity. The spawnable-cell list is computed once
  from `world.py`.
- `server.py` — FastAPI app. `GET /map` returns the grid+walkability JSON;
  `GET /events` is an `sse-starlette` stream emitting one emergency every 4–8s;
  the `frontend/` directory is mounted at `/` **last** so the explicit routes
  take precedence over the static catch-all.

### Frontend (`frontend/js/`, classic scripts, no modules/bundler)

Scripts load in dependency order in `index.html` and communicate through a few
globals on `window` (`RG_ASSETS`, `World`, `bfsPath`, `Emergencies`, `Rescuer`,
`Game`). When adding a file, respect that load order.

- `assets.js` → `RG_ASSETS` — **all pixel art is generated procedurally** into
  16×16 offscreen canvases at load (tiles, a medic with 4-direction × 2-frame
  walk cycles, per-type emergency icons). No image files are downloaded. To
  reskin with a real tileset, replace the canvases this module produces.
- `pathfinding.js` → `bfsPath(start, goal, isWalkable, w, h)` — 4-connected BFS,
  optimal because the grid is unweighted. Returns `{x,y}[]` inclusive or `null`.
- `map.js` → `World` — fetches `/map`, holds the grid, exposes `isWalkable` and
  tile↔pixel helpers, renders tiles and the glowing path overlay. `TILE = 32`
  on screen (16px native art drawn ×2 with smoothing off).
- `emergencies.js` → `Emergencies` — `EventSource('/events')` client; keeps the
  active emergency map, renders pulsing markers, and rebuilds the HUD alert list
  (each row's "Start Rescue" button calls `Game.requestRescue(id)`).
- `rescue.js` → `Rescuer` — the medic state machine
  (`idle → walking → treating → returning → idle`). Moves by lerping pixel
  position between path tile centers; computes its route with `bfsPath`.
  **One active rescue at a time** (`isBusy()` gates the HUD buttons). Calls back
  into `Game` via hooks (`onLog`, `onArrive`, `onStateChange`).
- `main.js` → `Game` — bootstraps (loads world, sizes canvas, wires hooks,
  connects SSE), owns the `requestAnimationFrame` loop (update → clear → draw
  world → emergencies → rescuer), and the event log / unit-status / banner UI.

### Key invariants

- `world.py` and the client's understanding of walkability must stay in sync —
  the client derives everything from the `/map` payload, so change the map in
  `world.py` only.
- Emergencies spawn only on walkable non-station tiles, so a BFS route always
  exists from the station; `bfsPath` returning `null` indicates a real bug.
- Canvas size is derived from `World.width/height × TILE` after `/map` loads,
  not hardcoded.
