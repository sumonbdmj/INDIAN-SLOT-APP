/* early.js – runs at document_start: remembers the ALL PROFILE LOG-IN id from the URL (#asp-launch=<id>) before the site's own redirect (/ → /signin) removes it. */
(function () {
  try {
    const m = /asp-launch=([\w-]+)/.exec(location.hash || '');
    if (m) chrome.storage.local.set({ asp_launch_pending: { id: m[1], ts: Date.now() } });
  } catch (e) { /* ignore */ }
})();
