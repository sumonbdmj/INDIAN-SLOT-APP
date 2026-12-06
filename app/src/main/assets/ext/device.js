/* device.js – anonymous browser ID used only to bind a license key to one browser.
 *
 * It is a SHA-256 hash of coarse attributes (platform, CPU thread count, memory class, browser brand,
 * graphics adapter name). No cookies, no personal data, nothing is stored on the website; the hash is
 * sent only to your own license server. The same browser on the same computer gives the same ID after
 * the extension is removed and added again.
 *
 * Honest limits: two computers with identical hardware and the same browser produce the same ID, and
 * a graphics-driver change or toggling hardware acceleration can change it. The server owner can
 * release a key (admin /reset) when a customer legitimately changes browser or computer. */
(function (g) {
  'use strict';
  const ASP = (g.ASP = g.ASP || {});

  function gpu() {
    try {
      if (typeof document === 'undefined') return 'na';
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return 'na';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'na';
    } catch (e) { return 'na'; }
  }
  async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function compute() {
    const n = navigator;
    const brands = ((n.userAgentData && n.userAgentData.brands) || []).map((b) => b.brand).filter((b) => !/not.?a.?brand/i.test(b)).sort().join('|');
    const fallback = /Edg\//.test(n.userAgent || '') ? 'edge' : /OPR\//.test(n.userAgent || '') ? 'opera' : 'chrome';
    return sha256(['v1', n.platform || '', n.hardwareConcurrency || 0, n.deviceMemory || 0, brands || fallback, gpu()].join('~'));
  }
  ASP.Device = { compute };
})(globalThis);
