import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../assets/js/mixins/preview.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../assets/js/app.js', import.meta.url), 'utf8');
const fileMenu = readFileSync(new URL('../assets/js/mixins/filemenu.js', import.meta.url), 'utf8');
const transfer = readFileSync(new URL('../assets/js/mixins/transfer.js', import.meta.url), 'utf8');

test('brand navigation clears folder query and hash without reloading the app', () => {
  const start = source.indexOf('goHome()');
  const end = source.indexOf('onHistoryPop', start);
  const method = source.slice(start, end);
  assert.match(method, /this\.root = null/);
  assert.match(method, /history\.pushState\(null, '', home\.pathname\)/);
  assert.doesNotMatch(method, /showOverview\(\)/);
});

test('browser back and forward restore the folder or welcome page', () => {
  assert.match(source, /onHistoryPop\(\)/);
  assert.match(source, /resumeFolderFromQuery\(\)/);
  assert.match(app, /addEventListener\('popstate', this\.onHistoryPop\)/);
  assert.match(app, /removeEventListener\('popstate', this\.onHistoryPop\)/);
});

test('pasting restores expanded folders and clears the dimmed clipboard state', () => {
  assert.match(fileMenu, /const previous = node\.children \|\| \[\]/);
  assert.match(transfer, /await this\.restoreExpandedTree\(expandedBefore, path => path\)/);
  assert.match(transfer, /this\.treeClipboard = null/);
});

test('successful copy paste also clears the dimmed clipboard state', () => {
  const start = transfer.indexOf('async pasteTreeClipboard');
  const end = transfer.indexOf('setActiveItem', start);
  const method = transfer.slice(start, end);
  assert.match(method, /if \(copied\) \{[\s\S]*?this\.treeClipboard = null/);
});

test('refresh uses the live directory listing when dropping stale file entries', () => {
  assert.match(fileMenu, /const freshNames = new Set\(fresh\.map\(child => child\.name\)\)/);
  assert.match(fileMenu, /if \(!freshNames\.has\(rest\)\) this\.filesMap\.delete\(path\)/);
});
