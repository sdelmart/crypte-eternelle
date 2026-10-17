import { TILE, RW, RH, DOORS, TAU, rand, randi, choice, clamp, dist, angle } from '../core/utils.js';
import { Settings } from '../core/settings.js';
import { Sfx } from '../core/audio.js';
import { MAX_FLOOR } from './constants.js';

// Combat : tirs, dégâts, explosions, morts et effets visuels associés.
export const CombatMixin = {
  onPlayerHurt() {
    if (!Settings.reduceFlash) this.flash = 0.4;
    if (this.room && this.room.type === 'boss') this.bossHit = true;
  },

  shake(n) {
    if (Settings.shake) this.shakeAmt = Math.max(this.shakeAmt, n);
  },

  spark(x, y, color, n = 8, spd = 150, size = 3, life = 0.5) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU),
        s = rand(0.3, 1) * spd;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: rand(0.5, 1) * life,
        max: life,
        size: rand(0.6, 1.2) * size,
        color,
      });
    }
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
  },

  addText(x, y, str, color = '#fff', size = 14) {
    const t = { x, y, str, color, size, life: 0.8 };
    this.texts.push(t);
    return t;
  },

  enemyShot(x, y, a, spd, r = 7, color = '#f43f5e') {
    if (this.nightmare) spd *= 1.15;
    this.bullets.push({ friendly: false, x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r, life: 6, color });
    Sfx.play('eshoot');
  },

  fallingRock(x, y) {
    this.hazards.push({ kind: 'rock', x, y, r: 34, t: rand(0.8, 1.3), max: 1.3 });
  },

  lobBomb(x0, y0, tx, ty) {
    const x = clamp(tx, TILE + 20, RW - TILE - 20),
      y = clamp(ty, TILE + 20, RH - TILE - 20);
    this.hazards.push({ kind: 'lob', x0, y0, x, y, r: 46, t: 1, max: 1 });
    Sfx.play('lob');
  },

  explode(x, y, radius, dmg, isBomb = false, safe = false) {
    Sfx.play('boom');
    this.shake(isBomb ? 14 : 6);
    this.spark(x, y, '#fb923c', isBomb ? 40 : 22, isBomb ? 340 : 260, 5, 0.6);
    this.spark(x, y, '#fde047', 14, 160, 4, 0.4);
    if (isBomb) this.spark(x, y, '#44403c', 16, 120, 8, 0.9);
    this.particles.push({ x, y, vx: 0, vy: 0, life: 0.3, max: 0.3, size: radius, color: '#fed7aa', ring: true });
    let killed = 0;
    for (const e of this.enemies) {
      if (e.spawnT > 0 || e.dead || e.invuln) continue;
      if (dist(e, { x, y }) < radius + e.r) {
        this.damageEnemy(e, dmg, e.x - x, e.y - y);
        if (e.dead) killed++;
      }
    }
    if (isBomb && killed >= 3) this.unlock('bomb3');
    const room = this.room;
    if (room.breakRocks(x, y, radius)) {
      this.spark(x, y, this.theme.rockHi, 14, 200, 5);
      this.computeField();
    }
    if (isBomb) {
      const p = this.player;
      if (!safe && dist(p, { x, y }) < radius + p.r * 0.5) p.hurt(1, this);
      for (const d in room.hidden) {
        if (!room.hidden[d]) continue;
        const D = DOORS[d];
        if (Math.hypot((D.tx + 0.5) * TILE - x, (D.ty + 0.5) * TILE - y) < radius + 50) {
          room.revealDoor(d);
          Sfx.play('secret');
          this.spark((D.tx + 0.5) * TILE, (D.ty + 0.5) * TILE, '#fde047', 30, 220, 4);
          this.addText((D.tx + 0.5) * TILE, (D.ty + 0.5) * TILE - D.dy * 40 + (D.dy ? 0 : -30), 'Passage secret !', '#fde047', 18);
        }
      }
    }
  },

  damageEnemy(e, dmg, kx, ky) {
    if (e.dead) return;
    const p = this.player;
    let d = dmg;
    if (p.rage && p.hp <= 2) d *= 1.6;
    let crit = false;
    if (Math.random() < p.crit) {
      d *= 2.5;
      crit = true;
    }
    e.hp -= d;
    e.flash = 0.09;
    if (!e.boss) {
      const k = Math.hypot(kx, ky) || 1,
        kb = e.elite ? 70 : 150;
      e.kx += (kx / k) * kb;
      e.ky += (ky / k) * kb;
    }
    if (crit) this.addText(e.x + rand(-8, 8), e.y - e.r - 20, Math.round(d) + '!', '#fde047', 18);
    else if (Settings.dmgNumbers) {
      // les coups rapprochés s'additionnent dans un seul nombre au lieu de s'empiler
      const t = e.dmgText;
      if (t && t.life > 0.25 && this.texts.includes(t)) {
        t.total += d;
        t.life = 0.8;
        t.x = e.x;
        t.y = e.y - e.r - 6;
        t.size = Math.min(20, 13 + t.total / 12);
      } else {
        e.dmgText = this.addText(e.x, e.y - e.r - 6, '', '#fff', 13);
        e.dmgText.total = d;
      }
      e.dmgText.str = String(Math.round(e.dmgText.total * 10) / 10);
    }
    Sfx.play('hit');
    if (e.hp <= 0) this.killEnemy(e);
  },

  killEnemy(e) {
    e.dead = true;
    const p = this.player,
      st = this.meta.stats;
    this.spark(e.x, e.y, e.def.color, e.boss ? 60 : 16, e.boss ? 380 : 200, e.boss ? 7 : 4, 0.7);
    Sfx.play('kill');
    this.shake(e.boss ? 22 : e.elite ? 8 : 3);
    if (e.elite) this.hitstop = 0.05;
    this.stats.kills++;
    if (st.kills + this.stats.kills >= 1000) this.unlock('butcher');
    if (p.lifesteal && Math.random() < p.lifesteal && p.hp < p.maxHp) {
      p.hp++;
      this.addText(p.x, p.y - 26, '+♥', '#f87171', 16);
    }
    if (e.elite) {
      this.stats.elites++;
      if (st.elites + this.stats.elites >= 25) this.unlock('elites');
      for (let i = randi(2, 3); i > 0; i--) this.dropCoin(e.x, e.y);
      if (Math.random() < 0.4)
        this.room.pickups.push({ type: choice(['bomb', 'key']), x: e.x, y: e.y, vx: rand(-80, 80), vy: rand(-80, 80) });
    } else if (!e.boss && Math.random() < 0.08 + p.luck * 0.04) this.dropCoin(e.x, e.y);
    if (e.def.split) for (let i = 0; i < 2; i++) this.spawnEnemy('slime', e.x + (i ? 14 : -14), e.y, 0.05);
    if (e.boss) this.onBossDeath(e);
  },

  onBossDeath(e) {
    const p = this.player;
    this.stats.bosses++;
    this.slowT = 1.3;
    this.hitstop = 0.12;
    Sfx.play('boom');
    this.unlock('boss1');
    if (!this.bossHit) this.unlock('nohit');
    if (p.hp === 1) this.unlock('clutch');
    if (this.daily) this.unlock('daily');
    for (const o of this.enemies)
      if (o !== e && !o.dead) {
        o.dead = true;
        this.spark(o.x, o.y, o.def.color, 10, 150, 3);
      }
    this.bullets = this.bullets.filter(b => b.friendly);
    this.hazards.length = 0;
    for (let i = 1; i <= 4; i++)
      this.later(i * 0.15, () => {
        this.spark(e.x + rand(-40, 40), e.y + rand(-40, 40), '#fde047', 20, 260, 5);
        Sfx.play('kill');
      });
    this.room.locked = false;
    this.room.cleared = true;
    this.chargeActive();
    this.updateMusic();
    if (this.floor >= MAX_FLOOR) {
      this.victoryT = 2.5;
      return;
    }
    this.room.trapdoor = { x: RW / 2, y: RH / 2 - 30 };
    this.placeReward(this.room.plan.items[0], RW / 2 - 140, RH / 2 + 60);
    this.room.pickups.push({ type: 'heart', x: RW / 2 + 140, y: RH / 2 + 60 });
  },

  updateBullets(dt, edt) {
    const p = this.player,
      room = this.room;
    const solid = (x, y) => room.solidFor(Math.floor(x / TILE), Math.floor(y / TILE), false);
    for (const b of this.bullets) {
      if (b.dead) continue;
      const bdt = b.friendly ? dt : edt;
      b.life -= bdt;
      if (b.friendly && b.homing) {
        let best = null,
          bd = 380;
        for (const e of this.enemies) {
          if (e.spawnT > 0 || e.dead) continue;
          const d = dist(b, e);
          if (d < bd) {
            bd = d;
            best = e;
          }
        }
        if (best) {
          const cur = Math.atan2(b.vy, b.vx),
            want = angle(b, best);
          const diff = ((want - cur + Math.PI * 3) % TAU) - Math.PI;
          const na = cur + clamp(diff, -7 * bdt, 7 * bdt),
            sp = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(na) * sp;
          b.vy = Math.sin(na) * sp;
        }
      }
      const nx = b.x + b.vx * bdt,
        ny = b.y + b.vy * bdt;
      if (solid(nx, ny)) {
        if (b.bounces > 0) {
          b.bounces--;
          const sx = solid(nx, b.y),
            sy = solid(b.x, ny);
          if (sx) b.vx *= -1;
          if (sy) b.vy *= -1;
          if (!sx && !sy) {
            b.vx *= -1;
            b.vy *= -1;
          }
        } else {
          this.killBullet(b);
          continue;
        }
      } else {
        b.x = nx;
        b.y = ny;
      }
      if (b.life <= 0) {
        this.killBullet(b);
        continue;
      }
      if (b.friendly) {
        for (const e of this.enemies) {
          if (e.spawnT > 0 || e.dead || e.invuln || e.z > 30) continue;
          if (b.hit && b.hit.has(e)) continue;
          if (dist(b, e) < e.r + b.r) {
            this.damageEnemy(e, b.dmg, b.vx, b.vy);
            if (b.pierce) b.hit.add(e);
            else {
              this.killBullet(b);
              break;
            }
          }
        }
      } else if (dist(b, p) < p.r * 0.7 + b.r && p.canBeHit()) {
        p.hurt(1, this);
        b.dead = true;
      }
    }
    this.bullets = this.bullets.filter(b => !b.dead);
  },

  killBullet(b) {
    b.dead = true;
    this.spark(b.x, b.y, b.color, 4, 90, 2, 0.3);
    if (b.explosive) this.explode(b.x, b.y, 58, b.dmg * 0.8);
  },
};
