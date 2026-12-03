import { formatSize, shell, copyText } from '../core.js';
import { createZoomStage, createZoomToolbar } from './zoom-stage.js';
import { mountImage } from './image.js';
import { attachInfoChip } from '../components/info-chip.js';
import { createSvgCodePanel } from './svg-code-panel.js';
import { parseSvg, buildSvgModel, formatSvg, cloneSvgVisible } from './svg-source.js';

/* Intrinsic pixel box of an SVG: explicit width/height, else the viewBox. */
function svgSize(svg) {
  const parse = (value) => { const n = parseFloat(String(value || '')); return Number.isFinite(n) && n > 0 ? n : 0; };
  let width = parse(svg.getAttribute('width'));
  let height = parse(svg.getAttribute('height'));
  if (!width || !height) {
    const box = String(svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    if (box.length === 4 && box[2] > 0 && box[3] > 0) {
      width = width || box[2];
      height = height || box[3];
    }
  }
  if (!width || !height) {
    width = width || svg.offsetWidth || 300;
    height = height || Math.round(width * 0.6);
  }
  return { width, height };
}

/* The viewer is a split stage: preview on the left (zooms and pans) and the
   code on the right (never scaled). Clicking a code line comments that element
   out of the preview instead of replacing the source text. */
export async function mountSvg(el, ctx) {
  const source = await ctx.text({ maxBytes: 3 * 1024 * 1024 });
  if (ctx.truncated) return mountImage(el, ctx, { svgSource: true });

  const doc = parseSvg(source);
  let hiddenSet = new Set();
  let model = buildSvgModel(doc);

  const root = shell('svg-viewer');
  const split = shell('svg-split');
  const pane = shell('svg-preview');
  const view = createZoomStage({ max: 20 });
  view.stage.classList.add('svg-stage');
  pane.appendChild(view.stage);

  /* Drop the previous clone and mount a fresh one; the stage keeps the pan and
     zoom state, so hiding a shape never resets your viewport. */
  const painted = [];
  /* `refit` is only for the first mount; hiding a shape must keep the current
     zoom and pan, otherwise the view jumps on every click. */
  const paint = (refit) => {
    painted.forEach(node => node.remove());
    painted.length = 0;
    const svg = cloneSvgVisible(doc.documentElement, model.ids, hiddenSet);
    if (!svg) {
      const note = document.createElement('p');
      note.className = 'svg-preview__empty';
      note.textContent = '所有元素都隐藏了，点右侧“全部恢复”再看。';
      view.setContent(note);
      return;
    }
    const size = svgSize(svg);
    svg.setAttribute('width', String(size.width));
    svg.setAttribute('height', String(size.height));
    /* Inline sizes win over the stylesheet's max-height, which would otherwise
       clamp the artwork as soon as you zoom past the stage height. */
    svg.style.maxWidth = 'none';
    svg.style.maxHeight = 'none';
    svg.style.width = size.width + 'px';
    svg.style.height = size.height + 'px';
    svg.style.color = 'var(--ink)';
    const holder = document.createElement('div');
    holder.className = 'svg-inline';
    holder.appendChild(svg);
    painted.push(holder);
    view.setContent(holder);
    /* Vector zoom: give the SVG a pixel box and let the browser redraw it at
       every scale, so it never turns into a blurry bitmap. */
    view.setVector(svg, size);
    if (refit) requestAnimationFrame(() => view.fit());
  };

  const codePanel = createSvgCodePanel({
    toggle: (id) => {
      const target = model.byId.get(id);
      if (!target) return;
      if (hiddenSet.has(target)) hiddenSet.delete(target);
      else hiddenSet.add(target);
      paint();
      /* Rebuild so the hidden element turns into one comment line, matching
         what the preview now shows. */
      model = buildSvgModel(doc, hiddenSet);
      codePanel.setModel(model, hiddenSet);
    },
    hover: (id) => {
      view.stage.querySelectorAll('.svg-hit').forEach(node => node.classList.remove('svg-hit'));
      if (!id) return;
      const hit = view.stage.querySelector('[data-svg-id="' + id + '"]');
      if (hit) hit.classList.add('svg-hit');
    },
    restoreAll: () => {
      if (!hiddenSet.size) return;
      hiddenSet = new Set();
      paint();
      model = buildSvgModel(doc, hiddenSet);
      codePanel.setModel(model, hiddenSet);
    }
  });

  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.className = 'btn btn--ghost btn--tiny';
  copyButton.innerHTML = '<span class="material-symbols-outlined icon-13">content_copy</span>复制';
  copyButton.addEventListener('click', () => {
    copyText(formatSvg(doc)).then(() => ctx.notify('已复制 SVG 源码', 'ok')).catch(() => ctx.notify('复制失败', 'error'));
  });
  const sourceButton = document.createElement('button');
  sourceButton.type = 'button';
  sourceButton.className = 'btn btn--ghost btn--tiny';
  sourceButton.innerHTML = '<span class="material-symbols-outlined icon-13">code</span>纯源码';
  sourceButton.addEventListener('click', () => ctx.source());
  const toolbar = createZoomToolbar(view, { id: 'svg', extra: [copyButton, sourceButton] });

  attachInfoChip(view.stage, [
    { icon: 'draw', label: '内联 SVG' },
    { label: formatSize(ctx.file.size) },
    { label: '点击代码行可隐藏元素', mono: false }
  ]);

  split.append(pane, codePanel.root);
  root.append(toolbar, split);
  el.appendChild(root);

  paint(true);
  codePanel.setModel(model, hiddenSet);

  return () => {
    view.destroy();
    codePanel.destroy();
    root.remove();
  };
}

export function svgViewer() {
  return {
    id: 'svg', name: 'SVG 图形', icon: 'draw',
    description: '矢量预览，支持缩放、平移与暗色主题',
    extensions: ['svg'], priority: 96, fullscreen: true, mount: mountSvg
  };
}
