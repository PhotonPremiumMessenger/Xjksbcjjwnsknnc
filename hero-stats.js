/* ============================================================
   hero-stats.js — честные цифры на главной

   На первом экране стояло «120+ разобранных фраз» и «40+ тайтлов»,
   а в каталоге было 24 и 24. Красивые числа, которых нет, — это
   та же ложь, что и «рейтинг ТОП-100» при десяти игроках.

   Поэтому цифры считаются по самому каталогу. Файл подключается
   на главной и подгружает js/anime.js после загрузки страницы:
   каталог нужен только ради длины массива, а мешать первому
   экрану ещё одним скриптом смысла нет.
   ============================================================ */

'use strict';

(function () {
  /** Русские формы множественного числа: 1 фраза, 2 фразы, 5 фраз. */
  function plural(count, forms) {
    const abs = Math.abs(count) % 100;
    const last = abs % 10;

    if (abs > 10 && abs < 20) return forms[2];
    if (last > 1 && last < 5) return forms[1];
    if (last === 1) return forms[0];
    return forms[2];
  }

  /** Заполняет одну плашку: число и подпись. */
  function fill(key, count, forms) {
    const box = document.querySelector('[data-hero-stat="' + key + '"]');
    if (!box) return;

    const value = box.querySelector('b');
    const label = box.querySelector('span');

    if (value) value.textContent = String(count);
    if (label) label.textContent = forms(count);
  }

  /** Подгружает каталог аниме и считает по нему. */
  function loadCatalog() {
    return new Promise(function (resolve) {
      if (Array.isArray(window.ANIME_CATALOG)) {
        resolve(window.ANIME_CATALOG);
        return;
      }

      const script = document.createElement('script');
      script.src = 'js/anime.js?v=58';
      script.async = true;
      script.onload = function () { resolve(window.ANIME_CATALOG || []); };
      script.onerror = function () { resolve([]); };
      document.head.appendChild(script);
    });
  }

  /** Сами цифры: сколько тайтлов и сколько из них с разбором фразы. */
  function update() {
    loadCatalog().then(function (catalog) {
      if (!Array.isArray(catalog) || !catalog.length) return;

      const withPhrase = catalog.filter(function (item) {
        return item && item.phrase && item.phrase.jp;
      }).length;

      fill('phrases', withPhrase, function (count) {
        return plural(count, ['фраза с разбором', 'фразы с разбором', 'фраз с разбором']);
      });

      fill('titles', catalog.length, function (count) {
        return plural(count, ['тайтл в каталоге', 'тайтла в каталоге', 'тайтлов в каталоге']);
      });
    });
  }

  // После загрузки: цифры не стоят на пути первого экрана
  function schedule() {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(update, { timeout: 3000 });
    } else {
      setTimeout(update, 1200);
    }
  }

  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule);
})();
