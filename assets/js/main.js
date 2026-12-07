/* ==========================================================================
   Tempe DD — main.js
   --------------------------------------------------------------------------
   Nomor WhatsApp diatur di assets/js/config.js
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------- WhatsApp links */
  // Nomor diambil dari config.js. Kalau backend jalan, order.js akan menimpa
  // semua link ini dengan nomor dari database.
  const WA_NUMBER =
    window.Tempe?.state?.site?.business?.waNumber ||
    window.TEMPE_CONFIG?.waNumber ||
    '6281234567890';

  const waLink = (message) =>
    `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(message)}`;

  document.querySelectorAll('[data-wa]').forEach((el) => {
    // Jangan timpa link yang sudah diisi dari database.
    if (el.dataset.waReady === '1') return;
    el.href = waLink(el.dataset.wa.trim());
    el.setAttribute('target', '_blank');
    el.setAttribute('rel', 'noopener noreferrer');
  });

  /* ---------------------------------------------------- sticky header state */
  const header = document.getElementById('header');

  const onScroll = () => {
    if (!header) return;
    header.classList.toggle('is-stuck', window.scrollY > 8);
  };

  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  /* ------------------------------------------------------ mobile navigation */
  const toggle = document.getElementById('navToggle');
  const links = document.getElementById('navLinks');

  if (toggle && header && links) {
    const iconOpen = toggle.querySelector('.icon-open');
    const iconClose = toggle.querySelector('.icon-close');

    const setOpen = (open) => {
      header.classList.toggle('nav-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Tutup menu navigasi' : 'Buka menu navigasi');
      if (iconOpen) iconOpen.style.display = open ? 'none' : '';
      if (iconClose) iconClose.style.display = open ? '' : 'none';
    };

    toggle.addEventListener('click', () => {
      setOpen(!header.classList.contains('nav-open'));
    });

    links.addEventListener('click', (e) => {
      if (e.target.closest('a')) setOpen(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && header.classList.contains('nav-open')) {
        setOpen(false);
        toggle.focus();
      }
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 860) setOpen(false);
    });
  }

  /* ------------------------------------------------------------ reveal anim */
  const revealables = document.querySelectorAll('[data-reveal]');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealables.forEach((el) => el.classList.add('is-visible'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }
    );

    revealables.forEach((el, i) => {
      el.style.transitionDelay = `${Math.min(i % 4, 3) * 70}ms`;
      io.observe(el);
    });
  }

  /* ----------------------------------------------------------- FAQ: one open */
  const faqItems = document.querySelectorAll('.faq__item');

  faqItems.forEach((item) => {
    item.addEventListener('toggle', () => {
      if (!item.open) return;
      faqItems.forEach((other) => {
        if (other !== item) other.open = false;
      });
    });
  });

  /* ------------------------------------------------------------ footer year */
  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());
})();
