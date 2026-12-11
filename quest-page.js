'use strict';

/* ============================================================
   quest-page.js — страница «Тысяча» (quest.html)

   Три состояния:
     • уровень < 999      — тизер: сколько ещё идти
     • уровень 999        — головоломка: 3 этапа, подсказки
     • головоломка решена — личный диалог с владельцем

   Владельцу (закреплённому на сервере) показывается панель
   со списком диалогов, ответами и решением: выдать 1000-й
   или закрыть без награды. Всё через /api/levels/quest*.
   ============================================================ */

(function () {
  const root = document.getElementById('questRoot');
  if (!root) return;

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function icon(name, size) {
    return window.LevelIcons ? window.LevelIcons.icon(name, { size: size || 20 }) : '';
  }

  function el(html) {
    const div = document.createElement('div');
    div.innerHTML = html.trim();
    return div.firstElementChild;
  }

  /* ---------- Состояния ---------- */

  function renderLocked(status) {
    const need = Math.max(0, 999 - (status.level || 1));
    root.innerHTML = '';

    const card = el(`
      <div class="puzzle-stage">
        <div class="puzzle-stage-title">${icon('lock')} Тысяча закрыта</div>
        <p class="puzzle-question">
          Сюда попадают только те, кто дошёл до 999 уровня.
          Тебе осталось подняться ещё на <b>${need}</b> ${plural(need)}.
        </p>
        <p class="muted">Уровень растёт от уроков, тестов, викторин, заданий и практики. Около часа в день — и через пару лет ты здесь.</p>
      </div>
    `);
    root.appendChild(card);
  }

  function plural(n) {
    const mod10 = n % 10, mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'уровень';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'уровня';
    return 'уровней';
  }

  function renderPuzzle(quest) {
    const puzzle = quest.puzzle || {};
    root.innerHTML = '';

    if (puzzle.solved) {
      renderChat(quest);
      return;
    }

    const current = puzzle.current || {};
    const card = el(`
      <div class="puzzle-stage">
        <div class="puzzle-stage-title">${icon('puzzle')} Головоломка тысячи — этап ${current.stage || '?'} из ${puzzle.totalStages || 3}</div>
        <h2>${esc(current.title || '')}</h2>
        <p class="puzzle-question">${esc(current.question || '')}</p>
        <form id="puzzleForm" autocomplete="off">
          <input class="puzzle-input" id="puzzleAnswer" type="text" placeholder="Твой ответ" autocomplete="off" spellcheck="false">
          <div class="btn-row" style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="level-btn" type="submit">${icon('check', 16)} Проверить</button>
            <button class="level-btn secondary" type="button" id="puzzleHintBtn">${icon('hint', 16)} Подсказка (<span id="hintsUsed">${current.hintsUsed || 0}</span>/<span id="hintsTotal">${current.hintsTotal || 0}</span>)</button>
          </div>
        </form>
        <div class="puzzle-hints" id="puzzleHints"></div>
        <p class="muted" id="puzzleMsg"></p>
      </div>
    `);
    root.appendChild(card);

    const msg = card.querySelector('#puzzleMsg');
    const form = card.querySelector('#puzzleForm');
    const input = card.querySelector('#puzzleAnswer');
    const hintBtn = card.querySelector('#puzzleHintBtn');
    const hintsBox = card.querySelector('#puzzleHints');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const value = input.value.trim();
      if (!value) return;

      msg.textContent = 'Проверяю…';
      const result = await LevelClient.questAnswer(current.stage, value);

      if (!result || result.ok === false) {
        msg.textContent = result && result.reason === 'too-fast'
          ? 'Не так быстро — подумай пару секунд.'
          : 'Что-то пошло не так. Попробуй ещё раз.';
        return;
      }

      if (result.solved) {
        msg.textContent = 'Верно! Головоломка решена. Открываю диалог…';
        setTimeout(() => load(), 800);
      } else if (result.correct) {
        msg.textContent = 'Верно! Следующий этап…';
        setTimeout(() => load(), 800);
      } else {
        msg.textContent = 'Не то. Попробуй ещё или возьми подсказку.';
        input.select();
      }
    });

    hintBtn.addEventListener('click', async () => {
      const result = await LevelClient.questHint();
      if (!result || result.ok === false) {
        msg.textContent = result && result.reason === 'no-more-hints'
          ? 'Подсказки к этому этапу закончились.'
          : 'Подсказка недоступна.';
        return;
      }
      const hint = el(`<div class="puzzle-hint">${icon('hint', 16)}<span>${esc(result.hint)}</span></div>`);
      hintsBox.appendChild(hint);
      card.querySelector('#hintsUsed').textContent = result.hintsUsed;
    });
  }

  function renderChat(quest) {
    root.innerHTML = '';

    const thread = quest.thread;
    const card = el(`
      <div class="owner-chat">
        <div class="owner-chat-title">${icon('secret')} Личный диалог с владельцем</div>
        <p class="muted">Головоломка решена. Здесь владелец лично проведёт тебе финальное испытание — и только его решение откроет тысячный уровень.</p>
        <div class="owner-messages" id="questMessages"></div>
        <form id="questForm" autocomplete="off" style="display:flex;gap:10px">
          <input class="puzzle-input" id="questText" style="flex:1;margin:0" type="text" maxlength="1000" placeholder="Напиши владельцу…">
          <button class="level-btn" type="submit">${icon('message', 16)} Отправить</button>
        </form>
        <p class="muted" id="questMsg"></p>
      </div>
    `);
    root.appendChild(card);

    const box = card.querySelector('#questMessages');
    const msg = card.querySelector('#questMsg');

    function drawMessages() {
      box.innerHTML = '';
      (quest.messages || []).forEach(m => {
        const item = el(`
          <div class="owner-message ${m.sender === 'owner' ? 'owner' : 'user'}">
            <div>${esc(m.body)}</div>
            <div class="owner-message-time">${m.sender === 'owner' ? 'Владелец' : 'Ты'} · ${esc(String(m.createdAt || '').slice(0, 16).replace('T', ' '))}</div>
          </div>
        `);
        box.appendChild(item);
      });
      box.scrollTop = box.scrollHeight;
    }
    drawMessages();

    if (quest.honorGranted) {
      msg.textContent = 'Владелец принял решение: тысячный уровень твой. Загляни в профиль.';
    } else if (thread && thread.state === 'closed') {
      msg.textContent = 'Диалог закрыт владельцем без выдачи уровня.';
    }

    card.querySelector('#questForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = card.querySelector('#questText').value.trim();
      if (!text) return;

      const result = await LevelClient.questSend(text);
      if (result && result.ok) {
        const fresh = await LevelClient.questMessages();
        quest.messages = fresh && fresh.messages || [];
        drawMessages();
        card.querySelector('#questText').value = '';
      } else {
        msg.textContent = 'Не отправлено. Возможно, диалог ещё не открыт или закрыт.';
      }
    });
  }

  /* ---------- Панель владельца ---------- */

  async function renderOwner(quest, status) {
    const res = await fetch('/api/levels/owner/quests', {
      headers: { 'Authorization': 'Bearer ' + (window.getToken ? window.getToken() : '') }
    });
    const data = await res.json().catch(() => null);
    if (!data || !data.ok) return;

    root.innerHTML = '';
    const panel = el(`
      <div class="owner-chat">
        <div class="owner-chat-title">${icon('crown')} Панель владельца</div>
        <div id="ownerSelf"></div>
        <div id="ownerThreads"></div>
        <div id="ownerThreadView"></div>
      </div>
    `);
    root.appendChild(panel);

    const selfBox = panel.querySelector('#ownerSelf');
    const list = panel.querySelector('#ownerThreads');
    const view = panel.querySelector('#ownerThreadView');

    /* Свой диалог: владельцу головоломка не нужна — достаточно 999.
       Одна кнопка добавляет его в список, дальше он нажимает на себя
       и выдаёт 1000-й как любому другому игроку. */
    if (quest && !quest.thread && status && status.maxEarned) {
      const selfCard = el(`
        <div style="margin-bottom:14px">
          <button class="level-btn" id="ownerSelfOpen" type="button">${icon('crown', 16)} Добавить себя в список</button>
          <p class="muted" id="ownerSelfMsg" style="margin-top:6px">Ты владелец — головоломка тебе не нужна. Нажми, и твой диалог появится в списке ниже.</p>
        </div>
      `);
      selfBox.appendChild(selfCard);
      selfCard.querySelector('#ownerSelfOpen').addEventListener('click', async () => {
        const msgEl = selfCard.querySelector('#ownerSelfMsg');
        msgEl.textContent = 'Открываю…';
        const r = await LevelClient.questOpen();
        if (r && r.ok) {
          load();
        } else {
          msgEl.textContent = r && r.reason === 'level'
            ? 'Сначала нужен 999-й уровень.'
            : 'Не получилось. Попробуй ещё раз.';
        }
      });
    }

    if (!data.threads.length) {
      list.innerHTML = '<p class="muted">Пока никто не дошёл до диалога.</p>';
      return;
    }

    data.threads.forEach(t => {
      const btn = el(`<button class="level-btn secondary" style="margin:4px">#${t.userId} ${esc(t.username || '')} — ${esc(t.state)} (${t.messages})</button>`);
      btn.addEventListener('click', () => openThread(t.userId));
      list.appendChild(btn);
    });

    async function openThread(userId) {
      const r = await fetch('/api/levels/owner/quests/' + userId, {
        headers: { 'Authorization': 'Bearer ' + (window.getToken ? window.getToken() : '') }
      });
      const d = await r.json().catch(() => null);
      if (!d || !d.ok) return;

      view.innerHTML = '';
      const box = el(`
        <div style="margin-top:16px">
          <div class="owner-messages" id="ownerMessages"></div>
          <form id="ownerForm" autocomplete="off" style="display:flex;gap:10px;margin-top:10px">
            <input class="puzzle-input" id="ownerText" style="flex:1;margin:0" type="text" maxlength="1000" placeholder="Ответ игроку…">
            <button class="level-btn" type="submit">Отправить</button>
          </form>
          <div class="btn-row" style="display:flex;gap:10px;margin-top:12px">
            <button class="level-btn" id="ownerApprove" type="button">${icon('crown', 16)} Выдать 1000-й уровень</button>
            <button class="level-btn secondary" id="ownerClose" type="button">Закрыть без награды</button>
          </div>
          <p class="muted" id="ownerMsg"></p>
        </div>
      `);
      view.appendChild(box);

      const msgBox = box.querySelector('#ownerMessages');
      (d.messages || []).forEach(m => {
        msgBox.appendChild(el(`
          <div class="owner-message ${m.sender === 'owner' ? 'owner' : 'user'}">
            <div>${esc(m.body)}</div>
            <div class="owner-message-time">${m.sender === 'owner' ? 'Ты' : 'Игрок'} · ${esc(String(m.createdAt || '').slice(0, 16).replace('T', ' '))}</div>
          </div>
        `));
      });
      msgBox.scrollTop = msgBox.scrollHeight;

      box.querySelector('#ownerForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const text = box.querySelector('#ownerText').value.trim();
        if (!text) return;
        const r2 = await fetch('/api/levels/owner/quests/' + userId + '/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (window.getToken ? window.getToken() : '') },
          body: JSON.stringify({ body: text })
        });
        const d2 = await r2.json().catch(() => null);
        if (d2 && d2.ok) openThread(userId);
      });

      async function decide(approve) {
        if (approve && !window.confirm('Выдать этому игроку почётный 1000-й уровень? Решение видно сразу.')) return;
        const r3 = await fetch('/api/levels/owner/quests/' + userId + '/decision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (window.getToken ? window.getToken() : '') },
          body: JSON.stringify({ approve: approve })
        });
        const d3 = await r3.json().catch(() => null);
        const out = box.querySelector('#ownerMsg');
        if (d3 && d3.ok) {
          out.textContent = approve ? 'Тысячный уровень выдан.' : 'Диалог закрыт.';
          setTimeout(() => renderOwner(), 1000);
        } else {
          out.textContent = 'Не получилось. Попробуй ещё раз.';
        }
      }

      box.querySelector('#ownerApprove').addEventListener('click', () => decide(true));
      box.querySelector('#ownerClose').addEventListener('click', () => decide(false));
    }
  }

  /* ---------- Загрузка ---------- */

  async function load() {
    if (typeof LevelClient === 'undefined') {
      root.innerHTML = '<p class="muted">Модуль уровней не загрузился. Обнови страницу.</p>';
      return;
    }

    const [status, quest] = await Promise.all([
      LevelClient.status(true),
      LevelClient.questState()
    ]);

    if (!status) {
      root.innerHTML = '<div class="puzzle-stage"><div class="puzzle-stage-title">' + icon('lock') + ' Нужна авторизация</div><p class="puzzle-question">Тысяча открывается только для аккаунтов. Войди или зарегистрируйся.</p></div>';
      return;
    }

    if (quest && quest.isOwner) {
      renderOwner(quest, status);
      return;
    }

    if (quest && quest.honorGranted) {
      root.innerHTML = '<div class="puzzle-stage"><div class="puzzle-stage-title">' + icon('crown') + ' Тысяча твоя</div><p class="puzzle-question">Владелец лично выдал тебе тысячный уровень. Это единственный способ — и ты прошёл его.</p></div>';
      return;
    }

    if (!status.maxEarned && !(quest && quest.puzzle && quest.puzzle.solved)) {
      renderLocked(status);
      return;
    }

    renderPuzzle(quest || {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})();
