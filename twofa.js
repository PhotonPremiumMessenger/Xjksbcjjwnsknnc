/* ============================================================
   twofa.js — двухфакторная защита: вход и настройки

   Два места, где она нужна человеку:
     1. Вход: после верного пароля сервер отвечает
        twoFactorRequired и challengeId — показываем окно с кодом.
     2. Настройки → Аккаунт: включение, резервные коды, выключение.

   Здесь только интерфейс: вся проверка кодов на сервере.
   ============================================================ */

'use strict';

/* ---------- Вход: окно с кодом ---------- */

let twofaChallenge = '';
let twofaRecoveryMode = false;

/** Экранирование для текста, который пришёл с сервера. */
function twofaEscape(value) {
  return String(value || '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

/**
 * Показывает окно второго шага.
 * @param {string} challengeId — что вернул сервер после пароля
 */
function twofaShowLogin(challengeId) {
  // Сначала убираем прошлое окно: twofaCloseLogin() обнуляет
  // challenge, поэтому значение записываем уже после него.
  // Иначе на сервер уходил пустой challengeId и вход не проходил
  twofaCloseLogin();

  twofaChallenge = String(challengeId || '');
  twofaRecoveryMode = false;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay open';
  overlay.id = 'twofaLoginOverlay';
  overlay.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="twofaLoginTitle">
      <button class="modal-close" data-action="twofaCloseLogin" aria-label="Закрыть">✕</button>
      <h3 id="twofaLoginTitle">Второй шаг</h3>
      <p class="custom-hint" id="twofaLoginHint">
        Откройте приложение-аутентификатор и введите шесть цифр для AniLingo.
      </p>
      <div class="field">
        <label for="twofaLoginCode" id="twofaLoginLabel">Код из приложения</label>
        <input class="input code-input" id="twofaLoginCode" inputmode="numeric" maxlength="10"
               autocomplete="one-time-code" placeholder="123456" autofocus>
        <div class="field-error" id="twofaLoginError"></div>
      </div>
      <button class="btn btn-primary btn-block" id="twofaLoginBtn" data-action="twofaSubmitLogin">Подтвердить</button>
      <div class="auth-links">
        <button type="button" data-action="twofaToggleRecovery" id="twofaRecoveryToggle">Телефон потерян — ввести резервный код</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const input = document.getElementById('twofaLoginCode');
  if (input) {
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') twofaSubmitLogin();
    });
    setTimeout(() => input.focus(), 60);
  }
}

/** Переключение «код из приложения» ↔ «резервный код». */
function twofaToggleRecovery() {
  twofaRecoveryMode = !twofaRecoveryMode;

  const label = document.getElementById('twofaLoginLabel');
  const hint = document.getElementById('twofaLoginHint');
  const input = document.getElementById('twofaLoginCode');
  const toggle = document.getElementById('twofaRecoveryToggle');
  const error = document.getElementById('twofaLoginError');

  if (error) error.textContent = '';

  if (twofaRecoveryMode) {
    if (label) label.textContent = 'Резервный код';
    if (hint) hint.textContent = 'Один из восьми кодов, которые вы сохранили при включении защиты. Каждый работает один раз.';
    if (input) {
      input.value = '';
      input.maxLength = 11;
      input.placeholder = 'ABCDE-FGHJK';
      input.inputMode = 'text';
      input.autocapitalize = 'characters';
      input.focus();
    }
    if (toggle) toggle.textContent = 'Ввести код из приложения';
  } else {
    if (label) label.textContent = 'Код из приложения';
    if (hint) hint.textContent = 'Откройте приложение-аутентификатор и введите шесть цифр для AniLingo.';
    if (input) {
      input.value = '';
      input.maxLength = 10;
      input.placeholder = '123456';
      input.inputMode = 'numeric';
      input.focus();
    }
    if (toggle) toggle.textContent = 'Телефон потерян — ввести резервный код';
  }
}

/** Отправляет код на проверку. */
async function twofaSubmitLogin() {
  const input = document.getElementById('twofaLoginCode');
  const error = document.getElementById('twofaLoginError');
  const button = document.getElementById('twofaLoginBtn');
  const code = input ? input.value.trim() : '';

  if (error) error.textContent = '';

  if (!code) {
    if (error) error.textContent = twofaRecoveryMode ? 'Введите резервный код' : 'Введите шесть цифр';
    return;
  }

  // Без challenge сервер ответит «страница устарела» — лучше сказать
  // об этом сразу и вернуть человека к вводу пароля
  if (!twofaChallenge) {
    const message = 'Окно входа устарело. Введите почту и пароль заново';
    if (error) error.textContent = message;
    if (typeof showToast === 'function') showToast('Нужен новый вход', message, 'error');
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = 'Проверяем…';
  }

  const result = twofaRecoveryMode
    ? await apiTwoFactorRecovery(twofaChallenge, code)
    : await apiTwoFactorLogin(twofaChallenge, code);

  if (button) {
    button.disabled = false;
    button.textContent = 'Подтвердить';
  }

  if (!result.ok) {
    const message = result.data.message || 'Неверный код';

    if (error) error.textContent = message;
    // Тост тоже: окно маленькое, текст под полем легко не заметить
    if (typeof showToast === 'function') showToast('Код не принят', message, 'error');

    if (input) {
      input.value = '';
      input.focus();
    }
    return;
  }

  // Сессия уже записана в apiTwoFactorLogin
  twofaCloseLogin();

  if (typeof showToast === 'function') {
    showToast('Готово', 'Код принят, входим', 'success');
  }

  const redirect = String(sessionStorage.getItem('redirectAfterLogin') || '')
    .replace(/\.html(?=$|[?#])/, '');
  sessionStorage.removeItem('redirectAfterLogin');

  window.location.href = redirect || 'profile';
}

/** Закрывает окно. */
function twofaCloseLogin() {
  const overlay = document.getElementById('twofaLoginOverlay');
  if (overlay) overlay.remove();
  twofaChallenge = '';
}

/* ---------- Настройки ---------- */

let twofaSaving = false;

/** Перерисовывает блок в настройках под текущее состояние. */
async function twofaRenderSettings() {
  const status = document.getElementById('twofaStatusText');
  const button = document.getElementById('twofaToggleBtn');
  const setupBox = document.getElementById('twofaSetupBox');
  const qrBox = document.getElementById('twofaQrBox');
  const recoveryBox = document.getElementById('twofaRecoveryBox');
  const disableBox = document.getElementById('twofaDisableBox');

  if (!status || !button) return;

  // Окна настройки при повторном входе во вкладку закрываем
  [setupBox, qrBox, recoveryBox, disableBox].forEach(box => {
    if (box) box.classList.add('hidden');
  });

  if (typeof isAuthorized !== 'function' || !isAuthorized()) {
    status.textContent = 'Войдите в аккаунт, чтобы включить защиту';
    button.disabled = true;
    button.textContent = 'Включить';
    button.dataset.mode = 'off';
    return;
  }

  status.textContent = 'Проверяем состояние…';
  button.disabled = true;

  const result = await apiTwoFactorStatus();

  if (!result.ok) {
    // Сервер не ответил или роут ещё не установлен: даём повторить,
    // а не оставляем кнопку серой навсегда
    status.textContent = (result.data.message || 'Сервер не ответил') + '. Нажмите «Проверить снова»';
    button.disabled = false;
    button.textContent = 'Проверить снова';
    button.dataset.mode = 'retry';
    return;
  }

  const data = result.data;

  if (!data.available) {
    status.textContent = 'Защита пока недоступна: на сервере не задан ключ TOTP_ENC_KEY';
    button.disabled = false;
    button.textContent = 'Проверить снова';
    button.dataset.mode = 'retry';
    return;
  }

  button.disabled = false;

  if (data.enabled) {
    status.textContent = 'Включена. Осталось резервных кодов: ' + data.recoveryLeft + ' из 8';
    button.textContent = 'Выключить';
    button.dataset.mode = 'on';
  } else {
    status.textContent = 'Выключена. Код из приложения спросим при входе';
    button.textContent = 'Включить';
    button.dataset.mode = 'off';
  }
}

/** Кнопка «Включить/Выключить/Проверить снова». */
function twofaToggle() {
  const button = document.getElementById('twofaToggleBtn');
  const mode = (button && button.dataset.mode) || 'off';

  // Проверка не удалась или защита недоступна — просто спрашиваем сервер ещё раз
  if (mode === 'retry') {
    twofaRenderSettings();
    return;
  }

  const enabled = mode === 'on';

  const setupBox = document.getElementById('twofaSetupBox');
  const disableBox = document.getElementById('twofaDisableBox');
  const qrBox = document.getElementById('twofaQrBox');

  if (enabled) {
    if (setupBox) setupBox.classList.add('hidden');
    if (qrBox) qrBox.classList.add('hidden');
    if (disableBox) disableBox.classList.toggle('hidden');
    const input = document.getElementById('twofaDisablePassword');
    if (input) input.focus();
    return;
  }

  if (disableBox) disableBox.classList.add('hidden');
  if (setupBox) setupBox.classList.remove('hidden');
  const input = document.getElementById('twofaPassword');
  if (input) input.focus();
}

/** Шаг 1: пароль → сервер даёт секрет и QR. */
async function twofaStartSetup() {
  if (twofaSaving) return;

  const passwordInput = document.getElementById('twofaPassword');
  const password = passwordInput ? passwordInput.value : '';

  twofaSaving = true;

  const result = await apiTwoFactorSetup(password);

  twofaSaving = false;

  if (!result.ok) {
    if (typeof showToast === 'function') showToast('Не получилось', result.data.message, 'error');
    return;
  }

  const qr = document.getElementById('twofaQr');
  const secret = document.getElementById('twofaSecret');
  const setupBox = document.getElementById('twofaSetupBox');
  const qrBox = document.getElementById('twofaQrBox');

  if (qr) qr.src = result.data.qr || '';
  if (secret) secret.textContent = result.data.secret || '';
  if (setupBox) setupBox.classList.add('hidden');
  if (qrBox) qrBox.classList.remove('hidden');

  const code = document.getElementById('twofaCode');
  if (code) {
    code.value = '';
    code.focus();
  }
}

/** Шаг 2: первый код → защита включается, показываем резервные коды. */
async function twofaConfirmSetup() {
  if (twofaSaving) return;

  const codeInput = document.getElementById('twofaCode');
  const code = codeInput ? codeInput.value.trim() : '';

  if (!code) {
    if (typeof showToast === 'function') showToast('Нужен код', 'Введите шесть цифр из приложения', 'error');
    return;
  }

  twofaSaving = true;
  const result = await apiTwoFactorVerify(code);
  twofaSaving = false;

  if (!result.ok) {
    if (typeof showToast === 'function') showToast('Код не подошёл', result.data.message, 'error');
    if (codeInput) {
      codeInput.value = '';
      codeInput.focus();
    }
    return;
  }

  // Включение защиты гасит старые сессии — забираем свежий токен,
  // иначе это устройство выкинуло бы себя само
  if (result.data.token && typeof apiSaveToken === 'function') apiSaveToken(result.data.token);

  twofaShowRecoveryCodes(result.data.recoveryCodes || []);
}

/** Показывает резервные коды — единственный раз в открытом виде. */
function twofaShowRecoveryCodes(codes) {
  const qrBox = document.getElementById('twofaQrBox');
  const recoveryBox = document.getElementById('twofaRecoveryBox');
  const list = document.getElementById('twofaRecoveryList');

  if (qrBox) qrBox.classList.add('hidden');
  if (list) list.textContent = codes.join('\n');
  if (recoveryBox) recoveryBox.classList.remove('hidden');

  twofaPendingCodes = codes.slice();
}

let twofaPendingCodes = [];

/** Копирует резервные коды в буфер обмена. */
async function twofaCopyRecovery() {
  const text = twofaPendingCodes.join('\n');

  try {
    await navigator.clipboard.writeText(text);
    if (typeof showToast === 'function') showToast('Скопировано', 'Коды в буфере обмена — сохраните их', 'success');
  } catch (error) {
    if (typeof showToast === 'function') showToast('Не получилось скопировать', 'Выделите коды и скопируйте вручную', 'error');
  }
}

/** Завершение настройки: обновляем статус. */
function twofaFinishSetup() {
  twofaPendingCodes = [];

  const recoveryBox = document.getElementById('twofaRecoveryBox');
  if (recoveryBox) recoveryBox.classList.add('hidden');

  twofaRenderSettings();
}

/** Выключение: пароль + код. */
async function twofaConfirmDisable() {
  if (twofaSaving) return;

  const passwordInput = document.getElementById('twofaDisablePassword');
  const codeInput = document.getElementById('twofaDisableCode');
  const password = passwordInput ? passwordInput.value : '';
  const code = codeInput ? codeInput.value.trim() : '';

  if (!code) {
    if (typeof showToast === 'function') showToast('Нужен код', 'Введите код из приложения или резервный код', 'error');
    return;
  }

  twofaSaving = true;
  const result = await apiTwoFactorDisable(password, code);
  twofaSaving = false;

  if (!result.ok) {
    if (typeof showToast === 'function') showToast('Не получилось', result.data.message, 'error');
    return;
  }

  if (result.data.token && typeof apiSaveToken === 'function') apiSaveToken(result.data.token);

  if (passwordInput) passwordInput.value = '';
  if (codeInput) codeInput.value = '';

  const disableBox = document.getElementById('twofaDisableBox');
  if (disableBox) disableBox.classList.add('hidden');

  if (typeof showToast === 'function') showToast('Защита выключена', 'Вход снова в один шаг', 'info');

  twofaRenderSettings();
}

/* ---------- Запуск ---------- */

document.addEventListener('DOMContentLoaded', () => {
  // На странице входа мог остаться challenge после Google
  try {
    const stored = sessionStorage.getItem('anilingo_2fa_challenge') || '';
    sessionStorage.removeItem('anilingo_2fa_challenge');

    if (stored && typeof isAuthorized === 'function' && !isAuthorized()) {
      twofaShowLogin(stored);
    }
  } catch (error) {
    // приватный режим — просто не восстанавливаем окно
  }
});
