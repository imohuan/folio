import { viewers, MARKDOWN_EXT } from '../core.js';
import { mountMarkdown } from './markdown.js';
import { imageViewer } from './image.js';
import { svgViewer } from './svg.js';
import { mediaViewer } from './media.js';
import { pdfViewer } from './pdf.js';
import { codeViewer } from './code.js';
import { textViewer } from './text.js';
import { fallbackViewer } from './fallback.js';
import { createZoomStage, createZoomToolbar } from './zoom-stage.js';
import { attachInfoChip, createInfoChip, setInfoChip } from '../components/info-chip.js';
import { createEditor, loadMonaco, monacoTheme } from './monaco.js';

export function registerBuiltins() {
  // Plain-script plugins (mermaid, db) reuse the same pan/zoom viewport.
  window.FolioZoomStage = { createZoomStage, createZoomToolbar };
  window.FolioInfoChip = { attachInfoChip, createInfoChip, setInfoChip };
  /* Plugins that want a read-only code pane reuse the same Monaco setup. */
  window.FolioMonaco = { createEditor, loadMonaco, monacoTheme };
  viewers.register({
    id: 'markdown', name: 'Markdown', icon: 'article',
    description: '标题目录、代码高亮、图片与相对链接',
    extensions: MARKDOWN_EXT, priority: 100, mount: mountMarkdown
  });
  /* Text registers before code: both match plain files, and the higher
     priority wins, so unknown text opens in the plain reader by default. */
  [imageViewer(), svgViewer(), mediaViewer(), pdfViewer(), textViewer(), codeViewer(), fallbackViewer()]
    .forEach(viewer => viewers.register(viewer));
}
