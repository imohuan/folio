import { formatSize, kindForName, extOf } from '../core.js';
import { buildSizeTree, squarify } from '../treemap.js';

/* Folder space map: a squarified treemap of file sizes.
   Clicking a folder subdivides that rectangle in place, so the rest of the
   layout stays put while you go deeper. Clicking it again collapses it. */
const HEADER_H = 20;
const MIN_SIDE = 34;
const MIN_EXPAND_SIDE = 56;

export const SpaceMap = {
  name: 'SpaceMap',
  props: {
    files: { type: Array, default: () => [] },
    rootName: { type: String, default: '' },
    scanning: { type: Boolean, default: false }
  },
  emits: ['open'],
  data() {
    return {
      expanded: {},
      boxW: 0,
      boxH: 0,
      hover: null,
      snapshot: this.files
    };
  },
  watch: {
    /* The background index reports progress in batches. Re-laying out
       that often would stall the page, so batches are coalesced. */
    files(next) {
      this.latest = next;
      if (this.timer) return;
      this.timer = setTimeout(() => {
        this.timer = 0;
        this.snapshot = this.latest;
      }, 400);
    },
    /* A different folder means the old expanded paths no longer exist. */
    rootName() { this.expanded = {}; this.hover = null; }
  },
  computed: {
    tree() { return buildSizeTree(this.snapshot, this.rootName); },
    blocks() {
      if (!this.boxW || !this.boxH) return [];
      const out = [];
      this.layoutChildren(this.tree.children || [], 0, 0, this.boxW, this.boxH, 0, out);
      return out;
    },
    totalSize() { return this.tree ? this.tree.size : 0; },
    expandedCount() { return Object.keys(this.expanded).filter(path => this.expanded[path]).length; },
    canvasHint() {
      const item = this.hover;
      if (!item) return '';
      if (item.kind === 'file') return '点击打开';
      if (item.expanded) return '点击收起';
      if (item.hasSubDirs && !item.canExpand) return '这块太小，先把窗口拉宽';
      if (!item.hasSubDirs) return '这一层没有子文件夹';
      return '点击在原位展开';
    }
  },
  mounted() {
    /* The panel is mounted inside a page that may still be scrolling into
       place, so a single measurement can land on a zero-width box. Retry for a
       few frames until the layout settles. */
    this.pendingFrames = 0;
    const tryMeasure = () => {
      this.measure();
      this.pendingFrames++;
      if (this.boxW < 2 && this.pendingFrames < 60) requestAnimationFrame(tryMeasure);
    };
    tryMeasure();
    if (window.ResizeObserver) {
      this.observer = new ResizeObserver(() => this.measure());
      this.observer.observe(this.$refs.box);
    } else {
      window.addEventListener('resize', this.measure);
    }
  },
  /* Scrollbars and the sidebar can change the box width without a resize
     event, so every re-render double-checks the measured size. */
  updated() {
    const box = this.$refs.box;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    if (Math.abs(rect.width - this.boxW) > 1 || Math.abs(rect.height - this.boxH) > 1) this.measure();
  },
  beforeUnmount() {
    if (this.observer) this.observer.disconnect();
    else window.removeEventListener('resize', this.measure);
    if (this.timer) clearTimeout(this.timer);
  },
  methods: {
    measure() {
      const box = this.$refs.box;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      /* A hidden or not-yet-laid-out box reports 0; keeping the previous size
         avoids clearing the map while it is still mounting. */
      if (rect.width < 1 || rect.height < 1) {
        if (box.clientWidth >= 1 && box.clientHeight >= 1) {
          this.boxW = box.clientWidth;
          this.boxH = box.clientHeight;
        }
        return;
      }
      this.boxW = Math.max(0, Math.round(rect.width));
      this.boxH = Math.max(0, Math.round(rect.height));
    },
    /* Only folders get their own rectangle. Files are never laid out, so a
       level is always a full tiling of its folders with no reserved gaps. */
    dirChildren(children) {
      return (children || []).filter(child => child.kind === 'directory' && child.size > 0);
    },
    /* Paint one level of children into a rectangle. Expanded folders keep
       their own rectangle and are subdivided inside it, below a title band. */
    layoutChildren(children, x, y, width, height, depth, out) {
      const dirs = this.dirChildren(children);
      const items = dirs.slice();
      if (depth > 0) {
        /* A hairline gutter so nested levels read as separate rectangles. */
        const gutter = 1;
        x += gutter; y += gutter;
        width = Math.max(0, width - gutter * 2);
        height = Math.max(0, height - gutter * 2);
      }
      const placed = squarify(items, x, y, width, height);
      placed.forEach((block) => {
        const isDir = block.kind === 'directory';
        const expanded = isDir && !!this.expanded[block.path];
        /* Only folders that actually contain folders can be drilled into. */
        const hasSubDirs = isDir && (block.children || []).some(child => child.kind === 'directory');
        const canExpand = hasSubDirs
          && block.w > MIN_EXPAND_SIDE
          && block.h > MIN_SIDE + HEADER_H + 12;
        const entry = Object.assign({}, block, { depth, expanded, canExpand, hasSubDirs });
        out.push(entry);
        if (!expanded) return;
        if (!this.dirChildren(block.children).length) return;
        this.layoutChildren(block.children || [], block.x, block.y + HEADER_H, block.w, block.h - HEADER_H, depth + 1, out);
      });
    },
    blockClass(block) {
      const classes = [];
      if (block.kind === 'directory') classes.push('space-block--dir');
      if (block.kind === 'file') classes.push('space-block--' + kindForName(block.name), 'space-block--' + extOf(block.name));
      if (block.expanded) classes.push('space-block--expanded');
      if (block.depth) classes.push('space-block--nested', 'space-block--depth-' + Math.min(block.depth, 4));
      return classes.join(' ');
    },
    blockStyle(block) {
      return {
        left: block.x + 'px',
        top: block.y + 'px',
        width: Math.max(0, block.w) + 'px',
        height: Math.max(0, block.h) + 'px',
        zIndex: 1 + block.depth
      };
    },
    labelVisible(block) {
      if (block.expanded) return block.w > 34;
      if (block.depth > 0) return block.w > 40 && block.h > 26;
      return block.w > 62 && block.h > 30;
    },
    /* Side by side needs room for name + size; otherwise stack them. */
    tightLabel(block) {
      const estimate = block.name.length * 6.2 + this.sizeText(block).length * 5.4 + 10;
      return estimate > block.w - 10;
    },
    formatSize,
    sizeText(block) { return formatSize(block.size); },
    clickBlock(block) {
      if (block.kind === 'directory') {
        if (!block.expanded && !block.canExpand) return;
        this.expanded = Object.assign({}, this.expanded, { [block.path]: !block.expanded });
        this.hover = null;
        return;
      }
      this.$emit('open', block.path);
    },
    collapseAll() {
      this.expanded = {};
      this.hover = null;
    },
    showTip(block) {
      this.hover = {
        name: block.name,
        path: block.path,
        kind: block.kind,
        size: formatSize(block.size),
        files: block.count || 0,
        dirs: block.dirCount || 0,
        expanded: block.expanded,
        canExpand: block.canExpand,
        hasSubDirs: block.hasSubDirs
      };
    }
  },
  template: `
    <section class="panel space-panel">
      <div class="panel__head">
        <h2>空间分布</h2>
        <div class="panel__head-right">
          <button v-if="expandedCount" class="text-btn" type="button" @click="collapseAll">
            <span class="material-symbols-outlined">unfold_less</span>全部收起
          </button>
          <span class="panel__hint">
            <template v-if="scanning">统计中…</template>
            <template v-else>{{ formatSize(totalSize) }}</template>
          </span>
        </div>
      </div>
      <div class="space-map">
        <div class="space-map__box" ref="box">
          <template v-if="blocks.length">
            <button v-for="block in blocks" :key="block.path" class="space-block" type="button"
              :class="blockClass(block)" :style="blockStyle(block)"
              :title="block.name + ' · ' + sizeText(block)"
              @click="clickBlock(block)" @mouseenter="showTip(block)" @mouseleave="hover = null">
              <span v-if="labelVisible(block)" class="space-block__label" :class="{ 'is-tight': tightLabel(block) }">
                <span class="space-block__name">{{ block.name }}</span>
                <span class="space-block__size">{{ sizeText(block) }}</span>
              </span>
            </button>
          </template>
          <div v-else class="space-map__empty">
            <span class="material-symbols-outlined">grid_view</span>
            <span>{{ scanning ? '正在统计文件大小…' : '这个文件夹还没有文件' }}</span>
          </div>
        </div>
        <div class="space-map__foot">
          <template v-if="hover">
            <span class="space-map__hover-name">{{ hover.name }}</span>
            <span class="mono-dim">{{ hover.size }}</span>
            <template v-if="hover.kind === 'directory'">
              <span class="mono-dim">{{ hover.dirs }} 个文件夹</span>
              <span class="mono-dim">{{ hover.files }} 个文件</span>
            </template>
            <span class="space-map__hint">
              {{ canvasHint }}
            </span>
          </template>
          <template v-else>
            <span class="space-map__hint">方块面积只按文件夹大小分配，文件不占位置；点击文件夹可在原位继续细分</span>
          </template>
        </div>
      </div>
    </section>
  `
};
