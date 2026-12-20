# Folio 预览插件开发指南

Folio 的所有预览都走同一套注册接口：Markdown、代码、图片、视频这些内建查看器，和 `plugins/` 目录里的 CSV、Mermaid、SQLite 插件，注册方式完全一样。

所以新增一种文件类型的预览，只需要写一个 JS 文件，调用一次 `Folio.viewers.register()`。不用改 `index.html`，不用改 Vue 组件，也不用重新构建。

全文示例都可以直接复制运行。建议先跑通「最小可用插件」，再看后面的进阶部分。

---

## 1. 插件是什么

一个插件就是一个普通 `<script>` 能加载的 JS 文件，作者在里面声明：

- 我叫什么、用什么图标；
- 我能打开哪些扩展名；
- 打开文件时，往预览区里渲染什么。

Folio 负责其余的事：读文件、给内容区域、处理切换视图、调用你的清理函数、回收临时 URL。

可以把它理解成浏览器里的一个「格式化器」：文件进来，DOM 出去。

---

## 2. 最小可用插件

新建 `plugins/my-viewer.js`：

```js
(function () {
  'use strict';

  if (!window.Folio || !window.Folio.viewers) {
    console.warn('[my-viewer] 没有找到 Folio 运行时');
    return;
  }

  Folio.viewers.register({
    id: 'my-plain',              // 全局唯一，重复注册会抛错
    name: '我的纯文本',           // 显示在「切换视图」和插件列表里
    icon: 'subject',             // Material Symbols 图标名
    description: '把文件原样打印出来',
    extensions: ['log', 'nfo'],  // 不带点，大小写不敏感
    priority: 70,                // 数字越大越优先，内建查看器在 50–100
    plugin: true,                // 标记为插件，界面上会显示「· 插件」
    async mount(el, ctx) {
      const text = await ctx.text();          // 读文本，默认上限 3 MB
      const pre = document.createElement('pre');
      pre.className = 'my-plain';
      pre.textContent = text;                 // 用 textContent，避免 XSS
      el.appendChild(pre);

      return () => pre.remove();              // 返回清理函数
    }
  });
})();
```

关键点：

1. `mount(el, ctx)` 是唯一必须实现的方法，`el` 是预览容器，直接往里塞 DOM。
2. 返回一个函数，Folio 切走文件时会调用它。没有需要清理的东西可以什么都不返回。
3. 用 `textContent` 或 `Folio.utils.escapeHtml()` 输出用户内容，不要直接拼 `innerHTML`。

---

## 3. 三种加载方式

### 方式一：写进清单，按需载入（推荐）

把脚本放进 `plugins/`，再往 `plugins/plugins.json` 追加一条：

```json
[
  {
    "id": "my-plain",
    "name": "我的纯文本",
    "icon": "subject",
    "description": "把 .log / .nfo 原样打印出来",
    "extensions": ["log", "nfo"],
    "script": "my-viewer.js"
  }
]
```

要点：

- `id` 必须和脚本里注册的 `id` 一致，Folio 加载完会用它确认插件确实注册成功了。
- `script` 是相对 `plugins.json` 的路径。
- 需要先加载其他脚本时用 `before`，例如数据库插件的 `"before": ["db-menu.js"]`。
- 清单里的插件不会在启动时全部执行，只有用户点开、或打开对应扩展名的文件时才会载入。

### 方式二：在界面里粘贴 URL

顶栏「查看器与插件」面板底部有输入框，填脚本地址即可立刻生效，适合调试和临时试用。脚本可以是同源或跨域地址，只要能正常返回 JS。

### 方式三：直接在 `index.html` 里引脚本

如果你在 fork 里长期使用某个插件，也可以在 `app.js` 之后加一行：

```html
<script src="plugins/my-viewer.js"></script>
```

这种方式会在每次打开页面时立即注册。数量少、体积小的时候最省事，但不享受按需加载。

---

## 4. 注册字段速查

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 是 | 唯一标识。重复注册会抛 `viewer already registered` |
| `name` | string | | 显示名，默认用 `id` |
| `icon` | string | | Material Symbols 图标名，默认 `article` |
| `description` | string | | 一行说明，出现在插件列表 |
| `extensions` | string[] | | 扩展名，不带点，比较时统一转小写 |
| `mimes` | string[] | | MIME 前缀匹配，例如 `application/pdf` |
| `match(entry)` | function | | 自定义判断，返回 `true` 表示能打开 |
| `priority` | number | | 越大越优先。内建：Markdown 100、SVG 96、图片 90、音视频 84、PDF 82、代码 60、纯文本 50 |
| `mount(el, ctx)` | function | 是 | 渲染入口，可返回清理函数 |
| `plugin` | boolean | | 标为插件，界面上显示「· 插件」 |
| `fullscreen` | boolean | | 铺满整个右侧预览区，不套阅读栏宽度 |
| `rerenderOnTheme` | boolean | | 深浅色切换时重新挂载（适合需要重绘的图表） |
| `settings` | object | | 声明自己的设置分组，见第 6 节。不写就没有设置项 |

匹配顺序：先看 `match()`，再看扩展名，最后看 MIME。`match()` 抛错会被忽略，不影响其他查看器。

如果多个查看器都能打开同一个文件，优先级最高的成为默认，其余出现在「切换视图」里。

自定义匹配的例子——只接管文件名以 `.spec.json` 结尾的文件：

```js
Folio.viewers.register({
  id: 'spec-json',
  name: '规格 JSON',
  icon: 'rule',
  match: (entry) => /\.spec\.json$/i.test(entry.name),
  priority: 88,
  async mount(el, ctx) { /* ... */ }
});
```

---

## 5. `ctx` 上下文 API

`ctx` 是 Folio 交给插件的唯一入口，文件读取、跳转、提示都在这里。

### 读取内容

| API | 说明 |
| --- | --- |
| `ctx.text({ maxBytes })` | 读文本。默认上限 3 MB，超出会从最后一个换行处截断，并把 `ctx.truncated` 置为 `true` |
| `ctx.blob()` | 原始 `Blob`，适合自己 `arrayBuffer()`、`text()`、交给解析库 |
| `ctx.url()` | 生成 Object URL，切换文件时自动回收 |
| `ctx.asset(href)` | 解析相对路径资源（例如 Markdown 里的图片），返回 Object URL 或 `null` |
| `ctx.linkPath(href)` | 把相对链接解析成文件树里的路径，不存在返回 `null` |

### 元信息

| 属性 | 说明 |
| --- | --- |
| `ctx.file` | 当前文件对象：`name`、`path`、`size`、`lastModified`、`type` |
| `ctx.path` | 文件在文件夹里的相对路径 |
| `ctx.root` | 当前打开的根目录节点 |
| `ctx.theme` | `'light'` 或 `'dark'` |
| `ctx.truncated` | 上一次 `text()` 是否被截断 |

### 交互

| API | 说明 |
| --- | --- |
| `ctx.notify(message, type)` | 弹提示，`type` 用 `'ok'` / `'info'` / `'error'` |
| `ctx.open(path)` | 打开文件夹里的另一个文件 |
| `ctx.download()` | 下载当前文件 |
| `ctx.plugins()` | 打开插件面板 |
| `ctx.openAsText()` | 用代码/文本查看器打开当前文件 |
| `ctx.action({ label, icon, run })` | 在标题行加一个按钮 |
| `ctx.clearActions()` | 清除自己加的按钮 |
| `ctx.setOutline(items)` | 填充右侧目录，`items` 为 `{ id, text, level }` |
| `ctx.scrollTo(id)` | 滚动到指定 `id` 的元素 |
| `ctx.onCleanup(fn)` | 注册清理逻辑，和 `mount` 的返回值等价 |
| `ctx.editable` | 当前文件是否可以编辑写回（示例文件夹与一次性选择为 `false`） |
| `ctx.initialText` | 有未保存改动时返回编辑器里的内容，否则为 `null` |
| `ctx.onEdit(value, original)` | 把编辑内容交给 Folio 记录，标签上的未保存圆点由它驱动 |
| `ctx.isDirty()` | 当前文件是否有未保存改动 |
| `ctx.save()` | 请求保存当前文件；没有读写权限时会弹提示，不会静默失败 |
| `ctx.setSetting(group, key, value)` | 修改一项配置并立即生效，适合插件自己的开关按钮 |

`ctx.action` 的 `run` 可以是 `async`，抛出的错误会被 Folio 捕获并弹提示。

---

## 6. 插件自己的配置项

配置项由插件自己声明，写在同一份插件脚本里，不要改 `settings.js`。设置面板会自动多出一个分组，并按 `order` 排序。

```js
Folio.viewers.register({
  id: 'my-gallery',
  name: '图册',
  icon: 'photo_library',
  extensions: ['gallery'],
  priority: 80,

  // ① 声明分组：标题、图标、排序、默认值
  settings: {
    title: '图册',
    icon: 'photo_library',
    order: 60,
    defaults: { columns: 3, gaps: 12, captions: true, theme: 'grid' },
    // ② 声明字段：面板据此渲染控件
    fields: [
      { key: 'columns', label: '每行列数', type: 'range', min: 1, max: 8, step: 1 },
      { key: 'gaps', label: '间距', type: 'range', min: 0, max: 40, step: 2, unit: 'px' },
      { key: 'captions', label: '显示文件名', type: 'switch' },
      { key: 'theme', label: '排列方式', type: 'select', pickLabel: '图册布局', pickIcon: 'grid_view',
        options: [{ label: '网格', value: 'grid', icon: 'grid_view' }, { label: '瀑布流', value: 'masonry', icon: 'view_agenda' }] }
    ]
  },

  async mount(el, ctx) {
    // ③ 读取自己的配置
    const cfg = FolioSettings.viewerSettings('my-gallery');
    el.style.setProperty('--gallery-cols', cfg.columns);
    // ...
  }
});
```

字段类型：

| `type` | 控件 | 需要的属性 |
| --- | --- | --- |
| `switch` | 开关 | 无 |
| `range` | 滑块 + 可输入数值 | `min`、`max`、`step`，可选 `unit` |
| `select` | 下拉 | `options: [{ label, value, icon? }]`，可选 `pickLabel`、`pickIcon` |

相关约定：

- `settings.id` 不用写，Folio 会自动用查看器的 `id`，保证分组和数据一一对应。
- 面板里改值会写进 `localStorage`（键 `folio.settings.v3`），只存本机。
- 值的合法性由 Folio 兜底：`range` 超出范围会被夹到 `min`/`max`，`select` 不在选项里会回退到默认值。
- 存储中缺失的字段自动补上 `defaults`，所以新增字段不需要写迁移代码。
- 修改后默认会重新挂载当前查看器，新值立刻生效。不想重绘的，可以在注册时加 `rerenderOnSettings: false` 自己处理。

读取配置有两种方式，任选其一：

```js
// 只读自己这一组
const cfg = FolioSettings.viewerSettings('my-gallery');

// 读全部（一般不需要）
const all = FolioSettings.load();
```

也可以用 ES 模块的方式导入，效果相同：

```js
import { viewerSettings } from './assets/js/settings.js';
```

如果插件是普通 `<script>` 加载的（推荐），用全局的 `FolioSettings` 就行，它一定在插件执行前就绪。

> 注意：`settings` 写在 `Folio.viewers.register()` 的参数里，由 Folio 在注册时转交给设置系统。它不依赖清单文件，也不依赖 `index.html`，插件是自包含的。

---

## 7. 生命周期

```text
打开文件
  └─ 选中查看器（match / extensions / mimes + priority）
       └─ mount(el, ctx)          ← 在这里渲染
            ├─ 用户切走文件 / 换查看器 / 换主题
            └─ 调用清理函数          ← 移除 DOM、断开监听、停止定时器
```

Folio 会自动做这些事，插件不用管：

- 清空预览容器；
- 撤销 `ctx.url()` 和 `ctx.asset()` 生成的 Object URL；
- 把 `ctx.action()` 加的按钮从标题行拿掉；
- 清空 `ctx.setOutline()` 的目录；
- 忽略已经过期的异步结果。

插件必须自己做：

- 移除自己创建的 DOM；
- 清理 `setInterval`、`setTimeout`；
- 解绑 `window` / `document` 上挂的监听；
- 如果用了第三方库的实例（图表、编辑器），调用它的 `destroy()`。

一个容易忽略的点：`mount` 是异步的，用户可能在 `await` 还没结束时切走。Folio 会在你返回后丢弃过期实例，但外部请求仍会继续，必要时自己加一个 `disposed` 标记。

---

## 8. 铺满预览区

注册时加 `fullscreen: true`，Folio 会把阅读栏的宽度限制去掉，`el` 直接占满右侧。图片、视频、PDF、CSV、数据库都是这么做的。

适合表格、画布、播放器、全屏图表。纯文本、Markdown 这类需要阅读宽度的不要开。

---

## 9. 缩放与平移

图片、SVG、Mermaid 共用同一个缩放容器。插件可以直接复用，不用自己写手势逻辑：

```js
const view = FolioZoomStage.createZoomStage({ max: 20 });
view.setContent(node);          // node 可以是 <img>、内联 <svg>、<canvas> 或任意元素
el.appendChild(view.stage);

const toolbar = FolioZoomStage.createZoomToolbar(view, { id: 'my-viewer' });
// toolbar 自带：缩小、百分比、放大、适应窗口、原始大小、旋转、镜像
```

`setContentFit(node)` 会在内容挂上后自动适应窗口，并监听容器尺寸变化。

可用方法：

| 方法 | 说明 |
| --- | --- |
| `fit()` | 适应窗口 |
| `reset()` | 回到 100% |
| `zoomIn()` / `zoomOut()` | 按 1.25 倍步进 |
| `zoomAt(scale, clientX, clientY)` | 以光标位置为中心缩放 |
| `rotate()` / `flip()` | 旋转 90°、水平镜像 |
| `setContent(node)` / `setContentFit(node)` | 替换内容 |
| `destroy()` | 解绑所有监听 |

`view.stage` 会派发 `zoomchange` 事件，`event.detail.scale` 是当前比例。容器内滚轮缩放、拖拽平移、双击适应窗口、`+` / `-` / `0` / `R` / `F` 快捷键都已内置。

最小截图预览例子：

```js
Folio.viewers.register({
  id: 'my-image-zoom',
  name: '大图查看',
  icon: 'image',
  extensions: ['psd-preview'],
  priority: 92,
  fullscreen: true,
  async mount(el, ctx) {
    const view = FolioZoomStage.createZoomStage({ max: 16 });
    const img = document.createElement('img');
    img.src = await ctx.url();
    img.alt = ctx.file.name;

    const toolbar = FolioZoomStage.createZoomToolbar(view, { id: 'my-image-zoom' });
    el.append(toolbar, view.stage);
    await new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; });
    view.setContentFit(img);

    return () => view.destroy();
  }
});
```

注意：`createZoomToolbar` 返回的节点带 `data-viewer-tools`，Folio 会自动把它提升到标题行，所以工具栏不会占用预览区高度。

---

## 10. 底部信息条

所有查看器底部那块浮动信息用同一个组件，插件也可以直接用：

```js
const info = FolioInfoChip.attachInfoChip(view.stage, [
  { icon: 'image', label: ctx.file.name },
  { icon: 'database', label: Folio.utils.formatSize(ctx.file.size) },
  { label: '1280×720' }
]);

// 数据加载完成后更新
FolioInfoChip.setInfoChip(info, [
  { icon: 'image', label: ctx.file.name },
  { label: '更新后的内容' }
]);
```

`attachInfoChip(stage, items)` 会绝对定位到容器底部居中，不占版面。深色背景上可以加 `info.classList.add('info-chip--on-dark')`。

每一项是 `{ icon?, label, mono? }`，`mono` 默认 `true`，纯文字说明可以设成 `false`。

---

## 11. 懒加载重型依赖

插件本身已经按需加载了，但如果内部还要拉一个几 MB 的解析库（sql.js、Mermaid、SheetJS），请继续往下懒：只有 `mount` 真正被调用时才去请求。

```js
let libPromise = null;

function ensureLib() {
  if (window.MyLib) return Promise.resolve(window.MyLib);
  if (!libPromise) {
    libPromise = Folio.loadScript('https://cdn.example.com/my-lib.js')
      .then(() => {
        if (!window.MyLib) throw new Error('库已载入但没有暴露全局变量');
        return window.MyLib;
      })
      .catch((err) => { libPromise = null; throw err; });   // 失败后允许重试
  }
  return libPromise;
}
```

两个细节：

1. **AMD 冲突**：Monaco 编辑器会注册全局 `define`，一些 UMD 打包的库检测到它就会走 AMD 分支、不发全局变量。这种情况用 `Folio.loadUmdScript(url)`，它会在加载期间临时隐藏 `define`，加载完恢复。Mermaid 和 sql.js 都是这么处理的。
2. **失败要能重试**：把 `libPromise` 在 `catch` 里清空，否则网络恢复后也永远失败。

数据库插件的完整做法：打开 `.db` 文件时才请求 `sql-wasm.js` 和 `.wasm`，再初始化数据库、列出表名，点某张表才查询数据。

---

## 12. 加工具栏按钮

```js
ctx.action({
  label: '复制表格',
  icon: 'content_copy',
  run: async () => {
    await navigator.clipboard.writeText(csvText);
    ctx.notify('已复制', 'ok');
  }
});
```

按钮出现在标题行右侧，紧挨着「切换视图」。多个 `action` 按声明顺序排列。切换文件时自动清除。

要让内容区自己的工具栏（带 `data-viewer-tools` 属性）也进标题行，加这个属性即可，不用调 `ctx.action`。

---

## 13. 右侧目录

适合长文档、大纲类内容：

```js
ctx.setOutline([
  { id: 'chapter-1', text: '第一章', level: 1 },
  { id: 'chapter-2', text: '第二章', level: 1 }
]);
```

给元素设好 id 后，点击目录项会自动滚动到对应位置：

```js
ctx.scrollTo('chapter-1');
```

`level` 支持 1–4，超过 4 按 4 缩进。目录为空时右侧面板自动隐藏。

---

## 14. 样式约定

插件不需要打包 CSS，用 Folio 已有的变量即可自动跟随深浅色：

| 变量 | 用途 |
| --- | --- |
| `--paper` / `--surface` / `--surface-raised` | 背景层次 |
| `--ink` / `--ink-soft` / `--muted` / `--faint` | 文字层次 |
| `--line` / `--line-strong` | 边框、分隔线 |
| `--accent` / `--accent-ink` | 主按钮 |
| `--mono` / `--sans` / `--serif` | 字体栈 |
| `--radius-s` / `--radius-m` / `--radius-l` | 圆角 |
| `--shadow-sm` / `--shadow-md` | 阴影 |

现成的结构类也可以复用：

- `data-table` / `data-table-wrap`：仿数据库表格，数字列加 `is-num` 右对齐；
- `icon-btn`：图标按钮；
- `btn btn--ghost btn--tiny`：小号按钮；
- `info-chip`：底部信息条；
- `action-sep`：工具栏分隔线。

插件自己的样式建议以插件 `id` 作为前缀，避免和其他插件撞名。

---

## 15. 调试

1. 打开浏览器控制台，插件脚本报错会直接打印出来。
2. 在控制台执行 `Folio.listViewers()`，确认插件已注册、`extensions` 读对了。
3. 如果插件没被选中，执行 `Folio.viewers.candidates({ kind: 'file', name: 'x.foo' })` 看匹配结果。
4. 插件面板里载入失败会有 Toast 提示，常见原因是路径写错、`id` 和清单不一致、脚本没注册任何查看器。
5. 改了插件脚本后，因为 Service Worker 是「联网优先」，普通刷新就会拿到新版本；如果仍是旧代码，用 `Ctrl/⌘ + Shift + R` 硬刷新。

---

## 16. 发布与版本

插件是纯静态文件，跟着站点一起发布即可：

1. 脚本放到 `plugins/`；
2. 在 `plugins/plugins.json` 里登记；
3. 如果希望离线可用，把脚本加进 `sw.js` 的 `SHELL` 列表，并递增 `VERSION`；
4. 推到 `main`，GitHub Actions 会自动部署到 Pages。

给别人用的插件可以单独发一个仓库，让对方在插件面板粘贴脚本地址，或者在自己的 `plugins.json` 里写完整地址。

---

## 17. 完整示例：JSON 树查看器

这个例子覆盖了匹配、渲染、工具栏按钮和清理逻辑，可以直接放进 `plugins/json-tree-viewer.js`：

```js
(function () {
  'use strict';
  if (!window.Folio || !window.Folio.viewers) return;

  const esc = Folio.utils.escapeHtml;

  /* 返回若干行，调用方用 join 拼起来，避免在字符串里塞换行转义。 */
  function renderValue(key, value, depth) {
    const pad = '  '.repeat(depth);
    if (value === null) return [esc(key) + ': null'];
    if (Array.isArray(value)) {
      const lines = [esc(key) + ' [' + value.length + ']'];
      value.forEach((item, i) => {
        renderValue(String(i), item, depth + 1).forEach(line => lines.push(pad + '  ' + line));
      });
      return lines;
    }
    if (typeof value === 'object') {
      const lines = [esc(key) + ' {'];
      Object.keys(value).forEach((k) => {
        renderValue(k, value[k], depth + 1).forEach(line => lines.push(pad + '  ' + line));
      });
      lines.push(pad + '}');
      return lines;
    }
    return [esc(key) + ': ' + esc(value)];
  }

  Folio.viewers.register({
    id: 'json-tree',
    name: 'JSON 树',
    icon: 'account_tree',
    description: '把 JSON 展开成带缩进的树',
    extensions: ['json'],
    priority: 95,          // 高于内建代码查看器（60），成为默认
    fullscreen: true,
    plugin: true,
    async mount(el, ctx) {
      const source = await ctx.text({ maxBytes: 8 * 1024 * 1024 });
      let data;
      try { data = JSON.parse(source); }
      catch (err) { throw new Error('JSON 解析失败：' + err.message); }

      const rootKeys = data && typeof data === 'object' ? Object.keys(data) : [];
      const wrap = document.createElement('div');
      wrap.className = 'json-tree';
      wrap.style.cssText = 'padding:24px;font-family:var(--mono);font-size:12.5px;line-height:1.7;overflow:auto;height:100%';

      const title = document.createElement('div');
      title.style.cssText = 'margin-bottom:12px;color:var(--muted);font-size:11px';
      title.textContent = ctx.file.name + ' · ' + rootKeys.length + ' 个顶层字段';

      const pre = document.createElement('pre');
      pre.style.margin = '0';
      pre.innerHTML = rootKeys
        .reduce((lines, key) => lines.concat(renderValue(key, data[key], 0)), [])
        .join('\n');

      wrap.append(title, pre);
      el.appendChild(wrap);

      ctx.action({
        id: 'json-copy',
        label: '复制 JSON',
        icon: 'content_copy',
        run: async () => {
          await navigator.clipboard.writeText(source);
          ctx.notify('JSON 已复制', 'ok');
        }
      });

      return () => wrap.remove();
    }
  });
})();
```

---

## 18. 检查清单

提交插件前，快速过一遍：

- [ ] `id` 唯一，和 `plugins.json` 里的 `id` 一致；
- [ ] 自己的选项写进了 `settings`，没有去改 `settings.js`；
- [ ] `extensions` 不带点，包含所有想支持的别名（例如 `yaml` 和 `yml`）；
- [ ] `mount` 里没有直接拼接未经转义的文件内容；
- [ ] 返回了清理函数，定时器、事件监听、第三方实例都清理了；
- [ ] 重型依赖放在 `mount` 内部按需加载，失败后能重试；
- [ ] 需要铺满时加了 `fullscreen: true`；
- [ ] 在浅色和深色下都看过一遍；
- [ ] 大文件有上限（`ctx.text({ maxBytes })` 或自己判断 `ctx.file.size`）；
- [ ] 插件脚本已加入 `sw.js` 的缓存列表（如果希望离线可用）。

---

## 参考实现

- [`plugins/csv-viewer.js`](../plugins/csv-viewer.js)：表格渲染 + 工具栏按钮
- [`plugins/mermaid-viewer.js`](../plugins/mermaid-viewer.js)：懒加载 UMD 库 + 缩放容器 + 主题重绘
- [`plugins/db-viewer.js`](../plugins/db-viewer.js)：重型 WASM 解析 + 多表切换 + SQL 执行
- [`assets/js/viewers/zoom-stage.js`](../assets/js/viewers/zoom-stage.js)：缩放容器的完整实现

## 文件系统 provider（`Folio.fs`）

`Folio.viewers.register()` 决定「文件怎么显示」，`Folio.fs.register()` 决定「文件从哪来」。
默认不注册任何 provider：folio 直接用浏览器 File System Access API 的原生目录句柄。
桌面软件 / 浏览器扩展可以把自管后端（Python 桥、远程存储、内存数据…）注册成 provider，
目录树、搜索索引、预览、编辑保存、新建/重命名/删除/复制/移动全部直接在它上面工作。

```js
window.FolioFsProviders = window.FolioFsProviders || [];   // 经典脚本可在 folio 加载前排队
window.FolioFsProviders.push({
  id: 'my-backend', name: '我的后端', default: true, pollMs: 1500,
  async roots() { return [{ name: '我的目录' }]; },        // 可选：历史文件夹列表
  async pick() { return { name: '我的目录' }; },            // 可选：选择文件夹
  async list(root, path) { return [{ kind: 'file', name, path, size, mtime, type }]; },
  async stat(root, path) { return { exists: true, kind: 'file', size, mtime, type, token }; },
  async read(root, path) { return new File([...], name); },
  async write(root, path, data, { mtime, create }) { return { size, mtime, token }; },
  async mkdir(root, path) {}, async remove(root, path) {},
  async rename(root, path, newName) { return newPath; },
  async move(root, path, destDir) { return newPath; },
  async index(root) { return { items: [], cursor: 0 }; },                       // 可选：全量索引
  async changes(root, cursor) { return { cursor, changes: [] }; }                // 可选：变化监听
});
```

- `root` 是 `roots()` / `pick()` 返回的值（不透明，原样传回）；`path` 是相对根的正斜杠路径，根是 `''`。
- `mtime` 用毫秒时间戳；`token` 是 provider 自己的版本记号，`write` 时通过 `{ mtime }` 原样带回，可用来拒绝覆盖别处已做的修改（`create: true` 表示新建空文件、不覆盖已有内容）。
- `index(root)` 返回的 `items` 里 `kind: 'directory'` 的条目用来统计目录数；`changes` 的 `event` 是 `add` / `change` / `remove`。
- 非原生 provider 的句柄由 `fs.js` 统一包装（`Folio.fs.rootHandle(provider, root)`、`Folio.fs.handleAt(rootHandle, path, meta, kind)`）；注册后 `Folio.fs.active()` 即是当前 provider，`Folio.fs.use(id)` 可切换。
