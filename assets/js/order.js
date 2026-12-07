/* ==========================================================================
   Tempe DD — order.js
   --------------------------------------------------------------------------
   Menyambungkan landing page ke backend Supabase:
     1. produk & harga & stok dari tabel products
     2. nomor WA, alamat, jam buka dari tabel settings
     3. form pesanan -> RPC create_order (stok dipotong atomik)
     4. cek status  -> RPC lookup_order
   Kalau konfigurasi belum diisi (file:// atau hosting statis), halaman tetap
   tampil dengan data cadangan di HTML dan form menampilkan pesan bahwa
   backend tidak aktif (pesanan dialihkan ke WhatsApp).
   ========================================================================== */

(function () {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const money = (n) => window.Tempe.money(n);

  /* ------------------------------------------------------------ picker */
  const qty = new Map(); // slug -> jumlah

  function pickerRow(p) {
    const isFeatured = p.badge && p.badge.includes('Best');
    return `
      <li class="picker__row${p.available ? '' : ' is-empty'}" data-pick="${p.slug}">
        <div class="picker__info">
          <strong>${p.name}</strong>
          <span>${[p.size, p.wrap].filter(Boolean).join(' · ')}<span class="nowrap"> · ${money(p.price)}/${p.unit}</span>
            ${p.available ? '' : ' · <em>stok habis</em>'}</span>
        </div>
        <div class="qty">
          <button type="button" class="qty__btn" data-step="-1" aria-label="Kurangi ${p.name}"${p.available ? '' : ' disabled'}>−</button>
          <input type="number" min="0" max="500" value="${qty.get(p.slug) ?? 0}" step="1" inputmode="numeric"
                 aria-label="Jumlah ${p.name}" data-qty${p.available ? '' : ' disabled'}>
          <button type="button" class="qty__btn" data-step="1" aria-label="Tambah ${p.name}"${p.available ? '' : ' disabled'}>+</button>
        </div>
      </li>`;
  }

  function renderPicker(products) {
    const list = $('#picker');
    if (!list) return;

    for (const p of products) qty.set(p.slug, qty.get(p.slug) ?? 0);
    list.innerHTML = products.map(pickerRow).join('');
    bindPicker();
    updateSummary();
  }

  function bindPicker() {
    const list = $('#picker');
    if (!list || list.dataset.bound === '1') return;
    list.dataset.bound = '1';

    list.addEventListener('click', (e) => {
      const btn = e.target.closest('.qty__btn');
      if (!btn) return;
      const row = btn.closest('[data-pick]');
      const slug = row.dataset.pick;
      const input = row.querySelector('[data-qty]');
      const next = Math.max(0, Math.min(500, Number(input.value || 0) + Number(btn.dataset.step)));
      input.value = String(next);
      qty.set(slug, next);
      updateSummary();
    });

    list.addEventListener('input', (e) => {
      const input = e.target.closest('[data-qty]');
      if (!input) return;
      const slug = input.closest('[data-pick]').dataset.pick;
      const n = Math.max(0, Math.min(500, Math.trunc(Number(input.value) || 0)));
      qty.set(slug, n);
      updateSummary();
    });

    list.addEventListener('blur', (e) => {
      const input = e.target.closest('[data-qty]');
      if (input) input.value = String(qty.get(input.closest('[data-pick]').dataset.pick) ?? 0);
    }, true);
  }

  /* ----------------------------------------------------------- summary */
  function currentItems() {
    const products = window.Tempe.state.products;
    return [...qty.entries()]
      .filter(([, n]) => n > 0)
      .map(([slug, n]) => {
        const p = products.find((x) => x.slug === slug);
        return { slug, qty: n, name: p?.name ?? slug, price: p?.price ?? 0 };
      });
  }

  function updateSummary() {
    const items = currentItems();
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    const order = window.Tempe.state.site?.order;
    const pickup = $('#orderForm')?.pickup?.checked;
    const shipping = pickup || !order ? 0 : Number(order.shippingFee) || 0;
    const total = subtotal + shipping;

    const set = (sel, text) => { const el = $(sel); if (el) el.textContent = text; };
    set('[data-subtotal]', money(subtotal));
    set('[data-shipping]', money(shipping));
    set('[data-total]', money(total));

    const shipRow = $('#shippingRow');
    if (shipRow) shipRow.hidden = !(shipping > 0);

    const minNote = $('#minNote');
    const min = Number(order?.minOrder) || 0;
    if (minNote) {
      const need = min - subtotal;
      if (min > 0 && need > 0 && items.length > 0) {
        minNote.textContent = `Kurang ${money(need)} lagi untuk mencapai minimum pesanan ${money(min)}.`;
        minNote.hidden = false;
      } else if (min > 0 && items.length === 0) {
        minNote.textContent = `Minimum pesanan ${money(min)}.`;
        minNote.hidden = false;
      } else {
        minNote.hidden = true;
      }
    }

    return { items, subtotal, shipping, total };
  }

  /* -------------------------------------------------- tombol Pesan kartu */
  function bindCardButtons() {
    $$('[data-order]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const slug = btn.dataset.order;
        const p = window.Tempe.product(slug);
        const row = $(`[data-pick="${slug}"]`);

        // Kalau varian tidak ada di daftar, biarkan link WhatsApp pada tombol bekerja.
        if (!row) return;

        e.preventDefault();
        if (!p || !p.available) {
          scrollToForm();
          showError(`${p ? p.name : 'Varian ini'} sedang habis. Silakan hubungi kami lewat WhatsApp.`);
          return;
        }

        const input = row.querySelector('[data-qty]');
        const next = Math.min(500, (Number(input?.value || 0) || 0) + 1);
        input.value = String(next);
        qty.set(slug, next);
        updateSummary();

        scrollToForm();
        row.classList.add('is-flash');
        setTimeout(() => row.classList.remove('is-flash'), 900);
      });
    });
  }

  function scrollToForm() {
    const target = $('#form-pesanan');
    if (!target) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    setTimeout(() => {
      const first = $('#orderForm [name=customerName]');
      if (first && !first.value) first.focus({ preventScroll: true });
    }, reduce ? 0 : 450);
  }

  /* ---------------------------------------------------------- error box */
  function showError(message) {
    const box = $('#orderError');
    if (!box) return;
    if (!message) { box.hidden = true; box.textContent = ''; return; }
    box.textContent = message;
    box.hidden = false;
  }

  /* -------------------------------------------------------- form submit */
  function bindForm() {
    const form = $('#orderForm');
    if (!form) return;

    form.addEventListener('change', (e) => {
      if (e.target.name === 'pickup') {
        const address = form.address;
        if (e.target.checked) { address.dataset.saved = address.value; address.value = ''; address.disabled = true; }
        else { address.disabled = false; address.value = address.dataset.saved ?? ''; }
        updateSummary();
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError('');

      // Tanpa server: rangkai pesanan jadi pesan WhatsApp.
      if (!window.Tempe.state.online) {
        sendViaWhatsApp(form);
        return;
      }

      const data = Object.fromEntries(new FormData(form));
      const { items, total } = updateSummary();
      const pickup = form.pickup.checked;

      if (items.length === 0) return showError('Pilih dulu varian tempe yang mau dipesan.');
      if (!data.customerName.trim()) return showError('Nama belum diisi.');
      if (!data.phone.trim()) return showError('Nomor WhatsApp belum diisi.');
      if (!pickup && !String(data.address || '').trim()) return showError('Alamat pengiriman belum diisi.');

      const btn = $('#orderSubmit');
      const original = btn.innerHTML;
      btn.disabled = true;
      btn.textContent = 'Mengirim…';

      try {
        const res = await window.Tempe.submitOrder({
          customerName: data.customerName,
          phone: data.phone,
          address: pickup ? '' : data.address,
          note: data.note,
          deliveryDate: data.deliveryDate || null,
          pickup,
          items: items.map((i) => ({ slug: i.slug, qty: i.qty })),
        });

        // Tampilkan konfirmasi
        $('#orderCode').textContent = res.order.code;
        $('#orderDoneMsg').textContent = res.message ?? 'Kami akan menghubungi Anda lewat WhatsApp.';

        const lines = [
          `Halo ${window.Tempe.state.site?.business?.name ?? 'Tempe DD'}, saya sudah pesan lewat website.`,
          `Kode: ${res.order.code}`,
          '',
          ...res.order.items.map((i) => `• ${i.name} × ${i.qty} = ${money(i.subtotal)}`),
          '',
          `Total: ${money(res.order.total)}`,
        ];
        $('#orderWaBtn').href = `https://wa.me/${res.waNumber}?text=${encodeURIComponent(lines.join('\n'))}`;

        $('#orderForm').hidden = true;
        $('#picker').closest('.order__picks').hidden = true;
        $('.order__head').hidden = true;
        $('#orderDone').hidden = false;
        $('#orderDone').scrollIntoView({ behavior: 'smooth', block: 'center' });

        // Muat ulang stok di kartu produk (stok sudah berkurang di server)
        refreshProducts();
      } catch (err) {
        showError(err.message || 'Pesanan gagal dikirim. Coba lagi.');
      } finally {
        btn.disabled = false;
        btn.innerHTML = original;
      }
    });

    $('#orderAgain')?.addEventListener('click', () => {
      $('#orderDone').hidden = true;
      $('#orderForm').hidden = false;
      $('#picker').closest('.order__picks').hidden = false;
      $('.order__head').hidden = false;
      $('#orderForm').reset();
      $('#orderForm').address.disabled = false;
      for (const k of qty.keys()) qty.set(k, 0);
      $$('#picker [data-qty]').forEach((i) => { i.value = '0'; });
      updateSummary();
    });

    updateSummary();
  }

  /* --------------------------------------------------------- cek status */
  function bindLookup() {
    const form = $('#lookupForm');
    const box = $('#lookupResult');
    if (!form || !box) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      box.hidden = false;
      box.textContent = 'Mencari…';

      try {
        const body = await window.Tempe.lookupOrder(data.code, data.phone);
        if (!body?.order) throw new Error('Pesanan tidak ditemukan.');

        const o = body.order;
        const label = {
          baru: 'Menunggu konfirmasi', dikonfirmasi: 'Sudah dikonfirmasi', disiapkan: 'Sedang disiapkan',
          dikirim: 'Sedang dikirim', selesai: 'Selesai', dibatalkan: 'Dibatalkan',
        }[o.status] ?? o.status;

        box.innerHTML = `
          <p class="lookup__status"><strong>${o.code}</strong> — ${label}</p>
          <p class="lookup__meta">${o.customerName} · ${o.pickup ? 'Ambil sendiri' : o.address}</p>
          <ul class="lookup__items">
            ${o.items.map((i) => `<li>${i.name} × ${i.qty} <span>${money(i.subtotal)}</span></li>`).join('')}
          </ul>
          <p class="lookup__total">Total <strong>${money(o.total)}</strong></p>`;
      } catch (err) {
        box.textContent = err.message;
      }
    });
  }

  /* ------------------------------------------------------ isi data situs */
  function applySite(site) {
    const b = site.business;
    const wa = b.waNumber;
    const waLink = (msg) => `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`;

    // Semua link WhatsApp memakai nomor dari database
    $$('[data-wa]').forEach((el) => {
      el.setAttribute('href', waLink(el.dataset.wa.trim()));
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
      el.dataset.waReady = '1'; // tanda: sudah diisi dari database
    });

    const label = $('#footerWa');
    if (label) {
      label.textContent = `WhatsApp — ${wa.replace(/^62/, '0').replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3')}`;
    }
    const email = $('#footerEmail');
    if (email) email.textContent = b.email || '—';
    const addr = $('#footerAddress');
    if (addr) {
      addr.textContent = b.address || '—';
      if (b.mapUrl) {
        addr.href = b.mapUrl;
        addr.hidden = false;
      } else {
        addr.hidden = true;
      }
    }
    const hours = $('#footerHours');
    if (hours) hours.textContent = b.hours || '—';

    // Pengumuman opsional
    if (b.announcement) {
      const bar = document.createElement('div');
      bar.className = 'announce';
      bar.innerHTML = `<div class="wrap">${b.announcement}</div>`;
      document.body.prepend(bar);
    }

    // Pesanan ditutup?
    if (!site.order.open) {
      const form = $('#orderForm');
      const btn = $('#orderSubmit');
      if (btn) { btn.disabled = true; btn.textContent = 'Pemesanan sedang ditutup'; }
      if (form) form.querySelectorAll('input, textarea, button').forEach((el) => { el.disabled = true; });
      showError('Pemesanan online sedang ditutup. Silakan hubungi kami lewat WhatsApp.');
    }

    const dateInput = $('#orderForm [name=deliveryDate]');
    if (dateInput) {
      const tomorrow = new Date(Date.now() + 86400_000);
      const iso = tomorrow.toISOString().slice(0, 10);
      dateInput.min = iso;
      dateInput.value = iso;
    }
  }

  /* ------------------------------------------------ kartu produk dinamis */
  function applyProducts(products) {
    for (const p of products) {
      const card = $(`[data-product="${p.slug}"]`);
      if (!card) continue;

      const priceEl = card.querySelector('[data-price]');
      if (priceEl) priceEl.textContent = money(p.price);

      const stockEl = card.querySelector('[data-stock]');
      if (stockEl) stockEl.textContent = p.available ? `Stok ${p.stock} ${p.unit}` : 'Stok habis';
      card.classList.toggle('is-soldout', !p.available);

      // Label best seller dari database
      if (p.badge) {
        let flag = card.querySelector('.card__flag');
        if (!flag) {
          flag = document.createElement('span');
          flag.className = 'card__flag';
          card.querySelector('.card__media')?.appendChild(flag);
        }
        flag.textContent = p.badge;
      }

      const order = card.querySelector('[data-order]');
      if (order) {
        if (!p.available) {
          order.textContent = 'Stok habis';
          order.classList.add('is-disabled');
          order.removeAttribute('data-order');
          order.setAttribute('aria-disabled', 'true');
        }
      }
    }
  }

  async function refreshProducts() {
    try {
      const cfg = window.TEMPE_CONFIG || {};
      const res = await fetch(
        `${cfg.supabaseUrl.replace(/\/+$/, '')}/rest/v1/products` +
        `?select=slug,name,size,wrap,price,unit,stock,badge,note&active=eq.true&order=sort_order.asc,id.asc`,
        { headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}` } }
      );
      const data = await res.json();
      window.Tempe.state.products = (data ?? []).map((p) => ({
        ...p, stock: p.stock > 0 ? p.stock : 0, available: p.stock > 0,
      }));
      applyProducts(window.Tempe.state.products);
      renderPicker(window.Tempe.state.products);
    } catch { /* diamkan */ }
  }

  /* ------------------------------------------------------ mode tanpa server */
  /**
   * Kalau halaman dibuka tanpa backend (file:// atau hosting statis), produk
   * dibaca dari markup kartu di HTML. Form pesanan tetap bisa dipakai: setelah
   * diisi, pesanan dirangkai menjadi pesan WhatsApp.
   */
  function productsFromCards() {
    return $$('#prodGrid [data-product]').map((card) => {
      const slug = card.dataset.product;
      const name = card.querySelector('h3')?.textContent.trim() ?? slug;
      const priceText = card.querySelector('[data-price]')?.textContent ?? '0';
      const price = Number(priceText.replace(/[^\d]/g, '')) || 0;

      // Tanpa server tidak ada angka stok, jadi dianggap tersedia kecuali
      // kartunya memang ditandai habis.
      const soldOut = card.classList.contains('is-soldout');

      // Keterangan ukuran/kemasan diambil dari teks alternatif gambar.
      const alt = card.querySelector('.card__media img')?.getAttribute('alt') ?? '';
      const wrap = /daun/i.test(alt) ? 'Daun' : (/plastik/i.test(alt) ? 'Plastik' : '');

      // Ukuran diambil dari nama varian (Tempe Jumbo / Sedang / Kecil).
      const size = /jumbo/i.test(name) ? 'Besar'
        : (/sedang/i.test(name) ? 'Sedang'
        : (/kecil/i.test(name) ? 'Kecil' : ''));

      return {
        slug,
        name,
        price,
        size,
        wrap,
        unit: 'papan',
        stock: soldOut ? 0 : 999,
        available: !soldOut,
        badge: card.querySelector('.card__flag')?.textContent.trim() ?? null,
        note: null,
      };
    });
  }

  function setupStaticMode() {
    const products = productsFromCards();
    window.Tempe.state.products = products;
    renderPicker(products);

    // Judul & tombol disesuaikan: pesanan lewat WhatsApp, bukan server.
    const lead = $('.order__head p:not(.eyebrow)');
    if (lead) {
      lead.textContent = 'Pilih varian dan jumlahnya, lalu kirim lewat WhatsApp. '
        + 'Pesan akan otomatis terisi lengkap, tinggal tekan kirim di aplikasi WhatsApp.';
    }

    const btn = $('#orderSubmit');
    if (btn) {
      btn.innerHTML = `Pesan via WhatsApp
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.7-5.2A8.5 8.5 0 1 1 21 11.5Z"/>
        </svg>`;
    }

    // Cek status pesanan butuh server, jadi disembunyikan.
    const lookup = $('.lookup');
    if (lookup) lookup.hidden = true;

    const fine = $('.order__fine');
    if (fine) fine.textContent = 'Pesanan dikirim lewat WhatsApp. Tidak ada pembayaran di muka.';
  }

  /** Rangkai pesanan jadi pesan WhatsApp saat tidak ada server. */
  function sendViaWhatsApp(form) {
    const data = Object.fromEntries(new FormData(form));
    const { items, subtotal } = updateSummary();
    const pickup = form.pickup.checked;

    if (items.length === 0) return showError('Pilih dulu varian tempe yang mau dipesan.');
    if (!String(data.customerName || '').trim()) return showError('Nama belum diisi.');
    if (!String(data.phone || '').trim()) return showError('Nomor WhatsApp belum diisi.');
    if (!pickup && !String(data.address || '').trim()) return showError('Alamat pengiriman belum diisi.');

    showError('');

    const lines = [
      'Halo, saya mau pesan tempe:',
      '',
      ...items.map((i) => `• ${i.name} × ${i.qty} = ${money(i.price * i.qty)}`),
      '',
      `Subtotal: ${money(subtotal)}`,
      '',
      `Nama: ${data.customerName}`,
      `WhatsApp: ${data.phone}`,
    ];

    if (pickup) lines.push('Ambil sendiri di tempat produksi');
    else lines.push(`Alamat: ${data.address}`);
    if (data.deliveryDate) lines.push(`Tanggal kirim: ${data.deliveryDate}`);
    if (String(data.note || '').trim()) lines.push(`Catatan: ${data.note}`);

    const wa = window.Tempe.state.site?.business?.waNumber
      || window.TEMPE_CONFIG?.waNumber
      || '6281234567890';
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');

    // Tampilkan konfirmasi
    $('#orderDoneLabel').textContent = 'Pesanan siap dikirim:';
    $('#orderCode').textContent = 'via WhatsApp';
    $('#orderDoneMsg').textContent = 'Jendela WhatsApp sudah dibuka. Tekan kirim di sana untuk menyelesaikan pesanan.';
    const waBtn = $('#orderWaBtn');
    if (waBtn) {
      waBtn.href = `https://wa.me/${wa}?text=${encodeURIComponent(lines.join('\n'))}`;
      waBtn.lastChild.textContent = ' Buka WhatsApp lagi';
    }
    $('#orderForm').hidden = true;
    $('#picker').closest('.order__picks').hidden = true;
    $('.order__head').hidden = true;
    $('#orderDone').hidden = false;
    $('#orderDone').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return true;
  }

  /* --------------------------------------------------------------- init */
  (async function init() {
    const state = await window.Tempe.load();

    if (!state.online) {
      // Tanpa backend: halaman tetap berfungsi penuh lewat WhatsApp.
      setupStaticMode();
      bindCardButtons();
      bindForm();
      return;
    }

    applySite(state.site);
    applyProducts(state.products);
    renderPicker(state.products);
    bindCardButtons();
    bindForm();
    bindLookup();
  })();
})();