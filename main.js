import { configured, sb, signUp, signIn, guest, currentUser, signOut, displayName, saveStats, leaderboard } from './auth.js';
import * as Game from './game.js';

const $ = id => document.getElementById(id);
let session = null;
Game.init($('c'));

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const show = id => { for (const x of ['login', 'menu']) $(x).classList.toggle('hidden', x !== id); };
const setErr = m => { $('loginErr').textContent = m || ''; };
const friendly = e => {
  const m = e?.message || String(e);
  if (/Invalid login/i.test(m)) return 'Usuário ou senha inválidos.';
  if (/already registered|already exists/i.test(m)) return 'Esse usuário já existe.';
  if (/anonymous/i.test(m)) return 'Ative "Allow anonymous sign-ins" no Supabase.';
  return m;
};

async function loadBoard() {
  if (!sb) return;
  const rows = await leaderboard();
  $('lb').innerHTML = rows.length
    ? '<b>Top kills</b><table>' + rows.map(r => `<tr><td>${esc(r.username)}</td><td>${r.kills} K</td><td>${r.deaths} D</td></tr>`).join('') + '</table>'
    : '';
}

function enter(user) {
  session = { uid: user.id, name: displayName(user), online: true };
  $('who').textContent = session.name;
  show('menu'); loadBoard();
}

async function run(fn) {
  setErr();
  if (!configured) return setErr('Supabase não configurado: edite config.js ou use "Jogar offline".');
  try { enter(await fn()); } catch (e) { setErr(friendly(e)); }
}

$('btnLogin').onclick = () => run(() => signIn($('user').value.trim(), $('pass').value));
$('btnSignup').onclick = () => run(() => signUp($('user').value.trim(), $('pass').value));
$('btnGuest').onclick = () => run(() => guest());
$('btnOffline').onclick = () => { session = { uid: 'offline', name: 'Offline', online: false }; $('who').textContent = 'Offline (só bots)'; show('menu'); };
$('pass').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnLogin').click(); });

$('btnPlay').onclick = () => {
  if (!session) return;
  Game.begin(session, sb);
  $('btnPlay').textContent = 'CONTINUAR';
  Game.lock();
};

$('btnLogout').onclick = async () => {
  await flush();
  Game.leaveNet();
  if (sb) { try { await signOut(); } catch (e) { /* ignore */ } }
  location.reload();
};

document.addEventListener('pointerlockchange', () => {
  const l = document.pointerLockElement === $('c');
  if (session) { $('menu').classList.toggle('hidden', l); if (!l) loadBoard(); }
  $('hud').classList.toggle('hidden', !session || $('btnPlay').textContent !== 'CONTINUAR');
});

async function flush() {
  if (!session?.online) return;
  const s = Game.takeStats();
  if (s.k || s.d) await saveStats(s.k, s.d, session.name);
}
setInterval(flush, 60000);
addEventListener('pagehide', flush);

// restaura sessão salva (se houver)
(async () => {
  if (!configured) { setErr('Supabase não configurado (edite config.js). Dá pra testar offline.'); return; }
  try { const u = await currentUser(); if (u) enter(u); } catch (e) { /* ignore */ }
})();
