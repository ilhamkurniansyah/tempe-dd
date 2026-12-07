import { randomBytes } from 'node:crypto';
import { db, seedIfEmpty } from '../lib/db.js';
import { hashPassword } from '../lib/auth.js';

seedIfEmpty();

const username = (process.env.ADMIN_USER || 'admin').toLowerCase();
const password = process.env.ADMIN_PASS || randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');

const existing = db.prepare('SELECT id FROM admin_users WHERE username = ?').get(username);

if (existing) {
  db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(hashPassword(password), existing.id);
  console.log(`Password untuk "${username}" sudah direset.`);
} else {
  db.prepare('INSERT INTO admin_users (username, name, password_hash) VALUES (?, ?, ?)')
    .run(username, 'Admin Tempe DD', hashPassword(password));
  console.log(`Akun admin "${username}" dibuat.`);
}

console.log('');
console.log('  Username :', username);
console.log('  Password :', password);
console.log('');
console.log('  Simpan password ini. Ganti lewat panel admin setelah login.');
console.log('  Untuk reset lagi: npm run seed');