/* SVG source helpers: parse, walk the XML tree into annotated code lines, and
   format a copy of the document. One module so the SVG viewer and any future
   inspector share the same numbering rules. */

export function parseSvg(text) {
  const doc = new DOMParser().parseFromString(String(text || ''), 'image/svg+xml');
  const error = doc.getElementsByTagName('parsererror')[0];
  if (error) {
    const message = String(error.textContent || 'XML 语法错误').trim().split('\n')[0];
    throw new Error('SVG 解析错误：' + message);
  }
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg') throw new Error('根元素不是 <svg>');
  return doc;
}

export function escapeText(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(value) {
  return escapeText(value).replace(/"/g, '&quot;');
}

function indent(depth) { return '  '.repeat(depth); }

/* Build the code-line model. Every element gets a stable id, so the preview
   clone and the code panel can talk about the same node. */
export function buildSvgModel(doc, hiddenSet) {
  const hiddenNodes = hiddenSet || new Set();
  const lines = [];
  const ids = new WeakMap();
  const byId = new Map();
  let counter = 0;

  const attrsHtml = (node) => {
    let out = '';
    for (const attr of Array.from(node.attributes)) {
      out += ' <span class="svgc-attr">' + escapeText(attr.name) + '</span>' +
        '<span class="svgc-punct">=</span>' +
        '<span class="svgc-str">&quot;' + escapeAttr(attr.value) + '&quot;</span>';
    }
    return out;
  };

  const comment = (text) => '<span class="svgc-comment">' + escapeText(text) + '</span>';

  const tagOpen = (el) => '<span class="svgc-punct">&lt;</span>' +
    '<span class="svgc-tag">' + escapeText(el.nodeName) + '</span>' + attrsHtml(el);
  const tagClose = (el) => '<span class="svgc-punct">&lt;/</span>' +
    '<span class="svgc-tag">' + escapeText(el.nodeName) + '</span><span class="svgc-punct">&gt;</span>';
  const meaningful = (el) => Array.from(el.childNodes)
    .filter(child => !(child.nodeType === 3 && !String(child.nodeValue || '').trim()));

  /* The body of a hidden element is kept verbatim inside <!-- ... -->, so the
     panel always shows standard SVG comments and never loses the source. */
  const commentedSource = (node, depth, owner) => {
    const pad = indent(depth);
    if (node.nodeType === 3) {
      const text = String(node.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (text) lines.push({ id: owner.id, el: owner.el, commented: true, html: pad + '<span class="svgc-text">' + escapeText(text) + '</span>' });
      return;
    }
    if (node.nodeType === 8) {
      lines.push({ id: owner.id, el: owner.el, commented: true, html: pad + comment('<!--' + String(node.nodeValue || '').trim() + '-->') });
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node;
    const kids = meaningful(el);
    if (!kids.length) {
      lines.push({ id: owner.id, el: owner.el, commented: true, html: pad + tagOpen(el) + '<span class="svgc-punct">/&gt;</span>' });
      return;
    }
    if (kids.length === 1 && kids[0].nodeType === 3) {
      const text = String(kids[0].nodeValue || '').replace(/\s+/g, ' ').trim();
      lines.push({ id: owner.id, el: owner.el, commented: true, html: pad + tagOpen(el) + '<span class="svgc-punct">&gt;</span><span class="svgc-text">' + escapeText(text) + '</span>' + tagClose(el) });
      return;
    }
    lines.push({ id: owner.id, el: owner.el, commented: true, html: pad + tagOpen(el) + '<span class="svgc-punct">&gt;</span>' });
    kids.forEach(child => commentedSource(child, depth + 1, owner));
    lines.push({ id: owner.id, el: owner.el, commented: true, html: pad + tagClose(el) });
  };

  const walk = (node, depth) => {
    if (node.nodeType === 3) {
      const text = String(node.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      lines.push({ html: indent(depth) + '<span class="svgc-text">' + escapeText(text) + '</span>' });
      return;
    }
    if (node.nodeType === 8) {
      const text = String(node.nodeValue || '').replace(/\s+/g, ' ').trim();
      lines.push({ html: indent(depth) + comment('<!--' + text + '-->') });
      return;
    }
    if (node.nodeType === 7) {
      const data = String(node.data || '').trim();
      lines.push({ html: indent(depth) + comment('<?' + node.target + (data ? ' ' + data : '') + '?>') });
      return;
    }
    if (node.nodeType !== 1) return;

    const el = node;
    const id = ++counter;
    ids.set(el, id);
    byId.set(id, el);

    const kids = meaningful(el);
    if (hiddenNodes.has(el)) {
      /* Wrap the original markup in a real comment; every line of the block is
         clickable so one click restores the whole element. */
      lines.push({ id, el, hidden: true, html: indent(depth) + comment('<!--') });
      const owner = { id, el };
      commentedSource(el, depth + 1, owner);
      lines.push({ id, el, hidden: true, html: indent(depth) + comment('-->') });
      return;
    }

    const open = tagOpen(el);
    const close = tagClose(el);

    if (!kids.length) {
      lines.push({ id, el, html: indent(depth) + open + '<span class="svgc-punct">/&gt;</span>' });
      return;
    }
    if (kids.length === 1 && kids[0].nodeType === 3) {
      const text = String(kids[0].nodeValue || '').replace(/\s+/g, ' ').trim();
      lines.push({ id, el, html: indent(depth) + open + '<span class="svgc-punct">&gt;</span><span class="svgc-text">' + escapeText(text) + '</span>' + close });
      return;
    }
    lines.push({ id, el, html: indent(depth) + open + '<span class="svgc-punct">&gt;</span>' });
    kids.forEach(child => walk(child, depth + 1));
    lines.push({ id, el, html: indent(depth) + close });
  };

  Array.from(doc.childNodes).forEach(node => walk(node, 0));
  return { lines, ids, byId };
}

/* Format the whole document for copying; comments stay comments. */
export function formatSvg(doc) {
  const walk = (node, depth) => {
    const pad = indent(depth);
    if (node.nodeType === 3) {
      const text = String(node.nodeValue || '').replace(/\s+/g, ' ').trim();
      return text ? pad + escapeText(text) : null;
    }
    if (node.nodeType === 8) return pad + '<!--' + String(node.nodeValue || '').trim() + '-->';
    if (node.nodeType === 7) {
      const data = String(node.data || '').trim();
      return pad + '<?' + node.target + (data ? ' ' + data : '') + '?>';
    }
    if (node.nodeType !== 1) return null;
    const el = node;
    let attrs = '';
    for (const attr of Array.from(el.attributes)) attrs += ' ' + attr.name + '="' + escapeAttr(attr.value) + '"';
    const kids = Array.from(el.childNodes).filter(child =>
      !(child.nodeType === 3 && !String(child.nodeValue || '').trim()));
    if (!kids.length) return pad + '<' + el.nodeName + attrs + '/>';
    if (kids.length === 1 && kids[0].nodeType === 3) {
      const text = String(kids[0].nodeValue || '').replace(/\s+/g, ' ').trim();
      return pad + '<' + el.nodeName + attrs + '>' + escapeText(text) + '</' + el.nodeName + '>';
    }
    const inner = kids.map(child => walk(child, depth + 1)).filter(Boolean).join('\n');
    return pad + '<' + el.nodeName + attrs + '>\n' + inner + '\n' + pad + '</' + el.nodeName + '>';
  };
  return Array.from(doc.childNodes).map(node => walk(node, 0)).filter(Boolean).join('\n');
}

/* Copy the visible tree, skipping hidden nodes, and tag each element with its
   code id so hovering a line can outline the matching shape. */
export function cloneSvgVisible(node, ids, hiddenSet) {
  if (node.nodeType === 3) return document.createTextNode(node.nodeValue);
  if (node.nodeType === 4) return document.createCDATASection(node.nodeValue);
  if (node.nodeType === 8) return document.createComment(node.nodeValue);
  if (node.nodeType !== 1) return null;
  if (hiddenSet.has(node)) return null;

  const copy = document.createElementNS(node.namespaceURI, node.nodeName);
  for (const attr of Array.from(node.attributes)) {
    try { copy.setAttributeNS(attr.namespaceURI, attr.name, attr.value); }
    catch (err) { copy.setAttribute(attr.name, attr.value); }
  }
  const id = ids.get(node);
  if (id) copy.setAttribute('data-svg-id', String(id));
  Array.from(node.childNodes).forEach(child => {
    const next = cloneSvgVisible(child, ids, hiddenSet);
    if (next) copy.appendChild(next);
  });
  return copy;
}
