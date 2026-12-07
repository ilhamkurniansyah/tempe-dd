/* ==========================================================================
   Tempe DD — api.js
   --------------------------------------------------------------------------
   Satu tempat untuk bicara dengan Supabase (REST + RPC, tanpa SDK).
   Konfigurasi di assets/js/config.js. Kalau kredensial belum diisi atau
   halaman dibuka sebagai file lokal, semua fungsi gagal dengan tenang dan
   website tetap jalan memakai data cadangan di HTML.
   ========================================================================== */

window.Tempe = (function () {
  'use strict';

  const cfg = window.TEMPE_CONFIG || {};

  const state = {
    site: null,
    products: [],
    online: false,
    error: null,
  };

  const money = (n) =>
    'Rp ' + new Intl.NumberFormat('id-ID').format(Number(n) || 0);

  /** Nomor WhatsApp cadangan kalau Supabase tidak memberi nomor. */
  const waFallback = () => cfg.waNumber || cfg.fallbackWa || '6285276570114';

  /** Konfigurasi Supabase lengkap? */
  function configured() {
    return Boolean(cfg.supabaseUrl && cfg.supabaseKey && /^https:\/\//.test(cfg.supabaseUrl));
  }

  /** Halaman dibuka sebagai file lokal (klik dua kali), bukan lewat server? */
  function isLocalFile() {
    return location.protocol === 'file:';
  }

  /** Panggil REST Supabase. */
  async function sb(path, options = {}) {
    const res = await fetch(cfg.supabaseUrl.replace(/\/+$/, '') + '/rest/v1' + path, {
      headers: {
        apikey: cfg.supabaseKey,
        Authorization: `Bearer ${cfg.supabaseKey}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.prefer ? { Prefer: options.prefer } : {}),
      },
      ...options,
    });

    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* bukan JSON */ }

    if (!res.ok) {
      const msg = data?.message || data?.error || `Permintaan gagal (${res.status}).`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  /** Panggil fungsi RPC Supabase. */
  async function rpc(fn, args) {
    const res = await fetch(cfg.supabaseUrl.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: {
        apikey: cfg.supabaseKey,
        Authorization: `Bearer ${cfg.supabaseKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });

    const data = await res.json().catch(() => null);

    if (!res.ok) {
      // Postgres menaruh pesan RAISE EXCEPTION di data.message
      const msg = data?.message || data?.error || `Permintaan gagal (${res.status}).`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  let loading = null;

  /** Ambil konfigurasi situs + daftar produk sekali saja. */
  function load() {
    if (loading) return loading;

    // Tanpa kredensial / file lokal: jangan fetch sama sekali.
    if (isLocalFile() || !configured()) {
      state.online = false;
      loading = Promise.resolve(state);
      return loading;
    }

    loading = (async () => {
      try {
        const [settings, products] = await Promise.all([
          sb('/settings?select=key,value'),
          sb('/products?select=slug,name,size,wrap,price,unit,stock,badge,note&active=eq.true&order=sort_order.asc,id.asc'),
        ]);

        // Bentuk settings dari baris key/value jadi objek settings
        const s = Object.fromEntries((settings ?? []).map((r) => [r.key, r.value]));

        state.site = {
          business: {
            name: s.business_name,
            tagline: s.tagline,
            waNumber: s.wa_number,
            email: s.email,
            address: s.address,
            mapUrl: s.map_url || null,
            hours: s.hours,
            announcement: s.announcement || null,
          },
          order: {
            open: s.order_open === '1',
            minOrder: Number(s.min_order) || 0,
            deliveryNote: s.delivery_note,
            shippingFee: Number(s.shipping_fee) || 0,
          },
        };

        state.products = (products ?? []).map((p) => ({
          ...p,
          stock: p.stock > 0 ? p.stock : 0,
          available: p.stock > 0,
        }));
        state.online = true;
      } catch (err) {
        state.error = err;
        state.online = false;
      }
      return state;
    })();

    return loading;
  }

  /** Kirim pesanan baru (stok dipotong atomik di fungsi database). */
  function submitOrder(payload) {
    return rpc('create_order', { payload });
  }

  /** Cek status pesanan dengan kode + nomor HP. */
  function lookupOrder(code, phone) {
    return rpc('lookup_order', { p_code: code, p_phone: phone });
  }

  /** Cari produk berdasarkan slug. */
  function product(slug) {
    return state.products.find((p) => p.slug === slug) ?? null;
  }

  return { state, load, submitOrder, lookupOrder, product, money };
})();