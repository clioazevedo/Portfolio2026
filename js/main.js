/* Clio Azevedo — Portfolio. Vanilla JS, no dependencies.
   All content comes from window.SITE (js/content.js).

   When the page runs inside the editor (editor.html), window.__EDIT__ is set:
   text and image slots get data-attributes the editor hooks into, and
   window.__render() lets the editor redraw after a change. */
(() => {
  const EDIT = window.__EDIT__ || null;
  const S = window.SITE;
  const P = S.projects;
  const page = document.body.dataset.page; // home | project | about | contact
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* editor hooks — empty strings on the public site */
  const ed = (path) => (EDIT ? ` data-edit="${path}"` : '');
  const hook = (attr, v) => (EDIT ? ` ${attr}="${v}"` : '');

  /* external links: add https:// if she types "instagram.com/x" */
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

  /* home controls state (kept across re-renders) */
  const homeState = { view: 'grid', cat: 'All', open: false };

  /* ---------- Sidebar (column 1) ---------- */
  function renderSidebar() {
    const cats = ['All', ...new Set(P.map((p) => p.cat))];
    if (!cats.includes(homeState.cat)) homeState.cat = 'All';
    const count = (c) => (c === 'All' ? P.length : P.filter((p) => p.cat === c).length);
    const current = page === 'project' ? 'home' : page;
    const nav = [['home', 'Work', 'index.html'], ['about', 'About', 'about.html'], ['contact', 'Contact', 'contact.html']];

    const controls = page === 'home' ? `
      <div class="ctrl">
        <div class="ctrl-row">
          <div class="seg" role="group" aria-label="View">
            <button type="button" data-view="grid" aria-pressed="${homeState.view === 'grid'}">Grid</button>
            <button type="button" data-view="list" aria-pressed="${homeState.view === 'list'}">List</button>
          </div>
          <button type="button" class="filter-btn" aria-expanded="${homeState.open}" aria-controls="filters">Filter ${homeState.open ? '–' : '+'}</button>
        </div>
        <div class="filters" id="filters"${homeState.open ? '' : ' hidden'}>
          ${cats.map((c) => `<button type="button" data-cat="${esc(c)}" aria-pressed="${c === homeState.cat}">${esc(c)} <span class="count">${count(c)}</span></button>`).join('')}
        </div>
      </div>` : '';

    $('#side').innerHTML = `
      <a class="brand" href="index.html" aria-label="Clio Azevedo — home">Clio Azevedo</a>
      <p class="tagline"${ed('profile.tagline')}>${esc(S.profile.tagline)}</p>
      ${controls}
      <nav class="nav" aria-label="Main">
        ${nav.map(([k, label, href]) => `<a href="${href}"${k === current ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
      </nav>
      <div class="meta mono">
        <div class="seg" role="group" aria-label="Theme">
          <button type="button" data-theme-set="dark" aria-pressed="${theme() === 'dark'}">dark</button>
          <button type="button" data-theme-set="light" aria-pressed="${theme() === 'light'}">light</button>
        </div>
        <div class="fine"><span>sp—br</span><span>© 2026</span></div>
      </div>`;

    $$('[data-theme-set]').forEach((b) => { b.onclick = () => {
      document.documentElement.dataset.theme = b.dataset.themeSet;
      try { localStorage.setItem('theme', b.dataset.themeSet); } catch (e) { /* private mode: it just won't be remembered */ }
      $$('[data-theme-set]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }; });
  }

  /* ---------- Variable layout ----------
     Each entry is [columns spanned (of 3), aspect ratio]. Rows always add
     up to 3, so the grid stays tight at any number of projects. */
  const PATTERN = [[3, '21/9'], [1, '4/5'], [2, '16/10'], [2, '16/10'], [1, '4/5'], [1, '4/5'], [1, '4/5'], [1, '4/5']];
  const PATTERN_PROJECT = [[3, '16/9'], [1, '4/5'], [2, '16/10'], [3, '21/9'], [2, '16/10'], [1, '4/5']];

  /* In every row ONE tile (the widest) carries the aspect ratio — the
     "anchor". The others stretch to the row height, so tiles in the same
     row always share exactly the same top and bottom edges. */
  const markAnchor = (row) => {
    const a = row.reduce((m, c) => (c.span > m.span ? c : m), row[0]);
    a.anchor = true;
  };
  const sizeStyle = ({ span, ratio, anchor }) =>
    `grid-column:span ${span}${anchor ? `;aspect-ratio:${ratio}` : ''}`;

  /* Home covers: one column is 3:4 and wider tiles keep that same height,
     so rows of 1 and 2 columns are equally tall. A full-width cover is 16:9. */
  const COVER_RATIO = { 1: '3/4', 2: '1.51', 3: '16/9' };

  function layout(items, pattern = PATTERN, covers = false) {
    const out = [];
    let row = [], used = 0;
    items.forEach((it, i) => {
      const [span, r] = pattern[i % pattern.length];
      const ratio = covers ? COVER_RATIO[span] : r;
      const cell = { it, span, ratio, anchor: false };
      out.push(cell); row.push(cell); used += span;
      if (used >= 3) { markAnchor(row); row = []; used = 0; }
    });
    if (row.length) { // close an incomplete last row
      const last = row[row.length - 1];
      last.span += 3 - used;
      last.ratio = covers ? COVER_RATIO[last.span] : (last.span === 3 ? '21/9' : '16/10');
      markAnchor(row);
    }
    return out;
  }

  /* image if `src` is set, otherwise a colour placeholder */
  function media(p, k = 0, src = '') {
    if (src) return `<img src="${esc(src)}" alt="${esc(p.title)}" loading="lazy">`;
    const [a, b] = k % 2 ? [p.colors[1], p.colors[0]] : p.colors;
    return `<div class="ph" style="--a:${a};--b:${b};--r:${(160 + k * 47) % 360}deg" role="img" aria-label="Placeholder image — ${esc(p.title)}"><span>Placeholder ${k + 1}</span></div>`;
  }

  /* ---------- Reveal on scroll ---------- */
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' })
    : null;
  const observe = (root = document) => $$('.reveal', root).forEach((el) => (io && !EDIT ? io.observe(el) : el.classList.add('in')));

  /* ---------- Home ---------- */
  function home() {
    const grid = $('#grid'), list = $('#list'), pv = $('#preview');

    const tileHTML = (c) => {
      const p = c.it, i = P.indexOf(p);
      return `
      <a class="tile reveal" href="project.html?p=${encodeURIComponent(p.slug)}" style="${sizeStyle(c)}"${hook('data-sel', `project:${i}`)}${hook('data-drop', `cover:${i}`)}>
        ${media(p, 0, p.cover)}
        <span class="cap"><span>${p.n} — ${esc(p.title)}</span><span>${esc(p.year)}</span></span>
      </a>`;
    };
    const rowHTML = (p) => `
      <a class="row reveal" href="project.html?p=${encodeURIComponent(p.slug)}" data-slug="${esc(p.slug)}"${hook('data-sel', `project:${P.indexOf(p)}`)}>
        <span class="mono mute">${p.n}</span>
        <span class="t">${esc(p.title)}</span>
        <span class="mono mute cat">${esc(p.cat)}</span>
        <span class="mono mute yr">${esc(p.year)}</span>
      </a>`;

    function renderWork() {
      const items = homeState.cat === 'All' ? P : P.filter((p) => p.cat === homeState.cat);
      grid.innerHTML = layout(items, PATTERN, true).map(tileHTML).join('');
      list.innerHTML = items.map(rowHTML).join('');
      grid.hidden = homeState.view !== 'grid';
      list.hidden = homeState.view !== 'list';
      observe(homeState.view === 'grid' ? grid : list);
    }

    $$('[data-view]').forEach((b) => { b.onclick = () => {
      homeState.view = b.dataset.view;
      $$('[data-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderWork();
    }; });
    const fb = $('.filter-btn'), panel = $('#filters');
    fb.onclick = () => {
      homeState.open = panel.hidden;
      panel.hidden = !homeState.open;
      fb.setAttribute('aria-expanded', String(homeState.open));
      fb.textContent = homeState.open ? 'Filter –' : 'Filter +';
    };
    $$('[data-cat]').forEach((b) => { b.onclick = () => {
      homeState.cat = b.dataset.cat;
      $$('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderWork();
    }; });

    // hover preview in list view
    list.onmouseover = (e) => {
      const row = e.target.closest('.row'); if (!row) return;
      const p = P.find((x) => x.slug === row.dataset.slug);
      pv.style.aspectRatio = '4/5';
      pv.innerHTML = media(p, 0, p.cover);
      pv.style.opacity = 1;
    };
    list.onmousemove = (e) => { pv.style.transform = `translate(${e.clientX + 28}px, ${e.clientY - 120}px)`; };
    list.onmouseleave = () => { pv.style.opacity = 0; };

    renderWork();
  }

  /* ---------- Project page ---------- */
  function project() {
    const slug = EDIT ? EDIT.current.slug : new URLSearchParams(location.search).get('p');
    let i = P.findIndex((p) => p.slug === slug); if (i < 0) i = 0;
    const p = P[i], next = P[(i + 1) % P.length];
    document.title = `${p.title} — Clio Azevedo`;

    const imgs = p.images || [];
    const count = imgs.length || 6; // 6 placeholders until images are added
    const tiles = layout(Array.from({ length: count }), PATTERN_PROJECT)
      .map((c, k) => `<div class="tile reveal" style="${sizeStyle(c)}"${hook('data-sel', `image:${i}:${k}`)}${hook('data-drop', `img:${i}:${k}`)}>${media(p, k, imgs[k])}</div>`).join('');

    $('#main').innerHTML = `
      <header class="p-head fade"${hook('data-sel', `project:${i}`)}>
        <div><p class="mono mute">${p.n} / ${String(P.length).padStart(2, '0')}</p><h1${ed(`projects.${i}.title`)}>${esc(p.title)}</h1></div>
        <p class="desc"${ed(`projects.${i}.desc`)}>${esc(p.desc)}</p>
        <dl class="facts mono">
          <div><dt class="mute">Client</dt><dd${ed(`projects.${i}.client`)}>${esc(p.client)}</dd></div>
          <div><dt class="mute">Year</dt><dd${ed(`projects.${i}.year`)}>${esc(p.year)}</dd></div>
          <div><dt class="mute">Role</dt><dd${ed(`projects.${i}.role`)}>${esc(p.role)}</dd></div>
          <div><dt class="mute">Deliverables</dt><dd${ed(`projects.${i}.deliverables`)}>${esc(p.deliverables)}</dd></div>
        </dl>
      </header>
      <div class="view grid">${tiles}</div>
      <a class="next" href="project.html?p=${encodeURIComponent(next.slug)}">
        <span class="mono mute">Next project</span><strong>${esc(next.title)} →</strong>
      </a>`;
    observe($('#main'));
  }

  /* ---------- About ---------- */
  function about() {
    const a = S.about, L = links();
    const li = (arr) => arr.map((x) => `<li>${esc(x)}</li>`).join('');
    const portrait = a.portrait
      ? `<img src="${esc(a.portrait)}" alt="Clio Azevedo">`
      : `<div class="ph" style="--a:#E7DCC8;--b:#1b1814;--r:170deg" role="img" aria-label="Portrait placeholder"><span>Portrait</span></div>`;

    $('#main').innerHTML = `
      <div class="about-img tile"${hook('data-sel', 'portrait')}${hook('data-drop', 'portrait')}>${portrait}</div>
      <section class="about-text">
        <p class="mono mute">About</p>
        <p class="lead"${ed('about.lead')}>${esc(a.lead)}</p>
        <p class="body"${ed('about.body')}>${esc(a.body)}</p>
        <div class="details">
          <details open><summary class="mono">Services</summary><ul class="panel mono">${li(a.services)}</ul></details>
          <details><summary class="mono">Selected Clients</summary><ul class="panel mono">${li(a.clients)}</ul></details>
          <details><summary class="mono">Recognition</summary><ul class="panel mono">
            ${a.recognition.map((r) => `<li><span>${esc(r.name)}</span><span>${esc(r.year)}</span></li>`).join('')}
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
          <a class="c-row" href="${esc(L.linkedin)}" rel="noopener" target="_blank"><span class="mute">LinkedIn</span><span>${esc(pretty(S.profile.linkedin, 'linkedin.com/in/…'))} ↗</span></a>
          <a class="c-row" href="${esc(L.instagram)}" rel="noopener" target="_blank"><span class="mute">Instagram</span><span>${esc(pretty(S.profile.instagram, '@…'))} ↗</span></a>
          <div class="c-row"><span class="mute">Based in</span><span${ed('contact.location')}>${esc(c.location)}</span></div>
          <div class="c-row"><span class="mute">Availability</span><span${ed('contact.availability')}>${esc(c.availability)}</span></div>
        </div>
      </section>`;
  }

  /* ---------- Boot ---------- */
  function render() {
    P.forEach((p, i) => { p.n = String(i + 1).padStart(2, '0'); });
    renderSidebar();
    if (page === 'home') home();
    if (page === 'project') project();
    if (page === 'about') about();
    if (page === 'contact') contact();
    if (window.TYPE) window.TYPE.apply(document, S.type);
  }
  render();
  if (EDIT) window.__render = render;
})();
