/* background.js – MV3 service worker: license expiry alarm + badge, notifications, uninstall request,
 * optional license-server proxy, toolbar button. Never handles or logs passwords or OTPs. */
self.ASP_IN_BG = true;
importScripts('config.js', 'storage.js', 'license.js', 'voice.js');
const ASP = self.ASP;
const MATCH = /^https:\/\/((www\.)?ivacbd\.com|appointment\.ivacbd\.com)\//i;

function setup() {
  try { chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' }); } catch (e) { /* older Chrome */ }
  chrome.alarms.create('asp-license-check', { periodInMinutes: 30 });
  ASP.License.verifyNow().catch(() => {}).then(refreshBadge);
}
chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'asp-license-check') ASP.License.verifyNow().catch(() => {}).then(refreshBadge); });

function notify(title, message) {
  chrome.notifications.create('asp-' + Date.now(), { type: 'basic', iconUrl: 'icons/icon128.png', title, message });
}

async function refreshBadge() {
  const s = await ASP.License.check();
  if (s.status === 'expired') {
    chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
    chrome.action.setBadgeText({ text: 'EXP' });
    const flag = await ASP.Storage.get('asp_exp_notified', null);
    if (flag !== s.expiredAt) {
      await ASP.Storage.set('asp_exp_notified', s.expiredAt);
      notify('License expired', 'Your license expired on ' + new Date(s.expiredAt).toLocaleDateString() + '. Automation is locked.');
    }
  } else if (s.status === 'revoked' || s.status === 'unverified') {
    chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
    chrome.action.setBadgeText({ text: '!' });
  } else if (s.status === 'none') {
    chrome.action.setBadgeBackgroundColor({ color: '#f59e0b' });
    chrome.action.setBadgeText({ text: '!' });
  } else chrome.action.setBadgeText({ text: '' });
}

/* Toolbar button / Alt+Shift+S: open or hide the dashboard on ANY page. On pages where the extension has no
 * content script yet (any non-IVAC website) it is injected on demand (activeTab grants this for the click).
 * Browser-internal pages (chrome://, Web Store, PDF viewer…) cannot be scripted – the official site opens instead. */
const SCRIPTS = ['config.js', 'storage.js', 'device.js', 'license.js', 'pdftools.js', 'profiles.js', 'dom.js', 'otp.js', 'login.js', 'upload.js', 'booking.js', 'panel.js', 'content.js'];
const sendToTab = (id, msg) => new Promise((res) => { try { chrome.tabs.sendMessage(id, msg, (r) => { res(chrome.runtime.lastError ? null : (r || { ok: true })); }); } catch (e) { res(null); } });
const SIGNIN = 'https://appointment.ivacbd.com/signin';
async function showOn(tab, toggle) {                                     // true when the panel could be shown on that tab
  if (toggle && await sendToTab(tab.id, { type: 'ASP_TOGGLE' })) return true;   // already loaded here → toggled
  if (!/^https?:/i.test(tab.url || tab.pendingUrl || '')) return false;
  try {
    const has = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => !!(window.ASP && window.ASP.Panel) });
    if (!(has && has[0] && has[0].result)) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: SCRIPTS });
    await new Promise((r) => setTimeout(r, 400));
    await sendToTab(tab.id, { type: 'ASP_SHOW' });
    return true;
  } catch (e) { return false; }                                          // restricted page
}
/* Where the button leads: the page you are on is never replaced. On an IVAC page the panel just shows there. On any
 * other page, an IVAC tab that is already open (wherever it is in the flow) is brought to the front with the panel;
 * only if no IVAC tab exists is the sign-in page opened. */
const OPENED_KEY = 'asp_linkOpened';                                   // set once the sign-in link has been opened in this browser session
const markOpened = () => { try { chrome.storage.session.set({ [OPENED_KEY]: Date.now() }); } catch (e) { /* ignore */ } };
const wasOpened = () => new Promise((res) => { try { chrome.storage.session.get(OPENED_KEY, (r) => res(!!(r && r[OPENED_KEY]))); } catch (e) { res(false); } });
async function openDashboard(tab) {
  if (tab && tab.id != null && /^https?:\/\/([^/]+\.)?ivacbd\.com(\/|$)/i.test(tab.url || tab.pendingUrl || '') && await showOn(tab, true)) { markOpened(); return; }
  // the extension has been opened before: show it right here, on whatever website you are on – no link is opened, the page stays as it is
  if (await wasOpened() && tab && tab.id != null && await showOn(tab, true)) return;
  try {
    const open = await chrome.tabs.query({ url: ['*://*.ivacbd.com/*', '*://ivacbd.com/*'] });
    if (open.length) {
      const t = open.find((x) => x.active) || open[0];
      await chrome.tabs.update(t.id, { active: true }); if (t.windowId != null) await chrome.windows.update(t.windowId, { focused: true });
      if (await showOn(t, true)) { markOpened(); return; }   // keeps whatever page that tab is on
    }
  } catch (e) { /* fall through */ }
  markOpened();
  chrome.tabs.create({ url: SIGNIN });
}
chrome.action.onClicked.addListener((tab) => { openDashboard(tab); speakKey('welcome'); });

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;
  if (msg.type === 'ASP_NOTIFY') {
    ASP.Storage.get('asp_settings', {}).then((s) => { if (s.notifications !== false) notify(String(msg.title || 'Infinity Slot').slice(0, 80), String(msg.message || '').slice(0, 200)); });
    sendResponse({ ok: true }); return false;
  }
  if (msg.type === 'ASP_MAIN_CLICK') {                               // click the element the content script marked, from the page's own JavaScript world
    if (!sender || !sender.tab) { sendResponse({ ok: false }); return false; }
    chrome.scripting.executeScript({ target: { tabId: sender.tab.id }, world: 'MAIN', func: () => {
      const el = document.querySelector('[data-asp-click="1"]'); if (!el) return false;
      const r = el.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
      let t = el; try { const h = document.elementFromPoint(x, y); if (h && el.contains(h)) t = h; } catch (e) {}
      const o = (extra) => Object.assign({ bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, button: 0 }, extra || {});
      const fire = (type, C, extra) => { try { t.dispatchEvent(new C(type, o(extra))); } catch (e) {} };
      const P = { pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 };
      fire('pointerover', PointerEvent, P); fire('mouseover', MouseEvent); fire('pointermove', PointerEvent, P); fire('mousemove', MouseEvent);
      fire('pointerdown', PointerEvent, Object.assign({ buttons: 1, pressure: .5 }, P)); fire('mousedown', MouseEvent, { buttons: 1, detail: 1 });
      try { (t.closest('button,[role="button"],a') || t).focus({ preventScroll: true }); } catch (e) {}
      fire('pointerup', PointerEvent, P); fire('mouseup', MouseEvent, { detail: 1 });
      try { t.click(); } catch (e) {} return true;
    } }).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'ASP_CF_STATE') {                                // read-only: is the website's own Cloudflare box already solved?
    if (!sender || !sender.tab) { sendResponse({ ok: false }); return false; }
    chrome.scripting.executeScript({ target: { tabId: sender.tab.id }, world: 'MAIN', func: () => {
      const ins = Array.from(document.querySelectorAll('input[name="cf-turnstile-response"],textarea[name="cf-turnstile-response"]'));
      let resp = ''; try { if (window.turnstile && window.turnstile.getResponse) resp = window.turnstile.getResponse() || ''; } catch (e) {}
      return { api: !!(window.turnstile && window.turnstile.getResponse), solved: !!resp || ins.some((i) => !!i.value) };
    } }).then((r) => sendResponse(Object.assign({ ok: true }, r && r[0] && r[0].result || {}))).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'ASP_SPEAK') { speakKey(msg.key, msg.times).then((ok) => sendResponse({ ok })); return true; }
  if (msg.type === 'ASP_NATIVE') {                                   // one-click ALL PROFILE LOG-IN: talk to the small launcher program installed on this computer
    try { chrome.runtime.sendNativeMessage('com.infinityslot.launcher', msg.payload || { cmd: 'ping' }, (r) => { const e = chrome.runtime.lastError; sendResponse(e ? { ok: false, missing: true, error: e.message } : (r || { ok: false, error: 'no answer' })); }); } catch (e) { sendResponse({ ok: false, missing: true, error: String(e && e.message || e) }); }
    return true;
  }
  if (msg.type === 'ASP_GETFILE' && /^native\/(host\.ps1|install\.bat)$/.test(String(msg.file))) {
    fetch(chrome.runtime.getURL(msg.file)).then((r) => r.text()).then((text) => sendResponse({ ok: true, text })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'ASP_LAUNCH') {                                   // ALL PROFILE LOG-IN: read the profile bundle the launcher copied into the extension folder
    fetch(chrome.runtime.getURL('launch/' + String(msg.id || '').replace(/[^\w-]/g, '') + '.json')).then((r) => r.json()).then((bundle) => sendResponse({ ok: true, bundle })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'ASP_BADGE') { refreshBadge().then(() => sendResponse({ ok: true })); return true; }
  if (msg.type === 'ASP_UNINSTALL') {
    if (chrome.management && chrome.management.uninstallSelf) {
      chrome.management.uninstallSelf({ showConfirmDialog: true }, () => {
        const e = chrome.runtime.lastError;
        sendResponse(e ? { ok: false, error: 'Chrome did not uninstall the extension: ' + e.message } : { ok: true });
      });
    } else {
      chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id });
      sendResponse({ ok: false, error: 'Chrome\'s one-click uninstall is unavailable here. The extensions page was opened – click Remove there.' });
    }
    return true;
  }
  if (msg.type === 'ASP_LICENSE_CALL') {
    if (msg.path !== '/activate' && msg.path !== '/check') { sendResponse({ reachable: false }); return false; }
    const body = msg.body || {};
    const safe = { key: body.key, keyHash: body.keyHash, deviceId: body.deviceId, product: body.product };
    ASP.License.directCall(msg.path, safe).then(sendResponse);
    return true;
  }
  if (msg.type === 'ASP_OTP_POLL') {
    otpPoll(String(msg.pair || '')).then(sendResponse);
    return true;
  }
  return false;
});

/* ---- Phone auto-OTP, live: a WebSocket to this profile's room on the OTP relay (Cloudflare). The phone app's code arrives the moment it is sent. ---- */
const PH = { ws: null, number: '', server: '', on: false, open: false, phone: 0, hbAgo: -1, kicked: false, last: null, tries: 0, timer: null, ping: null, seen: '' };
const phNum = (s) => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('880') && d.length === 13) d = '0' + d.slice(3); return /^01\d{9}$/.test(d) ? d : ''; };
const phState = () => ({ on: PH.on, open: PH.open, phone: PH.phone, hbAgo: PH.hbAgo, kicked: PH.kicked, number: PH.number, last: PH.last });
function phWsUrl(server, number) {
  let u; try { u = new URL(String(server || '').trim().replace(/\/+$/, '')); } catch (e) { return ''; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && PRIVATE_HOST.test(u.hostname))) return '';
  return (u.protocol === 'https:' ? 'wss://' : 'ws://') + u.host + '/ws?role=ext&pair=' + number;
}
const phDbg = (txt) => { PH.dbg = PH.dbg || []; PH.dbg.push({ t: Date.now(), s: txt }); if (PH.dbg.length > 30) PH.dbg.shift(); };      // small history of what the line did – the panel copies new entries into its log
function phBroadcast(otp) {
  const m = { type: 'ASP_PHONE_EVT', state: phState(), otp: otp || null };
  try { chrome.tabs.query({ url: ['https://ivacbd.com/*', 'https://www.ivacbd.com/*', 'https://appointment.ivacbd.com/*'] }, (tabs) => { void chrome.runtime.lastError; if (otp && !otp.test) phDbg('OTP handed to ' + (tabs || []).length + ' open site tab(s)'); (tabs || []).forEach((t) => { try { chrome.tabs.sendMessage(t.id, m, () => void chrome.runtime.lastError); } catch (e) { /* ignore */ } }); }); } catch (e) { /* ignore */ }
}
function phClose(keepOn) {
  clearTimeout(PH.timer); clearInterval(PH.ping); PH.ping = null;
  const w = PH.ws; PH.ws = null; PH.open = false; PH.phone = 0; if (!keepOn) PH.on = false;
  if (w) { w.onclose = w.onerror = w.onmessage = w.onopen = null; try { w.close(); } catch (e) { /* ignore */ } }
}
function phOpen() {
  if (!PH.on || PH.ws) return;
  const url = phWsUrl(PH.server, PH.number); if (!url) { PH.open = false; phBroadcast(); return; }
  let w; try { w = new WebSocket(url); } catch (e) { PH.timer = setTimeout(phOpen, 3000); return; }
  PH.ws = w;
  w.onopen = () => { phDbg('line opened'); PH.open = true; PH.tries = 0; clearInterval(PH.ping); PH.ping = setInterval(() => { try { w.send('{"t":"ping"}'); } catch (e) { /* ignore */ } }, 20000); phBroadcast(); };
  w.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.t === 'presence') { PH.phone = m.phone ? 1 : 0; PH.hbAgo = typeof m.hbAgo === 'number' ? m.hbAgo : -1; PH.kicked = !!m.kicked; PH.chkAt = Date.now(); phBroadcast(); return; }
    if (m.t === 'otp' && /^\d{4,8}$/.test(String(m.code || ''))) {
      const key = m.code + ':' + m.srv; if (key === PH.seen) return; PH.seen = key;
      if (!/^9999\d{4}$/.test(String(m.code))) phDbg('server delivered an OTP (' + String(m.code).length + ' digits' + (m.late ? ', kept by the server' : '') + ')');
      const test = /^9999\d{4}$/.test(String(m.code));                 // the phone app's “Send test code”: 8 digits starting 9999 (a real IVAC code has 6) – shown as a line test, never kept as the last code
      const o = { code: String(m.code), age: +m.age || 0, at: Date.now(), srv: +m.srv || 0, late: !!m.late, test };
      if (!test) PH.last = o;
      phBroadcast(o);
    }
  };
  const lost = () => { if (PH.ws !== w) return; phDbg('line closed – reconnecting'); PH.ws = null; PH.open = false; PH.phone = 0; clearInterval(PH.ping); phBroadcast(); if (PH.on) { PH.tries++; PH.timer = setTimeout(phOpen, Math.min(15000, 800 * PH.tries)); } };
  w.onclose = lost; w.onerror = lost;
}
async function phHandle(msg) {
  if (msg.cmd === 'connect') {
    const number = phNum(msg.number); if (!number) return { ok: false, error: 'This profile has no valid mobile number.' };
    if (!phWsUrl(msg.server, number)) return { ok: false, error: 'Set the phone server address (https://…) first.' };
    if (PH.on && PH.ws && PH.number === number && PH.server === msg.server) return { ok: true, state: phState() };
    phClose(true); PH.on = true; PH.number = number; PH.server = String(msg.server).trim(); PH.kicked = false;
    await chrome.storage.local.set({ asp_phone_conn: { on: true, number, server: PH.server } }); phOpen(); return { ok: true, state: phState() };
  }
  if (msg.cmd === 'disconnect') {                                      // “Disconnect phone”: tell the room to drop the phone app, then close our own line
    try { if (PH.ws && PH.open) PH.ws.send('{"t":"kick"}'); } catch (e) { /* ignore */ }
    await new Promise((r) => setTimeout(r, 250));
    phClose(false); PH.kicked = true; PH.last = PH.last; await chrome.storage.local.set({ asp_phone_conn: { on: false, number: PH.number, server: PH.server } }); phBroadcast(); return { ok: true, state: phState() };
  }
  if (msg.cmd === 'stop') { phClose(false); await chrome.storage.local.set({ asp_phone_conn: { on: false, number: PH.number, server: PH.server } }); phBroadcast(); return { ok: true, state: phState() }; }     // just close our line (no kick), e.g. when the address changed
  if (msg.cmd === 'test') {                                            // “Test line”: ask the server to make the phone app send a test code with its next heartbeat
    if (!PH.on || !PH.ws || !PH.open) return { ok: false, error: 'The phone line is not connected.' };
    try { PH.ws.send('{"t":"test"}'); } catch (e) { return { ok: false, error: 'Line is closed.' }; }
    return { ok: true };
  }
  if (msg.cmd === 'fast') {                                            // quick phone heartbeats (8 s) on/off – only while Auto Slot waits for an OTP or a line test runs
    if (!PH.on || !PH.ws || !PH.open) return { ok: false, error: 'The phone line is not connected.' };
    try { PH.ws.send(JSON.stringify({ t: 'fast', on: !!msg.on })); } catch (e) { return { ok: false, error: 'Line is closed.' }; }
    return { ok: true };
  }
  if (msg.cmd === 'check') {                                           // “Check now”: ask the server for a fresh presence answer
    if (!PH.on || !PH.ws || !PH.open) return { ok: true, state: phState(), line: PH.on ? 'connecting' : 'off' };
    const t0 = Date.now(); PH.chkAt = 0;
    try { PH.ws.send('{"t":"status"}'); } catch (e) { return { ok: false, error: 'Line is closed.' }; }
    for (let i = 0; i < 40 && !(PH.chkAt >= t0); i++) await new Promise((r) => setTimeout(r, 100));
    return { ok: true, state: phState(), line: PH.chkAt >= t0 ? 'ok' : 'noreply' };
  }
  if (msg.cmd === 'poll') {                                            // the panel asks locally (no network): last real code + the line's recent events
    if (!PH.on && !PH.ws) { const c = (await chrome.storage.local.get('asp_phone_conn')).asp_phone_conn; if (c && c.on && c.number && c.server) { PH.on = true; PH.number = c.number; PH.server = c.server; } }
    if (PH.on && !PH.ws) phOpen();
    return { ok: true, last: PH.last, dbg: (PH.dbg || []).slice(), open: PH.open, on: PH.on };
  }
  if (msg.cmd === 'last') {                                            // ask the server for a real code it kept (a push can be lost when the line blinks)
    if (!PH.on || !PH.ws || !PH.open) return { ok: false };
    try { PH.ws.send(JSON.stringify({ t: 'last', since: +msg.since || 0 })); } catch (e) { return { ok: false }; }
    return { ok: true };
  }
  if (msg.cmd === 'status') {
    if (!PH.on && !PH.ws) { const c = (await chrome.storage.local.get('asp_phone_conn')).asp_phone_conn; if (c && c.on && c.number && c.server) { PH.on = true; PH.number = c.number; PH.server = c.server; } }
    if (PH.on && !PH.ws) phOpen();
    return { ok: true, state: phState() };
  }
  return { ok: false, error: 'unknown command' };
}
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'ASP_PHONE') return;
  phHandle(msg).then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e && e.message || e) }));
  return true;
});
/* Phone OTP relay: ask the relay server whether the phone app has sent a code for this pairing code. */
const PRIVATE_HOST = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;
async function otpPoll(pair) {
  if (!/^[A-Za-z0-9]{16,48}$/.test(pair)) return { reachable: false, error: 'bad pairing code' };
  const set = (await ASP.Storage.get('asp_settings', {})) || {};
  const base = String(set.otpServer || (self.ASP_CONFIG && self.ASP_CONFIG.licenseServerUrl) || '').trim().replace(/\/+$/, '');
  if (!base) return { reachable: false, error: 'no relay server set' };
  let u; try { u = new URL(base + '/otp/poll'); } catch (e) { return { reachable: false, error: 'bad server address' }; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && PRIVATE_HOST.test(u.hostname))) return { reachable: false, error: 'server must use https (http only on your own network)' };
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(u.href, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pair }), signal: ctl.signal });
    const j = await r.json();
    return { reachable: true, ok: !!j.ok, code: j.code || null, message: j.message || '' };
  } catch (e) { return { reachable: false, error: 'cannot reach the server' }; } finally { clearTimeout(t); }
}


/* ALL PROFILE LOG-IN: note the #asp-launch=<id> of a tab the moment it navigates (before the site redirects and drops the #…) */
try {
  chrome.tabs.onUpdated.addListener((tabId, ch, tab) => {
    const m = /asp-launch=([\w-]+)/.exec((ch && ch.url) || (tab && tab.pendingUrl) || '');
    if (m) chrome.storage.local.set({ asp_launch_pending: { id: m[1], ts: Date.now() } });
  });
} catch (e) { /* ignore */ }

phHandle({ cmd: 'status' }).catch(() => {});      // wake-up: reconnect the phone line if it was on
