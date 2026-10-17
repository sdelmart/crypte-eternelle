import {
  TILE,
  COLS,
  ROWS,
  RW,
  RH,
  DOORS,
  OPP,
  TAU,
  rand,
  randi,
  clamp,
  dist,
  makeRng,
  hashSeed,
  randomSeed,
  dailySeed,
  sanitizeSeed,
} from '../core/utils.js';
import { Sfx } from '../core/audio.js';
import { Input } from '../core/input.js';
import { ITEMS, ACTIVES, ACTIVE_BY_ID, CHARACTERS } from '../data/items.js';
import { generateFloor } from '../world/dungeon.js';
import { Player, Enemy, ENEMY_POOLS } from '../world/entities.js';
import { BOSS_BY_FLOOR, TUTORIAL_STEPS, SPIKE_CYCLE } from './constants.js';

// Déroulement d'une partie : étages, salles, ennemis et boucle de jeu.
export const RunMixin = {
  nightmareUnlocked() {
    return this.meta.stats.wins > 0 || this.meta.stats.bestFloor >= 4;
  },

  newRun(charId) {
    const ch = CHARACTERS.find(c => c.id === charId) || CHARACTERS[0];
    const o = this.runOpts;
    this.meta.char = ch.id;
    this.nightmare = o.nightmare && this.nightmareUnlocked();
    this.daily = o.daily;
    this.seed = o.daily ? dailySeed() : sanitizeSeed(o.seed) || randomSeed();
    this.rng = makeRng(hashSeed(this.seed));
    const up = this.meta.up,
      p = (this.player = new Player(ch));
    p.maxHp += (up.hp || 0) * 2;
    p.hp = p.maxHp;
    p.dmg += (up.dmg || 0) * 0.5;
    p.coins = (up.coins || 0) * 5;
    p.dashCooldown *= Math.pow(0.85, up.dash || 0);
    this.pool = this.rng.shuffle(ITEMS.map(i => i.id));
    this.activePool = this.rng.shuffle(ACTIVES.map(i => i.id));
    this.floor = 1;
    this.stats = { kills: 0, bosses: 0, time: 0, secrets: 0, elites: 0 };
    Object.assign(this, {
      victoryT: 0,
      toast: null,
      dying: 0,
      slowT: 0,
      hitstop: 0,
      timeWarp: 0,
      delayed: [],
      bombs: [],
      inRun: true,
      bigMap: false,
      bossRef: null,
      bombsPlaced: 0,
    });
    this.tut = this.meta.tutorialDone ? null : { step: 0, t: 0 };
    this.meta.stats.runs++;
    this.saveMeta();
    if (up.start) this.giveItem(this.pool.pop());
    this.loadFloor();
    this.setState('playing');
  },

  loadFloor() {
    this.dungeon = generateFloor(this.floor, makeRng(this.rng.next() * 4294967296));
    this.theme = this.dungeon.theme;
    this.planFloor();
    this.enterRoom(this.dungeon.start, null);
    this.banner = { title: `Étage ${this.floor}`, sub: this.nightmare ? `${this.theme.name} · Cauchemar` : this.theme.name, t: 2.6 };
  },
  /** Tire à l'avance le contenu de chaque salle : une même seed donne le même donjon et les mêmes objets */
  planFloor() {
    const R = this.rng,
      f = this.floor;
    const pool = ENEMY_POOLS[Math.min(f, ENEMY_POOLS.length) - 1];
    const eliteChance = (0.05 + 0.03 * f) * (this.nightmare ? 2 : 1);
    const wave = n => {
      const list = [];
      let elites = 0;
      for (let i = 0; i < n; i++) {
        // le tirage est toujours consommé : même seed, mêmes types d'ennemis quel que soit le mode
        const roll = R.chance(eliteChance),
          elite = elites < 1 && roll;
        if (elite) elites++;
        list.push({ type: R.choice(pool), elite });
      }
      return list;
    };
    const passive = () => {
      const id = this.pool.pop();
      return id ? { kind: 'item', id } : null;
    };
    const active = () => {
      const id = this.activePool.pop();
      return id ? { kind: 'active', id } : passive();
    };
    const rooms = [...this.dungeon.rooms.values()].sort((a, b) => a.gy - b.gy || a.gx - b.gx);
    for (const room of rooms) {
      // tirages de butin propres à la salle (récompense de fin, coffres) : reproductibles avec la seed
      const plan = {
        enemies: [],
        waves: [],
        items: [],
        clear: [R.next(), R.next()],
        chestSeed: Math.floor(R.next() * 4294967296),
        coins: R.randi(6, 9),
      };
      if (room.type === 'normal') plan.enemies = wave(Math.min(10, R.randi(3, 5) + Math.floor(f * 0.8)));
      else if (room.type === 'challenge') {
        plan.waves = [wave(4 + f), wave(5 + f)];
        plan.items = [passive()];
      } else if (room.type === 'treasure') plan.items = [R.chance(0.3) ? active() : passive()];
      else if (room.type === 'shop') plan.items = [passive(), passive(), R.chance(0.5) ? active() : null];
      else if (room.type === 'secret') plan.items = [R.chance(0.55) ? passive() : null];
      else if (room.type === 'boss') {
        plan.boss = BOSS_BY_FLOOR[f - 1] || 'lich';
        plan.items = [passive()];
      }
      room.plan = plan;
    }
  },

  neighbor(room, dir) {
    const D = DOORS[dir];
    return this.dungeon.rooms.get(room.gx + D.dx + ',' + (room.gy + D.dy));
  },

  enterRoom(room, dir) {
    const from = this.room;
    this.room = room;
    room.visited = true;
    this.bullets.length = 0;
    this.enemies.length = 0;
    this.hazards.length = 0;
    this.texts.length = 0;
    this.bombs.length = 0;
    this.timeWarp = 0;
    this.spikeT = 0;
    this.particles = this.particles.filter(p => !p.ghost);
    const p = this.player;
    if (dir) {
      const D = DOORS[OPP[dir]];
      p.x = (D.tx + 0.5) * TILE - D.dx * TILE * 0.95;
      p.y = (D.ty + 0.5) * TILE - D.dy * TILE * 0.95;
    } else {
      p.x = RW / 2;
      p.y = RH / 2 + 60;
    }
    p.vx = p.vy = 0;
    p.dashTime = 0;
    if (!room.spawned) {
      room.spawned = true;
      this.populate(room);
    }
    if (room.type === 'challenge' && !room.cleared && !room.started) {
      room.started = true;
      room.waveIdx = 0;
      this.spawnWave(room.plan.waves[0]);
      this.banner = { title: 'Salle de défi', sub: `Survis à ${room.plan.waves.length} vagues`, t: 2.2, boss: true };
      Sfx.play('wave');
    }
    room.locked = this.enemies.length > 0;
    if (room.type === 'secret' && !room.announced) {
      room.announced = true;
      this.stats.secrets++;
      if (this.meta.stats.secrets + this.stats.secrets >= 5) this.unlock('secrets');
      this.toast = { icon: '🔑', title: 'Salle secrète !', desc: 'Tu as trouvé un passage caché.', t: 2.6 };
    }
    if (this.tut && this.tut.step === TUTORIAL_STEPS.indexOf('explore') && from && from !== room) this.advanceTutorial();
    this.computeField();
    this.updateMusic();
  },

  addEnemy(type, x, y, elite = false, spawnT = null) {
    const e = new Enemy(type, x, y, this.floor, false, elite, this.nightmare ? 1.5 : 1);
    if (this.nightmare) e.speed *= 1.1;
    if (spawnT !== null) e.spawnT = e.spawnMax = spawnT;
    this.enemies.push(e);
    return e;
  },

  spawnWave(list) {
    for (const en of list) {
      const pos = this.freeSpot(200);
      if (pos) this.addEnemy(en.type, pos.x, pos.y, en.elite);
    }
  },

  populate(room) {
    const plan = room.plan,
      f = this.floor;
    if (room.type === 'normal') this.spawnWave(plan.enemies);
    else if (room.type === 'treasure') this.placeReward(plan.items[0], RW / 2, RH / 2);
    else if (room.type === 'shop') {
      const slots = [];
      for (const it of plan.items.slice(0, 2)) if (it) slots.push({ type: 'shop', kind: 'item', id: it.id, price: 12 + f * 3 });
      if (plan.items[2]) slots.push({ type: 'shop', kind: 'active', id: plan.items[2].id, price: 10 + f * 2 });
      slots.push({ type: 'shop', kind: 'heart', id: 'heart', price: 5 });
      slots.push({ type: 'shop', kind: 'bomb', id: 'bomb', price: 4 });
      slots.push({ type: 'shop', kind: 'key', id: 'key', price: 6 });
      const gap = 128,
        x0 = RW / 2 - ((slots.length - 1) * gap) / 2;
      slots.forEach((s, i) => room.pickups.push({ ...s, x: x0 + i * gap, y: RH / 2 + 20 }));
    } else if (room.type === 'secret') {
      if (plan.items[0]) this.placeReward(plan.items[0], RW / 2, RH / 2);
      else {
        for (let i = plan.coins; i > 0; i--) room.pickups.push({ type: 'coin', x: RW / 2 + rand(-90, 90), y: RH / 2 + rand(-50, 50) });
        room.pickups.push({ type: 'bomb', x: RW / 2 - 70, y: RH / 2 + 90 }, { type: 'key', x: RW / 2 + 70, y: RH / 2 + 90 });
      }
      room.pickups.push(this.makeChest(room, true, RW / 2, RH / 2 + 150));
    } else if (room.type === 'boss') {
      const boss = new Enemy(plan.boss, RW / 2, RH / 2 - 90, f, true, false, this.nightmare ? 1.4 : 1);
      this.enemies.push(boss);
      this.bossRef = boss;
      this.bossHit = false;
      this.banner = { title: boss.def.name, sub: 'BOSS', t: 2.4, boss: true };
      Sfx.play('boss');
    }
  },

  placeReward(it, x, y) {
    const room = this.room;
    if (!it) room.pickups.push({ type: 'heart', x, y });
    else if (it.kind === 'active')
      room.pickups.push({ type: 'active', id: it.id, charge: ACTIVE_BY_ID[it.id].charge, x, y, pedestal: true });
    else room.pickups.push({ type: 'item', id: it.id, x, y });
  },

  freeSpot(minD) {
    for (let i = 0; i < 80; i++) {
      const tx = randi(1, COLS - 2),
        ty = randi(1, ROWS - 2);
      if (this.room.tiles[ty][tx] !== 0) continue;
      const x = (tx + 0.5) * TILE + rand(-10, 10),
        y = (ty + 0.5) * TILE + rand(-10, 10);
      if (Math.hypot(x - this.player.x, y - this.player.y) < minD) continue;
      return { x, y };
    }
    return null;
  },

  spawnEnemy(type, x, y, spawnT = 0.5) {
    return this.addEnemy(type, clamp(x, TILE + 16, RW - TILE - 16), clamp(y, TILE + 16, RH - TILE - 16), false, spawnT);
  },

  computeField() {
    const f = this.field;
    f.fill(9999);
    const p = this.player;
    const sx = clamp(Math.floor(p.x / TILE), 0, COLS - 1),
      sy = clamp(Math.floor(p.y / TILE), 0, ROWS - 1);
    const q = [sx + sy * COLS];
    f[q[0]] = 0;
    let h = 0;
    while (h < q.length) {
      const i = q[h++],
        x = i % COLS,
        y = (i / COLS) | 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx,
          ny = y + dy,
          ni = nx + ny * COLS;
        if (this.room.solidFor(nx, ny, false) || f[ni] !== 9999) continue;
        f[ni] = f[i] + 1;
        q.push(ni);
      }
    }
  },

  updatePlay(rawDt) {
    const p = this.player,
      room = this.room;
    if (this.hitstop > 0) {
      this.hitstop -= rawDt;
      return;
    }
    let dt = rawDt;
    if (this.dying > 0) {
      this.dying -= rawDt;
      if (this.dying <= 0) {
        this.gameOver(false);
        return;
      }
      dt *= 0.3;
    } else if (this.slowT > 0) {
      this.slowT -= rawDt;
      dt *= 0.35;
    }
    // le sablier ralentit tout sauf le joueur
    if (this.timeWarp > 0) this.timeWarp -= rawDt;
    const edt = this.timeWarp > 0 ? dt * 0.35 : dt;

    if (!this.dying) this.stats.time += rawDt;
    this.updateFx(dt);
    for (const d of this.delayed) {
      d.t -= rawDt;
      if (d.t <= 0) {
        d.done = true;
        d.fn();
      }
    }
    this.delayed = this.delayed.filter(d => !d.done);

    if (this.trans) {
      this.trans.t += rawDt;
      if (!this.trans.done && this.trans.t >= 0.18) {
        this.trans.done = true;
        this.trans.action();
      }
      if (this.trans.t >= 0.36) this.trans = null;
      return;
    }
    if (this.victoryT > 0) {
      this.victoryT -= rawDt;
      if (this.victoryT <= 0) {
        this.gameOver(true);
        return;
      }
    }

    if (!this.dying) {
      p.update(dt, this);
      this.updateTutorial(dt);
    }

    // portes
    if (!room.locked && !this.dying) {
      const m = TILE * 0.42;
      for (const d in room.doors) {
        if (room.hidden[d]) continue;
        const out =
          (d === 'left' && p.x < m) || (d === 'right' && p.x > RW - m) || (d === 'up' && p.y < m) || (d === 'down' && p.y > RH - m);
        if (out) {
          const n = this.neighbor(room, d);
          this.trans = { t: 0, done: false, action: () => this.enterRoom(n, d) };
          Sfx.play('door');
          return;
        }
      }
    }

    this.fieldT -= dt;
    if (this.fieldT <= 0) {
      this.fieldT = 0.15;
      this.computeField();
    }

    // pointes
    if (room.spikes.length) {
      const before = this.spikeLevel();
      this.spikeT += edt;
      const lvl = this.spikeLevel();
      if (lvl === 1 && before < 1) Sfx.play('spike');
      if (lvl === 1 && !this.dying && room.spikeAt(p.x, p.y + 6)) p.hurt(1, this);
    }

    // ennemis
    for (const e of this.enemies) {
      e.update(edt, this);
      if (e.spawnT > 0 || e.dead) continue;
      const d = dist(e, p);
      if (!e.invuln && e.z < 25 && d < e.r + p.r * 0.75) p.hurt(e.contact, this);
      if (p.dashTime > 0 && p.dashDmg && !p.dashHit.has(e) && d < e.r + p.r + 6) {
        p.dashHit.add(e);
        this.damageEnemy(e, p.dmg * 2, e.x - p.x, e.y - p.y);
      }
    }
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (a.boss || a.spawnT > 0) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (b.boss || b.spawnT > 0 || a.fly !== b.fly) continue;
        const d = dist(a, b),
          min = a.r + b.r;
        if (d < min && d > 0.01) {
          const push = (min - d) / 2,
            nx = (b.x - a.x) / d,
            ny = (b.y - a.y) / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }

    // orbes
    if (p.orbitals > 0 && p.hp > 0) {
      for (let i = 0; i < p.orbitals; i++) {
        const a = this.t * 3 + (i * TAU) / p.orbitals,
          o = { x: p.x + Math.cos(a) * 48, y: p.y + Math.sin(a) * 48 };
        for (const e of this.enemies) {
          if (e.spawnT > 0 || e.dead || e.invuln || e.orbCd > 0) continue;
          if (dist(e, o) < e.r + 10) {
            e.orbCd = 0.3;
            this.damageEnemy(e, 2 + p.dmg * 0.5, e.x - p.x, e.y - p.y);
          }
        }
        for (const b of this.bullets)
          if (!b.friendly && !b.dead && dist(b, o) < b.r + 10) {
            b.dead = true;
            this.spark(b.x, b.y, '#a5b4fc', 4, 80, 2);
          }
      }
    }

    this.updateBullets(dt, edt);

    // bombes
    for (const b of this.bombs) {
      b.t -= dt;
      if (Math.random() < 0.3)
        this.particles.push({
          x: b.x + 10,
          y: b.y - 22,
          vx: rand(-20, 20),
          vy: rand(-60, -20),
          life: 0.3,
          max: 0.3,
          size: 2.5,
          color: '#fde047',
        });
      if (b.t <= 0) {
        b.dead = true;
        this.explode(b.x, b.y, b.r, (b.big ? 30 : 14) + this.floor * 3, true, b.safe);
      }
    }
    this.bombs = this.bombs.filter(b => !b.dead);

    // dangers : pierres qui tombent et bombes lancées
    for (const h of this.hazards) {
      h.t -= edt;
      if (h.t <= 0) {
        h.dead = true;
        if (h.kind === 'lob') {
          Sfx.play('boom');
          this.spark(h.x, h.y, '#fb923c', 22, 240, 4, 0.5);
          this.particles.push({ x: h.x, y: h.y, vx: 0, vy: 0, life: 0.25, max: 0.25, size: h.r, color: '#fed7aa', ring: true });
          this.shake(5);
        } else {
          this.shake(4);
          this.spark(h.x, h.y, '#a8a29e', 12, 180, 4);
        }
        if (dist(h, p) < h.r + p.r * 0.6) p.hurt(1, this);
      }
    }
    this.hazards = this.hazards.filter(h => !h.dead);
    this.enemies = this.enemies.filter(e => !e.dead);

    if (!this.dying) this.updatePickups(dt);

    // salle nettoyée
    if (room.locked && this.enemies.length === 0) this.onRoomCleared();

    // trappe
    if (room.trapdoor && !this.dying && dist(room.trapdoor, p) < 28) {
      room.trapdoor = null;
      Sfx.play('stairs');
      this.trans = {
        t: 0,
        done: false,
        action: () => {
          this.floor++;
          this.loadFloor();
        },
      };
    }

    if (p.coins >= 50) this.unlock('rich');
    if (p.hp > 0 && p.hp <= 2) {
      this.hbT -= rawDt;
      if (this.hbT <= 0) {
        this.hbT = 1;
        Sfx.play('heartbeat');
      }
    }
    if (Input.act('map')) this.bigMap = !this.bigMap;
  },

  spikeLevel() {
    const ph = this.spikeT % SPIKE_CYCLE;
    if (ph < 1.4) return 0;
    if (ph < 1.8) return 0.35;
    return 1;
  },

  onRoomCleared() {
    const room = this.room,
      p = this.player;
    if (room.type === 'challenge' && room.waveIdx < room.plan.waves.length - 1) {
      room.waveIdx++;
      this.spawnWave(room.plan.waves[room.waveIdx]);
      this.banner = { title: `Vague ${room.waveIdx + 1}`, sub: 'Défi', t: 1.6, boss: true };
      Sfx.play('wave');
      return;
    }
    room.locked = false;
    room.cleared = true;
    Sfx.play('clear');
    // retour visuel : les portes s'illuminent et crachent des étincelles
    this.clearFx = 1.2;
    for (const d in room.doors) {
      if (room.hidden[d]) continue;
      const D = DOORS[d];
      this.spark((D.tx + 0.5) * TILE - D.dx * 20, (D.ty + 0.5) * TILE - D.dy * 20, this.theme.accent, 16, 160, 3, 0.7);
    }
    this.particles.push({ x: p.x, y: p.y, vx: 0, vy: 0, life: 0.5, max: 0.5, size: 260, color: this.theme.accent, ring: true });
    this.chargeActive();
    if (room.type === 'challenge') {
      this.unlock('challenge');
      this.placeReward(room.plan.items[0], RW / 2, RH / 2);
      room.pickups.push(this.makeChest(room, true, RW / 2, RH / 2 + 110));
      this.toast = { icon: '⚔️', title: 'Défi réussi !', desc: 'La salle te récompense.', t: 2.6 };
    } else if (room.type === 'normal') {
      const [r, extra] = room.plan.clear,
        luck = p.luck,
        c = { x: RW / 2, y: RH / 2 };
      if (r < 0.1 + luck * 0.05) room.pickups.push({ type: 'heart', ...c });
      else if (r < 0.18 + luck * 0.05) room.pickups.push({ type: 'bomb', ...c });
      else if (r < 0.26 + luck * 0.05) room.pickups.push({ type: 'key', ...c });
      else if (r < 0.32 + luck * 0.05) room.pickups.push(this.makeChest(room, false, c.x, c.y));
      else if (r < 0.35 + luck * 0.05) room.pickups.push(this.makeChest(room, true, c.x, c.y));
      else if (r < 0.62 + luck * 0.1) for (let i = 1 + Math.floor(extra * (2 + luck)); i > 0; i--) this.dropCoin(c.x, c.y);
    }
    this.updateMusic();
  },
};
