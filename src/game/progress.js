import { Store } from '../core/utils.js';
import { Sfx } from '../core/audio.js';
import { CHARACTERS } from '../data/items.js';
import { ACHIEVEMENT_BY_ID } from '../data/achievements.js';
import { MAX_FLOOR, TUTORIAL_STEPS } from './constants.js';

// Succès, tutoriel, fin de partie et sauvegarde de la progression.
export function loadMeta(raw = Store.get('crypte_meta', null)) {
  const m = raw || {};
  m.souls = m.souls || 0;
  m.up = m.up || {};
  m.seen = m.seen || [];
  m.unlocked = m.unlocked || ['mage'];
  m.ach = m.ach || [];
  m.board = m.board || [];
  m.char = m.char || 'mage';
  m.tutorialDone = !!m.tutorialDone;
  m.stats = Object.assign(
    { runs: 0, kills: 0, wins: 0, bosses: 0, deaths: 0, time: 0, bestFloor: 0, fastWin: 0, secrets: 0, elites: 0, nightmareWins: 0 },
    m.stats || {},
  );
  m.stats.bestFloor = Math.max(m.stats.bestFloor, Store.get('crypte_best', 0));
  return m;
}

/** Score d'une partie (classement local) */
export function computeScore(r) {
  const base = r.floor * 1000 + r.kills * 10 + r.bosses * 500 + r.secrets * 200;
  const winBonus = r.win ? 5000 + Math.max(0, 1800 - Math.floor(r.time)) * 2 : 0;
  return Math.round((base + winBonus) * (r.nightmare ? 1.5 : 1));
}

/** Ajoute une partie au classement (10 meilleures) et renvoie son rang, ou 0 */
export function recordRun(board, entry) {
  board.push(entry);
  board.sort((a, b) => b.score - a.score);
  board.length = Math.min(board.length, 10);
  return board.indexOf(entry) + 1;
}

export const ProgressMixin = {
  unlock(id) {
    const m = this.meta;
    if (!ACHIEVEMENT_BY_ID[id] || m.ach.includes(id)) return;
    m.ach.push(id);
    this.saveMeta();
    this.achQueue.push(ACHIEVEMENT_BY_ID[id]);
  },

  updateAchToast(dt) {
    if (this.achToast) {
      this.achToast.t -= dt;
      if (this.achToast.t <= 0) this.achToast = null;
    } else if (this.achQueue.length) {
      this.achToast = { a: this.achQueue.shift(), t: 3.6 };
      Sfx.play('achievement');
    }
  },

  advanceTutorial() {
    const t = this.tut;
    if (!t) return;
    t.step++;
    t.t = 0;
    Sfx.play('click');
    // bombe d'entraînement offerte : le tutoriel ne doit pas coûter la seule bombe du joueur
    if (TUTORIAL_STEPS[t.step] === 'bomb') {
      this.player.bombs++;
      this.addText(this.player.x, this.player.y - 30, "+1 bombe d'entraînement", '#e5e7eb', 14);
    }
    if (t.step >= TUTORIAL_STEPS.length) this.finishTutorial(true);
  },

  finishTutorial(done) {
    this.tut = null;
    this.meta.tutorialDone = true;
    this.saveMeta();
    if (done) this.toast = { icon: '🎓', title: 'Tutoriel terminé', desc: 'Bonne descente !', t: 2.5 };
  },

  updateTutorial(dt) {
    const t = this.tut,
      p = this.player;
    if (!t) return;
    t.t += dt;
    const step = TUTORIAL_STEPS[t.step];
    if ((step === 'move' && p.traveled > 160) || (step === 'shoot' && p.shots >= 6) || (step === 'dash' && p.dashes >= 1))
      this.advanceTutorial();
  },

  onBombPlaced() {
    this.bombsPlaced++;
    if (this.tut && TUTORIAL_STEPS[this.tut.step] === 'bomb') {
      // la bombe du tutoriel ne blesse pas le joueur
      this.bombs[this.bombs.length - 1].safe = true;
      this.advanceTutorial();
    }
  },

  startDeath() {
    this.dying = 1.8;
    Sfx.play('death');
    this.shake(18);
    const p = this.player;
    this.spark(p.x, p.y, p.char.body, 40, 260, 5, 1.2);
    this.spark(p.x, p.y, '#ef4444', 20, 180, 4, 1);
    this.updateMusic();
  },

  gameOver(win) {
    this.inRun = false;
    this.dying = 0;
    const m = this.meta,
      st = m.stats,
      r = this.stats;
    const souls = Math.round((this.floor * 12 + r.kills + r.bosses * 25 + r.secrets * 10 + (win ? 100 : 0)) * (this.nightmare ? 1.5 : 1));
    m.souls += souls;
    st.kills += r.kills;
    st.bosses += r.bosses;
    st.time += r.time;
    st.secrets += r.secrets;
    st.elites += r.elites;
    st.bestFloor = Math.max(st.bestFloor, win ? MAX_FLOOR + 1 : this.floor);
    if (win) {
      st.wins++;
      if (this.nightmare) st.nightmareWins++;
      if (!st.fastWin || r.time < st.fastWin) st.fastWin = r.time;
      this.unlock('win');
      this.unlock('win_' + this.player.char.id);
      if (this.nightmare) this.unlock('nightmare');
      if (r.time < 720) this.unlock('fast');
    } else st.deaths++;
    const unlocks = [];
    for (const ch of CHARACTERS) {
      if (ch.unlock && !m.unlocked.includes(ch.id) && ch.unlock.check(m)) {
        m.unlocked.push(ch.id);
        unlocks.push(ch);
      }
    }
    const run = {
      floor: this.floor,
      kills: r.kills,
      bosses: r.bosses,
      secrets: r.secrets,
      time: r.time,
      win,
      nightmare: this.nightmare,
    };
    const entry = {
      score: computeScore(run),
      char: this.player.char.id,
      floor: this.floor,
      win,
      time: r.time,
      seed: this.seed,
      nightmare: this.nightmare,
      daily: this.daily,
      date: new Date().toISOString().slice(0, 10),
    };
    const rank = recordRun(m.board, entry);
    this.saveMeta();
    this.lastRun = {
      ...run,
      souls,
      score: entry.score,
      rank,
      seed: this.seed,
      daily: this.daily,
      items: this.player.items.slice(),
      unlocks,
      char: this.player.char,
    };
    this.setState(win ? 'credits' : 'dead');
    Sfx.play(win ? 'victory' : 'death');
    if (unlocks.length) this.later(0.9, () => Sfx.play('unlock'));
  },
};
