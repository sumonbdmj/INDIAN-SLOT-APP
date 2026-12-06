/* PDF helper: finds the person's photo inside a PDF and makes a small preview thumbnail. The PDF itself is never modified. */
(function (g) {
  'use strict';
  const ASP = (g.ASP = g.ASP || {});

  const latin = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
  const bytesOf = (s) => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };

  async function inflate(bytes) {
    for (const cut of [0, 1, 2]) {
      if (cut && bytes[bytes.length - cut] !== 10 && bytes[bytes.length - cut] !== 13) continue;
      try {
        const ds = new DecompressionStream('deflate');
        const w = ds.writable.getWriter(); w.write(bytes.subarray(0, bytes.length - cut)).catch(() => {}); w.close().catch(() => {});
        return new Uint8Array(await new Response(ds.readable).arrayBuffer());
      } catch (e) { /* try next */ }
    }
    return null;
  }

  /* ---------- parsing (classic PDFs): every "N G obj … endobj" ---------- */
  function parse(raw) {
    const objs = new Map();
    const re = /(?:^|[\r\n\s>])(\d+)\s+(\d+)\s+obj\b/g; let m;
    while ((m = re.exec(raw))) {
      const num = +m[1], gen = +m[2], bodyStart = re.lastIndex;
      const e = raw.indexOf('endobj', bodyStart); if (e < 0) break;
      const s = raw.indexOf('stream', bodyStart);
      const o = { num, gen, stream: false };
      let end = e;
      if (s >= 0 && s < e && /(>>\s*)$/.test(raw.slice(bodyStart, s))) {
        o.stream = true; o.dict = raw.slice(bodyStart, s).trim();
        let ds = s + 6; if (raw[ds] === '\r') ds++; if (raw[ds] === '\n') ds++;
        const lm = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(o.dict);
        let de = -1;
        if (lm) { const t = ds + +lm[1]; if (/^\s*endstream/.test(raw.slice(t, t + 14))) de = t; }
        if (de < 0) { de = raw.indexOf('endstream', ds); if (de < 0) break; if (raw[de - 1] === '\n') de--; if (raw[de - 1] === '\r') de--; }
        o.dStart = ds; o.dEnd = de;
        end = raw.indexOf('endobj', de); if (end < 0) break;
      } else o.dict = raw.slice(bodyStart, e).trim();
      objs.set(num, o);
      re.lastIndex = end + 6;
    }
    return objs;
  }
  function trailerInfo(raw) {
    if (/\/Type\s*\/ObjStm/.test(raw) || /\/Encrypt\b/.test(raw)) return null;
    const t = raw.lastIndexOf('trailer'); if (t < 0) return null;
    const tail = raw.slice(t, raw.indexOf('startxref', t) > 0 ? raw.indexOf('startxref', t) : undefined);
    const root = /\/Root\s+(\d+)\s+(\d+)\s+R/.exec(tail); if (!root) return null;
    const info = /\/Info\s+(\d+)\s+(\d+)\s+R/.exec(tail), id = /\/ID\s*(\[[^\]]*\])/.exec(tail);
    return { root: root[0], info: info ? info[0] : '', id: id ? '/ID ' + id[1] : '' };
  }

  /* ---------- images ---------- */
  function imgMeta(o) {
    const d = o.dict;
    if (!/\/Subtype\s*\/Image/.test(d) || /\/ImageMask\s+true/.test(d)) return null;
    const w = +((/\/Width\s+(\d+)/.exec(d) || [])[1] || 0), h = +((/\/Height\s+(\d+)/.exec(d) || [])[1] || 0);
    if (!w || !h) return null;
    const fm = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(d);
    const filters = fm ? (fm[1].match(/\/\w+/g) || []).map((x) => x.slice(1)) : [];
    const cm = /\/ColorSpace\s*(\/\w+)/.exec(d);
    const bpc = +((/\/BitsPerComponent\s+(\d+)/.exec(d) || [])[1] || 8);
    const pred = +((/\/Predictor\s+(\d+)/.exec(d) || [])[1] || 1);
    return { w, h, filters, cs: cm ? cm[1].slice(1) : '', bpc, pred, hasSMask: /\/SMask\s+\d+\s+\d+\s+R/.test(d) };
  }
  function unpredict(data, w, comps) {
    const row = w * comps, rows = Math.floor(data.length / (row + 1)), out = new Uint8Array(rows * row);
    for (let r = 0; r < rows; r++) {
      const f = data[r * (row + 1)], src = r * (row + 1) + 1, dst = r * row;
      for (let i = 0; i < row; i++) {
        const x = data[src + i], a = i >= comps ? out[dst + i - comps] : 0, b = r ? out[dst - row + i] : 0, c = r && i >= comps ? out[dst - row + i - comps] : 0;
        let v;
        if (f === 0) v = x; else if (f === 1) v = x + a; else if (f === 2) v = x + b; else if (f === 3) v = x + ((a + b) >> 1);
        else { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
        out[dst + i] = v & 255;
      }
    }
    return out;
  }
  /* -> { jpeg } | { rgba, w, h } | null */
  async function decodeImage(raw, o, mt) {
    const data = bytesOf(raw.slice(o.dStart, o.dEnd));
    if (mt.filters.length === 1 && mt.filters[0] === 'DCTDecode') return { jpeg: data };
    if (mt.filters.length === 1 && mt.filters[0] === 'FlateDecode' && mt.bpc === 8 && (mt.cs === 'DeviceRGB' || mt.cs === 'DeviceGray') && (mt.pred === 1 || mt.pred >= 10)) {
      let px = await inflate(data); if (!px) return null;
      const comps = mt.cs === 'DeviceRGB' ? 3 : 1;
      if (mt.pred >= 10) px = unpredict(px, mt.w, comps);
      if (px.length < mt.w * mt.h * comps) return null;
      const rgba = new Uint8ClampedArray(mt.w * mt.h * 4);
      for (let i = 0, j = 0, k = 0; i < mt.w * mt.h; i++) { if (comps === 3) { rgba[j++] = px[k++]; rgba[j++] = px[k++]; rgba[j++] = px[k++]; } else { const v = px[k++]; rgba[j++] = v; rgba[j++] = v; rgba[j++] = v; } rgba[j++] = 255; }
      return { rgba, w: mt.w, h: mt.h };
    }
    return null;
  }

  /* browser image engine (injectable for tests) */
  const canvasFor = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
  const toBlob = (c, q) => (c.convertToBlob ? c.convertToBlob({ type: 'image/jpeg', quality: q }) : new Promise((res) => c.toBlob(res, 'image/jpeg', q)));
  const browserEngine = {
    async toBitmap(dec) {
      if (dec.jpeg) return createImageBitmap(new Blob([dec.jpeg], { type: 'image/jpeg' }));
      const c = canvasFor(dec.w, dec.h); c.getContext('2d').putImageData(new ImageData(dec.rgba, dec.w, dec.h), 0, 0); return createImageBitmap(c);
    },
    async encode(bmp, scale, q) {
      const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
      const c = canvasFor(w, h), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h);
      return { bytes: new Uint8Array(await (await toBlob(c, q)).arrayBuffer()), w, h };
    }
  };

  async function analyse(file) {
    const u8 = new Uint8Array(await file.arrayBuffer()), raw = latin(u8);
    const objs = parse(raw), tr = trailerInfo(raw);
    const smasks = new Set(); raw.replace(/\/SMask\s+(\d+)\s+\d+\s+R/g, (m, n) => { smasks.add(+n); return ''; });
    const images = [];
    for (const o of objs.values()) { if (!o.stream || smasks.has(o.num)) continue; const mt = imgMeta(o); if (mt) images.push({ o, mt, len: o.dEnd - o.dStart }); }
    return { raw, objs, tr, images, size: u8.length };
  }

  /* How "photo-like" is this picture? Colourful, mid-tone, portrait-ish. Black-and-white emblems/logos score ~0. */
  function photoScore(bmp, mt) {
    const N = 48, c = canvasFor(N, N), x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, N, N); x.drawImage(bmp, 0, 0, N, N);
    const d = x.getImageData(0, 0, N, N).data; let colour = 0, mid = 0, skin = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx - mn > 28) colour++;
      if (mx > 35 && mn < 225) mid++;
      if (r > 70 && r > g && g >= b * 0.8 && r - b > 18 && r - b < 140 && mx - mn > 18) skin++;
    }
    const n = N * N, cf = colour / n, sf = skin / n, ratio = mt.w / mt.h;
    if (cf < 0.12) return 0;                       // grey / black-and-white picture: not a colour photo
    return cf * 3 + sf * 4 + mid / n + (ratio >= 0.6 && ratio <= 1.05 ? 1 : 0) + Math.min(1, Math.log10(mt.w * mt.h) / 6);
  }

  /* Thumbnail of the colour photo of the person; '' when the PDF has no colour photo. */
  async function thumbnail(file, engine) {
    engine = engine || browserEngine;
    try {
      const A = await analyse(file); if (!A.images.length) return '';
      let best = null;
      for (const im of A.images.filter((i) => i.mt.w >= 50 && i.mt.h >= 50 && i.mt.cs !== 'DeviceGray').slice(0, 14)) {
        const dec = await decodeImage(A.raw, im.o, im.mt); if (!dec) continue;
        let bmp; try { bmp = await engine.toBitmap(dec); } catch (e) { continue; }
        const sc = photoScore(bmp, im.mt);
        if (sc > 0 && (!best || sc > best.sc)) best = { sc, bmp };
      }
      if (!best) return '';
      const e = await engine.encode(best.bmp, Math.min(1, 120 / Math.max(best.bmp.width, best.bmp.height)), 0.7);
      return 'data:image/jpeg;base64,' + b64(e.bytes);
    } catch (e) { return ''; }
  }

  ASP.PdfTools = { analyse, decodeImage, thumbnail, unpredict, browserEngine };
})(typeof globalThis !== 'undefined' ? globalThis : self);
