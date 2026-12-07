// ===== Cole aqui os dados do seu projeto Supabase (Project Settings > API) =====
export const SUPABASE_URL = "https://wnkeydnncsdvolffvaiw.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_I2WoDRQMQ00hONLA1qkK5Q_OV__Ayij";

// Login sem e-mail: o "usuário" vira um e-mail falso interno (usuario@dominio)
export const FAKE_EMAIL_DOMAIN = "arenafps.app";

// ===== Jogo =====
export const TEAM_SIZE = 4;       // vagas por time (humanos + bots completam)
export const MAX_HUMANS = 6;      // máximo de humanos por sala (protege o plano grátis)
export const TARGET_SCORE = 25;   // kills do time para vencer a partida
export const RESPAWN_S = 3;
export const NET_HZ = 6;          // pacotes/s quando há outros humanos (menor = menos mensagens)
export const ROOM_PREFIX = "arena";
