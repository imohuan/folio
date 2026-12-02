import { shell } from '../core.js';

let pdfJsPromise = null;

function ensurePdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!pdfJsPromise) {
    pdfJsPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
      script.onload = () => {
        if (!window.pdfjsLib) { reject(new Error('PDF 渲染库载入失败')); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      };
      script.onerror = () => { pdfJsPromise = null; script.remove(); reject(new Error('PDF 渲染库载入失败，请检查网络')); };
      document.head.appendChild(script);
    });
  }
  return pdfJsPromise;
}

export async function mountPdf(el, ctx) {
  const [blob, pdfjs] = await Promise.all([ctx.blob(), ensurePdfJs()]);
  const data = new Uint8Array(await blob.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const root = shell('pdf-viewer');

  const toolbar = shell('pdf-toolbar');
  toolbar.setAttribute('data-viewer-tools', 'pdf');
  const prev = iconButton('chevron_left', '上一页 (←)');
  const label = document.createElement('span');
  label.className = 'pdf-page-label';
  label.textContent = '1 / ' + doc.numPages;
  const next = iconButton('chevron_right', '下一页 (→)');
  const zoomOut = iconButton('zoom_out', '缩小');
  const zoomIn = iconButton('zoom_in', '放大');
  const fit = iconButton('fit_screen', '适应宽度');
  const separator = document.createElement('span');
  separator.className = 'action-sep';
  toolbar.append(prev, label, next, separator, zoomOut, zoomIn, fit);

  const wrap = shell('pdf-canvas-wrap');
  const canvas = document.createElement('canvas');
  canvas.className = 'pdf-canvas';
  wrap.appendChild(canvas);
  root.append(toolbar, wrap);
  el.appendChild(root);

  let pageNo = 1, scale = 1, fitScale = 1, rendering = false, disposed = false;
  async function render() {
    if (rendering || disposed) return;
    rendering = true;
    try {
      const page = await doc.getPage(pageNo);
      const base = page.getViewport({ scale: 1 });
      const available = Math.max(240, wrap.clientWidth - 56);
      fitScale = Math.min(1.9, available / base.width);
      const viewport = page.getViewport({ scale: fitScale * scale });
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = Math.floor(viewport.width) + 'px';
      canvas.style.height = Math.floor(viewport.height) + 'px';
      await page.render({
        canvasContext: canvas.getContext('2d'), viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null
      }).promise;
      label.textContent = pageNo + ' / ' + doc.numPages;
    } catch (err) {
      if (!disposed) ctx.notify('渲染 PDF 页面失败：' + err.message, 'error');
    } finally { rendering = false; }
  }

  prev.addEventListener('click', () => { if (pageNo > 1) { pageNo--; render(); } });
  next.addEventListener('click', () => { if (pageNo < doc.numPages) { pageNo++; render(); } });
  zoomOut.addEventListener('click', () => { scale = Math.max(0.4, scale - 0.15); render(); });
  zoomIn.addEventListener('click', () => { scale = Math.min(3, scale + 0.15); render(); });
  fit.addEventListener('click', () => { scale = 1; render(); });
  const onKey = (event) => {
    if (/INPUT|TEXTAREA/.test((event.target && event.target.tagName) || '')) return;
    if (event.key === 'ArrowLeft' && pageNo > 1) { pageNo--; render(); }
    if (event.key === 'ArrowRight' && pageNo < doc.numPages) { pageNo++; render(); }
  };
  document.addEventListener('keydown', onKey);
  const observer = window.ResizeObserver ? new ResizeObserver(() => { if (scale === 1) render(); }) : null;
  if (observer) observer.observe(wrap);
  await render();

  return () => {
    disposed = true;
    document.removeEventListener('keydown', onKey);
    if (observer) observer.disconnect();
    try { doc.destroy(); } catch (err) { /* ignore */ }
    root.remove();
  };
}

function iconButton(icon, title) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-btn';
  button.title = title;
  button.innerHTML = '<span class="material-symbols-outlined">' + icon + '</span>';
  return button;
}

export function pdfViewer() {
  return {
    id: 'pdf', name: 'PDF', icon: 'picture_as_pdf',
    description: '逐页渲染，支持翻页、缩放与适应宽度',
    extensions: ['pdf'], mimes: ['application/pdf'], priority: 82, fullscreen: true, mount: mountPdf
  };
}
