import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, FAKE_EMAIL_DOMAIN } from './config.js';

export const configured = !!SUPABASE_URL && !SUPABASE_URL.startsWith('COLE');
// A sessão fica salva no navegador e é renovada sozinha (persistSession + autoRefreshToken):
// quem já entrou uma vez volta direto para o menu, sem digitar nada.
export const sb = configured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    realtime: { params: { eventsPerSecond: 20 } },
  })
  : null;

export const lastUser = () => { try { return localStorage.getItem('arena.lastUser') || ''; } catch (e) { return ''; } };
const remember = u => { try { localStorage.setItem('arena.lastUser', u); } catch (e) { /* ignore */ } };

const fake = u => `${u.toLowerCase()}@${FAKE_EMAIL_DOMAIN}`;
export const validUser = u => /^[A-Za-z0-9_]{3,16}$/.test(u);

export async function signUp(username, password) {
  if (!validUser(username)) throw new Error('Usuário: 3 a 16 letras, números ou _');
  if (password.length < 6) throw new Error('Senha: mínimo de 6 caracteres');
  const { data, error } = await sb.auth.signUp({ email: fake(username), password, options: { data: { username } } });
  if (error) throw error;
  if (!data.session) throw new Error('Desative "Confirm email" no Supabase (Authentication > Sign In / Providers > Email).');
  remember(username);
  return data.user;
}

export async function signIn(username, password) {
  if (!validUser(username)) throw new Error('Usuário inválido');
  const { data, error } = await sb.auth.signInWithPassword({ email: fake(username), password });
  if (error) throw error;
  remember(username);
  return data.user;
}

export async function guest() {
  const { data, error } = await sb.auth.signInAnonymously();
  if (error) throw error;
  return data.user;
}

export async function currentUser(ms = 4000) {
  const get = sb.auth.getSession().then(r => r.data.session?.user || null);
  const timeout = new Promise(res => setTimeout(() => res(null), ms));
  return Promise.race([get, timeout]);
}

export const signOut = () => sb.auth.signOut();

export function displayName(user) {
  const n = user.user_metadata?.username;
  if (n) return n;
  let g = localStorage.getItem('guestName');
  if (!g) { g = 'Guest' + Math.floor(1000 + Math.random() * 9000); localStorage.setItem('guestName', g); }
  return g;
}

// Uma escrita leve no banco (RPC) a cada ~60 s, só se houve kills/mortes.
export async function saveStats(k, d, name) {
  try { await sb.rpc('fps_add_stats', { k, d, uname: name }); } catch (e) { /* ignore */ }
}

export async function leaderboard() {
  try {
    const { data } = await sb.from('fps_profiles').select('username,kills,deaths').order('kills', { ascending: false }).limit(10);
    return data || [];
  } catch (e) { return []; }
}
