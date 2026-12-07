// Mapa fechado 60x60 + colisão, linha de visão, raycast e pathfinding (A*).
// Tudo aqui é lógica pura (sem Three.js), usada pelo jogo e pelos bots.

export const HALF = 30;

// x, z, largura, profundidade, altura, tipo
const DEFS = [
  // paredes externas
  [0, -30.5, 62, 1, 4.2, 'wall'], [0, 30.5, 62, 1, 4.2, 'wall'],
  [-30.5, 0, 1, 62, 4.2, 'wall'], [30.5, 0, 1, 62, 4.2, 'wall'],
  // bloco central
  [0, 0, 6, 6, 3.2, 'wall'],
  // paredes de cobertura
  [-14, -8, 8, 1.2, 3.2, 'wall'], [14, 8, 8, 1.2, 3.2, 'wall'],
  [14, -8, 8, 1.2, 3.2, 'wall'], [-14, 8, 8, 1.2, 3.2, 'wall'],
  [-8, -17, 1.2, 8, 3.2, 'wall'], [8, -17, 1.2, 8, 3.2, 'wall'],
  [-8, 17, 1.2, 8, 3.2, 'wall'], [8, 17, 1.2, 8, 3.2, 'wall'],
  [-22, 0, 1.2, 10, 3.2, 'wall'], [22, 0, 1.2, 10, 3.2, 'wall'],
  // caixas
  [-4, -11, 2, 2, 2.2, 'crate'], [4, -11, 2, 2, 2.2, 'crate'],
  [-4, 11, 2, 2, 2.2, 'crate'], [4, 11, 2, 2, 2.2, 'crate'],
  [-18, -21, 3, 3, 2.2, 'crate'], [18, -21, 3, 3, 2.2, 'crate'],
  [-18, 21, 3, 3, 2.2, 'crate'], [18, 21, 3, 3, 2.2, 'crate'],
  [0, -19, 4, 1, 2.2, 'crate'], [0, 19, 4, 1, 2.2, 'crate'],
  [-12, 0, 2, 2, 2.2, 'crate'], [12, 0, 2, 2, 2.2, 'crate'],
];

export const COLS = DEFS.map(([x, z, w, d, h, kind]) => ({
  x, z, w, d, h, kind,
  minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2,
}));

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function hitsCircle(x, z, r) {
  for (const c of COLS) {
    const cx = clamp(x, c.minX, c.maxX), cz = clamp(z, c.minZ, c.maxZ);
    if ((x - cx) * (x - cx) + (z - cz) * (z - cz) < r * r) return true;
  }
  return false;
}
export const blockedPoint = (x, z, r = 0.4) => hitsCircle(x, z, r);

// ---------- movimento com colisão (círculo contra caixas) ----------
function resolve(p, r) {
  for (const c of COLS) {
    const cx = clamp(p.x, c.minX, c.maxX), cz = clamp(p.z, c.minZ, c.maxZ);
    const ox = p.x - cx, oz = p.z - cz, d2 = ox * ox + oz * oz;
    if (d2 < r * r) {
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2), k = (r - d) / d;
        p.x += ox * k; p.z += oz * k;
      } else {
        const l = p.x - c.minX, rr = c.maxX - p.x, t = p.z - c.minZ, b = c.maxZ - p.z;
        const m = Math.min(l, rr, t, b);
        if (m === l) p.x = c.minX - r; else if (m === rr) p.x = c.maxX + r;
        else if (m === t) p.z = c.minZ - r; else p.z = c.maxZ + r;
      }
    }
  }
}
export function moveCircle(p, dx, dz, r = 0.4) {
  p.x += dx; resolve(p, r);
  p.z += dz; resolve(p, r);
  p.x = clamp(p.x, -HALF + r, HALF - r);
  p.z = clamp(p.z, -HALF + r, HALF - r);
}

// ---------- linha de visão 2D (paredes/caixas bloqueiam) ----------
function segHitsRect(x0, z0, x1, z1, c) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dz = z1 - z0;
  const p = [-dx, dx, -dz, dz];
  const q = [x0 - c.minX, c.maxX - x0, z0 - c.minZ, c.maxZ - z0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; }
    else {
      const r = q[i] / p[i];
      if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return true;
}
export function lineOfSight(x0, z0, x1, z1) {
  for (const c of COLS) if (segHitsRect(x0, z0, x1, z1, c)) return false;
  return true;
}

// ---------- raycast 3D ----------
export function rayBox(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ) {
  let tmin = 0, tmax = Infinity;
  const o = [ox, oy, oz], d = [dx, dy, dz], mn = [minX, minY, minZ], mx = [maxX, maxY, maxZ];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return -1; }
    else {
      let t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}
// distância até a primeira parede/chão/teto (máx. 'max')
export function rayWall(o, d, max = 100) {
  let best = max;
  for (const c of COLS) {
    const t = rayBox(o.x, o.y, o.z, d.x, d.y, d.z, c.minX, 0, c.minZ, c.maxX, c.h, c.maxZ);
    if (t >= 0 && t < best) best = t;
  }
  if (d.y < -1e-6) { const t = -o.y / d.y; if (t > 0 && t < best) best = t; }
  if (d.y > 1e-6) { const t = (4.2 - o.y) / d.y; if (t > 0 && t < best) best = t; }
  return best;
}

// ---------- grade de navegação + A* ----------
const N = 60, OFF = 30;
const grid = new Uint8Array(N * N);
const cellOf = v => Math.floor(v + OFF);
const center = i => i - OFF + 0.5;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) grid[j * N + i] = hitsCircle(center(i), center(j), 0.55) ? 1 : 0;

const isBlockedCell = (i, j) => i < 0 || j < 0 || i >= N || j >= N || grid[j * N + i] === 1;

function nearestFree(i, j) {
  if (!isBlockedCell(i, j)) return [i, j];
  for (let r = 1; r < 7; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++)
        if (Math.max(Math.abs(di), Math.abs(dj)) === r && !isBlockedCell(i + di, j + dj)) return [i + di, j + dj];
  return null;
}

function lineFree(x0, z0, x1, z1) {
  const len = Math.hypot(x1 - x0, z1 - z0), steps = Math.max(1, Math.ceil(len / 0.35));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    if (isBlockedCell(cellOf(x0 + (x1 - x0) * t), cellOf(z0 + (z1 - z0) * t))) return false;
  }
  return true;
}

class Heap {
  constructor() { this.a = []; this.p = []; }
  get size() { return this.a.length; }
  swap(i, j) { let t = this.a[i]; this.a[i] = this.a[j]; this.a[j] = t; t = this.p[i]; this.p[i] = this.p[j]; this.p[j] = t; }
  push(v, pr) {
    let i = this.a.length; this.a.push(v); this.p.push(pr);
    while (i > 0) { const par = (i - 1) >> 1; if (this.p[par] <= this.p[i]) break; this.swap(i, par); i = par; }
  }
  pop() {
    const top = this.a[0], lv = this.a.pop(), lp = this.p.pop();
    if (this.a.length) {
      this.a[0] = lv; this.p[0] = lp;
      let i = 0; const n = this.a.length;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < n && this.p[l] < this.p[m]) m = l;
        if (r < n && this.p[r] < this.p[m]) m = r;
        if (m === i) break;
        this.swap(i, m); i = m;
      }
    }
    return top;
  }
}

export function findPath(x0, z0, x1, z1) {
  const s = nearestFree(cellOf(x0), cellOf(z0)), g = nearestFree(cellOf(x1), cellOf(z1));
  if (!s || !g) return null;
  const si = s[1] * N + s[0], gi = g[1] * N + g[0];
  const gi_i = g[0], gi_j = g[1];
  const h = n => { const dx = Math.abs((n % N) - gi_i), dz = Math.abs(((n / N) | 0) - gi_j); return dx + dz + (1.414 - 2) * Math.min(dx, dz); };
  const gS = new Float32Array(N * N).fill(1e9), came = new Int32Array(N * N).fill(-1), closed = new Uint8Array(N * N);
  const heap = new Heap(); gS[si] = 0; heap.push(si, h(si));
  while (heap.size) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === gi) break;
    const ci = cur % N, cj = (cur / N) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ci + di, nj = cj + dj;
      if (isBlockedCell(ni, nj)) continue;
      const n = nj * N + ni;
      if (closed[n]) continue;
      if (di && dj && (isBlockedCell(ni, cj) || isBlockedCell(ci, nj))) continue;
      const cost = gS[cur] + (di && dj ? 1.414 : 1);
      if (cost < gS[n]) { gS[n] = cost; came[n] = cur; heap.push(n, cost + h(n)); }
    }
  }
  if (gi !== si && came[gi] < 0) return null;
  const pts = [];
  for (let c = gi; c !== -1; c = came[c]) pts.push({ x: center(c % N), z: center((c / N) | 0) });
  pts.reverse();
  // suaviza o caminho (pula pontos intermediários quando há linha livre)
  const out = []; let idx = 0;
  while (idx < pts.length - 1) {
    let j = pts.length - 1;
    while (j > idx + 1 && !lineFree(pts[idx].x, pts[idx].z, pts[j].x, pts[j].z)) j--;
    out.push(pts[j]); idx = j;
  }
  return out;
}

export function randomPoint(zmin = -27, zmax = 27) {
  for (let k = 0; k < 60; k++) {
    const x = -27 + Math.random() * 54, z = zmin + Math.random() * (zmax - zmin);
    if (!isBlockedCell(cellOf(x), cellOf(z))) return { x, z };
  }
  return { x: -26, z: 0 };
}
