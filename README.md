# Tempe DD — Website + Supabase

Landing page penjualan tempe dengan backend **Supabase** (PostgreSQL + Row Level
Security). Frontend statis tanpa build tools — tidak perlu server sendiri lagi.
Backend lama (Express + SQLite) masih tersimpan di `server-old/` sebagai cadangan.

## Struktur

```
tempe-dd-web/
├── index.html                 halaman utama (landing page)
├── supabase/
│   └── schema.sql             skema tabel + fungsi RPC + RLS + seed data
├── assets/
│   ├── css/style.css          seluruh styling
│   ├── js/
│   │   ├── config.js          URL + key Supabase, nomor WA cadangan
│   │   ├── api.js             penghubung ke Supabase (REST + RPC, tanpa SDK)
│   │   ├── order.js           form pesanan, keranjang, cek status
│   │   └── main.js            menu mobile, animasi, link WhatsApp
│   └── img/                   ilustrasi SVG
└── server-old/                backend Express + SQLite lama (cadangan, tidak terpakai)
```

## Setup backend (sekali saja)

1. Buat project baru di https://supabase.com/dashboard (mis. `tempe-dd`).
2. Buka **SQL Editor → New query**, tempel isi `supabase/schema.sql`, lalu **Run**.
   Ini membuat tabel `products`, `orders`, `order_items`, `settings`, fungsi
   `create_order` (potong stok atomik) dan `lookup_order`, policy RLS, plus
   data awal 5 varian + pengaturan.
3. Buka **Settings → API**, salin:
   - **Project URL** → `https://<ref>.supabase.co`
   - **publishable key** (`sb_publishable_...`) — aman ditaruh di frontend
4. Isi kedua nilai itu ke `assets/js/config.js`:

```js
window.TEMPE_CONFIG = {
  supabaseUrl: 'https://<ref>.supabase.co',
  supabaseKey: 'sb_publishable_...',
  ...
};
```

Selesai. Frontend langsung bicara ke Supabase; tidak ada backend yang dijalankan.

## Cara menjalankan (lokal)

Cukup serve folder ini dengan server statis apa pun, atau buka `index.html`
langsung (mode offline — tombol WhatsApp tetap jalan, pesanan online nonaktif):

```powershell
cd "D:\hasil ai solidworks\tempe-dd-web"
npx serve -l 3000 .
```

| Alamat | Isi |
|---|---|
| http://localhost:3000/ | landing page |
| Supabase Dashboard → Table Editor | kelola produk, pesanan, settings |
| Supabase Dashboard → SQL Editor | query langsung |

## Alur pesanan

1. Pembeli klik **Pesan** pada kartu varian → varian masuk daftar di form.
2. Isi nama, nomor WhatsApp, alamat (atau centang "ambil sendiri"), opsional
   tanggal kirim dan catatan.
3. Klik **Kirim Pesanan** → fungsi `create_order` di database memeriksa stok,
   menyimpan pesanan, dan **memotong stok dalam satu transaksi** (tidak bisa
   oversell, dua pembeli bersamaan aman).
4. Pembeli dapat kode pesanan (contoh `TDD-261124-97V5Y`) dan tombol kirim
   ringkasan ke WhatsApp.
5. Pesanan muncul di Dashboard Supabase (tabel `orders` + `order_items`)
   dengan status **baru**.
6. Pembeli bisa cek status kapan saja lewat bagian **"Sudah pesan? Cek status"**
   dengan kode + nomor WhatsApp (fungsi `lookup_order`).

## Manajemen (pengganti panel admin lama)

Semua dikelola dari Supabase Dashboard:

- **Produk & stok** — Table Editor > `products` (edit harga, stok, badge, aktif).
- **Pesanan** — Table Editor > `orders`; ubah kolom `status`
  (`baru → dikonfirmasi → disiapkan → dikirim → selesai / dibatalkan`).
  Mengubah status menjadi `dibatalkan` **otomatis mengembalikan stok**
  (trigger `trg_restore_stock_on_cancel`, hanya sekali per pesanan).
- **Nomor WA, alamat, jam buka, pengumuman** — Table Editor > `settings`.
- **Tutup pemesanan** — set `order_open` di `settings` menjadi `0`.

Catatan: panel admin lama (`server-old/admin/`) punya dashboard statistik dan
ekspor CSV yang belum ada padanannya di Supabase. Kalau fitur itu dibutuhkan
lagi, backend lama bisa dihidupkan kembali dari `server-old/`.

## Keamanan

- **RLS aktif** di semua tabel: publik hanya bisa membaca `products` (yang
  aktif) dan `settings`. Tabel `orders`/`order_items` tidak bisa dibaca
  langsung dari frontend — cek status lewat fungsi `lookup_order` yang
  mensyaratkan kode + nomor HP yang benar.
- Publishable key memang bisa dilihat publik; aksesnya tetap dibatasi RLS.
- Nomor HP dinormalisasi ke format `62…` di dalam fungsi database.
- Stok dipotong dengan `UPDATE ... WHERE stock >= qty` dalam satu fungsi
  plpgsql — atomik, tidak bisa oversell.
- Jangan pernah menaruh `service_role` key di frontend.

## Sebelum dipakai serius

1. Ganti `wa_number`, `email`, `address`, `hours` di tabel `settings`
   dengan data asli (lewat Table Editor).
2. Samakan harga dan stok di tabel `products` dengan kondisi nyata.
3. Hapus data seed kalau tidak diperlukan.
4. Untuk online: host folder ini di mana saja yang bisa serve file statis
   (GitHub Pages, Netlify, Vercel, VPS + Nginx). Supabase sudah mengurusi
   database-nya, jadi tidak perlu backend.

## Kalau config Supabase kosong

`index.html` tetap terbuka dan berfungsi penuh secara offline: data produk
dibaca dari markup HTML, tombol WhatsApp bekerja, dan form pesanan menyusun
pesan WhatsApp lengkap. Tidak ada yang rusak atau blank.

## Rollback ke backend lama

```powershell
cd "D:\hasil ai solidworks\tempe-dd-web"
Rename-Item server-old server
cd server; npm install; npm start
```

Lalu kosongkan `supabaseUrl`/`supabaseKey` di `assets/js/config.js` dan
pakai `api.js` lama dari riwayat (atau hapus perubahan Supabase).