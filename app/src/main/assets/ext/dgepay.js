/* dgepay.js – read-only status badge for the DGePay gateway pages (checkout.dgepay.net).
   Shows the Infinity Slot badge, and on the final payment-status page records ONLY the verdict
   (successful / failed) so the IVAC tab can show it. It never reads or fills any input
   (card, PIN, OTP), never clicks anything and never stores page text. */
(function () {
  'use strict';
  if (window.__aspDgepay) return; window.__aspDgepay = 1;
  const S = (window.ASP && ASP.Storage && ASP.Storage.session) || null;
  const OK = /payment\s+(is\s+)?successful|payment\s+(has\s+been\s+)?(completed|received)\s+successfully/i;
  const BAD = /payment\s+(has\s+)?failed|payment\s+(was\s+|is\s+)?unsuccessful|payment\s+(was\s+|is\s+|has\s+been\s+)?cancell?ed/i;
  const isStatusPage = () => /\/payment\/payment-methods\/payment-status/i.test(location.pathname);
  const isMethods = () => /\/payment\/payment-methods\/?$/i.test(location.pathname);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = '<style>.b{font:600 13px/1.3 system-ui,Segoe UI,sans-serif;padding:9px 13px;border-radius:12px;color:#fff;background:#1e3a5f;box-shadow:0 4px 16px rgba(0,0,0,.35)}.b small{display:block;font-weight:600;opacity:.85;font-size:10.5px;letter-spacing:.6px}.ok{background:#157f3b}.bad{background:#b3261e}'
    + '.big{min-width:230px;padding:14px 18px;border-radius:16px;text-align:center;border:2px solid rgba(255,255,255,.35)}.big .ic{font-size:34px;line-height:1.1;margin:6px 0 2px}.big .tt{font-size:17px;font-weight:800}.big .sub{font-weight:500;font-size:11.5px;opacity:.9;margin-top:6px}</style><div class="b" id="b"></div>';
  const b = root.getElementById('b');
  const show = (cls, txt, ic, sub, big) => {
    big = big || isStatusPage();
    b.className = 'b ' + cls + (big ? ' big' : '');
    b.innerHTML = '<small>INFINITY SLOT · PAYMENT</small>' + (big && ic ? '<div class="ic">' + ic + '</div><div class="tt">' + txt + '</div>' + (sub ? '<div class="sub">' + sub + '</div>' : '') : txt);
  };
  let last = '';
  async function tick() {
    let v = 'wait';
    try {
      const t = document.body ? document.body.innerText || '' : '';       // the final page may sit on any path (e.g. “Payment Successful! Redirecting to the merchant site…”), so every gateway page except the method list is read
      if (!isMethods()) {
        const fin = isStatusPage() || /redirecting\s+to\s+the\s+merchant|don.?t\s+close\s+or\s+go\s+back/i.test(t);
        if (OK.test(t)) v = 'ok'; else if (fin && BAD.test(t)) v = 'bad';
      }
    } catch (e) {}
    if (v === 'ok') show('ok', 'Payment Successful', '✓', 'Saved – your IVAC tab shows PAID. Do not close this page until it returns to the website.', true);
    else if (v === 'bad') show('bad', 'Payment Failed', '✕', 'Saved – your IVAC tab shows FAILED. After returning, check the Payment tab.', true);
    else show('', isStatusPage() ? 'Checking status…' : 'Payment in progress – pay manually', isStatusPage() ? '…' : '', 'Waiting for the result text on this page.');
    if (v === last || !S) { last = v; return; }
    last = v;
    try {
      if (v === 'ok') { await S.set('asp_paydone', Date.now()); await S.remove('asp_payfail'); }
      else if (v === 'bad') { await S.set('asp_payfail', Date.now()); await S.remove('asp_paydone'); }
    } catch (e) {}
  }
  (async () => {
    try { if (S && isMethods()) { await S.remove('asp_paydone'); await S.remove('asp_payfail'); } } catch (e) {}
    (document.body || document.documentElement).appendChild(host);
    tick(); setInterval(tick, 400);
    try { let mt = 0; new MutationObserver(() => { if (mt) return; mt = setTimeout(() => { mt = 0; tick(); }, 120); }).observe(document.documentElement, { childList: true, subtree: true, characterData: true }); } catch (e) { /* the timer is enough */ }
  })();
})();
