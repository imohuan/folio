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

## 两个现成示例

- `plugins/csv-viewer.js`：把 CSV 变成表格，支持数字右对齐。
- `plugins/mermaid-viewer.js`：按需载入 Mermaid，把 `.mmd` 渲染成流程图。

打开插件面板即可看到它们的介绍与载入按钮。
