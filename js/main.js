/* Clio Azevedo — Portfolio. Vanilla JS, no dependencies.
   All content comes from window.SITE (js/content.js).

   In edit mode ("Editar site.command") window.__EDIT__ is set: texts and image
   slots get data-attributes that tools/edit.js hooks into, and window.__render()
   lets it redraw after a change. */
(() => {
  const EDIT = !!window.__EDIT__;
  const S = window.SITE;
  const P = S.projects;
  const page = document.body.dataset.page; // home | project | about | contact
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* edit-mode hooks — empty strings on the public site */
  const ed = (path) => (EDIT ? ` data-edit="${path}"` : '');
  const hook = (attr, v = '') => (EDIT ? ` ${attr}="${v}"` : '');

  /* external links: add https:// for values like "instagram.com/x" */
  const url = (u) => {
    u = String(u || '').trim();
    if (!u) return '#';
    return /^(https?:|mailto:|#)/i.test(u) ? u : `https://${u}`;
  };
  const pretty = (u, fallback) => {
    u = String(u || '').trim();
    return !u || u === '#' ? fallback : u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  };
  const links = () => ({ linkedin: url(S.profile.linkedin), instagram: url(S.profile.instagram), email: S.profile.email });

  /* light / dark: set on <html data-theme>, remembered in this browser */
  const theme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

  const themeSwitch = () => `
        <div class="seg" role="group" aria-label="Theme">
          <button type="button" data-theme-set="dark" aria-pressed="${theme() === 'dark'}">dark</button>
          <button type="button" data-theme-set="light" aria-pressed="${theme() === 'light'}">light</button>
        </div>`;
  function bindTheme() {
    $$('[data-theme-set]').forEach((b) => { b.onclick = () => {
      document.documentElement.dataset.theme = b.dataset.themeSet;
      try { localStorage.setItem('theme', b.dataset.themeSet); } catch (e) { /* private mode: it just won't be remembered */ }
      $$('[data-theme-set]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }; });
  }

  /* ---------- Top bar (home and project pages, no sidebar) ---------- */
  function renderTop() {
    $('#top').innerHTML = `
      <a class="brand" href="index.html" aria-label="Clio Azevedo — home">Clio Azevedo</a>
      <nav class="nav" aria-label="Main"><a href="about.html">About</a><a href="contact.html">Contact</a></nav>
      <div class="meta mono">${themeSwitch()}</div>`;
    bindTheme();
  }

  /* ---------- Sidebar (column 1 — about, contact) ---------- */
  function renderSidebar() {
    const current = page;
    const nav = [['home', 'Work', 'index.html'], ['about', 'About', 'about.html'], ['contact', 'Contact', 'contact.html']];

    $('#side').innerHTML = `
      <a class="brand" href="index.html" aria-label="Clio Azevedo — home">Clio Azevedo</a>
      <p class="tagline"${ed('profile.tagline')}>${esc(S.profile.tagline)}</p>
      <nav class="nav" aria-label="Main">
        ${nav.map(([k, label, href]) => `<a href="${href}"${k === current ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
      </nav>
      <div class="meta mono">${themeSwitch()}
        <div class="fine"><span>sp—br</span><span>© 2026</span></div>
      </div>`;
    bindTheme();
  }

  /* ---------- Project page layout ----------
     A 6-column grid. Horizontal files take a whole row at their own
     proportions. Vertical files, cut to 4:5, sit side by side in rows of 2
     — or of 3 when the row's first image is listed in the project's
     "cols3" (indexes into "images"; switched in the editor).
     Orientation is read from each file once it loads; until then a file
     counts as vertical, and the page redraws if it turns out horizontal. */
  const PLACEHOLDER_ROWS = ['v', 'v', 'h', 'v', 'v', 'h']; // shown until images are added
  const DIMS = new Map(); // src -> [width, height], filled as files load
  let redrawSoon = 0;

  function projectRows(p, kinds) {
    const three = new Set(p.cols3 || []);
    const out = [];
    for (let k = 0; k < kinds.length;) {
      if (kinds[k] === 'h') { out.push({ k, kind: 'h', span: 6 }); k += 1; continue; }
      const n = three.has(k) ? 3 : 2, start = k;
      let c = 0;
      for (; c < n && k < kinds.length && kinds[k] !== 'h'; c += 1, k += 1) {
        out.push({ k, kind: 'v', span: 6 / n, start, n });
      }
      // while editing, an unfinished row shows empty slots; a file dropped
      // there is inserted at this point of the sequence
      if (EDIT) for (; c < n; c += 1) out.push({ k, kind: 'v', span: 6 / n, start, n, gap: true });
    }
    return out;
  }

  function watchTiles(root) {
    $$('.tile', root).forEach((tile) => {
      const m = tile.querySelector(':scope > img, :scope > video');
      if (!m) return;
      const src = m.getAttribute('src');
      const apply = () => {
        const w = m.naturalWidth || m.videoWidth, h = m.naturalHeight || m.videoHeight;
        if (!w || !h || DIMS.has(src)) return;
        DIMS.set(src, [w, h]);
        if (w > h && !redrawSoon) redrawSoon = requestAnimationFrame(() => { redrawSoon = 0; render(); }); // it was laid out as vertical
      };
      apply();
      m.addEventListener(m.tagName === 'VIDEO' ? 'loadedmetadata' : 'load', apply, { once: true });
    });
  }

  /* image or video if `src` is set, otherwise a colour placeholder.
     Videos play on their own, silent and looping, like a GIF. */
  const isVideo = (src) => /\.(mp4|webm|mov|m4v)$/i.test(String(src));
  function media(p, k = 0, src = '', eager = false) {
    if (src && isVideo(src)) return `<video src="${esc(src)}" autoplay muted loop playsinline preload="metadata" aria-label="${esc(p.title)}"></video>`;
    if (src) return `<img src="${esc(src)}" alt="${esc(p.title)}"${eager ? '' : ' loading="lazy"'}>`;
    const [a, b] = k % 2 ? [p.colors[1], p.colors[0]] : p.colors;
    return `<div class="ph" style="--a:${a};--b:${b};--r:${(160 + k * 47) % 360}deg" role="img" aria-label="Placeholder image — ${esc(p.title)}"><span>Placeholder ${k + 1}</span></div>`;
  }

  /* ---------- Home ----------
     Masonry: 4 equal columns (2 on tablet, 1 on phone). Each cover goes
     into the shortest column, so heights vary but columns stay balanced.
     Formats repeat in this order: mostly 3:4, with a 3:2 now and then. */
  const HOME_RATIOS = ['3/4', '3/2', '3/4', '3/4', '3/4', '3/4', '3/4', '3/2'];
  const MQ = ['(max-width: 560px)', '(max-width: 1000px)'].map((q) => window.matchMedia(q));
  const homeCols = () => (MQ[0].matches ? 1 : MQ[1].matches ? 2 : 4);
  let homeBound = false;

  function home() {
    const cols = Array.from({ length: homeCols() }, () => ({ h: 0, html: '' }));
    P.forEach((p, i) => {
      const ratio = HOME_RATIOS[i % HOME_RATIOS.length];
      const [w, h] = ratio.split('/').map(Number);
      const col = cols.reduce((m, c) => (c.h < m.h - 1e-6 ? c : m), cols[0]);
      col.h += h / w;
      col.html += `
      <a class="tile" href="project.html?p=${encodeURIComponent(p.slug)}" style="aspect-ratio:${ratio}"${hook('data-drop', `cover:${i}`)}>
        ${media(p, 0, p.cover)}
        <span class="cap"><span>${p.n} — ${esc(p.title)}</span><span>${esc(p.year)}</span></span>
      </a>`;
    });
    $('#grid').innerHTML = cols.map((c) => `<div class="m-col">${c.html}</div>`).join('');

    if (!homeBound) { // redraw when the number of columns changes
      homeBound = true;
      MQ.forEach((m) => (m.addEventListener ? m.addEventListener('change', render) : m.addListener(render)));
    }
  }

  /* ---------- Project page ---------- */
  function project() {
    const slug = new URLSearchParams(location.search).get('p');
    let i = P.findIndex((p) => p.slug === slug); if (i < 0) i = 0;
    const p = P[i], next = P[(i + 1) % P.length];
    document.title = `${p.title} — Clio Azevedo`;

    const imgs = p.images || [];
    /* the real images, then — while editing, or before any image exists —
       the placeholders left over from the sample sequence, ready for a drop */
    const extra = EDIT || !imgs.length ? PLACEHOLDER_ROWS.slice(imgs.length) : [];
    const kinds = [...imgs.map((src) => { const d = DIMS.get(src); return d && d[0] > d[1] ? 'h' : 'v'; }), ...extra];
    const tiles = projectRows(p, kinds).map(({ k, kind, span, start, n, gap }) => {
      const d = DIMS.get(imgs[k]);
      const style = kind === 'h' ? (d ? ` style="aspect-ratio:${d[0]}/${d[1]}"` : '') : ` style="grid-column:span ${span}"`;
      const row = kind === 'v' ? hook('data-row', `${i}:${start}:${n}`) : '';
      return `<div class="tile t-${kind}"${style}${hook('data-drop', `${gap ? 'ins' : 'img'}:${i}:${k}`)}${row}>${media(p, k, gap ? '' : imgs[k], true)}</div>`;
    }).join('');

    $('#main').innerHTML = `
      <header class="p-head">
        <div><p class="mono mute">${p.n} / ${String(P.length).padStart(2, '0')}</p><h1${ed(`projects.${i}.title`)}>${esc(p.title)}</h1></div>
        <p class="desc"${ed(`projects.${i}.desc`)}>${esc(p.desc)}</p>
        <dl class="facts mono">
          <div><dt class="mute">Client</dt><dd${ed(`projects.${i}.client`)}>${esc(p.client)}</dd></div>
          <div><dt class="mute">Year</dt><dd${ed(`projects.${i}.year`)}>${esc(p.year)}</dd></div>
          <div><dt class="mute">Role</dt><dd${ed(`projects.${i}.role`)}>${esc(p.role)}</dd></div>
          <div><dt class="mute">Deliverables</dt><dd${ed(`projects.${i}.deliverables`)}>${esc(p.deliverables)}</dd></div>
        </dl>
      </header>
      <div class="view pgrid"${hook('data-add', `images:${i}`)}>${tiles}</div>
      <a class="next" href="project.html?p=${encodeURIComponent(next.slug)}">
        <span class="mono mute">Next project</span><strong>${esc(next.title)} →</strong>
      </a>`;
    watchTiles($('#main'));
  }

  /* ---------- About ---------- */
  function about() {
    const a = S.about, L = links();
    const li = (key) => a[key].map((x, i) => `<li${ed(`about.${key}.${i}`)}>${esc(x)}</li>`).join('');
    const portrait = a.portrait
      ? `<img src="${esc(a.portrait)}" alt="Clio Azevedo">`
      : `<div class="ph" style="--a:#E7DCC8;--b:#1b1814;--r:170deg" role="img" aria-label="Portrait placeholder"><span>Portrait</span></div>`;

    $('#main').innerHTML = `
      <div class="about-img tile"${hook('data-drop', 'portrait')}>${portrait}</div>
      <section class="about-text">
        <p class="mono mute">About</p>
        <p class="lead"${ed('about.lead')}>${esc(a.lead)}</p>
        <p class="body"${ed('about.body')}>${esc(a.body)}</p>
        <div class="details">
          <details open><summary class="mono">Services</summary><ul class="panel mono"${hook('data-list', 'services')}>${li('services')}</ul></details>
          <details><summary class="mono">Selected Clients</summary><ul class="panel mono"${hook('data-list', 'clients')}>${li('clients')}</ul></details>
          <details><summary class="mono">Recognition</summary><ul class="panel mono"${hook('data-list', 'recognition')}>
            ${a.recognition.map((r, i) => `<li><span${ed(`about.recognition.${i}.name`)}>${esc(r.name)}</span><span${ed(`about.recognition.${i}.year`)}>${esc(r.year)}</span></li>`).join('')}
          </ul></details>
          <details><summary class="mono">Contact</summary><ul class="panel mono">
            <li><a href="mailto:${esc(L.email)}">${esc(L.email)}</a></li>
            <li><a href="${esc(L.linkedin)}" rel="noopener" target="_blank">LinkedIn ↗</a></li>
            <li><a href="${esc(L.instagram)}" rel="noopener" target="_blank">Instagram ↗</a></li>
          </ul></details>
        </div>
      </section>`;
  }

  /* ---------- Contact ---------- */
  function contact() {
    const c = S.contact, L = links();
    $('#main').innerHTML = `
      <section class="contact">
        <p class="mono mute">Contact</p>
        <a class="big" href="mailto:${esc(L.email)}"${ed('profile.email')}>${esc(L.email)}</a>
        <div class="c-rows mono">
          <a class="c-row" href="${esc(L.linkedin)}" rel="noopener" target="_blank"><span class="mute">LinkedIn</span><span><span${ed('profile.linkedin')}${hook('data-short')}>${esc(pretty(S.profile.linkedin, 'linkedin.com/in/…'))}</span> ↗</span></a>
          <a class="c-row" href="${esc(L.instagram)}" rel="noopener" target="_blank"><span class="mute">Instagram</span><span><span${ed('profile.instagram')}${hook('data-short')}>${esc(pretty(S.profile.instagram, '@…'))}</span> ↗</span></a>
          <div class="c-row"><span class="mute">Based in</span><span${ed('contact.location')}>${esc(c.location)}</span></div>
          <div class="c-row"><span class="mute">Availability</span><span${ed('contact.availability')}>${esc(c.availability)}</span></div>
        </div>
      </section>`;
  }

  /* ---------- Boot ---------- */
  function render() {
    P.forEach((p, i) => { p.n = String(i + 1).padStart(2, '0'); });
    if (page === 'home' || page === 'project') renderTop(); else renderSidebar();
    if (page === 'home') home();
    if (page === 'project') project();
    if (page === 'about') about();
    if (page === 'contact') contact();
    if (window.__decorate) window.__decorate();
  }
  render();
  if (EDIT) window.__render = render;
})();
