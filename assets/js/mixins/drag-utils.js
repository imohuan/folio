import { normalizePath, dirnameOf } from '../core.js';

export function movePreviewOffset(pointerX, pointerY, width, height) {
  return { x: pointerX, y: pointerY - height };
}

export function clampMenuPosition(pointerX, pointerY, width, height, viewportWidth, viewportHeight, margin = 8) {
  const limitX = Math.max(margin, viewportWidth - width - margin);
  const limitY = Math.max(margin, viewportHeight - height - margin);
  return {
    x: Math.min(Math.max(pointerX, margin), limitX),
    y: Math.min(Math.max(pointerY, margin), limitY)
  };
}

export function dropParentForRow(path, isFolder) {
  const clean = normalizePath(path);
  return isFolder ? clean : dirnameOf(clean);
}

export function collapseDragSelection(paths, entries) {
  const byPath = new Map((entries || []).map(entry => [normalizePath(entry.path), entry]));
  const unique = Array.from(new Set((paths || []).map(normalizePath).filter(Boolean)))
    .map(path => byPath.get(path)).filter(Boolean)
    .sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path));
  return unique.filter((entry, index) => !unique.slice(0, index).some(parent =>
    parent.kind === 'directory' && entry.path.indexOf(parent.path + '/') === 0
  ));
}

export function validateMoveTarget(items, targetPath) {
  const target = normalizePath(targetPath);
  for (const item of items || []) {
    const source = normalizePath(item.path);
    if (!source) return { ok: false, reason: '不能移动根目录' };
    if (target === source || target === dirnameOf(source)) {
      return { ok: false, reason: '项目已经在这个文件夹中' };
    }
    if (item.kind === 'directory' && target.indexOf(source + '/') === 0) {
      return { ok: false, reason: '不能把文件夹移动到自己或它的子文件夹中' };
    }
  }
  return { ok: true, reason: '' };
}
