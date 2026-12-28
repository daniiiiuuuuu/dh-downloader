const express = require('express');
const helmet = require('helmet');
const Database = require('better-sqlite3');
const dns = require('node:dns').promises;
const net = require('node:net');
const ipaddr = require('ipaddr.js');
const path = require('node:path');
const crypto = require('node:crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_BYTES = 500 * 1024 * 1024; // 500 MB
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'downloads.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS downloads (
    id TEXT PRIMARY KEY,
    source_host TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )
`);
const insertDownload = db.prepare(
  'INSERT INTO downloads (id, source_host, file_name, mime_type, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)'
);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

function safePublicIp(address) {
  if (!ipaddr.isValid(address)) return false;
  const parsed = ipaddr.parse(address);
  return parsed.range() === 'unicast';
}
async function validateUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error('Masukkan URL yang valid.'); }
  if (url.protocol !== 'https:') throw new Error('Hanya URL HTTPS yang diterima.');
  if (url.username || url.password) throw new Error('URL dengan kredensial tidak diterima.');
  if (url.port && url.port !== '443') throw new Error('Port khusus tidak diizinkan.');
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error('Alamat host lokal tidak diizinkan.');
  }
  const records = await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (!records.length || records.some(r => !safePublicIp(r.address))) {
    throw new Error('Host tidak ditemukan atau bukan alamat publik.');
  }
  return url;
}
function cleanFilename(value, fallback='download') {
  const name = path.basename(String(value || fallback)).replace(/[^\w.\- ()]/g, '_').slice(0, 120);
  return name || fallback;
}
function extensionFor(mime) {
  const m = mime.split(';')[0].trim().toLowerCase();
  const map = {
    'video/mp4':'.mp4','video/webm':'.webm','video/quicktime':'.mov',
    'audio/mpeg':'.mp3','audio/mp4':'.m4a','audio/aac':'.aac',
    'audio/ogg':'.ogg','audio/wav':'.wav','audio/webm':'.webm'
  };
  return map[m] || '';
}
app.get('/api/history', (req, res) => {
  const rows = db.prepare('SELECT id, source_host, file_name, mime_type, bytes, created_at FROM downloads ORDER BY created_at DESC LIMIT 30').all();
  res.json({ items: rows });
});
app.delete('/api/history', (req, res) => {
  db.prepare('DELETE FROM downloads').run();
  res.json({ ok: true });
});
app.post('/api/download', async (req, res) => {
  let upstream;
  try {
    const url = await validateUrl(req.body?.url);
    // Redirects are deliberately disabled to prevent redirect-based access to internal hosts.
    upstream = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'DH-Downloader/1.0' } });
    if (upstream.status >= 300 && upstream.status < 400) throw new Error('URL redirect tidak didukung. Gunakan tautan file langsung HTTPS.');
    if (!upstream.ok) throw new Error(`Server sumber merespons HTTP ${upstream.status}.`);
    const mime = (upstream.headers.get('content-type') || '').toLowerCase();
    const ext = extensionFor(mime);
    if (!ext) throw new Error('Sumber tidak mengirim tipe file video/audio yang didukung. Gunakan tautan file langsung.');
    const length = Number(upstream.headers.get('content-length') || 0);
    if (length > MAX_BYTES) throw new Error('Ukuran file melebihi batas 500 MB.');
    const urlName = decodeURIComponent(url.pathname.split('/').pop() || '');
    const fileName = cleanFilename(urlName || `media${ext}`, `media${ext}`);
    const finalName = fileName.includes('.') ? fileName : fileName + ext;
    const id = crypto.randomUUID();
    let total = 0;
    const chunks = [];
    // Buffering is bounded to 500 MB to validate size before returning a download.
    if (!upstream.body) throw new Error('Sumber tidak menyediakan isi file.');
    const reader = upstream.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel();
        throw new Error('Ukuran file melebihi batas 500 MB.');
      }
      chunks.push(Buffer.from(value));
    }
    const buffer = Buffer.concat(chunks);
    insertDownload.run(id, url.hostname, finalName, mime.split(';')[0], total, new Date().toISOString());
    res.setHeader('Content-Type', mime.split(';')[0]);
    res.setHeader('Content-Length', String(total));
    res.setHeader('Content-Disposition', `attachment; filename="${finalName.replace(/["\\]/g, '_')}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Download gagal.' });
  }
});
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(PORT, () => console.log(`DH Downloader berjalan di http://localhost:${PORT}`));
