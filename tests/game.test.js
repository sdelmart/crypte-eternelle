import { describe, it, expect, beforeEach } from 'vitest';
import { Game, computeScore, recordRun, loadMeta, MAX_FLOOR, parseSeedUrl, buildSeedUrl } from '../src/game/game.js';
import { Input } from '../src/core/input.js';

/** Fait jouer une partie complète sans affichage : le joueur est invincible et les ennemis tombent vite. */
function autoplay(charId, opts = {}) {
  Game.runOpts = { nightmare: false, daily: false, seed: '', ...opts };
  Game.newRun(charId);
  const p = Game.player;
  for (let f = 1; f <= MAX_FLOOR && Game.inRun; f++) {
    const floorNo = Game.floor;
    for (const room of [...Game.dungeon.rooms.values()]) {
      if (Game.floor !== floorNo || !Game.inRun) break;
      Game.enterRoom(room, 'left');
      for (let i = 0; i < 1200 && Game.inRun && Game.floor === floorNo; i++) {
        p.iframes = 5;
        p.hp = p.maxHp;
        Game.state = 'playing';
        const e = Game.enemies[0];
        Input.mouse.down = !!e;
        if (e) {
          Input.mouse.x = e.x;
          Input.mouse.y = e.y + 64;
          if (i % 30 === 0) Game.damageEnemy(e, 80, 1, 0);
        }
        Game.updatePlay(1 / 60);
        Game.trans = null;
        Game.hitstop = 0;
        if (!Game.enemies.length && !Game.hazards.length && i > 60) break;
      }
    }
    if (!Game.inRun) break;
    if (Game.floor === floorNo && Game.floor < MAX_FLOOR) {
      Game.floor++;
      Game.loadFloor();
    } else if (Game.floor >= MAX_FLOOR) {
      // laisse s'écouler le ralenti et le délai de victoire après le dernier boss
      for (let i = 0; i < 600 && Game.state === 'playing'; i++) Game.updatePlay(1 / 30);
    }
  }
  Input.mouse.down = false;
}

beforeEach(() => {
  Game.meta = loadMeta({});
  Game.meta.tutorialDone = true;
  Game.init();
  Game.meta.tutorialDone = true;
});

describe('partie complète (sans affichage)', () => {
  it.each(['mage', 'rogue', 'knight'])('%s termine la crypte sans erreur', charId => {
    Game.meta.unlocked = ['mage', 'rogue', 'knight'];
    autoplay(charId);
    expect(Game.state).toBe('credits');
    expect(Game.lastRun.win).toBe(true);
    expect(Game.meta.stats.wins).toBe(1);
    expect(Game.meta.board).toHaveLength(1);
    expect(Game.meta.ach).toContain('win');
  });

  it('le mode Cauchemar renforce les ennemis', () => {
    Game.meta.stats.wins = 1;
    Game.runOpts = { nightmare: true, daily: false, seed: 'NM1' };
    Game.newRun('mage');
    const room = [...Game.dungeon.rooms.values()].find(r => r.type === 'normal');
    Game.enterRoom(room, 'left');
    const hard = Game.enemies.find(e => !e.elite);
    Game.runOpts = { nightmare: false, daily: false, seed: 'NM1' };
    Game.newRun('mage');
    Game.enterRoom(
      [...Game.dungeon.rooms.values()].find(r => r.type === 'normal'),
      'left',
    );
    const normal = Game.enemies.find(e => e.type === hard.type && !e.elite);
    expect(hard.maxHp).toBeCloseTo(normal.maxHp * 1.5);
  });

  it('une même seed donne le même donjon et les mêmes objets', () => {
    const plan = () =>
      [...Game.dungeon.rooms.values()]
        .map(r => ({ type: r.type, x: r.gx, y: r.gy, plan: JSON.stringify(r.plan) }))
        .sort((a, b) => a.x - b.x || a.y - b.y);
    Game.runOpts = { nightmare: false, daily: false, seed: 'PARTAGE' };
    Game.newRun('mage');
    const a = plan();
    Game.newRun('rogue');
    expect(plan()).toEqual(a);
  });

  it('la mort mène à l’écran de fin et compte dans les statistiques', () => {
    Game.newRun('mage');
    Game.player.iframes = 0;
    Game.player.hurt(99, Game);
    for (let i = 0; i < 200 && Game.state === 'playing'; i++) Game.updatePlay(1 / 60);
    expect(Game.state).toBe('dead');
    expect(Game.meta.stats.deaths).toBe(1);
  });
});

describe('score et classement', () => {
  const run = over => ({ floor: 3, kills: 50, bosses: 2, secrets: 1, time: 600, win: false, nightmare: false, ...over });
  it('une victoire rapporte plus qu’une défaite', () => {
    expect(computeScore(run({ win: true, floor: 5 }))).toBeGreaterThan(computeScore(run({ floor: 5 })));
  });
  it('gagner plus vite rapporte plus', () => {
    expect(computeScore(run({ win: true, time: 500 }))).toBeGreaterThan(computeScore(run({ win: true, time: 900 })));
  });
  it('le mode Cauchemar multiplie le score', () => {
    expect(computeScore(run({ nightmare: true }))).toBe(Math.round(computeScore(run()) * 1.5));
  });
  it('le classement garde les 10 meilleures parties, triées', () => {
    const board = [];
    for (let i = 0; i < 15; i++) recordRun(board, { score: i * 100 });
    expect(board).toHaveLength(10);
    expect(board[0].score).toBe(1400);
    expect(board.every((e, i) => i === 0 || board[i - 1].score >= e.score)).toBe(true);
    expect(recordRun(board, { score: 1 })).toBe(0);
    expect(recordRun(board, { score: 9999 })).toBe(1);
  });
});

describe('sauvegarde', () => {
  it('une ancienne sauvegarde est complétée sans perte', () => {
    const m = loadMeta({ souls: 120, up: { hp: 1 }, stats: { runs: 4 } });
    expect(m.souls).toBe(120);
    expect(m.up.hp).toBe(1);
    expect(m.stats.runs).toBe(4);
    expect(m.stats.elites).toBe(0);
    expect(m.unlocked).toEqual(['mage']);
    expect(m.board).toEqual([]);
  });
});

describe('règles de jeu', () => {
  it('chaque étage a son propre boss', () => {
    Game.runOpts = { nightmare: false, daily: false, seed: 'BOSS' };
    Game.newRun('mage');
    const bosses = [];
    for (let f = 1; f <= MAX_FLOOR; f++) {
      if (f > 1) {
        Game.floor = f;
        Game.loadFloor();
      }
      bosses.push([...Game.dungeon.rooms.values()].find(r => r.type === 'boss').plan.boss);
    }
    expect(new Set(bosses).size).toBe(MAX_FLOOR);
    expect(bosses[3]).toBe('frost');
  });

  it('les récompenses de fin de salle et les coffres suivent la seed', () => {
    const snapshot = () => {
      Game.runOpts = { nightmare: false, daily: false, seed: 'BUTIN' };
      Game.newRun('mage');
      return [...Game.dungeon.rooms.values()].map(r => [r.plan.clear, r.plan.chestSeed, r.plan.coins]);
    };
    expect(snapshot()).toEqual(snapshot());
  });

  it("il faut rester un instant sur un article de boutique pour l'acheter", () => {
    Game.runOpts = { nightmare: false, daily: false, seed: 'SHOP' };
    Game.newRun('mage');
    const shop = [...Game.dungeon.rooms.values()].find(r => r.type === 'shop');
    Game.enterRoom(shop, 'left');
    const p = Game.player,
      art = shop.pickups.find(k => k.kind === 'bomb');
    p.coins = 50;
    p.x = art.x;
    p.y = art.y;
    Game.updatePickups(0.2);
    expect(p.coins).toBe(50);
    for (let i = 0; i < 30; i++) Game.updatePickups(1 / 60);
    expect(p.coins).toBe(50 - art.price);
  });

  it('la bombe du tutoriel est offerte et ne blesse pas le joueur', () => {
    Game.meta.tutorialDone = false;
    Game.newRun('mage');
    const p = Game.player;
    while (Game.tut.step < 3) Game.advanceTutorial();
    expect(p.bombs).toBe(2);
    p.bombs--;
    Game.bombs.push({ x: p.x, y: p.y, t: 0.01, max: 1.5, r: 95 });
    Game.onBombPlaced();
    const hp = p.hp;
    p.iframes = 0;
    for (let i = 0; i < 10; i++) Game.updatePlay(1 / 60);
    expect(p.hp).toBe(hp);
  });
});

describe('partage de seed par URL', () => {
  it('extrait la seed et le mode cauchemar depuis la query string', () => {
    expect(parseSeedUrl('?seed=crypte42')).toEqual({ seed: 'CRYPTE42', nightmare: false });
    expect(parseSeedUrl('?seed=abc-99&nightmare=1')).toEqual({ seed: 'ABC99', nightmare: true });
    expect(parseSeedUrl('')).toBeNull();
    expect(parseSeedUrl('?seed=!!!')).toBeNull();
  });

  it('construit un lien partageable propre', () => {
    expect(buildSeedUrl('boss7', false, 'https://exemple.fr/')).toBe('https://exemple.fr/?seed=BOSS7');
    expect(buildSeedUrl('boss7', true, 'https://exemple.fr/')).toBe('https://exemple.fr/?seed=BOSS7&nightmare=1');
  });
});
