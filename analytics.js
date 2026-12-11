/* ============================================================
   analytics.js — обезличенная статистика посещений

   Правила простые:
   1. Счётчик грузится ТОЛЬКО если человек включил аналитику в
      настройках cookies. По умолчанию она выключена.
   2. Пока согласия нет — ни один байт не уходит наружу.
   3. Отозвал согласие — отправка прекращается сразу, а cookies
      счётчика удаляются.
   4. Идентификаторы счётчиков живут в js/config.js. Пока они
      пустые, скрипт не делает ничего.

   Цели отмечаются функцией trackGoal('имя', {параметры}).
   Имена короткие и одинаковые для Метрики и GA4, чтобы отчёты
   не пришлось переделывать при смене счётчика.
   ============================================================ */

'use strict';

(function () {
  const CONSENT_KEY = 'anilingo_consent';

  let loaded = false;

  /** Идентификаторы из конфига: пустая строка = счётчик выключен. */
  function counterIds() {
    const config = (window.ANILINGO_CONFIG && window.ANILINGO_CONFIG.analytics) || {};
    return {
      metrika: String(config.metrika || '').trim(),
      ga4: String(config.ga4 || '').trim()
    };
  }

  /** Включена ли аналитика в сохранённом согласии. */
  function analyticsAllowed() {
    try {
      const raw = localStorage.getItem(CONSENT_KEY);
      if (!raw) return false;
      const consent = JSON.parse(raw);
      return Boolean(consent && consent.analytics);
    } catch (error) {
      return false;
    }
  }

  /* ---------- Загрузка счётчиков ---------- */

  /** Яндекс Метрика: клики и ссылки считаем, вебвизор не включаем. */
  function loadMetrika(id) {
    (function (window, document, tag, url, name) {
      window[name] = window[name] || function () {
        (window[name].a = window[name].a || []).push(arguments);
      };
      window[name].l = Date.now();

      const script = document.createElement(tag);
      const first = document.getElementsByTagName(tag)[0];
      script.async = true;
      script.src = url;
      first.parentNode.insertBefore(script, first);
    })(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js', 'ym');

    window.ym(Number(id), 'init', {
      clickmap: true,
      trackLinks: true,
      accurateTrackBounce: true,
      webvisor: false,
      ecommerce: false
    });
  }

  /** Google Analytics 4. */
  function loadGa4(id) {
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.appendChild(script);

    window.dataLayer = window.dataLayer || [];
    window.gtag = function () {
      window.dataLayer.push(arguments);
    };

    window.gtag('js', new Date());
    window.gtag('config', id, { anonymize_ip: true });
  }

  /** Поднимает счётчики, если есть и согласие, и идентификатор. */
  function loadAnalytics() {
    if (loaded) return false;

    const ids = counterIds();
    if (!ids.metrika && !ids.ga4) return false;
    if (!analyticsAllowed()) return false;

    loaded = true;

    if (ids.metrika) loadMetrika(ids.metrika);
    if (ids.ga4) loadGa4(ids.ga4);

    return true;
  }

  /* ---------- Отзыв согласия ---------- */

  /** Удаляет cookies счётчиков — иначе они переживут отказ. */
  function dropCounterCookies() {
    const names = document.cookie.split(';').map(item => item.split('=')[0].trim());
    const hostParts = location.hostname.split('.');
    const domains = ['', location.hostname];

    // Домен и поддомены: .anilingo.fun, www.anilingo.fun и т.д.
    for (let index = 0; index < hostParts.length - 1; index += 1) {
      domains.push('.' + hostParts.slice(index).join('.'));
    }

    names.forEach(name => {
      if (!/^(_ym|_ga|_gid|_gat|yandexuid|yabs-sid)/i.test(name)) return;
      domains.forEach(domain => {
        document.cookie = name + '=; Max-Age=0; path=/' + (domain ? '; domain=' + domain : '');
      });
    });
  }

  function unloadAnalytics() {
    if (!loaded) return;
    loaded = false;
    dropCounterCookies();
  }

  /* ---------- Цели ---------- */

  /**
   * Отмечает цель в счётчике.
   * @param {string} name — например 'registration' или 'lesson_completed'
   * @param {object} [params] — только обезличенные числа и названия разделов
   */
  function trackGoal(name, params) {
    const goal = String(name || '').trim();
    if (!goal) return;
    if (!loaded || !analyticsAllowed()) return;

    const ids = counterIds();

    if (ids.metrika && typeof window.ym === 'function') {
      try {
        window.ym(Number(ids.metrika), 'reachGoal', goal, params || undefined);
      } catch (error) {
        /* счётчик не должен ломать страницу */
      }
    }

    if (ids.ga4 && typeof window.gtag === 'function') {
      try {
        window.gtag('event', goal, params || {});
      } catch (error) {
        /* то же самое */
      }
    }
  }

  /* ---------- Реакция на согласие ---------- */

  // consent.js сообщает о любом изменении выбора
  document.addEventListener('anilingo:consent', () => {
    if (analyticsAllowed()) {
      loadAnalytics();
    } else {
      unloadAnalytics();
    }
  });

  // Первый заход: согласие уже могло быть сохранено раньше
  document.addEventListener('DOMContentLoaded', loadAnalytics);

  window.trackGoal = trackGoal;
  window.analyticsLoad = loadAnalytics;
  window.analyticsUnload = unloadAnalytics;
})();
