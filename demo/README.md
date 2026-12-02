---
title: 欢迎来到 Folio
author: Folio
date: 2026-12-02
---

# 把文件夹读成一本书

Folio 是一个**只在本地运行**的文档浏览器。你选择一个文件夹，它就在左侧排成目录树，在右侧安静地打开文件。没有任何内容会上传服务器。

> 这个页面本身就是一个 Markdown 文件。试试右侧的目录、底部滚动进度，以及右上角的视图切换。

## 它现在能打开什么

| 类型 | 格式 | 说明 |
| --- | --- | --- |
| 文档 | `.md` `.markdown` | 标题目录、代码高亮、图片与相对链接 |
| 代码 | `.js` `.ts` `.vue` `.py` `.go` `.json` … | 行号与语法高亮，一键复制 |
| 图片 | `.png` `.jpg` `.gif` `.webp` | 缩放、适应窗口、显示原始尺寸 |
| 矢量图 | `.svg` | 直接预览，也能切回源码 |
| 影音 | `.webm` `.mp4` `.mp3` `.wav` | 浏览器原生播放器 |
| 文档文件 | `.pdf` | 内置渲染器，支持翻页与缩放 |
| 表格 | `.csv` `.tsv` | 通过示例插件查看 |
| 数据库 | `.db` `.sqlite` | 打开时才载入 sql.js，查看表结构与数据 |
| 图形 | `.mmd` | Mermaid 流程图插件 |

## 三步开始

1. 点击右上角 **打开文件夹**，选择一个本地目录。
2. Chrome 或 Edge 会询问读取权限，允许即可。
3. 在左侧点开任意文件，右侧立即预览。

也可以直接把文件夹**拖进窗口**。Folio 会读取目录结构，不会复制文件。

## 阅读时的小细节

- 按 `Ctrl / ⌘ + K` 搜索文件，输入几个字母就能跳过去。
- 左侧筛选框支持按名字过滤，按 `/` 可以快速聚焦。
- 按 `T` 呼出或收起右侧页面目录。
- 按 `Shift + D` 在浅色与深色之间切换。
- 侧栏宽度可以拖动调整，双击分隔线恢复默认。

## 相对链接也能走

文档之间的相对路径会被识别，点击就走过去，不用回到目录树：

- [快速上手](docs/getting-started.md)
- [查看器插件指南](docs/plugin-guide.md)
- [项目结构与发布](docs/publishing.md)
- [一页纸简介（PDF）](docs/folio-overview.pdf)

## 一段代码

```js
Folio.viewers.register({
  id: 'plain',
  name: '纯文本',
  extensions: ['txt', 'log'],
  async mount(el, ctx) {
    const text = await ctx.text();
    el.innerHTML = `<pre>${Folio.utils.escapeHtml(text)}</pre>`;
    return () => { el.innerHTML = ''; };
  }
});
```

新格式不需要改核心代码。写成一段脚本，介绍给 `Folio.viewers` 就好。

## 一张图

![Folio 的纸张隐喻](assets/cover.png)

*这张图放在 `demo/assets/cover.png`，Markdown 里用的是相对路径。*

## 这是标题很长的二级标题，用来看目录在窄屏下的换行与省略效果

目录会收集 `h1` 到 `h4`，滚动时高亮当前章节。如果文件没有标题，目录区会自动收起。

### 更深的标题

标题层级只影响目录缩进，不影响正文的字号体系。

#### 第四级标题

再往下就不再收进目录了，避免目录过长。

---

读到这里，说明你已经翻完示例的第一篇。去 [插件指南](docs/plugin-guide.md) 看看怎么让 Folio 认识新的文件类型。
