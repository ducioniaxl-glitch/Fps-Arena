// Motor do jogo: render 3D (Three.js), jogador, tiros, times, bots, rede e HUD.
import * as THREE from 'three';
import * as M from './map.js';
import { Bot } from './bots.js';
import { Net } from './net.js';
import { TEAM_SIZE, NET_HZ, TARGET_SCORE, RESPAWN_S } from './config.js';
import { sfx } from './audio.js';

const $ = id => document.getElementById(id);
const T = () => performance.now() / 1000;
const TEAM_COL = [0x3b82f6, 0xef4444];
const TEAM_NAME = ['AZUL', 'VERMELHO'];
const SPAWN_Z = [26, -26];           // time 0 nasce em +z, time 1 em -z
const BOT_NAMES = ['Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'];
const r2 = v => Math.round(v * 100) / 100;
const angd = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let canvas, renderer, scene, camera, gun, flash;
const actors = new Map();
let me = null, net = null, sess = null, sbRef = null, begun = false;
let bots = [];
let humans = [0, 0];
let isHost = true, hostId = null;
let scores = [0, 0];
let phase = 'play', phaseEnd = 0;
const tracers = [];
const keys = {};
let firing = false, locked = false;
let ammo = 30, reloadT = 0, fireCd = 0, flashT = 0, fastUntil = 0, gunKick = 0, dmgA = 0, hmA = 0;
let netAcc = 0, idleSince = T(), lastT = T(), hudAcc = 0, boardAcc = 0;
let stats = { k: 0, d: 0 };

// ======================= INIT / MUNDO =======================
export function init(c) {
  canvas = c;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1220);
  scene.fog = new THREE.Fog(0x0d1220, 25, 75);
  camera = new THREE.PerspectiveCamera(75, 1, 0.05, 120);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x303040, 1.15));
  const dl = new THREE.DirectionalLight(0xffffff, 0.7); dl.position.set(10, 20, 5); scene.add(dl);
  buildWorld(); buildViewmodel(); makeBots();
  resize(); addEventListener('resize', resize);
  setupInput();
  setInterval(idleCheck, 5000);
  requestAnimationFrame(loop);
}

function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

function buildWorld() {
  const floorTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#2b303b'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3a4150'; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
  floorTex.repeat.set(30, 30);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(62, 62), new THREE.MeshLambertMaterial({ map: floorTex }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(62, 62), new THREE.MeshBasicMaterial({ color: 0x10141f }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = 4.2; scene.add(ceil);

  for (let t = 0; t < 2; t++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(30, 6), new THREE.MeshBasicMaterial({ color: TEAM_COL[t], transparent: true, opacity: 0.15 }));
    p.rotation.x = -Math.PI / 2; p.position.set(0, 0.02, SPAWN_Z[t]); scene.add(p);
  }

  const wallTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#8a93a3'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#6c7483'; g.lineWidth = 3;
    for (let y = 0; y < h; y += 32) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      for (let x = ((y / 32) % 2) * 32; x < w; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); }
    }
  });
  for (const c of M.COLS) {
    const t = wallTex.clone(); t.needsUpdate = true; t.repeat.set(Math.max(c.w, c.d) / 3, c.h / 3);
    const mat = new THREE.MeshLambertMaterial({ map: t, color: c.kind === 'crate' ? 0xc79a5a : 0xffffff });
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), mat);
    m.position.set(c.x, c.h / 2, c.z); scene.add(m);
  }
}

function buildViewmodel() {
  gun = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2b30 }), black = new THREE.MeshLambertMaterial({ color: 0x111114 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.45), dark); body.position.set(0, 0, -0.1); gun.add(body);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.3), black); barrel.position.set(0, 0.02, -0.42); gun.add(barrel);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.07), black); grip.position.set(0, -0.11, 0.05); gun.add(grip);
  flash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, depthTest: false }));
  flash.position.set(0, 0.02, -0.62); flash.visible = false; gun.add(flash);
  gun.position.set(0.2, -0.2, -0.35); camera.add(gun);
}

// ======================= ATORES =======================
const matCache = {};
const mat = c => matCache[c] || (matCache[c] = new THREE.MeshLambertMaterial({ color: c }));
const boxM = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };

function label(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d'); g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
  g.lineWidth = 5; g.strokeStyle = '#000'; g.fillStyle = color; g.strokeText(text, 128, 42); g.fillText(text, 128, 42);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(2, 0.5, 1); s.position.y = 2.25; s.renderOrder = 10; return s;
}

function buildBody(a) {
  if (a.mesh) scene.remove(a.mesh);
  const g = new THREE.Group();
  g.add(boxM(0.5, 0.8, 0.3, mat(0x22252b), 0, 0.4, 0));
  g.add(boxM(0.6, 0.7, 0.35, mat(TEAM_COL[a.team]), 0, 1.15, 0));
  g.add(boxM(0.3, 0.3, 0.3, mat(0xe0b090), 0, 1.65, 0));
  g.add(boxM(0.1, 0.12, 0.6, mat(0x15161a), 0.28, 1.2, -0.3));
  const lab = label(a.name, a.team === 0 ? '#7fb2ff' : '#ff8d8d'); g.add(lab);
  g.visible = false; scene.add(g); a.mesh = g; a.label = lab;
}

function makeActor(id, name, team, kind) {
  const a = { id, name: String(name).slice(0, 16), team, kind, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, hp: 100, alive: false, active: false,
    respawnAt: 0, k: 0, d: 0, tx: 0, tz: 0, tyaw: 0, moving: false, fired: false, seen: false, mesh: null, label: null, ai: null };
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
  if (a === me) { ammo = 30; reloadT = 0; dmgA = 0; $('msg').textContent = ''; }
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
  const t = actors.get(h.t), by = actors.get(h.b), d = Math.min(+h.d || 0, 50);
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

function fire(sh, o, d) {
  const hit = castRay(o, d, sh);
  addTracer(o, d, hit.t, sh);
  noise(sh.pos.x, sh.pos.z, sh.team);
  if (me) sfx.shot(Math.max(0, 1 - Math.hypot(sh.pos.x - me.pos.x, sh.pos.z - me.pos.z) / 50), sh === me);
  sh.fired = true;
  if (hit.actor) dealDamage(hit.actor, (hit.head ? 2 : 1) * (sh.kind === 'bot' ? 9 : 20), sh, hit.head);
}

function noise(x, z, team) {
  if (!isHost) return;
  const now = T();
  for (const b of bots) if (b.a.active && b.a.alive && b.a.team !== team && Math.hypot(b.a.pos.x - x, b.a.pos.z - z) < 35) b.ai.hear(x, z, now);
}

function remoteFire(a) {
  const cp = Math.cos(a.pitch), d = { x: -Math.sin(a.yaw) * cp, y: Math.sin(a.pitch), z: -Math.cos(a.yaw) * cp };
  const o = { x: a.pos.x, y: 1.6, z: a.pos.z };
  addTracer(o, d, M.rayWall(o, d, 100), a);
  noise(a.pos.x, a.pos.z, a.team);
  sfx.shot(Math.max(0, 1 - Math.hypot(a.pos.x - me.pos.x, a.pos.z - me.pos.z) / 50), false);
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
  f.innerHTML = `<span class="t${k ? k.team : 0}">${esc(k ? k.name : '?')}</span> ▸ <span class="t${v.team}">${esc(v.name)}</span>`;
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
  phase = 'ended'; phaseEnd = T() + 7; firing = false;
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
function addTracer(o, d, dist, sh) {
  let t = tracers.find(x => x.life <= 0);
  if (!t) {
    if (tracers.length >= 24) return;
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffe9a0, transparent: true }));
    l.frustumCulled = false; scene.add(l); t = { line: l, life: 0 }; tracers.push(t);
  }
  const own = sh === me;
  const sx = own ? o.x + Math.cos(me.yaw) * 0.2 + d.x * 0.7 : o.x + d.x * 0.5;
  const sy = own ? o.y - 0.2 : o.y - 0.3;
  const sz = own ? o.z - Math.sin(me.yaw) * 0.2 + d.z * 0.7 : o.z + d.z * 0.5;
  const p = t.line.geometry.attributes.position;
  p.setXYZ(0, sx, sy, sz); p.setXYZ(1, o.x + d.x * dist, o.y + d.y * dist, o.z + d.z * dist); p.needsUpdate = true;
  t.life = 0.07; t.line.visible = true;
}

// ======================= ENTRADA =======================
function setupInput() {
  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'Tab') { e.preventDefault(); if (begun) { $('board').classList.remove('hidden'); renderBoard(); } }
    if (e.code === 'KeyR') startReload();
  });
  addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Tab') $('board').classList.add('hidden'); });
  addEventListener('mousedown', e => { if (e.button === 0) firing = true; });
  addEventListener('mouseup', e => { if (e.button === 0) firing = false; });
  addEventListener('mousemove', e => {
    if (!locked || !me) return;
    me.yaw -= e.movementX * 0.0022;
    me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * 0.0022));
  });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (locked) { resumeNet(); } else { idleSince = T(); firing = false; for (const k in keys) keys[k] = false; }
  });
}
export function lock() { sfx.init(); canvas.requestPointerLock(); }
export function takeStats() { const s = stats; stats = { k: 0, d: 0 }; return s; }

function startReload() { if (!me || !me.alive || reloadT > 0 || ammo >= 30) return; reloadT = 1.6; sfx.reload(); }

// ======================= LOOP =======================
function updateMe(dt, now) {
  if (!me.alive) { if (phase === 'play' && now >= me.respawnAt) respawn(me); return; }
  let f = 0, s = 0;
  if (locked) {
    if (keys.KeyW || keys.ArrowUp) f++; if (keys.KeyS || keys.ArrowDown) f--;
    if (keys.KeyD || keys.ArrowRight) s++; if (keys.KeyA || keys.ArrowLeft) s--;
  }
  const mx = -Math.sin(me.yaw) * f + Math.cos(me.yaw) * s, mz = -Math.cos(me.yaw) * f - Math.sin(me.yaw) * s;
  const l = Math.hypot(mx, mz); me.moving = l > 0;
  if (l > 0) { const sp = (keys.ShiftLeft ? 3 : 6) * dt; M.moveCircle(me.pos, mx / l * sp, mz / l * sp, 0.4); }

  fireCd -= dt;
  if (reloadT > 0) { reloadT -= dt; if (reloadT <= 0) { ammo = 30; hud(); } }
  if (firing && locked && phase === 'play' && fireCd <= 0 && reloadT <= 0) {
    if (ammo <= 0) startReload();
    else {
      const sp = 0.004 + (me.moving ? 0.012 : 0), cp = Math.cos(me.pitch);
      let d = { x: -Math.sin(me.yaw) * cp + (Math.random() - 0.5) * sp, y: Math.sin(me.pitch) + (Math.random() - 0.5) * sp, z: -Math.cos(me.yaw) * cp + (Math.random() - 0.5) * sp };
      const n = Math.hypot(d.x, d.y, d.z); d = { x: d.x / n, y: d.y / n, z: d.z / n };
      fire(me, { x: me.pos.x, y: 1.6, z: me.pos.z }, d);
      ammo--; fireCd = 0.1; flashT = 0.04; gunKick = 0.05; fastUntil = now + 0.5;
      me.pitch = Math.min(1.5, me.pitch + 0.004 + Math.random() * 0.003);
      hud();
    }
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
  const p = { i: me.id, x: r2(me.pos.x), z: r2(me.pos.z), w: r2(me.yaw), p: r2(me.pitch), h: Math.max(0, me.hp | 0), a: me.alive ? 1 : 0, f: me.fired ? 1 : 0 };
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
    a.mesh.position.set(a.pos.x, a.moving ? Math.abs(Math.sin(now * 11)) * 0.05 : 0, a.pos.z);
    a.mesh.rotation.y = a.yaw;
    a.label.visible = a.team === me.team;
  }

  netTick(dt, now);

  for (const t of tracers) if (t.life > 0) { t.life -= dt; t.line.material.opacity = Math.max(0, t.life / 0.07); if (t.life <= 0) t.line.visible = false; }

  // câmera + arma
  camera.position.set(me.pos.x, me.alive ? 1.6 : 0.5, me.pos.z);
  camera.rotation.set(me.pitch, me.yaw, me.alive ? 0 : 0.7);
  gun.visible = me.alive;
  gunKick = Math.max(0, gunKick - dt * 0.5);
  gun.position.set(0.2, -0.2 + (me.moving ? Math.sin(now * 9) * 0.008 : 0) - (reloadT > 0 ? 0.12 : 0), -0.35 + gunKick);
  flashT -= dt; flash.visible = flashT > 0;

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
  $('ammo').textContent = reloadT > 0 ? 'RECARREGANDO' : ammo + ' / ∞';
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
