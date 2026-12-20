/* Monaco is loaded from CDN on demand; if loading fails we keep the text fallback. */

let monacoPromise = null;
let loaderPromise = null;
let stubWorkerUrl = null;

const BASE = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/';

/* Read-only preview needs syntax highlighting, not language services. A stub worker
   keeps the editor from fetching the full language worker bundles from the CDN. */
function installStubWorker() {
  if (window.MonacoEnvironment && window.MonacoEnvironment.getWorker) return;
  if (!stubWorkerUrl) {
    const blob = new Blob(['self.onmessage=function(){};'], { type: 'application/javascript' });
    stubWorkerUrl = URL.createObjectURL(blob);
  }
  window.MonacoEnvironment = {
    getWorker: function () { return new Worker(stubWorkerUrl); }
  };
}

function loadAmdLoader() {
  if (window.require && window.require.config) return Promise.resolve();
  if (!loaderPromise) {
    loaderPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = BASE + 'vs/loader.js';
      script.onload = () => resolve();
      script.onerror = () => { loaderPromise = null; script.remove(); reject(new Error('Monaco 加载器载入失败')); };
      document.head.appendChild(script);
    });
  }
  return loaderPromise;
}

export function loadMonaco() {
  if (window.monaco) return Promise.resolve(window.monaco);
  installStubWorker();
  if (!monacoPromise) {
    monacoPromise = loadAmdLoader().then(() => new Promise((resolve, reject) => {
      window.require.config({
        paths: { vs: BASE + 'vs' },
        // Interface language (right-click menu, command palette, find widget...).
        // The AMD build loads vs/editor/editor.main.nls.zh-cn from the same CDN path.
        'vs/nls': { availableLanguages: { '*': 'zh-cn' } }
      });
      window.require(['vs/editor/editor.main'], () => {
        if (!window.monaco) { reject(new Error('Monaco 初始化失败')); return; }
        resolve(window.monaco);
      }, reject);
    }));
  }
  return monacoPromise;
}

export function monacoTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'vs-dark' : 'vs';
}

/* Shared editor factory. The code viewer and the inline editor both use it, so
   options, theme and disposal behave the same everywhere. */
export async function createEditor(host, options) {
  const monaco = await loadMonaco();
  const opts = options || {};
  const editor = monaco.editor.create(host, Object.assign({
    language: opts.language || 'plaintext',
    theme: monacoTheme(),
    automaticLayout: true,
    mouseWheelZoom: true,
    renderLineHighlight: 'none',
    scrollBeyondLastLine: false,
    padding: { top: 14, bottom: 14 },
    lineNumbersMinChars: 3,
    scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false }
  }, opts.options || {}));
  const observer = new MutationObserver(() => monaco.editor.setTheme(monacoTheme()));
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  editor.__folioObserver = observer;
  editor.__folioTheme = monacoTheme();
  return editor;
}
