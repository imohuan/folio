/* A reusable pan/zoom viewport. Any content (img, inline SVG, canvas) can live inside. */

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function createZoomStage(options) {
  const opts = Object.assign({ min: 0.05, max: 16, fitMax: 3, padding: 36, keyboard: true, wheelZoom: true }, options || {});
  const stage = el('div', 'zoom-stage');
  const content = el('div', 'zoom-content');
  stage.appendChild(content);

  let scale = 1, tx = 0, ty = 0, rotation = 0, mirrored = false;
  let dragging = false, startX = 0, startY = 0, startTx = 0, startTy = 0;
  let observer = null;
  /* Vector mode: instead of scaling the rasterised layer, the SVG (or the
     element passed here) gets an explicit pixel size. The browser then
     re-rasterises it at every zoom level, so lines and text stay sharp. */
  let vectorTarget = null;
  let vectorBase = { width: 0, height: 0 };

  const apply = () => {
    const mirror = mirrored ? -1 : 1;
    if (vectorTarget && vectorBase.width > 0) {
      /* Size drives the render; translate/rotate stay CSS, so panning works. */
      content.style.transform = 'translate(' + tx + 'px,' + ty + 'px) rotate(' + rotation + 'deg) scaleX(' + mirror + ')';
      vectorTarget.style.width = (vectorBase.width * scale) + 'px';
      vectorTarget.style.height = (vectorBase.height * scale) + 'px';
    } else {
      content.style.transform = 'translate(' + tx + 'px,' + ty + 'px) rotate(' + rotation + 'deg) scaleX(' + mirror + ') scale(' + scale + ')';
    }
    stage.dispatchEvent(new CustomEvent('zoomchange', { detail: { scale, rotation, mirrored } }));
  };

  const measure = () => ({
    width: Math.max(1, vectorBase.width || content.offsetWidth || 1),
    height: Math.max(1, vectorBase.height || content.offsetHeight || 1)
  });

  const fit = () => {
    const size = measure();
    const w = Math.max(80, stage.clientWidth - opts.padding * 2);
    const h = Math.max(80, stage.clientHeight - opts.padding * 2);
    scale = Math.min(w / size.width, h / size.height);
    if (!Number.isFinite(scale) || scale <= 0) scale = 1;
    scale = Math.min(opts.fitMax, Math.max(opts.min, scale));
    tx = 0; ty = 0; rotation = 0; mirrored = false;
    apply();
  };

  const zoomAt = (next, clientX, clientY) => {
    const bounded = Math.min(opts.max, Math.max(opts.min, next));
    if (clientX == null) { scale = bounded; apply(); return; }
    const rect = stage.getBoundingClientRect();
    const px = clientX - rect.left - rect.width / 2;
    const py = clientY - rect.top - rect.height / 2;
    const ratio = bounded / scale;
    /* Vector targets keep the pointer anchored too; new size rather than a
       transform means the offset uses the same ratio maths. */
    tx = px - (px - tx) * ratio;
    ty = py - (py - ty) * ratio;
    scale = bounded;
    apply();
  };

  const zoomIn = () => zoomAt(scale * 1.25);
  const zoomOut = () => zoomAt(scale / 1.25);
  const reset = () => { scale = 1; tx = 0; ty = 0; apply(); };
  const rotate = () => { rotation = (rotation + 90) % 360; apply(); };
  const flip = () => { mirrored = !mirrored; apply(); };

  const onWheel = (event) => {
    if (!opts.wheelZoom) return;
    event.preventDefault();
    const next = scale * (event.deltaY < 0 ? 1.12 : 0.89);
    zoomAt(next, event.clientX, event.clientY);
  };
  const onDown = (event) => {
    if (event.button !== 0) return;
    dragging = true;
    startX = event.clientX; startY = event.clientY;
    startTx = tx; startTy = ty;
    stage.classList.add('is-dragging');
    if (stage.setPointerCapture) stage.setPointerCapture(event.pointerId);
  };
  const onMove = (event) => {
    if (!dragging) return;
    tx = startTx + event.clientX - startX;
    ty = startTy + event.clientY - startY;
    apply();
  };
  const onUp = () => { dragging = false; stage.classList.remove('is-dragging'); };
  const onKey = (event) => {
    if (event.target && /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    /* Never touch browser shortcuts: Ctrl+R / Cmd+R must still reload the page. */
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = String(event.key || '').toLowerCase();
    if (key === '+' || key === '=') { event.preventDefault(); zoomIn(); }
    else if (key === '-') { event.preventDefault(); zoomOut(); }
    else if (key === '0') { event.preventDefault(); reset(); }
    else if (key === 'r') { event.preventDefault(); rotate(); }
    else if (key === 'f') { event.preventDefault(); flip(); }
  };

  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  stage.addEventListener('dblclick', fit);
  if (opts.keyboard) document.addEventListener('keydown', onKey);

  const setContent = (node) => {
    vectorTarget = null;
    vectorBase = { width: 0, height: 0 };
    content.innerHTML = '';
    content.appendChild(node);
  };
  /* Register the node whose pixel size should follow the zoom factor. Its
     current layout size is the 100% baseline. */
  const setVector = (node, size) => {
    vectorTarget = node || null;
    const box = size || {};
    const width = Number(box.width) || (node && node.offsetWidth) || 0;
    const height = Number(box.height) || (node && node.offsetHeight) || 0;
    vectorBase = { width, height };
    if (vectorTarget) apply();
  };
  const setContentFit = (node) => {
    setContent(node);
    requestAnimationFrame(() => {
      fit();
      observer = window.ResizeObserver ? new ResizeObserver(() => { if (scale === 1) fit(); }) : null;
      if (observer) observer.observe(stage);
    });
  };

  const destroy = () => {
    if (observer) observer.disconnect();
    if (opts.keyboard) document.removeEventListener('keydown', onKey);
    stage.removeEventListener('wheel', onWheel);
    stage.removeEventListener('pointerdown', onDown);
    stage.removeEventListener('pointermove', onMove);
    stage.removeEventListener('pointerup', onUp);
    stage.removeEventListener('pointercancel', onUp);
    stage.removeEventListener('dblclick', fit);
  };

  return {
    stage, content, fit, reset, zoomIn, zoomOut, zoomAt, rotate, flip, setContent, setContentFit, setVector, destroy,
    get scale() { return scale; }
  };
}

/* Toolbar with zoom controls. `extra` receives the button group for custom actions. */
export function createZoomToolbar(api, options) {
  const opts = options || {};
  const toolbar = el('div', 'image-toolbar zoom-toolbar');
  toolbar.setAttribute('data-viewer-tools', opts.id || 'zoom');
  const label = el('span', 'image-toolbar__label');
  label.textContent = Math.round(api.scale * 100) + '%';
  const button = (icon, title, handler) => {
    const node = el('button', 'icon-btn');
    node.type = 'button';
    node.title = title;
    node.innerHTML = '<span class="material-symbols-outlined">' + icon + '</span>';
    node.addEventListener('click', handler);
    return node;
  };
  toolbar.append(
    button('zoom_out', '缩小 (-)', api.zoomOut),
    label,
    button('zoom_in', '放大 (+)', api.zoomIn),
    button('fit_screen', '适应窗口 (双击可视区)', api.fit),
    button('center_focus_strong', '原始大小', () => { api.reset(); })
  );
  if (opts.rotate !== false) {
    toolbar.append(button('rotate_right', '旋转 (R)', api.rotate));
    toolbar.append(button('flip', '镜像 (F)', api.flip));
  }
  (opts.extra || []).forEach(node => toolbar.appendChild(node));
  api.stage.addEventListener('zoomchange', (event) => {
    label.textContent = Math.round(event.detail.scale * 100) + '%';
  });
  return toolbar;
}
