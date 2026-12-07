/* ==========================================================================
   Tempe DD — config.js
   --------------------------------------------------------------------------
   Konfigurasi backend Supabase + nomor WhatsApp cadangan.

   SUPABASE_URL  : URL project (https://<ref>.supabase.co)
   SUPABASE_KEY  : publishable/anon key dari Dashboard > Settings > API.
                   Aman ditaruh di frontend — akses dibatasi RLS.

   Kalau kosong, situs berjalan offline: tombol WhatsApp tetap berfungsi
   memakai nomor cadangan di bawah.
   ========================================================================== */

window.TEMPE_CONFIG = {
  supabaseUrl: 'https://ghcgjlsbmchqolufynim.supabase.co',
  supabaseKey: 'sb_publishable_iGCNVkZWIhsShcU9CR9Tpg_izPIoGLj',

  // Nomor WhatsApp cadangan (dipakai sebelum database memberi nomor).
  waNumber: '6285276570114',
  fallbackWa: '6285276570114',
};