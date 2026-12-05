const fs = require('fs');
const path = require('path');

function normalizeSvgCanvas(sourcePath, outputPath) {
  let svg = fs.readFileSync(sourcePath, 'utf8');
  if (/viewBox\s*=\s*["'][^"']+["']/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg preserveAspectRatio="xMidYMid meet"');
  } else if (/<svg\b[^>]*\bwidth\s*=\s*["'][^"']+["']/i.test(svg) && /<svg\b[^>]*\bheight\s*=\s*["'][^"']+["']/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg viewBox="0 0 16 16" preserveAspectRatio="xMidYMid meet"');
  } else {
    svg = svg.replace(/<svg\b/i, '<svg viewBox="0 0 16 16" preserveAspectRatio="xMidYMid meet"');
  }
  fs.writeFileSync(outputPath, svg);
}

const source = process.argv[2];
const output = path.resolve(__dirname, '..', 'assets', 'material-icons');

if (!source || !fs.existsSync(source)) {
  throw new Error('Usage: node scripts/make-material-icons.cjs <material-icons.json>');
}

const theme = JSON.parse(fs.readFileSync(source, 'utf8'));
const iconNames = new Set();
const pick = (name) => {
  if (!name || !theme.iconDefinitions[name]) return null;
  const definition = theme.iconDefinitions[name];
  const iconPath = definition.iconPath.replace(/^\.\//, '');
  const sourcePath = path.resolve(path.dirname(source), iconPath);
  if (!fs.existsSync(sourcePath)) return null;
  iconNames.add(name);
  return name + '.svg';
};
const pickLight = (name) => {
  if (!name) return null;
  if (theme.light && theme.light.iconDefinitions && theme.light.iconDefinitions[name]) {
    const definition = theme.light.iconDefinitions[name];
    const iconPath = definition.iconPath.replace(/^\.\//, '');
    const sourcePath = path.resolve(path.dirname(source), iconPath);
    if (fs.existsSync(sourcePath)) {
      iconNames.add(name);
      return name + '.svg';
    }
  }
  return pick(name.replace(/_light$/, ''));
};

const files = {};
const folders = {};
const foldersExpanded = {};
const add = (names, icons) => {
  for (const name of names) {
    const icon = pick(icons[name]);
    if (icon) files[name] = icon;
  }
};
const addLight = (names, icons) => {
  for (const name of names) {
    const icon = pickLight(icons[name]);
    if (icon) compactLightFiles[name] = icon;
  }
};
const compactLightFiles = {};
const addFolders = (names, icons, target) => {
  for (const name of names) {
    const icon = pick(icons[name]);
    if (icon) target[name] = icon;
  }
};

const extensionList = Object.keys(theme.fileExtensions).filter((ext) => !ext.includes('/') && !ext.includes('.'));
const fileNameList = Object.keys(theme.fileNames).filter((name) => !name.includes('/'));
const folderNameList = Object.keys(theme.folderNames).filter((name) => !name.includes('/'));

add(fileNameList, theme.fileNames);
for (const name of extensionList) {
  if (files[name]) continue;
  const icon = pick(theme.fileExtensions[name]);
  if (icon) files[name] = icon;
}

addFolders(folderNameList, theme.folderNames, folders);
addFolders(Object.keys(theme.folderNamesExpanded).filter((name) => !name.includes('/')), theme.folderNamesExpanded, foldersExpanded);
add(['_folio_file'], { _folio_file: theme.file });
add(['_folio_folder'], { _folio_folder: theme.folder });
add(['_folio_folder_expanded'], { _folio_folder_expanded: theme.folderExpanded });

fs.rmSync(path.join(output, 'svg'), { recursive: true, force: true });
fs.mkdirSync(path.join(output, 'svg'), { recursive: true });
for (const name of iconNames) {
  const definition = theme.iconDefinitions[name];
  const iconPath = definition.iconPath.replace(/^\.\//, '');
  const sourcePath = path.resolve(path.dirname(source), iconPath);
  normalizeSvgCanvas(sourcePath, path.join(output, 'svg', name + '.svg'));
}

const compact = {
  version: '5.41.0',
  source: 'https://open-vsx.org/extension/PKief/material-icon-theme',
  license: 'MIT',
  defaultFile: pick(theme.file),
  defaultFolder: pick(theme.folder),
  defaultFolderExpanded: pick(theme.folderExpanded),
  files,
  folders,
  foldersExpanded,
  light: { files: compactLightFiles, folders: {}, foldersExpanded: {} }
};

addLight(
  Object.keys(theme.light.fileNames || {}).filter((name) => !name.includes('/')),
  theme.light.fileNames
);
addLight(
  Object.keys(theme.light.fileExtensions || {}).filter((name) => !name.includes('/') && !name.includes('.')),
  theme.light.fileExtensions
);
for (const [name, icon] of Object.entries(theme.light.folderNames || {})) {
  if (name.includes('/')) continue;
  const picked = pick(icon);
  if (picked) compact.light.folders[name] = picked;
}
for (const [name, icon] of Object.entries(theme.light.folderNamesExpanded || {})) {
  if (name.includes('/')) continue;
  const picked = pick(icon);
  if (picked) compact.light.foldersExpanded[name] = picked;
}

compact.available = [...iconNames].sort().map((name) => name + '.svg');
fs.writeFileSync(path.join(output, 'icons.json'), JSON.stringify(compact));

const notice = `Material Icon Theme icons\n\nSource: ${compact.source}\nVersion: ${compact.version}\nLicense: MIT\n\nCopyright (c) 2025 Material Extensions\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.\n`;
fs.writeFileSync(path.join(output, 'LICENSE.txt'), notice);

console.log(`Wrote ${iconNames.size} SVGs and ${Object.keys(compact.files).length} icon rules.`);
