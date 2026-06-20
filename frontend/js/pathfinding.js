/* BFS shortest path over a 4-connected grid.
 * Unweighted, so BFS is optimal. Returns an array of {x,y} from start to goal
 * (inclusive), or null if unreachable. */

function bfsPath(start, goal, isWalkable, width, height) {
  if (!isWalkable(goal.x, goal.y)) return null;
  if (start.x === goal.x && start.y === goal.y) return [{ ...start }];

  const key = (x, y) => y * width + x;
  const visited = new Uint8Array(width * height);
  const cameFrom = new Map();
  const queue = [start];
  visited[key(start.x, start.y)] = 1;

  const NEIGHBORS = [
    [0, -1], [0, 1], [-1, 0], [1, 0],
  ];

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const [dx, dy] of NEIGHBORS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const k = key(nx, ny);
      if (visited[k]) continue;
      if (!isWalkable(nx, ny)) continue;
      visited[k] = 1;
      cameFrom.set(k, cur);
      if (nx === goal.x && ny === goal.y) {
        return reconstruct(cameFrom, key, { x: nx, y: ny }, start);
      }
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

function reconstruct(cameFrom, key, goal, start) {
  const path = [goal];
  let cur = goal;
  while (!(cur.x === start.x && cur.y === start.y)) {
    cur = cameFrom.get(key(cur.x, cur.y));
    if (!cur) break;
    path.push(cur);
  }
  path.reverse();
  return path;
}

window.bfsPath = bfsPath;
