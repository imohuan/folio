# Folio 项目速览（给 AI 的说明）

## 这是什么

Folio 是一个纯静态的「文件夹文档浏览器」：用户在浏览器里选一个本地文件夹，左侧显示目录树，右侧预览文件。全部解析都在浏览器本地完成，没有服务器、不上传任何文件。

- 线上地址：https://imohuan.github.io/folio/
- 示例文件夹：https://imohuan.github.io/folio/?folder=demo
- 仓库：https://github.com/imohuan/folio（public，主分支 `main`）
- 当前版本：`1.63`（`sw.js` 的 `VERSION = 'folio-v1.63.0'`，欢迎页 `v1.63`）

## 技术栈与硬约束

- Vue 3（CDN 全局构建）+ 原生 ES Modules，**没有 `package.json`、没有构建步骤、没有依赖安装**。
- 所有第三方库都走 CDN：Vue、marked、DOMPurify、highlight.js、Monaco、pdf.js、Mermaid、sql.js、ui-kit（`kit-ui-js@1.0.1`）、Material Symbols 字体。
- 改完代码直接刷新就能看到效果；不要引入打包器、不要新增 node_modules、不要改造成 SPA 框架工程。
- 有 Service Worker（PWA 离线），策略是 network-first，同源文件优先取网络。

## 目录结构

```
index.html              唯一页面：顶栏 + 侧栏 + 阅读区 + 所有弹层模板（Vue 模板直接写在 HTML 里）
manifest.webmanifest    PWA 清单
sw.js                   Service Worker；缓存名单 + VERSION 版本号

assets/
  styles.css            主样式（布局、侧栏、标签栏、代码区、图片区等）
  pages.css             欢迎页与概览页样式
  settings.css          设置面板、自绘下拉/滑块样式
  dialog.css            自定义确认框样式
  embedded.css          软件端（被文件桌面宿主 iframe 嵌入，html.is-embedded）专用样式
  mermaid.css           Mermaid 插件样式
  js/
    app.js              入口：注册全局对象、装配 mixins、挂载 Vue
    core.js             常量、路径工具、viewer 注册表、IndexedDB 读写、全局 Folio API
    fs.js               文件系统 provider 注册表（Folio.fs）：外部后端接入点 + 统一句柄外观
    settings.js         配置分组注册表 + localStorage 读写
    pwa.js              Service Worker 注册
    mixins/             按职责拆分的功能模块（见下）
    components/         Vue 组件（树节点、下拉、滑块、设置面板、对话框等）；window-controls.js 是
                        <folio-window-controls> 自定义元素（软件端顶栏右侧三个窗口控件）
    viewers/            内置查看器（markdown / code / text / image / svg / media / pdf）
  viewers.css           查看器相关样式（图片、SVG、HTML、表格、数据库）

plugins/
  plugins.json          可选插件清单（打开文件时按扩展名懒加载）
  csv-viewer.js         CSV 表格插件
  mermaid-viewer.js     Mermaid 插件
  db-viewer.js          SQLite 插件（点击才加载 sql.js）
  db-menu.js            数据库插件用的轻量下拉菜单
  html-viewer.js        HTML 网页预览（同源沙箱 iframe + 相对路径映射）
  html-assets.js        HTML 资源改写、运行时桥接、页面日志转发
  html-console.js       预览底部的控制台抽屉

demo/                   内置示例书架（manifest.json 列出所有文件，演示用）
docs/plugin-development.md   插件开发指南（对外文档）
docs/screenshots/       README 用的界面截图
.github/workflows/pages.yml  GitHub Pages 自动部署
```

### mixins 各自负责什么

| 文件 | 职责 |
| --- | --- |
| `folders.js` | 目录句柄、懒加载目录树、后台搜索索引、最近文件夹、定位当前文件 |
| `preview.js` | 打开文件、挂载查看器、构造 `ctx` 上下文、下载、滚动进度 |
| `tabs.js` | 标签页的增删切换、右键菜单、滚轮横向滚动 |
| `edits.js` | 未保存编辑缓冲区、保存写回、脏标记与关闭拦截 |
| `dialogs.js` | 统一的自定义对话框 Promise API（确认/输入/三选一） |
| `filemenu.js` | 左侧树的右键菜单、重命名、删除 |
| `plugins.js` | 插件清单读取、脚本加载、按需注册 |
| `ui.js` | 主题、toast、命令面板、快捷键、侧栏拖拽 |
| `settings.js` | 设置面板读写、主题联动、查看器重绘 |

## 关键实现约定

**文件必须小于 1000 行，按功能拆分。** 新功能优先新增 mixin / 组件 / viewer，不要把逻辑堆进 `app.js` 或 `index.html`。

**查看器就是一个对象。** 所有预览（内置与插件）都通过同一个注册表：

```js
Folio.viewers.register({
  id: 'demo', name: '演示', icon: 'article',
  extensions: ['abc'], priority: 70,
  settings: { /* 可选：本查看器自己的配置分组 */ },
  async mount(el, ctx) { /* 渲染，返回清理函数 */ }
});
```

- `priority` 决定默认查看器；Monaco（`code`）是所有文本的默认预览，纯文本（`text`）排第二。
- `match(entry)` 可以按文件名/MIME 命中，用于没有扩展名的特殊文件。
- 插件用 `plugins/plugins.json` 声明，打开对应扩展名时先懒加载脚本，再选查看器。
- 「查看源码」类入口统一走 `ctx.openAsText()`，它固定切到 Monaco（`code` 查看器）；只有二进制文件才退回纯文本。
- 插件上下文 `ctx` 提供 `text() / blob() / url() / asset() / linkPath() / open() / download() / notify() / action() / setOutline() / editable / onEdit() / isDirty() / save() / setSetting()` 等，完整表在 `docs/plugin-development.md`。

**文件系统 provider（`Folio.fs`，`assets/js/fs.js`）**

- 默认（网页端）直接用浏览器 File System Access API 的原生目录句柄，不经过任何 provider。
- 外部后端（例如文件桌面的 Python 桥）可以注册 provider：`Folio.fs.register({ id, name, default?, pollMs?, roots?, pick?, list(root,path), stat, read, write(root,path,data,{mtime,create}), mkdir, remove, rename, move, index?, changes? })`。
- 页面脚本加载前就想注册的经典脚本：`window.FolioFsProviders = window.FolioFsProviders || []; window.FolioFsProviders.push(provider)`，`fs.js` 启动时自动注册。
- 非原生 provider 的根 / 子项由 `fs.js` 包成与 `FileSystemHandle` 同形的句柄（`values()/getFileHandle()/getDirectoryHandle()/removeEntry()/move()/getFile()/createWritable()/queryPermission()`），其余 mixins 照旧用句柄，不需要知道背后是谁。`values()` 的 `__meta` 带大小/修改时间/类型，读树时不再逐文件 `getFile()`。
- `index(root)` 可选：一次调用返回 `{ items, cursor }`，`buildSearchIndex` 直接采用（不再逐目录 walk）。`changes(root, cursor)` 可选：`folders.js` 每 `pollMs` 轮询一次，未展开的目录只更新 `indexEntries`，已加载（展开过）的目录只改 `node.children` 里对应的那一项。
- `roots()` 可选：历史文件夹下拉直接用 provider 的根，不依赖 IndexedDB 里存的句柄；带 `__fsProvider` 的根句柄不写 IndexedDB。
- 搜索命中但目录没展开时，`findIndexedFile` / `resolveFileHandle` 用 `Folio.fs.handleAt(dirHandle, path, meta)` 按路径直接造句柄。

**两种界面形态（软件端 / 网页端）**

- 被宿主 iframe 嵌入（`window.parent !== window`）时 `<html>` 带 `is-embedded`：隐藏 `.brand`，顶栏即窗口状态栏——空白处 `FDFrame.startDrag` 拖动、双击 `FDFrame.toggleMax()`，右上角放索引状态芯片 + `<folio-window-controls>`（`customElements.define` 的自定义元素，三个按钮调 `FDFrame.minimize()/toggleMax()/close()`，`FDFrame.onState` 切最大化/还原图标）。顶栏交互元素上不触发拖动。
- 独立访问（网页端）不加载 `embedded.css` 的规则：保留 logo，没有窗口控件和顶部索引芯片（索引状态仍在侧栏底部）。

**文件夹与路径**

- 网页端（原生句柄）：目录句柄只存在 IndexedDB（`folio` 库，`kv` 表，键 `recentFolders`），最多 8 个。provider 模式下根来自 provider，不写 IndexedDB。
- 打开文件夹时**只读当前这一层**，展开子目录时才继续读；后台另起一个索引遍历用于搜索，进度显示在侧栏底部。
- URL 用 `?folder=<文件夹名>` 记录当前文件夹，文件路径放在 `#` 后。浏览器不暴露磁盘绝对路径，所以界面只提供「复制相对地址」。
- 文件夹是否展开只看用户点击，**不要**再从「当前选中文件在路径上」推导展开状态，否则父目录会无法折叠。

**编辑与保存**

- Monaco 可编辑，未保存内容存在 `edits` 里，与查看器生命周期解耦：切标签不丢，也不弹确认。
- 关闭标签、关闭其他/全部、切换文件夹、关闭页面才做未保存拦截。
- 写回磁盘需要 `FileSystemFileHandle.createWritable()` 和读写权限；示例文件夹与一次性选择是只读的，要给出明确提示。

**设置**

- 每个查看器自己声明 `settings`（title/icon/order/defaults/fields），设置面板自动收集，不要往 `settings.js` 里堆各查看器的字段。
- 内建分组：`general`（主题/树行高/树字号/减少动效）、`editor`（Monaco，注意组 id 是 `editor` 而不是 `code`）、`markdown`、`image`、`media`。
- 存储键 `folio.settings.v3`，仅存本机；主题另存 `folio.theme`。

**样式与交互**

- 主体色板是「纸张 + 墨色」，所有颜色用 CSS 变量，深色主题靠 `[data-theme="dark"]`。
- 顶部只有两行：标题行 → 标签栏 → 内容。右侧目录开关固定在顶栏最右端（软件端它后面还有索引状态和窗口控件）。
- 顶栏按钮一律 `flex-shrink: 0`，让路径（crumbs）先让出空间；窄窗口下依次隐藏 docmeta、viewer-tag、「切换视图」文字，避免右侧按钮被挤出窗口。
- 图标按钮 hover 只变色不加背景；下拉菜单统一用 `.popmenu` 那套自绘样式，不用原生 `<select>`。
- 统一缩放容器 `zoom-stage`（图片 / SVG / Mermaid 共用，滚轮缩放 + 拖拽平移）。
- 统一底部信息条组件 `info-chip`。

## 本地开发与验证

打开文件夹依赖安全上下文，必须走 http：

```bash
cd folio
python -m http.server 8317 --bind 127.0.0.1
```

然后访问 http://127.0.0.1:8317/ ，点「浏览示例」可验证全部查看器。

验证要点（改完至少过一遍相关的）：

- 欢迎页 → 浏览示例 → 目录树展开/折叠 → 打开 Markdown / 代码 / 图片 / SVG / 视频 / PDF / CSV / Mermaid / 数据库。
- 改代码 → 标签出现圆点 → 切标签不弹框且内容保留 → 关闭标签弹三选一 → 示例文件夹保存时提示只读。
- 字体、字号、行号、缩略图、换行等设置改完立刻生效（Monaco 绑定的是 `editor` 组）。
- PWA：`sw.js` 的 `VERSION` 变了才会换新缓存。

## 发布到 GitHub Pages（等于 push 到 main）

仓库已配置 `.github/workflows/pages.yml`：**push 到 `main` 就自动构建并部署**。不需要手动上传产物、不需要 `npm run build`。

### 发布前检查

1. 改过前端文件就把版本号同时改掉，否则老用户可能拿到旧缓存：
   - `sw.js`：`VERSION = 'folio-vX.Y.Z'`
   - `index.html`：欢迎页的 `<span class="welcome__version">vX.Y</span>`
2. 确认 `git status` 里没有临时文件、测试脚本、示例污染。
3. 本地用 `http://127.0.0.1:8317/` 过一遍受影响的功能。

### 发布步骤

```bash
cd folio
git status --short
git add -A
git commit -m "feat: 一句话说明改了什么"
git push origin main
```

### 确认部署是否成功

```bash
gh run list --limit 3
gh run watch <run-id> --exit-status
```

看到 `success` 后访问 https://imohuan.github.io/folio/ 确认新版本号与改动都生效。

### 已知坑

- **部署步骤偶发失败**：`actions/deploy-pages` 可能报 `No artifacts named "github-pages" were found`，但同一 run 的 `upload-pages-artifact` 其实是成功的。这是平台侧问题，**不要**改成别的部署方式，重新触发一次即可：

  ```bash
  gh workflow run pages.yml --ref main
  ```

- **不要 rerun 一个失败的 run**：同一个 run 里会再产生一份 `github-pages` 工件，导致部署冲突。要新触发（如上）或空提交一次。
- **部署有 1～2 分钟延迟**，刚 push 完访问可能还是旧版；先确认 Actions 成功，再硬刷新。
- **浏览器缓存**：改完看不到变化，用带随机参数的地址打开一次，或硬刷新；发布时务必递增 `sw.js` 的 `VERSION`。

## 修改代码时的规矩

- 修改文件统一用 `apply_patch`，不要用 PowerShell 之类的脚本写文件。
- 检索优先用 `codegraph`（先 `codegraph status`，必要时 `codegraph init` / `codegraph index`）。
- 界面验证用 Chrome 实际操作，不写 Playwright/Python 脚本替代。
- 用户说「发布」才 push；只说改功能时保持在工作区。
