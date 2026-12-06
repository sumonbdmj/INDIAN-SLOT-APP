/* login.js – assist with the official sign-in form. Fields are located heuristically (type, label,
 * placeholder, name) and filled; clickSend()/clickVerify() press the website's OWN button exactly once
 * when the person presses the matching button in the panel. Never loops, never touches or solves CAPTCHA
 * (a visible unsolved CAPTCHA stops the click). Results come only from the website's real responses. */
(function (g) {
  'use strict';
  const ASP = (g.ASP = g.ASP || {});
  const D = ASP.DOM;
  const SKIP = ['password', 'hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'image', 'reset'];

  const textInputs = () => Array.from(document.querySelectorAll('input,textarea')).filter((i) => !SKIP.includes((i.type || '').toLowerCase()) && D.visible(i) && !i.disabled && !i.readOnly);

  function findMobile() {
    let best = null, bs = 1;
    textInputs().forEach((i) => {
      const t = D.labelOf(i).toLowerCase();
      let s = 0;
      if (/mobile|phone|cell|contact/.test(t)) s += 3;
      if (i.type === 'tel') s += 2;
      if (/otp|captcha|verification|code/.test(t)) s -= 6;
      if (s > bs) { bs = s; best = i; }
    });
    return best;
  }
  const findPassword = () => Array.from(document.querySelectorAll('input[type="password"]')).find((i) => D.visible(i) && !i.disabled) || null;

  function findOtp() {
    const boxes = textInputs().filter((i) => i.maxLength === 1 && /num|tel|text/.test(i.type || 'text'));
    if (boxes.length >= 4 && boxes.length <= 8) return { multi: boxes };
    let best = null, bs = 2;
    textInputs().forEach((i) => {
      const t = D.labelOf(i).toLowerCase();
      let s = 0;
      if (/otp|one.?time|verification|verify|\bcode\b|\bpin\b/.test(t)) s += 3;
      if (i.autocomplete === 'one-time-code') s += 3;
      if (i.maxLength >= 4 && i.maxLength <= 8) s += 1;
      if (/numeric|decimal/.test(i.inputMode || '')) s += 1;
      if (/captcha/.test(t)) s -= 10;
      if (s > bs) { bs = s; best = i; }
    });
    return best ? { el: best } : null;
  }

  function readOtp() {
    const f = findOtp(); if (!f) return '';
    return f.multi ? f.multi.map((b) => b.value || '').join('') : String(f.el.value || '').replace(/\s+/g, '');
  }
  const findSendBtn = () => D.findButtons(/send\s*(an\s*)?otp|get\s*otp|request\s*otp|resend\s*otp|send\s*code/i)[0] || null;
  const findVerifyBtn = () => D.findButtons(/verify|confirm\s*otp|submit\s*otp|log\s*in|sign\s*in|login|continue/i).filter((b) => !/send|resend/i.test(D.btnText(b)))[0] || null;
  const findLoginBtn = () => D.findButtons(/log\s*in|sign\s*in|login|continue|next|submit/i)[0] || null;

  /* The sign-in / OTP buttons must be the ones next to the form fields, never header/menu links. */
  const notNav = (el) => !el.closest('nav,header,footer,[role="navigation"],[class*="navbar" i],[class*="menu" i]');
  function scopeOf(field) {
    if (!field) return null;
    const f = field.closest('form'); if (f) return f;
    let n = field;
    for (let i = 0; i < 8 && n.parentElement && n.parentElement !== document.body; i++) { n = n.parentElement; if (n.querySelector('button,input[type="submit"],[role="button"]')) return n; }
    return null;
  }
  const HOOKS = { goto: (u) => { location.href = u; }, hostOk: () => /(^|\.)appointment\.ivacbd\.com$/i.test(location.hostname) };
  const OTP_PAGE = 'https://appointment.ivacbd.com/verify-login-phone-otp';
  function pickSend() {
    const scope = scopeOf(findPassword() || findMobile());
    if (scope) {
      const hit = D.findButtons(/send\s*(an\s*)?otp|get\s*otp|request\s*otp|send\s*code/i, scope).filter(notNav)[0]
        || D.findButtons(/log\s*in|sign\s*in|login|continue|next|submit|verify/i, scope).filter(notNav)[0]
        || Array.from(scope.querySelectorAll('button[type="submit"],input[type="submit"],button:not([type])')).find((b) => D.visible(b) && notNav(b));
      if (hit) return hit;
    }
    return D.findButtons(/send\s*(an\s*)?otp|get\s*otp|request\s*otp|send\s*code/i).filter(notNav)[0] || D.findButtons(/log\s*in|sign\s*in|login|continue|next|submit/i).filter(notNav)[0] || null;
  }
  function pickVerify() {
    const o = findOtp(), scope = scopeOf(o && (o.el || (o.multi && o.multi[0])));
    const re = /verify|confirm\s*otp|submit\s*otp|log\s*in|sign\s*in|login|continue|submit/i, no = (b) => !/send|resend/i.test(D.btnText(b));
    if (scope) { const hit = D.findButtons(re, scope).filter(notNav).filter(no)[0] || Array.from(scope.querySelectorAll('button[type="submit"],input[type="submit"]')).find((b) => D.visible(b) && notNav(b) && no(b)); if (hit) return hit; }
    return D.findButtons(re).filter(notNav).filter(no)[0] || null;
  }

  function scan() {
    const otp = findOtp();
    return {
      path: location.pathname,
      mobile: !!findMobile(), password: !!findPassword(), otp: !!otp,
      sendBtn: D.btnText(findSendBtn()), verifyBtn: D.btnText(findVerifyBtn())
    };
  }

  /* Fill only empty fields, one pass. Returns what was filled. */
  function fillCredentials(profile, overwrite) {
    const out = { mobile: false, password: false, found: scan() };
    const m = findMobile();
    if (m && profile.mobile && (overwrite ? D.norm(m.value) !== D.norm(profile.mobile) : !D.norm(m.value))) { D.setValue(m, profile.mobile); out.mobile = true; }       // a number already on the page that equals the profile's is left alone (no clearing / retyping)
    const p = findPassword();
    if (p && profile.password && (overwrite ? p.value !== profile.password : !p.value)) { D.setValue(p, profile.password); out.password = true; }
    const b = pickSend();
    if (b) { D.highlight(b); out.button = D.btnText(b); }
    return out;
  }

  function fillOtp(code) {
    const v = String(code || '').replace(/\s+/g, '');
    if (!/^[A-Za-z0-9]{4,8}$/.test(v)) return { ok: false, error: 'Enter the OTP exactly as received (4–8 characters).' };
    const f = findOtp();
    if (!f) return { ok: false, error: 'No OTP field is visible yet. Click the website\'s own Send OTP button first and wait for the OTP field to appear.' };
    if (f.multi) { if (f.multi.length !== v.length) return { ok: false, error: 'The OTP has ' + v.length + ' characters but the page has ' + f.multi.length + ' boxes.' }; f.multi.forEach((b, i) => D.setValue(b, v[i])); }
    else D.setValue(f.el, v);
    const b = pickVerify();
    if (b) D.highlight(b);
    return { ok: true, button: D.btnText(b) };
  }

  /* Honest login detection: only reports what the page / website responses show. */
  const state = { lastVerify: null };
  function detectLogin() {
    const onSignin = /\/(signin|sign-in|login)(\/|$)/i.test(location.pathname);
    const logout = D.findButtons(/log\s*-?out|sign\s*-?out/i)[0];
    if (logout) return { state: 'logged_in', evidence: 'A "' + D.btnText(logout) + '" control is present on the page.' };
    const onOtpPg = /verify-login-phone-otp/i.test(location.pathname);        // the OTP page is NOT “signed in”: the sign-in answer (HTTP 200) only means the OTP was sent
    if (!onSignin && !onOtpPg && !findPassword() && state.lastVerify && state.lastVerify.ok)
      return { state: 'logged_in', evidence: 'Website answered the sign-in/verify request with HTTP ' + state.lastVerify.status + ' and the sign-in form is gone.' };
    if (state.lastVerify && !state.lastVerify.ok) return { state: 'failed', evidence: 'Website answered HTTP ' + state.lastVerify.status + (state.lastVerify.message ? ': ' + state.lastVerify.message : '.') };
    if (onSignin) return { state: 'logged_out', evidence: 'The sign-in page is showing.' };
    return { state: 'unknown', evidence: 'Cannot tell from this page. No logout control or sign-in response was detected.' };
  }

  function noteNet(ev) {
    if (/(login|signin|sign-in|verify|otp|auth|token)/i.test(ev.url) && ev.method !== 'GET') {
      state.lastVerify = { ok: ev.ok, status: ev.status, message: ev.message, ts: ev.ts, url: ev.url };
    }
    // an accepted Send-OTP request (the sign-in POST on the sign-in page, or a send-otp endpoint) – counted per profile by the panel
    if (ev.method !== 'GET' && ev.ok && !/verify/i.test(ev.url) && (/send[-_]?otp/i.test(ev.url) || (/(login|sign[-_]?in)/i.test(ev.url) && /\/(signin|sign-in|login)/i.test(location.pathname))) && Date.now() - (state.sentTs || 0) > 4000) {
      state.sentTs = Date.now(); try { if (HOOKS.sent) HOOKS.sent(ev); } catch (e) { /* counter only */ }
    }
  }


  /* A visible, unsolved CAPTCHA widget (or empty CAPTCHA text box) means: do not click, the person must solve it. */
  let cfOkAt = 0;                                                           // set by the panel when the website's own Cloudflare widget reports “solved” (read-only) – used when the page's token field cannot be seen
  function setCfSolved(t) { cfOkAt = t || Date.now(); }
  function captchaBlocked() {
    const cfFresh = Date.now() - cfOkAt < 4000;
    const widgets = Array.from(document.querySelectorAll('iframe[src*="recaptcha/api2/anchor"],iframe[src*="hcaptcha.com"],iframe[src*="challenges.cloudflare.com"]')).filter((f) => D.visible(f) && f.getBoundingClientRect().width > 50);
    if (cfFresh) { /* the widget itself says “solved” */ }
    else if (widgets.length) {
      const tok = Array.from(document.querySelectorAll('textarea[name="g-recaptcha-response"],textarea[name="h-captcha-response"],input[name="cf-turnstile-response"],input[name="g-recaptcha-response"]'));
      if (!tok.length || !tok.some((t) => t.value)) return 'Solve the CAPTCHA on the page first, then press the button again.';
    }
    else {                                                                   // widget iframe not visible/readable (e.g. inside a closed shadow root) – judge by the response field alone
      const tk = Array.from(document.querySelectorAll('input[name="cf-turnstile-response"],textarea[name="g-recaptcha-response"],input[name="g-recaptcha-response"]'));
      if (tk.length && !tk.some((t) => t.value) && !!document.querySelector('.cf-turnstile,[class*="turnstile" i],[id*="turnstile" i],[data-sitekey]')) return 'The Cloudflare check is not finished yet – wait for “Success!”.';
    }
    const box = textInputs().find((i) => /captcha/.test(D.labelOf(i).toLowerCase()));
    if (box && !D.norm(box.value)) return 'Type the CAPTCHA text on the page first, then press the button again.';
    return '';
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms) { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(300); } }
  async function afterClick(t0) {
    while (Date.now() - t0 < 15000) { await sleep(400); if (state.lastVerify && state.lastVerify.ts >= t0) break; }
    const v = state.lastVerify && state.lastVerify.ts >= t0 ? state.lastVerify : null;
    return v;
  }
  /* Only puts the profile's number + password on the sign-in page (never presses anything) – used while the Cloudflare box is still empty, so the page is ready the moment the box turns green. */
  function prefill(profile) {
    try { const out = fillCredentials(profile, true); return { mobile: out.mobile, password: out.password }; } catch (e) { return { mobile: false, password: false }; }
  }
  const busy = { on: false };
  /* true when the sign-in button can be pressed right now: fields present, button not disabled, no unfinished CAPTCHA, no request of ours still running (read only – presses nothing) */
  function sendReady() {
    try {
      if (busy.on) return false;
      const b = pickSend(); if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
      try { const cs = getComputedStyle(b); if (+cs.opacity < 0.9 || cs.pointerEvents === 'none' || /(^|\s)(off|disabled|loading|is-loading)(\s|$)/i.test(b.className || '')) return false; } catch (e) { /* style unreadable – the other checks decide */ }   // a faded / “off” button is not active yet
      return !captchaBlocked();
    } catch (e) { return false; }
  }

  /* SEND OTP: fill mobile (+ password), press the website's Send OTP / Login button once. */
  async function clickSend(profile) {
    if (busy.on) return { ok: false, text: 'Already working on a request. Wait a moment.' };
    busy.on = true;
    try {
      const found = await waitFor(() => findMobile() || findPassword(), 8000);
      if (!found) return { ok: false, text: 'The sign-in fields are not on this page yet. Open the website\'s sign-in page and try again.' };
      const f = fillCredentials(profile, true);
      let b = pickSend();
      if (!b) return { ok: false, text: 'Fields filled, but no Send OTP / Login button was found. Press the website\'s button yourself.' };
      const hard = (x) => !x || x.disabled || x.getAttribute('aria-disabled') === 'true';
      await sleep(500);
      if (hard(pickSend())) {                                   // the site's form did not notice the values: type them key by key, then wait for the button
        const m = findMobile(), pw = findPassword();
        if (m && profile.mobile) await D.typeValue(m, profile.mobile);
        if (pw && profile.password) await D.typeValue(pw, profile.password);
        await waitFor(() => !hard(pickSend()), 20000);
      }
      b = pickSend() || b;
      const blk = captchaBlocked(); if (blk) { D.highlight(b); return { ok: false, text: 'Fields filled. ' + blk }; }
      if (hard(b)) return { ok: false, text: 'The website\'s “' + D.btnText(b) + '” button is still disabled after typing the number and password. Check them in the profile.' };
      const label = D.btnText(b), t0 = Date.now();
      try { const r = b.getBoundingClientRect(), o = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
        ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => b.dispatchEvent(new (t.startsWith('pointer') ? PointerEvent : MouseEvent)(t, o))); } catch (e) { /* plain click below */ }
      b.click();
      const v = await afterClick(t0);
      if (!v) return { ok: true, noResponse: true, text: 'Pressed the website\'s “' + label + '”. No response was detected within 15 seconds – check the page; the OTP may still arrive.' };
      if (v.ok) {
        const arrived = await waitFor(() => /verify-login-phone-otp/i.test(location.pathname), 6000);
        const base = 'Pressed “' + label + '” – website answered HTTP ' + v.status + (v.message ? ': ' + v.message : '');
        if (arrived) return { ok: true, text: base + '. The OTP page is open – wait for the SMS.' };
        if (HOOKS.hostOk()) return { ok: true, goto: OTP_PAGE, text: base + '. Opening the OTP page (' + OTP_PAGE.replace('https://', '') + ')…' };
        return { ok: true, text: base + '. Wait for the OTP SMS.' };
      }
      return { ok: false, status: v.status, message: v.message || '', text: 'Pressed “' + label + '” but the website refused: HTTP ' + v.status + (v.message ? ': ' + v.message : '') + (v.status === 401 || /invalid cred/i.test(v.message || '') ? ' — check this profile’s password (Profiles ▸ Edit ▸ Show) and the mobile number; if both are right, wait until the Cloudflare box shows “Success!” before Sign In.' : '') };
    } finally { busy.on = false; }
  }

  /* VERIFY OTP: type the OTP, press the website's Verify / Login button once. */
  async function clickVerify(code) {
    if (busy.on) return { ok: false, text: 'Already working on a request. Wait a moment.' };
    busy.on = true;
    try {
      const r = fillOtp(code); if (!r.ok) return { ok: false, text: r.error };
      const b = pickVerify();
      if (!b) return { ok: true, text: 'OTP entered, but no Verify / Login button was found. Press the website\'s button yourself.' };
      const blk = captchaBlocked(); if (blk) return { ok: false, text: 'OTP entered. ' + blk };
      if (b.disabled || b.getAttribute('aria-disabled') === 'true') return { ok: false, text: 'OTP entered, but the website\'s “' + D.btnText(b) + '” button is disabled.' };
      const label = D.btnText(b), t0 = Date.now();
      await sleep(250);
      b.click();
      const v = await afterClick(t0);
      if (!v) return { ok: true, text: 'Pressed the website\'s “' + label + '”. No response was detected within 15 seconds – check the page.' };
      return v.ok ? { ok: true, text: 'Pressed “' + label + '” – website answered HTTP ' + v.status + (v.message ? ': ' + v.message : '') + '.' }
        : { ok: false, text: 'Pressed “' + label + '” but the website refused: HTTP ' + v.status + (v.message ? ': ' + v.message : '') + '. Check the OTP and try again.' };
    } finally { busy.on = false; }
  }

    const otpLen = () => { try { const f = findOtp(); return f && f.multi ? f.multi.length : 0; } catch (e) { return 0; } };   // number of OTP boxes on the page (0 = a single field)
  ASP.Login = { otpLen, readOtp, HOOKS, OTP_PAGE, scan, fillCredentials, prefill, fillOtp, detectLogin, noteNet, findPassword, clickSend, clickVerify, captchaBlocked, setCfSolved, sendReady, state };
})(globalThis);
