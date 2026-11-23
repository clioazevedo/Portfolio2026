/* Clio Azevedo — Portfolio. Vanilla JS, no dependencies. */
(() => {
  const P = window.PROJECTS || [];
  const page = document.body.dataset.page; // home | project | about | contact
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- Placeholder links — replace with the real ones ---------- */
  const LINKS = { linkedin: '#', instagram: '#', email: 'hello@clioazevedo.com' };

  /* ---------- Sidebar (column 1) ---------- */
  function renderSidebar() {
    const cats = ['All', ...new Set(P.map((p) => p.cat))];
    const count = (c) => (c === 'All' ? P.length : P.filter((p) => p.cat === c).length);
    const current = page === 'project' ? 'home' : page;
    const nav = [['home', 'Work', 'index.html'], ['about', 'About', 'about.html'], ['contact', 'Contact', 'contact.html']];

    const controls = page === 'home' ? `
      <div class="ctrl">
        <div class="ctrl-row">
          <div class="seg" role="group" aria-label="View">
            <button type="button" data-view="grid" aria-pressed="true">Grid</button>
            <button type="button" data-view="list" aria-pressed="false">List</button>
          </div>
          <button type="button" class="filter-btn" aria-expanded="false" aria-controls="filters">Filter +</button>
        </div>
        <div class="filters" id="filters" hidden>
          ${cats.map((c, i) => `<button type="button" data-cat="${esc(c)}" aria-pressed="${i === 0}">${esc(c)} <span class="count">${count(c)}</span></button>`).join('')}
        </div>
      </div>` : '';

    $('#side').innerHTML = `
      <a class="brand" href="index.html" aria-label="Clio Azevedo — home">Clio<br>Azevedo</a>
      <p class="tagline">Designer &amp; Art Director based in São Paulo</p>
      ${controls}
      <nav class="nav" aria-label="Main">
        ${nav.map(([k, label, href]) => `<a href="${href}"${k === current ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
      </nav>
      <div class="meta mono">
        <div class="social">
          <a href="${LINKS.linkedin}" rel="noopener" target="_blank">LinkedIn ↗</a>
          <a href="${LINKS.instagram}" rel="noopener" target="_blank">Instagram ↗</a>
        </div>
        <div class="fine"><span>SP—BR</span><time id="clock"></time><span>© 2026</span></div>
      </div>`;

    const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' });
    const tick = () => { const c = $('#clock'); if (c) c.textContent = fmt.format(new Date()); };
    tick(); setInterval(tick, 30000);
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

  function layout(items, pattern = PATTERN) {
    const out = [];
    let row = [], used = 0;
    items.forEach((it, i) => {
      const [span, ratio] = pattern[i % pattern.length];
      const cell = { it, span, ratio, anchor: false };
      out.push(cell); row.push(cell); used += span;
      if (used >= 3) { markAnchor(row); row = []; used = 0; }
    });
    if (row.length) { // close an incomplete last row
      const last = row[row.length - 1];
      last.span += 3 - used;
      last.ratio = last.span === 3 ? '21/9' : '16/10';
      markAnchor(row);
    }
    return out;
  }

  function media(p, k = 0) {
    if (p.cover && k === 0) return `<img src="${esc(p.cover)}" alt="${esc(p.title)}" loading="lazy">`;
    const [a, b] = k % 2 ? [p.colors[1], p.colors[0]] : p.colors;
    return `<div class="ph" style="--a:${a};--b:${b};--r:${(160 + k * 47) % 360}deg" role="img" aria-label="Placeholder image — ${esc(p.title)}"><span>Placeholder ${k + 1}</span></div>`;
  }

  /* ---------- Reveal on scroll ---------- */
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' })
    : null;
  const observe = (root = document) => $$('.reveal', root).forEach((el) => (io ? io.observe(el) : el.classList.add('in')));

  /* ---------- Home ---------- */
  function home() {
    const grid = $('#grid'), list = $('#list');
    const state = { view: 'grid', cat: 'All' };

    const tileHTML = (c) => { const p = c.it; return `
      <a class="tile reveal" href="project.html?p=${p.slug}" style="${sizeStyle(c)}">
        ${media(p)}
        <span class="cap"><span>${p.n} — ${esc(p.title)}</span><span>${p.year}</span></span>
      </a>`; };
    const rowHTML = (p) => `
      <a class="row reveal" href="project.html?p=${p.slug}" data-slug="${p.slug}">
        <span class="mono mute">${p.n}</span>
        <span class="t">${esc(p.title)}</span>
        <span class="mono mute cat">${esc(p.cat)}</span>
        <span class="mono mute yr">${p.year}</span>
      </a>`;

    function render() {
      const items = state.cat === 'All' ? P : P.filter((p) => p.cat === state.cat);
      grid.innerHTML = layout(items).map(tileHTML).join('');
      list.innerHTML = items.map(rowHTML).join('');
      grid.hidden = state.view !== 'grid';
      list.hidden = state.view !== 'list';
      observe(state.view === 'grid' ? grid : list);
    }

    $$('[data-view]').forEach((b) => b.addEventListener('click', () => {
      state.view = b.dataset.view;
      $$('[data-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      render();
    }));
    const fb = $('.filter-btn'), panel = $('#filters');
    fb.addEventListener('click', () => {
      const open = panel.hidden;
      panel.hidden = !open;
      fb.setAttribute('aria-expanded', String(open));
      fb.textContent = open ? 'Filter –' : 'Filter +';
    });
    $$('[data-cat]').forEach((b) => b.addEventListener('click', () => {
      state.cat = b.dataset.cat;
      $$('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      render();
    }));

    // hover preview in list view
    const pv = $('#preview');
    list.addEventListener('mouseover', (e) => {
      const row = e.target.closest('.row'); if (!row) return;
      const p = P.find((x) => x.slug === row.dataset.slug);
      pv.style.aspectRatio = '4/5';
      pv.innerHTML = media(p);
      pv.style.opacity = 1;
    });
    list.addEventListener('mousemove', (e) => { pv.style.transform = `translate(${e.clientX + 28}px, ${e.clientY - 120}px)`; });
    list.addEventListener('mouseleave', () => { pv.style.opacity = 0; });

    render();
  }

  /* ---------- Project page ---------- */
  function project() {
    const slug = new URLSearchParams(location.search).get('p');
    let i = P.findIndex((p) => p.slug === slug); if (i < 0) i = 0;
    const p = P[i], next = P[(i + 1) % P.length];
    document.title = `${p.title} — Clio Azevedo`;

    const imgs = layout(Array.from({ length: 6 }), PATTERN_PROJECT)
      .map((c, k) => `<div class="tile reveal" style="${sizeStyle(c)}">${media(p, k)}</div>`).join('');

    $('#main').innerHTML = `
      <header class="p-head fade">
        <div><p class="mono mute">${p.n} / ${String(P.length).padStart(2, '0')}</p><h1>${esc(p.title)}</h1></div>
        <p class="desc">${esc(p.desc)}</p>
        <dl class="facts mono">
          <div><dt class="mute">Client</dt><dd>${esc(p.client)}</dd></div>
          <div><dt class="mute">Year</dt><dd>${p.year}</dd></div>
          <div><dt class="mute">Role</dt><dd>${esc(p.role)}</dd></div>
          <div><dt class="mute">Deliverables</dt><dd>${esc(p.deliverables)}</dd></div>
        </dl>
      </header>
      <div class="view grid">${imgs}</div>
      <a class="next" href="project.html?p=${next.slug}">
        <span class="mono mute">Next project</span><strong>${esc(next.title)} →</strong>
      </a>`;
    observe($('#main'));
  }

  /* ---------- Boot ---------- */
  renderSidebar();
  if (page === 'home') home();
  if (page === 'project') project();
  if (page === 'about' || page === 'contact') observe();

  // email placeholder on contact page
  $$('[data-email]').forEach((el) => { el.textContent = LINKS.email; el.href = `mailto:${LINKS.email}`; });
  $$('[data-link]').forEach((el) => { el.href = LINKS[el.dataset.link] || '#'; });
})();
