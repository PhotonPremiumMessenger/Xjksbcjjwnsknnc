/* ============================================================
   gate.js — тизер «сайт скоро откроется» (closed.html)

   Два дела:
   1) обратный отсчёт до открытия — тот же, что на главной
      (старт 2026-10-23T09:05:37Z + 250 дней), плюс полоса
      готовности;
   2) пропуск владельца: если в браузере есть токен сессии,
      просим у сервера cookie-пропуск (POST /api/auth/gate).
      Администратору cookie ставится — страница перезагружается
      уже за заслонкой; остальным — 403, и тизер остаётся.
      Посторонний ничего не замечает: ни запроса, ни следов.
   ============================================================ */

'use strict';

(function () {
  /* ---------- Обратный отсчёт ---------- */

  // Те же константы, что в js/design.js главной страницы
  var RELEASE_START = Date.parse('2026-10-23T09:05:37Z');
  var RELEASE_DAYS = 250;
  var target = RELEASE_START + RELEASE_DAYS * 86400000;

  var daysEl = document.getElementById('gtDays');
  var hoursEl = document.getElementById('gtHours');
  var minEl = document.getElementById('gtMin');
  var secEl = document.getElementById('gtSec');
  var passedEl = document.getElementById('gtPassed');
  var fillEl = document.getElementById('gtFill');

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function tick() {
    var now = Date.now();
    var left = Math.max(0, target - now);

    var days = Math.floor(left / 86400000);
    var hours = Math.floor((left % 86400000) / 3600000);
    var minutes = Math.floor((left % 3600000) / 60000);
    var seconds = Math.floor((left % 60000) / 1000);

    if (daysEl) daysEl.textContent = pad(days);
    if (hoursEl) hoursEl.textContent = pad(hours);
    if (minEl) minEl.textContent = pad(minutes);
    if (secEl) secEl.textContent = pad(seconds);

    var passedMs = Math.max(0, now - RELEASE_START);
    var passed = Math.floor(passedMs / 86400000);
    var percent = Math.min(100, Math.max(0, (passedMs / (RELEASE_DAYS * 86400000)) * 100));

    if (passedEl) passedEl.textContent = String(passed);
    if (fillEl) fillEl.style.width = percent.toFixed(2) + '%';
  }

  tick();
  setInterval(tick, 1000);

  /* ---------- Пропуск владельца ---------- */

  var token = '';

  try {
    token = localStorage.getItem('anilingo_token') || '';
  } catch (error) {
    token = '';
  }

  if (!token) return;

  // Предохранитель от цикла перезагрузок: просим пропуск один раз
  // за сессию. Если cookie поставилась, следующий заход уже идёт
  // мимо тизера — и флага в sessionStorage там нет.
  try {
    if (sessionStorage.getItem('al_gate_asked') === '1') return;
    sessionStorage.setItem('al_gate_asked', '1');
  } catch (error) {
    // приватный режим без sessionStorage — один запрос всё равно можно
  }

  fetch('/api/auth/gate', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token }
  })
    .then(function (res) {
      // Пропуск получен — перезагружаемся: nginx уже увидит cookie
      // и отдаст настоящую страницу вместо тизера
      if (res.ok) location.reload();
    })
    .catch(function () {
      // Нет сети или не администратор — просто остаёмся на тизере
    });
})();
