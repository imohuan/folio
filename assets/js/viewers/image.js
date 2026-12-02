import { formatSize, shell, IMAGE_EXT } from '../core.js';
import { createZoomStage, createZoomToolbar } from './zoom-stage.js';
import { attachInfoChip, setInfoChip } from '../components/info-chip.js';
import { viewerSettings } from '../settings.js';

export function mountImage(el, ctx, options) {
  return ctx.url().then((url) => {
    const root = shell('image-viewer');
    const imageCfg = viewerSettings('image') || {};
    const view = createZoomStage({ max: 16, wheelZoom: imageCfg.wheelZoom !== false });
    view.stage.classList.add('image-stage');
    view.stage.classList.toggle('hide-checker', imageCfg.checker === false);

    const img = document.createElement('img');
    img.src = url;
    img.alt = ctx.file.name;
    img.draggable = false;
    view.setContent(img);

    const extra = [];
    if (options && options.svgSource) {
      const source = document.createElement('button');
      source.type = 'button';
      source.className = 'btn btn--ghost btn--tiny';
      source.innerHTML = '<span class="material-symbols-outlined icon-13">code</span>源码';
      source.addEventListener('click', () => ctx.source());
      extra.push(source);
    }
    const toolbar = createZoomToolbar(view, { id: 'image', extra });
    const caption = attachInfoChip(view.stage, [{ icon: 'image', label: '加载中…' }]);
    root.append(toolbar, view.stage);
    el.appendChild(root);

    img.addEventListener('load', () => {
      const w = img.naturalWidth || 800;
      const h = img.naturalHeight || 600;
      img.style.maxWidth = 'none';
      img.style.maxHeight = 'none';
      setInfoChip(caption, [
        { icon: 'image', label: w + ' × ' + h + ' px' },
        { label: formatSize(ctx.file.size) },
        { label: '滚轮缩放 · 拖拽平移', mono: false }
      ]);
      requestAnimationFrame(view.fit);
    });
    img.addEventListener('error', () => {
      setInfoChip(caption, [{ icon: 'broken_image', label: '图片无法解码' }]);
    });

    if (img.complete && img.naturalWidth) requestAnimationFrame(view.fit);

    return () => { view.destroy(); root.remove(); };
  });
}

export function imageViewer() {
  return {
    id: 'image', name: '图片', icon: 'image',
    description: 'PNG / JPG / GIF / WebP / AVIF / HEIC，滚轮缩放与拖拽平移',
    extensions: IMAGE_EXT, priority: 90, fullscreen: true, mount: mountImage,
    settings: {
      title: '图片 / SVG', icon: 'image', order: 30,
      defaults: { checker: true, wheelZoom: true },
      fields: [
        { key: 'checker', label: '显示透明背景格', type: 'switch' },
        { key: 'wheelZoom', label: '滚轮直接缩放', type: 'switch' }
      ]
    }
  };
}
