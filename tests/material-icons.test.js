const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const iconsDir = path.join(root, 'assets', 'material-icons');
const theme = JSON.parse(fs.readFileSync(path.join(iconsDir, 'icons.json'), 'utf8'));
const iconsSource = fs.readFileSync(path.join(iconsDir, 'icons.js'), 'utf8');
const fileNodeSource = fs.readFileSync(path.join(root, 'assets', 'js', 'components', 'file-node.js'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const generatorSource = fs.readFileSync(path.join(root, 'scripts', 'make-material-icons.cjs'), 'utf8');

test('material icon rules include common file types', () => {
  const expected = {
    js: 'javascript.svg',
    css: 'css.svg',
    md: 'markdown.svg',
    json: 'json.svg',
    png: 'image.svg',
    mp3: 'audio.svg',
    pdf: 'pdf.svg'
  };
  for (const [name, icon] of Object.entries(expected)) {
    assert.equal(theme.files[name], icon);
    assert.ok(fs.existsSync(path.join(iconsDir, 'svg', icon)));
  }
});

test('special file names beat generic extension rules', () => {
  assert.equal(theme.files['readme.md'], 'readme.svg');
  assert.equal(theme.files.dockerfile, 'docker.svg');
  assert.equal(theme.files['package.json'], 'nodejs.svg');
});

test('folder names have closed and expanded icons', () => {
  assert.equal(theme.folders.assets, 'folder-resource.svg');
  assert.equal(theme.foldersExpanded.assets, 'folder-resource-open.svg');
  assert.ok(fs.existsSync(path.join(iconsDir, 'svg', theme.folders.assets)));
  assert.ok(fs.existsSync(path.join(iconsDir, 'svg', theme.foldersExpanded.assets)));
});

test('folder rules never overwrite file icons', () => {
  assert.equal(theme.files.js, 'javascript.svg');
  assert.equal(theme.files.svg, 'svg.svg');
  assert.equal(theme.files.json, 'json.svg');
  assert.equal(theme.folders.js, 'folder-javascript.svg');
  assert.equal(theme.folders.svg, 'folder-svg.svg');
});

test('license notice is included', () => {
  const notice = fs.readFileSync(path.join(iconsDir, 'LICENSE.txt'), 'utf8');
  assert.match(notice, /License: MIT/);
  assert.match(notice, /Material Extensions/);
});

test('every icon rule points to an existing SVG', () => {
  const targets = [
    ...Object.values(theme.files),
    ...Object.values(theme.folders),
    ...Object.values(theme.foldersExpanded),
    ...Object.values(theme.light.files)
  ];
  for (const icon of new Set(targets.filter(Boolean))) {
    assert.ok(fs.existsSync(path.join(iconsDir, 'svg', icon)), `missing icon: ${icon}`);
  }
});

test('default file and folder icons are available', () => {
  assert.equal(theme.defaultFile, 'file.svg');
  assert.equal(theme.defaultFolder, 'folder.svg');
  assert.equal(theme.defaultFolderExpanded, 'folder-open.svg');
  for (const icon of [theme.defaultFile, theme.defaultFolder, theme.defaultFolderExpanded]) {
    assert.ok(fs.existsSync(path.join(iconsDir, 'svg', icon)));
  }
});

test('visible icon rules preload their SVGs instead of waiting for first use', () => {
  assert.match(iconsSource, /const ruleNames = iconRuleNames\(data\)/);
  assert.match(iconsSource, /const preload = icons\.filter\(\(icon\) => ruleNames\.has\(icon\)\)/);
  assert.match(iconsSource, /preload\.forEach\(\(icon\) => preloadImage\(base \+ icon\)\)/);
  assert.match(iconsSource, /host\.\$\$\('\.folio-icon'\)/);
  assert.match(iconsSource, /preloadRelatedFolderIcons\(icon\)/);
});

test('expanded folder icons use the same size as closed folders', () => {
  assert.doesNotMatch(fileNodeSource, /background-size: 16px 16px/);
  assert.doesNotMatch(fileNodeSource, /iconStyle\(\)/);
});

test('service worker caches material SVGs ahead of first render', () => {
  assert.match(serviceWorker, /function advertisedIcons\(data\)/);
  assert.match(serviceWorker, /\[\.\.\.advertisedIcons\(data\)\]/);
  assert.match(serviceWorker, /cache\.add\('\.\/assets\/material-icons\/svg\/' \+ icon\)/);
  assert.match(serviceWorker, /cacheFirst\(request\)/);
});

test('unused light folder targets are not advertised or preloaded', () => {
  assert.match(iconsSource, /function advertisedIcons\(data\)/);
  assert.match(iconsSource, /available\.delete\(icon\)/);
  assert.match(iconsSource, /const available = advertisedIcons\(data\)/);
});

test('tree rows switch to SVG icons after the icon set loads', () => {
  const appSource = fs.readFileSync(path.join(root, 'assets', 'js', 'app.js'), 'utf8');
  assert.match(appSource, /materialIconsReady: 0/);
  assert.match(fileNodeSource, /if \(!this\.getMaterialIconsReady\(\)\) return ''/);
  assert.match(fileNodeSource, /hasMaterialIcon\(\) \{\s*return !!this\.materialClass;/);
});

test('generated SVGs share one standard canvas', () => {
  assert.match(generatorSource, /function normalizeSvgCanvas/);
  assert.match(generatorSource, /viewBox="0 0 16 16"/);
  assert.match(generatorSource, /preserveAspectRatio="xMidYMid meet"/);
});
