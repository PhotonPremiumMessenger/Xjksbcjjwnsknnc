/* ============================================================
   promo.js — промокоды на странице promo

   Как работает:
   • Открытые коды показаны внизу страницы — их можно копировать.
   • Два кода спрятаны по сайту: подсказки есть в пасхалках
     и в офлайн-странице. На странице промокодов их нет.
   • Код TENNO — одна активация на весь сайт: 100 000 000 XP тому,
     кто успеет первым. Проверка живёт на сервере, поэтому очистка
     браузера его не «оживит». Сразу после активации код стирается
     насовсем: его больше нет ни в списках, ни в поиске.
   • Остальные коды каждый аккаунт может активировать один раз.

   Награда выдаётся здесь: опыт, рамка, значок или тема.

   Администратору (ник из server/admins.js) ограничения не мешают:
   он активирует любой код сколько угодно раз, включая уже
   разобранные. Его активации не тратят общий лимит кода.
   ============================================================ */

'use strict';

// Какие коды уже активировал этот аккаунт (для локального режима)
const PROMO_KEY = 'anilingo_promo_used';

// Тот же список, что на сервере (server/promo.js): открытые коды
/* Коды на странице больше не светятся: владелец заводит
   и раздаёт их сам, когда решит. */
const PROMO_PUBLIC = [];

/* ---------- Локальные активации ---------- */

/** Коды, активированные на этом аккаунте (локальный режим). */
function promoUsedList() {
  const saved = readJSON(PROMO_KEY, {});
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  const owner = user ? user.username : 'guest';

  const list = saved && Array.isArray(saved[owner]) ? saved[owner] : [];
  return list.map(code => String(code).toUpperCase());
}

/** Запоминает активацию в браузере. */
function promoMarkUsed(code) {
  const saved = readJSON(PROMO_KEY, {});
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  const owner = user ? user.username : 'guest';

  const all = saved && typeof saved === 'object' ? saved : {};
  const list = Array.isArray(all[owner]) ? all[owner] : [];

  if (!list.includes(code)) list.push(code);
  all[owner] = list;

  writeJSON(PROMO_KEY, all);
}

/** Активирован ли код этим аккаунтом (по локальной памяти). */
function promoIsUsed(code) {
  return promoUsedList().includes(String(code).toUpperCase());
}

/* ---------- Полный доступ ---------- */

/**
 * Админ ли сейчас за компьютером.
 * Сервер присылает флаг в аккаунте; если ответа ещё нет,
 * решает ник (js/api.js → apiIsAdmin).
 */
function promoAdminMode() {
  return typeof apiIsAdmin === 'function' ? apiIsAdmin() : false;
}

/* ---------- Выдача награды ---------- */

/**
 * Применяет награду промокода: опыт, рамка, значок или тема.
 * Возвращает человеческое описание того, что выдали.
 */
function applyPromoReward(reward) {
  const parts = [];
  const prize = reward || {};

  if (prize.xp) {
    // XP начисляет сервер в леджер (с зеркалом в кошелёк):
    // обновляем и кошелёк, и статус уровня
    if (typeof LevelClient !== 'undefined' && LevelClient.shopState) {
      setTimeout(() => {
        LevelClient.shopState().catch(() => {});
        if (LevelClient.status) LevelClient.status(true).catch(() => {});
      }, 500);
    }
    const pretty = String(Math.round(Number(prize.xp))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    parts.push('+' + pretty + ' XP');
  }

  // Рамки и предметы магазина: выдаёт сервер, локально только подпись
  ['frame', 'item', 'badge', 'theme'].forEach(kind => {
    const id = prize[kind];
    if (!id) return;

    const item = typeof getShopItem === 'function' ? getShopItem(id) : null;
    if (item) parts.push('«' + item.name + '»');
  });

  return parts.join(' · ');
}

/**
 * Активирует код.
 * В удалённом режиме решает сервер, в локальном — браузер.
 * @returns {Promise<{ok: boolean, message: string, reward?: string}>}
 */
async function redeemPromo(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();

  if (!code) {
    return { ok: false, message: 'Введите код' };
  }

  // Гость не получает ни опыта, ни предметов
  if (typeof accountIsActive === 'function' && !accountIsActive()) {
    return { ok: false, message: 'Промокоды доступны только аккаунту. Войдите или зарегистрируйтесь' };
  }

  // Один и тот же код — один раз на аккаунт. Режим администратора
  // разрешает только повторно брать *другие* коды и не тратить места.
  const admin = promoAdminMode();

  if (promoIsUsed(code)) {
    return { ok: false, message: 'Этот код уже активирован на вашем аккаунте' };
  }

  const mode = typeof apiModeNow === 'function' ? await apiModeNow() : 'local';

  if (mode === 'remote' && typeof apiRequest === 'function') {
    const response = await apiRequest('/api/promo/redeem', {
      method: 'POST',
      body: { code: code }
    });

    if (!response.ok) {
      const message = response.data && response.data.message
        ? response.data.message
        : 'Не удалось активировать код';

      // 404 на общий код означает «разобрали» — стираем у себя
      if (response.status === 404) retirePromoLocally(code);

      return { ok: false, message: message };
    }

    const serverAdmin = Boolean(response.data && response.data.admin);

    // Код разобрали полностью — сервер говорит, что его больше нет.
    // Админские активации код не тратят, поэтому их не трогаем
    if (!serverAdmin && response.data && response.data.exhausted) retirePromoLocally(code);

    // Сервер подтвердил полный доступ — запоминаем в аккаунте,
    // чтобы подсказка работала и на других страницах
    if (serverAdmin && typeof getCurrentUser === 'function' && typeof updateUserRecord === 'function') {
      const user = getCurrentUser();
      if (user && !user.admin) updateUserRecord(user.username, { admin: true });
    }

    const promo = response.data.promo || {};
    const reward = applyPromoReward(promo.reward || {});
    promoMarkUsed(code);

    if (serverAdmin) {
      return {
        ok: true,
        message: promo.title || 'Код активирован',
        reward: (reward || 'Награда уже была у вас') + ' · режим администратора'
      };
    }

    // Дополнительно сообщаем, сколько активаций осталось у общего кода
    const left = response.data && typeof response.data.left === 'number' ? response.data.left : null;
    if (left !== null && left > 0) {
      return {
        ok: true,
        message: promo.title || 'Код активирован',
        reward: (reward || 'Награда уже была у вас') + ' · осталось активаций: ' + left
      };
    }

    return {
      ok: true,
      message: promo.title || 'Код активирован',
      reward: reward || 'Награда уже была у вас'
    };
  }

  // Локальный режим: список кодов тот же, что на сервере
  const promo = findLocalPromo(code);
  if (!promo) {
    return { ok: false, message: 'Такого кода нет. Проверьте написание' };
  }

  // Общий код: мест всего несколько на всех.
  // Админ лимит не тратит и может брать код повторно
  if (promo.globalUses && (!admin || promo.burn)) {
    const used = promoUses(code);
    if (used >= promo.globalUses) {
      retirePromoLocally(code);
      renderPromoHistory();
      return { ok: false, message: 'Такого кода нет. Проверьте написание' };
    }
  }

  const reward = applyPromoReward(promo.reward || {});
  promoMarkUsed(code);

  let left = null;
  if (promo.globalUses && (!admin || promo.burn)) {
    const used = bumpPromoUses(code);
    left = Math.max(0, promo.globalUses - used);

    if (left === 0) {
      retirePromoLocally(code);
      window.setTimeout(renderPromoHistory, 0);
    }
  }

  return {
    ok: true,
    message: promo.title || 'Код активирован',
    reward: (reward || 'Награда уже была у вас') + (left ? ' · осталось активаций: ' + left : '') +
      (admin ? ' · режим администратора' : '')
  };
}

/** Поиск кода в локальном списке (без спрятанных: их знает сервер). */
function findLocalPromo(code) {
  const all = PROMO_PUBLIC.concat(PROMO_EXTRA);
  return all.find(item => item.code === code) || null;
}

// Спрятанные коды тоже должны работать без сервера.
// Список изменяемый: израсходованный код отсюда удаляется.
/* Спрятанные коды тоже убраны — новые прячет владелец. */
const PROMO_EXTRA = [];

// Какие общие коды уже разобрали. Список живёт в браузере, чтобы
// израсходованный код не вернулся после перезагрузки страницы.
const PROMO_RETIRED_KEY = 'anilingo_promo_retired';

/** Коды, которые израсходованы полностью. */
function promoRetired() {
  const saved = readJSON(PROMO_RETIRED_KEY, []);
  return Array.isArray(saved) ? saved.map(code => String(code).toUpperCase()) : [];
}

/**
 * Стирает код из памяти страницы: убирает его из списка и
 * запоминает, чтобы он не появился снова. Так «императорский»
 * промокод исчезает с сайта целиком, а не просто скрывается.
 */
function retirePromoLocally(code) {
  const needle = String(code || '').toUpperCase();
  if (!needle) return;

  for (let i = PROMO_EXTRA.length - 1; i >= 0; i--) {
    if (PROMO_EXTRA[i].code === needle) PROMO_EXTRA.splice(i, 1);
  }

  for (let i = PROMO_PUBLIC.length - 1; i >= 0; i--) {
    if (PROMO_PUBLIC[i].code === needle) PROMO_PUBLIC.splice(i, 1);
  }

  const list = promoRetired();
  if (!list.includes(needle)) {
    list.push(needle);
    writeJSON(PROMO_RETIRED_KEY, list);
  }
}

/** Уже стёртые коды не должны находиться ни в одном списке. */
function dropRetiredPromos() {
  promoRetired().forEach(code => {
    for (let i = PROMO_EXTRA.length - 1; i >= 0; i--) {
      if (PROMO_EXTRA[i].code === code) PROMO_EXTRA.splice(i, 1);
    }
    for (let i = PROMO_PUBLIC.length - 1; i >= 0; i--) {
      if (PROMO_PUBLIC[i].code === code) PROMO_PUBLIC.splice(i, 1);
    }
  });
}

// Сколько активаций общий код уже получил (локальный режим)
const PROMO_USES_KEY = 'anilingo_promo_uses';

/** Счётчик общих активаций в этом браузере. */
function promoUses(code) {
  const saved = readJSON(PROMO_USES_KEY, {});
  const key = String(code || '').toUpperCase();
  return Math.max(0, Number(saved && saved[key]) || 0);
}

/** Увеличивает счётчик общих активаций. */
function bumpPromoUses(code) {
  const saved = readJSON(PROMO_USES_KEY, {});
  const all = saved && typeof saved === 'object' ? saved : {};
  const key = String(code || '').toUpperCase();

  all[key] = promoUses(key) + 1;
  writeJSON(PROMO_USES_KEY, all);
  return all[key];
}

/* ---------- Страница промокодов ---------- */

/** Человеческое описание награды для карточки кода. */
function promoRewardText(reward) {
  const parts = [];
  const prize = reward || {};

  if (prize.xp) {
    const pretty = String(Math.round(Number(prize.xp))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    parts.push('+' + pretty + ' XP');
  }

  ['frame', 'badge', 'item', 'theme'].forEach(kind => {
    const id = prize[kind];
    if (!id || typeof getShopItem !== 'function') return;

    const item = getShopItem(id);
    if (item) parts.push('«' + item.name + '»');
  });

  return parts.join(' · ') || 'Награда';
}

/** Рисует список открытых промокодов внизу страницы. */
function renderPromoList() {
  const list = document.getElementById('promoList');
  if (!list) return;

  if (!PROMO_PUBLIC.length) {
    list.innerHTML = '<p class="muted" style="grid-column:1/-1;text-align:center;padding:20px 0;">Открытых кодов сейчас нет — новые появятся позже.</p>';
    return;
  }

  list.innerHTML = PROMO_PUBLIC.map(item => `
    <article class="promo-card">
      <div class="promo-card-head">
        <b class="promo-card-code">${item.code}</b>
        <span class="promo-card-reward">${promoRewardText(item.reward)}</span>
      </div>
      <h3 class="promo-card-title"></h3>
      <p class="promo-card-desc"></p>
      <button class="btn btn-outline btn-small promo-card-use" type="button">Ввести код</button>
    </article>
  `).join('');

  // Текст подставляем через textContent: никакого HTML из данных
  const cards = list.querySelectorAll('.promo-card');

  PROMO_PUBLIC.forEach((item, index) => {
    const card = cards[index];
    if (!card) return;

    card.querySelector('.promo-card-title').textContent = item.title;
    card.querySelector('.promo-card-desc').textContent = item.desc;

    card.querySelector('.promo-card-use').addEventListener('click', () => {
      const input = document.getElementById('promoInput');
      if (input) input.value = item.code;
      submitPromoCode();
    });
  });
}

/** Отправляет код из поля и показывает результат. */
async function submitPromoCode() {
  const input = document.getElementById('promoInput');
  const button = document.getElementById('promoSubmit');
  if (!input) return;

  const code = input.value.trim();
  if (!code) {
    if (typeof showToast === 'function') showToast('Пустой код', 'Введите промокод из списка ниже', 'warning');
    input.focus();
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = 'Проверяем...';
  }

  const result = await redeemPromo(code);

  if (button) {
    button.disabled = false;
    button.textContent = 'Активировать';
  }

  if (!result.ok) {
    if (typeof showToast === 'function') showToast('Код не подошёл', result.message, 'error', { duration: 5200 });

    // Поле подсвечиваем, чтобы было видно, где ошибка
    input.classList.add('is-invalid');
    window.setTimeout(() => input.classList.remove('is-invalid'), 1600);
    return;
  }

  input.value = '';
  renderPromoHistory();
  renderPromoAdminNote();

  if (typeof showToast === 'function') {
    showToast('Код активирован: ' + result.message, result.reward, 'success', { duration: 6200, icon: 'gift' });
  }

  // Опыт и покупки могли измениться — обновляем верх страницы
  if (typeof refreshAniLingoUI === 'function') refreshAniLingoUI();
  if (typeof renderShop === 'function' && document.getElementById('shopGrid')) renderShop();
}

/** Активированные коды: список «уже использовано». */
function renderPromoHistory() {
  const box = document.getElementById('promoHistory');
  if (!box) return;

  const used = promoUsedList();

  if (!used.length) {
    box.innerHTML = '<p class="promo-empty">Пока ни один код не активирован. Начните с ANILINGO — он для всех.</p>';
    return;
  }

  box.innerHTML = used.map(code => {
    const item = findLocalPromo(code);
    const title = item ? item.title : 'Активирован';
    return '<span class="promo-used-chip"><b>' + code + '</b>' + title + '</span>';
  }).join('');
}

/** Подтягивает активированные коды с сервера на странице промокодов. */
async function promoHydrate() {
  const box = document.getElementById('promoHistory');
  if (!box) return;

  if (typeof apiModeNow !== 'function' || typeof apiRequest !== 'function') return;

  const mode = await apiModeNow();
  if (mode !== 'remote') return;

  const response = await apiRequest('/api/promo/mine');
  if (!response.ok || !response.data || !Array.isArray(response.data.codes)) return;

  // Запоминаем у себя, чтобы история и проверки совпадали с сервером
  response.data.codes.forEach(item => promoMarkUsed(item.code));
  renderPromoHistory();

  // Коды, которые разобрали полностью, стираем и с сайта
  const listResponse = await apiRequest('/api/promo/list');
  const retired = listResponse.ok && listResponse.data && Array.isArray(listResponse.data.retired)
    ? listResponse.data.retired
    : [];

  if (retired.length) {
    retired.forEach(code => retirePromoLocally(code));
    renderPromoList();
    renderPromoHistory();
  }

  // Ответ сервера мог подтвердить полный доступ
  renderPromoAdminNote();
}

/**
 * Показывает администратору плашку над формой.
 * Остальным её не видно — и в разметке, и в стилях.
 */
function renderPromoAdminNote() {
  const note = document.getElementById('promoAdminNote');
  const hint = document.getElementById('promoHint');
  if (!note) return;

  const admin = promoAdminMode();
  note.classList.toggle('hidden', !admin);

  // Обычная подсказка про «один раз» админу не подходит
  if (hint) hint.classList.toggle('hidden', admin);
}

document.addEventListener('DOMContentLoaded', () => {
  if (!document.getElementById('promoForm')) return;

  dropRetiredPromos();
  renderPromoAdminNote();
  renderPromoList();
  renderPromoHistory();
  promoHydrate();

  const form = document.getElementById('promoForm');
  if (form) {
    form.addEventListener('submit', event => {
      event.preventDefault();
      submitPromoCode();
    });
  }

  // Код всегда в верхнем регистре: так проще сравнивать
  const input = document.getElementById('promoInput');
  if (input) {
    input.addEventListener('input', () => {
      const clean = input.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
      if (input.value !== clean) input.value = clean;
    });
  }
});

/* Экспорт */
window.PROMO_PUBLIC = PROMO_PUBLIC;
window.redeemPromo = redeemPromo;
window.submitPromoCode = submitPromoCode;
window.promoIsUsed = promoIsUsed;
window.renderPromoList = renderPromoList;
window.renderPromoHistory = renderPromoHistory;
window.applyPromoReward = applyPromoReward;
window.promoRewardText = promoRewardText;
window.promoAdminMode = promoAdminMode;
window.renderPromoAdminNote = renderPromoAdminNote;
