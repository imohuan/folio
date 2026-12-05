const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const iconsDir = path.join(root, 'assets', 'material-icons');
const theme = JSON.parse(fs.readFileSync(path.join(iconsDir, 'icons.json'), 'utf8'));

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
