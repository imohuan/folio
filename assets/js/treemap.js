/* Squarified treemap: turn a folder tree into rectangles whose area matches
   the byte size. Layout works in pixels so it can follow the container size. */

import { normalizePath, dirnameOf, formatSize } from './core.js';

/* Build a directory tree with summed sizes, from the flat search index. */
export function buildSizeTree(files, rootName) {
  const root = { kind: 'directory', name: rootName || '', path: '', size: 0, children: [], count: 0, dirCount: 0 };
  const dirs = new Map([['', root]]);

  const ensureDir = (path) => {
    const clean = normalizePath(path);
    if (!clean) return root;
    if (dirs.has(clean)) return dirs.get(clean);
    const parent = ensureDir(dirnameOf(clean));
    const node = {
      kind: 'directory',
      name: clean.split('/').pop(),
      path: clean,
      size: 0,
      count: 0,
      dirCount: 0,
      children: []
    };
    parent.children.push(node);
    dirs.set(clean, node);
    return node;
  };

  files.forEach((file) => {
    const size = Math.max(0, Number(file.size) || 0);
    const path = normalizePath(file.path);
    if (!path) return;
    const parent = ensureDir(dirnameOf(path));
    parent.children.push({
      kind: 'file',
      name: path.split('/').pop(),
      path,
      size,
      count: 1,
      dirCount: 0,
      children: null
    });
  });

  const rollUp = (node) => {
    if (node.kind === 'file') return node.size;
    let total = 0;
    let count = 0;
    let dirCount = 0;
    node.children.forEach((child) => {
      total += rollUp(child);
      count += child.kind === 'file' ? 1 : child.count;
      dirCount += child.kind === 'file' ? 0 : child.dirCount + 1;
    });
    node.size = total;
    node.count = count;
    node.dirCount = dirCount;
    node.children.sort((a, b) => b.size - a.size);
    return total;
  };
  rollUp(root);
  return root;
}

/* Worst aspect ratio of a row that would be placed along `side`.
   Lower is squarer, so the loop keeps growing a row while it improves. */
function worstRatio(row, rowArea, side) {
  if (rowArea <= 0) return Infinity;
  const thickness = rowArea / side;
  let worst = 0;
  row.forEach((item) => {
    const length = item.area / thickness;
    const ratio = Math.max(thickness, length) / Math.min(thickness, length);
    if (ratio > worst) worst = ratio;
  });
  return worst;
}

/* `items` must carry a numeric `value` (or `size`). Returns the same items
   plus {x, y, w, h} rectangles that fill the given box exactly.
   Every rectangle is clipped to the box, so nothing can spill outside. */
export function squarify(items, x, y, width, height) {
  const out = [];
  if (!items || !items.length || width <= 0 || height <= 0) return out;
  const rootX = x;
  const rootY = y;
  const rootW = width;
  const rootH = height;
  const weightOf = item => Math.max(0, Number(item.value != null ? item.value : item.size) || 0);
  const totalValue = items.reduce((sum, item) => sum + weightOf(item), 0);
  if (totalValue <= 0) return out;

  const areaPerValue = (width * height) / totalValue;
  const queue = items
    .map(item => Object.assign({}, item, { area: weightOf(item) * areaPerValue }))
    .filter(item => item.area > 0)
    .sort((a, b) => b.area - a.area);
  if (!queue.length) return out;

  let boxX = x;
  let boxY = y;
  let boxW = width;
  let boxH = height;
  let index = 0;

  while (index < queue.length) {
    if (boxW <= 0.001 || boxH <= 0.001) break;
    const side = Math.min(boxW, boxH);
    const horizontalRow = boxW >= boxH;

    const row = [queue[index]];
    let rowArea = queue[index].area;
    let best = worstRatio(row, rowArea, side);
    let cursor = index + 1;
    while (cursor < queue.length) {
      const next = queue[cursor];
      const nextArea = rowArea + next.area;
      const ratio = worstRatio(row.concat([next]), nextArea, side);
      if (ratio > best) break;
      row.push(next);
      rowArea = nextArea;
      best = ratio;
      cursor++;
    }

    /* The row may never take more than the box actually has left. */
    const thickness = Math.min(rowArea / side, horizontalRow ? boxW : boxH);
    if (thickness <= 0.001) break;
    const available = horizontalRow ? boxH : boxW;
    /* Lengths are proportional inside the row; the last one absorbs rounding
       so a row always ends exactly on the edge. */
    let offset = 0;
    row.forEach((item, i) => {
      const raw = (item.area / rowArea) * available;
      const length = i === row.length - 1
        ? Math.max(0, available - offset)
        : Math.min(raw, available - offset);
      if (horizontalRow) {
        out.push(Object.assign({}, item, { x: boxX, y: boxY + offset, w: thickness, h: length }));
      } else {
        out.push(Object.assign({}, item, { x: boxX + offset, y: boxY, w: length, h: thickness }));
      }
      offset += length;
    });

    if (horizontalRow) {
      boxX += thickness;
      boxW -= thickness;
    } else {
      boxY += thickness;
      boxH -= thickness;
    }
    index = cursor;
  }

  /* Anything left (floating point drift or a sliver too thin to split) is
     folded into the remaining strip, split evenly along its long side. */
  if (index < queue.length) {
    const rest = queue.slice(index);
    const total = rest.reduce((sum, item) => sum + item.area, 0);
    if (total > 0 && boxW > 0.001 && boxH > 0.001) {
      const vertical = boxH >= boxW;
      let offset = 0;
      rest.forEach((item, i) => {
        const share = (item.area / total) * (vertical ? boxH : boxW);
        const length = i === rest.length - 1 ? Math.max(0, (vertical ? boxH : boxW) - offset) : share;
        out.push(vertical
          ? Object.assign({}, item, { x: boxX, y: boxY + offset, w: boxW, h: length })
          : Object.assign({}, item, { x: boxX + offset, y: boxY, w: length, h: boxH }));
        offset += length;
      });
    }
  }

  return out.map(item => {
    const left = Math.max(rootX, item.x);
    const top = Math.max(rootY, item.y);
    const right = Math.min(rootX + rootW, item.x + item.w);
    const bottom = Math.min(rootY + rootH, item.y + item.h);
    return Object.assign({}, item, {
      x: left,
      y: top,
      w: Math.max(0, right - left),
      h: Math.max(0, bottom - top)
    });
  });
}

export function describeNode(node) {
  if (!node) return '';
  if (node.kind === 'file') return formatSize(node.size);
  return node.count + ' 个文件 · ' + formatSize(node.size);
}
