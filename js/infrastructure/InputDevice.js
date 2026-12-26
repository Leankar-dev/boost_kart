const PAD = { accelerate: [0, 7], brake: [1, 6], drift: [5, 4], item: [2, 3], reset: [8], pause: [9] };

/** Une teclado, gamepad e toque em uma única leitura de controles. */
export class InputDevice {
  constructor(settings) {
    this.settings = settings;
    this.down = new Set(); this.touch = new Set(); this.padPrev = new Set();
    this.itemQueued = false;
    this.handlers = { pause: () => {}, reset: () => {}, nav: () => {} };
    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code === 'Escape' ? null : e.code); return; }
      if (e.target.matches?.('input[type=text]')) return;
      if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) this.handlers.pause(); return; }
      if (this.active && Object.values(settings.get('keys')).flat().includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      if (this._bound('item', e.code)) this.itemQueued = true;
      if (this._bound('reset', e.code)) this.handlers.reset();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.release());
  }
  /** `active` = corrida em andamento (bloqueia rolagem e solta teclas presas). */
  setActive(v) { this.active = v; this.release(); }
  release() { this.down.clear(); this.touch.clear(); this.itemQueued = false; }
  captureKey(cb) { this.capture = cb; }
  _bound(action, code) { return this.settings.get('keys')[action].includes(code); }

  bindTouch(root) {
    for (const el of root.querySelectorAll('[data-action]')) {
      const a = el.dataset.action;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('is-down');
        if (a === 'pause') return this.handlers.pause();
        if (a === 'item') this.itemQueued = true;
        this.touch.add(a);
      });
      const up = () => { this.touch.delete(a); el.classList.remove('is-down'); };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  /** Chamado uma vez por quadro: detecta bordas dos botões do gamepad. */
  poll() {
    const gp = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected);
    this.pad = gp;
    if (!gp) return;
    const now = new Set(gp.buttons.flatMap((b, i) => (b.pressed ? [i] : [])));
    const [ax, ay] = gp.axes;
    if (ax < -0.6) now.add('l'); if (ax > 0.6) now.add('r'); if (ay < -0.6) now.add('u'); if (ay > 0.6) now.add('d');
    const edge = (...k) => k.some((b) => now.has(b) && !this.padPrev.has(b));
    if (edge(...PAD.pause)) this.handlers.pause();
    if (this.active) {
      if (edge(...PAD.item)) this.itemQueued = true;
      if (edge(...PAD.reset)) this.handlers.reset();
    } else {
      if (edge(12, 'u')) this.handlers.nav('up'); if (edge(13, 'd')) this.handlers.nav('down');
      if (edge(14, 'l')) this.handlers.nav('left'); if (edge(15, 'r')) this.handlers.nav('right');
      if (edge(0)) this.handlers.nav('ok'); if (edge(1)) this.handlers.nav('back');
    }
    this.padPrev = now;
  }

  readControls() {
    const keys = this.settings.get('keys');
    const on = (a) => keys[a].some((c) => this.down.has(c)) || this.touch.has(a) || !!PAD[a]?.some((b) => this.pad?.buttons[b]?.pressed);
    const brake = on('brake');
    let steer = (on('left') ? 1 : 0) - (on('right') ? 1 : 0);
    if (!steer && this.pad) {
      const b = this.pad.buttons, ax = this.pad.axes[0] ?? 0;
      steer = b[14]?.pressed ? 1 : b[15]?.pressed ? -1 : Math.abs(ax) > 0.15 ? -ax : 0;
    }
    const useItem = this.itemQueued;
    this.itemQueued = false;
    return { throttle: brake ? -1 : on('accelerate') || this.settings.get('autoAccelerate') ? 1 : 0, steer, drift: on('drift'), useItem };
  }
}
