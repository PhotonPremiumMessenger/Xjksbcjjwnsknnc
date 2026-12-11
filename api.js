/* ============================================================
   api.js — фасад данных AniLingo

   Одна точка входа для всего сайта. Внутри два режима:

     remote — есть сервер (папка server/), все аккаунты,
              настройки и прогресс живут в SQLite и
              синхронизируются между устройствами;

     local  — демо на localStorage только при локальной разработке.

   На публичном сайте всегда используется сервер, без подмены демо.
   Имена функций и формы ответов не изменились — остальные
   файлы сайта о переезде ничего не знают.

   Синхронные функции (getCurrentUser, isAuthorized) читают
   кэш в localStorage: экран рисуется сразу, без ожидания сети.
   Сервер подтягивается следом — см. js/sync.js.
   ============================================================ */

'use strict';

/* ---------- Подключение ---------- */

const ANILINGO_API_BASE = String(
  (window.ANILINGO_CONFIG && window.ANILINGO_CONFIG.apiBase) || ''
).replace(/\/+$/, '');

const API_PROBE_TIMEOUT = Number(
  (window.ANILINGO_CONFIG && window.ANILINGO_CONFIG.probeTimeout) || 2500
);

// Таймаут обычного запроса
const API_TIMEOUT = 10000;

// null — ещё не проверяли
let apiMode = null;
let apiModePromise = null;

// Демо только при локальной разработке; параметры URL и настройки сайта
// не должны позволять включить его на публичном домене.
const API_ALLOW_LOCAL = location.protocol === 'file:' ||
  /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$/.test(location.hostname);

/** Полный адрес метода API. */
function apiUrl(path) {
  return ANILINGO_API_BASE + path;
}

/** Запрос с таймаутом: зависший сервер не должен вешать интерфейс. */
async function apiFetch(url, options, timeout) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeout || API_TIMEOUT);

  try {
    return await fetch(url, Object.assign({ signal: controller.signal }, options));
  } finally {
    window.clearTimeout(timer);
  }
}

/** Отвечает ли сервер. */
async function apiProbe() {
  try {
    const response = await apiFetch(apiUrl('/api/health'), { method: 'GET' }, API_PROBE_TIMEOUT);
    if (!response.ok) return false;
    const data = await response.json();
    return Boolean(data && data.ok);
  } catch (error) {
    return false;
  }
}

/** Публичный сайт всегда работает с сервером, даже если он недоступен. */
function apiDetectMode() {
  if (apiModePromise) return apiModePromise;

  apiModePromise = (API_ALLOW_LOCAL ? apiProbe() : Promise.resolve(true)).then(remote => {
    apiMode = remote ? 'remote' : 'local';
    document.documentElement.dataset.api = apiMode;
    return apiMode;
  });

  return apiModePromise;
}

/** Текущий или вычисленный режим. */
async function apiModeNow() {
  return apiMode || apiDetectMode();
}

/* ---------- Запросы ---------- */

/**
 * Запрос к API.
 * @returns {Promise<{ok: boolean, status: number, data: object}>}
 */
async function apiRequest(path, options = {}) {
  const method = options.method || 'GET';
  const headers = { 'Content-Type': 'application/json' };

  const token = getToken();
  if (token) headers.Authorization = 'Bearer ' + token;

  try {
    const response = await apiFetch(apiUrl(path), {
      method: method,
      headers: headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      // keepalive: запрос доходит, даже если страницу уже закрывают
      keepalive: Boolean(options.keepalive)
    });

    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }

    return {
      ok: response.ok,
      status: response.status,
      data: data || {}
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      data: { message: 'Сервер не отвечает. Проверьте соединение' }
    };
  }
}

/* ---------- Кэш пользователя ---------- */

// Ключи те же, что были раньше: старые данные не теряются,
// а миграция localStorage пользователю не нужна.
const CACHE_USERS_KEY = 'anilingo_users';
const CACHE_CURRENT_KEY = 'anilingo_current_user';
const CACHE_TOKEN_KEY = 'anilingo_token';

/** Приводит запись пользователя к единому виду. */
function apiNormalizeUser(user) {
  if (!user) return null;

  return {
    id: user.id,
    username: user.username,
    email: user.email || '',
    avatar: user.avatar || '',
    createdAt: user.createdAt || user.created_at || new Date().toISOString(),
    jlpt: user.jlpt,
    xp: user.xp,
    custom: user.custom || null,
    // Фон профиля: адрес файла на сервере и его тип
    cover: user.cover || '',
    coverKind: user.coverKind || '',
    // Полный доступ (server/admins.js): промокоды без ограничений
    admin: Boolean(user.admin)
  };
}

/**
 * Кладёт пользователя в кэш после входа или регистрации.
 * Токен — отдельно: он единственное доказательство сессии.
 */
function apiCacheUser(user, token) {
  const normalized = apiNormalizeUser(user);
  if (!normalized) return null;

  const others = getUsers().filter(item => item.username !== normalized.username);
  writeJSON(CACHE_USERS_KEY, others.concat([normalized]));

  try {
    localStorage.setItem(CACHE_CURRENT_KEY, normalized.username);
    if (token) localStorage.setItem(CACHE_TOKEN_KEY, token);
  } catch (error) {
    // Приватный режим — сессия проживёт до перезагрузки
  }

  return normalized;
}

/** Очищает кэш пользователя, но не серверные данные. */
function apiClearUserCache() {
  try {
    localStorage.removeItem(CACHE_CURRENT_KEY);
    localStorage.removeItem(CACHE_TOKEN_KEY);
  } catch (error) {
    // ничего не поделать
  }
}

/* ---------- Синхронные геттеры (читают кэш) ---------- */

/** Все известные этому браузеру аккаунты (кэш). */
function getUsers() {
  const list = readJSON(CACHE_USERS_KEY, []);
  return Array.isArray(list) ? list : [];
}

/** Текущий пользователь или null. */
function getCurrentUser() {
  let nickname = '';

  try {
    nickname = localStorage.getItem(CACHE_CURRENT_KEY) || '';
  } catch (error) {
    return null;
  }

  if (!nickname) return null;

  return getUsers().find(user => user.username === nickname) || null;
}

/** Ник текущего пользователя. */
function getUsername() {
  const user = getCurrentUser();
  return user ? user.username : '';
}

/** Токен сессии: JWT с сервера или псевдо-токен в демо-режиме. */
function getToken() {
  try {
    return localStorage.getItem(CACHE_TOKEN_KEY) || '';
  } catch (error) {
    return '';
  }
}

/** Авторизован ли пользователь. */
function isAuthorized() {
  return Boolean(getToken()) && Boolean(getCurrentUser());
}

/** Пользователь по нику из кэша. */
function findUserByNickname(nickname) {
  const needle = String(nickname || '').trim().toLowerCase();
  if (!needle) return null;

  return getUsers().find(user => String(user.username).toLowerCase() === needle) || null;
}

/**
 * Обновляет запись пользователя.
 * Сначала пишем в кэш (интерфейс меняется мгновенно), потом —
 * на сервер в фоне. Ошибка сети не отменяет локальное изменение.
 */
function updateUserRecord(username, patch) {
  const users = getUsers();
  const index = users.findIndex(user => user.username === username);

  if (index === -1) return null;

  users[index] = Object.assign({}, users[index], patch || {});
  writeJSON(CACHE_USERS_KEY, users);

  // В фоне отправляем то, что относится к серверным данным
  if (typeof syncPushUserPatch === 'function') {
    syncPushUserPatch(patch || {});
  }

  return users[index];
}

/* ---------- Отправка кода ---------- */

/**
 * «Отправка» кода на почту.
 * На публичном сайте — только реальное письмо, без кода в интерфейсе.
 *
 * captchaToken — токен проверки «я не робот» (js/captcha.js).
 * Когда защита на сервере выключена, токен просто не передаётся.
 */
async function apiSendCode(email, purpose, captchaToken) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.sendCode(email);
  }

  const response = await apiRequest('/api/auth/send-code', {
    method: 'POST',
    body: { email: email, purpose: purpose, captchaToken: captchaToken || undefined }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось отправить код' } };
  }

  // Не выдаём демонстрационный код за отправленное письмо, даже если
  // сервер случайно был запущен с неверной конфигурацией.
  if (response.data.ok !== true || (!API_ALLOW_LOCAL && (response.data.demo || response.data.code))) {
    return { ok: false, data: { message: 'Не удалось подтвердить отправку письма. Попробуйте позже' } };
  }

  return {
    ok: true,
    data: {
      demo: Boolean(response.data.demo),
      code: response.data.code,
      message: response.data.message || 'Код отправлен'
    }
  };
}

/** Проверка кода подтверждения. */
async function apiVerifyCode(email, code, purpose) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.verifyCode(email, code);
  }

  const response = await apiRequest('/api/auth/verify-code', {
    method: 'POST',
    body: { email: email, code: code, purpose: purpose }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Код неверный' } };
  }

  return { ok: true, data: { verified: true } };
}

/* ---------- Регистрация и вход ---------- */

/** Регистрация: аккаунт создаётся после проверки кода. */
async function apiRegister(nickname, email, password) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.register(nickname, email, password);
  }

  const response = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: { username: nickname, email: email, password: password, termsAccepted: true }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось создать аккаунт' } };
  }

  apiCacheUser(response.data.user, response.data.token);

  // Сразу подтягиваем настройки нового аккаунта
  if (typeof syncAfterLogin === 'function') syncAfterLogin();

  return {
    ok: true,
    data: {
      token: response.data.token,
      username: response.data.user.username,
      avatar: response.data.user.avatar
    }
  };
}

/** Вход по нику или почте. */
async function apiLogin(nickname, password, captchaToken) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.login(nickname, password);
  }

  const response = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: { login: nickname, password: password, captchaToken: captchaToken || undefined }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось войти' } };
  }

  // Пароль верный, но у аккаунта включена двухфакторная защита.
  // Сессии ещё нет: сервер выдал только промежуточный токен
  if (response.data.twoFactorRequired) {
    return {
      ok: true,
      data: {
        twoFactorRequired: true,
        challengeId: String(response.data.challengeId || '')
      }
    };
  }

  apiCacheUser(response.data.user, response.data.token);

  if (typeof syncAfterLogin === 'function') syncAfterLogin();

  return {
    ok: true,
    data: {
      token: response.data.token,
      username: response.data.user.username,
      avatar: response.data.user.avatar
    }
  };
}

/* ---------- Вход через Google ---------- */

/**
 * Запоминает токен, не трогая кэш профиля.
 *
 * Нужно для аккаунта, созданного входом через Google: ник ещё
 * не придуман, и показывать такого пользователя в шапке нельзя.
 * Токен при этом уже рабочий — им закрыт метод дозаполнения.
 */
function apiSaveToken(token) {
  try {
    localStorage.setItem(CACHE_TOKEN_KEY, String(token || ''));
    return true;
  } catch (error) {
    return false;
  }
}

/** Кто владелец токена — по данным сервера, а не кэша. */
async function apiMe() {
  const response = await apiRequest('/api/auth/me', { method: 'GET' });

  if (!response.ok || !response.data.user) {
    return {
      ok: false,
      data: { message: response.data.message || 'Сессия не найдена. Войдите снова' }
    };
  }

  return { ok: true, data: { user: response.data.user } };
}

/** Вход по токену: кладём пользователя в кэш, как при обычном входе. */
/**
 * Обменивает одноразовый токен из адреса после Google на сессию.
 *
 * В адресе живёт токен на 2 минуты и только на один обмен: ссылку
 * нельзя переслать и войти по ней в чужой аккаунт.
 */
async function apiHandoff(handoff) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return { ok: false, data: { message: 'Вход через Google доступен только на сервере' } };
  }

  const response = await apiRequest('/api/auth/handoff', {
    method: 'POST',
    body: { handoff: handoff }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Ссылка входа устарела' } };
  }

  // Google прошёл, но у аккаунта есть второй фактор — спрашиваем код
  if (response.data.twoFactorRequired) {
    return {
      ok: true,
      data: {
        twoFactorRequired: true,
        challengeId: String(response.data.challengeId || '')
      }
    };
  }

  apiSaveToken(response.data.token);
  apiCacheUser(response.data.user, response.data.token);

  return { ok: true, data: { user: response.data.user, token: response.data.token } };
}

/* ---------- Двухфакторная защита ---------- */

/** Состояние защиты для настроек. */
async function apiTwoFactorStatus() {
  const response = await apiRequest('/api/auth/2fa/status');

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось проверить защиту' } };
  }

  return { ok: true, data: response.data };
}

/** Начало настройки: секрет, QR и ссылка otpauth. */
async function apiTwoFactorSetup(password) {
  const response = await apiRequest('/api/auth/2fa/setup', {
    method: 'POST',
    body: { password: password }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось начать настройку' } };
  }

  return { ok: true, data: response.data };
}

/** Первый код: включает защиту и возвращает резервные коды. */
async function apiTwoFactorVerify(code) {
  const response = await apiRequest('/api/auth/2fa/verify', {
    method: 'POST',
    body: { code: code }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Код не подошёл' } };
  }

  return { ok: true, data: response.data };
}

/** Второй шаг входа: обмен кода на сессию. */
async function apiTwoFactorLogin(challengeId, code) {
  const response = await apiRequest('/api/auth/2fa/verify-login', {
    method: 'POST',
    body: { challengeId: challengeId, code: code }
  });

  if (!response.ok) {
    return { ok: false, status: response.status, data: { message: response.data.message || 'Неверный код' } };
  }

  apiCacheUser(response.data.user, response.data.token);

  // Так же, как при обычном входе: подтягиваем настройки и прогресс
  if (typeof syncAfterLogin === 'function') syncAfterLogin();

  return { ok: true, data: { user: response.data.user, token: response.data.token } };
}

/** Вход по резервному коду (телефон потерян). */
async function apiTwoFactorRecovery(challengeId, code) {
  const response = await apiRequest('/api/auth/2fa/recovery', {
    method: 'POST',
    body: { challengeId: challengeId, code: code }
  });

  if (!response.ok) {
    return { ok: false, status: response.status, data: { message: response.data.message || 'Неверный код' } };
  }

  apiCacheUser(response.data.user, response.data.token);

  if (typeof syncAfterLogin === 'function') syncAfterLogin();

  return { ok: true, data: { user: response.data.user, token: response.data.token } };
}

/** Выключение: нужен пароль и код. */
async function apiTwoFactorDisable(password, code) {
  const response = await apiRequest('/api/auth/2fa/disable', {
    method: 'POST',
    body: { password: password, code: code }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось выключить защиту' } };
  }

  return { ok: true, data: response.data };
}

function apiAcceptSession(user, token) {
  const cached = apiCacheUser(user, token);

  if (typeof syncAfterLogin === 'function') syncAfterLogin();

  return cached;
}

/**
 * Дозаполнение профиля после входа через Google.
 * { username, password } — почту берём из аккаунта, её дал Google.
 */
async function apiCompleteGoogleProfile(username, password) {
  const response = await apiRequest('/api/auth/complete-google-profile', {
    method: 'POST',
    body: { username: username, password: password }
  });

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      data: { message: response.data.message || 'Не удалось сохранить профиль' }
    };
  }

  apiAcceptSession(response.data.user, response.data.token);

  return {
    ok: true,
    data: {
      token: response.data.token,
      username: response.data.user.username,
      avatar: response.data.user.avatar
    }
  };
}

/**
 * Выход из аккаунта.
 * Данные на сервере остаются, локальный кэш очищается —
 * ровно как требует задание. Прогресс вернётся при следующем входе.
 */
async function apiLogout() {
  const mode = await apiModeNow();

  if (mode === 'remote') {
    // Сообщаем серверу, но не ждём: выход не должен зависеть от сети
    apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
  } else {
    return ApiLocal.logout();
  }

  apiClearUserCache();

  if (typeof syncAfterLogout === 'function') syncAfterLogout();

  return { ok: true, data: { loggedOut: true } };
}

/**
 * Удаление аккаунта вместе с настройками и прогрессом.
 *
 * Сервер сам проверяет подтверждение: пароль или код из письма.
 * Раньше код проверялся только в браузере, и запрос с одним
 * токеном стирал аккаунт без всякого подтверждения.
 */
async function apiDeleteAccount(password, code) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.deleteAccount();
  }

  const response = await apiRequest('/api/auth/account', {
    method: 'DELETE',
    body: { password: password || '', code: code || '' }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось удалить аккаунт' } };
  }

  apiClearUserCache();

  if (typeof syncAfterLogout === 'function') syncAfterLogout();

  return { ok: true, data: { username: getUsername() } };
}

/* ---------- Пароль ---------- */

/** Сброс забытого пароля: новый приходит на почту. */
async function apiResetPassword(email, newPassword, captchaToken) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.resetPassword(email, newPassword);
  }

  const response = await apiRequest('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: email, captchaToken: captchaToken || undefined }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось сбросить пароль' } };
  }

  return {
    ok: true,
    data: {
      temporaryPassword: response.data.temporaryPassword,
      message: response.data.message || 'Пароль обновлён'
    }
  };
}

/** Смена пароля: старый → новый. */
async function apiChangePassword(oldPassword, newPassword) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.changePassword(oldPassword, newPassword);
  }

  const response = await apiRequest('/api/auth/password', {
    method: 'PUT',
    body: { oldPassword: oldPassword, newPassword: newPassword }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось сменить пароль' } };
  }

  // Сервер поднял версию токенов: старые погашены, а этот
  // браузер получил новый — сохраняем, иначе выкинет на вход
  if (response.data && response.data.token) {
    apiSaveToken(response.data.token);
    if (response.data.user) apiCacheUser(response.data.user, response.data.token);
  }

  return { ok: true, data: { changed: true } };
}

/* ---------- Ник и почта ---------- */

/** Смена ника. */
async function apiChangeNickname(nickname) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.changeNickname(nickname);
  }

  const response = await apiRequest('/api/auth/nickname', {
    method: 'PUT',
    body: { username: nickname }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось сменить ник' } };
  }

  // Перекэшируем под новым ником и обновляем токен
  apiClearUserCache();
  apiCacheUser(response.data.user, response.data.token);

  return { ok: true, data: { username: response.data.user.username } };
}

/** Запрос кода на новую почту. Пароль обязателен: почта — ключ к сбросу. */
async function apiChangeEmailRequest(newEmail, password) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.changeEmailRequest(newEmail);
  }

  const response = await apiRequest('/api/auth/email/request', {
    method: 'POST',
    body: { email: newEmail, password: password || '' }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось отправить код' } };
  }

  // Не выдаём демонстрационный код за отправленное письмо, даже если
  // сервер случайно был запущен с неверной конфигурацией.
  if (response.data.ok !== true || (!API_ALLOW_LOCAL && (response.data.demo || response.data.code))) {
    return { ok: false, data: { message: 'Не удалось подтвердить отправку письма. Попробуйте позже' } };
  }

  return {
    ok: true,
    data: {
      demo: Boolean(response.data.demo),
      code: response.data.code,
      message: response.data.message || 'Код отправлен'
    }
  };
}

/** Подтверждение новой почты кодом. */
async function apiChangeEmailConfirm(newEmail, code) {
  const mode = await apiModeNow();

  if (mode === 'local') {
    return ApiLocal.changeEmailConfirm(newEmail, code);
  }

  const response = await apiRequest('/api/auth/email/confirm', {
    method: 'POST',
    body: { email: newEmail, code: code }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Код неверный' } };
  }

  // Сервер погасил остальные сессии и выдал токен этому браузеру
  if (response.data && response.data.token) {
    apiSaveToken(response.data.token);
    if (response.data.user) apiCacheUser(response.data.user, response.data.token);
  }

  // Обновляем почту в кэше пользователя
  const user = getCurrentUser();
  if (user) updateUserRecord(user.username, { email: newEmail });

  return { ok: true, data: { email: newEmail } };
}

/* ---------- Аватар ---------- */

/**
 * Сохраняет фото аватара в аккаунте.
 * Пустая строка убирает фото — на сайте останется буква ника.
 * Картинка приходит уже сжатой в avatar.js (data URL, до ~140 КБ).
 */
async function apiUploadAvatar(avatar) {
  const photo = String(avatar == null ? '' : avatar);
  const user = getCurrentUser();

  // В демо-режиме хватает записи в списке пользователей браузера
  if (user) updateUserRecord(user.username, { avatar: photo });

  const mode = await apiModeNow();
  if (mode === 'local') return { ok: true, data: { avatar: photo } };

  const response = await apiRequest('/api/auth/avatar', {
    method: 'PUT',
    body: { avatar: photo }
  });

  if (!response.ok) {
    return { ok: false, data: { message: response.data.message || 'Не удалось сохранить фото' } };
  }

  // Свежий пользователь с сервера — чтобы кэш не разошёлся с базой
  try {
    const token = getToken();
    if (response.data.user && token) apiCacheUser(response.data.user, token);
  } catch (error) {
    // не критично
  }

  return { ok: true, data: { avatar: response.data.user ? response.data.user.avatar : photo } };
}

/**
 * Публичная визитка по нику — нужна, чтобы в чужом профиле
 * показывался загруженный аватар, а не заглушка.
 * Возвращает null, если аккаунта нет (или сервер недоступен).
 */
async function apiPublicProfile(username) {
  const mode = await apiModeNow();
  if (mode === 'local') return null;

  // Публичный адрес, без токена
  const response = await apiRequest('/api/public/user/' + encodeURIComponent(username));

  if (!response.ok || !response.data || !response.data.user) return null;
  return response.data.user;
}

/* ---------- Полный доступ ---------- */

// Ники, которым на сайте можно всё. Настоящую проверку делает
// сервер (server/admins.js): здесь список нужен только для
// подсказок интерфейса и для режима без сервера.
const ADMIN_NICKNAMES = ['mglochka', 'admin'];

/**
 * Администратор ли это.
 * Сначала смотрим флаг с сервера, потом ник — чтобы подсказка
 * работала и до первого ответа /api/auth/me.
 */
function apiIsAdmin(user) {
  const current = user || getCurrentUser();
  if (!current) return false;
  if (current.admin) return true;

  return ADMIN_NICKNAMES.includes(String(current.username || '').trim().toLowerCase());
}

/* ---------- Фон профиля ---------- */

/**
 * Адрес файла на сервере в виде, понятном браузеру.
 * Сервер отдаёт путь вида /uploads/covers/..., а сайт может быть
 * на другом домене (GitHub Pages) — тогда нужен полный адрес API.
 */
function apiMediaUrl(path) {
  const clean = String(path || '').trim();
  if (!clean) return '';
  if (/^(https?:|data:|blob:)/.test(clean)) return clean;

  // Файлы оформления отдаём через API, а не через /uploads/:
  // nginx может искать их не в той папке, куда пишет сервер,
  // и тогда загруженная обложка молча превращается в 404.
  if (clean.indexOf('/uploads/') === 0) {
    return ANILINGO_API_BASE + '/api/media/' + clean.slice('/uploads/'.length);
  }

  return ANILINGO_API_BASE + (clean.charAt(0) === '/' ? '' : '/') + clean;
}

/**
 * Загружает фон профиля файлом на сервер.
 *
 * Идём через XMLHttpRequest, а не fetch: только у XHR есть настоящий
 * прогресс отправки (upload.onprogress) — по нему страница рисует
 * полоску загрузки. Таймаут щедрый: видео до 25 МБ на слабом
 * мобильном интернете уходит минутами.
 *
 * @param {File} file
 * @param {(fraction: number) => void} [onProgress] — 0..1 по мере отправки
 * @returns {Promise<{ok: boolean, cover?: string, kind?: string, message?: string}>}
 */
async function apiUploadCover(file, onProgress) {
  const mode = await apiModeNow();

  if (mode !== 'remote' || !file) {
    return { ok: false, message: 'Сервер недоступен' };
  }

  const result = await new Promise(resolve => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl('/api/user/cover'));
    xhr.timeout = 300000; // 5 минут — запас для видео на медленной сети

    const token = getToken();
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);

    // Настоящий прогресс: сколько байт файла уже ушло на сервер
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(1, event.loaded / event.total));
      }
    };

    xhr.onload = () => {
      let data = null;

      try {
        data = JSON.parse(xhr.responseText || 'null');
      } catch (error) {
        data = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && data) {
        resolve({ ok: true, data: data });
        return;
      }

      // nginx отвечает на слишком большой файл своей HTML-страницей
      // без JSON — подставляем понятный текст сами
      let message = (data && data.message) || '';
      if (xhr.status === 413 && !message) message = 'Файл больше 25 МБ';

      resolve({
        ok: false,
        status: xhr.status,
        message: message || 'Не удалось загрузить файл'
      });
    };

    xhr.onerror = () => resolve({ ok: false, message: 'Сервер не ответил. Проверьте связь' });
    xhr.ontimeout = () => resolve({ ok: false, message: 'Сервер не ответил. Проверьте связь' });
    xhr.onabort = () => resolve({ ok: false, message: 'Загрузка прервана' });

    // Content-Type не ставим: браузер сам добавит boundary
    const body = new FormData();
    body.append('file', file);
    xhr.send(body);
  });

  if (!result.ok) {
    return { ok: false, status: result.status, message: result.message };
  }

  const data = result.data;
  // Адрес запоминаем в кэше аккаунта: так фон виден сразу
  // и переживёт перезагрузку страницы
  const user = getCurrentUser();
  if (user && typeof updateUserRecord === 'function') {
    updateUserRecord(user.username, {
      cover: data.cover || '',
      coverKind: data.kind || ''
    });
  }

  return {
    ok: true,
    cover: data.cover || '',
    kind: data.kind || '',
    url: apiMediaUrl(data.cover || '')
  };
}

/** Убирает фон профиля на сервере. */
async function apiDeleteCover() {
  const mode = await apiModeNow();
  if (mode !== 'remote') return { ok: false, message: 'Сервер недоступен' };

  const response = await apiRequest('/api/user/cover', { method: 'DELETE' });

  if (response.ok) {
    const user = getCurrentUser();
    if (user && typeof updateUserRecord === 'function') {
      updateUserRecord(user.username, { cover: '', coverKind: '' });
    }
  }

  return { ok: response.ok, message: (response.data && response.data.message) || '' };
}

/* ---------- Выгрузка данных ---------- */

/** Все данные аккаунта для кнопки «Скачать мои данные». */
function getAccountData() {
  const user = getCurrentUser();

  if (apiMode === 'remote') {
    // В удалённом режиме полную выгрузку отдаёт сервер,
    // готовим её отдельной функцией syncExportAccount()
    if (typeof syncExportAccount === 'function') {
      syncExportAccount();
    }
  }

  return {
    account: user
      ? { username: user.username, email: user.email, avatar: user.avatar, createdAt: user.createdAt }
      : null,
    progress: readJSON('anilingo_progress', {}),
    achievements: readJSON('anilingo_achievements', []),
    settings: readJSON('settings', {}),
    exportedAt: new Date().toISOString()
  };
}

/* ---------- Экспорт ---------- */

window.STORAGE_KEYS = ApiLocal.STORAGE_KEYS;
window.readJSON = ApiLocal.readJSON;
window.writeJSON = ApiLocal.writeJSON;
window.generateToken = ApiLocal.generateToken;

window.getUsers = getUsers;
window.updateUserRecord = updateUserRecord;
window.findUserByNickname = findUserByNickname;
window.getCurrentUser = getCurrentUser;
window.getUsername = getUsername;
window.getToken = getToken;
window.isAuthorized = isAuthorized;

window.apiSendCode = apiSendCode;
window.apiVerifyCode = apiVerifyCode;
window.apiRegister = apiRegister;
window.apiLogin = apiLogin;
window.apiLogout = apiLogout;
window.apiSaveToken = apiSaveToken;
window.apiMe = apiMe;
window.apiAcceptSession = apiAcceptSession;
window.apiCompleteGoogleProfile = apiCompleteGoogleProfile;
window.apiDeleteAccount = apiDeleteAccount;
window.apiResetPassword = apiResetPassword;
window.apiTwoFactorStatus = apiTwoFactorStatus;
window.apiTwoFactorSetup = apiTwoFactorSetup;
window.apiTwoFactorVerify = apiTwoFactorVerify;
window.apiTwoFactorLogin = apiTwoFactorLogin;
window.apiTwoFactorRecovery = apiTwoFactorRecovery;
window.apiTwoFactorDisable = apiTwoFactorDisable;
window.apiChangePassword = apiChangePassword;
window.apiChangeNickname = apiChangeNickname;
window.apiChangeEmailRequest = apiChangeEmailRequest;
window.apiChangeEmailConfirm = apiChangeEmailConfirm;
window.apiUploadAvatar = apiUploadAvatar;
window.apiPublicProfile = apiPublicProfile;
window.apiIsAdmin = apiIsAdmin;
window.apiMediaUrl = apiMediaUrl;
window.apiUploadCover = apiUploadCover;
window.apiDeleteCover = apiDeleteCover;
window.getAccountData = getAccountData;

/* ---------- Проверка связи при загрузке ---------- */

// Режим определяем сразу после разбора документа: к этому моменту
// кэш уже прочитан, а сеть подтянется в фоне и ничего не заблокирует.
document.addEventListener('DOMContentLoaded', () => {
  apiDetectMode().catch(() => {});
});

// Для js/sync.js и отладки
window.apiRequest = apiRequest;
window.apiModeNow = apiModeNow;
window.apiDetectMode = apiDetectMode;
window.apiCacheUser = apiCacheUser;
window.apiClearUserCache = apiClearUserCache;
