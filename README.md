# Folio

一个只在浏览器本地运行的文件夹文档浏览器。左侧是文件夹树，右侧是阅读区，支持 Markdown、代码、图片、SVG、视频、音频、PDF，查看器可以用一段脚本扩展。

[![在线版](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E7%89%88-imohuan.github.io%2Ffolio-191813?style=flat-square)](https://imohuan.github.io/folio/)
[![License](https://img.shields.io/badge/license-MIT-191813?style=flat-square)](LICENSE)

纯静态：`index.html` 加一组 ES 模块，没有 `package.json`，没有构建步骤，可以直接部署到 GitHub Pages；也可安装为 PWA，离线复用缓存。

**[打开在线版 →](https://imohuan.github.io/folio/)** · 示例文件夹：`https://imohuan.github.io/folio/?folder=demo`

![Folio 首页](docs/screenshots/home.png)

<details>
<summary>更多界面预览</summary>

**Markdown 阅读**：标题目录、滚动高亮、代码高亮与相对链接。

![Markdown 阅读](docs/screenshots/markdown.png)

**代码预览**：Monaco 编辑器，内置行号、缩略图，Ctrl/⌘ + 滚轮缩放。

![代码预览](docs/screenshots/code.png)

**图片预览**：适应窗口、滚轮缩放、拖拽平移、旋转与镜像。

![图片预览](docs/screenshots/image.png)

**图片放大**：以光标为中心缩放，放大后仍可拖动查看局部。

![图片放大](docs/screenshots/image-zoom.png)

**SVG 预览**：与图片共用缩放容器，可切回源码。

![SVG 预览](docs/screenshots/svg.png)

**PDF 预览**：PDF.js 逐页渲染，支持翻页、缩放与适应宽度。

![PDF 预览](docs/screenshots/pdf.png)

**CSV 表格**：示例插件，按需加载，支持复制为 CSV。

**HTML 网页**：`.html` 在同源沙箱 iframe 里运行，页面里的相对 CSS、图片、脚本和 `fetch()` 都指向当前文件夹；底部控制台能看页面日志、报错与加载失败的资源。

HTML 预览的工具栏还能把页面用到的 CDN 资源（含 CSS/JS 内部的相对依赖）缓存到同目录 `_folio_cache/`，之后离线也能打开；再点一次会重新下载覆盖。

![CSV 表格](docs/screenshots/csv.png)

**SQLite 数据库**：点击才加载 sql.js，可浏览表结构并直接执行 SQL。

![数据库预览](docs/screenshots/database.png)

**Mermaid 图表**：`.mmd` 自动加载插件，与图片共用缩放容器。

![Mermaid 图表](docs/screenshots/mermaid.png)

**设置**：每个查看器（含插件）自己声明配置分组。

![设置面板](docs/screenshots/settings.png)

**深色模式**：整套界面跟随主题切换。

![深色模式](docs/screenshots/dark.png)

</details>


## 本地预览

目录读取需要安全上下文，请用静态服务器打开：

```bash
cd folio
python -m http.server 8080
```

打开 <http://localhost:8080>，点「打开文件夹」，或点「浏览示例」查看内置书架。

示例书架覆盖 Markdown、代码、图片、SVG、视频、音频、PDF、CSV、SQLite 数据库与 Mermaid 图，由 `demo/manifest.json` 列出。

## 功能

- **文件树**：展开时才读取该层目录；文件夹优先、自然排序；支持筛选、隐藏文件开关、侧栏宽度拖动。
- **文件树右键菜单**：打开 / 下载、复制相对地址、新建文件 / 文件夹、重命名、删除。在目录树的空白区域右键只提供新建文件 / 文件夹，新项目建在根目录。重命名与删除会走自定义确认框；文件夹句柄没有读写权限时会提示重新授权（浏览器不会暴露磁盘绝对路径，所以只提供相对地址）。
- **局部刷新**：新建、重命名、删除只重新读取受影响的那一层目录，并同步搜索索引、标签、未保存修改与展开状态，不再从根目录整体重扫。
- **空间分布**：概览页的树图只按文件夹大小分配面积，文件不单独占块；区域总是完整铺满，没有空白格。点击文件夹在原位继续细分（不是跳进下一级），再点一次收起；父层标题在左上角，最内层的名字和大小居中显示。标签放不下时，鼠标悬停会在底部显示大小、文件夹数、文件数。
- **定位当前文件**：侧栏底部准星按钮，展开当前文件的所有父级目录（未读取过的先读取），并把该行滚到可视区中间。任何文件夹都能随时折叠，包括当前文件所在的父目录。
- **展开 / 折叠全部**：搜索框右侧一个按钮，一次展开整棵树（未读取的目录逐层读取，超大仓库有上限并提示），再点一次全部收起。
- **搜索直达**：从筛选结果里点文件，会先补读它所在的目录、拿到真实文件句柄再打开，和从树里点开一致；图片、视频、代码都正常。
- **切换视图菜单**：只列出能打开当前文件的查看器（含已载入插件），下载按钮保留在标题行的独立图标上。
- **设置**：顶栏 `tune` 图标打开设置面板，按查看器分组，每组由对应的查看器自己声明。Monaco（字体/字号/行高/加粗/行号/缩略图/换行/平滑滚动/连字）、Markdown 阅读字号、图片与 SVG（透明格、滚轮缩放）、视频与音频（自动播放/循环/预加载）是内建分组；插件注册时带上 `settings` 就会自动多出一组，例如 CSV 插件的表头吸附、隔行底色与数字对齐。配置只存本机 localStorage，不参与任何同步。
- **通用设置**：主题（跟随系统 / 浅色 / 深色）、文件树行高与字号、减少界面动效；Markdown 组还提供正文最大宽度。
- **最近文件夹**：句柄保存在 IndexedDB，保留最近 8 个历史文件夹。打开文件夹后，点击顶栏文件夹名可下拉切换、删除或打开新文件夹；欢迎页不放下拉，直接在拖放区下方列出历史文件夹，点一下即可续读。
- **URL 可分享**：打开文件夹后地址栏变成 `?folder=<名称>`，文件路径放在 `#` 后面，例如 `?folder=demo#code%2Ftheme.js`。刷新会回到同一个文件夹和文件；换设备或清过浏览器数据时，需要从历史文件夹重新授权一次（浏览器不允许把目录句柄写进 URL）。
- **后台索引**：仅为搜索与概览遍历，进度显示在侧栏底部；目录树本身保持懒加载。
- **标签页**：打开过的文件排在标题栏下方，支持中键关闭与右键菜单。
- **标签栏**：鼠标滚轮即横向滚动，不显示横向滚动条；标题行的弹出菜单始终覆盖在标签之上。
- **紧凑标题行**：路径、查看器、大小、查看器工具栏都在同一行；图片的尺寸信息浮动在底部，不占版面。
- **数据库**：表切换与示例查询使用自绘下拉；下方可直接执行 SQL（`Ctrl/⌘ + Enter`），结果表格可复制为 CSV。
- **统一缩放容器**：图片、SVG 与 Mermaid 共用 `zoom-stage`（滚轮缩放、拖拽平移、旋转、镜像、适应窗口），并且这些查看器都铺满右侧、不产生外层滚动条。插件通过 `window.FolioZoomStage` 复用同一实现。
- **统一信息条**：所有查看器底部元信息使用 `info-chip` 组件，样式一致。
- **Markdown**：标题目录、滚动高亮、阅读进度、代码高亮与复制、相对路径图片与链接。
- **代码 / 文本**：Monaco Editor 作为默认预览（内置行号、缩略图、`Ctrl/⌘ + 滚轮` 缩放）；「切换视图」里还能回到纯文本查看器。
- **编辑与保存**：代码与文本可直接修改，标签和文件树会出现未保存圆点。顶栏查看器工具区提供自动换行、加粗、缩略图、行号开关与保存按钮，`Ctrl/⌘ + S` 也能保存。关闭标签、关闭全部/其他标签、切换文件夹和关闭页面时都会拦截确认；切换标签不会打断编辑，改动会留在该标签上。需要浏览器授予读写权限才能写回磁盘，内置示例为只读。
- **图片 / SVG**：滚轮以光标为中心缩放、拖拽平移、旋转、镜像、适应窗口；SVG 内联渲染并可切源码。
- **视频 / 音频**：视频铺满预览区，原生播放器显示时长、分辨率。
- **PDF**：PDF.js 逐页渲染，支持翻页、缩放与适应宽度。
- **其他**：未知格式可用文本预览、下载或将来自装插件；`Ctrl/⌘ + K` 搜索、`/` 筛选、`T` 目录、`Shift + D` 换主题。

## 查看器插件

所有预览共用一个注册接口，内建查看器与插件走同一条路。新查看器就是一段 JS：

> 完整的开发指南（字段、上下文 API、缩放容器、懒加载、调试与检查清单）见 **[docs/plugin-development.md](docs/plugin-development.md)**。

```js
Folio.viewers.register({
  id: 'plain',
  name: '纯文本',
  icon: 'subject',
  extensions: ['txt', 'log'],
  priority: 70,
  async mount(el, ctx) {
    const text = await ctx.text();
    const pre = document.createElement('pre');
    pre.textContent = text;
    el.appendChild(pre);
    return () => pre.remove();
  }
});
```

查看器自己的配置也写在注册参数里，设置面板会自动收进对应分组：

```js
Folio.viewers.register({
  id: 'gallery',
  name: '图册',
  extensions: ['gallery'],
  settings: {
    title: '图册', icon: 'photo_library', order: 60,
    defaults: { columns: 3, captions: true },
    fields: [
      { key: 'columns', label: '每行列数', type: 'range', min: 1, max: 8, step: 1 },
      { key: 'captions', label: '显示文件名', type: 'switch' }
    ]
  },
  async mount(el, ctx) {
    const cfg = FolioSettings.viewerSettings('gallery');
    /* ... */
  }
});
```

在页面里引入脚本即可生效，也可以在「查看器与插件」面板粘贴 URL 动态载入。仓库自带两个示例：

- [`plugins/csv-viewer.js`](plugins/csv-viewer.js) — CSV / TSV 表格
- [`plugins/mermaid-viewer.js`](plugins/mermaid-viewer.js) — Mermaid 流程图（按需载入 CDN）

也可以用 `Folio.registerViewer()`，或在脚本里直接调用全局别名 `registerFolioViewer()`。插件面板中的清单脚本路径相对于 `plugins.json`；`Folio.loadScript()` 的路径相对于当前页面。

`plugins/db-viewer.js` 演示懒加载：打开 `.db` / `.sqlite` 时才请求 sql.js 与 WASM，先列加载表，点表查看数据、复制为 CSV，也可以直接写 SQL 查询（`Ctrl/⌘ + Enter` 运行）。

### 注册字段

| 字段 | 说明 |
| --- | --- |
| `id` | 唯一标识，必填 |
| `name` / `icon` / `description` | 在视图切换与插件列表中显示 |
| `extensions` | 扩展名数组，不带点 |
| `mimes` | 可选的 MIME 前缀匹配 |
| `priority` | 数字越大越优先，内建查看器 50–100 |
| `match(entry)` | 自定义匹配，返回布尔值 |
| `mount(el, ctx)` | 渲染并返回清理函数 |
| `settings` | 声明自己的设置分组（标题、默认值、字段），面板自动收录 |

### 上下文

| 方法 | 作用 |
| --- | --- |
| `ctx.text({ maxBytes })` | 读取文本，超过上限会截断并标记 `ctx.truncated` |
| `ctx.blob()` / `ctx.url()` | 原始 Blob / 自动回收的 Object URL |
| `ctx.asset(href)` | 解析 Markdown 或插件里的相对资源 |
| `ctx.linkPath(href)` | 把相对链接解析成文件树内的路径 |
| `ctx.open(path)` | 打开另一个文件 |
| `ctx.action({ label, icon, run })` | 在顶部工具栏加按钮 |
| `ctx.setOutline(items)` | 填充右侧目录 |
| `ctx.notify(message, type)` | 弹出提示 |
| `ctx.onCleanup(fn)` | 注册清理逻辑 |

切换文件时 Folio 会调用清理函数并撤销全部 Object URL，插件只需管理自己的 DOM 与监听器。

## 发布到 GitHub Pages

1. 把本目录推到 GitHub 仓库的 `main` 分支。
2. 仓库 **Settings → Pages → Source** 选择 **GitHub Actions**。
3. 自带的 [`.github/workflows/pages.yml`](.github/workflows/pages.yml) 会在每次 push 后部署。

所有资源使用相对路径，部署在 `https://<用户名>.github.io/<仓库名>/` 这类子路径下也能工作。

## 浏览器支持

Chrome / Edge 90+ 支持目录选择器与拖放目录。Firefox / Safari 会退回文件选择，单文件预览仍可用。所有解析在本地完成，不上传任何内容。

PWA 缓存采用「联网优先、离线回退」：服务器可访问时总是读取最新代码，断网后仍能打开已缓存的界面。更新后若页面仍是旧版，硬刷新一次（Ctrl/⌘ + Shift + R）即可。

## 目录

```text
folio/
├── index.html
├── assets/
│   ├── styles.css        # 设计系统与阅读区域
│   ├── pages.css         # 欢迎页、浮层与响应式
│   ├── js/
│   │   ├── core.js       # 常量、工具、查看器注册表、IndexedDB
│   │   ├── app.js        # 组装：状态 + computed + mixins
│   │   ├── mixins/       # folders / preview / tabs / plugins / ui
│   │   ├── components/   # file-node 目录树节点、space-map 空间图
│   │   ├── treemap.js    # 文件夹大小树与 squarify 布局
│   │   └── viewers/      # markdown / code / image / svg / media / pdf / text
│   └── pwa.js
├── plugins/              # 可选查看器插件（csv / mermaid / db / html）
├── demo/                 # 示例书架（manifest 驱动）
├── scripts/              # 示例资源、测试探针
├── sw.js                 # PWA 缓存
└── manifest.webmanifest  # 安装信息与图标
```

## License

MIT © imohuan
