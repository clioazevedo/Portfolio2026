#!/usr/bin/env node
/* Publish — builds a clean copy of the site and sends it to Vercel.
 * Start it with "Publicar site.command".
 *
 * The copy holds only what the public site needs: the HTML pages, css/, js/content.js,
 * js/main.js, the font file and the assets that content.js actually uses.
 * Videos are re-encoded for the web (H.264, max 1920 px wide, no sound — the site
 * plays them silent) so the upload stays under Vercel's free-plan limit (100 MB).
 * The originals in assets/ are never changed. Encoded videos are cached, so only
 * new or changed videos are encoded again.
 *
 *   node tools/publish.mjs           build + publish to the live site
 *   node tools/publish.mjs --build   build only (no upload)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORK = path.join(os.homedir(), '.portfolio-publish');
const OUT = path.join(WORK, 'site');
const CACHE = path.join(WORK, 'video-cache');
const LIMIT_MB = 100;
const VIDEO = /\.(mp4|m4v|mov|webm)$/i;

const STATIC = ['index.html', 'project.html', 'about.html', 'contact.html', 'css', 'js/main.js', 'Fontes/pablogrotesk-medium.woff2'];

const log = (...a) => console.log(...a);
const mb = (b) => (b / 1048576).toFixed(1) + ' MB';

/* ---------- read content.js ---------- */
const contentSrc = fs.readFileSync(path.join(ROOT, 'js/content.js'), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(contentSrc, sandbox);
const SITE = sandbox.window.SITE;

const used = new Set();
(function walk(v) {
  if (typeof v === 'string') { if (v.startsWith('assets/')) used.add(v); }
  else if (v && typeof v === 'object') Object.values(v).forEach(walk);
})(SITE);

/* ---------- fresh output folder (keeps .vercel link) ---------- */
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f !== '.vercel') fs.rmSync(path.join(OUT, f), { recursive: true, force: true });
fs.mkdirSync(CACHE, { recursive: true });

const copy = (rel, to = rel) => {
  const dst = path.join(OUT, to);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(path.join(ROOT, rel), dst, { recursive: true, filter: (s) => !s.endsWith('.DS_Store') });
};
STATIC.forEach((rel) => copy(rel));

/* ---------- assets ---------- */
const renames = {};
const missing = [];
const covers = new Set(SITE.projects.map((p) => p.cover));
let n = 0;
for (const rel of [...used].sort()) {
  const src = path.join(ROOT, rel);
  if (!fs.existsSync(src)) { missing.push(rel); continue; }
  n++;
  if (!VIDEO.test(rel)) { copy(rel); continue; }

  const outRel = rel.replace(VIDEO, '.mp4');
  const st = fs.statSync(src);
  const key = crypto.createHash('sha1').update(`${rel}|${st.size}|${st.mtimeMs}|v1`).digest('hex').slice(0, 16);
  const cached = path.join(CACHE, key + '.mp4');
  if (!fs.existsSync(cached)) {
    log(`  comprimindo ${rel} (${mb(st.size)})…`);
    const tmp = cached + '.part.mp4';
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', src,
      '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-pix_fmt', 'yuv420p',
      '-vf', "scale='min(1920,iw)':-2", '-movflags', '+faststart', tmp], { stdio: 'inherit' });
    // keep the original when it is already a small mp4
    if (/\.mp4$/i.test(rel) && fs.statSync(tmp).size >= st.size) fs.copyFileSync(src, tmp);
    fs.renameSync(tmp, cached);
  }
  const dst = path.join(OUT, outRel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(cached, dst);
  if (outRel !== rel) renames[rel] = outRel;

  // home covers also get an animated image, for phones that block videos (see playOnTouch in main.js)
  if (covers.has(rel)) {
    const anim = path.join(CACHE, key + '.webp');
    if (!fs.existsSync(anim)) {
      const tmp = anim + '.part.webp';
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', cached,
        '-an', '-vf', "fps=12,scale='min(720,iw)':-2:flags=lanczos",
        '-c:v', 'libwebp_anim', '-quality', '55', '-loop', '0', tmp], { stdio: 'inherit' });
      fs.renameSync(tmp, anim);
    }
    fs.copyFileSync(anim, path.join(OUT, rel.replace(VIDEO, '.webp')));
  }
}

/* ---------- content.js (with .mov → .mp4 paths) ---------- */
let out = contentSrc;
for (const [a, b] of Object.entries(renames)) out = out.split(a).join(b);
fs.mkdirSync(path.join(OUT, 'js'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'js/content.js'), out);

/* ---------- vercel.json: cache assets, clean URLs ---------- */
fs.writeFileSync(path.join(OUT, 'vercel.json'), JSON.stringify({
  cleanUrls: true,
  headers: [
    { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    { source: '/Fontes/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }
  ]
}, null, 2));

/* ---------- report ---------- */
const size = (p) => fs.statSync(p).isDirectory() ? fs.readdirSync(p).reduce((s, f) => s + size(path.join(p, f)), 0) : fs.statSync(p).size;
const total = fs.readdirSync(OUT).filter((f) => f !== '.vercel').reduce((s, f) => s + size(path.join(OUT, f)), 0);
log(`\nPronto: ${n} arquivos de mídia, total ${mb(total)} em ${OUT}`);
if (missing.length) log(`Atenção — arquivos citados no site que não existem:\n  ${missing.join('\n  ')}`);
if (total > LIMIT_MB * 1048576) {
  log(`\nO site passou de ${LIMIT_MB} MB, o limite do plano gratuito da Vercel. Nada foi enviado.`);
  process.exit(1);
}
if (process.argv.includes('--build')) process.exit(0);

/* ---------- upload ---------- */
log('\nEnviando para a Vercel…');
const r = spawnSync('npx', ['--yes', 'vercel@latest', 'deploy', '--prod', '--yes'], { cwd: OUT, stdio: 'inherit' });
process.exit(r.status ?? 1);
