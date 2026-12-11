/* ============================================================
   actions.js — одна точка обработки событий вместо onclick=""

   Зачем: политика CSP без 'unsafe-inline' запрещает инлайн-обработчики
   вида data-action="theme" data-arg="light". Вместо них в разметке остаётся
   атрибут data-action="имя", а обработчик здесь один — на весь документ.

   Как это работает:
     <button data-action="theme" data-arg="light">Светлая</button>
     <input  data-action="accent">
     <form   data-action="login">

   Обработчик сам находит ближайший элемент с data-action, собирает
   данные (data-arg, data-value, значение поля) и вызывает функцию из
   реестра. Никакого eval: только объект с функциями и window[имя].

   События: click, change, input, submit, keydown и error
   (error не всплывает — его ловим в фазе перехвата).
   ============================================================ */

'use strict';

(function () {
  // Реестр действий: имя из data-action → функция (element, event, data)
  const registry = Object.create(null);

  // Счётчик сработавших действий — пригодится в проверках
  let handled = 0;

  /**
   * Регистрирует действие.
   * @param {string} name — значение data-action
   * @param {(element: Element, event: Event, data: object) => void} handler
   */
  function register(name, handler) {
    if (!name || typeof handler !== 'function') return false;
    registry[name] = handler;
    return true;
  }

  /**
   * Вызывает глобальную функцию по имени.
   * Функции сайта объявлены в своих файлах как обычные function —
   * они лежат в window, поэтому хватает window[name]. Это не eval.
   */
  function invoke(name, args) {
    const fn = typeof window[name] === 'function' ? window[name] : null;

    if (!fn) {
      // Модуль мог не загрузиться на этой странице — просто предупреждаем
      console.warn('[actions] нет функции ' + name);
      return undefined;
    }

    try {
      return fn.apply(null, args || []);
    } catch (error) {
      console.error('[actions] ' + name + ' упал:', error);
      return undefined;
    }
  }

  /* ---------- Общие действия шапки, дизайна и cookie-баннера ---------- */

  // Раскрытие группы в меню «Ещё»: функции нужен и event, и кнопка
  register('nav-group', (element, event) => invoke('toggleNavGroup', [event, element]));

  // Кнопка «Ещё» в шапке
  register('nav-more', (element, event) => invoke('toggleNavMore', [event]));

  // Тема интерфейса: data-arg="default" | "light" | "sakura"
  register('theme', (element, event, data) => invoke('setTheme', [data.arg]));

  // Сакура — переключатель, функции нужен сам чекбокс
  register('sakura', element => invoke('toggleSakura', [element]));
  register('sao-mode', element => invoke('toggleSaoMode', [element]));

  // Свой цвет акцента: значение берём из поля, на котором случился input
  register('accent', (element, event, data) => invoke('setAccentCustom', [data.value]));

  // Панель «Дизайн»
  register('design-panel', () => invoke('toggleDesignPanel', []));

  // Донат
  register('donate', () => invoke('openDonate', []));

  // Настройка cookie из баннера
  register('cookies', () => invoke('openCookiesSettings', []));

  // Было onclick="toggleMusicDock(true)" — параметр у функции один и постоянный
  register('music-dock', () => invoke('toggleMusicDock', [true]));

  // Было onclick="copyProfileLink(getUsername())" — вложенный вызов
  register('copy-profile-link', () => invoke('copyProfileLink', [invoke('getUsername', [])]));

  // Перезагрузка страницы (страница 404/офлайн)
  register('reload', () => window.location.reload());

  // Картинка не загрузилась — убираем её (событие error, фаза перехвата)
  register('remove-self', element => {
    if (element && element.parentElement) element.remove();
  });

  // Закрытие подсказки-пасхалки
  register('close-easter-help', () => {
    const box = document.getElementById('easterHelp');
    if (box) box.remove();
  });

  // Переключение класса у самого элемента: раньше было
  // onclick="this.classList.toggle('is-open')"
  register('toggle-class', (element, event, data) => {
    if (element && data.arg) element.classList.toggle(data.arg);
  });

  // Добавление в друзья + перерисовка блока (было два вызова в одном onclick)
  register('add-friend', (element, event, data) => {
    invoke('addFriend', [data.arg]);
    invoke('renderFriendsBlock', []);
  });

  // Звёздочка «в избранное»: данные берём из data-* самого элемента
  register('fav-toggle', (element, event) => {
    if (event) event.stopPropagation();
    const dataset = element.dataset || {};
    invoke('toggleFavorite', [dataset.favType, dataset.favId, dataset.favTitle, dataset.favUrl]);
  });

  // Озвучка слова в словаре: текст берём из карточки
  register('speak-dict-word', element => {
    const card = element.closest('.dict-translate-card');
    const word = card && card.querySelector('b');
    if (word) invoke('speakJapanese', [word.textContent]);
  });

  // Озвучка цитаты на главной
  register('speak-quote', () => {
    const quote = document.querySelector('.quote-jp');
    if (quote) invoke('speakJapanese', [quote.textContent]);
  });

  // Кнопки «Показать все» на страницах со списками: сбрасывают фильтр,
  // передавая функции первый чип (так было в инлайн-обработчике)
  register('reset-lessons', () => invoke('filterLessons', ['all', document.querySelector('.filter-chips .chip')]));
  register('reset-grammar', () => invoke('filterGrammar', ['all', document.querySelector('.grammar-filters .chip')]));
  register('reset-dictionary', () => invoke('filterDictionaryLevel', ['all', document.querySelector('.dict-levels .chip')]));

  // Было onclick="this.value = this.value.toUpperCase()" — теперь действие
  register('upper-value', element => {
    if (element && typeof element.value === 'string') element.value = element.value.toUpperCase();
  });

  /* ---------- Поиск элемента и данных ---------- */

  /**
   * Ближайший элемент с data-action.
   * @param {Element|null} node
   * @param {string} [type] — для submit ищем только саму форму
   */
  function findActionElement(node, type) {
    let element = node;

    while (element && element.nodeType === 1) {
      if (element.dataset && element.dataset.action) {
        if (type === 'submit' && element.tagName !== 'FORM') {
          element = element.parentElement;
          continue;
        }
        return element;
      }
      element = element.parentElement;
    }

    return null;
  }

  /** Данные для действия: аргумент, значение поля, состояние чекбокса. */
  function buildData(element, event) {
    const dataset = element.dataset || {};

    return {
      arg: dataset.arg || '',
      arg2: dataset.arg2 || '',
      value: element.value !== undefined ? element.value : dataset.value || '',
      checked: Boolean(element.checked),
      dataset: dataset,
      element: element,
      event: event
    };
  }

  /** Ссылку-заглушку (href="#") не должно уводить в никуда. */
  function maybePreventDefault(element, event) {
    if (!event || event.defaultPrevented) return;

    const href = element.getAttribute ? String(element.getAttribute('href') || '') : '';

    if (element.dataset.prevent === '1') {
      event.preventDefault();
      return;
    }

    if (element.tagName === 'A' && (href === '' || href.charAt(0) === '#')) {
      event.preventDefault();
    }
  }

  /**
   * Аргументы для вызова по data-pass.
   *
   * В разметке раньше стояло foo(this) или foo('x', this.value).
   * Теперь то же самое пишется явно:
   *   data-pass="element"        → foo(элемент)
   *   data-pass="value"          → foo(значение поля)
   *   data-pass="checked"        → foo(checked)
   *   data-pass="arg,element"    → foo(data-arg, элемент)
   *   data-pass="arg,arg2"       → foo(data-arg, data-arg2)
   *
   * Пусто — значит foo() без аргументов.
   */
  function passArgs(element, event, data) {
    const pass = String(element.dataset.pass || '').trim();
    if (!pass) return [];

    return pass.split(',').map(part => {
      switch (part.trim()) {
        case 'element': return element;
        case 'value': return element.value;
        case 'checked': return Boolean(element.checked);
        case 'event': return event;
        case 'arg': return data.arg;
        case 'arg2': return data.arg2;
        // Флаги: в разметке data-arg="1", функция получает true
        case 'bool': return data.arg === '1';
        // Числа: в шаблоне пишется ${index}, функция получает Number
        case 'num': return Number(data.arg);
        default: return undefined;
      }
    });
  }

  /** Запускает действие элемента. */
  function run(element, event, type) {
    const name = element.dataset.action;
    const handler = registry[name];

    const data = buildData(element, event);

    if (!handler) {
      // Действия нет в реестре — вызываем функцию сайта по имени.
      // Так переезжают простые кнопки: было foo(this), стало
      // data-action="foo" data-pass="element"
      const fn = typeof window[name] === 'function' ? window[name] : null;

      if (!fn) {
        console.warn('[actions] неизвестное действие: ' + name);
        return false;
      }

      handled += 1;

      try {
        fn.apply(null, passArgs(element, event, data));
      } catch (error) {
        console.error('[actions] ' + name + ' упал:', error);
      }

      return true;
    }

    handled += 1;
    handler(element, event, data);
    return true;
  }

  /* ---------- Обработчики событий ---------- */

  function onClick(event) {
    const element = findActionElement(event.target, 'click');
    if (!element) return;

    // Клик по чекбоксу или подписи внутри формы всплывал до формы —
    // и «Зарегистрироваться» срабатывало от любого нажатия
    if (element.tagName === 'FORM') return;

    // Чекбокс и радио обрабатываем только по change: одно переключение
    // стреляет click + input + change, и действие срабатывало трижды —
    // пользователь видел три одинаковых тоста подряд
    if (element.tagName === 'INPUT' && (element.type === 'checkbox' || element.type === 'radio')) return;

    maybePreventDefault(element, event);
    run(element, event, 'click');
  }

  function onField(event) {
    const element = findActionElement(event.target, event.type);
    if (!element) return;

    // Форма живёт только submit-ом. События ввода и смены всплывают от
    // полей к форме, и раньше одна буква в поле «Ник» вызывала
    // register() — человек видел «Нужно согласие» на каждое нажатие
    if (element.tagName === 'FORM') return;

    // У чекбокса и радио input и change приходят парой — оставляем change,
    // иначе переключатель срабатывал дважды (два тоста, двойной тоггл)
    if (event.type === 'input' && element.tagName === 'INPUT' &&
        (element.type === 'checkbox' || element.type === 'radio')) return;

    run(element, event, event.type);
  }

  function onSubmit(event) {
    const element = findActionElement(event.target, 'submit');
    if (!element) return;

    // Форма с data-action по умолчанию не перезагружает страницу:
    // раньше это делал event.preventDefault() в атрибуте onsubmit.
    // Если когда-нибудь понадобится обычная отправка — data-defer="1"
    if (element.dataset.defer !== '1') event.preventDefault();

    run(element, event, 'submit');
  }

  function onKeydown(event) {
    const element = findActionElement(event.target, 'keydown');
    if (!element) return;

    // Enter в поле формы и так вызывает submit — не дублируем
    if (element.tagName === 'FORM') return;

    // Клавишу задаём явно: data-key="Enter" (по умолчанию Enter)
    const key = element.dataset.key || 'Enter';
    if (String(event.key) !== key) return;

    maybePreventDefault(element, event);
    run(element, event, 'keydown');
  }

  /**
   * Событие error не всплывает, поэтому только фаза перехвата.
   * Действие задаётся отдельным атрибутом data-action-error.
   */
  function onError(event) {
    const target = event.target;
    if (!target || target.nodeType !== 1) return;

    const holder = target.closest ? target.closest('[data-action-error]') : null;
    if (!holder) return;

    const name = holder.dataset.actionError;
    const handler = registry[name];

    if (!handler) {
      console.warn('[actions] неизвестное действие ошибки: ' + name);
      return;
    }

    handled += 1;
    handler(target, event, buildData(holder, event));
  }

  /* ---------- Подписка ---------- */

  // Клик по разметке и по динамически вставленным окнам — один слушатель
  document.addEventListener('click', onClick);
  document.addEventListener('change', onField);
  document.addEventListener('input', onField);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', onKeydown);

  // true — фаза перехвата, иначе error до документа не дойдёт
  document.addEventListener('error', onError, true);

  /* ---------- Наружу: для новых страниц и проверок ---------- */

  window.AniActions = {
    register: register,
    run: run,
    invoke: invoke,
    find: findActionElement,
    /** Сколько действий уже сработало (для smoke-тестов). */
    count: () => handled
  };
})();
