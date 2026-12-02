# 项目结构与发布

Folio 是一个纯静态站点。没有 `package.json`，没有构建步骤，克隆下来就能改。

## 目录

```text
folio/
├── index.html          # 唯一的页面
├── assets/
│   ├── app.js          # Vue 应用 + 查看器运行时
│   └── styles.css      # 设计系统与布局
├── plugins/
│   ├── plugins.json    # 可选插件清单
│   ├── csv-viewer.js
│   └── mermaid-viewer.js
└── demo/               # 示例书架
```

## 本地预览

目录读取依赖安全上下文。请用静态服务器打开，而不是双击 `index.html`：

```bash
python -m http.server 8080
```

然后访问 `http://localhost:8080`。

## 发布到 GitHub Pages

1. 把这个文件夹推到 GitHub 仓库的 `main` 分支。
2. 打开仓库的 **Settings → Pages**。
3. **Source** 选择 **GitHub Actions**。
4. 仓库自带的 `.github/workflows/pages.yml` 会在每次 push 后部署。

站点地址通常是 `https://<用户名>.github.io/<仓库名>/`。所有资源都使用相对路径，放在子路径下也能正常工作。

## 自定义

- 改颜色：编辑 `assets/styles.css` 顶部的 CSS 变量。
- 改字体：替换 `index.html` 中的字体链接。
- 加查看器：在 `assets/app.js` 里调用 `Folio.viewers.register()`，或者放独立脚本。
- 换示例：编辑 `demo/manifest.json` 与对应文件。

## 浏览器支持

Chrome / Edge 90+ 支持目录选择器。Firefox 与 Safari 会退回文件选择或拖放，单个文件预览仍然可用。
