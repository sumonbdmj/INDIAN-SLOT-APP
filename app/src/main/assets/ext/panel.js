/* panel.js – floating dashboard (Shadow DOM so the website's CSS cannot affect it, and ours cannot
 * affect the site). All protected actions go through guarded(), which re-checks the license first. */
(function (g) {
  'use strict';
  const ASP = g.ASP;
  const S = ASP.Storage, L = ASP.License, P = ASP.Profiles, D = ASP.DOM;
  const DEFAULTS = { maxFileMB: 2, freeW: 500, freeH: 740, cooldownSec: 20.5, theme: 'terminal', paySound: 'need', maxAttempts: 300, signinRetries: 30, lang: 'en', notifications: true, alertSound: true, patience: 1, autoAssist: true, phoneOtp: false, autoVerify: true, otpMode: 'manual', phonePair: '', otpServer: '', size: 'compact', pos: null, minimized: false };
  const SECTIONS = [['dashboard', 'Home', 'grid'], ['profiles', 'Profiles', 'users'], ['login', 'OTP', 'key'], ['docs', 'PDFs', 'file'], ['centre', 'IVAC', 'building'], ['slots', 'Slots', 'calendar'], ['payment', 'Payment', 'card'], ['license', 'License', 'shield'], ['settings', 'Settings', 'cog']];
  const OPEN_WHEN_LOCKED = ['license'];
  const ICONS = {
    hacker: '<ellipse cx="12" cy="9" rx="7" ry="7" fill="currentColor" stroke="none"/><polygon points="5,11 19,11 21.5,21.5 2.5,21.5" fill="currentColor" stroke="none"/><ellipse cx="12" cy="10.5" rx="4.6" ry="4.8" fill="#03140a" stroke="none"/><rect x="8.6" y="9.6" width="2.6" height="1.5" rx=".4" fill="#22ff78" stroke="none"/><rect x="12.8" y="9.6" width="2.6" height="1.5" rx=".4" fill="#22ff78" stroke="none"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
    building: '<path d="M4 21V7l8-4 8 4v14"/><path d="M9 21v-5h6v5M8 10h2M14 10h2M8 13h2M14 13h2"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    min: '<line x1="6" y1="12" x2="18" y2="12"/>',
    x: '<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 3-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.6 0 4.5 1.8 4.5 4.5"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
    file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
  };
  const icon = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || '') + '</svg>';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STATUS_COLOR = { new: '', ready: 'green', login_filled: 'cyan', otp_filled: 'cyan', logged_in: 'green', docs_attached: 'purple', booked: 'green', paused: 'orange', error: 'red' };
  const PAGE_LABEL = { login: 'Sign-in page', upload: 'Document upload page', slots: 'Appointment / slot page', payment: 'Payment page', home: 'Home page', other: 'Other page' };
  const PW_WARNING = 'Passwords are saved unencrypted in this browser profile (chrome.storage.local does not encrypt data). Anyone with access to this Chrome profile or computer account may be able to read them. OTPs are never saved to disk.';

  const st = {
    sb: [], sbOpen: false, urgent: null,
    section: 'dashboard', profiles: [], selId: null, sel: null, docCounts: {}, docs: [], slotDocs: {}, license: { status: 'none' }, settings: Object.assign({}, DEFAULTS),
    reveal: new Set(), log: [], page: 'other', loginDet: null, loginScan: null, otp: '', fillMsg: null, otpMsg: null,
    autoSel: null, autoBusy: false, autoRun: null, tried: {}, cycle: false, cdUntil: 0, cdTimer: null, attempts: 0, cycleMsg: '', form: null, formMsg: null, upFields: [], upMsg: null, slots: [], slotSel: null, bookMsg: null, paymentNotified: null, loggedNotified: false, net: [], sig: ''
  };
  let host, root, $ = {}, refreshTimer = null;

  /* ---------- utilities ---------- */
  const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const fmtTime = (t) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const fmtSize = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  function speak(key, times) {         // voice cue – can never stop the work: if the voice module is missing the background speaks directly
    try { if (ASP.Voice && ASP.Voice.say) return ASP.Voice.say(key, times); if (!st.voiceWarn) { st.voiceWarn = true; addLog('Voice module not loaded in this page – using the background voice instead.'); } chrome.runtime.sendMessage({ type: 'ASP_SPEAK', key, times: times || 1 }, () => void chrome.runtime.lastError); } catch (e) { /* voice is only a cue */ }
  }
  let logTimer = null;
  const logKey = (x) => x.ts + '|' + x.msg;
  function addLog(msg) { const d = new Date(); st.log.unshift({ ts: d.getTime(), d: d.toLocaleDateString(), t: d.toLocaleTimeString(), msg: String(msg) }); st.log.length = Math.min(st.log.length, 300); if (!logTimer) logTimer = setTimeout(saveLog, 600); }
  async function saveLog() {            // the history is kept in the browser storage – it survives page changes, reloads and Chrome restarts (merged across tabs)
    logTimer = null;
    try { const old = (await S.get('asp_logs', [])) || [], seen = new Set(), all = [];
      st.log.concat(old).forEach((x) => { if (!x || !x.ts) return; const k = logKey(x); if (!seen.has(k)) { seen.add(k); all.push(x); } });
      all.sort((a, b) => b.ts - a.ts); all.length = Math.min(all.length, 300); st.log = all.slice(); await S.set('asp_logs', all); } catch (e) { /* storage not reachable – the in-page history still works */ }
  }
  async function loadLog() { try { const old = (await S.get('asp_logs', [])) || []; if (old.length) { const seen = new Set(st.log.map(logKey)); st.log = st.log.concat(old.filter((x) => x && x.ts && !seen.has(logKey(x)))).sort((a, b) => b.ts - a.ts).slice(0, 300); } } catch (e) { /* ignore */ } }
  /* messages: one status bar at the bottom of the panel (newest message, repeated ones counted, tap to open the last ten) – nothing floats over the tabs any more */
  function toast(msg, type) {
    if (!$.sbar) { if (!$.toasts) return; const n = document.createElement('div'); n.className = 'toast ' + (type || ''); n.textContent = msg; n.setAttribute('role', 'status'); $.toasts.appendChild(n); setTimeout(() => n.remove(), 4500); return; }
    const k = (type || 'info') + '|' + String(msg), top = st.sb[0];
    if (top && top.k === k) { top.n++; top.ts = Date.now(); } else { st.sb.unshift({ k, msg: String(msg), type: type || 'info', n: 1, ts: Date.now() }); if (st.sb.length > 10) st.sb.length = 10; }
    sbRender();
  }
  function sbRender() {
    const b = $.sbar; if (!b) return;
    const t = st.sb[0], u = st.urgent && Date.now() - st.urgent.ts < 25000 ? st.urgent : null;
    if (!t && !u) { b.hidden = true; b.innerHTML = ''; return; }
    b.hidden = false; b.className = 'sbar ' + (t ? t.type : 'info') + (st.sbOpen ? ' open' : '');
    const tm = (x) => new Date(x).toLocaleTimeString();
    b.innerHTML = (u ? '<div class="sburg"><div><b>🔔 ' + esc(u.title) + '</b><span>' + esc(u.msg) + '</span></div><button class="sbx" data-act="urg-close" title="Close">✕</button></div>' : '')
      + (t ? '<div class="sbtop" data-act="sb-toggle"><i class="sbic"></i><span class="sbmsg">' + esc(t.msg) + '</span>' + (t.n > 1 ? '<span class="sbcnt">×' + t.n + '</span>' : '') + '<span class="sbt">' + esc(tm(t.ts)) + '</span><span class="sbcar">' + (st.sbOpen ? '▼' : '▲') + '</span></div>' : '')
      + (t && st.sbOpen ? '<div class="sblist">' + st.sb.map((x) => '<div class="sbli ' + x.type + '"><i></i><span class="sbt">' + esc(tm(x.ts)) + '</span><span>' + esc(x.msg) + (x.n > 1 ? ' <b>×' + x.n + '</b>' : '') + '</span></div>').join('') + '</div>' : '');
  }
  function notify(title, message) { try { chrome.runtime.sendMessage({ type: 'ASP_NOTIFY', title, message }, () => void chrome.runtime.lastError); } catch (e) { /* ignore */ } }
  function badge() { try { chrome.runtime.sendMessage({ type: 'ASP_BADGE' }, () => void chrome.runtime.lastError); } catch (e) { /* ignore */ } }

  function openModal(html, onAction) {
    $.modalRoot.innerHTML = '<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
    const bg = $.modalRoot.firstElementChild, m = bg.firstElementChild;
    const run = async (a) => { const keep = await onAction(a, m); if (keep !== false) closeModal(); };
    m.addEventListener('click', (e) => {
      const cb = e.target.closest('[data-cal]'); if (cb) { calClick(m, cb); return; }
      const b = e.target.closest('[data-m]'); if (!b) return;
      if (b.dataset.m === 'toggle') { const i = m.querySelector('#m_pw'); const hidden = i.classList.toggle('masked') ; b.textContent = hidden ? 'Show' : 'Hide'; i.focus(); return; }   // CSS masking (the input stays type=text, so the browser's password manager can never block the reveal)
      run(b.dataset.m);
    });
    m.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'm_mission') { const c = m.querySelector('#m_centre'); if (c) c.innerHTML = centreOpts(e.target.value, ''); }
    });
    bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') run('cancel'); });
    if (m.querySelector('#m_cal')) calRender(m);
    m.addEventListener('change', (e) => {
      const t = e.target; if (!t || !t.classList || !t.classList.contains('m_pdf')) return;
      const tile = t.closest('.pdft'), f = t.files && t.files[0], n = tile.querySelector('.pdfn'), sz = tile.querySelector('.pdfs');
      if (f) { n.textContent = f.name; sz.textContent = (f.size / 1048576).toFixed(2) + ' MB · ready'; tile.classList.add('has', 'fresh'); } else { n.textContent = n.dataset.orig; sz.textContent = sz.dataset.orig; tile.classList.remove('fresh'); }
    });
    m.addEventListener('change', (e) => { if (e.target && e.target.id === 'm_rot') { const v = e.target.value === 'backward' ? 'backward' : 'forward', ic = m.querySelector('#m_rotic'); if (ic) ic.innerHTML = ROT_ICON[v]; const lc = m.querySelector('#m_rotlcd'); if (lc) lc.textContent = ROT_LCD[v]; const bx = m.querySelector('#m_rotbox'); if (bx) { bx.classList.toggle('fwd', v === 'forward'); bx.classList.toggle('bwd', v === 'backward'); } } });
    const f = m.querySelector('input,button'); if (f) f.focus();
  }
  const rotSvg = (fwd) => '<svg class="rotsvg ' + (fwd ? 'fwd' : 'bwd') + '" viewBox="0 0 48 48"><circle class="rg" cx="24" cy="24" r="21"/><circle class="rd" cx="24" cy="24" r="21"/><g class="chs' + (fwd ? '' : ' flip') + '"><path class="c1" d="M13 16l8 8-8 8"/><path class="c2" d="M22 16l8 8-8 8"/><path class="c3" d="M31 16l8 8-8 8"/></g></svg>';
  const ROT_ICON = { forward: rotSvg(true), backward: rotSvg(false) };
  const ROT_LCD = { forward: '▶▶▶ FORWARD · FIRST → LAST', backward: '◀◀◀ BACKWARD · LAST → FIRST' };
  /* SCAN DATE LIST calendar: click days to add / remove them; the text box is kept in sync (DD-MM-YYYY, comma separated) */
  const pad2 = (n) => String(n).padStart(2, '0');
  function calList(m) { return Array.from(ASP.Booking.parseDateList(m.querySelector('#m_scan').value).set).sort(); }
  function calSet(m, arr) { m.querySelector('#m_scan').value = arr.sort().map((i) => i.slice(8) + '-' + i.slice(5, 7) + '-' + i.slice(0, 4)).join(', '); }
  function calRender(m) {
    const box = m.querySelector('#m_cal'); if (!box) return;
    const now = new Date(); let y = +box.dataset.y, mo = +box.dataset.mo; if (!y) { y = now.getFullYear(); mo = now.getMonth(); }
    box.dataset.y = y; box.dataset.mo = mo;
    const sel = new Set(calList(m)), first = new Date(y, mo, 1).getDay(), dim = new Date(y, mo + 1, 0).getDate(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let h = '<div class="calh"><button type="button" class="btn ghost sm" data-cal="prev">‹</button><b>' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][mo] + ' ' + y + '</b><button type="button" class="btn ghost sm" data-cal="next">›</button></div><div class="calg">' + ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => '<i>' + d + '</i>').join('');
    for (let i = 0; i < first; i++) h += '<span></span>';
    for (let d = 1; d <= dim; d++) { const id = y + '-' + pad2(mo + 1) + '-' + pad2(d), past = new Date(y, mo, d) < today; h += '<button type="button" class="cd' + (sel.has(id) ? ' on' : '') + '"' + (past ? ' disabled' : '') + ' data-cal="day" data-id="' + id + '">' + d + '</button>'; }
    box.innerHTML = h + '</div><div class="small muted" style="margin-top:4px">' + sel.size + ' date(s) selected · <a href="#" data-cal="clear" style="color:#fbbf24">clear all</a></div>';
  }
  function calClick(m, b) {
    const box = m.querySelector('#m_cal'), a = b.dataset.cal;
    if (a === 'prev' || a === 'next') { let y = +box.dataset.y, mo = +box.dataset.mo + (a === 'next' ? 1 : -1); if (mo < 0) { mo = 11; y--; } if (mo > 11) { mo = 0; y++; } box.dataset.y = y; box.dataset.mo = mo; }
    else if (a === 'clear') calSet(m, []);
    else if (a === 'day') { const l = calList(m), i = l.indexOf(b.dataset.id); if (i >= 0) l.splice(i, 1); else l.push(b.dataset.id); calSet(m, l); }
    calRender(m);
  }
  const closeModal = () => { $.modalRoot.innerHTML = ''; };
  const confirmBox = (title, msg, okText, danger) => new Promise((res) => openModal(
    '<h3>' + esc(title) + '</h3><p class="muted">' + esc(msg) + '</p><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-m="cancel">Cancel</button><button class="btn ' + (danger ? 'red' : 'purple') + '" data-m="ok">' + esc(okText || 'Confirm') + '</button></div>',
    (a) => { res(a === 'ok'); }));

  async function guarded(fn) {
    const gd = await L.guard();
    if (!gd.ok) { st.license = gd.state; toast(gd.error, 'err'); render(true); return; }
    try { await fn(); } catch (e) { toast('Something went wrong: ' + ((e && e.message) || 'unknown error'), 'err'); }
  }

  /* ---------- data ---------- */
  async function refresh() {
    { const raw = await S.get('asp_settings', {}) || {}; if (!raw.maxMig2) { raw.maxFileMB = 2; raw.maxMig2 = 1; await S.set('asp_settings', raw); } st.settings = Object.assign({}, DEFAULTS, raw, { otpMode: 'manual', phoneOtp: false }); }
    if (st.settings.cooldownSec === 20) st.settings.cooldownSec = 20.5;
    st.profiles = await P.list(); st.child = !!(await S.get('asp_child', false));
    let id = await S.get('asp_selected', null);
    if (!st.profiles.some((p) => p.id === id)) { id = st.profiles.length ? st.profiles[0].id : null; await S.set('asp_selected', id); }
    st.selId = id; st.sel = st.profiles.find((p) => p.id === id) || null;
    st.docCounts = {}; st.allSlots = {}; for (const p of st.profiles) { st.docCounts[p.id] = (await P.getDocs(p.id)).length; st.allSlots[p.id] = await P.getSlotDocs(p.id); }
    st.otpCounts = await S.get('asp_otpcounts', {}) || {};
    st.docs = st.sel ? await P.getDocs(st.sel.id) : [];
    st.slotDocs = st.sel ? await P.getSlotDocs(st.sel.id) : {};
    await loadLog(); st.flowLast = await S.session.get('asp_flowlast', null); st.payAt = await S.session.get('asp_payat', 0) || 0; st.payLink = (await S.session.get('asp_paylink')) || null; st.payDone = !!(await S.session.get('asp_paydone', 0)); st.payFail = !!(await S.session.get('asp_payfail', 0));
    { const u = await S.session.get('asp_upstate', null); st.upState = (u && st.sel && u.pid === st.sel.id) ? u.map : {}; }
    st.otp = st.sel ? await P.getOtp(st.sel.id) : '';
    const prev = st.license.status;
    st.license = await L.check();
    if (prev === 'active' && st.license.status === 'expired') {
      toast('License expired on ' + fmtDate(st.license.expiredAt) + '. Automation is locked.', 'err');
      notify('License expired', 'Automation is locked. Open the extension to activate a new key.');
      D.clearHighlights(); S.session.remove('asp_pending'); badge();
    }
  }
  const softRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(async () => { await refresh(); render(); }, 300); };

  /* ---------- views ---------- */
  function chipFor(l) {
    if (l.status === 'active') return ['green', l.lifetime ? 'Lifetime' : l.label + ' · ' + l.daysLeft + 'd left'];
    if (l.status === 'expired') return ['red', 'License expired'];
    if (l.status === 'revoked') return ['red', 'License not valid'];
    if (l.status === 'unverified') return ['orange', 'Verify license'];
    return ['orange', 'Not activated'];
  }
  function navFoot() {
    const l = st.license;
    let name = 'Not activated', sub = 'Enter a key to start', pct = 0;
    if (l.status === 'active') { name = l.label; pct = Math.round((l.progressLeft || 0) * 100); sub = l.lifetime ? 'Never expires' : l.daysLeft + ' day(s) left'; }
    else if (l.status === 'expired') { name = 'Expired'; sub = 'Since ' + fmtDate(l.expiredAt); }
    else if (l.status === 'revoked') { name = 'Not valid'; sub = 'See License tab'; }
    else if (l.status === 'unverified') { name = l.label || 'License'; sub = 'Needs online check'; }
    return '<div class="navfoot"><div class="k2">License</div><div class="lname">' + esc(name) + '</div><div class="bar"><i style="width:' + pct + '%"></i></div><div class="small muted">' + esc(sub) + '</div><div class="small muted" style="margin-top:6px;opacity:.7">v1.3.1</div></div>';
  }

  function getSteps() {
    const p = st.sel, ld = st.loginDet, sd = st.slotDocs || {}, nDocs = Object.keys(sd).length;
    return [
      { t: 'Profile', ok: !!p, s: p ? p.name + ' · ' + p.mobile : 'Add your first profile', go: 'profiles' },
      { t: 'Login', ok: !!(ld && ld.state === 'logged_in'), s: 'Send OTP, then verify', go: 'login' },
      { t: 'PDFs', ok: !!sd.primary, s: nDocs + ' of 4 files' + (sd.primary ? '' : ' · Primary missing'), go: 'docs' },
      { t: 'Slots', ok: !!st.bookedOk, s: st.slots.length ? st.slots.length + ' active date(s) found' : 'Find an active date', go: 'slots' }
    ];
  }
  const otpBadge = (id) => { const n = (st.otpCounts || {})[id] || 0; return '<span class="otpn' + (n ? '' : ' zero') + '" title="Successful logins (OTP verified) for this profile: ' + n + '">' + n + '</span>'; };
  function stripHtml() {
    const locked = st.license.status !== 'active', steps = getSteps(), nextI = steps.findIndex((x) => !x.ok);
    const av = (p) => { const t = st.allSlots && st.allSlots[p.id] && st.allSlots[p.id].primary && st.allSlots[p.id].primary.thumb; return t ? '<img class="pav" alt="" src="' + t + '">' : '<span class="pav ph">' + esc((p.name || '?').trim().charAt(0).toUpperCase()) + '</span>'; };
    const cur = st.sel;
    const ddBtn = '<button type="button" class="pdd-btn" data-act="pdd-toggle"' + (locked ? ' disabled' : '') + '>' + (cur ? av(cur) + '<span class="pdd-name">' + esc(cur.name) + '</span>' + (phSrv() ? '<span class="phd ' + (phLevel() === 'on' ? 'on' : 'off') + '" title="' + (phLevel() === 'on' ? 'Phone connected' : 'Phone not connected') + '"></span>' : '') + otpBadge(cur.id) : '<span class="pdd-name">No profiles yet</span>') + '<i>▾</i></button>';
    const ddList = st.pddOpen && st.profiles.length ? '<div class="pdd-list">' + st.profiles.map((p) => '<button type="button" class="pdd-item' + (p.id === st.selId ? ' sel' : '') + '" data-act="pdd-pick" data-id="' + p.id + '">' + av(p) + '<span class="pdd-name">' + esc(p.name) + '</span>' + otpBadge(p.id) + '</button>').join('') + '</div>' : '';
    const opts = '';
    const ms = steps.map((x, i) => '<button class="mstep ' + (x.ok ? 'ok' : i === nextI ? 'next' : '') + '" data-nav="' + x.go + '"' + (locked ? ' disabled' : '') + '><i>' + (x.ok ? '✓' : i + 1) + '</i>' + esc(x.t) + '</button>').join('<span class="mline"></span>');
    return '<div class="prow"><span class="plabel">Profile</span><div class="pdd" id="profileSel">' + ddBtn + ddList + '</div><button class="btn green sm plus" data-act="p-add" title="New profile"' + ((locked || st.child) ? ' disabled style="display:none"' : '') + '>＋</button>' + (st.sel ? '<button class="btn orange sm" data-act="flow-start" data-id="' + st.sel.id + '"' + (locked || otpLeft() > 0 ? ' disabled' : '') + '>⚡ Auto Slot</button><button class="ib schb' + (st.sch ? ' on' : '') + '" data-act="sch-toggle" title="Scheduled start (time for Auto Slot)"' + (locked ? ' disabled' : '') + '><svg class="pbi" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/><path d="M9 2h6"/></svg></button><button class="btn ghost sm" data-act="p-edit" data-id="' + st.sel.id + '"' + (locked ? ' disabled' : '') + '>Edit</button>' : '') + '</div><div class="msteps">' + ms + '</div>';
  }
  async function switchProfile(id) {
    const changed = !st.sel || st.sel.id !== id;
    await P.select(id); st.upMsg = null; st.upFields = []; st.otpMsg = null; st.fillMsg = null;
    if (changed) {                                           // another profile = a fresh start: unlock SEND OTP, drop a pending Auto Slot of the old profile
      st.otpLockUntil = 0; await S.session.remove(OTP_LOCK).then(() => { try { sessionStorage.removeItem('asp_otplk'); } catch (e) { /* mirror only */ } });
      const f = await S.session.get(FLOW_KEY); if (f && f.pid !== id) { await flowSet(null); st.flowMsg = ''; addLog('Profile changed – the pending Auto Slot of the old profile was cancelled.'); }
    }
    await refresh(); render(true);
  }
  function vDashboard() {
    const ld = st.loginDet, steps = getSteps(), nextI = steps.findIndex((x) => !x.ok), next = nextI < 0 ? null : steps[nextI];
    const cd = Math.max(0, Math.ceil((st.cdUntil - Date.now()) / 1000)), cur = st.slots.find((x) => x.id === st.slotSel), first = st.slots[0];
    const loginTxt = ld ? ({ logged_in: 'Logged in', logged_out: 'Not logged in', failed: 'Sign-in failed', unknown: 'Unknown' }[ld.state]) : 'Unknown';
    return '<div class="cta"><div><div class="big">' + (next ? 'Next: ' + esc(next.t) : 'All steps done') + '</div><div class="small muted">' + (next ? esc(next.s) : 'You are ready. Open Slots.') + '</div></div><button class="btn green" data-nav="' + (next ? next.go : 'slots') + '">' + (next ? 'Continue' : 'Open Slots') + '</button></div>'
      + flowCard(true) + autoCard()
      + '<div class="tiles"><div class="tile"><b>' + st.attempts + '</b><span>Attempts</span></div><div class="tile"><b>' + Object.keys(st.tried).length + '</b><span>Tried</span></div><div class="tile"><b>' + st.slots.length + '</b><span>Dates</span></div><div class="tile"><b>' + (cd ? cd + 's' : '—') + '</b><span>Next in</span></div></div>'
      + '<div class="card kvrows"><div class="r"><span>Selected date</span><b>' + (cur ? esc(cur.label) : '—') + '</b></div><div class="r"><span>Earliest active</span><b>' + (first ? esc(first.label) : '—') + '</b></div><div class="r"><span>Page</span><b>' + esc(PAGE_LABEL[st.page] || 'Other page') + '</b></div><div class="r"><span>Login</span><b>' + esc(loginTxt) + '</b></div><div class="r"><span>Auto-assist</span><b>' + (st.settings.autoAssist ? 'ON' : 'OFF') + '</b></div></div>'
      + '<div class="card"><h3 style="display:flex;justify-content:space-between;align-items:center;gap:8px">Activity <button class="btn sm" data-act="log-copy">⧉ Copy log</button></h3><div class="log">' + (st.log.length ? st.log.map((x) => '<div><time>' + esc((x.d && x.d !== new Date().toLocaleDateString() ? x.d + ' ' : '') + x.t) + '</time>' + esc(x.msg) + '</div>').join('') : '<span class="muted">Nothing yet. Actions and website responses appear here (never passwords or OTPs).</span>') + '</div></div>';
  }

  function pdfChips(p) {
    const sd = (st.allSlots && st.allSlots[p.id]) || {}, ks = P.SLOTS.filter((k) => sd[k]);
    if (!ks.length) return '<div class="small muted" style="margin:0 0 8px">No PDF files yet.</div>';
    return '<div class="pchips">' + ks.map((k) => { const d = sd[k]; return '<div class="pchip">' + (d.thumb ? '<img src="' + d.thumb + '" alt="">' : '<span class="ph">PDF</span>') + '<div><b>' + esc(P.SLOT_LABELS[k]) + '</b><span>' + (d.given ? esc(d.given) : '<i>name not found</i>') + '</span></div></div>'; }).join('') + '</div>';
  }
  function profileCard(p) {
    const shown = st.reveal.has(p.id), isSel = p.id === st.selId;
    return '<div class="pcard clickable' + (isSel ? ' sel' : '') + '" data-pid="' + p.id + '" title="' + (isSel ? 'Active profile' : 'Click to make this profile active') + '">'
      + '<div class="phd"><div class="pname"><span class="nm">' + esc(p.name) + '</span>' + otpBadge(p.id) + '<span class="pbadge"><span class="dot ' + (STATUS_COLOR[p.status] || '') + '"></span>' + esc(P.STATUSES[p.status] || p.status) + '</span></div><span class="prt"><span class="pact ' + (isSel ? 'on' : 'off') + '"><i></i>' + (isSel ? 'ACTIVE' : 'INACTIVE') + '</span><span class="small muted">' + (st.docCounts[p.id] || 0) + ' PDF(s)</span></span></div>'
      + '<div class="pair"><div class="kv"><div><span class="k">Mobile number</span><code>' + esc(p.mobile) + '</code></div></div>'
      + '<div class="kv"><div><span class="k">Password</span><code>' + (p.password ? (shown ? esc(p.password) : '••••••••••') : '<span class="muted">not saved</span>') + '</code></div>' + (p.password ? '<button class="btn ghost sm" data-act="p-pw" data-id="' + p.id + '">' + (shown ? 'Hide' : 'Show') + '</button>' : '') + '</div></div>'
      + pdfChips(p)
      + '<div class="acts"><button class="btn orange sm" data-act="flow-start" data-id="' + p.id + '">⚡ Auto Slot</button>' + (isSel ? '<button class="btn green sm" disabled>Selected</button>' : '<button class="btn cyan sm" data-act="p-sel" data-id="' + p.id + '">Select</button>')
      + '<button class="btn ghost sm" data-act="p-edit" data-id="' + p.id + '">Edit</button><button class="btn purple sm" data-act="p-otp" data-id="' + p.id + '">OTP</button><button class="btn red sm" data-act="p-del" data-id="' + p.id + '">Delete</button></div></div>';
  }
  const FLOW_STEPS = [['otp', '1 · Send OTP to the phone'], ['enter', '2 · You type the OTP'], ['verify', '3 · Verify, close pop-ups, Take Your Appointment → Next Step'], ['upload', '4 · Upload PDFs (Primary first)'], ['centre', '5 · Confirm information → IVAC center → Confirm'], ['slots', '6 · Auto date + Booking'], ['pay', '7 · Payment (you pay; status turns green)']];
  const FLOW_UI = [['📲', 'Send OTP', 'Request the code on the phone'], ['⌨️', 'Type the OTP', 'You enter it manually'], ['🛡️', 'Verify', 'Close pop-ups → Take Appointment → Next'], ['📄', 'Upload PDFs', 'Primary first, then File 1 · 2 · 3'], ['🏢', 'IVAC center', 'Confirm info → center → Confirm'], ['📅', 'Date + Booking', 'Auto date scan, then Continue'], ['💳', 'Payment', 'You pay – turns green when paid']];
  const fPopped = new Set();                           // steps whose “OK” has already played its pop-in
  function flowSteps(cur, f) {
    const paused = !!(f && f.paused);
    if (!f) fPopped.clear();
    return '<div class="fsteps">' + FLOW_UI.map((x, i) => {
      const pk = paused && f.pick === i, cls = pk ? 'pick' : i < cur ? 'done' : i === cur ? 'now' : 'todo';
      const dot = pk ? '➜' : i < cur ? '✓' : i === cur ? x[0] : String(i + 1);
      const stat = pk ? 'GO' : i < cur ? 'OK' : i === cur ? (paused ? 'PAUSE' : 'RUN') : '--';
      let pop = ''; if (i < cur && !fPopped.has(i)) { fPopped.add(i); pop = ' pop'; }
      return '<div class="fstep ' + cls + pop + (paused ? ' flowpick' : ' flowgo') + '" title="' + (i === FLOW_UI.length - 1 ? 'Open the Payment tab' : 'Click to ' + (f ? 'continue from' : 'start from') + ' this step') + '" data-act="' + (i === FLOW_UI.length - 1 ? 'go-pay' : (!f || f.last ? 'flow-from' : paused ? 'flow-pick' : 'flow-jump')) + '" data-i="' + i + '" style="--i:' + i + '"><span class="fdot">' + dot + '</span><span class="ftx"><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></span><em class="fst">' + stat + '</em></div>';
    }).join('') + '</div>';
  }
  const isPaySuccess = () => { try { return /payment\s+(is\s+)?successful|payment\s+(has\s+been\s+)?(completed|received)\s+successfully/i.test(document.body ? document.body.innerText || '' : '') || /\/payment[-_/]?(success|successful|complete|completed)(\/|$|\?)/i.test(location.pathname); } catch (e) { return false; } };
  const isPayFail = () => { try { return /payment\s+(has\s+)?failed|payment\s+(was\s+|is\s+)?unsuccessful|payment\s+(was\s+|is\s+|has\s+been\s+)?cancell?ed/i.test(document.body ? document.body.innerText || '' : '') || /\/payment[-_/]?(fail|failed|failure|cancel|cancelled)(\/|$|\?)/i.test(location.pathname); } catch (e) { return false; } };
  function pageStepIdx() {                                    // which Auto Slot step the OPEN page belongs to (works after a hand-made verify too); -1 = none
    try {
      if (st.payDone || isPaySuccess()) return FLOW_UI.length;
      if (ASP.Booking.isPayment()) return 6;
      if (onBookingPage()) return 5;
      if (onCentrePage()) return 4;
      if (onUploadPage()) return 3;
    } catch (e) { /* ignore */ }
    return -1;
  }
  function flowCard(always) {
    const f = st.flow; if (!f && !always) return '';
    const order = { start: 0, otp: 0, enter: 1, verify: 2, appt: 2, nextstep: 2, upload: 3, uploading: 3, next1: 4, centre: 4, slots: 5 }, cur = !f ? -1 : (order[f.step] === undefined ? 0 : order[f.step]);
    const pct = Math.round((Math.max(cur, 0) / FLOW_UI.length) * 100);
    if (!f && st.flowLast) {                                                    // the date scan runs after the flow hands over – keep the status until the payment step
      const l = Object.assign({}, st.flowLast); if (l.done && st.payDone) l.cur = FLOW_UI.length;
      return '<div class="card flowc run' + (l.done ? ' fdone' : '') + '"><div class="fhead"><div class="ftitle"><span class="fbolt">' + (l.done ? '✓' : '⚡') + '</span><div><h3>' + (l.done ? (st.payDone ? 'All done – payment successful' : st.payFail ? 'Payment failed' : 'Auto Slot done') : 'Auto Slot running') + '</h3><div class="fsub">' + (l.done ? (st.payDone ? 'Every step finished' : st.payFail ? 'Step 7 · Payment failed – pay again' : 'Date booked · go to the payment page') : 'Step ' + (l.cur + 1) + ' of ' + FLOW_UI.length + ' · ' + esc(FLOW_UI[Math.min(l.cur, FLOW_UI.length - 1)][1])) + '</div></div></div><button class="btn red sm" data-act="flow-last-clear">' + (l.done ? 'Close' : 'Stop') + '</button></div>'
        + flowSteps(l.cur, { last: true }) + '<div class="fnote">' + (l.done ? (st.payDone ? 'Payment successful ✓ – all work is finished.' : 'Payment page reached – pay now; this turns green after “Payment Successful”.') : (st.auto || st.cycle ? 'Scanning dates and booking… this status stays until the payment page.' : 'Waiting on the date page…')) + '</div></div>';
    }
    if (!f) {                                                                   // idle: the steps stay visible on Home
      const locked = st.license.status !== 'active', pg = pageStepIdx();
      if (pg >= 3) return '<div class="card flowc run' + (pg >= FLOW_UI.length ? ' fdone' : '') + '"><div class="fhead"><div class="ftitle"><span class="fbolt">' + (pg >= FLOW_UI.length ? '✓' : '⚡') + '</span><div><h3>' + (pg >= FLOW_UI.length ? 'All done – payment successful' : 'Auto Slot') + '</h3><div class="fsub">' + (pg >= FLOW_UI.length ? 'Every step finished' : 'Step ' + (pg + 1) + ' of ' + FLOW_UI.length + ' · ' + esc(FLOW_UI[pg][1]) + ' · from the open page') + '</div></div></div><button class="btn orange sm fstart" data-act="flow-start" data-id="' + (st.selId || '') + '"' + (locked || !st.selId ? ' disabled' : '') + '>▶ Start</button></div>' + flowSteps(pg, { last: true }) + '</div>';
      return '<div class="card flowc idle"><div class="fhead"><div class="ftitle"><span class="fbolt">⚡</span><div><h3>Auto Slot</h3><div class="fsub">7 steps · one tap</div></div></div><button class="btn orange sm fstart" data-act="flow-start" data-id="' + (st.selId || '') + '"' + (locked || !st.selId ? ' disabled' : '') + '>▶ Start</button></div>'
        + flowSteps(-1, null) + '<div class="fnote">Ready – press Start (uses the selected profile).</div></div>';
    }
    return '<div class="card flowc run' + (f.paused ? ' paused' : '') + '"><div class="fhead"><div class="ftitle"><span class="fbolt">' + (f.paused ? '❚❚' : '⚡') + '</span><div><h3>' + (f.paused ? 'Auto Slot paused' : 'Auto Slot running') + '</h3><div class="fsub">Step ' + (cur + 1) + ' of ' + FLOW_UI.length + ' · ' + esc(FLOW_UI[cur][1]) + '</div></div></div><span class="row" style="gap:6px">' + (f.paused ? '<button class="btn green sm" data-act="flow-resume">▶ Resume</button>' : '<button class="btn orange sm" data-act="flow-pause">❚❚ Pause</button>') + '<button class="btn red sm" data-act="flow-stop">Stop</button></span></div>'
      + '<div class="fbar"><i style="width:' + Math.max(pct, 4) + '%"></i></div>'
      + (f.paused ? '<div class="fnote">Paused – click any step to continue from there, then press Resume.</div>' : '')
      + flowSteps(cur, f)
      + ((((f.step === 'uploading' || (f.paused && f.pick === 3)) && st.upMsg && st.upMsg.text) ? st.upMsg.text : st.flowMsg) ? '<div class="fmsg">' + esc(((f.step === 'uploading' || (f.paused && f.pick === 3)) && st.upMsg && st.upMsg.text) ? st.upMsg.text : st.flowMsg) + '</div>' : '') + '</div>';
  }
  const oneClickCard = () => { const n = st.profiles.filter((x) => x.chromeDir).length; return '<div class="card"><h3>ALL PROFILE LOG-IN</h3><p class="small muted" style="margin:0 0 8px">Opens one Chrome window per profile (each in its own Chrome folder) and starts Auto Slot in each. Set the Chrome folder in every profile (Edit). ' + n + ' of ' + st.profiles.length + ' profile(s) have a folder.</p><div class="row"><button class="btn green" data-act="oc-open"' + (n ? '' : ' disabled') + '>▶ Open all Chrome windows</button><button class="btn ghost sm" data-act="oc-install">Install launcher (once)</button></div></div>'; };
  const vProfiles = () => '<div class="phead"><div><h2>Profiles & PDFs</h2><p class="lead">Unlimited profiles, each with its own PDF group.</p></div>' + (st.child ? '' : '<button class="btn purple sm" data-act="p-add">+ New profile</button>') + '</div>'
    + (st.child ? '' : oneClickCard())
    // (the “All profile log-in” card and the password note are hidden)
    + (st.profiles.length ? st.profiles.map(profileCard).join('') : '<div class="card"><div class="big">No profiles yet</div><p class="muted">Add your first profile to start. There is no limit.</p>' + (st.child ? '' : '<button class="btn purple" data-act="p-add">+ New profile</button>') + '</div>');

  const noProfile = () => '<div class="card warn">Select or create a profile first (Profiles & PDFs → Add New Profile).</div>';
  function chk(ok, txt) { return '<span class="badge ' + (ok ? 'green' : 'orange') + '">' + (ok ? '✓ ' : '• ') + esc(txt) + '</span>'; }
  function netRows(re) {
    const rows = (st.net || []).filter((n) => re.test(n.url)).slice(0, 4);
    return rows.length ? rows.map((n) => '<div class="small"><span class="badge ' + (n.ok ? 'green' : 'orange') + '">HTTP ' + n.status + '</span> ' + esc(n.method + ' ' + n.url.replace(/^https?:\/\/[^/]+/, '')) + (n.message ? ' — ' + esc(n.message) : '') + '</div>').join('') : '<div class="small muted">No matching website responses seen yet.</div>';
  }
  function vLogin() {
    return vLoginMain();
  }
  function vLoginMain() {
    const p = st.sel; if (!p) return '<h2>Login & OTP</h2>' + noProfile();
    const sc = st.loginScan, ld = st.loginDet;
    return '<h2 style="margin:0 0 6px">Login & OTP</h2>'
      + '<div class="card"><div class="step"><div class="n">1</div><div class="stack"><div class="row sp otp1"><h3>Send the OTP</h3><div class="row">'
      + '<button class="btn purple" data-act="login-send" id="sendOtpBtn"' + (otpLeft() > 0 ? ' disabled' : '') + '>' + (otpLeft() > 0 ? 'SEND OTP · ' + fmtLeft(otpLeft()) : 'SEND OTP') + '</button><button class="btn ghost sm" data-act="otp-unlock" id="otpUnlockBtn" title="Stop the timer and make SEND OTP active again"' + (otpLeft() > 0 ? '' : ' style="display:none"') + '>✕ Stop timer</button></div></div>'
      + (st.fillMsg ? '<div class="card ' + (st.fillMsg.ok ? 'ok' : 'warn') + ' small" style="margin:0">' + esc(st.fillMsg.text) + '</div>' : '') + '</div></div></div>'
      + '<div class="card"><div class="step"><div class="n">2</div><div class="stack"><h3>Enter the OTP</h3>'
      + '<div class="row"><label class="f" style="max-width:240px"><span class="lbl0">OTP</span><input type="text" id="otpInput" inputmode="numeric" autocomplete="off" value="' + esc(st.otp) + '" placeholder="Enter OTP"></label><button class="btn cyan" data-act="login-otp" style="align-self:flex-end">VERIFY OTP</button><button class="btn ghost" data-act="otp-clear" style="align-self:flex-end">Clear OTP</button></div>'
      + (st.otpMsg ? '<div class="card ' + (st.otpMsg.ok ? 'ok' : 'warn') + ' small" style="margin:0">' + esc(st.otpMsg.text) + '</div>' : '') + '</div></div></div>'
      + phoneCard()
      + '</div>';
  }

  const UPLBL = (u) => (u === 'ok' ? '✓ UPLOADED' : u === 'run' ? '⬆ UPLOADING…' : u === 'retry' ? '⟳ RETRYING' : '⏳ WAITING');
  function upSummary(bySlot) {
    const m = st.upState || {}, ks = P.SLOTS.filter((k) => bySlot[k] && m[k]);
    if (!ks.length) return '';
    const by = (s) => ks.filter((k) => m[k] === s).map((k) => P.SLOT_LABELS[k]);
    const ok = by('ok'), run = by('run').concat(by('retry')), wait = by('pend');
    const chip = (cls, ic, t, l) => '<span class="upc ' + cls + '" title="' + esc(t + ': ' + (l.length ? l.join(', ') : '—')) + '">' + ic + ' ' + l.length + '</span>';
    return '<div class="card upsum one"><b class="upt">UPLOAD</b>' + chip('ok', '✓', 'Uploaded', ok) + chip('run', '⬆', 'Uploading now', run) + chip('pend', '⏳', 'Waiting', wait)
      + '<span class="upbar"><i style="width:' + Math.round(100 * ok.length / ks.length) + '%"></i></span><span class="upst ' + (ok.length === ks.length ? 'ok' : 'run') + '">' + ok.length + '/' + ks.length + '</span></div>';
  }
  function vDocs() {
    const p = st.sel; if (!p) return '<h2>PDF Upload</h2>' + noProfile();
    const max = st.settings.maxFileMB;
    const bySlot = st.slotDocs || {};
    const cards = P.SLOTS.map((k) => {
      const d = bySlot[k], us = d && (st.upState || {})[k];
      return '<div class="pcard dcard' + (d && d.locked ? ' locked' : '') + (us ? ' up-' + us : '') + '"' + (d ? ' draggable="true" data-docid="' + d.id + '" title="Drag this card onto the website\'s upload page to upload this file"' : '') + '><div class="row sp"><span class="nm">' + esc(P.SLOT_LABELS[k]) + (d ? ' <span class="given" title="Given Name (As in Passport) read from the PDF">' + (d.given ? '· ' + esc(d.given) : '· <i>name not found</i>') + '</span>' : '') + '</span>' + (d ? (us ? '<span class="upst ' + us + '">' + UPLBL(us) + '</span>' : '<span class="badge ' + (d.locked ? 'cyan' : 'green') + '">' + (d.locked ? 'in use' : 'ACTIVE') + '</span>') : '<span class="badge orange">empty</span>') + '</div>'
        + (d ? '<div class="dfile">' + (d.thumb ? '<img class="thumb" alt="Image inside the PDF" src="' + d.thumb + '">' : '<div class="thumb none">PDF</div>') + '<div class="kv"><div><span class="k">' + fmtSize(d.size) + '</span><code>' + esc(d.name) + '</code></div></div></div>' : '<div class="small muted">No PDF chosen.</div>')
        + '<div class="row dbtns"><button class="btn ' + (d ? 'ghost' : 'purple') + ' sm" data-act="slot-set" data-slot="' + k + '">' + (d ? 'Replace' : '+ Choose PDF') + '</button>' + (d ? '<button class="btn red sm" data-act="slot-remove" data-id="' + d.id + '">Remove</button><button class="btn ' + (d.locked ? 'green uselock' : 'cyan') + ' sm" data-act="slot-use" data-id="' + d.id + '" title="' + (d.locked ? 'Locked: automatic upload skips this file. Click to unlock.' : 'Upload this file to the open upload page now (it is then locked). You can also drag the card onto the page.') + '">' + (d.locked ? '🔒 USE' : 'USE') + '</button>' : '') + '</div></div>';
    }).join('');
    const filled = P.SLOTS.filter((k) => bySlot[k]);
    const opt = (f, i) => (f.multiple ? '<option value="all">All documents</option>' : '') + P.SLOTS.filter((k) => bySlot[k]).map((k) => '<option value="' + bySlot[k].id + '"' + (!f.multiple && P.SLOTS.indexOf(k) === i ? ' selected' : '') + '>' + esc(P.SLOT_LABELS[k] + ' – ' + bySlot[k].name) + '</option>').join('');
    const fields = st.upFields.length
      ? st.upFields.map((f, i) => '<tr><td>' + esc(f.label) + '<div class="small muted">accepts ' + esc(f.accept || 'any') + (f.multiple ? ' · multiple' : ' · single') + (f.current.length ? ' · now: ' + esc(f.current.join(', ')) : '') + '</div></td><td><select class="sel" id="upDoc_' + i + '">' + opt(f, i) + '</select></td><td><button class="btn green sm" data-act="up-attach" data-i="' + i + '">Attach</button></td></tr>').join('')
      : '<tr><td colspan="3" class="muted">No upload fields scanned yet. Open the website\'s upload page, then press “Scan upload fields”.</td></tr>';
    const u = ASP.Upload.state.last;
    return '<h2>PDF Upload</h2><p class="lead">Only <b>' + esc(p.name) + '</b>\'s files are uploaded: Primary file, then File 1, 2, 3.</p>'
      + upSummary(bySlot)
      + '<div class="autorow"><button class="btn green bigbtn" data-act="up-upload">' + icon('upload') + ' Upload</button><div class="small muted">' + (onUploadPage() ? 'Attaches Primary, then File 1, 2, 3 and presses the website\'s Upload button.' : 'Opens appointment.ivacbd.com/appointment/file-upload and uploads Primary, then File 1, 2, 3.') + '</div></div>'
      + '<div class="grid grid2">' + cards + '</div><div class="small muted" style="margin:-4px 0 12px">PDF only · max ' + max + ' MB each (change in Settings) · stored locally in this browser · ' + filled.length + ' of 4 slots used.</div>'
      + '<div class="card"><h3>Website upload response</h3>' + (u ? '<span class="badge ' + (u.ok ? 'green' : 'orange') + '">HTTP ' + u.status + '</span> <span class="small">' + esc(u.message || (u.ok ? 'Request accepted by the website.' : 'Request rejected by the website.')) + '</span>' : '<span class="small muted">Nothing yet. After you click the website\'s own Upload button, its response is shown here. Success is only reported from that response.</span>') + '</div>';
  }
  
  const shortDate = (d) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const payReady = () => !!(ASP.Booking && ASP.Booking.isPayment && ASP.Booking.isPayment());   // the copy-link button is for the real payment page only
  const payLink = () => (st.payLink && st.payLink.url) || '';
  function readPayTimer() { try { const t = document.body ? document.body.innerText || '' : ''; const m = /time\s+remaining[\s\S]{0,40}?(\d{1,2}):(\d{2})/i.exec(t); return m ? (+m[1]) * 60 + (+m[2]) : null; } catch (e) { return null; } }
  const fmtPay = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  function payTimerHtml() {
    if (st.payDone || st.payFail) return '';
    const l = st.payLeft; const lk = st.payLink;
    let h = '<div class="card paytimer" id="payTimerCard"><div class="row sp"><h3>Payment page timer</h3><span class="upst ' + (l != null && l <= 60 ? 'bad' : 'pend') + '" id="payTimerVal">' + (l != null ? fmtPay(l) : '--:--') + '</span></div>';
    h += '<div class="small muted" id="payTimerTxt">' + (l == null ? (lk ? 'Not on the payment page now. The website timer is about 5 minutes and runs on the server.' : 'Shown while the payment page is open.') : (l <= 0 ? 'Time is over – the link may be expired. Reserve the slot again if the page says so.' : 'Time left on the website. A sound + notification comes at 1:00 left.')) + '</div>';
    if (lk) h += '<div class="small muted" style="margin-top:6px">Saved link (' + new Date(lk.at).toLocaleTimeString() + '): <span style="word-break:break-all">' + esc(lk.url.replace(/^https?:\/\//, '').slice(0, 60)) + '</span><br>If you got logged out: log in first, then open the copied link in a new tab quickly. If the site says expired, a new slot must be reserved.</div>';
    return h + '</div>';
  }
  function payOptionsReady() { const t = document.body ? document.body.innerText || '' : ''; return !!(ASP.DOM.findButtons(/pay\s*now|proceed\s*to\s*pay|make\s*payment|continue\s*payment|pay\s*with/i)[0] || /pay\s+with\s+\w+|dgepay|bkash|nagad|rocket|mobile\s+banking/i.test(t)); }   // NOT “payment method …”: the website's scrolling banner says “keep your payment method ready” on every page
  function payNotifyTick() {
    if (st.payAlertPending) { if (payOptionsReady() || (ASP.Booking.isPayment() && Date.now() - st.payAlertPending > 20000)) showPayAlert(true); else if (Date.now() - st.payAlertPending > 180000) st.payAlertPending = 0; }                                    // the “Payment required” alert comes when the payment options are on the page, not already when the address changes
    if (!st.payNotifyPending) return;
    if (st.payNotifyPending !== location.pathname) { st.payNotifyPending = null; return; }
    if (!payOptionsReady() && Date.now() - (st.payNotifyAt0 || (st.payNotifyAt0 = Date.now())) < 25000) return;
    st.payNotifyPending = null; st.payNotifyAt0 = 0;
    toast('Payment required. Automation stopped – complete payment manually.', 'warn'); notify('Payment required', 'Booking automation stopped. Complete payment manually on the website.');
  }
  let dateAutoBusy = false;
  async function dateAutoTick() {                               // the date page is open: Auto Date Select starts by itself (even when the step flow already ended), unless you stopped it
    if (dateAutoBusy) return; dateAutoBusy = true;
    try {
      if (st.auto || !/(^|\.)appointment\.ivacbd\.com$/i.test(location.hostname) || onUploadPage()) return;
      if (!st.license || st.license.status !== 'active' || ASP.Booking.isPayment()) return;
      if (Date.now() - (st.autoUserStopAt || 0) < 600000 || Date.now() - (st.autoEndAt || 0) < 8000) return;
      if (ASP.Booking.status().locked) return;
      const f = await S.session.get(FLOW_KEY, null); if (f && f.paused) return;
      if (!onBookingPage()) return;
      if (f) { f.step = 'slots'; await flowSet(f); await flowSet(null); st.flowMsg = ''; }
      addLog('The date page is open – starting Auto Date Select.'); render(true); autoStart();
    } finally { dateAutoBusy = false; }
  }
  async function payTimerTick() {
    if (ASP.Booking && ASP.Booking.isPayment && ASP.Booking.isPayment() && !st.payDone && !st.payFail) {
      const u = location.href;
      if (st.payNavUrl !== u) { st.payNavUrl = u; st.section = 'payment'; setHidden(false); render(true); }   // the payment page opened → the panel jumps to the Payment tab
      if (!st.payLink || st.payLink.url !== u) { st.payLink = { url: u, at: Date.now() }; S.session.set('asp_paylink', st.payLink); if (st.section === 'payment') render(true); }
      const l = readPayTimer();
      if (l != null) {
        const prev = st.payLeft; st.payLeft = l;
        if (l <= 60 && l > 0 && !st.payWarn1) { st.payWarn1 = true; try { speak('need', 2); } catch (e) {} notify('Payment time almost over', 'Less than 1 minute left on the payment page.'); toast('Payment time: under 1 minute!', 'warn'); }
        if (l <= 0 && !st.payWarn0) { st.payWarn0 = true; notify('Payment time over', 'The 5 minute timer ended. The link may be expired.'); toast('Payment timer ended.', 'err'); }
        if (l > 90) { st.payWarn1 = false; st.payWarn0 = false; }
        const v = root.getElementById('payTimerVal'); if (v) { v.textContent = fmtPay(l); v.className = 'upst ' + (l <= 60 ? 'bad' : 'pend'); }
        if (prev == null && st.section === 'payment') render(true);
      }
    } else if (st.payLeft != null) { st.payLeft = null; if (st.section === 'payment') render(true); }
  }
  const payTxt = () => (st.payDone ? '✓ Payment Successful' : st.payFail ? '✕ Payment Failed' : payReady() ? 'Payment page reached – waiting for your payment.' : 'No payment yet.');
  const vPayment = () => '<div class="phead"><div><h2>Payment</h2><p class="lead">You pay by yourself on the website. Here: the link of the payment page and the payment status.</p></div></div>'
    + payCopyBox() + payTimerHtml()
    + '<div class="card paystat' + (st.payDone ? ' ok' : st.payFail ? ' fail' : '') + '"><div class="row sp"><h3>Status</h3><span class="upst ' + (st.payDone ? 'ok' : 'pend') + '">' + (st.payDone ? 'PAID' : st.payFail ? 'FAILED' : payReady() ? 'WAITING' : '--') + '</span></div>'
    + '<div class="paystx ' + (st.payDone ? 'ok' : st.payFail ? 'fail' : '') + '">' + payTxt() + '</div>'
    + '<div class="small muted">Turns green on “Payment Successful” and red on “Payment Failed”, when the website shows it (after you return from the payment gateway).</div></div>';
  async function paySuccessTick() {
    try { /* verdict recorded by the DGePay gateway page (dgepay.js) */
      const d = !!(await S.session.get('asp_paydone')), f = !!(await S.session.get('asp_payfail'));
      if (d && !st.payDone) { st.payDone = true; st.payFail = false; markFlowDone().catch(() => {}); addLog('Payment Successful (DGePay).'); toast('Payment Successful ✓', 'ok'); notify('Payment Successful', 'DGePay shows your payment is successful.'); render(true); return; }
      if (f && !d && !st.payFail && !st.payDone) { st.payFail = true; addLog('Payment Failed (DGePay).'); toast('Payment Failed ✕', 'err'); notify('Payment Failed', 'DGePay shows your payment failed.'); render(true); return; }
      if (!d && !f && (st.payDone || st.payFail) && !isPaySuccess() && !isPayFail()) { st.payDone = false; st.payFail = false; render(true); }
    } catch (e) {}
    if (st.payDone) return;
    if (isPaySuccess()) {
      st.payDone = true; st.payFail = false; await S.session.set('asp_paydone', Date.now()); S.session.remove('asp_payfail'); markFlowDone().catch(() => {});
      addLog('Payment Successful detected – all steps finished.'); toast('Payment Successful ✓', 'ok'); notify('Payment Successful', 'The website shows your payment is successful.'); render(true); return;
    }
    if (!st.payFail && isPayFail()) {
      st.payFail = true; await S.session.set('asp_payfail', Date.now());
      addLog('Payment Failed detected.'); toast('Payment Failed ✕', 'err'); notify('Payment Failed', 'The website shows your payment failed.'); render(true);
    }
  }
  function payCopyBox() {
    const on = payReady() || !!payLink();
    return '<div class="card paybox' + (on ? ' on' : '') + '"><button class="paycopy2' + (on ? '' : ' off') + '" data-act="pay-copy" type="button"' + (on ? '' : ' disabled') + '>📋 Copy Payment Page Link</button>'
      + '<div class="small muted" style="margin-top:6px">' + (on ? 'Next page reached – the link of this page can be copied now.' : 'Inactive – becomes active after “Continue Booking” opens the next page (you also get a notification and the payment sound).') + '</div></div>';
  }
  function vSlots() {
    const p = st.sel; if (!p) return '<h2>Slots</h2>' + noProfile();
    const f = st.form, bs = ASP.Booking.status(), first = st.slots[0];
    const cd = Math.max(0, Math.ceil((st.cdUntil - Date.now()) / 1000));
    const cur = st.slots.find((x) => x.id === st.slotSel);
    const runningA = st.auto, cdTop = Math.max(0, Math.ceil((st.cdUntil - Date.now()) / 1000));
    const autoTop = '<div class="autotop">' + (runningA ? '<button class="btn red" data-act="cycle-stop"><span class="adl"><span class="adt stopt"><b>■ STOP AUTO DATE SELECT</b><small>Running · next date in the countdown below</small></span></span></button>' : '<button class="btn green" data-act="auto-run"><span class="adl"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M8.5 14.5l2.3 2.3 4.7-4.7"/></svg><span class="adt"><b>AUTO DATE</b><b>SELECT</b></span></span></button>')
      + '<div class="dgt' + (runningA ? ' on' : '') + '"><div class="dled"><i></i>' + (runningA ? 'RUNNING' : 'IDLE') + '</div><div class="dcell"><small>NEXT IN</small><b id="cdText">' + (runningA ? String(cdTop).padStart(2, '0') + 's' : '--') + '</b></div><div class="dcell"><small>CLICKS</small><b id="cntText">' + String(st.attempts).padStart(3, '0') + '</b></div></div></div>';
    const scanSet = ASP.Booking.parseDateList(st.sel && st.sel.scanDates).set;
    const chips = st.slots.length ? st.slots.map((x) => '<div class="dwrap">' + ('<button class="dchip' + (st.slotSel === x.id ? ' on' : '') + (st.tried[x.id] ? ' tried' : '') + '" data-act="slot-select" data-id="' + x.id + '"><b>' + esc(shortDate(x.date)) + '</b><span>' + (st.tried[x.id] ? 'Tried' : x === first ? 'Earliest' : 'Active') + '</span></button>') + '<button class="dstar' + (scanSet.has(x.iso) ? ' on' : '') + '" data-act="scan-toggle" data-id="' + x.iso + '" title="Add / remove from SCAN DATE LIST">' + (scanSet.has(x.iso) ? '★' : '☆') + '</button></div>').join('') : '<div class="muted">No active dates found yet. Open the appointment page, then press Find dates.</div>';
    const canTry = !bs.busy && !bs.locked && !!bs.button && !cd;
    const fieldRows = f ? f.fields.filter((x) => x.type !== 'file').map((x) => '<tr><td>' + esc(x.label || '(unlabelled)') + '</td><td>' + esc(x.type) + '</td><td>' + (x.filled ? '<span class="badge green">has value</span>' : '<span class="badge orange">empty</span>') + '</td></tr>').join('') : '';
    const selRows = f ? f.selects.map((x, i) => '<tr><td>' + esc(x.label || '(unlabelled)') + (x.kind !== 'select' ? ' <span class="badge cyan">' + x.kind + '</span>' : '') + '</td><td><select class="sel" id="formSel_' + i + '">' + x.options.map((o) => '<option value="' + o.i + '"' + (o.i === x.current ? ' selected' : '') + (o.disabled ? ' disabled' : '') + '>' + esc(o.text) + '</option>').join('') + '</select></td><td><button class="btn green sm" data-act="form-apply" data-i="' + i + '">Apply</button></td></tr>').join('') : '';
    return '<div class="row sp"><div><h2>Slots</h2><p class="lead">Pick a date and press Try. After each answer the next date is selected for you.</p></div>'
      + '<label class="tog"><input type="checkbox" id="autoAssistToggle"' + (st.settings.autoAssist ? ' checked' : '') + '><span>Auto-select earliest: <b>' + (st.settings.autoAssist ? 'ON' : 'OFF') + '</b></span></label></div>' + autoTop
      + (function () { const bw = !!(st.sel && st.sel.rotation === 'backward'), k = bw ? 'backward' : 'forward'; return '<div class="psec c5 rotbox slotrot ' + (bw ? 'bwd' : 'fwd') + '" style="margin:6px 0"><div class="psl"><i></i>ROTATION</div><div class="rotrow"><span class="rotic">' + ROT_ICON[k] + '</span><select class="sel" id="slotRot"><option value="forward"' + (bw ? '' : ' selected') + '>⏩ Forward · first → last</option><option value="backward"' + (bw ? ' selected' : '') + '>⏪ Backward · last → first</option></select></div><div class="rotlcd">' + ROT_LCD[k] + '</div></div>'; })()
      + '<div class="card"><div class="row sp"><h3>1 · Active dates</h3><button class="btn green sm" data-act="slot-scan">Find dates</button></div><div class="dchips">' + chips + '</div>'
        + '<div class="scanrow"><div class="small"><b>SCAN DATE LIST:</b> ' + (scanSet.size ? esc((st.sel.scanDates || '')) + ' <span class="muted">· only these dates are scanned</span>' : '<span class="muted">empty · every active date is scanned</span>') + '</div><div class="row"><button class="btn ghost sm" data-act="scan-pick">📅 Choose dates</button>' + (scanSet.size ? '<button class="btn ghost sm" data-act="scan-clear">Clear</button>' : '') + '</div></div></div>'
      + '<div class="card ' + (st.cycle ? 'ok' : '') + '"><div class="row sp"><div><h3>2 · Try this date</h3><div class="small muted">Selected: <b>' + (cur ? esc(cur.label) : 'none') + '</b> · Button on the website: <b>' + esc(bs.button || 'not found on this page') + '</b>' + (bs.locked ? ' · <span class="badge orange">stopped: ' + esc(bs.locked) + '</span>' : '') + '</div></div>'
      + '' + '</div>'
      + '<div class="row" style="margin-top:10px"><button class="btn orange bigbtn" data-act="try-date"' + (canTry ? '' : ' disabled') + '>' + (bs.busy ? 'Waiting for website…' : cd ? 'Wait ' + cd + 's' : 'Try this date now') + '</button>' + (st.cycle && !st.auto ? '<button class="btn red" data-act="cycle-stop">Stop</button>' : '') + '<button class="btn ghost" data-act="book-hl">Show website button</button></div>'
      + (st.cycleMsg ? '<div class="small" style="margin-top:8px">' + esc(st.cycleMsg) + '</div>' : '')
      + (st.bookMsg ? '<div class="card ' + (st.bookMsg.ok ? 'ok' : st.bookMsg.pay ? 'warn' : 'err') + ' small" style="margin:10px 0 0">' + esc(st.bookMsg.text) + '</div>' : '')
      + '<div class="small muted" style="margin-top:8px">Manual: one click per attempt. Auto: select the next active date and press Booking every ' + st.settings.cooldownSec + 's until the next page opens (then auto turns OFF), you press Stop, a payment page / HTTP 429 appears or the attempt limit is reached. CAPTCHA is never touched – solve it yourself.</div></div>'
      + '<details class="card"><summary>Page assistant (fill form fields, mission, visa centre)</summary><div class="row" style="margin:10px 0"><button class="btn orange sm" data-act="form-scan">Scan this page</button><button class="btn purple sm" data-act="form-fill">Fill from profile</button></div>'
      + '<div class="small muted">Fills the mobile number and any mission / visa-centre dropdown whose option text matches this profile\'s saved preference.</div>'
      + (st.formMsg ? '<div class="card ' + (st.formMsg.ok ? 'ok' : 'warn') + ' small" style="margin:10px 0 0">' + esc(st.formMsg.text) + '</div>' : '')
      + (f ? '<table class="t" style="margin-top:8px"><tr><th>Field</th><th>Type</th><th>State</th></tr>' + (fieldRows || '<tr><td colspan="3" class="muted">No text fields found.</td></tr>') + '</table>' + (f.selects.length ? '<table class="t"><tr><th>Dropdown</th><th>Options on the website</th><th></th></tr>' + selRows + '</table>' : '<div class="small muted" style="margin-top:6px">No dropdowns found on this page.</div>') : '') + '</details>';
  }

  function vLicense() {
    const l = st.license;
    let head;
    const when = l.lastVerified ? fmtTime(l.lastVerified) : 'never';
    if (l.status === 'active') {
      const lp = licPct(l), C = 2 * Math.PI * 34;
      head = '<div class="card ok licc"><div class="row sp"><div class="big">' + esc(l.label) + ' license is active</div><span class="badge green">' + (l.serverVerified ? 'Verified by server' : 'Local mode') + '</span></div>'
        + '<div class="licgauge"><div class="ring ' + licTier(lp) + '" id="licRingBox"><svg viewBox="0 0 80 80"><circle class="tr" cx="40" cy="40" r="34"/><circle class="pg" id="licRing" cx="40" cy="40" r="34" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + (C * (1 - lp)).toFixed(1) + '"/></svg><div class="rc"><b id="licPct">' + (l.lifetime ? '∞' : Math.round(lp * 100) + '%') + '</b><small>left</small></div></div>'
        + '<div class="licinfo"><div class="lcd" id="licCd">' + (l.lifetime ? 'Never expires' : licLeft(l)) + '</div><div class="small muted">' + (l.lifetime ? 'Lifetime license' : 'time remaining') + '</div>'
        + '<div class="small" style="margin-top:6px">First activated: ' + fmtTime(l.startedAt) + '<br>' + (l.lifetime ? 'Expires: never (lifetime)' : 'Expires: ' + fmtTime(l.expiresAt)) + (l.serverVerified ? '<br>Last server check: ' + esc(when) : '') + '</div></div></div>'
        + (l.lifetime ? '' : licSegBar(lp))
      + (l.clockTamper ? '<div class="small" style="color:#fbbf24;margin-top:6px">System clock moved backwards – the last trusted time is being used.</div>' : '')
        + (l.serverVerified ? '<div class="row" style="margin-top:10px"><button class="btn ghost sm" data-act="lic-verify">Verify now</button></div>' : '') + '</div>';
    } else if (l.status === 'expired') {
      head = '<div class="card err"><div class="lock">' + icon('lock') + '<div class="big">License expired</div><div>Your ' + esc(l.label) + ' license expired on <b>' + fmtDate(l.expiredAt) + '</b>.</div><div class="small muted">All automation is disabled. Removing and re-adding the extension does not restart this license. Enter a new key to continue.</div></div>'
        + '<div class="row" style="justify-content:center"><button class="btn red" data-act="lic-uninstall">Uninstall extension…</button></div><div class="small muted" style="text-align:center;margin-top:6px">Chrome will ask you to confirm. The extension is only removed if you confirm.</div></div>';
    } else if (l.status === 'revoked') {
      head = '<div class="card err"><div class="lock">' + icon('lock') + '<div class="big">License is not valid here</div><div class="small">' + esc(l.reason || 'The license server no longer accepts this key on this browser.') + '</div></div><div class="row" style="justify-content:center"><button class="btn ghost" data-act="lic-verify">Check again</button></div></div>';
    } else if (l.status === 'unverified') {
      head = '<div class="card warn"><div class="lock">' + icon('lock') + '<div class="big">License needs an online check</div><div class="small muted">The license server could not be reached for more than 72 hours (last check: ' + esc(when) + '). Connect to the internet and press Verify now.</div></div><div class="row" style="justify-content:center"><button class="btn orange" data-act="lic-verify">Verify now</button></div></div>';
    } else head = '<div class="card warn"><div class="lock">' + icon('lock') + '<div class="big">Activate Infinity Slot</div><div class="small muted">Enter your license key to unlock the dashboard.</div></div></div>';
    const form = (l.status === 'active' && l.lifetime) || l.status === 'unverified' ? '' : '<div class="card"><h3>' + (l.status === 'active' ? 'Upgrade with a Lifetime key' : 'Activate a license key') + '</h3><div class="row"><label class="f" style="max-width:380px">License key<input type="text" id="licKey" autocomplete="off" spellcheck="false" placeholder="visa-xx-xx-xx-xxx"><button class="btn ghost sm" type="button" data-act="lic-paste" style="margin-top:6px">Paste from clipboard</button></label><button class="btn purple" data-act="lic-activate" style="align-self:flex-end">Activate</button></div></div>';
    const mode = l.cfgServer
      ? '<div class="small muted">Server mode: re-installing does not restart the period. One key works on one browser only.</div>'
      : '<div class="card warn small" style="margin:0">Local mode: no license server is configured in <code>config.js</code>. Keys still expire, but removing and re-adding the extension starts the period again, and one key can be used on several browsers. Set <code>licenseServerUrl</code> to turn on server protection.</div>';
    return '<h2>License & Activation</h2>' + (l.status === 'active' ? '' : '<div class="minic">' + contactCard() + '</div>') + head + form
      + '<div class="card"><h3>Plans</h3><table class="t"><tr><td>One Day</td><td class="muted">24 hours</td><td style="text-align:right;white-space:nowrap;font-weight:800;color:#7CFFB2">2,000 BDT</td></tr><tr><td>One Month</td><td class="muted">1 calendar month</td><td style="text-align:right;white-space:nowrap;font-weight:800;color:#7CFFB2">3,000 BDT</td></tr><tr><td>Two Months</td><td class="muted">2 calendar months</td><td style="text-align:right;white-space:nowrap;font-weight:800;color:#7CFFB2">5,000 BDT</td></tr><tr><td>Lifetime</td><td class="muted">Never expires</td><td style="text-align:right;white-space:nowrap;font-weight:800;color:#7CFFB2">10,000 BDT</td></tr></table><div class="small muted" style="margin-top:6px">The period counts from the first activation.</div><div style="margin-top:8px">' + mode + '</div></div>';
  }

  const SIZES = [['small', 'Small (420 × 620)'], ['compact', 'Standard (450 × 760, default)'], ['tall', 'Tall (450 × full height)'], ['free', 'Free Size (drag the corners / edges)']];
  const SIZE_IDS = SIZES.map((x) => x[0]);
  const applySize = () => {
    const z = SIZE_IDS.includes(st.settings.size) ? st.settings.size : 'compact'; $.win.dataset.size = z; $.win.classList.remove('wide');
    if (z === 'free') { $.win.style.width = Math.min(st.settings.freeW || 500, innerWidth) + 'px'; $.win.style.height = Math.min(st.settings.freeH || 740, innerHeight) + 'px'; } else { $.win.style.width = ''; $.win.style.height = ''; }
  };
  const THEMES = [['terminal', 'Terminal Green'], ['gold', 'Midnight Gold'], ['ocean', 'Ocean Blue'], ['royal', 'Royal Purple'], ['crimson', 'Crimson Steel'], ['hacking', 'Hacking (Matrix)']];
  const PAY_SOUNDS = [['need', 'NEED PAYMENT NOW'], ['pay', 'PLEASE PAY FIRST'], ['hurry', 'HURRY UP'], ['go', 'GO GO GO']];
  const PAY_TEXT = { need: 'Need payment now', pay: 'Please pay first', hurry: 'Hurry up', go: 'Go go go' };
  function speakPay(times) {
    try {
      if (st.settings.alertSound !== false) speak(PAY_TEXT[st.settings.paySound] ? st.settings.paySound : 'need', times || 1);
    } catch (e) { /* speech not available */ }
  }
  const contactCard = () => '<div class="card"><h3>Contact</h3><div class="cbox"><div class="cinfo"><a class="clink call telink" href="tel:+8801711778218" title="Click to call"><svg class="callic" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#22c55e"/><path d="M11 9l2.1-.5 1.5 3.6-1.3 1.4c1.1 2.1 2.7 3.7 4.8 4.8l1.4-1.3 3.6 1.5-.5 2.1c-.2 1.1-1.3 1.8-2.5 1.6C14 20.700 10.600 17.400 9.400 12c-.2-1.200.4-2.300 1.600-3z" fill="#fff"/></svg><span><b class="num">PLEASE CALL TO CLICK HERE</b></span></a><a class="clink wa" href="https://wa.me/8801711778218" target="_blank" rel="noopener" title="Open WhatsApp chat"><svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#25D366"/><path d="M16 6.5a9.5 9.5 0 0 0-8.2 14.3L6.5 25.5l4.8-1.2A9.5 9.5 0 1 0 16 6.5z" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M12.3 11.6c.3-.6.7-.6 1-.6l.7.1.9 2.1-.7 1c.7 1.3 1.8 2.3 3.2 3l1-.8 2 1c0 .8-.4 1.6-1.2 1.9-1.3.5-3.4-.1-5.4-2-1.9-1.8-2.9-3.8-2.7-5 .1-.7.5-1.2 1.2-1.7z" fill="#fff"/></svg><span><b>SEND SMS</b></span></a><a class="clink fb" href="https://www.facebook.com/mdsumonmiabdmj" target="_blank" rel="noopener"><svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#1877F2"/><path d="M17.5 26v-9h3l.5-3.5h-3.5v-2.2c0-1 .3-1.7 1.8-1.7h1.9V6.5c-.3 0-1.5-.2-2.8-.2-2.8 0-4.6 1.7-4.6 4.7v2.5h-3V17h3v9z" fill="#fff"/></svg><span><b>Facebook profile</b></span></a></div><img class="cphoto" alt="" src="' + (function () { try { return chrome.runtime.getURL('icons/contact.jpg'); } catch (e) { return ''; } })() + '"></div></div>';
  /* ---------- IVAC Center tab: opens by itself when the website's IVAC-center page appears ---------- */
  const onCentrePage = () => { try { return !!(ASP.DOM.scanForm().selects.some((x) => x.kind === 'centre') || /\/appointment\/(mission|centre)/i.test(location.pathname) || findByText(/select\s+(your\s+)?ivac\s+cent(er|re)/i).length); } catch (e) { return false; } };
  function vCentre() {
    const p = st.sel; if (!p) return '<h2>IVAC Center</h2>' + noProfile();
    return '<h2>IVAC Center</h2><p class="lead">Mission and IVAC center for <b>' + esc(p.name) + '</b>. This tab opens by itself when the website\'s IVAC center page appears.</p>'
      + '<div class="card cenc ' + (st.centreHere ? 'here' : '') + '"><div class="row sp"><h3>Mission &amp; IVAC center</h3></div>'
      + '<div class="pair"><label class="f">Mission<select class="sel" id="c_mission">' + missionOpts(p.mission) + '</select></label><label class="f">IVAC center<select class="sel" id="c_centre">' + centreOpts(p.mission, p.visaCentre) + '</select></label></div>'
      + '<div class="acts"><button class="btn orange" data-act="centre-apply"' + (st.centreHere ? '' : ' disabled') + '>Select on the page</button><button class="btn green" data-act="centre-confirm"' + (st.centreHere ? '' : ' disabled') + '>Select + Confirm Mission &amp; IVAC Center</button></div>'
      + '<div class="small muted" style="margin-top:8px">' + (st.centreMsg ? esc(st.centreMsg) : 'Changes here are saved to the profile. “Select on the page” picks the mission and the IVAC center on the website; the Confirm button is pressed only if you use the second button.') + '</div></div>';
  }
  async function centreApply(confirm) {
    const p = await P.getSelected(); if (!p) return toast('Select or create a profile first.', 'warn');
    const D2 = ASP.DOM; let msg = '';
    const mSel = D2.scanForm().selects.find((x) => x.kind === 'mission');
    if (mSel && p.mission && !(mSel.current > 0 && mSel.options.some((o) => o.i === mSel.current && o.value !== ''))) { const mo = matchOpt(mSel.options, p.mission); if (mo && mSel.current !== mo.i) { D2.setSelect(mSel.el, mSel.el.options[mo.i].value); msg += 'Mission: ' + mo.text + '. '; await sleep(1000); } }
    if (!D2.scanForm().selects.some((x) => x.kind === 'centre')) {
      const picked = await customCentre(p);
      if (!picked) { st.centreMsg = msg + 'The IVAC center list is not ready yet – try again in a moment.'; render(true); return toast('IVAC center list not ready yet.', 'warn'); }
      msg += 'IVAC center: ' + picked + '. ';
    } else {
      const cSel = await waitFor(() => { const c = D2.scanForm().selects.find((x) => x.kind === 'centre'); return c && c.options.filter((o) => !o.disabled).length > 1 ? c : null; }, 8000);
      if (!cSel) { st.centreMsg = msg + 'IVAC center options did not load.'; render(true); return toast('IVAC center options did not load.', 'warn'); }
      let co = p.visaCentre ? matchOpt(cSel.options, p.visaCentre) : null;
      if (!co) co = cSel.options.find((o) => !o.disabled && o.value !== '' && !/^(select|choose|--)/i.test(o.text)) || null;
      if (co) { D2.setSelect(cSel.el, cSel.el.options[co.i].value); msg += 'IVAC center: ' + co.text + '. '; await sleep(800); }
    }
    if (confirm) {
      const nb = await waitFor(() => findByText(/confirm\s+mission|^(next|continue|proceed)\b/i).find((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true'), 6000);
      if (nb) { msg += 'Pressed “' + D2.btnText(nb) + '”.'; pressEl(nb); } else msg += 'The Confirm button is not active yet – press it yourself.';
    }
    st.centreMsg = msg; addLog('IVAC Center tab: ' + msg); render(true); toast(msg, 'ok');
  }
  /* which website page is open – shown as a badge in the header of the OTP / PDFs / IVAC / Slots tabs */
  function pageFlags() {
    const path = location.pathname, F = {};
    F.login = /verify-login-phone-otp/i.test(path) ? 'OTP page' : (/(signin|sign-in|login)/i.test(path) || !!ASP.Login.findPassword()) ? 'Sign-in page' : '';
    F.docs = onUploadPage() ? 'Upload page' : '';
    F.centre = onCentrePage() ? 'IVAC center page' : '';
    F.slots = (onBookingPage() || /\/appointment\/(dates|slot|calendar|booking)/i.test(path)) ? 'Date page' : '';
    return F;
  }
  const pgBadge = (sec) => { const t = (st.pageFlags || {})[sec]; return '<span class="pgb ' + (t ? 'on' : 'off') + '">' + (t ? '● ' + t + ' is open' : '○ page not open yet') + '</span>'; };
  setInterval(() => {
    try {
      if (!st.license || st.license.status !== 'active') return;
      const F = pageFlags(), key = JSON.stringify(F), here = !!F.centre;
      if (key === st.pageFlagsKey) return;
      const was = !!st.centreHere; st.pageFlagsKey = key; st.pageFlags = F; st.centreHere = here;
      if (here && !was && st.centreSeen !== location.pathname) { st.centreSeen = location.pathname; st.section = 'centre'; }
      if (!here) st.centreSeen = '';
      render(true);
    } catch (e) { /* ignore */ }
  }, 1000);

  /* licence meter: percentage left, live countdown, colour by remaining share */
  function licPct(l) { if (l.lifetime) return 1; if (!l.expiresAt || !l.startedAt) return Math.max(0, Math.min(1, l.progressLeft || 0)); return Math.max(0, Math.min(1, (l.expiresAt - Date.now()) / Math.max(1, l.expiresAt - l.startedAt))); }
  const LIC_N = 28;
  function licSegBar(p) {
    const on = Math.ceil(p * LIC_N - 1e-6);
    let seg = ''; for (let i = 0; i < LIC_N; i++) seg += '<i class="' + (i < on ? 'on' : 'off') + (i === on - 1 ? ' edge' : '') + '" style="--i:' + i + ';--h:' + Math.round((i / (LIC_N - 1)) * 115) + '"></i>';
    return '<div class="licseg"><div class="lsfr"><div class="lsin" id="licSeg">' + seg + '</div></div><div class="lscap"><span>EXPIRY</span><b id="licDig">' + String(Math.round(p * 100)).padStart(3, '0') + '</b><small>%</small></div></div>';
  }
  const licTier = (p) => (p > 0.5 ? 'hi' : p > 0.2 ? 'mid' : 'lo');
  function licLeft(l) { let t = Math.max(0, Math.floor((l.expiresAt - Date.now()) / 1000)); const d = Math.floor(t / 86400); t %= 86400; const h = Math.floor(t / 3600); t %= 3600; const m = Math.floor(t / 60), sc = t % 60, z = (n) => String(n).padStart(2, '0'); return (d ? d + 'd ' : '') + z(h) + 'h ' + z(m) + 'm ' + z(sc) + 's'; }
  function licTick() {
    const l = st.license; if (!l || l.status !== 'active' || l.lifetime || !$.view) return;
    const r = $.view.querySelector('#licRing'); if (!r) return;
    const p = licPct(l), C = 2 * Math.PI * 34, set = (id, f) => { const e = $.view.querySelector(id); if (e) f(e); };
    r.setAttribute('stroke-dashoffset', (C * (1 - p)).toFixed(1));
    set('#licPct', (e) => { e.textContent = Math.round(p * 100) + '%'; }); set('#licCd', (e) => { e.textContent = licLeft(l); });
    set('#licSeg', (e) => { const on = Math.ceil(p * LIC_N - 1e-6); Array.from(e.children).forEach((c, i) => { c.className = (i < on ? 'on' : 'off') + (i === on - 1 ? ' edge' : ''); }); });
    set('#licDig', (e) => { e.textContent = String(Math.round(p * 100)).padStart(3, '0'); });
    ['#licRingBox'].forEach((q) => set(q, (e) => { e.classList.remove('hi', 'mid', 'lo'); e.classList.add(licTier(p)); }));
  }
  /* ---------- what changed in each version (newest first; shown in Settings → What's new, and once after an update) ---------- */
  const CHANGELOG = [
    ['1.21.186', ['ALL PROFILE LOG-IN: Chrome উইন্ডোগুলো এখন স্ক্রিনে সমান ভাগে বসে (২টি বাঁ–ডান, ৩টি তিন ভাগ, ৪টি ২×২ গ্রিড; টাস্কবার বাদ)।']],
    ['1.21.185', ['হেডার আরও বড় (লোগো, নাম, ঘড়ি, বাটন) এবং প্যানেল প্রথমবার খুললে আগের চেয়ে একটু ডানে ও নিচে খোলে (আপনি সরিয়ে রাখলে সেই জায়গাই মনে রাখে)।']],
    ['1.21.184', ['ভাষা অপশন: হেডারের 🌐 বাটন বা Settings → Language থেকে English / বাংলা / বাংলা + English বেছে নেওয়া যায় (ডিফল্ট English)। এখন হোম, OTP, সেটিংস, ট্যাব, স্ট্যাটাস বার ও জরুরি বার্তায় কাজ করে; বাকি ট্যাব পরে।']],
    ['1.21.183', ['২ মিনিটের SEND OTP টাইমার ও “Fill Up The OTP” ভয়েস এখন শুধু তখনই শুরু হয় যখন সাইট সত্যিই OTP-র অনুরোধ গ্রহণ করে। Auto Slot শুরু করা বা Sign In ব্যর্থ হওয়ার সময় আর টাইমার চলে না।']],
    ['1.21.182', ['Sign In ব্যর্থ হলে (OTP আসেনি) ২ মিনিটের SEND OTP টাইমার আর চলতে থাকে না: ব্যর্থ হলেই বন্ধ হয়, সাইট গ্রহণ করলে আবার শুরু হয়।']],
    ['1.21.181', ['বার্তাগুলো আর প্যানেলের উপর ভাসে না: নিচে একটি স্থায়ী বার (সবচেয়ে নতুন বার্তা, একই বার্তা ×সংখ্যা, চাপলে শেষ ১০টি)। আপনাকে কিছু করতে হলে (বক্স টিক, OTP ইত্যাদি) বারের উপরে আলাদা হলুদ কার্ড, আগের মতো বিপ ও ভয়েসসহ।']],
    ['1.21.180', ['Auto Slot: Sign In ব্যর্থ হলে (সাইট সাড়া দেয়নি / Internal Server Error / Captcha failed) নির্দিষ্ট বিরতির জন্য অপেক্ষা না করে “Sign In Now” চালু ও Cloudflare বক্স সবুজ হওয়ামাত্র আবার চাপে। too many / 429 / লক / ভুল পাসওয়ার্ড এলে থামে ও জানায়। Settings-এ সর্বোচ্চ চেষ্টা (ডিফল্ট ৩০)। বক্স আপনিই টিক দেবেন।']],
    ['1.21.179', ['সাইন-ইন পেজে Cloudflare বক্স সবুজ থাকলেও “box is empty” ধরে Auto Slot আটকে থাকত (পেজের টোকেন ঘর পড়া যেত না)। এখন Cloudflare উইজেটের নিজের অবস্থা পড়ে সবুজ হলে Auto Slot Sign In চেপে এগিয়ে যায়। বক্স আগের মতোই আপনি টিক দেবেন।']],
    ['1.21.178', ['হেডার: লাইসেন্সের মেয়াদ এখন INFINITY SLOT বক্সের ভেতরে; ঘড়ির পাশে বার, তারিখ ও সাল; প্রোফাইলের নাম আলাদা সারিতে (ডানে ＋), নিচে Auto Slot, টাইমার ও Edit।']],
    ['1.21.177', ['Active Dates-এর তারিখের ঘরগুলো আরও ছোট (Standard ও Tall সাইজে): এক লাইনে বেশি তারিখ ধরে।']],
    ['1.21.176', ['Standard ও Tall সাইজে: উপরের অংশ (লোগো, ঘড়ি, প্রোফাইল বাছাই, বোতাম, ধাপের লাইন), ট্যাবের সারি ও ট্যাবের ভেতরের সব অংশ আরও ছোট (ভেতরের অংশ ৮৬%)। ট্যাবের নাম এখন কেটে যায় না।']],
    ['1.21.175', ['প্যানেল একটু ছোট: Standard সাইজ ৫০০×৮২০ থেকে ৪৫০×৭৬০ (লেখাও সামান্য ছোট), Tall-এর চওড়া ৪৫০। প্রোফাইল এডিট/অ্যাড উইন্ডো প্রায় ১৬% ছোট। Small ও Free Size আগের মতো।']],
    ['1.21.174', ['সাইন-ইন: পেজ ৪ মিনিটের পুরোনো হলেও Cloudflare বক্স সবুজ থাকলে আর রিলোড হয় না, ওপেন করা পেজ থেকেই “Sign In Now” চাপা হয়। বক্স খালি থাকলে একই পেজে নম্বর ও পাসওয়ার্ড বসে থাকে, আপনি টিক দিলেই সঙ্গে সঙ্গে চাপা হয়। পেজে প্রোফাইলের নম্বর/পাসওয়ার্ড আগে থেকেই ঠিক থাকলে মুছে আবার টাইপ করা হয় না।']],
    ['1.21.173', ['পেমেন্ট স্ট্যাটাস: DGePay-এর শেষ পাতা (“Payment Successful! Redirecting to the merchant site…”) যেকোনো ঠিকানায় থাকলেও এখন ধরা হয়, তাই Payment ট্যাবে “PAID / ✓ Payment Successful” দেখাবে। চেক এখন প্রতি ০.৪ সেকেন্ডে ও পাতা বদলালেই হয়, যাতে দ্রুত রিডাইরেক্টেও মিস না হয়।']],
    ['1.21.172', ['“Confirm to continue” বক্স আসার ১.৫ সেকেন্ড পরেও থেকে গেলে বিপ-বিপ-বিপ সাউন্ড ও ভয়েস “Please click confirm” বাজবে। বক্স না যাওয়া পর্যন্ত প্রতি ৭ সেকেন্ডে আবার (সর্বোচ্চ ৮ বার)। Settings-এর “Sound alert” বন্ধ থাকলে বাজবে না।']],
    ['1.21.171', ['ফাইল আপলোড: পেজের তথ্য আনার অনুরোধ ব্যর্থ হলে ফাইল বাছার আগে অপেক্ষা ১২ সেকেন্ড থেকে কমিয়ে ৫ সেকেন্ড করা হয়েছে।']],
    ['1.21.170', ['ফাইল আপলোড: পেজের তথ্য আনার অনুরোধ (over_view) ব্যর্থ হলে সর্বোচ্চ ১২ সেকেন্ড অপেক্ষা করে ফাইল বাছে; ফাইল বাছার ৫ সেকেন্ডেও সাইটে কিছু না ঘটলে আগের ১৯ সেকেন্ডের জায়গায় দ্রুত আবার বাছে।']],
    ['1.21.169', ['নতুন: ফোন থেকে আসা OTP কোনো কারণে পেজে না পৌঁছালে এক্সটেনশন নিজে ব্যাকগ্রাউন্ড/সার্ভার থেকে কোডটি তুলে নিয়ে বসায় (OTP পেজ খোলার পর আসা কোড, ১৭০ সেকেন্ডের মধ্যে)।', 'নতুন: লগে "Phone line (background)" লাইন — লাইন খুলল/বন্ধ হলো, সার্ভার কোড দিল, কয়টি ট্যাবে পাঠানো হলো — এখন দেখা যাবে।', 'নতুন Worker (ঐচ্ছিক আপডেট): শেষ আসল কোড ২.৫ মিনিট রাখে এবং এক্সটেনশন চাইলে আবার পাঠায়। পুরোনো Worker-এও এক্সটেনশন চলবে।']],
    ['1.21.168', ['ঠিক করা হয়েছে: Scheduled start-এ HOUR/MIN/SEC-এর ▲▼ বাটন ও AM/PM বাটন ক্লিক ধরছিল না। এখন ▲ বাড়ায়, ▼ কমায় (ঘন্টা ১২→১, মিনিট/সেকেন্ড ৫৯→০ ঘুরে আসে), AM/PM বদলায়।']],
    ['1.21.167', ['ঠিক করা হয়েছে: Home ট্যাবে Auto Slot-এর ধাপগুলো কাঁপছিল — Scheduled start-এর ভেতরের একটি তুলনার ভুলে Home প্রতি ০.২৫ সেকেন্ডে আবার আঁকা হচ্ছিল। এখন শুধু সময় সেট/বাতিল হলেই আঁকা হয়।']],
    ['1.21.166', ['Scheduled start: তারিখ যোগ (আগামী যেকোনো দিন), সময়ের জন্য আলাদা HOUR / MIN / SEC ঘর ও ▲▼ বাটন, AM/PM বাটন; Armed বারেই ✕ Cancel বাটন; একদিনের বেশি বাকি থাকলে কাউন্টডাউনে দিন দেখায়।']],
    ['1.21.165', ['নতুন: Scheduled start — ওপরের বারে ⏱ আইকন। সময় দিয়ে Set & Arm করলে ওই সময়ে Auto Slot নিজে শুরু হয় (লগইন → OTP)। কাউন্টডাউন বার, Cancel ও Change time আছে; এক সময় সব প্রোফাইলে। শুরুর ১ মিনিট আগে ফোন লাইন ফাস্ট মোডে যায়। Cloudflare টিক, Confirm-এর Enter ও পেমেন্ট আগের মতোই আপনার।']],
    ['1.21.164', ['ফোন কার্ডের চার বোতাম নতুন ডিজাইনে: আলাদা রঙ (লাল / সায়ান / বেগুনি / সোনালি), 3D কিনারা, এবং পরিষ্কার লাইন-আইকন (Copy number-এও আইকন)। কাজ আগের মতোই।']],
    ['1.21.163', ['OTP ট্যাবের ওপরের অংশ ছোট: Send the OTP এক লাইনে, শিরোনাম ও “OTP” লেখা সরানো; ফোন কার্ডের বোতাম দুই-দুই সারিতে (Test line | Copy number পাশাপাশি) এবং স্ক্রল ছাড়াই দেখা যায়। লাইসেন্স পেইজে প্যানেল লেখার উচ্চতা পর্যন্ত।']],
    ['1.21.162', ['ফোনের দ্রুত মোড: Auto Slot-এ OTP আসার অপেক্ষার সময় (verify না হওয়া পর্যন্ত) এবং Test line / Check now চাপলে ফোন ৮ সেকেন্ডে সাড়া দেয়; বাকি সময় ৬০ সেকেন্ডে (ব্যাটারি ও ফ্রি কোটা বাঁচে)। Verify, Stop বা শেষ হলে নিজে বন্ধ। ফোন অ্যাপ v2.6 ও নতুন Worker লাগে।']],
    ['1.21.161', ['“Test line” এখন ফোনকে নিজে টেস্ট কোড পাঠাতে বলে — ফোনে কিছু চাপতে হয় না (ফোন অ্যাপ v2.5 ও নতুন Worker লাগে; সর্বোচ্চ ~২৫ সেকেন্ড)। Auto Slot শুরুতেও একটা নিঃশব্দ লাইভ টেস্ট চলে, ফল লগে থাকে।']],
    ['1.21.160', ['Settings-এ “What’s new”: প্রতি ভার্সনে কী বদলেছে। ভার্সন নম্বরে (প্যানেলের ওপরে) ক্লিক করলেও খোলে; আপডেটের পর একবার জানানো হয়।']],
    ['1.21.159', ['ফোন লাইন টেস্ট: OTP ট্যাবে “✉ Test line” চেপে ফোন অ্যাপে (v2.4) “SEND TEST CODE” চাপলে পুরো পথ (ফোন → সার্ভার → এক্সটেনশন) পরীক্ষা হয়। টেস্ট কোড পাতায় টাইপ হয় না।', ]],
    ['1.21.158', ['Activity-র পাশে “Copy log” বোতাম: ভার্সন ও সেটিংসসহ পুরো লগ এক চাপে কপি (পাসওয়ার্ড/OTP/নম্বর থাকে না)।', 'Auto Slot চাপলে ফোন লাইন নিজে চেক হয়; ফোন উত্তর না দিলে সতর্কবার্তা আসে (শুরু আটকায় না)।']],
    ['1.21.157', ['বিরতির গণনা আসল Booking চাপ থেকে ধরা হয় (Continue Booking-এর অপেক্ষা লাগলে), তাই খুব তাড়াতাড়ি চেপে “wait” পাওয়ার সম্ভাবনা কমে।', '“Signed out…” বার্তা শুধু তখনই আসে যখন Auto Date Select সত্যিই চলছিল।']],
    ['1.21.156', ['বিরতির শেষ ৪ সেকেন্ডে ক্যালেন্ডার আগেই পড়ে নেওয়া হয়; টাইমার শেষ হতেই চাপ পড়ে (তালিকা প্রতিবার তাজা থাকে)।']],
    ['1.21.155', ['সাইট “Please wait…” বললে সেটাকে success না ধরে “wait” ধরা হয়, পরের বিরতি প্রতিবার ৫ সেকেন্ড বাড়ে (সর্বোচ্চ +৩০)।', 'সাইট শুধু ঠিকানা বদলালে Auto Date Select আর দুবার শুরু হয় না।', 'তারিখের ক্রম শেষ চেষ্টা করা তারিখ ধরে চলে; কোনো তারিখ বাদ পড়ে না।', 'Booking চাপার আগে হেডারে নতুন তারিখ আসার জন্য সর্বোচ্চ ১.৫ সেকেন্ড অপেক্ষা।']],
    ['1.21.154', ['হাতে বসানো OTP-র সময় ফাঁকা ঘর পড়ে “৪টা অঙ্ক” ত্রুটি আসত; এখন সব ঘর ভরলে তবেই পড়া হয়।']],
    ['1.21.153', ['Continue Booking নিষ্ক্রিয় থাকলে সক্রিয় হওয়া পর্যন্ত (সর্বোচ্চ ৯০ সেকেন্ড) অপেক্ষা করে, প্রথম চেষ্টা আর নীরবে হারায় না। লগে কারণ লেখা থাকে।']],
    ['1.21.148–152', ['OTP পাতা ভুল করে “লগইন হয়ে গেছে” ধরা হতো, তাই Verify OTP চাপা হতো না — ঠিক করা হয়েছে।', 'আজকের ও আগের তারিখ তালিকা থেকে বাদ (সাইট একই দিনে বুক করে না)।', '“Also press the website’s Verify button” এখন ডিফল্টে চালু।', 'ফোন লাইনে “Check now” ও ফোন অ্যাপ v2.3।']]
  ];
  const CUR_VER = () => { try { return chrome.runtime.getManifest().version; } catch (e) { return ''; } };
  const changelogCard = () => '<div class="card"><h3>What’s new</h3>' + CHANGELOG.map((c, i) => '<details' + (i === 0 ? ' open' : '') + ' style="margin:6px 0"><summary style="cursor:pointer"><b>v' + esc(c[0]) + '</b>' + (c[0] === CUR_VER() ? ' <span class="small" style="color:#34d399">· এই ভার্সন</span>' : '') + '</summary><ul class="small" style="margin:6px 0 4px 18px;padding:0">' + c[1].map((t) => '<li style="margin:3px 0">' + esc(t) + '</li>').join('') + '</ul></details>').join('') + '</div>';
  function vSettings() {
    const s = st.settings;
    return '<h2>Settings</h2>'
      + contactCard()
      + '<div class="card"><h3>Language</h3><div class="langopts">' + LANGS.map((l) => '<button class="' + (langMode() === l[0] ? 'on' : '') + '" data-act="lang-set" data-v="' + l[0] + '">' + (langMode() === l[0] ? '✓ ' : '') + l[1] + '</button>').join('') + '</div><div class="mut" style="margin-top:6px;font-size:11px">ভাষা / Language – voice has its own setting.</div></div>'
      + '<div class="card"><h3>Themes</h3><label class="f">Theme<select class="sel" id="s_theme">' + THEMES.map((t) => '<option value="' + t[0] + '"' + ((s.theme || 'terminal') === t[0] ? ' selected' : '') + '>' + t[1] + '</option>').join('') + '</select></label></div>'
      + '<div class="card"><h3>Payment sound</h3><div class="row"><label class="f" style="flex:1">Sound when the payment page opens<select class="sel" id="s_sound">' + PAY_SOUNDS.map((t) => '<option value="' + t[0] + '"' + ((s.paySound || 'need') === t[0] ? ' selected' : '') + '>' + t[1] + '</option>').join('') + '</select></label><button class="btn ghost" data-act="sound-test" style="align-self:flex-end">▶ Test</button></div></div>'
      + '<div class="card"><h3>Panel size</h3><label class="f">Layout<select class="sel" id="s_size">' + SIZES.map((x) => '<option value="' + x[0] + '"' + ((s.size || 'compact') === x[0] ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select></label></div>'
      + '<div class="card"><h3>Booking assistance</h3>'
      + '<label class="f" style="flex-direction:row;align-items:center;gap:8px;color:inherit"><input type="checkbox" id="s_auto"' + (s.autoAssist ? ' checked' : '') + '> Auto-assist on slot pages: select the earliest active date and highlight the booking button (never submits for you)</label></div>'
      + '<div class="card"><h3>Documents & safety</h3><div class="pair"><label class="f">Max PDF Upload (MB, 1–10) <span class="muted" style="text-transform:none">· Note: 2 MB</span><input type="number" id="s_max" min="1" max="10" value="' + s.maxFileMB + '"></label><label class="f">Seconds before the next date is selected (20–600)<input type="number" id="s_cd" min="20" max="600" step="0.5" value="' + s.cooldownSec + '"></label></div>'
      + '<label class="f" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="s_snd"' + (s.alertSound !== false ? ' checked' : '') + '> Sound alert when YOU must act (tick CAPTCHA, enter OTP) or a date opens</label>'
      + '<label class="f">Sign-in retries when the website does not answer (1–200)<input type="number" id="s_sir" min="1" max="200" value="' + (+s.signinRetries || 30) + '"></label>'
      + '<label class="f">Slow internet patience<select class="sel" id="s_pat">' + [[1, 'Normal'], [2, 'Slow connection (2× waits)'], [3, 'Very slow (3× waits)']].map((o) => '<option value="' + o[0] + '"' + ((+s.patience || 1) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>'
      + '<label class="f" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="s_not"' + (s.notifications ? ' checked' : '') + '> Desktop notifications for important events (never contain passwords)</label></div>'
      + changelogCard()
      + '<div class="row"><button class="btn purple" data-act="set-save">Save settings</button><button class="btn ghost" data-act="set-pos">Reset panel position</button><button class="btn red" data-act="set-clear">Delete all profiles & documents</button></div>'
      + '<p class="small muted">Version ' + (function () { try { return chrome.runtime.getManifest().version; } catch (e) { return ''; } })() + '. “Delete all” keeps your license state so it cannot be used to reset a license.</p>';
  }

  const VIEWS = { dashboard: vDashboard, profiles: vProfiles, docs: vDocs, centre: vCentre, login: vLogin, slots: vSlots, license: vLicense, payment: vPayment, settings: vSettings };

  /* ---------- render ---------- */
  function render(force) {
    if (!root || !$.view) return;
    applySize(); $.win.dataset.theme = st.settings.theme || 'terminal';
    { const sh = stripHtml(), a0 = root.activeElement; if (sh !== st.stripCache && !(a0 && a0.id === 'profileSel')) { $.strip.innerHTML = sh; st.stripCache = sh; } }
    const locked = st.license.status !== 'active';
    if (locked && !OPEN_WHEN_LOCKED.includes(st.section)) st.section = 'license';
    $.win.classList.toggle('lockview', locked && st.section === 'license');   // not activated: taller panel, the whole Plans list fits
    if (!locked && st.lastSecSaved !== st.section) { st.lastSecSaved = st.section; S.session.set('asp_lastsec', { sec: st.section, ts: Date.now() }); }   // remembered across the website's page loads
    const [cc, ct] = chipFor(st.license); $.licChip.className = 'chip ' + cc; $.licChip.textContent = ct;
    $.profileQuick.innerHTML = st.profiles.length ? st.profiles.map((p) => '<option value="' + p.id + '"' + (p.id === st.selId ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') : '<option>No profiles</option>';
    $.profileQuick.disabled = locked || !st.profiles.length;
    { const ix = Math.max(0, SECTIONS.findIndex((x) => x[0] === st.section)); $.nav.style.setProperty('--n', SECTIONS.length); $.nav.style.setProperty('--idx', ix); }
    $.nav.innerHTML = SECTIONS.map(([k, label, ic]) => {
      const dis = locked && !OPEN_WHEN_LOCKED.includes(k);
      return '<button data-nav="' + k + '" class="' + (st.section === k ? 'on' : '') + (k === 'centre' && st.centreHere && st.section !== k ? ' ping' : '') + '"' + (dis ? ' disabled title="Activate a license to use this"' : '') + '>' + icon(dis ? 'lock' : ic) + '<span class="lbl">' + esc(label) + '</span></button>';
    }).join('');
    $.nav.insertAdjacentHTML('beforeend', navFoot());
    const ae = root.activeElement;
    if (!force && ae && $.view.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)) return;
    const top = $.view.scrollTop;
    $.view.dataset.sec = st.section;
    $.view.innerHTML = VIEWS[st.section]();
    if (['login', 'docs', 'centre', 'slots'].includes(st.section)) { const h = $.view.querySelector('h2'); if (h) h.insertAdjacentHTML('beforeend', pgBadge(st.section)); }
    if (st.focusOtp && st.section === 'login') { const oi = $.view.querySelector('#otpInput'); if (oi) { try { oi.focus(); if (oi.value) { const n = oi.value.length; oi.setSelectionRange(n, n); } } catch (e) {} st.focusOtp = false; } }
    $.view.scrollTop = top;
  }

  const fitNote = (r) => (r.given ? 'Given name: ' + r.given + '.' : 'Given name not found in the PDF.');

  /* ---------- phone auto-OTP (Android app -> relay server -> this extension) ---------- */
  const relayBase = () => String(st.settings.otpServer || (globalThis.ASP_CONFIG && g.ASP_CONFIG.licenseServerUrl) || '').trim();
  function genPair() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(20)); return Array.from(r, (x) => a[x % a.length]).join(''); }
  const phNum = (x) => { let d = String(x || '').replace(/\D/g, ''); if (d.startsWith('880') && d.length === 13) d = '0' + d.slice(3); return /^01\d{9}$/.test(d) ? d : ''; };
  const phDefault = () => String((globalThis.ASP_CONFIG && g.ASP_CONFIG.otpRelayUrl) || '').trim();
  const phSrv = () => String(st.settings.phoneServer || (globalThis.ASP_CONFIG && g.ASP_CONFIG.otpRelayUrl) || '').trim().replace(/\/+$/, '');
  const phLevel = () => { const h = st.ph || {}; return h.open && h.phone ? 'on' : h.kicked ? 'off' : h.open ? 'wait' : 'off'; };   // on = phone connected
  function phoneCard() {
    const h = st.ph || {}, lv = phLevel(), num = phNum(st.sel && st.sel.mobile), srv = phSrv(), last = h.last;
    const lbl = lv === 'on' ? 'Phone connected' : h.kicked ? 'Phone disconnected (by you)' : h.open ? 'Waiting for the phone app' : 'Phone not connected';
    const cls = lv === 'on' ? 'on' : 'off';
    const sec = last ? Math.max(0, Math.round((last.age + (last.srvLag || 0)) / 100) / 10) : 0;
    const desc = '<div class="small muted" style="margin-top:8px">Pairing code = this profile\'s mobile number' + (num ? '' : ' <span style="color:#fbbf24">(this profile has no valid number)</span>') + '. Only the SMS from IVAC_BD is used by the phone app; the code is typed in here the moment it arrives and Auto Slot verifies it.</div>';
    const tline = st.phTest ? '<div class="small" style="margin-top:6px;color:#34d399">✓ Last line test ' + new Date(st.phTest.at).toLocaleTimeString() + ' – phone → server → here in ' + st.phTest.sec + ' s</div>' : (st.phTestWait ? '<div class="small" style="margin-top:6px;color:#fbbf24">⏳ The phone was asked – waiting for its test code (~8 s, up to ~60 s the first time)…</div>' : '');
    return '<div class="card phcard"><div class="row sp"><h3>📱 Phone auto-OTP</h3></div>'
      + '<div class="phbar ' + cls + '"><span class="phd ' + cls + '"></span>' + lbl + (num ? ' · ' + esc(num) : '') + '</div>'
      + '<div class="row phbtns" style="margin-top:8px">' + (h.on ? '<button class="btn red sm pb pb-red" data-act="ph-disconnect"><svg class="pbi" viewBox="0 0 24 24"><path d="M12 3v8"/><path d="M6.5 6.5a8 8 0 1 0 11 0"/></svg>Disconnect phone</button>' : '<button class="btn green sm pb pb-green" data-act="ph-connect"' + (num && srv ? '' : ' disabled') + '><svg class="pbi" viewBox="0 0 24 24"><path d="M9 3v5"/><path d="M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/></svg>Connect phone</button>') + '<button class="btn ghost sm pb pb-cy" data-act="ph-check"' + (h.on ? '' : ' disabled') + '><svg class="pbi" viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v5h-5"/></svg>Check now</button><button class="btn ghost sm pb pb-pu" data-act="ph-test-line"' + (h.on ? '' : ' disabled') + '><svg class="pbi" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>Test line</button><button class="btn ghost sm pb pb-go" data-act="ph-copynum"' + (num ? '' : ' disabled') + '><svg class="pbi" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>Copy number</button></div>'
      + tline
      + (st.phone && st.phone.text ? '<div class="card ' + (st.phone.ok ? 'ok' : 'warn') + ' small" style="margin:8px 0 0">' + esc(st.phone.text) + '</div>' : '')
      + (last ? '<div class="phlast"><div><div class="small muted">Last code</div><div class="phcode">' + esc(last.code) + '</div></div><div class="small muted" style="text-align:right">arrived ' + new Date(last.at).toLocaleTimeString() + '<br>' + sec + ' s after the SMS' + (last.late ? ' (was waiting)' : '') + '</div></div>' : '')
      + desc
      + '<label class="row small" style="gap:6px;margin-top:8px"><input type="checkbox" id="autoVerifyToggle"' + (st.settings.autoVerify ? ' checked' : '') + '> Also press the website\'s Verify button when the phone OTP arrives (Auto Slot always verifies by itself)</label>'
      + '<label class="f" style="margin-top:8px">Phone server address' + (srv ? (st.settings.phoneServer ? ' <span class="small muted">(your own)</span>' : ' <span class="small muted">(built-in)</span>') : ' <span class="small" style="color:#fbbf24">(required – your Cloudflare Worker, https://…)</span>') + '<input type="text" id="phServer" value="' + esc(st.settings.phoneServer || phDefault()) + '" placeholder="https://asp-otp-relay.your-name.workers.dev"></label>'
      + '<div class="row" style="margin-top:6px"><button class="btn ghost sm" data-act="ph-save">Save address</button></div>'
      + '</div>';
  }
  const phCall = (o) => new Promise((res) => { try { chrome.runtime.sendMessage(Object.assign({ type: 'ASP_PHONE' }, o), (x) => { void chrome.runtime.lastError; res(x || { ok: false, error: 'background not reachable' }); }); } catch (e) { res({ ok: false, error: 'background not reachable' }); } });
  function phSet(state) { const o = JSON.stringify(st.ph || {}), n = Object.assign({}, state); n.last = n.last || (st.ph && st.ph.last) || null; st.ph = n; return o !== JSON.stringify(n); }
  async function phTick() {                                    // keep the phone line up for this profile's number (unless you disconnected it)
    if (st.license.status !== 'active' || !st.sel || document.hidden) return;
    const num = phNum(st.sel.mobile), srv = phSrv(); if (!num || !srv) { if (st.ph && st.ph.on) { /* leave */ } return; }
    const off = await S.get('asp_phone_off', null);
    let r = await phCall({ cmd: 'status' });
    if (r.ok && r.state && r.state.on && r.state.number !== num) { r = await phCall({ cmd: 'connect', number: num, server: srv }); }
    else if (r.ok && r.state && !r.state.on && off !== num) { r = await phCall({ cmd: 'connect', number: num, server: srv }); }
    else if (r.ok && r.state && r.state.on && r.state.server !== undefined) { /* ok */ }
    if (r.ok && r.state && phSet(r.state)) render(true);
  }
  try {
    chrome.runtime.onMessage.addListener((m) => {            // live events from the phone line (background)
      if (!m || m.type !== 'ASP_PHONE_EVT') return;
      const o = m.otp; if (o && st.ph && st.ph.last && st.ph.last.code === o.code && st.ph.last.at === o.at) return;
      const lag = o && o.srv ? Date.now() - o.srv : 0; if (o) o.srvLag = lag > 0 && lag < 10000 ? lag : 0;
      const ch = phSet(m.state);
      if (o && o.test) {                                        // line test from the phone app: report it, never type it
        const sec = Math.round(((o.age || 0) + (o.srvLag || 0)) / 100) / 10; st.phTest = { at: o.at, sec };
        clearTimeout(st.phTestTimer); st.phTestWait = 0;
        st.phone = { ok: true, text: '✓ Phone line works: the test code came from the phone app (' + sec + ' s). Nothing was typed on the page.' };
        addLog('Phone line test: ✓ the test code came from the phone app in ' + sec + ' s – the whole line works.'); if (!st.phTestAuto) toast('Phone line works ✓', 'ok'); st.phTestAuto = false; return render(true);
      }
      if (o) { st.ph.last = o; }
      if (o && st.license.status === 'active') { st.phSeenKey = o.code + ':' + o.at; addLog('Phone OTP ' + o.code + ' received (' + Math.round(((o.age || 0) + (o.srvLag || 0)) / 100) / 10 + ' s after the SMS)'); phoneApply(o.code).catch(() => {}); }
      else if (ch) render(true);
    });
  } catch (e) { /* ignore */ }
  async function phoneApply(code, from) {
    const v = ASP.Otp.normalize(code); if (!v) return;
    st.otp = v; st.phoneListenUntil = 0;
    if (st.sel) await P.setOtp(st.sel.id, v);
    const r = ASP.Login.fillOtp(v);
    st.phone = { ok: r.ok, text: (r.ok ? 'OTP ' + v + ' received from your phone and typed in. Check it, then click the website\'s' + (r.button ? ' “' + r.button + '”' : ' verify') + ' button.' : 'OTP ' + v + ' received from your phone. ' + r.error) };
    st.otpMsg = { ok: r.ok, text: st.phone.text };
    addLog('Phone OTP received' + (r.ok ? ' and entered' : ' (not entered: ' + r.error + ')'));
    notify('OTP received', r.ok ? 'Entered in the OTP field – press verify.' : 'Open the OTP field, then press VERIFY OTP.');
    render(true);
    const fl = await S.session.get(FLOW_KEY, null);
    if (r.ok && fl && !fl.paused) { try { flowTick(); setTimeout(() => flowTick(), 700); } catch (e) { /* ignore */ } }      // Auto Slot is running: let it verify right now
    if (r.ok && !fl && st.settings.autoVerify && st.sel) await doVerify(st.sel, v);      // Auto Slot (flow) verifies by itself; this is for hand-driven logins
  }
  let phoneBusy = false;
  async function phonePoll(force) {
    if (true || phoneBusy || st.settings.otpMode === 'manual' || !st.settings.phonePair || document.hidden) return;
    if (st.license.status !== 'active') return;
    const waiting = force || (st.phoneListenUntil || 0) > Date.now() || ASP.Login.scan().otp;
    if (!waiting) return;
    phoneBusy = true;
    try {
      const res = await new Promise((resolve) => { try { chrome.runtime.sendMessage({ type: 'ASP_OTP_POLL', pair: st.settings.phonePair }, (x) => resolve(chrome.runtime.lastError || !x ? { reachable: false, error: 'extension background not reachable' } : x)); } catch (e) { resolve({ reachable: false, error: 'extension background not reachable' }); } });
      if (!res.reachable) { if (force) { st.phone = { ok: false, text: 'Cannot reach the relay server: ' + (res.error || 'unknown') + '.' }; render(true); } return; }
      if (res.code) await phoneApply(res.code); else if (force) { st.phone = { ok: true, text: 'Connected. Waiting for the SMS from your phone…' }; render(true); }
    } finally { phoneBusy = false; }
  }

  /* ---------- profile editor ---------- */
  const MISSIONS = { Dhaka: 'IVAC, Dhaka (JFP)', Rajshahi: 'IVAC, Rajshahi', Chittagong: 'IVAC, Chittagong', Sylhet: 'IVAC, Sylhet', Khulna: 'IVAC, Khulna' };
  function missionOpts(cur) {
    let o = '<option value="">Select mission</option>' + Object.keys(MISSIONS).map((k) => '<option value="' + k + '"' + (cur === k ? ' selected' : '') + '>' + k + '</option>').join('');
    if (cur && !MISSIONS[cur]) o += '<option value="' + esc(cur) + '" selected>' + esc(cur) + '</option>';
    return o;
  }
  function centreOpts(mission, cur) {
    const c = MISSIONS[mission];
    if (!c) return '<option value="">Select mission first</option>' + (cur ? '<option value="' + esc(cur) + '" selected>' + esc(cur) + '</option>' : '');
    return '<option value="' + esc(c) + '" selected>' + esc(c) + '</option>';
  }
  async function editProfile(p) {
    const have = p ? await P.getSlotDocs(p.id) : {};
    const pdfRows = P.SLOTS.map((k, i) => { const h = have[k], nm = h ? (h.given ? h.given : h.name) : '', sub = h ? fmtSize(h.size) + ' · choose to replace' : 'no file chosen';
      return '<label class="pdft ' + (h ? 'has' : '') + '" style="--i:' + i + '"><span class="pdfh"><i class="pled"></i><b>' + esc(P.SLOT_LABELS[k]) + '</b></span><span class="pdfn" data-orig="' + esc(nm || '—') + '">' + esc(nm || '—') + '</span><span class="pdfs" data-orig="' + esc(sub) + '">' + esc(sub) + '</span><span class="pdfb">📄 Choose PDF</span><input type="file" accept="application/pdf,.pdf" data-slot="' + k + '" class="m_pdf"></label>'; }).join('');
    const opts = '<option value="new" selected>' + esc(P.STATUSES.new || 'New') + '</option>';   // the Status box only offers “New”
    openModal('<h3>' + (p ? 'Edit profile' : 'Add new profile') + '</h3>'
      + '<div class="pcols"><div class="pcol">'
      + '<div class="psec c1"><div class="psl"><i></i>PROFILE</div>'
      + '<label class="f">Profile name<input type="text" id="m_name" maxlength="60" value="' + esc(p ? p.name : '') + '"></label>'
      + '<div class="pair"><label class="f">Mobile number<input type="tel" id="m_mobile" value="' + esc(p ? p.mobile : '') + '" placeholder="01XXXXXXXXX"></label>'
      + '<label class="f">Password<div class="pw"><input type="text" class="masked" id="m_pw" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore value="' + esc(p ? p.password : '') + '"><button type="button" class="btn ghost sm" data-m="toggle">Show</button></div></label></div>'
      + '<label class="f">Status<select class="sel" id="m_status">' + opts + '</select></label></div>'
      + '<div class="psec c2"><div class="psl"><i></i>PDF FILES (OPTIONAL)</div><div class="small muted" style="margin-bottom:6px">PDF only · max ' + st.settings.maxFileMB + ' MB each · you can also add them later in the PDFs tab.</div><div class="pdfgrid">' + pdfRows + '</div></div>'
      + '<div class="psec c3"><div class="psl"><i></i>MISSION &amp; IVAC CENTER</div><div class="pair" style="margin:0"><label class="f">Mission<select class="sel" id="m_mission">' + missionOpts(p ? p.mission : '') + '</select></label><label class="f">IVAC center<select class="sel" id="m_centre">' + centreOpts(p ? p.mission : '', p ? p.visaCentre : '') + '</select></label></div></div>'
      + '<div class="psec c4"><div class="psl"><i></i>CHROME FOLDER FOR ALL PROFILE LOG-IN</div><input type="text" id="m_cdir" value="' + esc(p ? p.chromeDir || '' : '') + '" placeholder="e.g. D:\\Chrome\\Rahim   (or Profile 2)"><div class="small muted" style="margin-top:4px">The Chrome profile (folder) that opens this profile. A full folder path, or a name like Profile 2. Optional.</div></div>'
      + '</div><div class="pcol">'
      + '<div class="psec c4"><div class="psl"><i></i>SCAN DATE LIST</div><input type="text" id="m_scan" value="' + esc(p ? p.scanDates || '' : '') + '" placeholder="e.g. 25-11-2026, 26-11-2026, 02-12-2026"><div class="small muted" style="margin:5px 0 8px">Click the days below (or type DD-MM-YYYY, comma separated). Only these are scanned. Empty = scan every active date of this and next month.</div><div id="m_cal" class="mcal"></div></div>'
      + '<div class="psec c5 rotbox ' + (p && p.rotation === 'backward' ? 'bwd' : 'fwd') + '" id="m_rotbox"><div class="psl"><i></i>ROTATION</div><div class="rotrow"><span id="m_rotic" class="rotic">' + ROT_ICON[p && p.rotation === 'backward' ? 'backward' : 'forward'] + '</span><select class="sel" id="m_rot"><option value="forward"' + (p && p.rotation === 'backward' ? '' : ' selected') + '>⏩ Forward · first → last</option><option value="backward"' + (p && p.rotation === 'backward' ? ' selected' : '') + '>⏪ Backward · last → first</option></select></div><div class="rotlcd" id="m_rotlcd">' + ROT_LCD[p && p.rotation === 'backward' ? 'backward' : 'forward'] + '</div></div>'
      + '</div></div>'
      + '<p class="small" style="color:#fbbf24;margin:0 0 12px">' + esc(PW_WARNING) + '</p>'
      + '<div class="row sp"><div>' + (p && p.password ? '<button class="btn ghost sm" data-m="clearpw">Clear saved password</button>' : '') + '</div><div class="row"><button class="btn ghost" data-m="cancel">Cancel</button><button class="btn purple" data-m="save">Save profile</button></div></div>',
      async (a, m) => {
        if (a === 'cancel') return true;
        if (a === 'clearpw') { m.querySelector('#m_pw').value = ''; toast('Password field cleared. Press Save profile to remove the saved password.', 'warn'); return false; }
        if (a !== 'save') return false;
        const v = (q) => m.querySelector(q).value;
        const data = { name: v('#m_name'), mobile: v('#m_mobile'), mission: v('#m_mission'), visaCentre: v('#m_centre'), scanDates: v('#m_scan'), rotation: v('#m_rot') === 'backward' ? 'backward' : 'forward', status: v('#m_status'), chromeDir: v('#m_cdir').trim().replace(/^"|"$/g, '').slice(0, 260) };
        const pw = v('#m_pw');
        let r;
        if (p) { if (pw !== p.password) data.password = pw; r = await P.update(p.id, data); } else { data.password = pw; r = await P.create(data); if (r.ok && r.profile && data.chromeDir) await P.update(r.profile.id, { chromeDir: data.chromeDir }); }
        if (!r.ok) { toast(r.error, 'err'); return false; }
        const errs = [], notes = [];
        let nPdf = 0;
        for (const inp of m.querySelectorAll('.m_pdf')) {
          const f = inp.files && inp.files[0]; if (!f) continue;
          const x = await P.setSlotDoc(r.profile.id, inp.dataset.slot, f, st.settings.maxFileMB);
          if (x.ok) { nPdf++; notes.push(P.SLOT_LABELS[inp.dataset.slot] + ': ' + fitNote(x)); } else errs.push(x.error);
        }
        if (errs.length) toast('Profile saved, but: ' + errs.join(' · '), 'warn');
        addLog((p ? 'Profile updated: ' : 'Profile added: ') + r.profile.name + (nPdf ? ' (+' + nPdf + ' PDF)' : ''));
        if (!p) { await switchProfile(r.profile.id); st.section = 'login'; } await refresh(); render(true); if (!errs.length) toast((p ? 'Profile saved.' : 'Profile added – now the OTP step.') + (nPdf ? ' ' + notes.join(' ') : ''), 'ok');
        return true;
      });
  }

  /* ---------- flow helpers ---------- */
  function afterAutoFill(r) {
    const bits = [];
    bits.push(r.mobile ? 'Mobile number filled' : r.found.mobile ? 'Mobile field already has a value' : 'Mobile field not found');
    bits.push(r.password ? 'password filled' : r.found.password ? 'password field already has a value' : 'password field not shown yet');
    if (r.button) bits.push('highlighted the website button “' + r.button + '”');
    st.fillMsg = { ok: r.mobile || r.password, text: bits.join(' · ') + '. Review the fields, complete any CAPTCHA, then click the website\'s own button.' };
    addLog('Sign-in assist: ' + bits.join(', '));
    st.loginScan = ASP.Login.scan();
    if (r.mobile || r.password) { toast('Sign-in fields filled – review and click the website\'s button.', 'ok'); if (st.sel) P.setStatus(st.sel.id, 'login_filled').then(softRefresh); }
    render();
  }
  async function startPrepFlow() {            // after OTP verify (Auto Slot or typed/verified by hand): close pop-ups → Take Your Appointment → Next Step → Confirm → upload page; then it stops (PDFs: press Upload)
    if (await S.session.get(FLOW_KEY) || st.auto) return;
    const at = (await S.session.get('asp_otpsent', 0)) || 0, vat = (await S.session.get('asp_verifyat', 0)) || 0;
    if (!(Date.now() - at < 15 * 60000 || Date.now() - vat < 5 * 60000)) return;
    if (onUploadPage() || ASP.Booking.isPayment() || onBookingPage()) return;
    if (!findByText(/take\s+your\s+appointment/i).length && !findByText(/^next\s+step\b/i).length && !confirmBtn()) return;     // only on the dashboard / instruction pages
    const p = await P.getSelected(); if (!p || !(await L.guard()).ok) return;
    S.session.remove('asp_otpsent'); S.session.remove('asp_verifyat');
    await flowSet({ pid: p.id, step: 'appt', ts: Date.now(), sentAt: 0, verifyAt: Date.now(), lastCode: '', nextAt: 0, since: Date.now(), prep: true });
    addLog('Signed in – closing pop-ups, Take Your Appointment → Next Step → Confirm, then the upload page opens.'); armPopups(); flowTick().catch(() => {});
  }
  function handleLogin() {
    const ld = st.loginDet;
    if (ld && ld.state === 'logged_in' && !st.loggedNotified && st.sel) {
      st.loggedNotified = true; countLogin();
      P.setStatus(st.sel.id, 'logged_in'); P.clearOtp(st.sel.id); st.otp = '';
      startPrepFlow().catch(() => {}); armPopups(); addLog('Login detected: ' + ld.evidence); toast('Login detected from the website.', 'ok'); notify('Login detected', 'The website shows you are signed in.'); S.session.remove('asp_pending'); softRefresh();
    } else if (!ld || ld.state !== 'logged_in') st.loggedNotified = false;
  }

  /* Auto-assist: read-only scan, then select the earliest date the site itself offers.
   * It highlights the booking button but NEVER clicks it. */
  const listed = (slots) => { const w = ASP.Booking.parseDateList(st.sel && st.sel.scanDates).set; const l = w.size ? slots.filter((x) => w.has(x.iso)) : slots.slice(); return st.sel && st.sel.rotation === 'backward' ? l.reverse() : l; };   // + ROTATION: backward = last date first   // SCAN DATE LIST filter
  async function autoAssist() {
    if (!st.settings.autoAssist || st.page !== 'slots' || st.auto || st.cycle || st.autoBusy || ASP.Booking.status().locked) return;
    st.autoBusy = true;
    try {
      if (!(await L.guard()).ok || !(await P.getSelected())) return;
      const slots = listed(ASP.Booking.scanSlots());
      if (!slots.length || st.autoSel === slots[0].iso) return;
      const r = ASP.Booking.selectSlot(slots[0]);
      if (!r.ok) return;
      st.autoSel = slots[0].iso; st.slots = slots; st.slotSel = slots[0].id;
      const b = ASP.Booking.findBookBtn(); if (b) D.highlight(b);
      addLog('Auto-assist selected earliest date ' + slots[0].label);
      toast('Earliest date ' + slots[0].label + ' selected. Review, then confirm booking in Appointment Slots.', 'ok');
      notify('Earliest slot selected', slots[0].label + ' – review and confirm the booking yourself.');
      render();
    } catch (e) { /* ignore */ } finally { setTimeout(() => { st.autoBusy = false; }, 3000); }
  }

  /* ---------- guided date cycle: every attempt is ONE user click; the helper only selects the next date ---------- */
  function stopCycle(msg) {
    if (msg !== undefined) st.auto = false;
    clearInterval(st.cdTimer); st.cdTimer = null; st.cycle = false; st.cdUntil = 0; st.cycleMsg = msg || '';
    if (msg) addLog(msg);
    render(true);
  }
  function startCooldown(msg) {
    clearInterval(st.cdTimer);
    st.cdUntil = Date.now() + st.settings.cooldownSec * 1000; st.cycleMsg = msg || 'Waiting before the next date…';
    st.cdTimer = setInterval(() => {
      const left = Math.ceil((st.cdUntil - Date.now()) / 1000);
      const n = $.view && $.view.querySelector('#cdText'); if (n) n.textContent = String(Math.max(0, left)).padStart(2, '0') + 's';
      if (left <= 0) { clearInterval(st.cdTimer); st.cdTimer = null; prepareNext(); }
    }, 1000);
    render(true);
  }
  async function prepareNext() {
    if (!st.cycle) return;
    try {
      if (!(await L.guard()).ok) return stopCycle('License inactive – stopped.');
      if (st.auto) return autoStep();
      st.page = ASP.pageType();
      if (st.page === 'payment') return stopCycle('Payment page opened – stopped. Pay manually.');
      if (st.page !== 'slots') return stopCycle('Next page opened – stopped.');
      const slots = ASP.Booking.scanSlots(); st.slots = slots;
      const wantedSlots = listed(slots);
      if (!wantedSlots.length) return startCooldown('No active date on the page right now. Looking again in ' + st.settings.cooldownSec + 's.');
      let next = wantedSlots.find((x) => !st.tried[x.id]), note = '';
      if (!next) { st.tried = {}; next = wantedSlots[0]; note = 'All active dates tried – starting again from the earliest. '; }
      ASP.Booking.selectSlot(next); st.slotSel = next.id;
      const b = ASP.Booking.findBookBtn(); if (b) D.highlight(b);
      st.cdUntil = 0; st.cycleMsg = note + 'Ready: ' + next.label + '. Press “Try this date now”.';
      toast('Next date ready: ' + next.label, 'ok'); notify('Next date ready', next.label + ' – press Try this date now.');
      render(true);
    } catch (e) { /* ignore */ }
  }
  /* ---------- automatic cycle: started and stoppable by the user; fixed cooldown; never touches CAPTCHA ---------- */
  let stepActive = false, startWait = false;
  function autoStart(force) {
    if (st.auto && st.autoBusy) return;
    if (stepActive && !force) {                                // an older step is still waiting for the website's answer: let it finish first, never two presses at once
      if (startWait) return; startWait = true; let n = 0;
      const iv = setInterval(() => { if (!stepActive || ++n > 40) { clearInterval(iv); startWait = false; autoStart(true); } }, 250); return;
    }
    st.payAt = 0; S.session.remove('asp_payat'); st.payLink = null; st.payLeft = null; st.payWarn1 = st.payWarn0 = false; S.session.remove('asp_paylink'); st.payDone = false; S.session.remove('asp_paydone'); st.payFail = false; S.session.remove('asp_payfail');
    clearInterval(st.cdTimer); st.cdTimer = null; st.autoBusy = false; st.nobook = 0;
    ASP.Booking.lock(null);                                   // a new user-pressed Start clears an old stop reason
    try { st.baseM = ASP.Booking.viewNow(); } catch (e) { st.baseM = null; }
    st.auto = true; st.cycle = true; st.autoUrl = location.pathname; st.attempts = 0; st.tried = {}; st.bookMsg = null; st.nextEmpty = false; st.lastIso = null; st.waitExtra = 0; st.pre = null;
    S.session.set('asp_autorun', { ts: Date.now(), url: location.href });
    addLog('Auto date + Booking started (every ' + st.settings.cooldownSec + 's).'); render(true); autoStep();
  }
  function findByText(re) {                       // real buttons first, then any clickable-looking element whose text matches (site buttons are often styled divs)
    const b = ASP.DOM.findButtons(re); if (b.length) return b;
    const out = [];
    document.querySelectorAll('div,span,p,li,label').forEach((el) => {
      const t = ASP.DOM.norm(el.innerText || ''); if (!t || t.length > 80 || !re.test(t) || !ASP.DOM.visible(el)) return;
      if (Array.from(el.children).some((c) => re.test(ASP.DOM.norm(c.innerText || '')) && ASP.DOM.visible(c))) return;   // innermost only
      let tgt = el.closest('button,a,[role="button"],[onclick]');
      for (let e = el, i = 0; !tgt && e && i < 4; e = e.parentElement, i++) if (getComputedStyle(e).cursor === 'pointer') tgt = e;
      out.push(tgt || el);
    });
    return Array.from(new Set(out));
  }
  /* Cloudflare box state after sign-in: "open" only when the page really has an EMPTY response field next to a visible widget.
   * If the site gives no readable response field, the box cannot be judged – then it never blocks the work (the site itself refuses what it does not accept). */
  const capOpen = () => {
    try {
      const w = Array.from(document.querySelectorAll('iframe[src*="challenges.cloudflare.com"],iframe[src*="recaptcha/api2/anchor"],iframe[src*="hcaptcha.com"]')).filter((f) => ASP.DOM.visible(f) && f.getBoundingClientRect().width > 50);
      if (!w.length) return false;
      const tok = Array.from(document.querySelectorAll('input[name="cf-turnstile-response"],textarea[name="g-recaptcha-response"],input[name="g-recaptcha-response"],textarea[name="h-captcha-response"]'));
      return tok.length > 0 && !tok.some((t) => t.value);          // solved as soon as ANY response field holds a token (a second, unused widget must not block forever)
    } catch (e) { return false; }
  };
  const capPending = () => { try { const tok = Array.from(document.querySelectorAll('input[name="cf-turnstile-response"]')); return tok.length > 0 && !tok.some((t) => t.value); } catch (e) { return false; } };   // Cloudflare box still “Verifying” (no token yet)
  const cfState = () => new Promise((res) => { try { chrome.runtime.sendMessage({ type: 'ASP_CF_STATE' }, (r) => { void chrome.runtime.lastError; res(r || null); }); } catch (e) { res(null); } setTimeout(() => res(null), 700); });   // reads the website's own Cloudflare widget state (read only)
  async function cfWaitGreen(maxMs) {        // 0 = nothing to wait for; otherwise the ms waited until the box turned green (or the limit)
    const t0 = Date.now(); let waited = false;
    for (;;) { const r = await cfState(); if (!r || !r.ok || !r.api || r.solved) return waited ? Date.now() - t0 : 0; waited = true; if (Date.now() - t0 > maxMs || st.upCancel) return Date.now() - t0; await sleep(60); }
  }
  const capBusy = () => capOpen();   // (a token field that stays empty on its own must never block the upload)
  const captchaWaiting = () => { try { return ASP.Login && ASP.Login.captchaBlocked && ASP.Login.captchaBlocked(); } catch (e) { return false; } };
  /* ---------- Auto Slot: one click runs the whole chain (state kept in session storage across page loads) ---------- */
  const FLOW_KEY = 'asp_flow', SIGNIN_URL = 'https://appointment.ivacbd.com/signin';
  const onOtpPage = () => /verify-login-phone-otp/i.test(location.pathname);
  const onSignin = () => /\/(signin|sign-in|login)(\/|$)/i.test(location.pathname) && !onOtpPage();
  /* the panel follows the running step: OTP tab → PDFs tab → IVAC tab → Slots tab */
  const FLOW_TAB = { start: 'login', otp: 'login', enter: 'login', verify: 'login', appt: 'login', nextstep: 'login', upload: 'docs', uploading: 'docs', next1: 'centre', centre: 'centre', slots: 'slots' };
  async function flowSet(f) {
    st.flow = f; if (f) await S.session.set(FLOW_KEY, f); else await S.session.remove(FLOW_KEY);
    if (f) { const ord = { start: 0, otp: 0, enter: 1, verify: 2, appt: 2, nextstep: 2, upload: 3, uploading: 3, next1: 4, centre: 4, slots: 5 }; st.flowLast = { pid: f.pid, cur: ord[f.step] === undefined ? 0 : ord[f.step], done: false }; await S.session.set('asp_flowlast', st.flowLast); }
    const tab = f && FLOW_TAB[f.step];
    if (tab && f.tab !== tab) { f.tab = tab; await S.session.set(FLOW_KEY, f); await goSection(tab); }
  }
  async function markFlowDone() { const l = st.flowLast || (await S.session.get('asp_flowlast', null)); if (!l) return; st.flowLast = Object.assign({}, l, { cur: 6, done: true }); await S.session.set('asp_flowlast', st.flowLast); render(true); }
  async function flowEnd(msg) { const f0 = st.flow; if (/payment page reached/i.test(msg || '')) await markFlowDone(); else { st.flowLast = null; await S.session.remove('asp_flowlast'); } await flowSet(null); if (otpLeft() > 0 && f0 && !(await otpReallySent(f0.ts))) await unlockOtp(); st.flowMsg = msg || ''; if (msg) addLog(msg); render(true); }
  function applyPick(f, i) {                                          // jump the flow to step i (0-5); the following steps then run in order
    const map = ['start', 'enter', 'appt', 'upload', 'next1', 'slots'], now = Date.now();
    f.step = map[i]; f.tab = FLOW_TAB[f.step]; f.nextAt = 0;     // f.tab = the tab stays where it is for the step you clicked; later steps switch tabs again
    f.since = now; f.verifyAt = 0; f.lastCode = ''; f.sentOtpAt = 0; f.sentAt = 0; f.otpAt = i === 1 ? now : 0; delete f.pick;
  }
  async function phFast(on) {
    on = !!on;                               // tells the phone (through the server) to heartbeat every 8 s (on) or every 60 s (off); the server forgets 'on' after 2 minutes by itself
    if (st.fastOn !== undefined && on === st.fastOn && (!on || Date.now() - (st.fastAt || 0) < 30000)) return;     // fastOn is unknown (undefined) on a freshly loaded page: then 'off' is sent once, in case the previous page left it on
    const r = await phCall({ cmd: 'fast', on: !!on });
    if (r && r.ok) { if (on !== st.fastOn && (on || st.fastOn === true)) addLog(on ? 'Phone line: quick mode ON (phone checks every ~8 s while the OTP is awaited).' : 'Phone line: quick mode OFF (back to the slow, battery-friendly check).'); st.fastOn = !!on; st.fastAt = Date.now(); }
  }
  /* ---------- Scheduled start: at the chosen date+time the normal Auto Slot starts by itself (login → OTP). Nothing else is automated. ---------- */
  const SCH_KEY = 'asp_sched';
  const fmtHMS = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(t / 86400), h = Math.floor(t % 86400 / 3600), m = Math.floor(t % 3600 / 60), x = t % 60; return (d ? d + 'd ' : '') + pad2(h) + ':' + pad2(m) + ':' + pad2(x); };
  const fmtClock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const ymd = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const fmtWhen = (ms) => { const d = new Date(ms); return ymd(d) === ymd(new Date()) ? fmtClock(ms) : d.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short' }) + ' · ' + fmtClock(ms); };
  function schFill(ms) { const d = new Date(ms), h = d.getHours(); st.schDate = ymd(d); st.schAP = h >= 12 ? 'PM' : 'AM'; st.schH = pad2(h % 12 || 12); st.schM = pad2(d.getMinutes()); st.schS = pad2(d.getSeconds()); }
  function schUnit(f, lbl) {
    const U = '<svg class="pbi" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>', D = '<svg class="pbi" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
    return '<div class="schu"><span class="schl">' + lbl + '</span><button type="button" class="schar" data-act="sch-step" data-f="' + f + '" data-d="1">' + U + '</button><input class="schv" id="sch' + f + '" inputmode="numeric" maxlength="2" autocomplete="off" value="' + esc(st['sch' + f] || '') + '"><button type="button" class="schar" data-act="sch-step" data-f="' + f + '" data-d="-1">' + D + '</button></div>';
  }
  function schHtml() {
    const armed = !!st.sch, edit = !armed || st.schEdit;
    let h = '';
    if (armed) h += '<div class="schbar" data-act="sch-toggle"><span><span class="schdot"></span>Auto Slot starts <b>' + esc(fmtWhen(st.sch.at)) + '</b></span><span class="schrt"><b class="schcd" id="schCd">' + fmtHMS(st.sch.at - Date.now()) + '</b><button type="button" class="schx" data-act="sch-cancel">✕ Cancel</button></span></div>';
    if (st.schOpen) {
      h += '<div class="schpop"><h4><svg class="pbi" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/><path d="M9 2h6"/></svg>Scheduled start' + (armed ? '<span class="schon"><span class="schdot"></span>ARMED</span>' : '') + '</h4>'
        + '<div class="small muted">One date and time for every profile. When it is reached, Auto Slot starts by itself: login → OTP.</div>'
        + (edit ? '<div class="schlbl">DATE · তারিখ</div><input type="date" class="schdate" id="schDate" value="' + esc(st.schDate || '') + '" min="' + ymd(new Date()) + '">'
          + '<div class="schlbl">TIME · সময়</div><div class="schtime">' + schUnit('H', 'HOUR') + '<span class="schc">:</span>' + schUnit('M', 'MIN') + '<span class="schc">:</span>' + schUnit('S', 'SEC')
          + '<div class="schap"><button type="button" data-act="sch-ap" data-v="AM" class="' + (st.schAP === 'AM' ? 'act' : '') + '">AM</button><button type="button" data-act="sch-ap" data-v="PM" class="' + (st.schAP === 'PM' ? 'act' : '') + '">PM</button></div></div>'
          + '<div class="row"><button class="btn pb pb-green" data-act="sch-arm"><svg class="pbi" viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>Set &amp; Arm</button><button class="btn pb pb-cy" data-act="sch-now">Now +1 min</button></div>'
          : '<div class="schbig">' + esc(new Date(st.sch.at).toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })) + ' · ' + esc(fmtClock(st.sch.at)) + '</div><div class="row"><button class="btn pb pb-red" data-act="sch-cancel"><svg class="pbi" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>Cancel</button><button class="btn pb pb-cy" data-act="sch-change"><svg class="pbi" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>Change time</button></div>')
        + '<div class="schnote">You still tick Cloudflare and press Enter on the site’s Confirm box. Payment is always yours. Keep this tab open and the computer awake (Chrome must stay open until the time).</div></div>';
    }
    return h;
  }
  function schRender() {
    if (!st.schRoot) return;
    const h = schHtml(); if (h === st.schCache) return;
    const a0 = root.activeElement; if (a0 && /^sch(H|M|S|Date)$/.test(a0.id)) return;     // never replace a box while it is being typed in
    st.schCache = h; st.schRoot.innerHTML = h; st.schRoot.style.display = h ? '' : 'none';
  }
  function schSet(v) { st.sch = v; st.schEdit = false; st.schCache = null; schRender(); st.stripCache = null; render(true); fastTick(); }
  function schInit() {
    const r = document.createElement('div'); r.id = 'schRoot'; r.className = 'schroot'; r.style.display = 'none';
    $.strip.insertAdjacentElement('afterend', r); st.schRoot = r;
    S.session.get(SCH_KEY, null).then((v) => { if (v && v.at > Date.now() - 2000) { st.sch = v; st.stripCache = null; render(true); } else if (v) S.session.remove(SCH_KEY); });
    setInterval(schTick, 250);
  }
  async function schTick() {
    try {
      const v = await S.session.get(SCH_KEY, null);                  // another tab may have armed, changed or cancelled it
      if ((v && v.at ? v.at : 0) !== (st.sch && st.sch.at ? st.sch.at : 0)) { st.sch = v && v.at ? v : null; st.schEdit = false; st.stripCache = null; render(true); fastTick(); }
      if (!st.sch) { schRender(); return; }
      const left = st.sch.at - Date.now();
      const cd = root.getElementById('schCd'); if (cd) cd.textContent = fmtHMS(left);
      schRender();
      if (left > 0) return;
      await S.session.remove(SCH_KEY); st.sch = null; st.schOpen = false; st.schCache = null; schRender(); st.stripCache = null;
      if (st.license.status !== 'active') { addLog('Scheduled start: time reached, but the licence is not active – nothing started.'); toast('Scheduled start: licence is not active.', 'warn'); return render(true); }
      const f = await S.session.get(FLOW_KEY, null);
      if (f && !f.paused) { addLog('Scheduled start: time reached – Auto Slot is already running, nothing new started.'); return render(true); }
      addLog('Scheduled start: time reached – starting Auto Slot.');
      if (st.sel) await guarded(async () => flowStart(st.sel.id)); else { toast('Scheduled start: no profile selected.', 'warn'); render(true); }
    } catch (e) { /* context invalidated */ }
  }
  async function schArm(ms) {
    if (st.license.status !== 'active') return toast('Licence is not active.', 'warn');
    if (!st.sel || !st.sel.mobile || !st.sel.password) return toast('Select a profile that has a mobile number and password first.', 'warn');
    if (!(ms > Date.now() + 1000)) return toast('That date and time has already passed. Choose a later one.', 'warn');
    await S.session.set(SCH_KEY, { at: ms }); st.schOpen = false;
    addLog('Scheduled start armed for ' + fmtWhen(ms) + '.');
    toast('Armed: Auto Slot will start ' + fmtWhen(ms) + '.' + (st.ph && st.ph.on ? '' : ' (The phone line is not connected – connect it in the OTP tab.)'), 'ok');
    schSet({ at: ms });
  }
  function schRead() {                                              // the three boxes + AM/PM + date → milliseconds (or null)
    const n = (id, lo, hi) => { const el = root.getElementById(id), v = el ? parseInt(el.value, 10) : NaN; return v >= lo && v <= hi ? v : null; };
    const h = n('schH', 1, 12), m = n('schM', 0, 59), x = n('schS', 0, 59), de = root.getElementById('schDate'), dv = de && de.value;
    if (h == null || m == null || x == null) return null;
    const mm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dv || ''); if (!mm) return null;
    const H = (h % 12) + (st.schAP === 'PM' ? 12 : 0);
    return new Date(+mm[1], +mm[2] - 1, +mm[3], H, m, x, 0).getTime();
  }
  async function schAct(act, el) {
    if (act === 'sch-toggle') { st.schOpen = !st.schOpen; st.schEdit = false; st.schCache = null; if (st.schOpen && !st.schH) schFill(Date.now() + 120000); return schRender(); }
    if (act === 'sch-change') { st.schEdit = true; if (st.sch) schFill(st.sch.at); st.schCache = null; return schRender(); }
    if (act === 'sch-cancel') { await S.session.remove(SCH_KEY); st.schOpen = false; addLog('Scheduled start cancelled.'); toast('Scheduled start cancelled.', 'ok'); return schSet(null); }
    if (act === 'sch-ap') { st.schAP = el.dataset.v; st.schCache = null; return schRender(); }
    if (act === 'sch-step') {
      const f = el.dataset.f, d = +el.dataset.d, lo = f === 'H' ? 1 : 0, hi = f === 'H' ? 12 : 59, inp = root.getElementById('sch' + f);
      let v = parseInt(inp && inp.value, 10); if (!(v >= lo && v <= hi)) v = lo;
      v += d; if (v > hi) v = lo; if (v < lo) v = hi;
      st['sch' + f] = pad2(v); st.schCache = null; return schRender();
    }
    if (act === 'sch-now') { const t = Math.floor((Date.now() + 60000) / 1000) * 1000; schFill(t); return schArm(t); }
    if (act === 'sch-arm') {
      const ms = schRead(); if (ms == null) return toast('Fill the date and the hour / minute / second boxes.', 'warn');
      schFill(ms); return schArm(ms);
    }
  }
  async function phRescue() {                              // safety net: if the live message never reached this page, take the code from the background / the server instead
    try {
      if (!(st.ph && st.ph.on) || st.license.status !== 'active') return;
      const onOtp = onOtpPage();
      if (!onOtp && Date.now() - (st.dbgAt || 0) < 10000) return;
      st.dbgAt = Date.now();
      const r = await phCall({ cmd: 'poll' }); if (!r || !r.ok) return;
      if (st.dbgSeen == null) st.dbgSeen = (await S.session.get('asp_dbgseen')) || 0;
      for (const e of r.dbg || []) if (e.t > st.dbgSeen) { st.dbgSeen = e.t; S.session.set('asp_dbgseen', e.t); addLog('Phone line (background): ' + e.s + ' – ' + new Date(e.t).toLocaleTimeString()); }
      if (!onOtp) return;
      const o = r.last, at0 = (st.otpPageAt || Date.now()) - 5000;
      if (o && !o.test && o.at >= at0 && Date.now() - o.at < 170000) {
        const key = o.code + ':' + o.at;
        if (key !== st.phSeenKey) { st.phSeenKey = key; o.srvLag = 0; st.ph.last = o; addLog('Phone OTP ' + o.code + ' taken from the background (the live message had not reached this page).'); phoneApply(o.code).catch(() => {}); return; }
      }
      if (!st.phSeenKey || !String(st.phSeenKey).length || st.phSeenKey.split(':')[1] < at0) {            // nothing yet for this OTP page: ask the server to resend a kept code (older Workers just ignore this)
        if (Date.now() - (st.lastAsk || 0) > 4000) { st.lastAsk = Date.now(); phCall({ cmd: 'last', since: at0 }); }
      }
    } catch (e) { /* safety net only */ }
  }
  async function fastTick() {                               // quick mode only while Auto Slot waits for the OTP (until it is verified) or a line test / Check now is running
    try {
      if (!(st.ph && st.ph.on)) return;
      const f = await S.session.get(FLOW_KEY, null);
      const want = !!(f && !f.paused && ['start', 'otp', 'enter', 'verify'].includes(f.step)) || (st.phTestWait && st.phTestWait > Date.now()) || (st.fastUntil && st.fastUntil > Date.now()) || !!(st.sch && st.sch.at - Date.now() <= 60000);
      await phFast(want);
    } catch (e) { /* only an optimisation */ }
  }
  async function phLiveTest(auto) {                          // asks the phone (through the server) to send a test code by itself – nothing to press on the phone
    st.phTest = null; st.phTestWait = Date.now() + (auto ? 75000 : 90000); st.phTestAuto = !!auto; clearTimeout(st.phTestTimer); phFast(true);
    st.phTestTimer = setTimeout(() => {
      if (!st.phTestWait) return; st.phTestWait = 0;
      const msg = auto ? 'Phone live test: no answer in 75 s (the phone is asleep or offline – or the app/Worker is older than v2.6).' : 'No test code in 90 s. The phone did not answer: its app may be asleep/offline, or the app is older than v2.5 / the Worker is not updated (then press “✉ SEND TEST CODE” in the app yourself).';
      if (!auto) st.phone = { ok: false, text: '✗ ' + msg }; addLog('Phone line test: ✗ ' + msg); render(true);
    }, auto ? 75000 : 90000);
    const r = await phCall({ cmd: 'test' });
    if (!r.ok) { clearTimeout(st.phTestTimer); st.phTestWait = 0; if (!auto) st.phone = { ok: false, text: '✗ ' + (r.error || 'Could not ask for a test.') }; addLog('Phone line test: ✗ ' + (r.error || 'could not ask')); return render(true); }
    if (!auto) st.phone = { ok: true, text: 'The phone was asked to send a test code – it answers with its next heartbeat (~8 s once quick mode is on, up to ~60 s the first time). Nothing to press on the phone.' };
    addLog(auto ? 'Phone live test asked (at Auto Slot start).' : 'Phone line test: asked the phone – waiting for its answer (~8 s, up to ~60 s the first time).'); render(true);
  }
  async function phoneCheckAtStart() {                       // runs beside the flow (never delays it): is the phone app answering right now?
    try {
      if (!(st.ph && st.ph.on) || !phNum(st.sel && st.sel.mobile) || !phSrv()) return;       // the phone line is not in use – nothing to warn about
      const r = await Promise.race([phCall({ cmd: 'check' }), sleep(5000).then(() => ({ ok: false, error: 'no answer' }))]);
      if (r.ok && r.state) phSet(r.state);
      const h = (r && r.state) || {}, ago = typeof h.hbAgo === 'number' && h.hbAgo >= 0 ? Math.round(h.hbAgo / 1000) : -1;
      if (r.ok && r.line === 'ok' && h.phone) { addLog('Phone line OK at start – phone app last seen ' + (ago >= 0 ? ago + ' s ago' : 'just now') + '.'); phLiveTest(true); return render(true); }
      const why = !r.ok ? 'the phone server did not answer' : r.line === 'off' ? 'this panel is not connected to the phone server' : 'the phone app is not answering' + (ago >= 0 ? ' (last seen ' + ago + ' s ago)' : '');
      addLog('⚠ Phone check at start: ' + why + '. The OTP may not arrive by itself – open the phone app and press Connect, or type the code yourself.');
      toast('Phone check: ' + why + '. Open the phone app and press Connect – or type the OTP yourself.', 'warn'); render(true);
    } catch (e) { /* the check is only a hint */ }
  }
  async function flowStart(id, from) {
    from = +from > 0 ? +from : 0; st.payAt = 0; S.session.remove('asp_payat'); st.payLink = null; st.payLeft = null; st.payWarn1 = st.payWarn0 = false; S.session.remove('asp_paylink'); st.payDone = false; S.session.remove('asp_paydone'); st.payFail = false; S.session.remove('asp_payfail');
    if (!(await L.guard()).ok) return toast('License inactive.', 'warn');
    await P.select(id); await refresh(); const p = await P.getSelected(); if (!p) return;
    if (!p.mobile || !p.password) return toast('This profile needs a mobile number and password.', 'warn');
    if (!from && otpLeft() > 0 && !(await S.session.get(FLOW_KEY)) && !(await otpReallySent(Date.now() - 125000))) await unlockOtp();
    if (!from && otpLeft() > 0) return toast('An OTP was just requested – Auto Slot / SEND OTP are locked for ' + fmtLeft(otpLeft()) + '. Enter the OTP and press VERIFY OTP.', 'warn');
    if (!from) { st.section = 'login'; st.focusOtp = true; focusOtpSoon(); }                      // the 2-minute SEND OTP timer and the “Fill Up The OTP” voice start only when the website really accepted the Send-OTP request (see HOOKS.sent)                      // 2-minute lock + cursor into the OTP box
    ASP.Booking.lock(null);
    S.session.remove('asp_upl'); S.session.remove('asp_upstate');
    const nf = { pid: p.id, step: 'start', ts: Date.now(), sentAt: 0, verifyAt: 0, lastCode: '' };
    if (from) { applyPick(nf, from); S.session.remove('asp_upl'); }
    await flowSet(nf);
    if (!from) { st.fastAt = 0; fastTick(); phoneCheckAtStart(); }
    st.flowMsg = 'Starting…'; addLog('Auto Slot started for ' + p.name + (from ? ' from step ' + (from + 1) : '')); toast('Auto Slot started – the OTP will be sent to your phone.', 'ok'); render(true); flowTick();
  }
  let flowTickLock = false;
  async function flowTick() {                          // never two ticks at once (the 600 ms and 150 ms timers could both pass the check while the first awaited storage → every PDF was uploaded twice)
    if (flowTickLock) return; flowTickLock = true;
    try { await flowTickRun(); } finally { flowTickLock = false; }
  }
  async function flowTickRun() {
    if (st.flowBusy) return;
    const f = await S.session.get(FLOW_KEY); st.flow = f || null; if (!f || st.auto) { if (!f) st.flowTabStep = ''; if (f && st.auto) await flowSet(null); return; }
    {                                                    // the panel follows the running step (also after a page reload): OTP → PDFs → IVAC → Slots; once per step, so a tab you open yourself stays open
      const tabFor = FLOW_TAB[f.step];
      if (tabFor && st.flowTabStep !== f.step) { st.flowTabStep = f.step; if (st.section !== tabFor && st.license.status === 'active') { st.section = tabFor; render(true); } }
    }
    if (f.paused) { const m = 'PAUSED – Auto Slot is on hold at this step. Press Resume to continue from here.'; if (st.flowMsg !== m) { st.flowMsg = m; render(true); } return; }
    if (['upload', 'uploading', 'next1', 'centre', 'slots'].includes(f.step) && !st.auto && !f.prep && onBookingPage()) {     // the date page is open: Auto Date Select starts at once – before any Cloudflare / earlier-step check can hold it back (Auto Date Select itself waits for an empty CAPTCHA box)
      f.step = 'slots'; await flowSet(f); await flowSet(null); st.flowMsg = ''; addLog('The date page is open – starting Auto Date Select.'); render(true); autoStart(); return;
    }
    if (['start', 'otp', 'enter', 'verify'].includes(f.step) && (onSignin() || onOtpPage()) && captchaWaiting()) {     // the page's token field says “empty” – ask the website's own Cloudflare widget (read only); if it reports solved the box is green and Auto Slot goes on
      const r = await cfState(); if (r && r.ok && r.api && r.solved) { ASP.Login.setCfSolved(Date.now()); if (!st.cfSolvedLog) { st.cfSolvedLog = true; addLog('The Cloudflare box is green (read from the widget itself) – continuing.'); } }
    }
    if (['start', 'otp'].includes(f.step) && onSignin() && !st.prefDone && captchaWaiting()) {      // sign-in page with an EMPTY Cloudflare box: the number and password are put on this same page now (nothing is pressed), so Sign In follows the moment the box turns green
      st.prefDone = true;
      try { const pp = await P.get(f.pid); if (pp && pp.mobile && pp.password) { const r = ASP.Login.prefill(pp); addLog('Cloudflare box is still empty – ' + (r.mobile || r.password ? 'number and password were put on this page' : 'number and password are already on this page') + '. Tick the box yourself; “Sign In Now” is pressed right after the green tick.'); } } catch (e) { /* ignore */ }
    }
    if ((['upload', 'uploading', 'next1', 'centre', 'slots'].includes(f.step) ? capOpen() : captchaWaiting()) && !['enter', 'verify'].includes(f.step) && !(['start', 'otp'].includes(f.step) && !onSignin() && !onOtpPage())) { const m = 'The “Verify you are human” box is empty – tick it yourself (it is never clicked for you). Auto Slot continues right after the green tick.'; if (st.flowMsg !== m) { st.flowMsg = m; render(true); } attention('cap', 'Click The captcha', 'Tick “Verify you are human” – Auto Slot continues right after.', 'Click The captcha'); return; }
    st.flowBusy = true;
    try {
      if (Date.now() - f.ts > 45 * 60000) return flowEnd('Auto Slot timed out.');
      if (!(await L.guard()).ok) return flowEnd('License inactive – Auto Slot stopped.');
      const p = await P.get(f.pid); if (!p) return flowEnd('Profile not found – Auto Slot stopped.');
      st.loginDet = ASP.Login.detectLogin();
      if (ASP.Booking.isPayment()) { await flowEnd('Payment page reached.'); return showPayAlert(); }
      if (f.prep && onUploadPage()) { await flowEnd('Upload page reached – press Upload in the PDFs tab to send the files.'); st.section = 'docs'; render(true); return; }
      if (['appt', 'nextstep', 'upload'].includes(f.step) && !onUploadPage()) {     // before the file upload: “Confirm” and “Next Step” are pressed the moment they are active, whatever order the site shows them in
        const cfm = confirmBtn();
        if (cfm) { st.flowMsg = 'Pressing “Confirm”…'; return; }                    // confirmTick (own 250 ms timer, escalating click methods) presses it
        if (f.step === 'upload') { const nb = findByText(/^next\s+step\b/i).find((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true'); if (nb && !findNoticeClose() && Date.now() - (f.since || 0) > 1500 && Date.now() - (st.nsAt || 0) > 800) { st.nsAt = Date.now(); st.flowMsg = 'Pressing “Next Step”…'; addLog('Pressing “Next Step”.'); pressEl(nb); return; } }
      }
      if (['upload', 'uploading', 'next1', 'centre', 'slots'].includes(f.step) && onBookingPage()) {      // the date page is open (whatever step the flow was on): the earlier steps are done – start Auto Date Select now
        f.step = 'slots'; await flowSet(f); await flowSet(null); st.flowMsg = ''; addLog('The date page is open – starting Auto Date Select.'); render(true); autoStart(); return;
      }
      const say = (m) => { if (st.flowMsg !== m) { st.flowMsg = m; render(true); } };
      if (f.step === 'start' || f.step === 'otp' || f.step === 'enter') {
        if (st.loginDet && st.loginDet.state === 'logged_in' && !onOtpPage()) { f.step = 'appt'; f.since = Date.now(); f.nextAt = 0; await flowSet(f); }
        else if (onOtpPage()) {
          if (f.step !== 'enter') { f.step = 'enter'; f.otpAt = Date.now(); await flowSet(f); }
          if (!f.otpAt) { f.otpAt = Date.now(); await flowSet(f); }
          const typed = (ASP.Otp.normalize((st.otp || '').trim()) || (st.otp || '').trim()), onSite = String(ASP.Login.readOtp() || '').replace(/[^A-Za-z0-9]/g, ''), need = (ASP.Login.otpLen && ASP.Login.otpLen()) || 0, code = onSite.length >= 4 && (!need || onSite.length === need) ? onSite : typed;      // boxes only count when ALL are filled (you may still be typing)
          if (/^[A-Za-z0-9]{4,8}$/.test(code || '') && code !== f.lastCode && Date.now() - f.verifyAt > 8000) {
            f.verifyAt = Date.now(); f.lastCode = code; f.step = 'verify'; await flowSet(f); say('OTP received – verifying…');
            await P.setOtp(p.id, code); await doVerify(p, code); return;
          }
          const left = Math.max(0, Math.ceil((f.otpAt + 120000 - Date.now()) / 1000));
          if (left <= 0) say('PENDING – waiting for you to enter the OTP and press VERIFY OTP. Auto Slot continues only after it is verified (press Stop or switch profile to cancel).');
          else say('Type the OTP from your phone now – time left ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + '. It is verified automatically.');
        } else if (onSignin()) {
          if (!f.sentOtpAt || Date.now() - f.sentOtpAt > 45000) { f.sentOtpAt = Date.now(); f.sentAt = Date.now(); f.step = 'otp'; await flowSet(f); say('Sending the OTP…'); await doSendOtp(p); }
        } else if (Date.now() - f.sentAt > 15000) { f.sentAt = Date.now(); await flowSet(f); say('Opening the sign-in page…'); location.href = SIGNIN_URL; }
      } else if (f.step === 'verify') {
        const gone = !onOtpPage() && !onSignin();
        if (gone || (st.loginDet && st.loginDet.state === 'logged_in')) { f.step = 'appt'; f.since = Date.now(); f.nextAt = 0; await flowSet(f); say('Signed in.'); countLogin(); armPopups(); }
        else if (Date.now() - f.verifyAt > 25000) { f.step = 'enter'; await flowSet(f); say('Verification did not go through – enter the OTP again.'); }
      } else if (f.step === 'appt' || f.step === 'nextstep') {
        // pop-ups are closed by popTick; then 'Take Your Appointment' -> (next page) 'Next Step'
        if (onUploadPage()) { f.step = 'upload'; await flowSet(f); return; }
        const re = f.step === 'appt' ? /take\s+your\s+appointment/i : /^next\s+step\b/i;
        const b = findByText(re).find((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true');
        const popOpen = !!findNoticeClose();
        if (!(await S.session.get(POP_KEY, null)) && popOpen) await armPopups();      // keep closing pop-ups on this page
        if (!st.nsFirst || st.nsFirst.href !== location.href + '|' + f.step) st.nsFirst = { href: location.href + '|' + f.step, t: Date.now() };
        const nsReady = true;                                                              // “Take Your Appointment” and “Next Step” are pressed the moment they are active (pop-ups gone)
        if (b && !popOpen && nsReady && Date.now() - (f.nextAt || 0) > 1500) { f.nextAt = Date.now(); await flowSet(f); say('Pressing “' + ASP.DOM.btnText(b) + '”…'); b.click(); f.pressed = (f.pressed || 0) + 1; if (f.step === 'appt') { f.step = 'nextstep'; } else { f.step = 'upload'; f.sentAt = Date.now(); } f.since = Date.now(); await flowSet(f); }
        else if (!b) {
          if (f.step === 'appt' && findByText(/^next\s+step\b/i).length) { f.step = 'nextstep'; await flowSet(f); }
          else say('Signed in. Waiting for “' + (f.step === 'appt' ? 'Take Your Appointment' : 'Next Step') + '” (pop-ups are closed automatically)…');
        }
      } else if (f.step === 'upload') {
        const n = Object.keys(await P.getSlotDocs(p.id)).length;
        if (!n) { say('PENDING – this profile has no PDF. Add the Primary PDF (Profiles tab ▸ Edit); Auto Slot continues by itself.'); }
        else if (onUploadPage()) { f.step = 'uploading'; await flowSet(f); say('Uploading PDFs…'); await runUploadFlow(p);
          const g = await S.session.get(FLOW_KEY); if (!g) return;
          if (st.upMsg && st.upMsg.ok) { g.step = 'next1'; g.nextAt = 0; g.since = Date.now(); await flowSet(g); }
          else { g.step = 'upload'; g.paused = Date.now(); g.pick = 3; await flowSet(g); st.flowMsg = ''; addLog('Upload not complete – Auto Slot is on hold at step 4 (fix the problem, then press Resume).'); render(true); } }
        else {                                                              // not on the upload page yet: press “Next Step” right away (again if the first press did not open it)
          const nb = findByText(/^next\s+step\b/i).find((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true');
          if (nb && !findNoticeClose() && Date.now() - (f.nextAt || 0) > 1500) { f.nextAt = Date.now(); await flowSet(f); say('Pressing “' + ASP.DOM.btnText(nb) + '”…'); nb.click(); }
          else say('Waiting for the file-upload page to open (it opens after “Next Step” – no link is opened early).');
        }
      } else if (f.step === 'next1') {
        // PDFs are in: press the website's Next/Continue to reach the page with the centre dropdown
        const cs = () => ASP.DOM.scanForm().selects.find((x) => x.kind === 'centre');
        if (cs() || /\/appointment\/mission/i.test(location.pathname) || findByText(/select\s+(your\s+)?ivac\s+cent(er|re)/i).length) { f.step = 'centre'; await flowSet(f); return; }
        const sc = findByText(/^\s*save\s*(&|and)\s*continue/i).find((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true');
        if (sc && Date.now() - (f.saveAt || 0) > 2500) { f.saveAt = Date.now(); await flowSet(f); say('Pressing “Save & Continue”…'); addLog('Pressed Save & Continue (Please Confirm Your Details).'); sc.click(); return; }
        if (onBookingPage()) { if (f.noDates) { await flowEnd('Date page reached.'); return; } f.step = 'slots'; await flowSet(f); return; }
        if (capOpen()) { f.since = Date.now(); say('Solve the Cloudflare CAPTCHA yourself – “Confirm All Information” is pressed right after.'); return; }
        if (Date.now() - (f.nextAt || 0) > 6000) {
          const b = findByText(/confirm\s+all\s+information|^(next|continue|proceed)\b/i).find((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true');
          if (b) { f.nextAt = Date.now(); await flowSet(f); say('Pressing “' + ASP.DOM.btnText(b) + '”…'); b.click(); }
          else say('PDFs done. Waiting for “Confirm All Information Is Correct” / the centre page…');
        }
      } else if (f.step === 'centre') {
        const D2 = ASP.DOM, matchO = matchOpt;
        say('Selecting IVAC center…');
        const mSel = D2.scanForm().selects.find((x) => x.kind === 'mission');
        if (mSel && p.mission && !(mSel.current > 0 && mSel.options.some((o) => o.i === mSel.current && o.value !== ''))) { const mo = matchO(mSel.options, p.mission); if (mo && mSel.current !== mo.i) { D2.setSelect(mSel.el, mSel.el.options[mo.i].value); await sleep(1200); } }
        if (!D2.scanForm().selects.some((x) => x.kind === 'centre')) {         // the site's own (non-<select>) dropdown: click it, then click an option
          const picked = await customCentre(p);
          if (!picked) { say('Waiting for the IVAC center list…'); return; }
          addLog('IVAC center selected: ' + picked);
          const nb2 = await waitFor(() => findByText(/confirm\s+mission|^(next|continue|proceed)\b/i).find((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true'), 6000);
          if (!nb2) { say('Waiting for “Confirm Mission & IVAC Center”…'); return; }
          addLog('Pressing “' + D2.btnText(nb2) + '”.'); pressEl(nb2);
          if (f.noDates) { await flowEnd('Mission & IVAC center confirmed.'); toast('Confirm Mission & IVAC Center done.', 'ok'); return; }
          f.step = 'slots'; f.since = Date.now(); await flowSet(f); return;
        }
        const cSel = await waitFor(() => { const c = D2.scanForm().selects.find((x) => x.kind === 'centre'); return c && c.options.filter((o) => !o.disabled).length > 1 ? c : null; }, 10000);
        if (!cSel) { say('Waiting for the IVAC center list…'); return; }
        let co = p.visaCentre ? matchO(cSel.options, p.visaCentre) : null;
        if (!co) co = cSel.options.find((o) => !o.disabled && o.value !== '' && !/^(select|choose|--)/i.test(o.text)) || null;   // whatever the page offers
        if (co) { D2.setSelect(cSel.el, cSel.el.options[co.i].value); addLog('IVAC center selected: ' + co.text); await sleep(900); }
        else addLog('No selectable IVAC center on the page – choose it yourself.');
        const nb = findByText(/confirm\s+mission|^(next|continue|proceed)\b/i).find((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true');
        if (!(co && nb)) { say('Waiting for the IVAC center / “Confirm Mission & IVAC Center”…'); return; }
        addLog('Pressing “' + D2.btnText(nb) + '”.'); nb.click();
        if (f.noDates) { await flowEnd('Mission & IVAC center confirmed.'); toast('Confirm Mission & IVAC Center done.', 'ok'); return; }
        f.step = 'slots'; f.since = Date.now(); await flowSet(f);
      } else if (f.step === 'slots') {
        if (onBookingPage()) { await flowSet(null); st.flowMsg = ''; addLog('Auto Slot reached the date page – starting auto date.'); render(true); autoStart(); }
        else say('PDFs done. Waiting for the date page to open (open it on the website if it does not open by itself).');
      }
    } catch (e) { /* keep ticking */ } finally { st.flowBusy = false; }
  }
  /* ---------- "NEED PAYMENT NOW" alert (sound + flashing banner + notification) ---------- */
  /* soft attention cue (3 short tones + notification + tab-title flash) – for the moments that need YOUR action */
  const attnAt = {};
  function attention(key, title, msg, say) {
    if (Date.now() - (attnAt[key] || 0) < 20000) return; attnAt[key] = Date.now();
    st.urgent = { title, msg, ts: Date.now() }; sbRender(); setTimeout(sbRender, 25500);
    notify(title, msg);
    if (st.settings.alertSound !== false && say) { speak(say); }
    else if (st.settings.alertSound !== false) { try { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) { const ac = new Ctx(); [660, 880, 1100].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.value = 0.2; o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + i * 0.22); o.stop(ac.currentTime + i * 0.22 + 0.18); }); } } catch (e) { /* audio blocked until the page was clicked once */ } }
    try { const o = document.title; document.title = '⚠ ' + title; setTimeout(() => { document.title = o; }, 8000); } catch (e) { /* ignore */ }
  }
  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return; const ac = new Ctx();
      [0, 0.35, 0.7, 1.05, 1.4, 1.75].forEach((t, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = i % 2 ? 880 : 1175; g.gain.value = 0.25; o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.25); });
    } catch (e) { /* audio blocked until the user interacts with the page */ }
  }
  function showPayAlert(force) {
    if (!force && !payOptionsReady()) { st.payAlertPending = st.payAlertPending || Date.now(); return; }   // “need payment” only once the payment options are really on the page
    st.payAlertPending = 0; markFlowDone(); st.payAt = Date.now(); S.session.set('asp_payat', st.payAt); st.section = 'payment';
    if (root.getElementById('payAlert')) return;
    const d = document.createElement('div'); d.id = 'payAlert'; d.className = 'alertbar';
    d.innerHTML = 'NEED PAYMENT NOW<small>Slot page passed – open the payment page and pay. Click to dismiss.</small>';
    d.addEventListener('click', () => { d.remove(); clearInterval(st.alertTimer); document.title = st.origTitle || document.title; });
    $.win.appendChild(d); setHidden(false); $.win.classList.remove('min');
    st.origTitle = st.origTitle || document.title; let on = false;
    clearInterval(st.alertTimer); st.alertTimer = setInterval(() => { on = !on; document.title = on ? '💳 NEED PAYMENT NOW' : st.origTitle; if (!root.getElementById('payAlert')) { clearInterval(st.alertTimer); document.title = st.origTitle; } }, 800);
    beep(); setTimeout(() => speakPay(2), 2100); setTimeout(beep, 9000); setTimeout(() => speakPay(2), 11100);
    notify('NEED PAYMENT NOW', 'The booking page moved on – complete the payment.');
  }
  async function checkHandoff() {
    const f = await S.session.get('asp_autorun');
    if (!f || Date.now() - f.ts > 30 * 60000) { if (f) await S.session.remove('asp_autorun'); return; }
    for (let i = 0; i < 30; i++) {                  // the website may still be drawing the page: give it up to 15 s before deciding anything
      if (location.href === f.url && onBookingPage()) return;                                   // still on the date page
      if (onSignin() || ASP.Booking.isPayment() || (location.href !== f.url && payOptionsReady())) break;
      await sleep(500);
    }
    if (location.href === f.url) return;            // same page, just slow – never a payment alert for that
    await S.session.remove('asp_autorun');
    if (onSignin()) return loginAlert();            // logged out while scanning: only the voice, no payment alarm, no text
    if (ASP.Booking.isPayment() || payOptionsReady()) showPayAlert();      // the alert only when payment really is on the page
  }
  const onBookingPage = () => !!(ASP.Booking.findBookBtn() && ASP.Booking.scanSlots().length);
  const pickSlot = (slots, bwd) => {                         // the order follows the DATE last tried, so a changing list never skips a date
    if (st.lastIso && slots.every((x) => x.iso)) return bwd ? ([...slots].reverse().find((x) => x.iso < st.lastIso) || slots[slots.length - 1]) : (slots.find((x) => x.iso > st.lastIso) || slots[0]);
    return bwd ? slots[slots.length - 1 - (st.attempts % slots.length)] : slots[st.attempts % slots.length];
  };
  async function preScan() {                                 // runs inside the pause between two attempts: reads the calendar only (no click on the website's buttons), leaves it on the month of the next date
    if (st.preBusy || !st.auto || st.autoBusy) return;
    st.preBusy = true;
    try {
      if (ASP.Booking.isPayment() || !onBookingPage()) return;
      const p = await P.getSelected(), key = String((p && p.scanDates) || '');
      const wanted = ASP.Booking.parseDateList(p && p.scanDates);
      const two = await ASP.Booking.scanTwoMonths({ filter: (x) => !wanted.set.size || wanted.set.has(x.iso), both: true, base: st.baseM });
      if (!st.auto || st.autoBusy) return;
      const d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      let slots = two.slots; if (wanted.set.size) slots = slots.filter((x) => wanted.set.has(x.iso)); slots = slots.filter((x) => !x.iso || x.iso > today);
      st.pre = { two, at: Date.now(), key };
      if (slots.length) { const slot = pickSlot(slots, p && p.rotation === 'backward'); await ASP.Booking.showMonth(slot.date); }
    } catch (e) { st.pre = null; } finally { st.preBusy = false; }
  }
  function startTicker() {
    clearInterval(st.cdTimer);
    st.cdTimer = setInterval(() => {
      const left = Math.max(0, Math.ceil((st.cdUntil - Date.now()) / 1000));
      const n = $.view && $.view.querySelector('#cdText'); if (n) n.textContent = String(left).padStart(2, '0') + 's';
      const c = $.view && $.view.querySelector('#cntText'); if (c) c.textContent = String(st.attempts).padStart(3, '0');
      if (st.auto && !st.autoBusy && !st.preBusy && !st.pre && left > 0 && left <= 4) preScan();      // the last seconds of the pause: look at the calendar already, so Booking can be pressed the moment the timer ends
      if (st.cdUntil && Date.now() >= st.cdUntil && !st.autoBusy) { clearInterval(st.cdTimer); st.cdTimer = null; st.cdUntil = 0; prepareNext(); }
    }, 500);
  }
  async function autoStep() {
    if (!st.auto || st.autoBusy) return;
    st.autoBusy = true; stepActive = true;
    try {
      if (!(await L.guard()).ok) return endAuto('License inactive – stopped.');
      const p = await P.getSelected();
      if (ASP.Booking.isPayment()) return endAuto('Payment page opened – auto stopped. Pay manually.');
      if (location.pathname !== st.autoUrl && onBookingPage() && !ASP.Booking.isPayment()) st.autoUrl = location.pathname;   // the site only changed its address while drawing the same date page
      if (location.pathname !== st.autoUrl) return endAuto('Next page opened – auto date selection is OFF.');
      if (st.attempts >= (st.settings.maxAttempts || 300)) return endAuto('Attempt limit (' + (st.settings.maxAttempts || 300) + ') reached – stopped.');
      if (capOpen()) { st.cycleMsg = 'Verification (CAPTCHA) not solved yet – solve it yourself; auto continues after.'; attention('cap', 'Click The captcha', 'Tick “Verify you are human” – auto continues right after.', 'Click The captcha'); render(true); st.autoBusy = false; return setTimeout(autoStep, 3000); }
      if (!onBookingPage()) {
        st.nobook = (st.nobook || 0) + 1;                     // calendar may still be loading – look a few more times before giving up
        if (st.nobook <= 6 * (+st.settings.patience || 1)) { st.cycleMsg = 'Looking for circled dates and the Booking button… (' + st.nobook + '/' + 6 * (+st.settings.patience || 1) + ')'; render(true); st.autoBusy = false; return setTimeout(autoStep, 2500); }
        if (st.attempts > 0) return endAuto('Booking page is gone – next page opened. Auto date selection is OFF.');
        return endAuto('No circled dates / Booking button on this page. Open the date page first.');
      }
      st.nobook = 0;
      const wanted = ASP.Booking.parseDateList(p && p.scanDates);
      if (wanted.bad.length && !st.badWarned) { st.badWarned = true; toast('SCAN DATE LIST: cannot read ' + wanted.bad.join(', '), 'warn'); }
      const keepFn = (x) => !wanted.set.size || wanted.set.has(x.iso);
      if (st.preBusy) await waitFor(() => !st.preBusy, 4000);
      let usedPre = false, two;
      if (st.pre && Date.now() - st.pre.at < 9000 && st.pre.key === String((p && p.scanDates) || '')) { two = st.pre.two; usedPre = true; }
      else two = await ASP.Booking.scanTwoMonths({ filter: keepFn, both: true, base: st.baseM });
      st.pre = null;   // searches the current month AND the next month; the dates that show active in either are tried, earliest first
      if (two.nextScanned) st.nextEmpty = !two.nextHad;
      if (!st.auto) return;
      let slots = two.slots; if (wanted.set.size) slots = slots.filter((x) => wanted.set.has(x.iso));
      { const d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');      // the site never books the same day: today and earlier dates are left out of the list
        const before = slots.length; slots = slots.filter((x) => !x.iso || x.iso > today); if (slots.length < before && !st.pastNoted) { st.pastNoted = true; addLog('Today (' + today + ') and earlier dates are skipped – the website does not book the same day.'); } }
      st.slots = slots;
      { const sig = two.months.join('+') + ': ' + (slots.map((x) => x.label.slice(4, 10)).join(', ') || 'none'); if (sig !== st.lastScanSig) { st.lastScanSig = sig; addLog('Date scan – ' + sig); } }
      if (!slots.length) {
        st.cycleMsg = (wanted.set.size ? 'None of the ' + wanted.set.size + ' listed dates is open' : 'No active date') + ' in ' + two.months.join(' + ') + ' – scanning again in 4s.'; render(true);
        st.autoBusy = false; return setTimeout(autoStep, 4000);
      }
      const bwd = p && p.rotation === 'backward';                // Forward = earliest → latest, Backward = latest → earliest
      const prevIso = st.lastIso, slot = pickSlot(slots, bwd);
      st.lastIso = slot.iso || null;
      const back = await ASP.Booking.showMonth(slot.date);       // calendar may be on the other month
      if (back && back.slot) Object.assign(slot, back.slot);
      const selAt = Date.now(); st.cdUntil = selAt + st.settings.cooldownSec * 1000; startTicker();
      const sel = ASP.Booking.selectSlot(slot);
      if (!sel.ok && usedPre) { st.lastIso = prevIso; addLog('The date list changed since the early look – scanning again now.'); st.autoBusy = false; return setTimeout(autoStep, 150); }
      if (!sel.ok) { st.cycleMsg = sel.error; st.autoBusy = false; return render(true); }
      if (!sel.shown && sel.dd) { const t0 = Date.now(); while (st.auto && Date.now() - t0 < 1500 && (document.body.innerText || '').indexOf(sel.dd) < 0) await new Promise((r) => setTimeout(r, 100)); sel.shown = (document.body.innerText || '').indexOf(sel.dd) >= 0; }   // give the page up to 1.5 s to show the chosen date in its header
      if (!st.auto) return;
      st.slotSel = slot.id; st.attempts += 1;
      st.cycleMsg = 'Attempt ' + st.attempts + ': date ' + slot.label + ' selected' + (sel.shown ? ' (page shows ' + sel.dd + ')' : ' (page header did not show ' + sel.dd + ')') + ' → Booking pressed.';
      addLog(st.cycleMsg); render(true);
      await new Promise((r) => setTimeout(r, 900));
      if (!st.auto) return;
      if (capOpen()) {                                   // never clicked for you: wait for your own tick, then Continue Booking
        st.cycleMsg = 'Date ' + slot.label + ' selected. Tick “Verify you are human” yourself – Continue Booking is pressed right after the green tick.'; attention('cap', 'Click The captcha', 'Date ' + slot.label + ' selected – tick “Verify you are human”; Continue Booking follows.', 'Click The captcha'); render(true);
        const okc = await waitFor(() => !st.auto || !capOpen(), 600000); if (!st.auto) return;
        if (!okc) { st.autoBusy = false; return setTimeout(autoStep, 1000); }
        await new Promise((r) => setTimeout(r, 700));
      }
      {                                                  // the website's own “Continue Booking” stays disabled until its checks (Cloudflare tick) are done: wait for the button itself to become active – never press a disabled button, never lose the attempt silently
        const btnOn = () => { const b = ASP.Booking.findBookBtn(); return !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true'; };
        if (!btnOn()) {
          addLog('Date ' + slot.label + ' selected – “Continue Booking” is not active yet (Cloudflare / page still loading). Waiting for it…');
          st.cycleMsg = 'Date ' + slot.label + ' selected. Waiting for “Continue Booking” to become active (tick Cloudflare if it is open).'; render(true);
          const okb = await waitFor(() => !st.auto || btnOn(), 90000); if (!st.auto) return;
          if (!okb) { addLog('“Continue Booking” stayed disabled for 90 s – trying the next date.'); st.autoBusy = false; return render(true); }
          addLog('“Continue Booking” is active – pressing it.'); await new Promise((r) => setTimeout(r, 300));
        }
      }
      if (Date.now() - selAt > 2500) st.cdUntil = Math.max(st.cdUntil || 0, Date.now() + (+st.settings.cooldownSec || 20) * 1000);   // the button made us wait (Cloudflare/page): the pause is counted from the real press, so two presses are never closer than the set time
      const r = await ASP.Booking.submit(1, 5000);
      if (!st.auto) return;
      if (!r.ok) { addLog('Booking not sent: ' + r.error); st.bookMsg = { ok: false, text: r.error }; st.autoBusy = false; return render(true); }
      const x = r.result; st.tried[slot.id] = x.outcome;
      st.bookMsg = { ok: false, text: x.message };
      addLog('Booking outcome for ' + slot.label + ': ' + x.outcome);
      if (x.outcome === 'ratelimit') { notify('Stopped', x.message); return endAuto(x.message); }
      if (x.outcome === 'payment') { notify('Payment required', 'Complete payment manually.'); return endAuto('Payment page opened – auto stopped. Pay manually.'); }
      if (x.outcome === 'wait') { st.waitExtra = Math.min(30, (st.waitExtra || 0) + 5); st.cdUntil = Math.max(st.cdUntil || 0, Date.now() + ((+st.settings.cooldownSec || 20) + st.waitExtra) * 1000); addLog('The website asked to wait – nothing was booked. Next try after ' + ((+st.settings.cooldownSec || 20) + st.waitExtra) + 's (+' + st.waitExtra + 's).'); }
      await new Promise((r) => setTimeout(r, 1200));
      if (ASP.Booking.isPayment()) return endAuto('Payment page opened – auto stopped. Pay manually.');
      for (let w = 0; w < 14 && st.auto && location.pathname === st.autoUrl && !onBookingPage(); w++) await new Promise((r) => setTimeout(r, 500));   // the site may redraw the calendar/button for a moment after Booking: wait up to 7 s before deciding the page really changed
      if (!st.auto) return;
      if (location.pathname !== st.autoUrl || !onBookingPage()) { if (p) P.setStatus(p.id, 'booked'); notify('Next page opened', 'Auto date selection is OFF.'); return endAuto('Next page opened – auto date selection is OFF.'); }
      st.cycleMsg = 'Page did not change. Next date in ' + st.settings.cooldownSec + 's cycle.'; st.autoBusy = false; render(true);
    } catch (e) { endAuto('Auto stopped: ' + (e && e.message || e)); } finally { st.autoBusy = false; stepActive = false; }
  }
  function loginAlert() {                           // sign-in page reached during the date scan: voice only
    if (st.settings.alertSound === false) return;
    speak('login');
  }
  function endAuto(msg) {
    st.autoEndAt = Date.now();
    addLog('Auto Date Select ended: ' + (msg || '(no reason given)') + ' [page: ' + location.pathname + ', date list on page: ' + (ASP.Booking.scanSlots().length) + ', booking button: ' + ((ASP.Booking.findBookBtn() && ASP.DOM.btnText(ASP.Booking.findBookBtn())) || 'none') + ']');
    if (onSignin()) { st.flowLast = null; S.session.remove('asp_flowlast'); st.auto = false; st.autoBusy = false; S.session.remove('asp_autorun'); clearInterval(st.cdTimer); st.cdTimer = null; st.cycle = false; st.cdUntil = 0; st.cycleMsg = ''; render(true); return loginAlert(); }
    const moved = /next page|payment|gone/i.test(msg || ''); st.auto = false; st.autoBusy = false; S.session.remove('asp_autorun'); stopCycle(msg); if (moved) showPayAlert(); }
  async function tryDate() {
    await guarded(async () => {
      const p = await P.getSelected(); if (!p) return toast('Select or create a profile first.', 'warn');
      const slots = ASP.Booking.scanSlots(); st.slots = slots;
      const slot = slots.find((x) => x.id === st.slotSel) || slots.find((x) => !st.tried[x.id]) || slots[0];
      if (!slot) { st.bookMsg = { ok: false, text: 'No active date is on the page right now. Press Find dates.' }; return render(true); }
      const sel = ASP.Booking.selectSlot(slot); if (!sel.ok) { st.bookMsg = { ok: false, text: sel.error }; return render(true); }
      st.slotSel = slot.id; st.cycle = true; st.attempts += 1; addLog('Attempt ' + st.attempts + ': date ' + slot.label + ' + Booking clicked'); render(true);
      await new Promise((r) => setTimeout(r, 500));
      const r = await ASP.Booking.submit(st.settings.cooldownSec);
      if (!r.ok) { st.bookMsg = { ok: false, text: r.error }; toast(r.error, 'warn'); return render(true); }
      const x = r.result; st.tried[slot.id] = x.outcome;
      st.bookMsg = { ok: x.outcome === 'success', pay: x.outcome === 'payment', text: ({ success: 'Website answer: ', failure: 'Not accepted: ', payment: 'Payment required: ', wait: 'Website says wait: ', unknown: '' }[x.outcome]) + x.message };
      addLog('Booking outcome for ' + slot.label + ': ' + x.outcome);
      if (x.outcome === 'success') { st.bookedOk = true; P.setStatus(p.id, 'booked'); notify('Booking response received', x.message.slice(0, 150)); softRefresh(); return stopCycle('The website accepted the request. Check the page that opened.'); }
      if (x.outcome === 'payment') { notify('Payment required', 'Complete payment manually on the website.'); return stopCycle('Payment page opened – stopped. Pay manually.'); }
      if (x.outcome === 'failure') notify('Booking not accepted', x.message.slice(0, 150));
      startCooldown('Not accepted. The next date is selected in ' + st.settings.cooldownSec + 's.');
    });
  }

  /* ---------- SEND OTP / VERIFY OTP / PDF upload flows (one press = one click on the website's own button) ---------- */
  const UPLOAD_URL = 'https://appointment.ivacbd.com/appointment/file-upload';
  const onUploadPage = () => /(^|\.)appointment\.ivacbd\.com$/i.test(location.hostname) && /\/appointment\/file-upload/i.test(location.pathname);

  const NAV_KEY = 'asp_nav';
  async function goSection(sec) { st.section = sec; await S.session.set(NAV_KEY, { sec, ts: Date.now() }); render(true); }
  const OTP_LOCK = 'asp_otplock';
  const otpLeft = () => Math.max(0, Math.ceil(((st.otpLockUntil || 0) - Date.now()) / 1000));
  const fmtLeft = (n) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  const OTP_SENT_KEY = 'asp_otpSentAt';
  async function unlockOtp() { st.otpLockUntil = 0; await S.session.remove(OTP_LOCK).then(() => { try { sessionStorage.removeItem('asp_otplk'); } catch (e) { /* mirror only */ } }); render(true); }
  async function otpReallySent(since) { const t = (await S.session.get(OTP_SENT_KEY)) || 0; return t > (since || 0); }
  async function lockOtp() { S.session.set('asp_otpsent', Date.now()); st.otpLockUntil = Date.now() + 120000; try { sessionStorage.setItem('asp_otplk', String(st.otpLockUntil)); } catch (e) { /* mirror only */ } await S.session.set(OTP_LOCK, { until: st.otpLockUntil }); st.verStart = 0; S.session.remove(VT_KEY); updVerTimer(); }
  /* ---------- timer that starts at 00:00 when the OTP is verified; shown in its own box left of the panel ---------- */
  const VT_KEY = 'asp_vtimer';
  async function startVerTimer() { st.verStart = Date.now(); await S.session.set(VT_KEY, { start: st.verStart }); updVerTimer(); }
  function closeVerTimer() { st.verStart = 0; S.session.remove(VT_KEY); updVerTimer(); }
  function updVerTimer() {
    const b = $.vtimer; if (!b) return;
    if (!st.verStart || $.win.classList.contains('hidden')) { b.classList.add('hidden'); return; }
    const t = Math.max(0, Math.floor((Date.now() - st.verStart) / 1000)), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), sec = t % 60, p2 = (n) => String(n).padStart(2, '0');
    $.vtime.textContent = (h ? p2(h) + ':' : '') + p2(m) + ':' + p2(sec);
    b.classList.remove('hidden');
    const r = $.win.getBoundingClientRect(), w = b.offsetWidth || 130;
    b.style.top = r.top + 'px'; b.style.left = (r.left >= w + 18 ? r.left - w - 10 : r.right + 10) + 'px';    // left of the panel (right side if there is no room)
  }
  function focusOtpSoon() {                          // keep the cursor in the OTP box for a few seconds (re-renders / the site's form can steal focus)
    let n = 0; clearInterval(st.focusTimer);
    st.focusTimer = setInterval(() => {
      const i = $.view && $.view.querySelector('#otpInput'), a = root.activeElement;
      if (i && st.section === 'login' && a !== i && !(a && $.view.contains(a))) { try { i.focus(); } catch (e) {} }
      if (++n >= 16 || (a === i && n > 6)) clearInterval(st.focusTimer);
    }, 300);
  }
  async function otpButton(id) {                       // profile-card "OTP": send, go to OTP tab, lock Send for 2 min, cursor into the OTP box
    if (!st.sel || st.sel.id !== id) await switchProfile(id);
    const p = await P.getSelected(); if (!p) return toast('Select or create a profile first.', 'warn');
    st.section = 'login'; st.focusOtp = true; await lockOtp(); render(true); focusOtpSoon();
    const onSignin = /(^|\.)appointment\.ivacbd\.com$/i.test(location.hostname) && /\/(signin|sign-in|login)/i.test(location.pathname);
    if (!onSignin) { await S.session.set('asp_pending', { action: 'fillLogin', click: true, ts: Date.now() }); addLog('Opening the official sign-in page'); toast('Opening the official sign-in page…'); location.href = 'https://appointment.ivacbd.com/signin'; return; }
    focusOtpSoon(); toast('Sending OTP request…'); doSendOtp(p).then(() => { st.section = 'login'; st.focusOtp = true; render(true); focusOtpSoon(); });
  }
  // the website accepted the Send-OTP request: count it right away (the page may navigate a moment later)
  async function countLogin() {               // +1 on the profile for every successful verify / sign-in (once per verification)
    try { const id = st.selId; if (!id) return; const vt = (await S.session.get(VT_KEY, null)) || {}, vs = st.verStart || vt.start || 0; const last = await S.session.get('asp_cntVs', 0); if (!vs || vs === last) return; await S.session.set('asp_cntVs', vs);
      const c = (await S.get('asp_otpcounts', {})) || {}; c[id] = (c[id] || 0) + 1; await S.set('asp_otpcounts', c); st.otpCounts = c; softRefresh(); } catch (e) { /* ignore */ }
  }
  ASP.Login.HOOKS.sent = async () => { try { if (otpLeft() <= 0) { try { sessionStorage.setItem('asp_otplk', String(Date.now() + 120000)); } catch (e) { /* mirror only */ } } await S.session.set(OTP_SENT_KEY, Date.now()); if (otpLeft() <= 0) { await lockOtp(); attention('otp', 'Fill Up The OTP', 'The OTP box is ready – type the SMS code.', 'Fill Up The OTP'); } } catch (e) { /* ignore */ } };     // an accepted Send-OTP request starts the 2-minute timer (it may have been stopped by an earlier refused try)
  async function doSendOtp(p) {
    const cfGreen = async () => { try { const r = await cfState(); if (r && r.ok && r.api && r.solved) return true; return Array.from(document.querySelectorAll('input[name="cf-turnstile-response"]')).some((t) => t.value); } catch (e) { return false; } };
    if (onSignin() && Date.now() - performance.timeOrigin > 240000 && await cfGreen()) { if (!st.oldGreenLog) { st.oldGreenLog = true; addLog('The sign-in page is older than 4 minutes but the Cloudflare box shows a green tick – continuing on this page (no reload). If the website refuses the tick, a new one is awaited and Sign In is pressed again.'); } }
    else if (onSignin() && Date.now() - performance.timeOrigin > 240000) {       // a Cloudflare tick older than ~5 minutes is refused by the website: load the sign-in page again for a fresh one (the flow continues by itself) – only when the box is NOT green now
      addLog('The sign-in page has been open for over 4 minutes and the Cloudflare box is not green – reloading the page for a fresh one…');
      try { const f = await S.session.get(FLOW_KEY, null); if (f) { f.sentOtpAt = 0; await S.session.set(FLOW_KEY, f); } } catch (e) { /* ignore */ }
      await sleep(300); location.reload(); return;
    }
    { const w = await cfWaitGreen(60000); if (w) addLog('Waited ' + Math.round(w / 100) / 10 + ' s for the Cloudflare box to turn green before pressing “Sign In Now”.'); }
    let r = await ASP.Login.clickSend(p);
    for (let k = 0; k < 3 && !r.ok && /captcha verification failed/i.test(r.text || ''); k++) {      // the website resets the box after refusing a tick: wait for the new green tick and press again
      addLog('The website refused the Cloudflare tick (“Captcha verification failed”) – waiting for a new green tick, then trying again (' + (k + 1) + ' of 3).');
      await sleep(1500); await cfWaitGreen(60000); r = await ASP.Login.clickSend(p);
    }
    const syncLock = async (x) => {                    // the 2-minute SEND OTP timer runs only while an OTP was really requested: a refused / unanswered Sign In stops it at once, an accepted one starts it again
      try { if (x.goto || (x.ok && !x.noResponse)) { if (otpLeft() <= 0) await lockOtp(); } else if (!x.ok && !(await otpReallySent(Date.now() - 20000)) && otpLeft() > 0) await unlockOtp(); } catch (e) { /* timer only */ }
    };
    await syncLock(r);
    {                                                  // Auto Slot only: when the website does not answer / errors, press “Sign In Now” again the moment the button is active and the Cloudflare box is green (no fixed pause)
      const flowAlive = async () => { try { const f = await S.session.get(FLOW_KEY, null); return !!(f && !f.paused && ['start', 'otp'].includes(f.step) && onSignin()); } catch (e) { return false; } };
      const retryable = (x) => !x.goto && (x.noResponse || !x.ok) && (x.noResponse || x.status === 0 || x.status >= 500 || /captcha verification failed/i.test(x.text || '') || (x.status === undefined && /still disabled|not finished|solve the captcha/i.test(x.text || '')));
      const stopNow = (x) => x.status === 429 || x.status === 401 || /\b429\b|too many|locked|blocked|invalid cred/i.test((x.message || '') + ' ' + (x.text || ''));
      const max = Math.min(200, Math.max(1, Math.round(+st.settings.signinRetries || 30)));
      let n = 0;
      while ((!r.ok || r.noResponse) && !r.goto && n < max && retryable(r) && !stopNow(r) && await flowAlive()) {
        n++; ASP.Login.setCfSolved(0);
        addLog('Sign In failed (' + (r.status !== undefined ? 'HTTP ' + r.status : r.noResponse ? 'no answer' : 'not pressed') + ') – pressing again as soon as the button is active and the Cloudflare box is green (retry ' + n + ' of ' + max + ').');
        const t0 = Date.now(); let lastCf = 0, lastAlive = Date.now(), ready = false, alive = true;
        while (Date.now() - t0 < 300000) {
          if (ASP.Login.sendReady()) { ready = true; break; }
          if (Date.now() - lastCf > 400) { lastCf = Date.now(); const cs = await cfState(); if (cs && cs.ok && cs.api && cs.solved) ASP.Login.setCfSolved(Date.now()); if (ASP.Login.sendReady()) { ready = true; break; } }
          if (Date.now() - lastAlive > 700) { lastAlive = Date.now(); if (!(await flowAlive())) { alive = false; break; } }
          await sleep(80);
        }
        if (!alive) break;
        if (!ready) { addLog('Sign In retry: the button / Cloudflare box did not become ready for 5 minutes – stopping the quick retries (the normal Auto Slot cycle continues).'); break; }
        r = await ASP.Login.clickSend(p); await syncLock(r);
      }
      if (n) addLog((r.ok && !r.noResponse) || r.goto ? 'Sign In went through after ' + n + ' quick ' + (n === 1 ? 'retry' : 'retries') + '.' : (stopNow(r) ? 'Quick retries stopped: the website answered with a refusal that repeating cannot fix (' + (r.status !== undefined ? 'HTTP ' + r.status : 'see message') + ').' : n >= max ? 'Quick retries stopped after ' + max + ' tries.' : 'Quick retries ended.'));
      if (n && (!r.ok || r.noResponse) && !r.goto && (stopNow(r) || n >= max)) attention('login', 'Sign In stopped', r.text, 'Please log in');
    }
    st.fillMsg = { ok: r.ok, text: r.text }; addLog('Send OTP: ' + r.text);
    st.loginScan = ASP.Login.scan();
    if (!r.ok && !r.goto && !(await otpReallySent(Date.now() - 20000))) await unlockOtp();
    if (r.ok) { P.setStatus(p.id, 'login_filled').then(softRefresh); toast(r.text, 'ok'); } else toast(r.text, 'warn');
    render(true);
    if (r.goto) { await S.session.set('asp_pending', { action: 'otpPage', ts: Date.now() }); await sleep(900); ASP.Login.HOOKS.goto(r.goto); }
  }

  /* ---------- auto-close the website's information pop-ups after a successful OTP verify ---------- */
  const POP_KEY = 'asp_popclose';
  const visSmall = (el) => { try { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 4 && r.height > 4 && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05; } catch (e) { return false; } };
  const vis = (el) => { try { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 40 && r.height > 30 && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05; } catch (e) { return false; } };
  const confirmBtn = () => {                                              // the “Confirm to continue” box → its Confirm button (only when it is active)
    if (!/confirm\s+to\s+continue|proceed\s+to\s+upload/i.test(document.body ? (document.body.innerText || '') + ' ' + (document.body.textContent || '') : '')) return null;
    const ok = (x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true' && vis(x);
    try {                                                                 // structure-independent: find the word “Confirm” itself, then climb while the element still holds only that word (button, wrapper, icon…)
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!/^\s*confirm\s*$/i.test(n.nodeValue || '')) continue;
        let e = n.parentElement, top = null;
        while (e && e !== document.body && /^\s*confirm\s*$/i.test(e.innerText || e.textContent || '')) { top = e; e = e.parentElement; }
        if (!top) continue; const r0 = top.getBoundingClientRect(), cs0 = getComputedStyle(top);
        if (r0.width < 20 || r0.height < 10 || cs0.display === 'none' || cs0.visibility === 'hidden' || +cs0.opacity < 0.05) continue;
        if (top.disabled || top.getAttribute('aria-disabled') === 'true') continue;
        return top;
      }
    } catch (e0) { /* fall through to the older search */ }
    let r = findByText(/^\s*confirm\s*$/i).find(ok); if (r) return r;
    r = findByText(/^\s*confirm\b(?!\s+to\s+continue)/i).find((x) => ok(x) && (x.innerText || '').trim().length <= 24); if (r) return r;   // “Confirm” + arrow icon, any wrapper
    const hit = Array.from(document.querySelectorAll('button,[role="button"],a,div,span')).find((x) => vis(x) && /^\s*confirm\s*$/i.test((x.innerText || x.textContent || '')) && !/^(html|body)$/i.test(x.tagName));
    return hit ? (hit.closest('button,a,[role="button"]') || hit) : null;
  };
  function findNoticeClose() {
    if (/confirm\s+to\s+continue|proceed\s+to\s+uploading/i.test(document.body ? document.body.innerText || '' : '')) return null;   // the Confirm box is answered, never closed
    const sel = '[role="dialog"],[aria-modal="true"],.modal,.modal-dialog,.swal2-popup,[class*="modal"],[class*="popup"],[class*="dialog"],[class*="notice"]';
    const cands = Array.from(document.querySelectorAll(sel)).filter(vis);
    for (const c of cands.reverse()) {                                   // innermost / topmost first
      if (c.querySelector('input:not([type=hidden]):not([type=checkbox]),textarea,select')) continue;   // never touch forms (OTP, login …)
      const txt = (c.innerText || '').toLowerCase();
      if (/otp|password|captcha|payment|pay now/.test(txt)) continue;
      if (/confirm\s+to\s+continue|proceed\s+to\s+uploading/.test(txt)) continue;        // the site's own “Confirm to continue” box is answered by Auto Slot (Confirm), never closed with its cross
      const btns = Array.from(c.querySelectorAll('button,[role="button"],a,span,i,div,svg')).filter((b) => {
        if (!visSmall(b)) return false;
        const t = ((b.innerText || b.textContent || '').trim()), lab = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (typeof b.className === 'string' ? b.className : '')).toLowerCase();
        if (/\b(close|dismiss)\b|btn-close|modal-close/.test(lab)) return true;
        if (/^(×|✕|✖|x|close|ok|got it)$/i.test(t) && b.getBoundingClientRect().width < 120) return true;
        if ((b.tagName === 'BUTTON' || b.getAttribute('role') === 'button') && !t && b.querySelector('svg') && b.getBoundingClientRect().width < 60) return true;
        return false;
      });
      if (btns.length) { const b = btns[0]; return b.closest('button,[role="button"],a') || b; }
    }
    return null;
  }
  function mainClick(el) {                                      // asks the background to click the marked element from the page's own (MAIN) world
    try { el.setAttribute('data-asp-click', '1'); chrome.runtime.sendMessage({ type: 'ASP_MAIN_CLICK' }, () => { void chrome.runtime.lastError; setTimeout(() => { try { el.removeAttribute('data-asp-click'); } catch (e) {} }, 600); }); } catch (e) {}
  }
  function pressConfirm(el) {                                  // presses what a mouse would hit in the middle of the Confirm button (text, arrow icon …) so the click bubbles through the page's own handlers
    let t = el; try { const r = el.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (h && (el.contains(h) || h === el)) t = h; } catch (e) {}
    const btn = (t.closest && t.closest('button,[role="button"],a')) || t;
    humanPress((st.cfN || 1) % 2 === 1 ? t : btn);
  }
  function humanPress(el) {                                      // the full sequence a real mouse makes (hover, move, press, release, click) with real coordinates – some pages only react to a complete sequence
    const r = el.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    const o = (extra) => Object.assign({ bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, button: 0 }, extra || {});
    const fire = (type, C, extra) => { try { el.dispatchEvent(new C(type, o(extra))); } catch (e) {} };
    const P = { pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 };
    fire('pointerover', PointerEvent, P); fire('pointerenter', PointerEvent, Object.assign({ bubbles: false }, P)); fire('mouseover', MouseEvent); fire('mouseenter', MouseEvent, { bubbles: false });
    fire('pointermove', PointerEvent, P); fire('mousemove', MouseEvent);
    fire('pointerdown', PointerEvent, Object.assign({ buttons: 1, pressure: .5 }, P)); fire('mousedown', MouseEvent, { buttons: 1, detail: 1 });
    try { (el.closest('button,[role="button"],a') || el).focus({ preventScroll: true }); } catch (e) {}
    fire('pointerup', PointerEvent, Object.assign({ buttons: 0 }, P)); fire('mouseup', MouseEvent, { detail: 1 });
    fire('click', PointerEvent, Object.assign({ detail: 1 }, P));
    try { el.click(); } catch (e) {}
  }
  function pressEl(el) {
    try { const r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
      ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => el.dispatchEvent(new (t.startsWith('pointer') ? PointerEvent : MouseEvent)(t, o))); } catch (e) { /* the real click below still runs */ }
    try { el.click(); } catch (e2) {}                      // the page's own click handler is reached through the element's native click() (a synthetic click event from the extension world is not always seen by it)
  }
  async function armPopups() { await S.session.set(POP_KEY, { until: Date.now() + 60000, closed: 0, last: 0 }); }
  let popBusy = false;
  async function popTick() {                                  // looks for the Important Notice / Advisory pop-ups every 0.15 s and presses their cross at once
    if (popBusy) return; popBusy = true;
    try { await popTick2(); } finally { popBusy = false; }
  }
  let cfBusy = false;
  let soBusy = false;
  async function signoutWatch() {            // back on the sign-in page after the work had started = signed out: Auto Slot, Auto Date Select and the “since verify” timer stop
    if (soBusy || !onSignin() || !/(^|\.)appointment\.ivacbd\.com$/i.test(location.hostname)) return; soBusy = true;
    try {
      const f = await S.session.get(FLOW_KEY, null), late = f && ['appt', 'nextstep', 'upload', 'uploading', 'next1', 'centre', 'slots'].includes(f.step);
      const hadTimer = !!st.verStart || !!(await S.session.get(VT_KEY, null)), hadAuto = !!st.auto, hadLast = !!st.flowLast || !!(await S.session.get('asp_flowlast', null));
      if (!late && !hadTimer && !hadAuto && !hadLast) return;
      if (hadLast) { st.flowLast = null; await S.session.remove('asp_flowlast'); }      // the “Auto Slot running – step 6 of 7” card on the Home tab
      if (hadAuto) { st.auto = false; st.autoBusy = false; S.session.remove('asp_autorun'); try { clearInterval(st.cdTimer); } catch (e) {} st.cdTimer = null; st.cycle = false; st.cdUntil = 0; st.cycleMsg = ''; }
      if (late) await flowEnd('Signed out – the website is back on the sign-in page. Auto Slot stopped. Sign in again and press Auto Slot to continue (files already uploaded are skipped).');
      st.verStart = 0; await S.session.remove(VT_KEY); updVerTimer();
      if (!late && hadAuto) addLog('Signed out – the website is back on the sign-in page. Auto Date Select and the timer stopped.');      // said only when Auto Date Select really was running (not for the normal start from the sign-in page)
      render(true);
    } catch (e) { /* ignore */ } finally { soBusy = false; }
  }
  function confirmCue() {                                     // the “Confirm to continue” box is still on the page → short beeps + the voice “Please click confirm” (repeats every 7 s, at most 8 times, until the box is gone)
    if (st.settings.alertSound === false) return;
    const now = Date.now(); if (now - (st.cfCueAt || 0) < 7000 || (st.cfCueN || 0) >= 8) return;
    st.cfCueAt = now; st.cfCueN = (st.cfCueN || 0) + 1;
    try { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) { const ac = new Ctx(); [0, 0.24, 0.48].forEach((t) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = 1000; g.gain.value = 0.22; o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.14); }); } } catch (e) { /* audio blocked until the page was clicked once – the voice below still works */ }
    setTimeout(() => speak('confirm', 1), 800);
  }
  async function confirmTick() {                              // the site's “Confirm to continue” box before the file upload: Confirm is pressed the moment it shows – whatever the flow state, a Cloudflare box on the page or a manual start (never closed with its cross)
    if (cfBusy) return; cfBusy = true;
    try {
      const cfm = confirmBtn();
      if (!cfm && /^👉 CONFIRM – /.test(document.title)) { try { document.title = document.title.replace(/^👉 CONFIRM – /, ''); } catch (e) {} st.cfN = 0; }   // the Confirm box is gone – remove the tab-title flag
      if (onUploadPage()) return;
      if (!cfm && /(^|\.)appointment\.ivacbd\.com$/i.test(location.hostname) && /\/appointment\/(start|notice)/i.test(location.pathname)) {   // signed in by hand / Auto Slot not running: the “Next Step” page starts the automatic part by itself
        const nb = findByText(/^next\s+step\b/i).find((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'true');
        if (nb && st.license && st.license.status === 'active' && Date.now() - (st.userStopAt || 0) > 600000 && Date.now() - (st.autoNextAt || 0) > 20000) {
          const f0 = await S.session.get(FLOW_KEY, null);
          if (!f0 && !st.auto) { const pr = await P.getSelected(); if (pr && pr.mobile && pr.password) { st.autoNextAt = Date.now(); addLog('“Next Step” page is open – starting the automatic part for ' + pr.name + ' (Next Step → Confirm → upload).'); await flowStart(pr.id, 2); } }
        }
      }
      if (!cfm) { st.cfN = 0; st.cfSeenAt = 0; st.cfCueN = 0; st.cfCueAt = 0; return; }
      if (!st.cfSeenAt) st.cfSeenAt = Date.now();
      if (Date.now() - st.cfSeenAt >= 1500) confirmCue();            // still there after 1.5 s (the website needs your own Enter/click) → sound + voice
      const why =(m) => { if (Date.now() - (st.cfWhyAt || 0) > 4000) { st.cfWhyAt = Date.now(); addLog('Confirm box is on the page but not pressed: ' + m); } };
      if (!st.license || st.license.status !== 'active') return why('licence is not active (' + (st.license && st.license.status) + ').');
      const f = await S.session.get(FLOW_KEY, null); if (f && f.paused) return why('Auto Slot is paused (press Resume).');
      if (Date.now() - (st.cfT || 0) < 800) return; st.cfT = Date.now();
      st.cfN = (st.cfN || 0) + 1;
      if (!f && !st.auto) {                                              // no Auto Slot running: start it at the upload step BEFORE pressing, so the page change cannot cut it short
        const pr = await P.getSelected();
        if (pr && pr.mobile && pr.password) { addLog('Confirm box found – starting the file upload flow for ' + pr.name + '.'); await flowStart(pr.id, 3); }
      } else if (f && f.step !== 'upload' && !st.flowBusy) { f.step = 'upload'; f.sentAt = Date.now(); f.since = Date.now(); await flowSet(f); }
      if (st.cfN > 1) {                                                   // the website only accepts a real mouse click here: stop pressing, make the button easy to see, keep watching – the flow continues the moment the page moves on
        try { cfm.style.outline = '5px solid #22ff78'; cfm.style.outlineOffset = '4px'; cfm.style.boxShadow = '0 0 28px 8px rgba(34,255,120,.85)'; } catch (e) {}
        if (st.cfN === 2) { try { (cfm.closest('button,[role="button"]') || cfm).focus({ preventScroll: true }); } catch (e) {} toast('Confirm is selected – just press Enter (or Space) on your keyboard; the rest continues automatically.', 'warn'); try { document.title = '👉 CONFIRM – ' + document.title.replace(/^👉 CONFIRM – /, ''); } catch (e) {} }
        return;
      }
      let hit = null; try { const r = cfm.getBoundingClientRect(); hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); } catch (e) {}
      addLog('Pressing “Confirm” (try ' + st.cfN + ') on <' + cfm.tagName.toLowerCase() + (cfm.className && typeof cfm.className === 'string' ? '.' + cfm.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + '>, mouse target <' + (hit ? hit.tagName.toLowerCase() : '?') + '>.');
      pressConfirm(cfm);
      if (st.cfN >= 2) mainClick(cfm);
      if (st.cfN === 1) addLog('Pressed “Confirm” once. If the box stays, the website does not accept scripted clicks here – press Enter (the button is selected) or click “Confirm” yourself; the upload flow is already prepared and continues automatically afterwards.');                                    // from the 2nd try also click from inside the page itself (its own JavaScript world)
    } catch (e) { if (Date.now() - (st.cfErrAt || 0) > 4000) { st.cfErrAt = Date.now(); addLog('Confirm step error: ' + (e && e.message || e)); } } finally { cfBusy = false; }
  }
  async function popTick2() {
    const rec = await S.session.get(POP_KEY, null); if (!rec) return;
    if (Date.now() > rec.until || rec.closed >= 12) { await S.session.remove(POP_KEY); return; }
    if (Date.now() - (rec.last || 0) < 150) return;
    if (findByText(/^\s*save\s*(&|and)\s*continue/i).length) return;       // never close the 'Please Confirm Your Details' box
    const b = findNoticeClose(); if (!b) return;
    pressEl(b); rec.closed++; rec.last = Date.now(); await S.session.set(POP_KEY, rec);
    addLog('Closed website notice pop-up (' + rec.closed + ').');
  }

  async function doVerify(p, v) {
    await S.session.set(NAV_KEY, { sec: 'docs', ts: Date.now(), ifLeft: true });   // the site may navigate right after Verify – remember to open the PDFs tab on the next page
    const prevLock = st.otpLockUntil || 0; st.otpLockUntil = 0; await S.session.remove(OTP_LOCK).then(() => { try { sessionStorage.removeItem('asp_otplk'); } catch (e) { /* mirror only */ } });   // verifying ends the 2-minute SEND OTP lock
    await startVerTimer();                                  // the page may navigate right after Verify, so start now and cancel below if the site refuses
    const r = await ASP.Login.clickVerify(v);
    if (!r.ok) { if (prevLock > Date.now()) { st.otpLockUntil = prevLock; S.session.set(OTP_LOCK, { until: prevLock }); } S.session.remove(NAV_KEY); st.verStart = 0; S.session.remove(VT_KEY); updVerTimer(); }
    st.otpMsg = { ok: r.ok, text: r.text }; addLog('Verify OTP: ' + r.text);
    if (r.ok) { S.session.set('asp_verifyat', Date.now()); countLogin(); try { await P.clearOtp(p.id); } catch (e) { /* ignore */ } st.otp = ''; armPopups(); st.section = 'docs'; P.setStatus(p.id, 'otp_filled').then(softRefresh); toast(r.text, 'ok'); } else toast(r.text, 'warn');
    st.loginDet = ASP.Login.detectLogin(); handleLogin();
    render(true);
  }

  /* Upload for the selected profile: Primary first, then File 1, 2, 3 (only the ones that exist). */
  function siteUploadError() {                       // the red error line the website itself shows under the upload box
    const el = Array.from(document.querySelectorAll('div,p,span,small')).find((e) => { const t = ASP.DOM.norm(e.innerText || ''); return t.length > 12 && t.length < 260 && /mismatch|does not match|try again|invalid file|not allowed|too large|file size/i.test(t) && !Array.from(e.children).some((c) => /mismatch|does not match|try again|invalid file|not allowed|too large|file size/i.test(c.innerText || '')) && ASP.DOM.visible(e); });
    return el ? ASP.DOM.norm(el.innerText) : '';
  }
  /* last resort: drop the file on the dashed upload box exactly as a person dragging it there would */
  function dropOnBox(files) {
    try {
      const re = /upload\s+(other|primary|next|another)?\s*applicants?.{0,3}\s*web\s*file|upload\s+web\s*file/i;
      const box = findByText(re).find((x) => getComputedStyle(x).pointerEvents !== 'none') || document.querySelector('[class*="dropzone" i],[class*="drop-zone" i],[class*="upload" i]');
      if (!box) return false;
      const dt = new DataTransfer(); files.forEach((f) => dt.items.add(f));
      for (const t of ['dragenter', 'dragover', 'drop']) box.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
      return true;
    } catch (e) { return false; }
  }
  const siteMaxBytes = () => { const m = (document.body.innerText || '').match(/maximum\s+file\s+size\s*:?\s*([\d.]+)\s*(kb|mb)/i); return m ? Math.round(parseFloat(m[1]) * (/mb/i.test(m[2]) ? 1048576 : 1024)) : 0; };
  async function attachViaBox(box, files) {            // the site's own upload box creates its file input on click: hand the file over without the OS dialog
    let done = false; const onMsg = (e) => { if (e.source === window && e.data && e.data.__asp === 'armed-done') done = true; };
    window.addEventListener('message', onMsg);
    try {
      window.postMessage({ __asp: 'arm', files }, '*'); await sleep(150);
      pressEl(box);
      const t0 = Date.now(); while (!done && Date.now() - t0 < 5000) await sleep(150);
    } finally { window.removeEventListener('message', onMsg); window.postMessage({ __asp: 'arm', files: null }, '*'); }
    return done ? { ok: true, names: files.map((f) => f.name) } : { ok: false, error: 'The website\'s upload box did not ask for a file when it was pressed.' };
  }
  /* USE: put ONE saved file into the open upload page right now (button click or dragging the card onto the page); the file is then locked so the automatic upload skips it. */
  let useBusy = false;
  async function useFileNow(d, dropTarget) {
    if (useBusy) return toast('Another file is being sent – wait a moment.', 'warn');
    if (!/(^|\.)appointment\.ivacbd\.com$/i.test(location.hostname) || !/file-upload/i.test(location.pathname)) return toast('Open the website\'s file-upload page first, then press USE (or drag the card onto the page).', 'warn');
    if (capOpen()) return toast('Tick “Verify you are human” first, then press USE.', 'warn');
    useBusy = true;
    try {
      const fl = await P.getDocFile(d.id, d); if (!fl) return toast('This file could not be read. Choose it again.', 'warn');
      const free = (x) => !x.disabled && !x.current.length;
      let field = null;
      for (let e = dropTarget, i = 0; e && e !== document.body && i < 6 && !field; e = e.parentElement, i++) { const inp = e.matches && e.matches('input[type=file]') ? e : e.querySelector && e.querySelector('input[type=file]'); if (inp && !inp.disabled) field = { el: inp }; }
      if (!field) field = ASP.Upload.findInputs().find(free) || null;
      if (!field) {
        const box = findByText(/upload\s+(other|primary|next|another)?\s*applicants?.{0,3}\s*web\s*file|upload\s+web\s*file/i).find((x) => getComputedStyle(x).pointerEvents !== 'none' && x.getAttribute('aria-disabled') !== 'true' && !x.disabled && parseFloat(getComputedStyle(x).opacity) >= 0.6);
        if (box) { const inp = (() => { for (let e = box, i = 0; e && i < 5; e = e.parentElement, i++) { const f = e.querySelector && e.querySelector('input[type=file]'); if (f && !f.disabled) return f; } return null; })(); field = inp ? { el: inp } : { box }; }
      }
      if (!field) return toast('No active upload box on the page right now. Wait until the website activates it, then try again.', 'warn');
      toast('Uploading “' + d.name + '”…');
      ASP.Upload.state.last = null;
      const a = field.box ? await attachViaBox(field.box, [fl]) : ASP.Upload.attach(field.el, [fl]);
      if (!a.ok) return toast(a.error || 'The file could not be attached.', 'warn');
      const b = ASP.Upload.findUploadBtn(); let note = 'file chosen – the site uploads it itself';
      if (b && !b.disabled && b.getAttribute('aria-disabled') !== 'true') { const r = await ASP.Upload.submit(); note = r.ok ? (r.outcome === 'failure' ? 'rejected – ' + (r.message || '') : 'uploaded') : r.error; if (r.ok && r.outcome === 'failure') { addLog('USE: ' + d.name + ' – ' + note); return toast('Website rejected the file: ' + (r.message || 'see the page') , 'warn'); } }
      else { await sleep(2500); const L = ASP.Upload.state.last; if (L) note = L.ok ? 'uploaded' : 'rejected (HTTP ' + L.status + ')'; if (L && !L.ok) { addLog('USE: ' + d.name + ' – ' + note); return toast('Website rejected the file (HTTP ' + L.status + ').', 'warn'); } }
      await P.setDocLocked(st.sel.id, d.id, true); addLog('USE: ' + d.name + ' – ' + note + ' (locked)'); await refresh(); render(true);
      toast('“' + d.name + '” – ' + note + '. USE is now locked for it.', 'ok');
    } finally { useBusy = false; }
  }
  // dragging a PDF card from the panel onto the website page
  const DRAG_T = 'application/x-asp-doc';
  document.addEventListener('dragover', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes(DRAG_T)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }, true);
  document.addEventListener('drop', (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes(DRAG_T)) return;
    e.preventDefault(); e.stopPropagation();
    const id = e.dataTransfer.getData(DRAG_T), tgt = e.target;
    const d = Object.values(st.slotDocs || {}).find((x) => x && x.id === id); if (d && !(tgt && tgt.id === 'asp-host')) { if (d.locked) toast('This file is locked (USE). Unlock it first.', 'warn'); else useFileNow(d, tgt); }
  }, true);

  async function setUpState(pid, map) { st.upState = map; await S.session.set('asp_upstate', { pid, map }); render(true); }
  async function runUpload(p) {
    const slotDocs = await P.getSlotDocs(p.id), allSlots = P.SLOTS.filter((k) => slotDocs[k]), slots = allSlots.filter((k) => !slotDocs[k].locked);
    const base = allSlots.filter((k) => slotDocs[k].locked).length;          // locked (USE) files are already on the website – the automatic upload skips them
    if (!allSlots.length) return { ok: false, text: 'No PDFs saved for “' + p.name + '”. Add them in the PDFs tab first.' };
    if (!slots.length) return { ok: true, text: 'All files are locked (USE) – nothing left for the automatic upload. Unlock a file in the PDFs tab to upload it again.' };
    addLog('Upload started for ' + p.name + ': ' + slots.length + ' file(s), page ' + location.pathname + ', Cloudflare box waiting=' + capBusy() + '.');
    { const m = {}; slots.forEach((k) => { m[k] = 'pend'; }); await setUpState(p.id, m); }
    await waitFor(() => ASP.Upload.findInputs().length || document.querySelector('iframe[src*="challenges.cloudflare.com"],.cf-turnstile') || findByText(/upload\s+(other|primary|next|another)?\s*applicants?.{0,3}\s*web\s*file/i).length, 6000);   // start the moment the upload box is on the page (no fixed pause)
    // the upload starts only after the Cloudflare box shows its green “Success!” (the box is never clicked for you)
    let fields = await waitFor(() => { const f = ASP.Upload.findInputs(); return f.length ? f : (findByText(/upload\s+(other|primary|next|another)?\s*applicants?.{0,3}\s*web\s*file|upload\s+web\s*file/i).length ? [] : null); }, 60000);
    if (!fields) return { ok: false, text: 'No file upload fields were found on this page' + (/signin|login/i.test(location.pathname) ? ' – you are on the sign-in page; log in first.' : '.') };
    const lines = []; let ok = true;
    const used = new WeakSet(); let last = null; const sentHashes = new Set();
    let upl = await S.session.get('asp_upl', null); if (!upl || upl.pid !== p.id || Date.now() - upl.ts > 30 * 60000) upl = { pid: p.id, ts: Date.now(), done: [] };   // files already uploaded survive a page reload
    const site0 = (() => { const m = (document.body.innerText || '').match(/total\s+number\s+of\s+applicants\s*:?\s*(\d+)/i); return m ? +m[1] : null; })();   // files the website already holds (e.g. Primary Applicant, Primary Applicant 02 …) – the upload continues with the next one
    if (site0 > 0) { st.upMsg = { ok: true, text: 'The website already holds ' + site0 + ' file(s) – continuing with ' + (allSlots[site0] ? P.SLOT_LABELS[allSlots[site0]] : 'the remaining files') + '.' }; addLog(st.upMsg.text); render(true); }
    if (true) {   // ALWAYS one file at a time – one file at a time (classic form with N fields + one Upload button is sent at once): Primary, then File 1, 2, 3 (a new field may appear after each upload)
      let prevNetOk = false;
      for (let n = 0; n < slots.length; n++) {
        while (((await S.session.get(FLOW_KEY)) || {}).paused) await sleep(700);        // Pause: wait here, continue with the next file on Resume
        const ord = allSlots.indexOf(slots[n]);                // this file's place in the line: 0 = Primary, 1 = next … (what the website must already hold before it)
        if (site0 !== null && ord < site0) { await setUpState(p.id, Object.assign({}, st.upState, { [slots[n]]: 'ok' })); lines.push(P.SLOT_LABELS[slots[n]] + ': already on the website (it shows ' + site0 + ' uploaded) – continuing with the next'); continue; }
        const cntSkip = (() => { const m = (document.body.innerText || '').match(/total\s+number\s+of\s+applicants\s*:?\s*(\d+)/i); return m ? +m[1] : null; })();
        if (upl.done.includes(slots[n]) && (cntSkip === null || cntSkip > ord)) { await setUpState(p.id, Object.assign({}, st.upState, { [slots[n]]: 'ok' })); lines.push(P.SLOT_LABELS[slots[n]] + ': already uploaded earlier – continuing after it'); continue; }
        const tCap = Date.now();
        const k = slots[n], d = slotDocs[k], fl = await P.getDocFile(d.id, d);
        if (!fl) { lines.push(P.SLOT_LABELS[k] + ': unreadable'); ok = false; break; }   // (final: the file itself cannot be read)
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await fl.arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join('');
        if (sentHashes.has(hash)) { lines.push(P.SLOT_LABELS[k] + ': same file as an earlier slot – skipped'); continue; }   // the site refuses duplicates ("File already exists")
        { const mx = siteMaxBytes(); if (mx && fl.size > mx) { lines.push(P.SLOT_LABELS[k] + ': file is ' + Math.round(fl.size / 1024) + ' KB but the website accepts at most ' + Math.round(mx / 1024) + ' KB – replace it with a smaller PDF in the PDFs tab'); ok = false; break; } }
        let tries = 0, giveUp = false, again = true; const lbl = P.SLOT_LABELS[k], startPath = location.pathname, hadFlow0 = !!(await S.session.get(FLOW_KEY));
        st.upCancel = false;
        const failTry = async (why) => {                       // this file did not go in: keep trying THIS file (never skip it) until the website takes it
          const siteMsg = why + ' ' + ((ASP.Upload.state.last && ASP.Upload.state.last.message) || '') + ' ' + (siteUploadError() || '');
          if (/incident-?id|reload the page|come back in a while/i.test(siteMsg) && (upl.reloads || 0) < 4) {      // the website itself says: try again later / reload the page – wait (growing pause), reload once, continue with the files that are not uploaded yet
            upl.reloads = (upl.reloads || 0) + 1; upl.ts = Date.now(); await S.session.set('asp_upl', upl);
            const pause = 8000 + upl.reloads * 4000; addLog('The website reported an error for ' + lbl + ' (“' + siteMsg.replace(/\s+/g, ' ').trim().slice(0, 140) + '”). As it suggests, the page is reloaded in ' + Math.round(pause / 1000) + 's (reload ' + upl.reloads + ' of 4); the upload then continues with ' + lbl + '.');
            st.upMsg = { ok: true, text: 'Website error – reloading the page in ' + Math.round(pause / 1000) + 's, then continuing with ' + lbl + '…' }; render(true);
            const until0 = Date.now() + pause; while (Date.now() < until0) { await sleep(300); if (st.upCancel || (hadFlow0 && !(await S.session.get(FLOW_KEY)))) return false; }
            while (((await S.session.get(FLOW_KEY)) || {}).paused) await sleep(700);
            location.reload(); await sleep(15000); return false;
          }
          tries++; lines.push(lbl + ': ' + why + ' – trying again');
          await setUpState(p.id, Object.assign({}, st.upState, { [k]: 'retry' }));
          st.upMsg = { ok: true, text: lbl + ': ' + why + ' – trying this file again (try ' + (tries + 1) + ')…' }; addLog(st.upMsg.text); render(true);
          const until = Date.now() + Math.min(2500 + tries * 500, 6000);
          while (Date.now() < until) { await sleep(300); if (st.upCancel || location.pathname !== startPath || (hadFlow0 && !(await S.session.get(FLOW_KEY)))) return false; }
          while (((await S.session.get(FLOW_KEY)) || {}).paused) await sleep(700);
          if (capOpen()) { st.upMsg = { ok: true, text: lbl + ': tick “Verify you are human” – the upload of this file is tried again right after the green Success!' }; render(true); await waitFor(() => st.upCancel || !capOpen(), 3600000); await sleep(150); }
          return !(st.upCancel || location.pathname !== startPath);
        };
        while (again) { again = false;
        const errBefore = siteUploadError();
        const isFree = (x) => !x.disabled && !x.current.length && !(used.has(x.el));
        const getCount = () => { const m = (document.body.innerText || '').match(/total\s+number\s+of\s+applicants\s*:?\s*(\d+)/i); return m ? +m[1] : null; };   // the site counts uploaded applicants
        const boxInput = () => {                                // the dashed "Upload Other Applicant's Webfile" box (same input is often reused)
          const box = findByText(/upload\s+(other|primary|next|another)?\s*applicants?.{0,3}\s*web\s*file|upload\s+web\s*file/i).find((x) => getComputedStyle(x).pointerEvents !== 'none' && x.getAttribute('aria-disabled') !== 'true' && !x.disabled && parseFloat(getComputedStyle(x).opacity) >= 0.6);
          if (!box) return null;
          for (let e = box, i = 0; e && i < 5; e = e.parentElement, i++) { const inp = e.matches && e.matches('input[type=file]') ? e : e.querySelector && e.querySelector('input[type=file]'); if (inp && !inp.disabled) return { el: inp, label: 'upload box' }; }
          const all = Array.from(document.querySelectorAll('input[type=file]')).filter((x) => !x.disabled); return all.length ? { el: all[all.length - 1], label: 'last upload field' } : { el: null, box, label: 'upload box (no file input on the page yet)' };
        };
        let field = null;
        if (ord > 0) {                                          // wait as long as it takes: previous applicant counted AND the next upload box active (Stop / leaving the page / 60 min ends it)
          const hadFlow = !!(await S.session.get(FLOW_KEY)), t1 = Date.now(); let stopped = false;
          st.upMsg = { ok: true, text: 'Waiting for the website to activate “Upload Other Applicant\'s Webfile” for ' + P.SLOT_LABELS[k] + '…' }; render(true);
          while (!field && Date.now() - t1 < 3600000) {
            const c = getCount();
            if (c === null || c >= ord || (prevNetOk && Date.now() - t1 > 300)) { field = ASP.Upload.findInputs().find(isFree) || boxInput(); if (!field && c === null && Date.now() - t1 > 8000 && last && last.isConnected && !last.files.length && ASP.Upload.findInputs().length === 1) field = { el: last, label: 'same field' }; }
            if (field) break;
            await sleep(120);
            if (hadFlow && !(await S.session.get(FLOW_KEY))) { stopped = true; break; }
          }
          if (stopped) { lines.push('Stopped while waiting for the next upload box.'); ok = false; giveUp = true; break; }
        } else {
          { const tw = Date.now(); let lastLog = 0;   // wait for the first upload box to be active (the reason is written to the Activity log every 4 s)
            while (!field && Date.now() - tw < 120000 * (+st.settings.patience || 1)) {
              field = ASP.Upload.findInputs().find(isFree) || boxInput(); if (field) break;
              if (Date.now() - lastLog > 4000) { lastLog = Date.now(); const bx = findByText(/upload\s+(other|primary|next|another)?\s*applicants?.{0,3}\s*web\s*file|upload\s+web\s*file/i); addLog('Waiting for the upload box: inputs on page=' + ASP.Upload.findInputs().length + ', box text found=' + bx.length + (bx[0] ? ' (opacity ' + getComputedStyle(bx[0]).opacity + ', pointer-events ' + getComputedStyle(bx[0]).pointerEvents + ')' : '') + ', Cloudflare box waiting=' + capBusy() + '.'); }
              await sleep(50);
              if (st.upCancel) break;
            } }
        }
        if (!field) { const ad = ASP.DOM.findButtons(/^\s*\+?\s*add\s+(another|more|new)?\s*(applicant|member|file|webfile|document)/i).find((x) => !x.disabled); if (ad) { ad.click(); await sleep(1200); field = ASP.Upload.findInputs().find(isFree) || null; } }
        if (!field && last && last.isConnected) { field = { el: last, label: 'same field' }; await sleep(300); }   // site keeps ONE reusable field
        if (!field) { if (!(await failTry('no empty upload field appeared on the page'))) { ok = false; giveUp = true; break; } again = true; continue; }
        if (st.overview && !st.overview.ok && Date.now() - st.overview.ts < 30000) {      // the page's data call just failed: the website ignores a file chosen now – give it a moment to load again (it retries itself)
          const t9 = Date.now(); addLog('The upload page\'s data call failed a moment ago – waiting up to 5 s before choosing the file (a file chosen too early is ignored).');
          while (Date.now() - t9 < 5000 && !(st.overview && st.overview.ok)) { await sleep(150); if (st.upCancel) break; }
          addLog(st.overview.ok ? 'The page loaded its data again (' + Math.round((Date.now() - t9) / 100) / 10 + ' s) – choosing the file now.' : 'The page has not reloaded its data – choosing the file now.');
        }
        { const w = await cfWaitGreen(12000); if (w) addLog('Waited ' + Math.round(w / 100) / 10 + ' s for the Cloudflare box to turn green – the file is chosen now (the website ignores files chosen while it is still verifying).'); }
        st.upMsg = { ok: true, text: 'Uploading ' + P.SLOT_LABELS[k] + ' (' + (n + 1) + ' of ' + slots.length + ')…' }; await setUpState(p.id, Object.assign({}, st.upState, { [k]: 'run' }));
        ASP.Upload.state.last = null;
        const a = field.box ? await attachViaBox(field.box, [fl]) : ASP.Upload.attach(field.el, [fl]); if (!a.ok) { if (!(await failTry(a.error))) { ok = false; giveUp = true; break; } again = true; continue; }
        if (field.el) { used.add(field.el); last = field.el; } sentHashes.add(hash);
        addLog('File chosen for ' + lbl + ' – ' + Math.round((Date.now() - tCap) / 100) / 10 + ' s after the previous step finished (Cloudflare box ' + (capBusy() ? 'still verifying' : 'ready') + ').');
        const b = ASP.Upload.findUploadBtn();
        if (b && !b.disabled && b.getAttribute('aria-disabled') !== 'true') {      // the site has its own Upload button: one click
          const r = await ASP.Upload.submit();
          if (!r.ok) { if (used && field.el) used.delete(field.el); if (!(await failTry(r.error))) { ok = false; giveUp = true; break; } again = true; continue; }
          lines.push(P.SLOT_LABELS[k] + ': ' + (r.outcome === 'success' ? 'uploaded' : r.outcome === 'failure' ? 'rejected – ' + r.message : 'sent, no response seen'));
          if (r.outcome === 'failure' && !/already exist/i.test(r.message || '')) { if (field.el) used.delete(field.el); if (!(await failTry('rejected – ' + r.message))) { ok = false; giveUp = true; break; } again = true; continue; }
        } else {                                                                    // the site uploads by itself when a file is chosen
          const t0 = Date.now(), nBefore = fields.length, shown = () => (document.body.innerText || '').toLowerCase().includes(String(d.given || d.name || '').toLowerCase().replace(/\.pdf$/, '').slice(0, 40) || '\u0000');
          const cnt0 = (() => { const m = (document.body.innerText || '').match(/total\s+number\s+of\s+applicants\s*:?\s*(\d+)/i); return m ? +m[1] : null; })(), cntNow = () => { const m = (document.body.innerText || '').match(/total\s+number\s+of\s+applicants\s*:?\s*(\d+)/i); return m ? +m[1] : null; };
          const seen = () => (cntNow() !== null && cntNow() >= ord + 1) || (ASP.Upload.state.last && ASP.Upload.state.last.ok) || (cntNow() === null && (ASP.Upload.state.last || ASP.Upload.findInputs().length > nBefore + n || (d.name && shown())));   // the website's own “Total number of applicants” is the proof when it shows one; otherwise the network answer / file name
          let dropTried = false, reTries = 0, tRe = t0, idleSince = 0;
          while (Date.now() - t0 < 30000 * (+st.settings.patience || 1) && !seen() && !(ASP.Upload.state.last && !ASP.Upload.state.last.ok && Date.now() - t0 > 1500)) { await sleep(150);
            const idleNow = !ASP.Upload.state.last && !/uploading\s*\.{2,}|uploading…/i.test(document.body.innerText || '') && !!boxInput(); if (!idleNow) idleSince = 0; else if (!idleSince) idleSince = Date.now();
            if (reTries < 5 && idleNow && Date.now() - idleSince > 1000 && Date.now() - Math.max(t0, tRe) > 2000) {      // the website went back to its empty upload box without taking the file: choose it again right away (no waiting for the 30 s timeout)
              const bi = boxInput(); if (bi && (bi.el || bi.box)) { reTries++; tRe = Date.now(); idleSince = 0; const w2 = await cfWaitGreen(12000); addLog('The website is back at the empty upload box without taking ' + lbl + ' – choosing it again (try ' + (reTries + 1) + (w2 ? ', after the Cloudflare box turned green' : '') + ').'); if (bi.box) await attachViaBox(bi.box, [fl]); else ASP.Upload.attach(bi.el, [fl]); }
            }
            if (reTries < 5 && !ASP.Upload.state.last && Date.now() - Math.max(t0, tRe) > 5000 && cntNow() === cnt0 && !/uploading\s*\.{2,}|uploading…/i.test(document.body.innerText || '')) {      // nothing at all happened for 5 s (no upload request, counter unchanged): choose the file again
              const bi2 = boxInput() || (ASP.Upload.findInputs().length ? { el: ASP.Upload.findInputs()[ASP.Upload.findInputs().length - 1] } : null);
              if (bi2 && (bi2.el || bi2.box)) { reTries++; tRe = Date.now(); idleSince = 0; await cfWaitGreen(12000); addLog('No reaction from the website for 5 s after choosing ' + lbl + ' – choosing it again (try ' + (reTries + 1) + ').'); if (bi2.box) await attachViaBox(bi2.box, [fl]); else ASP.Upload.attach(bi2.el, [fl]); }
            }
            if (!dropTried && Date.now() - t0 > 7000) { dropTried = true; st.upMsg = { ok: true, text: 'No reaction to the chosen file – dropping it on the upload box instead…' }; render(true); dropOnBox([fl]); } }   // wait until THIS file is confirmed before the next one
          const L = ASP.Upload.state.last; prevNetOk = !!(L && L.ok);
          addLog('Upload check for ' + P.SLOT_LABELS[k] + ': site applicants=' + cntNow() + ' (needs ' + (ord + 1) + '), network answer=' + (L ? 'HTTP ' + L.status + (L.ok ? ' ok' : ' failed') : 'none seen') + ', file name on page=' + !!(d.name && shown()) + ', waited ' + Math.round((Date.now() - t0) / 1000) + 's.');
          if (cntNow() !== null && cntNow() < ord + 1 && !(L && L.ok) && !(L && !L.ok && /already exist/i.test(L.message || ''))) { if (field.el) used.delete(field.el); if (!(await failTry('the website has not counted this file yet (applicants ' + cntNow() + ', needs ' + (ord + 1) + ')'))) { ok = false; giveUp = true; break; } again = true; continue; }
          lines.push(P.SLOT_LABELS[k] + ': ' + (L ? (L.ok ? 'uploaded' : 'rejected (HTTP ' + L.status + ')') : 'file chosen (the site uploads it itself)'));
          if (L && !L.ok && /already exist/i.test(L.message || '')) lines.push(P.SLOT_LABELS[k] + ': already on the website – skipped');
          else if (L && !L.ok) { if (field.el) used.delete(field.el); if (!(await failTry('the website rejected the upload (HTTP ' + L.status + ')'))) { ok = false; giveUp = true; break; } again = true; continue; }
        }
        { const tw = Date.now(); while (Date.now() - tw < 1200 && !((ASP.Upload.state.last && ASP.Upload.state.last.ok) || (getCount() !== null && getCount() >= ord + 1))) await sleep(100); }   // wait only until the site has answered (max 1.2 s)
        { const se = siteUploadError(), L2 = ASP.Upload.state.last, gotOk = !!(L2 && L2.ok);
          if (se && /already exist/i.test(se)) lines.push(P.SLOT_LABELS[k] + ': website says the file already exists – skipped, continuing');
          else if (se && !gotOk && se !== errBefore) { if (field.el) used.delete(field.el); if (!(await failTry('website says: ' + se))) { ok = false; giveUp = true; break; } again = true; continue; } }
        await setUpState(p.id, Object.assign({}, st.upState, { [k]: 'ok' }));       // green box, OK – the card is inactive from now on
        upl.done.push(k); upl.ts = Date.now(); await S.session.set('asp_upl', upl);
        }                                                       // (end of the retry loop for this file)
        if (giveUp) break;
        await sleep(150);
      }
      if (ok) { await sleep(1500); lines.push('All ' + slots.length + ' file(s) sent one after another.'); S.session.remove('asp_upl'); }
    } else {                                                            // all fields, then one Upload click
      const a = await attachInOrder(p);
      if (!a.done.length) return { ok: false, text: 'Nothing was attached. ' + a.skipped.join('; ') };
      lines.push('Attached: ' + a.done.join('; ')); if (a.skipped.length) lines.push('Skipped: ' + a.skipped.join('; '));
      if (!ASP.Upload.findUploadBtn()) { await sleep(3000); lines.push('The site has no Upload button – it uploads the chosen files itself.'); }
      else { const r = await ASP.Upload.submit();
      if (!r.ok) { lines.push(r.error); ok = false; } else { lines.push(r.message); if (r.outcome === 'failure') ok = false; } }
    }
    return { ok, text: lines.join(' · ') };
  }
  async function runUploadFlow(p) {
    if (!st.flow) await S.session.set(NAV_KEY, { sec: 'slots', ts: Date.now() });      // the site may reload after Upload – the next page must open the Slots tab (not License)
    if (!st.flow) st.section = 'slots'; st.upMsg = { ok: true, text: 'Uploading “' + p.name + '” files… (Primary first, then 1, 2, 3)' }; render(true);
    const r = await runUpload(p);
    st.upMsg = { ok: r.ok, text: 'Profile “' + p.name + '” · ' + r.text };
    addLog('PDF upload for ' + p.name + ': ' + (r.ok ? 'done' : 'problem')); st.upFields = ASP.Upload.findInputs();
    if (r.ok) P.setStatus(p.id, 'docs_attached').then(softRefresh);
    toast(r.ok ? 'PDF upload finished.' : 'PDF upload: ' + r.text, r.ok ? 'ok' : 'warn'); render(true);
    if (!(await S.session.get(FLOW_KEY))) goSection('slots');
  }

  async function customCentre(p) {                // opens the site's "Select IVAC center" dropdown and picks the profile's center (or the first real option)
    const N = ASP.DOM.norm, PH = /select\s+(your\s+)?ivac\s+cent(er|re)/i;
    const trig = () => { const l = findByText(PH); return l.find((x) => /^select\s+ivac\s+cent(er|re)$/i.test(N(x.innerText))) || l[0] || null; };
    const options = () => {
      const seen = new Set(), out = [];
      const add = (el) => { const t = N(el.innerText || ''); if (!t || t.length > 80 || seen.has(el) || PH.test(t) || /^select\b|mission|please ensure|confirm|^dhaka$/i.test(t) || !ASP.DOM.visible(el)) return; seen.add(el); out.push({ el, t }); };
      document.querySelectorAll('[role="option"],[role="menuitem"],li').forEach(add);
      if (!out.length) findByText(/ivac/i).forEach(add);
      return out;
    };
    let t = trig();
    if (!t) return findByText(/confirm\s+mission/i).length ? '(already chosen)' : null;
    for (let k = 0; k < 3; k++) {
      pressEl(t); await sleep(800);
      const opts = await waitFor(() => { const o = options(); return o.length ? o : null; }, 3500);
      if (opts) {
        const want = String(p.visaCentre || '').toLowerCase();
        const o = (want && (opts.find((x) => x.t.toLowerCase() === want) || opts.find((x) => x.t.toLowerCase().includes(want)))) || opts[0];
        pressEl(o.el); await sleep(900); return o.t;
      }
      t = trig() || t;
    }
    return null;
  }
  async function runPdfChain(p) {            // PDFs: Primary first, then the rest -> Confirm All Information -> centre -> Confirm Mission & IVAC Center
    await runUploadFlow(p);
    if (st.upMsg && st.upMsg.ok && !(await S.session.get(FLOW_KEY))) {
      await flowSet({ pid: p.id, step: 'next1', ts: Date.now(), sentAt: Date.now(), verifyAt: 0, lastCode: '', nextAt: 0, since: Date.now(), noDates: true });
      addLog('PDF upload done – confirming information and choosing the IVAC center.'); render(true); flowTick();
    }
  }
  /* ---------- upload helpers + Auto Date (guided one-button setup; booking clicks stay yours) ---------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms) { ms = ms * (+st.settings.patience || 1); const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(100); } }
  function autoBtn() {
    const run = st.autoRun && st.autoRun.running;
    return '<div class="autorow"><button class="btn orange bigbtn" data-act="auto-date"' + (run ? ' disabled' : '') + '>' + (run ? 'Auto Date running…' : '⚡ Auto Date') + '</button><div class="small muted">Upload files · pick mission & centre · select the earliest active date</div></div>';
  }
  function autoCard() {
    const r = st.autoRun; if (!r) return '';
    return '<div class="card"><div class="row sp"><h3>Auto Date</h3>' + (r.running ? '<button class="btn red sm" data-act="auto-stop">Stop</button>' : '<button class="btn ghost sm" data-act="auto-clear">Clear</button>') + '</div>'
      + r.steps.map((x) => '<div class="astep ' + x.s + '"><i>' + ({ run: '…', ok: '✓', skip: '–', fail: '✕' }[x.s] || '') + '</i><div><b>' + esc(x.t) + '</b><div class="small muted">' + esc(x.m || '') + '</div></div></div>').join('') + '</div>';
  }
  async function attachInOrder(p) {
    const fields = ASP.Upload.findInputs();
    if (!fields.length) return { none: true, done: [], skipped: [] };
    const slotDocs = await P.getSlotDocs(p.id), done = [], skipped = [];
    for (let i = 0; i < fields.length && i < P.SLOTS.length; i++) {
      const k = P.SLOTS[i], d = slotDocs[k];
      if (!d) { skipped.push(P.SLOT_LABELS[k] + ' (empty)'); continue; }
      const fl = await P.getDocFile(d.id, d); if (!fl) { skipped.push(P.SLOT_LABELS[k] + ' (unreadable)'); continue; }
      const r = ASP.Upload.attach(fields[i].el, [fl]);
      if (r.ok) done.push(P.SLOT_LABELS[k] + ' → ' + fields[i].label); else skipped.push(P.SLOT_LABELS[k] + ': ' + r.error);
    }
    if (fields.length > P.SLOTS.length) skipped.push((fields.length - P.SLOTS.length) + ' extra upload field(s) left untouched');
    return { none: false, done, skipped };
  }
  const matchOpt = (opts, pref) => { const w = String(pref || '').trim().toLowerCase(); if (!w) return null; return opts.find((o) => !o.disabled && o.text.toLowerCase() === w) || opts.find((o) => !o.disabled && o.text.toLowerCase().includes(w)) || null; };

  async function autoDate() {
    if (st.autoRun && st.autoRun.running) return;
    await guarded(async () => {
      const p = await P.getSelected(); if (!p) return toast('Select or create a profile first.', 'warn');
      const nDocs = Object.keys(await P.getSlotDocs(p.id)).length;
      const go = await confirmBox('Run Auto Date for “' + p.name + '”?',
        'It will: check you are logged in · attach this profile\'s ' + nDocs + ' PDF(s) and click the website\'s Upload button once (only if this page has upload fields) · select Mission “' + (p.mission || 'not set') + '” and Visa centre “' + (p.visaCentre || 'not set') + '” from the live dropdowns · select the earliest active date and highlight the booking button. Each booking attempt stays one click from you (Slots → Try this date now). It stops if a payment page opens.', 'Run Auto Date');
      if (!go) return;
      const run = st.autoRun = { running: true, cancel: false, steps: [] };
      const set = (k, t, s, m) => { const x = run.steps.find((y) => y.k === k); if (x) { x.s = s; x.m = m || x.m; } else run.steps.push({ k, t, s, m: m || '' }); render(true); };
      const stopped = () => { if (ASP.pageType() === 'payment') { run.cancel = true; set('stop', 'Stopped', 'fail', 'Payment page opened – pay manually.'); return true; } if (run.cancel) { set('stop', 'Stopped', 'fail', 'Stopped.'); return true; } return false; };
      addLog('Auto Date started for ' + p.name);
      try {
        // 1 login
        set('login', 'Login', 'run', 'Checking…');
        const onSignin = /\/(signin|sign-in|login)/i.test(location.pathname) || !!ASP.Login.findPassword();
        if (onSignin) { set('login', 'Login', 'fail', 'Finish login first: SEND OTP → enter OTP → VERIFY OTP, then click the website\'s button.'); return; }
        set('login', 'Login', 'ok', 'Sign-in form is gone (' + (ASP.Login.detectLogin().state.replace('_', ' ')) + ').');
        if (stopped()) return;
        // 2 upload
        set('upload', 'Upload files', 'run', 'Looking for upload fields…');
        if (!ASP.Upload.findInputs().length) set('upload', 'Upload files', 'skip', 'No upload fields on this page.');
        else if (!nDocs) set('upload', 'Upload files', 'skip', 'No PDFs saved for this profile (PDFs tab).');
        else {
          const a = await attachInOrder(p);
          if (!a.done.length) { set('upload', 'Upload files', 'fail', 'Nothing attached. ' + a.skipped.join('; ')); return; }
          set('upload', 'Upload files', 'run', 'Attached ' + a.done.length + ' file(s) for “' + p.name + '”. Clicking the website\'s Upload button once…');
          const r = await ASP.Upload.submit();
          if (!r.ok) { set('upload', 'Upload files', 'fail', r.error); return; }
          if (r.outcome === 'failure') { set('upload', 'Upload files', 'fail', r.message); return; }
          if (r.outcome === 'success') { P.setStatus(p.id, 'docs_attached'); set('upload', 'Upload files', 'ok', r.message); }
          else set('upload', 'Upload files', 'skip', r.message);
          await sleep(1500);
        }
        if (stopped()) return;
        // 3 mission -> centre
        set('mc', 'Mission → Visa centre', 'run', 'Looking for the dropdowns…');
        const mSel = await waitFor(() => D.scanForm().selects.find((x) => x.kind === 'mission'), 6000);
        if (!mSel) set('mc', 'Mission → Visa centre', 'skip', 'No mission dropdown recognised on this page. Choose manually (Slots → Page assistant).');
        else if (!p.mission) set('mc', 'Mission → Visa centre', 'skip', 'No preferred mission saved. Profiles → Edit → Preferred mission.');
        else {
          const mo = matchOpt(mSel.options, p.mission);
          if (!mo) set('mc', 'Mission → Visa centre', 'fail', '“' + p.mission + '” is not an option on the website. Options: ' + mSel.options.slice(0, 6).map((o) => o.text).join(', '));
          else {
            D.setSelect(mSel.el, mSel.el.options[mo.i].value);
            set('mc', 'Mission → Visa centre', 'run', 'Mission “' + mo.text + '” selected. Waiting for visa centres…');
            const cSel = await waitFor(() => { const c = D.scanForm().selects.find((x) => x.kind === 'centre'); return c && c.options.filter((o) => !o.disabled).length > 1 ? c : null; }, 10000);
            if (!cSel) set('mc', 'Mission → Visa centre', 'fail', 'Visa centre options did not load. Choose manually.');
            else if (!p.visaCentre) set('mc', 'Mission → Visa centre', 'skip', 'Mission set. No preferred visa centre saved (Profiles → Edit).');
            else {
              const co = matchOpt(cSel.options, p.visaCentre);
              if (!co) set('mc', 'Mission → Visa centre', 'fail', '“' + p.visaCentre + '” is not offered for this mission. Options: ' + cSel.options.slice(0, 6).map((o) => o.text).join(', '));
              else { D.setSelect(cSel.el, cSel.el.options[co.i].value); set('mc', 'Mission → Visa centre', 'ok', mo.text + ' → ' + co.text); }
            }
          }
        }
        if (stopped()) return;
        // 4 earliest active date
        set('date', 'Active date', 'run', 'Looking for active dates…');
        const slots = await waitFor(() => { const x = ASP.Booking.scanSlots(); return x.length ? x : null; }, 10000);
        if (!slots) { set('date', 'Active date', 'skip', 'No active dates detected yet. Press Find dates in Slots when they appear.'); return; }
        st.slots = slots; st.tried = {}; ASP.Booking.selectSlot(slots[0]); st.slotSel = slots[0].id;
        const b = ASP.Booking.findBookBtn(); if (b) D.highlight(b);
        set('date', 'Active date', 'ok', slots.length + ' active date(s). Earliest ' + slots[0].label + ' selected' + (b ? '; “' + D.btnText(b) + '” highlighted.' : '. Booking button not found yet.'));
        st.cycleMsg = 'Auto Date finished. Press “Try this date now” for each attempt.';
        st.section = 'slots';
        notify('Auto Date ready', 'Earliest ' + slots[0].label + ' selected – press Try this date now.');
      } finally { run.running = false; addLog('Auto Date finished'); render(true); }
    });
  }

  function onPageChange(nav) {
    st.page = ASP.pageType(); st.loginDet = ASP.Login.detectLogin();
    if (/verify-login-phone-otp/i.test(location.pathname) && st.otpPageSeen !== location.pathname) { st.otpPageSeen = location.pathname; st.otpPageAt = Date.now(); st.section = 'login'; st.phoneListenUntil = Date.now() + 180000; st.phone = { ok: true, text: 'OTP page is open. Listening for the SMS from your phone for 3 minutes…' }; S.session.remove('asp_pending'); }
    if (st.page === 'payment') {
      if (st.paymentNotified !== location.pathname) {
        st.paymentNotified = location.pathname; ASP.Booking.lock('payment required'); if (st.autoRun && st.autoRun.running) st.autoRun.cancel = true; S.session.remove('asp_pending'); D.clearHighlights();
        addLog('Payment page detected – automation stopped'); st.payNotifyPending = location.pathname;      // the alert itself waits until the payment options are really on the page (see payNotifyTick)
      }
    } else if (ASP.Booking.status().locked === 'payment required') ASP.Booking.lock(null);
    handleLogin();
    if (nav) st.autoSel = null;
    if (nav && st.auto && st.cycle && st.page !== 'payment' && onBookingPage()) st.autoUrl = location.pathname;       // same date page, only a new address: keep Auto Date Select running
    else if (nav && st.cycle) stopCycle(st.page === 'payment' ? 'Payment page opened – stopped. Pay manually.' : 'Next page opened – stopped.');
    autoAssist();
    if (nav) addLog('Page: ' + location.pathname);
    const sig = [st.page, st.loginDet && st.loginDet.state, st.loginDet && st.loginDet.evidence, location.pathname, ASP.Booking.status().button, ASP.Booking.status().locked].join('|');
    if (sig !== st.sig) { st.sig = sig; render(); }
  }
  function onNet(ev) {
    (st.net = st.net || []).unshift(ev); st.net.length = Math.min(st.net.length, 30);
    if (/over_view/i.test(ev.url)) st.overview = { ok: !!ev.ok, ts: Date.now() };       // the upload page's own data call: if it failed the page is not ready to take a file yet
    if (ev.method !== 'GET') addLog('Website ' + ev.method + ' ' + ev.url.replace(/^https?:\/\/[^/]+/, '') + ' → HTTP ' + ev.status + (ev.message ? ' (' + ev.message + ')' : ''));
    st.loginDet = ASP.Login.detectLogin(); handleLogin();
    if (ev.method !== 'GET' && /(login|signin|sign-in|verify|otp|auth)/i.test(ev.url) && !ev.ok) toast('Website: ' + (ev.message || 'request failed (HTTP ' + ev.status + ')'), 'err');
    if (ev.method !== 'GET' && /(upload|document|attach|file)/i.test(ev.url)) {
      toast(ev.ok ? 'Website accepted the upload request (HTTP ' + ev.status + ').' : 'Website rejected the upload (HTTP ' + ev.status + (ev.message ? ': ' + ev.message : '') + ').', ev.ok ? 'ok' : 'err');
      if (ev.ok && st.sel) P.setStatus(st.sel.id, 'docs_attached').then(softRefresh);
    }
    render();
  }

  /* ---------- actions ---------- */
  async function onClick(e) {
    if (st.pddOpen && !e.target.closest('.pdd')) { st.pddOpen = false; render(true); }
    const nv = e.target.closest('[data-nav]');
    if (nv) { if (!nv.disabled) { st.section = nv.dataset.nav; render(true); } return; }
    if (!e.target.closest('[data-act],button,input,select,textarea,a,label')) {   // click on the card itself = select that profile
      const pc = e.target.closest('.pcard[data-pid]');
      if (pc && !pc.classList.contains('sel')) return guarded(async () => { await switchProfile(pc.dataset.pid); toast('Profile “' + (st.sel ? st.sel.name : '') + '” selected. Its files will be used.', 'ok'); });
    }
    const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    const a = el.dataset.act, id = el.dataset.id, V = (q) => $.view.querySelector(q);
    switch (a) {
      case 'doc-add': return;
      case 'pdd-toggle': st.pddOpen = !st.pddOpen; return render(true);
      case 'pdd-pick': { st.pddOpen = false; if (id === st.selId) return render(true); return guarded(async () => { await switchProfile(id); st.section = 'profiles'; render(true); toast('Profile “' + (st.sel ? st.sel.name : '') + '” selected. Its files will be used.', 'ok'); }); }
      case 'p-add': return guarded(async () => editProfile(null));
      case 'p-edit': return guarded(async () => editProfile(await P.get(id)));
      case 'p-pw': st.reveal.has(id) ? st.reveal.delete(id) : st.reveal.add(id); return render(true);
      case 'p-sel': return guarded(async () => { await switchProfile(id); toast('Profile “' + (st.sel ? st.sel.name : '') + '” selected. Its files will be used.', 'ok'); });
      case 'sound-test': beep(); setTimeout(() => speakPay(1), 2100); return;
      case 'p-otp': return guarded(async () => otpButton(id));
      case 'p-dup': return guarded(async () => { const r = await P.duplicate(id); if (!r.ok) return toast(r.error, 'err'); await refresh(); render(true); toast('Profile duplicated.', 'ok'); });
      case 'p-del': return guarded(async () => {
        const p = await P.get(id); if (!p) return;
        if (!(await confirmBox('Delete “' + p.name + '”?', 'This permanently deletes the profile, its saved password and its PDF documents. This cannot be undone.', 'Delete profile', true))) return;
        await P.remove(id); st.reveal.delete(id); await refresh(); render(true); toast('Profile deleted.', 'ok'); addLog('Profile deleted');
      });
      case 'login-scan': st.loginScan = ASP.Login.scan(); return render(true);
      case 'login-check': return guarded(async () => { st.loginDet = ASP.Login.detectLogin(); st.loginScan = ASP.Login.scan(); handleLogin(); render(true); });
      case 'login-send': return guarded(async () => {
        const p = await P.getSelected(); if (!p) return toast('Select or create a profile first.', 'warn');
        await lockOtp(); st.section = 'login'; st.focusOtp = true; render(true); focusOtpSoon();
        const onSignin = /(^|\.)appointment\.ivacbd\.com$/i.test(location.hostname) && /\/(signin|sign-in|login)/i.test(location.pathname);
        if (!onSignin) { await S.session.set('asp_pending', { action: 'fillLogin', click: true, ts: Date.now() }); addLog('Opening the official sign-in page'); toast('Opening the official sign-in page…'); location.href = 'https://appointment.ivacbd.com/signin'; return; }
        toast('Sending OTP request…'); return doSendOtp(p);
      });
      case 'login-otp': return guarded(async () => {
        const p = await P.getSelected(); if (!p) return toast('Select or create a profile first.', 'warn');
        const raw0 = (V('#otpInput').value || '').trim(), v = ASP.Otp.normalize(raw0) || raw0; st.otp = v; await P.setOtp(p.id, v);
        if (!v) return toast('Enter the OTP first.', 'warn');
        toast('Verifying OTP…'); return doVerify(p, v);
      });
      case 'otp-clear': return guarded(async () => { if (st.sel) await P.clearOtp(st.sel.id); st.otp = ''; st.otpMsg = null; render(true); toast('OTP cleared from memory.'); });
      case 'slot-set': return guarded(async () => {
        if (!st.sel) return;
        const slot = el.dataset.slot, pid = st.sel.id, name = st.sel.name;
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/pdf,.pdf';
        inp.onchange = () => guarded(async () => {
          if (!inp.files[0]) return;
          const r = await P.setSlotDoc(pid, slot, inp.files[0], st.settings.maxFileMB);
          if (!r.ok) return toast(r.error, 'err');
          await refresh(); render(true); toast(P.SLOT_LABELS[slot] + (r.replaced ? ' replaced' : ' saved') + ' for “' + name + '”. ' + fitNote(r), 'ok');
        });
        inp.click();
      });
      case 'centre-apply': return guarded(async () => centreApply(false));
      case 'centre-confirm': return guarded(async () => centreApply(true));
      case 'slot-use': return guarded(async () => {
        if (!st.sel) return; const d = Object.values(st.slotDocs || {}).find((x) => x && x.id === id); if (!d) return;
        if (d.locked) { await P.setDocLocked(st.sel.id, id, false); await refresh(); render(true); return toast('Unlocked – the automatic upload will use this file again.', 'ok'); }
        return useFileNow(d);
      });
      case 'slot-remove': return guarded(async () => { if (!st.sel) return; await P.removeDoc(st.sel.id, id); await refresh(); render(true); toast('Document removed.'); });
      case 'up-scan': return guarded(async () => { st.upFields = ASP.Upload.findInputs(); st.upMsg = { ok: st.upFields.length > 0, text: st.upFields.length ? st.upFields.length + ' upload field(s) found on this page.' : 'No file upload fields on this page. Open the website\'s document-upload step first.' }; render(true); });
      case 'up-attach': return guarded(async () => {
        const i = +el.dataset.i, p = await P.getSelected(); if (!p) return;
        const fields = ASP.Upload.findInputs(), f = fields[i]; if (!f) { st.upMsg = { ok: false, text: 'That field is gone. Scan again.' }; return render(true); }
        const pick = V('#upDoc_' + i).value, docs = await P.getDocs(p.id), chosen = pick === 'all' ? docs : docs.filter((d) => d.id === pick);
        const files = []; for (const d of chosen) { const fl = await P.getDocFile(d.id, d); if (fl) files.push(fl); }
        const r = ASP.Upload.attach(f.el, files);
        st.upMsg = r.ok ? { ok: true, text: 'Profile “' + p.name + '” · Attached to “' + f.label + '”: ' + r.names.join(', ') + '. Review, then click the website\'s' + (r.button ? ' “' + r.button + '”' : ' Upload') + ' button. Success is only reported from the website\'s response.' } : { ok: false, text: r.error };
        addLog(r.ok ? 'Attached ' + r.names.length + ' PDF(s) to a website upload field' : 'Attach failed: ' + r.error);
        st.upFields = ASP.Upload.findInputs(); render(true);
      });
      case 'up-all': return guarded(async () => {
        const p = await P.getSelected(); if (!p) return;
        const r = await attachInOrder(p);
        st.upMsg = r.none ? { ok: false, text: 'No file upload fields on this page. Open the website\'s document-upload step first.' }
          : { ok: r.done.length > 0, text: 'Profile “' + p.name + '” · ' + (r.done.length ? 'Attached: ' + r.done.join('; ') + '. ' : 'Nothing attached. ') + (r.skipped.length ? 'Skipped: ' + r.skipped.join('; ') + '. ' : '') + 'Review, then click the website\'s own Upload button (or use Attach & upload).' };
        addLog('Attach in order for ' + p.name + ': ' + r.done.length + ' attached'); st.upFields = ASP.Upload.findInputs(); render(true);
      });
      case 'up-upload': return guarded(async () => {
        const p = await P.getSelected(); if (!p) return;
        const n = Object.keys(await P.getSlotDocs(p.id)).length;
        if (!n) { st.upMsg = { ok: false, text: 'No PDFs saved for “' + p.name + '”. Add them above first.' }; return render(true); }
        if (!onUploadPage()) {
          await S.session.set('asp_pending', { action: 'pdfUpload', pid: p.id, ts: Date.now() });
          await S.session.set(NAV_KEY, { sec: 'slots', ts: Date.now() });
          addLog('Opening the document upload page'); toast('Opening the website\'s file-upload page… the files will be uploaded there.');
          location.href = UPLOAD_URL; return;
        }
        return runPdfChain(p);
      });
      case 'otp-mode': { const m = el.dataset.mode === 'manual' ? 'manual' : 'auto'; await patchSettings({ otpMode: m }); st.phoneListenUntil = 0; toast(m === 'auto' ? 'Phone auto-OTP selected.' : 'Manual OTP selected.', 'ok'); return render(true); }
      case 'ph-connect': { const num = phNum(st.sel && st.sel.mobile), srv = phSrv(); if (!num || !srv) return toast('Set this profile\'s mobile number and the phone server address first.', 'warn'); await S.remove('asp_phone_off'); const r = await phCall({ cmd: 'connect', number: num, server: srv }); st.phone = r.ok ? { ok: true, text: 'Connecting… open the phone app and press Connect if its light is not green.' } : { ok: false, text: r.error || 'Could not connect.' }; if (r.ok && r.state) phSet(r.state); addLog('Phone line: connect ' + num); return render(true); }
      case 'ph-disconnect': { const num = phNum(st.sel && st.sel.mobile); await S.set('asp_phone_off', num); const r = await phCall({ cmd: 'disconnect' }); if (r.ok && r.state) phSet(r.state); st.phone = { ok: true, text: 'Phone disconnected. The phone app is switched off too. Press “Connect phone” here and “Connect” in the app to start again.' }; addLog('Phone line: disconnected by you'); return render(true); }
      case 'ph-check': {
        st.phone = { ok: true, text: 'Checking…' }; render(true); st.fastUntil = Date.now() + 40000; fastTick();
        const r = await phCall({ cmd: 'check' }); if (r.ok && r.state) phSet(r.state);
        const h = r.state || {}, ago = typeof h.hbAgo === 'number' && h.hbAgo >= 0 ? Math.round(h.hbAgo / 1000) : -1;
        if (!r.ok) st.phone = { ok: false, text: '✗ ' + (r.error || 'Could not check.') };
        else if (r.line === 'off') st.phone = { ok: false, text: '✗ This panel is not connected to the phone server. Press “Connect phone”.' };
        else if (r.line === 'connecting' || r.line === 'noreply') st.phone = { ok: false, text: '✗ Server not answering yet (' + (r.line === 'noreply' ? 'no reply' : 'connecting') + '). Check internet / server address.' };
        else if (h.phone) st.phone = { ok: true, text: '✓ Connected: extension ↔ phone app. Phone app last seen ' + (ago >= 0 ? ago + ' s ago' : 'just now') + '.' };
        else st.phone = { ok: false, text: '✗ Extension is connected to the server, but the phone app is not' + (ago >= 0 ? ' (last seen ' + ago + ' s ago)' : ' (never seen)') + '. Open the app and press Connect.' };
        addLog('Phone line check: ' + st.phone.text.slice(0, 80)); return render(true);
      }
      case 'log-copy': {                                       // the whole activity list as plain text, with version and the settings that matter (never passwords, OTPs or the phone number)
        const s = st.settings || {}, pr = st.sel || {};
        const head = ['Infinity Slot v' + ((chrome.runtime.getManifest && chrome.runtime.getManifest().version) || '?') + ' – log copied ' + new Date().toLocaleString(),
          'Pause between attempts: ' + s.cooldownSec + 's · patience: ' + (s.patience || 1) + ' · auto-verify: ' + (s.autoVerify === false ? 'off' : 'on') + ' · rotation: ' + (pr.rotation === 'backward' ? 'backward' : 'forward') + ' · phone line: ' + (st.ph && st.ph.on ? (st.ph.phone ? 'connected' : 'waiting for the app') : 'off'),
          'Page: ' + location.pathname + ' · lines: ' + st.log.length, '------'];
        const txt = head.concat(st.log.slice().reverse().map((x) => (x.d && x.d !== new Date().toLocaleDateString() ? x.d + ' ' : '') + x.t + '  ' + x.msg)).join('\n');
        try { await navigator.clipboard.writeText(txt); toast('Log copied (' + st.log.length + ' lines). Paste it in the chat.', 'ok'); }
        catch (e) { try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); toast(ok ? 'Log copied (' + st.log.length + ' lines).' : 'Could not copy – select the lines and copy them.', ok ? 'ok' : 'warn'); } catch (e2) { toast('Could not copy – select the lines and copy them.', 'warn'); } }
        return;
      }
      case 'ph-test-line': return phLiveTest(false);
      case 'ph-copynum': try { await navigator.clipboard.writeText(phNum(st.sel && st.sel.mobile)); toast('Number copied.', 'ok'); } catch (e) { toast('Select the number and copy it manually.', 'warn'); } return;
      case 'ph-copy': try { await navigator.clipboard.writeText(st.settings.phonePair); toast('Pairing code copied.', 'ok'); } catch (e) { toast('Select the code and copy it manually.', 'warn'); } return;
      case 'ph-regen': await patchSettings({ phonePair: genPair() }); st.phone = { ok: true, text: 'New pairing code created. Enter it in the phone app.' }; return render(true);
      case 'ph-save': { const v = (V('#phServer').value || '').trim().replace(/\/+$/, ''); if (v && !/^https?:\/\//i.test(v)) return toast('Address must start with https:// (or http:// on your own network).', 'warn'); await patchSettings({ phoneServer: v === phDefault() ? '' : v }); toast(v ? (v === phDefault() ? 'Built-in phone server address is used.' : 'Phone server address saved.') : 'Box is empty – the built-in phone server address is used.', 'ok'); await phCall({ cmd: 'stop' }); await S.remove('asp_phone_off'); phTick().catch(() => {}); return render(true); }
      case 'ph-test': { if (!st.settings.phonePair) await patchSettings({ phonePair: genPair() }); const v = (V('#phServer').value || '').trim().replace(/\/+$/, ''); if (v !== (st.settings.otpServer || '')) await patchSettings({ otpServer: v }); st.phoneListenUntil = Date.now() + 1000; await phonePoll(true); return; }
      case 'ph-listen': if (!st.settings.phonePair) await patchSettings({ phonePair: genPair() }); st.phoneListenUntil = Date.now() + 180000; st.phone = { ok: true, text: 'Listening for 3 minutes. Click the website\'s Send OTP now, then the SMS will be picked up.' }; render(true); return phonePoll(true);
      case 'auto-date': return autoDate();
      case 'go-pay': st.section = 'payment'; return render(true);
      case 'pay-copy': { const u = (ASP.Booking && ASP.Booking.isPayment && ASP.Booking.isPayment()) ? location.href : (payLink() || location.href); let ok = false; try { await navigator.clipboard.writeText(u); ok = true; } catch (e) { try { const t = document.createElement('textarea'); t.value = u; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select(); ok = document.execCommand('copy'); t.remove(); } catch (e2) { /* ignore */ } } const bt = el; if (bt) { bt.textContent = ok ? '✓ Copied – ' + u.replace(/^https?:\/\//, '').slice(0, 40) : 'Copy failed – copy it from the address bar'; setTimeout(() => { bt.textContent = '📋 Copy Payment Page Link'; }, 3000); } return toast(ok ? 'Page link copied.' : 'Could not copy – use the address bar.', ok ? 'ok' : 'warn'); }
      case 'auto-stop': if (st.autoRun) st.autoRun.cancel = true; return toast('Stopping after the current step…', 'warn');
      case 'auto-clear': st.autoRun = null; return render(true);
      case 'up-hl': { const b = ASP.Upload.findUploadBtn(); b ? D.highlight(b) : toast('No Upload button found on this page.', 'warn'); return; }
      case 'form-scan-go': st.section = 'slots'; render(true); return onClick({ target: $.view.querySelector('[data-act="form-scan"]') || el });
      case 'slot-scan-go': st.section = 'slots'; render(true); return onClick({ target: $.view.querySelector('[data-act="slot-scan"]') || el });
      case 'form-scan': return guarded(async () => { st.form = D.scanForm(); st.formMsg = { ok: true, text: st.form.fields.length + ' field(s) and ' + st.form.selects.length + ' dropdown(s) found.' }; render(true); });
      case 'form-fill': return guarded(async () => {
        const p = await P.getSelected(); if (!p) return;
        const f = D.scanForm(), done = [], miss = [];
        f.fields.forEach((x) => { if (['text', 'tel', 'number'].includes(x.type) && /mobile|phone|cell|contact/i.test(x.label) && !/otp|captcha/i.test(x.label) && !x.disabled && !x.filled && p.mobile) { D.setValue(x.el, p.mobile); D.highlight(x.el); done.push('mobile number'); } });
        f.selects.forEach((s) => {
          const pref = s.kind === 'mission' ? p.mission : s.kind === 'centre' ? p.visaCentre : ''; if (!pref) return;
          const w = pref.toLowerCase(), o = s.options.find((x) => !x.disabled && x.text.toLowerCase() === w) || s.options.find((x) => !x.disabled && x.text.toLowerCase().includes(w));
          if (o) { D.setSelect(s.el, s.el.options[o.i].value); D.highlight(s.el); done.push(s.label + ' → ' + o.text); } else miss.push(s.label + ' (“' + pref + '” is not an option on the website)');
        });
        st.form = D.scanForm();
        st.formMsg = { ok: done.length > 0, text: (done.length ? 'Filled: ' + done.join('; ') + '. ' : 'Nothing was filled. ') + (miss.length ? 'Not matched: ' + miss.join('; ') + '. ' : '') + 'Review everything, then continue with the website\'s own buttons.' };
        addLog('Page assist: ' + done.length + ' filled, ' + miss.length + ' unmatched'); render(true);
      });
      case 'form-apply': return guarded(async () => {
        const i = +el.dataset.i, s = st.form && st.form.selects[i]; if (!s) return;
        const idx = +V('#formSel_' + i).value, o = s.options.find((x) => x.i === idx);
        const live = s.el.options && s.el.options[idx];
        if (!o || !live || D.norm(live.text) !== o.text) { st.formMsg = { ok: false, text: 'The website\'s options changed. Scan the page again.' }; return render(true); }
        D.setSelect(s.el, live.value); D.highlight(s.el);
        st.formMsg = { ok: true, text: 'Selected “' + o.text + '” in “' + s.label + '”. Dependent dropdowns may now have new options – scan again.' }; render(true);
      });
      case 'scan-toggle': case 'scan-clear': case 'scan-pick': {
        const p = await P.getSelected(); if (!p) return toast('Create / select a profile first.', 'warn');
        const fmt = (arr) => arr.sort().map((i) => i.slice(8) + '-' + i.slice(5, 7) + '-' + i.slice(0, 4)).join(', ');
        const save = async (val) => { const r = await P.update(p.id, { scanDates: val }); if (!r.ok) return toast(r.error, 'err'); await refresh(); render(true); };
        if (a === 'scan-toggle') { const l = Array.from(ASP.Booking.parseDateList(p.scanDates).set); const i = l.indexOf(id); if (i >= 0) l.splice(i, 1); else l.push(id); return save(fmt(l)); }
        if (a === 'scan-clear') return save('');
        openModal('<h3>SCAN DATE LIST</h3><p class="small muted">Click the days to scan (month arrows to change month). Only these dates are scanned. Empty = every active date.</p><input type="text" id="m_scan" value="' + esc(p.scanDates || '') + '" style="width:100%;margin-bottom:8px"><div id="m_cal" class="mcal"></div><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-m="cancel">Cancel</button><button class="btn purple" data-m="save">Save list</button></div>', async (a2, m) => { if (a2 !== 'save') return true; await save(m.querySelector('#m_scan').value); return true; });
        return;
      }
      case 'slot-scan': return guarded(async () => {
        { const two = await ASP.Booking.scanTwoMonths({ both: true }); st.slots = two.slots; if (!st.slots.length) st.slots = ASP.Booking.scanSlots(); st.slots = listed(st.slots); }   // this month + next month
        st.slotSel = null;
        if (st.slots[0]) { try { await ASP.Booking.showMonth(st.slots[0].date); } catch (e) { /* ignore */ } D.highlight(st.slots[0].el); }
        addLog(st.slots.length ? st.slots.length + ' date(s) offered; first to try ' + st.slots[0].label : 'No available dates detected'); render(true);
        toast(st.slots.length ? 'First date to try: ' + st.slots[0].label : 'No available dates detected on this page.', st.slots.length ? 'ok' : 'warn');
      });
      case 'slot-select': return guarded(async () => {
        const s = st.slots.find((x) => x.id === id); if (!s) return;
        const r = ASP.Booking.selectSlot(s); if (!r.ok) { toast(r.error, 'err'); return; }
        st.slotSel = s.id; addLog('Selected date ' + s.label); render(true); toast('Selected ' + s.label + ' on the website. Review it before booking.', 'ok');
      });
      case 'book-hl': { const b = ASP.Booking.findBookBtn(); b ? D.highlight(b) : toast('No booking button found on this page.', 'warn'); return; }
      case 'sch-toggle': case 'sch-arm': case 'sch-now': case 'sch-cancel': case 'sch-change': case 'sch-step': case 'sch-ap': return schAct(a, el);
      case 'flow-start': return guarded(async () => flowStart(el.dataset.id));
      case 'flow-last-clear': { S.session.remove('asp_flowlast'); st.flowLast = null; if (!st.flowLast && st.auto) { S.session.remove('asp_autorun'); st.auto = false; stopCycle('Stopped by you.'); } return render(true); }
      case 'oc-install': return guarded(async () => {
        const f = await new Promise((res) => { try { chrome.runtime.sendMessage({ type: 'ASP_GETFILE', file: 'native/install.bat' }, (x) => { void chrome.runtime.lastError; res(x); }); } catch (e) { res(null); } });
        const h = await new Promise((res) => { try { chrome.runtime.sendMessage({ type: 'ASP_GETFILE', file: 'native/host.ps1' }, (x) => { void chrome.runtime.lastError; res(x); }); } catch (e) { res(null); } });
        if (!f || !f.ok || !h || !h.ok) return toast('Could not read the launcher files from the extension folder (native).', 'err');
        const text = f.text.replace(/\r?\n/g, '\r\n').replace('__EXTID__', chrome.runtime.id).replace('__HOSTB64__', b64(h.text));
        const blob = new Blob([text], { type: 'application/octet-stream' }), a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'Infinity_Slot_Install_Launcher.bat'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
        openModal('<h3>Install launcher (once)</h3><ol class="small"><li>Open the downloaded <b>Infinity_Slot_Install_Launcher.bat</b> (double click). Keep it if Chrome or Windows warns.</li><li>When it says DONE, go to <b>chrome://extensions</b> and press reload on Infinity Slot.</li><li>Then press <b>▶ Open all Chrome windows</b> here.</li></ol><p class="small muted">The launcher only opens Chrome windows. It stays on this computer; the file holds no passwords.</p><div class="row"><button class="btn purple" data-m="ok">OK</button></div>', () => true);
      });
      case 'oc-open': return guarded(async () => {
        const list = st.profiles.filter((x) => x.chromeDir), miss = st.profiles.filter((x) => !x.chromeDir).map((x) => x.name);
        if (!list.length) return toast('Set a Chrome folder in the profiles first (Edit).', 'warn');
        const license = await S.get('asp_license', null), settings = await S.get('asp_settings', null), items = [];
        for (const p of list) {
          const docs = await P.getDocs(p.id), blobs = {};
          for (const d of docs) blobs[d.id] = await S.get('asp_blob_' + d.id, null);
          items.push({ id: p.id, name: p.name, dir: p.chromeDir, data: b64(JSON.stringify({ v: 1, profile: p, docs, blobs, license, settings })) });
        }
        tileRects(items.length).forEach((t, i) => Object.assign(items[i], t));
        toast('Opening ' + items.length + ' Chrome window(s)…', 'ok');
        const r = await new Promise((res) => { try { chrome.runtime.sendMessage({ type: 'ASP_NATIVE', payload: { cmd: 'launch', items } }, (x) => { const e = chrome.runtime.lastError; res(e ? { ok: false, missing: true, error: e.message } : x); }); } catch (e) { res({ ok: false, missing: true, error: String(e) }); } });
        if (!r || !r.ok) {
          addLog('ALL PROFILE LOG-IN failed: ' + ((r && r.error) || 'no answer'));
          if (!r || r.missing) return toast('The launcher is not installed yet (or Chrome was not reloaded after installing). Press “Install launcher (once)”.', 'warn');
          return toast('Could not open the windows: ' + r.error, 'err');
        }
        addLog('ALL PROFILE LOG-IN opened: ' + (r.opened || []).join(', ') + (miss.length ? ' · no Chrome folder set for: ' + miss.join(', ') : ''));
        toast('Opened: ' + (r.opened || []).join(', ') + (miss.length ? ' · skipped (no Chrome folder): ' + miss.join(', ') : ''), miss.length ? 'warn' : 'ok');
      });
      case 'all-login': return guarded(async () => {
        const r = await buildLauncher(); const blob = new Blob([r.text], { type: 'application/octet-stream' }), a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = r.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
        addLog('ALL PROFILE LOG-IN launcher created for ' + r.count + ' profile(s).');
        openModal('<h3>ALL PROFILE LOG-IN</h3><p>The file <b>' + esc(r.name) + '</b> was downloaded (' + r.count + ' profiles).</p><ol class="small"><li>Open it from your Downloads folder (put it in the extension folder, or paste that folder when asked).</li><li>One new Chrome opens per profile with this extension loaded; each shows only its own profile and starts its sign-in.</li></ol><p class="small muted">It contains the passwords and PDFs and deletes itself after it has started the browsers. Chrome may warn about the .bat file – keep it. This browser is not changed.</p><div class="row"><button class="btn purple" data-m="ok">OK</button></div>', () => true);
      });
      case 'flow-from': return guarded(async () => flowStart(st.selId, +el.dataset.i));
      case 'flow-jump': return guarded(async () => { const f = await S.session.get(FLOW_KEY); if (!f) return; applyPick(f, +el.dataset.i); if (['upload', 'next1', 'slots'].includes(f.step)) S.session.remove('asp_upl'); delete f.paused; await flowSet(f); st.flowMsg = ''; addLog('Auto Slot moved to step ' + (+el.dataset.i + 1) + ' by you'); toast('Continuing from step ' + (+el.dataset.i + 1) + ' – the next steps follow in order.', 'ok'); render(true); flowTick(); });
      case 'vt-close': return closeVerTimer();
      case 'flow-pause': return guarded(async () => { const f = await S.session.get(FLOW_KEY); if (!f) return; f.paused = Date.now(); await flowSet(f); st.flowMsg = ''; addLog('Auto Slot paused at step: ' + f.step); toast('Auto Slot paused – it resumes from this same step.', 'ok'); });
      case 'flow-pick': return guarded(async () => { const f = await S.session.get(FLOW_KEY); if (!f || !f.paused) return; f.pick = +el.dataset.i; await flowSet(f); render(true); });
      case 'flow-resume': return guarded(async () => { const f = await S.session.get(FLOW_KEY); if (!f) return; const d = Date.now() - (f.paused || Date.now()); delete f.paused; ['ts', 'otpAt', 'since', 'verifyAt', 'nextAt', 'sentOtpAt', 'sentAt', 'saveAt'].forEach((k) => { if (f[k]) f[k] += d; });   // the time spent paused does not count
        if (f.pick !== undefined) { const i = f.pick; applyPick(f, i); if (['upload', 'next1', 'slots'].includes(f.step)) S.session.remove('asp_upl'); addLog('Auto Slot continues from the step you chose: ' + f.step); }
        await flowSet(f); st.flowMsg = 'Resumed.'; addLog('Auto Slot resumed at step: ' + f.step); render(true); flowTick(); });
      case 'flow-stop': st.upCancel = true; st.userStopAt = Date.now(); return flowEnd('Auto Slot stopped by you.');
      case 'try-date': return tryDate();
      case 'lang-toggle': return langToggle();
      case 'lang-set': return langSet(el.dataset.v);
      case 'sb-toggle': st.sbOpen = !st.sbOpen; return sbRender();
      case 'urg-close': st.urgent = null; return sbRender();
      case 'otp-unlock': st.otpLockUntil = 0; await S.session.remove(OTP_LOCK).then(() => { try { sessionStorage.removeItem('asp_otplk'); } catch (e) { /* mirror only */ } }); toast('Timer stopped – SEND OTP is active again.', 'ok'); return render(true);
      case 'auto-run': return autoStart();
      case 'cycle-stop': st.autoUserStopAt = Date.now(); S.session.remove('asp_autorun'); S.session.remove('asp_flowlast'); st.flowLast = null; st.auto = false; return stopCycle('Stopped by you.');
      case 'lic-paste': { try { const t = (await navigator.clipboard.readText()).trim(); const i = $.view.querySelector('#licKey'); if (t && i) { i.value = t; i.focus(); } else toast('Clipboard is empty.', 'warn'); } catch (e) { toast('Paste blocked by the browser – press Ctrl+V inside the box.', 'warn'); } return; }
      case 'lic-activate': {
        const btn = el; btn.disabled = true; btn.textContent = 'Checking…';
        const r = await L.activate(V('#licKey').value);
        await refresh();
        if (!r.ok) { render(true); return toast(r.error, 'err'); }
        st.section = 'dashboard'; render(true); badge(); toast('License activated: ' + r.state.label + (r.state.lifetime ? '' : ' (expires ' + fmtDate(r.state.expiresAt) + ')'), 'ok'); addLog('License activated: ' + r.state.label); return;
      }
      case 'lic-verify': {
        el.disabled = true; el.textContent = 'Checking…';
        const r = await L.verifyNow(); await refresh(); render(true); badge();
        return toast(r.offline ? 'Could not reach the license server.' : r.ok ? 'License verified.' : 'The license server does not accept this license.', r.ok ? 'ok' : 'err');
      }
      case 'lic-uninstall': {
        if (!(await confirmBox('Uninstall the extension?', 'Chrome will show its own confirmation. Your saved profiles stored in this extension will be deleted if you confirm.', 'Ask Chrome to uninstall', true))) return;
        const r = await L.requestUninstall();
        return toast(r.ok ? 'Chrome processed the uninstall request. If the extension is still listed at chrome://extensions, remove it there.' : r.error, r.ok ? 'warn' : 'err');
      }
      case 'set-save': {
        const max = Math.min(10, Math.max(1, +V('#s_max').value || 4)), cd = Math.min(600, Math.max(20, +V('#s_cd').value || 20.5));
        await patchSettings({ maxFileMB: max, cooldownSec: cd, notifications: V('#s_not').checked, alertSound: V('#s_snd').checked, patience: [1, 2, 3].includes(+V('#s_pat').value) ? +V('#s_pat').value : 1, signinRetries: Math.min(200, Math.max(1, Math.round(+V('#s_sir').value || 30))), autoAssist: V('#s_auto').checked, size: SIZE_IDS.includes(V('#s_size').value) ? V('#s_size').value : 'compact' });
        applySize(); placeWin(st.settings.pos);
        st.autoSel = null; await refresh(); render(true); return toast('Settings saved.', 'ok');
      }
      case 'set-pos': await patchSettings({ pos: null }); placeWin(null); return toast('Panel position reset.');
      case 'set-clear': {
        if (!(await confirmBox('Delete all profiles and documents?', 'Every profile, saved password and PDF will be permanently deleted. License state is kept.', 'Delete everything', true))) return;
        const all = await S.all();
        await S.remove(Object.keys(all).filter((k) => k === 'asp_profiles' || k === 'asp_selected' || k.startsWith('asp_docs_') || k.startsWith('asp_blob_')));
        await refresh(); render(true); return toast('All profiles and documents deleted.', 'ok');
      }
      default:
    }
  }

  async function onChange(e) {
    const t = e.target;
    if (t.id === 'slotRot') {
      return guarded(async () => { const p = st.sel; if (!p) return toast('Select a profile first.', 'warn'); const v = t.value === 'backward' ? 'backward' : 'forward'; const r = await P.update(p.id, { rotation: v }); if (!r.ok) return toast(r.error || 'Could not save.', 'warn'); st.attempts = 0; await refresh(); addLog('Rotation: ' + v); render(true); toast('Rotation: ' + (v === 'backward' ? 'Backward (last → first)' : 'Forward (first → last)'), 'ok'); });
    }
    if (t.id === 'profileSel') {
      if (t.value === '__new') { t.value = st.selId || ''; return guarded(async () => editProfile(null)); }
      if (!t.value) return;
      return guarded(async () => { await switchProfile(t.value); st.section = 'profiles'; render(true); toast('Profile “' + (st.sel ? st.sel.name : '') + '” selected. Its files will be used.', 'ok'); });
    }
    if (t.id === 'profileQuick') { return guarded(async () => { await switchProfile(t.value); }); }
    if (t.id === 'autoVerifyToggle') { await patchSettings({ autoVerify: t.checked }); toast('Auto-verify ' + (t.checked ? 'ON' : 'OFF'), 'ok'); return; }
    if (t.id === 'autoAssistToggle') { await patchSettings({ autoAssist: t.checked }); st.autoSel = null; toast('Auto-assist ' + (t.checked ? 'ON' : 'OFF'), 'ok'); if (t.checked) autoAssist(); render(true); return; }
  }
  function onInput(e) { if (e.target.id === 'otpInput' && st.sel) { st.otp = e.target.value; P.setOtp(st.sel.id, e.target.value); } else if (/^sch(H|M|S)$/.test(e.target.id)) { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2); st[e.target.id] = e.target.value; } else if (e.target.id === 'schDate') st.schDate = e.target.value; }
  /* Some sites block paste / Ctrl+V on every input. Handle it ourselves for the panel's fields. */
  function insertText(t, text) {
    if (!t || !/^(INPUT|TEXTAREA)$/.test(t.tagName) || t.readOnly || t.disabled) return false;
    const a = t.selectionStart == null ? t.value.length : t.selectionStart, b = t.selectionEnd == null ? a : t.selectionEnd;
    t.value = t.value.slice(0, a) + text + t.value.slice(b);
    try { t.setSelectionRange(a + text.length, a + text.length); } catch (e) { /* number inputs */ }
    t.dispatchEvent(new Event('input', { bubbles: true })); return true;
  }
  function onPaste(e) {
    e.stopPropagation();
    const t = e.composedPath()[0], text = e.clipboardData && e.clipboardData.getData('text');
    if (text && insertText(t, t.id === 'licKey' ? text.trim() : text)) e.preventDefault();
  }
  async function onKeyDown(e) {
    e.stopPropagation();
    const t = e.composedPath()[0]; // keep the real input: e.target is retargeted to the host after an await
    if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[vV]$/.test(e.key) && t && /^(INPUT|TEXTAREA)$/.test(t.tagName)) {
      try { const text = await navigator.clipboard.readText(); if (text) { e.preventDefault(); insertText(t, t.id === 'licKey' ? text.trim() : text); } } catch (er) { /* native paste proceeds */ }
    }
  }
  function onKey(e) { if (e.key === 'Enter' && e.target.id === 'otpInput') { e.preventDefault(); const b = $.view.querySelector('[data-act="login-otp"]'); b && b.click(); return; } if (e.key === 'Enter' && e.target.id === 'licKey') { const b = $.view.querySelector('[data-act="lic-activate"]'); b && b.click(); } }

  /* ---------- window: drag, minimize, close ---------- */
  async function patchSettings(patch) {
    const cur = await S.get('asp_settings', {});
    const next = Object.assign({}, cur, patch);
    await S.set('asp_settings', next);
    st.settings = Object.assign({}, DEFAULTS, next, { otpMode: 'manual', phoneOtp: false });
    if (st.settings.cooldownSec === 20) st.settings.cooldownSec = 20.5;
  }
  function placeWin(pos) {
    const w = $.win; if (!w) return;
    if (!pos) { w.style.left = ''; w.style.top = ''; w.style.right = ''; const r = w.getBoundingClientRect(); w.style.left = '90px'; w.style.top = '60px'; return; }
    const x = Math.min(Math.max(0, pos.x), Math.max(0, innerWidth - w.offsetWidth)), y = Math.min(Math.max(0, pos.y), Math.max(0, innerHeight - 48));
    w.style.left = x + 'px'; w.style.top = y + 'px';
  }
  function setupResize() {                             // Free Size: grab any corner or edge and drag
    ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach((d) => {
      const h = document.createElement('div'); h.className = 'rz rz-' + d; $.win.appendChild(h);
      let o = null;
      h.addEventListener('pointerdown', (e) => { if (st.settings.size !== 'free') return; e.preventDefault(); e.stopPropagation(); const r = $.win.getBoundingClientRect(); o = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, w: r.width, h: r.height }; h.setPointerCapture(e.pointerId); });
      h.addEventListener('pointermove', (e) => {
        if (!o) return; const dx = e.clientX - o.x, dy = e.clientY - o.y, MW = 340, MH = 380; let l = o.l, t = o.t, w = o.w, hh = o.h;
        if (d.includes('e')) w = Math.max(MW, Math.min(innerWidth - l, o.w + dx));
        if (d.includes('s')) hh = Math.max(MH, Math.min(innerHeight - t, o.h + dy));
        if (d.includes('w')) { w = Math.max(MW, o.w - dx); l = o.l + (o.w - w); if (l < 0) { w += l; l = 0; } }
        if (d.includes('n')) { hh = Math.max(MH, o.h - dy); t = o.t + (o.h - hh); if (t < 0) { hh += t; t = 0; } }
        $.win.style.width = w + 'px'; $.win.style.height = hh + 'px'; $.win.style.left = l + 'px'; $.win.style.top = t + 'px';
      });
      const end = () => { if (!o) return; o = null; const r = $.win.getBoundingClientRect(); patchSettings({ freeW: Math.round(r.width), freeH: Math.round(r.height), pos: { x: r.left, y: r.top } }); };
      h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
    });
  }
  function setupDrag() {
    let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
    $.drag.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button,select,input')) return;
      drag = true; const r = $.win.getBoundingClientRect(); ox = r.left; oy = r.top; sx = e.clientX; sy = e.clientY;
      $.drag.setPointerCapture(e.pointerId); $.drag.classList.add('dragging');
    });
    $.drag.addEventListener('pointermove', (e) => { if (drag) placeWin({ x: ox + e.clientX - sx, y: oy + e.clientY - sy }); });
    const end = () => { if (!drag) return; drag = false; $.drag.classList.remove('dragging'); const r = $.win.getBoundingClientRect(); patchSettings({ pos: { x: r.left, y: r.top } }); };
    $.drag.addEventListener('pointerup', end); $.drag.addEventListener('pointercancel', end);
    window.addEventListener('resize', () => placeWin(st.settings.pos));
  }
  function setHidden(h) { $.win.classList.toggle('hidden', h); $.fab.classList.toggle('hidden', !h); S.session.set('asp_hidden', h); }
  /* ===== Language (en / bn / both) ===== */
  const LANGS = [['en', 'English'], ['bn', 'বাংলা'], ['both', 'বাংলা + English']];
  const BN = {
    'IVAC appointment assistant': 'আইভ্যাক অ্যাপয়েন্টমেন্ট সহকারী', 'Lifetime': 'আজীবন', 'One Month': 'এক মাস',
    '⚡ Auto Slot': '⚡ অটো স্লট', 'Edit': 'এডিট', 'Profile': 'প্রোফাইল', 'Login': 'লগইন', 'PDFs': 'পিডিএফ', 'Slots': 'স্লট',
    'Home': 'হোম', 'Profiles': 'প্রোফাইল', 'OTP': 'ওটিপি', 'IVAC': 'আইভ্যাক', 'Payment': 'পেমেন্ট', 'License': 'লাইসেন্স', 'Settings': 'সেটিংস',
    'Next: Login': 'পরের ধাপ: লগইন', 'Next: Profile': 'পরের ধাপ: প্রোফাইল', 'Send OTP, then verify': 'ওটিপি পাঠান, তারপর ভেরিফাই', 'Continue': 'চালিয়ে যান',
    'Auto Slot': 'অটো স্লট', '7 steps · one tap': '৭ ধাপ · এক ট্যাপে', '▶ Start': '▶ শুরু', 'Send OTP': 'ওটিপি পাঠান',
    'Request the code on the phone': 'ফোনে কোড চেয়ে নিন', 'Type the OTP': 'ওটিপি লিখুন', 'You enter it manually': 'আপনি নিজে লিখবেন', 'Verify': 'ভেরিফাই',
    'Close pop-ups → Take Appointment → Next': 'পপ-আপ বন্ধ → অ্যাপয়েন্টমেন্ট নিন → পরবর্তী', 'Upload PDFs': 'পিডিএফ আপলোড',
    'Primary first, then File 1 · 2 · 3': 'আগে প্রাইমারি, তারপর ফাইল ১ · ২ · ৩', 'IVAC center': 'আইভ্যাক সেন্টার',
    'Confirm info → center → Confirm': 'তথ্য নিশ্চিত → সেন্টার → কনফার্ম', 'Date + Booking': 'তারিখ + বুকিং',
    'Auto date scan, then Continue': 'অটো তারিখ স্ক্যান, তারপর চালিয়ে যান', 'You pay – turns green when paid': 'আপনি পেমেন্ট করবেন – হলে সবুজ হবে',
    'Ready – press Start (uses the selected profile).': 'প্রস্তুত – শুরু চাপুন (নির্বাচিত প্রোফাইল ব্যবহার হবে)।',
    'Attempts': 'চেষ্টা', 'Tried': 'চেষ্টা হয়েছে', 'Dates': 'তারিখ', 'Next in': 'পরেরটি', 'Selected date': 'নির্বাচিত তারিখ', 'Earliest active': 'সবচেয়ে আগের সক্রিয়',
    'Page': 'পেজ', 'Sign-in page': 'সাইন-ইন পেজ', 'Not logged in': 'লগইন হয়নি', 'Auto-assist': 'অটো-সহায়তা', 'ON': 'চালু', 'OFF': 'বন্ধ',
    'Activity': 'কার্যকলাপ', '⧉ Copy log': '⧉ Copy log', 'SINCE VERIFY': 'ভেরিফাইয়ের পর',
    'Login & OTP': 'লগইন ও ওটিপি', '● Sign-in page is open': '● সাইন-ইন পেজ খোলা আছে', 'Send the OTP': 'ওটিপি পাঠান', 'SEND OTP': 'ওটিপি পাঠান',
    '✕ Stop timer': '✕ টাইমার বন্ধ', 'Enter the OTP': 'ওটিপি লিখুন', 'VERIFY OTP': 'ওটিপি ভেরিফাই', 'Clear OTP': 'ওটিপি মুছুন',
    '📱 Phone auto-OTP': '📱 ফোন অটো-ওটিপি', 'Connect phone': 'ফোন যুক্ত করুন', 'Check now': 'এখনই দেখুন', 'Test line': 'লাইন টেস্ট', 'Copy number': 'নম্বর কপি',
    'Phone server address': 'ফোন সার্ভারের ঠিকানা', '(built-in)': '(ডিফল্ট)', 'Save address': 'ঠিকানা সেভ',
    "Pairing code = this profile's mobile number. Only the SMS from IVAC_BD is used by the phone app; the code is typed in here the moment it arrives and Auto Slot verifies it.": 'পেয়ারিং কোড = এই প্রোফাইলের মোবাইল নম্বর। ফোন অ্যাপ শুধু IVAC_BD-র এসএমএস ব্যবহার করে; কোড আসামাত্র এখানে বসে যায় এবং অটো স্লট ভেরিফাই করে।',
    "Also press the website's Verify button when the phone OTP arrives (Auto Slot always verifies by itself)": 'ফোনের ওটিপি এলে সাইটের Verify বাটনও চাপুন (অটো স্লট সবসময় নিজেই ভেরিফাই করে)',
    'Contact': 'যোগাযোগ', 'PLEASE CALL TO CLICK HERE': 'কল করতে এখানে ক্লিক করুন', 'SEND SMS': 'এসএমএস পাঠান', 'Facebook profile': 'ফেসবুক প্রোফাইল',
    'Themes': 'থিম', 'Theme': 'থিম', 'Payment sound': 'পেমেন্ট সাউন্ড', 'Sound when the payment page opens': 'পেমেন্ট পেজ খুললে শব্দ', '▶ Test': '▶ টেস্ট',
    'Panel size': 'প্যানেলের সাইজ', 'Layout': 'লেআউট', 'Booking assistance': 'বুকিং সহায়তা',
    'Auto-assist on slot pages: select the earliest active date and highlight the booking button (never submits for you)': 'স্লট পেজে অটো-সহায়তা: সবচেয়ে আগের সক্রিয় তারিখ বাছাই ও বুকিং বাটন হাইলাইট (নিজে থেকে সাবমিট করে না)',
    'Documents & safety': 'ডকুমেন্ট ও নিরাপত্তা', 'Max PDF Upload (MB, 1–10)': 'সর্বোচ্চ পিডিএফ আপলোড (MB, ১–১০)',
    'Seconds before the next date is selected (20–600)': 'পরের তারিখ বাছাইয়ের আগে সেকেন্ড (২০–৬০০)',
    'Sound alert when YOU must act (tick CAPTCHA, enter OTP) or a date opens': 'আপনাকে কিছু করতে হলে (ক্যাপচা টিক, ওটিপি) বা তারিখ খুললে শব্দ',
    'Sign-in retries when the website does not answer (1–200)': 'সাইট সাড়া না দিলে সাইন-ইন পুনরায় চেষ্টা (১–২০০)', 'Slow internet patience': 'ধীর ইন্টারনেটে ধৈর্য',
    'Normal': 'সাধারণ', 'Slow connection (2× waits)': 'ধীর সংযোগ (২× অপেক্ষা)', 'Very slow (3× waits)': 'খুব ধীর (৩× অপেক্ষা)',
    'Desktop notifications for important events (never contain passwords)': 'গুরুত্বপূর্ণ ঘটনায় ডেস্কটপ নোটিফিকেশন (পাসওয়ার্ড থাকে না)',
    'What’s new': 'নতুন কী', 'Save settings': 'সেটিংস সেভ', 'Reset panel position': 'প্যানেলের অবস্থান রিসেট', 'Delete all profiles & documents': 'সব প্রোফাইল ও ডকুমেন্ট মুছুন',
    'Language': 'ভাষা', 'Disconnect phone': 'ফোন বিচ্ছিন্ন করুন', 'Enter OTP': 'ওটিপি লিখুন', 'Interface language': 'ইন্টারফেসের ভাষা', 'Add your first profile': 'প্রথম প্রোফাইল যোগ করুন',
    'Find an active date': 'সক্রিয় তারিখ খুঁজুন', ' · Primary missing': ' · প্রাইমারি নেই',
    'Timer stopped – SEND OTP is active again.': 'টাইমার বন্ধ – ওটিপি পাঠান আবার চালু।', 'Settings saved.': 'সেটিংস সেভ হয়েছে।',
    'Select or create a profile first.': 'আগে একটি প্রোফাইল বাছুন বা বানান।', 'Select a profile first.': 'আগে একটি প্রোফাইল বাছুন।',
    'Sending OTP request…': 'ওটিপির অনুরোধ পাঠানো হচ্ছে…', 'Verifying OTP…': 'ওটিপি ভেরিফাই হচ্ছে…', 'Opening the official sign-in page…': 'অফিসিয়াল সাইন-ইন পেজ খোলা হচ্ছে…',
    'Payment Successful ✓': 'পেমেন্ট সফল ✓', 'Payment Failed ✕': 'পেমেন্ট ব্যর্থ ✕', 'Theme changed.': 'থিম বদলেছে।', 'Phone line works ✓': 'ফোন লাইন ঠিক আছে ✓',
    'Click The captcha': 'ক্যাপচায় ক্লিক করুন', 'Fill Up The OTP': 'ওটিপি দিন', 'Sign In stopped': 'সাইন-ইন থেমে গেছে',
    'Stopping after the current step…': 'বর্তমান ধাপ শেষে থামছে…', 'Resumed.': 'আবার শুরু হয়েছে।', 'Starting…': 'শুরু হচ্ছে…',
    'Auto Slot stopped by you.': 'অটো স্লট আপনি থামিয়েছেন।', 'Profile added – now the OTP step.': 'প্রোফাইল যোগ হয়েছে – এখন ওটিপি ধাপ।', 'Profile deleted.': 'প্রোফাইল মোছা হয়েছে।',
    'Profile duplicated.': 'প্রোফাইল কপি হয়েছে।', 'Saved to the profile.': 'প্রোফাইলে সেভ হয়েছে।', 'Lifetime ': 'আজীবন '
  };
  const BNRX = [
    [/^(\d+) day\(s\) left$/, (m) => m[1] + ' দিন বাকি'],
    [/^(.+) · (\d+)d left$/, (m) => (BN[m[1]] || m[1]) + ' · ' + m[2] + ' দিন বাকি'],
    [/^(\d+) of 4 files(.*)$/, (m) => '৪টির মধ্যে ' + m[1] + 'টি ফাইল' + (m[2] ? ' · প্রাইমারি নেই' : '')],
    [/^(\d+) active date\(s\) found$/, (m) => m[1] + 'টি সক্রিয় তারিখ পাওয়া গেছে'],
    [/^Phone not connected · (.*)$/, (m) => 'ফোন যুক্ত নেই · ' + m[1]],
    [/^Phone connected · (.*)$/, (m) => 'ফোন যুক্ত · ' + m[1]],
    [/^Version ([\d.]+)\. .*$/, (m) => 'ভার্সন ' + m[1] + '। “সব মুছুন” লাইসেন্সের অবস্থা রাখে, তাই লাইসেন্স রিসেটে ব্যবহার করা যায় না।'],
    [/^Sign In failed.*?(HTTP \d+)?\.?$/, (m) => 'সাইন-ইন ব্যর্থ' + (m[1] ? ' (' + m[1] + ')' : '')],
    [/^Pressed .Sign In Now. but the website refused: (HTTP \d+).*$/, (m) => '“Sign In Now” চাপা হয়েছে কিন্তু সাইট প্রত্যাখ্যান করেছে: ' + m[1]],
    [/^Website: request failed \((HTTP \d+)\).*$/, (m) => 'সাইট: অনুরোধ ব্যর্থ (' + m[1] + ')'],
    [/^Selected (.+)$/, (m) => 'নির্বাচিত ' + m[1]],
    [/^Profile .(.+). (saved|added|deleted)\.?$/, (m) => 'প্রোফাইল “' + m[1] + '” ' + ({ saved: 'সেভ', added: 'যোগ', deleted: 'মোছা' })[m[2]] + ' হয়েছে।'],
    [/^License activated: (.+)$/, (m) => 'লাইসেন্স চালু হয়েছে: ' + (BN[m[1]] || m[1])]
  ];
  const trBn = (s) => {
    const core = s.trim(); if (!core) return null;
    let o = BN[core];
    if (o === undefined) for (const [re, f] of BNRX) { const m = core.match(re); if (m) { o = f(m); break; } }
    if (o === undefined) return null;
    return s.slice(0, s.length - s.trimStart().length) + o + s.slice(s.trimEnd().length);
  };
  const LK = { orig: new WeakMap(), done: new WeakMap(), skip: '#clk,#dt,.log,.en2' };
  let langObs = null, langBusy = false, langT = 0;
  const langMode = () => (st.settings && st.settings.lang) || 'en';
  function applyLang() {
    if (!root || langBusy) return; langBusy = true;
    try {
      if (langObs) langObs.disconnect();
      const mode = langMode();
      root.querySelectorAll('.en2').forEach((n) => n.remove());
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const list = []; for (let n = w.nextNode(); n; n = w.nextNode()) list.push(n);
      list.forEach((n) => {
        const p = n.parentElement; if (!p) return;
        if (p.closest(LK.skip)) return;
        if (LK.done.has(n) && LK.done.get(n) !== n.nodeValue) LK.orig.delete(n);
        if (!LK.orig.has(n)) LK.orig.set(n, n.nodeValue);
        const en = LK.orig.get(n), bn = trBn(en);
        if (mode === 'en' || bn === null) { if (n.nodeValue !== en) n.nodeValue = en; LK.done.set(n, n.nodeValue); return; }
        n.nodeValue = bn; LK.done.set(n, bn);
        if (mode === 'both' && !p.closest('.chip,.clockbox')) {
          const e = en.trim(), blk = p.matches('.lbl,h2,h3') || e.length > 30;
          const sm = document.createElement('small'); sm.className = 'en2' + (blk ? ' blk' : ''); sm.textContent = blk ? e : ' · ' + e; if (p.closest('.ftx')) sm.textContent = e;
          n.after(sm);
        }
      });
      root.querySelectorAll('[title]').forEach((el) => {
        if (!el.dataset.enT) el.dataset.enT = el.getAttribute('title');
        const b = trBn(el.dataset.enT); el.setAttribute('title', mode === 'en' || b === null ? el.dataset.enT : b);
      });
      root.querySelectorAll('[placeholder]').forEach((el) => {
        if (!el.dataset.enP) el.dataset.enP = el.getAttribute('placeholder');
        const b = trBn(el.dataset.enP); el.setAttribute('placeholder', mode === 'en' || b === null ? el.dataset.enP : b);
      });
      const o = root.getElementById('langBtn'); if (o) o.dataset.mode = mode;
      const dtl = root.getElementById('dt'); if (dtl) dtl.dataset.lang = mode;
    } finally { langBusy = false; startLangObs(); }
  }
  function startLangObs() {
    if (!langObs) langObs = new MutationObserver(() => { clearTimeout(langT); langT = setTimeout(applyLang, 60); });
    langObs.observe(root, { childList: true, subtree: true, characterData: true });
  }
  const langMenuHtml = () => '<div class="langmenu" id="langMenu">' + LANGS.map((l) => '<button data-act="lang-set" data-v="' + l[0] + '" class="' + (langMode() === l[0] ? 'on' : '') + '"><span class="ck">' + (langMode() === l[0] ? '✓' : '') + '</span>' + l[1] + '</button>').join('') + '</div>';
  function langToggle(close) {
    const old = root.getElementById('langMenu'); if (old) old.remove();
    if (close || old) return;
    const b = root.getElementById('langBtn'); b.parentElement.insertAdjacentHTML('beforeend', langMenuHtml());
  }
  async function langSet(v) {
    if (!LANGS.some((l) => l[0] === v)) return;
    await patchSettings({ lang: v }); langToggle(true); render(true); applyLang();
  }
  function setMin(m) { $.win.classList.toggle('min', m); $.btnMin.title = m ? 'Restore' : 'Minimize'; patchSettings({ minimized: m }); }
  const toggle = () => setHidden(!$.win.classList.contains('hidden'));

  /* ---------- mount ---------- */
  const getText = (f) => fetch(chrome.runtime.getURL(f)).then((r) => r.text());
  /* ---- ALL PROFILE LOG-IN: a launcher-started Chrome carries #asp-launch=<id>; the profile bundle is imported and only that profile exists there ---- */
  async function launchImport() {
    let m = /asp-launch=([\w-]+)/.exec(location.hash || '');
    if (!m) { const pend = await S.get('asp_launch_pending', null); if (pend && Date.now() - pend.ts < 5 * 60000) m = [0, pend.id]; }
    await S.remove('asp_launch_pending');
    if (!m) return;
    try { if (location.hash) history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    const r = await new Promise((res) => { try { chrome.runtime.sendMessage({ type: 'ASP_LAUNCH', id: m[1] }, (x) => { void chrome.runtime.lastError; res(x); }); } catch (e) { res(null); } });
    if (!r || !r.ok || !r.bundle || !r.bundle.profile) { st.launchErr = 'ALL PROFILE LOG-IN: the profile data file was not found in the extension folder (launch folder). Run the launcher again.'; return; }
    const b = r.bundle, pid = b.profile.id;
    await S.set('asp_profiles', [b.profile]);
    await S.set('asp_docs_' + pid, b.docs || []);
    for (const k of Object.keys(b.blobs || {})) await S.set('asp_blob_' + k, b.blobs[k]);
    await S.set('asp_selected', pid);
    if (b.license) await S.set('asp_license', b.license);
    if (b.settings) await S.set('asp_settings', b.settings);
    await S.set('asp_child', true);
    await S.session.remove(FLOW_KEY); await S.session.remove('asp_flowlast'); await S.session.remove('asp_upl'); await S.session.remove('asp_upstate');
    st.autoStart = pid;
  }
  /* ---- master side: build the launcher (one file, all profiles) ---- */
  const b64 = (str) => { const u = new TextEncoder().encode(str); let s2 = ''; for (let i = 0; i < u.length; i += 0x8000) s2 += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s2); };
  const chunk = (t, n) => t.match(new RegExp('.{1,' + n + '}', 'g')) || [];
  // Even window layout: 1 = full, 2 = left/right, 3 = three columns, 4+ = grid (leaves the taskbar free)
  function tileRects(n) {
    const sc = window.screen || {}, X = sc.availLeft || 0, Y = sc.availTop || 0, W = sc.availWidth || 1366, H = sc.availHeight || 768;
    const cols = n <= 3 ? n : Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), out = [];
    for (let i = 0; i < n; i++) { const c = i % cols, r = Math.floor(i / cols); out.push({ x: Math.round(X + c * W / cols), y: Math.round(Y + r * H / rows), w: Math.round(W / cols), h: Math.round(H / rows) }); }
    return out;
  }
  async function buildLauncher() {
    const list = await P.list(), items = [];
    const license = await S.get('asp_license', null), settings = await S.get('asp_settings', null);
    for (const p of list) {
      const docs = await P.getDocs(p.id), blobs = {};
      for (const d of docs) blobs[d.id] = await S.get('asp_blob_' + d.id, null);
      items.push({ id: p.id, name: p.name, data: b64(JSON.stringify({ v: 1, profile: p, docs, blobs, license, settings })) });
    }
    const win = /win/i.test(navigator.platform || '') || /windows/i.test(navigator.userAgent || '');
    const url = 'https://appointment.ivacbd.com/#asp-launch=';
    const name = items.map((x) => x.name.replace(/[^\w ]/g, '')).join(', ');
    if (win) {
      const L = ['@echo off', 'setlocal', 'title Infinity Slot - ALL PROFILE LOG-IN', 'echo Infinity Slot - opening one Chrome per profile (' + items.length + ')',
        'set "EXT=%~dp0"', 'if not exist "%EXT%manifest.json" if exist "%~dp0Infinity_Slot\\manifest.json" set "EXT=%~dp0Infinity_Slot\\"',
        'if not exist "%EXT%manifest.json" for /f "usebackq delims=" %%E in (`powershell -NoProfile -Command "$r=\'\'; $d=$env:LocalAppData+\'\\Google\\Chrome\\User Data\'; foreach($f in Get-ChildItem $d -Directory){foreach($n in \'Preferences\',\'Secure Preferences\'){$p=Join-Path $f.FullName $n; if(Test-Path $p){try{$j=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($p)); foreach($e in $j.extensions.settings.PSObject.Properties){$q=$e.Value.path; if($q -and (Test-Path ($q+\'\\manifest.json\'))){ if(([IO.File]::ReadAllText($q+\'\\manifest.json\')).Contains(\'Infinity Slot\')){$r=$q} } } }catch{} } } }; $r"`) do set "EXT=%%E\\"',
        ':askext', 'if exist "%EXT%manifest.json" goto extok', 'set /p EXT=Paste the extension folder path, the one that contains manifest.json: ', 'set "EXT=%EXT:"=%"', 'if not "%EXT:~-1%"=="\\" set "EXT=%EXT%\\"', 'goto askext', ':extok',
        'set "CHROME="', 'for %%P in ("%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe") do if exist %%P set "CHROME=%%~P"',
        'if "%CHROME%"=="" (echo Google Chrome was not found. & pause & exit /b 1)',
        'set "BASE=%USERPROFILE%\\InfinitySlot_Browsers"',
        'powershell -NoProfile -ExecutionPolicy Bypass -Command "$o=$env:EXT+\'launch\'; New-Item -ItemType Directory -Force $o | Out-Null; $k=$null; $b=@{}; foreach($l in [IO.File]::ReadLines(\'%~f0\')){ if($l -match \'^::DATA (\\S+)$\'){$k=$matches[1];$b[$k]=New-Object Text.StringBuilder} elseif($k -and $l.StartsWith(\'::\')){[void]$b[$k].Append($l.Substring(2))} }; foreach($i in @($b.Keys)){[IO.File]::WriteAllBytes($o+\'\\\'+$i+\'.json\',[Convert]::FromBase64String($b[$i].ToString()))}"'];
      L.push('if not exist "%EXT%launch\\*.json" echo Could not prepare the profile data in %EXT%launch & pause & exit /b 1');
      const TL = tileRects(items.length);
      items.forEach((x, i) => {
        const n = i + 1, nm = x.name.replace(/[^\w ]/g, ''), flags = '--user-data-dir="%BASE%\\p' + n + '" --load-extension="%EXT%" --disable-features=DisableLoadExtensionCommandLineSwitch --no-first-run --no-default-browser-check --window-position=' + TL[i].x + ',' + TL[i].y + ' --window-size=' + TL[i].w + ',' + TL[i].h;
        L.push('if exist "%BASE%\\p' + n + '\\asp_ready.txt" goto ready' + n, 'echo.', 'echo ===== FIRST TIME for ' + nm + ' - a new Chrome window opens on the extensions page =====', 'echo In that window: 1. turn on Developer mode  2. click Load unpacked  3. choose this folder: %EXT%',
          'start "" "%CHROME%" ' + flags + ' chrome://extensions', 'pause', 'echo ok> "%BASE%\\p' + n + '\\asp_ready.txt"', ':ready' + n, 'echo Opening: ' + nm, 'start "" "%CHROME%" ' + flags + ' "' + url + x.id + '"', 'timeout /t 2 /nobreak >nul');
      });
      L.push('echo.', 'echo Done. Wait 40 seconds, then this window deletes the temporary profile data and itself.', 'timeout /t 40 /nobreak >nul', 'del /q "%EXT%launch\\*.json" 2>nul', 'rmdir "%EXT%launch" 2>nul', '(goto) 2>nul & del "%~f0"');
      items.forEach((x) => { L.push('::DATA ' + x.id); chunk(x.data, 4000).forEach((c) => L.push('::' + c)); });
      return { name: 'Infinity_Slot_ALL_PROFILE_LOGIN.bat', text: L.join('\r\n') + '\r\n', count: items.length, label: name };
    }
    const mac = /mac/i.test(navigator.platform || '');
    const L = ['#!/bin/bash', 'cd "$(dirname "$0")"', 'EXT="$PWD"', '[ -f "$EXT/manifest.json" ] || EXT="$PWD/Infinity_Slot"', '[ -f "$EXT/manifest.json" ] || EXT="$(python3 - 2>/dev/null <<\'ASPPY\'',
      'import glob, json, os, sys', 'for b in ("~/.config/google-chrome", "~/.config/chromium", "~/Library/Application Support/Google/Chrome"):', '    for f in glob.glob(os.path.expanduser(b) + "/*/*Preferences"):', '        try:', '            for v in json.load(open(f)).get("extensions", {}).get("settings", {}).values():', '                p = v.get("path")', '                if p and "Infinity Slot" in open(os.path.join(p, "manifest.json")).read():', '                    print(p); sys.exit()', '        except Exception:', '            pass', 'ASPPY', ')"', 'while [ ! -f "$EXT/manifest.json" ]; do read -r -p "Folder of the Infinity Slot extension (with manifest.json): " EXT; done',
      mac ? 'CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"' : 'CHROME="$(command -v google-chrome || command -v google-chrome-stable || command -v chromium)"', '[ -x "$CHROME" ] || { echo "Google Chrome not found"; exit 1; }',
      'BASE="$HOME/InfinitySlot_Browsers"', 'mkdir -p "$EXT/launch"'];
    items.forEach((x) => { L.push("base64 -d > \"$EXT/launch/" + x.id + ".json\" <<'ASPDATA_" + x.id.replace(/-/g, '') + "'"); chunk(x.data, 4000).forEach((c) => L.push(c)); L.push('ASPDATA_' + x.id.replace(/-/g, '')); });
    const TL = tileRects(items.length);
    items.forEach((x, i) => {
      const n = i + 1, nm = x.name.replace(/[^\w ]/g, ''), flags = '--user-data-dir="$BASE/p' + n + '" --load-extension="$EXT" --disable-features=DisableLoadExtensionCommandLineSwitch --no-first-run --no-default-browser-check --window-position=' + TL[i].x + ',' + TL[i].y + ' --window-size=' + TL[i].w + ',' + TL[i].h;
      L.push('if [ ! -f "$BASE/p' + n + '/asp_ready.txt" ]; then', '  echo "FIRST TIME for ' + nm + ': in the new Chrome window turn on Developer mode, click Load unpacked and choose: $EXT"', '  "$CHROME" ' + flags + ' chrome://extensions >/dev/null 2>&1 &', '  read -r -p "Press Enter when the extension is loaded in that window... "', '  echo ok > "$BASE/p' + n + '/asp_ready.txt"', 'fi', 'echo "Opening: ' + nm + '"', '"$CHROME" ' + flags + ' "' + url + x.id + '" >/dev/null 2>&1 &', 'sleep 2');
    });
    L.push('echo "Wait 40 seconds (temporary profile data is then deleted)..."', 'sleep 40', 'rm -f "$EXT"/launch/*.json; rmdir "$EXT/launch" 2>/dev/null', 'rm -- "$0"');
    return { name: 'Infinity_Slot_ALL_PROFILE_LOGIN.sh', text: L.join('\n') + '\n', count: items.length, label: name };
  }
  async function mount() {
    await launchImport();
    const old = document.getElementById('asp-host'); if (old) old.remove();
    host = document.createElement('div'); host.id = 'asp-host';
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;';
    root = host.attachShadow({ mode: 'open' });
    const [html, css] = await Promise.all([getText('panel.html'), getText('panel.css')]);
    root.innerHTML = '<style>' + css + '</style>' + html;
    ['vtimer', 'vtime', 'win', 'drag', 'strip', 'view', 'nav', 'toasts', 'sbar', 'modalRoot', 'licChip', 'profileQuick', 'fab', 'btnMin', 'btnClose'].forEach((id) => { $[id] = root.getElementById(id); });
    root.querySelectorAll('[data-icon]').forEach((n) => { n.innerHTML = icon(n.dataset.icon); });
    schInit();
    root.addEventListener('dragstart', (e) => { const c = e.target && e.target.closest && e.target.closest('[data-docid]'); if (!c || !e.dataTransfer) return; e.dataTransfer.setData(DRAG_T, c.dataset.docid); e.dataTransfer.effectAllowed = 'copy'; });
    root.addEventListener('click', (e) => { if (!e.target.closest || !e.target.closest('.langwrap')) langToggle(true); });
    root.addEventListener('click', onClick); root.addEventListener('change', onChange); root.addEventListener('input', onInput); root.addEventListener('keydown', onKey); root.addEventListener('paste', onPaste); root.addEventListener('keydown', onKeyDown); ['keyup', 'keypress', 'copy', 'cut', 'contextmenu', 'drop'].forEach((n) => root.addEventListener(n, (e) => e.stopPropagation()));
    try { const sb = root.getElementById('subtitle'); if (sb) { sb.textContent = 'v' + chrome.runtime.getManifest().version; sb.style.cursor = 'pointer'; sb.title = 'What’s new in this version'; sb.addEventListener('click', () => goSection('settings')); } } catch (e) {}
    S.get('asp_lastver', '').then((lv) => { const cv = CUR_VER(); if (cv && lv !== cv) { S.set('asp_lastver', cv); if (lv) setTimeout(() => toast('আপডেট হয়েছে: v' + cv + ' — কী বদলেছে দেখতে ভার্সন নম্বরে বা Settings → What’s new-এ যান।', 'ok'), 1500); } }).catch(() => {});
    S.session.get(NAV_KEY, null).then(async (n) => {
      if (!n || Date.now() - n.ts > 10 * 60000) { if (n) S.session.remove(NAV_KEY); return; }
      for (let i = 0; i < 40 && st.license.status !== 'active'; i++) await sleep(250);          // wait until the license state has loaded
      if (n.ifLeft && onOtpPage()) return;                                                  // still on the OTP page: nothing to leave yet
      if (st.license.status === 'active') { st.section = n.sec; render(true); }
      S.session.remove(NAV_KEY);
    });
    S.session.get('asp_lastsec', null).then(async (ls) => {      // a new page load keeps the tab you were on (never falls back to License)
      if (!ls || Date.now() - ls.ts > 30 * 60000 || ls.sec === 'license') return;
      for (let i = 0; i < 40 && st.license.status !== 'active'; i++) await sleep(250);
      await sleep(500);
      if (st.license.status === 'active' && st.section === 'license') { st.section = ls.sec; render(true); }
    });
    S.session.get(VT_KEY, null).then((v) => { if (v && v.start) { st.verStart = v.start; updVerTimer(); } }); setInterval(updVerTimer, 500); setInterval(licTick, 1000); setInterval(phRescue, 2000); setInterval(fastTick, 10000);
    S.session.get(OTP_LOCK, null).then((o) => { if (!o) { try { const m = +sessionStorage.getItem('asp_otplk'); if (m > Date.now()) o = { until: m }; } catch (e) { /* mirror only */ } } if (o && o.until > Date.now()) { st.otpLockUntil = o.until; st.section = 'login'; st.focusOtp = true; render(true); focusOtpSoon(); } });
    setInterval(() => {            // verify succeeded (here or typed on the website itself) → the SEND OTP timer stops by itself
      if (otpLeft() > 0 && /(^|\.)appointment\.ivacbd\.com$/i.test(location.hostname) && !/signin|sign-in|login|otp|verify/i.test(location.pathname)) { addLog('OTP verified – SEND OTP timer stopped.'); unlockOtp().catch(() => {}); }
    }, 1000);
    document.addEventListener('keydown', (e) => {   // numbers typed while the OTP is awaited go into the panel's OTP box – no click needed
      try {
        if (e.ctrlKey || e.metaKey || e.altKey || !/^\d$/.test(e.key) || st.section !== 'login' || otpLeft() <= 0 || $.win.classList.contains('hidden')) return;
        const a = document.activeElement; if (a && (/^(input|textarea|select)$/i.test(a.tagName) || a.isContentEditable)) return;
        if (root.activeElement && /^(input|textarea|select)$/i.test(root.activeElement.tagName)) return;
        const i = $.view && $.view.querySelector('#otpInput'); if (!i) return;
        e.preventDefault(); i.focus(); i.value = (i.value || '') + e.key; i.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (er) { /* ignore */ }
    }, true);
    setInterval(() => {
      const b = $.view && $.view.querySelector('#sendOtpBtn'), n = otpLeft(); if (!b) return;
      const ub = $.view.querySelector('#otpUnlockBtn'); if (ub) ub.style.display = n > 0 ? '' : 'none';
      if (n > 0) { b.disabled = true; b.textContent = 'SEND OTP · ' + fmtLeft(n); } else if (b.disabled && st.otpLockUntil) { b.disabled = false; b.textContent = 'SEND OTP'; st.otpLockUntil = 0; S.session.remove(OTP_LOCK).then(() => { try { sessionStorage.removeItem('asp_otplk'); } catch (e) { /* mirror only */ } }); }
    }, 1000);
    root.addEventListener('change', (e) => {
      const t = e.target; if (!t || !t.id) return;
      if (t.id === 'c_mission' || t.id === 'c_centre') {
        const p = st.sel; if (!p) return;
        const mission = $.view.querySelector('#c_mission').value, centre = t.id === 'c_mission' ? (MISSIONS[mission] || '') : $.view.querySelector('#c_centre').value;
        P.update(p.id, { mission, visaCentre: centre }).then(async (r) => { if (!r.ok) return toast(r.error || 'Could not save.', 'warn'); await refresh(); render(true); toast('Saved to the profile.', 'ok'); });
        return;
      }
      if (t.id === 's_size') { patchSettings({ size: t.value }).then(() => { applySize(); placeWin(st.settings.pos); toast(t.value === 'free' ? 'Free Size: drag any corner or edge of the panel to resize it.' : 'Panel size changed.', 'ok'); }); }
      if (t.id === 's_theme') { patchSettings({ theme: t.value }).then(() => { $.win.dataset.theme = t.value; toast('Theme changed.', 'ok'); }); }
      if (t.id === 's_sound') { patchSettings({ paySound: t.value }).then(() => { beep(); setTimeout(() => speakPay(1), 2100); }); }
    });
    const clk = root.getElementById('clk'), dtl = root.getElementById('dt');
    if (clk) {
      const tick = () => { const d = new Date(), p2 = (n) => String(n).padStart(2, '0'), h12 = d.getHours() % 12 || 12;
        clk.innerHTML = p2(h12) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + '<small>' + (d.getHours() < 12 ? 'AM' : 'PM') + '</small>';
        if (dtl) dtl.textContent = d.toLocaleDateString(langMode() === 'en' ? 'en-GB' : 'bn-BD', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }); };
      tick(); setInterval(tick, 1000);
      startLangObs(); applyLang();
    }
    root.querySelectorAll('img[data-logo]').forEach((i) => { try { i.src = chrome.runtime.getURL('icons/icon128.png'); } catch (e) {} });
    root.querySelectorAll('.hbox img[data-logo]').forEach((i) => { try { i.src = chrome.runtime.getURL('icons/logo_live.webp'); } catch (e) {} });   // live glowing infinity loop
    $.btnMin.addEventListener('click', () => setMin(!$.win.classList.contains('min')));
    $.btnClose.addEventListener('click', () => setHidden(true));
    $.fab.addEventListener('click', () => setHidden(false));
    setupDrag(); setupResize();
    document.documentElement.appendChild(host);
    await refresh();
    placeWin(st.settings.pos); $.win.classList.toggle('min', !!st.settings.minimized);
    if (await S.session.get('asp_hidden')) setHidden(true); else setHidden(false);
    st.page = ASP.pageType(); st.loginDet = ASP.Login.detectLogin(); st.loginScan = ASP.Login.scan();
    render(true);
    if (st.launchErr) toast(st.launchErr, 'warn');
    if (st.autoStart) { const apid = st.autoStart; st.autoStart = null; (async () => { for (let i = 0; i < 60 && st.license.status !== 'active'; i++) await sleep(250); if (st.license.status === 'active') { await flowStart(apid); } else { toast('Activate the license in this browser to start the login.', 'warn'); } })(); }
    checkHandoff().catch(() => {}); flowTick().catch(() => {}); setInterval(() => { flowTick().catch(() => {}); }, 300); setInterval(() => { signoutWatch().catch(() => {}); }, 1000); setInterval(() => { popTick().catch(() => {}); }, 150); setInterval(() => { confirmTick().catch(() => {}); }, 250); setInterval(() => { dateAutoTick().catch(() => {}); }, 700); setInterval(() => { payNotifyTick(); }, 400); setInterval(() => { payTimerTick().catch(() => {}); }, 1000); setInterval(() => { paySuccessTick().catch(() => {}); }, 2000); setInterval(() => { const f = st.flow; if (f && (f.step === 'appt' || f.step === 'nextstep' || f.step === 'upload')) flowTick().catch(() => {}); }, 150);
    S.onLocalChange((ch) => { if (Object.keys(ch).every((k) => k === 'asp_license')) return; softRefresh(); });
    setInterval(() => { phonePoll(false).catch(() => {}); }, 3000); setInterval(() => { phTick().catch(() => {}); }, 4000); setTimeout(() => { phTick().catch(() => {}); }, 1500); setTimeout(() => { fastTick(); }, 3500);
    setInterval(async () => { try { const prev = st.license.status; const l = await L.check(); if (l.status !== prev) { await refresh(); render(true); } } catch (e) { /* context invalidated */ } }, 30000);
  }

  ASP.Panel = { armPopups, show: () => { if ($.win) { setHidden(false); $.win.classList.remove('min'); } }, _flowSet: flowSet, mount, toggle, onPageChange, onNet, afterAutoFill, sendOtp: doSendOtp, pdfUpload: runPdfChain };
})(globalThis);
