#!/usr/bin/env node
/* Writes the edits saved from editor.html into the site.
 *
 *   node tools/apply-edits.mjs path/to/portfolio-edits.json
 *
 * - images saved as data URLs  -> assets/<slug>/<name>-<hash>.<ext>
 * - everything else            -> js/content.js
 * - editor-made image files that are no longer used are deleted
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const input = process.argv[2];
if (!input) { console.error('Usage: node tools/apply-edits.mjs <portfolio-edits.json>'); process.exit(1); }

const site = JSON.parse(fs.readFileSync(input, 'utf8'));
const fail = (m) => { console.error('Invalid edits file: ' + m); process.exit(1); };
if (!site || typeof site !== 'object') fail('not an object');
for (const k of ['profile', 'projects', 'about', 'contact']) if (!(k in site)) fail(`missing "${k}"`);
if (!Array.isArray(site.projects) || !site.projects.length) fail('"projects" must be a non-empty list');

/* text styles (font + size per kind of text): keep only well-formed entries */
const FONT_KEYS = ['display', 'sans', 'mono', 'sofia'];
const type = {};
for (const [key, v] of Object.entries(site.type && typeof site.type === 'object' ? site.type : {})) {
  if (!/^[a-z-]+$/.test(key) || !v || typeof v !== 'object') continue;
  const o = {};
  if (FONT_KEYS.includes(v.font)) o.font = v.font;
  const k = Number(v.k);
  if (Number.isFinite(k) && k > 0 && k !== 1) o.k = Math.min(8, Math.max(0.2, Math.round(k * 10000) / 10000));
  if (o.font || o.k) type[key] = o;
}
site.type = type;

const MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
const written = [];

/* data URL -> file; existing paths are kept as they are */
function toPath(value, dir, name) {
  value = String(value || '');
  if (!value) return '';
  const m = value.match(/^data:([a-z0-9.+/-]+);base64,(.+)$/is);
  if (!m) {
    if (/^https?:\/\//i.test(value)) return value;
    const clean = value.replace(/^\/+/, '');
    return clean.startsWith('assets/') && !clean.includes('..') ? clean : '';
  }
  const ext = MIME[m[1].toLowerCase()];
  if (!ext) { console.warn(`Skipped an image with unsupported type ${m[1]}`); return ''; }
  const buf = Buffer.from(m[2], 'base64');
  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8);
  const rel = `assets/${dir}/${name}-${hash}.${ext}`;
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  if (!fs.existsSync(abs)) { fs.writeFileSync(abs, buf); written.push(rel); }
  return rel;
}

const safeSlug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
const seen = new Set();
for (const p of site.projects) {
  let s = safeSlug(p.slug), base = s, n = 2;
  while (seen.has(s)) s = `${base}-${n++}`;
  seen.add(s); p.slug = s;
  p.cover = toPath(p.cover, s, 'cover');
  p.images = (Array.isArray(p.images) ? p.images : []).map((v) => toPath(v, s, 'img')).filter(Boolean);
  delete p.n;
}
site.about.portrait = toPath(site.about.portrait, 'about', 'portrait');

/* delete editor-made images that nothing points to any more */
const referenced = new Set([site.about.portrait, ...site.projects.flatMap((p) => [p.cover, ...p.images])].filter(Boolean));
const removed = [];
const NAMED = /^(cover|img|portrait)-[0-9a-f]{8}\.(jpg|png|webp|gif|svg)$/;
(function sweep(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) { sweep(abs); if (!fs.readdirSync(abs).length) fs.rmdirSync(abs); continue; }
    const rel = path.relative(ROOT, abs).split(path.sep).join('/');
    if (NAMED.test(e.name) && !referenced.has(rel)) { fs.unlinkSync(abs); removed.push(rel); }
  }
})(path.join(ROOT, 'assets'));

const header = `/* ------------------------------------------------------------------
   SITE CONTENT — every text and image path shown on the site.

   You normally don't edit this file by hand: open editor.html, edit,
   click Save, and the edits are written back here (see tools/).

   Images are file paths such as 'assets/project-01/cover.jpg'.
   Empty string = a colour placeholder is shown instead.
------------------------------------------------------------------- */
`;
fs.writeFileSync(path.join(ROOT, 'js/content.js'), `${header}window.SITE = ${JSON.stringify(site, null, 2)};\n`);

console.log(`content.js updated: ${site.projects.length} projects, ${Object.keys(site.type).length} text styles`);
console.log(`images written: ${written.length}${written.length ? '\n  ' + written.join('\n  ') : ''}`);
console.log(`images removed: ${removed.length}${removed.length ? '\n  ' + removed.join('\n  ') : ''}`);
