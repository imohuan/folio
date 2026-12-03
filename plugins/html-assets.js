/* Folio plugin helper — make a local HTML file previewable inside an iframe.

   A page loaded from disk refers to its files by relative path. Inside a
   preview iframe those paths would point at the Folio site instead of the
   user's folder, so every local reference is resolved through ctx.asset()
   and replaced with a blob: URL. Local stylesheets are inlined (a blob:
   stylesheet cannot resolve its own relative url()s). A small bridge handles
   references the page creates later, plus runtime fetch / XHR. */
(function () {
  'use strict';

  var CHANNEL = 'folio-html-preview';

  function isRelative(value) {
    var url = String(value == null ? '' : value).trim();
    if (!url) return false;
    if (/^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(url)) return false;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return false;
    return !/^\/\//.test(url);
  }

  function stripUrl(url) {
    return String(url || '').split('#')[0].split('?')[0];
  }

  function isRemote(url) {
    return /^https?:\/\//i.test(String(url || '').trim());
  }

  function cssUrlRefs(css) {
    var refs = [];
    var re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
    var m;
    while ((m = re.exec(String(css || '')))) {
      var ref = m[2].trim();
      if (isRelative(ref)) refs.push(ref);
    }
    return refs;
  }

  function csp(allowNetwork, allowScripts) {
    var net = allowNetwork ? ' https: http:' : '';
    var script = allowScripts ? "'unsafe-inline' 'unsafe-eval'" : '';
    return [
      "default-src 'self' blob: data:" + net,
      "script-src 'self' blob: data: " + script + net,
      "style-src 'self' blob: 'unsafe-inline'" + net,
      "img-src 'self' blob: data:" + net,
      "font-src 'self' blob: data:" + net,
      "media-src 'self' blob: data:" + net,
      "connect-src 'self' blob: data:" + net,
      "frame-src 'self' blob: data:" + net
    ].join('; ');
  }

  /* Runs inside the iframe before the page's own scripts. */
  function bridgeScript(channel) {
    return '(' + function (CH) {
      if (window.__folioBridge) return;
      window.__folioBridge = true;
      var seq = 0;
      var waits = Object.create(null);

      function ask(path) {
        return new Promise(function (resolve) {
          var id = ++seq;
          waits[id] = resolve;
          try { parent.postMessage({ channel: CH, type: 'asset-request', id: id, path: path }, '*'); }
          catch (err) { delete waits[id]; resolve(null); return; }
          setTimeout(function () { if (waits[id]) { delete waits[id]; resolve(null); } }, 15000);
        });
      }

      function isLocal(value) {
        var url = String(value == null ? '' : value).trim();
        if (!url) return false;
        if (/^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(url)) return false;
        if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return false;
        return !/^\/\//.test(url);
      }
      function strip(url) { return String(url).split('#')[0].split('?')[0]; }
      function post(payload) {
        try { parent.postMessage(Object.assign({ channel: CH }, payload), '*'); }
        catch (err) { /* parent gone */ }
      }

      /* ---- console mirror ----
         The page's own DevTools are inside the frame; forward each line so the
         Folio console drawer can show logs and errors next to the preview. */
      function describe(value, depth) {
        var level = depth || 0;
        if (value === null) return 'null';
        if (value === undefined) return 'undefined';
        var type = typeof value;
        if (type === 'string') return value;
        if (type === 'number' || type === 'boolean') return String(value);
        if (type === 'function') return 'ƒ ' + (value.name || 'anonymous') + '()';
        if (type === 'symbol') return String(value);
        if (value instanceof Error) return value.name + ': ' + value.message;
        if (value instanceof Element) return '<' + value.tagName.toLowerCase() + (value.id ? '#' + value.id : '') + '>';
        if (level > 2) return Array.isArray(value) ? '[…]' : '{…}';
        try {
          if (Array.isArray(value)) {
            return '[' + value.slice(0, 20).map(function (item) { return describe(item, level + 1); }).join(', ') + ']';
          }
          var keys = Object.keys(value).slice(0, 20);
          return '{' + keys.map(function (key) {
            return key + ': ' + describe(value[key], level + 1);
          }).join(', ') + '}';
        } catch (err) { return String(value); }
      }

      function formatArgs(args) {
        var list = Array.prototype.slice.call(args || []);
        if (!list.length) return '';
        return list.map(function (value) { return describe(value, 0); }).join(' ');
      }

      ['log', 'info', 'warn', 'error', 'debug'].forEach(function (level) {
        var native = console[level];
        console[level] = function () {
          try { post({ type: 'console', level: level, message: formatArgs(arguments) }); }
          catch (err) { /* never let logging break the page */ }
          return native.apply(console, arguments);
        };
      });

      window.addEventListener('error', function (event) {
        var target = event.target;
        /* Resource failures (img/script) surface as error events on the node. */
        if (target && target !== window && target.tagName) {
          var url = target.getAttribute('src') || target.getAttribute('href') || '';
          post({
            type: 'console', level: 'error',
            message: '资源加载失败：<' + target.tagName.toLowerCase() + '> ' + (url || '(空地址)')
          });
          return;
        }
        var message = event.message || '脚本出错';
        var where = event.filename ? ' (' + event.filename + ':' + event.lineno + ':' + event.colno + ')' : '';
        post({ type: 'console', level: 'error', message: message + where });
      }, true);

      window.addEventListener('unhandledrejection', function (event) {
        var reason = event.reason;
        post({
          type: 'console', level: 'error',
          message: '未处理的 Promise 拒绝：' + describe(reason, 0)
        });
      });

      post({ type: 'ready', title: document.title || '' });

      window.addEventListener('message', function (event) {
        var data = event.data;
        if (!data || data.channel !== CH || data.type !== 'asset-reply') return;
        var done = waits[data.id];
        if (!done) return;
        delete waits[data.id];
        done(data.url || null);
      });

      var nativeFetch = window.fetch;
      if (nativeFetch) {
        window.fetch = function (input, init) {
          if (typeof input === 'string' && isLocal(input)) {
            var target = strip(input);
            return ask(target).then(function (url) {
              if (!url) {
                post({ type: 'console', level: 'error', message: 'fetch 失败：找不到 ' + target });
                throw new TypeError('Folio: 找不到文件 ' + target);
              }
              post({ type: 'console', level: 'debug', message: 'fetch ' + target });
              return nativeFetch.call(window, url, init);
            });
          }
          return nativeFetch.apply(window, arguments);
        };
      }

      var nativeOpen = XMLHttpRequest.prototype.open;
      var nativeSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url) {
        this.__folioMethod = method;
        this.__folioUrl = url;
        return nativeOpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function (body) {
        var xhr = this;
        var url = this.__folioUrl;
        if (typeof url === 'string' && isLocal(url)) {
          ask(strip(url)).then(function (resolved) {
            try {
              nativeOpen.call(xhr, xhr.__folioMethod || 'GET', resolved || url);
              nativeSend.call(xhr, body);
            } catch (err) { /* keep the failure visible to the page */ }
          });
          return;
        }
        return nativeSend.apply(this, arguments);
      };

      /* Links to sibling files open in Folio instead of navigating away. */
      document.addEventListener('click', function (event) {
        var node = event.target;
        while (node && node.nodeType === 1 && node.tagName !== 'A') node = node.parentNode;
        if (!node || node.nodeType !== 1 || !node.getAttribute) return;
        var href = node.getAttribute('href');
        if (!href || !isLocal(href) || /^\s*#/.test(href)) return;
        event.preventDefault();
        parent.postMessage({ channel: CH, type: 'open', path: strip(href) }, '*');
      }, true);

      /* Nodes added after load (img.src = 'x.png') get mapped too. */
      var ATTR = { IMG: 'src', VIDEO: 'src', AUDIO: 'src', SOURCE: 'src', IFRAME: 'src', SCRIPT: 'src', LINK: 'href' };
      function rewrite(node) {
        if (!node || node.nodeType !== 1) return;
        var attr = ATTR[node.tagName];
        if (!attr || node.__folioMapped) return;
        var value = node.getAttribute(attr);
        if (!value || !isLocal(value)) return;
        node.__folioMapped = true;
        ask(strip(value)).then(function (url) {
          if (!url || !node.isConnected) return;
          node.setAttribute(attr, url);
        });
      }
      if (window.MutationObserver) {
        var observer = new MutationObserver(function (records) {
          records.forEach(function (record) {
            if (record.type === 'attributes') rewrite(record.target);
            else Array.prototype.forEach.call(record.addedNodes || [], rewrite);
          });
        });
        document.addEventListener('DOMContentLoaded', function () {
          observer.observe(document.documentElement, {
            childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href']
          });
        });
      }
    } + ')(' + JSON.stringify(channel) + ');';
  }

  function replaceUrls(css, map) {
    return String(css || '').replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, function (match, quote, ref) {
      var hit = map.get(ref.trim());
      return hit ? 'url("' + hit + '")' : match;
    });
  }

  async function build(source, ctx, options) {
    var opts = Object.assign({ allowScripts: true, allowNetwork: true, maxAssets: 200, maxCssDepth: 2 }, options || {});
    var doc = new DOMParser().parseFromString(String(source || ''), 'text/html');
    var cache = new Map();
    var budget = opts.maxAssets;

    async function resolve(ref) {
      var clean = stripUrl(ref);
      if (!clean || !isRelative(clean)) return null;
      if (cache.has(clean)) return cache.get(clean);
      if (budget <= 0) return null;
      budget--;
      var url = null;
      try { url = await ctx.asset(clean); } catch (err) { url = null; }
      cache.set(clean, url);
      return url;
    }

    async function swapAttr(node, attr) {
      var value = node.getAttribute(attr);
      if (!value || !isRelative(value)) return;
      var url = await resolve(value);
      if (url) node.setAttribute(attr, url);
    }

    async function swapSrcset(node) {
      var parts = (node.getAttribute('srcset') || '').split(',').map(function (p) { return p.trim(); }).filter(Boolean);
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        var bits = parts[i].split(/\s+/);
        var url = await resolve(bits[0]);
        out.push((url || bits[0]) + (bits[1] ? ' ' + bits[1] : ''));
      }
      node.setAttribute('srcset', out.join(', '));
    }

    async function inlineSheet(link, depth) {
      var href = link.getAttribute('href') || '';
      if (!isRelative(href) || depth > opts.maxCssDepth) return;
      var url = await resolve(href);
      if (!url) return;
      try {
        var text = await (await fetch(url)).text();
        var imports = [];
        text = text.replace(/@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1\s*\)?\s*;?/gi, function (match, quote, ref) {
          if (isRelative(ref.trim())) imports.push({ ref: ref.trim(), match: match });
          return match;
        });
        var map = new Map();
        var refs = cssUrlRefs(text);
        for (var i = 0; i < refs.length; i++) {
          var resolved = await resolve(refs[i]);
          if (resolved) map.set(refs[i], resolved);
        }
        text = replaceUrls(text, map);
        for (var j = 0; j < imports.length; j++) {
          var nested = await resolve(imports[j].ref);
          if (!nested) continue;
          var nestedText = await (await fetch(nested)).text();
          var nestedMap = new Map();
          var nestedRefs = cssUrlRefs(nestedText);
          for (var k = 0; k < nestedRefs.length; k++) {
            var nestedUrl = await resolve(nestedRefs[k]);
            if (nestedUrl) nestedMap.set(nestedRefs[k], nestedUrl);
          }
          text = text.split(imports[j].match).join(replaceUrls(nestedText, nestedMap));
        }
        var style = doc.createElement('style');
        style.setAttribute('data-folio-css', href);
        style.textContent = text;
        if (link.parentNode) link.parentNode.replaceChild(style, link);
      } catch (err) {
        /* A missing stylesheet must not break the whole preview. */
      }
    }

    var base = doc.querySelector('base');
    if (base) base.remove();

    var nodes = Array.from(doc.querySelectorAll('link[href], script[src], img[src], video[src], audio[src], source[src], iframe[src], embed[src], input[src], object[data], video[poster], img[srcset]'));
    for (var n = 0; n < nodes.length; n++) {
      var node = nodes[n];
      if (node.tagName === 'LINK') {
        if (/\bstylesheet\b/i.test(node.getAttribute('rel') || '')) { await inlineSheet(node, 0); continue; }
        await swapAttr(node, 'href');
        continue;
      }
      if (node.tagName === 'OBJECT') { await swapAttr(node, 'data'); continue; }
      if (node.hasAttribute('poster')) await swapAttr(node, 'poster');
      if (node.hasAttribute('srcset')) await swapSrcset(node);
      if (node.hasAttribute('src')) await swapAttr(node, 'src');
    }

    /* Inline <style> blocks and style="" backgrounds. */
    var styleNodes = Array.from(doc.querySelectorAll('style'));
    for (var s = 0; s < styleNodes.length; s++) {
      var css = styleNodes[s].textContent || '';
      var refs2 = cssUrlRefs(css);
      if (!refs2.length) continue;
      var styleMap = new Map();
      for (var t = 0; t < refs2.length; t++) {
        var hit = await resolve(refs2[t]);
        if (hit) styleMap.set(refs2[t], hit);
      }
      styleNodes[s].textContent = replaceUrls(css, styleMap);
    }

    var styled = Array.from(doc.querySelectorAll('[style*="url("]'));
    for (var a = 0; a < styled.length; a++) {
      var attr = styled[a].getAttribute('style') || '';
      var made = new Map();
      var list = cssUrlRefs(attr);
      for (var b = 0; b < list.length; b++) {
        var got = await resolve(list[b]);
        if (got) made.set(list[b], got);
      }
      styled[a].setAttribute('style', replaceUrls(attr, made));
    }

    var head = doc.head || doc.documentElement.insertBefore(doc.createElement('head'), doc.documentElement.firstChild);
    if (!opts.allowScripts) Array.from(doc.querySelectorAll('script')).forEach(function (script) { script.remove(); });

    var cspMeta = doc.createElement('meta');
    cspMeta.setAttribute('http-equiv', 'Content-Security-Policy');
    cspMeta.setAttribute('content', csp(opts.allowNetwork, opts.allowScripts));
    head.insertBefore(cspMeta, head.firstChild);

    if (opts.allowScripts) {
      var bridge = doc.createElement('script');
      bridge.setAttribute('data-folio-bridge', '');
      bridge.textContent = bridgeScript(CHANNEL);
      head.insertBefore(bridge, cspMeta.nextSibling);
    }

    return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
  }

  /* Remote scripts/styles the page needs; the app pre-fetches them so the
     service worker keeps a copy and the preview still works offline. */
  function remoteAssets(source, limit) {
    var doc = new DOMParser().parseFromString(String(source || ''), 'text/html');
    var seen = new Set();
    var out = [];
    Array.from(doc.querySelectorAll('script[src], link[href]')).forEach(function (node) {
      var url = node.getAttribute('src') || node.getAttribute('href') || '';
      if (!isRemote(url) || seen.has(url)) return;
      seen.add(url);
      out.push(url);
    });
    return out.slice(0, limit || 10);
  }

  window.FolioHtmlAssets = { build: build, remoteAssets: remoteAssets, isRelative: isRelative, CHANNEL: CHANNEL };
})();
