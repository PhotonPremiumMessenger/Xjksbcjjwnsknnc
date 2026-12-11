/* ============================================================
   support.js — чат техподдержки на сайте

   Что это:
   • круглая кнопка «Поддержка» в углу на всех страницах;
   • окно чата: бот отвечает по базе знаний (та же, что в
     Telegram-боте), а если не справился — подключается оператор
     и отвечает здесь же;
   • панель оператора: видна только администратору аккаунта,
     список обращений и ответ в переписку.

   Почему гость тоже может писать: у него есть ключ в localStorage.
   Как только он войдёт в аккаунт, сервер привяжет переписку
   к аккаунту, и история не потеряется.

   Никаких инлайн-обработчиков: строгий CSP (script-src 'self').
   ============================================================ */

'use strict';

(function () {
  const GUEST_KEY = 'anilingo_support_key';
  // Опрос истории: чаще — пока окно открыто, реже — когда человек
  // ждёт оператора с закрытым окном. Частый опрос упирается
  // в лимит запросов, поэтому шаг сознательно не маленький
  const POLL_OPEN = 6000;
  const POLL_CLOSED_EVERY = 20;

  let state = {
    open: false,
    messages: [],
    lastId: 0,
    status: 'bot',
    suggestOperator: false,
    busy: false,
    timer: null,
    operatorMode: false,
    threads: [],
    threadId: 0
  };

  let nodes = {};
  let built = false;

  /* ---------- Утилиты ---------- */

  function base() {
    return String((window.ANILINGO_CONFIG && window.ANILINGO_CONFIG.apiBase) || '').replace(/\/+$/, '');
  }

  function token() {
    try {
      return typeof getToken === 'function' ? (getToken() || '') : '';
    } catch (error) {
      return '';
    }
  }

  function currentUser() {
    try {
      return typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    } catch (error) {
      return null;
    }
  }

  function isOperator() {
    const user = currentUser();
    if (!user) return false;

    // Флаг admin приходит с сервера, но старый кэш мог его не знать —
    // поэтому спрашиваем общую проверку сайта (js/api.js)
    if (typeof apiIsAdmin === 'function') return apiIsAdmin(user);

    return user.admin === true;
  }

  function guestKey() {
    try {
      let key = localStorage.getItem(GUEST_KEY);

      if (!key || !/^[a-z0-9-]{8,40}$/i.test(key)) {
        key = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(GUEST_KEY, key);
      }

      return key;
    } catch (error) {
      return 'g' + Date.now().toString(36) + 'fallback';
    }
  }

  async function request(path, options) {
    const headers = { 'content-type': 'application/json' };
    const auth = token();

    if (auth) headers.authorization = 'Bearer ' + auth;

    const response = await fetch(base() + path, Object.assign({
      headers: headers,
      credentials: 'same-origin'
    }, options || {}));

    let data = null;

    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      const message = data && data.message ? data.message : 'Сервер не ответил';

      // Демо-режим: сервера нет, чат честно об этом говорит
      if (response.status === 404 || response.status === 0) {
        throw new Error('Чат поддержки работает на основном сайте anilingo.fun');
      }

      throw new Error(message);
    }

    return data || {};
  }

  function text(value) {
    return String(value == null ? '' : value);
  }

  function esc(value) {
    return text(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /* ---------- Разметка ---------- */

  function markup() {
    return '' +
      '<button class="support-fab" type="button" aria-label="Техподдержка" title="Техподдержка">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' +
          '<path d="M12 3.2a8.6 8.6 0 0 0-8.6 8.6v3.4a3 3 0 0 0 3 3h1.1v-6.6H5.6a6.4 6.4 0 0 1 12.8 0h-2.1v6.6h1.2a3 3 0 0 0 3-3v-3.4A8.6 8.6 0 0 0 12 3.2Z"></path>' +
          '<path d="M10.4 20.2h3.2"></path>' +
        '</svg>' +
        '<span class="support-fab-label">Поддержка</span>' +
      '</button>' +
      '<section class="support-panel" aria-hidden="true">' +
        '<header class="support-head">' +
          '<div class="support-head-text">' +
            '<b>Техподдержка</b>' +
            '<span class="support-status" data-s="bot">Бот на связи</span>' +
          '</div>' +
          '<div class="support-head-tools">' +
            '<button class="support-icon support-operator-toggle" type="button" hidden>Обращения</button>' +
            '<button class="support-icon support-close" type="button" aria-label="Закрыть">×</button>' +
          '</div>' +
        '</header>' +
        '<div class="support-log" role="log" aria-live="polite"></div>' +
        '<div class="support-chips"></div>' +
        '<div class="support-operator" hidden></div>' +
        '<form class="support-form">' +
          '<textarea class="support-input" rows="1" maxlength="2000" placeholder="Напиши вопрос…"></textarea>' +
          '<button class="support-send" type="submit" aria-label="Отправить">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 5l-6.2 15-2.6-6.2L4 12Z"></path></svg>' +
          '</button>' +
        '</form>' +
        '<div class="support-note">Если бот не поможет — позовём оператора</div>' +
      '</section>';
  }

  function build() {
    if (built) return;

    const holder = document.createElement('div');
    holder.className = 'support-root';
    holder.innerHTML = markup();
    document.body.appendChild(holder);

    nodes = {
      root: holder,
      fab: holder.querySelector('.support-fab'),
      panel: holder.querySelector('.support-panel'),
      log: holder.querySelector('.support-log'),
      chips: holder.querySelector('.support-chips'),
      form: holder.querySelector('.support-form'),
      input: holder.querySelector('.support-input'),
      send: holder.querySelector('.support-send'),
      status: holder.querySelector('.support-status'),
      close: holder.querySelector('.support-close'),
      operatorToggle: holder.querySelector('.support-operator-toggle'),
      operator: holder.querySelector('.support-operator'),
      note: holder.querySelector('.support-note')
    };

    nodes.fab.addEventListener('click', () => toggle(!state.open));
    nodes.close.addEventListener('click', () => toggle(false));
    nodes.form.addEventListener('submit', onSubmit);
    nodes.input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        onSubmit(event);
      }
    });
    nodes.input.addEventListener('input', () => {
      nodes.input.style.height = 'auto';
      nodes.input.style.height = Math.min(nodes.input.scrollHeight, 120) + 'px';
    });
    nodes.chips.addEventListener('click', onChipClick);
    nodes.log.addEventListener('click', onLogClick);
    nodes.operatorToggle.addEventListener('click', toggleOperator);
    nodes.operator.addEventListener('click', onOperatorClick);

    if (isOperator()) nodes.operatorToggle.hidden = false;

    built = true;
  }

  /* ---------- Отрисовка ---------- */

  function setStatus(status) {
    state.status = status;

    const label = nodes.status;
    label.dataset.s = status;
    label.textContent = status === 'waiting'
      ? 'Ждём оператора'
      : (status === 'operator' ? 'Оператор в чате' : 'Бот на связи');
  }

  function bubble(message) {
    const item = document.createElement('div');
    item.className = 'support-msg support-msg-' + message.role;
    item.innerHTML = '<div class="support-bubble">' + esc(message.text).replace(/\n/g, '<br>') + '</div>';

    return item;
  }

  function render(messages, replace) {
    if (replace) {
      nodes.log.innerHTML = '';
      state.messages = [];
      state.lastId = 0;
    }

    (messages || []).forEach(message => {
      if (message.id && message.id <= state.lastId) return;

      if (message.id) state.lastId = Math.max(state.lastId, message.id);
      state.messages.push(message);
      nodes.log.appendChild(bubble(message));
    });

    nodes.log.scrollTop = nodes.log.scrollHeight;
  }

  function renderChips(questions) {
    if (!questions || !questions.length) return;

    nodes.chips.innerHTML = questions
      .map(item => '<button type="button" data-question="' + esc(item.q) + '">' + esc(item.q) + '</button>')
      .join('');
  }

  function showOperatorHint(on) {
    state.suggestOperator = Boolean(on);

    if (!nodes.note) return;

    nodes.note.hidden = !on;
    nodes.note.innerHTML = on
      ? 'Не помогло? <button type="button" class="support-link" data-op="call">Позвать оператора</button>'
      : 'Если бот не поможет — позовём оператора';
  }

  /* ---------- Сеть ---------- */

  async function loadThread() {
    try {
      const data = await request('/api/support/thread?guestKey=' + encodeURIComponent(guestKey()) + '&since=0', { method: 'GET' });

      render(data.messages || [], true);
      setStatus(data.status || 'bot');

      if (data.status === 'waiting' || data.status === 'operator') showOperatorHint(false);

      if (!state.messages.length) loadChips();
    } catch (error) {
      pushSystem(error.message);
    }
  }

  async function loadChips() {
    try {
      const data = await request('/api/support/faq', { method: 'GET' });
      renderChips(data.questions || []);
    } catch (error) {
      // без подсказок чат всё равно работает
    }
  }

  async function poll() {
    if (!state.open || document.hidden) return;

    try {
      const data = await request('/api/support/thread?guestKey=' + encodeURIComponent(guestKey()) + '&since=' + state.lastId, { method: 'GET' });

      if (data.messages && data.messages.length) {
        render(data.messages, false);
        if (data.status) setStatus(data.status);
      }
    } catch (error) {
      // тихо: следующий опрос попробует снова
    }
  }

  async function send(text) {
    const clean = String(text || '').trim();
    if (!clean || state.busy) return;

    state.busy = true;
    nodes.send.disabled = true;
    nodes.chips.innerHTML = '';

    // Своё сообщение показываем сразу, не дожидаясь ответа
    render([{ id: 0, role: 'user', text: clean }], false);

    try {
      const data = await request('/api/support/message', {
        method: 'POST',
        body: JSON.stringify({ text: clean, guestKey: guestKey() })
      });

      // Переписка приходит целиком: заменяем ленту, чтобы не
      // задвоить своё сообщение, показанное до ответа сервера
      if (data.messages) render(data.messages, true);
      if (data.status) setStatus(data.status);

      showOperatorHint(Boolean(data.suggestOperator));
      if (data.escalated) showOperatorHint(false);
    } catch (error) {
      pushSystem(error.message);
    } finally {
      state.busy = false;
      nodes.send.disabled = false;
      nodes.input.focus();
    }
  }

  async function callOperator() {
    try {
      const data = await request('/api/support/escalate', {
        method: 'POST',
        body: JSON.stringify({ guestKey: guestKey() })
      });

      if (data.messages) render(data.messages, true);
      if (data.status) setStatus(data.status);
      showOperatorHint(false);
    } catch (error) {
      pushSystem(error.message);
    }
  }

  function pushSystem(message) {
    const item = document.createElement('div');
    item.className = 'support-msg support-msg-system';
    item.innerHTML = '<div class="support-bubble">' + esc(message) + '</div>';
    nodes.log.appendChild(item);
    nodes.log.scrollTop = nodes.log.scrollHeight;
  }

  /* ---------- События ---------- */

  function toggle(open) {
    build();

    state.open = Boolean(open);
    nodes.panel.classList.toggle('is-open', state.open);
    nodes.panel.setAttribute('aria-hidden', state.open ? 'false' : 'true');
    nodes.fab.classList.toggle('is-hidden', state.open);

    document.body.classList.toggle('support-open', state.open);

    if (state.open) {
      loadThread();
      window.setTimeout(() => nodes.input.focus(), 120);
    }
  }

  function onSubmit(event) {
    if (event) event.preventDefault();

    const value = nodes.input.value;
    nodes.input.value = '';
    nodes.input.style.height = 'auto';

    send(value);
  }

  function onChipClick(event) {
    const button = event.target.closest('[data-question]');
    if (!button) return;

    send(button.dataset.question);
  }

  function onLogClick(event) {
    const button = event.target.closest('[data-op="call"]');
    if (button) callOperator();
  }

  /** Сколько обращений ждут человека — для точки на кнопке. */
  async function checkWaiting() {
    try {
      const data = await request('/api/support/operator/inbox?limit=1', { method: 'GET' });
      const waiting = Number(data.waiting) || 0;

      nodes.fab.classList.toggle('has-waiting', waiting > 0);
      nodes.fab.dataset.waiting = waiting ? String(waiting) : '';

      // Плавающая кнопка скрыта: количество обращений остаётся
      // доступным в меню «Ещё» и в подписи самой кнопки меню.
      const count = document.querySelector('.v2-support-count');
      if (count) {
        count.hidden = waiting <= 0;
        count.textContent = waiting > 0 ? String(waiting) : '';
      }
      const more = document.querySelector('[data-v2-sheet-toggle]');
      if (more) {
        more.dataset.supportWaiting = waiting > 0 ? String(waiting) : '';
        more.setAttribute('aria-label', waiting > 0
          ? 'Ещё: меню и настройки, обращений в поддержку: ' + waiting
          : 'Ещё: меню и настройки');
      }
    } catch (error) {
      // не оператор или не тот режим — молчим
    }
  }

  /* ---------- Панель оператора ---------- */

  async function toggleOperator() {
    if (!isOperator()) return;

    state.operatorMode = !state.operatorMode;
    nodes.operator.hidden = !state.operatorMode;
    nodes.log.hidden = state.operatorMode;
    nodes.form.hidden = state.operatorMode;
    nodes.chips.hidden = state.operatorMode;

    if (state.operatorMode) loadInbox();
  }

  async function loadInbox() {
    try {
      const data = await request('/api/support/operator/inbox', { method: 'GET' });
      state.threads = data.threads || [];

      if (!state.threads.length) {
        nodes.operator.innerHTML = '<div class="support-empty">Обращений нет</div>';
        return;
      }

      nodes.operator.innerHTML =
        '<div class="support-inbox">' +
          state.threads.map(thread => {
            const who = thread.name || (thread.userId ? 'аккаунт #' + thread.userId : 'гость');
            const mark = thread.status === 'waiting' ? '<b class="support-tag">ждёт</b>' : '';

            return '<button type="button" class="support-thread" data-thread="' + thread.id + '">' +
                '<span class="support-thread-who">' + esc(who) + mark + '</span>' +
                '<span class="support-thread-last">' + esc((thread.last && thread.last.text) || '') .slice(0, 90) + '</span>' +
              '</button>';
          }).join('') +
        '</div>';
    } catch (error) {
      nodes.operator.innerHTML = '<div class="support-empty">' + esc(error.message) + '</div>';
    }
  }

  async function openThread(id) {
    try {
      const data = await request('/api/support/operator/thread/' + Number(id), { method: 'GET' });
      state.threadId = Number(id);

      nodes.operator.innerHTML =
        '<div class="support-thread-view">' +
          '<button type="button" class="support-back" data-back="1">← к списку</button>' +
          '<div class="support-thread-log">' +
            (data.messages || []).map(message =>
              '<div class="support-msg support-msg-' + message.role + '"><div class="support-bubble">' +
                esc(message.text).replace(/\n/g, '<br>') +
              '</div></div>').join('') +
          '</div>' +
          '<form class="support-operator-form">' +
            '<textarea class="support-input" rows="2" maxlength="2000" placeholder="Ответ оператора…"></textarea>' +
            '<button class="support-send" type="submit">Отправить</button>' +
          '</form>' +
        '</div>';

      const form = nodes.operator.querySelector('.support-operator-form');
      form.addEventListener('submit', async event => {
        event.preventDefault();

        const area = form.querySelector('textarea');
        const value = area.value.trim();
        if (!value) return;

        area.value = '';
        await request('/api/support/operator/reply', {
          method: 'POST',
          body: JSON.stringify({ threadId: state.threadId, text: value })
        }).catch(error => pushSystem(error.message));

        openThread(state.threadId);
      });

      const log = nodes.operator.querySelector('.support-thread-log');
      log.scrollTop = log.scrollHeight;
    } catch (error) {
      pushSystem(error.message);
    }
  }

  function onOperatorClick(event) {
    if (event.target.closest('[data-back]')) {
      loadInbox();
      return;
    }

    const button = event.target.closest('[data-thread]');
    if (button) openThread(button.dataset.thread);
  }

  /* ---------- Запуск ---------- */

  function start() {
    build();

    const params = new URLSearchParams(window.location.search);
    const onSupportPage = document.body.classList.contains('support-page');

    if (onSupportPage || params.get('support') === '1' || params.get('from') === 'tg') {
      toggle(true);
    }

    if (params.get('op') === '1' && isOperator()) {
      toggle(true);
      toggleOperator();
    }

    // Лёгкий опрос: в открытом окне — раз в несколько секунд,
    // с закрытым окном ждём оператора редко (раз в две минуты).
    // Ответ оператора появляется сам, без перезагрузки страницы
    let tick = 0;

    state.timer = window.setInterval(() => {
      tick += 1;

      if (document.hidden) return;

      if (state.open) {
        poll();
        return;
      }

      const waiting = state.status === 'waiting' || state.status === 'operator';
      if (waiting && state.messages.length && tick % POLL_CLOSED_EVERY === 0) loadThread();
    }, POLL_OPEN);

    // Оператору видно, что его ждут, даже если чат закрыт:
    // точка на кнопке и цифра в подписи
    if (isOperator()) {
      checkWaiting();
      window.setInterval(checkWaiting, 60000);
    }

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && state.open) toggle(false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  // Для кнопок в разметке страниц: <button data-support-open>
  window.openSupportChat = function (event) {
    if (event && event.preventDefault) event.preventDefault();
    toggle(true);
  };

  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-support-open]');
    if (!trigger) return;

    event.preventDefault();
    toggle(true);
  });
})();
