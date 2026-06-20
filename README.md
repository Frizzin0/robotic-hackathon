# RescueGrid — 16-bit Rescue Dashboard

A retro, top-down RPG-style command dashboard for event safety. Emergencies
appear live on a tile-world map; click **Start Rescue** to send a medic unit
walking the shortest path to the incident, treat it, and return to base.

![concept](frontend/assets) <!-- screenshot placeholder -->

## Stack

- **Backend** — FastAPI mock API that streams emergencies over Server-Sent Events.
- **Frontend** — vanilla JS + HTML5 Canvas, procedurally generated pixel art,
  CRT/scanline styling.
- **Pathfinding** — BFS shortest path over the walkable tile grid (4-connected).

## Run

```bash
# Install deps (any of these works)
pip install fastapi "uvicorn[standard]" sse-starlette
# or: uv pip install fastapi "uvicorn[standard]" sse-starlette

# Start the server
python3 -m uvicorn backend.server:app --port 8000 --reload

# Open the dashboard
open http://localhost:8000
```

Then watch emergencies appear and click **▶ START RESCUE** on any alert.

## Layout

```
backend/
  world.py         # tilemap + walkability (single source of truth)
  emergencies.py   # random emergency generator
  server.py        # FastAPI: /map, SSE /events, static mount
frontend/
  index.html       # canvas + retro HUD
  style.css        # CRT / scanline / pixel-font styling
  js/
    assets.js      # procedural 16x16 tileset, character frames, icons
    pathfinding.js # BFS shortest path
    map.js         # tile world render + path overlay
    emergencies.js # SSE client + alert HUD
    rescue.js      # medic unit walk/treat/return state machine
    main.js        # bootstrap + render loop
```

## Endpoints

- `GET /map` — tilemap grid + walkability + station position.
- `GET /events` — SSE stream of `{id, x, y, type, severity, ts}` emergencies.
