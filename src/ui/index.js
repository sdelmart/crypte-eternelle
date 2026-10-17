import { W, H } from '../core/utils.js';
import { Settings } from '../core/settings.js';
import { Input } from '../core/input.js';
import { text, UI } from '../render/render.js';
import { Game, MENU_STATES } from '../game/game.js';
import { WidgetsUI } from './widgets.js';
import { PlayUI } from './play.js';
import { MenusUI } from './menus.js';

export { fmtTime } from './shared.js';

// Point d'entrée du rendu : choisit l'écran à dessiner selon l'état du jeu.
Object.assign(Game, WidgetsUI, PlayUI, MenusUI, {
  draw(ctx) {
    this.buttons = [];
    // texte agrandi : seulement en jeu (les menus sont déjà lisibles)
    const auto = Input.lastDevice === 'touch' || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);
    const bigWanted = Settings.bigText === 'on' || (Settings.bigText !== 'off' && auto);
    UI.big =
      bigWanted && !MENU_STATES.includes(this.state) && this.state !== 'credits' && this.state !== 'settings' && this.state !== 'controls';
    ctx.fillStyle = '#07060b';
    ctx.fillRect(0, 0, W, H);
    const s = this.state;
    const overMenu = (s === 'settings' || s === 'controls') && this.settingsReturn === 'menu';
    if (MENU_STATES.includes(s) || overMenu) {
      this.drawBackdrop(ctx);
      const fn = {
        menu: this.drawMenu,
        meta: this.drawMeta,
        codex: this.drawCodex,
        select: this.drawSelect,
        settings: this.drawSettings,
        controls: this.drawControls,
      }[s];
      fn.call(this, ctx);
    } else if (s === 'credits') {
      this.drawBackdrop(ctx);
      this.drawCredits(ctx);
    } else {
      this.drawPlay(ctx);
      if (s === 'paused') this.drawPause(ctx);
      if (s === 'settings' || s === 'controls') {
        ctx.fillStyle = 'rgba(5,4,8,0.85)';
        ctx.fillRect(0, 0, W, H);
        (s === 'settings' ? this.drawSettings : this.drawControls).call(this, ctx);
      }
      if (s === 'dead' || s === 'victory') this.drawEnd(ctx);
    }
    this.drawAchToast(ctx);
    if (Settings.showFps) text(ctx, `${Math.round(this.fps)} FPS`, 8, H - 8, 11, '#94a3b8', 'left', 'normal');
    if (this.fade > 0) {
      ctx.fillStyle = `rgba(7,6,11,${this.fade / 0.35})`;
      ctx.fillRect(0, 0, W, H);
    }
    const hide = Input.lastDevice === 'pad' || Input.lastDevice === 'touch' || s === 'playing';
    const cursor = hide ? 'none' : 'default';
    if (this.canvas && this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
  },
});
