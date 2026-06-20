"""Single source of truth for the tile world.

The map is built programmatically so the dimensions are always correct, and
the same definition feeds both the `/map` endpoint and the emergency
generator (so emergencies only ever spawn on reachable tiles).
"""

# Tile codes
GRASS, PATH, WATER, TREE, BUILDING, STATION = 0, 1, 2, 3, 4, 5

TILE_NAMES = {
    GRASS: "grass",
    PATH: "path",
    WATER: "water",
    TREE: "tree",
    BUILDING: "building",
    STATION: "station",
}

# Tiles a rescuer (and an emergency) may occupy.
WALKABLE = {GRASS, PATH, STATION}

WIDTH, HEIGHT = 25, 18

# Rescue team home base (x, y).
STATION_POS = (2, 16)


def _build_grid():
    g = [[GRASS] * WIDTH for _ in range(HEIGHT)]

    # Tree border around the whole venue.
    for x in range(WIDTH):
        g[0][x] = TREE
        g[HEIGHT - 1][x] = TREE
    for y in range(HEIGHT):
        g[y][0] = TREE
        g[y][WIDTH - 1] = TREE

    # Main stage (a big building block, top-center).
    for y in range(2, 6):
        for x in range(9, 16):
            g[y][x] = BUILDING

    # Decorative pond (right side).
    pond = [
        (3, 19), (3, 20),
        (4, 18), (4, 19), (4, 20), (4, 21),
        (5, 19), (5, 20), (5, 21),
        (6, 19), (6, 20),
    ]
    for (y, x) in pond:
        g[y][x] = WATER

    # A scattering of trees for flavour (all blocked, but plenty of grass around).
    for (y, x) in [(8, 3), (8, 4), (11, 20), (12, 21), (14, 8), (3, 3), (15, 19)]:
        g[y][x] = TREE

    # Main horizontal promenade.
    for x in range(1, WIDTH - 1):
        g[9][x] = PATH
    # Main vertical promenade.
    for y in range(1, HEIGHT - 1):
        g[y][12] = PATH
    # Secondary paths.
    for x in range(1, 12):
        g[13][x] = PATH
    for y in range(9, HEIGHT - 1):
        g[y][5] = PATH
    # Spur down to the rescue station.
    for y in range(13, HEIGHT - 1):
        g[y][2] = PATH

    # Rescue station spawn tile.
    sx, sy = STATION_POS
    g[sy][sx] = STATION

    return g


GRID = _build_grid()


def is_walkable(x, y):
    if not (0 <= x < WIDTH and 0 <= y < HEIGHT):
        return False
    return GRID[y][x] in WALKABLE


def walkable_cells(exclude_station=True):
    """All (x, y) cells an emergency may spawn on."""
    cells = []
    for y in range(HEIGHT):
        for x in range(WIDTH):
            if GRID[y][x] not in WALKABLE:
                continue
            if exclude_station and (x, y) == STATION_POS:
                continue
            cells.append((x, y))
    return cells


def map_payload():
    """JSON-serialisable world description for the frontend."""
    return {
        "width": WIDTH,
        "height": HEIGHT,
        "tiles": GRID,
        "walkable": sorted(WALKABLE),
        "station": {"x": STATION_POS[0], "y": STATION_POS[1]},
        "tileNames": TILE_NAMES,
    }
