/* content.js – bootstrap: mounts the dashboard, watches the DOM (MutationObserver, read-only),
 * receives website response events from netwatch.js and finishes any pending sign-in assist. */
(function (g) {
  'use strict';
  const ASP = g.ASP;
  if (!ASP || !ASP.Panel) return;

  function pageType() {
    if (ASP.Booking.isPayment()) return 'payment';
    if (ASP.Login.findPassword()) return 'login';
    if (/\/(signin|sign-in|login)/i.test(location.pathname)) return 'login';
    if (document.querySelector('input[type="file"]')) return 'upload';
    if (/appointment|slot|schedule|calendar|date/i.test(location.pathname) || document.querySelector('.flatpickr-calendar,.react-datepicker,.rdp,.datepicker,[class*="calendar" i],[role="grid"]')) return 'slots';
    if (/^(www\.)?ivacbd\.com$/i.test(location.hostname) && location.pathname === '/') return 'home';
    return 'other';
  }
  ASP.pageType = pageType;

  let timer = null, lastHref = location.href;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        const nav = lastHref !== location.href; lastHref = location.href;
        ASP.Panel.onPageChange(nav);
        runPending();
      } catch (e) { /* extension reloaded; ignore */ }
    }, 400);
  }

  async function runPending() {
    const S = ASP.Storage;
    const pend = await S.session.get('asp_pending');
    if (!pend) return;
    if (pend.action === 'pdfUpload') {
      if (Date.now() - pend.ts > 90000) { await S.session.remove('asp_pending'); return; }
      if (!/\/appointment\/file-upload/i.test(location.pathname)) return;
      const lic0 = await ASP.License.guard();
      await S.session.remove('asp_pending');
      if (!lic0.ok) return;
      const prof0 = await ASP.Profiles.get(pend.pid);
      if (prof0) ASP.Panel.pdfUpload(prof0);
      return;
    }
    if (pend.action === 'otpPage') { if (Date.now() - pend.ts > 30000) await S.session.remove('asp_pending'); return; }
    if (pend.action !== 'fillLogin') return;
    if (Date.now() - pend.ts > 90000) { await S.session.remove('asp_pending'); return; }
    if (!/\/(signin|sign-in|login)/i.test(location.pathname)) return;
    const lic = await ASP.License.guard();
    if (!lic.ok) { await S.session.remove('asp_pending'); return; }
    const prof = await ASP.Profiles.getSelected();
    if (!prof) { await S.session.remove('asp_pending'); return; }
    if (pend.click) { await S.session.remove('asp_pending'); ASP.Panel.sendOtp(prof); return; }
    const r = ASP.Login.fillCredentials(prof, false);
    if (r.mobile) pend.m = true;
    if (r.password) pend.p = true;
    if (r.mobile || r.password) ASP.Panel.afterAutoFill(r);
    if (pend.m && (pend.p || !prof.password)) await S.session.remove('asp_pending');
    else await S.session.set('asp_pending', pend);
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__asp !== 1 || e.data.type !== 'net') return;
    const ev = e.data;
    ASP.Login.noteNet(ev); ASP.Upload.noteNet(ev); ASP.Booking.noteNet(ev);
    try { ASP.Panel.onNet(ev); } catch (err) { /* ignore */ }
  });

  chrome.runtime.onMessage.addListener((msg, s, reply) => {
    if (msg && msg.type === 'ASP_TOGGLE') { ASP.Panel.toggle(); reply({ ok: true }); }
    else if (msg && msg.type === 'ASP_SHOW') { ASP.Panel.show(); reply({ ok: true }); }
  });
  window.addEventListener('popstate', schedule);
  window.addEventListener('hashchange', schedule);

  ASP.Panel.mount().then(() => {
    new MutationObserver((muts) => {
      if (muts.every((m) => m.target.getRootNode && m.target.getRootNode() !== document)) return; // ignore our own shadow DOM
      if (muts.every((m) => m.target.id === 'asp-host')) return;
      schedule();
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'disabled', 'aria-disabled'] });
    schedule();
  });
})(globalThis);
