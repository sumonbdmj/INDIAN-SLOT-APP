/* Infinity Slot (Android) – chrome.* adapter. Runs in BOTH web views: SIDE 'site' (the website) and 'bg' (the hidden background page).
 * The extension's own files are not changed; this file only gives them the small part of the Chrome API they use. */
(function () {
  'use strict';
  if (window.__aspShim) return; window.__aspShim = 1;
  var SIDE = window.__ASP_SIDE || 'site', TOKEN = '__ASP_TOKEN__', EXT = 'https://asp-ext.invalid/';
  var N = window.AspNative, rid = 1, pend = {};
  function call(op, args) {
    return new Promise(function (res, rej) {
      var id = rid++; pend[id] = { res: res, rej: rej };
      try { N.call(TOKEN, id, op, JSON.stringify(args || {})); } catch (e) { delete pend[id]; rej(e); }
    });
  }
  window.__aspRes = function (id, ok, json) {
    var p = pend[id]; if (!p) return; delete pend[id];
    var v; try { v = (json == null || json === '') ? undefined : JSON.parse(json); } catch (e) { v = undefined; }
    if (ok) p.res(v); else p.rej(new Error(String(v && v.error || v || 'error')));
  };
  var chrome = window.chrome = window.chrome || {};
  var rt = chrome.runtime = { id: 'asp-android', lastError: undefined };
  function withErr(cb, msg, val) {
    if (typeof cb !== 'function') return;
    rt.lastError = msg ? { message: msg } : undefined;
    try { cb(val); } finally { rt.lastError = undefined; }
  }
  function cbOrPromise(p, cb) {
    if (typeof cb === 'function') { p.then(function (v) { withErr(cb, null, v); }, function (e) { withErr(cb, String(e && e.message || e), undefined); }); return undefined; }
    return p;
  }
  function ev() { var ls = []; return { addListener: function (f) { ls.push(f); }, removeListener: function (f) { ls = ls.filter(function (x) { return x !== f; }); }, hasListener: function (f) { return ls.indexOf(f) >= 0; }, _ls: function () { return ls.slice(); } }; }

  /* ---- manifest, URLs, assets ---- */
  var MAN = window.__ASP_MANIFEST || { version: '0', name: 'Infinity Slot' };
  rt.getManifest = function () { return MAN; };
  var IMG = /\.(png|jpe?g|webp|gif|svg)$/i, MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' }, urlCache = {};
  rt.getURL = function (p) {
    p = String(p || '').replace(/^\/+/, '');
    if (!IMG.test(p)) return EXT + p;
    if (urlCache[p]) return urlCache[p];
    var b = ''; try { b = N.assetB64(TOKEN, p) || ''; } catch (e) {}
    return (urlCache[p] = b ? 'data:' + MIME[p.split('.').pop().toLowerCase()] + ';base64,' + b : EXT + p);
  };
  var MOBILE_CSS = '\n/* phone */\n.win nav button span, .win nav button b, .win nav button i { font-size: 8.4px !important; letter-spacing: 0 !important; }\n.win nav button, .win[data-size] nav button { font-size: 9.2px !important; letter-spacing: 0 !important; padding-left: 0 !important; padding-right: 0 !important; }\n' +
    '.win[data-size] .hbox .ttl { font-size: 12.5px !important; letter-spacing: .3px !important; }\n.win[data-size] .hbox .clk { font-size: 15px !important; }\n.win[data-size] .hbox .clk small { font-size: 8px !important; }\n' +
    '.win[data-size] .hbox .clockbox .dt { font-size: 8.5px !important; }\n.win[data-size] .hbox .logo { width: 26px !important; height: 26px !important; margin: 0 !important; }\n.hbox .sub { display: none !important; }\n' +
    '.hbox .brand { gap: 4px !important; min-width: 0; }\n.hbox .licrow .chip { font-size: 8.5px !important; }\n.hbox .winctl .ib { width: 22px !important; height: 22px !important; min-width: 22px !important; }\n' +
    '.win[data-size] { font-size: 13.6px !important; }\n.flowc .ftx b { font-size: 11px !important; }\n';
  var origFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    if (url.indexOf(EXT) === 0) {
      var p = url.slice(EXT.length).split(/[?#]/)[0], t = '';
      try { t = N.assetText(TOKEN, p); } catch (e) {}
      if (t === null || t === undefined || t === '') return Promise.resolve(new Response('', { status: 404 }));
      if (p === 'panel.css' && Math.min(window.innerWidth, screen.width || 9999) < 560) t += MOBILE_CSS;
      return Promise.resolve(new Response(t, { status: 200, headers: { 'Content-Type': /\.json$/.test(p) ? 'application/json' : 'text/plain' } }));
    }
    if (SIDE === 'bg' && /^https?:/i.test(url)) {                          // the background page has no website around it: do the request natively (no CORS limits)
      init = init || {};
      var h = {}; try { if (init.headers) { (init.headers.forEach ? init.headers.forEach(function (v, k) { h[k] = v; }) : Object.keys(init.headers).forEach(function (k) { h[k] = init.headers[k]; })); } } catch (e) {}
      return call('http', { url: url, method: init.method || 'GET', headers: h, body: init.body == null ? null : String(init.body), timeout: 15000 }).then(function (r) {
        if (!r || r.error) throw new TypeError(String(r && r.error || 'network error'));
        return new Response(r.body, { status: r.status, headers: r.headers || {} });
      });
    }
    return origFetch(input, init);
  };

  /* ---- storage ---- */
  function area(name) {
    return {
      get: function (keys, cb) { return cbOrPromise(call('storage.get', { area: name, keys: keys === undefined ? null : keys }), cb); },
      set: function (items, cb) { return cbOrPromise(call('storage.set', { area: name, items: items }).then(function () {}), cb); },
      remove: function (keys, cb) { return cbOrPromise(call('storage.remove', { area: name, keys: keys }).then(function () {}), cb); },
      clear: function (cb) { return cbOrPromise(call('storage.clear', { area: name }).then(function () {}), cb); },
      setAccessLevel: function () {}
    };
  }
  var onChanged = ev();
  chrome.storage = { local: area('local'), session: area('session'), onChanged: onChanged };

  /* ---- messages ---- */
  var onMessage = ev(); rt.onMessage = onMessage; rt.onInstalled = ev(); rt.onStartup = ev();
  rt.sendMessage = function (a, b, c) {
    var msg = a, cb = typeof b === 'function' ? b : c;
    var p = call('msg.send', { msg: msg }).then(function (r) { if (r && r.__none) throw new Error('The message port closed before a response was received.'); return r && r.__v !== undefined ? r.__v : r; });
    return cbOrPromise(p, cb);
  };
  rt.sendNativeMessage = function (host, m, cb) { withErr(cb, 'Not available in the Android app', undefined); };
  function deliver(p) {
    var done = false, asyncWanted = false;
    var reply = function (r) { if (done) return; done = true; call('msg.reply', { rid: p.rid, res: { __v: r === undefined ? null : r } }); };
    onMessage._ls().forEach(function (l) { var ret; try { ret = l(p.msg, p.sender || {}, reply); } catch (e) {} if (ret === true) asyncWanted = true; });
    if (!asyncWanted && !done) { done = true; call('msg.reply', { rid: p.rid, res: { __none: true } }); }
  }
  window.__aspPush = function (kind, json) {
    var p; try { p = JSON.parse(json); } catch (e) { return; }
    if (kind === 'msg') deliver(p);
    else if (kind === 'changed') { onChanged._ls().forEach(function (l) { try { l(p.changes, p.area); } catch (e) {} }); }
    else if (kind === 'exec') {                                            // run a function sent by the background page in this page's own world
      Promise.resolve().then(function () { return (0, eval)('(' + p.src + ')')(); }).then(function (r) { call('exec.reply', { rid: p.rid, ok: true, result: r === undefined ? null : r }); }, function (e) { call('exec.reply', { rid: p.rid, ok: false, error: String(e) }); });
    }
  };

  /* ---- the rest of what background.js / content scripts touch ---- */
  chrome.tabs = {
    query: function (q, cb) { return cbOrPromise(call('site.url').then(function (u) { return [{ id: 1, windowId: 1, active: true, url: u || '' }]; }), cb); },
    sendMessage: function (id, msg, cb) { return rt.sendMessage(msg, cb); },
    create: function (o, cb) { return cbOrPromise(call('site.load', { url: o && o.url }).then(function () { return { id: 1 }; }), cb); },
    update: function (id, o, cb) { return cbOrPromise(call('site.load', { url: o && o.url }).then(function () { return { id: 1 }; }), cb); },
    onUpdated: ev()
  };
  chrome.windows = { update: function (id, o, cb) { return cbOrPromise(Promise.resolve({}), cb); } };
  chrome.scripting = { executeScript: function (o, cb) {
    var p = (o && o.func) ? call('scripting.exec', { src: o.func.toString() }).then(function (r) { return [{ result: r }]; }) : Promise.resolve([]);
    return cbOrPromise(p, cb);
  } };
  var alarmEv = ev(); chrome.alarms = { onAlarm: alarmEv, create: function (name, info) {
    var ms = Math.max(1, (info && info.periodInMinutes) || (info && info.delayInMinutes) || 1) * 60000;
    setInterval(function () { alarmEv._ls().forEach(function (l) { try { l({ name: name }); } catch (e) {} }); }, ms);
  } };
  chrome.action = { setBadgeText: function () {}, setBadgeBackgroundColor: function () {}, onClicked: ev() };
  chrome.notifications = { create: function (id, o, cb) { call('notify', { title: o && o.title, message: o && o.message }); if (typeof cb === 'function') cb(id); } };
  chrome.tts = { speak: function (text, o, cb) { call('tts.speak', { text: text, lang: o && o.lang, rate: o && o.rate }); if (typeof cb === 'function') cb(); }, getVoices: function (cb) { return cbOrPromise(Promise.resolve([]), cb); }, stop: function () { call('tts.stop'); } };
  window.__aspSide = SIDE;
  if (SIDE === 'bg') {                                                    // the background page: same globals the service worker had
    window.self.importScripts = function () {};
    window.speakKey = function (key, times) {
      var ph = window.ASP && window.ASP.Voice ? window.ASP.Voice.resolve(key) : { bn: String(key), en: String(key) };
      return call('tts.speak', { text: ph.bn, textEn: ph.en, lang: 'bn-BD', times: times || 1 }).then(function (r) { return !!(r && r.ok); });
    };
    setTimeout(function () { rt.onStartup._ls().forEach(function (l) { try { l(); } catch (e) {} }); }, 3000);
  }
})();
