import { COLS, ROWS, W, H, rand, lerp, Store, sanitizeSeed } from '../core/utils.js';
import { Sfx, Music } from '../core/audio.js';
import { Input } from '../core/input.js';
import { CHARACTERS } from '../data/items.js';
import { RunMixin } from './run.js';
import { CombatMixin } from './combat.js';
import { LootMixin } from './loot.js';
import { ProgressMixin, loadMeta } from './progress.js';

export { MAX_FLOOR, BOSS_BY_FLOOR, MENU_STATES, TUTORIAL_STEPS } from './constants.js';
export { loadMeta, computeScore, recordRun } from './progress.js';

export function parseSeedUrl(search) {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const raw = params.get('seed');
  const seed = sanitizeSeed(raw || '');
  if (!seed) return null;
  const nm = params.get('nightmare');
  return { seed, nightmare: nm === '1' || nm === 'true' };
}

export function buildSeedUrl(seed, nightmare = false, base = typeof location !== 'undefined' ? location.origin + location.pathname : '') {
  const clean = sanitizeSeed(seed || '');
  if (!clean) return base;
  const q = `?seed=${encodeURIComponent(clean)}` + (nightmare ? '&nightmare=1' : '');
  return base + q;
}

// Objet central du jeu : état, transitions d'écran et boucle de mise à jour.
// Les autres responsabilités sont réparties dans les modules run, combat, loot et progress.
export const Game = {
  state: 'menu',
  prevState: 'menu',
  stateT: 0,
  t: 0,
  buttons: [],
  focus: 0,
  fade: 0,
  particles: [],
  texts: [],
  bullets: [],
  enemies: [],
  hazards: [],
  bombs: [],
  delayed: [],
  shakeAmt: 0,
  flash: 0,
  toast: null,
  banner: null,
  trans: null,
  fieldT: 0,
  hitstop: 0,
  slowT: 0,
  timeWarp: 0,
  dying: 0,
  hbT: 0,
  spikeT: 0,
  inRun: false,
  confirmQuit: false,
  bigMap: false,
  menuEmbers: [],
  settingsReturn: 'menu',
  codexTab: 'items',
  achQueue: [],
  achToast: null,
  fps: 60,
  tut: null,
  runOpts: { nightmare: false, daily: false, seed: '' },
  seedEdit: null,

  init() {
    this.meta = loadMeta();
    this.field = new Int16Array(COLS * ROWS);
    for (let i = 0; i < 70; i++) this.menuEmbers.push({ x: rand(0, W), y: rand(0, H), s: rand(1, 3), v: rand(10, 40) });
    const shared = typeof location !== 'undefined' ? parseSeedUrl(location.search) : null;
    if (shared) {
      Object.assign(this.runOpts, { seed: shared.seed, nightmare: shared.nightmare, daily: false });
      this.setState('select');
      this.toast = {
        icon: '🔗',
        title: `Seed ${shared.seed}`,
        desc: shared.nightmare ? 'Mode Cauchemar chargé !' : 'Prêt à relever le défi !',
        t: 3.5,
      };
    } else {
      this.setState('menu');
    }
  },

  saveMeta() {
    Store.set('crypte_meta', this.meta);
  },

  onResize() {
    if (this.dungeon) for (const r of this.dungeon.rooms.values()) r.dirty = true;
  },

  setState(s) {
    if (s !== 'paused' && s !== 'settings' && s !== 'controls') this.confirmQuit = false;
    this.prevState = this.state;
    this.state = s;
    this.stateT = 0;
    this.focus = 0;
    const overlay = ['paused', 'settings', 'controls'];
    this.fade = overlay.includes(s) || overlay.includes(this.prevState) ? 0 : 0.35;
    if (s === 'select')
      this.focus = Math.max(
        0,
        CHARACTERS.findIndex(c => c.id === this.meta.char),
      );
    if (s === 'credits') this.creditsT = 0;
    this.updateMusic();
  },

  updateMusic() {
    const s = this.state;
    if (s === 'dead' || this.dying > 0) Music.play(null);
    else if (s === 'credits' || s === 'victory') Music.play('menu');
    else if (!this.inRun) Music.play('menu');
    else {
      const room = this.room,
        locked = room && room.locked;
      // chaque boss a son thème ; les salles de défi reprennent le thème de combat générique
      if (locked && room.type === 'boss') Music.play('boss_' + room.plan.boss);
      else if (locked && room.type === 'challenge') Music.play('boss');
      else Music.play('f' + (((this.floor - 1) % 5) + 1));
    }
    Music.duck(s === 'paused' || ((s === 'settings' || s === 'controls') && this.inRun));
  },

  toggleFullscreen() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
    } catch {
      /* non supporté (iPhone notamment) */
    }
  },

  later(t, fn) {
    this.delayed.push({ t, fn });
  },

  update(dt) {
    Input.gameplay = this.state === 'playing';
    Input.poll();
    this.t += dt;
    this.stateT += dt;
    this.fps = lerp(this.fps, 1 / Math.max(dt, 0.001), 0.05);
    this.fade = Math.max(0, this.fade - dt);
    this.updateAchToast(dt);
    Music.update();
    if (Input.act('mute')) Sfx.toggleMute();
    if (Input.act('fullscreen') && !this.seedEdit) this.toggleFullscreen();
    for (const m of this.menuEmbers) {
      m.y -= m.v * dt;
      if (m.y < -5) {
        m.y = H + 5;
        m.x = rand(0, W);
      }
    }
    if (this.state !== 'playing') {
      for (const d of this.delayed) {
        d.t -= dt;
        if (d.t <= 0) {
          d.done = true;
          d.fn();
        }
      }
      this.delayed = this.delayed.filter(d => !d.done);
    }

    if (this.state === 'playing') {
      if (Input.act('pause') && this.stateT > 0.1 && !this.dying) {
        this.setState('paused');
        return;
      }
      this.updatePlay(dt);
      return;
    }
    if (this.state === 'credits') {
      this.creditsT += dt;
      if ((Input.act('confirm') || Input.act('back') || Input.clicked) && this.stateT > 0.8) this.setState('victory');
      else if (this.creditsT > 30) this.setState('victory');
      return;
    }
    if (this.seedEdit) {
      this.updateSeedEdit();
      return;
    }
    if (this.state === 'paused' && Input.act('pause') && this.stateT > 0.1) {
      this.setState('playing');
      return;
    }
    this.updateMenuNav();
  },

  // Saisie de seed au clavier,

  updateSeedEdit() {
    for (const ch of Input.typed) if (/[a-z0-9]/i.test(ch) && this.seedEdit.length < 12) this.seedEdit += ch.toUpperCase();
    if (Input.keys.has('Backspace') && Input.pressed.has('Backspace')) this.seedEdit = this.seedEdit.slice(0, -1);
    if (Input.pressed.has('Enter') || Input.pressed.has('NumpadEnter')) {
      this.runOpts.seed = sanitizeSeed(this.seedEdit);
      this.runOpts.daily = false;
      this.seedEdit = null;
      Sfx.play('click');
    } else if (Input.pressed.has('Escape')) {
      this.seedEdit = null;
      Sfx.play('click');
    }
  },

  editSeed() {
    if (Input.lastDevice === 'touch' || Input.lastDevice === 'pad') {
      const v = window.prompt('Seed de la partie (lettres et chiffres) :', this.runOpts.seed || '');
      if (v !== null) {
        this.runOpts.seed = sanitizeSeed(v);
        this.runOpts.daily = false;
      }
      return;
    }
    this.seedEdit = this.runOpts.seed || '';
  },

  updateMenuNav() {
    const B = this.buttons;
    if (Input.clicked) {
      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (Input.mouse.x >= b.x && Input.mouse.x <= b.x + b.w && Input.mouse.y >= b.y && Input.mouse.y <= b.y + b.h) {
          this.focus = i;
          if (b.disabled) Sfx.play('deny');
          else {
            Sfx.play('click');
            b.action();
          }
          return;
        }
      }
    }
    if (!B.length) return;
    if (this.focus >= B.length) this.focus = 0;
    const cur = B[this.focus];
    const horiz = (Input.act('left') ? -1 : 0) + (Input.act('right') ? 1 : 0);
    if (horiz && cur && cur.onAdjust) {
      cur.onAdjust(horiz);
      Sfx.play('move');
    } else {
      const d = (Input.act('up') ? -1 : 0) + (Input.act('down') ? 1 : 0) + horiz;
      if (d) {
        this.focus = (this.focus + d + B.length) % B.length;
        Sfx.play('move');
      }
    }
    if (Input.act('confirm') && this.stateT > 0.4 && cur) {
      if (cur.disabled) Sfx.play('deny');
      else {
        Sfx.play('click');
        cur.action();
      }
      return;
    }
    if (Input.act('back') && this.stateT > 0.1) {
      if (this.state === 'paused') this.setState('playing');
      else if (this.state === 'settings') this.setState(this.settingsReturn);
      else if (this.state === 'controls') this.setState('settings');
      else if (['meta', 'codex', 'select'].includes(this.state)) this.setState('menu');
    }
  },

  updateFx(dt) {
    this.clearFx = Math.max(0, (this.clearFx || 0) - dt);
    for (const q of this.particles) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= Math.pow(0.05, dt);
      q.vy *= Math.pow(0.05, dt);
      q.life -= dt;
    }
    this.particles = this.particles.filter(q => q.life > 0);
    for (const q of this.texts) {
      q.y -= 40 * dt;
      q.life -= dt;
    }
    this.texts = this.texts.filter(q => q.life > 0);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 40);
    this.flash = Math.max(0, this.flash - dt);
    if (this.toast) {
      this.toast.t -= dt;
      if (this.toast.t <= 0) this.toast = null;
    }
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0) this.banner = null;
    }
  },
};

Object.assign(Game, RunMixin, CombatMixin, LootMixin, ProgressMixin);
