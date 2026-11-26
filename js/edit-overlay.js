/* Editing layer. Loaded by the editor INSIDE the site frame, after main.js.
   Click a text to edit it in place, click a tile to select it, drop an
   image file on a tile to fill it, double-click a tile to pick a file.
   Talks to the editor through window.__EDIT__ (= parent.EDITOR). */
(() => {
  'use strict';
  const E = window.__EDIT__;
  if (!E) return;
  const doc = document;

  const css = `
    html.js .reveal { opacity: 1 !important; transform: none !important; transition: none !important; }
    .fade { animation: none !important; }
    .tile, .row { opacity: 1 !important; }
    body:not(.edit-off) a { cursor: default; }
    body:not(.edit-off) [data-edit] { cursor: text; outline: 1px solid transparent; outline-offset: 3px; transition: outline-color .15s; }
    body:not(.edit-off) [data-edit]:hover { outline: 1px dashed #0D99FF; }
    [data-edit][contenteditable] { outline: 1px solid #0D99FF !important; caret-color: #0D99FF; -webkit-user-select: text; user-select: text; }
    body:not(.edit-off) .tile:hover { outline: 1px solid rgba(13, 153, 255, .7); outline-offset: -1px; }
    .is-selected { outline: 2px solid #0D99FF !important; outline-offset: -2px; }
    .is-dropping { outline: 2px dashed #0D99FF !important; outline-offset: -2px; background-color: rgba(13, 153, 255, .14); }
    body:not(.edit-off) .cap { opacity: 0 !important; }
  `;
  const style = doc.createElement('style');
  style.textContent = css;
  doc.head.appendChild(style);

  const off = () => doc.body.classList.contains('edit-off');
  let editing = null;

  /* ---------- selection outline ---------- */
  window.__applySelection = () => {
    doc.querySelectorAll('.is-selected').forEach((el) => el.classList.remove('is-selected'));
    const s = E.current.sel;
    if (!s) return;
    doc.querySelectorAll('[data-sel]').forEach((el) => { if (el.dataset.sel === s) el.classList.add('is-selected'); });
  };
  window.__applySelection();

  /* ---------- inline text editing ---------- */
  function startEdit(el, ev) {
    if (editing === el) return;
    stopEdit();
    editing = el;
    el.setAttribute('contenteditable', 'plaintext-only');
    el.focus();
    if (ev && doc.caretRangeFromPoint) { // put the caret where she clicked
      const r = doc.caretRangeFromPoint(ev.clientX, ev.clientY);
      const s = doc.defaultView.getSelection();
      if (r && s) { s.removeAllRanges(); s.addRange(r); }
    }
  }
  function stopEdit() {
    if (!editing) return;
    const el = editing;
    editing = null;
    el.removeAttribute('contenteditable');
    E.setText(el.dataset.edit, el.textContent.trim(), true);
  }

  doc.addEventListener('click', (e) => {
    if (off()) return;
    if (e.target.closest('a')) e.preventDefault();
    const edit = e.target.closest('[data-edit]');
    if (edit && edit === editing) return;            // clicking inside the text being edited
    const sel = e.target.closest('[data-sel]');
    E.select(sel ? sel.dataset.sel : null);
    if (E.selectRole) E.selectRole(window.TYPE ? window.TYPE.roleOf(e.target) : null);   // which text style was clicked
    if (edit) startEdit(edit, e); else stopEdit();
  }, true);

  doc.addEventListener('input', () => {
    if (editing) E.setText(editing.dataset.edit, editing.textContent, false);
  });
  doc.addEventListener('paste', (e) => {
    if (!editing) return;
    e.preventDefault();
    const t = ((e.clipboardData || window.clipboardData).getData('text/plain') || '').replace(/\s+/g, ' ');
    doc.execCommand('insertText', false, t);
  });
  doc.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); E.save(); return; }
    if (e.key === 'Escape') { if (editing) stopEdit(); else E.escape(); return; }
    if (e.key === 'Enter' && editing) { e.preventDefault(); stopEdit(); }
  });

  /* ---------- images: drop a file / double-click to pick ---------- */
  doc.addEventListener('dblclick', (e) => {
    if (off() || e.target.closest('[data-edit]')) return;
    const z = e.target.closest('[data-drop]');
    if (z) E.pick(z.dataset.drop);
  });

  let hot = null;
  const unhot = () => { if (hot) hot.classList.remove('is-dropping'); hot = null; };
  doc.addEventListener('dragover', (e) => {
    e.preventDefault();                               // never let the browser open the dropped file
    if (off()) return;
    const z = e.target.closest('[data-drop]');
    if (z !== hot) { unhot(); hot = z; if (z) z.classList.add('is-dropping'); }
  });
  doc.addEventListener('dragleave', (e) => { if (!e.relatedTarget) unhot(); });
  doc.addEventListener('drop', (e) => {
    e.preventDefault();
    const z = e.target.closest('[data-drop]');
    unhot();
    if (!off() && z && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      E.drop(z.dataset.drop, e.dataTransfer.files);
    }
  });
})();
