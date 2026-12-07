// Rede via Supabase Realtime (Broadcast + Presence). Não grava nada no banco.
// Economia: só há tráfego de jogo quando existe outro humano na sala.
import { ROOM_PREFIX, MAX_HUMANS } from './config.js';

export class Net {
  constructor(sb, me, handlers) {
    this.sb = sb; this.me = me; this.h = handlers;
    this.ch = null; this.room = 0; this.joined = false; this.dead = false;
    this.meta = { id: me.id, name: String(me.name).slice(0, 16), team: null, t: Date.now() };
  }

  join(room = 0) {
    this.room = room; this.joined = false; this.meta.team = null;
    const ch = this.sb.channel(`${ROOM_PREFIX}-${room}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: this.me.id } },
    });
    this.ch = ch;
    ch.on('presence', { event: 'sync' }, () => this.sync(ch));
    for (const ev of ['p', 'b', 'hit', 'kill', 'win']) {
      ch.on('broadcast', { event: ev }, m => { if (!this.dead && this.ch === ch) this.h[ev]?.(m.payload); });
    }
    ch.subscribe(async st => {
      if (this.dead || this.ch !== ch) return;
      if (st === 'SUBSCRIBED') { this.joined = true; await ch.track(this.meta); }
      else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') this.joined = false;
    });
  }

  sync(ch) {
    if (this.dead || this.ch !== ch) return;
    const st = ch.presenceState(), list = [];
    for (const k in st) { const m = st[k][st[k].length - 1]; if (m && m.id) list.push(m); }
    list.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));

    // sala cheia -> vai para a próxima
    const idx = list.findIndex(m => m.id === this.me.id);
    if (idx >= MAX_HUMANS && this.room < 4) { this.switchRoom(); return; }

    // balanceamento de times
    const counts = [0, 0];
    for (const m of list) if (m.team === 0 || m.team === 1) counts[m.team]++;
    if (this.meta.team == null) {
      const sim = [...counts];
      for (const m of list) if (m.team == null) {
        const tm = sim[0] <= sim[1] ? 0 : 1; sim[tm]++;
        if (m.id === this.me.id) { this.meta.team = tm; ch.track(this.meta); }
      }
    } else {
      const mine = counts[this.meta.team], other = counts[1 - this.meta.team];
      if (mine - other >= 2) { // alguém saiu e o time ficou desbalanceado: o último a entrar troca
        const mates = list.filter(m => m.team === this.meta.team);
        if (mates.length && mates[mates.length - 1].id === this.me.id) { this.meta.team = 1 - this.meta.team; ch.track(this.meta); }
      }
    }
    this.h.roster?.(list.filter(m => m.team === 0 || m.team === 1));
  }

  async switchRoom() {
    const old = this.ch; this.ch = null; this.joined = false;
    try { await this.sb.removeChannel(old); } catch (e) { /* ignore */ }
    if (!this.dead) this.join(this.room + 1);
  }

  send(ev, payload) {
    if (!this.joined || !this.ch) return;
    this.ch.send({ type: 'broadcast', event: ev, payload }).catch?.(() => {});
  }

  leave() {
    this.dead = true; this.joined = false;
    const ch = this.ch; this.ch = null;
    if (ch) this.sb.removeChannel(ch);
  }
}
