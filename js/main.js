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

  /* one switch with a moon and a sun; the knob's side comes from data-theme, in CSS */
  const themeSwitch = () => `
        <button class="switch" type="button" role="switch" aria-label="Light theme" aria-checked="${theme() === 'light'}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 14.5A9.5 9.5 0 0 1 9.5 3a9.5 9.5 0 1 0 11.5 11.5Z"/></svg>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/></svg>
        </button>`;
  function bindTheme() {
    $('.switch').onclick = (e) => {
      const t = theme() === 'light' ? 'dark' : 'light';
      document.documentElement.dataset.theme = t;
      e.currentTarget.setAttribute('aria-checked', String(t === 'light'));
      try { localStorage.setItem('theme', t); } catch (err) { /* private mode: it just won't be remembered */ }
    };
  }

  /* ---------- Top bar (home, project and about pages, no sidebar) ---------- */
  function renderTop() {
    $('#top').innerHTML = `
      <a class="brand" href="index.html" aria-label="Clio Azevedo — home">Clio Azevedo</a>
      <nav class="nav" aria-label="Main"><a href="about.html">About</a></nav>
      <div class="meta mono">${themeSwitch()}</div>`;
    bindTheme();
  }

  /* ---------- Sidebar (column 1 — contact) ---------- */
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
     The images are laid out in rows of 1, 2 or 3 columns, all tiles of a row
     the same size. A project's "layout" lists its rows in order as
     [columns, number of images], taking the images one after another; it is
     written by the editor's row buttons. Images it doesn't cover are grouped
     automatically: vertical files in pairs (or threes from an index in the
     old "cols3" list), horizontal files one per row.
     Tile shape: a row whose first file is vertical is cut to 4:5; a row whose
     first file is horizontal takes that file's proportions. Orientation is
     read from each file once it loads; until then a file counts as vertical,
     and the page redraws when one turns out horizontal.
     A project with no "layout" of its own follows DEFAULT_LAYOUT (the one
     made for Project One); while editing, its slots not yet filled show as
     placeholders, in place, ready for a drop. */
  const DEFAULT_LAYOUT = [[1, 1], [1, 1], [1, 1], [2, 2], [1, 1], [3, 3]];
  const layoutOf = (p) => p.layout || DEFAULT_LAYOUT;
  /* orientation of every slot: the images, then (while editing, or while
     there are no images) the placeholders left in the layout */
  function slotKinds(p) {
    const imgs = p.images || [];
    const kinds = imgs.map((src) => (isWide(src) ? 'h' : 'v'));
    if (EDIT || !imgs.length) {
      let k = 0;
      for (const [cols, count] of layoutOf(p)) {
        for (let c = 0; c < count; c += 1, k += 1) if (k >= imgs.length) kinds.push(cols === 1 ? 'h' : 'v');
      }
    }
    return kinds;
  }
  const DIMS = new Map(); // src -> [width, height], filled as files load
  let redrawSoon = 0;
  const isWide = (src) => { const d = DIMS.get(src); return d ? d[0] > d[1] : !!vimeoOf(src); };

  /* Vimeo: an image slot may hold a Vimeo link instead of a file. The page
     shows only the video's poster with a play button; Vimeo's player loads
     when it is clicked, so the page stays light. */
  function vimeoOf(src) {
    const m = String(src || '').match(/^https?:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)(?:\/([0-9a-f]+))?(?:[/?#].*)?$/i);
    if (!m) return null;
    const h = m[2] || (String(src).match(/[?&]h=([0-9a-f]+)/i) || [])[1] || '';
    return { id: m[1], h };
  }
  const POSTERS = new Map(); // src -> poster url ('' while loading)
  function loadVimeo(src) {
    if (POSTERS.has(src)) return;
    POSTERS.set(src, '');
    fetch(`https://vimeo.com/api/oembed.json?width=1920&url=${encodeURIComponent(src)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((o) => {
        POSTERS.set(src, o.thumbnail_url || '');
        if (o.width && o.height) DIMS.set(src, [o.width, o.height]);
        if (!redrawSoon) redrawSoon = requestAnimationFrame(() => { redrawSoon = 0; render(); });
      })
      .catch(() => {});
  }
  const PLAYING = new Set(); // clicked: keep the player through redraws
  function vimeoPlayer(src, label) {
    const v = vimeoOf(src);
    const q = new URLSearchParams({ autoplay: '1', dnt: '1', title: '0', byline: '0', portrait: '0' });
    if (v.h) q.set('h', v.h);
    return `<iframe class="vimeo" src="https://player.vimeo.com/video/${v.id}?${q}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(label)}"></iframe>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button.vimeo');
    if (!b) return;
    PLAYING.add(b.dataset.src);
    b.outerHTML = vimeoPlayer(b.dataset.src, b.getAttribute('aria-label'));
  });

  function projectRows(p, kinds) {
    const rows = [];
    let k = 0;
    for (const [cols, count] of p.layout === null ? [] : layoutOf(p)) {
      if (k >= kinds.length) break;
      const c = Math.max(1, Math.min(count, kinds.length - k));
      rows.push({ cols: Math.max(1, Math.min(3, cols)), start: k, count: c });
      k += c;
    }
    const three = new Set(p.cols3 || []);
    while (k < kinds.length) {
      if (kinds[k] === 'h') { rows.push({ cols: 1, start: k, count: 1 }); k += 1; continue; }
      const cols = three.has(k) ? 3 : 2, start = k;
      while (k < kinds.length && k - start < cols && kinds[k] !== 'h') k += 1;
      rows.push({ cols, start, count: k - start });
    }
    return rows;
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
     Videos play on their own, silent and looping, like a GIF; with `still`
     they wait on their first frame (home covers, see playOnHover). */
  const isVideo = (src) => /\.(mp4|webm|mov|m4v)$/i.test(String(src));
  function media(p, k = 0, src = '', eager = false, still = false) {
    if (src && vimeoOf(src)) {
      loadVimeo(src);
      if (PLAYING.has(src)) return vimeoPlayer(src, `Video — ${p.title}`);
      const poster = POSTERS.get(src);
      return `<button type="button" class="vimeo" data-src="${esc(src)}"${poster ? ` style="background-image:url('${esc(poster)}')"` : ''} aria-label="Play video — ${esc(p.title)}"><span class="vimeo-play" aria-hidden="true"></span></button>`;
    }
    if (src && isVideo(src)) return `<video src="${esc(src)}" ${still ? 'preload="auto"' : 'autoplay preload="metadata"'} muted loop playsinline aria-label="${esc(p.title)}"></video>`;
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

  /* With a mouse, a video cover plays only while the pointer (or keyboard focus)
     is on it, then goes back to its first frame. On phones and tablets the covers
     play on their own (see playOnTouch). Some Android phones claim to have hover, so the
     pointer type is checked too. */
  const HOVER = window.matchMedia('(hover: hover) and (pointer: fine)');
  function playOnHover(grid) {
    const on = (e) => {
      const tile = HOVER.matches && e.target.closest('.tile');
      const v = tile && !tile.contains(e.relatedTarget) && $('video', tile);
      if (v) v.play().catch(() => { /* interrupted by a quick pause */ });
    };
    const off = (e) => {
      const tile = HOVER.matches && e.target.closest('.tile');
      const v = tile && !tile.contains(e.relatedTarget) && $('video', tile);
      if (v) { v.pause(); v.currentTime = 0; }
    };
    grid.addEventListener('mouseover', on);
    grid.addEventListener('mouseout', off);
    grid.addEventListener('focusin', on);
    grid.addEventListener('focusout', off);
  }

  /* Phones may block videos from starting by themselves (iPhone in Low Power Mode shows a
     play button instead). When that happens the cover becomes an animated image, which is
     never blocked: tools/publish.mjs makes one (.webp) next to each video cover. */
  function playOnTouch(grid) {
    if (HOVER.matches) return;
    $$('.tile > video', grid).forEach((v) => {
      v.muted = true;
      v.play().catch((err) => {
        if (err.name !== 'NotAllowedError' || !v.isConnected) return;
        const img = new Image();
        img.alt = v.getAttribute('aria-label') || '';
        img.onload = () => { if (v.isConnected) v.replaceWith(img); }; // no such file (local editor): the video stays
        img.src = v.getAttribute('src').replace(/\.\w+$/, '.webp');
      });
    });
  }

  function home() {
    const cols = Array.from({ length: homeCols() }, () => ({ h: 0, html: '' }));
    P.forEach((p, i) => {
      const ratio = HOME_RATIOS[i % HOME_RATIOS.length];
      const [w, h] = ratio.split('/').map(Number);
      const col = cols.reduce((m, c) => (c.h < m.h - 1e-6 ? c : m), cols[0]);
      col.h += h / w;
      col.html += `
      <a class="tile" href="project.html?p=${encodeURIComponent(p.slug)}" style="aspect-ratio:${ratio}"${hook('data-drop', `cover:${i}`)}>
        ${media(p, 0, p.cover, false, HOVER.matches)}
        <span class="cap"><span>${esc(p.title)}</span><span>${esc(p.year)}</span></span>
      </a>`;
    });
    $('#grid').innerHTML = cols.map((c) => `<div class="m-col">${c.html}</div>`).join('');
    playOnTouch($('#grid'));

    if (!homeBound) { // redraw when the number of columns changes
      homeBound = true;
      playOnHover($('#grid'));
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
    const kinds = slotKinds(p);
    const real = projectRows(p, kinds); // the images and the layout's empty slots
    const extra = EDIT ? ['v', 'v'] : []; // while editing, one empty row at the end
    const rows = [...real, ...projectRows({ layout: null }, extra).map((r) => ({ ...r, start: r.start + kinds.length }))];
    const tiles = rows.map(({ cols, start, count }, r) => {
      const first = kinds[start], d = DIMS.get(imgs[start]);
      const ratio = first === 'h' ? (d ? `${d[0]}/${d[1]}` : '16/9') : (cols === 1 && d ? `${d[0]}/${d[1]}` : '4/5');
      const cells = [];
      for (let k = start; k < start + count; k += 1) {
        cells.push(`<div class="tile"${hook('data-drop', `img:${i}:${k}`)}>${media(p, k, imgs[k], true)}</div>`);
      }
      // while editing, empty slots of a real row take a file at that point
      if (EDIT && r < real.length) {
        for (let c = count; c < cols; c += 1) {
          cells.push(`<div class="tile"${hook('data-drop', `ins:${i}:${start + count}:${r}`)}>${media(p, start + c)}</div>`);
        }
      }
      return `<div class="prow" style="--cols:${cols};--ratio:${ratio}"${r < real.length ? hook('data-row', `${i}:${r}:${cols}:${real.length}`) : ''}>${cells.join('')}</div>`;
    }).join('');

    $('#main').innerHTML = `
      <header class="p-head">
        <div><p class="mono mute">${p.n} / ${String(P.length).padStart(2, '0')}</p><h1${ed(`projects.${i}.title`)}>${esc(p.title)}</h1></div>
        <p class="desc"${ed(`projects.${i}.desc`)}>${esc(p.desc)}</p>
        <dl class="facts mono">
          <div><dt class="mute">Client</dt><dd${ed(`projects.${i}.client`)}>${esc(p.client)}</dd></div>
          <div><dt class="mute">Year</dt><dd${ed(`projects.${i}.year`)}>${esc(p.year)}</dd></div>
          <div><dt class="mute">Role</dt><dd${ed(`projects.${i}.role`)}>${esc(p.role)}</dd></div>
          <div><dt class="mute">With</dt><dd${ed(`projects.${i}.deliverables`)}>${esc(p.deliverables)}</dd></div>
        </dl>
      </header>
      <div class="view pgrid"${hook('data-add', `images:${i}`)}>${tiles}</div>
      <footer class="foot">
        <nav class="foot-nav" aria-label="Projects">
          <a href="index.html">Index <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 10l6 6M3 10h14a4 4 0 0 1 4 4v5"/></svg></a>
          <a href="project.html?p=${encodeURIComponent(next.slug)}" aria-label="Next project: ${esc(next.title)}">Next <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4 6 6-6 6M21 10H7a4 4 0 0 0-4 4v5"/></svg></a>
        </nav>
        <div class="foot-legal"><span>All rights reserved</span><span>Clio Azevedo</span><span>2026</span></div>
      </footer>`;
    watchTiles($('#main'));
  }

  /* ---------- About ---------- */
  function about() {
    const a = S.about, L = links();
    // name on the left, year on the right
    const li = (key) => a[key].map((r, i) => `<li><span class="name"${ed(`about.${key}.${i}.name`)}>${esc(r.name)}</span><span class="year"${ed(`about.${key}.${i}.year`)}>${esc(r.year)}</span></li>`).join('');
    const portrait = a.portrait
      ? `<img src="${esc(a.portrait)}" alt="Clio Azevedo">`
      : `<div class="ph" style="--a:#E7DCC8;--b:#1b1814;--r:170deg" role="img" aria-label="Portrait placeholder"><span>Portrait</span></div>`;

    $('#main').innerHTML = `
      <div class="about-img tile"${hook('data-drop', 'portrait')}>${portrait}</div>
      <section class="about-text">
        <p class="mono mute">About</p>
        <p class="lead"${ed('about.lead')}${hook('data-multi', '')}>${esc(a.lead)}</p>
        <p class="body"${ed('about.body')}${hook('data-multi', '')}>${esc(a.body)}</p>
        <div class="details">
          <div class="group"><p class="g-title mono">Experience</p><ul class="panel mono"${hook('data-list', 'services')}>${li('services')}</ul></div>
          <div class="group"><p class="g-title mono">Recognition</p><ul class="panel mono"${hook('data-list', 'recognition')}>${li('recognition')}</ul></div>
          <div class="group"><p class="g-title mono">Contact</p><ul class="panel mono">
            <li><a href="mailto:${esc(L.email)}">${esc(L.email)}</a></li>
            <li><a href="${esc(L.linkedin)}" rel="noopener" target="_blank">LinkedIn ↗</a></li>
            ${S.profile.instagram ? `<li><a href="${esc(L.instagram)}" rel="noopener" target="_blank">Instagram ↗</a></li>` : ''}
          </ul></div>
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
          ${S.profile.instagram ? `<a class="c-row" href="${esc(L.instagram)}" rel="noopener" target="_blank"><span class="mute">Instagram</span><span><span${ed('profile.instagram')}${hook('data-short')}>${esc(pretty(S.profile.instagram, '@…'))}</span> ↗</span></a>` : ''}
          <div class="c-row"><span class="mute">Based in</span><span${ed('contact.location')}>${esc(c.location)}</span></div>
          <div class="c-row"><span class="mute">Availability</span><span${ed('contact.availability')}>${esc(c.availability)}</span></div>
        </div>
      </section>`;
  }

  /* ---------- Boot ---------- */
  function render() {
    P.forEach((p, i) => { p.n = String(i + 1).padStart(2, '0'); });
    if (page === 'home' || page === 'project' || page === 'about') renderTop(); else renderSidebar();
    if (page === 'home') home();
    if (page === 'project') project();
    if (page === 'about') about();
    if (page === 'contact') contact();
    if (window.__decorate) window.__decorate();
  }
  render();
  if (EDIT) {
    window.__render = render;
    /* the rows of project i as drawn now, for the editor's row buttons */
    window.__rows = (i) => projectRows(P[i], slotKinds(P[i]));
  }
})();
