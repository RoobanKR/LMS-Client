// The code that runs inside the preview's iframe, before the student's own. It
// is kept as text because it is written into the page (it must not be changed
// by the website's build). The iframe has no access to the LMS: it is a
// separate, closed page that only sends messages out.

export const runtimeSource = String.raw`function (data) {
  var packages = window.__lmsPackages;
  delete window.__lmsPackages;
  var send = function (type, more) {
    var m = { source: 'lms-react', run: data.run, type: type };
    for (var k in more) m[k] = more[k];
    try { parent.postMessage(m, '*'); } catch (e) {}
  };

  // ── Console ─────────────────────────────────────────────────────────────
  var show = function (v, depth, seen) {
    if (typeof v === 'string') return depth ? JSON.stringify(v) : v;
    if (typeof v === 'function') return 'ƒ ' + (v.name || 'function') + '()';
    if (typeof v === 'bigint') return v + 'n';
    if (v === null || typeof v !== 'object') return String(v);
    if (v instanceof Error) return v.name + ': ' + v.message;
    if (window.Node && v instanceof Node) return v.outerHTML ? v.outerHTML.slice(0, 300) : v.nodeName;
    if (v instanceof Date) return isNaN(v) ? 'Invalid Date' : v.toISOString();
    if (v instanceof RegExp || v instanceof Promise) return Object.prototype.toString.call(v).slice(8, -1) + (v instanceof RegExp ? ' ' + v : '');
    if (v.$$typeof) { var t = v.type; return '<' + (typeof t === 'string' ? t : (t && (t.displayName || t.name)) || 'Fragment') + ' />'; }
    if (seen.indexOf(v) >= 0) return '[same object]';
    if (depth > 3) return Array.isArray(v) ? '[…]' : '{…}';
    seen = seen.concat([v]);
    if (v instanceof Map) return 'Map ' + show(Object.fromEntries(Array.from(v).slice(0, 50)), depth + 1, seen);
    if (v instanceof Set) return 'Set ' + show(Array.from(v).slice(0, 50), depth + 1, seen);
    if (Array.isArray(v)) return '[' + v.slice(0, 100).map(function (x) { return show(x, depth + 1, seen); }).join(', ') + (v.length > 100 ? ', …' : '') + ']';
    var keys = Object.keys(v), name = v.constructor && v.constructor !== Object ? v.constructor.name + ' ' : '';
    return name + '{' + keys.slice(0, 50).map(function (k) {
      var x; try { x = v[k]; } catch (e) { x = '?'; }
      return k + ': ' + show(x, depth + 1, seen);
    }).join(', ') + (keys.length > 50 ? ', …' : '') + '}';
  };
  var words = function (args) {
    args = Array.prototype.slice.call(args);
    var out = '';
    if (typeof args[0] === 'string' && /%[sdifoOc]/.test(args[0])) {
      out = args.shift().replace(/%([sdifoOc%])/g, function (all, k) {
        if (k === '%') return '%';
        if (!args.length) return all;
        var a = args.shift();
        return k === 'c' ? '' : k === 'd' || k === 'i' ? parseInt(a, 10) : k === 'f' ? parseFloat(a) : show(a, k === 's' ? 0 : 1, []);
      });
    }
    return (out ? [out] : []).concat(args.map(function (a) { return show(a, 0, []); })).join(' ').slice(0, 4000);
  };
  var sent = 0;
  var say = function (level, text) {
    // A log in an endless re-draw must not flood the page.
    if (++sent === 501) text = 'Too many messages. The rest are not shown.', level = 'warn';
    if (sent > 501) return;
    send('console', { level: level, text: text });
  };
  ['log', 'info', 'debug', 'warn', 'error'].forEach(function (level) {
    var real = console[level];
    console[level] = function () {
      try { real.apply(console, arguments); } catch (e) {}
      var text; try { text = words(arguments); } catch (e) { text = '(could not be shown)'; }
      // React adds this line to an error that is already shown.
      if (/An error occurred in the <|Consider adding an error boundary/.test(text)) return;
      say(level === 'debug' ? 'log' : level, text.trim());
    };
  });
  console.clear = function () { sent = 0; send('clear'); };
  console.table = function (v) { console.log(v); };

  // ── Errors ──────────────────────────────────────────────────────────────
  var failed = function (err, fallback) {
    var stack = String((err && err.stack) || ''), at = /lms-react:\/\/(\/[^\s:)]+):(\d+)(?::(\d+))?/.exec(stack);
    var line = /LMS_LOOP:(\d+)/.exec(String(err && err.message));
    send('error', {
      name: (err && err.name) || 'Error',
      message: err && err.message !== undefined ? String(err.message) : err === undefined || err === null ? fallback || 'Unknown error' : show(err, 0, []),
      file: at ? at[1] : undefined, line: line ? +line[1] : at ? +at[2] : undefined, column: line ? undefined : at && at[3] ? +at[3] : undefined
    });
  };
  window.addEventListener('error', function (e) { if (e.error || e.message) failed(e.error, e.message); });
  window.addEventListener('unhandledrejection', function (e) { failed(e.reason, 'A promise failed'); });

  var stopped = null;
  var stop = function (text) { stopped = stopped || new Error(text); throw stopped; };
  window.__loopStop = function (line) { throw new Error('LMS_LOOP:' + line); };

  // A component that draws itself inside itself never comes back to the page.
  var began = 0, open = false, count = 0;
  var guard = function (make) {
    return function () {
      if (stopped) throw stopped;
      if (!open) { open = true; began = Date.now(); setTimeout(function () { open = false; }, 0); }
      if ((++count & 1023) === 0 && Date.now() - began > 4000) stop('LMS_RENDER');
      return make.apply(this, arguments);
    };
  };
  var dev = packages['react/jsx-dev-runtime'], jsx = packages['react/jsx-runtime'];
  packages['react/jsx-dev-runtime'] = { Fragment: dev.Fragment, jsxDEV: guard(dev.jsxDEV) };
  packages['react/jsx-runtime'] = { Fragment: jsx.Fragment, jsx: guard(jsx.jsx), jsxs: guard(jsx.jsxs) };

  // ── Browser features a closed page does not have ────────────────────────
  var store = function (name) {
    var values = Object.assign(Object.create(null), data.storage[name] || {}), timer = 0;
    var changed = function () { clearTimeout(timer); timer = setTimeout(function () { send('storage', { name: name, values: Object.assign({}, values) }); }, 50); };
    var api = {
      getItem: function (k) { k = String(k); return k in values ? values[k] : null; },
      setItem: function (k, v) { values[String(k)] = String(v); changed(); },
      removeItem: function (k) { delete values[String(k)]; changed(); },
      clear: function () { values = Object.create(null); changed(); },
      key: function (i) { return Object.keys(values)[i] || null; }
    };
    var proxy = new Proxy(api, {
      get: function (o, k) { return k === 'length' ? Object.keys(values).length : k in o ? o[k] : typeof k === 'string' ? values[k] : undefined; },
      set: function (o, k, v) { api.setItem(k, v); return true; },
      deleteProperty: function (o, k) { api.removeItem(k); return true; },
      has: function (o, k) { return k in o || k in values; },
      ownKeys: function () { return Object.keys(values); },
      getOwnPropertyDescriptor: function (o, k) { return k in values ? { value: values[k], enumerable: true, configurable: true, writable: true } : undefined; }
    });
    try { Object.defineProperty(window, name, { configurable: true, value: proxy }); } catch (e) {}
  };
  store('localStorage');
  store('sessionStorage');
  var cookies = {};
  try {
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: function () { return Object.keys(cookies).map(function (k) { return k + '=' + cookies[k]; }).join('; '); },
      set: function (v) { var p = String(v).split(';')[0], i = p.indexOf('='); if (i > 0) cookies[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }
    });
  } catch (e) {}
  // In a test, a browser alert would close the full screen, so it is shown in the page.
  if (data.pageDialogs) {
    window.alert = function (text) {
      var box = document.createElement('div');
      box.setAttribute('style', 'position:fixed;inset:0;z-index:2147483647;background:rgba(16,27,59,.35);display:flex;align-items:flex-start;justify-content:center;padding:32px 16px;font:14px/1.5 system-ui,sans-serif');
      var card = box.appendChild(document.createElement('div'));
      card.setAttribute('style', 'background:#fff;color:#101B3B;border-radius:8px;padding:16px 18px;min-width:220px;max-width:420px;box-shadow:0 12px 32px rgba(16,27,59,.25);text-align:left');
      card.appendChild(document.createElement('div')).textContent = text === undefined ? '' : String(text);
      var ok = card.appendChild(document.createElement('button'));
      ok.textContent = 'OK';
      ok.setAttribute('style', 'display:block;margin:14px 0 0 auto;padding:6px 18px;border:0;border-radius:6px;background:#101B3B;color:#fff;font:inherit;cursor:pointer');
      ok.onclick = function () { box.remove(); };
      document.body.appendChild(box);
      ok.focus();
    };
    window.confirm = function (text) { say('info', 'confirm("' + text + '") was answered with OK (questions are not shown in a test).'); return true; };
    window.prompt = function (text, value) { say('info', 'prompt("' + text + '") was answered with its first value (questions are not shown in a test).'); return value === undefined ? '' : String(value); };
  }

  // Links and forms would leave the preview; React's own handlers run first.
  window.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented) return;
    var href = a.getAttribute('href');
    e.preventDefault();
    if (href.charAt(0) === '#') {
      var to = href.length > 1 && document.getElementById(decodeURIComponent(href.slice(1)));
      if (to) to.scrollIntoView(); else if (href === '#' || href === '#top') window.scrollTo(0, 0);
    } else if (!/^(javascript|mailto|tel):/i.test(href)) say('info', 'The link "' + href + '" is not opened in the preview.');
  });
  window.addEventListener('submit', function (e) {
    if (e.defaultPrevented) return;
    e.preventDefault();
    say('warn', 'The form was sent, and a real page would reload here. Write event.preventDefault() at the start of your submit function.');
  });

  // ── The student's files ─────────────────────────────────────────────────
  var done = {};
  var addCss = function (path, css) {
    var s = document.createElement('style');
    s.setAttribute('data-file', path);
    s.textContent = css;
    document.head.appendChild(s);
  };
  var load = function (path) {
    if (packages[path]) return packages[path];
    if (done[path]) return done[path].exports;
    var m = data.modules[path], module = done[path] = { exports: {} };
    if (m.type === 'css') {
      addCss(path, m.css);
      module.exports = Object.assign({}, m.names || {});
      module.exports.default = m.names || m.css;
      Object.defineProperty(module.exports, '__esModule', { value: true });
    } else if (m.type === 'json') module.exports = JSON.parse(m.value);
    else if (m.type === 'text') module.exports = { __esModule: true, default: m.value };
    else {
      // One line before the code, so line numbers stay the student's own.
      var run = (0, eval)('(function (require, module, exports, __importMeta) {' + m.code + '\n})\n//# sourceURL=lms-react://' + path);
      run.call(undefined, function (name) { return load(m.deps[name] || name); }, module, module.exports,
        { url: path, env: { MODE: 'development', DEV: true, PROD: false, SSR: false, BASE_URL: '/' } });
    }
    return module.exports;
  };
  send('start');
  window.__lmsStart = function () {
    delete window.__lmsStart;
    try { data.entries.forEach(load); } catch (e) { failed(e); }
    // After React's first drawing.
    setTimeout(function () { send('ready'); }, 0);
  };
}`;
