// Motor do jogo: render 3D (Three.js), jogador, armas, tiros, times, bots, rede e HUD.
import * as THREE from 'three';
import * as M from './map.js';
import { Bot } from './bots.js';
import { Net } from './net.js';
import { TEAM_SIZE, NET_HZ, TARGET_SCORE, RESPAWN_S } from './config.js';
import { sfx } from './audio.js';
import { WEAPONS, DEFAULT_WEAPON, weaponById } from './weapons.js';

const $ = id => document.getElementById(id);
const T = () => performance.now() / 1000;
const TEAM_COL = [0x3b82f6, 0xef4444];
const TEAM_NAME = ['AZUL', 'VERMELHO'];
const SPAWN_Z = [26, -26];           // time 0 nasce em +z, time 1 em -z
const BOT_NAMES = ['Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'];
const r2 = v => Math.round(v * 100) / 100;
const angd = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };

// ---- ajustes gráficos (mexa aqui se achar escuro/claro demais) ----
const GFX = { exposure: 1.15, hemi: 2.4, sun: 2.6, lamp: 40, envIntensity: 0.5 };
const FOV = 75;
const QUALITY = {
  high: { shadow: 2048, pr: 1.75, dust: true },
  mid: { shadow: 1024, pr: 1.25, dust: false },
  low: { shadow: 0, pr: 1, dust: false },
};

// arma "genérica" dos bots (a IA já é calibrada para esse dano)
const BOT_W = { id: 'bot', name: 'Bot', dmg: 9, head: 2, pellets: 1, range: 1e9, fall: 1, minMul: 1, tracer: 0xffe9a0, tw: 1, snd: {} };
const BOT_LOOKS = ['vibora', 'lince', 'tita', 'centuriao', 'colosso', 'marreta'];

let canvas, renderer, scene, camera, gun, gunModel, flash, sun, dust, mLight;
const actors = new Map();
let me = null, net = null, sess = null, sbRef = null, begun = false;
let bots = [];
let humans = [0, 0];
let isHost = true, hostId = null;
let scores = [0, 0];
let phase = 'play', phaseEnd = 0;
const tracers = [];
const keys = {};
let firing = false, fireEdge = false, aiming = false, locked = false;
let wp = weaponById(DEFAULT_WEAPON), selId = wp.id, pendingId = null, quality = 'high';
let ammo = 30, reloadT = 0, fireCd = 0, drawT = 0, flashT = 0, mLightT = 0, fastUntil = 0, gunKick = 0, bloom = 0, aimK = 0, scopeOn = false;
let dmgA = 0, hmA = 0;
let netAcc = 0, idleSince = T(), lastT = T(), hudAcc = 0, boardAcc = 0;
let stats = { k: 0, d: 0 };

// ======================= INIT / MUNDO =======================
export function init(c) {
  canvas = c;
  wp = weaponById(ls('arena.weapon')); selId = wp.id; ammo = wp.mag;
  quality = QUALITY[ls('arena.gfx')] ? ls('arena.gfx') : 'high';

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = GFX.exposure;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f1a);
  scene.fog = new THREE.Fog(0x0b0f1a, 20, 85);
  camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 130);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x3a3f55, GFX.hemi));
  sun = new THREE.DirectionalLight(0xfff1dc, GFX.sun);
  sun.position.set(14, 30, 8); sun.target.position.set(0, 0, 0);
  sun.shadow.camera.left = -36; sun.shadow.camera.right = 36; sun.shadow.camera.top = 36; sun.shadow.camera.bottom = -36;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 70;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
    const l = new THREE.PointLight(0xdbe6ff, GFX.lamp, 28, 2); l.position.set(x, 3.6, z); scene.add(l);
  }

  buildEnv(); buildWorld(); buildViewmodel(); buildFX(); makeBots();
  applyQuality();
  addEventListener('resize', resize);
  setupInput();
  setInterval(idleCheck, 5000);
  requestAnimationFrame(loop);
}

function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }

export const getQuality = () => quality;
export function setQuality(q) {
  if (!QUALITY[q]) return;
  quality = q; lsSet('arena.gfx', q); applyQuality();
}
function applyQuality() {
  const Q = QUALITY[quality];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pr));
  renderer.shadowMap.enabled = Q.shadow > 0;
  sun.castShadow = Q.shadow > 0;
  if (Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  if (dust) dust.visible = Q.dust;
  scene.traverse(o => { const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true; });
  resize();
}

// ---- texturas procedurais ----
function canvasTex(w, h, draw, color = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
function tiled(tex, rx, ry) { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return t; }
function speckle(g, w, h, n, a) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${Math.random() * a})` : `rgba(255,255,255,${Math.random() * a * 0.6})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
function blotches(g, w, h, n, a) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 40, gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
const bolt = (g, x, y, r = 4) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };

function makeTextures() {
  const floor = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a5160'; g.fillRect(0, 0, w, h); speckle(g, w, h, 2200, 0.1); blotches(g, w, h, 10, 0.18);
    g.strokeStyle = '#1b1f28'; g.lineWidth = 5; g.strokeRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 2; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#262b35'; for (const [x, y] of [[16, 16], [w - 16, 16], [16, h - 16], [w - 16, h - 16]]) bolt(g, x, y);
  });
  const floorB = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#999'; g.fillRect(0, 0, w, h); speckle(g, w, h, 1800, 0.25);
    g.strokeStyle = '#202020'; g.lineWidth = 7; g.strokeRect(0, 0, w, h);
    g.fillStyle = '#ccc'; for (const [x, y] of [[16, 16], [w - 16, 16], [16, h - 16], [w - 16, h - 16]]) bolt(g, x, y);
  }, false);

  const wall = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#808a9b'; g.fillRect(0, 0, w, h);
    for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) {
      const x = px * 128, y = py * 128, gr = g.createLinearGradient(x, y, x, y + 128);
      gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(0,0,0,.14)');
      g.fillStyle = gr; g.fillRect(x, y, 128, 128);
      g.strokeStyle = '#4a5160'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, 124, 124);
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1.5; g.strokeRect(x + 9, y + 9, 110, 110);
      g.fillStyle = '#3d4350'; for (const [bx, by] of [[16, 16], [112, 16], [16, 112], [112, 112]]) bolt(g, x + bx, y + by, 3.5);
    }
    for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h * 0.6, 2 + Math.random() * 3, 40 + Math.random() * 110); }
    speckle(g, w, h, 1200, 0.08);
  });
  const wallB = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#999'; g.fillRect(0, 0, w, h);
    for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) {
      const x = px * 128, y = py * 128;
      g.strokeStyle = '#1e1e1e'; g.lineWidth = 6; g.strokeRect(x + 2, y + 2, 124, 124);
      g.fillStyle = '#e0e0e0'; for (const [bx, by] of [[16, 16], [112, 16], [16, 112], [112, 112]]) bolt(g, x + bx, y + by, 4);
    }
  }, false);

  const crate = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#a9763f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.05)'; g.fillRect(i * 32, 0, 32, h); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(i * 32, 0, 2, h); }
    for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(60,30,10,${Math.random() * 0.18})`; g.lineWidth = 1; const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 6, y + 20 + Math.random() * 50); g.stroke(); }
    g.strokeStyle = '#6a4522'; g.lineWidth = 14; g.beginPath(); g.moveTo(20, 20); g.lineTo(w - 20, h - 20); g.moveTo(w - 20, 20); g.lineTo(20, h - 20); g.stroke();
    g.strokeStyle = '#363b46'; g.lineWidth = 20; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#9aa1ad'; for (const [x, y] of [[10, 10], [w - 10, 10], [10, h - 10], [w - 10, h - 10]]) bolt(g, x, y, 5);
  });
  const crateB = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#888'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { g.fillStyle = '#333'; g.fillRect(i * 32, 0, 3, h); }
    g.strokeStyle = '#555'; g.lineWidth = 14; g.beginPath(); g.moveTo(20, 20); g.lineTo(w - 20, h - 20); g.moveTo(w - 20, 20); g.lineTo(20, h - 20); g.stroke();
    g.strokeStyle = '#d8d8d8'; g.lineWidth = 20; g.strokeRect(10, 10, w - 20, h - 20);
  }, false);

  const hazard = canvasTex(128, 32, (g, w, h) => {
    g.fillStyle = '#e8b923'; g.fillRect(0, 0, w, h); g.fillStyle = '#16181d';
    for (let x = -h; x < w + h; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, h); g.lineTo(x + 16 + h, 0); g.lineTo(x + h, 0); g.fill(); }
    speckle(g, w, h, 150, 0.25);
  });
  const ceil = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#1a2030'; g.fillRect(0, 0, w, h); speckle(g, w, h, 500, 0.12);
    g.strokeStyle = '#0c0f17'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 10);
  });
  return { floor, floorB, wall, wallB, crate, crateB, hazard, ceil };
}

function pbr(map, bump, o = {}) {
  return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: o.bs ?? 1.5, roughness: o.r ?? 0.8, metalness: o.m ?? 0.2, envMapIntensity: GFX.envIntensity });
}

// mapa de reflexo procedural (sem arquivo externo): faz o metal das armas e das paredes brilhar de verdade
function buildEnv() {
  const es = new THREE.Scene();
  es.background = new THREE.Color(0x1b2233);
  const panel = (x, y, z, w, h, d, c) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: c }));
    m.position.set(x, y, z); es.add(m);
  };
  panel(0, 12, 0, 14, 0.5, 14, new THREE.Color(0xfff2df).multiplyScalar(9));
  panel(-14, 3, 0, 0.5, 6, 10, new THREE.Color(0x4d7dff).multiplyScalar(4));
  panel(14, 3, 0, 0.5, 6, 10, new THREE.Color(0xff5a4d).multiplyScalar(4));
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(es, 0.03).texture;
  pm.dispose();
}

function buildWorld() {
  const X = makeTextures();

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(62, 62), pbr(tiled(X.floor, 31, 31), tiled(X.floorB, 31, 31), { r: 0.7, m: 0.25, bs: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(62, 62), pbr(tiled(X.ceil, 15, 15), null, { r: 0.9, m: 0.1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = 4.2; scene.add(ceil);

  // painéis de luz no teto
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff1d8 });
  for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11], [0, -24], [0, 24], [-24, 0], [24, 0]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.2), lampMat);
    p.rotation.x = Math.PI / 2; p.position.set(x, 4.19, z); scene.add(p);
  }

  // zonas de spawn
  for (let t = 0; t < 2; t++) {
    const col = '#' + TEAM_COL[t].toString(16).padStart(6, '0');
    const tex = canvasTex(512, 102, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = col; g.globalAlpha = 0.16;
      for (let x = -h; x < w; x += 34) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 14, h); g.lineTo(x + 14 + h, 0); g.lineTo(x + h, 0); g.fill(); }
      g.globalAlpha = 0.8; g.strokeStyle = col; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(30, 6), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    p.rotation.x = -Math.PI / 2; p.position.set(0, 0.02, SPAWN_Z[t]); scene.add(p);
  }

  // rodapé de aviso + faixa de neon nas paredes externas
  const hz = (w, d) => new THREE.MeshStandardMaterial({ map: tiled(X.hazard, Math.max(w, d) / 1.5, 1), roughness: 0.6, metalness: 0.2 });
  const trim = (w, h, d, x, y, z, mat, cast = false) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  trim(60, 0.3, 0.12, 0, 0.15, -29.94, hz(60, 0.12)); trim(60, 0.3, 0.12, 0, 0.15, 29.94, hz(60, 0.12));
  trim(0.12, 0.3, 60, -29.94, 0.15, 0, hz(60, 0.12)); trim(0.12, 0.3, 60, 29.94, 0.15, 0, hz(60, 0.12));
  const neon = c => new THREE.MeshBasicMaterial({ color: c });
  trim(60, 0.07, 0.07, 0, 3.85, 29.95, neon(TEAM_COL[0])); trim(60, 0.07, 0.07, 0, 3.85, -29.95, neon(TEAM_COL[1]));
  trim(0.07, 0.07, 60, -29.95, 3.85, 0, neon(0x9fb0d6)); trim(0.07, 0.07, 60, 29.95, 3.85, 0, neon(0x9fb0d6));

  // obstáculos
  for (const c of M.COLS) {
    let mat;
    if (c.kind === 'crate') mat = pbr(tiled(X.crate, 1, 1), tiled(X.crateB, 1, 1), { r: 0.85, m: 0.05, bs: 2 });
    else mat = pbr(tiled(X.wall, Math.max(c.w, c.d) / 3, c.h / 3), tiled(X.wallB, Math.max(c.w, c.d) / 3, c.h / 3), { r: 0.6, m: 0.45, bs: 1.5 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), mat);
    m.position.set(c.x, c.h / 2, c.z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    // faixa luminosa no topo das paredes internas (azul do lado azul, vermelha do lado vermelho)
    if (c.kind === 'wall' && Math.abs(c.x) < 29 && Math.abs(c.z) < 29) {
      const col = c.z > 3 ? TEAM_COL[0] : c.z < -3 ? TEAM_COL[1] : 0x9fb0d6;
      trim(c.w + 0.02, 0.05, c.d + 0.02, c.x, c.h + 0.025, c.z, neon(col));
    }
  }
}

// partículas (faíscas/sangue), poeira no ar e luz de clarão
const PN = 192;
let pPos, pCol, pBase, pVel, pLife, pMax, pGeo, pHead = 0, pDirty = false;
const trGeo = new THREE.BoxGeometry(1, 1, 1); trGeo.translate(0, 0, 0.5);

function buildFX() {
  pPos = new Float32Array(PN * 3); pCol = new Float32Array(PN * 3); pBase = new Float32Array(PN * 3);
  pVel = new Float32Array(PN * 3); pLife = new Float32Array(PN); pMax = new Float32Array(PN).fill(1);
  for (let i = 0; i < PN; i++) pPos[i * 3 + 1] = -999;
  pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
  const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false; scene.add(pts);

  const n = 220, dp = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { dp[i * 3] = (Math.random() * 2 - 1) * 29; dp[i * 3 + 1] = 0.3 + Math.random() * 3.6; dp[i * 3 + 2] = (Math.random() * 2 - 1) * 29; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xbfd0ff, size: 0.05, transparent: true, opacity: 0.3, depthWrite: false }));
  dust.frustumCulled = false; scene.add(dust);

  mLight = new THREE.PointLight(0xffc680, 0, 16, 2); scene.add(mLight);
}

function burst(x, y, z, n, r, g, b, speed, life) {
  for (let k = 0; k < n; k++) {
    const i = pHead = (pHead + 1) % PN, j = i * 3;
    pPos[j] = x; pPos[j + 1] = y; pPos[j + 2] = z;
    pVel[j] = (Math.random() - 0.5) * speed; pVel[j + 1] = Math.random() * speed * 0.8; pVel[j + 2] = (Math.random() - 0.5) * speed;
    pBase[j] = r; pBase[j + 1] = g; pBase[j + 2] = b;
    pLife[i] = pMax[i] = life * (0.6 + Math.random() * 0.6);
  }
  pDirty = true;
}
function updateFX(dt, now) {
  if (pDirty) {
    let any = false;
    for (let i = 0; i < PN; i++) {
      if (pLife[i] <= 0) continue;
      const j = i * 3; pLife[i] -= dt; any = true;
      if (pLife[i] <= 0) { pPos[j + 1] = -999; pCol[j] = pCol[j + 1] = pCol[j + 2] = 0; continue; }
      pVel[j + 1] -= 9 * dt;
      pPos[j] += pVel[j] * dt; pPos[j + 1] += pVel[j + 1] * dt; pPos[j + 2] += pVel[j + 2] * dt;
      const k = pLife[i] / pMax[i];
      pCol[j] = pBase[j] * k; pCol[j + 1] = pBase[j + 1] * k; pCol[j + 2] = pBase[j + 2] * k;
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
    pDirty = any;
  }
  if (dust.visible) { dust.position.y = Math.sin(now * 0.25) * 0.2; dust.rotation.y = now * 0.012; }
  mLightT -= dt; mLight.intensity = mLightT > 0 ? 38 : 0;
}

function impact(o, d, h) {
  if (h.t >= 99) return;
  const t = h.t - 0.04, x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
  if (me && Math.hypot(x - me.pos.x, z - me.pos.z) > 45) return;
  if (h.actor) burst(x, y, z, 7, 0.9, 0.12, 0.1, 2.2, 0.35);
  else burst(x, y, z, 5, 1, 0.72, 0.3, 3, 0.22);
}

// ======================= ARMAS (modelos) =======================
const GM = {
  M: new THREE.MeshStandardMaterial({ color: 0x2f333c, metalness: 0.75, roughness: 0.38, envMapIntensity: 0.9 }),
  B: new THREE.MeshStandardMaterial({ color: 0x14161a, metalness: 0.4, roughness: 0.55, envMapIntensity: 0.7 }),
  W: new THREE.MeshStandardMaterial({ color: 0x6a4527, metalness: 0, roughness: 0.75, envMapIntensity: 0.4 }),
  G: new THREE.MeshStandardMaterial({ color: 0x9aa1ad, metalness: 0.9, roughness: 0.28, envMapIntensity: 1 }),
};
const accMat = {}, glowMat = {}, boxGeo = {};
function gunMat(m, w) {
  if (m === 'A') return accMat[w.id] || (accMat[w.id] = new THREE.MeshStandardMaterial({ color: w.color, metalness: 0.35, roughness: 0.45, envMapIntensity: 0.8 }));
  if (m === 'E') return glowMat[w.id] || (glowMat[w.id] = new THREE.MeshBasicMaterial({ color: new THREE.Color(w.color).lerp(new THREE.Color(0xffffff), 0.35) }));
  return GM[m];
}
function gunMesh(w) {
  const g = new THREE.Group();
  for (const [x, y, z, pw, ph, pd, m] of w.parts) {
    const k = `${pw},${ph},${pd}`;
    const mesh = new THREE.Mesh(boxGeo[k] || (boxGeo[k] = new THREE.BoxGeometry(pw, ph, pd)), gunMat(m, w));
    mesh.position.set(x, y, z); g.add(mesh);
  }
  return g;
}

function flashTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,235,1)'); gr.addColorStop(0.25, 'rgba(255,205,120,.85)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function buildViewmodel() {
  gun = new THREE.Group();
  flash = new THREE.Group();
  const fm = new THREE.MeshBasicMaterial({ map: flashTex(), transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), fm), p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), fm);
  p2.rotation.y = Math.PI / 2; p1.renderOrder = p2.renderOrder = 999;
  flash.add(p1, p2); flash.visible = false; gun.add(flash);
  gun.position.set(0.2, -0.22, -0.35); camera.add(gun);
  setViewGun();
}
function setViewGun() {
  if (gunModel) gun.remove(gunModel);
  gunModel = gunMesh(wp); gun.add(gunModel);
  flash.position.set(0, 0.03, wp.muz - 0.05);
  flash.scale.setScalar(wp.pellets > 1 ? 1.5 : wp.id === 'fantasma' ? 1.5 : 1);
}

// ======================= LOADOUT =======================
export const getLoadout = () => selId;
export const activeWeapon = () => (begun ? wp.id : null);
// Escolhe a arma. Antes da partida vale já ao entrar; durante a partida vale no próximo respawn.
export function setLoadout(id) {
  const w = weaponById(id); selId = w.id; lsSet('arena.weapon', selId);
  if (!me) return false;
  pendingId = selId === wp.id ? null : selId;
  if (pendingId && (!me.alive || phase !== 'play')) applyPending();
  else if (pendingId) {
    const m = $('msg'); m.textContent = 'Nova arma no próximo respawn';
    setTimeout(() => { if (m.textContent === 'Nova arma no próximo respawn') m.textContent = ''; }, 2500);
  }
  return !!pendingId;
}
function applyPending() {
  if (!pendingId) return;
  wp = weaponById(pendingId); pendingId = null;
  me.w = wp; ammo = wp.mag; reloadT = 0; drawT = 0.35; aimK = 0; bloom = 0;
  setViewGun(); sfx.draw(); hud();
}

// ======================= ATORES =======================
const matCache = {};
const mat = c => matCache[c] || (matCache[c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0.1, envMapIntensity: 0.4 }));
const glow = c => matCache['g' + c] || (matCache['g' + c] = new THREE.MeshBasicMaterial({ color: c }));
const boxM = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };

function label(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d'); g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
  g.lineWidth = 5; g.strokeStyle = '#000'; g.fillStyle = color; g.strokeText(text, 128, 42); g.fillText(text, 128, 42);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(2, 0.5, 1); s.position.y = 2.25; s.renderOrder = 10; return s;
}

function leg(side) {
  const l = new THREE.Group(); l.position.set(side * 0.14, 0.84, 0);
  l.add(boxM(0.2, 0.58, 0.24, mat(0x2a2f3a), 0, -0.3, 0));
  l.add(boxM(0.22, 0.14, 0.34, mat(0x15171c), 0, -0.76, -0.04));
  return l;
}

function setHeld(a, w) {
  a.w = w;
  if (!a.hold) return;
  while (a.hold.children.length) a.hold.remove(a.hold.children[0]);
  a.hold.add(gunMesh(w));
}

function buildBody(a) {
  if (a.mesh) scene.remove(a.mesh);
  const g = new THREE.Group(), tc = TEAM_COL[a.team];
  a.legL = leg(-1); a.legR = leg(1); g.add(a.legL, a.legR);
  g.add(boxM(0.52, 0.5, 0.3, mat(0x262b35), 0, 1.1, 0));                 // tronco
  g.add(boxM(0.58, 0.4, 0.36, mat(tc), 0, 1.2, 0));                      // colete (cor do time)
  g.add(boxM(0.54, 0.08, 0.32, mat(0x15171c), 0, 0.9, 0));               // cinto
  g.add(boxM(0.17, 0.12, 0.22, mat(tc), -0.37, 1.4, 0));                 // ombreiras
  g.add(boxM(0.17, 0.12, 0.22, mat(tc), 0.37, 1.4, 0));
  g.add(boxM(0.38, 0.4, 0.16, mat(0x1a1d24), 0, 1.2, 0.26));             // mochila
  g.add(boxM(0.26, 0.26, 0.26, mat(0xd9a77f), 0, 1.65, 0));              // cabeça
  g.add(boxM(0.33, 0.2, 0.34, mat(0x2d3340), 0, 1.8, 0));                // capacete
  g.add(boxM(0.25, 0.08, 0.02, glow(0x66e0ff), 0, 1.68, -0.14));         // visor
  g.add(boxM(0.12, 0.12, 0.46, mat(0x262b35), 0.3, 1.22, -0.2));         // braço direito
  g.add(boxM(0.12, 0.12, 0.4, mat(0x262b35), -0.1, 1.2, -0.34));         // braço esquerdo
  const hold = new THREE.Group(); hold.position.set(0.3, 1.2, -0.3); hold.scale.setScalar(0.85); g.add(hold);
  a.hold = hold; setHeld(a, a.w);
  const lab = label(a.name, a.team === 0 ? '#7fb2ff' : '#ff8d8d'); g.add(lab);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.visible = false; scene.add(g); a.mesh = g; a.label = lab;
}

function makeActor(id, name, team, kind) {
  const a = { id, name: String(name).slice(0, 16), team, kind, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, hp: 100, alive: false, active: false,
    respawnAt: 0, k: 0, d: 0, tx: 0, tz: 0, tyaw: 0, moving: false, fired: false, seen: false, mesh: null, label: null, ai: null,
    w: weaponById(DEFAULT_WEAPON), hold: null, legL: null, legR: null, swing: 0 };
  if (kind !== 'me') buildBody(a);
  actors.set(id, a); return a;
}
function removeActor(id) { const a = actors.get(id); if (a?.mesh) scene.remove(a.mesh); actors.delete(id); }
function setTeam(a, t) { a.team = t; if (a.kind !== 'me') buildBody(a); }

const botCtx = {
  enemiesOf: a => { const r = []; for (const x of actors.values()) if (x.active && x.alive && x.team !== a.team && (x.kind !== 'human' || x.seen)) r.push(x); return r; },
  list: () => { const r = []; for (const x of actors.values()) if (x.active && x.alive && (x.kind !== 'human' || x.seen)) r.push(x); return r; },
  fire: (a, o, d) => fire(a, o, d),
};

function makeBots() {
  for (let slot = 0; slot < TEAM_SIZE * 2; slot++) {
    const team = slot < TEAM_SIZE ? 0 : 1, i = slot % TEAM_SIZE;
    const a = makeActor('bot' + slot, 'Bot ' + BOT_NAMES[i], team, 'bot');
    setHeld(a, weaponById(BOT_LOOKS[(slot * 5 + i) % BOT_LOOKS.length])); // só visual
    a.ai = new Bot(a, botCtx);
    bots.push({ a, ai: a.ai, slot, i });
  }
}

function spawnPoint(team) {
  for (let k = 0; k < 30; k++) {
    const x = (Math.random() * 2 - 1) * 14, z = SPAWN_Z[team] + (Math.random() * 2 - 1) * 2.5;
    if (!M.blockedPoint(x, z, 0.6)) return { x, z };
  }
  return { x: 0, z: SPAWN_Z[team] };
}

function respawn(a) {
  const p = spawnPoint(a.team);
  a.pos.x = a.tx = p.x; a.pos.z = a.tz = p.z;
  a.yaw = a.tyaw = a.team === 0 ? 0 : Math.PI; a.pitch = 0;
  a.hp = 100; a.alive = true; a.moving = false;
  if (a === me) {
    if (pendingId) applyPending();
    ammo = wp.mag; reloadT = 0; dmgA = 0; aiming = false; aimK = 0; bloom = 0; $('msg').textContent = '';
  }
  if (a.ai) a.ai.reset();
}

function updateBots() {
  for (const b of bots) {
    const want = b.i < Math.max(0, TEAM_SIZE - humans[b.a.team]);
    if (want && !b.a.active) { b.a.active = true; respawn(b.a); }
    else if (!want && b.a.active) { b.a.active = false; b.a.alive = false; }
  }
}

// ======================= PARTIDA / REDE =======================
export function begin(s, sb) {
  if (begun) return;
  begun = true; sess = s; sbRef = sb;
  const id = String(s.uid || 'x').replace(/[^a-z0-9]/gi, '').slice(0, 6) + Math.random().toString(36).slice(2, 6);
  me = makeActor(id, s.name, 0, 'me'); me.active = true;
  wp = weaponById(selId); me.w = wp; setViewGun();
  respawn(me); onRoster([]); hud();
  if (s.online) startNet();
}

function startNet() {
  if (net || !sess?.online || !sbRef || !me) return;
  net = new Net(sbRef, { id: me.id, name: me.name }, { p: onP, b: onB, hit: onHit, kill: onKill, win: onWin, roster: onRoster });
  net.join(0);
}
export function leaveNet() {
  if (!net) return;
  net.leave(); net = null;
  for (const [id, a] of [...actors]) if (a.kind === 'human') removeActor(id);
  onRoster([]);
}
function resumeNet() { if (begun && !net && sess?.online) startNet(); }
function idleCheck() { if (net && !locked && T() - idleSince > 90) leaveNet(); } // pausado muito tempo: sai da sala e zera o consumo

function onRoster(list) {
  const ids = new Set(list.map(m => m.id));
  const mm = list.find(m => m.id === me.id);
  if (mm && mm.team !== me.team) { me.team = mm.team; respawn(me); }
  for (const [id, a] of [...actors]) if (a.kind === 'human' && !ids.has(id)) removeActor(id);
  for (const m of list) {
    if (m.id === me.id) continue;
    let a = actors.get(m.id);
    if (!a) { a = makeActor(m.id, m.name, m.team, 'human'); a.active = true; }
    else if (a.team !== m.team) setTeam(a, m.team);
  }
  humans = [0, 0];
  if (net) { for (const m of list) humans[m.team]++; } else humans[me.team]++;
  hostId = list[0]?.id;
  isHost = !net || !hostId || hostId === me.id;
  updateBots(); hud();
}

function onP(p) {
  if (!p || !actors.has(p.i)) return;
  const a = actors.get(p.i);
  if (a.kind !== 'human' || ![p.x, p.z, p.w].every(Number.isFinite)) return;
  if (!a.seen) { a.pos.x = p.x; a.pos.z = p.z; a.yaw = p.w; a.seen = true; }
  a.tx = p.x; a.tz = p.z; a.tyaw = p.w; a.pitch = +p.p || 0; a.hp = +p.h || 0; a.alive = !!p.a;
  const w = Number.isInteger(p.g) ? WEAPONS[p.g] : null;
  if (w && a.w !== w) setHeld(a, w);
  if (p.f) remoteFire(a);
}

function onB(m) {
  if (!m) return;
  if (m.p) onP(m.p);
  if (isHost) return;
  if (Array.isArray(m.s)) scores = [m.s[0] | 0, m.s[1] | 0];
  for (const e of m.a || []) {
    const b = bots[e[0]]; if (!b || !b.a.active) continue;
    const a = b.a;
    if (![e[1], e[2], e[3]].every(Number.isFinite)) continue;
    a.tx = e[1]; a.tz = e[2]; a.tyaw = e[3]; a.hp = e[4] | 0; a.alive = a.hp > 0;
    if (e[5]) remoteFire(a);
  }
}

function onHit(h) {
  if (!h) return;
  const t = actors.get(h.t), by = actors.get(h.b), d = Math.min(+h.d || 0, 300);
  if (!t) return;
  if (t === me) hurtMe(d, by);
  else if (t.kind === 'bot' && isHost) damageBot(t, d, by);
}
function onKill(k) { if (k) registerKill(k.v, k.k); }
function onWin(w) { if (w) winMatch(w.w | 0); }

// ======================= COMBATE =======================
function castRay(o, d, sh) {
  let t = M.rayWall(o, d, 100), actor = null, head = false;
  for (const a of actors.values()) {
    if (a === sh || !a.active || !a.alive || a.team === sh.team || (a.kind === 'human' && !a.seen)) continue;
    const tt = M.rayBox(o.x, o.y, o.z, d.x, d.y, d.z, a.pos.x - 0.35, 0, a.pos.z - 0.35, a.pos.x + 0.35, 1.85, a.pos.z + 0.35);
    if (tt >= 0 && tt < t) { t = tt; actor = a; head = (o.y + d.y * tt) > 1.5; }
  }
  return { t, actor, head };
}

const jitter = (d, s) => {
  const x = d.x + (Math.random() - 0.5) * 2 * s, y = d.y + (Math.random() - 0.5) * 2 * s, z = d.z + (Math.random() - 0.5) * 2 * s, n = Math.hypot(x, y, z);
  return { x: x / n, y: y / n, z: z / n };
};
const falloff = (w, dist) => 1 - (1 - w.minMul) * Math.max(0, Math.min(1, (dist - w.range) / w.fall));

function muzzleLight(o, d, sh) {
  if (!me || Math.hypot(sh.pos.x - me.pos.x, sh.pos.z - me.pos.z) > 35) return;
  mLight.position.set(o.x + d.x * 0.8, o.y - 0.1, o.z + d.z * 0.8); mLightT = 0.05;
}

function fire(sh, o, d, w = BOT_W) {
  const n = w.pellets || 1, hits = new Map();
  for (let i = 0; i < n; i++) {
    const dd = n > 1 ? jitter(d, w.pelletSpread) : d;
    const h = castRay(o, dd, sh);
    addTracer(o, dd, h.t, sh, w);
    impact(o, dd, h);
    if (h.actor) {
      const e = hits.get(h.actor) || { dmg: 0, head: false };
      e.dmg += w.dmg * (h.head ? w.head : 1) * falloff(w, h.t);
      if (h.head) e.head = true;
      hits.set(h.actor, e);
    }
  }
  noise(sh.pos.x, sh.pos.z, sh.team);
  if (me) sfx.shot(Math.max(0, 1 - Math.hypot(sh.pos.x - me.pos.x, sh.pos.z - me.pos.z) / 50), sh === me, w.snd);
  muzzleLight(o, d, sh);
  sh.fired = true;
  for (const [a, e] of hits) dealDamage(a, Math.max(1, Math.round(e.dmg)), sh, e.head);
}

function noise(x, z, team) {
  if (!isHost) return;
  const now = T();
  for (const b of bots) if (b.a.active && b.a.alive && b.a.team !== team && Math.hypot(b.a.pos.x - x, b.a.pos.z - z) < 35) b.ai.hear(x, z, now);
}

function remoteFire(a) {
  const w = a.kind === 'human' ? a.w : BOT_W;
  const cp = Math.cos(a.pitch), d = { x: -Math.sin(a.yaw) * cp, y: Math.sin(a.pitch), z: -Math.cos(a.yaw) * cp };
  const o = { x: a.pos.x, y: 1.6, z: a.pos.z }, n = Math.min(w.pellets || 1, 4);
  for (let i = 0; i < n; i++) { const dd = n > 1 ? jitter(d, w.pelletSpread) : d; addTracer(o, dd, M.rayWall(o, dd, 100), a, w); }
  noise(a.pos.x, a.pos.z, a.team);
  sfx.shot(Math.max(0, 1 - Math.hypot(a.pos.x - me.pos.x, a.pos.z - me.pos.z) / 50), false, w.snd);
  muzzleLight(o, d, a);
}

function dealDamage(target, dmg, sh, head) {
  if (sh === me) { hmA = 1; $('hm').className = head ? 'head' : ''; sfx.hit(); }
  if (target === me) return hurtMe(dmg, sh);
  if (target.kind === 'bot') {
    if (isHost) damageBot(target, dmg, sh);
    else net?.send('hit', { t: target.id, d: dmg, b: sh.id });
  } else net?.send('hit', { t: target.id, d: dmg, b: sh.id });
}

function hurtMe(d, by) {
  if (!me.alive || phase !== 'play') return;
  me.hp -= d; dmgA = 1; sfx.hurt();
  if (me.hp <= 0) {
    me.hp = 0; me.alive = false; me.respawnAt = T() + RESPAWN_S;
    $('msg').textContent = by ? `Eliminado por ${by.name}` : 'Eliminado';
    net?.send('kill', { v: me.id, k: by?.id });
    registerKill(me.id, by?.id);
  }
  hud();
}

function damageBot(a, d, by) {
  if (!a.alive || phase !== 'play') return;
  a.hp -= d;
  if (a.hp <= 0) {
    a.hp = 0; a.alive = false; a.respawnAt = T() + RESPAWN_S;
    net?.send('kill', { v: a.id, k: by?.id });
    registerKill(a.id, by?.id);
  }
}

function registerKill(vid, kid) {
  const v = actors.get(vid), k = actors.get(kid);
  if (!v) return;
  v.alive = false; v.d++;
  if (k && k !== v) { k.k++; if (k.team !== v.team) scores[k.team]++; }
  if (v === me) stats.d++;
  if (k === me && v !== me) { stats.k++; sfx.kill(); }
  const f = document.createElement('div');
  f.innerHTML = `<span class="t${k ? k.team : 0}">${esc(k ? k.name : '?')}</span> <i class="wn">${esc(k ? k.w.name : '')}</i> ▸ <span class="t${v.team}">${esc(v.name)}</span>`;
  $('feed').appendChild(f); setTimeout(() => f.remove(), 5000);
  while ($('feed').children.length > 5) $('feed').firstChild.remove();
  hud();
  if (phase === 'play' && (!net || isHost) && (scores[0] >= TARGET_SCORE || scores[1] >= TARGET_SCORE)) {
    const w = scores[0] >= TARGET_SCORE ? 0 : 1;
    net?.send('win', { w }); winMatch(w);
  }
}

function winMatch(w) {
  if (phase === 'ended') return;
  phase = 'ended'; phaseEnd = T() + 7; firing = false; fireEdge = false;
  const b = $('banner'); b.textContent = `Time ${TEAM_NAME[w]} venceu!`; b.className = 't' + w;
}
function newMatch() {
  phase = 'play'; scores = [0, 0]; $('banner').textContent = '';
  for (const a of actors.values()) { a.k = 0; a.d = 0; }
  respawn(me);
  if (isHost) for (const b of bots) if (b.a.active) respawn(b.a);
  hud();
}

// ======================= TRACERS =======================
function addTracer(o, d, dist, sh, w) {
  let t = tracers.find(x => x.life <= 0);
  if (!t) {
    if (tracers.length >= 48) return;
    const m = new THREE.Mesh(trGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.frustumCulled = false; scene.add(m); t = { mesh: m, life: 0 }; tracers.push(t);
  }
  const own = sh === me;
  const sx = own ? o.x + Math.cos(me.yaw) * 0.2 + d.x * 0.7 : o.x + d.x * 0.5;
  const sy = own ? o.y - 0.2 : o.y - 0.3;
  const sz = own ? o.z - Math.sin(me.yaw) * 0.2 + d.z * 0.7 : o.z + d.z * 0.5;
  const ex = o.x + d.x * dist, ey = o.y + d.y * dist, ez = o.z + d.z * dist;
  const wd = 0.014 * (w.tw || 1);
  t.mesh.material.color.setHex(w.tracer); t.mesh.material.opacity = 0.9;
  t.mesh.position.set(sx, sy, sz); t.mesh.lookAt(ex, ey, ez);
  t.mesh.scale.set(wd, wd, Math.max(0.01, Math.hypot(ex - sx, ey - sy, ez - sz)));
  t.life = 0.07; t.mesh.visible = true;
}

// ======================= ENTRADA =======================
function setupInput() {
  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'Tab') { e.preventDefault(); if (begun) { $('board').classList.remove('hidden'); renderBoard(); } }
    if (e.code === 'KeyR') startReload();
  });
  addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Tab') $('board').classList.add('hidden'); });
  addEventListener('mousedown', e => { if (e.button === 0) { firing = true; fireEdge = true; } else if (e.button === 2) aiming = true; });
  addEventListener('mouseup', e => { if (e.button === 0) { firing = false; fireEdge = false; } else if (e.button === 2) aiming = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => {
    if (!locked || !me) return;
    const k = 0.0022 * (camera.fov / FOV);   // sensibilidade proporcional ao zoom
    me.yaw -= e.movementX * k;
    me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * k));
  });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (locked) { resumeNet(); } else { idleSince = T(); firing = false; fireEdge = false; aiming = false; for (const k in keys) keys[k] = false; }
  });
}
export function lock() { sfx.init(); canvas.requestPointerLock(); }
export function takeStats() { const s = stats; stats = { k: 0, d: 0 }; return s; }

function startReload() { if (!me || !me.alive || reloadT > 0 || ammo >= wp.mag) return; reloadT = wp.reload; aiming = false; sfx.reload(); }

// ======================= LOOP =======================
function shootMe(now) {
  const ads = 1 - aimK * (1 - wp.ads);
  const sp = (wp.spread + (me.moving ? wp.moveSpread : 0)) * ads, cp = Math.cos(me.pitch);
  let d = { x: -Math.sin(me.yaw) * cp + (Math.random() - 0.5) * sp, y: Math.sin(me.pitch) + (Math.random() - 0.5) * sp, z: -Math.cos(me.yaw) * cp + (Math.random() - 0.5) * sp };
  const n = Math.hypot(d.x, d.y, d.z); d = { x: d.x / n, y: d.y / n, z: d.z / n };
  fire(me, { x: me.pos.x, y: 1.6, z: me.pos.z }, d, wp);
  ammo--; fireCd = wp.cd; flashT = 0.05; gunKick = wp.kick; fastUntil = now + 0.5;
  flash.rotation.z = Math.random() * 6.28;
  me.pitch = Math.min(1.5, me.pitch + wp.recoil * (0.8 + Math.random() * 0.5));
  me.yaw += (Math.random() - 0.5) * wp.recoil * 0.6;
  bloom = Math.min(1, bloom + 0.1 + wp.recoil * 4);
  hud();
}

function updateMe(dt, now) {
  if (!me.alive) { if (phase === 'play' && now >= me.respawnAt) respawn(me); return; }
  let f = 0, s = 0;
  if (locked) {
    if (keys.KeyW || keys.ArrowUp) f++; if (keys.KeyS || keys.ArrowDown) f--;
    if (keys.KeyD || keys.ArrowRight) s++; if (keys.KeyA || keys.ArrowLeft) s--;
  }
  const mx = -Math.sin(me.yaw) * f + Math.cos(me.yaw) * s, mz = -Math.cos(me.yaw) * f - Math.sin(me.yaw) * s;
  const l = Math.hypot(mx, mz); me.moving = l > 0;
  if (l > 0) { const sp = (keys.ShiftLeft ? 3 : 6) * wp.speed * (1 - 0.3 * aimK) * dt; M.moveCircle(me.pos, mx / l * sp, mz / l * sp, 0.4); }

  fireCd -= dt; drawT -= dt;
  if (reloadT > 0) { reloadT -= dt; if (reloadT <= 0) { ammo = wp.mag; hud(); } }
  if (!locked) fireEdge = false;
  const trig = wp.auto ? firing : fireEdge;
  if (trig && locked && phase === 'play' && fireCd <= 0 && reloadT <= 0 && drawT <= 0) {
    fireEdge = false;
    if (ammo <= 0) startReload(); else shootMe(now);
  }
}

function netTick(dt, now) {
  if (!net || !net.joined) return;
  let others = 0; for (const a of actors.values()) if (a.kind === 'human') others++;
  if (!others) return;                              // sozinho: zero mensagens de jogo
  netAcc += dt;
  const fast = me.moving || now < fastUntil || isHost;
  if (netAcc < 1 / (fast ? NET_HZ : 2)) return;
  netAcc = 0;
  const p = { i: me.id, x: r2(me.pos.x), z: r2(me.pos.z), w: r2(me.yaw), p: r2(me.pitch), h: Math.max(0, me.hp | 0), a: me.alive ? 1 : 0, f: me.fired ? 1 : 0, g: WEAPONS.indexOf(wp) };
  me.fired = false;
  if (isHost) {
    const arr = [];
    for (const b of bots) { const a = b.a; if (!a.active) continue; arr.push([b.slot, r2(a.pos.x), r2(a.pos.z), r2(a.yaw), Math.max(0, a.hp | 0), a.fired ? 1 : 0]); a.fired = false; }
    net.send('b', { p, a: arr, s: scores });        // 1 pacote só: eu + todos os bots + placar
  } else net.send('p', p);
}

function loop() {
  requestAnimationFrame(loop);
  const now = T(), dt = Math.min(0.05, now - lastT); lastT = now;
  if (me) update(dt, now);
  renderer.render(scene, camera);
}

function update(dt, now) {
  if (phase === 'ended' && now >= phaseEnd) newMatch();
  updateMe(dt, now);

  for (const b of bots) {
    const a = b.a; if (!a.active || !isHost) continue;
    if (a.alive) { if (phase === 'play') b.ai.update(dt, now); }
    else if (phase === 'play' && now >= a.respawnAt) respawn(a);
  }

  const k = 1 - Math.exp(-12 * dt);
  for (const a of actors.values()) {
    if (a.kind === 'me' || (a.kind === 'bot' && isHost)) continue;
    a.moving = Math.hypot(a.tx - a.pos.x, a.tz - a.pos.z) > 0.05;
    a.pos.x += (a.tx - a.pos.x) * k; a.pos.z += (a.tz - a.pos.z) * k; a.yaw += angd(a.tyaw, a.yaw) * k;
  }
  for (const a of actors.values()) {
    if (!a.mesh) continue;
    a.mesh.visible = a.active && a.alive && (a.kind !== 'human' || a.seen);
    if (!a.mesh.visible) continue;
    a.mesh.position.set(a.pos.x, a.moving ? Math.abs(Math.sin(now * 11)) * 0.05 : 0, a.pos.z);
    a.mesh.rotation.y = a.yaw;
    a.label.visible = a.team === me.team;
    a.swing += ((a.moving ? Math.sin(now * 10) * 0.7 : 0) - a.swing) * Math.min(1, dt * 14);  // passada das pernas
    a.legL.rotation.x = a.swing; a.legR.rotation.x = -a.swing;
  }

  netTick(dt, now);

  for (const t of tracers) if (t.life > 0) { t.life -= dt; t.mesh.material.opacity = Math.max(0, t.life / 0.07) * 0.9; if (t.life <= 0) t.mesh.visible = false; }
  updateFX(dt, now);

  // mira (zoom) + luneta
  const wantAim = aiming && locked && me.alive && reloadT <= 0;
  aimK += ((wantAim ? 1 : 0) - aimK) * Math.min(1, dt * 12);
  const fov = FOV / (1 + (wp.zoom - 1) * aimK);
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  const scoped = wp.scope && aimK > 0.85 && me.alive;
  if (scoped !== scopeOn) { scopeOn = scoped; $('scope').classList.toggle('on', scoped); $('crosshair').style.opacity = scoped ? 0 : 1; }

  // câmera + arma
  camera.position.set(me.pos.x, me.alive ? 1.6 : 0.5, me.pos.z);
  camera.rotation.set(me.pitch, me.yaw, me.alive ? 0 : 0.7);
  gun.visible = me.alive && !scoped;
  gunKick *= Math.exp(-dt * 16);
  const bob = me.moving ? Math.sin(now * 9) * 0.008 * (1 - aimK) : 0;
  const rl = reloadT > 0 ? Math.sin(Math.PI * (1 - reloadT / wp.reload)) : 0;
  const draw = Math.max(0, drawT) / 0.35;
  gun.position.set(0.2 - 0.18 * aimK, -0.22 + 0.07 * aimK + bob - rl * 0.18 - draw * 0.35, -0.35 + gunKick);
  gun.rotation.set(gunKick * 1.5 - rl * 0.9, 0, rl * 0.4);
  flashT -= dt; flash.visible = flashT > 0;

  // mira dinâmica
  bloom = Math.max(0, bloom - dt * 2.5);
  const gap = 5 + (me.moving ? 7 : 0) * (1 - aimK * 0.5) + bloom * 16 + (wp.pellets > 1 ? wp.pelletSpread * 160 : 0) - aimK * 3;
  $('crosshair').style.setProperty('--g', gap.toFixed(1) + 'px');

  dmgA = Math.max(0, dmgA - dt * 1.6); $('dmg').style.opacity = dmgA;
  hmA = Math.max(0, hmA - dt * 5); $('hm').style.opacity = hmA;

  hudAcc += dt; if (hudAcc > 0.25) { hudAcc = 0; hud(); }
  if (!$('board').classList.contains('hidden')) { boardAcc += dt; if (boardAcc > 0.3) { boardAcc = 0; renderBoard(); } }
}

// ======================= HUD =======================
function hud() {
  if (!me) return;
  $('hp').textContent = Math.max(0, me.hp | 0);
  $('hpbar').style.width = Math.max(0, me.hp) + '%';
  $('hpbar').classList.toggle('low', me.hp < 35);
  $('wname').textContent = wp.name;
  $('ammo').textContent = reloadT > 0 ? 'RECARREGANDO' : ammo + ' / ∞';
  $('ammo').classList.toggle('low', reloadT <= 0 && ammo <= Math.ceil(wp.mag * 0.25));
  $('sA').textContent = scores[0]; $('sB').textContent = scores[1];
  $('myteam').textContent = 'Time ' + TEAM_NAME[me.team]; $('myteam').className = 't' + me.team;
  let n = 1; for (const a of actors.values()) if (a.kind === 'human') n++;
  $('net').textContent = net ? `online · sala ${net.room + 1} · ${n} humano(s)${isHost && n > 1 ? ' · host' : ''}` : (sess?.online ? 'conexão pausada (clique em jogar)' : 'offline');
}

function renderBoard() {
  const cols = [[], []];
  for (const a of actors.values()) if (a.active && (a.kind !== 'human' || a.seen)) cols[a.team].push(a);
  const html = [0, 1].map(t => {
    const rows = cols[t].sort((x, y) => y.k - x.k).map(a => `<tr class="${a === me ? 'me' : ''}"><td>${esc(a.name)}${a.kind === 'bot' ? ' 🤖' : ''}</td><td>${a.k}</td><td>${a.d}</td></tr>`).join('');
    return `<div class="col"><h3 class="t${t}">Time ${TEAM_NAME[t]} — ${scores[t]}</h3><table><tr><th>Jogador</th><th>K</th><th>D</th></tr>${rows}</table></div>`;
  }).join('');
  $('board').innerHTML = html;
}
