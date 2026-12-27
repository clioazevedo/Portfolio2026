/* Edit mode, inside the page itself. Added by tools/edit-server.mjs only —
   the public site never loads this file.
   Click a text and type · drop an image, GIF or video on a tile · Save. */
(() => {
  'use strict';
  const EDIT = window.__EDIT__;
  const S = window.SITE;
  const MAX_SIDE = 2400;      // longest side of uploaded images, in px
  const JPEG_QUALITY = 0.88;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const style = document.createElement('style');
  style.textContent = `
    [data-edit] { cursor: text; outline: 1px dashed transparent; outline-offset: 3px; min-width: 2ch; -webkit-user-select: text; user-select: text; }
    [data-edit]:hover { outline-color: #0D99FF; }
    [data-edit]:focus { outline: 1px solid #0D99FF; }
    [data-edit]:empty::before { content: '…'; opacity: .5; }
    .is-dropping { outline: 2px dashed #0D99FF !important; outline-offset: -2px; }
    .e-tools { position: absolute; top: 8px; right: 8px; z-index: 2; display: flex; gap: 6px; opacity: 0; }
    [data-drop]:hover > .e-tools, .e-tools:focus-within { opacity: 1; }
    .e-rowtools { position: absolute; top: 8px; left: 8px; z-index: 3; display: flex; gap: 4px; opacity: 0; }
    [data-row]:hover > .e-rowtools, .e-rowtools:focus-within { opacity: 1; }
    .e-rowtools .e-btn[aria-pressed="true"] { background: #0D99FF; }
    .e-btn { padding: 6px 10px; border-radius: 6px; background: rgba(0, 0, 0, .72); color: #fff; font: 12px/1 system-ui, sans-serif; }
    .e-add { grid-column: 1 / -1; padding: 22px; border: 1px dashed var(--mute); border-radius: var(--radius); color: var(--mute); text-align: center; }
    .e-add-link { margin-top: calc(var(--gap) * -1 + 8px); padding: 14px; }
    .e-more { justify-self: start; color: var(--mute); text-decoration: underline; }
    .e-bar { position: fixed; right: 16px; bottom: 16px; z-index: 10; display: flex; align-items: center; gap: 14px;
             padding: 8px 8px 8px 16px; border-radius: 999px; background: #fff; color: #111;
             box-shadow: 0 6px 24px rgba(0, 0, 0, .35); font: 13px/1.3 system-ui, sans-serif; }
    .e-bar button { padding: 9px 18px; border-radius: 999px; background: #0D99FF; color: #fff; font-weight: 600; }
    .e-bar button:disabled { background: #ccc; cursor: default; }
  `;
  document.head.appendChild(style);

  const bar = document.createElement('div');
  bar.className = 'e-bar';
  bar.innerHTML = '<span role="status"></span><button type="button" disabled>Salvar</button>';
  document.body.appendChild(bar);
  const statusEl = bar.querySelector('span');
  const saveBtn = bar.querySelector('button');
  const status = (msg) => { statusEl.textContent = msg; };

  let dirty = false, changes = 0, saving = false;
  const markDirty = () => { dirty = true; changes += 1; saveBtn.disabled = saving; status('Alterações não salvas'); };

  const getAt = (path) => path.split('.').reduce((o, k) => o[k], S);
  const setAt = (path, v) => {
    const keys = path.split('.'); const last = keys.pop();
    keys.reduce((o, k) => o[k], S)[last] = v;
  };

  /* redraw the page, keeping the About sections open or closed as they were */
  function redraw() {
    const open = $$('details').map((d) => d.open);
    window.__render();
    $$('details').forEach((d, i) => { if (i < open.length) d.open = open[i]; });
  }

  /* ---------- images ---------- */
  const readFile = (file) => new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file);
  });
  const loadImg = (src) => new Promise((res, rej) => {
    const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('formato que o navegador não lê')); im.src = src;
  });
  async function processImage(file) {
    const raw = await readFile(file);
    if (file.type === 'image/svg+xml' || file.type === 'image/gif') return raw; // keep vectors and animation
    const im = await loadImg(raw);
    const s = Math.min(1, MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
    const g = c.getContext('2d');
    g.fillStyle = '#0E0E0D'; g.fillRect(0, 0, c.width, c.height); // transparent PNGs sit on the site background
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', JPEG_QUALITY);
  }

  /* videos go straight to assets/ (too big to travel inside the Save) */
  const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'];
  const MAX_VIDEO_MB = 100;
  async function uploadVideo(file, spec) {
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`vídeo maior que ${MAX_VIDEO_MB} MB — exporte uma versão mais leve`);
    const [kind, i] = spec.split(':');
    const q = new URLSearchParams({ dir: S.projects[i].slug, name: kind === 'cover' ? 'cover' : 'video' });
    const res = await fetch(`/__edit/upload?${q}`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error);
    return out.path;
  }

  /* ---------- rows of a project page ----------
     "layout" is a list of [columns, number of images] (see js/main.js).
     Before any change to a row, the rows as drawn are written into it. */
  function freeze(i) {
    const p = S.projects[i];
    p.layout = window.__rows(i).map((r) => [r.cols, r.count]);
    delete p.cols3;
    return p.layout;
  }
  /* a row holding more images than columns spills into new rows; empty rows go */
  function tidy(p) {
    const out = [];
    for (let [cols, count] of p.layout) {
      while (count > cols) { out.push([cols, cols]); count -= cols; }
      if (count > 0) out.push([cols, count]);
    }
    p.layout = out;
  }
  const starts = (layout) => layout.reduce((a, [, c], r) => (a.push(r ? a[r - 1] + layout[r - 1][1] : 0), a), []);
  const rowOf = (layout, k) => { const s = starts(layout); let r = 0; while (r + 1 < s.length && s[r + 1] <= k) r += 1; return r; };

  function setCols(i, r, cols) {
    const p = S.projects[i];
    freeze(i)[r][0] = cols;
    tidy(p);
    markDirty(); redraw();
  }
  function moveRow(i, r, d) {
    const p = S.projects[i], layout = freeze(i), s = starts(layout);
    const t = r + d;
    if (t < 0 || t >= layout.length) return;
    const slices = layout.map(([, c], x) => p.images.slice(s[x], s[x] + c));
    const rest = p.images.slice(slices.flat().length);
    [layout[r], layout[t]] = [layout[t], layout[r]];
    [slices[r], slices[t]] = [slices[t], slices[r]];
    p.images = [...slices.flat(), ...rest];
    markDirty(); redraw();
  }

  /* spec: cover:i · portrait · img:i:k (replace, or append if empty) · ins:i:k (insert before k) · images:i (append) */
  async function addImages(spec, fileList) {
    const videoOk = spec !== 'portrait';
    const files = [...fileList].filter((f) => f.type.startsWith('image/') || (videoOk && VIDEO_TYPES.includes(f.type)));
    if (!files.length) { status(videoOk ? 'Só imagens, GIFs ou vídeos (mp4, mov, webm)' : 'Só arquivos de imagem'); return; }
    status(files.some((f) => f.type.startsWith('video/')) ? 'Enviando vídeo…' : 'Preparando imagem…');
    try {
      const urls = [];
      for (const f of files) urls.push(f.type.startsWith('video/') ? await uploadVideo(f, spec) : await processImage(f));
      place(spec, urls);
    } catch (e) {
      status(e instanceof TypeError ? 'Não enviou: a janela do Terminal foi fechada?' : `Não consegui usar o arquivo: ${e.message}`);
    }
  }

  /* put files (or links) where spec says */
  function place(spec, urls) {
    const [kind, i, k] = spec.split(':');
    if (kind === 'cover') S.projects[i].cover = urls[0];
    else if (kind === 'portrait') S.about.portrait = urls[0];
    else {
      const p = S.projects[i], list = p.images;
      if (kind === 'ins') { // empty slot of row r
        const layout = freeze(i);
        list.splice(+k, 0, ...urls);
        layout[spec.split(':')[3]][1] += urls.length;
        tidy(p);
      } else if (kind === 'img' && +k < list.length) { // replace
        const layout = freeze(i);
        layout[rowOf(layout, +k)][1] += urls.length - 1;
        list.splice(+k, 1, ...urls);
        tidy(p);
      } else list.push(...urls); // new rows at the end
    }
    markDirty(); redraw();
  }

  /* a Vimeo link in place of a file: the page shows its poster, and the
     player loads on click (see js/main.js) */
  const VIMEO = /^https?:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?\d+/i;
  function addVimeo(spec) {
    const url = (window.prompt('Cole o link do vídeo no Vimeo (ex.: https://vimeo.com/123456789)') || '').trim();
    if (!url) return;
    if (!VIMEO.test(url)) { status('Esse link não parece ser do Vimeo'); return; }
    place(spec, [url]);
  }

  function removeImage(spec) {
    const [kind, i, k] = spec.split(':');
    if (kind === 'cover') S.projects[i].cover = '';
    else if (kind === 'portrait') S.about.portrait = '';
    else {
      const p = S.projects[i], layout = freeze(i);
      layout[rowOf(layout, +k)][1] -= 1;
      p.images.splice(+k, 1);
      tidy(p);
    }
    markDirty(); redraw();
  }

  function pick(spec) {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = spec === 'portrait' ? 'image/*' : `image/*,${VIDEO_TYPES.join(',')}`;
    input.multiple = /^(img|ins|images)/.test(spec);
    input.onchange = () => { if (input.files.length) addImages(spec, input.files); };
    input.click();
  }

  /* ---------- buttons added on top of the page after each draw ---------- */
  const button = (label, cls, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.textContent = label;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
    return b;
  };

  function decorate() {
    $$('[data-edit]').forEach((el) => {
      el.setAttribute('contenteditable', 'plaintext-only');
      el.spellcheck = false;
      const link = el.closest('a');
      if (link) link.draggable = false;
    });

    $$('[data-drop]').forEach((zone) => {
      if (zone.querySelector(':scope > .e-tools')) return;
      const spec = zone.dataset.drop;
      const filled = !!zone.querySelector(':scope > img, :scope > video, :scope > .vimeo');
      const tools = document.createElement('span');
      tools.className = 'e-tools';
      tools.appendChild(button(filled ? 'Trocar' : (spec === 'portrait' ? 'Escolher imagem' : 'Escolher imagem ou vídeo'), 'e-btn', () => pick(spec)));
      if (/^(img|ins)/.test(spec)) tools.appendChild(button(filled ? 'Trocar por Vimeo' : 'Link do Vimeo', 'e-btn', () => addVimeo(spec)));
      if (filled) tools.appendChild(button('Remover', 'e-btn', () => removeImage(spec)));
      zone.appendChild(tools);
    });

    /* row tools: move the row up or down, 1 / 2 / 3 columns */
    $$('[data-row]').forEach((row) => {
      if (row.querySelector(':scope > .e-rowtools')) return;
      const [i, r, cols, total] = row.dataset.row.split(':').map(Number);
      const tools = document.createElement('span');
      tools.className = 'e-rowtools';
      if (r > 0) tools.appendChild(button('↑', 'e-btn', () => moveRow(i, r, -1)));
      if (r < total - 1) tools.appendChild(button('↓', 'e-btn', () => moveRow(i, r, 1)));
      [1, 2, 3].forEach((n) => {
        const b = button(`${n} col`, 'e-btn', () => { if (n !== cols) setCols(i, r, n); });
        b.setAttribute('aria-pressed', String(n === cols));
        tools.appendChild(b);
      });
      row.appendChild(tools);
    });

    const grid = document.querySelector('[data-add]');
    if (grid && !document.querySelector('.e-add')) {
      const spec = grid.dataset.add;
      const add = button('+ adicionar imagens ou vídeos (clique ou solte aqui)', 'e-add', () => pick(spec));
      add.dataset.addzone = spec;
      grid.after(add);
      const vim = button('+ adicionar vídeo do Vimeo (colar link)', 'e-add e-add-link', () => addVimeo(spec));
      add.after(vim);
    }

    $$('[data-list]').forEach((ul) => {
      const key = ul.dataset.list;
      const li = document.createElement('li');
      li.appendChild(button('+ linha', 'e-more', () => {
        S.about[key].push(key === 'recognition' ? { name: '', year: '' } : '');
        markDirty(); redraw();
        const added = $$(`[data-list="${key}"] [data-edit]`);
        const first = added[added.length - (key === 'recognition' ? 2 : 1)];
        if (first) first.focus();
      }));
      ul.appendChild(li);
    });
  }
  window.__decorate = decorate;
  decorate();

  /* ---------- text ---------- */
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-edit]');
    if (!el) return;
    const t = el.textContent;
    // multi-line fields (About texts) keep line breaks; one empty line at most between paragraphs
    setAt(el.dataset.edit, el.hasAttribute('data-multi')
      ? t.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n')
      : t.replace(/\s+/g, ' '));
    markDirty();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
    const el = e.target.closest && e.target.closest('[data-edit]');
    if (el && e.key === 'Enter' && el.hasAttribute('data-multi')) {
      // Enter breaks the line; press it twice for space between paragraphs
      e.preventDefault();
      const sel = getSelection();
      if (!sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      r.deleteContents();
      const nl = document.createTextNode('\n');
      r.insertNode(nl);
      r.setStartAfter(nl); r.collapse(true);
      sel.removeAllRanges(); sel.addRange(r);
      el.normalize();
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (el && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); el.blur(); }
  });
  /* links show a short form; while editing, show the full value */
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest('[data-short]');
    if (el) { const v = getAt(el.dataset.edit); el.textContent = v === '#' ? '' : v; }
  });
  document.addEventListener('focusout', (e) => {
    if (!e.target.closest('[data-edit]')) return;
    const el = e.target.closest('[data-edit]');
    setAt(el.dataset.edit, el.textContent.trim());
    // wait for the next field to take focus before redrawing under it
    setTimeout(() => {
      if (el.hasAttribute('data-short') && !document.activeElement.closest('[data-edit]')) redraw();
    });
  });
  /* a click on editable text must not follow the link around it */
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a');
    if (link && (e.target.closest('[data-edit]') || link.querySelector('[data-edit]'))) e.preventDefault();
  }, true);

  /* ---------- drag and drop ---------- */
  const zoneOf = (e) => (e.target.closest ? e.target.closest('[data-drop], [data-addzone]') : null);
  let hot = null;
  const setHot = (z) => {
    if (z === hot) return;
    if (hot) hot.classList.remove('is-dropping');
    hot = z;
    if (hot) hot.classList.add('is-dropping');
  };
  document.addEventListener('dragover', (e) => { e.preventDefault(); setHot(zoneOf(e)); });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) setHot(null); });
  document.addEventListener('drop', (e) => {
    e.preventDefault(); // never let the browser open the dropped file
    const z = zoneOf(e);
    setHot(null);
    if (z && e.dataTransfer.files.length) addImages(z.dataset.drop || z.dataset.addzone, e.dataTransfer.files);
  });

  /* ---------- save ---------- */
  async function save() {
    if (!dirty || saving) return;
    if (document.activeElement.closest('[data-edit]')) document.activeElement.blur();
    saving = true; saveBtn.disabled = true; status('Salvando…');
    const sent = changes;
    try {
      const res = await fetch('/__edit/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: EDIT.version, site: S })
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      EDIT.version = out.version;
      if (sent === changes) { // nothing typed meanwhile: take what was written to disk
        dirty = false;
        out.site.projects.forEach((p, i) => Object.assign(S.projects[i], p));
        ['profile', 'about', 'contact'].forEach((k) => Object.assign(S[k], out.site[k]));
        redraw();
        status('Salvo ✓');
      } else status('Alterações não salvas');
    } catch (e) {
      status(e instanceof TypeError ? 'Não salvou: a janela do Terminal foi fechada?' : `Não salvou: ${e.message}`);
    }
    saving = false; saveBtn.disabled = !dirty;
  }
  saveBtn.addEventListener('click', save);

  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); }); // Back button: reload fresh content
  status('Modo de edição');
})();
