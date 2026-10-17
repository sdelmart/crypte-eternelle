import { Settings } from '../core/settings.js';
import { Input, keyLabel } from '../core/input.js';

export const fmtTime = s => {
  s = Math.floor(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const DOOR_ROT = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 };
export const DOOR_COLORS = { boss: '#dc2626', treasure: '#fbbf24', shop: '#38bdf8', secret: '#fde047', challenge: '#a855f7' };
export const DOOR_ICONS = { boss: '💀', treasure: '👑', shop: '🪙', challenge: '⚔️' };
export const CREDITS = [
  ['title', 'CRYPTE ÉTERNELLE'],
  ['gap'],
  ['head', 'Conception, programmation et design'],
  ['line', 'Scott'],
  ['gap'],
  ['head', 'Musique et effets sonores'],
  ['line', 'Générés en temps réel avec la Web Audio API'],
  ['gap'],
  ['head', 'Polices'],
  ['line', 'Cinzel — Natanael Gama'],
  ['line', 'Outfit — Rodrigo Fuenzalida'],
  ['line', 'SIL Open Font License'],
  ['gap'],
  ['head', 'Outils'],
  ['line', 'JavaScript, Canvas 2D, Vite, Vitest, ESLint, Prettier'],
  ['gap'],
  ['gap'],
  ['title', "Merci d'avoir joué !"],
];

/** Texte d'une touche selon l'appareil utilisé */
export function bindText(action) {
  const pad = { dash: 'A', bomb: 'X', active: 'Y', map: 'Select' };
  if (Input.lastDevice === 'pad') return pad[action] || action;
  if (Input.lastDevice === 'touch') return { dash: '💨', bomb: '💣', active: '✦', map: 'haut de l’écran' }[action] || action;
  return keyLabel(Settings.keys[action]);
}
