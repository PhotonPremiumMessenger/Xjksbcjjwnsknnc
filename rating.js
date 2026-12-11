/* ============================================================
   rating.js — рейтинг игроков ТОП-100
   Только настоящие аккаунты: придуманных соперников в таблице
   больше нет. Порядок — по опыту, своё место подсвечено.
   ============================================================ */

'use strict';

/* ---------- Демо-соперники ---------- */

// Ники и опыт подобраны так, чтобы покрыть разные уровни.
// Сам список лежит в bots.js — он общий для друзей и публичных профилей.
const RATING_BOTS = window.RATING_BOTS_DEMO || [];

/* ---------- Данные рейтинга ---------- */

/**
 * Собирает список игроков: реальные аккаунты браузера + демо-соперники.
 * Возвращает массив, отсортированный по опыту.
 */
function getRatingPlayers() {
  const me = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  const currentAvatar = typeof getCurrentAvatar === 'function' ? getCurrentAvatar() : '';

  // Реальные аккаунты из localStorage
  const real = getUsers().map(user => {
    const mine = Boolean(me && me.username === user.username);
    let xp = Math.max(0, Number(user.xp) || 0);
    let honor = false;
    // Сервер — источник правды: локальный XP может быть устаревшим,
    // а почётный 1000-й из локального опыта не вычисляется вообще
    if (mine && window.__serverLevelStatus) {
      xp = Math.max(xp, Number(window.__serverLevelStatus.lifetimeXp) || 0);
      honor = Boolean(window.__serverLevelStatus.honor);
    }
    return {
      username: user.username,
      xp: xp,
      honor: honor,
      // Фото из аккаунта; если нет — нарисуется первая буква ника
      avatar: typeof isAvatarPicture === 'function' && isAvatarPicture(user.avatar) ? user.avatar : '',
      isMe: mine,
      isBot: false
    };
  });

  const list = real;

  // Если игрок не авторизован, показываем его гостевой опыт отдельной строкой
  if (!me) {
    const guestXP = Math.max(0, Number(readJSON(XP_KEYS.guestXP, 0)) || 0);
    if (guestXP > 0) {
      list.push({
        username: 'Ты (гость)',
        xp: guestXP,
        avatar: currentAvatar,
        isMe: true,
        isBot: false
      });
    }
  }

  list.sort((a, b) => b.xp - a.xp || a.username.localeCompare(b.username));

  // Добавляем место и уровень
  list.forEach((player, index) => {
    player.place = index + 1;
    // Почётный 1000-й приходит только с сервера — кривая опыта его не знает
    player.level = player.honor ? 1000 : getLevelInfo(player.xp).level;
  });

  return list;
}

/* ---------- Отрисовка ---------- */

let ratingLimit = 100;
let ratingQuery = '';

/** Меняет лимит показа строк. */
function setRatingLimit(limit, button) {
  ratingLimit = limit;
  document.querySelectorAll('.rating-filters .chip').forEach(chip => chip.classList.remove('chip-active'));
  if (button) button.classList.add('chip-active');
  renderRating();
}

/** Ищет игрока по нику. */
function onRatingSearch(value) {
  ratingQuery = String(value || '').trim().toLowerCase();
  renderRating();
}

/** Опыт с разрядами: 1 100 047 425 вместо 1100047425. */
function formatXP(value) {
  return Number(value || 0).toLocaleString('ru-RU');
}

/** Медаль для первых трёх мест. */
function ratingMedal(place) {
  if (place === 1) return '🥇';
  if (place === 2) return '🥈';
  if (place === 3) return '🥉';
  return '';
}

/**
 * Рисует таблицу рейтинга и личную карточку места.
 */
function renderRating() {
  const body = document.getElementById('ratingBody');
  if (!body) return;

  const all = getRatingPlayers();
  const me = all.find(player => player.isMe);

  // Личная карточка
  const myPlace = document.getElementById('myPlace');
  const myXP = document.getElementById('myRatingXP');
  const myLevel = document.getElementById('myRatingLevel');
  const myTotal = document.getElementById('myRatingTotal');

  if (myPlace) myPlace.textContent = me ? '#' + me.place : '—';
  if (myXP) myXP.textContent = me ? formatXP(me.xp) + ' XP' : '0 XP';
  if (myLevel) myLevel.textContent = me ? me.level : '1';
  if (myTotal) myTotal.textContent = all.length;

  // Фильтр по нику + лимит
  const filtered = ratingQuery
    ? all.filter(player => player.username.toLowerCase().includes(ratingQuery))
    : all;

  const shown = filtered.slice(0, ratingLimit);

  body.innerHTML = '';

  if (!shown.length) {
    body.innerHTML = ratingQuery
      ? '<tr><td colspan="5" class="rating-empty">Никого не нашли. Попробуй другой ник.</td></tr>'
      : '<tr><td colspan="5" class="rating-empty">Пока здесь только ты. Позови друзей — их место появится сразу после первого урока.</td></tr>';
  }

  shown.forEach(player => {
    const row = document.createElement('tr');
    row.className = (player.isMe ? 'is-me ' : '') + (player.isBot ? 'is-bot' : '');

    // Место
    const placeCell = document.createElement('td');
    placeCell.className = 'rating-place';
    const medal = ratingMedal(player.place);
    if (medal) {
      placeCell.innerHTML = '<span class="rating-medal">' + medal + '</span>';
    } else {
      placeCell.textContent = player.place;
    }

    // Игрок
    const playerCell = document.createElement('td');
    playerCell.className = 'rating-player';

    // Аватар: своё фото, а если его нет — первая буква ника
    const avatar = document.createElement('span');
    avatar.className = 'rating-avatar';
    avatar.innerHTML = typeof avatarMarkup === 'function'
      ? avatarMarkup(player.username, {
        size: 38,
        photo: player.avatar,
        frame: player.isMe && typeof getEquippedFrame === 'function' ? getEquippedFrame() : ''
      })
      : '';

    const nameWrap = document.createElement('span');
    nameWrap.className = 'rating-name';
    nameWrap.textContent = player.username;

    if (player.isMe) {
      const tag = document.createElement('i');
      tag.className = 'rating-tag is-me-tag';
      tag.textContent = 'ты';
      nameWrap.appendChild(tag);
    }

    playerCell.appendChild(avatar);
    playerCell.appendChild(nameWrap);

    // Уровень
    const levelCell = document.createElement('td');
    levelCell.className = 'rating-level';
    levelCell.innerHTML = '<b>' + player.level + '</b><span>ур.</span>';

    // Опыт
    const xpCell = document.createElement('td');
    xpCell.className = 'rating-xp';
    xpCell.textContent = formatXP(player.xp) + ' XP';

    // Прогресс до следующего уровня
    const barCell = document.createElement('td');
    barCell.className = 'rating-bar-cell';
    const info = getLevelInfo(player.xp);
    barCell.innerHTML = '<div class="mini-bar"><span style="width:' + info.percent + '%"></span></div>';

    row.appendChild(placeCell);
    row.appendChild(playerCell);
    row.appendChild(levelCell);
    row.appendChild(xpCell);
    row.appendChild(barCell);
    body.appendChild(row);
  });

  // Подпись под таблицей
  const note = document.getElementById('ratingNote');
  if (note) {
    note.textContent = ratingQuery
      ? 'Найдено: ' + filtered.length
      : all.length === 1
        ? 'Ты пока единственный игрок — прогресс считается по-настоящему, без заглушек'
        : all.length < 10
          ? 'Показано ' + shown.length + ' из ' + all.length + ' — рейтинг только наполняется'
          : 'Показано ' + shown.length + ' из ' + all.length + ' игроков';
  }
}

/* ---------- Инициализация ---------- */

document.addEventListener('DOMContentLoaded', () => {
  if (!document.getElementById('ratingBody')) return;

  renderRating();

  // Подтягиваем свой серверный уровень (и почётный 1000-й) и перерисовываем
  if (typeof LevelClient !== 'undefined' && LevelClient.status) {
    LevelClient.status().then(s => {
      if (s && s.active) {
        window.__serverLevelStatus = s;
        renderRating();
      }
    }).catch(() => {});
  }

  // Кнопка «Показать всех»
  // Ссылка rating.html#friends открывает вкладку друзей
  if (window.location.hash === '#friends' && typeof showRatingTab === 'function') {
    const chip = document.querySelectorAll('.rating-tabs .chip')[1];
    showRatingTab('friends', chip);
  }

  const more = document.getElementById('ratingMore');
  if (more) {
    more.addEventListener('click', () => {
      ratingLimit = 100;
      renderRating();
    });
  }
});

/* Экспорт в глобальную область */
window.RATING_BOTS = RATING_BOTS;
window.getRatingPlayers = getRatingPlayers;
window.renderRating = renderRating;
window.setRatingLimit = setRatingLimit;
window.onRatingSearch = onRatingSearch;
