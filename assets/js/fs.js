/* Folio — filesystem providers.
 *
 * 默认情况下 folio 用浏览器 File System Access API 的原生目录句柄读写文件夹。
 * 这里提供一个内置的扩展点：任何能把「根 + 相对路径」变成文件操作的后端
 * （比如桌面软件里的 Python 后端、内存示例、远程存储…）都可以注册成 provider，
 * folio 的目录树、搜索索引、预览、编辑、重命名、复制移动就直接在它上面工作。
 *
 *   Folio.fs.register({
 *     id: 'my-backend', name: '我的后端',
 *     default: true,              // 有多个 provider 时当前用哪个
 *     pollMs: 1500,               // changes() 的轮询间隔（毫秒）
 *     async roots() { return [{ name: '整理目录' }] },   // 已知的根（可选）
 *     async pick() { return { name: '整理目录' } },       // 用户选一个根（可选）
 *     async list(root, path) { return [{ kind: 'file'|'directory', name, path?, size?, mtime?, type? }] },
 *     async stat(root, path) { return { exists, kind: 'file'|'directory', size, mtime, type, token? } },
 *     async read(root, path) { return Blob | File | string },
 *     async write(root, path, data, { mtime, create }) { return { size, mtime, token? } },  // data: string | Blob
 *     async mkdir(root, path), async remove(root, path),
 *     async rename(root, path, newName) -> 新路径, async move(root, path, destDir) -> 新路径,
 *     async index(root) { return { items: [...同上...], cursor, skipped? } },   // 可选：全量索引
 *     async changes(root, cursor) {                                             // 可选：变化监听
 *       return { cursor, changes: [{ event: 'add'|'remove'|'change', path, kind, name, size, mtime, type }] };
 *     }
 *   });
 *
 * mtime 统一是毫秒时间戳（number）；token 是 provider 自己的「版本记号」，写回时原样带回，
 * 用来拒绝覆盖别处的修改（桥接后端可以用它当 mtime 校验值）。
 *
 * 页面脚本加载之前就要注册的（经典 <script>，比如扩展注入的适配层）：
 *   window.FolioFsProviders = window.FolioFsProviders || [];
 *   window.FolioFsProviders.push({ id: '…', … });
 * 本模块启动时会把队列里的 provider 全部注册。
 *
 * 非原生 provider 的根 / 子项由这里包成与 FileSystemHandle 同形的句柄
 * （kind, name, values(), getFileHandle(), getDirectoryHandle(), removeEntry(), move(),
 * getFile(), createWritable(), queryPermission()…），所以 folio 原有基于句柄的目录树、
 * 预览、编辑、复制移动代码不用关心背后是哪个 provider。
 * values() 产出的文件句柄自带 __meta（大小 / 修改时间 / 类型），读目录树时不必再逐个 getFile()。
 */
import { Folio, joinPath, normalizePath } from './core.js';

function toMs(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (!value) return 0;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : 0;
}

/* provider 的条目 / stat 结果 → 句柄上的 __meta */
function statMeta(src) {
  const it = src || {};
  const raw = it.mtime != null ? it.mtime : it.lastModified;
  return {
    size: Number(it.size) || 0,
    lastModified: toMs(raw),
    type: it.type || '',
    token: it.token != null ? String(it.token) : (typeof raw === 'string' ? raw : '')
  };
}

/* ------------------------------------------------------------ 非原生 provider 的句柄外观 */

class ProviderFileHandle {
  constructor(provider, root, path, name, meta) {
    this.kind = 'file';
    this.name = name || '';
    this.__fsProvider = provider;
    this.__fsRoot = root;
    this.__fsPath = path;
    this.__meta = meta ? Object.assign({}, meta) : null;
  }

  _meta() {
    if (!this.__meta) this.__meta = { size: 0, lastModified: 0, type: '', token: '' };
    return this.__meta;
  }

  async getFile() {
    const meta = this._meta();
    const out = await this.__fsProvider.read(this.__fsRoot, this.__fsPath);
    /* 新造的 File 带上 meta 里的修改时间，否则 lastModified 会变成「现在」，
       打开文件后条目上的修改时间跟着跳。 */
    const opts = (type) => {
      const o = { type: type || meta.type || '' };
      if (meta.lastModified) o.lastModified = meta.lastModified;
      return o;
    };
    let file;
    if (typeof out === 'string') file = new File([out], this.name, opts(''));
    else if (out instanceof Blob) {
      file = (out instanceof File && out.name === this.name) ? out : new File([out], this.name, opts(out.type));
    } else file = new File([out == null ? '' : out], this.name, opts(''));
    if (!meta.lastModified && file.lastModified) meta.lastModified = file.lastModified;
    if (!meta.size && file.size) meta.size = file.size;
    if (!meta.type && file.type) meta.type = file.type;
    return file;
  }

  async createWritable() {
    const handle = this;
    let parts = [];
    let isText = true;
    return {
      async write(chunk) {
        if (chunk instanceof Blob) { parts.push(chunk); isText = false; }
        else if (chunk != null) parts.push(typeof chunk === 'string' ? chunk : String(chunk));
      },
      async truncate(size) {
        const limit = Math.max(0, Number(size) || 0);
        if (isText) parts = [parts.join('').slice(0, limit)];
      },
      async seek() { /* 顺序写，不需要定位 */ },
      async close() {
        let data;
        if (isText) data = parts.join('');
        else data = new Blob(parts.map((part) => (typeof part === 'string' ? new Blob([part]) : part)));
        const meta = handle._meta();
        const res = await handle.__fsProvider.write(handle.__fsRoot, handle.__fsPath, data, { mtime: meta.token || '' });
        const next = statMeta(res || {});
        handle.__meta = {
          size: res && res.size != null ? res.size : (typeof data === 'string' ? data.length : data.size),
          lastModified: next.lastModified || meta.lastModified || Date.now(),
          type: meta.type || '',
          token: next.token
        };
        parts = [];
      },
      async abort() { parts = []; }
    };
  }

  async move(destDir, newName) {
    const provider = this.__fsProvider;
    const root = this.__fsRoot;
    const parent = this.__fsPath.includes('/') ? this.__fsPath.slice(0, this.__fsPath.lastIndexOf('/')) : '';
    const target = destDir && destDir.__fsPath != null ? destDir.__fsPath : parent;
    const name = newName || this.name;
    if (target === parent && name === this.name) return;
    let src = this.__fsPath;
    if (name !== this.name) {
      await provider.rename(root, src, name);
      src = joinPath(parent, name);
    }
    if (target !== parent) await provider.move(root, src, target);
    this.__fsPath = joinPath(target, name);
    this.name = name;
  }

  async queryPermission() { return 'granted'; }
  async requestPermission() { return 'granted'; }
  async isSameEntry(other) {
    return !!other && other.__fsProvider === this.__fsProvider && other.__fsRoot === this.__fsRoot && other.__fsPath === this.__fsPath;
  }
}

class ProviderDirHandle {
  constructor(provider, root, path, name, meta) {
    this.kind = 'directory';
    this.name = name || '';
    this.__fsProvider = provider;
    this.__fsRoot = root;
    this.__fsPath = path || '';
    this.__meta = meta || null;
  }

  async *values() {
    const res = await this.__fsProvider.list(this.__fsRoot, this.__fsPath);
    const items = Array.isArray(res) ? res : ((res && res.items) || []);
    for (const it of items) {
      if (!it || !it.name) continue;
      const path = it.path ? normalizePath(it.path) : joinPath(this.__fsPath, it.name);
      if (it.kind === 'directory') yield new ProviderDirHandle(this.__fsProvider, this.__fsRoot, path, it.name, null);
      else yield new ProviderFileHandle(this.__fsProvider, this.__fsRoot, path, it.name, statMeta(it));
    }
  }

  async getDirectoryHandle(name, options) {
    const child = joinPath(this.__fsPath, name);
    const st = await this.__fsProvider.stat(this.__fsRoot, child);
    if (st && st.exists) {
      if (st.kind !== 'directory') throw new Error('不是文件夹：' + child);
      return new ProviderDirHandle(this.__fsProvider, this.__fsRoot, child, name, null);
    }
    if (options && options.create) {
      await this.__fsProvider.mkdir(this.__fsRoot, child);
      return new ProviderDirHandle(this.__fsProvider, this.__fsRoot, child, name, null);
    }
    throw new Error('找不到文件夹：' + child);
  }

  async getFileHandle(name, options) {
    const child = joinPath(this.__fsPath, name);
    const st = await this.__fsProvider.stat(this.__fsRoot, child);
    if (st && st.exists) {
      if (st.kind !== 'file') throw new Error('不是文件：' + child);
      return new ProviderFileHandle(this.__fsProvider, this.__fsRoot, child, name, statMeta(st));
    }
    if (options && options.create) {
      /* 新建空文件：provider 的 create 语义是不覆盖已有内容 */
      const res = await this.__fsProvider.write(this.__fsRoot, child, '', { create: true });
      return new ProviderFileHandle(this.__fsProvider, this.__fsRoot, child, name, statMeta(res || {}));
    }
    throw new Error('找不到文件：' + child);
  }

  async removeEntry(name, options) {
    await this.__fsProvider.remove(this.__fsRoot, joinPath(this.__fsPath, name), options || {});
  }

  async queryPermission() { return 'granted'; }
  async requestPermission() { return 'granted'; }
  async isSameEntry(other) {
    return !!other && other.__fsProvider === this.__fsProvider && other.__fsRoot === this.__fsRoot && other.__fsPath === this.__fsPath;
  }
  async resolve(child) {
    if (!child || child.__fsProvider !== this.__fsProvider || child.__fsRoot !== this.__fsRoot) return null;
    const from = this.__fsPath ? this.__fsPath + '/' : '';
    if (child.__fsPath === this.__fsPath) return [];
    if (child.__fsPath.indexOf(from) === 0) return child.__fsPath.slice(from.length).split('/');
    return null;
  }
}

/* ------------------------------------------------------------ provider 注册表 */

const providers = new Map();
const listeners = new Set();
let activeId = '';

function notify() {
  listeners.forEach((fn) => { try { fn(); } catch (err) { console.warn(err); } });
}

const fs = {
  /** 注册（或替换同 id 的）provider；options.default / provider.default 让它成为当前。 */
  register(provider, options) {
    if (!provider || !provider.id) throw new Error('provider.id is required');
    const p = provider;
    p.id = String(p.id);
    if (!p.pollMs) p.pollMs = 1500;
    providers.set(p.id, p);
    if ((options && options.default) || p.default || !activeId) activeId = p.id;
    notify();
    return p;
  },
  unregister(id) {
    const key = String(id);
    if (!providers.has(key)) return false;
    providers.delete(key);
    if (activeId === key) activeId = providers.size ? providers.keys().next().value : '';
    notify();
    return true;
  },
  /** 切换当前 provider（没有注册就抛错）。 */
  use(id) {
    const key = String(id);
    if (!providers.has(key)) throw new Error('未注册的 provider：' + key);
    if (activeId !== key) { activeId = key; notify(); }
    return providers.get(key);
  },
  get(id) { return providers.get(String(id)) || null; },
  active() { return providers.get(activeId) || null; },
  list() { return Array.from(providers.values()); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  /** 浏览器原生句柄（不经过 provider 包装）直接放行。 */
  isNativeHandle(handle) { return !!handle && !handle.__fsProvider && typeof handle.values === 'function'; },
  /** 把 provider 的根引用包成根目录句柄；原生句柄原样返回。 */
  rootHandle(provider, ref) {
    const p = typeof provider === 'string' ? providers.get(provider) : (provider && provider.id ? (providers.get(provider.id) || provider) : null);
    if (!p) return null;
    if (ref && typeof ref.values === 'function' && !ref.__fsProvider) return ref;
    const root = ref || { name: p.name || 'root' };
    return new ProviderDirHandle(p, root, '', root.name || p.name || 'root', null);
  },
  /** 由根句柄 + 相对路径直接造一个子句柄（只在 provider 句柄上可用；原生句柄返回 null）。 */
  handleAt(rootHandle, path, meta, kind) {
    if (!rootHandle || !rootHandle.__fsProvider) return null;
    const clean = normalizePath(path);
    const name = clean.split('/').pop() || rootHandle.name;
    if (kind === 'directory' || (meta && meta.kind === 'directory')) {
      return new ProviderDirHandle(rootHandle.__fsProvider, rootHandle.__fsRoot, clean, name, null);
    }
    return new ProviderFileHandle(rootHandle.__fsProvider, rootHandle.__fsRoot, clean, name, meta ? statMeta(meta) : null);
  },
  /** 让当前 provider 选一个根（没有 provider 时返回 null，调用方走浏览器 showDirectoryPicker）。 */
  async pick() {
    const p = fs.active();
    if (!p) return null;
    if (typeof p.pick === 'function') {
      const ref = await p.pick();
      return ref ? fs.rootHandle(p, ref) : null;
    }
    if (typeof p.roots === 'function') {
      const roots = await p.roots();
      return roots && roots.length ? fs.rootHandle(p, roots[0]) : null;
    }
    return null;
  }
};

/* 页面加载前（经典脚本）排队的 provider：启动时自动注册。 */
const queued = Array.isArray(globalThis.FolioFsProviders) ? globalThis.FolioFsProviders.splice(0) : [];
queued.forEach((item) => {
  try { fs.register(item && item.provider ? item.provider : item, item && item.options); }
  catch (err) { console.warn('[folio] provider 注册失败', err); }
});

Folio.fs = fs;

export { fs };
