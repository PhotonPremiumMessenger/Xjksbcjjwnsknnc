'use strict';

/* ============================================================
   level-client.js — клиент новой системы уровней

   Один модуль для всех страниц: статус, уведомления о начислениях,
   визит дня, задания, магазин, головоломка, закрытый этап.
   Никаких эмодзи — только SVG из level-icons.js.
   ============================================================ */

(function () {
  const API = '/api/levels';

  /* ---------- HTTP ---------- */

  async function api(path, options = {}) {
    const token = window.getToken && window.getToken();
    if (!token) return { ok: false, reason: 'auth' };

    const res = await fetch(API + path, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      keepalive: options.keepalive
    });

    let data = null;
    try { data = await res.json(); } catch (e) { /* пустой ответ */ }

    return { ok: res.ok, status: res.status, data };
  }

  /* ---------- Состояние ---------- */

  let cache = null;
  let cacheTime = 0;
  const CACHE_TTL = 30 * 1000;

  async function status(force = false) {
    if (!force && cache && Date.now() - cacheTime < CACHE_TTL) return cache;
    const res = await api('/status');
    if (res.ok && res.data && res.data.active) {
      cache = res.data;
      cacheTime = Date.now();

      // Сервер — источник правды: подменяем локальный баланс,
      // чтобы старые блоки (hero, счётчики) показывали его же
      if (typeof window.setXP === 'function') {
        try { window.setXP(res.data.lifetimeXp); } catch (e) { /* не критично */ }
      }

      paintHeaderBar(cache);
      return cache;
    }
    cache = null;
    return null;
  }

  function clearCache() {
    cache = null;
    cacheTime = 0;
  }

  /* ---------- Шапка ---------- */

  /** Рисует полоску уровня в шапке по готовому статусу (без запроса). */
  function paintHeaderBar(s) {
    const bar = document.getElementById('levelHeaderBar');
    if (!bar) return;

    if (!s) { bar.hidden = true; return; }

    bar.hidden = false;
    bar.querySelector('[data-level]').textContent = s.level;
    bar.querySelector('[data-xp]').textContent = s.lifetimeXp.toLocaleString('ru-RU');
    bar.querySelector('[data-next]').textContent = s.nextAt ? s.nextAt.toLocaleString('ru-RU') : 'MAX';

    const fill = bar.querySelector('.level-header-fill');
    if (fill) fill.style.width = (s.percent || 0) + '%';

    const title = bar.querySelector('.level-header-title');
    if (title) title.textContent = s.title || '';
  }

  function updateHeaderBar() {
    if (!document.getElementById('levelHeaderBar')) return;
    status(true).then(paintHeaderBar).catch(() => {});
  }

  /* ---------- Уведомления ---------- */

  /* Единая всплывашка сайта — showToast из auth.js. Раньше здесь жила
     своя вторая система (.level-toast): покупка в магазине показывала
     сразу два разных сообщения — «Куплено» и «Покупка совершена».
     Теперь один дизайн, одна стопка, одна анимация. */
  function toast(opts) {
    const { icon: iconName, title, text, xp } = opts;

    if (typeof window.showToast === 'function') {
      try {
        window.showToast(title, text || '', xp ? 'success' : 'info', {
          icon: iconName,
          rewards: xp ? ['+' + xp + ' XP'] : undefined,
          duration: 4000
        });
        return;
      } catch (e) { /* уходим в запасной рендер ниже */ }
    }

    /* Запасной путь для страниц без auth.js (404 и служебные) */
    const container = document.querySelector('.toast-container')
      || document.getElementById('levelToasts')
      || createToastContainer();

    const el = document.createElement('div');
    el.className = 'level-toast';
    el.innerHTML = `
      <span class="level-toast-icon">${window.LevelIcons ? window.LevelIcons.icon(iconName || 'star', { size: 20 }) : ''}</span>
      <div class="level-toast-body">
        <div class="level-toast-title"></div>
        ${xp ? `<div class="level-toast-xp">+${xp} XP</div>` : ''}
      </div>
    `;
    el.querySelector('.level-toast-title').textContent = title;

    container.appendChild(el);
    setTimeout(() => {
      el.classList.add('level-toast-out');
      setTimeout(() => el.remove(), 300);
    }, 4000);
  }

  function createToastContainer() {
    const c = document.createElement('div');
    c.id = 'levelToasts';
    c.className = 'level-toasts';
    document.body.appendChild(c);
    return c;
  }

  /* ---------- Начисления ---------- */

  /**
   * Честно показывает отказ сервера. Молчаливый провал — главный
   * враг: игрок видит «урок пройден», а XP не пришёл, и никто
   * не понимает почему. Тост с причиной можно сфотографировать.
   */
  function failToast(res, what) {
    if (!window.showToast) return;
    // Истёкшая сессия — самая коварная: выглядит как «всё сломалось»
    if (res && res.status === 401) {
      try { window.showToast('Сессия истекла', 'Войди в аккаунт заново — иначе опыт не сохраняется', 'error'); } catch (e) {}
      return;
    }
    let reason = 'код ' + (res && res.status ? res.status : 'сеть');
    if (res && res.data && res.data.message) reason = res.data.message;
    try { window.showToast(what + ' не сохранилось', 'Сервер: ' + reason, 'error'); } catch (e) { /* не критично */ }
  }

  async function visit() {
    const res = await api('/visit', { method: 'POST' });
    if (res.ok && res.data && res.data.credited) {
      toast({ icon: 'sparkles', title: 'Добро пожаловать!', xp: 5 });
      clearCache();
    }
    return res.data;
  }

  async function activity(type, payload = {}) {
    const res = await api('/activities', {
      method: 'POST',
      body: Object.assign({ type }, payload),
      keepalive: true
    });

    if (res.ok && res.data && res.data.credited) {
      const labels = {
        grammar: 'Правило изучено',
        easter: 'Пасхалка найдена',
        share: 'Фраза поделена',
        flashcard: 'Карточки',
        listening: 'Аудирование',
        match: 'Пары',
        'match-clean': 'Идеальные пары',
        speed: 'Скорость',
        game: 'Игра'
      };
      toast({ icon: 'xp', title: labels[type] || 'Активность', xp: res.data.amount });
      clearCache();
    }
    return res.data;
  }

  async function lessonComplete(lessonId, answers, learnedWords) {
    const res = await api('/lessons/' + encodeURIComponent(lessonId) + '/complete', {
      method: 'POST',
      body: { answers, learnedWords }
    });

    if (res.ok && res.data && res.data.ok && res.data.passed) {      const granted = res.data.granted || {};
      const xp = res.data.xp || 0;

      if (granted.lesson) toast({ icon: 'book', title: 'Урок пройден!', xp: res.data.lessonXp || 80 });
      if (granted.words > 0) toast({ icon: 'gem', title: 'Слова выучены', xp: granted.words * 5 });
      if (granted.frame) toast({ icon: 'frame', title: 'Первая рамка!', text: 'Награда за первый урок' });

      // Награды за уровень
      (res.data.rewards || []).forEach(r => {
        toast({
          icon: r.kind === 'item' ? 'gift' : 'wallet',
          title: 'Уровень ' + r.level,
          text: r.text,
          xp: r.amount
        });
      });

      clearCache();
    } else if (!res.ok) {
      failToast(res, 'Урок');
    }
    return res.data;
  }

  async function testComplete(testId, answers) {
    const res = await api('/tests/' + encodeURIComponent(testId) + '/complete', {
      method: 'POST',
      body: { answers }
    });

    if (res.ok && res.data && res.data.ok && res.data.credited) {
      toast({ icon: 'check', title: 'Тест пройден', xp: res.data.xp });
      clearCache();
    } else if (!res.ok) {
      failToast(res, 'Тест');
    }
    return res.data;
  }

  async function quizComplete(day, answers) {
    const res = await api('/quiz/complete', {
      method: 'POST',
      body: { day, answers }
    });

    if (res.ok && res.data && res.data.ok) {
      toast({ icon: 'target', title: 'Викторина дня', xp: res.data.xp });
      clearCache();
    } else if (!res.ok) {
      failToast(res, 'Викторина');
    }
    return res.data;
  }

  async function examComplete(level, answers) {
    const res = await api('/exam/complete', {
      method: 'POST',
      body: { level, answers }
    });

    if (res.ok && res.data && res.data.ok) {
      toast({ icon: 'medal', title: 'Пробный экзамен', xp: res.data.xp });
      clearCache();
    } else if (!res.ok) {
      failToast(res, 'Экзамен');
    }
    return res.data;
  }

  async function practiceStart() {
    const res = await api('/practice/start', { method: 'POST' });
    return res.data;
  }

  async function practiceAnswer(id, answer) {
    const res = await api('/practice/answer', {
      method: 'POST',
      body: { id, answer }
    });

    if (res.ok && res.data && res.data.ok) {
      if (res.data.correct) {
        toast({ icon: 'zap', title: 'Верно!', xp: res.data.xp });
      }
      clearCache();
    }
    return res.data;
  }

  /* ---------- Задания ---------- */

  async function challenges() {
    const res = await api('/challenges');
    return res.data;
  }

  async function claimChallenge(kind, id, date) {
    const res = await api('/challenges/claim', {
      method: 'POST',
      body: { kind, id, date }
    });

    if (res.ok && res.data && res.data.ok) {
      toast({ icon: 'quest', title: 'Задание выполнено', xp: res.data.xp });
      clearCache();
    }
    return res.data;
  }

  /* ---------- Магазин ---------- */

  async function shopState() {
    const res = await api('/shop');
    if (res.ok && res.data) {
      LevelClient._cachedShopState = res.data.wallet;
    }
    return res.data;
  }

  async function shopBuy(itemId) {
    const res = await api('/shop/buy', {
      method: 'POST',
      body: { itemId }
    });

    if (res.ok && res.data && res.data.ok) {
      // Тост показывает вызывающая сторона (shop.js): у неё есть имя
      // и цена предмета — два сообщения о покупке не нужны
      clearCache();
    }
    return res.data;
  }

  async function shopEquip(itemId) {
    const res = await api('/shop/equip', {
      method: 'POST',
      body: { itemId }
    });

    if (res.ok && res.data && res.data.ok) {
      // Тост — у вызывающей стороны (shop.js показывает «Надето/Снято»)
      clearCache();
    }
    return res.data;
  }

  /* ---------- Головоломка ---------- */

  async function questState() {
    const res = await api('/quest');
    return res.data;
  }

  async function questAnswer(stage, answer) {
    const res = await api('/quest/answer', {
      method: 'POST',
      body: { stage, answer }
    });
    return res.data;
  }

  async function questHint() {
    const res = await api('/quest/hint', { method: 'POST' });
    return res.data;
  }

  async function questOpen() {
    const res = await api('/quest/open', { method: 'POST' });
    return res.data;
  }

  async function questMessages() {
    const res = await api('/quest/messages');
    return res.data;
  }

  async function questSend(body) {
    const res = await api('/quest/messages', {
      method: 'POST',
      body: { body }
    });
    return res.data;
  }

  /* ---------- Инициализация ---------- */

  function init() {
    // Визит дня — при загрузке любой страницы
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        visit();
        updateHeaderBar();
      });
    } else {
      visit();
      updateHeaderBar();
    }
  }

  init();

  /* ---------- Экспорт ---------- */

  window.LevelClient = {
    _cachedShopState: null,
    status,
    visit,
    activity,
    lessonComplete,
    testComplete,
    quizComplete,
    examComplete,
    practiceStart,
    practiceAnswer,
    challenges,
    claimChallenge,
    shopState,
    shopBuy,
    shopEquip,
    questState,
    questAnswer,
    questHint,
    questOpen,
    questMessages,
    questSend,
    clearCache,
    updateHeaderBar
  };
})();
