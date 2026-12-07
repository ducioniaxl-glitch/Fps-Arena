// Geometria procedural: junta caixas/esferas/cilindros em UMA malha com cores por vértice.
// Isso corta draw calls (um soldado inteiro vira ~6 malhas em vez de ~20) e não depende do Three.js,
// exceto na última linha (toGeometry), então dá para testar a geometria em Node.

const TAU = Math.PI * 2;
const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));  // sRGB -> linear

export const shade = (hex, k) => {
  const r = Math.min(255, ((hex >> 16) & 255) * k), g = Math.min(255, ((hex >> 8) & 255) * k), b = Math.min(255, (hex & 255) * k);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
};

export class Mesher {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; this.useColor = false; this.useUV = false; }

  _emit(pos, nor, idx, col, uv, tf) {
    const base = this.p.length / 3;
    for (let k = 0; k < pos.length; k += 3) {
      const o = tf ? tf(pos[k], pos[k + 1], pos[k + 2], false) : [pos[k], pos[k + 1], pos[k + 2]];
      this.p.push(o[0], o[1], o[2]);
      const nn = tf ? tf(nor[k], nor[k + 1], nor[k + 2], true) : [nor[k], nor[k + 1], nor[k + 2]];
      this.n.push(nn[0], nn[1], nn[2]);
    }
    if (col != null) {
      this.useColor = true;
      const r = lin(((col >> 16) & 255) / 255), g = lin(((col >> 8) & 255) / 255), b = lin((col & 255) / 255);
      for (let k = 0; k < pos.length; k += 3) this.c.push(r, g, b);
    }
    if (uv) { this.useUV = true; for (const v of uv) this.u.push(v); }
    for (const i of idx) this.i.push(base + i);
    return this;
  }

  // caixa centrada em (x,y,z). tile>0 gera UV em metros/tile (textura repete a cada 'tile' metros)
  box(w, h, d, x, y, z, col = null, tile = 0) {
    const faces = [ // normal, tangente(u), bitangente(v), dimensões [n,t,b]
      [[1, 0, 0], [0, 0, -1], [0, 1, 0], [w, d, h]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], [w, d, h]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1], [h, w, d]], [[0, -1, 0], [1, 0, 0], [0, 0, 1], [h, w, d]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0], [d, w, h]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], [d, w, h]],
    ];
    const pos = [], nor = [], idx = [], uv = tile > 0 ? [] : null;
    for (const [n, t, b, [dn, dt, db]] of faces) {
      const o = pos.length / 3, hn = dn / 2, ht = dt / 2, hb = db / 2;
      for (const [s, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(x + n[0] * hn + t[0] * ht * s + b[0] * hb * q, y + n[1] * hn + t[1] * ht * s + b[1] * hb * q, z + n[2] * hn + t[2] * ht * s + b[2] * hb * q);
        nor.push(n[0], n[1], n[2]);
        if (uv) uv.push((s * 0.5 + 0.5) * dt / tile, (q * 0.5 + 0.5) * db / tile);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    return this._emit(pos, nor, idx, col, uv);
  }

  // esfera (ou calota, com theta < PI) com escala por eixo
  sphere(r, x, y, z, col, o = {}) {
    const { sx = 1, sy = 1, sz = 1, seg = 10, rings = 8, theta = Math.PI } = o;
    const pos = [], nor = [], idx = [];
    for (let j = 0; j <= rings; j++) {
      const ph = theta * j / rings;
      for (let i = 0; i <= seg; i++) {
        const a = TAU * i / seg, nx = Math.sin(ph) * Math.cos(a), ny = Math.cos(ph), nz = Math.sin(ph) * Math.sin(a);
        pos.push(x + r * sx * nx, y + r * sy * ny, z + r * sz * nz);
        const ax = nx / sx, ay = ny / sy, az = nz / sz, l = Math.hypot(ax, ay, az) || 1;
        nor.push(ax / l, ay / l, az / l);
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + seg + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return this._emit(pos, nor, idx, col, null);
  }

  _cyl(r1, r2, h, seg) { // eixo Y, centrado na origem; r1 embaixo, r2 em cima
    const pos = [], nor = [], idx = [], slope = (r1 - r2) / h, nl = Math.hypot(1, slope);
    for (let i = 0; i <= seg; i++) {
      const a = TAU * i / seg, c = Math.cos(a), s = Math.sin(a);
      pos.push(r1 * c, -h / 2, r1 * s); nor.push(c / nl, slope / nl, s / nl);
      pos.push(r2 * c, h / 2, r2 * s); nor.push(c / nl, slope / nl, s / nl);
    }
    for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    for (const [yy, rr, ny] of [[-h / 2, r1, -1], [h / 2, r2, 1]]) {
      const c0 = pos.length / 3; pos.push(0, yy, 0); nor.push(0, ny, 0);
      for (let i = 0; i <= seg; i++) { const a = TAU * i / seg; pos.push(rr * Math.cos(a), yy, rr * Math.sin(a)); nor.push(0, ny, 0); }
      for (let i = 0; i < seg; i++) ny > 0 ? idx.push(c0, c0 + 2 + i, c0 + 1 + i) : idx.push(c0, c0 + 1 + i, c0 + 2 + i);
    }
    return { pos, nor, idx };
  }

  cyl(r1, r2, h, x, y, z, col, seg = 8) {
    const g = this._cyl(r1, r2, h, seg);
    return this._emit(g.pos, g.nor, g.idx, col, null, (px, py, pz, isN) => (isN ? [px, py, pz] : [px + x, py + y, pz + z]));
  }

  // cilindro de A até B (braços e pernas)
  limb(A, B, r1, r2, col, seg = 7) {
    const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], L = Math.hypot(dx, dy, dz);
    if (L < 1e-6) return this;
    const v = [dx / L, dy / L, dz / L], hp = Math.abs(v[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let u = [hp[1] * v[2] - hp[2] * v[1], hp[2] * v[0] - hp[0] * v[2], hp[0] * v[1] - hp[1] * v[0]];
    const ul = Math.hypot(...u); u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, mz = (A[2] + B[2]) / 2;
    const g = this._cyl(r1, r2, L, seg);
    // base (u, v, w) com u×v = w -> rotação pura (mantém o sentido das faces)
    return this._emit(g.pos, g.nor, g.idx, col, null, (px, py, pz, isN) => {
      const X = u[0] * px + v[0] * py + w[0] * pz, Y = u[1] * px + v[1] * py + w[1] * pz, Z = u[2] * px + v[2] * py + w[2] * pz;
      return isN ? [X, Y, Z] : [X + mx, Y + my, Z + mz];
    });
  }

  toGeometry(THREE) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    if (this.useColor) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.useUV) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    return g;
  }
}

// ---------------- soldados ----------------
export const SKINS = [0xe0b48f, 0xc68c63, 0x8d5a3b, 0x5e3b27];
export const HELMETS = [0x2d3340, 0x39463a, 0x4a4234, 0x232a38];
export const HIP = 0.92;           // altura do quadril (em pé)
export const THIGH = 0.44;         // comprimento da coxa (pivô do joelho)
export const HOLD = [0.1, 0.4, -0.35]; // posição da arma no tronco (em relação ao quadril)
const PANTS = 0x2c313c, SHIRT = 0x2a2e38, BOOT = 0x15171c, GLOVE = 0x1b1e25, GEAR = 0x20242c;

export const isShort = w => w.id === 'falcao' || w.id === 'trovao' || w.id === 'vespa';

// tronco + cabeça + braços (tudo relativo ao quadril; frente = -z). pose 'short' = duas mãos na pistola
export function upperMesh({ teamCol, skin, helm, pose }) {
  const m = new Mesher(), vest = shade(teamCol, 0.78), plate = shade(teamCol, 0.5);
  m.box(0.34, 0.14, 0.22, 0, 0, 0, PANTS);                          // pelve
  m.box(0.37, 0.05, 0.25, 0, 0.09, 0, BOOT);                        // cinto
  m.box(0.09, 0.1, 0.06, -0.17, 0.03, -0.13, GEAR); m.box(0.09, 0.1, 0.06, 0.17, 0.03, -0.13, GEAR);
  m.box(0.42, 0.42, 0.24, 0, 0.33, 0, SHIRT);                       // torso
  m.box(0.47, 0.33, 0.3, 0, 0.37, 0, vest);                         // colete
  m.box(0.28, 0.19, 0.04, 0, 0.42, -0.17, plate);                   // placa frontal
  m.box(0.08, 0.1, 0.05, -0.1, 0.27, -0.17, GEAR); m.box(0.08, 0.1, 0.05, 0.1, 0.27, -0.17, GEAR); // carregadores
  m.sphere(0.095, -0.26, 0.53, 0, vest, { seg: 8, rings: 6 }); m.sphere(0.095, 0.26, 0.53, 0, vest, { seg: 8, rings: 6 }); // ombros
  m.cyl(0.05, 0.055, 0.09, 0, 0.6, 0, skin, 6);                     // pescoço
  m.sphere(0.12, 0, 0.74, 0, skin, { sy: 1.1, seg: 10, rings: 8 }); // cabeça
  m.box(0.2, 0.05, 0.04, 0, 0.76, -0.115, 0x66e0ff);                // óculos
  m.sphere(0.145, 0, 0.775, 0, helm, { sy: 0.95, seg: 10, rings: 6, theta: Math.PI * 0.56 }); // capacete
  m.box(0.31, 0.025, 0.3, 0, 0.735, 0.0, shade(helm, 0.8));         // aba
  m.box(0.32, 0.36, 0.14, 0, 0.36, 0.22, 0x1a1d24); m.box(0.2, 0.1, 0.1, 0, 0.58, 0.22, 0x23272f); // mochila

  const RS = [0.27, 0.51, 0], RE = [0.27, 0.31, -0.14], RH = [0.11, 0.33, -0.3];
  const LS = [-0.27, 0.51, 0], LE = pose === 'short' ? [-0.18, 0.3, -0.18] : [-0.2, 0.3, -0.22], LH = pose === 'short' ? [0.09, 0.34, -0.32] : [0.05, 0.38, -0.58];
  for (const [S, E, H] of [[RS, RE, RH], [LS, LE, LH]]) {
    m.limb(S, E, 0.058, 0.05, SHIRT); m.sphere(0.05, E[0], E[1], E[2], SHIRT, { seg: 6, rings: 4 });
    m.limb(E, H, 0.05, 0.045, SHIRT); m.sphere(0.052, H[0], H[1], H[2], GLOVE, { seg: 6, rings: 4 });
  }
  return m;
}

export function thighMesh() {   // pivô no quadril, desce no eixo -y
  const m = new Mesher();
  m.sphere(0.09, 0, 0, 0, PANTS, { seg: 6, rings: 4 });
  m.limb([0, 0, 0], [0, -THIGH, 0], 0.088, 0.07, PANTS);
  return m;
}
export function shinMesh(teamCol) { // pivô no joelho
  const m = new Mesher();
  m.sphere(0.078, 0, 0, -0.025, shade(teamCol, 0.5), { seg: 6, rings: 4 });   // joelheira
  m.limb([0, 0, 0], [0, -0.4, 0], 0.066, 0.056, PANTS);
  m.box(0.13, 0.1, 0.27, 0, -0.43, -0.05, BOOT);                            // bota
  return m;
}

const PART_COL = { M: 0x2f333c, B: 0x14161a, W: 0x6a4527, G: 0x9aa1ad };
export function heldMesh(w) {   // arma na mão do soldado (cores por vértice, sem materiais extras)
  const m = new Mesher(), hot = shade(w.color, 1.15);
  for (const [x, y, z, pw, ph, pd, k] of w.parts) m.box(pw, ph, pd, x, y, z, k === 'A' ? w.color : k === 'E' ? hot : PART_COL[k]);
  return m;
}
