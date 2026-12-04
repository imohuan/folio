import test from 'node:test';
import assert from 'node:assert/strict';
import { collapseDragSelection, validateMoveTarget, movePreviewOffset, dropParentForRow } from '../assets/js/mixins/drag-utils.js';

const entries = [
  { path: 'docs', kind: 'directory' },
  { path: 'docs/a.md', kind: 'file' },
  { path: 'docs/nested', kind: 'directory' },
  { path: 'docs/nested/b.md', kind: 'file' },
  { path: 'image.png', kind: 'file' }
];

test('collapses selected descendants when a parent folder is also selected', () => {
  const result = collapseDragSelection(['docs', 'docs/a.md', 'image.png'], entries);
  assert.deepEqual(result.map(item => item.path), ['docs', 'image.png']);
});

test('keeps a folder as one move item even when its descendants are selected', () => {
  const result = collapseDragSelection(['docs', 'docs/nested', 'docs/nested/b.md'], entries);
  assert.deepEqual(result.map(item => item.path), ['docs']);
});

test('rejects dropping a folder into itself or one of its descendants', () => {
  assert.equal(validateMoveTarget([{ path: 'docs', kind: 'directory' }], 'docs').ok, false);
  assert.equal(validateMoveTarget([{ path: 'docs', kind: 'directory' }], 'docs/nested').ok, false);
});

test('allows moving mixed items to root and rejects a no-op parent drop', () => {
  assert.equal(validateMoveTarget([
    { path: 'docs/a.md', kind: 'file' },
    { path: 'docs/nested/b.md', kind: 'file' }
  ], '').ok, true);
  assert.equal(validateMoveTarget([{ path: 'docs/a.md', kind: 'file' }], 'docs').ok, false);
});

test('aligns the preview lower-left corner with the pointer', () => {
  assert.deepEqual(movePreviewOffset(40, 50, 75, 92), { x: 40, y: -42 });
});

test('drops a file onto its parent folder and a folder onto itself', () => {
  assert.equal(dropParentForRow('docs/a.md', false), 'docs');
  assert.equal(dropParentForRow('image.png', false), '');
  assert.equal(dropParentForRow('docs', true), 'docs');
});

test('a copied folder covers its selected descendants as one clipboard item', () => {
  const result = collapseDragSelection(['docs/nested', 'docs/nested/b.md', 'image.png'], entries);
  assert.deepEqual(new Set(result.map(item => item.path)), new Set(['docs/nested', 'image.png']));
});
