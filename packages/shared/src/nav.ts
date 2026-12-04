import type { Rect, Vec3 } from './types.js';
import type { CollisionWorld } from './movement.js';

interface HeapNode {
  idx: number;
  f: number;
}

/**
 * Coarse walkability grid + A* used by creature AI on the server.
 * Built once per facility from the shared wall colliders.
 */
export class NavGrid {
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  readonly x0: number;
  readonly z0: number;
  readonly blocked: Uint8Array;

  constructor(
    private readonly world: CollisionWorld,
    bounds: Rect,
    cellSize = 1,
    private readonly agentRadius = 0.55,
  ) {
    this.cellSize = cellSize;
    this.x0 = bounds.x0 + 1;
    this.z0 = bounds.z0 + 1;
    this.cols = Math.max(1, Math.ceil((bounds.x1 - bounds.x0 - 2) / cellSize));
    this.rows = Math.max(1, Math.ceil((bounds.z1 - bounds.z0 - 2) / cellSize));
    this.blocked = new Uint8Array(this.cols * this.rows);
    for (let cz = 0; cz < this.rows; cz++) {
      for (let cx = 0; cx < this.cols; cx++) {
        const { x, z } = this.cellCenter(cx, cz);
        this.blocked[cz * this.cols + cx] = world.blocked(x, z, agentRadius) ? 1 : 0;
      }
    }
  }

  cellCenter(cx: number, cz: number): { x: number; z: number } {
    return {
      x: this.x0 + (cx + 0.5) * this.cellSize,
      z: this.z0 + (cz + 0.5) * this.cellSize,
    };
  }

  toCell(x: number, z: number): { cx: number; cz: number } {
    return {
      cx: Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.x0) / this.cellSize))),
      cz: Math.max(0, Math.min(this.rows - 1, Math.floor((z - this.z0) / this.cellSize))),
    };
  }

  isOpen(cx: number, cz: number): boolean {
    if (cx < 0 || cz < 0 || cx >= this.cols || cz >= this.rows) return false;
    return this.blocked[cz * this.cols + cx] === 0;
  }

  nearestOpen(cx: number, cz: number, maxRadius = 8): { cx: number; cz: number } | null {
    if (this.isOpen(cx, cz)) return { cx, cz };
    for (let r = 1; r <= maxRadius; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          if (this.isOpen(cx + dx, cz + dz)) return { cx: cx + dx, cz: cz + dz };
        }
      }
    }
    return null;
  }

  /** A* from world position to world position. Returns smoothed waypoints. */
  findPath(from: Vec3, to: Vec3, maxExpansions = 6000): Vec3[] {
    const fromCell = this.toCell(from.x, from.z);
    const toCell = this.toCell(to.x, to.z);
    const start = this.nearestOpen(fromCell.cx, fromCell.cz);
    const goal = this.nearestOpen(toCell.cx, toCell.cz);
    if (!start || !goal) return [];
    const startIdx = start.cz * this.cols + start.cx;
    const goalIdx = goal.cz * this.cols + goal.cx;
    if (startIdx === goalIdx) return [{ x: to.x, y: 0, z: to.z }];

    const total = this.cols * this.rows;
    const cameFrom = new Int32Array(total).fill(-1);
    const gScore = new Float32Array(total).fill(Infinity);
    const closed = new Uint8Array(total);
    const heap: HeapNode[] = [];
    const push = (idx: number, f: number): void => {
      heap.push({ idx, f });
      let i = heap.length - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        const a = heap[i] as HeapNode;
        const b = heap[parent] as HeapNode;
        if (a.f >= b.f) break;
        heap[i] = b;
        heap[parent] = a;
        i = parent;
      }
    };
    const pop = (): HeapNode | undefined => {
      const top = heap[0];
      const last = heap.pop();
      if (!top || !last) return top;
      if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let smallest = i;
          if (l < heap.length && (heap[l] as HeapNode).f < (heap[smallest] as HeapNode).f) smallest = l;
          if (r < heap.length && (heap[r] as HeapNode).f < (heap[smallest] as HeapNode).f) smallest = r;
          if (smallest === i) break;
          const tmp = heap[i] as HeapNode;
          heap[i] = heap[smallest] as HeapNode;
          heap[smallest] = tmp;
          i = smallest;
        }
      }
      return top;
    };

    const heuristic = (idx: number): number => {
      const ax = idx % this.cols;
      const az = (idx / this.cols) | 0;
      const dx = Math.abs(ax - goal.cx);
      const dz = Math.abs(az - goal.cz);
      return (dx + dz) * 0.92;
    };

    gScore[startIdx] = 0;
    push(startIdx, heuristic(startIdx));
    let expansions = 0;
    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ] as const;

    while (heap.length > 0 && expansions++ < maxExpansions) {
      const current = pop();
      if (!current) break;
      if (closed[current.idx]) continue;
      if (current.idx === goalIdx) break;
      closed[current.idx] = 1;
      const cx = current.idx % this.cols;
      const cz = (current.idx / this.cols) | 0;
      for (const [dx, dz, cost] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!this.isOpen(nx, nz)) continue;
        if (dx !== 0 && dz !== 0 && (!this.isOpen(cx + dx, cz) || !this.isOpen(cx, cz + dz))) {
          continue;
        }
        const nIdx = nz * this.cols + nx;
        if (closed[nIdx]) continue;
        const tentative = (gScore[current.idx] as number) + cost;
        if (tentative < (gScore[nIdx] as number)) {
          cameFrom[nIdx] = current.idx;
          gScore[nIdx] = tentative;
          push(nIdx, tentative + heuristic(nIdx));
        }
      }
    }

    if (cameFrom[goalIdx] === -1 && goalIdx !== startIdx) return [];
    const cells: number[] = [];
    let cur = goalIdx;
    let guard = 0;
    while (cur !== -1 && guard++ < 4096) {
      cells.push(cur);
      if (cur === startIdx) break;
      cur = cameFrom[cur] as number;
    }
    cells.reverse();
    const path: Vec3[] = [];
    let lastCell = -1;
    for (const idx of cells) {
      // Thin the path: keep every third cell plus the final one.
      if (lastCell === -1 || idx === goalIdx) {
        const cx = idx % this.cols;
        const cz = (idx / this.cols) | 0;
        const w = this.cellCenter(cx, cz);
        path.push({ x: w.x, y: 0, z: w.z });
        lastCell = idx;
      } else if (idx - lastCell >= 3) {
        const cx = idx % this.cols;
        const cz = (idx / this.cols) | 0;
        const w = this.cellCenter(cx, cz);
        path.push({ x: w.x, y: 0, z: w.z });
        lastCell = idx;
      }
    }
    return path;
  }
}
