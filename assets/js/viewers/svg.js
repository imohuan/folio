import { formatSize, shell } from '../core.js';
import { createZoomStage, createZoomToolbar } from './zoom-stage.js';
import { mountImage } from './image.js';
import { attachInfoChip } from '../components/info-chip.js';

export async function mountSvg(el, ctx) {
  const source = await ctx.text({ maxBytes: 3 * 1024 * 1024 });
  if (ctx.truncated) return mountImage(el, ctx, { svgSource: true });

  const root = shell('svg-viewer');
  const view = createZoomStage({ max: 20 });
  view.stage.classList.add('svg-stage');

  const holder = document.createElement('div');
  holder.className = 'svg-inline';
  holder.innerHTML = window.DOMPurify
    ? window.DOMPurify.sanitize(source, { USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ['style'], ADD_ATTR: ['target'] })
    : source;
  const svg = holder.querySelector('svg');
  if (!svg) throw new Error('不是有效的 SVG 文件');
  // Give the SVG its intrinsic pixel size so pan/zoom maths has a stable box.
  if (!svg.getAttribute('width') && svg.getAttribute('viewBox')) {
    const parts = svg.getAttribute('viewBox').split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0) svg.setAttribute('width', parts[2]);
  }
  svg.style.maxWidth = 'none';
  svg.style.height = 'auto';
  svg.style.color = 'var(--ink)';
  view.setContent(holder);

  const sourceButton = document.createElement('button');
  sourceButton.type = 'button';
  sourceButton.className = 'btn btn--ghost btn--tiny';
  sourceButton.innerHTML = '<span class="material-symbols-outlined icon-13">code</span>源码';
  sourceButton.addEventListener('click', () => ctx.source());
  const toolbar = createZoomToolbar(view, { id: 'svg', extra: [sourceButton] });

  attachInfoChip(view.stage, [
    { icon: 'draw', label: '内联 SVG' },
    { label: formatSize(ctx.file.size) },
    { label: '滚轮缩放 · 拖拽平移', mono: false }
  ]);
  root.append(toolbar, view.stage);
  el.appendChild(root);
  requestAnimationFrame(view.fit);
  return () => { view.destroy(); root.remove(); };
}

export function svgViewer() {
  return {
    id: 'svg', name: 'SVG 图形', icon: 'draw',
    description: '矢量预览，支持缩放、平移与暗色主题',
    extensions: ['svg'], priority: 96, fullscreen: true, mount: mountSvg
  };
}
