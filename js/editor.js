/* Edit mode — canvas editor.
   The real site runs inside a frame (srcdoc iframe, same origin). edit-overlay.js
   inside the frame lets you click texts to edit them and drop images on tiles;
   this file runs the layers panel, the properties panel and Save.

   State is a copy of window.SITE. "Save" downloads it as portfolio-edits.json;
   tools/apply-edits.mjs then writes it into js/content.js and assets/. */
(() => {
  'use strict';

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const state = clone(window.SITE);
  if (!state.type || typeof state.type !== 'object') state.type = {};
  const TYPE = window.TYPE;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const frame = $('#frame'), wrap = $('#frame-wrap'), canvas = $('#canvas');
  const label = $('#frame-label'), left = $('#panel-left'), insp = $('#inspector');
  const statusEl = $('#status'), picker = $('#picker');

  /* what the canvas is showing */
  const view = { page: 'home', slug: null, sel: null, role: null, typeOpen: false, device: 'desktop', zoom: 'fit', z: 1, preview: false };
  const DEVICES = {
    desktop: { w: 1440, name: 'Desktop' },
    tablet: { w: 820, h: 1112, name: 'Tablet' },
    mobile: { w: 390, h: 844, name: 'Mobile' }
  };

  const PALETTE = [
    ['#D7261E', '#1A0B09'], ['#E8B923', '#2A2108'], ['#2B4EFF', '#070B22'], ['#E7DCC8', '#2B261D'],
    ['#1F6B4F', '#07150F'], ['#F2A6B8', '#2A1217'], ['#E8622C', '#220D05'], ['#8C8C86', '#141413']
  ];
  const DEFAULT_CATS = ['Art Direction', 'Branding'];
  const MAX_SIDE = 2400;     // longest side of uploaded images, in px
  const JPEG_QUALITY = 0.88;
  const FONTS = 'https://fonts.googleapis.com/css2?family=DM+Mono:wght@400&family=Instrument+Sans:wght@400;500&family=Sofia+Sans+Condensed:wght@300;400&display=swap';

  /* ---------- helpers ---------- */
  const setAt = (path, v) => {
    const ks = path.split('.'); const last = ks.pop();
    ks.reduce((o, k) => o[k], state)[last] = v;
  };
  const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
  const uniqueSlug = (base) => {
    const used = new Set(state.projects.map((p) => p.slug));
    const b = slugify(base); let s = b, n = 2;
    while (used.has(s)) s = `${b}-${n++}`;
    return s;
  };
  const mb = () => (JSON.stringify(state).length / 1048576).toFixed(1);
  const projIndex = (slug) => state.projects.findIndex((p) => p.slug === slug);

  /* index of the project the properties panel is about (-1 = none) */
  function curIndex() {
    if (view.page === 'project') return projIndex(view.slug);
    if (view.page === 'home' && view.sel) {
      const m = view.sel.match(/^project:(\d+)$/);
      if (m && +m[1] < state.projects.length) return +m[1];
    }
    return -1;
  }

  /* ---------- status ---------- */
  let dirty = false;
  const setStatus = (msg, kind = '') => { statusEl.textContent = msg; statusEl.dataset.kind = kind; };
  const markDirty = (withSize = false) => {
    dirty = true;
    setStatus(withSize ? `Unsaved changes · ${mb()} MB` : 'Unsaved changes', 'dirty');
  };
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- images ---------- */
  const readFile = (file) => new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file);
  });
  const loadImg = (src) => new Promise((res, rej) => {
    const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('could not decode')); im.src = src;
  });

  async function processImage(file) {
    const raw = await readFile(file);
    if (file.type === 'image/svg+xml') return raw;
    const im = await loadImg(raw);
    const s = Math.min(1, MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
    const w = Math.round(im.naturalWidth * s), h = Math.round(im.naturalHeight * s);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#0E0E0D'; g.fillRect(0, 0, w, h);   // transparent PNGs sit on the site background
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, w, h);
    return c.toDataURL('image/jpeg', JPEG_QUALITY);
  }

  /* spec: cover:i · images:i (append) · img:i:k (replace / insert) · portrait */
  async function handleDrop(spec, fileList) {
    const files = [...fileList].filter((f) => f.type.startsWith('image/'));
    if (!files.length) { setStatus('Only image files are accepted', 'warn'); return; }
    setStatus(`Processing ${files.length} image${files.length > 1 ? 's' : ''}…`, 'busy');
    try {
      const urls = [];
      for (const f of files) urls.push(await processImage(f));
      const [kind, a, b] = spec.split(':'); const i = +a, k = +b;
      if (kind === 'cover') state.projects[i].cover = urls[0];
      else if (kind === 'images') state.projects[i].images.push(...urls);
      else if (kind === 'img') {
        const im = state.projects[i].images;
        if (k < im.length) { im[k] = urls[0]; im.splice(k + 1, 0, ...urls.slice(1)); } else im.push(...urls);
      } else if (kind === 'portrait') state.about.portrait = urls[0];
      renderInspector(); refreshCanvas(); markDirty(true);
    } catch (e) {
      setStatus(`Could not read an image (${e.message})`, 'warn');
    }
  }

  function pick(spec) {
    picker.multiple = /^(images|img)/.test(spec);
    picker.onchange = () => { const f = picker.files; if (f && f.length) handleDrop(spec, f); picker.value = ''; };
    picker.click();
  }

  /* ---------- the frame (real site, same origin) ---------- */
  function frameHTML() {
    const main = view.page === 'home'
      ? '<main class="main" id="main"><div class="view grid" id="grid"></div><div class="view list" id="list" hidden></div></main>'
      : '<main class="main" id="main"></main>';
    const extra = view.page === 'home' ? '<div class="preview" id="preview" aria-hidden="true"></div>' : '';
    return `<!doctype html><html lang="en" class="js"><head><meta charset="utf-8">
<base href="${esc(document.baseURI)}"><meta name="viewport" content="width=device-width, initial-scale=1">
<link href="${FONTS}" rel="stylesheet"><link rel="stylesheet" href="css/style.css">
<script>try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}<\/script></head>
<body data-page="${view.page}"><div class="layout"><aside class="side" id="side"></aside>${main}</div>${extra}
<script>window.SITE = parent.EDITOR.state; window.__EDIT__ = parent.EDITOR;<\/script>
<script src="js/type.js"><\/script><script src="js/main.js"><\/script><script src="js/edit-overlay.js"><\/script></body></html>`;
  }

  const frameWin = () => frame.contentWindow;
  function loadFrame() { frame.srcdoc = frameHTML(); }
  frame.addEventListener('load', () => { setEditOff(view.preview); layoutFrame(); refreshType(); });

  function setEditOff(on) {
    const d = frame.contentDocument;
    if (d && d.body) d.body.classList.toggle('edit-off', !!on);
  }
  function refreshCanvas() {
    const w = frameWin();
    if (w && w.__render) { w.__render(); if (w.__applySelection) w.__applySelection(); }
  }
  let refreshTimer;
  const scheduleRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refreshCanvas, 120); };
  function applySelection() { const w = frameWin(); if (w && w.__applySelection) w.__applySelection(); }

  function pageName() {
    if (view.page === 'home') return 'Work';
    if (view.page === 'about') return 'About';
    if (view.page === 'contact') return 'Contact';
    const p = state.projects[projIndex(view.slug)];
    return p ? p.title || 'Untitled' : 'Project';
  }
  function updateLabel() {
    const dev = DEVICES[view.device];
    label.textContent = `${pageName()} · ${dev.name} ${dev.w}px`;
  }

  function layoutFrame() {
    const dev = DEVICES[view.device];
    const cw = Math.max(200, canvas.clientWidth - 64);
    const ch = Math.max(200, canvas.clientHeight - 18 - 24 - 32);
    let z, h;
    if (view.device === 'desktop') {
      z = view.zoom === 'fit' ? Math.min(1, cw / dev.w) : view.zoom;
      z = Math.min(2, Math.max(0.25, z));
      h = Math.max(480, Math.floor(ch / z));
    } else {
      h = dev.h;
      z = view.zoom === 'fit' ? Math.min(1, cw / dev.w, ch / h) : view.zoom;
      z = Math.min(2, Math.max(0.25, z));
    }
    view.z = z;
    frame.style.width = `${dev.w}px`;
    frame.style.height = `${h}px`;
    frame.style.transform = `scale(${z})`;
    wrap.style.width = `${Math.round(dev.w * z)}px`;
    wrap.style.height = `${Math.round(h * z)}px`;
    $('#zval').textContent = `${Math.round(z * 100)}%`;
    updateLabel();
  }

  /* ---------- navigation ---------- */
  function go(page, slug = null, sel = null) {
    view.page = page; view.slug = slug; view.sel = sel; view.role = null;
    renderPanel(); renderInspector(); updateLabel(); loadFrame();
    insp.scrollTop = 0;
  }

  function select(sel) {
    sel = sel || null;
    if (view.sel === sel) return;
    view.sel = sel;
    renderInspector(); applySelection();
  }
  function selectImage(i, k) {
    const slug = state.projects[i].slug;
    const sel = `image:${i}:${k}`;
    if (view.page !== 'project' || view.slug !== slug) { go('project', slug, sel); return; }
    select(sel);
    const el = frame.contentDocument && frame.contentDocument.querySelector(`[data-sel="${sel}"]`);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /* ---------- text typed on the canvas ---------- */
  function setText(path, value) {
    setAt(path, value);
    markDirty();
    const inp = insp.querySelector(`[data-bind="${path}"]`);
    if (inp && inp !== document.activeElement) inp.value = value;
    const m = path.match(/^projects\.(\d+)\.title$/);
    if (m) {
      const i = +m[1];
      const name = left.querySelector(`.proj[data-i="${i}"] .name`);
      if (name) name.textContent = value || 'Untitled';
      const h = insp.querySelector('.insp-top h2');
      if (h && curIndex() === i) h.textContent = value || 'Untitled';
      updateLabel();
    }
  }

  /* ---------- project actions ---------- */
  function moveProject(i, d) {
    const ps = state.projects, j = i + d;
    if (j < 0 || j >= ps.length) return;
    reorder(i, j);
  }
  function reorder(from, to) {
    const ps = state.projects;
    if (from === to || from < 0 || to < 0 || from >= ps.length || to >= ps.length) return;
    const selSlug = view.page === 'home' && /^project:\d+$/.test(view.sel || '') ? ps[+view.sel.split(':')[1]].slug : null;
    const [it] = ps.splice(from, 1);
    ps.splice(to, 0, it);
    if (selSlug) view.sel = `project:${projIndex(selSlug)}`;
    renderPanel(); renderInspector(); refreshCanvas(); markDirty();
  }
  function deleteProject(i) {
    const p = state.projects[i];
    if (!confirm(`Delete "${p.title || 'Untitled'}"? Its images are removed from the site when you save.`)) return;
    const wasOpen = view.page === 'project' && view.slug === p.slug;
    state.projects.splice(i, 1);
    markDirty();
    if (wasOpen) { go('home'); return; }
    view.sel = null;
    renderPanel(); renderInspector(); refreshCanvas();
  }
  function addProject() {
    const ps = state.projects;
    ps.push({
      slug: uniqueSlug('new-project'), title: 'New project', cat: 'Art Direction', year: String(new Date().getFullYear()),
      colors: PALETTE[ps.length % PALETTE.length], client: '', role: '', deliverables: '', desc: '', cover: '', images: []
    });
    markDirty();
    go('project', ps[ps.length - 1].slug);
    const t = insp.querySelector('[data-bind$=".title"]');
    if (t) { t.focus(); t.select(); }
  }
  function clearSlot(spec) {
    const [kind, a] = spec.split(':');
    if (kind === 'cover') state.projects[+a].cover = '';
    else if (kind === 'portrait') state.about.portrait = '';
    renderInspector(); refreshCanvas(); markDirty();
  }
  function act(a, ds) {
    const ps = state.projects, i = +ds.i, k = +ds.k;
    if (a === 'up' || a === 'down') moveProject(i, a === 'up' ? -1 : 1);
    else if (a === 'del') deleteProject(i);
    else if (a === 'add') addProject();
    else if (a === 'clear') clearSlot(ds.spec);
    else if (a === 'type-reset') typeReset(ds.role);
    else if (a === 'type-reset-all') typeReset(null);
    else if (a === 'img-left' || a === 'img-right') {
      const j = a === 'img-left' ? k - 1 : k + 1, im = ps[i].images;
      if (j < 0 || j >= im.length) return;
      [im[k], im[j]] = [im[j], im[k]];
      if (view.sel === `image:${i}:${k}`) view.sel = `image:${i}:${j}`;
      renderInspector(); refreshCanvas(); markDirty();
    } else if (a === 'img-del') {
      ps[i].images.splice(k, 1);
      if ((view.sel || '').startsWith(`image:${i}:`)) view.sel = null;
      renderInspector(); refreshCanvas(); markDirty();
    }
  }

  /* ---------- left panel: pages + projects ---------- */
  function renderPanel() {
    const ps = state.projects;
    left.innerHTML = `
      <div class="p-group">
        <p class="p-label mono"><span>Pages</span></p>
        <ul>
          <li><div class="row ${view.page === 'home' ? 'on' : ''}" role="button" tabindex="0" data-go="home"><i class="ico"></i><span class="name">Work</span></div></li>
          <li><div class="row ${view.page === 'about' ? 'on' : ''}" role="button" tabindex="0" data-go="about"><i class="ico"></i><span class="name">About</span></div></li>
          <li><div class="row ${view.page === 'contact' ? 'on' : ''}" role="button" tabindex="0" data-go="contact"><i class="ico"></i><span class="name">Contact</span></div></li>
        </ul>
      </div>
      <div class="p-group">
        <p class="p-label mono"><span>Projects · ${ps.length}</span><button type="button" class="icon-btn" data-action="add" title="Add project" aria-label="Add project">+</button></p>
        <ul>
          ${ps.map((p, i) => `
            <li><div class="row proj ${view.page === 'project' && view.slug === p.slug ? 'on' : ''}" role="button" tabindex="0" draggable="true" data-go="project" data-slug="${esc(p.slug)}" data-i="${i}">
              <span class="num mono">${String(i + 1).padStart(2, '0')}</span>
              <span class="name">${esc(p.title || 'Untitled')}</span>
              <span class="row-tools">
                <button type="button" class="icon-btn" data-action="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
                <button type="button" class="icon-btn" data-action="down" data-i="${i}" ${i === ps.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
              </span>
            </div></li>`).join('')}
        </ul>
      </div>
      <div class="p-foot mono">
        <a href="index.html" target="_blank" rel="noopener">Open site ↗</a>
        <button type="button" id="discard">Discard changes</button>
      </div>`;
  }

  left.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (b) { if (!b.disabled) act(b.dataset.action, b.dataset); return; }
    if (e.target.closest('#discard')) {
      if (!dirty || confirm('Discard all unsaved changes?')) { dirty = false; location.reload(); }
      return;
    }
    const r = e.target.closest('[data-go]');
    if (!r) return;
    if (r.dataset.go === 'project') go('project', r.dataset.slug); else go(r.dataset.go);
  });
  left.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-go]')) { e.preventDefault(); e.target.click(); }
  });

  let dragFrom = null;
  left.addEventListener('dragstart', (e) => {
    const r = e.target.closest('.proj'); if (!r) return;
    dragFrom = +r.dataset.i;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(dragFrom));
  });
  left.addEventListener('dragover', (e) => {
    const r = e.target.closest('.proj'); if (!r || dragFrom == null) return;
    e.preventDefault();
    $$('.row.over', left).forEach((x) => x.classList.remove('over'));
    r.classList.add('over');
  });
  left.addEventListener('drop', (e) => {
    const r = e.target.closest('.proj'); if (!r || dragFrom == null) return;
    e.preventDefault();
    const from = dragFrom; dragFrom = null;
    reorder(from, +r.dataset.i);
  });
  left.addEventListener('dragend', () => { dragFrom = null; $$('.row.over', left).forEach((x) => x.classList.remove('over')); });

  /* ---------- right panel: properties ---------- */
  const field = (lab, path, val, o = {}) => `
    <label class="f">
      <span class="mono">${lab}</span>
      ${o.tag === 'textarea'
        ? `<textarea data-bind="${path}" rows="${o.rows || 3}">${esc(val)}</textarea>`
        : `<input type="text" data-bind="${path}" value="${esc(val)}"${o.list ? ` list="${o.list}"` : ''}${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}>`}
    </label>`;

  const slot = (spec, src, colors, ratio) => `
    <div class="slot ${src ? 'filled' : ''}" data-drop="${spec}" style="aspect-ratio:${ratio}">
      ${src ? `<img src="${esc(src)}" alt="">` : `<span class="ph" style="--a:${colors[0]};--b:${colors[1]};--r:160deg"></span>`}
      <button type="button" class="slot-btn mono" data-pick="${spec}">${src ? 'Replace' : 'Upload image'}</button>
    </div>
    ${src ? `<button type="button" class="btn mini" data-action="clear" data-spec="${spec}">Remove</button>` : ''}`;

  const profileSection = () => `
    <section class="sec">
      <h3 class="mono">Profile <span>sidebar &amp; links</span></h3>
      ${field('Tagline', 'profile.tagline', state.profile.tagline)}
      ${field('Email', 'profile.email', state.profile.email)}
      ${field('LinkedIn link', 'profile.linkedin', state.profile.linkedin, { ph: 'linkedin.com/in/your-name' })}
      ${field('Instagram link', 'profile.instagram', state.profile.instagram, { ph: 'instagram.com/your-handle' })}
    </section>`;

  function projectInspector(i) {
    const p = state.projects[i], n = state.projects.length;
    const cats = [...new Set([...DEFAULT_CATS, ...state.projects.map((x) => x.cat).filter(Boolean)])];
    return `
      <div class="insp-top">
        <div><p class="mono mute">Project ${String(i + 1).padStart(2, '0')}</p><h2>${esc(p.title || 'Untitled')}</h2></div>
        <div class="tools">
          <button type="button" class="icon-btn" data-action="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="Move earlier" aria-label="Move earlier">↑</button>
          <button type="button" class="icon-btn" data-action="down" data-i="${i}" ${i === n - 1 ? 'disabled' : ''} title="Move later" aria-label="Move later">↓</button>
          <button type="button" class="icon-btn danger" data-action="del" data-i="${i}" title="Delete project" aria-label="Delete project">Delete</button>
        </div>
      </div>
      <datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <section class="sec">
        <h3 class="mono">Content <span>also editable on the canvas</span></h3>
        ${field('Title', `projects.${i}.title`, p.title)}
        <div class="row2">${field('Year', `projects.${i}.year`, p.year)}${field('Category', `projects.${i}.cat`, p.cat, { list: 'cats' })}</div>
        <div class="row2">${field('Client', `projects.${i}.client`, p.client)}${field('Role', `projects.${i}.role`, p.role)}</div>
        ${field('Deliverables', `projects.${i}.deliverables`, p.deliverables)}
        ${field('Description', `projects.${i}.desc`, p.desc, { tag: 'textarea', rows: 5 })}
      </section>
      <section class="sec">
        <h3 class="mono">Cover <span>home grid</span></h3>
        ${slot(`cover:${i}`, p.cover, p.colors, '4/3')}
        <p class="hint">Cropped to fit the grid. Drop a file on the tile in the canvas, or here.</p>
      </section>
      <section class="sec">
        <h3 class="mono">Images <span>${p.images.length} · project page</span></h3>
        <div class="thumbs" data-drop="images:${i}">
          ${p.images.map((src, k) => `
            <div class="thumb ${view.sel === `image:${i}:${k}` ? 'sel' : ''}" data-i="${i}" data-k="${k}">
              <img src="${esc(src)}" alt="">
              <span class="idx mono">${k + 1}</span>
              <div class="t-tools">
                <button type="button" class="icon-btn" data-action="img-left" data-i="${i}" data-k="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Move earlier">←</button>
                <button type="button" class="icon-btn" data-action="img-right" data-i="${i}" data-k="${k}" ${k === p.images.length - 1 ? 'disabled' : ''} aria-label="Move later">→</button>
                <button type="button" class="icon-btn" data-action="img-del" data-i="${i}" data-k="${k}" aria-label="Remove image">×</button>
              </div>
            </div>`).join('')}
          <button type="button" class="thumb add mono" data-pick="images:${i}">+ Add</button>
        </div>
        <p class="hint">${p.images.length
          ? 'Shown in this order on the project page. Click one to find it on the canvas.'
          : 'No images yet: the project page shows 6 placeholders. Drop several files at once.'}</p>
      </section>`;
  }

  const homeInspector = () => `
    <div class="insp-top"><div><p class="mono mute">Page</p><h2>Work</h2></div></div>
    <p class="insp-empty">Click a project tile to edit it. Drop an image file on a tile to set its cover, or double-click a tile to pick one.</p>
    ${profileSection()}`;

  const aboutInspector = () => {
    const a = state.about;
    return `
      <div class="insp-top"><div><p class="mono mute">Page</p><h2>About</h2></div></div>
      <section class="sec">
        <h3 class="mono">Portrait</h3>
        ${slot('portrait', a.portrait, ['#E7DCC8', '#1b1814'], '3/4')}
      </section>
      <section class="sec">
        <h3 class="mono">Text <span>also editable on the canvas</span></h3>
        ${field('Intro statement', 'about.lead', a.lead, { tag: 'textarea', rows: 4 })}
        ${field('Paragraph', 'about.body', a.body, { tag: 'textarea', rows: 4 })}
      </section>
      <section class="sec">
        <h3 class="mono">Lists</h3>
        <label class="f"><span class="mono">Services · one per line</span><textarea data-list="about.services" rows="4">${esc(a.services.join('\n'))}</textarea></label>
        <label class="f"><span class="mono">Selected clients · one per line</span><textarea data-list="about.clients" rows="4">${esc(a.clients.join('\n'))}</textarea></label>
        <label class="f"><span class="mono">Recognition · “Name | Year”</span><textarea data-rec rows="4">${esc(a.recognition.map((r) => `${r.name} | ${r.year}`).join('\n'))}</textarea></label>
      </section>`;
  };

  const contactInspector = () => `
    <div class="insp-top"><div><p class="mono mute">Page</p><h2>Contact</h2></div></div>
    <section class="sec">
      <h3 class="mono">Text <span>also editable on the canvas</span></h3>
      ${field('Based in', 'contact.location', state.contact.location)}
      ${field('Availability', 'contact.availability', state.contact.availability)}
    </section>
    ${profileSection()}`;

  /* ---------- text styles: font + size per kind of text ---------- */
  const typeRoles = () => ({
    here: TYPE.ROLES.filter((r) => r.group !== 'side' && (!r.pages || r.pages.includes(view.page))),
    side: TYPE.ROLES.filter((r) => r.group === 'side' && (!r.pages || r.pages.includes(view.page)))
  });
  /* the role's default size (px) in the frame at the current device width */
  function defaultPx(r) {
    const d = frame.contentDocument;
    const el = d && d.body && d.querySelector(r.sel);
    if (!el) return 0;
    const px = parseFloat(d.defaultView.getComputedStyle(el).fontSize);
    const k = (state.type[r.key] && state.type[r.key].k) || 1;
    return px > 0 ? px / k : 0;
  }
  const isModified = (key) => !!state.type[key];
  function typeRow(r) {
    const st = state.type[r.key] || {};
    const def = defaultPx(r);
    const font = st.font || r.font;
    return `
      <div class="trow ${view.role === r.key ? 'on' : ''} ${isModified(r.key) ? 'mod' : ''}" data-role="${r.key}">
        <span class="mono tl">${esc(r.label)}</span>
        <select data-tfont="${r.key}" aria-label="${esc(r.label)} font">
          ${Object.entries(TYPE.FONTS).map(([k, f]) => `<option value="${k}" ${k === font ? 'selected' : ''}>${esc(f.label)}${k === r.font ? ' (default)' : ''}</option>`).join('')}
        </select>
        <input type="number" data-tsize="${r.key}" data-def="${def}" min="6" max="400" step="1" aria-label="${esc(r.label)} size in px"
          value="${def ? Math.round(def * (st.k || 1)) : ''}" ${def ? '' : 'disabled'}>
        <span class="mono px">px</span>
        <button type="button" class="icon-btn treset" data-action="type-reset" data-role="${r.key}" title="Back to default" aria-label="Reset ${esc(r.label)}">↺</button>
      </div>`;
  }
  function typeSection() {
    const { here, side } = typeRoles();
    const n = Object.keys(state.type).length;
    return `
      <details class="sec" id="type-sec" ${view.typeOpen ? 'open' : ''}>
        <summary class="mono">Text styles <span>${n ? `${n} changed` : 'font &amp; size'}</span></summary>
        <p class="hint">Applies to every text of that kind on the site. Click a text on the canvas to find its style here.</p>
        ${here.length ? `<p class="mono sub">This page</p>${here.map(typeRow).join('')}` : ''}
        <p class="mono sub">Sidebar</p>${side.map(typeRow).join('')}
        <button type="button" class="btn mini" data-action="type-reset-all" id="type-reset-all" ${n ? '' : 'hidden'}>Reset all text styles</button>
      </details>`;
  }
  function refreshType() {
    const w = $('#type-wrap');
    if (w) w.innerHTML = typeSection();
  }
  function applyTypeToFrame() {
    const d = frame.contentDocument;
    if (d && d.head) TYPE.apply(d, state.type);
  }
  function selectRole(role) {
    role = role || null;
    if (view.role === role) return;
    view.role = role;
    $$('.trow', insp).forEach((r) => r.classList.toggle('on', r.dataset.role === role));
    if (role) {
      const d = $('#type-sec', insp);
      if (d && !d.open) { d.open = true; view.typeOpen = true; }
      const row = insp.querySelector(`.trow[data-role="${role}"]`);
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    }
  }
  function typeInput(t) {
    const key = t.dataset.tfont || t.dataset.tsize;
    const r = TYPE.BY_KEY[key]; if (!r) return;
    const e = state.type[key] || (state.type[key] = {});
    if (t.dataset.tfont) {
      if (t.value === r.font || !TYPE.FONTS[t.value]) delete e.font; else e.font = t.value;
    } else {
      const px = parseFloat(t.value), def = parseFloat(t.dataset.def);
      if (!(px > 0) || !(def > 0)) { if (!e.font && !e.k) delete state.type[key]; return; }
      const k = TYPE.clampK(Math.min(400, Math.max(6, px)) / def);
      if (Math.abs(k - 1) < 0.005) delete e.k; else e.k = k;
    }
    if (!e.font && !e.k) delete state.type[key];
    applyTypeToFrame();
    const row = t.closest('.trow'); if (row) row.classList.toggle('mod', isModified(key));
    const h = $('#type-sec summary span', insp);
    const n = Object.keys(state.type).length;
    if (h) h.textContent = n ? `${n} changed` : 'font & size';
    const all = $('#type-reset-all', insp); if (all) all.hidden = !n;
    markDirty();
  }
  function typeReset(key) {
    if (key) delete state.type[key]; else state.type = {};
    applyTypeToFrame(); refreshType(); markDirty();
  }

  function renderInspector() {
    const y = insp.scrollTop;
    const i = curIndex();
    let html = '';
    if (view.page === 'home') html = i >= 0 ? projectInspector(i) : homeInspector();
    else if (view.page === 'project') html = i >= 0 ? projectInspector(i) : '<p class="insp-empty">Project not found.</p>';
    else if (view.page === 'about') html = aboutInspector();
    else html = contactInspector();
    insp.innerHTML = `${html}<div id="type-wrap">${typeSection()}</div>`;
    insp.scrollTop = y;
  }

  insp.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.tfont || t.dataset.tsize) { typeInput(t); return; }
    if (t.dataset.bind) {
      setAt(t.dataset.bind, t.value);
      const m = t.dataset.bind.match(/^projects\.(\d+)\.title$/);
      if (m) {
        const name = left.querySelector(`.proj[data-i="${m[1]}"] .name`);
        if (name) name.textContent = t.value || 'Untitled';
        const h = insp.querySelector('.insp-top h2'); if (h) h.textContent = t.value || 'Untitled';
        updateLabel();
      }
    } else if (t.dataset.list) {
      setAt(t.dataset.list, t.value.split('\n'));
    } else if ('rec' in t.dataset) {
      state.about.recognition = t.value.split('\n').filter((l) => l.trim()).map((l) => {
        const [name, ...year] = l.split('|');
        return { name: name.trim(), year: year.join('|').trim() };
      });
    } else return;
    markDirty();
    scheduleRefresh();
  });

  insp.addEventListener('toggle', (e) => { if (e.target.id === 'type-sec') view.typeOpen = e.target.open; }, true);
  insp.addEventListener('click', (e) => {
    const pk = e.target.closest('[data-pick]');
    if (pk) { pick(pk.dataset.pick); return; }
    const b = e.target.closest('[data-action]');
    if (b) { if (!b.disabled) act(b.dataset.action, b.dataset); return; }
    const th = e.target.closest('.thumb[data-k]');
    if (th) selectImage(+th.dataset.i, +th.dataset.k);
  });

  /* drop files on slots / the thumbnail strip */
  insp.addEventListener('dragover', (e) => {
    const z = e.target.closest('[data-drop]');
    if (z) { e.preventDefault(); z.classList.add('is-dropping'); }
  });
  insp.addEventListener('dragleave', (e) => {
    const z = e.target.closest('[data-drop]');
    if (z && !z.contains(e.relatedTarget)) z.classList.remove('is-dropping');
  });
  insp.addEventListener('drop', (e) => {
    const z = e.target.closest('[data-drop]'); if (!z) return;
    e.preventDefault(); z.classList.remove('is-dropping');
    if (e.dataTransfer && e.dataTransfer.files.length) handleDrop(z.dataset.drop, e.dataTransfer.files);
  });
  // a file dropped anywhere else must not make the browser leave the page
  ['dragover', 'drop'].forEach((ev) => window.addEventListener(ev, (e) => e.preventDefault()));

  /* ---------- top bar: device, zoom, preview, save ---------- */
  $$('[data-device]').forEach((b) => b.addEventListener('click', () => {
    view.device = b.dataset.device; view.zoom = 'fit';
    $$('[data-device]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    layoutFrame();
    setTimeout(refreshType, 200);   // sizes shown in px follow the device width
  }));
  $('#zin').addEventListener('click', () => { view.zoom = Math.min(2, Math.round((view.z + 0.1) * 10) / 10); layoutFrame(); });
  $('#zout').addEventListener('click', () => { view.zoom = Math.max(0.25, Math.round((view.z - 0.1) * 10) / 10); layoutFrame(); });
  $('#zfit').addEventListener('click', () => { view.zoom = 'fit'; layoutFrame(); });
  if (window.ResizeObserver) new ResizeObserver(() => layoutFrame()).observe(canvas);
  window.addEventListener('resize', layoutFrame);

  function setPreview(on) {
    view.preview = on;
    document.body.classList.toggle('previewing', on);
    const b = $('#preview-btn');
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? 'Exit preview' : 'Preview';
    setEditOff(on);
    requestAnimationFrame(layoutFrame);
  }
  $('#preview-btn').addEventListener('click', () => setPreview(!view.preview));

  function cleaned() {
    const o = clone(state);
    const t = (s) => String(s ?? '').trim();
    Object.keys(o.profile).forEach((k) => { o.profile[k] = t(o.profile[k]); });
    const seen = new Set();
    o.projects.forEach((p) => {
      ['title', 'cat', 'year', 'client', 'role', 'deliverables', 'desc'].forEach((k) => { p[k] = t(p[k]); });
      p.title = p.title || 'Untitled';
      p.cat = p.cat || 'Art Direction';
      let s = slugify(p.slug || p.title); const base = s; let n = 2;
      while (seen.has(s)) s = `${base}-${n++}`;
      seen.add(s); p.slug = s;
      delete p.n;   // added by main.js for display only
    });
    ['lead', 'body'].forEach((k) => { o.about[k] = t(o.about[k]); });
    ['services', 'clients'].forEach((k) => { o.about[k] = o.about[k].map(t).filter(Boolean); });
    o.type = TYPE.clean(o.type);
    o.contact.availability = t(o.contact.availability);
    o.contact.location = t(o.contact.location);
    return o;
  }

  function save() {
    const json = JSON.stringify(cleaned(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'portfolio-edits.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    dirty = false;
    setStatus(`Saved ✓ portfolio-edits.json (${(json.length / 1048576).toFixed(1)} MB) downloaded. Tell Claude “salvei”.`, 'ok');
  }
  $('#save').addEventListener('click', save);
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
    else if (e.key === 'Escape' && view.preview) setPreview(false);
  });

  /* ---------- API used by edit-overlay.js inside the frame ---------- */
  window.EDITOR = {
    state,
    current: view,
    select,
    selectRole,
    setText,
    drop: handleDrop,
    pick,
    save,
    escape: () => { if (view.preview) setPreview(false); else select(null); }
  };

  go('home');
})();
