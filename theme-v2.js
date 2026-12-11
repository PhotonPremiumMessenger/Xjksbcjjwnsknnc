/* ============================================================
   theme-v2.js — палитры из двух цветов

   Подключается сразу после boot.js, то есть до первой отрисовки:
   браузер ещё не показал страницу, а цвета уже стоят нужные.

   Что здесь есть:

     1. Шесть готовых пар «фон + акцент». Первая — основная,
        её видит каждый, кто заходит впервые: тёмно-синий
        #101A46 и электрик #245BFF.
     2. Своя пара: человек выбирает два цвета сам.
     3. Отрисовка карточек палитры в панели «Дизайн» и в
        настройках (вкладка «Интерфейс»).

   Приоритет цвета акцента — как раньше: тема магазина, потом
   свой цвет, потом готовая палитра акцента, потом радуга,
   и только если ничего не выбрано — акцент палитры.
   ============================================================ */

'use strict';

(function () {
  // Режим SAO ставим сразу, ещё до отрисовки: иначе после загрузки
  // страница на кадр «мигает» обычным оформлением.
  try {
    if (localStorage.getItem('anilingo_sao') === 'on') {
      document.documentElement.classList.add('sao-boot');
      if (document.body) document.body.classList.add('theme-sao');
      else document.addEventListener('DOMContentLoaded', () => {
        document.body.classList.add('theme-sao');
      }, { once: true });
    }
  } catch (e) { /* приватный режим */ }

  const PALETTE_KEY = 'anilingo_palette';
  // Отметка «палитру выбрали руками»: тогда она важнее темы магазина
  const MANUAL_KEY = 'anilingo_palette_manual';
  const CUSTOM_KEY = 'anilingo_palette_custom';

  /* ---------- Палитры ---------- */

  /**
   * Пара цветов: фон (тёмный) и акцент (яркий).
   * id уходит в data-palette и в localStorage.
   */
  const PALETTES = [
    {
      /* Единственная основная пара сайта: тёплый графит и терракота */
      id: 'sumi', name: 'Тёмная', bg: '#141413', deep: '#0E0E0D', elev: '#1F1E1B',
      accent: '#C96442', ink: '#17120F'
    },
    {
      /* Сакура — та же тёплая поверхность, но акцент розовый */
      id: 'sakura', name: 'Сакура', bg: '#1A1211', deep: '#120C0B', elev: '#241A18',
      accent: '#E0868F', ink: '#1B1010'
    }
  ];

  /* Разрешённые палитры. Всё остальное — старые «Индиго», «Кислота»,
     «Кровь» и прочие — при загрузке приводим к тёплой паре. */
  const PALETTE_IDS = PALETTES.map(item => item.id);

  /* Копии таблиц из customize.js, shop.js и boot.js: этот файл
     грузится раньше них и не может их спросить. */
  const PRESETS = {
    graphite: [220, 6, 64],
    steel: [212, 14, 60],
    sky: [205, 88, 62],
    mint: [158, 68, 56],
    violet: [268, 78, 68],
    crimson: [352, 78, 64],
    sakura: [340, 88, 76],
    ice: [186, 78, 66]
  };

  const SHOP_THEMES = {
    'theme-sakura-plus': '#FF9EC0',
    'theme-midnight': '#7DB7FF',
    'theme-neon': '#5EEAD4',
    'theme-gold': '#FFD166'
  };

  /* ---------- Чтение хранилища ---------- */

  function read(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function readJSON(key) {
    try {
      const value = localStorage.getItem(key);
      const parsed = value ? JSON.parse(value) : null;
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (error) {
      return null;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      // приватный режим — просто не запоминаем
    }
  }

  /* ---------- Цвет ---------- */

  /** #RRGGBB (или #RGB) → { h, s, l } в процентах. */
  function hexToHsl(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(clean)) return null;

    const full = clean.length === 3
      ? clean.split('').map(ch => ch + ch).join('')
      : clean;

    const r = parseInt(full.slice(0, 2), 16) / 255;
    const g = parseInt(full.slice(2, 4), 16) / 255;
    const b = parseInt(full.slice(4, 6), 16) / 255;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;

    let h = 0;
    if (delta) {
      if (max === r) h = ((g - b) / delta) % 6;
      else if (max === g) h = (b - r) / delta + 2;
      else h = (r - g) / delta + 4;
    }

    h = Math.round(h * 60);
    if (h < 0) h += 360;

    const l = (max + min) / 2;
    const s = delta ? delta / (1 - Math.abs(2 * l - 1)) : 0;

    return { h: h, s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  /**
   * Цвет текста на акцентной кнопке.
   *
   * Считаем настоящий контраст обоих вариантов и берём лучший: на
   * ржаво-оранжевом белый проигрывает, на кислотном — наоборот.
   */
  function inkFor(hex) {
    const dark = '#0B1020';
    const light = '#FFFFFF';
    return contrastRatio(hex, dark) > contrastRatio(hex, light) ? dark : light;
  }

  /** Относительная яркость цвета по WCAG. */
  function luminance(hex) {
    const clean = normalizeHex(hex, '#000000').slice(1);
    const parts = [0, 2, 4].map(index => {
      const value = parseInt(clean.slice(index, index + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    });

    return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2];
  }

  /** Контраст двух цветов: 1…21. */
  function contrastRatio(a, b) {
    const first = luminance(a);
    const second = luminance(b);
    const hi = Math.max(first, second);
    const lo = Math.min(first, second);
    return (hi + 0.05) / (lo + 0.05);
  }

  /** Приводит значение к #RRGGBB, чтобы его понял input[type=color]. */
  function normalizeHex(value, fallback) {
    const clean = String(value || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(clean)) return clean.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(clean)) {
      return ('#' + clean.slice(1).split('').map(ch => ch + ch).join('')).toUpperCase();
    }
    return fallback;
  }

  /* ---------- Состояние ---------- */

  function customPair() {
    const pair = readJSON(CUSTOM_KEY);
    if (!pair || !pair.bg || !pair.accent) return null;
    return {
      bg: normalizeHex(pair.bg, '#101A46'),
      accent: normalizeHex(pair.accent, '#245BFF')
    };
  }

  /** Сохранённая палитра; если своей пары нет — пара по умолчанию. */
  function currentPalette() {
    const pair = customPair();
    if (pair) {
      return {
        id: 'custom',
        name: 'Своя пара',
        bg: pair.bg,
        deep: darken(pair.bg, 0.55),
        elev: lighten(pair.bg, 0.08),
        accent: pair.accent,
        ink: inkFor(pair.accent)
      };
    }

    const id = read(PALETTE_KEY, 'sumi');
    const found = PALETTES.find(item => item.id === id);
    return found || PALETTES[0];
  }

  /** #RRGGBB → насколько темнее (0…1) для глубокого фона. */
  function darken(hex, amount) {
    return shift(hex, -Math.round(255 * amount));
  }

  function lighten(hex, amount) {
    return shift(hex, Math.round(255 * amount * 0.5));
  }

  function shift(hex, delta) {
    const clean = normalizeHex(hex, '#101A46').slice(1);
    const parts = [0, 2, 4].map(index => {
      const value = parseInt(clean.slice(index, index + 2), 16) + delta;
      return Math.max(0, Math.min(255, value));
    });

    return '#' + parts.map(value => value.toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  /* ---------- Применение ---------- */

  /**
   * Ставит цвета на страницу.
   * @param {object} options — { quiet: true } чтобы не показывать уведомление
   */
  function applyColors(options) {
    const opts = options || {};
    const palette = currentPalette();
    const root = document.documentElement;
    const body = document.body;

    // Пара фона — её читает CSS через --pal-*
    // v2.css задаёт значения и на body, поэтому одного :root недостаточно.
    [root, body].forEach(node => {
      if (!node) return;
      node.style.setProperty('--pal-bg', palette.bg);
      node.style.setProperty('--pal-bg-deep', palette.deep);
      node.style.setProperty('--pal-elev', palette.elev);
    });

    // Акцент: что важнее — решает человек, а не палитра
    const accent = resolveAccent(palette);
    // --pal-accent в CSS считается из --accent-hue/sat/l, поэтому
    // достаточно поставить три числа: дальше всё подхватится само
    const accentInk = inkFor(accent.hex);
    // style.css задаёт --accent-ink прямо на body; одной переменной на
    // :root недостаточно — наследование её не перебивает. Обновляем оба,
    // чтобы ручная палитра сохраняла контраст и у кнопок внутри страницы.
    root.style.setProperty('--accent-ink', accentInk);
    if (body) body.style.setProperty('--accent-ink', accentInk);

    if (accent.hsl) {
      const hsl = accent.hsl;
      // Ставим и на <html>, и на <body>: так класс темы не перебьёт выбор
      [root, body].forEach(node => {
        if (!node) return;
        node.style.setProperty('--accent-hue', String(Math.round(hsl.h)));
        node.style.setProperty('--accent-sat', Math.round(hsl.s) + '%');
        node.style.setProperty('--accent-l', Math.round(hsl.l) + '%');
      });
    }

    // Режим SAO: акцент всегда системный (циан/розовый НервГира),
    // перебиваем им то, что поставила палитра.
    if (body && body.classList.contains('theme-sao')) {
      const sakura = body.classList.contains('theme-sakura');
      const light = body.classList.contains('theme-light');
      const h = sakura ? 335 : (light ? 201 : 197);
      const s = sakura || light ? 82 : 90;
      const hex = sakura ? '#ff8fb1' : (light ? '#0b7fc4' : '#35c4f0');
      const hexSoft = sakura ? '#ffc0d4' : (light ? '#3aa2e0' : '#7ad9ff');
      // Палитра ставит тёплые фоны инлайном — в SAO заменяем их на холодные,
      // иначе панели (экзамен, аудирование, листалки) остаются сепийными
      const palBg = sakura ? '#241327' : (light ? '#cfe4f4' : '#0a1a2e');
      const palDeep = sakura ? '#180e1c' : (light ? '#dfeef9' : '#06101d');
      const palElev = sakura ? '#331b3a' : (light ? '#ffffff' : '#10263f');
      // Тёплые чернила brand-v3 тоже ставятся инлайном (победа над специфичностью не работает) —
      // в SAO они должны стать холодными, иначе dim-тексты сепийные на холодном фоне
      const inks = sakura
        ? ['#ffeef6', '#e6c8da', '#c9a3ba', '#a37f94']
        : (light
          ? ['#0c2338', '#22415c', '#46677f', '#5d7f99']
          : ['#e8f6ff', '#c3dcee', '#93b4c9', '#6d92aa']);
      [root, body].forEach(node => {
        if (!node) return;
        node.style.setProperty('--accent-hue', String(h));
        node.style.setProperty('--accent-sat', s + '%');
        node.style.setProperty('--accent', hex);
        node.style.setProperty('--art-hue', String(h));
        node.style.setProperty('--b-accent', hex);
        node.style.setProperty('--b-accent-soft', hexSoft);
        node.style.setProperty('--pal-bg', palBg);
        node.style.setProperty('--pal-bg-deep', palDeep);
        node.style.setProperty('--pal-elev', palElev);
        node.style.setProperty('--b-ink', inks[0]);
        node.style.setProperty('--b-ink-2', inks[1]);
        node.style.setProperty('--b-ink-3', inks[2]);
        node.style.setProperty('--b-ink-4', inks[3]);
        node.style.setProperty('--text-main', inks[0]);
        node.style.setProperty('--text-gray', inks[2]);
        node.style.setProperty('--text-dim', inks[3]);
      });
      root.style.setProperty('--accent-ink', '#05202f');
      body.style.setProperty('--accent-ink', '#05202f');
    } else {
      // SAO выключен: снимаем ВСЕ инлайн-переменные, которые ставил
      // SAO-блок выше. Иначе циановые чернила и акценты остаются на
      // <html>/<body> и перебивают обычную тему — «кусочки SAO»
      // торчали на всех страницах до полной перезагрузки.
      const saoOnly = [
        '--accent', '--art-hue', '--b-accent', '--b-accent-soft',
        '--b-ink', '--b-ink-2', '--b-ink-3', '--b-ink-4',
        '--text-main', '--text-gray', '--text-dim'
      ];
      [root, body].forEach(node => {
        if (!node) return;
        saoOnly.forEach(prop => node.style.removeProperty(prop));
      });
      // Класс-разгон тоже снимаем: он нужен только при активном SAO
      root.classList.remove('sao-boot');
    }

    // Цвет адресной строки на телефоне
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', palette.deep);

    // Скрипт подключается в <head>: на страницах без разметки (404)
    // и при быстрой загрузке из кеша body ещё нет — это не повод падать
    if (document.body) document.body.dataset.palette = palette.id;

    if (!opts.quiet) renderPaletteState();
    return palette;
  }

  /**
   * Что важнее палитры: тема магазина, свой цвет, готовый акцент или радуга.
   * Возвращает { hex, hsl } — либо null, если акцент берём из палитры.
   */
  function resolveAccent(palette) {
    // Человек сам выбрал палитру — её акцент главнее всего остального.
    // Иначе купленная когда-то тема магазина перекрашивала кнопки
    // в розовый, и смена палитры выглядела «не работает».
    const manual = read(MANUAL_KEY, '') === '1';

    if (!manual) {
      const shop = readJSON('anilingo_shop');
      const shopTheme = shop && shop.equipped ? shop.equipped.theme : '';
      if (shopTheme && SHOP_THEMES[shopTheme]) {
        const hex = SHOP_THEMES[shopTheme];
        return { hex: hex, hsl: hexToHsl(hex) };
      }

      // Радуга: оттенок крутит CSS-анимация, значение здесь — только старт
      if (read('anilingo_accent_rainbow', 'false') === 'true') {
        return { hex: palette.accent, hsl: { h: 340, s: 88, l: 64 } };
      }
    }

    // Старые ключи anilingo_accent / anilingo_accent_preset больше не читаем:
    // блока «Цвет сайта» нет, а из синхронизации они приезжали розовыми
    const hsl = hexToHsl(palette.accent);
    return { hex: palette.accent, hsl: hsl };
  }

  function hslToHex(h, s, l) {
    const sat = s / 100;
    const light = l / 100;
    const k = n => (n + h / 30) % 12;
    const a = sat * Math.min(light, 1 - light);
    const f = n => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));

    const toHex = value => Math.round(value * 255).toString(16).padStart(2, '0');
    return ('#' + toHex(f(0)) + toHex(f(8)) + toHex(f(4))).toUpperCase();
  }

  /* ---------- Выбор палитры ---------- */

  /** Ставит готовую пару. */
  function applyPalette(id, notify) {
    const palette = PALETTES.find(item => item.id === id);
    if (!palette) return;

    write(PALETTE_KEY, palette.id);
    // Выбор палитры — это осознанное действие: она главнее темы магазина
    write(MANUAL_KEY, '1');
    dropShopAccentTheme();
    // Именно write, а не removeItem: перехватчик sync.js видит только setItem,
    // иначе на сервере осталась бы старая своя пара и вернулась при входе
    write(CUSTOM_KEY, '');

    // Палитра — это и фон, и акцент: старые ручные настройки акцента убираем,
    // иначе человек не увидит то, что выбрал
    write('anilingo_accent', '');
    write('anilingo_accent_preset', '');
    write('anilingo_accent_rainbow', 'false');
    document.body.classList.remove('accent-rainbow');

    applyColors({ quiet: true });
    renderPaletteState();

    if (notify !== false && typeof showToast === 'function') {
      showToast('Палитра: ' + palette.name, palette.bg + ' + ' + palette.accent, 'success', { duration: 2200 });
    }
  }

  /** Своя пара из двух цветов. */
  function applyCustomPair(bgHex, accentHex, notify) {
    const bg = normalizeHex(bgHex, '#101A46');
    const accent = normalizeHex(accentHex, '#245BFF');

    write(CUSTOM_KEY, JSON.stringify({ bg: bg, accent: accent }));
    write(MANUAL_KEY, '1');
    dropShopAccentTheme();
    write('anilingo_accent', '');
    write('anilingo_accent_preset', '');
    write('anilingo_accent_rainbow', 'false');
    document.body.classList.remove('accent-rainbow');

    applyColors({ quiet: true });
    renderPaletteState();

    if (notify !== false && typeof showToast === 'function') {
      showToast('Своя пара', bg + ' + ' + accent, 'success', { duration: 2200 });
    }
  }

  /* ---------- Разметка ---------- */

  function paletteCardHTML(item, activeId) {
    const active = item.id === activeId ? ' is-active' : '';
    return `
      <button class="v2-palette${active}" type="button" data-palette="${item.id}"
              style="--pal-color:${item.accent}"
              title="${item.name}: ${item.bg} и ${item.accent}"
              aria-label="Палитра ${item.name}">
        <span class="v2-palette-pair" aria-hidden="true"><i></i><i></i></span>
        <span class="v2-palette-name">${item.name}</span>
      </button>`;
  }

  /**
   * Общий блок «Палитра сайта».
   * @param {string} prefix — '' для настроек, 'panel' для панели дизайна
   */
  function palettesHTML() {
    // Цвет сайта больше не настраивается: есть только тёмная, светлая
    // и сакура, а палитру задаёт тема. Пустая строка — блока нет.
    return '';
  }

  /** Перерисовывает активные состояния и превью своей пары. */
  function renderPaletteState() {
    const palette = currentPalette();

    document.querySelectorAll('.v2-palette[data-palette]').forEach(button => {
      button.classList.toggle('is-active', button.dataset.palette === palette.id);
    });

    document.querySelectorAll('[data-v2-pair-preview]').forEach(preview => {
      preview.style.background = 'linear-gradient(90deg, ' + palette.bg + ', ' + palette.accent + ')';
    });

    document.querySelectorAll('[data-v2-pair="bg"]').forEach(input => {
      if (input === document.activeElement) return;
      input.value = palette.bg;
    });

    document.querySelectorAll('[data-v2-pair="accent"]').forEach(input => {
      if (input === document.activeElement) return;
      input.value = palette.accent;
    });

    // Своя пара подсвечивается, когда выбрана именно она
    document.querySelectorAll('.v2-custom-pair').forEach(box => {
      box.classList.toggle('is-active', palette.id === 'custom');
    });
  }

  /* ---------- Клики ---------- */

  function onDocumentClick(event) {
    const paletteButton = event.target.closest('.v2-palette[data-palette]');
    if (paletteButton) {
      event.preventDefault();
      applyPalette(paletteButton.dataset.palette);
      return;
    }

    if (event.target.closest('[data-v2-pair-apply]')) {
      event.preventDefault();
      const box = event.target.closest('.v2-custom-pair');
      if (!box) return;

      const bgInput = box.querySelector('[data-v2-pair="bg"]');
      const accentInput = box.querySelector('[data-v2-pair="accent"]');

      applyCustomPair(
        bgInput ? bgInput.value : '#101A46',
        accentInput ? accentInput.value : '#245BFF'
      );
    }
  }

  function onDocumentInput(event) {
    const input = event.target.closest('[data-v2-pair]');
    if (!input) return;

    const box = input.closest('.v2-custom-pair');
    if (!box) return;

    const bg = box.querySelector('[data-v2-pair="bg"]');
    const accent = box.querySelector('[data-v2-pair="accent"]');
    const preview = box.querySelector('[data-v2-pair-preview]');

    if (preview && bg && accent) {
      preview.style.background = 'linear-gradient(90deg, ' + bg.value + ', ' + accent.value + ')';
    }
  }

  /* ---------- Куда вставить ---------- */

  /** Панель «Дизайн»: блок палитр над карточками тем. */
  function mountDesignPanel() {
    const panel = document.getElementById('designPanel');
    if (!panel || panel.querySelector('.v2-palettes')) return;

    const grid = panel.querySelector('.theme-grid');
    const holder = document.createElement('div');
    holder.innerHTML = palettesHTML('panel');
    const block = holder.firstElementChild;
    if (!block) return;

    if (grid && grid.parentNode === panel) panel.insertBefore(block, grid);
    else panel.appendChild(block);
  }

  /**
   * Настройки → Интерфейс: палитра первым блоком вкладки.
   * Признак вкладки — переключатель «тема по времени суток»,
   * он есть только здесь.
   */
  function mountSettings() {
    const content = document.getElementById('settingsContent');
    if (!content) return;
    if (content.querySelector('[data-v2-palettes="settings"]')) return;

    const autoTheme = content.querySelector('#autoThemeSwitch');
    const body = content.querySelector('.settings-body');
    if (!autoTheme || !body) return; // открыта другая вкладка — подождём наблюдатель

    const holder = document.createElement('div');
    holder.innerHTML = palettesHTML('settings');
    const block = holder.firstElementChild;
    if (!block) return;

    // Оборачиваем в стандартную группу настроек, чтобы отступы совпали
    const group = document.createElement('div');
    group.className = 'settings-group v2-palettes-group';
    group.appendChild(block);

    body.insertBefore(group, body.firstChild);
  }

  function observer() {
    const content = document.getElementById('settingsContent');
    if (!content) return;

    // Вкладки настроек перерисовываются — палитры возвращаем после каждой
    const watch = new MutationObserver(() => mountSettings());
    watch.observe(content, { childList: true, subtree: true });
  }

  /* ---------- Старт ---------- */

  // Имя страницы на <body>: по нему CSS вешает фоновое искусство
  const pageMeta = document.querySelector('meta[name="anilingo-page"]');
  if (pageMeta && document.body) {
    document.body.dataset.page = String(pageMeta.getAttribute('content') || '');
  }

  /**
   * Снимает только акцентную тему магазина: предмет остаётся купленным,
   * но перестаёт перекрашивать сайт. Вызывается, когда человек выбирает
   * палитру руками — иначе кнопки оставались розовыми.
   */
  function dropShopAccentTheme() {
    const raw = read('anilingo_shop', '');
    if (!raw) return;

    try {
      const state = JSON.parse(raw);
      if (!state || !state.equipped || !state.equipped.theme) return;

      state.equipped.theme = '';
      write('anilingo_shop', JSON.stringify(state));

      if (document.body) {
        document.body.classList.remove('has-shop-theme');
        delete document.body.dataset.shopTheme;
      }
    } catch (error) {
      // битый JSON — не трогаем
    }
  }

  /**
   * Старые ключи акцента (ползунок «Цвет сайта» и его палитра)
   * больше не существуют — чистим их, чтобы они не приезжали с сервера
   * и не удивляли при входе.
   */
  function dropLegacyAccent() {
    if (read('anilingo_accent', '') || read('anilingo_accent_preset', '')) {
      write('anilingo_accent', '');
      write('anilingo_accent_preset', '');
      write('anilingo_accent_rainbow', 'false');
    }

    if (document.body) document.body.classList.remove('accent-rainbow');

    // Раньше отметки не было: если палитра уже выбрана, считаем выбор ручным.
    // Иначе у людей с купленной темой палитра так и осталась бы на бумаге.
    if (read(MANUAL_KEY, '') !== '1' && read(PALETTE_KEY, '')) write(MANUAL_KEY, '1');

    if (read(MANUAL_KEY, '') === '1') dropShopAccentTheme();
  }

  /* Оформление 4.0: цвет сайта один — тёплый графит с терракотой.
     Старые палитры и своя пара из прошлых версий не восстанавливаются. */
  (function normalizePalette() {
    if (customPair()) {
      try { localStorage.removeItem(CUSTOM_KEY); } catch (error) { /* пусто */ }
    }
    // Выбранная тема — источник истины и до загрузки design.js.
    const settings = readJSON('settings') || {};
    const theme = settings['interface.theme'] || read('theme', 'default');
    write(PALETTE_KEY, theme === 'sakura' ? 'sakura' : 'sumi');
  })();

  /* Ребрендинг 3.1: тёплая оболочка не сочетается с прежней синей парой
     по умолчанию. Переводим один раз; свою пару и все следующие выборы
     не трогаем — после флага человек снова волен выбрать что угодно. */
  const REBRAND_KEY = 'anilingo_brand_31';
  if (read(REBRAND_KEY, '') !== '1') {
    // Меняем только старую пару по умолчанию: осознанный выбор не трогаем
    if (!customPair() && read(PALETTE_KEY, '') === 'neon') write(PALETTE_KEY, 'sumi');
    write(REBRAND_KEY, '1');
  }

  // Цвета — сразу, до первой отрисовки
  dropLegacyAccent();
  applyColors({ quiet: true });

  function start() {
    // Ещё раз: другие скрипты могли переставить цвета при загрузке
    applyColors({ quiet: true });
    mountDesignPanel();
    mountSettings();
    observer();
    renderPaletteState();

    // Другие скрипты применяют свой цвет уже после нас — досылаем цвета
    // ещё раз, когда страница точно догрузилась
    setTimeout(() => applyColors({ quiet: true }), 250);

    document.addEventListener('click', onDocumentClick, true);
    document.addEventListener('input', onDocumentInput, true);

    // Палитру могли поменять в другой вкладке
    window.addEventListener('storage', event => {
      if (!event.key) return;
      if (!/^anilingo_(palette|accent|shop)/.test(event.key)) return;

      applyColors({ quiet: true });
      renderPaletteState();
    });
  }

  /**
   * customize.js при загрузке применяет старый цвет акцента и может
   * перебить палитру. Оборачиваем его функцию: сначала он, потом мы.
   */
  function guardCustomization() {
    const original = window.applyCustomization;
    if (typeof original !== 'function' || original.__paletteGuarded) return;

    const wrapped = function () {
      const result = original.apply(this, arguments);
      applyColors({ quiet: true });
      return result;
    };

    wrapped.__paletteGuarded = true;
    window.applyCustomization = wrapped;
  }

  function initSaoMode() {
    let on = false;
    try { on = localStorage.getItem('anilingo_sao') === 'on'; } catch (e) { /* noop */ }
    document.body.classList.toggle('theme-sao', on);
    document.querySelectorAll('[data-action="sao-mode"]').forEach(sw => { sw.checked = on; });
    updateSaoHpBar();
    // XP приезжает с сервера чуть позже — подхватываем изменения
    const xpFill = document.getElementById('xpFill');
    const pill = document.getElementById('playerLevel');
    if (xpFill || pill) {
      const mo = new MutationObserver(() => updateSaoHpBar());
      if (xpFill) mo.observe(xpFill, { attributes: true, attributeFilter: ['style', 'class'] });
      if (pill) mo.observe(pill, { childList: true, characterData: true, subtree: true });
    }
  }

  // HP-бар НервГира повторяет прогресс опыта до следующего уровня
  function updateSaoHpBar() {
    const fill = document.getElementById('playerHpFill');
    if (!fill) return;
    let pct = 0;
    const xpFill = document.getElementById('xpFill');
    if (xpFill && xpFill.style && xpFill.style.width) {
      pct = parseFloat(xpFill.style.width) || 0;
    }
    fill.style.width = Math.max(4, Math.min(100, pct || 8)) + '%';
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      guardCustomization();
      start();
      initSaoMode();
    });
  } else {
    guardCustomization();
    start();
    initSaoMode();
  }

  /* ---------- Экспорт ---------- */

  window.ANILINGO_PALETTES = PALETTES;
  window.applyPalette = applyPalette;
  // Имя для других файлов: палитра должна побеждать старый «цвет сайта»
  window.applyPaletteV2 = applyPalette;
  window.applyPaletteColors = applyColors;
  window.applyCustomPair = applyCustomPair;
  window.getCurrentPalette = currentPalette;
  window.renderPaletteState = renderPaletteState;
})();
