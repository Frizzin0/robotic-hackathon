"""Mock emergency generator."""

import itertools
import random
import time

from .world import walkable_cells

TYPES = ["medical", "fall", "fire", "faint"]

_id_counter = itertools.count(1)
_spawnable = walkable_cells(exclude_station=True)


def next_emergency():
    """Return a fresh random emergency on a reachable tile."""
    x, y = random.choice(_spawnable)
    return {
        "id": next(_id_counter),
        "x": x,
        "y": y,
        "type": random.choice(TYPES),
        "severity": random.randint(1, 3),
        "ts": time.time(),
    }
