# 查看器插件指南

每一个预览都由一个「查看器」负责。查看器可以是内建的，也可以是从外部脚本载入的插件。两者使用完全相同的注册接口。

## 最小插件

```js
// plugins/plain-viewer.js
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

把脚本放进项目里，然后在页面中引入：

```html
<script src="plugins/plain-viewer.js"></script>
```

也可以在插件面板里粘贴脚本地址，运行时载入。

## 注册字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 唯一标识，重复注册会报错 |
| `name` | string | 显示在视图切换菜单中 |
| `icon` | string | Material Symbols 图标名 |
| `extensions` | string[] | 匹配的扩展名，不带点 |
| `mimes` | string[] | 可选的 MIME 前缀匹配 |
| `priority` | number | 越大越优先，内建查看器为 50–100 |
| `match` | function | 自定义匹配函数，接收文件条目 |
| `mount` | function | 渲染入口，返回清理函数 |

## 上下文 `ctx`

`mount(el, ctx)` 的第二个参数是 Folio 提供的上下文。它让插件不必关心文件从哪里来。

```js
const text = await ctx.text({ maxBytes: 2 * 1024 * 1024 });
const blob = await ctx.blob();
const url  = await ctx.url();          // 自动回收的 Object URL
const img  = await ctx.asset('a.png'); // 解析相对资源
```

其余能力：

- `ctx.path` / `ctx.file` — 当前文件信息
- `ctx.notify(message, type)` — 右下角提示
- `ctx.action({ label, icon, run })` — 在顶部工具栏加按钮
- `ctx.setOutline(items)` — 填充右侧目录
- `ctx.scrollTo(id)` — 滚动到指定标题
- `ctx.open(path)` / `ctx.openAsText()` / `ctx.plugins()`
- `ctx.onCleanup(fn)` — 注册清理逻辑

也可以直接用全局别名 `registerFolioViewer(definition)`，效果与 `Folio.viewers.register` 相同。

## 一个文件里放多个查看器

一个脚本可以注册多个 id。注册时传 `extensions` 或 `match(entry)` 决定匹配范围；同一格式有多个查看器时，`priority` 大的先出现，用户仍可在「切换视图」里选择其他的。

## 生命周期

切换文件时，Folio 会调用上一次 `mount` 返回的清理函数，然后撤销所有由 `ctx.url()` 创建的 Object URL。插件只需要负责自己创建的 DOM 和监听器。

## HTML 页面与相对路径

`.html` 由 `plugins/html-viewer.js` 负责。它在同源沙箱 iframe 里运行页面，所以页面里的
<code>&lt;link href="site.css"&gt;</code>、<code>&lt;img src="cover.png"&gt;</code> 和 `fetch('data.json')`
都会指向**当前打开的文件夹**，而不是 Folio 网站。

原理很简单：

1. 解析 HTML 时，把 `link / script / img / video / audio / source / iframe / object / poster / srcset`
   里的相对地址通过 `ctx.asset()` 换成 blob 地址。
2. 本地 CSS 直接内联进页面，CSS 里的 `url()` 也一并替换；`@import` 会展开一层。
3. 页面里再注入一小段桥接脚本：页面运行时新加的图片、`fetch`、XHR 都会向父窗口要地址。
4. 点页面里的站内链接，会用 Folio 打开对应文件。

页面工具栏只有「重新载入」和「页面控制台」两个按钮。想读源码，用顶栏的「切换视图」选代码查看器就行。
预览宽度（手机 / 平板 / 桌面）、是否允许脚本和外部网络，都在设置里的「HTML 预览」分组。

### 页面控制台

`iframe` 里的 `console` 输出不会进主页面 DevTools，所以预览器把日志转发了出来：

- `console.log / info / warn / error / debug` 全部收录，对象会展开成可读文本；
- 未捕获的脚本错误、未处理的 Promise 拒绝，会以 ERROR 出现，并带文件与行号；
- 图片、脚本、样式加载失败也会记录一条「资源加载失败」；
- 底部可以切换「只看错误」，也能清空；有错误时工具栏图标上会出现红色角标。
控制台默认收起，只在两种情况下打开：你点工具栏的终端按钮，或者设置里勾选了「打开时展开控制台」。

页面报错时不会自动弹出，只在按钮右上角显示一个红色数字，告诉你积累了几条错误。点开就能看。


页面重新载入时，控制台会插入一条分隔提示，旧日志保留，方便前后对比。
页面重新载入时，控制台会插入一条分隔提示，旧日志保留，方便前后对比。

### 缓存到本地目录

工具栏的云下载按钮会把页面引用的 CDN 文件写进 HTML 同目录下的 `_folio_cache/`：

- 扫描 `<script src>` 与 `<link rel="stylesheet|preload|modulepreload">` 里的远程地址；
- 下载每个文件，并继续追踪它内部的依赖：CSS 的 `url()` 和 `@import`、JS 的 `import` / `export ... from` / 动态 `import()`；
- 目录结构按 `主机名/路径` 保存，带查询串的文件名后加一小段哈希，避免互相覆盖；
- 写盘前把 CSS / JS 里的依赖改成指向本地副本，所以缓存目录可以独立工作；
- 生成 `_folio_cache/manifest.json` 记录 URL → 本地路径的对应关系。

之后再打开这个页面，预览会优先用缓存副本渲染（CSS 会被内联，所以里面的相对路径依然有效），没有网络也能看。再点一次按钮会重新下载并覆盖，用来刷新过期的库。

限制：需要文件夹有写入权限（示例书架和「一次性选择」的文件夹不行）；单次最多 120 个文件、约 12 MB。
HTML 预览的工具栏分成两组：缩放和宽度。

- 缩放：`- / 百分比 / +` 按 20% 步进，用 CSS `zoom` 做视觉缩放，页面内部的排版和媒体查询不受影响；`restart_alt` 回到 100%。
- 宽度：`width_normal / width_wide` 改页面 CSS 宽度，媒体查询会真正触发；`fit_screen` 恢复跟随面板。

右侧那条竖线是宽度拖拽手柄：按住左右拖动即可连续改宽度，双击恢复跟随面板。因为页面居中，两条边一起动，所以宽度按鼠标位移的 2 倍变化，手柄始终跟着指针。缩放不会影响它——手柄按当前缩放换算，拖多少就是多少 CSS 像素。

示例页 `demo/pages/cdn-demo.html` 用「纸感」排版演示了 900px 与 620px 两个断点：拉窄时主视觉变单列、三栏收成一列、留白收紧。

这两个值分开保存在本机，重新打开同一个页面还会沿用。



注意：预览是**只读**的，页面里改的内容不会写回文件。

## 两个现成示例

- `plugins/csv-viewer.js`：把 CSV 变成表格，支持数字右对齐。
- `plugins/mermaid-viewer.js`：按需载入 Mermaid，把 `.mmd` 渲染成流程图。

打开插件面板即可看到它们的介绍与载入按钮。
