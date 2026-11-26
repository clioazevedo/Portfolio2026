/* Text styles — which texts can be restyled, and how a saved style becomes CSS.
   Loaded by every page (before main.js), by editor.html and inside the editor frame.

   SITE.type = { brand: { font: 'sans', k: 1.2 }, … }
     font  one of FONTS (left out = the role's default font)
     k     size multiplier (left out = 1). style.css reads it as var(--k-<role>)
           inside calc(), so a bigger name stays proportional on tablet/mobile. */
(() => {
  'use strict';

  const FONTS = {
    display: { label: 'Pablo Grotesk', css: 'var(--f-cond)' },
    sans: { label: 'Instrument Sans', css: 'var(--f-sans)' },
    mono: { label: 'DM Mono', css: 'var(--f-mono)' },
    sofia: { label: 'Sofia Sans Condensed', css: "'Sofia Sans Condensed', var(--f-sans)" }
  };

  /* group: where the text lives · sel: CSS selector · font: its default font */
  const ROLES = [
    { key: 'brand', label: 'Name', group: 'side', sel: '.brand', font: 'display' },
    { key: 'tagline', label: 'Tagline', group: 'side', sel: '.tagline', font: 'mono' },
    { key: 'ctrl', label: 'Grid / List / Filter', group: 'side', sel: '.ctrl button', font: 'mono', pages: ['home'] },
    { key: 'nav', label: 'Navigation', group: 'side', sel: '.nav a', font: 'display' },
    { key: 'meta', label: 'Theme switch & footer', group: 'side', sel: '.meta', font: 'mono' },

    { key: 'cap', label: 'Tile caption (hover)', group: 'home', sel: '.cap', font: 'mono', pages: ['home'] },
    { key: 'list-title', label: 'List · title', group: 'home', sel: '.row .t', font: 'sans', pages: ['home'] },
    { key: 'list-meta', label: 'List · number, category, year', group: 'home', sel: '.row .mono', font: 'mono', pages: ['home'] },

    { key: 'p-title', label: 'Project title', group: 'project', sel: '.p-head h1', font: 'display', pages: ['project'] },
    { key: 'p-desc', label: 'Project description', group: 'project', sel: '.p-head .desc', font: 'sans', pages: ['project'] },
    { key: 'p-facts', label: 'Client, year, role…', group: 'project', sel: '.p-head .facts', font: 'mono', pages: ['project'] },
    { key: 'next', label: 'Next project', group: 'project', sel: '.next strong', font: 'display', pages: ['project'] },

    { key: 'about-lead', label: 'Intro statement', group: 'about', sel: '.lead', font: 'sans', pages: ['about'] },
    { key: 'about-body', label: 'Paragraph', group: 'about', sel: '.about-text .body', font: 'sans', pages: ['about'] },
    { key: 'about-lists', label: 'Services, clients…', group: 'about', sel: '.details .mono', font: 'mono', pages: ['about'] },

    { key: 'contact-email', label: 'Email (large)', group: 'contact', sel: '.contact .big', font: 'display', pages: ['contact'] },
    { key: 'contact-rows', label: 'Details', group: 'contact', sel: '.c-rows', font: 'mono', pages: ['contact'] }
  ];
  const BY_KEY = Object.fromEntries(ROLES.map((r) => [r.key, r]));

  const K_MIN = 0.2, K_MAX = 8;
  const clampK = (k) => Math.min(K_MAX, Math.max(K_MIN, Math.round(k * 10000) / 10000));

  /* a style that is safe to turn into CSS (hand-edited or old files can't break the page) */
  function clean(t) {
    const out = {};
    if (!t || typeof t !== 'object') return out;
    for (const [key, v] of Object.entries(t)) {
      if (!BY_KEY[key] || !v || typeof v !== 'object') continue;
      const o = {};
      if (typeof v.font === 'string' && FONTS[v.font]) o.font = v.font;
      const k = Number(v.k);
      if (Number.isFinite(k) && k > 0 && clampK(k) !== 1) o.k = clampK(k);
      if (o.font || o.k) out[key] = o;
    }
    return out;
  }

  function css(type) {
    const t = clean(type);
    let vars = '', rules = '';
    for (const [key, v] of Object.entries(t)) {
      if (v.k) vars += `--k-${key}:${v.k};`;
      if (v.font) rules += `${BY_KEY[key].sel}{font-family:${FONTS[v.font].css} !important}\n`;
    }
    return (vars ? `:root{${vars}}\n` : '') + rules;
  }

  function apply(doc, type) {
    let s = doc.getElementById('type-css');
    if (!s) { s = doc.createElement('style'); s.id = 'type-css'; doc.head.appendChild(s); }
    s.textContent = css(type);
  }

  /* which role does this element belong to? (null = none) */
  function roleOf(el) {
    if (!el || !el.closest) return null;
    for (const r of ROLES) if (el.closest(r.sel)) return r.key;
    return null;
  }

  window.TYPE = { FONTS, ROLES, BY_KEY, clean, css, apply, roleOf, clampK };
})();
