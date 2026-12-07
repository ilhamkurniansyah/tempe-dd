import { randomBytes } from 'node:crypto';
import { db } from '../lib/db.js';
import { hashPassword } from '../lib/auth.js';

const username = (process.env.ADMIN_USER || process.argv[2] || 'admin').toLowerCase();
const password = process.env.ADMIN_PASS || process.argv[3] || randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');

const user = db.prepare('SELECT id FROM admin_users WHERE username = ?').get(username);
if (!user) {
  console.error(`Akun "${username}" tidak ada. Jalankan dulu: npm run seed`);
  process.exit(1);
}

db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(hashPassword(password), user.id);
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);

console.log(`Password "${username}" diganti. Semua sesi lama dicabut.`);
console.log('Password baru:', password);