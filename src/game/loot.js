import { TILE, RW, RH, TAU, rand, clamp, dist, angle, makeRng } from '../core/utils.js';
import { Sfx } from '../core/audio.js';
import { ITEM_BY_ID, ACTIVE_BY_ID, ALL_ITEMS } from '../data/items.js';
import { BUY_HOLD } from './constants.js';

// Butin : objets passifs et actifs, coffres, ramassage et boutique.
export const LootMixin = {
  markSeen(id) {
    const m = this.meta;
    if (m.seen.includes(id)) return false;
    m.seen.push(id);
    if (ALL_ITEMS.every(i => m.seen.includes(i.id))) this.unlock('collector');
    this.saveMeta();
    return true;
  },

  giveItem(id) {
    const it = ITEM_BY_ID[id],
      p = this.player;
    it.apply(p);
    p.items.push(id);
    const isNew = this.markSeen(id);
    this.toast = { icon: it.icon, title: it.name, desc: it.desc, t: 3.2, isNew };
    if (p.items.length >= 10) this.unlock('arsenal');
    Sfx.play('item');
    this.spark(p.x, p.y, '#fde047', 26, 240, 4);
  },

  giveActive(k) {
    const p = this.player,
      def = ACTIVE_BY_ID[k.id];
    if (p.active) {
      // l'ancien objet actif reste au sol
      this.room.pickups.push({
        type: 'active',
        id: p.active.id,
        charge: p.active.charge,
        x: k.x,
        y: k.y,
        cool: true,
        pedestal: k.pedestal,
      });
    }
    p.active = { id: def.id, charge: k.charge ?? def.charge, max: def.charge };
    const isNew = this.markSeen(def.id);
    this.toast = { icon: def.icon, title: def.name, desc: `${def.desc} — touche ${'{active}'}`, t: 3.4, isNew, active: true };
    Sfx.play('item');
    this.spark(p.x, p.y, '#fde047', 26, 240, 4);
  },

  useActive() {
    const p = this.player,
      a = p.active;
    if (!a) return;
    if (a.charge < a.max) {
      Sfx.play('deny');
      this.addText(p.x, p.y - 30, 'Pas encore chargé', '#94a3b8', 13);
      return;
    }
    if (a.id === 'potion' && p.hp >= p.maxHp) {
      Sfx.play('deny');
      this.addText(p.x, p.y - 30, 'Déjà en pleine forme', '#94a3b8', 13);
      return;
    }
    a.charge = 0;
    Sfx.play('active');
    switch (a.id) {
      case 'hourglass':
        this.timeWarp = 5;
        break;
      case 'potion':
        p.hp = Math.min(p.maxHp, p.hp + 2);
        this.spark(p.x, p.y, '#ef4444', 16, 160, 3);
        break;
      case 'aegis':
        p.iframes = Math.max(p.iframes, 3);
        p.shield = 3;
        break;
      case 'firetome':
        for (let i = 0; i < 16; i++) {
          const ang = (i * TAU) / 16;
          this.bullets.push({
            friendly: true,
            x: p.x,
            y: p.y,
            vx: Math.cos(ang) * 420,
            vy: Math.sin(ang) * 420,
            r: 9,
            dmg: p.dmg * 1.5 + 3,
            life: 1,
            pierce: true,
            hit: new Set(),
            bounces: 0,
            color: '#f97316',
          });
        }
        this.shake(6);
        break;
      case 'megabomb':
        this.bombs.push({ x: p.x, y: p.y + 4, t: 1.2, max: 1.2, r: 160, big: true });
        break;
    }
  },

  chargeActive() {
    const a = this.player.active;
    if (a && a.charge < a.max) {
      a.charge++;
      if (a.charge === a.max) this.addText(this.player.x, this.player.y - 34, 'Objet actif prêt !', '#fde047', 14);
    }
  },

  dropCoin(x, y) {
    this.room.pickups.push({ type: 'coin', x, y, vx: rand(-140, 140), vy: rand(-140, 140) });
  },

  dropLoot(x, y, type) {
    this.room.pickups.push({ type, x, y, vx: rand(-160, 160), vy: rand(-160, 160) });
  },

  /** Coffre dont le contenu est tiré à partir de la seed de la salle */
  makeChest(room, gold, x, y) {
    room.chestRng = room.chestRng || makeRng(room.plan.chestSeed);
    return { type: 'chest', gold, x, y, seed: Math.floor(room.chestRng.next() * 4294967296) };
  },
  openChest(k) {
    const rng = makeRng(k.seed ?? Math.random() * 4294967296);
    const R = rng.next();
    k.open = true;
    Sfx.play('chest');
    this.spark(k.x, k.y - 10, k.gold ? '#fde047' : '#d6d3d1', 20, 200, 4);
    if (k.gold && R < 0.4 && this.pool.length) {
      this.room.pickups.push({ type: 'item', id: this.pool.pop(), x: k.x, y: k.y + 50 });
    } else if (k.gold && R < 0.6 && this.activePool.length) {
      const id = this.activePool.pop();
      this.room.pickups.push({ type: 'active', id, charge: ACTIVE_BY_ID[id].charge, x: k.x, y: k.y + 50 });
    } else {
      const n = k.gold ? rng.randi(3, 5) : rng.randi(2, 4);
      for (let i = 0; i < n; i++) {
        const r = rng.next();
        this.dropLoot(k.x, k.y + 10, r < 0.45 ? 'coin' : r < 0.65 ? 'bomb' : r < 0.8 ? 'key' : 'heart');
      }
    }
  },

  updatePickups(dt) {
    const p = this.player,
      room = this.room;
    for (const k of room.pickups) {
      if (k.vx !== undefined) {
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        const fr = Math.pow(0.02, dt);
        k.vx *= fr;
        k.vy *= fr;
        k.x = clamp(k.x, TILE + 10, RW - TILE - 10);
        k.y = clamp(k.y, TILE + 10, RH - TILE - 10);
      }
      const d = dist(k, p);
      if (k.cool && d > 60) k.cool = false;
      switch (k.type) {
        case 'coin':
          if (d < 90) {
            const a = angle(k, p);
            k.x += Math.cos(a) * 320 * dt;
            k.y += Math.sin(a) * 320 * dt;
          }
          if (d < p.r + 10) {
            k.dead = true;
            p.coins++;
            Sfx.play('coin');
            this.addText(p.x, p.y - 24, '+1', '#fbbf24');
          }
          break;
        case 'bomb':
        case 'key':
          if (d < p.r + 14) {
            k.dead = true;
            if (k.type === 'bomb') p.bombs++;
            else p.keys++;
            Sfx.play('coin');
            this.addText(p.x, p.y - 24, k.type === 'bomb' ? '+1 bombe' : '+1 clé', '#e5e7eb');
          }
          break;
        case 'heart':
          if (d < p.r + 12 && p.hp < p.maxHp) {
            k.dead = true;
            p.hp = Math.min(p.maxHp, p.hp + 2);
            Sfx.play('heart');
            this.spark(k.x, k.y, '#ef4444', 12, 140, 3);
          }
          break;
        case 'item':
          if (d < p.r + 18) {
            k.dead = true;
            this.giveItem(k.id);
          }
          break;
        case 'active':
          if (d < p.r + 18 && !k.cool) {
            k.dead = true;
            this.giveActive(k);
          }
          break;
        case 'chest':
          k.denyT = (k.denyT || 0) - dt;
          if (!k.open && d < p.r + 24 && k.denyT <= 0) {
            if (k.gold && p.keys <= 0) {
              k.denyT = 1.2;
              Sfx.play('locked');
              this.addText(k.x, k.y - 40, 'Il faut une clé', '#fca5a5', 15);
            } else {
              if (k.gold) p.keys--;
              this.openChest(k);
            }
          }
          break;
        case 'shop':
          k.denyT = (k.denyT || 0) - dt;
          if (d < p.r + 22 && k.denyT <= 0) {
            k.hold = (k.hold || 0) + dt;
            if (k.hold >= BUY_HOLD) {
              k.hold = 0;
              this.buy(k);
            }
          } else k.hold = 0;
          break;
      }
    }
    room.pickups = room.pickups.filter(k => !k.dead);
  },

  buy(k) {
    const p = this.player;
    const full = k.kind === 'heart' && p.hp >= p.maxHp;
    if (p.coins < k.price || full) {
      k.denyT = 1.2;
      Sfx.play('deny');
      this.addText(k.x, k.y - 40, full ? 'Déjà en pleine forme' : "Pas assez d'or", '#fca5a5', 15);
      return;
    }
    p.coins -= k.price;
    k.dead = true;
    Sfx.play('buy');
    if (k.kind === 'heart') {
      p.hp = Math.min(p.maxHp, p.hp + 2);
      this.spark(k.x, k.y, '#ef4444', 12, 140, 3);
    } else if (k.kind === 'bomb') p.bombs++;
    else if (k.kind === 'key') p.keys++;
    else if (k.kind === 'active') this.giveActive({ id: k.id, x: k.x, y: k.y });
    else this.giveItem(k.id);
  },
};
