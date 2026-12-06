/* otp.js – turns whatever the SMS / the person typed into the plain digits to enter: Bengali / Arabic-Indic /
   Persian digits and English or Bengali number words become 0-9, and the code is picked out of a full SMS text. */
(function (g) {
  'use strict';
  const ASP = (g.ASP = g.ASP || {});
  const WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    'শূন্য': 0, 'এক': 1, 'দুই': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5, 'ছয়': 6, 'সাত': 7, 'আট': 8, 'নয়': 9 };

  function digits(s) {
    let o = '';
    for (const ch of String(s || '')) {
      const c = ch.codePointAt(0);
      if (c >= 0x09E6 && c <= 0x09EF) o += c - 0x09E6;        // Bengali ০-৯
      else if (c >= 0x0660 && c <= 0x0669) o += c - 0x0660;   // Arabic-Indic ٠-٩
      else if (c >= 0x06F0 && c <= 0x06F9) o += c - 0x06F0;   // Persian ۰-۹
      else if (c >= 0xFF10 && c <= 0xFF19) o += c - 0xFF10;   // full-width ０-９
      else o += ch;
    }
    return o;
  }

  /* "Your IVAC OTP is one two three four five six" / "আপনার OTP ১২৩৪৫৬" / "123 456"  ->  "123456"; '' if none. */
  function normalize(text) {
    let t = digits(text).toLowerCase().replace(/_/g, ' ');      // “Eight_Seven_Eight_One_Zero_Five” (words joined by underscores)
    t = t.replace(/[\p{L}\p{M}]+/gu, (w) => (Object.prototype.hasOwnProperty.call(WORDS, w) ? ' ' + WORDS[w] + ' ' : ' ' + w + ' '));
    t = t.replace(/\s+/g, ' ');
    // digits separated by single spaces/dashes ("1 2 3 4 5 6", "123-456") count as one group
    const groups = []; const re = /\d(?:[\s\-]?\d)*/g; let m;
    while ((m = re.exec(t))) { const d = m[0].replace(/\D/g, ''); if (d.length >= 4 && d.length <= 8) groups.push({ d, i: m.index }); }
    if (!groups.length) return '';
    const kw = /(otp|code|pin|কোড|ওটিপি)/.exec(t);
    if (kw) { const after = groups.find((x) => x.i >= kw.index); if (after) return after.d; }
    return groups[0].d;
  }

  ASP.Otp = { normalize, digits };
})(globalThis);
