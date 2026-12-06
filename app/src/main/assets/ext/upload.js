/* upload.js – attach the selected profile's PDFs to the website's own file inputs. The extension never
 * clicks the website's Upload button; it only highlights it. Success is reported only from the
 * website's actual HTTP response. */
(function (g) {
  'use strict';
  const ASP = (g.ASP = g.ASP || {});
  const D = ASP.DOM;
  const state = { last: null };

  function findInputs() {
    return Array.from(document.querySelectorAll('input[type="file"]')).map((el, i) => ({
      el, index: i, label: D.labelOf(el).slice(0, 80) || 'File field ' + (i + 1),
      accept: el.accept || '', multiple: el.multiple, disabled: el.disabled,
      current: Array.from(el.files || []).map((f) => f.name)
    }));
  }
  /* Only a plain "Upload" / "Save documents" submit button counts. A control like "Upload Primary Applicant's Webfile" is the
   * website's file chooser trigger – clicking it would open the operating-system file dialog, so it is never pressed. */
  const SUBMIT_RE = /^\s*(upload|upload\s+(all\s+)?(files?|documents?)|save\s*documents?|submit\s*documents?)\s*$/i;
  const findUploadBtn = () => D.findButtons(/upload|save\s*documents?|submit\s*documents?/i).find((b) => SUBMIT_RE.test(D.btnText(b)) && !b.querySelector('input[type="file"]') && !(b.closest('label') && b.closest('label').querySelector('input[type="file"]'))) || null;

  function attach(el, files) {
    if (!el || !el.isConnected) return { ok: false, error: 'The upload field is no longer on the page. Scan again.' };
    if (el.disabled) return { ok: false, error: 'The upload field is disabled by the website.' };
    if (!files.length) return { ok: false, error: 'No documents selected.' };
    if (!el.multiple && files.length > 1) return { ok: false, error: 'This field accepts one file only. Pick a single document.' };
    if (el.accept && !/pdf|\*/i.test(el.accept)) return { ok: false, error: 'The field does not accept PDF files (accepts: ' + el.accept + ').' };
    try {
      const dt = new DataTransfer();
      files.forEach((f) => dt.items.add(f));
      el.files = dt.files;
      el.dispatchEvent(new Event('change', { bubbles: true }));         // one event only – some sites upload on every event and would then report "File already exists"
    } catch (e) { return { ok: false, error: 'The browser refused to attach files to this field.' }; }
    /* some sites clear the field right after they start uploading – fine, the network response tells the result */
    const b = findUploadBtn(); if (b) D.highlight(b);
    return { ok: true, names: files.map((f) => f.name), button: D.btnText(b) };
  }

  function noteNet(ev) {
    if (/(upload|document|attach|file)/i.test(ev.url) && !/over_view/i.test(ev.url) && ev.method !== 'GET') state.last = { ok: ev.ok, status: ev.status, message: ev.message, ts: ev.ts };
  }

  /* One click on the website's own Upload button; the result comes from the site's HTTP response. */
  async function submit() {
    if (state.busy) return { ok: false, error: 'An upload is already in progress.' };
    const b = findUploadBtn();
    if (!b) return { ok: false, error: 'No Upload button was found on this page.' };
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') return { ok: false, error: 'The website\'s “' + D.btnText(b) + '” button is disabled. Attach the files / finish the required fields first.' };
    state.busy = true; state.last = null;
    const label = D.btnText(b), t0 = Date.now();
    b.click();
    while (Date.now() - t0 < 20000) {
      await new Promise((r) => setTimeout(r, 400));
      if (state.last) break;
    }
    state.busy = false;
    if (!state.last) return { ok: true, outcome: 'unknown', message: 'No upload response was detected within 20 seconds. Check the website.', button: label };
    return { ok: true, outcome: state.last.ok ? 'success' : 'failure', message: 'Website answered HTTP ' + state.last.status + (state.last.message ? ': ' + state.last.message : '.'), button: label };
  }
  ASP.Upload = { findInputs, findUploadBtn, attach, submit, noteNet, state };
})(globalThis);
