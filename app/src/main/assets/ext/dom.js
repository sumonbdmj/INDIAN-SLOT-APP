/* dom.js – shared DOM helpers. Nothing here hard-codes IVAC selectors: elements are found by
 * type, accessible label, placeholder, name and visible text, then verified at runtime. */
(function (g) {
  'use strict';
  const ASP = (g.ASP = g.ASP || {});
  const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  }

  function labelOf(el) {
    const parts = [];
    try { if (el.labels) el.labels.forEach((l) => parts.push(l.textContent)); } catch (e) { /* ignore */ }
    ['aria-label', 'placeholder', 'name', 'id', 'title', 'autocomplete', 'data-label'].forEach((a) => parts.push(el.getAttribute(a)));
    const by = el.getAttribute('aria-labelledby');
    if (by) by.split(/\s+/).forEach((id) => { const n = document.getElementById(id); if (n) parts.push(n.textContent); });
    const lab = el.closest('label'); if (lab) parts.push(lab.textContent);
    let p = el.parentElement;
    for (let i = 0; i < 2 && p; i++, p = p.parentElement) {
      const t = norm(p.textContent);
      if (t && t.length < 90) { parts.push(t); break; }
    }
    const prev = el.previousElementSibling; if (prev) { const t = norm(prev.textContent); if (t.length < 60) parts.push(t); }
    return norm(parts.filter(Boolean).join(' '));
  }

  /* Set a value in a way React/Vue/Angular-controlled inputs notice. */
  function setValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /* Types the value key by key (keydown / input / keyup) and leaves the field – for sites whose form only reacts to real typing. */
  async function typeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set, sl = (ms) => new Promise((r) => setTimeout(r, ms));
    el.focus(); setter.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true }));
    let cur = '';
    for (const ch of String(value)) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keypress', { key: ch, bubbles: true }));
      cur += ch; setter.call(el, cur);
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
      await sl(12);
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur', { bubbles: true })); el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  }

  function setSelect(el, value) {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  let styleAdded = false;
  function highlight(el, ms) {
    if (!el) return;
    if (!styleAdded) {
      const st = document.createElement('style');
      st.textContent = '[data-asp-hl]{outline:3px solid #f59e0b!important;outline-offset:3px!important;box-shadow:0 0 0 6px rgba(245,158,11,.25)!important;transition:box-shadow .3s}';
      (document.head || document.documentElement).appendChild(st);
      styleAdded = true;
    }
    el.setAttribute('data-asp-hl', '1');
    try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* ignore */ }
    setTimeout(() => el.removeAttribute('data-asp-hl'), ms || 12000);
  }
  const clearHighlights = () => document.querySelectorAll('[data-asp-hl]').forEach((e) => e.removeAttribute('data-asp-hl'));

  const BTN_SEL = 'button,[role="button"],input[type="submit"],input[type="button"],a.btn,a[class*="btn" i],a';
  function findButtons(re, scope) {
    return Array.from((scope || document).querySelectorAll(BTN_SEL))
      .filter((el) => visible(el) && re.test(norm(el.innerText || el.value || el.getAttribute('aria-label') || el.title)));
  }
  const btnText = (el) => norm(el && (el.innerText || el.value || el.getAttribute('aria-label') || el.title)).slice(0, 60);

  /* Inventory of form controls on the current page (never reads password values). */
  function scanForm() {
    const fields = [], selects = [];
    document.querySelectorAll('input,textarea,select').forEach((el) => {
      const type = (el.type || el.tagName).toLowerCase();
      if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) return;
      if (type !== 'file' && !visible(el)) return;
      const label = labelOf(el).slice(0, 80);
      if (el.tagName === 'SELECT') {
        const options = Array.from(el.options).map((o, i) => ({ i, value: o.value, text: norm(o.text), disabled: o.disabled })).filter((o) => o.text);
        const kind = /mission|high\s*commission/i.test(label) ? 'mission' : /cent(er|re)|ivac/i.test(label) ? 'centre' : 'select';
        selects.push({ el, label, kind, options, current: el.selectedIndex });
      } else {
        fields.push({ el, label, type, required: el.required, filled: type === 'password' ? !!el.value : !!norm(el.value), disabled: el.disabled || el.readOnly });
      }
    });
    return { fields, selects };
  }

  ASP.DOM = { norm, visible, labelOf, setValue, typeValue, setSelect, highlight, clearHighlights, findButtons, btnText, scanForm };
})(globalThis);
