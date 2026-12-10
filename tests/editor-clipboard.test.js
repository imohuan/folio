import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isEditableNode } from '../assets/js/core.js';

const core = readFileSync(new URL('../assets/js/core.js', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../assets/js/mixins/ui.js', import.meta.url), 'utf8');
const transfer = readFileSync(new URL('../assets/js/mixins/transfer.js', import.meta.url), 'utf8');
const code = readFileSync(new URL('../assets/js/viewers/code.js', import.meta.url), 'utf8');

/* A tiny stand-in for the browser DOM: enough for isEditableNode. */
function el(tagName, options) {
  const opts = options || {};
  const inside = opts.inside || [];
  const node = {
    nodeType: 1,
    tagName,
    isContentEditable: !!opts.contentEditable,
    parentElement: opts.parent || null,
    ownerDocument: opts.document || null,
    /* Like the real thing: a comma list means "matches any of these". */
    closest(selector) {
      return String(selector).split(',').map(part => part.trim())
        .some(part => inside.includes(part)) ? {} : null;
    }
  };
  return node;
}

function doc(activeElement) {
  const body = el('BODY');
  const html = el('HTML');
  const owner = { body, documentElement: html, activeElement };
  body.ownerDocument = owner;
  html.ownerDocument = owner;
  return owner;
}

test('a text field, a contenteditable and Monaco all count as editable', () => {
  assert.equal(isEditableNode(el('TEXTAREA')), true);
  assert.equal(isEditableNode(el('INPUT')), true);
  assert.equal(isEditableNode(el('DIV', { contentEditable: true })), true);
  assert.equal(isEditableNode(el('SPAN', { inside: ['.monaco-editor'] })), true);
  assert.equal(isEditableNode(el('DIV', { inside: ['[contenteditable="true"]'] })), true);
});

test('tree rows and blank page areas stay non-editable', () => {
  assert.equal(isEditableNode(el('BUTTON')), false);
  assert.equal(isEditableNode(el('DIV', { inside: ['.tree-row'] })), false);
  assert.equal(isEditableNode(null), false);
});

test('a body target falls back to the focused element', () => {
  const editor = el('TEXTAREA', { inside: ['.monaco-editor'] });
  const owner = doc(editor);
  assert.equal(isEditableNode(owner.body), true);

  const treeRow = el('BUTTON', { inside: ['.tree-row'] });
  assert.equal(isEditableNode(doc(treeRow).body), false);
});

test('the helper is exported from core.js and reused by both mixins', () => {
  assert.match(core, /export function isEditableNode\(target\)/);
  assert.match(ui, /import \{[^}]*isEditableNode[^}]*\} from '\.\.\/core\.js'/);
  assert.match(transfer, /import \{[^}]*isEditableNode[^}]*\} from '\.\.\/core\.js'/);
  assert.match(ui, /return isEditableNode\(event && event\.target\)/);
  assert.match(transfer, /return isEditableNode\(event && event\.target\)/);
});

/* Cut one method body out of a mixin source. */
function method(source, name) {
  const start = source.search(new RegExp('\\n    ' + name + '\\('));
  assert.ok(start > 0, name + ' must exist');
  const end = source.indexOf('\n    },', start);
  return source.slice(start, end < 0 ? undefined : end);
}

test('tree shortcuts never fire while an editor owns the keyboard', () => {
  const body = method(ui, 'onGlobalKeydown');
  assert.match(body, /const typing = this\.isEditableTarget\(event\)/);
  assert.match(body, /if \(typing && meta && \['c', 'v', 'x', 'a', 'i'\]\.includes\(key\)\) return;/);
  assert.match(body, /if \(typing\) return;/);
});

test('app shortcuts still work while an editor has focus', () => {
  const body = method(ui, 'onGlobalKeydown');
  const guard = body.indexOf("if (typing && meta && ['c', 'v', 'x', 'a', 'i']");
  assert.ok(guard > 0);
  ['s', 'k', 'b', 'o'].forEach((key) => {
    const at = body.indexOf("key === '" + key + "'");
    assert.ok(at > 0 && at < guard, 'Ctrl+' + key.toUpperCase() + ' must stay available in the editor');
  });
  /* Escape clears menus and the tree clipboard, so it must still run. */
  assert.ok(body.indexOf("event.key === 'Escape'") > guard, 'Escape must not be swallowed');
});

test('Ctrl+S still saves while the caret sits in the editor', () => {
  const body = method(ui, 'onGlobalKeydown');
  const save = body.indexOf("key === 's'");
  const guard = body.indexOf("if (typing && meta && ['c', 'v', 'x', 'a', 'i']");
  assert.ok(save > 0 && guard > 0);
  assert.ok(save < guard, 'Ctrl+S must be handled before the typing guard');
});

test('tree copy, cut and paste ignore an editable editor', () => {
  ['onTreeCopy', 'onTreeCut', 'onTreePaste'].forEach((name) => {
    assert.match(method(transfer, name), /if \(this\.isEditableTarget\(event\)\) return;/);
  });
});

test('global paste never runs for an editable editor', () => {
  assert.match(method(transfer, 'onGlobalPaste'), /this\.isEditableTarget\(event\)/);
});

test('Ctrl never paints the paste dot from an editor keypress', () => {
  assert.match(method(transfer, 'onCtrlState'), /if \(pressed && this\.isEditableTarget\(event\)\) return;/);
});

test('releasing Ctrl always clears the paste dot', () => {
  const body = method(transfer, 'onCtrlState');
  const guard = body.indexOf('if (pressed && this.isEditableTarget(event)) return;');
  const apply = body.indexOf('this.ctrlPressed = pressed;');
  assert.ok(guard > 0 && apply > guard, 'the release path must still reach ctrlPressed = false');
});

/* The editor must never bind a shortcut of its own to "copy the whole file".
   Monaco already handles Ctrl+C / X / V for the selection; a keybinding on
   the same chord steals the copy and pastes the entire document instead. */
test('the code viewer binds no keybinding to the copy shortcut', () => {
  assert.doesNotMatch(code, /keybindings:\s*\[[^\]]*KeyCode\.KeyC/);
  assert.doesNotMatch(code, /KeyCode\.KeyC/);
  assert.doesNotMatch(code, /KeyCode\.KeyV/);
  assert.doesNotMatch(code, /KeyCode\.KeyX/);
});

test('copying the whole file stays available as a plain action', () => {
  assert.match(code, /id: 'folio-copy-all'/);
  assert.match(code, /label: '复制全文'/);
  assert.match(code, /editor\.addAction\(\{/);
});
