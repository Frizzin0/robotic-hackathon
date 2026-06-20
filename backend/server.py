"""RescueGrid mock API + static dashboard server.

Run with:  uvicorn backend.server:app --reload
Then open: http://localhost:8000
"""

import asyncio
import json
import random
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from sse_starlette.sse import EventSourceResponse

from .emergencies import next_emergency
from .world import map_payload

app = FastAPI(title="RescueGrid")

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

# Seconds between generated emergencies (jittered).
MIN_INTERVAL, MAX_INTERVAL = 4.0, 8.0


@app.get("/map")
def get_map():
    """Tilemap + walkability, fetched once by the frontend on load."""
    return map_payload()


@app.get("/events")
async def events(request: Request):
    """Server-Sent Events stream of emergencies."""

    async def event_generator():
        # A first emergency arrives quickly so the demo has something to show.
        await asyncio.sleep(1.5)
        while True:
            if await request.is_disconnected():
                break
            emergency = next_emergency()
            yield {"event": "emergency", "data": json.dumps(emergency)}
            await asyncio.sleep(random.uniform(MIN_INTERVAL, MAX_INTERVAL))

    return EventSourceResponse(event_generator())


# Serve the dashboard. Mounted last so /map and /events take precedence.
app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="static")
