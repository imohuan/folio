/* <folio-window-controls> — 软件端（被文件桌面宿主嵌入时）顶栏右侧的三个窗口控件。
 *
 * 用 customElements.define 注册的自定义元素，Shadow DOM 自带样式，不和页面 CSS 互相影响；
 * 只在 iframe 里显示（html.is-embedded）。三个按钮依次是：最小化 / 最大化·还原 / 关闭，
 * 全部通过宿主注入的 FDFrame 桥（fdframe-page.js）执行：
 *   FDFrame.minimize()  FDFrame.toggleMax()  FDFrame.close()
 * 并用 FDFrame.onState() 跟随窗口状态（最大化时中间按钮换成「还原」图标）。
 */
const TPL = `
  <style>
    :host { display: flex; align-self: stretch; flex: 0 0 auto; }
    .wc { display: flex; align-items: stretch; height: 100%; }
    button {
      width: 42px; height: 100%; min-height: 32px; display: grid; place-items: center;
      border: 0; padding: 0; margin: 0; background: transparent; color: var(--muted, #9a958a);
      cursor: default; transition: background .12s ease, color .12s ease;
      -webkit-app-region: no-drag;
    }
    button:hover { background: color-mix(in srgb, var(--ink, #ece9e0) 10%, transparent); color: var(--ink, #ece9e0); }
    button:active { background: color-mix(in srgb, var(--ink, #ece9e0) 17%, transparent); }
    button:focus-visible { outline: 2px solid var(--line-strong, #555); outline-offset: -2px; }
    button[data-act="close"]:hover, button[data-act="close"]:active { background: #c42b1c; color: #fff; }
    svg { width: 11px; height: 11px; display: block; }
    .i-restore { display: none; }
    button.is-max .i-max { display: none; }
    button.is-max .i-restore { display: block; }
  </style>
  <div class="wc" role="group" aria-label="窗口控件">
    <button type="button" data-act="min" title="最小化" aria-label="最小化">
      <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5h10" fill="none" stroke="currentColor" stroke-width="1"/></svg>
    </button>
    <button type="button" data-act="max" title="最大化" aria-label="最大化">
      <svg class="i-max" viewBox="0 0 10 10" aria-hidden="true"><rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1"/></svg>
      <svg class="i-restore" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 2.5V0.5h7v7h-2" fill="none" stroke="currentColor" stroke-width="1"/><rect x="0.5" y="2.5" width="7" height="7" fill="none" stroke="currentColor" stroke-width="1"/></svg>
    </button>
    <button type="button" data-act="close" title="关闭" aria-label="关闭">
      <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0l10 10M10 0L0 10" fill="none" stroke="currentColor" stroke-width="1"/></svg>
    </button>
  </div>
`;

let defined = false;

export function defineWindowControls() {
  if (defined || customElements.get('folio-window-controls')) { defined = true; return; }
  defined = true;

  class FolioWindowControls extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = TPL;
      this._bound = null;
      this._timer = 0;
      this._onState = (state) => this.applyState(state);
    }

    connectedCallback() {
      const root = this.shadowRoot;
      if (!root.__folioBound) {
        root.__folioBound = true;
        root.addEventListener('click', (e) => {
          const btn = e.target && e.target.closest ? e.target.closest('button[data-act]') : null;
          if (!btn) return;
          e.preventDefault();
          e.stopPropagation();
          const F = window.FDFrame;
          if (!F) return;
          const act = btn.getAttribute('data-act');
          if (act === 'min') F.minimize();
          else if (act === 'max') F.toggleMax();
          else if (act === 'close') F.close();
        });
        // 顶栏拖动逻辑挂在 header 上：这里拦下按在控件上的 pointerdown / dblclick
        root.addEventListener('pointerdown', (e) => e.stopPropagation());
        root.addEventListener('dblclick', (e) => e.stopPropagation());
      }
      this.wire();
    }

    disconnectedCallback() {
      if (this._timer) { clearInterval(this._timer); this._timer = 0; }
      if (this._bound) {
        try { this._bound.off(this._onState); } catch (err) { /* ignore */ }
        this._bound = null;
      }
    }

    /* 宿主桥（FDFrame）由 fdframe.js 在 iframe load 之后注入，可能比这里晚一点：等它出现。 */
    wire() {
      const bind = () => {
        const F = window.FDFrame;
        if (!F || typeof F.onState !== 'function') return false;
        this._bound = F;
        F.onState(this._onState);
        return true;
      };
      if (bind()) return;
      let tries = 0;
      this._timer = setInterval(() => {
        tries++;
        if (bind() || tries > 150) { clearInterval(this._timer); this._timer = 0; }
      }, 100);
    }

    applyState(state) {
      const s = state || {};
      const btn = this.shadowRoot && this.shadowRoot.querySelector('button[data-act="max"]');
      if (!btn) return;
      const max = !!s.maximized;
      btn.classList.toggle('is-max', max);
      btn.title = max ? '还原' : '最大化';
      btn.setAttribute('aria-label', max ? '还原' : '最大化');
    }
  }

  customElements.define('folio-window-controls', FolioWindowControls);
}
