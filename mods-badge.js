/* ============================================================
   mods-badge.js — кнопка «Панель модера» на обычных страницах

   Показывается только тем, у кого есть доступ: модератору с
   токеном панели или владельцу, вошедшему на сайт. Гостям и
   обычным людям её не видно вовсе — и запросов лишних нет.

   Заодно тянет уведомления панели в обычный центр уведомлений
   сайта (колокольчик): «пришло новое обращение», «гл. модер
   написал», «тебе передали обращение».
   ============================================================ */

'use strict';

(function () {
  const MOD_TOKEN = 'anilingo_mods_token';
  const SITE_TOKEN = 'anilingo_token';
  const SEEN_KEY = 'anilingo_mods_seen';
  const POLL_MS = 25000;

  let button = null;
  let badge = null;
  let timer = null;
  let lastUnread = 0;

  // Что уже показывали в колокольчике сайта: чтобы одно событие
  // не всплывало при каждом опросе
  const rememberedIds = [];

  function token() {
    try {
      return localStorage.getItem(MOD_TOKEN) || localStorage.getItem(SITE_TOKEN) || '';
    } catch (error) {
      return '';
    }
  }

  function seen() {
    try {
      return Number(localStorage.getItem(SEEN_KEY)) || 0;
    } catch (error) {
      return 0;
    }
  }

  function remember(id) {
    try {
      localStorage.setItem(SEEN_KEY, String(id));
    } catch (error) {
      // приватный режим
    }
  }

  async function request(path) {
    const response = await fetch(path, {
      headers: { authorization: 'Bearer ' + token() }
    });

    if (!response.ok) throw new Error('нет доступа');
    return response.json();
  }

  function paint(unread) {
    if (!button) return;

    lastUnread = unread;
    badge.hidden = !unread;
    badge.textContent = unread > 99 ? '99+' : String(unread);
    button.title = unread ? 'Панель модера: ' + unread + ' новое' : 'Панель модера';
  }

  function show(roleLabel) {
    if (button) return;

    button = document.createElement('a');
    button.href = '/mods.html';
    button.className = 'mods-site-button';
    button.setAttribute('aria-label', 'Панель модера');
    button.innerHTML = '<span class="mods-site-icon">🛡️</span><span class="mods-site-text">Панель модера</span>';

    badge = document.createElement('span');
    badge.className = 'mods-site-badge';
    badge.hidden = true;
    button.appendChild(badge);

    if (roleLabel) button.title = 'Панель модера · ' + roleLabel;

    document.body.appendChild(button);

    addMenuEntry();
  }

  /**
   * Ссылки на панель там, где их ищут глазами: в меню «Разное»
   * и на своей странице профиля.
   *
   * Плавающая кнопка в углу — удобно, но её легко не заметить:
   * владелец именно так и не нашёл панель. Пункт в меню виден
   * всегда и называется человеческими словами.
   */
  function addMenuEntry() {
    // Меню «Разное»: там же, где «Настройки»
    const group = document.querySelector('.nav-more-panel [data-group="other"] .nav-group-list');

    if (group && !group.querySelector('.mods-menu-link')) {
      const link = document.createElement('a');
      link.href = 'mods.html';
      link.className = 'mods-menu-link';
      link.innerHTML = '<b>Панель модератора</b><span>обращения и жалобы</span>';
      group.appendChild(link);

      // Счётчик группы в шапке меню не должен врать
      const counter = group.parentElement.querySelector('.nav-group-count');
      if (counter) counter.textContent = String(group.querySelectorAll('a').length);

      // Мобильное меню собирается копией панели и может быть уже готово —
      // тогда досыпаем пункт и туда, иначе с телефона панель не найти
      const drawer = document.querySelector('.mobile-more');

      if (drawer && !drawer.querySelector('.mods-menu-link')) {
        const clone = document.createElement('a');
        clone.href = 'mods.html';
        clone.className = 'nav-link mods-menu-link';
        clone.innerHTML = '<b>Панель модератора</b>';
        drawer.appendChild(clone);
      }
    }

    // Профиль: рядом с «Настройки» и «Магазин»
    const actions = document.querySelector('.profile-actions');

    if (actions && !actions.querySelector('.mods-profile-link')) {
      const link = document.createElement('a');
      link.href = 'mods.html';
      link.className = 'btn btn-outline mods-profile-link';
      link.textContent = 'Панель модератора';
      actions.appendChild(link);
    }
  }

  function injectStyle() {
    if (document.getElementById('modsBadgeStyle')) return;

    const style = document.createElement('style');
    style.id = 'modsBadgeStyle';
    style.textContent = `
      .mods-site-button {
        position: fixed;
        left: 18px;
        bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        z-index: 60;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 10px 14px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(20, 20, 19, 0.92);
        -webkit-backdrop-filter: blur(10px);
        backdrop-filter: blur(10px);
        color: #fff;
        font-size: 13px;
        font-weight: 500;
        text-decoration: none;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
        transition: transform 0.15s ease, background 0.15s ease;
      }
      .mods-site-button:hover { background: rgba(32, 32, 30, 0.96); transform: translateY(-1px); }
      .mods-site-button.compact { padding: 9px 12px; }
      .mods-site-button.compact .mods-site-text { display: inline; font-size: 12px; }
      .mods-site-icon { font-size: 15px; line-height: 1; }
      .mods-site-badge {
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: 999px;
        background: #f87171;
        color: #1b0909;
        font-size: 11px;
        font-weight: 700;
        line-height: 18px;
        text-align: center;
      }
      @media (max-width: 640px) {
        .mods-site-button { left: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); padding: 9px 12px; }
        .mods-site-button .mods-site-text { display: inline; font-size: 12px; }
      }
      @media print { .mods-site-button { display: none; } }
    `;

    document.head.appendChild(style);
  }

  /** Новые уведомления панели — в обычный колокольчик сайта. */
  function pushToSite(items) {
    if (typeof pushNotification !== 'function') return;

    items.forEach(item => {
      const key = 'mods-' + item.id;
      if (rememberedIds.indexOf(key) !== -1) return;

      rememberedIds.push(key);
      pushNotification('system', item.from_name ? item.from_name + ' · поддержка' : 'Поддержка', item.text);
    });
  }

  async function tick() {
    if (document.hidden) return;

    try {
      const entry = await request('/api/mods/entry');

      if (!entry || !entry.show) {
        if (button) {
          button.remove();
          button = null;
          badge = null;
        }
        return;
      }

      show(entry.roleLabel);
      paint(Number(entry.unread) || 0);

      const before = seen();
      const data = await request('/api/mods/notifications?since=' + before);

      if (data && data.items && data.items.length) {
        // Приходят новые сверху; запоминаем самый большой id
        const maxId = data.items.reduce((top, item) => Math.max(top, Number(item.id) || 0), before);
        remember(maxId);

        // На самом первом заходе не вываливаем всю историю
        if (before > 0) pushToSite(data.items.slice(0, 3));
      }
    } catch (error) {
      // не модератор, нет сети, сессия истекла — молча
    }
  }

  function start() {
    if (!token()) return;

    injectStyle();
    tick();

    timer = setInterval(tick, POLL_MS);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick();
    });

    // Выход из панели в другой вкладке — убираем кнопку
    window.addEventListener('storage', event => {
      if (event.key !== MOD_TOKEN || event.newValue) return;

      if (button) {
        button.remove();
        button = null;
        badge = null;
      }

      if (timer) clearInterval(timer);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
