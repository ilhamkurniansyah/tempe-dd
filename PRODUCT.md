# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/JS di frontend (tanpa build tools), backend Node.js + Express + SQLite bawaan Node (`node:sqlite`). Tidak ada framework frontend.

## Users

- **Pembeli rumah tangga** di sekitar Pematang Siantar, Sumatra Utara, yang mencari tempe segar harian untuk consumed di rumah.
- **Pemilik warung makan dan catering** yang butuh pasokan tempe rutin dengan harga produsen dan jumlah banyak.

Mereka membuka situs dari smartphone, umumnya lewat tautan WhatsApp, dan tugasnya satu: memilih varian, memesan, lalu konfirmasi via WhatsApp.

## Product Purpose

Menjual tempe kedelai buatan sendiri langsung dari produsen, tanpa perantara. Halaman ini menjadi etalase dan kanal pemesanan: pembeli melihat varian dan harga, memesan online (stok terpotong otomatis), mendapat kode pesanan, lalu bisa cek status.

Sukses = pesanan masuk dan pelanggan kembali lagi; bukan klik atau keramaian halaman.

## Positioning

Tempe DD memproduksi sendiri, bukan pengepul — jadi kualitas dan kesegaran bisa dijamin dari kedelai sampai bungkus. Varian tersedia dalam kemasan plastik maupun bungkus daun (aroma lebih wangi), tanpa pengawet, fermentasi penuh, harga produsen. Pesan sebelum 15.00 untuk pengiriman besok pagi.

## Operating Context

- Produksi harian: rendam & cuci, rebus & tiriskan, beri ragi, fermentasi di rak berventilasi — dikirim keesokan pagi.
- Pesanan dicatat manual oleh admin di panel admin (`/admin`); konfirmasi lewat WhatsApp, tidak ada pembayaran di muka.
- Nomor WhatsApp dan alamat usaha dikelola lewat panel admin; situs membaca data dari backend (stok real-time).
- Pengiriman hanya area sekitar produsen; pembeli bisa memilih ambil sendiri.

## Capabilities and Constraints

- 5 varian produk: Tempe Jumbo, Tempe Sedang Plastik, Tempe Kecil Plastik, Tempe Sedang Daun, Tempe Kecil Daun — harga, stok, dan label dikelola di panel admin.
- Pesanan online memotong stok dalam transaksi (tidak bisa oversell); kode pesanan format `TDD-...`.
- Tombol WhatsApp di mana-mana adalah jalur komunikasi utama; situs harus tetap berguna kalau dibuka tanpa server (data cadangan di HTML).
- Frontend harus tetap bisa dibuka sebagai file lokal (klik dua kali) tanpa rusak.
- Tanpa build tools: HTML, CSS, JS vanilla yang bisa di-edit langsung.
- Ilustrasi produk/proses berupa SVG buatan (assets/img/*.svg); belum ada foto asli.

## Content voice

Bahasa Indonesia sehari-hari yang hangat dan jujur, seperti produsen yang bicara ke pembeli: "tempe zaman dulu", "nggak mudah hancur waktu digoreng". Tanpa jargon marketing, tanpa klaim berlebihan.

## Accessibility

- Skip link ke konten utama, focus-visible ring, aria-label pada kontrol ikon.
- Kontras teks minimal 4.5:1 untuk body.
- Sudah responsif (menu mobile, grid yang menumpuk).

## Open decisions

- Foto produk asli belum ada; menggantikannya perlu keputusan user.
- Domain dan hosting untuk produksi belum diputuskan (README menyebut VPS/Railway/Render + HTTPS).