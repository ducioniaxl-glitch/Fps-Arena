// Catálogo de armas. Dados puros (sem Three.js): usados pelo jogo, pela rede e pela tela de seleção.
//
// dmg/pellets .... dano por projétil e quantidade de projéteis por disparo
// cd ............. intervalo entre tiros (s)        auto ... segura para atirar
// spread/moveSpread  dispersão parada / extra andando (rad)   ads ... multiplicador ao mirar
// range/fall/minMul  dano cai de 100% a minMul ao longo de 'fall' metros depois de 'range'
// head ........... multiplicador de headshot       speed .. multiplicador de velocidade
// zoom/scope ..... zoom ao mirar (botão direito) / mostra luneta
// parts .......... modelo 3D: [x, y, z, largura, altura, profundidade, material]  (z negativo = frente)
//                  materiais: M metal, B preto, W madeira, G aço claro, A cor da arma, E brilho
// muz ............ z da boca do cano (flash/rastro)

export const WEAPONS = [
  {
    id: 'falcao', name: 'Falcão', cls: 'Pistola', color: 0x7cc4ff, tracer: 0xffe9a0,
    blurb: 'Leve e precisa. Boa para quem prefere mirar com calma.',
    dmg: 22, pellets: 1, cd: 0.17, auto: false, mag: 15, reload: 1.1,
    spread: 0.004, moveSpread: 0.012, ads: 0.5, range: 22, fall: 40, minMul: 0.5, head: 2,
    speed: 1.08, recoil: 0.012, kick: 0.05, zoom: 1.2, scope: false,
    snd: { pitch: 1.25, lp: 2600, gain: 0.8 }, muz: -0.35,
    parts: [
      [0, 0.03, -0.14, 0.045, 0.055, 0.30, 'M'], [0, 0.012, -0.18, 0.04, 0.03, 0.2, 'G'],
      [0, -0.065, -0.02, 0.045, 0.14, 0.06, 'B'], [0, -0.025, -0.075, 0.025, 0.012, 0.07, 'B'],
      [0, 0.03, -0.33, 0.022, 0.022, 0.04, 'G'], [0, 0.063, -0.27, 0.01, 0.012, 0.012, 'A'], [0, 0.063, 0, 0.012, 0.012, 0.012, 'A'],
    ],
  },
  {
    id: 'trovao', name: 'Trovão', cls: 'Revólver', color: 0xffb454, tracer: 0xffd08a,
    blurb: 'Dois tiros no corpo ou um na cabeça. Recarga lenta.',
    dmg: 62, pellets: 1, cd: 0.55, auto: false, mag: 6, reload: 2.2,
    spread: 0.003, moveSpread: 0.012, ads: 0.4, range: 35, fall: 50, minMul: 0.6, head: 2,
    speed: 1.04, recoil: 0.05, kick: 0.13, zoom: 1.2, scope: false,
    snd: { pitch: 0.7, lp: 2400, gain: 1.15, thump: 90 }, muz: -0.42,
    parts: [
      [0, 0.04, -0.26, 0.03, 0.03, 0.3, 'G'], [0, 0.063, -0.26, 0.014, 0.01, 0.3, 'B'],
      [0, 0.01, -0.06, 0.052, 0.07, 0.1, 'G'], [0, 0.01, -0.06, 0.056, 0.025, 0.04, 'A'],
      [0, 0.025, 0.01, 0.04, 0.075, 0.1, 'M'], [0, -0.07, 0.07, 0.045, 0.14, 0.07, 'W'], [0, 0.075, 0.06, 0.012, 0.03, 0.02, 'B'],
    ],
  },
  {
    id: 'vespa', name: 'Vespa', cls: 'Pistola automática', color: 0xf5e663, tracer: 0xfff0a0,
    blurb: 'Rajadas rápidas à queima-roupa. Perde força de longe.',
    dmg: 11, pellets: 1, cd: 0.055, auto: true, mag: 25, reload: 1.5,
    spread: 0.016, moveSpread: 0.012, ads: 0.5, range: 12, fall: 25, minMul: 0.4, head: 1.8,
    speed: 1.1, recoil: 0.003, kick: 0.03, zoom: 1.15, scope: false,
    snd: { pitch: 1.3, lp: 2800, gain: 0.7 }, muz: -0.36,
    parts: [
      [0, 0.03, -0.12, 0.05, 0.07, 0.3, 'M'], [0, 0.035, -0.31, 0.022, 0.022, 0.1, 'B'], [0, 0.07, -0.12, 0.02, 0.01, 0.2, 'A'],
      [0, -0.1, -0.1, 0.036, 0.17, 0.05, 'B'], [0, -0.06, 0.0, 0.046, 0.12, 0.055, 'B'], [0, -0.02, -0.06, 0.02, 0.012, 0.06, 'B'],
    ],
  },
  {
    id: 'vibora', name: 'Víbora', cls: 'Submetralhadora', color: 0x5be3a1, tracer: 0xffe9a0,
    blurb: 'SMG ágil para corredores e curvas fechadas.',
    dmg: 13, pellets: 1, cd: 0.065, auto: true, mag: 32, reload: 1.7,
    spread: 0.012, moveSpread: 0.012, ads: 0.45, range: 18, fall: 35, minMul: 0.45, head: 1.9,
    speed: 1.06, recoil: 0.004, kick: 0.035, zoom: 1.25, scope: false,
    snd: { pitch: 1.1, lp: 2300, gain: 0.8 }, muz: -0.54,
    parts: [
      [0, 0.02, -0.14, 0.06, 0.09, 0.42, 'M'], [0, 0, 0.2, 0.04, 0.07, 0.2, 'B'], [0, -0.14, -0.14, 0.04, 0.2, 0.05, 'B'],
      [0, -0.09, 0.03, 0.045, 0.13, 0.055, 'B'], [0, 0.02, -0.36, 0.055, 0.07, 0.16, 'A'], [0, 0.025, -0.5, 0.02, 0.02, 0.1, 'G'],
      [0, 0.075, -0.1, 0.02, 0.02, 0.1, 'B'],
    ],
  },
  {
    id: 'lince', name: 'Lince', cls: 'Carabina', color: 0xc99bff, tracer: 0xffe9a0,
    blurb: 'Equilibrada: estável, rápida de manusear.',
    dmg: 17, pellets: 1, cd: 0.085, auto: true, mag: 30, reload: 1.6,
    spread: 0.006, moveSpread: 0.014, ads: 0.4, range: 40, fall: 60, minMul: 0.55, head: 2,
    speed: 1.02, recoil: 0.0055, kick: 0.045, zoom: 1.3, scope: false,
    snd: { pitch: 0.95, lp: 2000, gain: 0.9 }, muz: -0.64,
    parts: [
      [0, 0.02, -0.1, 0.055, 0.095, 0.38, 'M'], [0, -0.005, 0.2, 0.05, 0.095, 0.24, 'B'], [0, 0.015, -0.42, 0.06, 0.075, 0.26, 'A'],
      [0, 0.025, -0.6, 0.02, 0.02, 0.08, 'G'], [0, -0.13, -0.1, 0.04, 0.17, 0.06, 'B'], [0, -0.09, 0.06, 0.045, 0.12, 0.055, 'B'],
      [0, 0.085, -0.15, 0.02, 0.025, 0.25, 'B'],
    ],
  },
  {
    id: 'tita', name: 'Titã', cls: 'Fuzil de assalto', color: 0x5ea0ff, tracer: 0xffe9a0,
    blurb: 'O clássico. Bom em qualquer distância.',
    dmg: 21, pellets: 1, cd: 0.105, auto: true, mag: 30, reload: 1.8,
    spread: 0.005, moveSpread: 0.015, ads: 0.4, range: 50, fall: 70, minMul: 0.6, head: 2,
    speed: 1.0, recoil: 0.007, kick: 0.05, zoom: 1.35, scope: false,
    snd: { pitch: 0.85, lp: 1800, gain: 1 }, muz: -0.8,
    parts: [
      [0, 0.02, -0.12, 0.058, 0.1, 0.44, 'M'], [0, -0.01, 0.24, 0.055, 0.11, 0.28, 'B'], [0, 0.015, -0.5, 0.065, 0.08, 0.34, 'B'],
      [0, 0.015, -0.5, 0.068, 0.02, 0.2, 'A'], [0, 0.025, -0.76, 0.02, 0.02, 0.1, 'G'], [0, -0.14, -0.12, 0.042, 0.19, 0.065, 'B'],
      [0, -0.09, 0.06, 0.045, 0.12, 0.055, 'B'], [0, 0.09, -0.1, 0.03, 0.04, 0.3, 'B'], [0, 0.07, -0.7, 0.01, 0.04, 0.015, 'A'],
    ],
  },
  {
    id: 'centuriao', name: 'Centurião', cls: 'Fuzil de precisão', color: 0xff8f5e, tracer: 0xffd9a0,
    blurb: 'Semiautomático com mira 2x. Tiros fortes e certeiros.',
    dmg: 38, pellets: 1, cd: 0.26, auto: false, mag: 12, reload: 1.9,
    spread: 0.0015, moveSpread: 0.02, ads: 0.2, range: 70, fall: 90, minMul: 0.6, head: 2.2,
    speed: 0.95, recoil: 0.022, kick: 0.1, zoom: 2.2, scope: true,
    snd: { pitch: 0.7, lp: 1700, gain: 1.1, thump: 100 }, muz: -0.92,
    parts: [
      [0, 0.02, -0.1, 0.058, 0.1, 0.42, 'M'], [0, -0.01, 0.24, 0.05, 0.1, 0.28, 'W'], [0, 0.015, -0.5, 0.055, 0.07, 0.36, 'W'],
      [0, 0.025, -0.84, 0.02, 0.02, 0.16, 'G'], [0, 0.095, -0.12, 0.04, 0.04, 0.28, 'B'], [0, 0.095, -0.27, 0.046, 0.046, 0.02, 'A'],
      [0, -0.12, -0.1, 0.04, 0.12, 0.05, 'B'], [0, -0.09, 0.06, 0.045, 0.12, 0.055, 'B'],
    ],
  },
  {
    id: 'fantasma', name: 'Fantasma', cls: 'Sniper', color: 0xb8c4d6, tracer: 0xdff3ff,
    blurb: 'Um tiro elimina. Segure o botão direito para usar a luneta.',
    dmg: 105, pellets: 1, cd: 1.25, auto: false, mag: 5, reload: 2.8,
    spread: 0.03, moveSpread: 0.05, ads: 0.03, range: 150, fall: 1, minMul: 1, head: 2.5,
    speed: 0.85, recoil: 0.06, kick: 0.2, zoom: 4, scope: true,
    snd: { pitch: 0.5, lp: 1500, gain: 1.3, thump: 70 }, muz: -1.06, tw: 1.6,
    parts: [
      [0, 0.02, -0.05, 0.055, 0.09, 0.4, 'M'], [0, -0.01, 0.26, 0.055, 0.12, 0.3, 'B'], [0, 0.05, 0.24, 0.04, 0.04, 0.2, 'A'],
      [0, 0.03, -0.6, 0.024, 0.024, 0.9, 'G'], [0, 0.03, -1.04, 0.04, 0.04, 0.08, 'B'], [0, 0.11, -0.08, 0.05, 0.05, 0.38, 'B'],
      [0, 0.11, -0.27, 0.056, 0.056, 0.02, 'A'], [0.045, 0.04, 0.02, 0.04, 0.012, 0.012, 'G'], [0, -0.07, -0.05, 0.03, 0.07, 0.1, 'B'],
    ],
  },
  {
    id: 'marreta', name: 'Marreta', cls: 'Escopeta', color: 0xff6b6b, tracer: 0xffc58a,
    blurb: 'Ação por bomba. Devastadora de perto, fraca de longe.',
    dmg: 12, pellets: 8, pelletSpread: 0.05, cd: 0.8, auto: false, mag: 6, reload: 2.4,
    spread: 0.004, moveSpread: 0.01, ads: 0.6, range: 8, fall: 14, minMul: 0.15, head: 1.5,
    speed: 0.98, recoil: 0.06, kick: 0.15, zoom: 1.15, scope: false,
    snd: { pitch: 0.55, lp: 1400, gain: 1.25, thump: 80 }, muz: -0.88,
    parts: [
      [0, 0.02, -0.05, 0.06, 0.09, 0.3, 'M'], [0, -0.01, 0.22, 0.055, 0.1, 0.28, 'W'], [0, 0.035, -0.5, 0.034, 0.034, 0.74, 'G'],
      [0, 0, -0.45, 0.036, 0.036, 0.56, 'G'], [0, -0.005, -0.4, 0.06, 0.055, 0.2, 'W'], [0, 0.06, -0.86, 0.01, 0.015, 0.01, 'A'],
    ],
  },
  {
    id: 'tempestade', name: 'Tempestade', cls: 'Escopeta automática', color: 0xff9f45, tracer: 0xffc58a,
    blurb: 'Menos dano por chumbo, mas muito mais cadência.',
    dmg: 8, pellets: 6, pelletSpread: 0.055, cd: 0.28, auto: true, mag: 10, reload: 2.6,
    spread: 0.004, moveSpread: 0.012, ads: 0.6, range: 7, fall: 12, minMul: 0.15, head: 1.5,
    speed: 0.95, recoil: 0.03, kick: 0.1, zoom: 1.15, scope: false,
    snd: { pitch: 0.65, lp: 1500, gain: 1.15, thump: 90 }, muz: -0.72,
    parts: [
      [0, 0.02, -0.08, 0.07, 0.1, 0.4, 'M'], [0, -0.01, 0.22, 0.055, 0.1, 0.26, 'B'], [0, 0.035, -0.5, 0.04, 0.04, 0.45, 'G'],
      [0, 0.01, -0.45, 0.07, 0.06, 0.3, 'A'], [0, -0.1, -0.1, 0.09, 0.12, 0.12, 'B'], [0, -0.09, 0.06, 0.045, 0.12, 0.055, 'B'],
    ],
  },
  {
    id: 'colosso', name: 'Colosso', cls: 'Metralhadora', color: 0xe8a33d, tracer: 0xffd27a,
    blurb: '90 balas. Lenta para recarregar e para se mover.',
    dmg: 15, pellets: 1, cd: 0.078, auto: true, mag: 90, reload: 4.2,
    spread: 0.014, moveSpread: 0.03, ads: 0.45, range: 40, fall: 60, minMul: 0.5, head: 1.8,
    speed: 0.82, recoil: 0.0035, kick: 0.06, zoom: 1.25, scope: false,
    snd: { pitch: 0.7, lp: 1500, gain: 1.15, thump: 75 }, muz: -0.84,
    parts: [
      [0, 0.03, -0.1, 0.07, 0.11, 0.46, 'M'], [0, 0, 0.26, 0.06, 0.12, 0.28, 'B'], [0, 0.03, -0.5, 0.07, 0.09, 0.36, 'M'],
      [0, 0.035, -0.8, 0.024, 0.024, 0.12, 'G'], [0, -0.14, -0.08, 0.1, 0.14, 0.16, 'A'], [0, 0.1, -0.2, 0.03, 0.04, 0.14, 'B'],
      [0, -0.06, -0.62, 0.05, 0.1, 0.02, 'B'], [0, -0.09, 0.08, 0.045, 0.12, 0.055, 'B'],
    ],
  },
  {
    id: 'pulso', name: 'Pulso', cls: 'Rifle de energia', color: 0x37e6ff, tracer: 0x5cf0ff,
    blurb: 'Feixe de energia estável, com pouca dispersão.',
    dmg: 16, pellets: 1, cd: 0.09, auto: true, mag: 45, reload: 2.0,
    spread: 0.004, moveSpread: 0.006, ads: 0.4, range: 45, fall: 70, minMul: 0.6, head: 1.8,
    speed: 1.0, recoil: 0.0025, kick: 0.025, zoom: 1.35, scope: false,
    snd: { pitch: 1.4, lp: 3800, gain: 0.55, zap: true }, muz: -0.72, tw: 2.2,
    parts: [
      [0, 0.02, -0.1, 0.07, 0.1, 0.42, 'G'], [0, 0, 0.2, 0.05, 0.09, 0.22, 'B'], [0, 0.02, -0.1, 0.074, 0.04, 0.2, 'E'],
      [0, 0.025, -0.45, 0.04, 0.04, 0.4, 'M'], [0, 0.025, -0.3, 0.052, 0.052, 0.03, 'E'], [0, 0.025, -0.5, 0.052, 0.052, 0.03, 'E'],
      [0, 0.025, -0.7, 0.03, 0.03, 0.04, 'E'], [0, -0.09, 0.04, 0.045, 0.13, 0.055, 'B'], [0, -0.1, -0.12, 0.05, 0.1, 0.1, 'E'],
    ],
  },
];

export const DEFAULT_WEAPON = 'tita';
export const weaponById = id => WEAPONS.find(w => w.id === id) || WEAPONS.find(w => w.id === DEFAULT_WEAPON);

const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, Math.round(v)));
export const hex = c => '#' + c.toString(16).padStart(6, '0');

// Barras da tela de seleção (0–100), derivadas dos números reais da arma.
export function statBars(w) {
  const prec = w.pellets > 1 ? 100 - w.pelletSpread * 1000 : 100 - w.spread * (w.ads ?? 0.5) * 2 * 2800;
  return [
    ['Dano', clamp(100 * Math.sqrt((w.dmg * w.pellets) / 110))],
    ['Cadência', clamp(100 * Math.sqrt(1 / w.cd / 18))],
    ['Precisão', clamp(prec, 5)],
    ['Alcance', clamp((100 * (w.range + w.fall * 0.5)) / 110)],
    ['Mobilidade', clamp(((w.speed - 0.78) / 0.34) * 100)],
  ];
}

// Silhueta lateral da arma (mesmas peças do modelo 3D) em SVG.
const UI_COL = { M: '#6a7284', B: '#3b404d', W: '#a06a3e', G: '#b8bfcc' };
export function iconSVG(w) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  const rects = w.parts.map(([x, y, z, pw, ph, pd, m]) => {
    const l = -z - pd / 2, t = -y - ph / 2;
    x0 = Math.min(x0, l); x1 = Math.max(x1, l + pd); y0 = Math.min(y0, t); y1 = Math.max(y1, t + ph);
    const fill = m === 'A' || m === 'E' ? hex(w.color) : UI_COL[m];
    return `<rect x="${l.toFixed(3)}" y="${t.toFixed(3)}" width="${pd.toFixed(3)}" height="${ph.toFixed(3)}" rx="0.006" fill="${fill}"${m === 'E' ? ' opacity=".95"' : ''}/>`;
  }).join('');
  const p = 0.04;
  return `<svg viewBox="${(x0 - p).toFixed(3)} ${(y0 - p).toFixed(3)} ${(x1 - x0 + 2 * p).toFixed(3)} ${(y1 - y0 + 2 * p).toFixed(3)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" stroke="#0b0f1a" stroke-width="0.004">${rects}</svg>`;
}
