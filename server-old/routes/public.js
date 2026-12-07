import { Router } from 'express';
import { db, getSettings, tx } from '../lib/db.js';
import {
  bad, str, int, normalizePhone, isoDate, orderCode, notFound,
} from '../lib/validate.js';

const router = Router();

/* ------------------------------------------------------------------ health */
router.get('/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

/* -------------------------------------------------------------- site config */
/** Dipakai frontend untuk mengisi nomor WA, alamat, jam buka, dsb. */
router.get('/site', (_req, res) => {
  const s = getSettings();
  res.json({
    business: {
      name: s.business_name,
      tagline: s.tagline,
      waNumber: s.wa_number,
      email: s.email,
      address: s.address,
      hours: s.hours,
      announcement: s.announcement || null,
    },
    order: {
      open: s.order_open === '1',
      minOrder: Number(s.min_order) || 0,
      deliveryNote: s.delivery_note,
      shippingFee: Number(s.shipping_fee) || 0,
    },
  });
});

/* ------------------------------------------------------------- products */
router.get('/products', (_req, res) => {
  const rows = db.prepare(`
    SELECT id, slug, name, size, wrap, price, unit, stock, badge, note
    FROM products WHERE active = 1
    ORDER BY sort_order, id
  `).all();
  res.json({ products: rows.map(toPublicProduct) });
});

function toPublicProduct(p) {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    size: p.size,
    wrap: p.wrap,
    price: p.price,
    unit: p.unit,
    badge: p.badge || null,
    note: p.note || null,
    stock: p.stock > 0 ? p.stock : 0,
    available: p.stock > 0,
  };
}

/* --------------------------------------------------------------- orders */

/**
 * POST /api/orders
 * Body: { customerName, phone, address?, note?, deliveryDate?, pickup?, items:[{slug, qty}] }
 * Stok langsung dipotong dalam satu transaksi supaya tidak oversell.
 */
router.post('/orders', (req, res) => {
  const settings = getSettings();
  if (settings.order_open !== '1') {
    throw bad('Pemesanan sedang ditutup. Silakan hubungi kami lewat WhatsApp.');
  }

  const body = req.body ?? {};
  const customerName = str(body.customerName, { field: 'Nama', min: 2, max: 80, required: true });
  const phone = normalizePhone(body.phone);
  const pickup = body.pickup === true || body.pickup === '1' || body.pickup === 'true';
  const address = pickup ? '' : str(body.address, { field: 'Alamat', min: 8, max: 300, required: true });
  const note = str(body.note, { field: 'Catatan', max: 400 });
  const deliveryDate = isoDate(body.deliveryDate, { field: 'Tanggal kirim' });

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) throw bad('Pilih minimal satu varian tempe.', { field: 'items' });
  if (rawItems.length > 20) throw bad('Terlalu banyak jenis item dalam satu pesanan.', { field: 'items' });

  const merged = new Map();
  for (const raw of rawItems) {
    const slug = str(raw?.slug, { field: 'Varian', max: 60, required: true });
    const qty = int(raw?.qty, { field: 'Jumlah', min: 1, max: 500, required: true });
    merged.set(slug, (merged.get(slug) ?? 0) + qty);
  }

  const getProduct = db.prepare('SELECT * FROM products WHERE slug = ? AND active = 1');
  const lines = [];
  for (const [slug, qty] of merged) {
    const p = getProduct.get(slug);
    if (!p) throw bad(`Varian "${slug}" tidak tersedia.`, { field: 'items' });
    lines.push({ product: p, qty, subtotal: p.price * qty });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.subtotal, 0);
  const minOrder = Number(settings.min_order) || 0;
  if (minOrder > 0 && subtotal < minOrder) {
    throw bad(`Minimum pesanan Rp ${minOrder.toLocaleString('id-ID')}.`);
  }
  const shippingFee = pickup ? 0 : Number(settings.shipping_fee) || 0;
  const total = subtotal + shippingFee;

  const payload = {
    customerName, phone, address, note, deliveryDate, pickup, total,
    subtotal, shippingFee,
    lines: lines.map((l) => ({
      productId: l.product.id, slug: l.product.slug, name: l.product.name,
      price: l.product.price, qty: l.qty, subtotal: l.subtotal,
    })),
  };

  const result = tx(() => {
    // Cek & potong stok
    for (const line of lines) {
      const p = getProduct.get(line.product.slug);
      if (!p) throw bad(`Varian "${line.product.name}" tidak tersedia.`);
      if (p.stock < line.qty) {
        throw bad(`Stok ${p.name} tinggal ${p.stock} ${p.unit}. Kurangi jumlahnya atau hubungi kami.`, {
          field: 'items', slug: p.slug, stock: p.stock,
        });
      }
    }

    const code = orderCode();
    const info = db.prepare(`
      INSERT INTO orders (code, customer_name, phone, address, note, delivery_date, pickup, status, total, stock_reserved, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'baru', ?, 1, ?)
    `).run(code, customerName, phone, address, note, deliveryDate, pickup ? 1 : 0, total, str(body.source, { field: 'source', max: 20 }) || 'web');

    const orderId = Number(info.lastInsertRowid);
    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, slug, name, price, qty, subtotal)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const decStock = db.prepare("UPDATE products SET stock = stock - ?, updated_at = datetime('now','localtime') WHERE id = ?");

    for (const line of payload.lines) {
      insertItem.run(orderId, line.productId, line.slug, line.name, line.price, line.qty, line.subtotal);
      decStock.run(line.qty, line.productId);
    }

    return { orderId, code };
  });

  res.status(201).json({
    ok: true,
    order: {
      ...result,
      customerName, phone, total, subtotal, shippingFee, pickup,
      status: 'baru',
      deliveryDate,
      items: payload.lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price, subtotal: l.subtotal })),
    },
    waNumber: settings.wa_number,
    message: 'Pesanan diterima. Kami akan konfirmasi lewat WhatsApp.',
  });
});

/** GET /api/orders/:code — cek status pesanan (butuh kode + nomor HP terakhir). */
router.post('/orders/lookup', (req, res) => {
  const code = str(req.body?.code, { field: 'Kode pesanan', max: 30, required: true }).toUpperCase();
  const phone = normalizePhone(req.body?.phone, { field: 'Nomor WhatsApp' });

  const order = db.prepare('SELECT * FROM orders WHERE code = ? AND phone = ?').get(code, phone);
  if (!order) throw notFound('Pesanan dengan kode dan nomor itu tidak ditemukan.');

  const items = db.prepare('SELECT name, price, qty, subtotal FROM order_items WHERE order_id = ?').all(order.id);
  res.json({
    order: {
      code: order.code,
      status: order.status,
      customerName: order.customer_name,
      phone: order.phone,
      address: order.address,
      note: order.note,
      deliveryDate: order.delivery_date,
      pickup: !!order.pickup,
      total: order.total,
      createdAt: order.created_at,
      items,
    },
  });
});

/** GET /api/availability?date=YYYY-MM-DD — stok harian sederhana. */
router.get('/availability', (_req, res) => {
  const rows = db.prepare('SELECT slug, name, stock, unit FROM products WHERE active = 1 ORDER BY sort_order, id').all();
  res.json({ products: rows });
});

export default router;