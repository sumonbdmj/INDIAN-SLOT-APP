/* storage.js – thin promise wrapper around chrome.storage (local = persistent, session = memory only). */
(function (g) {
  'use strict';
  const ASP = (g.ASP = g.ASP || {});
  const local = chrome.storage.local;
  const sess = chrome.storage.session;
  const mem = {}; // fallback when storage.session is not reachable from this context

  const call = (area, method, arg) =>
    new Promise((resolve, reject) => {
      try {
        area[method](arg, (res) => {
          const err = chrome.runtime.lastError;
          err ? reject(new Error(err.message)) : resolve(res);
        });
      } catch (e) { reject(e); }
    });

  const Storage = {
    async get(key, def) {
      const r = await call(local, 'get', key);
      return r && r[key] !== undefined ? r[key] : def;
    },
    async set(key, value) { await call(local, 'set', { [key]: value }); },
    async remove(keys) { await call(local, 'remove', keys); },
    async all() { return call(local, 'get', null); },
    clearAll() { return new Promise((res) => local.clear(() => res())); },
    uid() {
      return (g.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
    },
    /* Session storage: lives in browser memory only and is wiped when Chrome closes. */
    session: {
      async get(key) {
        if (sess) { try { const r = await call(sess, 'get', key); if (r && r[key] !== undefined) return r[key]; } catch (e) { /* use memory */ } }
        return mem[key];
      },
      async set(key, value) {
        mem[key] = value;
        if (sess) { try { await call(sess, 'set', { [key]: value }); } catch (e) { /* memory only */ } }
      },
      async remove(key) {
        delete mem[key];
        if (sess) { try { await call(sess, 'remove', key); } catch (e) { /* ignore */ } }
      }
    },
    onLocalChange(cb) {
      chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local') cb(changes); });
    }
  };
  ASP.Storage = Storage;
})(globalThis);
