/** Kumpulan helper validasi + format. Dipakai bersama oleh routes dan scripts. */

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const bad = (msg, details) => new HttpError(400, msg, details);
export const notFound = (msg = 'Data tidak ditemukan.') => new HttpError(404, msg);

export function str(value, { field, min = 0, max = 200, required = false }) {
  const v = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
  if (!v && required) throw bad(`${field} wajib diisi.`, { field });
  if (v.length < min) throw bad(`${field} minimal ${min} karakter.`, { field });
  if (v.length > max) throw bad(`${field} maksimal ${max} karakter.`, { field });
  return v;
}

export function int(value, { field, min = 0, max = Number.MAX_SAFE_INTEGER, required = false, fallback = 0 }) {
  if (value === '' || value == null) {
    if (required) throw bad(`${field} wajib diisi.`, { field });
    return fallback;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw bad(`${field} harus berupa angka.`, { field });
  const i = Math.trunc(n);
  if (i < min) throw bad(`${field} minimal ${min}.`, { field });
  if (i > max) throw bad(`${field} maksimal ${max}.`, { field });
  return i;
}

/** Normalisasi nomor HP Indonesia ke bentuk 62xxxxxxxxxx. */
export function normalizePhone(raw, { field = 'Nomor WhatsApp', required = true } = {}) {
  let digits = String(raw ?? '').replace(/[^\d+]/g, '');
  digits = digits.replace(/^\+/, '');
  if (!digits) {
    if (required) throw bad(`${field} wajib diisi.`, { field });
    return '';
  }
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  if (digits.startsWith('8')) digits = `62${digits}`;
  if (!/^62\d{8,14}$/.test(digits)) {
    throw bad(`${field} tidak valid. Contoh: 0812-3456-7890 atau 6281234567890.`, { field });
  }
  return digits;
}

export function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'item';
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function orderCode(prefix = 'TDD') {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  const body = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  const d = new Date();
  const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `${prefix}-${stamp}-${body}`;
}

/** Tanggal ISO (YYYY-MM-DD) yang valid, atau null. */
export function isoDate(value, { field = 'Tanggal', required = false } = {}) {
  const v = String(value ?? '').trim();
  if (!v) {
    if (required) throw bad(`${field} wajib diisi.`, { field });
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad(`${field} harus berformat YYYY-MM-DD.`, { field });
  const d = new Date(`${v}T00:00:00`);
  if (Number.isNaN(d.getTime())) throw bad(`${field} tidak valid.`, { field });
  return v;
}

export const rupiah = (n) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n) || 0);

export const ORDER_STATUSES = ['baru', 'dikonfirmasi', 'disiapkan', 'dikirim', 'selesai', 'dibatalkan'];

export function assertStatus(status) {
  const s = String(status ?? '').trim();
  if (!ORDER_STATUSES.includes(s)) {
    throw bad(`Status harus salah satu dari: ${ORDER_STATUSES.join(', ')}.`, { field: 'status' });
  }
  return s;
}