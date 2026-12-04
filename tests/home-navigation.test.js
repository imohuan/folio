import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../assets/js/mixins/preview.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../assets/js/app.js', import.meta.url), 'utf8');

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
