/* Hoàng Nhân POS landing — mockup behaviour. No dependencies. */
(() => {
  const cfg = window.SITE_CONFIG || {};
  const isTodo = v => !v || /^TODO_/.test(v);
  const digits = v => String(v).replace(/[^\d+]/g, '');
  const telHref = v => {
    const d = digits(v);
    if (d.startsWith('+')) return 'tel:' + d;
    if (d.startsWith('0')) return 'tel:+84' + d.slice(1);
    return 'tel:' + d;
  };
  const hrefs = {
    zalo:  isTodo(cfg.zalo)  ? '#lien-he' : 'https://zalo.me/' + digits(cfg.zalo),
    phone: isTodo(cfg.phone) ? '#lien-he' : telHref(cfg.phone),
    email: isTodo(cfg.email) ? '#lien-he' : 'mailto:' + cfg.email + '?subject=' + encodeURIComponent('Triển khai Hoàng Nhân POS')
  };
  document.querySelectorAll('[data-contact]').forEach(a => {
    const k = a.dataset.contact; a.href = hrefs[k];
    if (k === 'zalo' && !isTodo(cfg.zalo)) { a.target = '_blank'; a.rel = 'noopener'; }
  });
  document.querySelectorAll('[data-contact-text]').forEach(el => {
    const k = el.dataset.contactText, v = cfg[k] || '';
    el.textContent = (el.textContent.startsWith('Gọi') ? 'Gọi ' : '') + v;
  });
  document.querySelectorAll('[data-year]').forEach(el => el.textContent = new Date().getFullYear());


  /* header border after scroll */
  const nav = document.querySelector('[data-nav]');
  const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* mobile menu: <dialog> + focus loop + return focus; Esc handled natively */
  const menu = document.getElementById('menu');
  const openBtn = document.querySelector('[data-menu-open]');
  const focusables = () => [...menu.querySelectorAll('a[href],button:not([disabled])')];
  openBtn.addEventListener('click', () => { menu.showModal(); openBtn.setAttribute('aria-expanded', 'true'); focusables()[0]?.focus(); });
  const close = () => { if (menu.open) menu.close(); openBtn.setAttribute('aria-expanded', 'false'); };
  menu.addEventListener('close', () => { openBtn.setAttribute('aria-expanded', 'false'); openBtn.focus(); });
  menu.querySelector('[data-menu-close]').addEventListener('click', close);
  menu.querySelectorAll('[data-menu-link]').forEach(a => a.addEventListener('click', close));
  menu.addEventListener('click', e => { if (e.target === menu) close(); });
  menu.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables(), first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  matchMedia('(min-width:1024px)').addEventListener('change', e => e.matches && close());

  /* module tabs: WAI-ARIA tabs, manual activation by click/Enter, arrows move + select */
  const tabs = [...document.querySelectorAll('[role=tab]')];
  const select = (t, focus) => {
    tabs.forEach(x => {
      const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1;
      const p = document.getElementById(x.getAttribute('aria-controls')); p.hidden = !on;
      if (on) { p.classList.remove('is-switching'); void p.offsetWidth; p.classList.add('is-switching'); }
    });
    if (focus) t.focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', e => {
      const k = e.key; let n = null;
      if (k === 'ArrowDown' || k === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
      if (k === 'ArrowUp' || k === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
      if (k === 'Home') n = tabs[0]; if (k === 'End') n = tabs[tabs.length - 1];
      if (n) { e.preventDefault(); select(n, true); }
    });
  });

  /* dealt moment: closing statement underline draws once in view */
  const st = document.querySelector('[data-moment]');
  if (st) {
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) st.classList.add('is-in');
    else new IntersectionObserver((es, o) => es.forEach(e => { if (e.isIntersecting) { st.classList.add('is-in'); o.disconnect(); } }), { threshold: .6 }).observe(st);
  }
})();
