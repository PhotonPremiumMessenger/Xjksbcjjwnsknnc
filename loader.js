/* ============================================================
   loader.js — экран загрузки AniLingo и кинетический заголовок

   Как работает загрузчик:
   1. Скрипт подключён в <head>, поэтому панель вставляется до
      первой отрисовки страницы — контент под ней не мелькает.
   2. Прогресс честный: шкала заполняется по реальным вехам
      (DOM готов → шрифты готовы → window.load), без имитации
      «99% и зависло». Между вехами полоса плавно дотягивается,
      но никогда не доходит до конца, пока страница не загрузилась.
   3. Когда страница полностью загружена — панель уезжает шторкой
      вверх и удаляется из DOM. Минимальное время показа 0.5 с,
      чтобы не было раздражающего мигания на кеше.
   4. После ухода панели заголовок страницы «проявляется»
      по буквам — кинетическая типографика только для первого h1,
      остальной текст не трогаем.

   Вместо банального крутящегося кружка: фирменный знак AniLingo
   рисует сам себя штрихами, рядом перебирается кана, а внизу
   тонкая светящаяся шкала прогресса.
   ============================================================ */

'use strict';

(function () {
  const REDUCED = window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const MIN_SHOW = 520;   // мс — минимум, чтобы панель не мигнула
  const DONE_HOLD = 260;  // мс — пауза на заполненной шкале
  const MAX_SHOW = 3600;  // мс — страховка от зависшего load
  const bornAt = Date.now();

  /* ---------- 1. Разметка: вставляем до первой отрисовки ---------- */

  const KANA = ['日', '本', '語', 'ア', 'ニ', 'メ'];
  const WORD = 'ANILINGO';

  const loader = document.createElement('div');
  loader.className = 'page-loader is-visible';
  loader.id = 'pageLoader';
  loader.setAttribute('role', 'status');
  loader.setAttribute('aria-label', 'Страница загружается');
  loader.innerHTML = ''
    + '<div class="page-loader-inner">'
    +   '<div class="page-loader-mark" aria-hidden="true">'
    +     '<svg viewBox="0 0 64 64">'
    +       '<rect class="plm-bg" width="64" height="64" rx="15"></rect>'
    +     '</svg>'
    +     '<svg class="plm-strokes" viewBox="0 0 64 64">'
    +       '<g fill="none" stroke-linecap="round">'
    +         '<path class="plm-p plm-p1" d="M11.8 17.6Q32 21.2 52.2 17.6" stroke-width="5.8"></path>'
    +         '<path class="plm-p plm-p2" d="M17.4 29.6H46.6" stroke-width="4.6"></path>'
    +         '<path class="plm-p plm-p3" d="M24.8 28.8 21.4 53" stroke-width="5.8"></path>'
    +         '<path class="plm-p plm-p4" d="M39.2 28.8 42.6 53" stroke-width="5.8"></path>'
    +       '</g>'
    +     '</svg>'
    +   '</div>'
    +   '<div class="page-loader-word" aria-hidden="true">'
    +     WORD.split('').map((ch, i) => '<span style="--i:' + i + '">' + ch + '</span>').join('')
    +   '</div>'
    +   '<div class="page-loader-kana" aria-hidden="true"><b id="pageLoaderKana">日</b></div>'
    +   '<div class="page-loader-track" aria-hidden="true"><i id="pageLoaderBar"></i></div>'
    + '</div>';

  // body ещё может не существовать (мы в <head>) — цепляемся к <html>
  (document.body || document.documentElement).appendChild(loader);
  document.documentElement.classList.add('is-page-loading');

  /* ---------- 2. Кана-перебор ---------- */

  const kanaEl = document.getElementById('pageLoaderKana');
  let kanaStep = 0;
  let kanaTimer = null;

  if (kanaEl && !REDUCED) {
    kanaTimer = setInterval(() => {
      kanaStep = (kanaStep + 1) % KANA.length;
      kanaEl.textContent = KANA[kanaStep];
      // Перезапуск микро-анимации смены символа
      kanaEl.classList.remove('is-swap');
      void kanaEl.offsetWidth;
      kanaEl.classList.add('is-swap');
    }, 170);
  }

  /* ---------- 3. Честный прогресс ---------- */

  const bar = document.getElementById('pageLoaderBar');
  let progress = 8;
  let loaded = false;

  function setProgress(value) {
    progress = Math.max(progress, Math.min(100, progress === 100 ? 100 : value));
    if (bar) bar.style.width = progress + '%';
  }

  // Плавная дотяжка между вехами: ползём вперёд, но не более 88%
  const nudgeTimer = setInterval(() => {
    if (!loaded && progress < 88) setProgress(progress + 3);
  }, 320);

  function onDomReady() { setProgress(38); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
  } else {
    onDomReady();
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => setProgress(68)).catch(() => {});
  }

  function onLoaded() {
    loaded = true;
    setProgress(100);
    if (kanaTimer) { clearInterval(kanaTimer); kanaTimer = null; }
    if (kanaEl) kanaEl.textContent = '語';
    loader.classList.add('is-done');
    scheduleLeave();
  }

  if (document.readyState === 'complete') onLoaded();
  else window.addEventListener('load', onLoaded, { once: true });

  /* ---------- 4. Уход шторкой ---------- */

  let left = false;

  function scheduleLeave() {
    const waited = Date.now() - bornAt;
    const waitMore = Math.max(0, MIN_SHOW - waited) + DONE_HOLD;
    setTimeout(leave, waitMore);
  }

  function leave() {
    if (left) return;
    left = true;
    clearInterval(nudgeTimer);
    if (kanaTimer) clearInterval(kanaTimer);

    loader.classList.add('is-leaving');
    document.documentElement.classList.remove('is-page-loading');

    // После анимации ухода удаляем узел и запускаем заголовок
    setTimeout(() => {
      loader.remove();
      document.dispatchEvent(new CustomEvent('anilingo:loader-hidden'));
    }, REDUCED ? 40 : 640);
  }

  // Страховка: если load завис (CDN шрифтов и т.п.) — уходим сами
  setTimeout(() => {
    if (!loaded) {
      loaded = true;
      setProgress(100);
      loader.classList.add('is-done');
    }
    if (!left) leave();
  }, MAX_SHOW);

  // Возврат из bfcache (назад/вперёд): страница уже готова — без панели
  window.addEventListener('pageshow', event => {
    if (event.persisted && !left) {
      left = true;
      clearInterval(nudgeTimer);
      if (kanaTimer) clearInterval(kanaTimer);
      loader.remove();
      document.documentElement.classList.remove('is-page-loading');
      document.dispatchEvent(new CustomEvent('anilingo:loader-hidden'));
    }
  });

  /* ---------- 5. Тонкая линия сверху при переходе по ссылке ----------
     Клик по внутренней ссылке мгновенно показывает тонкую шкалу —
     переход ощущается связным ещё до того, как новая страница
     начала грузиться. Навигацию это не задерживает. */

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const link = event.target.closest && event.target.closest('a[href]');
    if (!link) return;
    if (link.target === '_blank' || link.hasAttribute('download')) return;

    const href = link.getAttribute('href') || '';
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

    let url;
    try { url = new URL(href, location.href); } catch (e) { return; }
    if (url.origin !== location.origin) return;

    document.documentElement.classList.add('is-navigating');
  }, true);

  window.addEventListener('pagehide', () => {
    document.documentElement.classList.remove('is-navigating');
  });

  /* ---------- 6. Кинетический заголовок ----------
     Только первый h1 страницы: буквы поднимаются по очереди,
     когда шторка уехала. Остальной текст не трогаем. */

  function prepareKineticTitle() {
    if (REDUCED) return;

    // Явный отказ от кинетики: на узких шаблонах (404 и подобных)
    // побуквенное появление маленького заголовка выглядит обрезанным
    if (document.body && document.body.hasAttribute('data-no-kinetic')) return;

    const h1 = document.querySelector('.hero h1, main h1, .page-head h1, h1');
    if (!h1 || h1.dataset.kineticDone) return;
    // Ник в профиле — не заголовок страницы, а личный блок: не трогаем
    if (h1.classList.contains('player-nick2')) return;
    // Тема урока подставляется скриптом после DOMContentLoaded:
    // заглушку «Урок» не режем — поздняя попытка случится при уходе шторки
    if (h1.id === 'lessonTitle' && h1.textContent.trim() === 'Урок') return;

    const plain = h1.textContent.replace(/\s+/g, ' ').trim();
    if (!plain) return;

    h1.dataset.kineticDone = '1';
    h1.setAttribute('aria-label', plain);

    let index = 0;

    function splitNode(node) {
      if (node.nodeType === 3) {
        const fragment = document.createDocumentFragment();
        node.nodeValue.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            fragment.appendChild(document.createTextNode(' '));
            return;
          }
          const word = document.createElement('span');
          word.className = 'k-word';
          word.setAttribute('aria-hidden', 'true');
          for (const ch of part) {
            const char = document.createElement('span');
            char.className = 'k-char';
            char.style.setProperty('--i', index++);
            char.textContent = ch;
            word.appendChild(char);
          }
          fragment.appendChild(word);
        });
        node.parentNode.replaceChild(fragment, node);
        return;
      }
      if (node.nodeType === 1 && node.tagName !== 'BR') {
        Array.from(node.childNodes).forEach(splitNode);
      }
    }

    Array.from(h1.childNodes).forEach(splitNode);
    h1.classList.add('kinetic-title');

    // Строка-лidе под заголовком мягко всплывает следом
    const lede = h1.nextElementSibling;
    if (lede && lede.tagName === 'P') lede.classList.add('kinetic-lede');

    return h1;
  }

  function playKineticTitle() {
    // Поздняя попытка: страницы вроде урока получают заголовок
    // после DOMContentLoaded, но к уходу шторки он уже настоящий
    if (!document.querySelector('.kinetic-title')) prepareKineticTitle();
    const h1 = document.querySelector('.kinetic-title');
    if (!h1 || h1.classList.contains('is-live')) return;
    h1.classList.add('is-live');
    const lede = h1.nextElementSibling;
    if (lede && lede.classList.contains('kinetic-lede')) {
      lede.classList.add('is-live');
    }
    // После проигрывания снимаем анимацию и фильтр с букв: на мобильном
    // Chrome «замороженный» filter у animation-fill-mode: both иногда
    // оставляет белый квадрат поверх первой буквы заголовка.
    const chars = h1.querySelectorAll('.k-char');
    if (chars.length) {
      const done = () => h1.classList.add('is-done');
      chars[chars.length - 1].addEventListener('animationend', done, { once: true });
      setTimeout(done, chars.length * 26 + 1200); // страховка, если animationend не пришёл
    }
  }

  document.addEventListener('anilingo:loader-hidden', playKineticTitle);

  // Страховка: если что-то пошло не так, заголовок всё равно проявится
  setTimeout(playKineticTitle, MAX_SHOW + 1200);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', prepareKineticTitle, { once: true });
  } else {
    prepareKineticTitle();
  }

  /* ---------- Совместимость со старым API ---------- */

  window.showPageLoader = function () {};
  window.hidePageLoader = function () { if (!left) leave(); };
  window.forceUnlockPage = function () { if (!left) leave(); };
  window.waitForPageImages = () => Promise.resolve();
})();
