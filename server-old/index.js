import express from 'express';
import { join } from 'node:path';
import { db, getSettings, seedIfEmpty, dbPath, SITE_ROOT, SERVER_ROOT } from './lib/db.js';
import { HttpError } from './lib/validate.js';
import { purgeExpiredSessions } from './lib/auth.js';
import publicRoutes from './routes/public.js';
import adminRoutes from './routes/admin.js';

seedIfEmpty();
purgeExpiredSessions();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '128kb' }));
app.use(express.urlencoded({ extended: false, limit: '128kb' }));

/* ------------------------------------------------------------- hardening */
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  if (req.path.startsWith('/api/admin')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

/* ------------------------------------------------------------ API routes */
app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);

/* ------------------------------------------------------- static frontend */
// Folder server (database, kode, password hash) tidak boleh ikut terkirim.
app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if (p === '/server' || p.startsWith('/server/') || p.startsWith('/.git') || p === '/package.json') {
    return res.status(404).json({ error: 'Tidak ditemukan.' });
  }
  next();
});

// Landing page asli (index.html + assets) dilayani apa adanya.
app.use(express.static(SITE_ROOT, {
  index: 'index.html',
  extensions: ['html'],
  dotfiles: 'ignore',
}));

// Panel admin
app.use('/admin', express.static(join(SERVER_ROOT, 'admin'), { extensions: ['html'] }));

app.get('/admin', (_req, res) => res.sendFile(join(SERVER_ROOT, 'admin', 'index.html')));

/* -------------------------------------------------------------- fallback */
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
  }
  res.status(404).type('html').send(`<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><title>404 — Tempe DD</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f6f4ee;color:#1b4f31}
div{text-align:center;padding:32px}a{color:#15803d}</style></head>
<body><div><h1>404</h1><p>Halaman ini tidak ada.</p><p><a href="/">Kembali ke beranda</a></p></div></body></html>`);
});

/* --------------------------------------------------------- error handler */
app.use((err, req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details ?? null });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Body permintaan bukan JSON yang valid.' });
  }
  console.error('[error]', req.method, req.originalUrl, err);
  res.status(500).json({ error: 'Terjadi kesalahan di server. Coba lagi.' });
});

app.listen(PORT, () => {
  console.log('');
  console.log('  Tempe DD server jalan');
  console.log(`  Landing page : http://localhost:${PORT}/`);
  console.log(`  Panel admin  : http://localhost:${PORT}/admin`);
  console.log(`  API health   : http://localhost:${PORT}/api/health`);
  console.log(`  Database     : ${dbPath()}`);
  const admins = db.prepare('SELECT COUNT(*) AS n FROM admin_users').get().n;
  if (admins === 0) {
    console.log('');
    console.log('  ! Belum ada akun admin. Jalankan: npm run seed');
  }
  console.log('');
});