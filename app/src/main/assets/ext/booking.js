/* booking.js – detection of dates the website itself offers, plus a click on the official booking button
 * with duplicate-submission protection. The panel may drive it on a fixed >=20 s cycle that the user starts
 * and can stop; it never touches CAPTCHA / Turnstile and stops on HTTP 429, payment or any next page. */
(function (g) {
  'use strict';
  const ASP = (g.ASP = g.ASP || {});
  const D = ASP.DOM;

  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const mi = (s) => MONTHS[String(s).slice(0, 3).toLowerCase()];
  const mk = (y, m, d) => { const x = new Date(y, m, d); return x.getFullYear() === y && x.getMonth() === m && x.getDate() === d ? x : null; };

  function parseDate(s) {
    s = D.norm(s);
    let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (m) return mk(+m[1], +m[2] - 1, +m[3]);
    m = s.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\b/); if (m) return mk(+m[3], +m[2] - 1, +m[1]); // day-first
    m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/); if (m && mi(m[2]) !== undefined) return mk(+m[3], mi(m[2]), +m[1]);
    m = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/); if (m && mi(m[1]) !== undefined) return mk(+m[3], mi(m[1]), +m[2]);
    return null;
  }
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  const BAD = /(^|[\s_-])(disabled|unavailable|not-available|booked|full|closed|holiday|past|outside|inactive|blocked|prevmonthday|nextmonthday|other-month|out-of-range|off)($|[\s_-])/i;
  function availability(el) {
    if (el.disabled || el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return null;
    if (el.tagName === 'OPTION') return el.value ? 'enabled option' : null;
    const cls = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className) + ' ' + (el.parentElement ? String(el.parentElement.className) : '');
    if (BAD.test(cls)) return null;
    const cs = getComputedStyle(el);
    if (cs.pointerEvents === 'none' || parseFloat(cs.opacity) < 0.5) return null;
    return /(^|[\s_-])(available|open|enabled|active|selectable)($|[\s_-])/i.test(cls) ? 'marked available by site' : 'enabled in calendar';
  }

  const CAL = '.flatpickr-calendar,.react-datepicker,.rdp,.datepicker,.calendar,[class*="calendar" i],[role="grid"],table';
  function monthYearFor(el) {
    const c = el.closest(CAL); if (!c) return null;
    const hdr = c.querySelectorAll('.flatpickr-current-month,.react-datepicker__current-month,.rdp-caption,[class*="month" i],[class*="title" i],caption,th');
    for (const h of hdr) {
      const t = D.norm(h.textContent);
      const m = t.match(/([A-Za-z]{3,9})\.?,?\s+(\d{4})/); if (m && mi(m[1]) !== undefined) return { y: +m[2], m: mi(m[1]) };
      const n = t.match(/(\d{4})\s*[-\/]\s*(\d{1,2})/); if (n) return { y: +n[1], m: +n[2] - 1 };
    }
    return null;
  }

  const CELLS = '[data-date],[data-day],time[datetime],[role="gridcell"],td,.flatpickr-day,.react-datepicker__day,.rdp-day,.fc-daygrid-day,[class*="slot" i],[class*="date" i],[class*="day" i],button,li,label,option';
  function scanSlots() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    try { const g0 = scanGrid(); if (g0.length) return g0; } catch (e) { /* fall through to attribute scan */ }
    const found = new Map();
    document.querySelectorAll(CELLS).forEach((el) => {
      if (el.tagName !== 'OPTION' && !D.visible(el)) return;
      if (el.tagName === 'OPTION' && !D.visible(el.parentElement)) return;
      const text = D.norm(el.textContent);
      if (text.length > 60 && !el.hasAttribute('data-date')) return;
      let date = null, how = '';
      for (const a of ['data-date', 'datetime', 'aria-label', 'title', 'data-day', 'value']) {
        const v = el.getAttribute(a); if (v && (date = parseDate(v))) { how = a; break; }
      }
      if (!date && el.tagName === 'OPTION') date = parseDate(el.text);
      if (!date && text.length <= 40) date = parseDate(text);
      if (!date && /^\d{1,2}$/.test(text)) {
        const my = monthYearFor(el); if (my) date = mk(my.y, my.m, +text);
        if (date) how = 'calendar grid';
      }
      if (!date || date < today) return;
      const ev = availability(el);
      if (!ev) return;
      // keep the outermost clickable element for a date, not nested children
      const key = iso(date);
      const prev = found.get(key);
      if (prev && prev.el.contains(el)) return;
      found.set(key, { id: key, iso: key, date, label: date.toDateString(), el, evidence: ev, source: how || 'text' });
    });
    return Array.from(found.values()).sort((a, b) => a.date - b.date);
  }

  /* Fallback for custom calendars (no date attributes): numbered cells inside one grid, active ones told apart
   * by computed style – clickable cursor / dark text / coloured fill – versus the faded grey of unavailable days. */
  const lum = (c) => { const m = String(c).match(/[\d.]+/g); if (!m || m.length < 3) return 1; return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) / 255; };
  function monthYearNear(el) {
    for (let n = el, i = 0; n && i < 6; n = n.parentElement, i++) {
      const t = D.norm(n.textContent).slice(0, 600);
      const m = t.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})/i);
      if (m) return { y: +m[2], m: mi(m[1]) };
    }
    return null;
  }
  let lastView = null;
  function scanGrid() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const cells = Array.from(document.querySelectorAll('div,span,td,button,a,li,p')).filter((el) => /^\d{1,2}$/.test(D.norm(el.textContent)) && !el.children.length && D.visible(el));
    const groups = new Map();
    cells.forEach((el) => { const p = el.parentElement && el.parentElement.parentElement; if (p) { (groups.get(p) || groups.set(p, []).get(p)).push(el); } });
    let best = null; groups.forEach((a) => { if (a.length >= 25 && (!best || a.length > best.length)) best = a; });
    if (!best) return [];
    const my = monthYearNear(best[0]); if (!my) return [];
    lastView = my;
    const out = [], seen = new Set(), rings = [];
    const colCount = new Map(); best.forEach((l) => { const c = getComputedStyle(l).color; colCount.set(c, (colCount.get(c) || 0) + 1); });
    let majCol = ''; colCount.forEach((v, c) => { if (!majCol || v > colCount.get(majCol)) majCol = c; });   // the colour of the ordinary (unavailable) days
    best.forEach((leaf) => {
      const n = +D.norm(leaf.textContent);
      const clickable = (() => { for (let e = leaf, i = 0; e && i < 3; e = e.parentElement, i++) if (getComputedStyle(e).cursor === 'pointer') return e; return null; })();
      const cs = getComputedStyle(leaf), bg = cs.backgroundColor, pbg = getComputedStyle(leaf.parentElement).backgroundColor;
      const filled = (c) => c && !/rgba?\(\s*0,\s*0,\s*0,\s*0\s*\)|transparent/.test(c) && lum(c) < 0.97;
      const dark = lum(cs.color) < 0.45;
      const el = clickable || leaf;
      const ringed0 = (() => { for (let e = leaf, i = 0; e && i < 3; e = e.parentElement, i++) { const c = getComputedStyle(e); if (parseFloat(c.borderTopWidth) >= 1 && c.borderTopStyle !== 'none' && !/rgba?\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)/.test(c.borderTopColor) && (c.borderRadius !== '0px' || e === leaf)) return e;  const rad = c.borderRadius !== '0px' || e === leaf; if (rad && ((parseFloat(c.outlineWidth) >= 2 && c.outlineStyle !== 'none' && c.outlineStyle !== 'auto') || /\)\s+0px\s+0px\s+(0px\s+)?[2-9]\d*px(?!\s*inset)/.test(c.boxShadow || ''))) return e; } return null; })();
      const ringed = ringed0 && (dark || cs.color !== majCol) ? ringed0 : null;            // a circled day counts only with the dark text of bookable days – a faded grey number with a ring is just the page's own “selected date” marker (e.g. 30 in December), not an open date
      if (ringed) rings.push(ringed);
      if (!(clickable || dark || filled(bg) || filled(pbg) || ringed)) return;
      if (parseFloat(cs.opacity) < 0.5 || cs.pointerEvents === 'none') return;
      const date = mk(my.y, my.m, n); if (!date || date < today) return;
      const key = iso(date); if (seen.has(key)) return; seen.add(key);
      out.push({ id: key, iso: key, date, label: date.toDateString(), el: ringed || el, leaf, ringed: !!ringed, evidence: 'active in calendar (style)', source: 'calendar style' });
    });
    const circled = out.filter((x) => x.ringed); // the site circles the bookable days; the filled one is just the current pick
    return (circled.length ? circled : out).sort((a, b) => a.date - b.date);
  }


  /* ---- SCAN DATE LIST + two-month scan (current month and the next one, via the calendar's own arrows) ---- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function parseDateList(str) {
    const set = new Set(), bad = [];
    String(str || '').split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).forEach((t) => { const d = parseDate(t); if (d) set.add(iso(d)); else bad.push(t); });
    return { set, bad };
  }
  const monthLabel = (v) => v ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][v.m] + ' ' + v.y : '?';
  function findNav(dir) {
    const re = dir === 'next' ? /next|forward|right|chevron-?right|arrow-?right|›|»|>|→/i : /prev|back|left|chevron-?left|arrow-?left|‹|«|<|←/i;
    const all = Array.from(document.querySelectorAll('button,[role="button"],a,.next,.prev,[class*="next" i],[class*="prev" i],[class*="arrow" i],[class*="chevron" i],svg')).filter((e) => D.visible(e));
    const cand = all.filter((e) => {
      const t = D.norm(e.textContent);
      const meta = [e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('data-action'), String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className), t.length <= 3 ? t : ''].join(' ');
      if (dir === 'next' && /prev|back|left/i.test(meta) && !/next/i.test(meta)) return false;
      if (dir === 'prev' && /next|forward|right/i.test(meta) && !/prev/i.test(meta)) return false;
      return re.test(meta);
    }).map((e) => e.closest('button,[role="button"],a') || e).filter((e) => !(e.disabled || e.getAttribute('aria-disabled') === 'true' || /disabled/i.test(String(e.className))));
    const grid = lastView ? document.body : null;
    return cand.find((e) => !/continue|book|submit|verify|send/i.test(D.norm(e.textContent))) || (grid ? null : null);
  }
  function press(el) {
    const r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((n) => el.dispatchEvent(new (n.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent)(n, o)));
  }
  const ym = (v) => v ? v.y * 12 + v.m : 0;
  async function goMonth(target, tries) {              // target = {y,m}; clicks the calendar's own arrows
    for (let i = 0; i < (tries || 3); i++) {
      scanSlots(); const cur = lastView; if (!cur || ym(cur) === ym(target)) return true;
      const nav = findNav(ym(cur) < ym(target) ? 'next' : 'prev'); if (!nav) return false;
      press(nav); await sleep(700);
    }
    scanSlots(); return !!lastView && ym(lastView) === ym(target);
  }
  /* Current month first. Only when it has no usable active date is the next month looked at – and if that one has none either
   * it is remembered (opts.skipNext) so the next cycles scan the current month only. */
  async function scanTwoMonths(opts) {
    opts = opts || {};
    const keep = opts.filter || (() => true);
    const now = new Date(), sysM = { y: now.getFullYear(), m: now.getMonth() }; let m0 = sysM;   // always start from the CURRENT month (today's month) and its next one; only when the calendar cannot go back that far, the month on screen is used (see below)   // base = the month the calendar showed when Auto Date Select started; every cycle returns to it first
    let m1 = { y: m0.m === 11 ? m0.y + 1 : m0.y, m: (m0.m + 1) % 12 };
    const clean = (list) => { const l = list.slice(); if (l.length >= 8 && !l.some((s) => s.ringed) && l.every((s) => s.source === 'calendar style')) return []; return l; };   // a month with no circled day: not "everything is active"
    scanSlots(); if (lastView && ym(lastView) !== ym(m0)) await goMonth(m0);
    if (lastView && ym(lastView) !== ym(m0)) { m0 = { y: lastView.y, m: lastView.m }; m1 = { y: m0.m === 11 ? m0.y + 1 : m0.y, m: (m0.m + 1) % 12 }; }   // arrows cannot reach it: the month on screen is the base
    const a = clean(scanSlots()), months = [monthLabel(lastView || m0)];
    if (opts.both) {                                  // current month AND next month are both searched; every active date of the two is listed (earliest first)
      let b2 = [];
      if (await goMonth(m1)) { b2 = clean(scanSlots()); if (!(lastView && ym(lastView) === ym(m1))) b2 = []; months.push(monthLabel(m1)); }
      return { slots: a.concat(b2).sort((x, y) => x.date - y.date), months, nextScanned: true, nextHad: b2.some(keep) };
    }
    if (a.some(keep)) return { slots: a.sort((x, y) => x.date - y.date), months, nextScanned: false, nextHad: false };
    if (opts.skipNext) return { slots: [], months, nextScanned: false, nextHad: false };
    let b = [];
    if (await goMonth(m1)) { b = clean(scanSlots()); if (!(lastView && ym(lastView) === ym(m1))) b = []; months.push(monthLabel(m1)); }
    return { slots: b.sort((x, y) => x.date - y.date), months, nextScanned: true, nextHad: b.some(keep) };
  }
  async function showMonth(date) {                    // bring the month of `date` on screen and return its fresh element
    const want = { y: date.getFullYear(), m: date.getMonth() };
    scanSlots(); if (!lastView || ym(lastView) !== ym(want)) await goMonth(want);
    const fresh = scanSlots().find((s) => s.iso === iso(date));
    return { slot: fresh || null };
  }

  function selectSlot(slot) {
    const el = slot.el;
    if (!el || !el.isConnected) return { ok: false, error: 'That date is no longer on the page. Scan again.' };
    if (el.tagName === 'OPTION') { D.setSelect(el.parentElement, el.value); }
    else {
      const t = slot.leaf && slot.leaf.isConnected ? slot.leaf : el, r = t.getBoundingClientRect();
      const o = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
      ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((n) => t.dispatchEvent(new (n.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent)(n, o)));
    }
    D.highlight(el, 6000);
    const dd = String(slot.date.getDate()).padStart(2, '0') + '-' + String(slot.date.getMonth() + 1).padStart(2, '0') + '-' + slot.date.getFullYear();
    return { ok: true, shown: (document.body.innerText || '').indexOf(dd) >= 0, dd };
  }

  const BOOK_RE = /book\s*(now|appointment|slot)?|বুকিং|বুক\s*করু?ন|confirm\s*(booking|appointment|slot)?|schedule|submit|proceed|pay\s*now/i;
  const findBookBtn = () => D.findButtons(BOOK_RE).filter((b) => !/log\s*in|sign\s*in|upload|send\s*otp|verify/i.test(D.btnText(b)))[0] || null;

  function isPayment() {
    if (/(^|[\/-])(pay|payment|checkout|invoice)(\/|$|-)/i.test(location.pathname)) return 'URL looks like a payment page';   // also …/appointment/continue-payment
    const b = D.findButtons(/pay\s*now|proceed\s*to\s*pay|make\s*payment|continue\s*payment/i)[0];
    if (!b && /pay\s+with\s+dgepay/i.test(document.body ? document.body.innerText || '' : '')) return 'Payment page (“Pay With DGePay”) detected';
    return b ? 'Payment control "' + D.btnText(b) + '" detected' : null;
  }

  const bk = { busy: false, lastAt: 0, locked: null, result: null, net: null };

  function noteNet(ev) {
    if (/(book|appointment|slot|schedule|confirm|submit|payment|pay)/i.test(ev.url) && ev.method !== 'GET') bk.net = { ok: ev.ok, status: ev.status, message: ev.message, ts: ev.ts, url: ev.url };
  }
  function alertText() {
    const n = document.querySelector('[role="alert"],.toast,.Toastify__toast,.swal2-popup,.alert,.notification,.snackbar');
    return n ? D.norm(n.textContent).slice(0, 200) : '';
  }

  async function submit(cooldownSec, waitMs) {
    if (bk.locked) return { ok: false, error: 'Automation stopped: ' + bk.locked };
    if (bk.busy) return { ok: false, error: 'A submission is already in progress.' };
    const wait = Math.ceil((bk.lastAt + cooldownSec * 1000 - Date.now()) / 1000);
    if (bk.lastAt && wait > 0) return { ok: false, error: 'Duplicate-submission protection: wait ' + wait + 's before submitting again.' };
    const btn = findBookBtn();
    if (!btn) return { ok: false, error: 'No official booking button was found on this page.' };
    if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') return { ok: false, error: 'The website\'s "' + D.btnText(btn) + '" button is disabled. Complete the required fields / CAPTCHA first.' };
    bk.busy = true; bk.lastAt = Date.now(); bk.net = null;
    const label = D.btnText(btn);
    btn.click(); // exactly one click on the official button
    const t0 = Date.now();
    let result = { outcome: 'unknown', message: 'No definitive response detected within 20 seconds. Check the website itself.' };
    while (Date.now() - t0 < (waitMs || 20000)) {
      await new Promise((r) => setTimeout(r, 500));
      const pay = isPayment();
      if (pay) { bk.locked = 'payment required'; result = { outcome: 'payment', message: 'Payment page reached. Complete payment manually. (' + pay + ')' }; break; }
      if (bk.net && bk.net.status === 429) { bk.locked = 'website rate limit (HTTP 429)'; result = { outcome: 'ratelimit', message: 'Website answered HTTP 429 (too many requests). Automation stopped.' }; break; }
      if (bk.net) {
        const held = bk.net.ok && /temporarily\s+held|check\s+back|no\s+slots?\s+(is|are)?\s*available|fully\s+booked|not\s+available|slots?\s+(is|are)\s+full/i.test(bk.net.message || '');   // HTTP 200 but the website says the date is taken
        const slow = bk.net.ok && /wait\s+(a\s+)?(little|bit|few|some)?\s*(longer|more)|try\s+again\s+(later|shortly|in)|too\s+(fast|soon|quick|many)|please\s+wait/i.test(bk.net.message || '') && !held;   // HTTP 200 but the website only says "not so fast" – nothing was booked
        result = slow ? { outcome: 'wait', message: 'Website responded HTTP ' + bk.net.status + ': ' + bk.net.message } : held ? { outcome: 'failure', message: 'Website responded HTTP ' + bk.net.status + ': ' + bk.net.message } : bk.net.ok
          ? { outcome: 'success', message: 'Website responded HTTP ' + bk.net.status + (bk.net.message ? ': ' + bk.net.message : '.') }
          : { outcome: 'failure', message: 'Website responded HTTP ' + bk.net.status + (bk.net.message ? ': ' + bk.net.message : '.') };
        break;
      }
      const a = alertText();
      if (a && /too many|rate.?limit|slow down|blocked/i.test(a)) { bk.locked = 'website asked to slow down'; result = { outcome: 'ratelimit', message: 'Website says: ' + a + ' Automation stopped.' }; break; }
      if (a && /fail|error|not available|already|invalid|expired|try again|no slot/i.test(a)) { result = { outcome: 'failure', message: 'Website says: ' + a }; break; }
      if (a && /success|booked|confirmed/i.test(a)) { result = { outcome: 'success', message: 'Website says: ' + a }; break; }
    }
    bk.busy = false; bk.result = result; result.button = label;
    return { ok: true, result };
  }

  const status = () => ({ busy: bk.busy, locked: bk.locked, lastAt: bk.lastAt, result: bk.result, button: D.btnText(findBookBtn()) });
  ASP.Booking = { viewNow: () => { scanSlots(); return lastView ? { y: lastView.y, m: lastView.m } : null; }, parseDateList, scanTwoMonths, showMonth, scanSlots, selectSlot, submit, isPayment, noteNet, status, findBookBtn, lock: (r) => { bk.locked = r; } };
})(globalThis);
