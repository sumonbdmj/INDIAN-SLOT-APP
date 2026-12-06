/* Infinity Slot – voice phrases. Spoken in Bangla script so a Bangladeshi (bn-BD) female voice reads them naturally;
 * if no Bangla voice is installed the English text is read with a female English voice instead. */
(function (g) {
  'use strict';
  const A = g.ASP = g.ASP || {};
  const PHRASES = {
    welcome: { bn: 'ওয়েলকাম টু ইনফিনিটি স্লট ফর ইন্ডিয়ান ভিসা। দিস এক্সটেনশন ডেভেলপ বাই সুমন।', en: 'Welcome to Infinity Slot for Indian Visa. This extension is developed by Sumon.' },
    captcha: { bn: 'ক্লিক দ্য ক্যাপচা', en: 'Click the captcha' },
    otp: { bn: 'ফিল আপ দ্য ওটিপি', en: 'Fill up the OTP' },
    login: { bn: 'প্লিজ লগ ইন', en: 'Please log in' },
    need: { bn: 'নিড পেমেন্ট নাউ', en: 'Need payment now' },
    pay: { bn: 'প্লিজ পে ফার্স্ট', en: 'Please pay first' },
    hurry: { bn: 'হারি আপ', en: 'Hurry up' },
    go: { bn: 'গো গো গো', en: 'Go go go' },
    confirm: { bn: 'প্লিজ ক্লিক কনফার্ম', en: 'Please click confirm' }
  };
  const BY_TEXT = { 'click the captcha': 'captcha', 'fill up the otp': 'otp', 'please log in': 'login', 'please click confirm': 'confirm' };
  const FEMALE = /female|nabanita|tanishaa|tanvi|sumona|mitali|swara|neerja|aria|jenny|samantha|zira|heera|kalpana|google|natural/i, MALE = /(^|[^a-z])male|pradeep|bashkar|ravi|david|mark|hemant/i;
  function pick(voices, wantBn) {
    const lang = (v) => String(v.lang || '').toLowerCase().replace('_', '-'), name = (v) => String(v.voiceName || v.name || '');
    let best = null, bs = -1;
    (voices || []).forEach((v) => {
      const l = lang(v); let s = -1;
      if (wantBn) { if (l === 'bn-bd') s = 100; else if (l.startsWith('bn')) s = 80; } else if (l.startsWith('en')) s = l === 'en-us' ? 50 : 40;
      if (s < 0) return;
      if (MALE.test(name(v))) return;                                  // never a male voice
      if (FEMALE.test(name(v))) s += 20;
      if (s > bs) { bs = s; best = v; }
    });
    return best;
  }
  function resolve(key) { const k = PHRASES[key] ? key : BY_TEXT[String(key || '').toLowerCase()]; return k ? PHRASES[k] : { bn: String(key || ''), en: String(key || '') }; }
  /* local fallback (page context) */
  function speakLocal(key, times) {
    try {
      if (typeof speechSynthesis === 'undefined') return false;
      const ph = resolve(key), vs = speechSynthesis.getVoices(), bn = pick(vs, true), v = bn || pick(vs, false);
      speechSynthesis.cancel();
      for (let i = 0; i < (times || 1); i++) { const u = new SpeechSynthesisUtterance(bn ? ph.bn : ph.en); if (v) u.voice = v; u.lang = bn ? (v.lang || 'bn-BD') : (v ? v.lang : 'en-US'); u.rate = 0.95; u.pitch = 1.1; u.volume = 1; speechSynthesis.speak(u); }
      return true;
    } catch (e) { return false; }
  }
  /* preferred: the background speaks through chrome.tts, which works without a prior click on the page */
  function say(key, times) {
    try {
      if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return speakLocal(key, times);
      chrome.runtime.sendMessage({ type: 'ASP_SPEAK', key, times: times || 1 }, (r) => { const e = chrome.runtime.lastError; if (e || !r || !r.ok) speakLocal(key, times); });
      return true;
    } catch (e) { return speakLocal(key, times); }
  }
  A.Voice = { PHRASES, pick, resolve, say, speakLocal };
})(typeof self !== 'undefined' ? self : this);
