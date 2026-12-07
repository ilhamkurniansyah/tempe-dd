/* ==========================================================================
   Panel Admin Tempe DD — app.js
   Vanilla JS, tanpa build. Semua request lewat fetch ke /api/admin.
   ========================================================================== */

const STATUS_LABEL = {
  baru: 'Baru',
  dikonfirmasi: 'Dikonfirmasi',
  disiapkan: 'Disiapkan',
  dikirim: 'Dikirim',
  selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
};

const STATUS_FLOW = ['baru', 'dikonfirmasi', 'disiapkan', 'dikirim', 'selesai', 'dibatalkan'];

const rupiah = (n) =>
  'Rp ' + new Intl.NumberFormat('id-ID').format(Number(n) || 0);

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(String(iso).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
};

const fmtDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(String(iso).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ---------------------------------------------------------------- api */
async function api(path, options = {}) {
  const res = await fetch(`/api/admin${path}`, {
    credentials: 'same-origin',
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  let data = null;
  try { data = await res.json(); } catch { /* bukan JSON */ }

  if (!res.ok) {
    if (res.status === 401) {
      showLogin();
      throw new Error('Sesi habis. Silakan login ulang.');
    }
    throw new Error(data?.error || `Permintaan gagal (${res.status}).`);
  }
  return data;
}

/* --------------------------------------------------------------- toast */
let toastTimer;
function toast(message, kind = 'ok') {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('is-error', kind === 'error');
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('is-show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-show');
    setTimeout(() => { el.hidden = true; }, 250);
  }, 3200);
}

/* --------------------------------------------------------------- modal */
function openModal(title, html) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html;
  $('#modal').hidden = false;
}
function closeModal() {
  $('#modal').hidden = true;
  $('#modalBody').innerHTML = '';
}

/* -------------------------------------------------------------- routing */
const state = {
  user: null,
  page: 'dashboard',
  products: [],
  stockDraft: new Map(),
};

function showLogin() {
  state.user = null;
  $('#appView').hidden = true;
  $('#loginView').hidden = false;
  $('#loginForm').reset();
}

function showApp(user) {
  state.user = user;
  $('#loginView').hidden = true;
  $('#appView').hidden = false;
  $('#userLabel').textContent = user.name || user.username;
  go('dashboard');
}

function go(page) {
  state.page = page;
  $$('.navitem').forEach((b) => b.classList.toggle('is-active', b.dataset.page === page));
  $$('.page').forEach((s) => { s.hidden = s.id !== `page-${page}`; });
  $('#pageTitle').textContent = {
    dashboard: 'Dashboard', orders: 'Pesanan', products: 'Produk & Stok', settings: 'Pengaturan',
  }[page];
  $('#sidebar')?.classList.remove('is-open');
  document.querySelector('.sidebar')?.classList.remove('is-open');

  if (page === 'dashboard') loadDashboard();
  if (page === 'orders') loadOrders();
  if (page === 'products') loadProducts();
  if (page === 'settings') loadSettings();
}

/* ============================================================== LOGIN === */
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const err = $('#loginError');
  err.hidden = true;

  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'Memeriksa…';

  try {
    const body = Object.fromEntries(new FormData(form));
    const data = await api('/login', { method: 'POST', body });
    showApp(data.user);
  } catch (ex) {
    err.textContent = ex.message;
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Masuk';
  }
});

$('#logoutBtn').addEventListener('click', async () => {
  try { await api('/logout', { method: 'POST' }); } catch { /* abaikan */ }
  showLogin();
});

/* ========================================================== DASHBOARD === */
async function loadDashboard() {
  const { stats, recent, lowStock, topProducts } = await api('/dashboard');

  const cards = [
    { label: 'Pesanan baru', value: stats.baru, hint: 'perlu dikonfirmasi', warn: stats.baru > 0 },
    { label: 'Pesanan hari ini', value: stats.hari_ini, hint: fmtDate(new Date().toISOString()) },
    { label: 'Pesanan aktif', value: stats.aktif, hint: 'belum selesai' },
    { label: 'Omzet hari ini', value: rupiah(stats.omzet_hari), hint: 'tanpa yang dibatalkan' },
    { label: 'Omzet bulan ini', value: rupiah(stats.omzet_bulan), hint: 'pesanan selesai' },
    { label: 'Stok habis', value: stats.stok_habis, hint: `${stats.stok_tipis} varian tipis`, warn: stats.stok_habis > 0 || stats.stok_tipis > 0 },
  ];

  $('#stats').innerHTML = cards.map((c) => `
    <div class="stat${c.warn ? ' stat--warn' : ''}">
      <p class="stat__label">${esc(c.label)}</p>
      <p class="stat__value">${esc(c.value)}</p>
      <p class="stat__hint">${esc(c.hint)}</p>
    </div>`).join('');

  const badge = $('#badgeOrders');
  badge.hidden = stats.baru === 0;
  badge.textContent = stats.baru;

  $('#recentTable').innerHTML = `
    <thead><tr><th>Kode</th><th>Pelanggan</th><th>Status</th><th class="num">Total</th></tr></thead>
    <tbody>${recent.length === 0
      ? '<tr><td colspan="4" class="empty">Belum ada pesanan.</td></tr>'
      : recent.map((o) => `
        <tr>
          <td class="mono">${esc(o.code)}<span class="table__sub">${esc(fmtDateTime(o.created_at))}</span></td>
          <td><span class="table__name">${esc(o.customer_name)}</span><span class="table__sub">${esc(o.phone)}</span></td>
          <td><span class="badge badge--${esc(o.status)}">${esc(STATUS_LABEL[o.status] ?? o.status)}</span></td>
          <td class="num">${esc(rupiah(o.total))}</td>
        </tr>`).join('')}
    </tbody>`;

  $('#lowStockTable').innerHTML = `
    <thead><tr><th>Varian</th><th class="num">Stok</th></tr></thead>
    <tbody>${lowStock.length === 0
      ? '<tr><td colspan="2" class="empty">Semua stok aman.</td></tr>'
      : lowStock.map((p) => `
        <tr>
          <td>${esc(p.name)}</td>
          <td class="num"><span class="stockchip ${p.stock === 0 ? 'stockchip--zero' : 'stockchip--low'}">${p.stock} ${esc(p.unit)}</span></td>
        </tr>`).join('')}
    </tbody>`;

  $('#topTable').innerHTML = `
    <thead><tr><th>Varian</th><th class="num">Terjual</th><th class="num">Omzet</th></tr></thead>
    <tbody>${topProducts.length === 0
      ? '<tr><td colspan="3" class="empty">Belum ada penjualan 30 hari terakhir.</td></tr>'
      : topProducts.map((p) => `
        <tr>
          <td>${esc(p.name)}</td>
          <td class="num">${p.qty}</td>
          <td class="num">${esc(rupiah(p.omzet))}</td>
        </tr>`).join('')}
    </tbody>`;
}

/* ============================================================= ORDERS === */
let orderDebounce;

$('#orderSearch').addEventListener('input', () => {
  clearTimeout(orderDebounce);
  orderDebounce = setTimeout(loadOrders, 320);
});
$('#orderStatus').addEventListener('change', loadOrders);

async function loadOrders() {
  const q = $('#orderSearch').value.trim();
  const status = $('#orderStatus').value;
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (status) params.set('status', status);
  params.set('limit', '100');

  const { orders } = await api(`/orders?${params}`);
  const table = $('#ordersTable');
  const empty = $('#ordersEmpty');

  empty.hidden = orders.length > 0;

  table.innerHTML = `
    <thead><tr>
      <th>Kode / Waktu</th><th>Pelanggan</th><th>Item</th>
      <th class="num">Total</th><th>Status</th><th>Aksi</th>
    </tr></thead>
    <tbody>${orders.map((o) => `
      <tr data-id="${o.id}">
        <td class="mono">${esc(o.code)}<span class="table__sub">${esc(fmtDateTime(o.createdAt))}</span></td>
        <td>
          <span class="table__name">${esc(o.customerName)}</span>
          <span class="table__sub">${esc(o.phone)}${o.pickup ? ' · ambil sendiri' : ''}</span>
        </td>
        <td>${o.items.length} item<span class="table__sub">${esc(o.items.map((i) => `${i.name} ×${i.qty}`).join(', ')).slice(0, 70)}</span></td>
        <td class="num">${esc(rupiah(o.total))}</td>
        <td><span class="badge badge--${esc(o.status)}">${esc(STATUS_LABEL[o.status] ?? o.status)}</span></td>
        <td>
          <div class="btnrow">
            <button class="iconbtn" data-action="detail" data-id="${o.id}" title="Detail pesanan" aria-label="Detail">☰</button>
            <select data-action="status" data-id="${o.id}" aria-label="Ubah status" style="width:auto;padding:5px 8px;font-size:12.5px">
              ${STATUS_FLOW.map((s) => `<option value="${s}"${s === o.status ? ' selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}
            </select>
          </div>
        </td>
      </tr>`).join('')}
    </tbody>`;

  // Event delegation untuk tabel pesanan
  table.onclick = async (ev) => {
    const btn = ev.target.closest('[data-action="detail"]');
    if (!btn) return;
    openOrderDetail(Number(btn.dataset.id));
  };

  table.onchange = async (ev) => {
    const sel = ev.target.closest('select[data-action="status"]');
    if (!sel) return;
    const id = Number(sel.dataset.id);
    const status = sel.value;

    if (status === 'dibatalkan' && !confirm('Batalkan pesanan ini? Stok akan dikembalikan otomatis.')) {
      sel.value = orders.find((o) => o.id === id)?.status ?? sel.dataset.prev ?? 'baru';
      return;
    }

    try {
      const res = await api(`/orders/${id}`, { method: 'PATCH', body: { status } });
      toast(res.stockRestored ? 'Pesanan dibatalkan, stok dikembalikan.' : 'Status pesanan diperbarui.');
      loadOrders();
      if (state.page === 'dashboard') loadDashboard();
    } catch (ex) {
      toast(ex.message, 'error');
      loadOrders();
    }
  };
}

async function openOrderDetail(id) {
  const { order } = await api(`/orders/${id}`);
  const rows = order.items.map((i) => `
    <div><span>${esc(i.name)} × ${i.qty}</span><strong>${esc(rupiah(i.subtotal))}</strong></div>`).join('');

  openModal(`Pesanan ${order.code}`, `
    <dl class="detail">
      <div class="detail__row"><dt>Status</dt><dd><span class="badge badge--${esc(order.status)}">${esc(STATUS_LABEL[order.status])}</span></dd></div>
      <div class="detail__row"><dt>Nama</dt><dd>${esc(order.customerName)}</dd></div>
      <div class="detail__row"><dt>WhatsApp</dt><dd>${esc(order.phone)}</dd></div>
      <div class="detail__row"><dt>${order.pickup ? 'Ambil sendiri' : 'Alamat'}</dt><dd>${esc(order.pickup ? 'Di tempat produksi' : order.address || '—')}</dd></div>
      <div class="detail__row"><dt>Tanggal kirim</dt><dd>${esc(fmtDate(order.deliveryDate))}</dd></div>
      <div class="detail__row"><dt>Dibuat</dt><dd>${esc(fmtDateTime(order.createdAt))}</dd></div>
      ${order.note ? `<div class="detail__row"><dt>Catatan</dt><dd>${esc(order.note)}</dd></div>` : ''}
    </dl>
    <div class="detail__items">${rows}</div>
    <div class="detail__total"><span>Total</span><span>${esc(rupiah(order.total))}</span></div>
    <div class="btnrow">
      <a class="btn btn--ghost btn--sm" href="https://wa.me/${esc(order.phone)}?text=${encodeURIComponent(`Halo ${order.customerName}, pesanan ${order.code} sudah kami terima.`)}" target="_blank" rel="noopener">Chat pelanggan</a>
      ${order.status === 'baru' ? `<button class="btn btn--primary btn--sm" data-confirm="${order.id}">Konfirmasi pesanan</button>` : ''}
    </div>
  `);

  const confirmBtn = $('#modalBody [data-confirm]');
  if (confirmBtn) {
    confirmBtn.onclick = async () => {
      await api(`/orders/${order.id}`, { method: 'PATCH', body: { status: 'dikonfirmasi' } });
      closeModal();
      toast('Pesanan dikonfirmasi.');
      loadOrders();
    };
  }
}

/* =========================================================== PRODUCTS === */
async function loadProducts() {
  const { products } = await api('/products');
  state.products = products;
  state.stockDraft.clear();

  $('#productsTable').innerHTML = `
    <thead><tr>
      <th>Produk</th><th class="num">Harga</th><th class="num">Stok</th>
      <th>Label</th><th>Status</th><th>Aksi</th>
    </tr></thead>
    <tbody>${products.map((p) => `
      <tr data-id="${p.id}">
        <td>
          <span class="table__name">${esc(p.name)}</span>
          <span class="table__sub">${esc([p.size, p.wrap].filter(Boolean).join(' · '))}${p.active ? '' : ' · nonaktif'}</span>
        </td>
        <td class="num">${esc(rupiah(p.price))}</td>
        <td class="num">
          <input type="number" min="0" step="1" value="${p.stock}" data-stock="${p.id}"
                 style="width:82px;text-align:right" aria-label="Stok ${esc(p.name)}">
        </td>
        <td>${p.badge ? `<span class="badge badge--disiapkan">${esc(p.badge)}</span>` : '<span class="table__sub">—</span>'}</td>
        <td>${p.active ? '<span class="badge badge--selesai">Aktif</span>' : '<span class="badge badge--off">Nonaktif</span>'}</td>
        <td>
          <div class="btnrow">
            <button class="iconbtn" data-edit="${p.id}" title="Edit produk" aria-label="Edit">✎</button>
            <button class="iconbtn iconbtn--danger" data-del="${p.id}" title="${p.active ? 'Nonaktifkan' : 'Aktifkan'}" aria-label="Hapus">${p.active ? '⏻' : '↻'}</button>
          </div>
        </td>
      </tr>`).join('')}
    </tbody>`;

  $$('#productsTable [data-stock]').forEach((inp) => {
    inp.addEventListener('input', () => state.stockDraft.set(Number(inp.dataset.stock), Number(inp.value)));
  });

  $('#productsTable').onclick = async (ev) => {
    const edit = ev.target.closest('[data-edit]');
    const del = ev.target.closest('[data-del]');
    if (edit) openProductForm(products.find((p) => p.id === Number(edit.dataset.edit)));
    if (del) {
      const p = products.find((x) => x.id === Number(del.dataset.del));
      if (!p) return;
      if (p.active) {
        if (!confirm(`Nonaktifkan "${p.name}"? Produk tidak tampil di website.`)) return;
        try {
          const res = await api(`/products/${p.id}`, { method: 'DELETE' });
          toast(res.deleted ? 'Produk dihapus.' : res.message || 'Produk dinonaktifkan.');
          loadProducts();
        } catch (ex) { toast(ex.message, 'error'); }
      } else {
        try {
          await api(`/products/${p.id}`, { method: 'PUT', body: { active: true } });
          toast('Produk diaktifkan kembali.');
          loadProducts();
        } catch (ex) { toast(ex.message, 'error'); }
      }
    }
  };
}

$('#saveStockBtn').addEventListener('click', async () => {
  if (state.stockDraft.size === 0) return toast('Tidak ada perubahan stok.', 'error');
  const items = [...state.stockDraft].map(([id, stock]) => ({ id, stock }));
  try {
    const res = await api('/products/stock', { method: 'POST', body: { items } });
    toast(`Stok ${res.updated} varian disimpan.`);
    loadProducts();
  } catch (ex) { toast(ex.message, 'error'); }
});

$('#addProductBtn').addEventListener('click', () => openProductForm(null));

function openProductForm(product) {
  const p = product ?? {};
  openModal(product ? `Edit ${p.name}` : 'Produk baru', `
    <form class="form" id="productForm">
      <div class="form-grid" style="padding:0">
        <label class="field field--full"><span>Nama produk</span>
          <input name="name" value="${esc(p.name ?? '')}" maxlength="80" required></label>
        <label class="field"><span>Ukuran</span>
          <input name="size" value="${esc(p.size ?? '')}" maxlength="40" placeholder="Besar / Sedang / Kecil"></label>
        <label class="field"><span>Kemasan</span>
          <input name="wrap" value="${esc(p.wrap ?? '')}" maxlength="40" placeholder="Plastik / Daun"></label>
        <label class="field"><span>Harga (Rp)</span>
          <input name="price" type="number" min="0" step="500" value="${p.price ?? 0}" required></label>
        <label class="field"><span>Stok</span>
          <input name="stock" type="number" min="0" step="1" value="${p.stock ?? 0}"></label>
        <label class="field"><span>Satuan</span>
          <input name="unit" value="${esc(p.unit ?? 'papan')}" maxlength="20"></label>
        <label class="field"><span>Label (opsional)</span>
          <input name="badge" value="${esc(p.badge ?? '')}" maxlength="30" placeholder="★ Best Seller"></label>
        <label class="field"><span>Catatan singkat</span>
          <input name="note" value="${esc(p.note ?? '')}" maxlength="60"></label>
        <label class="field"><span>Urutan tampil</span>
          <input name="sortOrder" type="number" min="0" step="1" value="${p.sort_order ?? 0}"></label>
      </div>
      <p class="form-error" id="productError" hidden></p>
      <div class="form-actions" style="padding:0">
        <button class="btn btn--primary" type="submit">${product ? 'Simpan perubahan' : 'Tambah produk'}</button>
        <button class="btn btn--ghost" type="button" id="cancelProduct">Batal</button>
      </div>
    </form>
  `);

  $('#cancelProduct').onclick = closeModal;

  $('#productForm').onsubmit = async (ev) => {
    ev.preventDefault();
    const body = Object.fromEntries(new FormData(ev.currentTarget));
    body.price = Number(body.price);
    body.stock = Number(body.stock);
    body.sortOrder = Number(body.sortOrder);
    try {
      if (product) await api(`/products/${product.id}`, { method: 'PUT', body });
      else await api('/products', { method: 'POST', body });
      closeModal();
      toast(product ? 'Produk diperbarui.' : 'Produk ditambahkan.');
      loadProducts();
    } catch (ex) {
      const err = $('#productError');
      err.textContent = ex.message;
      err.hidden = false;
    }
  };
}

/* =========================================================== SETTINGS === */
async function loadSettings() {
  const { settings } = await api('/settings');
  const form = $('#settingsForm');
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.name === 'order_open') el.checked = settings.order_open === '1';
    else if (settings[el.name] !== undefined) el.value = settings[el.name];
  }
}

$('#settingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const body = {
    business_name: form.business_name.value,
    tagline: form.tagline.value,
    wa_number: form.wa_number.value,
    email: form.email.value,
    address: form.address.value,
    hours: form.hours.value,
    announcement: form.announcement.value,
    delivery_note: form.delivery_note.value,
    min_order: Number(form.min_order.value || 0),
    shipping_fee: Number(form.shipping_fee.value || 0),
    order_open: $('#orderOpen').checked,
  };
  try {
    await api('/settings', { method: 'PUT', body });
    toast('Pengaturan disimpan.');
    loadSettings();
  } catch (ex) { toast(ex.message, 'error'); }
});

$('#passwordForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  try {
    await api('/password', {
      method: 'POST',
      body: { currentPassword: form.currentPassword.value, newPassword: form.newPassword.value },
    });
    toast('Password diganti. Silakan login ulang.');
    form.reset();
    setTimeout(showLogin, 900);
  } catch (ex) { toast(ex.message, 'error'); }
});

/* ============================================================== SHELL === */
$$('.navitem').forEach((b) => b.addEventListener('click', () => go(b.dataset.page)));
$$('[data-page]').forEach((b) => {
  if (!b.classList.contains('navitem')) b.addEventListener('click', () => go(b.dataset.page));
});

$('#menuToggle').addEventListener('click', () => {
  document.querySelector('.sidebar')?.classList.toggle('is-open');
});

$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

const clock = () => {
  $('#clock').textContent = new Date().toLocaleString('id-ID', {
    weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  });
};
clock();
setInterval(clock, 30_000);

$('#exportBtn').href = '/api/admin/export/orders.csv';

/* -------------------------------------------------------------- bootstrap */
(async function init() {
  try {
    const { user } = await api('/me');
    if (user) showApp(user);
    else showLogin();
  } catch {
    showLogin();
  }
})();