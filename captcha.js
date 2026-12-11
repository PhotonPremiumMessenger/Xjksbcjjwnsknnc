/* ============================================================
   captcha.js — проверка «я не робот» на формах входа,
   регистрации и сброса пароля

   Сервер сам выбирает режим по стране гостя
   (GET /api/auth/captcha → mode):
     • turnstile — гости не из СНГ: виджет Cloudflare;
     • own       — гости из СНГ: наша проверка, внешние
       сервисы не нужны, работает в любой сети;
     • off       — защита выключена, формы как раньше.

   Наша проверка, два режима:
     1. Автоматический — пока человек заполняет ник, почту и
        пароль, браузер в фоне решает proof-of-work задачку
        (js/pow-captcha.js, 1–3 секунды) и копит сигналы
        поведения. Человек ничего не замечает: статус в слоте
        «проверяем…» → «готово».
     2. Ручной — если автоматика не сработала: код с картинки.
        Картинка рисуется сервером пиксельным атласом без
        единого <text> — распарсить её нельзя, боту нужен
        настоящий OCR. Одна попытка на одну картинку.

   Бесконечный круг сбоев виджета Cloudflare исключён:
   два сбоя подряд, незагруженный скрипт или 15 секунд без
   токена — и слот молча переходит на нашу проверку.

   Токены одноразовые: после каждой отправки формы готовим
   новый (captchaReset). Решения сервера разбирает
   captchaFailed(slot, reason): «слишком быстро» — токен
   живой, просто повторить; «устарел» — решить новый; два
   отказа подряд — ручной режим.
   ============================================================ */

(function () {
  'use strict';

  var config = { enabled: false, mode: 'off', siteKey: '' };
  var scriptRequested = false;
  var tokens = Object.create(null);    // слот → текущий токен
  var tokenAt = Object.create(null);   // слот → когда выдан токен
  var widgets = Object.create(null);   // слот → widgetId Turnstile
  var slotElems = Object.create(null); // слот → DOM-элемент
  var failures = Object.create(null);  // слот → число сбоев подряд
  var ownMode = Object.create(null);   // слот → true: наша проверка
  var manualMode = Object.create(null);// слот → true: ручной режим
  var busy = Object.create(null);      // слот → идёт подготовка токена
  var manualId = Object.create(null);  // слот → id текущей картинки
  var watchdogs = Object.create(null); // слот → таймер сторожка

  var MAX_FAILURES = 2;                // столько отказов терпим, потом ручной/своя
  var SCRIPT_WATCHDOG_MS = 15000;      // сколько ждём загрузку api.js Turnstile
  var WIDGET_WATCHDOG_MS = 15000;      // сколько ждём токен от виджета
  var TOKEN_REFRESH_MS = 240000;       // токен живёт 5 минут — обновляем за 4
  var REFRESH_TICK_MS = 60000;

  var behaviorBits = 0;                // 1 клавиши, 2 мышь, 4 тач, 8 фокус
  var signalsAttached = false;

  /* ---------------- Поведенческие сигналы ----------------
     Сами по себе они не доказывают «человека» (бот может
     подделать), но вместе с задачкой, возрастом токена,
     лимитами по IP и fail2ban отсекают массовые скрипты. */

  function attachSignals() {
    if (signalsAttached) return;
    signalsAttached = true;

    var opts = { passive: true, capture: true };
    document.addEventListener('keydown', function () { behaviorBits |= 1; }, opts);
    document.addEventListener('pointerdown', function () { behaviorBits |= 2; }, opts);
    document.addEventListener('touchstart', function () { behaviorBits |= 4; }, opts);
    document.addEventListener('focusin', function () { behaviorBits |= 8; }, opts);
  }

  /* ---------------- Интерфейс слота ---------------- */

  function slotEl(slot) {
    if (!slotElems[slot]) {
      slotElems[slot] = document.querySelector('[data-captcha-slot="' + slot + '"]');
    }

    return slotElems[slot] || null;
  }

  function box(slot) {
    var el = slotEl(slot);
    if (!el) return null;

    var node = el.querySelector('.pow-captcha');

    if (!node) {
      node = document.createElement('div');
      node.className = 'pow-captcha';
      node.style.cssText = 'border:1px solid rgba(255,255,255,.14);border-radius:12px;' +
        'padding:10px 14px;font-size:13px;line-height:1.4;color:inherit;' +
        'background:rgba(255,255,255,.04);user-select:none';
      el.appendChild(node);
    }

    return node;
  }

  function ensureSpinnerStyle() {
    if (document.getElementById('captcha-spin-style')) return;

    var style = document.createElement('style');
    style.id = 'captcha-spin-style';
    style.textContent = '@keyframes anilingoSpin{to{transform:rotate(360deg)}}';
    document.head.appendChild(style);
  }

  function spinnerHtml() {
    ensureSpinnerStyle();
    return '<span style="display:inline-block;width:14px;height:14px;margin-right:8px;' +
      'vertical-align:-2px;border:2px solid rgba(255,255,255,.25);border-top-color:#7fd4ff;' +
      'border-radius:50%;animation:anilingoSpin .8s linear infinite"></span>';
  }

  function status(slot, html) {
    var node = box(slot);
    if (node) node.innerHTML = html;
  }

  function statusChecking(slot) {
    status(slot, spinnerHtml() + 'Автопроверка: подтверждаем устройство…');
  }

  function statusReady(slot) {
    status(slot, '<span style="color:#7ee2a8">✔</span> Автопроверка пройдена');
  }

  /* ---------------- Автоматический режим (PoW) ---------------- */

  function solveAuto(slot) {
    if (busy[slot]) return;

    if (typeof window.powCaptcha === 'undefined' || !window.powCaptcha.fetchAndSolve) {
      status(slot, '🛡 Не удалось загрузить модуль проверки. Обновите страницу');
      return;
    }

    busy[slot] = true;
    tokens[slot] = '';
    statusChecking(slot);

    var started = Date.now();

    window.powCaptcha.fetchAndSolve(function () {
      if (Date.now() - started > 2000) {
        status(slot, spinnerHtml() + 'Автопроверка: ещё несколько секунд…');
      }
    }).then(function (token) {
      busy[slot] = false;
      failures[slot] = 0;
      tokens[slot] = token + '.' + behaviorBits; // сигналы поведения — последним полем
      tokenAt[slot] = Date.now();
      statusReady(slot);
    }).catch(function () {
      busy[slot] = false;
      // Автоматика не смогла (сеть?) — человек проходит вручную
      activateManual(slot);
    });
  }

  /** Пока страница открыта, токен не должен протухнуть. */
  function refreshOldTokens() {
    for (var slot in ownMode) {
      if (!ownMode[slot] || manualMode[slot] || busy[slot]) continue;
      if (tokens[slot] && Date.now() - (tokenAt[slot] || 0) > TOKEN_REFRESH_MS) {
        solveAuto(slot);
      }
    }
  }

  setInterval(refreshOldTokens, REFRESH_TICK_MS);

  /* ---------------- Ручной режим (код с картинки) ---------------- */

  function renderManual(slot, data) {
    var node = box(slot);
    if (!node) return;

    manualId[slot] = data.id;
    node.innerHTML = '';

    var label = document.createElement('div');
    label.textContent = '🛡 Введите код с картинки';
    label.style.cssText = 'margin-bottom:8px;font-weight:600';
    node.appendChild(label);

    var pic = document.createElement('div');
    pic.style.cssText = 'margin-bottom:8px;line-height:0';
    pic.innerHTML = data.svg; // картинку рисует наш сервер — источник доверенный
    node.appendChild(pic);

    var row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;align-items:center';

    var input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 5;
    input.placeholder = 'Код';
    input.autocomplete = 'off';
    input.autocapitalize = 'characters';
    input.setAttribute('spellcheck', 'false');
    input.className = 'captcha-manual-input';
    input.style.cssText = 'flex:1;min-width:0;padding:8px 10px;border-radius:10px;' +
      'border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.25);color:inherit;' +
      'font-size:16px;letter-spacing:3px;text-transform:uppercase';
    row.appendChild(input);

    var refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.textContent = '↻';
    refresh.title = 'Показать другой код';
    refresh.style.cssText = 'padding:8px 12px;border-radius:10px;border:1px solid ' +
      'rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:inherit;' +
      'font-size:16px;cursor:pointer';
    refresh.addEventListener('click', function () { loadManual(slot, true); });
    row.appendChild(refresh);

    node.appendChild(row);
  }

  function loadManual(slot, userAsked) {
    var node = box(slot);
    if (!node) return;

    if (userAsked) {
      status(slot, spinnerHtml() + 'Загружаем новый код…');
    }

    fetch('/api/auth/captcha/manual', { credentials: 'same-origin' })
      .then(function (response) { return response.json(); })
      .then(function (data) {
        if (!data || !data.ok || !data.id || !data.svg) {
          throw new Error('manual unavailable');
        }

        renderManual(slot, data);
      })
      .catch(function () {
        status(slot, '🛡 Картинка не загрузилась. Нажмите, чтобы попробовать ещё раз');
        node.style.cursor = 'pointer';
        node.onclick = function () {
          node.style.cursor = 'default';
          node.onclick = null;
          loadManual(slot, true);
        };
      });
  }

  /** Снять виджет Turnstile и очистить слот под свою проверку. */
  function clearWidget(slot) {
    if (widgets[slot] !== undefined && typeof turnstile !== 'undefined') {
      try {
        turnstile.remove(widgets[slot]);
      } catch (error) { /* виджет мог не дорисоваться */ }
    }

    delete widgets[slot];

    if (watchdogs[slot]) {
      clearTimeout(watchdogs[slot]);
      delete watchdogs[slot];
    }

    var el = slotEl(slot);

    if (el) {
      el.hidden = false;

      var frame = el.querySelector('iframe');
      if (frame && frame.parentNode) frame.parentNode.removeChild(frame);
    }
  }

  function activateManual(slot) {
    if (manualMode[slot]) {
      loadManual(slot, false); // уже в ручном — просто новая картинка
      return;
    }

    clearWidget(slot);
    manualMode[slot] = true;
    ownMode[slot] = true;
    tokens[slot] = '';
    loadManual(slot, false);
  }

  /* ---------------- Наша проверка: вход ---------------- */

  function activateOwn(slot) {
    if (ownMode[slot]) return;
    ownMode[slot] = true;

    clearWidget(slot);
    attachSignals();
    solveAuto(slot);
  }

  function activateOwnEverywhere() {
    var slots = document.querySelectorAll('[data-captcha-slot]');

    for (var i = 0; i < slots.length; i += 1) {
      var name = slots[i].getAttribute('data-captcha-slot');

      if (name) {
        slotElems[name] = slotElems[name] || slots[i];
        activateOwn(name);
      }
    }
  }

  /* ---------------- Разбор ответов сервера ---------------- */

  /**
   * Сервер отклонил токен. «Слишком быстро» — токен не сгорел,
   * просто рано; «устарел» — решаем новый; два других отказа
   * подряд — показываем ручной режим.
   */
  function captchaFailed(slot, reason) {
    if (!config.enabled) return;

    if (reason === 'fresh') {
      status(slot, '🛡 Форма отправлена слишком быстро — повторите через пару секунд');
      return;
    }

    if (reason === 'expired') {
      if (manualMode[slot]) loadManual(slot, false); else solveAuto(slot);
      return;
    }

    if (reason === 'unavailable') {
      activateOwn(slot); // сервер не достучался до Cloudflare — своя проверка
      return;
    }

    failures[slot] = (failures[slot] || 0) + 1;

    if (failures[slot] >= MAX_FAILURES) {
      activateManual(slot);
      return;
    }

    if (manualMode[slot]) loadManual(slot, false); else if (ownMode[slot]) solveAuto(slot);
    else if (typeof turnstile !== 'undefined' && widgets[slot] !== undefined) {
      try {
        turnstile.reset(widgets[slot]);
      } catch (error) { activateOwn(slot); }
    } else {
      activateOwn(slot);
    }
  }

  /* ---------------- Виджет Turnstile ---------------- */

  function onWidgetError(slot) {
    tokens[slot] = '';
    failures[slot] = (failures[slot] || 0) + 1;

    if (failures[slot] >= MAX_FAILURES) {
      activateOwn(slot);
      return;
    }

    var id = widgets[slot];

    if (id !== undefined && typeof turnstile !== 'undefined') {
      setTimeout(function () {
        try {
          turnstile.reset(id);
        } catch (error) { activateOwn(slot); }
      }, 2500);
    }
  }

  function renderSlots() {
    if (!config.enabled || config.mode !== 'turnstile') return;

    if (typeof turnstile === 'undefined') {
      activateOwnEverywhere();
      return;
    }

    var slots = document.querySelectorAll('[data-captcha-slot]');

    for (var i = 0; i < slots.length; i += 1) {
      (function (slot) {
        var name = slot.getAttribute('data-captcha-slot');

        if (!name || widgets[name] !== undefined || ownMode[name]) return;

        slot.hidden = false;
        slotElems[name] = slot;

        try {
          widgets[name] = turnstile.render(slot, {
            sitekey: config.siteKey,
            theme: 'auto',
            callback: function (token) {
              tokens[name] = token;
              failures[name] = 0;

              if (watchdogs[name]) {
                clearTimeout(watchdogs[name]);
                delete watchdogs[name];
              }
            },
            'expired-callback': function () { tokens[name] = ''; },
            'error-callback': function () { onWidgetError(name); }
          });
        } catch (error) {
          // Синхронный сбой рендера — error-callback уже не
          // придёт, ждать нечего: сразу своя проверка
          activateOwn(name);
          return;
        }

        // Сторожок от бесконечного круга: виджет крутит «сбой»
        // молча, не вызывая колбэки, — ждём токен ограниченное
        // время и уходим на свою проверку
        watchdogs[name] = setTimeout(function () {
          if (!tokens[name] && !ownMode[name]) activateOwn(name);
        }, WIDGET_WATCHDOG_MS);
      })(slots[i]);
    }
  }

  function requestScript() {
    if (scriptRequested) return;
    scriptRequested = true;

    var script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = renderSlots;
    script.onerror = activateOwnEverywhere;
    document.head.appendChild(script);

    // Страховка: скрипт могли «съесть» молча (ни onload, ни onerror)
    setTimeout(function () {
      if (typeof turnstile === 'undefined') activateOwnEverywhere();
    }, SCRIPT_WATCHDOG_MS);
  }

  /* ---------------- Внешний интерфейс (auth.js) ---------------- */

  function captchaNeeded() {
    return config.enabled;
  }

  function captchaToken(slot) {
    if (manualMode[slot]) {
      var el = slotEl(slot);
      var input = el ? el.querySelector('.captcha-manual-input') : null;
      var value = input ? String(input.value || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase() : '';

      if (!value || !manualId[slot]) return '';
      return 'man.' + manualId[slot] + '.' + value;
    }

    return tokens[slot] || '';
  }

  function captchaReset(slot) {
    tokens[slot] = '';

    if (manualMode[slot]) {
      loadManual(slot, false);
      return;
    }

    if (ownMode[slot]) {
      solveAuto(slot); // токен одноразовый — сразу готовим новый
      return;
    }

    if (widgets[slot] !== undefined && typeof turnstile !== 'undefined') {
      try {
        turnstile.reset(widgets[slot]);
      } catch (error) {
        /* виджет мог быть удалён вместе со страницей — не страшно */
      }
    }
  }

  /** Подсказка для тоста, когда токена ещё нет. */
  function captchaExplain(slot) {
    if (busy[slot]) return 'Идёт автопроверка — ещё пара секунд…';
    if (manualMode[slot]) return 'Введите код с картинки в поле проверки';
    return 'Отметьте проверку в форме и повторите';
  }

  function captchaInit() {
    attachSignals();

    // apiRequest живёт в api.js — он грузится раньше. Если его нет
    // (локальная страница без api.js), просто ничего не делаем
    if (typeof apiRequest !== 'function') return;

    apiRequest('/api/auth/captcha').then(function (response) {
      if (!response || !response.ok || !response.data || !response.data.enabled) return;

      config.enabled = true;
      config.mode = response.data.mode === 'turnstile' ? 'turnstile' : 'own';
      config.siteKey = String(response.data.siteKey || '');

      if (config.mode === 'turnstile' && config.siteKey) {
        requestScript();
      } else {
        activateOwnEverywhere();
      }
    }).catch(function () {
      /* без сети живём без капчи: сервер решит сам */
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', captchaInit);
  } else {
    captchaInit();
  }

  // auth.js живёт отдельным файлом и зовёт эти функции как
  // глобальные — без явного экспорта он их не увидит, и формы
  // уйдут на сервер без токена
  window.captchaNeeded = captchaNeeded;
  window.captchaToken = captchaToken;
  window.captchaReset = captchaReset;
  window.captchaFailed = captchaFailed;
  window.captchaExplain = captchaExplain;
  window.captchaFallback = activateOwn; // совместимость со старым кодом
})();
