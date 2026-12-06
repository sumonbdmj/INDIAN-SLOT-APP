/* profiles.js – unlimited, independent profiles. Passwords persist in chrome.storage.local until
 * the user deletes the profile or clears the password. OTP is session-only (never written to disk). */
(function (g) {
  'use strict';
  const ASP = (g.ASP = g.ASP || {});
  const S = ASP.Storage;
  const PK = 'asp_profiles', SEL = 'asp_selected';
  const docsKey = (id) => 'asp_docs_' + id;
  const blobKey = (id) => 'asp_blob_' + id;

  const STATUSES = {
    new: 'New', ready: 'Ready', login_filled: 'Login filled', otp_filled: 'OTP filled', logged_in: 'Logged in',
    docs_attached: 'Documents attached', booked: 'Booked', paused: 'Paused', error: 'Needs attention'
  };

  let chain = Promise.resolve();
  const exclusive = (fn) => { const run = chain.catch(() => {}).then(fn); chain = run; return run; };

  const SLOTS = ['primary', '1', '2', '3'];
  const SLOT_LABELS = { primary: 'Primary file', 1: 'File 1', 2: 'File 2', 3: 'File 3' };

  const normMobile = (m) => String(m || '').replace(/[\s\-()]/g, '');
  function validate(d) {
    const name = String(d.name || '').trim();
    if (!name) return 'Profile name is required.';
    if (name.length > 60) return 'Profile name is too long (60 characters max).';
    if (!/^\+?\d{8,15}$/.test(normMobile(d.mobile))) return 'Enter a valid mobile number (8–15 digits, optional leading +).';
    return null;
  }

  async function list() { return S.get(PK, []); }
  async function get(id) { return (await list()).find((p) => p.id === id) || null; }
  async function getSelected() {
    const id = await S.get(SEL, null);
    const all = await list();
    return all.find((p) => p.id === id) || null;
  }
  async function select(id) { await S.set(SEL, id); }

  function create(d) {
    return exclusive(async () => {
      const err = validate(d); if (err) return { ok: false, error: err };
      const all = await list();
      const now = Date.now();
      const p = {
        id: S.uid(), name: d.name.trim(), mobile: normMobile(d.mobile), password: String(d.password || ''),
        mission: String(d.mission || '').trim(), visaCentre: String(d.visaCentre || '').trim(),
        scanDates: String(d.scanDates || '').trim().slice(0, 400), rotation: d.rotation === 'backward' ? 'backward' : 'forward',
        status: d.status && STATUSES[d.status] ? d.status : 'new', createdAt: now, updatedAt: now
      };
      all.push(p);
      await S.set(PK, all);
      const cur = await S.get(SEL, null);
      if (!cur || !all.some((x) => x.id === cur)) await select(p.id);
      return { ok: true, profile: p };
    });
  }

  /* patch.password === undefined → keep the existing password. */
  function update(id, patch) {
    return exclusive(async () => {
      const all = await list();
      const i = all.findIndex((p) => p.id === id);
      if (i < 0) return { ok: false, error: 'Profile not found.' };
      const merged = Object.assign({}, all[i], patch);
      const err = validate(merged); if (err) return { ok: false, error: err };
      merged.name = merged.name.trim();
      merged.mobile = normMobile(merged.mobile);
      merged.rotation = merged.rotation === 'backward' ? 'backward' : 'forward';
      merged.scanDates = String(merged.scanDates || '').trim().slice(0, 400);
      if (patch.password === undefined) merged.password = all[i].password;
      merged.updatedAt = Date.now();
      all[i] = merged;
      await S.set(PK, all);
      return { ok: true, profile: merged };
    });
  }

  function setStatus(id, status) {
    return exclusive(async () => {
      if (!STATUSES[status]) return { ok: false };
      const all = await list();
      const p = all.find((x) => x.id === id);
      if (!p) return { ok: false };
      p.status = status; p.updatedAt = Date.now();
      await S.set(PK, all);
      return { ok: true };
    });
  }

  function clearPassword(id) { return update(id, { password: '' }); }

  function remove(id) {
    return exclusive(async () => {
      let all = await list();
      if (!all.some((p) => p.id === id)) return { ok: false, error: 'Profile not found.' };
      const docs = await S.get(docsKey(id), []);
      await S.remove([docsKey(id)].concat(docs.map((d) => blobKey(d.id))));
      all = all.filter((p) => p.id !== id);
      await S.set(PK, all);
      if ((await S.get(SEL, null)) === id) await S.set(SEL, all.length ? all[0].id : null);
      await S.session.remove('otp:' + id);
      return { ok: true };
    });
  }

  async function duplicate(id) {
    const src = await get(id);
    if (!src) return { ok: false, error: 'Profile not found.' };
    const r = await create({ name: src.name + ' (copy)', mobile: src.mobile, password: src.password, mission: src.mission, visaCentre: src.visaCentre, status: 'new' });
    if (!r.ok) return r;
    for (const d of await getDocs(id)) {
      const blob = await S.get(blobKey(d.id), null);
      if (blob) await storeDoc(r.profile.id, { slot: d.slot, name: d.name, size: d.size, type: d.type, data: blob, given: d.given, thumb: d.thumb, origSize: d.origSize, note: d.note });
    }
    return r;
  }

  /* ---------- PDF documents (per profile) ---------- */
  async function getDocs(id) { return S.get(docsKey(id), []); }
  async function getDocFile(docId, meta) {
    const data = await S.get(blobKey(docId), null);
    if (!data) return null;
    const bin = atob(data.split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], meta.name, { type: 'application/pdf' });
  }
  function storeDoc(pid, d) {
    return exclusive(async () => {
      const docs = await getDocs(pid);
      const id = S.uid();
      await S.set(blobKey(id), d.data);
      docs.push({ id, slot: d.slot, name: d.name, size: d.size, type: d.type, addedAt: Date.now(), given: d.given || '', thumb: d.thumb || '', origSize: d.origSize || d.size, note: d.note || '' });
      await S.set(docsKey(pid), docs);
      return id;
    });
  }
  const toDataUrl = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });

  async function validatePdf(file, maxMB) {
    if (file.type !== 'application/pdf' || !/\.pdf$/i.test(file.name)) return file.name + ': only PDF files are allowed.';
    if (file.size === 0) return file.name + ': file is empty.';
    if (file.size > maxMB * 1048576) return file.name + ': larger than the ' + maxMB + ' MB limit.';
    const head = await file.slice(0, 5).text();
    if (head !== '%PDF-') return file.name + ': not a valid PDF (bad file header).';
    return null;
  }


  /* ---------- read "Given Name (As in Passport)" from inside a PDF (text PDFs only; scanned images have no text) ---------- */
  async function inflate(bytes) {
    try {
      const ds = new DecompressionStream('deflate');
      const w = ds.writable.getWriter(); w.write(bytes).catch(() => {}); w.close().catch(() => {});
      return new Uint8Array(await new Response(ds.readable).arrayBuffer());
    } catch (e) { return null; }
  }
  const latin = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
  function parseCMap(t, map) {
    t.replace(/beginbfchar([\s\S]*?)endbfchar/g, (m, b) => { b.replace(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g, (x, a, c) => { map[a.toUpperCase()] = uni(c); }); return ''; });
    t.replace(/beginbfrange([\s\S]*?)endbfrange/g, (m, b) => {
      b.replace(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g, (x, a, z, c) => {
        const n = a.length, lo = parseInt(a, 16), hi = Math.min(parseInt(z, 16), lo + 512), base = parseInt(c, 16);
        for (let i = lo; i <= hi; i++) map[i.toString(16).toUpperCase().padStart(n, '0')] = String.fromCharCode(base + i - lo);
      }); return '';
    });
  }
  const uni = (h) => { let o = ''; for (let i = 0; i + 3 < h.length + 1 && i < h.length; i += 4) o += String.fromCharCode(parseInt(h.substr(i, 4), 16)); return o; };
  function textItems(c, map) {
    const items = [];
    const dec = (hex) => { hex = hex.replace(/\s+/g, ''); if (hex.length % 2) hex += '0'; let o = '';
      if (Object.keys(map).length) { const w = Object.keys(map)[0].length; for (let i = 0; i < hex.length; i += w) { const k = hex.substr(i, w).toUpperCase(); o += map[k] !== undefined ? map[k] : ''; } return o; }
      for (let i = 0; i < hex.length; i += 2) o += String.fromCharCode(parseInt(hex.substr(i, 2), 16)); return o; };
    const lit = (b) => b.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (m, e) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }[e] !== undefined ? ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' })[e] : /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8)) : ''));
    const strRe = /\(((?:\\.|[^\\()]|\((?:\\.|[^\\()])*\))*)\)|<([0-9a-fA-F\s]+)>/g;
    c.replace(/\[((?:\\.|[^\]\\])*)\]\s*TJ|(\((?:\\.|[^\\()]|\((?:\\.|[^\\()])*\))*\)|<[0-9a-fA-F\s]+>)\s*(?:Tj|'|")/g, (m, arr, one) => {
      let t = ''; const src = arr !== undefined ? arr : one;
      src.replace(strRe, (x, l, h) => { t += l !== undefined ? lit(l) : dec(h); return ''; });
      t = t.replace(/\s+/g, ' ').trim(); if (t) items.push(t); return '';
    });
    return items;
  }
  async function extractGivenName(file) {
    try {
      const u8 = new Uint8Array(await file.arrayBuffer()), raw = latin(u8);
      const map = {}, contents = [];
      const re = /<<((?:(?!stream)[\s\S])*?)>>\s*stream\r?\n/g; let m;
      while ((m = re.exec(raw))) {
        const start = re.lastIndex, end = raw.indexOf('endstream', start); if (end < 0) break;
        let data = u8.subarray(start, end);
        if (/FlateDecode/.test(m[1])) {
          let out = null;
          for (const cut of [0, 1, 2]) { if (out) break; if (cut && data[data.length - cut] !== 10 && data[data.length - cut] !== 13) continue; out = await inflate(data.subarray(0, data.length - cut)); }
          if (!out) continue; data = out;
        }
        const t = latin(data);
        if (/beginbfchar|beginbfrange/.test(t)) parseCMap(t, map);
        else if (/\bBT\b/.test(t)) contents.push(t);
        re.lastIndex = end;
      }
      let items = []; contents.forEach((c) => { items = items.concat(textItems(c, map)); });
      return findGiven(items);
    } catch (e) { return ''; }
  }
  const LABELS = /^(surname|sur name|nationality|sex|gender|date of|place of|passport|issue|expir|type|country|code|personal|authority|holder|given name|name of|father|mother|spouse|profession)/i;
  function findGiven(items) {
    const clean = (v) => v.replace(/^[\s:;\-–]+/, '').replace(/\s+/g, ' ').trim();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!/given\s*names?/i.test(it)) continue;
      let same = clean(it.replace(/^.*?given\s*names?\s*(\(\s*as\s+in\s+passport\s*\))?/i, ''));
      if (same && !/^\(?as in passport\)?$/i.test(same) && /^[A-Za-z][A-Za-z .'\-]{1,59}$/.test(same)) return same.toUpperCase();
      for (let j = i + 1; j < items.length && j <= i + 4; j++) {
        const v = clean(items[j]);
        if (!v || /^\(?\s*as in passport\s*\)?$/i.test(v) || /^[:()]+$/.test(v)) continue;
        if (LABELS.test(v)) break;
        if (/^[A-Za-z][A-Za-z .'\-]{1,59}$/.test(v)) return v.toUpperCase();
        break;
      }
    }
    return '';
  }

  /* Legacy docs without a slot are given the first free slots, in order. */
  async function getSlotDocs(pid) {
    const docs = await getDocs(pid);
    const out = {}; let changed = false;
    docs.forEach((d) => { if (d.slot && SLOTS.includes(d.slot) && !out[d.slot]) out[d.slot] = d; });
    docs.forEach((d) => { if (!d.slot || !SLOTS.includes(d.slot) || out[d.slot] !== d) { const free = SLOTS.find((s) => !out[s]); if (free) { d.slot = free; out[free] = d; changed = true; } } });
    if (changed) await S.set(docsKey(pid), docs);
    return out;
  }

  /* Read the given name and make a photo thumbnail; the PDF is stored exactly as uploaded. */
  async function ingest(file) {
    const given = await extractGivenName(file);
    let thumb = '';
    if (ASP.PdfTools) { try { thumb = await ASP.PdfTools.thumbnail(file); } catch (e) { /* no preview */ } }
    return { given, thumb, origSize: file.size, note: '', size: file.size, data: await toDataUrl(file) };
  }

  /* Put one PDF into a specific slot (Primary / 1 / 2 / 3), replacing what was there. */
  async function setSlotDoc(pid, slot, file, maxMB) {
    if (!SLOTS.includes(slot)) return { ok: false, error: 'Unknown document slot.' };
    const e = await validatePdf(file, maxMB);
    if (e) return { ok: false, error: e };
    let ing;
    try { ing = await ingest(file); } catch (err) { return { ok: false, error: file.name + ': could not be read.' }; }
    const data = ing.data, given = ing.given;
    const existing = (await getSlotDocs(pid))[slot];
    if (existing) {
      return exclusive(async () => {
        const docs = await getDocs(pid);
        const d = docs.find((x) => x.id === existing.id);
        if (!d) return { ok: false, error: 'Document not found.' };
        d.name = file.name; d.size = ing.size; d.addedAt = Date.now(); d.given = given; d.thumb = ing.thumb; d.origSize = ing.origSize; d.note = ing.note;
        await S.set(blobKey(d.id), data);
        await S.set(docsKey(pid), docs);
        return { ok: true, replaced: true, given, note: ing.note, size: ing.size, origSize: ing.origSize };
      });
    }
    await storeDoc(pid, { slot, name: file.name, size: ing.size, type: 'application/pdf', data, given, thumb: ing.thumb, origSize: ing.origSize, note: ing.note });
    return { ok: true, replaced: false, given, note: ing.note, size: ing.size, origSize: ing.origSize };
  }

  /* Several files at once: they fill the free slots in order (Primary first). */
  async function addDocs(pid, files, maxMB) {
    const added = [], errors = [];
    for (const f of files) {
      const used = await getSlotDocs(pid);
      const free = SLOTS.find((s) => !used[s]);
      if (!free) { errors.push(f.name + ': all 4 slots (Primary, 1, 2, 3) are full. Replace or remove one first.'); continue; }
      const r = await setSlotDoc(pid, free, f, maxMB);
      if (r.ok) added.push(f.name); else errors.push(r.error);
    }
    return { added, errors };
  }

  function removeDoc(pid, docId) {
    return exclusive(async () => {
      const docs = (await getDocs(pid)).filter((d) => d.id !== docId);
      await S.set(docsKey(pid), docs);
      await S.remove(blobKey(docId));
      return { ok: true };
    });
  }

  function setDocLocked(pid, docId, locked) {          // USE lock: a locked file is skipped by the automatic upload
    return exclusive(async () => {
      const docs = await getDocs(pid), d = docs.find((x) => x.id === docId);
      if (!d) return { ok: false, error: 'Document not found.' };
      d.locked = !!locked; await S.set(docsKey(pid), docs); return { ok: true, locked: d.locked };
    });
  }

  async function replaceDoc(pid, docId, file, maxMB) {
    const e = await validatePdf(file, maxMB);
    if (e) return { ok: false, error: e };
    const ing = await ingest(file), data = ing.data, given = ing.given;
    return exclusive(async () => {
      const docs = await getDocs(pid);
      const d = docs.find((x) => x.id === docId);
      if (!d) return { ok: false, error: 'Document not found.' };
      d.name = file.name; d.size = ing.size; d.addedAt = Date.now(); d.given = given; d.thumb = ing.thumb; d.origSize = ing.origSize; d.note = ing.note; d.locked = false;
      await S.set(blobKey(docId), data);
      await S.set(docsKey(pid), docs);
      return { ok: true };
    });
  }

  /* ---------- OTP: memory / session only ---------- */
  const otpKey = (id) => 'otp:' + id;
  const setOtp = (id, v) => S.session.set(otpKey(id), String(v || ''));
  const getOtp = async (id) => (await S.session.get(otpKey(id))) || '';
  const clearOtp = (id) => S.session.remove(otpKey(id));

  ASP.Profiles = {
    STATUSES, list, get, getSelected, select, create, update, setStatus, clearPassword, remove, duplicate,
    SLOTS, SLOT_LABELS, getSlotDocs, setSlotDoc, getDocs, getDocFile, addDocs, extractGivenName, findGiven, removeDoc, replaceDoc, setDocLocked, setOtp, getOtp, clearOtp, validate, normMobile
  };
})(globalThis);
