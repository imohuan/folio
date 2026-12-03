/* Folio plugin helper — save a page's CDN files into the folder.

   A preview can fetch its CDN libraries from the network, but a folder opened
   later offline has no such luck. This module downloads every remote script /
   stylesheet the page references, follows the relative dependencies inside
   them (CSS url() and @import, JS import specifiers), and writes the result to
   <page folder>/_folio_cache/. A manifest records what came from where, so the
   preview can serve the local copies and a second run can refresh them. */
(function () {
  'use strict';

  var CACHE_DIR = '_folio_cache';
  var MANIFEST = 'manifest.json';
  var MAX_FILES = 120;
  var MAX_DEPTH = 4;
  var MAX_BYTES = 12 * 1024 * 1024;

  function isRemote(url) {
    return /^https?:\/\//i.test(String(url || '').trim());
  }

  function hash(text) {
    var out = 5381;
    var value = String(text || '');
    for (var i = 0; i < value.length; i++) out = ((out << 5) + out + value.charCodeAt(i)) >>> 0;
    return out.toString(36).slice(0, 8);
  }

  /* Turn a CDN URL into a stable, readable path under the cache directory. */
  function pathFor(url) {
    var parsed;
    try { parsed = new URL(url); } catch (err) { return 'misc/' + hash(url); }
    var host = parsed.host.replace(/[^a-z0-9.-]/gi, '_');
    var parts = parsed.pathname.split('/').filter(Boolean).map(function (part) {
      return decodeURIComponent(part).replace(/[<>:"|?*\\]/g, '_');
    });
    if (parsed.search) {
      var last = parts.length ? parts.pop() : 'index';
      parts.push(last + '.' + hash(parsed.search));
    }
    if (!parts.length) parts.push('index');
    return [host].concat(parts).join('/');
  }

  function dirname(path) {
    var clean = String(path || '');
    var idx = clean.lastIndexOf('/');
    return idx < 0 ? '' : clean.slice(0, idx);
  }

  /* Resolve a relative reference against a directory path. */
  function join(base, ref) {
    var clean = String(ref || '').trim().replace(/\\/g, '/');
    if (!clean) return String(base || '');
    if (clean.charAt(0) === '/') return clean.replace(/^\/+/, '');
    var out = String(base || '').split('/').filter(Boolean);
    clean.split('/').forEach(function (part) {
      if (!part || part === '.') return;
      if (part === '..') out.pop();
      else out.push(part);
    });
    return out.join('/');
  }

  /* Express target relative to the given directory. */
  function relative(from, target) {
    var base = String(from || '').split('/').filter(Boolean);
    var dest = String(target || '').split('/').filter(Boolean);
    var i = 0;
    while (i < base.length && i < dest.length && base[i] === dest[i]) i++;
    var up = [];
    for (var j = i; j < base.length; j++) up.push('..');
    return up.concat(dest.slice(i)).join('/') || './';
  }

  function stripUrl(url) {
    var clean = String(url || '').trim();
    try {
      var parsed = new URL(clean);
      parsed.hash = '';
      return parsed.href;
    } catch (err) { return clean.split('#')[0]; }
  }

  function isDependency(ref) {
    var value = String(ref || '').trim();
    if (!value) return false;
    return !/^(#|data:|blob:|mailto:|tel:|about:|javascript:)/i.test(value);
  }

  function cssRefs(text) {
    var out = [];
    var re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
    var m;
    while ((m = re.exec(String(text || '')))) if (isDependency(m[2])) out.push(m[2].trim());
    return out;
  }

  function cssImports(text) {
    var out = [];
    var re = /@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1\s*\)?/gi;
    var m;
    while ((m = re.exec(String(text || '')))) if (isDependency(m[2])) out.push(m[2].trim());
    return out;
  }

  /* Static and dynamic import specifiers inside a JS module. */
  function jsRefs(text) {
    var out = [];
    var source = String(text || '');
    var patterns = [
      /(?:^|[^\w$.])import\s+(?:[^'"\n]*?\sfrom\s*)?['"]([^'"]+)['"]/g,
      /(?:^|[^\w$.])export\s+[^'"\n]*?\sfrom\s*['"]([^'"]+)['"]/g,
      /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
    ];
    patterns.forEach(function (re) {
      var m;
      while ((m = re.exec(source))) {
        var ref = m[1].trim();
        if (/^(data:|blob:|node:)/i.test(ref)) continue;
        if (/^[a-z][a-z0-9+.-]*:/i.test(ref) && !isRemote(ref)) continue;
        out.push(ref);
      }
    });
    return out;
  }

  function remoteRefs(html) {
    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    var seen = new Set();
    var out = [];
    function add(value) {
      var url = stripUrl(value);
      if (!isRemote(url) || seen.has(url)) return;
      seen.add(url);
      out.push(url);
    }
    Array.from(doc.querySelectorAll('script[src]')).forEach(function (node) { add(node.getAttribute('src')); });
    Array.from(doc.querySelectorAll('link[href]')).forEach(function (node) {
      if (/\bstylesheet\b|\bpreload\b|\bmodulepreload\b/i.test(node.getAttribute('rel') || '')) {
        add(node.getAttribute('href'));
      }
    });
    return out;
  }

  async function writeFile(dirHandle, path, blob) {
    var parts = String(path).split('/').filter(Boolean);
    var name = parts.pop();
    var dir = dirHandle;
    for (var i = 0; i < parts.length; i++) dir = await dir.getDirectoryHandle(parts[i], { create: true });
    var handle = await dir.getFileHandle(name, { create: true });
    var writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
  }

  async function readText(dirHandle, path) {
    try {
      var parts = String(path).split('/').filter(Boolean);
      var name = parts.pop();
      var dir = dirHandle;
      for (var i = 0; i < parts.length; i++) dir = await dir.getDirectoryHandle(parts[i]);
      var handle = await dir.getFileHandle(name);
      return await (await handle.getFile()).text();
    } catch (err) { return null; }
  }

  /* Resolve a reference written inside a file to its absolute CDN URL. */
  function absolute(ref, fileUrl) {
    var value = String(ref || '').trim();
    if (!value) return '';
    if (isRemote(value)) return stripUrl(value);
    try { return stripUrl(new URL(value, fileUrl).href); } catch (err) { return ''; }
  }

  /* CSS url() and @import are rewritten to the copy's location. */
  function rewriteCss(text, fileUrl, urlMap) {
    return String(text || '')
      .replace(/@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1\s*\)?/gi, function (match, quote, ref) {
        var target = urlMap.get(absolute(ref, fileUrl));
        if (!target) return match;
        return '@import url("' + CACHE_DIR + '/' + target + '")';
      })
      .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, function (match, quote, ref) {
        var target = urlMap.get(absolute(ref, fileUrl));
        if (!target) return match;
        return 'url("' + CACHE_DIR + '/' + target + '")';
      });
  }

  /* Absolute CDN imports are pointed at their local copy. */
  function rewriteJs(text, fileUrl, urlMap) {
    var out = String(text || '');
    urlMap.forEach(function (target, url) {
      if (!isRemote(url) || out.indexOf(url) === -1) return;
      out = out.split(url).join(CACHE_DIR + '/' + target);
    });
    return out;
  }

  function kindOf(url, contentType) {
    var path = String(url).split('?')[0].toLowerCase();
    if (path.endsWith('.css') || /text\/css/i.test(contentType || '')) return 'css';
    if (/\.m?js$/.test(path) || /javascript|ecmascript/i.test(contentType || '')) return 'js';
    return 'other';
  }

  async function run(html, dirHandle, options) {
    var opts = options || {};
    var report = {
      saved: 0, failed: [], skipped: [],
      manifest: { version: 1, at: Date.now(), files: {} }
    };
    var queue = remoteRefs(html).map(function (url) { return { url: url, depth: 0 }; });
    var seen = new Set();
    var bodies = new Map();
    var total = 0;
    var onProgress = opts.onProgress || function () {};

    while (queue.length) {
      var job = queue.shift();
      var url = stripUrl(job.url);
      if (!isRemote(url) || seen.has(url)) continue;
      if (seen.size >= MAX_FILES) { report.skipped.push(url); continue; }
      seen.add(url);
      onProgress({ step: 'fetch', url: url, done: seen.size });
      var path = pathFor(url);
      try {
        var response = await fetch(url, { mode: 'cors', cache: 'reload' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        var blob = await response.blob();
        total += blob.size;
        if (total > MAX_BYTES) throw new Error('超过体积上限');
        var type = response.headers.get('content-type') || blob.type || '';
        var kind = kindOf(url, type);
        bodies.set(url, { path: path, blob: blob, kind: kind });
        report.manifest.files[url] = { path: path, kind: kind, size: blob.size };
        if (job.depth < MAX_DEPTH && kind !== 'other') {
          var text = await blob.text();
          var refs = kind === 'css' ? cssRefs(text).concat(cssImports(text)) : jsRefs(text);
          refs.forEach(function (ref) {
            var next = '';
            try { next = isRemote(ref) ? stripUrl(ref) : new URL(ref, url).href; }
            catch (err) { next = ''; }
            if (next && isRemote(next)) queue.push({ url: next, depth: job.depth + 1 });
          });
        }
      } catch (err) {
        report.failed.push({ url: url, reason: err.message || String(err) });
      }
    }

    var urlMap = new Map();
    bodies.forEach(function (entry, key) { urlMap.set(key, entry.path); });

    var cacheRoot;
    try { cacheRoot = await dirHandle.getDirectoryHandle(CACHE_DIR, { create: true }); }
    catch (err) { throw new Error('无法创建 ' + CACHE_DIR + '：' + (err.message || err)); }

    var items = Array.from(bodies.entries());
    for (var k = 0; k < items.length; k++) {
      var key = items[k][0];
      var info = items[k][1];
      onProgress({ step: 'write', url: key, done: report.saved });
      try {
        var payload = info.blob;
        if (info.kind === 'css') {
          payload = new Blob([rewriteCss(await info.blob.text(), key, urlMap)], { type: 'text/css' });
        } else if (info.kind === 'js') {
          payload = new Blob([rewriteJs(await info.blob.text(), key, urlMap)], { type: 'text/javascript' });
        }
        await writeFile(cacheRoot, info.path, payload);
        report.saved++;
      } catch (err) {
        report.failed.push({ url: key, reason: err.message || String(err) });
      }
    }

    report.manifest.ok = report.saved;
    report.manifest.failed = report.failed.length;
    try {
      await writeFile(cacheRoot, MANIFEST, new Blob([JSON.stringify(report.manifest, null, 1)], { type: 'application/json' }));
    } catch (err) { report.failed.push({ url: MANIFEST, reason: err.message || String(err) }); }

    return report;
  }

  async function readManifest(dirHandle) {
    var text = await readText(dirHandle, CACHE_DIR + '/' + MANIFEST);
    if (!text) return null;
    try {
      var data = JSON.parse(text);
      return data && data.files ? data : null;
    } catch (err) { return null; }
  }

  /* remote URL -> path relative to the HTML file (resolve through ctx.asset). */
  function localMap(manifest) {
    var map = new Map();
    if (!manifest || !manifest.files) return map;
    Object.keys(manifest.files).forEach(function (url) {
      var entry = manifest.files[url];
      if (entry && entry.path) map.set(url, CACHE_DIR + '/' + entry.path);
    });
    return map;
  }

  /* Replace every remote reference with the blob of its cached copy.

     Cached CSS is inlined: a blob: stylesheet cannot resolve the relative
     "_folio_cache/..." paths it contains, so those are turned into blob URLs
     first and then the rules are injected as <style>. Everything else just
     swaps its src/href for the blob URL. */
  async function prepare(html, ctx, data) {
    var map = localMap(data);
    if (!map.size) return html;
    var blobByPath = new Map();
    var entries = Array.from(map.entries());
    for (var i = 0; i < entries.length; i++) {
      var url = entries[i][0];
      var path = entries[i][1];
      var blobUrl = null;
      try { blobUrl = await ctx.asset(path); } catch (err) { blobUrl = null; }
      if (blobUrl) blobByPath.set(path, blobUrl);
    }
    if (!blobByPath.size) return html;

    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    var styles = Array.from(doc.querySelectorAll('style'));

    async function inlineCachedCss(path, blobUrl) {
      var text = '';
      try { text = await (await fetch(blobUrl)).text(); } catch (err) { return false; }
      /* Cached CSS points at its neighbours inside _folio_cache. */
      blobByPath.forEach(function (target, key) {
        if (text.indexOf(key) === -1) return;
        text = text.split(key).join(target);
      });
      var style = doc.createElement('style');
      style.setAttribute('data-folio-cached', path);
      style.textContent = text;
      return style;
    }

    var links = Array.from(doc.querySelectorAll('link[href]'));
    for (var l = 0; l < links.length; l++) {
      var link = links[l];
      var href = stripUrl(link.getAttribute('href') || '');
      var cachedPath = map.get(href);
      if (!cachedPath) continue;
      var blobUrl2 = blobByPath.get(cachedPath);
      if (!blobUrl2) continue;
      if (!/stylesheet/i.test(link.getAttribute('rel') || '')) {
        link.setAttribute('href', blobUrl2);
        continue;
      }
      var styleNode = await inlineCachedCss(cachedPath, blobUrl2);
      if (styleNode && link.parentNode) link.parentNode.replaceChild(styleNode, link);
    }

    var scripts = Array.from(doc.querySelectorAll('script[src]'));
    for (var s = 0; s < scripts.length; s++) {
      var script = scripts[s];
      var src = stripUrl(script.getAttribute('src') || '');
      var hit = map.get(src);
      if (hit && blobByPath.get(hit)) script.setAttribute('src', blobByPath.get(hit));
    }

    /* Styles the page had inline may also point at cached files. */
    var inlineStyles = Array.from(doc.querySelectorAll('style'));
    for (var t = 0; t < inlineStyles.length; t++) {
      var css = inlineStyles[t].textContent || '';
      var next = css;
      blobByPath.forEach(function (target, key) {
        if (next.indexOf(key) === -1) return;
        next = next.split(key).join(target);
      });
      if (next !== css) inlineStyles[t].textContent = next;
    }
    void styles;

    return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
  }

  window.FolioHtmlCache = {
    CACHE_DIR: CACHE_DIR,
    run: run,
    readManifest: readManifest,
    localMap: localMap,
    prepare: prepare,
    remoteRefs: remoteRefs
  };
})();

