/* netwatch.js – runs in the PAGE (MAIN world). Observes the website's own fetch/XHR responses so the
 * extension can report what the site actually answered. It records only: URL path (no query string),
 * method, HTTP status and a short human-readable "message" field. It never reads or forwards request
 * bodies, headers, cookies, tokens or passwords. */
(function () {
  'use strict';
  if (window.__aspNetwatch) return;
  window.__aspNetwatch = true;
  const isSite = (u) => { try { return /(^|\.)ivacbd\.com$/i.test(new URL(u, location.href).hostname); } catch (e) { return false; } };
  const cleanUrl = (u) => { try { const x = new URL(u, location.href); return x.origin + x.pathname; } catch (e) { return ''; } };
  const short = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, 160) : '');
  function pickMessage(json) {
    if (!json || typeof json !== 'object') return '';
    for (const k of ['message', 'msg', 'error', 'detail', 'status_message']) {
      if (typeof json[k] === 'string') return short(json[k]);
    }
    if (Array.isArray(json.errors) && typeof json.errors[0] === 'string') return short(json.errors[0]);
    if (json.errors && typeof json.errors === 'object') { const f = Object.values(json.errors)[0]; if (Array.isArray(f) && typeof f[0] === 'string') return short(f[0]); }
    return '';
  }
  const post = (d) => { try { window.postMessage(Object.assign({ __asp: 1, type: 'net', ts: Date.now() }, d), location.origin); } catch (e) { /* ignore */ } };

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      const p = origFetch.apply(this, arguments);
      if (!isSite(url)) return p;
      p.then((res) => {
        const base = { url: cleanUrl(url), method, status: res.status, ok: res.ok, message: '' };
        const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
        if (/json/i.test(ct)) res.clone().json().then((j) => post(Object.assign(base, { message: pickMessage(j) }))).catch(() => post(base));
        else post(base);
      }).catch(() => post({ url: cleanUrl(url), method, status: 0, ok: false, message: 'Network error' }));
      return p;
    };
  }

  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) { this.__asp = { method: String(method).toUpperCase(), url: String(url) }; return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    const meta = this.__asp;
    if (meta && isSite(meta.url)) {
      this.addEventListener('loadend', () => {
        let message = '';
        try { if (/json/i.test(this.getResponseHeader('content-type') || '') && this.responseType === '' ) message = pickMessage(JSON.parse(this.responseText)); } catch (e) { /* ignore */ }
        post({ url: cleanUrl(meta.url), method: meta.method, status: this.status, ok: this.status >= 200 && this.status < 300, message });
      });
    }
    return XS.apply(this, arguments);
  };
})();

/* Dropzone helper (MAIN world): when the isolated extension "arms" a file and the website's own upload box then calls
 * input.click() on an input it created on the fly (or showOpenFilePicker), the armed file is handed over instead of opening
 * the operating-system file dialog. Nothing happens unless the extension armed a file a moment before. */
(function () {
  'use strict';
  let armed = null, armedAt = 0;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__asp !== 'arm') return;
    armed = e.data.files && e.data.files.length ? e.data.files : null; armedAt = Date.now();
  });
  const take = () => { if (armed && Date.now() - armedAt < 25000) { const f = armed; armed = null; return f; } return null; };
  const oc = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file') {
      const f = take();
      if (f) {
        try { const dt = new DataTransfer(); f.forEach((x) => dt.items.add(x)); this.files = dt.files; } catch (err) { /* ignore */ }
        const el = this;
        setTimeout(() => { el.dispatchEvent(new Event('change', { bubbles: true })); window.postMessage({ __asp: 'armed-done', via: 'input.click' }, '*'); }, 0);
        return;
      }
    }
    return oc.apply(this, arguments);
  };
  if (typeof window.showOpenFilePicker === 'function') {
    const op = window.showOpenFilePicker;
    window.showOpenFilePicker = function () {
      const f = take();
      if (f) { window.postMessage({ __asp: 'armed-done', via: 'showOpenFilePicker' }, '*'); return Promise.resolve(f.map((x) => ({ kind: 'file', name: x.name, getFile: () => Promise.resolve(x) }))); }
      return op.apply(this, arguments);
    };
  }
})();
