/* ============================================================
   mods.js — панель модераторов

   Один файл, без сборки: страница грузится, проверяет токен панели
   и показывает либо вход, либо рабочее место.

   Что важно:
   • права проверяет сервер, здесь кнопки только прячутся для
     удобства;
   • опрос раз в 7 секунд: новые обращения, уведомления, чат;
   • открытое обращение обновляем отдельно, чтобы не стереть
     написанный, но не отправленный ответ.
   ============================================================ */

'use strict';

(function () {
  const TOKEN_KEY = 'anilingo_mods_token';
  const SITE_TOKEN_KEY = 'anilingo_token';
  const POLL_MS = 7000;

  const state = {
    token: '',
    mod: null,
    roles: {},
    tab: 'overview',
    filter: 'queue',
    search: '',
    tickets: [],
    ticket: null,
    ticketId: 0,
    ticketMessages: 0,
    notifications: [],
    lastNotifId: 0,
    chat: [],
    lastChatId: 0,
    tests: [],
    team: [],
    stats: null,
    reports: [],
    reportsLoaded: false,
    busy: false,
    timer: null
  };

  const $ = id => document.getElementById(id);

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function time(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';

    const now = new Date();
    const sameDay = date.toDateString() === now.toDateString();
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');

    if (sameDay) return hh + ':' + mm;

    return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + hh + ':' + mm;
  }

  function toast(text, isError) {
    // Единая всплывашка сайта, если auth.js на странице есть
    if (typeof window.showToast === 'function') {
      try {
        window.showToast(isError ? 'Ошибка' : 'Готово', String(text || ''), isError ? 'error' : 'success', { duration: 4200 });
        return;
      } catch (e) { /* ниже запасной вариант */ }
    }

    const node = $('modsToast');
    if (!node) return;

    node.textContent = text;
    node.className = 'mods-toast' + (isError ? ' error' : '');
    node.hidden = false;

    clearTimeout(node._timer);
    node._timer = setTimeout(() => { node.hidden = true; }, 4200);
  }

  /* ---------- Запросы ---------- */

  function token() {
    return state.token || localStorage.getItem(TOKEN_KEY) || '';
  }

  async function api(path, options) {
    const settings = options || {};
    const headers = { 'content-type': 'application/json' };
    const bearer = settings.token || token();

    if (bearer) headers.authorization = 'Bearer ' + bearer;

    const response = await fetch(path, {
      method: settings.method || 'GET',
      headers: headers,
      body: settings.body ? JSON.stringify(settings.body) : undefined
    });

    let data = null;

    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }

    if (response.status === 401 && state.mod) {
      logout('Сессия закончилась. Войди заново');
      throw new Error('Нужно войти заново');
    }

    if (!response.ok) {
      const message = data && data.message ? data.message : 'Сервер не ответил';
      throw new Error(message);
    }

    return data || {};
  }

  /* ---------- Вход и выход ---------- */

  function saveToken(value) {
    state.token = value;

    try {
      localStorage.setItem(TOKEN_KEY, value);
    } catch (error) {
      // приватный режим — живём без сохранения
    }
  }

  function logout(message) {
    state.token = '';
    state.mod = null;
    state.ticket = null;
    state.ticketId = 0;

    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch (error) {
      // пусто
    }

    if (state.timer) clearInterval(state.timer);
    state.timer = null;

    $('modsApp').hidden = true;
    $('modsLogin').hidden = false;
    $('modsTopRight').hidden = true;

    if (message) showLoginError(message);
  }

  function showLoginError(text) {
    const node = $('modsLoginError');
    node.textContent = text;
    node.hidden = false;
  }

  async function login(event) {
    event.preventDefault();

    const button = $('modsLoginBtn');
    const name = $('modsLoginName').value.trim();
    const password = $('modsLoginPass').value;

    if (!name || !password) return;

    button.disabled = true;
    $('modsLoginError').hidden = true;

    try {
      const data = await api('/api/mods/login', { method: 'POST', body: { username: name, password: password }, token: 'none' });
      finishLogin(data);
    } catch (error) {
      showLoginError(error.message);
    } finally {
      button.disabled = false;
    }
  }

  async function ownerLogin() {
    const site = localStorage.getItem(SITE_TOKEN_KEY) || '';
    const errorNode = $('modsOwnerError');

    errorNode.hidden = true;

    if (!site) {
      // Ссылка, а не просто текст: иначе человек читает «войди на сайт»
      // и не понимает, куда именно нажимать
      errorNode.innerHTML = 'На этом браузере нет входа на сайт. '
        + 'Сначала <a href="register">войди на сайте</a> под своим аккаунтом, '
        + 'потом нажми эту кнопку снова.';
      errorNode.hidden = false;
      return;
    }

    try {
      const data = await api('/api/mods/owner', { method: 'POST', token: site });
      finishLogin(data);
    } catch (error) {
      errorNode.textContent = error.message;
      errorNode.hidden = false;
    }
  }

  function finishLogin(data) {
    if (!data.token || !data.mod) throw new Error('Сервер не выдал доступ');

    saveToken(data.token);
    state.mod = data.mod;

    $('modsLogin').hidden = true;
    $('modsApp').hidden = false;
    $('modsTopRight').hidden = false;
    $('modsLoginPass').value = '';

    renderMe();
    startPolling();
    bootstrap(true);
  }

  function renderMe() {
    const mod = state.mod || {};
    const role = mod.admin ? 'Владелец' : (mod.roleLabel || state.roles[mod.role] || 'Модератор');
    const admin = Boolean(mod.admin);

    $('modsMe').innerHTML = '<b>' + esc(mod.name || mod.username || '') + '</b><span>' + esc(role) + '</span>';
    $('modsAdminTab').hidden = !admin;

    $('modsShiftBtn').hidden = admin;
    $('modsShiftDot').className = 'mods-dot ' + (mod.shift === 'on' ? '' : mod.shift === 'break' ? 'break' : 'off');
    $('modsShiftText').textContent = mod.shift === 'on' ? 'На смене' : mod.shift === 'break' ? 'Перерыв' : 'Не на смене';
  }

  /* ---------- Вкладки ---------- */

  function setTab(name) {
    state.tab = name;

    Array.prototype.forEach.call(document.querySelectorAll('.mods-nav button'), button => {
      button.classList.toggle('active', button.getAttribute('data-tab') === name);
    });

    Array.prototype.forEach.call(document.querySelectorAll('.mods-tab'), section => {
      section.hidden = section.id !== 'tab-' + name;
    });

    if (name === 'queue' || name === 'mine') {
      if (name === 'mine') state.filter = 'mine';
      loadTickets();
    }

    if (name === 'teamchat') {
      renderChat();
      setTimeout(() => { const input = $('modsChatInput'); if (input) input.focus(); }, 50);
    }

    if (name === 'reports') loadReports();
    if (name === 'training') loadTraining();
    if (name === 'admin') loadAdmin();
    if (name === 'stats') renderStats();
    if (name === 'team') renderTeam();
    if (name === 'overview') renderOverview();
  }

  /* ---------- Обзор ---------- */

  function renderOverview() {
    const stats = state.stats || { mine: {}, queue: 0, closedToday: 0 };
    const cards = [
      { value: stats.queue || 0, label: 'Ждут ответа в очереди' },
      { value: (stats.mine && stats.mine.openNow) || 0, label: 'Мои открытые' },
      { value: (stats.mine && stats.mine.answered) || 0, label: 'Ответов всего' },
      { value: stats.closedToday || 0, label: 'Закрыто сегодня' },
      { value: (stats.mine && stats.mine.avgMinutes != null) ? stats.mine.avgMinutes + ' мин' : '—', label: 'Средний первый ответ' }
    ];

    $('modsOverviewCards').innerHTML = cards.map(card =>
      '<div class="mods-card"><b>' + esc(card.value) + '</b><span>' + esc(card.label) + '</span></div>'
    ).join('');

    const team = state.team || [];
    const onShift = team.filter(member => member.shift === 'on');

    $('modsOverviewTeam').innerHTML = team.length
      ? team.map(member =>
        '<div class="mods-person">'
        + '<span class="mods-dot ' + (member.shift === 'on' ? '' : member.shift === 'break' ? 'break' : 'off') + '"></span>'
        + '<span>' + esc(member.name) + ' <small>· ' + esc(member.roleLabel) + '</small></span>'
        + '<span class="mods-muted" style="margin-left:auto">' + esc(member.openTickets) + ' в работе</span>'
        + '</div>'
      ).join('')
      : '<div class="mods-empty">Пока никого</div>';

    if (!team.length) return;

    $('modsOverviewFeed').innerHTML = (state.notifications || []).slice(0, 8).map(item =>
      '<div class="mods-feed-item">' + esc(item.text) + '<br><small>' + esc(time(item.created_at)) + '</small></div>'
    ).join('') || '<div class="mods-empty">Новых событий нет</div>';

    $('modsOverviewCards').setAttribute('data-team', String(onShift.length));
  }

  /* ---------- Обращения ---------- */

  async function loadTickets(keepSelection) {
    try {
      const query = '/api/mods/tickets?filter=' + encodeURIComponent(state.filter)
        + (state.search ? '&q=' + encodeURIComponent(state.search) : '');

      const data = await api(query);
      state.tickets = data.items || [];

      renderTickets(keepSelection);
    } catch (error) {
      toast(error.message, true);
    }
  }

  function statusChip(ticket) {
    if (ticket.status === 'closed') return '<span class="mods-chip closed">закрыто</span>';
    if (ticket.closeRequested) return '<span class="mods-chip high">просит закрыть</span>';
    if (!ticket.assignedId) return '<span class="mods-chip waiting">в очереди</span>';

    return '<span class="mods-chip">' + esc(ticket.assignedName) + '</span>';
  }

  function renderTickets(keepSelection) {
    const list = $('modsTicketList');

    if (!state.tickets.length) {
      list.innerHTML = '<div class="mods-empty">' + (state.filter === 'queue' ? 'Очередь пуста — все молодцы' : 'Здесь пока пусто') + '</div>';
      return;
    }

    list.innerHTML = state.tickets.map(ticket =>
      '<div class="mods-ticket' + (ticket.id === state.ticketId ? ' active' : '') + '" data-ticket="' + ticket.id + '">'
      + '<div class="mods-ticket-top"><span class="mods-ticket-name">#' + ticket.id + ' · ' + esc(ticket.name) + '</span>'
      + statusChip(ticket) + '</div>'
      + '<div class="mods-ticket-last">' + esc(ticket.lastText.slice(0, 140)) + '</div>'
      + '<div class="mods-ticket-meta">'
      + (ticket.priority !== 'normal' ? '<span class="mods-chip ' + esc(ticket.priority) + '">' + esc(ticket.priority === 'urgent' ? 'срочно' : ticket.priority === 'high' ? 'важно' : 'низкий') + '</span>' : '')
      + '<span>' + esc(ticket.channel === 'telegram' ? 'Telegram' : 'сайт') + '</span>'
      + '<span>' + esc(ticket.userCount) + ' сообщ.</span>'
      + '<span>' + esc(time(ticket.lastAt)) + '</span>'
      + '</div></div>'
    ).join('');

    if (keepSelection && state.ticketId && state.tickets.some(ticket => ticket.id === state.ticketId)) {
      return;
    }
  }

  async function openTicket(id) {
    try {
      const data = await api('/api/mods/ticket/' + Number(id));

      state.ticket = data.ticket;
      state.ticketId = Number(id);
      state.ticketMessages = data.messages.length;

      renderTickets(true);
      renderTicket(data);
    } catch (error) {
      toast(error.message, true);
    }
  }

  function can(right) {
    return Boolean(state.mod && (state.mod.admin || (state.mod.rights || []).indexOf(right) !== -1));
  }

  function renderTicket(data) {
    const ticket = data.ticket;
    const holder = $('modsTicketView');
    const actions = [];

    if (ticket.status !== 'closed') {
      if (!ticket.assignedId) actions.push('<button class="mods-primary" data-do="take" type="button">Взять</button>');
      if (ticket.assignedId && can('takeover') && ticket.assignedId !== state.mod.id) {
        actions.push('<button class="mods-ghost" data-do="takeover" type="button">Забрать диалог</button>');
      }
      if (ticket.assignedId && can('transfer')) {
        actions.push('<button class="mods-ghost" data-do="transfer" type="button">Передать</button>');
      }
      if (can('help')) actions.push('<button class="mods-ghost" data-do="help" type="button">Позвать на помощь</button>');
      if (can('priority')) actions.push('<button class="mods-ghost" data-do="priority" type="button">Приоритет</button>');

      if (can('close')) {
        actions.push('<button class="mods-ghost" data-do="close" type="button">Закрыть</button>');
      } else if (can('request_close') && ticket.assignedId === state.mod.id && !ticket.closeRequested) {
        actions.push('<button class="mods-ghost" data-do="request-close" type="button">Готово, проверьте</button>');
      }

      if (can('delete')) actions.push('<button class="mods-ghost mods-danger-link" data-do="delete" type="button">Удалить</button>');
    }

    const log = (data.messages || []).map(message => {
      const role = message.role === 'operator' ? 'operator' : message.role;
      const label = role === 'operator'
        ? (message.modName || 'модератор') + (message.modRole ? ' · ' + esc(state.roles[message.modRole] && state.roles[message.modRole].label || '') : '')
        : role === 'user' ? esc(ticket.name) : role === 'bot' ? 'бот' : '';

      return '<div class="mods-msg ' + esc(role) + '">'
        + (label && role !== 'system' ? '<small>' + esc(label) + ' · ' + esc(time(message.at)) + '</small>' : '')
        + esc(message.text) + '</div>';
    }).join('');

    holder.innerHTML = '<div class="mods-thread-head">'
      + '<h3>#' + ticket.id + ' · ' + esc(ticket.name) + '</h3>'
      + statusChip(ticket)
      + '<div class="mods-actions">' + actions.join('') + '</div>'
      + '</div>'
      + '<div class="mods-thread-log" id="modsThreadLog">' + (log || '<div class="mods-empty">Сообщений нет</div>') + '</div>'
      + (ticket.status === 'closed'
        ? '<div class="mods-muted">Обращение закрыто. Человек напишет снова — оно откроется само.</div>'
        : '<div class="mods-reply">'
          + '<textarea id="modsReplyText" maxlength="2000" placeholder="Ответ человеку… Ctrl+Enter отправит"></textarea>'
          + '<div class="mods-reply-row">'
          + '<button class="mods-primary" data-do="reply" type="button">Отправить</button>'
          + '<button class="mods-ghost" data-do="kb" type="button">Подсказать из базы</button>'
          + '<span class="mods-muted">' + esc(ticket.channel === 'telegram' ? 'Telegram: ответ уйдёт в чат поддержки' : 'Ответ появится у человека в чате') + '</span>'
          + '</div></div>');

    const textarea = $('modsReplyText');

    if (textarea) {
      textarea.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault();
          sendReply();
        }
      });
    }

    const logNode = $('modsThreadLog');
    if (logNode) logNode.scrollTop = logNode.scrollHeight;
  }

  function ticketAction(name) {
    const ticket = state.ticket;
    if (!ticket) return Promise.resolve();

    return ticketActionFor(ticket.id, name);
  }

  async function ticketActionFor(id, name, payload) {
    try {
      if (name === 'take') {
        await api('/api/mods/ticket/' + id + '/take', { method: 'POST' });
        toast('Обращение твоё');
      }

      if (name === 'takeover') {
        await api('/api/mods/ticket/' + id + '/takeover', { method: 'POST' });
        toast('Диалог забран');
      }

      if (name === 'close') {
        await api('/api/mods/ticket/' + id + '/close', { method: 'POST' });
        toast('Закрыто');
      }

      if (name === 'request-close') {
        await api('/api/mods/ticket/' + id + '/request-close', { method: 'POST' });
        toast('Попросили старшего проверить');
      }

      if (name === 'delete') {
        if (!confirm('Удалить обращение №' + id + '? Оно исчезнет из списков, но переписка останется в базе.')) return;
        await api('/api/mods/ticket/' + id, { method: 'DELETE' });
        toast('Удалено');
        state.ticket = null;
        state.ticketId = 0;
        $('modsTicketView').innerHTML = '<div class="mods-empty">Выбери обращение слева</div>';
        loadTickets();
        return;
      }

      await openTicket(id);
      loadTickets(true);
      bootstrap(false);
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function sendReply() {
    const ticket = state.ticket;
    const node = $('modsReplyText');
    if (!ticket || !node || state.busy) return;

    const text = node.value.trim();
    if (!text) return;

    state.busy = true;

    try {
      await api('/api/mods/ticket/' + ticket.id + '/reply', { method: 'POST', body: { text: text } });
      node.value = '';
      await openTicket(ticket.id);
      loadTickets(true);
      toast('Отправлено');
    } catch (error) {
      toast(error.message, true);
    } finally {
      state.busy = false;
    }
  }

  async function transfer() {
    const ticket = state.ticket;
    if (!ticket) return;

    const others = (state.team || []).filter(member => member.id !== state.mod.id && member.status !== 'fired');

    if (!others.length) {
      toast('Кроме тебя в команде никого', true);
      return;
    }

    const target = await ask({
      title: 'Кому передать обращение №' + ticket.id + '?',
      options: others.map(member => ({
        value: String(member.id),
        label: member.name + ' · ' + member.roleLabel + (member.shift === 'on' ? ' · на смене' : '')
      }))
    });

    if (!target) return;

    const note = await ask({ title: 'Комментарий для коллеги', placeholder: 'Что уже сделано и что проверить', optional: true });

    try {
      await api('/api/mods/ticket/' + ticket.id + '/transfer', {
        method: 'POST',
        body: { modId: Number(target), note: note || '' }
      });

      toast('Передано');
      await openTicket(ticket.id);
      loadTickets(true);
      bootstrap(false);
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function askPriority() {
    const ticket = state.ticket;
    if (!ticket) return;

    const value = await ask({
      title: 'Приоритет обращения №' + ticket.id,
      options: [
        { value: 'low', label: 'Низкий — можно подождать' },
        { value: 'normal', label: 'Обычный' },
        { value: 'high', label: 'Важный — человек ждёт' },
        { value: 'urgent', label: 'Срочный — всё стоит' }
      ]
    });

    if (!value) return;

    try {
      await api('/api/mods/ticket/' + ticket.id + '/priority', { method: 'POST', body: { priority: value } });
      toast('Приоритет обновлён');
      await openTicket(ticket.id);
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function askHelp() {
    const ticket = state.ticket;

    const text = await ask({
      title: ticket ? 'Что случилось с обращением №' + ticket.id + '?' : 'Что случилось?',
      placeholder: 'Коротко: на чём застрял',
      optional: true
    });

    if (text === null) return;

    try {
      if (ticket) {
        await api('/api/mods/ticket/' + ticket.id + '/help', { method: 'POST', body: { text: text || '' } });
      } else {
        await api('/api/mods/chat', { method: 'POST', body: { text: 'Нужна помощь команды!' + (text ? ' ' + text : '') } });
      }

      toast('Команда позвана');
      bootstrap(false);
    } catch (error) {
      toast(error.message, true);
    }
  }

  /* ---------- Чат команды ---------- */

  async function loadChat() {
    try {
      const data = await api('/api/mods/chat' + (state.lastChatId ? '?since=0' : ''));
      state.chat = data.items || [];
      state.lastChatId = state.chat.length ? state.chat[state.chat.length - 1].id : 0;
      renderChat();
    } catch (error) {
      toast(error.message, true);
    }
  }

  function renderChat() {
    const log = $('modsChatLog');

    if (!state.chat.length) {
      log.innerHTML = '<div class="mods-empty">Пока тихо. Напиши первым — команда увидит.</div>';
      return;
    }

    log.innerHTML = state.chat.slice(-200).map(message => {
      if (message.kind === 'system' || message.kind === 'shift' || message.kind === 'help') {
        return '<div class="mods-chat-msg system ' + esc(message.kind) + '">' + esc(message.text)
          + ' · ' + esc(time(message.created_at)) + '</div>';
      }

      const mine = Number(message.mod_id) === Number(state.mod.id);
      const mention = ('@' + String(state.mod.username || '').toLowerCase()).length > 2
        && String(message.text).toLowerCase().indexOf('@' + String(state.mod.username || '').toLowerCase()) !== -1;
      const role = message.role && state.roles[message.role] ? state.roles[message.role].label : '';

      return '<div class="mods-chat-msg' + (mention ? ' mention' : '') + '">'
        + '<b>' + esc(mine ? 'ты' : message.name) + (role ? ' <small>(' + esc(role) + ')</small>' : '') + '</b>'
        + (can('pin') ? '<button class="mods-link" data-pin="' + message.id + '" type="button" title="Закрепить"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l1 7 3 3v2H5v-2l3-3z"/><path d="M12 16v6"/></svg></button>' : '')
        + '<time>' + esc(time(message.created_at)) + '</time>'
        + esc(message.text) + '</div>';
    }).join('');

    const pinned = (state.pinned || []).slice(-2);

    $('modsChatPinned').hidden = !pinned.length;
    $('modsChatPinned').innerHTML = pinned.map(message =>
      '<div><b>Закреплено:</b> ' + esc(message.text) + '</div>'
    ).join('');

    log.scrollTop = log.scrollHeight;
  }

  async function sendChat(event) {
    event.preventDefault();

    const input = $('modsChatInput');
    const text = input.value.trim();
    if (!text) return;

    input.value = '';

    try {
      await api('/api/mods/chat', { method: 'POST', body: { text: text } });
      await loadChat();
    } catch (error) {
      input.value = text;
      toast(error.message, true);
    }
  }

  /* ---------- Уведомления ---------- */

  function renderNotifications() {
    const unread = (state.notifications || []).filter(item => !item.read_at).length;
    const badge = $('modsBellBadge');

    badge.hidden = !unread;
    badge.textContent = unread > 99 ? '99+' : String(unread);

    $('modsNotifList').innerHTML = (state.notifications || []).slice(0, 30).map(item =>
      '<div class="mods-notif-item' + (item.read_at ? '' : ' unread') + '" data-notif="' + item.id + '"'
      + (item.thread_id ? ' data-thread="' + item.thread_id + '"' : '') + '>'
      + esc(item.text) + '<time>' + esc(time(item.created_at)) + (item.from_name ? ' · ' + esc(item.from_name) : '') + '</time></div>'
    ).join('') || '<div class="mods-empty">Уведомлений нет</div>';
  }

  async function readNotifications(id) {
    try {
      await api('/api/mods/notifications/read', { method: 'POST', body: { id: id || null } });

      if (id) {
        state.notifications = state.notifications.map(item =>
          Number(item.id) === Number(id) ? Object.assign({}, item, { read_at: new Date().toISOString() }) : item
        );
      } else {
        state.notifications = state.notifications.map(item => Object.assign({}, item, { read_at: item.read_at || new Date().toISOString() }));
      }

      renderNotifications();
    } catch (error) {
      toast(error.message, true);
    }
  }

  /* ---------- Обучение ---------- */

  async function loadTraining() {
    try {
      const [tests, results] = await Promise.all([api('/api/mods/tests'), api('/api/mods/results')]);

      state.tests = tests.items || [];
      renderTests();
      renderResults(results.items || []);
    } catch (error) {
      toast(error.message, true);
    }
  }

  function renderTests() {
    $('modsTests').innerHTML = (state.tests || []).map(test =>
      '<div class="mods-test-card">'
      + '<div><b>' + esc(test.title) + '</b><p>' + esc(test.description) + '</p>'
      + '<p>' + esc(test.questions) + ' вопросов · проходной ' + esc(test.passScore) + '%'
      + (test.best != null ? ' · лучший результат ' + esc(test.best) + '%' : '') + '</p></div>'
      + '<div class="mods-actions">'
      + (test.passed ? '<span class="mods-chip role-moder">сдано</span>' : '')
      + '<button class="mods-ghost" data-test="' + test.id + '" type="button">' + (test.attempts ? 'Пройти снова' : 'Пройти') + '</button>'
      + '</div></div>'
    ).join('') || '<div class="mods-empty">Тестов пока нет</div>';
  }

  function renderResults(items) {
    $('modsResults').innerHTML = items.map(row =>
      '<div class="mods-result-row">'
      + '<b>' + esc(row.display_name || row.username) + '</b>'
      + '<span class="mods-muted">' + esc(row.test_title) + '</span>'
      + '<span class="mods-chip ' + (row.passed ? 'role-moder' : '') + '">' + esc(row.score) + '%</span>'
      + (row.verdict ? '<span class="mods-chip">' + (row.verdict === 'pass' ? 'подтверждено' : 'на повтор') + '</span>' : '<span class="mods-muted">ждёт проверки</span>')
      + '<span class="mods-muted">' + esc(time(row.created_at)) + '</span>'
      + '<div class="mods-actions">'
      + (can('test_check') && !row.verdict
        ? '<button class="mods-ghost" data-check="' + row.id + '" data-verdict="pass" type="button">Подтвердить</button>'
          + '<button class="mods-ghost" data-check="' + row.id + '" data-verdict="fail" type="button">На повтор</button>'
        : '')
      + '</div></div>'
    ).join('') || '<div class="mods-empty">Пока никто не сдавал</div>';
  }

  async function openTest(id) {
    try {
      const test = await api('/api/mods/test/' + Number(id));

      state.currentTest = test;
      $('modsTestTitle').textContent = test.title;
      $('modsTestBody').innerHTML = test.questions.map(question =>
        '<div class="mods-question"><b>' + question.n + '. ' + esc(question.q) + '</b>'
        + question.options.map((option, index) =>
          '<label><input type="radio" name="q' + question.n + '" value="' + index + '"> <span>' + esc(option) + '</span></label>'
        ).join('')
        + '</div>'
      ).join('');
      $('modsTestModal').hidden = false;
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function submitTest() {
    const test = state.currentTest;
    if (!test) return;

    const answers = test.questions.map(question => {
      const chosen = document.querySelector('input[name="q' + question.n + '"]:checked');
      return chosen ? Number(chosen.value) : -1;
    });

    if (answers.some(value => value === -1)) {
      toast('Ответь на все вопросы', true);
      return;
    }

    try {
      const result = await api('/api/mods/test/' + test.id + '/submit', { method: 'POST', body: { answers: answers } });
      $('modsTestModal').hidden = true;
      toast('Результат: ' + result.score + '% — ' + (result.passed ? 'сдано' : 'пока нет, попробуй ещё'));
      loadTraining();
      bootstrap(false);
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function checkResult(id, verdict) {
    const comment = await ask({ title: verdict === 'pass' ? 'Комментарий (не обязательно)' : 'Что повторить?', placeholder: 'Пара слов стажёру', optional: true });

    try {
      await api('/api/mods/result/' + Number(id) + '/check', { method: 'POST', body: { verdict: verdict, comment: comment || '' } });
      toast(verdict === 'pass' ? 'Подтверждено' : 'Отправлено на повтор');
      loadTraining();
      bootstrap(false);
    } catch (error) {
      toast(error.message, true);
    }
  }

  /* ---------- Команда и статистика ---------- */

  function renderTeam() {
    $('modsTeam').innerHTML = (state.team || []).map(member =>
      '<div class="mods-team-card">'
      + '<h3>' + esc(member.name) + ' <span class="mods-chip role-' + esc(member.role) + '">' + esc(member.roleLabel) + '</span></h3>'
      + '<div class="mods-muted">@' + esc(member.username)
      + (member.demo ? ' · тестовый' : '')
      + (member.status !== 'active' ? ' · ' + esc(member.status === 'frozen' ? 'заморожен' : 'уволен') : '') + '</div>'
      + '<div class="mods-team-stats">'
      + '<span><b>' + esc(member.openTickets) + '</b>в работе</span>'
      + '<span><b>' + esc(member.answers) + '</b>ответов</span>'
      + '<span><b>' + esc(member.shift === 'on' ? 'да' : member.shift === 'break' ? 'перерыв' : 'нет') + '</b>на смене</span>'
      + '</div></div>'
    ).join('') || '<div class="mods-empty">Команда пуста</div>';
  }

  function renderStats() {
    const stats = state.stats || { mine: {}, queue: 0, closedToday: 0, team: [] };
    const mine = stats.mine || {};

    $('modsStatsCards').innerHTML = [
      { value: mine.answered || 0, label: 'Ответов' },
      { value: mine.taken || 0, label: 'Взято обращений' },
      { value: mine.closed || 0, label: 'Закрыто' },
      { value: mine.openNow || 0, label: 'Сейчас в работе' },
      { value: mine.avgMinutes != null ? mine.avgMinutes + ' мин' : '—', label: 'Первый ответ' },
      { value: stats.queue || 0, label: 'Очередь' }
    ].map(card => '<div class="mods-card"><b>' + esc(card.value) + '</b><span>' + esc(card.label) + '</span></div>').join('');

    const rows = (stats.team || []).map(member =>
      '<tr><td>' + esc(member.name) + '</td><td>' + esc(member.roleLabel) + '</td>'
      + '<td>' + esc(member.open) + '</td><td>' + esc(member.answers) + '</td>'
      + '<td>' + esc(member.shift === 'on' ? 'на смене' : member.shift === 'break' ? 'перерыв' : '—') + '</td></tr>'
    ).join('');

    $('modsStatsTable').innerHTML = '<thead><tr><th>Модератор</th><th>Роль</th><th>В работе</th><th>Ответов</th><th>Смена</th></tr></thead>'
      + '<tbody>' + (rows || '<tr><td colspan="5" class="mods-muted">Пусто</td></tr>') + '</tbody>';
  }

  /* ---------- База знаний ---------- */

  /** Найти ответ в базе и вставить его в поле ответа. */
  async function kbSuggest() {
    const query = await ask({ title: 'Что искать в базе?', placeholder: 'Например: не приходит код' });
    if (!query) return;

    try {
      const data = await api('/api/mods/kb?q=' + encodeURIComponent(query));
      const items = data.items || [];

      if (!items.length) {
        toast('В базе нет подходящего ответа — спроси команду', true);
        return;
      }

      const chosen = await ask({
        title: 'Что вставить в ответ?',
        options: items.slice(0, 6).map(item => ({ value: item.id, label: item.q }))
      });

      if (!chosen) return;

      const item = items.find(entry => entry.id === chosen);
      if (!item) return;

      const textarea = $('modsReplyText');

      if (textarea) {
        textarea.value = item.a;
        textarea.focus();
        toast('Ответ из базы вставлен — проверь и отправь');
      } else {
        await navigator.clipboard.writeText(item.a);
        toast('Ответ скопирован');
      }
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function pinChat(id) {
    try {
      const data = await api('/api/mods/chat/' + Number(id) + '/pin', { method: 'POST' });
      state.pinned = data.pinned || state.pinned;
      renderChat();
      toast('Закреплено');
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function searchKb() {
    const query = $('modsKbSearch').value.trim();

    if (query.length < 2) {
      $('modsKbResults').innerHTML = '<div class="mods-empty">Напиши хотя бы два символа</div>';
      return;
    }

    try {
      const data = await api('/api/mods/kb?q=' + encodeURIComponent(query));

      $('modsKbResults').innerHTML = (data.items || []).map(item =>
        '<div class="mods-kb-item"><b>' + esc(item.q) + '</b><p>' + esc(item.a) + '</p>'
        + '<div class="mods-actions" style="margin-top:8px">'
        + '<button class="mods-ghost" data-copy="' + esc(item.id) + '" type="button">Скопировать ответ</button>'
        + '</div><div class="mods-muted" data-answer="' + esc(item.id) + '" hidden>' + esc(item.a) + '</div></div>'
      ).join('') || '<div class="mods-empty">Ничего не нашлось. Спроси команду — вместе найдём.</div>';
    } catch (error) {
      toast(error.message, true);
    }
  }

  /* ---------- Владелец: аккаунты ---------- */

  /* ---------- Жалобы на ник и фото ---------- */

  const REPORT_KINDS = { nick: 'Ник', avatar: 'Фото' };
  const REPORT_REASONS = { mat: 'мат', insult: 'травля', spam: 'спам', other: 'другое' };

  async function loadReports() {
    try {
      const data = await api('/api/mods/reports');
      state.reports = data.reports || [];
      state.reportsLoaded = true;

      const open = Number(data.stats && data.stats.open) || 0;
      const badge = $('modsReportsCount');

      if (badge) {
        badge.textContent = String(open);
        badge.hidden = !open;
      }

      renderReports();
    } catch (error) {
      $('modsReportsList').innerHTML = '<div class="mods-empty">Не удалось загрузить жалобы: ' + esc(error.message) + '</div>';
    }
  }

  function renderReports() {
    const list = $('modsReportsList');
    if (!list) return;

    if (!state.reports.length) {
      list.innerHTML = '<div class="mods-empty">Открытых жалоб нет. Это хорошо.</div>';
      return;
    }

    list.innerHTML = state.reports.map(report => {
      const kind = REPORT_KINDS[report.target_kind] || report.target_kind;
      const reason = REPORT_REASONS[report.reason] || report.reason;

      return '<div class="mods-report" data-report-row="' + report.id + '">'
        + '<div class="mods-report-head">'
        + '<b>@' + esc(report.target_username) + '</b>'
        + '<span class="mods-chip">' + esc(kind) + '</span>'
        + '<span class="mods-chip">' + esc(reason) + '</span>'
        + '<span class="mods-muted" style="margin-left:auto">' + esc(time(report.created_at)) + '</span>'
        + '</div>'
        + (report.comment ? '<div class="mods-report-comment">«' + esc(report.comment) + '»</div>' : '')
        + '<div class="mods-report-meta">'
        + 'Пожаловался: ' + esc(report.reporter_username || 'без аккаунта')
        + (report.target_has_avatar ? ' · фото стоит' : ' · фото нет')
        + '</div>'
        + '<div class="mods-actions">'
        + (report.target_has_avatar
          ? '<button class="mods-ghost" data-report="' + report.id + '" data-report-act="hide-avatar" type="button">Убрать фото</button>'
          : '')
        + '<button class="mods-ghost" data-report="' + report.id + '" data-report-act="reset-nick" type="button">Сбросить ник</button>'
        + '<button class="mods-ghost mods-danger-link" data-report="' + report.id + '" data-report-act="dismiss" type="button">Жалоба не подтвердилась</button>'
        + '</div>'
        + '</div>';
    }).join('');
  }

  async function handleReport(id, action) {
    if (state.busy) return;
    state.busy = true;

    try {
      const result = await api('/api/mods/report/' + id, { method: 'POST', body: { action: action } });
      toast(result.result || 'Готово');
      await loadReports();
    } catch (error) {
      toast('Не получилось: ' + error.message);
    } finally {
      state.busy = false;
    }
  }

  /* ---------- Проверка почты ---------- */

  async function testMail() {
    const input = $('modsMailTestEmail');
    const box = $('modsMailTestResult');
    const button = $('modsMailTestBtn');

    if (!input || !box) return;

    const email = input.value.trim();

    if (!email.includes('@')) {
      box.textContent = 'Впиши адрес почты — на него уйдёт тестовое письмо';
      return;
    }

    if (button) button.disabled = true;
    box.textContent = 'Отправляю…';

    try {
      const result = await api('/api/mods/admin/mail-test', { method: 'POST', body: { email: email } });

      const lines = [];

      if (result.delivered) {
        lines.push('Принято почтовым сервером' + (result.response ? ': ' + result.response : '') + '.');
      } else {
        lines.push('Не отправлено. ' + (result.error || 'причина неизвестна')
          + (result.responseCode ? ' (код ' + result.responseCode + ')' : ''));
      }

      // «Принято» — это ответ сервера отправителя, а не факт доставки.
      // Пишем, откуда ушло и что делать, если письма всё равно нет.
      if (result.from) {
        lines.push('Отправитель: ' + result.from + (result.host ? ' · ' + result.host : ''));
      }

      if (result.hint) lines.push(result.hint);

      box.textContent = lines.join('\n\n');
    } catch (error) {
      box.textContent = 'Ошибка: ' + error.message;
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function loadAdmin() {
    if (!state.mod || !state.mod.admin) return;

    try {
      const [mods, audit] = await Promise.all([
        api('/api/mods/admin/mods'),
        api('/api/mods/admin/audit?limit=60')
      ]);

      state.roles = mods.roles || state.roles;

      $('modsModsTable').innerHTML = '<thead><tr><th>Логин</th><th>Имя</th><th>Роль</th><th>Статус</th><th>Заходил</th><th></th></tr></thead><tbody>'
        + (mods.items || []).map(row =>
          '<tr data-mod="' + row.id + '">'
          + '<td>@' + esc(row.username) + (row.demo ? ' <span class="mods-chip">тест</span>' : '') + '</td>'
          + '<td><input data-name="' + row.id + '" value="' + esc(row.name) + '" maxlength="40"></td>'
          + '<td><select data-role="' + row.id + '">'
          + ['junior', 'moder', 'chief'].map(role =>
            '<option value="' + role + '"' + (row.role === role ? ' selected' : '') + '>' + esc(state.roles[role] ? state.roles[role].label : role) + '</option>'
          ).join('')
          + '</select></td>'
          + '<td>' + esc(row.status === 'active' ? 'работает' : row.status === 'frozen' ? 'заморожен' : 'уволен') + '</td>'
          + '<td>' + esc(row.lastLoginAt ? time(row.lastLoginAt) : '—') + '</td>'
          + '<td><div class="mods-actions">'
          + '<button class="mods-ghost" data-save="' + row.id + '" type="button">Сохранить</button>'
          + '<button class="mods-ghost" data-pass="' + row.id + '" type="button">Пароль</button>'
          + (row.status === 'active'
            ? '<button class="mods-ghost mods-danger-link" data-freeze="' + row.id + '" type="button">Заморозить</button>'
            : '')
          + (row.status !== 'fired' ? '<button class="mods-ghost mods-danger-link" data-fire="' + row.id + '" type="button">Уволить</button>' : '')
          + '</div></td></tr>'
        ).join('')
        + '</tbody>';

      $('modsAudit').innerHTML = (audit.items || []).map(row =>
        '<div class="mods-audit-row"><b>' + esc(row.name || 'система') + '</b>'
        + '<span class="mods-muted">' + esc(row.action) + (row.target ? ' · ' + esc(row.target) : '') + (row.details ? ' · ' + esc(row.details) : '') + '</span>'
        + '<time>' + esc(time(row.created_at)) + '</time></div>'
      ).join('') || '<div class="mods-empty">Журнал пуст</div>';
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function createMod(event) {
    event.preventDefault();

    const errorNode = $('modsCreateError');
    const okNode = $('modsCreateOk');

    errorNode.hidden = true;
    okNode.hidden = true;

    try {
      const data = await api('/api/mods/admin/mods', {
        method: 'POST',
        body: {
          username: $('modsNewName').value.trim(),
          name: $('modsNewDisplay').value.trim(),
          password: $('modsNewPass').value,
          role: $('modsNewRole').value
        }
      });

      okNode.textContent = 'Создан: @' + data.mod.username + ' · ' + data.mod.roleLabel;
      okNode.hidden = false;

      $('modsNewName').value = '';
      $('modsNewDisplay').value = '';
      $('modsNewPass').value = '';

      loadAdmin();
      bootstrap(false);
    } catch (error) {
      errorNode.textContent = error.message;
      errorNode.hidden = false;
    }
  }

  async function saveMod(id) {
    try {
      const row = document.querySelector('[data-mod="' + id + '"]');
      const role = row.querySelector('[data-role="' + id + '"]').value;
      const name = row.querySelector('[data-name="' + id + '"]').value.trim();

      await api('/api/mods/admin/mods/' + id, { method: 'PATCH', body: { role: role, name: name } });
      toast('Сохранено');
      loadAdmin();
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function setPassword(id) {
    const password = await ask({ title: 'Новый пароль', placeholder: 'минимум 6 символов' });
    if (!password) return;

    try {
      await api('/api/mods/admin/mods/' + id, { method: 'PATCH', body: { password: password } });
      toast('Пароль изменён. Старые сессии закрыты');
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function freezeMod(id) {
    if (!confirm('Заморозить доступ? Человек не сможет войти, пока не разморозишь.')) return;

    try {
      await api('/api/mods/admin/mods/' + id, { method: 'PATCH', body: { status: 'frozen' } });
      toast('Заморожен');
      loadAdmin();
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function fireMod(id) {
    if (!confirm('Уволить? Аккаунт останется в журнале, но войти больше не сможет.')) return;

    try {
      await api('/api/mods/admin/mods/' + id, { method: 'DELETE' });
      toast('Уволен');
      loadAdmin();
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function deleteDemo() {
    if (!confirm('Удалить тестовые аккаунты mlmoder / moder / chief? Они больше не появятся при перезапуске.')) return;

    try {
      const data = await api('/api/mods/admin/demo-delete', { method: 'POST' });
      toast('Удалено тестовых: ' + data.removed);
      loadAdmin();
      bootstrap(false);
    } catch (error) {
      toast(error.message, true);
    }
  }

  /* ---------- Смена ---------- */

  async function setShift(value) {
    try {
      await api('/api/mods/shift', { method: 'POST', body: { state: value } });

      state.mod.shift = value;
      renderMe();
      toast(value === 'on' ? 'Ты на смене' : value === 'break' ? 'Перерыв' : 'Смена закрыта');
      $('modsShiftPanel').hidden = true;
    } catch (error) {
      toast(error.message, true);
    }
  }

  async function handoff() {
    const text = $('modsHandoffText').value.trim();

    if (!text) {
      toast('Напиши, что передаёшь', true);
      return;
    }

    try {
      await api('/api/mods/handoff', { method: 'POST', body: { note: text } });
      $('modsHandoffText').value = '';
      $('modsShiftPanel').hidden = true;
      toast('Смена передана');
      await loadChat();
    } catch (error) {
      toast(error.message, true);
    }
  }

  /* ---------- Опрос ---------- */

  async function bootstrap(first) {
    try {
      const query = '/api/mods/bootstrap?since=' + state.lastNotifId + '&chat=' + (first ? 0 : state.lastChatId);
      const data = await api(query);

      state.mod = Object.assign({}, state.mod, data.mod);
      state.roles = data.roles || state.roles;
      state.team = data.team || state.team;
      state.stats = data.stats || state.stats;
      state.tests = data.tests || state.tests;
      state.pinned = data.pinned || state.pinned;

      $('modsQueueCount').hidden = !data.queue;
      $('modsQueueCount').textContent = String(data.queue || 0);

      if (data.notifications && data.notifications.length) {
        const known = new Set(state.notifications.map(item => item.id));
        const fresh = data.notifications.filter(item => !known.has(item.id));

        state.notifications = fresh.concat(state.notifications).slice(0, 60);
        state.lastNotifId = Math.max(state.lastNotifId, ...data.notifications.map(item => Number(item.id) || 0));

        // Напоминание о новых событиях — только не на первом запуске
        if (!first && fresh.length) {
          toast(fresh[0].text);
        }
      }

      if (data.chat && data.chat.length) {
        const knownChat = new Set(state.chat.map(item => item.id));
        const freshChat = data.chat.filter(item => !knownChat.has(item.id));

        state.chat = state.chat.concat(freshChat).slice(-300);
        state.lastChatId = Math.max(state.lastChatId, ...data.chat.map(item => Number(item.id) || 0));
      }

      renderMe();
      renderNotifications();

      if (state.tab === 'overview') renderOverview();
      if (state.tab === 'team') renderTeam();
      if (state.tab === 'stats') renderStats();
      if (state.tab === 'teamchat') renderChat();

      // Открытое обращение: обновляем, если появились новые сообщения
      if (state.ticketId && (state.tab === 'queue' || state.tab === 'mine')) {
        const current = await api('/api/mods/ticket/' + state.ticketId).catch(() => null);

        if (current && current.messages.length !== state.ticketMessages) {
          state.ticket = current.ticket;
          state.ticketMessages = current.messages.length;
          renderTicket(current);
        }
      }
    } catch (error) {
      if (String(error.message).indexOf('войти') === -1) {
        // сеть/сервер: не сыпем ошибками каждые 7 секунд
      }
    }
  }

  function startPolling() {
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(() => {
      if (document.hidden) return;
      bootstrap(false);
    }, POLL_MS);
  }

  /* ---------- Модальное «спросить» ---------- */

  function ask(config) {
    return new Promise(resolve => {
      const options = config.options || null;
      const overlay = document.createElement('div');
      overlay.className = 'mods-modal';

      overlay.innerHTML = '<div class="mods-modal-card" style="max-width:440px">'
        + '<div class="mods-modal-head"><strong>' + esc(config.title) + '</strong></div>'
        + '<div class="mods-test-body">'
        + (options
          ? '<label class="mods-field"><span>' + esc(config.label || 'Выбери') + '</span><select id="askValue">'
            + options.map(option => '<option value="' + esc(option.value) + '">' + esc(option.label) + '</option>').join('')
            + '</select></label>'
          : '<label class="mods-field"><span>' + esc(config.label || 'Текст') + '</span>'
            + '<textarea id="askValue" rows="3" maxlength="500" placeholder="' + esc(config.placeholder || '') + '"></textarea></label>')
        + '</div>'
        + '<div class="mods-modal-foot">'
        + '<button class="mods-ghost" id="askCancel" type="button">Отмена</button>'
        + '<button class="mods-primary" id="askOk" type="button">Готово</button>'
        + '</div></div>';

      document.body.appendChild(overlay);

      const close = value => {
        overlay.remove();
        resolve(value);
      };

      overlay.querySelector('#askCancel').addEventListener('click', () => close(null));
      overlay.querySelector('#askOk').addEventListener('click', () => {
        const node = overlay.querySelector('#askValue');
        const value = node.value.trim();

        if (!options && !value && !config.optional) return;
        close(value);
      });

      overlay.addEventListener('click', event => {
        if (event.target === overlay) close(null);
      });

      const node = overlay.querySelector('#askValue');
      if (node && !options) node.focus();
    });
  }

  /* ---------- События ---------- */

  function bind() {
    $('modsLoginForm').addEventListener('submit', login);
    $('modsOwnerBtn').addEventListener('click', ownerLogin);
    $('modsLogout').addEventListener('click', () => logout());

    $('modsNav').addEventListener('click', event => {
      const button = event.target.closest('button[data-tab]');
      if (button) setTab(button.getAttribute('data-tab'));
    });

    document.addEventListener('click', event => {
      const goto = event.target.closest('[data-goto]');
      if (goto) setTab(goto.getAttribute('data-goto'));

      const ticketNode = event.target.closest('.mods-ticket');
      if (ticketNode) openTicket(ticketNode.getAttribute('data-ticket'));

      const filter = event.target.closest('.mods-filters button');
      if (filter) {
        Array.prototype.forEach.call(document.querySelectorAll('.mods-filters button'), node => node.classList.remove('active'));
        filter.classList.add('active');
        state.filter = filter.getAttribute('data-filter');
        state.ticketId = 0;
        state.ticket = null;
        $('modsTicketView').innerHTML = '<div class="mods-empty">Выбери обращение слева</div>';
        loadTickets();
      }

      const action = event.target.closest('[data-do]');
      if (action) {
        const name = action.getAttribute('data-do');

        if (name === 'reply') return sendReply();
        if (name === 'transfer') return transfer();
        if (name === 'priority') return askPriority();
        if (name === 'help') return askHelp();
        if (name === 'kb') return kbSuggest();

        return ticketAction(name);
      }

      if (event.target.closest('#modsMailTestBtn')) {
        return testMail();
      }

      const reportButton = event.target.closest('[data-report]');
      if (reportButton) {
        return handleReport(reportButton.getAttribute('data-report'), reportButton.getAttribute('data-report-act'));
      }

      const testButton = event.target.closest('[data-test]');
      if (testButton) openTest(testButton.getAttribute('data-test'));

      const checkButton = event.target.closest('[data-check]');
      if (checkButton) checkResult(checkButton.getAttribute('data-check'), checkButton.getAttribute('data-verdict'));

      const pinButton = event.target.closest('[data-pin]');
      if (pinButton) return pinChat(pinButton.getAttribute('data-pin'));

      const copyButton = event.target.closest('[data-copy]');
      if (copyButton) {
        const id = copyButton.getAttribute('data-copy');
        const node = document.querySelector('[data-answer="' + id + '"]');

        if (node) {
          navigator.clipboard.writeText(node.textContent).then(
            () => toast('Ответ скопирован'),
            () => toast('Не удалось скопировать', true)
          );
        }
      }

      const notif = event.target.closest('[data-notif]');
      if (notif) {
        const threadId = notif.getAttribute('data-thread');
        readNotifications(notif.getAttribute('data-notif'));

        if (threadId) {
          setTab('mine');
          state.filter = 'all';
          Array.prototype.forEach.call(document.querySelectorAll('.mods-filters button'), node => {
            node.classList.toggle('active', node.getAttribute('data-filter') === 'all');
          });
          loadTickets().then(() => openTicket(threadId));
        }

        $('modsBellPanel').hidden = true;
      }
    });

    $('modsTicketList').addEventListener('click', () => {});

    $('modsTicketSearch').addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      state.search = event.target.value.trim();
      loadTickets();
    });

    $('modsChatForm').addEventListener('submit', sendChat);

    $('modsKbSearch').addEventListener('keydown', event => {
      if (event.key === 'Enter') searchKb();
    });
    $('modsKbGo').addEventListener('click', searchKb);

    $('modsCreateForm').addEventListener('submit', createMod);
    $('modsDemoDelete').addEventListener('click', deleteDemo);

    $('modsModsTable').addEventListener('click', event => {
      const save = event.target.closest('[data-save]');
      if (save) return saveMod(save.getAttribute('data-save'));

      const pass = event.target.closest('[data-pass]');
      if (pass) return setPassword(pass.getAttribute('data-pass'));

      const freeze = event.target.closest('[data-freeze]');
      if (freeze) return freezeMod(freeze.getAttribute('data-freeze'));

      const fire = event.target.closest('[data-fire]');
      if (fire) return fireMod(fire.getAttribute('data-fire'));
    });

    $('modsBellBtn').addEventListener('click', event => {
      event.stopPropagation();
      $('modsBellPanel').hidden = !$('modsBellPanel').hidden;
      $('modsShiftPanel').hidden = true;
    });

    $('modsReadAll').addEventListener('click', () => readNotifications(null));

    $('modsShiftBtn').addEventListener('click', event => {
      event.stopPropagation();
      $('modsShiftPanel').hidden = !$('modsShiftPanel').hidden;
      $('modsBellPanel').hidden = true;
    });

    document.querySelectorAll('[data-shift]').forEach(button => {
      button.addEventListener('click', () => setShift(button.getAttribute('data-shift')));
    });

    $('modsHandoffBtn').addEventListener('click', handoff);
    $('modsHelpAll').addEventListener('click', askHelp);

    $('modsTestClose').addEventListener('click', () => { $('modsTestModal').hidden = true; });
    $('modsTestSubmit').addEventListener('click', submitTest);

    document.addEventListener('click', event => {
      if (event.target.closest('#modsBellPanel') || event.target.closest('#modsBellBtn')) return;
      $('modsBellPanel').hidden = true;
    });

    document.addEventListener('click', event => {
      if (event.target.closest('#modsShiftPanel') || event.target.closest('#modsShiftBtn')) return;
      $('modsShiftPanel').hidden = true;
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        $('modsBellPanel').hidden = true;
        $('modsShiftPanel').hidden = true;
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) bootstrap(false);
    });
  }

  /* ---------- Старт ---------- */

  async function start() {
    bind();

    const saved = localStorage.getItem(TOKEN_KEY) || '';

    if (!saved) {
      $('modsLogin').hidden = false;
      return;
    }

    state.token = saved;

    try {
      const data = await api('/api/mods/me');

      state.mod = data.mod;
      state.roles = data.roles || {};

      $('modsLogin').hidden = true;
      $('modsApp').hidden = false;
      $('modsTopRight').hidden = false;

      renderMe();
      startPolling();
      bootstrap(true);
      loadChat();
      loadReports();
    } catch (error) {
      logout('Сессия закончилась. Войди заново');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
