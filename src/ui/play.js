import { TILE, W, H, HUD_H, RW, RH, DOORS, OPP, DIRS, TAU, rand, clamp, dist, lerp } from '../core/utils.js';
import { Settings } from '../core/settings.js';
import { Input, TOUCH_BUTTONS, keyLabel } from '../core/input.js';
import { ITEM_BY_ID, ACTIVE_BY_ID, anyItem } from '../data/items.js';
import {
  FONT,
  TFONT,
  circle,
  shadow,
  roundRect,
  drawHeart,
  drawCoin,
  drawPlayer,
  drawBomb,
  drawEnemy,
  drawBullet,
  drawItemIcon,
  drawKey,
  drawChest,
  drawSpikes,
  text,
  fsz,
  UI,
} from '../render/render.js';
import { TUTORIAL_STEPS } from '../game/game.js';
import { BUY_HOLD } from '../game/constants.js';
import { fmtTime, DOOR_ROT, DOOR_COLORS, DOOR_ICONS, bindText } from './shared.js';

// Rendu en jeu : salle, entités, HUD, carte, commandes tactiles, tutoriel et notifications.
export const PlayUI = {
  drawPlay(ctx) {
    const room = this.room,
      p = this.player;
    if (room.dirty) room.render(this.theme);
    ctx.save();
    if (this.shakeAmt > 0) ctx.translate(rand(-1, 1) * this.shakeAmt * 0.6, rand(-1, 1) * this.shakeAmt * 0.6);
    ctx.save();
    ctx.translate(0, HUD_H);
    ctx.drawImage(room.canvas, 0, 0, RW, RH);
    this.drawDoors(ctx);
    if (room.spikes.length) {
      const lvl = this.spikeLevel();
      for (const sp of room.spikes) drawSpikes(ctx, sp.tx, sp.ty, lvl);
    }

    if (room.type === 'shop') this.drawShopkeeper(ctx);
    if (room.type === 'secret') {
      ctx.globalAlpha = 0.25;
      text(ctx, '✦', RW / 2, RH / 2 - 90, 60, '#fde047');
      ctx.globalAlpha = 1;
    }
    if (room.trapdoor) this.drawTrapdoor(ctx, room.trapdoor);
    for (const h of this.hazards) this.drawHazard(ctx, h);
    for (const k of room.pickups) this.drawPickup(ctx, k);
    for (const b of this.bombs) {
      drawBomb(ctx, b, this.t);
      ctx.globalAlpha = 0.25 * (1 - b.t / b.max);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const actors = [...this.enemies, p].sort((a, b) => a.y - b.y);
    for (const a of actors) {
      if (a === p) drawPlayer(ctx, p, this.t);
      else drawEnemy(ctx, a, this);
    }

    if (p.hp > 0)
      for (let i = 0; i < p.orbitals; i++) {
        const a = this.t * 3 + (i * TAU) / p.orbitals,
          x = p.x + Math.cos(a) * 48,
          y = p.y + Math.sin(a) * 48;
        ctx.globalAlpha = 0.3;
        circle(ctx, x, y, 14, '#818cf8');
        ctx.globalAlpha = 1;
        circle(ctx, x, y, 8, '#a5b4fc');
        circle(ctx, x - 2, y - 2, 3, '#fff');
      }

    if (!Settings.contrastShots) ctx.globalCompositeOperation = 'lighter';
    for (const b of this.bullets) if (b.friendly) drawBullet(ctx, b);
    ctx.globalCompositeOperation = Settings.contrastShots ? 'source-over' : 'lighter';
    for (const b of this.bullets) if (!b.friendly) drawBullet(ctx, b);
    ctx.globalCompositeOperation = 'source-over';

    for (const q of this.particles) {
      const a = Math.max(0, q.life / q.max);
      ctx.globalAlpha = a;
      if (q.ghost) {
        ctx.globalAlpha = a * 0.35;
        circle(ctx, q.x, q.y, q.size, q.color);
      } else if (q.ring) {
        ctx.strokeStyle = q.color;
        ctx.lineWidth = 4 * a;
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.size * (1.2 - a * 0.7), 0, TAU);
        ctx.stroke();
      } else {
        ctx.fillStyle = q.color;
        ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
      }
    }
    ctx.globalAlpha = 1;
    for (const q of this.texts) {
      ctx.globalAlpha = Math.min(1, q.life * 2);
      text(ctx, q.str, q.x, q.y, q.size, q.color);
    }
    ctx.globalAlpha = 1;

    const g = ctx.createRadialGradient(p.x, p.y, 120, p.x, p.y, 720);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${this.dying ? 0.85 : 0.6})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, RW, RH);
    if (this.timeWarp > 0) {
      ctx.fillStyle = `rgba(56,189,248,${0.1 * Math.min(1, this.timeWarp)})`;
      ctx.fillRect(0, 0, RW, RH);
    }

    this.drawNearbyLabel(ctx);
    this.drawMinimap(ctx, this.bigMap);
    this.drawActiveBox(ctx);
    ctx.restore();

    this.drawHUD(ctx);
    ctx.restore();

    if (this.bossRef && !this.bossRef.dead && this.enemies.includes(this.bossRef)) this.drawBossBar(ctx, this.bossRef);
    if (this.flash > 0 && !Settings.reduceFlash) {
      ctx.fillStyle = `rgba(220,20,40,${this.flash * 0.45})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (p.hp <= 2 && p.hp > 0) {
      const a = Settings.reduceFlash ? 0.16 : 0.18 + Math.sin(this.t * 6) * 0.08;
      const v = ctx.createRadialGradient(W / 2, H / 2, 250, W / 2, H / 2, 600);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, `rgba(180,0,20,${a})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.state === 'playing' && Input.lastDevice === 'touch') this.drawTouchControls(ctx);
    this.drawTutorial(ctx);
    this.drawToast(ctx);
    this.drawBanner(ctx);
    if (this.trans) {
      const k = this.trans.t < 0.18 ? this.trans.t / 0.18 : 1 - (this.trans.t - 0.18) / 0.18;
      ctx.fillStyle = `rgba(7,6,11,${clamp(k, 0, 1)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.state === 'playing' && (Input.lastDevice === 'mouse' || Input.lastDevice === 'keys')) this.drawCrosshair(ctx);
  },

  drawHazard(ctx, h) {
    const k = 1 - h.t / h.max;
    if (h.kind === 'lob') {
      ctx.globalAlpha = 0.25 + k * 0.35;
      circle(ctx, h.x, h.y, h.r * (0.4 + k * 0.6), '#ef4444');
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const bx = lerp(h.x0, h.x, k),
        by = lerp(h.y0, h.y, k) - Math.sin(k * Math.PI) * 130;
      drawBomb(ctx, { x: bx, y: by, t: h.t, max: h.max }, this.t);
      return;
    }
    ctx.fillStyle = `rgba(0,0,0,${0.2 + k * 0.35})`;
    ctx.beginPath();
    ctx.ellipse(h.x, h.y, h.r * k, h.r * k * 0.5, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(239,68,68,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(h.x, h.y, h.r, h.r * 0.5, 0, 0, TAU);
    ctx.stroke();
    if (k > 0.5) circle(ctx, h.x, h.y - (1 - k) * 400, 14, this.theme.rock);
  },

  drawCrosshair(ctx) {
    const { x, y } = Input.mouse,
      c = this.player.char.body;
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 4;
    const draw = () => {
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, TAU);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        ctx.moveTo(x + dx * 5, y + dy * 5);
        ctx.lineTo(x + dx * 14, y + dy * 14);
      }
      ctx.stroke();
    };
    draw();
    ctx.strokeStyle = c;
    ctx.lineWidth = 2;
    draw();
    circle(ctx, x, y, 1.5, '#fff');
    ctx.restore();
  },

  drawTouchControls(ctx) {
    const T = Input.touch,
      p = this.player;
    const stick = (ox, oy, x, y, active) => {
      ctx.globalAlpha = active ? 0.35 : 0.14;
      circle(ctx, ox, oy, 60, '#fff');
      ctx.globalAlpha = active ? 0.7 : 0.25;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox, oy, 60, 0, TAU);
      ctx.stroke();
      const d = Math.hypot(x - ox, y - oy),
        k = d > 60 ? 60 / d : 1;
      circle(ctx, ox + (x - ox) * k, oy + (y - oy) * k, 26, p.char.body);
      ctx.globalAlpha = 1;
    };
    const sticks = [...T.sticks.values()];
    const mv = sticks.find(s => s.side === 'move'),
      am = sticks.find(s => s.side === 'aim');
    if (mv) stick(mv.ox, mv.oy, mv.x, mv.y, true);
    else stick(130, H - 130, 130, H - 130, false);
    if (am) stick(am.ox, am.oy, am.x, am.y, true);
    else stick(W - 260, H - 120, W - 260, H - 120, false);
    for (const b of TOUCH_BUTTONS) {
      if (b.id === 'active' && !p.active) continue;
      const held = T.held.has(b.id);
      ctx.globalAlpha = held ? 0.55 : 0.3;
      circle(ctx, b.x, b.y, b.r, b.id === 'pause' ? '#000' : '#1e1b2e');
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = b.id === 'dash' ? p.char.body : '#e5e7eb';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (b.id === 'active') {
        const a = p.active,
          def = ACTIVE_BY_ID[a.id];
        drawItemIcon(ctx, def.icon, b.x, b.y, 24);
        ctx.strokeStyle = a.charge >= a.max ? '#fde047' : '#64748b';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 5, -Math.PI / 2, -Math.PI / 2 + (TAU * a.charge) / a.max);
        ctx.stroke();
      } else if (b.id === 'pause') text(ctx, 'II', b.x, b.y + 6, 16, '#fff');
      else drawItemIcon(ctx, b.icon, b.x, b.y, b.r * 0.8);
      if (b.id === 'bomb') text(ctx, String(p.bombs), b.x + b.r - 4, b.y + b.r - 2, 14, '#fff');
      if (b.id === 'dash' && p.dashT > 0) {
        ctx.strokeStyle = p.char.body;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 5, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.dashT / p.dashCooldown));
        ctx.stroke();
      }
    }
  },

  drawTutorial(ctx) {
    if (!this.tut || this.state !== 'playing') return;
    const step = TUTORIAL_STEPS[this.tut.step];
    const touch = Input.lastDevice === 'touch',
      pad = Input.lastDevice === 'pad';
    const move = touch
      ? 'Glisse ton pouce à gauche de l’écran pour te déplacer'
      : pad
        ? 'Utilise le stick gauche pour te déplacer'
        : `Déplace-toi avec ${['up', 'left', 'down', 'right'].map(a => keyLabel(Settings.keys[a])).join(' ')}`;
    const shoot = touch
      ? 'Glisse ton pouce à droite de l’écran pour viser et tirer'
      : pad
        ? 'Vise et tire avec le stick droit'
        : 'Vise avec la souris et maintiens le clic (ou les flèches) pour tirer';
    const msg = {
      move,
      shoot,
      dash: `Fais un dash avec ${bindText('dash')} : tu es invincible pendant le dash`,
      bomb: `Pose une bombe avec ${bindText('bomb')}, puis éloigne-toi : elles brisent les rochers et ouvrent les passages secrets`,
      explore: 'Franchis une porte pour explorer le donjon',
    }[step];
    if (!msg) return;
    const a = Math.min(1, this.tut.t * 3);
    ctx.globalAlpha = a;
    ctx.font = `600 ${fsz(16)}px ${FONT}`;
    const w = Math.min(W - 40, ctx.measureText(msg).width + 60),
      x = (W - w) / 2,
      y = H - 112;
    ctx.fillStyle = 'rgba(10,8,16,0.88)';
    roundRect(ctx, x, y, w, 58, 12);
    ctx.fill();
    ctx.strokeStyle = this.player.char.body;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, `TUTORIEL  ${this.tut.step + 1} / ${TUTORIAL_STEPS.length}`, W / 2, y + 20, 11, this.player.char.body);
    text(ctx, msg, W / 2, y + 43, 16, '#fff', 'center', '600');
    ctx.globalAlpha = 1;
  },

  drawDoors(ctx) {
    const room = this.room;
    for (const d in room.doors) {
      if (room.hidden[d]) continue;
      const D = DOORS[d],
        x = D.tx * TILE,
        y = D.ty * TILE;
      const frame = DOOR_COLORS[room.doorTypes[d]] || DOOR_COLORS[room.type] || this.theme.wallTop;
      ctx.save();
      ctx.translate(x + TILE / 2, y + TILE / 2);
      ctx.rotate(DOOR_ROT[d]);
      if (this.clearFx > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, this.clearFx) * 0.6;
        circle(ctx, 0, -6, 44, this.theme.accent);
        ctx.restore();
      }
      ctx.fillStyle = frame;
      ctx.fillRect(-TILE / 2 - 6, -TILE / 2, 8, TILE);
      ctx.fillRect(TILE / 2 - 2, -TILE / 2, 8, TILE);
      ctx.fillRect(-TILE / 2 - 6, -TILE / 2 - 2, TILE + 12, 8);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(-TILE / 2 + 2, -TILE / 2 + 6, TILE - 4, TILE / 2);
      if (room.locked) {
        ctx.fillStyle = '#44403c';
        ctx.fillRect(-TILE / 2 + 2, -TILE / 2 + 6, TILE - 4, TILE - 8);
        ctx.fillStyle = '#78716c';
        for (let i = 0; i < 4; i++) ctx.fillRect(-TILE / 2 + 8 + i * 14, -TILE / 2 + 6, 5, TILE - 8);
        ctx.fillRect(-TILE / 2 + 2, -4, TILE - 4, 6);
      }
      const icon = DOOR_ICONS[room.doorTypes[d]];
      if (icon) {
        ctx.rotate(-DOOR_ROT[d]);
        drawItemIcon(ctx, icon, 0, 0, 18);
      }
      ctx.restore();
    }
  },

  drawTrapdoor(ctx, t) {
    const pulse = 0.5 + Math.sin(this.t * 4) * 0.5;
    ctx.globalAlpha = 0.25 + pulse * 0.25;
    circle(ctx, t.x, t.y, 50, this.theme.accent);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#050407';
    roundRect(ctx, t.x - 32, t.y - 32, 64, 64, 6);
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(t.x - 16, t.y - 22 + i * 14);
      ctx.lineTo(t.x + 16, t.y - 22 + i * 14);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(t.x - 16, t.y - 30);
    ctx.lineTo(t.x - 16, t.y + 30);
    ctx.moveTo(t.x + 16, t.y - 30);
    ctx.lineTo(t.x + 16, t.y + 30);
    ctx.stroke();
    text(ctx, 'Descendre', t.x, t.y - 44, 14, this.theme.accent);
  },

  drawShopkeeper(ctx) {
    const x = RW / 2,
      y = TILE * 1.6 + Math.sin(this.t * 2) * 2;
    shadow(ctx, x, TILE * 1.6 + 22, 22);
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath();
    ctx.moveTo(x - 24, y + 22);
    ctx.lineTo(x, y - 30);
    ctx.lineTo(x + 24, y + 22);
    ctx.closePath();
    ctx.fill();
    circle(ctx, x, y - 4, 13, '#fde68a');
    circle(ctx, x - 5, y - 6, 2, '#000');
    circle(ctx, x + 5, y - 6, 2, '#000');
    ctx.fillStyle = '#e5e7eb';
    ctx.beginPath();
    ctx.moveTo(x - 10, y + 2);
    ctx.quadraticCurveTo(x, y + 24, x + 10, y + 2);
    ctx.fill();
    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath();
    ctx.moveTo(x - 20, y - 10);
    ctx.lineTo(x, y - 44);
    ctx.lineTo(x + 20, y - 10);
    ctx.fill();
    text(ctx, "Marché noir — reste un instant sur un objet pour l'acheter", x, TILE * 1.6 + 52, 14, '#93c5fd', 'center', 'normal');
  },

  pickupIcon(k) {
    if (k.kind === 'heart' || k.id === 'heart') return '❤️';
    if (k.kind === 'bomb') return '💣';
    if (k.kind === 'key') return '🔑';
    return anyItem(k.id).icon;
  },

  drawPickup(ctx, k) {
    const bob = Math.sin(this.t * 3 + k.x) * 4;
    switch (k.type) {
      case 'coin':
        shadow(ctx, k.x, k.y + 8, 7);
        drawCoin(ctx, k.x, k.y + bob * 0.5, 7);
        return;
      case 'heart':
        shadow(ctx, k.x, k.y + 12, 10);
        drawHeart(ctx, k.x, k.y - 10 + bob * 0.5, 20, 1);
        return;
      case 'bomb':
        drawBomb(ctx, { x: k.x, y: k.y + bob * 0.4, t: 1, max: 1 }, 0);
        return;
      case 'key':
        shadow(ctx, k.x, k.y + 10, 9);
        drawKey(ctx, k.x, k.y + bob * 0.5, 1.1);
        return;
      case 'chest':
        drawChest(ctx, k.x, k.y, k.gold, k.open, this.t);
        if (k.gold && !k.open) drawKey(ctx, k.x + 26, k.y - 26, 0.7);
        return;
    }
    if (k.type === 'item' || (k.type === 'active' && k.pedestal)) {
      ctx.fillStyle = '#44403c';
      ctx.fillRect(k.x - 20, k.y + 4, 40, 22);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(k.x - 24, k.y, 48, 8);
    } else if (k.type === 'shop') {
      ctx.fillStyle = 'rgba(30,58,138,0.5)';
      roundRect(ctx, k.x - 34, k.y - 34, 68, 72, 8);
      ctx.fill();
    } else shadow(ctx, k.x, k.y + 10, 14);
    const isActive = k.type === 'active' || k.kind === 'active';
    ctx.globalAlpha = 0.25 + Math.sin(this.t * 4) * 0.1;
    circle(ctx, k.x, k.y - 16 + bob, 24, isActive ? '#38bdf8' : '#fde047');
    ctx.globalAlpha = 1;
    if (k.kind === 'key') drawKey(ctx, k.x - 2, k.y - 16 + bob, 1.4);
    else drawItemIcon(ctx, this.pickupIcon(k), k.x, k.y - 16 + bob, 30);
    if (k.type === 'shop') {
      if (k.hold > 0) {
        ctx.strokeStyle = this.player.coins >= k.price ? '#fde047' : '#f87171';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(k.x, k.y - 16 + bob, 30, -Math.PI / 2, -Math.PI / 2 + (TAU * k.hold) / BUY_HOLD);
        ctx.stroke();
      }
      drawCoin(ctx, k.x - 14, k.y + 26, 6);
      text(ctx, String(k.price), k.x + 6, k.y + 32, 16, this.player.coins >= k.price ? '#fde047' : '#f87171', 'center');
    }
  },

  drawNearbyLabel(ctx) {
    const p = this.player;
    for (const k of this.room.pickups) {
      if (!['item', 'shop', 'active'].includes(k.type) || dist(k, p) > 110) continue;
      let it;
      if (k.kind === 'heart') it = { name: 'Cœur', desc: 'Rend 1 cœur' };
      else if (k.kind === 'bomb') it = { name: 'Bombe', desc: 'Brise les rochers et révèle les passages secrets' };
      else if (k.kind === 'key') it = { name: 'Clé', desc: 'Ouvre les coffres dorés' };
      else it = anyItem(k.id);
      const isActive = k.type === 'active' || k.kind === 'active';
      this.tooltip(ctx, k.x, k.y - 96, isActive ? `${it.name} · objet actif` : it.name, it.desc, isActive ? '#7dd3fc' : '#fde047');
    }
  },

  drawMinimap(ctx, big) {
    const cur = this.room,
      R = big ? 4 : 2,
      cw = big ? 34 : 18,
      ch = big ? 24 : 12,
      gap = big ? 6 : 3;
    const n = R * 2 + 1,
      w = n * (cw + gap) + gap,
      h = n * (ch + gap) + gap;
    const x0 = big ? (RW - w) / 2 : RW - w - 10,
      y0 = big ? (RH - h) / 2 : 10;
    ctx.fillStyle = big ? 'rgba(5,4,8,0.88)' : 'rgba(5,4,8,0.55)';
    roundRect(ctx, x0 - 4, y0 - 4, w + 8, h + 8, 8);
    ctx.fill();
    const vis = r => {
      if (r.visited) return true;
      return DIRS.some(d => {
        if (!r.doors[d]) return false;
        const nb = this.neighbor(r, d);
        return nb && nb.visited && !nb.hidden[OPP[d]];
      });
    };
    const icons = { boss: '💀', treasure: '👑', shop: '🪙', challenge: '⚔️' };
    for (const r of this.dungeon.rooms.values()) {
      const dx = r.gx - cur.gx,
        dy = r.gy - cur.gy;
      if (Math.abs(dx) > R || Math.abs(dy) > R || !vis(r)) continue;
      const x = x0 + gap + (dx + R) * (cw + gap),
        y = y0 + gap + (dy + R) * (ch + gap);
      ctx.fillStyle = r === cur ? '#f5f5f4' : r.visited ? '#6b6580' : '#2e2a3a';
      roundRect(ctx, x, y, cw, ch, 3);
      ctx.fill();
      if (r !== cur) {
        if (r.type === 'secret') text(ctx, '✦', x + cw / 2, y + ch / 2 + (big ? 6 : 4), big ? 16 : 10, '#fde047');
        else if (icons[r.type]) drawItemIcon(ctx, icons[r.type], x + cw / 2, y + ch / 2 + 1, big ? 16 : 10);
      }
    }
    if (big) text(ctx, 'CARTE', RW / 2, y0 - 14, 16, '#e5e7eb');
  },

  drawActiveBox(ctx) {
    const a = this.player.active;
    if (!a || Input.lastDevice === 'touch') return;
    const def = ACTIVE_BY_ID[a.id],
      x = 10,
      y = RH - 70,
      ready = a.charge >= a.max;
    ctx.fillStyle = 'rgba(5,4,8,0.7)';
    roundRect(ctx, x, y, 62, 62, 10);
    ctx.fill();
    ctx.strokeStyle = ready ? '#fde047' : '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (ready) {
      ctx.globalAlpha = 0.25 + Math.sin(this.t * 5) * 0.1;
      circle(ctx, x + 31, y + 27, 22, '#fde047');
      ctx.globalAlpha = 1;
    }
    drawItemIcon(ctx, def.icon, x + 31, y + 27, 28);
    for (let i = 0; i < a.max; i++) {
      const w = (50 - (a.max - 1) * 3) / a.max;
      ctx.fillStyle = i < a.charge ? (ready ? '#fde047' : '#38bdf8') : '#1f2937';
      ctx.fillRect(x + 6 + i * (w + 3), y + 50, w, 6);
    }
    text(ctx, bindText('active'), x + 72, y + 58, 13, '#94a3b8', 'left');
  },

  drawHUD(ctx) {
    const p = this.player;
    const g = ctx.createLinearGradient(0, 0, 0, HUD_H);
    g.addColorStop(0, '#14111d');
    g.addColorStop(1, '#0c0a12');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, HUD_H);
    ctx.fillStyle = this.nightmare ? '#dc2626' : this.theme.accent;
    ctx.globalAlpha = 0.4;
    ctx.fillRect(0, HUD_H - 2, W, 2);
    ctx.globalAlpha = 1;
    for (let i = 0; i < p.maxHp / 2; i++) drawHeart(ctx, 26 + i * 28, 7, 22, clamp(p.hp - i * 2, 0, 2) / 2);
    drawCoin(ctx, 22, 47, 8);
    text(ctx, String(p.coins), 36, 53, 17, '#fde047', 'left');
    drawItemIcon(ctx, '💣', 80, 47, 15);
    text(ctx, String(p.bombs), 92, 53, 17, '#e5e7eb', 'left');
    drawKey(ctx, 132, 47, 0.75);
    text(ctx, String(p.keys), 146, 53, 17, '#e5e7eb', 'left');
    const k = p.dashT > 0 ? 1 - p.dashT / p.dashCooldown : 1;
    if (!UI.big) text(ctx, 'DASH', 182, 53, 11, '#94a3b8', 'left');
    ctx.fillStyle = '#1f2937';
    roundRect(ctx, 216, 45, 56, 8, 4);
    ctx.fill();
    ctx.fillStyle = k >= 1 ? p.char.body : p.char.dark;
    roundRect(ctx, 216, 45, 56 * k, 8, 4);
    ctx.fill();
    ctx.font = `700 17px ${TFONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = this.theme.accent;
    ctx.fillText(`Étage ${this.floor} · ${this.theme.name}`, W / 2, 28);
    const tags = [fmtTime(this.stats.time), `☠ ${this.stats.kills}`];
    if (this.nightmare) tags.push('Cauchemar');
    if (this.daily) tags.push('Défi du jour');
    text(ctx, tags.join('   ·   '), W / 2, 50, 13, this.nightmare ? '#fca5a5' : '#94a3b8', 'center', 'normal');
    const per = 12;
    let hovered = null;
    p.items.forEach((id, i) => {
      const x = W - 20 - (i % per) * 24,
        y = 18 + Math.floor(i / per) * 26;
      drawItemIcon(ctx, ITEM_BY_ID[id].icon, x, y, 18);
      if (Math.abs(Input.mouse.x - x) < 12 && Math.abs(Input.mouse.y - y) < 12) hovered = { id, x, y };
    });
    if (hovered && this.state === 'playing' && Input.lastDevice === 'mouse') {
      const it = ITEM_BY_ID[hovered.id];
      this.tooltip(ctx, hovered.x - 60, hovered.y + 18, it.name, it.desc);
    }
  },

  drawBossBar(ctx, b) {
    const w = 520,
      x = (W - w) / 2,
      y = H - 38;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    roundRect(ctx, x - 6, y - 24, w + 12, 44, 8);
    ctx.fill();
    ctx.font = `700 14px ${TFONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fecaca';
    ctx.fillText(b.def.name, W / 2, y - 7);
    ctx.fillStyle = '#3f0d12';
    roundRect(ctx, x, y, w, 12, 5);
    ctx.fill();
    const gr = ctx.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, '#dc2626');
    gr.addColorStop(1, '#f97316');
    ctx.fillStyle = gr;
    roundRect(ctx, x, y, (w * Math.max(0, b.hp)) / b.maxHp, 12, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(x + w / 2 - 1, y, 2, 12);
  },

  drawToast(ctx) {
    const t = this.toast;
    if (!t) return;
    const desc = t.desc.replace('{active}', bindText('active'));
    const a = Math.min(1, t.t * 2, (3.2 - t.t) * 5);
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.font = `${fsz(13)}px ${FONT}`;
    const w = Math.min(W - 20, Math.max(320, ctx.measureText(desc).width + 100)),
      x = (W - w) / 2,
      y = HUD_H + 16;
    ctx.fillStyle = 'rgba(10,8,16,0.92)';
    roundRect(ctx, x, y, w, 58, 10);
    ctx.fill();
    ctx.strokeStyle = t.active ? '#7dd3fc' : '#fde047';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawItemIcon(ctx, t.icon, x + 34, y + 30, 30);
    text(ctx, t.title, x + 64, y + 25, 18, t.active ? '#7dd3fc' : '#fde047', 'left');
    text(ctx, desc, x + 64, y + 45, 13, '#e5e7eb', 'left', 'normal');
    if (t.isNew) {
      ctx.fillStyle = '#a855f7';
      roundRect(ctx, x + w - 78, y + 10, 66, 18, 9);
      ctx.fill();
      text(ctx, 'NOUVEAU', x + w - 45, y + 23, 11, '#fff');
    }
    ctx.globalAlpha = 1;
  },

  drawAchToast(ctx) {
    const t = this.achToast;
    if (!t) return;
    const a = clamp(Math.min(t.t * 3, (3.6 - t.t) * 4), 0, 1);
    const w = 300,
      x = W - w - 14 + (1 - a) * 40,
      y = this.state === 'playing' || this.state === 'paused' ? HUD_H + 84 : 14;
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(20,12,4,0.95)';
    roundRect(ctx, x, y, w, 58, 10);
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawItemIcon(ctx, t.a.icon, x + 30, y + 30, 26);
    text(ctx, 'SUCCÈS DÉBLOQUÉ', x + 56, y + 22, 11, '#f59e0b', 'left');
    text(ctx, t.a.name, x + 56, y + 43, 16, '#fff', 'left');
    ctx.globalAlpha = 1;
  },

  drawBanner(ctx) {
    const b = this.banner;
    if (!b) return;
    const a = Math.min(1, b.t * 1.5, (2.6 - b.t) * 4);
    ctx.globalAlpha = clamp(a, 0, 1);
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.65)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, H / 2 - 64, W, 108);
    text(ctx, b.sub.toUpperCase(), W / 2, H / 2 - 24, 15, b.boss ? '#f87171' : this.theme.accent);
    ctx.save();
    ctx.font = `900 42px ${TFONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.shadowColor = b.boss ? '#dc2626' : this.theme.accent;
    ctx.shadowBlur = 20;
    ctx.fillText(b.title, W / 2, H / 2 + 22);
    ctx.restore();
    ctx.globalAlpha = 1;
  },
};
