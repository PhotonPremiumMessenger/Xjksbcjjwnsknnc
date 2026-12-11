/* ============================================================
   ui-v2.js — мелкие улучшения интерфейса

   Подключается в конце страницы, когда разметка уже есть.

   Что делает:
     • нижняя панель разделов на телефоне;
     • подсветка активного пункта в шапке на всех страницах;
     • «волна» от нажатия на кнопках;
     • тонкая полоска прогресса прокрутки под шапкой;
     • плавное появление блоков, которые ещё не были замечены.
   ============================================================ */

'use strict';

(function () {
  const meta = document.querySelector('meta[name="anilingo-page"]');
  const fromMeta = meta ? String(meta.getAttribute('content') || '') : '';

  // Запасной вариант: имя страницы из адреса (у 404 и офлайн-заглушки меты нет)
  const fromPath = (function () {
    const file = window.location.pathname.split('/').pop() || 'index';
    return file.replace(/\.html$/i, '') || 'index';
  })();

  const page = fromMeta || fromPath;

  // Страницы, где нижняя панель мешает: там один сценарий — войти
  const NO_TABBAR = ['register', 'complete-profile', '404'];

  // Телефонная оболочка включается только на узком экране
  const MOBILE_MQ = window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;

  function isMobileShell() {
    return MOBILE_MQ ? MOBILE_MQ.matches : window.innerWidth <= 900;
  }

  /** С десктопа убираем нижнюю панель и поповер полностью. */
  function destroyTabbar() {
    const bar = document.querySelector('.v2-tabbar');
    if (bar) bar.remove();
    const sheet = document.getElementById('v2Sheet');
    if (sheet) sheet.remove();
    const backdrop = document.querySelector('.v2-sheet-backdrop');
    if (backdrop) backdrop.remove();
    sheetButton = null;
    document.body.classList.remove('v2-sheet-open');
  }

  /** Синхронизирует наличие панели с шириной окна. */
  function syncTabbarWithViewport() {
    if (isMobileShell()) buildTabbar();
    else destroyTabbar();
  }

  /* ---------- 1. Нижняя панель разделов ---------- */

  const TABS = [
    {
      id: 'index', href: './', label: 'Главная',
      icon: '<path d="M4 11.5 12 4l8 7.5"/><path d="M6.5 10.5V20h11v-9.5"/>'
    },
    {
      id: 'lessons', href: 'lessons', label: 'Уроки',
      icon: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M19 18v3H6.5A2.5 2.5 0 0 1 4 18.5"/>'
    },
    {
      id: 'flashcards', href: 'flashcards', label: 'Практика',
      icon: '<rect x="3.5" y="6.5" width="12" height="14" rx="2.5"/><path d="M8 3.5h9.5A2.5 2.5 0 0 1 20 6v10"/>'
    },
    {
      id: 'shop', href: 'shop', label: 'Магазин',
      icon: '<path d="M4 8h16l-1.2 11.2a1.8 1.8 0 0 1-1.8 1.6H7a1.8 1.8 0 0 1-1.8-1.6z"/><path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8"/>'
    },
    {
      id: 'more', label: 'Ещё', action: 'more',
      icon: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>'
    }
  ];

  // Куда ведёт «Ещё»: пункты собираются из настоящего меню .nav,
  // поэтому ничего не теряется, даже если меню поменяют в другом файле
  const SHEET_ACTIONS = [
    { id: 'settings', label: 'Настройки', hint: 'цвет, звук, аккаунт', kanji: '設', action: 'settings' },
    { id: 'design', label: 'Дизайн', hint: 'тема и палитра', kanji: '紋', action: 'design' }
  ];

  // Раздел «Профиль» подсвечивается и на связанных страницах
  const ALIASES = {
    lesson: 'lessons',
    tests: 'flashcards',
    grammar: 'flashcards',
    dictionary: 'flashcards',
    listening: 'flashcards',
    match: 'flashcards',
    game: 'flashcards',
    speed: 'flashcards',
    exam: 'flashcards',
    weakspots: 'flashcards',
    favorites: 'profile',
    rating: 'profile',
    settings: 'profile',
    promo: 'shop',
    anime: 'lessons',
    video: 'lessons'
  };

  /** 'video.html?x=1' → 'video' */
  function pageName(href) {
    return String(href || '')
      .replace(/\.html$/, '')
      .replace(/^\.?\//, '')
      .split(/[?#]/)[0] || 'index';
  }

  function buildTabbar() {
    if (NO_TABBAR.indexOf(page) !== -1) {
      document.body.classList.add('v2-no-tabbar');
      return;
    }

    // Нижняя панель — интерфейс телефона. На ПК её не создаём вовсе:
    // раньше разметка жила в DOM всегда и при старом закешированном
    // CSS «хвост» меню выглядывал из-под подвала на десктопе.
    if (!isMobileShell()) return;

    if (document.querySelector('.v2-tabbar')) return;

    const active = ALIASES[page] || page;

    const bar = document.createElement('nav');
    bar.className = 'v2-tabbar';
    bar.setAttribute('aria-label', 'Разделы сайта');

    bar.innerHTML = TABS.map(tab => {
      const isActive = tab.id === active;

      if (tab.action === 'more') {
        return `
          <button class="v2-tab v2-tab-more" type="button" aria-expanded="false"
                  aria-controls="v2Sheet" aria-label="Ещё: меню и настройки"
                  data-v2-sheet-toggle>
            <svg viewBox="0 0 24 24" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">${tab.icon}</svg>
            <span>${tab.label}</span>
          </button>`;
      }

      return `
        <a class="v2-tab${isActive ? ' is-active' : ''}" href="${tab.href}"
           ${isActive ? 'aria-current="page"' : ''}>
          <svg viewBox="0 0 24 24" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">${tab.icon}</svg>
          <span>${tab.label}</span>
        </a>`;
    }).join('');

    document.body.appendChild(bar);

    // Поповер рисуем сразу: так он открывается без задержки
    buildSheet(bar.querySelector('[data-v2-sheet-toggle]'), active);
  }

  /* ---------- 1.2 Поповер «Ещё» у нижней панели ---------- */

  let sheetButton = null;

  /** Ссылки из настоящего меню — чтобы никто не потерялся. */
  function sheetNavLinks() {
    const links = document.querySelectorAll('.nav .nav-link[href]');
    const seen = {};

    return Array.prototype.map.call(links, link => {
      const text = (link.textContent || '').replace(/\s+/g, ' ').trim();
      const href = link.getAttribute('href') || '#';
      const name = href.replace(/\.html$/, '').replace(/^\.\//, '').split(/[?#]/)[0] || 'index';

      return {
        label: text,
        href: href,
        kanji: (typeof KANJI !== 'undefined' && KANJI[name]) || '和',
        // Подсветку считаем ниже по адресу страницы, а не по классам в
        // разметке: на некоторых страницах «активными» были две ссылки
        // сразу (родитель и дочерний раздел), и в меню горело две строки.
        active: false
      };
    }).filter(item => {
      if (!item.label || seen[item.href]) return false;
      seen[item.href] = true;
      return true;
    });
  }

  function sheetIcon(path) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg>';
  }

  function buildSheet(toggle, active) {
    if (!toggle || document.getElementById('v2Sheet')) return;

    sheetButton = toggle;

    const authed = typeof isAuthorized === 'function' && Boolean(isAuthorized());

    // Гость не видит «Аккаунт», зато видит вход
    const accountLinks = authed
      ? [{ label: 'Профиль', href: 'profile', kanji: '私' }, { label: 'Рейтинг', href: 'rating', kanji: '番' }]
      : [{ label: 'Регистрация', href: 'register', kanji: '登' }, { label: 'Войти', href: 'register', kanji: '鍵' }];

    // В «Разделах» не повторяем то, что уже есть выше и ниже
    const shown = {};
    accountLinks.forEach(item => { shown[item.href] = true; });
    shown.settings = true;

    const here = pageName(window.location.pathname.split('/').pop() || 'index.html');
    const alias = (typeof ALIASES !== 'undefined' && ALIASES[here]) || here;

    const navLinks = sheetNavLinks().filter(item => {
      const name = item.href.replace(/\.html$/, '').replace(/^\.\//, '').split(/[?#]/)[0];
      if (shown[name] || shown[item.href]) return false;
      shown[name] = true;
      return true;
    });

    // Ровно одна подсветка: точное совпадение страницы, иначе её раздел
    const exact = navLinks.some(item => pageName(item.href) === here);
    navLinks.forEach(item => {
      const name = pageName(item.href);
      item.active = exact ? name === here : name === alias;
    });

    const backdrop = document.createElement('div');
    backdrop.className = 'v2-sheet-backdrop';
    backdrop.hidden = true;

    const sheet = document.createElement('div');
    sheet.className = 'v2-sheet';
    sheet.id = 'v2Sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'false');
    sheet.setAttribute('aria-label', 'Меню и настройки');

    sheet.innerHTML = `
      <div class="v2-sheet-head">
        <span class="v2-sheet-mark" aria-hidden="true">案</span>
        <span class="v2-sheet-headtext">
          <b>Меню</b>
          <small>всё в одном месте</small>
        </span>
        <button class="v2-sheet-close" type="button" data-v2-sheet-close aria-label="Закрыть">
          ${sheetIcon('<path d="M6 6l12 12M18 6 6 18"/>')}
        </button>
      </div>

      <div class="v2-sheet-quick">
        ${SHEET_ACTIONS.map(item => `
          <button class="v2-sheet-card" type="button" data-v2-sheet-action="${item.action}">
            <span class="v2-sheet-card-mark" aria-hidden="true">${item.kanji}</span>
            <b>${item.label}</b>
            <small>${item.hint}</small>
          </button>`).join('')}
      </div>

      ${navLinks.length ? `
      <div class="v2-sheet-group">
        <div class="v2-sheet-caption"><span>Разделы</span><i></i></div>
        <div class="v2-sheet-list">
          ${navLinks.map(item => `
            <a class="v2-sheet-row${item.active ? ' is-active' : ''}" href="${item.href}">
              <span class="v2-sheet-ico" aria-hidden="true">${item.kanji}</span>
              <span class="v2-sheet-label">${item.label}</span>
              <i class="v2-sheet-arrow" aria-hidden="true">›</i>
            </a>`).join('')}
        </div>
      </div>` : ''}

      <div class="v2-sheet-group">
        <div class="v2-sheet-caption"><span>Помощь</span><i></i></div>
        <div class="v2-sheet-list">
          <a class="v2-sheet-row" href="support" data-v2-support>
            <span class="v2-sheet-ico" aria-hidden="true">助</span>
            <span class="v2-sheet-label">Поддержка</span>
            <span class="v2-support-count" hidden></span>
            <i class="v2-sheet-arrow" aria-hidden="true">›</i>
          </a>
        </div>
      </div>

      <div class="v2-sheet-group">
        <div class="v2-sheet-caption"><span>${authed ? 'Аккаунт' : 'Вход'}</span><i></i></div>
        <div class="v2-sheet-list">
          ${accountLinks.map(item => `
            <a class="v2-sheet-row" href="${item.href}">
              <span class="v2-sheet-ico" aria-hidden="true">${item.kanji}</span>
              <span class="v2-sheet-label">${item.label}</span>
              <i class="v2-sheet-arrow" aria-hidden="true">›</i>
            </a>`).join('')}
        </div>
      </div>

      <div class="v2-sheet-foot">AniLingo · 日本語</div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(sheet);

    // Открытие и закрытие
    toggle.addEventListener('click', event => {
      event.preventDefault();
      setSheetOpen(!sheet.classList.contains('is-open'));
    });

    backdrop.addEventListener('click', () => setSheetOpen(false));

    sheet.addEventListener('click', event => {
      const closeButton = event.target.closest('[data-v2-sheet-close]');
      if (closeButton) {
        setSheetOpen(false);
        return;
      }

      const support = event.target.closest('[data-v2-support]');
      if (support && typeof window.openSupportChat === 'function') {
        event.preventDefault();
        setSheetOpen(false);
        window.openSupportChat();
        return;
      }

      const action = event.target.closest('[data-v2-sheet-action]');
      if (action) {
        event.preventDefault();
        const name = action.getAttribute('data-v2-sheet-action');
        setSheetOpen(false);

        window.setTimeout(() => {
          if (name === 'design' && typeof toggleDesignPanel === 'function') toggleDesignPanel();
          if (name === 'settings') window.location.href = 'settings';
        }, 160);
        return;
      }

      // Переход по ссылке — просто закрываем окошко
      if (event.target.closest('a')) setSheetOpen(false);
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && sheet.classList.contains('is-open')) setSheetOpen(false);
    });

    // Повернули телефон или открыли на компьютере — окошко убираем
    window.addEventListener('resize', () => {
      if (window.innerWidth > 900 && sheet.classList.contains('is-open')) setSheetOpen(false);
    });
  }

  function setSheetOpen(open) {
    const sheet = document.getElementById('v2Sheet');
    const backdrop = document.querySelector('.v2-sheet-backdrop');
    if (!sheet) return;

    sheet.classList.toggle('is-open', open);
    if (backdrop) {
      if (open) backdrop.hidden = false;
      backdrop.classList.toggle('is-open', open);
      if (!open) window.setTimeout(() => { backdrop.hidden = true; }, 200);
    }

    if (sheetButton) {
      sheetButton.classList.toggle('is-open', open);
      sheetButton.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    document.body.classList.toggle('v2-sheet-open', open);
  }


  /* ---------- 1.5 Иероглиф-подпись страницы ---------- */

  // Один крупный знак в углу заголовка: сразу видно, в каком разделе ты
  const KANJI = {
    index: '始', lessons: '学', lesson: '授', anime: '動', tests: '試',
    grammar: '文', dictionary: '辞', video: '映', profile: '私', rating: '番',
    shop: '店', settings: '設', exam: '験', flashcards: '札', match: '合',
    listening: '聴', speed: '速', game: '組', weakspots: '弱', favorites: '好',
    search: '探', updates: '新', about: '社', promo: '券', privacy: '秘',
    terms: '規', register: '登', 'complete-profile': '名'
  };

  function addKanji() {
    const kanji = KANJI[page];
    if (!kanji) return;

    const hero = document.querySelector('.catalog-hero .container');
    if (!hero || hero.querySelector('.v2-hero-kanji')) return;

    const mark = document.createElement('span');
    mark.className = 'v2-hero-kanji';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = kanji;
    hero.appendChild(mark);
  }

  /* ---------- 2. Активный пункт шапки ---------- */

  function syncHeader() {
    const links = document.querySelectorAll('.nav .nav-link[href]');
    if (!links.length) return;

    const here = page || 'index';

    links.forEach(link => {
      // Сначала снимаем статичный .active из разметки: иначе на странице
      // «Аниме» горели сразу два пункта — свой и «Уроки» по алиасу ниже.
      link.classList.remove('active');

      const href = (link.getAttribute('href') || '').replace(/\.html$/, '').replace(/^\.\//, '');
      const name = href.split(/[?#]/)[0] || 'index';
      const target = name === '' ? 'index' : name;

      // «Аниме» имеет собственный пункт в шапке — в алиасы «Уроков»
      // его не включаем, иначе подсвечиваются оба.
      const match = target === here
        || (target === 'lessons' && (here === 'lesson' || here === 'video'))
        || (target === 'tests' && ['tests', 'exam', 'flashcards', 'match', 'game', 'speed'].indexOf(here) !== -1)
        || (target === 'grammar' && ['grammar', 'dictionary', 'listening', 'weakspots'].indexOf(here) !== -1);

      if (match) link.classList.add('active');
    });
  }

  /* ---------- 3. Волна от нажатия ---------- */

  function ripple(event) {
    const button = event.target.closest('.btn, .v2-palette, .nav-design, .notify-bell');
    if (!button) return;
    if (button.classList.contains('ripple-off')) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const rect = button.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 1.6;

    const wave = document.createElement('span');
    wave.className = 'v2-ripple';
    wave.style.width = size + 'px';
    wave.style.height = size + 'px';
    wave.style.left = (event.clientX - rect.left - size / 2) + 'px';
    wave.style.top = (event.clientY - rect.top - size / 2) + 'px';

    button.appendChild(wave);
    setTimeout(() => wave.remove(), 620);
  }

  /* ---------- 5. Старт ---------- */

  function addDesktopSupportLink() {
    const group = document.querySelector('.nav-more-panel .nav-group[data-group="other"]');
    const list = group && group.querySelector('.nav-group-list');
    if (!list || list.querySelector('a[href="support"]')) return;
    const link = document.createElement('a');
    link.href = 'support';
    link.innerHTML = '<b>Поддержка</b><span>чат и помощь</span>';
    list.appendChild(link);
    const count = group.querySelector('.nav-group-count');
    if (count) count.textContent = String(list.querySelectorAll('a').length);
  }

  function start() {
    addDesktopSupportLink();
    // Сначала подсветка меню: поповер собирается из него и копирует активный пункт
    syncHeader();
    syncTabbarWithViewport();
    addKanji();

    // Поворот телефона или ресайз окна через 900px: панель появляется
    // и исчезает вместе с форм-фактором, а не только после перезагрузки
    if (MOBILE_MQ) {
      const onCross = () => syncTabbarWithViewport();
      if (typeof MOBILE_MQ.addEventListener === 'function') MOBILE_MQ.addEventListener('change', onCross);
      else if (typeof MOBILE_MQ.addListener === 'function') MOBILE_MQ.addListener(onCross);
    }

    document.addEventListener('pointerdown', ripple, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
