// IA dos bots: percepção (campo de visão + linha de visão), reação humana,
// audição de tiros, perseguição/caça, patrulha e combate com strafe, rajadas e recuo.
import * as M from './map.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export class Bot {
  constructor(actor, ctx) {
    this.a = actor; this.ctx = ctx;
    this.skill = rnd(0.55, 0.92);      // precisão
    this.react = rnd(0.25, 0.55);      // tempo de reação ao ver um inimigo
    this.turn = rnd(3.5, 6.5);         // velocidade de giro (rad/s)
    this.speed = rnd(4.3, 5.3);
    this.reset();
  }

  reset() {
    this.path = []; this.pi = 0; this.goal = null; this.pg = null;
    this.target = null; this.heard = null; this.last = null; this.seenAt = -99;
    this.state = 'patrol'; this.reactT = 0; this.pause = 0; this.burst = 4;
    this.fireCd = 0; this.repath = 0; this.strafe = 1; this.strafeT = 0;
    this.stuckT = 0; this.lp = { x: this.a.pos.x, z: this.a.pos.z };
  }

  hear(x, z, now) { if (!this.target) this.heard = { x, z, t: now }; }

  turnTo(want, dt, speed) {
    const d = angDiff(want, this.a.yaw), s = speed * dt;
    this.a.yaw += Math.max(-s, Math.min(s, d));
  }

  move(dx, dz, dt, mul = 1) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) return;
    const sp = this.speed * mul * dt;
    M.moveCircle(this.a.pos, (dx / l) * sp, (dz / l) * sp, 0.4);
    this.a.moving = true;
  }

  follow(dt, mul) {
    const a = this.a;
    while (this.pi < this.path.length && Math.hypot(this.path[this.pi].x - a.pos.x, this.path[this.pi].z - a.pos.z) < 0.7) this.pi++;
    if (this.pi >= this.path.length) return true;
    const w = this.path[this.pi], dx = w.x - a.pos.x, dz = w.z - a.pos.z;
    this.turnTo(Math.atan2(-dx, -dz), dt, this.turn);
    this.move(dx, dz, dt, mul);
    return false;
  }

  // anda até o ponto usando A*; retorna true ao chegar
  goTo(pt, dt, mul = 1) {
    const a = this.a;
    const far = !this.goal || Math.hypot(this.goal.x - pt.x, this.goal.z - pt.z) > 2.5;
    const done = this.pi >= this.path.length;
    if (!this.goal || (this.repath <= 0 && (far || done))) {
      this.goal = { x: pt.x, z: pt.z };
      this.path = M.findPath(a.pos.x, a.pos.z, pt.x, pt.z) || [];
      this.pi = 0; this.repath = 0.5;
    }
    const arrived = this.follow(dt, mul);
    this.stuckT += dt;
    if (this.stuckT > 1) {
      if (Math.hypot(a.pos.x - this.lp.x, a.pos.z - this.lp.z) < 0.5) { this.goal = null; this.repath = 0; }
      this.lp = { x: a.pos.x, z: a.pos.z }; this.stuckT = 0;
    }
    return arrived;
  }

  shoot(t) {
    const a = this.a, o = { x: a.pos.x, y: 1.6, z: a.pos.z };
    const top = t.crouch ? 1.4 : 1.85;
    const ty = Math.random() < 0.15 * this.skill ? top - 0.2 : top * 0.62;
    let dx = t.pos.x - o.x, dy = ty - o.y, dz = t.pos.z - o.z;
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    const sp = (1 - this.skill) * 0.06 + 0.006 + (a.moving ? 0.012 : 0) + (t.moving ? 0.01 : 0);
    dx += (Math.random() - 0.5) * sp * 2; dy += (Math.random() - 0.5) * sp * 2; dz += (Math.random() - 0.5) * sp * 2;
    const n = Math.hypot(dx, dy, dz);
    this.ctx.fire(a, o, { x: dx / n, y: dy / n, z: dz / n });
    this.fireCd = 0.12;
    if (--this.burst <= 0) { this.burst = Math.floor(rnd(3, 7)); this.pause = rnd(0.3, 0.8) * (1.4 - this.skill); }
  }

  update(dt, now) {
    const a = this.a; a.moving = false;
    this.fireCd -= dt; this.repath -= dt; this.strafeT -= dt; this.pause -= dt; this.reactT -= dt;

    // 1) percepção
    let vis = null, bd = 1e9;
    for (const e of this.ctx.enemiesOf(a)) {
      const dx = e.pos.x - a.pos.x, dz = e.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d > 50 || d >= bd) continue;
      if (d > 7 && Math.abs(angDiff(Math.atan2(-dx, -dz), a.yaw)) > 1.9) continue; // fora do campo de visão
      if (!M.lineOfSight(a.pos.x, a.pos.z, e.pos.x, e.pos.z)) continue;
      bd = d; vis = e;
    }
    if (vis) {
      if (this.target !== vis) { this.target = vis; this.reactT = this.react; }
      this.seenAt = now; this.last = { x: vis.pos.x, z: vis.pos.z }; this.state = 'combat';
    } else if (this.target && this.target.alive && now - this.seenAt < 6) {
      this.state = 'hunt';
    } else {
      this.target = null;
      this.state = (this.heard && now - this.heard.t < 10) ? 'investigate' : 'patrol';
    }

    // 2) comportamento
    if (this.state === 'combat') {
      const t = this.target, dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      const want = Math.atan2(-dx, -dz);
      this.turnTo(want, dt, this.turn);
      if (this.strafeT <= 0) { this.strafe = Math.random() < 0.5 ? -1 : 1; this.strafeT = rnd(0.6, 1.6); }
      if (d > 22 && a.hp >= 35) {
        this.goTo(t.pos, dt, 1);
      } else {
        let fwd = 0;
        if (a.hp < 35) fwd = -1; else if (d < 7) fwd = -1; else if (d > 16) fwd = 1;
        const mx = Math.cos(a.yaw) * this.strafe * 0.7 - Math.sin(a.yaw) * fwd;
        const mz = -Math.sin(a.yaw) * this.strafe * 0.7 - Math.cos(a.yaw) * fwd;
        this.move(mx, mz, dt, 0.85);
      }
      if (this.reactT <= 0 && this.fireCd <= 0 && this.pause <= 0 && Math.abs(angDiff(want, a.yaw)) < 0.12) this.shoot(t);
    } else if (this.state === 'hunt') {
      if (this.goTo(this.last, dt, 1)) this.target = null;
    } else if (this.state === 'investigate') {
      if (this.goTo(this.heard, dt, 0.9)) this.heard = null;
    } else {
      if (!this.pg || this.goTo(this.pg, dt, 0.8)) {
        const enemySide = Math.random() < 0.55;
        const toward = a.team === 0 ? -1 : 1; // time 0 nasce em +z, ataca para -z
        this.pg = enemySide ? M.randomPoint(toward < 0 ? -27 : 0, toward < 0 ? 0 : 27) : M.randomPoint();
      }
    }

    // 3) separação entre atores
    for (const o of this.ctx.list()) {
      if (o === a) continue;
      const dx = a.pos.x - o.pos.x, dz = a.pos.z - o.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < 0.64 && d2 > 1e-6) { const d = Math.sqrt(d2), k = (0.8 - d) * 0.5 / d; M.moveCircle(a.pos, dx * k, dz * k, 0.4); }
    }
  }
}
