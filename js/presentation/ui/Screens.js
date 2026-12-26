const PAGES = ['loading', 'menu', 'pilots', 'tracks', 'scores', 'settings', 'howto', 'pause', 'results'];
const FOCUSABLE = 'button:not([disabled]), input, select, a[href]';

/** Pilha de telas com foco navegável por setas (teclado) e direcional (gamepad). */
export class Screens {
  constructor({ onAction, onChange, sound }) {
    this.el = Object.fromEntries(PAGES.map((n) => [n, document.getElementById(`screen-${n}`)]));
    this.stack = ['loading']; this.sound = sound; this.onChange = onChange;
    document.getElementById('screens').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      sound('click');
      if (b.dataset.go) this.push(b.dataset.go);
      else if ('back' in b.dataset) this.back();
      else if (b.dataset.act) onAction(b.dataset.act, b);
    });
    addEventListener('keydown', (e) => {
      const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.code];
      const t = e.target, horizontal = dir === 'left' || dir === 'right';
      if (!this.current || !dir || (horizontal && (t.type === 'range' || t.type === 'text'))) return;
      e.preventDefault();
      this.move(dir);
    });
  }
  get current() { return this.stack.at(-1) ?? null; }
  _render() {
    for (const [n, el] of Object.entries(this.el)) el.hidden = n !== this.current;
    this.onChange(this.current);
    const el = this.el[this.current];
    if (!el) return document.activeElement?.blur();
    el.scrollTop = 0;
    (el.querySelector('[data-autofocus], [aria-checked=true], .is-on') ?? el.querySelector(FOCUSABLE))?.focus({ preventScroll: true });
  }
  /** Substitui toda a pilha (null = nenhuma tela: corrida visível). */
  set(...names) { this.stack = names.filter(Boolean); this._render(); }
  push(name) { this.stack.push(name); this._render(); }
  back() { if (this.stack.length > 1) { this.stack.pop(); this._render(); return true; } return false; }

  nav(cmd) {
    if (!this.current) return;
    if (cmd === 'ok') document.activeElement?.click();
    else if (cmd === 'back') this.back();
    else if (document.activeElement?.type === 'range' && (cmd === 'left' || cmd === 'right')) {
      const r = document.activeElement; cmd === 'left' ? r.stepDown(5) : r.stepUp(5);
      r.dispatchEvent(new Event('input', { bubbles: true }));
    } else this.move(cmd);
  }
  /** Foca o elemento mais próximo na direção pedida. */
  move(dir) {
    const all = [...this.el[this.current].querySelectorAll(FOCUSABLE)].filter((e) => e.offsetParent);
    const from = document.activeElement;
    if (!all.includes(from)) return all[0]?.focus();
    const a = from.getBoundingClientRect(), v = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : -1;
    let best = null, bestD = Infinity;
    for (const e of all) {
      if (e === from) continue;
      const b = e.getBoundingClientRect();
      const main = v ? (sign > 0 ? b.top - a.bottom : a.top - b.bottom) : sign > 0 ? b.left - a.right : a.left - b.right;
      if (main < -4) continue;
      const cross = v ? Math.max(0, b.left - a.right, a.left - b.right) + Math.abs(b.left - a.left) * 0.1 : Math.max(0, b.top - a.bottom, a.top - b.bottom) * 3 + Math.abs(b.top - a.top) * 0.2;
      const d = Math.max(0, main) + cross * 2;
      if (d < bestD) { bestD = d; best = e; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); this.sound('move'); }
  }
}
