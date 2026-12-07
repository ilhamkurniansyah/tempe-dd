import { Router } from 'express';
import { db, getSettings, setSetting, tx } from '../lib/db.js';
import {
  bad, notFound, str, int, normalizePhone, slugify, assertStatus, ORDER_STATUSES, isoDate,
} from '../lib/validate.js';
import {
  verifyPassword, hashPassword, createSession, sessionUser, destroySession,
  tokenFromCookie, COOKIE_NAME, SESSION_DAYS_MS,
} from '../lib/auth.js';

const router = Router();

/* ------------------------------------------------------------ middleware */
function requireAuth(req, res, next) {
  const user = sessionUser(tokenFromCookie(req.headers.cookie));
  if (!user) return res.status(401).json({ error: 'Sesi habis. Silakan login ulang.' });
  req.user = user;
  next();
}

/* ------------------------------------------------------------ login rate */
const attempts = new Map();
const WINDOW_MS = 15 * 60_000;
const MAX_ATTEMPTS = 8;

function rateLimitLogin(ip) {
  const now = Date.now();
  const entry = attempts.get(ip) ?? { count: 0, first: now };
  if (now - entry.first > WINDOW_MS) {
    attempts.set(ip, { count: 1, first: now });
    return;
  }
  entry.count += 1;
  attempts.set(ip, entry);
  if (entry.count > MAX_ATTEMPTS) {
    const mins = Math.ceil((WINDOW_MS - (now - entry.first)) / 60_000);
    throw Object.assign(bad(`Terlalu banyak percobaan login. Coba lagi dalam ${mins} menit.`), { status: 429 });
  }
}

/* ------------------------------------------------------------------ auth */
router.post('/login', (req, res) => {
  rateLimitLogin(req.ip);
  const username = str(req.body?.username, { field: 'Username', min: 3, max: 40, required: true }).toLowerCase();
  const password = str(req.body?.password, { field: 'Password', min: 1, max: 200, required: true });

  const user = db.prepare('SELECT * FROM admin_users WHERE username = ?').get(username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw bad('Username atau password salah.');
  }

  const { token } = createSession(user.id);
  attempts.delete(req.ip);
  res.setHeader('Set-Cookie',
    `${COOKIE_NAME}=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${Math.floor(SESSION_DAYS_MS / 1000)}`);
  res.json({ ok: true, user: { id: user.id, username: user.username, name: user.name } });
});

router.post('/logout', (req, res) => {
  destroySession(tokenFromCookie(req.headers.cookie));
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0`);
  res.json({ ok: true });
});

/** Dipakai panel admin saat halaman dibuka; 200 + user:null kalau belum login. */
router.get('/me', (req, res) => {
  res.json({ user: sessionUser(tokenFromCookie(req.headers.cookie)) });
});

router.post('/password', requireAuth, (req, res) => {
  const current = str(req.body?.currentPassword, { field: 'Password lama', required: true, max: 200 });
  const next = str(req.body?.newPassword, { field: 'Password baru', min: 8, max: 200, required: true });
  const row = db.prepare('SELECT password_hash FROM admin_users WHERE id = ?').get(req.user.id);
  if (!verifyPassword(current, row.password_hash)) throw bad('Password lama salah.');
  db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(hashPassword(next), req.user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user.id);
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0`);
  res.json({ ok: true, message: 'Password diganti. Silakan login ulang.' });
});

/* -------------------------------------------------------------- dashboard */
router.get('/dashboard', requireAuth, (_req, res) => {
  const stats = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM orders WHERE status = 'baru')                    AS baru,
      (SELECT COUNT(*) FROM orders WHERE date(created_at) = date('now','localtime')) AS hari_ini,
      (SELECT COUNT(*) FROM orders WHERE status NOT IN ('selesai','dibatalkan'))      AS aktif,
      (SELECT COALESCE(SUM(total),0) FROM orders
        WHERE status = 'selesai' AND strftime('%Y-%m', created_at) = strftime('%Y-%m','now','localtime')) AS omzet_bulan,
      (SELECT COALESCE(SUM(total),0) FROM orders
        WHERE status NOT IN ('dibatalkan') AND date(created_at) = date('now','localtime')) AS omzet_hari,
      (SELECT COUNT(*) FROM products WHERE active = 1 AND stock = 0)          AS stok_habis,
      (SELECT COUNT(*) FROM products WHERE active = 1 AND stock > 0 AND stock <= 5) AS stok_tipis
  `).get();

  const recent = db.prepare(`
    SELECT id, code, customer_name, phone, status, total, created_at, pickup
    FROM orders ORDER BY id DESC LIMIT 8
  `).all();

  const lowStock = db.prepare(`
    SELECT slug, name, stock, unit FROM products
    WHERE active = 1 AND stock <= 5 ORDER BY stock, sort_order LIMIT 8
  `).all();

  const topProducts = db.prepare(`
    SELECT oi.slug, oi.name, SUM(oi.qty) AS qty, SUM(oi.subtotal) AS omzet
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status NOT IN ('dibatalkan')
      AND o.created_at >= datetime('now','localtime','-30 days')
    GROUP BY oi.slug ORDER BY qty DESC LIMIT 5
  `).all();

  res.json({ stats, recent, lowStock, topProducts });
});

/* --------------------------------------------------------------- products */
router.get('/products', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM products ORDER BY sort_order, id').all();
  res.json({ products: rows });
});

function parseProduct(body, { partial = false } = {}) {
  const out = {};
  const has = (k) => body[k] !== undefined;

  if (!partial || has('name')) out.name = str(body.name, { field: 'Nama produk', min: 2, max: 80, required: true });
  if (!partial || has('size')) out.size = str(body.size, { field: 'Ukuran', max: 40 });
  if (!partial || has('wrap')) out.wrap = str(body.wrap, { field: 'Kemasan', max: 40 });
  if (!partial || has('price')) out.price = int(body.price, { field: 'Harga', min: 0, max: 10_000_000, required: true });
  if (!partial || has('unit')) out.unit = str(body.unit, { field: 'Satuan', max: 20 }) || 'papan';
  if (!partial || has('stock')) out.stock = int(body.stock, { field: 'Stok', min: 0, max: 100_000 });
  if (!partial || has('badge')) out.badge = str(body.badge, { field: 'Label', max: 30 }) || null;
  if (!partial || has('note')) out.note = str(body.note, { field: 'Catatan', max: 60 }) || null;
  if (!partial || has('sortOrder')) out.sort_order = int(body.sortOrder, { field: 'Urutan', min: 0, max: 999 });
  if (!partial || has('active')) out.active = body.active === false || body.active === 0 || body.active === '0' ? 0 : 1;
  if (!partial || has('slug')) {
    const raw = str(body.slug, { field: 'Slug', max: 60 });
    out.slug = raw ? slugify(raw) : null;
  }
  return out;
}

router.post('/products', requireAuth, (req, res) => {
  const data = parseProduct(req.body ?? {});
  const slug = data.slug || slugify(data.name);
  const dup = db.prepare('SELECT id FROM products WHERE slug = ?').get(slug);
  if (dup) throw bad('Slug sudah dipakai produk lain.', { field: 'slug' });

  const info = db.prepare(`
    INSERT INTO products (slug, name, size, wrap, price, unit, stock, badge, note, sort_order, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(slug, data.name, data.size, data.wrap, data.price, data.unit, data.stock,
    data.badge, data.note, data.sort_order, data.active);

  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid), slug });
});

router.put('/products/:id', requireAuth, (req, res) => {
  const id = int(req.params.id, { field: 'id', min: 1, required: true });
  const current = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!current) throw notFound('Produk tidak ditemukan.');

  const data = parseProduct(req.body ?? {}, { partial: true });
  if (data.slug && data.slug !== current.slug) {
    const dup = db.prepare('SELECT id FROM products WHERE slug = ? AND id <> ?').get(data.slug, id);
    if (dup) throw bad('Slug sudah dipakai produk lain.', { field: 'slug' });
  }

  const keys = Object.keys(data);
  if (keys.length === 0) throw bad('Tidak ada data yang diubah.');
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  db.prepare(`UPDATE products SET ${sets}, updated_at = datetime('now','localtime') WHERE id = ?`)
    .run(...keys.map((k) => data[k]), id);

  res.json({ ok: true });
});

router.delete('/products/:id', requireAuth, (req, res) => {
  const id = int(req.params.id, { field: 'id', min: 1, required: true });
  const used = db.prepare('SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?').get(id).n;
  if (used > 0) {
    // Jangan hapus produk yang sudah pernah dipesan — cukup nonaktifkan.
    db.prepare("UPDATE products SET active = 0, updated_at = datetime('now','localtime') WHERE id = ?").run(id);
    return res.json({ ok: true, deactivated: true, message: 'Produk pernah dipesan, jadi dinonaktifkan (riwayat pesanan tetap utuh).' });
  }
  const info = db.prepare('DELETE FROM products WHERE id = ?').run(id);
  if (info.changes === 0) throw notFound('Produk tidak ditemukan.');
  res.json({ ok: true, deleted: true });
});

/** Set stok massal sekaligus — dipakai tiap pagi. */
router.post('/products/stock', requireAuth, (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (items.length === 0) throw bad('Tidak ada stok yang dikirim.');
  tx(() => {
    const upd = db.prepare("UPDATE products SET stock = ?, updated_at = datetime('now','localtime') WHERE id = ?");
    for (const it of items) {
      const id = int(it?.id, { field: 'id', min: 1, required: true });
      const stock = int(it?.stock, { field: 'Stok', min: 0, max: 100_000, required: true });
      upd.run(stock, id);
    }
  });
  res.json({ ok: true, updated: items.length });
});

/* ----------------------------------------------------------------- orders */
router.get('/orders', requireAuth, (req, res) => {
  const status = req.query.status ? assertStatus(req.query.status) : null;
  const q = str(req.query.q, { field: 'Pencarian', max: 60 });
  const limit = int(req.query.limit, { field: 'limit', min: 1, max: 200, fallback: 50 });
  const offset = int(req.query.offset, { field: 'offset', min: 0, fallback: 0 });

  const where = [];
  const params = [];
  if (status) { where.push('status = ?'); params.push(status); }
  if (q) {
    where.push('(code LIKE ? OR customer_name LIKE ? OR phone LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const total = db.prepare(`SELECT COUNT(*) AS n FROM orders ${clause}`).get(...params).n;
  const rows = db.prepare(`
    SELECT * FROM orders ${clause} ORDER BY id DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  const withItems = rows.map((o) => ({
    ...toAdminOrder(o),
    items: db.prepare('SELECT name, price, qty, subtotal FROM order_items WHERE order_id = ?').all(o.id),
  }));

  res.json({ total, limit, offset, orders: withItems });
});

function toAdminOrder(o) {
  return {
    id: o.id, code: o.code, customerName: o.customer_name, phone: o.phone,
    address: o.address, note: o.note, deliveryDate: o.delivery_date,
    pickup: !!o.pickup, status: o.status, total: o.total,
    stockReserved: !!o.stock_reserved, source: o.source,
    createdAt: o.created_at, updatedAt: o.updated_at,
  };
}

router.get('/orders/:id', requireAuth, (req, res) => {
  const id = int(req.params.id, { field: 'id', min: 1, required: true });
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!o) throw notFound('Pesanan tidak ditemukan.');
  const items = db.prepare('SELECT product_id, slug, name, price, qty, subtotal FROM order_items WHERE order_id = ?').all(id);
  res.json({ order: { ...toAdminOrder(o), items } });
});

/**
 * PATCH /api/admin/orders/:id
 * Body: { status?, note?, deliveryDate?, restoreStock? }
 * Mengubah status ke 'dibatalkan' otomatis mengembalikan stok (sekali saja).
 */
router.patch('/orders/:id', requireAuth, (req, res) => {
  const id = int(req.params.id, { field: 'id', min: 1, required: true });
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) throw notFound('Pesanan tidak ditemukan.');

  const body = req.body ?? {};
  const patch = {};

  if (body.status !== undefined) patch.status = assertStatus(body.status);
  if (body.note !== undefined) patch.note = str(body.note, { field: 'Catatan', max: 400 });
  if (body.deliveryDate !== undefined) patch.delivery_date = isoDate(body.deliveryDate, { field: 'Tanggal kirim' });

  if (Object.keys(patch).length === 0) throw bad('Tidak ada data yang diubah.');

  let stockRestored = false;
  tx(() => {
    const cancelling = patch.status === 'dibatalkan' && order.status !== 'dibatalkan' && order.stock_reserved;
    if (cancelling) {
      const items = db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(id);
      const inc = db.prepare("UPDATE products SET stock = stock + ?, updated_at = datetime('now','localtime') WHERE id = ?");
      for (const it of items) if (it.product_id) inc.run(it.qty, it.product_id);
      patch.stock_reserved = 0;
      stockRestored = true;
    }

    const keys = Object.keys(patch);
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE orders SET ${sets}, updated_at = datetime('now','localtime') WHERE id = ?`)
      .run(...keys.map((k) => patch[k]), id);
  });

  res.json({ ok: true, stockRestored, statuses: ORDER_STATUSES });
});

/* --------------------------------------------------------------- settings */
router.get('/settings', requireAuth, (_req, res) => {
  res.json({ settings: getSettings() });
});

const SETTING_RULES = {
  business_name: { max: 60 },
  tagline: { max: 60 },
  email: { max: 100 },
  address: { max: 300 },
  hours: { max: 100 },
  delivery_note: { max: 300 },
  announcement: { max: 200 },
};

router.put('/settings', requireAuth, (req, res) => {
  const body = req.body ?? {};
  const allowed = new Set([...Object.keys(SETTING_RULES), 'wa_number', 'order_open', 'min_order', 'shipping_fee']);
  const unknown = Object.keys(body).filter((k) => !allowed.has(k));
  if (unknown.length) throw bad(`Kolom tidak dikenal: ${unknown.join(', ')}.`);

  tx(() => {
    for (const [key, value] of Object.entries(body)) {
      if (key === 'wa_number') {
        setSetting('wa_number', normalizePhone(value, { field: 'Nomor WhatsApp' }));
      } else if (key === 'order_open') {
        setSetting('order_open', value === true || value === '1' || value === 'true' ? '1' : '0');
      } else if (key === 'min_order' || key === 'shipping_fee') {
        setSetting(key, String(int(value, { field: key, min: 0, max: 50_000_000 })));
      } else {
        setSetting(key, str(value, { field: key, max: SETTING_RULES[key].max }));
      }
    }
  });

  res.json({ ok: true, settings: getSettings() });
});

/** Export semua pesanan sebagai CSV — untuk dibuka di Excel. */
router.get('/export/orders.csv', requireAuth, (req, res) => {
  const status = req.query.status ? assertStatus(req.query.status) : null;
  const rows = status
    ? db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY id DESC').all(status)
    : db.prepare('SELECT * FROM orders ORDER BY id DESC').all();

  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Kode', 'Tanggal', 'Nama', 'WhatsApp', 'Alamat', 'Catatan', 'Tanggal Kirim', 'Ambil Sendiri', 'Status', 'Total'];
  const lines = [header.map(esc).join(',')];
  for (const o of rows) {
    lines.push([
      o.code, o.created_at, o.customer_name, o.phone, o.address, o.note,
      o.delivery_date, o.pickup ? 'ya' : 'tidak', o.status, o.total,
    ].map(esc).join(','));
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="pesanan-tempe-dd-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(`\uFEFF${lines.join('\r\n')}`);
});

export default router;