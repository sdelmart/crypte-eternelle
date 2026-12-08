import { W, H, clamp } from '../core/utils.js';
import { Settings, saveSettings, DEFAULT_KEYS } from '../core/settings.js';
import { Sfx } from '../core/audio.js';
import { Input, ACTIONS, ACTION_LABELS, keyLabel } from '../core/input.js';
import { ITEM_BY_ID, ACTIVE_BY_ID, ALL_ITEMS, CHARACTERS, META_UPS } from '../data/items.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { THEMES } from '../world/dungeon.js';
import { Player } from '../world/entities.js';
import { FONT, TFONT, circle, roundRect, drawPlayer, drawItemIcon, text, wrapText } from '../render/render.js';
import { MAX_FLOOR, buildSeedUrl } from '../game/game.js';
import { fmtTime, CREDITS } from './shared.js';

// Écrans de menu : accueil, héros, autel, grimoire, paramètres, touches, pause, crédits et fin.
export const MenusUI = {
  drawBackdrop(ctx) {
    const g = ctx.createRadialGradient(W / 2, H * 0.4, 50, W / 2, H / 2, 700);
    g.addColorStop(0, '#2a1a3f');
    g.addColorStop(1, '#07060b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.07;
    circle(ctx, W / 2, 175, 150 + Math.sin(this.t) * 6, '#a855f7');
    ctx.globalAlpha = 1;
    for (const m of this.menuEmbers) {
      ctx.globalAlpha = 0.5;
      circle(ctx, m.x, m.y, m.s, m.s > 2 ? '#fb923c' : '#c084fc');
    }
    ctx.globalAlpha = 1;
  },

  drawMenu(ctx) {
    this.title(ctx, 'CRYPTE ÉTERNELLE', 150, 60);
    text(ctx, 'Descends. Survis. Recommence.', W / 2, 192, 18, '#c4b5fd', 'center', 'normal');
    const bx = W / 2 - 150,
      bw = 300;
    this.button(ctx, bx, 226, bw, 54, 'Jouer', () => this.setState('select'), { size: 24 });
    this.button(ctx, bx, 292, bw, 44, `Autel des âmes  ·  ${this.meta.souls} ✦`, () => this.setState('meta'), {
      color: '#a855f7',
      size: 17,
    });
    this.button(
      ctx,
      bx,
      346,
      bw,
      44,
      'Grimoire',
      () => {
        this.codexTab = 'items';
        this.setState('codex');
      },
      { color: '#fbbf24', size: 17 },
    );
    this.button(
      ctx,
      bx,
      400,
      bw,
      44,
      'Paramètres',
      () => {
        this.settingsReturn = 'menu';
        this.setState('settings');
      },
      { color: '#94a3b8', size: 17 },
    );
    if (Input.lastDevice === 'touch' && document.fullscreenEnabled && !document.fullscreenElement)
      this.button(ctx, bx, 454, bw, 40, 'Plein écran', () => this.toggleFullscreen(), { color: '#64748b', size: 16 });
    CHARACTERS.forEach((c, i) => {
      if (!this.meta.unlocked.includes(c.id)) return;
      const fake = new Player(c);
      fake.x = 0;
      fake.y = 0;
      fake.aim = Math.PI / 2 + Math.sin(this.t + i) * 0.6;
      ctx.save();
      ctx.translate(W / 2 - 330 + i * 40, 520 - (i % 2) * 20);
      ctx.scale(1.8, 1.8);
      drawPlayer(ctx, fake, this.t + i);
      ctx.restore();
    });
    const st = this.meta.stats;
    const best = st.wins
      ? `Crypte vaincue ${st.wins} fois`
      : st.bestFloor
        ? `Record : étage ${st.bestFloor}`
        : "Aucune descente pour l'instant";
    text(ctx, best, W / 2, 520, 15, '#94a3b8', 'center', 'normal');
    text(ctx, `Succès : ${this.meta.ach.length} / ${ACHIEVEMENTS.length}`, W / 2, 544, 13, '#a1a1aa', 'center', 'normal');
    this.hint(
      ctx,
      Input.lastDevice === 'pad' ? 'Ⓐ valider  ·  croix : naviguer' : '↑↓ naviguer  ·  Entrée valider  ·  F plein écran  ·  M son',
    );
    text(ctx, 'v1.2', W - 16, H - 16, 11, '#4b5563', 'right', 'normal');
  },

  drawSelect(ctx) {
    this.title(ctx, 'CHOISIS TON HÉROS', 74, 38);
    const cw = 270,
      gap = 22,
      x0 = (W - (cw * 3 + gap * 2)) / 2,
      y = 100,
      ch = 340;
    CHARACTERS.forEach((c, i) => {
      const unlocked = this.meta.unlocked.includes(c.id);
      const x = x0 + i * (cw + gap);
      const focused = this.addHit(x, y, cw, ch, () => {
        if (unlocked) this.newRun(c.id);
        else Sfx.play('deny');
      });
      ctx.save();
      if (focused) {
        ctx.shadowColor = c.body;
        ctx.shadowBlur = 24;
      }
      roundRect(ctx, x, y, cw, ch, 14);
      ctx.fillStyle = 'rgba(18,13,28,0.95)';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = focused ? 3 : 1.5;
      ctx.strokeStyle = focused ? c.body : 'rgba(255,255,255,0.15)';
      ctx.stroke();
      ctx.restore();
      const fake = new Player(c);
      fake.x = 0;
      fake.y = 0;
      fake.moving = focused;
      fake.walkT = this.t;
      fake.aim = -0.35 + (focused ? Math.sin(this.t * 2) * 0.25 : 0);
      ctx.save();
      ctx.translate(x + cw / 2 - 12, y + 78);
      ctx.scale(2.6, 2.6);
      if (!unlocked) ctx.filter = 'brightness(0.15)';
      drawPlayer(ctx, fake, this.t);
      ctx.restore();
      ctx.font = `900 24px ${TFONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = unlocked ? '#fff' : '#6b7280';
      ctx.fillText(unlocked ? c.name : '???', x + cw / 2, y + 156);
      text(ctx, unlocked ? c.title : 'Verrouillé', x + cw / 2, y + 177, 15, unlocked ? c.body : '#6b7280', 'center', 'normal');
      if (unlocked) {
        ctx.font = `13px ${FONT}`;
        wrapText(ctx, c.desc, cw - 36).forEach((l, j) => text(ctx, l, x + cw / 2, y + 204 + j * 18, 13, '#d4d4d8', 'center', 'normal'));
        const rows = [
          ['Vie', '♥'.repeat(fake.maxHp / 2)],
          ['Dégâts', fake.dmg.toFixed(1)],
          ['Cadence', (1 / fake.fireDelay).toFixed(1) + '/s'],
          ['Vitesse', Math.round(fake.speed)],
        ];
        rows.forEach(([k, v], j) => {
          text(ctx, k, x + 30, y + 262 + j * 19, 13, '#94a3b8', 'left', 'normal');
          text(ctx, String(v), x + cw - 30, y + 262 + j * 19, 13, k === 'Vie' ? '#f87171' : '#fff', 'right');
        });
      } else {
        drawItemIcon(ctx, '🔒', x + cw / 2, y + 226, 34);
        text(ctx, c.unlock.text, x + cw / 2, y + 276, 15, '#fbbf24', 'center');
        text(ctx, 'pour débloquer', x + cw / 2, y + 296, 13, '#94a3b8', 'center', 'normal');
      }
    });
    // options de partie
    const o = this.runOpts,
      oy = 456,
      ow = 286,
      ogap = 14,
      ox = (W - (ow * 3 + ogap * 2)) / 2;
    const nmOk = this.nightmareUnlocked();
    this.button(
      ctx,
      ox,
      oy,
      ow,
      44,
      'Mode Cauchemar',
      () => {
        o.nightmare = !o.nightmare;
      },
      {
        value: !nmOk ? '🔒' : o.nightmare ? 'Oui' : 'Non',
        color: '#ef4444',
        size: 15,
        disabled: !nmOk,
        onAdjust: () => {
          if (nmOk) o.nightmare = !o.nightmare;
        },
      },
    );
    const seedLabel =
      this.seedEdit !== null
        ? (this.seedEdit || '') + (Math.floor(this.t * 2) % 2 ? '_' : ' ')
        : o.daily
          ? 'du jour'
          : o.seed || 'aléatoire';
    this.button(ctx, ox + ow + ogap, oy, ow, 44, 'Seed', () => this.editSeed(), { value: seedLabel, color: '#38bdf8', size: 15 });
    this.button(
      ctx,
      ox + (ow + ogap) * 2,
      oy,
      ow,
      44,
      'Défi du jour',
      () => {
        o.daily = !o.daily;
        if (o.daily) o.seed = '';
      },
      {
        value: o.daily ? 'Oui' : 'Non',
        color: '#f59e0b',
        size: 15,
        onAdjust: () => {
          o.daily = !o.daily;
        },
      },
    );
    if (this.seedEdit !== null)
      text(ctx, 'Tape une seed puis Entrée (Échap pour annuler)', W / 2, oy + 64, 13, '#7dd3fc', 'center', 'normal');
    else if (!nmOk) text(ctx, "Atteins l'étage 4 pour débloquer le mode Cauchemar", W / 2, oy + 64, 13, '#6b7280', 'center', 'normal');
    else if (o.nightmare)
      text(ctx, 'Ennemis plus résistants et plus rapides · âmes et score x1.5', W / 2, oy + 64, 13, '#fca5a5', 'center', 'normal');
    this.button(ctx, W / 2 - 90, 548, 180, 42, '← Retour', () => this.setState('menu'), { color: '#94a3b8', size: 16 });
    this.hint(ctx, '← → choisir  ·  Entrée : commencer  ·  Échap : retour');
  },

  drawMeta(ctx) {
    this.title(ctx, 'AUTEL DES ÂMES', 86, 42, '#e9d5ff');
    text(ctx, `${this.meta.souls} âmes ✦`, W / 2, 124, 22, '#c084fc');
    text(
      ctx,
      'Les âmes récoltées pendant tes descentes renforcent toutes tes prochaines parties.',
      W / 2,
      154,
      14,
      '#a1a1aa',
      'center',
      'normal',
    );
    const cw = 168,
      gap = 12,
      total = META_UPS.length * cw + (META_UPS.length - 1) * gap,
      x0 = (W - total) / 2;
    META_UPS.forEach((u, i) => {
      const lvl = this.meta.up[u.id] || 0,
        maxed = lvl >= u.max,
        cost = u.cost(lvl);
      const x = x0 + i * (cw + gap),
        y = 190;
      this.panel(ctx, x, y, cw, 290, maxed ? '#fde047' : '#6d28d9');
      drawItemIcon(ctx, u.icon, x + cw / 2, y + 50, 40);
      text(ctx, u.name, x + cw / 2, y + 102, 18, '#fff');
      ctx.font = `13px ${FONT}`;
      wrapText(ctx, u.desc, cw - 24).forEach((l, j) => text(ctx, l, x + cw / 2, y + 130 + j * 18, 13, '#d4d4d8', 'center', 'normal'));
      for (let k = 0; k < u.max; k++) {
        const px = x + cw / 2 - ((u.max - 1) * 18) / 2 + k * 18;
        circle(ctx, px, y + 196, 6, k < lvl ? '#c084fc' : '#3f3f46');
      }
      this.button(
        ctx,
        x + 14,
        y + 224,
        cw - 28,
        44,
        maxed ? 'MAX' : `${cost} ✦`,
        () => {
          this.meta.souls -= cost;
          this.meta.up[u.id] = lvl + 1;
          this.saveMeta();
          Sfx.play('item');
        },
        { disabled: maxed || this.meta.souls < cost, color: '#a855f7', size: 18 },
      );
    });
    this.button(ctx, W / 2 - 90, 530, 180, 44, '← Retour', () => this.setState('menu'), { color: '#94a3b8', size: 17 });
  },

  drawCodex(ctx) {
    this.title(ctx, 'GRIMOIRE', 70, 40, '#fef3c7', '#f59e0b');
    const tabs = [
      ['items', 'Objets'],
      ['ach', 'Succès'],
      ['board', 'Classement'],
      ['stats', 'Chroniques'],
    ];
    const tw = 160,
      tx0 = (W - tabs.length * tw - (tabs.length - 1) * 10) / 2;
    tabs.forEach(([id, label], i) => {
      const x = tx0 + i * (tw + 10),
        on = this.codexTab === id;
      this.button(
        ctx,
        x,
        92,
        tw,
        38,
        label,
        () => {
          this.codexTab = id;
        },
        { color: on ? '#fbbf24' : '#57534e', size: 16 },
      );
      if (on) {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(x + 20, 134, tw - 40, 3);
      }
    });
    ({ items: this.drawCodexItems, ach: this.drawCodexAch, board: this.drawCodexBoard, stats: this.drawCodexStats })[this.codexTab].call(
      this,
      ctx,
    );
    this.button(ctx, W / 2 - 90, 576, 180, 42, '← Retour', () => this.setState('menu'), { color: '#94a3b8', size: 16 });
  },

  drawCodexItems(ctx) {
    const seen = this.meta.seen;
    text(
      ctx,
      `Objets découverts : ${ALL_ITEMS.filter(i => seen.includes(i.id)).length} / ${ALL_ITEMS.length}`,
      W / 2,
      164,
      15,
      '#fbbf24',
      'center',
      'normal',
    );
    const cols = 9,
      cs = 64,
      gap = 12,
      gx = (W - (cols * cs + (cols - 1) * gap)) / 2,
      gy = 182;
    let tip = null;
    ALL_ITEMS.forEach((it, i) => {
      const x = gx + (i % cols) * (cs + gap),
        y = gy + Math.floor(i / cols) * (cs + gap);
      const known = seen.includes(it.id),
        isActive = !!ACTIVE_BY_ID[it.id];
      const focused = this.addHit(x, y, cs, cs, () => {});
      roundRect(ctx, x, y, cs, cs, 10);
      ctx.fillStyle = focused ? 'rgba(251,191,36,0.2)' : 'rgba(255,255,255,0.05)';
      ctx.fill();
      ctx.strokeStyle = focused ? '#fbbf24' : isActive ? 'rgba(56,189,248,0.45)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = focused ? 2 : 1;
      ctx.stroke();
      if (known) drawItemIcon(ctx, it.icon, x + cs / 2, y + cs / 2 + 1, 28);
      else text(ctx, '?', x + cs / 2, y + cs / 2 + 9, 26, '#4b5563');
      if (isActive) text(ctx, 'ACTIF', x + cs / 2, y + cs - 5, 9, '#7dd3fc');
      if (focused) tip = { x: x + cs / 2, y: y + cs + 6, it, known };
    });
    if (tip) {
      if (tip.known) this.tooltip(ctx, tip.x, tip.y, tip.it.name, tip.it.desc);
      else this.tooltip(ctx, tip.x, tip.y, '???', 'Trouve cet objet pendant une descente', '#6b7280');
    }
  },

  drawCodexAch(ctx) {
    const got = this.meta.ach;
    text(ctx, `Succès débloqués : ${got.length} / ${ACHIEVEMENTS.length}`, W / 2, 164, 15, '#fbbf24', 'center', 'normal');
    const cols = 3,
      cw = 290,
      ch = 56,
      gap = 10,
      gx = (W - (cols * cw + (cols - 1) * gap)) / 2,
      gy = 180;
    ACHIEVEMENTS.forEach((a, i) => {
      const x = gx + (i % cols) * (cw + gap),
        y = gy + Math.floor(i / cols) * (ch + 8),
        ok = got.includes(a.id);
      ctx.fillStyle = ok ? 'rgba(245,158,11,0.12)' : 'rgba(255,255,255,0.04)';
      roundRect(ctx, x, y, cw, ch, 10);
      ctx.fill();
      ctx.strokeStyle = ok ? 'rgba(245,158,11,0.6)' : 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.save();
      if (!ok) ctx.globalAlpha = 0.35;
      drawItemIcon(ctx, a.icon, x + 28, y + ch / 2 + 1, 24);
      ctx.restore();
      text(ctx, a.name, x + 52, y + 24, 15, ok ? '#fde68a' : '#9ca3af', 'left');
      text(ctx, a.desc, x + 52, y + 43, 12, ok ? '#e5e7eb' : '#6b7280', 'left', 'normal');
    });
  },

  drawCodexBoard(ctx) {
    const b = this.meta.board;
    text(ctx, 'Tes 10 meilleures descentes', W / 2, 164, 15, '#fbbf24', 'center', 'normal');
    const cols = [
      ['#', 70, 'left'],
      ['Héros', 110, 'left'],
      ['Résultat', 260, 'left'],
      ['Temps', 470, 'right'],
      ['Score', 580, 'right'],
      ['Seed', 610, 'left'],
      ['Date', 890, 'right'],
    ];
    cols.forEach(([h, x, al]) => text(ctx, h, x, 198, 12, '#a1a1aa', al));
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(60, 206, W - 120, 1);
    if (!b.length) text(ctx, 'Aucune partie terminée pour le moment.', W / 2, 260, 15, '#6b7280', 'center', 'normal');
    b.forEach((r, i) => {
      const y = 232 + i * 32,
        c = CHARACTERS.find(ch => ch.id === r.char) || CHARACTERS[0];
      if (i % 2 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        ctx.fillRect(60, y - 20, W - 120, 30);
      }
      text(ctx, String(i + 1), 70, y, 15, i === 0 ? '#fde047' : '#e5e7eb', 'left');
      circle(ctx, 116, y - 5, 6, c.body);
      text(ctx, c.name, 128, y, 14, '#e5e7eb', 'left', 'normal');
      const res = (r.win ? 'Victoire' : `Étage ${r.floor}`) + (r.nightmare ? ' · Cauchemar' : '') + (r.daily ? ' · Jour' : '');
      text(ctx, res, 260, y, 14, r.win ? '#86efac' : '#e5e7eb', 'left', 'normal');
      text(ctx, fmtTime(r.time), 470, y, 14, '#e5e7eb', 'right', 'normal');
      text(ctx, r.score.toLocaleString('fr-FR'), 580, y, 15, '#fde68a', 'right');
      const seedHover = this.addHit(604, y - 16, 175, 24, () => {
        Object.assign(this.runOpts, { seed: r.seed, nightmare: !!r.nightmare, daily: false });
        this.setState('select');
        this.toast = { icon: '⚔', title: `Seed ${r.seed}`, desc: 'Chargée depuis le classement', t: 2.8 };
      });
      text(ctx, seedHover ? `▶ ${r.seed}` : r.seed, 610, y, 13, seedHover ? '#fde047' : '#7dd3fc', 'left', 'normal');
      text(ctx, r.date.split('-').reverse().join('/'), 890, y, 13, '#94a3b8', 'right', 'normal');
    });
    if (b.length) text(ctx, 'Clique sur une seed pour la rejouer', W / 2, 562, 12, '#64748b', 'center', 'normal');
  },

  drawCodexStats(ctx) {
    const st = this.meta.stats;
    const rows = [
      ['Descentes', st.runs],
      ['Victoires', st.wins],
      ['Victoires en Cauchemar', st.nightmareWins],
      ['Morts', st.deaths],
      ['Ennemis vaincus', st.kills],
      ["Ennemis d'élite vaincus", st.elites],
      ['Boss vaincus', st.bosses],
      ['Salles secrètes trouvées', st.secrets],
      ['Record', st.bestFloor > MAX_FLOOR ? 'Crypte vaincue' : st.bestFloor ? 'Étage ' + st.bestFloor : '—'],
      ['Victoire la plus rapide', st.fastWin ? fmtTime(st.fastWin) : '—'],
      ['Temps de jeu total', fmtTime(st.time)],
    ];
    this.panel(ctx, W / 2 - 230, 160, 460, 390, 'rgba(251,191,36,0.4)');
    rows.forEach(([k, v], i) => {
      text(ctx, k, W / 2 - 200, 196 + i * 32, 15, '#a1a1aa', 'left', 'normal');
      text(ctx, String(v), W / 2 + 200, 196 + i * 32, 15, '#fff', 'right');
    });
  },

  drawSettings(ctx) {
    this.title(ctx, 'PARAMÈTRES', 64, 36, '#e5e7eb', '#64748b');
    const x = W / 2 - 240,
      w = 480,
      h = 35,
      step = 40;
    let y = 84;
    const row = () => {
      const r = y;
      y += step;
      return r;
    };
    const vol = (key, label) =>
      this.button(
        ctx,
        x,
        row(),
        w,
        h,
        label,
        () => {
          Settings[key] = Settings[key] >= 1 ? 0 : Math.round((Settings[key] + 0.1) * 10) / 10;
          saveSettings();
        },
        {
          value: Math.round(Settings[key] * 100) + '%',
          bar: Settings[key],
          color: '#94a3b8',
          size: 16,
          onAdjust: d => {
            Settings[key] = clamp(Math.round((Settings[key] + d * 0.1) * 10) / 10, 0, 1);
            saveSettings();
          },
        },
      );
    const tog = (key, label) => {
      const flip = () => {
        Settings[key] = !Settings[key];
        saveSettings();
      };
      this.button(ctx, x, row(), w, h, label, flip, { value: Settings[key] ? 'Oui' : 'Non', color: '#94a3b8', size: 16, onAdjust: flip });
    };
    vol('music', 'Musique');
    vol('sfx', 'Effets sonores');
    tog('shake', "Tremblements d'écran");
    tog('reduceFlash', 'Réduire les flashs');
    tog('contrastShots', 'Tirs ennemis contrastés');
    tog('dmgNumbers', 'Chiffres de dégâts');
    tog('showFps', 'Afficher les FPS');
    const sizes = ['auto', 'on', 'off'],
      cycleText = d => {
        Settings.bigText = sizes[(sizes.indexOf(Settings.bigText) + (d || 1) + sizes.length) % sizes.length];
        saveSettings();
      };
    this.button(ctx, x, row(), w, h, 'Texte agrandi en jeu', () => cycleText(1), {
      value: { auto: 'Auto (tactile)', on: 'Oui', off: 'Non' }[Settings.bigText] || 'Auto',
      color: '#94a3b8',
      size: 16,
      onAdjust: cycleText,
    });
    this.button(ctx, x, row(), w, h, 'Plein écran', () => this.toggleFullscreen(), {
      value: document.fullscreenElement ? 'Oui' : 'Non',
      color: '#94a3b8',
      size: 16,
    });
    this.button(ctx, x, row(), w, h, 'Touches du clavier', () => this.setState('controls'), { value: '›', color: '#94a3b8', size: 16 });
    const tutLabel = this.meta.tutorialDone ? 'Non' : 'Oui';
    this.button(
      ctx,
      x,
      row(),
      w,
      h,
      'Tutoriel à la prochaine partie',
      () => {
        this.meta.tutorialDone = !this.meta.tutorialDone;
        this.saveMeta();
      },
      { value: tutLabel, color: '#94a3b8', size: 16 },
    );
    this.button(ctx, W / 2 - 90, y + 8, 180, 40, '← Retour', () => this.setState(this.settingsReturn), { color: '#94a3b8', size: 16 });
    this.hint(ctx, '← → ajuster  ·  Échap : retour');
  },

  drawControls(ctx) {
    this.title(ctx, 'TOUCHES', 70, 36, '#e5e7eb', '#64748b');
    const x = W / 2 - 230,
      w = 460;
    ACTIONS.forEach((a, i) => {
      const listening = this.listening === a;
      this.button(
        ctx,
        x,
        96 + i * 46,
        w,
        40,
        ACTION_LABELS[a],
        () => {
          this.listening = a;
          Input.capture = code => {
            this.listening = null;
            if (code === 'Escape') return;
            // échange si la touche est déjà utilisée
            const other = ACTIONS.find(b => b !== a && Settings.keys[b] === code);
            if (other) Settings.keys[other] = Settings.keys[a];
            Settings.keys[a] = code;
            saveSettings();
            Sfx.play('click');
          };
        },
        { value: listening ? 'Appuie sur une touche…' : keyLabel(Settings.keys[a]), color: listening ? '#fbbf24' : '#94a3b8', size: 16 },
      );
    });
    const by = 96 + ACTIONS.length * 46 + 10;
    text(
      ctx,
      'Tir : souris ou flèches  ·  Pause : Échap  ·  Plein écran : F  ·  Son : M',
      W / 2,
      by + 6,
      13,
      '#94a3b8',
      'center',
      'normal',
    );
    this.button(
      ctx,
      W / 2 - 200,
      by + 24,
      190,
      40,
      'Réinitialiser',
      () => {
        Settings.keys = { ...DEFAULT_KEYS };
        saveSettings();
      },
      { color: '#ef4444', size: 16 },
    );
    this.button(
      ctx,
      W / 2 + 10,
      by + 24,
      190,
      40,
      '← Retour',
      () => {
        Input.capture = null;
        this.listening = null;
        this.setState('settings');
      },
      { color: '#94a3b8', size: 16 },
    );
  },

  drawPause(ctx) {
    ctx.fillStyle = 'rgba(5,4,8,0.78)';
    ctx.fillRect(0, 0, W, H);
    this.title(ctx, 'PAUSE', 120, 52, '#fff', this.theme.accent);
    let y = 150;
    const btn = (label, fn, opts) => {
      this.button(ctx, W / 2 - 130, y, 260, 44, label, fn, opts);
      y += 52;
    };
    btn('Reprendre', () => this.setState('playing'));
    btn(
      'Paramètres',
      () => {
        this.settingsReturn = 'paused';
        this.setState('settings');
      },
      { color: '#94a3b8' },
    );
    if (this.tut) btn('Passer le tutoriel', () => this.finishTutorial(false), { color: '#64748b', size: 17 });
    btn(
      this.confirmQuit ? 'Vraiment abandonner ?' : 'Abandonner',
      () => {
        if (this.confirmQuit) this.gameOver(false);
        else this.confirmQuit = true;
      },
      { color: '#ef4444', size: this.confirmQuit ? 17 : 20 },
    );
    const p = this.player;
    this.panel(ctx, W / 2 - 280, 384, 560, 196, 'rgba(255,255,255,0.08)');
    text(ctx, `${p.char.name} ${p.char.title}`, W / 2, 410, 16, p.char.body);
    const stats = [
      ['Dégâts', (p.rage && p.hp <= 2 ? p.dmg * 1.6 : p.dmg).toFixed(1)],
      ['Cadence', (1 / p.fireDelay).toFixed(1) + '/s'],
      ['Vitesse', Math.round(p.speed)],
      ['Portée', p.range.toFixed(2)],
      ['Critique', Math.round(p.crit * 100) + '%'],
      ['Tirs', p.multishot + (p.backshot ? '+1' : '')],
    ];
    stats.forEach(([k, v], i) => {
      const x = W / 2 - 250 + (i % 3) * 180,
        sy = 440 + Math.floor(i / 3) * 26;
      text(ctx, k, x, sy, 14, '#94a3b8', 'left', 'normal');
      text(ctx, String(v), x + 80, sy, 15, '#fff', 'left');
    });
    let tip = null;
    p.items.forEach((id, i) => {
      const x = W / 2 - (p.items.length - 1) * 15 + i * 30,
        iy = 520;
      drawItemIcon(ctx, ITEM_BY_ID[id].icon, x, iy, 22);
      if (Math.abs(Input.mouse.x - x) < 14 && Math.abs(Input.mouse.y - iy) < 14) tip = { x, y: iy, it: ITEM_BY_ID[id] };
    });
    if (!p.items.length) text(ctx, "Aucun objet pour l'instant", W / 2, 525, 13, '#6b7280', 'center', 'normal');
    const pauseSeedFocus = this.addHit(W / 2 - 150, 546, 300, 26, () => {
      const url = buildSeedUrl(this.seed, this.nightmare);
      navigator.clipboard?.writeText(url).then(
        () => {
          this.seedCopiedT = 2;
        },
        () => {},
      );
    });
    const pauseCopied = this.seedCopiedT > 0 && (this.seedCopiedT -= 1 / 60) > 0;
    text(
      ctx,
      pauseCopied ? 'Lien de la seed copié !' : `Seed : ${this.seed}  (copier le lien)`,
      W / 2,
      564,
      13,
      pauseSeedFocus ? '#fde047' : '#7dd3fc',
      'center',
      'normal',
    );
    if (tip) this.tooltip(ctx, tip.x, tip.y - 62, tip.it.name, tip.it.desc);
  },

  drawCredits(ctx) {
    const t = this.creditsT,
      lineH = { title: 70, head: 34, line: 30, gap: 30 };
    let y = H + 40 - t * 42;
    ctx.save();
    for (const [kind, str] of CREDITS) {
      if (kind === 'title') {
        ctx.save();
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 24;
        ctx.font = `900 40px ${TFONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fde68a';
        ctx.fillText(str, W / 2, y);
        ctx.restore();
      } else if (kind === 'head') text(ctx, str.toUpperCase(), W / 2, y, 14, '#c4b5fd');
      else if (kind === 'line') text(ctx, str, W / 2, y, 20, '#f5f5f4', 'center', 'normal');
      y += lineH[kind];
    }
    ctx.restore();
    // fondu haut et bas
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(7,6,11,1)');
    g.addColorStop(0.15, 'rgba(7,6,11,0)');
    g.addColorStop(0.85, 'rgba(7,6,11,0)');
    g.addColorStop(1, 'rgba(7,6,11,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (Input.lastDevice !== 'touch') text(ctx, 'Entrée pour passer', W - 20, H - 20, 12, '#6b7280', 'right', 'normal');
    else text(ctx, 'Touche l’écran pour passer', W - 20, H - 20, 12, '#6b7280', 'right', 'normal');
  },

  drawEnd(ctx) {
    const r = this.lastRun,
      win = r.win;
    const a = clamp(this.stateT * 2, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = win ? 'rgba(20,12,4,0.9)' : 'rgba(12,2,6,0.9)';
    ctx.fillRect(0, 0, W, H);
    this.title(ctx, win ? 'VICTOIRE' : 'TU ES MORT', 100, 54, win ? '#fde047' : '#f87171', win ? '#fbbf24' : '#dc2626');
    const where = `${r.char.name} est tombé${r.char.id === 'knight' ? '' : 'e'} à l'étage ${r.floor} — ${THEMES[(r.floor - 1) % THEMES.length].name}`;
    text(ctx, win ? 'La Liche est tombée. La crypte est libérée.' : where, W / 2, 136, 16, '#e5e7eb', 'center', 'normal');
    const badges = [r.nightmare && 'Cauchemar', r.daily && 'Défi du jour'].filter(Boolean).join(' · ');
    if (badges) text(ctx, badges, W / 2, 158, 13, '#fca5a5', 'center');
    const rows = [
      ['Ennemis vaincus', r.kills],
      ['Boss vaincus', r.bosses],
      ['Secrets trouvés', r.secrets],
      ['Temps', fmtTime(r.time)],
      ['Âmes récoltées', `+${r.souls} ✦`],
      ['Score', r.score.toLocaleString('fr-FR') + (r.rank ? `  (n° ${r.rank})` : '')],
    ];
    rows.forEach(([k, v], i) => {
      text(ctx, k, W / 2 - 160, 190 + i * 27, 15, '#a1a1aa', 'left', 'normal');
      text(ctx, String(v), W / 2 + 160, 190 + i * 27, 16, i === 4 ? '#c084fc' : i === 5 ? '#fde68a' : '#fff', 'right');
    });
    r.items.forEach((id, i) => drawItemIcon(ctx, ITEM_BY_ID[id].icon, W / 2 - (r.items.length - 1) * 14 + i * 28, 365, 20));
    let by = 392;
    if (r.unlocks.length) {
      const c = r.unlocks[0],
        pulse = 0.6 + Math.sin(this.t * 4) * 0.4;
      ctx.fillStyle = `rgba(168,85,247,${0.15 + pulse * 0.1})`;
      roundRect(ctx, W / 2 - 220, by, 440, 34, 10);
      ctx.fill();
      text(ctx, `✦ Nouveau héros débloqué : ${c.name} ${c.title} !`, W / 2, by + 23, 15, '#e9d5ff');
      by += 44;
    }
    this.button(
      ctx,
      W / 2 - 330,
      by,
      210,
      46,
      'Rejouer',
      () => {
        Object.assign(this.runOpts, { seed: '', daily: false, nightmare: r.nightmare });
        this.newRun(r.char.id);
      },
      { size: 18 },
    );
    this.button(
      ctx,
      W / 2 - 105,
      by,
      210,
      46,
      'Même seed',
      () => {
        Object.assign(this.runOpts, { seed: r.daily ? '' : r.seed, daily: r.daily, nightmare: r.nightmare });
        this.newRun(r.char.id);
      },
      { color: '#38bdf8', size: 18 },
    );
    this.button(ctx, W / 2 + 120, by, 210, 46, 'Changer de héros', () => this.setState('select'), { color: '#a855f7', size: 17 });
    this.button(ctx, W / 2 - 215, by + 56, 210, 40, 'Autel des âmes', () => this.setState('meta'), { color: '#a855f7', size: 16 });
    this.button(ctx, W / 2 + 5, by + 56, 210, 40, 'Menu', () => this.setState('menu'), { color: '#94a3b8', size: 16 });
    if (Input.pressed.has('KeyR') && this.stateT > 0.35) {
      Object.assign(this.runOpts, { seed: '', daily: false, nightmare: r.nightmare });
      this.newRun(r.char.id);
      ctx.globalAlpha = 1;
      return;
    }
    const seedFocus = this.addHit(W / 2 - 165, by + 104, 330, 26, () => {
      const url = buildSeedUrl(r.seed, r.nightmare);
      navigator.clipboard?.writeText(url).then(
        () => {
          this.seedCopiedT = 2;
        },
        () => {},
      );
    });
    const copied = this.seedCopiedT > 0 && (this.seedCopiedT -= 1 / 60) > 0;
    text(
      ctx,
      copied ? 'Lien de la seed copié !' : `Seed : ${r.seed}  (partager le lien · R pour rejouer)`,
      W / 2,
      by + 122,
      14,
      seedFocus ? '#fde047' : '#7dd3fc',
      'center',
      'normal',
    );
    ctx.globalAlpha = 1;
  },
};
