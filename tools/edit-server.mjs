#!/usr/bin/env node
/* Edit mode — serves the site on this computer only, with editing switched on.
 * Start it with "Editar site.command". The public HTML files are not changed:
 * the editing script is added to each page as it is served.
 *
 * Save writes js/content.js and puts new images in assets/<project>/.
 * Videos are sent on their own (POST /__edit/upload) and written to assets/<project>/ at once.
 * The previous content.js is kept in .backups/. Images are never deleted.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(ROOT, 'js/content.js');
const FIRST_PORT = Number(process.env.PORT) || 4321;
const MAX_BODY = 200 * 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.otf': 'font/otf', '.woff2': 'font/woff2',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime'
};
const VIDEO_EXT = { 'video/mp4': 'mp4', 'video/x-m4v': 'm4v', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const MAX_VIDEO = 100 * 1024 * 1024;
const IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };

const version = () => crypto.createHash('sha1').update(fs.readFileSync(CONTENT)).digest('hex').slice(0, 12);

/* ---------- save ---------- */
function toPath(value, dir, name) {
  value = String(value || '');
  const m = value.match(/^data:([a-z0-9.+/-]+);base64,(.+)$/is);
  if (!m) return value;
  const ext = IMAGE_EXT[m[1].toLowerCase()];
  if (!ext) throw new Error(`formato de imagem não aceito (${m[1]})`);
  const buf = Buffer.from(m[2], 'base64');
  const rel = `assets/${dir}/${name}-${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8)}.${ext}`;
  fs.mkdirSync(path.join(ROOT, path.dirname(rel)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, rel), buf);
  return rel;
}

const HEADER = `/* ------------------------------------------------------------------
   SITE CONTENT — every text and image path shown on the site.

   To edit, double-click "Editar site.command": the site opens with
   editing switched on and Save writes back to this file.

   Images are file paths such as 'assets/project-01/cover.jpg'.
   Empty string = a colour placeholder is shown instead.
------------------------------------------------------------------- */
`;

function save(site) {
  for (const k of ['profile', 'projects', 'about', 'contact']) {
    if (!site || !site[k]) throw new Error(`faltou "${k}"`);
  }
  if (!Array.isArray(site.projects) || !site.projects.length) throw new Error('lista de projetos vazia');

  for (const p of site.projects) {
    const dir = String(p.slug || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
    p.cover = toPath(p.cover, dir, 'cover');
    p.images = (p.images || []).map((v) => toPath(v, dir, 'img')).filter(Boolean);
    delete p.n; // added by main.js for display only
  }
  const a = site.about;
  a.portrait = toPath(a.portrait, 'about', 'portrait');
  // an emptied list line is a removed line
  a.services = a.services.filter((r) => r.name.trim() || r.year.trim());
  a.clients = a.clients.map((s) => s.trim()).filter(Boolean);
  a.recognition = a.recognition.filter((r) => r.name.trim() || r.year.trim());

  fs.mkdirSync(path.join(ROOT, '.backups'), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(CONTENT, path.join(ROOT, '.backups', `content-${stamp}.js`));
  fs.writeFileSync(`${CONTENT}.tmp`, `${HEADER}window.SITE = ${JSON.stringify(site, null, 2)};\n`);
  fs.renameSync(`${CONTENT}.tmp`, CONTENT);
  return site;
}

/* ---------- server ---------- */
let port = FIRST_PORT;
const hosts = () => [`localhost:${port}`, `127.0.0.1:${port}`];

const send = (res, code, body, type = 'text/plain; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
};
const json = (res, code, data) => send(res, code, JSON.stringify(data), TYPES['.js'].replace('text/javascript', 'application/json'));

const server = http.createServer((req, res) => {
  // only this computer's own pages may talk to the server
  if (!hosts().includes(req.headers.host)) return send(res, 403, 'Forbidden');
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'POST' && url.pathname === '/__edit/save') {
    if (req.headers.origin !== `http://${req.headers.host}` || !String(req.headers['content-type']).startsWith('application/json')) {
      return send(res, 403, 'Forbidden');
    }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) req.destroy(); else chunks.push(c); });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (body.version !== version()) {
          return json(res, 409, { error: 'O conteúdo mudou em outro lugar. Recarregue a página e edite de novo.' });
        }
        const site = save(body.site);
        console.log(`salvo às ${new Date().toLocaleTimeString('pt-BR')}`);
        json(res, 200, { site, version: version() });
      } catch (e) {
        console.error(e);
        json(res, 400, { error: e.message });
      }
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/__edit/upload') {
    const ext = VIDEO_EXT[String(req.headers['content-type']).toLowerCase()];
    if (req.headers.origin !== `http://${req.headers.host}` || !ext) return send(res, 403, 'Forbidden');
    const dir = String(url.searchParams.get('dir') || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
    const base = url.searchParams.get('name') === 'cover' ? 'cover' : 'video';
    const chunks = [];
    let size = 0, tooBig = false;
    req.on('data', (c) => { size += c.length; if (size > MAX_VIDEO) tooBig = true; else chunks.push(c); });
    req.on('end', () => {
      if (tooBig) return json(res, 413, { error: 'vídeo maior que 100 MB' });
      try {
        const buf = Buffer.concat(chunks);
        const rel = `assets/${dir}/${base}-${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8)}.${ext}`;
        fs.mkdirSync(path.join(ROOT, path.dirname(rel)), { recursive: true });
        fs.writeFileSync(path.join(ROOT, rel), buf);
        console.log(`vídeo recebido: ${rel}`);
        json(res, 200, { path: rel });
      } catch (e) {
        console.error(e);
        json(res, 400, { error: e.message });
      }
    });
    return;
  }

  let name;
  try { name = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad request'); }
  if (name === '/') name = '/index.html';
  const file = name === '/__edit/edit.js' ? path.join(ROOT, 'tools/edit.js') : path.join(ROOT, name);
  const rel = path.relative(ROOT, file);
  // nothing outside the site folder, and no hidden files (.git, .backups…)
  if (rel.startsWith('..') || rel.split(path.sep).some((s) => s.startsWith('.'))) return send(res, 404, 'Not found');

  const ext = path.extname(file).toLowerCase();
  // videos are served in pieces (Safari only plays video that way)
  if (TYPES[ext] && TYPES[ext].startsWith('video/')) {
    let stat;
    try { stat = fs.statSync(file); } catch { return send(res, 404, 'Not found'); }
    const m = String(req.headers.range || '').match(/^bytes=(\d*)-(\d*)$/);
    const head = { 'Content-Type': TYPES[ext], 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
    if (!m || (!m[1] && !m[2])) {
      res.writeHead(200, { ...head, 'Content-Length': stat.size });
      return fs.createReadStream(file).pipe(res);
    }
    let start = m[1] ? +m[1] : Math.max(0, stat.size - +m[2]);
    let end = m[1] && m[2] ? Math.min(+m[2], stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); return res.end(); }
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }

  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    if (ext === '.html') {
      data = data.toString('utf8')
        .replace('<script src="js/content.js">', `<script>window.__EDIT__={version:'${version()}'}</script>\n  <script src="js/content.js">`)
        .replace('</body>', '  <script src="/__edit/edit.js"></script>\n</body>');
    }
    send(res, 200, data, TYPES[ext] || 'application/octet-stream');
  });
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && port < FIRST_PORT + 20) { port += 1; server.listen(port, '127.0.0.1'); } else throw e;
});
server.on('listening', () => {
  const address = `http://localhost:${port}/`;
  console.log(`\nModo de edição: ${address}\nDeixe esta janela aberta enquanto edita. Para encerrar, feche a janela.\n`);
  if (!process.env.NO_OPEN) execFile('open', [address]);
});
server.listen(port, '127.0.0.1');
