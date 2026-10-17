import { W, H, clamp } from '../core/utils.js';
import { Input } from '../core/input.js';
import { FONT, TFONT, roundRect, text, fsz } from '../render/render.js';

// Composants d’interface réutilisables : boutons, infobulles, titres, panneaux.
export const WidgetsUI = {
  addHit(x, y, w, h, action, opts = {}) {
    const i = this.buttons.length;
    const hover = Input.mouse.x >= x && Input.mouse.x <= x + w && Input.mouse.y >= y && Input.mouse.y <= y + h;
    if (hover && Input.mouseMoved) this.focus = i;
    this.buttons.push({ x, y, w, h, action, disabled: opts.disabled, onAdjust: opts.onAdjust });
    return this.focus === i;
  },

  button(ctx, x, y, w, h, label, action, opts = {}) {
    const focused = this.addHit(x, y, w, h, action, opts);
    const accent = opts.color || '#2dd4bf';
    ctx.save();
    if (focused && !opts.disabled) {
      ctx.shadowColor = accent;
      ctx.shadowBlur = 18;
    }
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = opts.disabled ? 'rgba(255,255,255,0.04)' : focused ? accent : 'rgba(255,255,255,0.07)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = opts.disabled ? 'rgba(255,255,255,0.1)' : accent;
    ctx.stroke();
    const fg = opts.disabled ? '#6b7280' : focused ? '#0b0a10' : '#fff';
    ctx.textBaseline = 'middle';
    if (opts.bar !== undefined) {
      const bx = x + w - 190,
        by = y + h / 2 - 5;
      ctx.fillStyle = focused ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.12)';
      roundRect(ctx, bx, by, 130, 10, 5);
      ctx.fill();
      ctx.fillStyle = focused ? '#0b0a10' : accent;
      roundRect(ctx, bx, by, 130 * opts.bar, 10, 5);
      ctx.fill();
    }
    ctx.font = `600 ${opts.size || 20}px ${FONT}`;
    ctx.fillStyle = fg;
    if (opts.value !== undefined) {
      ctx.textAlign = 'left';
      ctx.fillText(label, x + 18, y + h / 2 + 1);
      ctx.textAlign = 'right';
      ctx.fillText(opts.value, x + w - 18, y + h / 2 + 1);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    }
    ctx.restore();
  },

  tooltip(ctx, x, y, title, desc, color = '#fde047') {
    ctx.font = `600 ${fsz(15)}px ${FONT}`;
    const tw = ctx.measureText(title).width;
    ctx.font = `${fsz(13)}px ${FONT}`;
    const w = Math.min(W - 16, Math.max(tw, ctx.measureText(desc).width) + 24),
      h = fsz(15) + fsz(13) + 18;
    const tx = clamp(x - w / 2, 8, W - w - 8),
      ty = clamp(y, 8, H - h - 8);
    ctx.fillStyle = 'rgba(10,8,16,0.94)';
    roundRect(ctx, tx, ty, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, title, tx + w / 2, ty + 4 + fsz(15), 15, color);
    text(ctx, desc, tx + w / 2, ty + 10 + fsz(15) + fsz(13), 13, '#e5e7eb', 'center', 'normal');
  },

  title(ctx, str, y, size = 44, color = '#f5f3ff', glow = '#a855f7') {
    ctx.save();
    ctx.shadowColor = glow;
    ctx.shadowBlur = 26;
    ctx.font = `900 ${size}px ${TFONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(str, W / 2, y);
    ctx.restore();
  },

  hint(ctx, str) {
    if (Input.lastDevice === 'touch') return;
    text(ctx, str, W / 2, H - 16, 12, '#6b7280', 'center', 'normal');
  },

  panel(ctx, x, y, w, h, stroke = 'rgba(255,255,255,0.12)') {
    ctx.fillStyle = 'rgba(18,13,28,0.92)';
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  },
};
