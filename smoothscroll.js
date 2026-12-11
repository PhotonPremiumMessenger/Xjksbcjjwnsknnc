/* ============================================================
   smoothscroll.js — плавная прокрутка

   1) Ссылки-якоря и кнопка «наверх» прокручивают плавно —
      нативным scrollTo({ behavior: 'smooth' }): его рисует
      композитор браузера, поэтому кадры не дёргаются.
   2) Колесо мыши НЕ перехватывается. Раньше здесь жил свой
      инерционный скролл на rAF: preventDefault у wheel,
      покадровый window.scrollTo и getComputedStyle по всем
      предкам на каждый тик колеса. Страница на десктопе
      заметно подлагивала — нативный скролл быстрее и плавнее.

   Отключается при «меньше движения», выключенных анимациях
   и на тач-экранах (там всё нативно и так).
   ============================================================ */

'use strict';

/* ---------- Условия работы ---------- */

/** Нужна ли плавная прокрутка. */
function smoothScrollEnabled() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;

  // Настройка «Анимации» в интерфейсе
  if (typeof prefValue === 'function' && prefValue('interface.animations', true) === false) return false;

  // Тач-устройства прокручивают нативно — не мешаем
  if (window.matchMedia && window.matchMedia('(hover: none)').matches) return false;

  return true;
}

/** Максимальная прокрутка страницы. */
function maxScroll() {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

/* ---------- Анимация ---------- */

/**
 * Плавно прокручивает к позиции (нативно, через композитор).
 * Имя и поведение сохранены: этой функцией пользуется scrolltop.js.
 */
function smoothScrollTo(top) {
  const target = Math.min(maxScroll(), Math.max(0, Math.round(top)));

  if (!smoothScrollEnabled()) {
    window.scrollTo(0, target);
    return;
  }

  window.scrollTo({ top: target, behavior: 'smooth' });
}

/** Останавливает текущую плавную прокрутку (совместимость API). */
function stopSmoothScroll() {
  window.scrollTo(0, window.scrollY);
}

/* ---------- Якоря ---------- */

function onAnchorClick(event) {
  const link = event.target.closest ? event.target.closest('a[href^="#"]') : null;
  if (!link) return;

  const hash = link.getAttribute('href');
  if (!hash || hash === '#') return;

  const target = document.querySelector(hash);
  if (!target) return;

  event.preventDefault();

  const header = document.querySelector('.header');
  const offset = (header ? header.offsetHeight : 0) + 14;
  const top = target.getBoundingClientRect().top + window.scrollY - offset;

  smoothScrollTo(top);

  if (history.replaceState) history.replaceState(null, '', hash);
}

/* ---------- Старт ---------- */

document.addEventListener('DOMContentLoaded', () => {
  document.addEventListener('click', onAnchorClick);

  // Плавный возврат наверх при переходе между страницами
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
});

window.smoothScrollTo = smoothScrollTo;
window.stopSmoothScroll = stopSmoothScroll;
