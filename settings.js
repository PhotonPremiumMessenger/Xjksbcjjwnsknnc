/* ============================================================
   settings.js — страница настроек
   SETTINGS_CONTENT хранит разметку каждой вкладки,
   showSettingsTab() отрисовывает её в правой части.
   ============================================================ */

'use strict';

/* ---------- Ключи localStorage ---------- */
const SETTINGS_KEY = 'settings';
const NICK_CHANGED_KEY = 'nickChangedAt';
const NICK_COOLDOWN_DAYS = 30;

/* ---------- Вспомогательные функции хранения ---------- */

/** Возвращает все сохранённые настройки объектом. */
function getSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}

/**
 * Сохраняет одну настройку по ключу вида 'sound.volume'.
 *
 * Пишем только в localStorage: это мгновенный кэш. Если
 * пользователь вошёл и сервер доступен, изменение само уйдёт
 * на сервер — запись в ключ settings перехватывает js/sync.js.
 */
function setSettingValue(key, value) {
  const settings = getSettings();
  settings[key] = value;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/** Читает настройку, если её нет — возвращает fallback. */
function getSettingValue(key, fallback) {
  const settings = getSettings();
  return Object.prototype.hasOwnProperty.call(settings, key) ? settings[key] : fallback;
}

/* ---------- Разметка вкладок ---------- */

/**
 * Контент для каждой вкладки.
 * Каждая запись: { title, description, html }.
 * В html используются [data-setting] — любое изменение поля сразу
 * пишется в настройки (bindLiveSettings), кнопок «Сохранить» нет.
 */
const SETTINGS_CONTENT = {
  /* ---------- Аккаунт ---------- */
  account: {
    title: 'Аккаунт',
    description: 'Пароль, почта, ник и привязка аккаунтов. Изменения применяются сразу.',
    html: `
      <div class="settings-group">
        <h4>Смена пароля</h4>
        <div class="form-grid">
          <div class="field full">
            <label for="oldPassword">Текущий пароль</label>
            <input class="input" type="password" id="oldPassword" placeholder="Введите старый пароль" autocomplete="current-password">
          </div>
          <div class="field">
            <label for="newPassword">Новый пароль</label>
            <input class="input" type="password" id="newPassword" placeholder="Минимум 10 символов" autocomplete="new-password">
          </div>
          <div class="field">
            <label for="repeatPassword">Повторите пароль</label>
            <input class="input" type="password" id="repeatPassword" placeholder="Ещё раз новый пароль" autocomplete="new-password">
          </div>
        </div>
        <button class="btn btn-primary btn-small" data-action="changePassword">Изменить пароль</button>

      <div class="settings-group">
        <h4>Перенос прогресса</h4>
        <p class="custom-hint">Один файл со всем: опыт, уроки, слова, достижения, покупки, друзья и оформление.
           Пригодится при смене браузера или компьютера.</p>

        <div class="backup-actions">
          <button class="btn btn-primary btn-small" data-action="exportProgress">Скачать прогресс</button>
          <label class="btn btn-outline btn-small file-btn">
            Загрузить прогресс
            <input type="file" accept="application/json,.json" data-action="importProgressFile" data-pass="element" hidden>
          </label>
        </div>

        <p class="muted small" id="backupInfo"></p>

        <button class="btn btn-ghost btn-small backup-danger" data-action="resetProgress">Сбросить всё</button>
      </div>
      </div>

      <div class="settings-group">
        <h4>Смена почты</h4>
        <div class="notice">
          <span class="notice-icon">✉</span>
          <span>Код из 10 символов подтверждает новую почту. В демо-режиме письмо не отправляется — код покажется в уведомлении.</span>
        </div>
        <div class="form-grid">
          <div class="field full">
            <label for="newEmail">Новая почта</label>
            <input class="input" type="email" id="newEmail" placeholder="new@mail.ru" autocomplete="email">
          </div>
          <div class="field full">
            <label for="emailPassword">Текущий пароль</label>
            <input class="input" type="password" id="emailPassword" placeholder="Подтвердите паролем"
                   autocomplete="current-password">
            <div class="field-hint">Без пароля почту не сменить: иначе один украденный вход уводит аккаунт на чужой адрес</div>
          </div>
        </div>
        <button class="btn btn-outline btn-small" id="emailRequestBtn" data-action="changeEmailRequest">Отправить код</button>

        <div class="form-grid mt-16 hidden" id="emailConfirmBlock">
          <div class="field full">
            <label for="emailCode">Код из письма</label>
            <input class="input code-input" type="text" id="emailCode" maxlength="10" placeholder="XXXXXXXXXX" autocomplete="one-time-code">
            <div class="field-hint">10 символов, буквы автоматически станут заглавными</div>
          </div>
        </div>
        <button class="btn btn-primary btn-small mt-16 hidden" id="emailConfirmBtn" data-action="changeEmailConfirm">Подтвердить почту</button>
      </div>

      <div class="settings-group">
        <h4>Смена ника</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Ник в профиле</div>
            <div class="setting-desc">Сейчас: <b id="currentNickname">—</b>. Менять ник можно раз в 30 дней.</div>
          </div>
          <div class="setting-control">
            <span class="status-pill" id="nickCooldownPill">доступно</span>
          </div>
        </div>
        <div class="form-grid">
          <div class="field full">
            <label for="newNickname">Новый ник</label>
            <input class="input" type="text" id="newNickname" maxlength="20" placeholder="3–20 символов">
            <div class="field-hint">Буквы, цифры, дефис и подчёркивание. Без пробелов.</div>
          </div>
        </div>
        <button class="btn btn-primary btn-small" id="nicknameBtn" data-action="changeNickname">Сменить ник</button>
      </div>

      <div class="settings-group">
        <h4>Привязка аккаунтов</h4>
        <div class="link-row">
          <div class="link-icon"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.9 4.3 2.9 11.5c-.9.3-.9 1.5 0 1.8l4.6 1.6 1.7 5.3c.3.9 1.4 1 1.9.3l2.4-2.7 4.4 3.2c.8.6 1.9.1 2.1-.8l3-14.3c.2-1-.8-1.9-1.8-1.5ZM9.5 14.3l8.1-5.6-6.5 6.7-.2 3-1.4-4.1Z"/></svg></div>
          <div class="link-info">
            <b>Telegram</b>
            <span>Коды входа, сообщения о новых устройствах и новости канала</span>
          </div>
          <span class="status-pill" id="linkTelegramPill">не привязан</span>
          <button class="btn btn-outline btn-small" id="linkTelegramBtn" data-action="connectTelegram">Привязать</button>
        </div>

        <div class="setting-row hidden" id="tgAlertsRow">
          <div class="setting-info">
            <div class="setting-name">Сообщать о входах</div>
            <div class="setting-desc">IP, устройство и время каждого входа в аккаунт</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" id="tgAlertsSwitch" data-action="toggleTelegramAlerts" data-pass="checked">
              <span class="track"></span>
            </label>
          </div>
        </div>

        <p class="custom-hint" id="tgHint">
          Бот <b>@AniLingoBot</b> пришлёт подтверждение и предупреждения о входах.
        </p>
      </div>

      <div class="settings-group">
        <h4>Техподдержка</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Чат с поддержкой</div>
            <div class="setting-desc">Бот ответит на частый вопрос сразу, а если не справится — подключится оператор</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-outline btn-small" type="button" data-support-open>Открыть чат</button>
          </div>
        </div>
        <p class="custom-hint">
          То же самое в Telegram: <a href="https://t.me/AniLingo_Helper_Bot" target="_blank" rel="noopener">@AniLingo_Helper_Bot</a>
        </p>
      </div>

      <div class="settings-group">
        <h4>Безопасность и данные</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Двухфакторная защита</div>
            <div class="setting-desc" id="twofaStatusText">Проверяем состояние…</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-outline btn-small" id="twofaToggleBtn" data-action="twofaToggle" disabled>Включить</button>
          </div>
        </div>

        <div class="hidden" id="twofaSetupBox">
          <div class="notice">
            <span class="notice-icon">🔐</span>
            <span>Нужен пароль от аккаунта: так защиту не включит тот, кто просто открыл вашу вкладку.</span>
          </div>
          <div class="field">
            <label for="twofaPassword">Пароль от аккаунта</label>
            <input class="input" type="password" id="twofaPassword" placeholder="Текущий пароль" autocomplete="current-password">
            <div class="field-hint">У аккаунта из Google пароля может не быть — тогда оставьте пустым</div>
          </div>
          <button class="btn btn-primary btn-small" data-action="twofaStartSetup">Продолжить</button>
        </div>

        <div class="hidden" id="twofaQrBox">
          <p class="custom-hint">Откройте Google Authenticator, Aegis, 1Password или другое приложение
             и отсканируйте код. Не сканируется — введите секрет вручную.</p>
          <img id="twofaQr" alt="QR-код для приложения-аутентификатора" width="220" height="220">
          <p class="custom-hint">Секрет: <code id="twofaSecret"></code></p>
          <div class="field">
            <label for="twofaCode">Код из приложения</label>
            <input class="input code-input" type="text" id="twofaCode" maxlength="6" inputmode="numeric"
                   placeholder="123456" autocomplete="one-time-code">
            <div class="field-hint">Шесть цифр, которые приложение показывает сейчас</div>
          </div>
          <button class="btn btn-primary btn-small" data-action="twofaConfirmSetup">Включить защиту</button>
        </div>

        <div class="hidden" id="twofaRecoveryBox">
          <div class="notice">
            <span class="notice-icon">🗝</span>
            <span>Восемь резервных кодов. Каждый срабатывает один раз и заменяет телефон при входе.
               Сохраните их — больше они не покажутся.</span>
          </div>
          <pre id="twofaRecoveryList" class="twofa-codes"></pre>
          <div class="backup-actions">
            <button class="btn btn-outline btn-small" data-action="twofaCopyRecovery">Скопировать</button>
            <button class="btn btn-primary btn-small" data-action="twofaFinishSetup">Я сохранил коды</button>
          </div>
        </div>

        <div class="hidden" id="twofaDisableBox">
          <div class="field">
            <label for="twofaDisablePassword">Пароль от аккаунта</label>
            <input class="input" type="password" id="twofaDisablePassword" autocomplete="current-password">
          </div>
          <div class="field">
            <label for="twofaDisableCode">Код из приложения или резервный код</label>
            <input class="input" type="text" id="twofaDisableCode" maxlength="11" autocomplete="one-time-code">
          </div>
          <button class="btn btn-danger-outline btn-small" data-action="twofaConfirmDisable">Выключить защиту</button>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Вход по коду из Telegram <span class="status-pill">скоро</span></div>
            <div class="setting-desc">Второй фактор без приложения: код придёт в бота. Уже готовим — включится после проверки</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-action="telegramLoginStub" data-pass="checked">
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name" style="color:#F87171">Удалить аккаунт</div>
            <div class="setting-desc">Безвозвратно: прогресс, достижения и друзья будут потеряны</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-danger-outline btn-small" data-action="deleteAccount">Удалить</button>
          </div>
        </div>
      </div>
    `
  },

  /* ---------- Звук ---------- */
  sound: {
    title: 'Звук',
    description: 'Громкость и звуки интерфейса. Всё применяется сразу — кнопок сохранения нет.',
    html: `
      <div class="settings-group">
        <h4>Проверка</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Проверить звук</div>
            <div class="setting-desc">Короткая гамма с текущей громкостью</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-outline btn-small" data-action="testSound">Прослушать</button>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Общая громкость</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Громкость</div>
            <div class="setting-desc">Применяется ко всем звукам сайта</div>
          </div>
          <div class="setting-control">
            <div class="range-row" style="width:260px">
              <input class="range" type="range" min="0" max="100" value="70"
                     data-setting="sound.volume" data-action="updateRangeValue" data-pass="element">
              <span class="range-value">70%</span>
            </div>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Фоновая музыка</div>
            <div class="setting-desc">Спокойный лоу-фай во время уроков</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="sound.music">
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Голос озвучки</div>
            <div class="setting-desc">Нанами читает японский, Светлана — русский. Скорость настраивается</div>
          </div>
        </div>
        <div class="voice-picker-wrap" id="voicePicker"></div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Ромадзи под японским</div>
            <div class="setting-desc">Показывать латинскую транскрипцию под словами и фразами</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" checked data-action="setRomajiOn" data-pass="checked">
              <span class="track"></span>
            </label>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Громкость музыки</div>
            <div class="setting-desc">Отдельный уровень для фоновой музыки</div>
          </div>
          <div class="setting-control">
            <div class="range-row" style="width:260px">
              <input class="range" type="range" min="0" max="100" value="40"
                     data-setting="sound.musicVolume" data-action="updateRangeValue" data-pass="element">
              <span class="range-value">40%</span>
            </div>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Своя музыка</h4>
        <p class="settings-note">Плейлист до 24 треков по 5 МБ. Файлы хранятся в IndexedDB этого браузера, а плеер в правом нижнем углу играет их на всех страницах.</p>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Плейлист</div>
            <div class="setting-desc" id="customMusicState">Плейлист пуст — добавь первый трек</div>
          </div>
          <div class="setting-control">
            <div class="btn-row">
              <label class="btn btn-outline btn-small file-btn">
                Добавить трек
                <input type="file" accept="audio/*" data-action="pickCustomMusic" data-pass="element" hidden>
              </label>
              <button class="btn btn-ghost btn-small" type="button" data-action="playCustomMusic">Играть</button>
              <button class="btn btn-ghost btn-small" type="button" data-action="stopCustomMusic">Пауза</button>
              <button class="btn btn-ghost btn-small" type="button" data-action="music-dock">Плеер</button>
            </div>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Управление</div>
            <div class="setting-desc">Пауза, перемотка, следующий трек, громкость и сворачивание — всё в окошке плеера</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-ghost btn-small" type="button" data-action="clearCustomMusic">Убрать текущий</button>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Эффекты</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Звуки кнопок</div>
            <div class="setting-desc">Короткий щелчок при нажатии</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="sound.buttons" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Звук уведомлений</div>
            <div class="setting-desc">Toast-уведомления и достижения</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="sound.notifications" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Звук перевода</div>
            <div class="setting-desc">Мягкий сигнал при появлении перевода фразы</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="sound.translate" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
      </div>
    `
  },

  /* ---------- Интерфейс ---------- */
  interface: {
    title: 'Интерфейс',
    description: 'Внешний вид сайта: язык, тема, фон и размер шрифта.',
    html: `
      <div class="settings-group">
        <h4>Тема по времени суток</h4>
        <div id="autoThemeSwitch"></div>
      </div>

      <div class="settings-group">
        <h4>Основное</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Язык интерфейса</div>
            <div class="setting-desc">Переводит меню, подвал и основные кнопки. Уроки остаются на русском</div>
          </div>
          <div class="setting-control">
            <select class="select" data-setting="interface.language">
              <option value="ru">Русский</option>
              <option value="en">English</option>
              <option value="ja">日本語</option>
            </select>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Светлая тема</div>
            <div class="setting-desc">Дневное оформление вместо тёмного</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" id="lightThemeSwitch" data-action="toggleLightTheme" data-pass="element">
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Тема оформления</div>
            <div class="setting-desc">Стандарт — графит, Сакура — розовая, Светлая — дневная</div>
          </div>
          <div class="setting-control">
            <select class="select" data-setting="interface.theme" data-action="applyInterfaceSetting" data-arg="theme" data-pass="arg,value">
              <option value="default">Стандарт</option>
              <option value="sakura">Сакура</option>
              <option value="light">Светлая</option>
            </select>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Фон</div>
            <div class="setting-desc">Изображение за контентом сайта</div>
          </div>
          <div class="setting-control">
            <select class="select" data-setting="interface.background" data-action="applyInterfaceSetting" data-arg="background" data-pass="arg,value">
              <option value="city">Ночной город</option>
              <option value="torii">Тории</option>
              <option value="plain">Без изображения</option>
            </select>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Плавность</h4>
        <p class="settings-note">
          На телефоне сайт сам включает облегчённый режим: гасятся бесконечные
          анимации и размытие стекла. Здесь это можно включить и на компьютере.
        </p>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Лёгкая графика</div>
            <div class="setting-desc">Больше плавности, меньше эффектов. Отключает блики, размытие и часть анимаций</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" id="lightGraphicsSwitch" data-action="toggleLightGraphics" data-pass="element">
              <span class="track"></span>
            </label>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Учёба</h4>
        <p class="settings-note">Сколько времени в день готов заниматься. От темпа зависит объём карточек в уроке.</p>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Темп учёбы</div>
            <div class="setting-desc">От 5 до 30 минут в день. Карточек на урок: темп / 5</div>
          </div>
          <div class="setting-control">
            <div class="range-row" style="width:260px">
              <input class="range" type="range" min="5" max="30" step="5" value="15" id="studyPaceRange"
                     data-setting="study.pace"
                     data-action="updatePaceValue" data-pass="value"
                     data-action="setStudyPace" data-pass="value"
                     aria-label="Темп учёбы в минутах">
              <span class="range-value" id="studyPaceValue">15 мин</span>
            </div>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Свой фон</h4>
        <p class="settings-note">Картинка до 5 МБ или видео до 10 МБ. Файл остаётся в этом браузере и никуда не отправляется.</p>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Фон страницы</div>
            <div class="setting-desc" id="customBgState">Сейчас стандартный фон сайта</div>
          </div>
          <div class="setting-control">
            <div class="btn-row">
              <label class="btn btn-outline btn-small file-btn">
                Картинка
                <input type="file" accept="image/*" data-action="pickCustomBackground" data-pass="element" hidden>
              </label>
              <label class="btn btn-outline btn-small file-btn">
                Видео
                <input type="file" accept="video/mp4,video/webm,video/*" data-action="pickCustomBackground" data-pass="element" hidden>
              </label>
              <button class="btn btn-ghost btn-small" type="button" data-action="clearCustomBackground">Убрать</button>
            </div>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Затемнение фона</div>
            <div class="setting-desc">Кастомизация фона: чтобы текст читался на любой картинке или видео</div>
          </div>
          <div class="setting-control">
            <div class="range-row" style="width:200px">
              <input class="range" type="range" min="0" max="90" step="5" value="35" id="bgDimRange"
                     data-action="setBackgroundDim" data-pass="value">
              <span class="range-value" id="bgDimValue">35%</span>
            </div>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Размытие фона</div>
            <div class="setting-desc">0 — картинка чёткая, 20 px — мягкое свечение</div>
          </div>
          <div class="setting-control">
            <div class="range-row" style="width:200px">
              <input class="range" type="range" min="0" max="20" step="1" value="0" id="bgBlurRange"
                     data-action="setBackgroundBlur" data-pass="value">
              <span class="range-value" id="bgBlurValue">0px</span>
            </div>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Помощь</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Пройти тур заново</div>
            <div class="setting-desc">Пять шагов с подсветкой: меню, дизайн, каталог и подвал</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-outline btn-small" data-action="restartTour">Запустить</button>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Читаемость</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Размер шрифта</div>
            <div class="setting-desc">Базовый размер текста на страницах</div>
          </div>
          <div class="setting-control">
            <div class="range-row" style="width:260px">
              <input class="range" type="range" min="13" max="19" step="1" value="15"
                     data-setting="interface.fontSize"
                     data-action="updateRangeValue" data-arg="px" data-pass="element,arg" data-action="applyInterfaceSetting" data-arg="fontSize" data-pass="arg,value">
              <span class="range-value">15px</span>
            </div>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Анимации</div>
            <div class="setting-desc">Плавные переходы, свечения и появление блоков</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="interface.animations" checked
                     data-action="applyInterfaceSetting" data-arg="animations" data-pass="arg,checked">
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Компактный режим</div>
            <div class="setting-desc">Меньше отступов — больше контента на экране</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="interface.compact"
                     data-action="applyInterfaceSetting" data-arg="compact" data-pass="arg,checked">
              <span class="track"></span>
            </label>
          </div>
        </div>
      </div>
    `
  },

  /* ---------- Уведомления ---------- */
  level: {
    title: 'Уровень японского',
    description: 'Выбери цель по JLPT — уроки, тесты, словарь и аниме подстроятся под неё.',
    html: `
      <div class="settings-group">
        <h4>Мой уровень</h4>
        <div class="jlpt-switcher" data-jlpt-switcher style="margin-bottom:6px"></div>
        <p class="custom-hint">Сейчас выбран: <b data-jlpt-label>Все уровни</b>. Настройка сохраняется в аккаунте и в этом браузере.</p>
      </div>

      <div class="settings-group">
        <h4>Прогресс по уровням</h4>
        <div class="jlpt-progress" id="jlptProgress"></div>
      </div>

      <div class="settings-group">
        <h4>Что фильтруется</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Уроки и тесты</div>
            <div class="setting-desc">Показываются только задания выбранного уровня</div>
          </div>
          <div class="setting-control"><span class="small muted">автоматически</span></div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Словарь и аниме</div>
            <div class="setting-desc">Список сокращается до слов и тайтлов уровня</div>
          </div>
          <div class="setting-control"><span class="small muted">автоматически</span></div>
        </div>
      </div>
    `
  },

  notifications: {
    title: 'Уведомления',
    description: 'Что и когда присылать. Фильтр работает сразу и на уведомления в колокольчике, и на всплывашки.',
    html: `
      <div class="settings-group">
        <h4>События</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Новые уроки</div>
            <div class="setting-desc">Когда открывается новый разбор фраз</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="notify.lessons" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Новые аниме</div>
            <div class="setting-desc">Каталог обновился — стоит заглянуть</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="notify.anime" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Друзья</div>
            <div class="setting-desc">Заявки в друзья и сообщения</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="notify.friends" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Достижения</div>
            <div class="setting-desc">Новые ачивки и уровни</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="notify.achievements" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Напоминания</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Дейли-напоминание</div>
            <div class="setting-desc">Мягкий пинг, если сегодня не было практики</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="notify.daily" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Время напоминания</div>
            <div class="setting-desc">Когда присылать дейли-пинг</div>
          </div>
          <div class="setting-control">
            <select class="select" data-setting="notify.dailyTime">
              <option value="09:00">09:00</option>
              <option value="12:00">12:00</option>
              <option value="18:00" selected>18:00</option>
              <option value="21:00">21:00</option>
            </select>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Email-рассылка</div>
            <div class="setting-desc">Дайджест новых разборов раз в неделю</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="notify.email">
              <span class="track"></span>
            </label>
          </div>
        </div>
      </div>
    `
  },

  /* ---------- Лаунчер ---------- */
  launcher: {
    title: 'Лаунчер',
    description: 'Публичный профиль работает уже сейчас. Прокси и DNS — только для будущего десктоп-клиента.',
    html: `
      <div class="notice">
        <span class="notice-icon">⚙</span>
        <span>Прокси и DNS без отдельного приложения не применить — браузер этого не разрешает.
          Значения сохраняются и подхватятся в десктоп-клиенте.</span>
      </div>
      <div class="settings-group">
        <h4>Профиль</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Публичный профиль</div>
            <div class="setting-desc">Ссылка profile.html?user=ник открывает твой профиль. Выключишь — увидишь «профиль закрыт»</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="launcher.publicProfile" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Сеть</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Прокси</div>
            <div class="setting-desc">Адрес прокси-сервера, если провайдер блокирует запросы</div>
          </div>
          <div class="setting-control">
            <input class="input" type="text" placeholder="http://127.0.0.1:1080" data-setting="launcher.proxy">
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">DNS</div>
            <div class="setting-desc">Сервер имён для подключения к урокам</div>
          </div>
          <div class="setting-control">
            <select class="select" data-setting="launcher.dns">
              <option value="auto">Автоматически</option>
              <option value="google">Google (8.8.8.8)</option>
              <option value="cloudflare">Cloudflare (1.1.1.1)</option>
              <option value="custom">Свой</option>
            </select>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Проверка соединения</div>
            <div class="setting-desc">Пинг до сервера AniLingo</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-ghost btn-small" data-action="checkConnection">Проверить</button>
          </div>
        </div>
      </div>
    `
  },

  /* ---------- Фишки ---------- */
  features: {
    title: 'Фишки',
    description: 'Перевод, транскрипция, пасхалки и оформление аватара.',
    html: `
      <div class="settings-group">
        <h4>Перевод</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Стиль перевода</div>
            <div class="setting-desc">Как показывать перевод при выделении текста</div>
          </div>
          <div class="setting-control">
            <select class="select" data-setting="features.translateStyle">
              <option value="popup">Попап рядом с текстом</option>
              <option value="panel">Панель справа</option>
              <option value="inline">Под строкой</option>
            </select>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Транскрипция</div>
            <div class="setting-desc">Ромадзи и подсказки по чтению</div>
          </div>
          <div class="setting-control">
            <select class="select" data-setting="features.transcription">
              <option value="romaji">Ромадзи</option>
              <option value="kana">Кана (фуригана)</option>
              <option value="off">Не показывать</option>
            </select>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <h4>Атмосфера</h4>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Пасхалки</div>
            <div class="setting-desc">Секретные фразы и отсылки на страницах</div>
          </div>
          <div class="setting-control">
            <label class="switch">
              <input type="checkbox" data-setting="features.easterEggs" checked>
              <span class="track"></span>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">Уровень сакуры</div>
            <div class="setting-desc">Сколько лепестков падает на странице</div>
          </div>
          <div class="setting-control">
            <div class="range-row" style="width:260px">
              <input class="range" type="range" min="0" max="100" step="5" value="40"
                     data-setting="features.sakuraLevel"
                     data-action="updateRangeValue" data-arg="%" data-pass="element,arg" data-action="applyInterfaceSetting" data-arg="sakura" data-pass="arg,value">
              <span class="range-value">40%</span>
            </div>
          </div>
        </div>
      </div>
    `
  }
};

/* ---------- Отрисовка вкладки ---------- */

/**
 * Показывает нужную вкладку настроек.
 *
 * @param {string} tabId — ключ из SETTINGS_CONTENT
 * @param {HTMLElement} buttonElement — нажатая кнопка меню
 */
function showSettingsTab(tabId, buttonElement) {
  const content = SETTINGS_CONTENT[tabId];
  const container = document.getElementById('settingsContent');
  if (!content || !container) return;

  // Подсвечиваем активный пункт меню
  document.querySelectorAll('.menu-item').forEach(item => item.classList.remove('active'));
  if (buttonElement) {
    buttonElement.classList.add('active');
  } else {
    const item = document.querySelector('.menu-item[data-tab="' + tabId + '"]');
    if (item) item.classList.add('active');
  }

  container.innerHTML = `
    <div class="settings-head">
      <div>
        <h2>${content.title}</h2>
        <p>${content.description}</p>
      </div>
    </div>
    <div class="settings-body">${content.html}</div>
  `;

  // Запоминаем открытую вкладку, чтобы вернуться к ней после перезагрузки
  localStorage.setItem('settingsTab', tabId);
  // Меняем только хэш — так безопасно даже при открытии через file://
  history.replaceState(null, '', '#' + tabId);

  restoreSettingsValues(container);
  bindLiveSettings(container);
  bindSettingsTab(tabId);

  // Дополнительные виджеты, которым нужен готовый DOM
  if (typeof renderCustomizationState === 'function') renderCustomizationState();
  if (typeof refreshPlayerLabels === 'function') refreshPlayerLabels();
  if (typeof renderVoicePicker === 'function') renderVoicePicker();
  if (typeof renderJLPTSwitchers === 'function') renderJLPTSwitchers();
  if (typeof renderAutoThemeSwitch === 'function') renderAutoThemeSwitch();
  if (tabId === 'interface') syncLightGraphicsSwitch();
  if (typeof renderJLPTProgress === 'function') renderJLPTProgress();

  const romajiSwitch = container.querySelector('input[data-action="setRomajiOn"]');
  if (romajiSwitch && typeof isRomajiOn === 'function') romajiSwitch.checked = isRomajiOn();

  // Окошко снизу держим в курсе, какой раздел открыт
  syncSettingsSheet(tabId);
}

/* ---------- Разделы настроек: окошко снизу ---------- */

/**
 * Окошко с разделами настроек. На компьютере меню и так стоит
 * слева, поэтому там оно не открывается. На телефоне это
 * выезжающая снизу панель: выбрать раздел, потянуть вниз или
 * нажать «Закрыть».
 */
function buildSettingsSheet() {
  const list = document.getElementById('settingsSheetList');
  if (!list || list.dataset.built === '1') return;

  list.dataset.built = '1';

  // Тап по затемнению закрывает окошко, как обычное модальное окно
  const overlay = document.getElementById('settingsSheet');
  if (overlay) {
    overlay.addEventListener('click', event => {
      if (event.target === overlay) closeSettingsSheet();
    });
  }

  // Пункты берём из настоящего меню — разметка и иконки те же
  document.querySelectorAll('.settings-menu .menu-item').forEach(source => {
    const item = document.createElement(source.tagName === 'A' ? 'a' : 'button');

    if (source.tagName === 'A') {
      item.href = source.getAttribute('href');
      item.className = 'sheet-item sheet-link';
      item.innerHTML = source.innerHTML;
      list.appendChild(item);
      return;
    }

    item.type = 'button';
    item.className = 'sheet-item';
    item.dataset.tab = source.dataset.tab;

    // Бейдж «скоро» оставляем, а подпись берём из живого меню
    item.innerHTML = source.innerHTML;

    item.addEventListener('click', () => {
      const original = document.querySelector('.settings-menu .menu-item[data-tab="' + source.dataset.tab + '"]');
      showSettingsTab(source.dataset.tab, original || null);
      closeSettingsSheet();
    });

    list.appendChild(item);
  });
}

/** Подсвечивает текущий раздел в окошке и подписывает кнопку. */
function syncSettingsSheet(tabId) {
  document.querySelectorAll('.settings-sheet .sheet-item[data-tab]').forEach(item => {
    item.classList.toggle('active', item.dataset.tab === tabId);
  });

  const label = document.getElementById('settingsPickerLabel');
  if (!label) return;

  const source = document.querySelector('.settings-menu .menu-item[data-tab="' + tabId + '"]');
  if (!source) return;

  // Имя раздела без бейджа «скоро»
  const copy = source.cloneNode(true);
  copy.querySelectorAll('.menu-badge').forEach(badge => badge.remove());
  label.textContent = copy.textContent.trim();
}

/** Открывает окошко. */
function openSettingsSheet() {
  if (window.innerWidth > 900) return;

  const overlay = document.getElementById('settingsSheet');
  if (!overlay) return;

  buildSettingsSheet();

  const active = document.querySelector('.settings-menu .menu-item.active');
  if (active) syncSettingsSheet(active.dataset.tab);

  overlay.classList.add('open');
  document.documentElement.classList.add('settings-sheet-open');
  bindSettingsSheetSwipe();

  const picker = document.getElementById('settingsPicker');
  if (picker) picker.setAttribute('aria-expanded', 'true');

  const current = overlay.querySelector('.sheet-item.active') || overlay.querySelector('.sheet-item');
  if (current) window.setTimeout(() => current.focus({ preventScroll: true }), 320);
}

/** Закрывает окошко. */
function closeSettingsSheet() {
  const overlay = document.getElementById('settingsSheet');
  if (!overlay || !overlay.classList.contains('open')) return;

  overlay.classList.remove('open');
  document.documentElement.classList.remove('settings-sheet-open');

  const picker = document.getElementById('settingsPicker');
  if (picker) {
    picker.setAttribute('aria-expanded', 'false');
    picker.focus({ preventScroll: true });
  }
}

/**
 * Свайп: тянем панель вниз за ручку или за шапку.
 * Список внутри прокручивается как обычно.
 */
function bindSettingsSheetSwipe() {
  const sheet = document.querySelector('.settings-sheet');
  const head = document.getElementById('settingsSheetHead');
  if (!sheet || !head || sheet.dataset.swipe === '1') return;

  sheet.dataset.swipe = '1';

  let startY = 0;
  let delta = 0;
  let dragging = false;

  const onDown = event => {
    if (event.button !== 0) return;

    dragging = true;
    startY = event.clientY;
    delta = 0;
    sheet.style.transition = 'none';
  };

  const onMove = event => {
    if (!dragging) return;

    delta = Math.max(0, event.clientY - startY);
    sheet.style.transform = 'translateY(' + delta + 'px)';
  };

  const onUp = () => {
    if (!dragging) return;

    dragging = false;
    sheet.style.transition = '';
    sheet.style.transform = '';

    // Потянули достаточно далеко — закрываем
    if (delta > 80) closeSettingsSheet();
    delta = 0;
  };

  head.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

// Escape и поворот экрана закрывают окошко
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeSettingsSheet();
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 900) closeSettingsSheet();
});

/** Рисует палитру акцентов. */
function renderAccentGrid() {
  const grid = document.getElementById('accentGrid');
  if (!grid) return;

  const presets = window.ACCENT_PRESETS || [];

  grid.innerHTML = presets.map(item => `
    <button class="accent-swatch" type="button" data-accent-id="${item.id}"
            style="--swatch-color:hsl(${item.hue} ${item.sat}% ${item.light}%)"
            data-action="setAccentPreset" data-arg="${item.id}" data-pass="arg"
            title="${item.name}" aria-label="Цвет: ${item.name}">
      <span class="accent-check" aria-hidden="true">✓</span>
    </button>
  `).join('');
}

/** Ставит ползунки фона на сохранённые значения. */
function syncBackgroundControls() {
  const dim = Number(localStorage.getItem('anilingo_bg_dim') || 35);
  const blur = Number(localStorage.getItem('anilingo_bg_blur') || 0);

  const dimRange = document.getElementById('bgDimRange');
  const blurRange = document.getElementById('bgBlurRange');

  if (dimRange) dimRange.value = String(Number.isFinite(dim) ? dim : 35);
  if (blurRange) blurRange.value = String(Number.isFinite(blur) ? blur : 0);

  if (typeof updateCustomLabels === 'function') updateCustomLabels();
}

/** Подставляет сохранённые значения в поля активной вкладки. */
function restoreSettingsValues(container) {
  const settings = getSettings();

  container.querySelectorAll('[data-setting]').forEach(input => {
    const key = input.dataset.setting;
    if (!Object.prototype.hasOwnProperty.call(settings, key)) return;

    if (input.type === 'checkbox') {
      input.checked = Boolean(settings[key]);
    } else {
      input.value = settings[key];
    }

    // Синхронизируем подпись у слайдера
    if (input.type === 'range') {
      const valueEl = input.closest('.range-row').querySelector('.range-value');
      if (valueEl) {
        const unit = input.dataset.setting === 'interface.fontSize' ? 'px' : '%';
        valueEl.textContent = input.value + unit;
      }
    }
  });

  // Специальные блоки вкладки «Аккаунт»
  if (container.querySelector('#currentNickname')) {
    fillAccountInfo();
    refreshSocialRows();
  }

  // Подписи кастомных списков берут значения из localStorage
  if (typeof syncCustomSelects === 'function') syncCustomSelects(container);
}

/**
 * Живое применение: любое изменение поля сразу пишется в localStorage
 * и применяется к странице, без кнопки «Сохранить».
 */
function bindLiveSettings(container) {
  if (container.dataset.liveBound === '1') return;
  container.dataset.liveBound = '1';

  container.addEventListener('change', event => {
    const input = event.target.closest('[data-setting]');
    if (!input) return;

    const key = input.dataset.setting;
    const value = input.type === 'checkbox' ? input.checked : input.value;

    setSettingValue(key, value);

    if (typeof applyStoredSettings === 'function') applyStoredSettings();
    if (typeof applyAllPreferences === 'function') applyAllPreferences();
  });
}

/** Дополнительные обработчики конкретной вкладки. */
function bindSettingsTab(tabId) {
  // В разделе «Интерфейс» отражаем текущую тему в переключателе
  if (tabId === 'interface') {
    const lightSwitch = document.getElementById('lightThemeSwitch');
    if (lightSwitch) lightSwitch.checked = document.body.classList.contains('theme-light');

    renderAccentGrid();
    syncBackgroundControls();
    syncStudyPaceControl();

    if (typeof renderCustomizationState === 'function') renderCustomizationState();
    return;
  }

  if (tabId !== 'account') return;

  // Блок двухфакторной защиты спрашивает сервер при каждом входе
  // во вкладку: состояние могли изменить с другого устройства.
  //
  // Если js/twofa.js не загрузился (битый кеш, 404, старый service
  // worker), кнопка осталась бы навсегда неактивной — и человек
  // видел бы «кнопка не нажимается». Поэтому объясняем и даём
  // перезагрузку вместо мёртвой кнопки
  if (typeof twofaRenderSettings === 'function') {
    twofaRenderSettings();
  } else {
    const status = document.getElementById('twofaStatusText');
    const button = document.getElementById('twofaToggleBtn');

    if (status) status.textContent = 'Не загрузился модуль защиты — обновите страницу (Ctrl+F5)';
    if (button) {
      button.disabled = false;
      button.textContent = 'Обновить';
      button.dataset.mode = 'reload';
      button.onclick = () => window.location.reload();
    }
  }

  // Код подтверждения почты — автоматически в верхний регистр
  const emailCode = document.getElementById('emailCode');
  if (emailCode) {
    emailCode.addEventListener('input', () => {
      emailCode.value = emailCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    });
  }

  // Enter отправляет форму смены пароля
  ['oldPassword', 'newPassword', 'repeatPassword'].forEach(id => {
    const input = document.getElementById(id);
    if (input) input.addEventListener('keydown', e => {
      if (e.key === 'Enter') changePassword();
    });
  });
}

/** Заполняет ник и срок блокировки смены ника. */
function fillAccountInfo() {
  const user = getCurrentUser();
  const nickname = user ? user.username : 'Игрок';
  const nickEl = document.getElementById('currentNickname');
  if (nickEl) nickEl.textContent = nickname;

  const pill = document.getElementById('nickCooldownPill');
  const button = document.getElementById('nicknameBtn');
  const daysLeft = nicknameCooldownDays();

  if (pill) {
    pill.textContent = daysLeft > 0 ? 'ещё ' + daysLeft + ' дн.' : 'доступно';
    pill.classList.toggle('on', daysLeft === 0);
  }

  if (button) {
    button.disabled = daysLeft > 0;
    button.title = daysLeft > 0 ? 'Ник можно менять раз в 30 дней' : '';
  }
}

/**
 * Сколько дней осталось до следующей смены ника (0 — можно менять).
 *
 * Главный источник — сервер: он же проверяет срок при смене.
 * localStorage остаётся запасным вариантом для офлайн-режима,
 * когда аккаунт лежит только в браузере.
 */
function nicknameCooldownDays() {
  const user = getCurrentUser() || {};
  const fromServer = Date.parse(user.usernameChangedAt || '') || 0;
  const fromBrowser = Number(localStorage.getItem(NICK_CHANGED_KEY) || 0);
  const changedAt = Math.max(fromServer, fromBrowser);

  if (!changedAt) return 0;

  const passedDays = (Date.now() - changedAt) / (1000 * 60 * 60 * 24);
  const left = Math.ceil(NICK_COOLDOWN_DAYS - passedDays);
  return left > 0 ? left : 0;
}

/* ---------- Сохранение настроек ---------- */

/* ---------- Мгновенное применение настроек ---------- */

/**
 * Применяет настройку сразу после нажатия — кнопок «Сохранить» нет.
 * @param {string} kind — theme | background | fontSize | animations | compact | sakura
 * @param {*} value
 */
function applyInterfaceSetting(kind, value) {
  const map = {
    theme: 'interface.theme',
    background: 'interface.background',
    fontSize: 'interface.fontSize',
    animations: 'interface.animations',
    compact: 'interface.compact',
    sakura: 'features.sakuraLevel'
  };

  const key = map[kind];
  if (key) setSettingValue(key, value);

  // Тему ставим как ручной выбор: так авто-тема не перебьёт её при переходе
  if (kind === 'theme' && typeof setTheme === 'function') {
    setTheme(value, false, { source: 'user' });
    if (typeof showToast === 'function') {
      const names = { default: 'Стандартная', sakura: 'Сакура', light: 'Светлая' };
      showToast('Тема изменена', 'Включена тема «' + (names[value] || value) + '»', 'success', { duration: 2200 });
    }
    return;
  }

  if (typeof applyStoredSettings === 'function') applyStoredSettings();

  if (kind === 'sakura') {
    const level = Number(value);
    if (typeof setSakuraLevel === 'function') setSakuraLevel(level);
    showToast('Сакура', level === 0 ? 'Лепестки выключены' : 'Уровень сакуры: ' + level + '%', 'info');
  }
}

/** Обновляет подпись рядом со слайдером. */
/** Подпись ползунка темпа: «15 мин». */
function updatePaceValue(value) {
  const label = document.getElementById('studyPaceValue');
  if (label) label.textContent = value + ' мин';
}

/** Ставит ползунок темпа на сохранённое значение. */
function syncStudyPaceControl() {
  const input = document.getElementById('studyPaceRange');
  if (!input || typeof getStudyPace !== 'function') return;

  const pace = getStudyPace();
  input.value = String(pace);
  updatePaceValue(pace);
}

function updateRangeValue(input, unit = '%') {
  const valueEl = input.closest('.range-row');
  if (!valueEl) return;
  const label = valueEl.querySelector('.range-value');
  if (label) label.textContent = input.value + unit;
}

/* ---------- Привязка Telegram ---------- */

// Состояние привязки: заполняется с сервера при открытии вкладки
const telegramState = {
  ready: false,
  linked: false,
  bot: 'AniLingoBot',
  channel: 'https://t.me/AniLingo',
  alerts: { login: false, lessons: false },
  pollTimer: 0,
  pollLeft: 0
};

/** Запрос к /api/telegram с понятной ошибкой вместо падения. */
async function telegramRequest(path, options) {
  if (typeof apiRequest !== 'function') return { ok: false, message: 'API недоступен' };

  try {
    return await apiRequest('/api/telegram' + (path || ''), options || {});
  } catch (error) {
    return { ok: false, message: 'Сервер не ответил' };
  }
}

/** Обновляет строку привязки и подсказку под ней. */
function refreshTelegramRow() {
  const pill = document.getElementById('linkTelegramPill');
  const button = document.getElementById('linkTelegramBtn');
  const alertsRow = document.getElementById('tgAlertsRow');
  const alertsSwitch = document.getElementById('tgAlertsSwitch');
  const hint = document.getElementById('tgHint');

  const linked = telegramState.linked;

  if (pill) {
    pill.textContent = linked && telegramState.username
      ? '@' + telegramState.username
      : (linked ? 'привязан' : 'не привязан');
    pill.classList.toggle('is-on', linked);
  }

  if (button) button.textContent = linked ? 'Отвязать' : 'Привязать';
  if (alertsRow) alertsRow.classList.toggle('hidden', !linked);
  if (alertsSwitch) alertsSwitch.checked = Boolean(telegramState.alerts.login);

  if (hint) {
    hint.innerHTML = linked
      ? 'Уведомления приходят в Telegram. Отключить можно здесь или командой /stop в боте.'
      : 'Бот <b>@' + telegramState.bot + '</b> пришлёт подтверждение и предупреждения о входах.';
  }
}

/** Забирает состояние привязки с сервера. */
async function loadTelegramState() {
  const response = await telegramRequest('');

  if (!response || !response.ok || !response.data) {
    telegramState.ready = false;
    refreshTelegramRow();
    return telegramState;
  }

  telegramState.ready = Boolean(response.data.ready);
  telegramState.linked = Boolean(response.data.linked);
  telegramState.bot = response.data.botUsername || 'AniLingoBot';
  telegramState.channel = response.data.channel || telegramState.channel;
  telegramState.alerts = response.data.alerts || { login: false, lessons: false };
  telegramState.username = response.data.username || '';

  refreshTelegramRow();
  return telegramState;
}

/** Окно привязки: состояние, кнопки, ожидание подтверждения. */
function connectTelegram() {
  if (typeof isAuthorized === 'function' && !isAuthorized()) {
    showToast('Нужен аккаунт', 'Войдите, чтобы привязать Telegram', 'info');
    return;
  }

  const body = [
    '<div id="tgModalBody">' + telegramModalContent() + '</div>'
  ].join('');

  openSettingsModal('Telegram', body);

  // Кнопки работают через общий обработчик data-action:
  // отдельных слушателей не вешаем, иначе действие сработает дважды
  loadTelegramState().then(() => {
    const box = document.getElementById('tgModalBody');
    if (box) box.innerHTML = telegramModalContent();
  });
}

/** Содержимое окна в зависимости от состояния. */
function telegramModalContent() {
  if (!telegramState.ready) {
    return [
      '<p class="muted small">Бот ещё подключается к Telegram. Это занимает несколько секунд после обновления сервера.</p>',
      '<div class="btn-row mt-20">',
      '<a class="btn btn-outline" href="' + telegramState.channel + '" target="_blank" rel="noopener">Канал AniLingo</a>',
      '<button class="btn btn-ghost" data-action="closeSettingsModal">Закрыть</button>',
      '</div>'
    ].join('');
  }

  if (telegramState.linked) {
    return [
      '<div class="notice"><span class="notice-icon">✅</span>',
      '<span>Telegram привязан' + (telegramState.username ? ': <b>@' + telegramState.username + '</b>' : '') +
        '. Сообщения о входах приходят в бот.</span></div>',
      '<div class="btn-row mt-20">',
      '<button class="btn btn-danger-outline" data-action="unlinkTelegram">Отвязать</button>',
      '<button class="btn btn-outline" data-action="closeSettingsModal">Закрыть</button>',
      '</div>'
    ].join('');
  }

  return [
    '<p class="muted small">Нажмите «Привязать» — откроется чат с ботом <b>@' + telegramState.bot + '</b>.',
    'В нём достаточно нажать «Start»: код уже внутри ссылки.</p>',
    '<div class="notice mt-16"><span class="notice-icon">🛡</span>',
    '<span>После привязки бот будет сообщать о каждом входе: время, IP и устройство. ' +
    'Если вход не ваш — сразу меняйте пароль.</span></div>',
    '<div class="btn-row mt-20">',
    '<button class="btn btn-primary" data-action="linkTelegram">Привязать</button>',
    '<button class="btn btn-outline" data-action="closeSettingsModal">Позже</button>',
    '</div>'
  ].join('');
}

/** Создаёт ссылку на бота и ждёт подтверждения. */
async function requestTelegramLink() {
  const response = await telegramRequest('/link', { method: 'POST' });

  if (!response.ok || !response.data || !response.data.url) {
    showToast('Не получилось', (response.data && response.data.message) || response.message || 'Попробуйте позже', 'warning');
    return;
  }

  window.open(response.data.url, '_blank', 'noopener');

  showToast('Открыли Telegram', 'Нажмите «Start» в боте — и вернитесь сюда', 'info', { duration: 6000 });

  // Ждём, пока бот подтвердит привязку: до 2 минут
  startTelegramPolling();
}

/** Опрос состояния: привязка происходит на стороне бота. */
function startTelegramPolling() {
  stopTelegramPolling();
  telegramState.pollLeft = 48;

  telegramState.pollTimer = window.setInterval(async () => {
    telegramState.pollLeft -= 1;

    const state = await loadTelegramState();

    if (state.linked) {
      stopTelegramPolling();

      const box = document.getElementById('tgModalBody');
      if (box) box.innerHTML = telegramModalContent();

      showToast('Telegram привязан', 'Теперь бот пришлёт сообщение о каждом входе', 'success');
      return;
    }

    if (telegramState.pollLeft <= 0) {
      stopTelegramPolling();
      showToast(
        'Ждём подтверждения',
        'Нажмите «Start» в боте, затем откройте строку «Telegram» ещё раз',
        'warning',
        { duration: 6000 }
      );
    }
  }, 2500);
}

function stopTelegramPolling() {
  if (telegramState.pollTimer) window.clearInterval(telegramState.pollTimer);
  telegramState.pollTimer = 0;
}

/** Отвязывает Telegram. */
async function unlinkTelegramAccount() {
  const response = await telegramRequest('/link', { method: 'DELETE' });

  if (!response.ok) {
    showToast('Не получилось', (response.data && response.data.message) || 'Сервер не ответил', 'error');
    return;
  }

  telegramState.linked = false;
  telegramState.username = '';
  telegramState.alerts = { login: false, lessons: false };
  refreshTelegramRow();
  closeSettingsModal();
  showToast('Telegram отвязан', 'Коды и уведомления больше не приходят', 'info');
}

/** Переключатель «сообщать о входах». */
async function toggleTelegramAlerts(checked) {
  const response = await telegramRequest('/alerts', {
    method: 'PATCH',
    body: { login: Boolean(checked) }
  });

  if (!response.ok) {
    showToast('Не сохранилось', (response.data && response.data.message) || 'Попробуйте ещё раз', 'error');
    const input = document.getElementById('tgAlertsSwitch');
    if (input) input.checked = !checked;
    return;
  }

  telegramState.alerts = response.data.alerts || telegramState.alerts;
  refreshTelegramRow();

  showToast(
    checked ? 'Уведомления о входах включены' : 'Уведомления о входах выключены',
    checked ? 'Пришлём сообщение при каждом входе' : 'Бот будет молчать о новых устройствах',
    'info'
  );
}

/**
 * Заготовка «вход по коду из Telegram».
 * Показываем честно: функции ещё нет, включить нельзя.
 */
function telegramLoginStub(checked) {
  const input = document.querySelector('[data-action="telegramLoginStub"]');
  if (input) input.checked = false;

  showToast(
    'Ещё готовим',
    'Вход по коду из Telegram появится после проверки. Пока включите двухфакторную защиту',
    'info',
    { duration: 5200 }
  );
}

/** Совместимость со старым именем: раньше строк было две. */
function refreshSocialRows() {
  refreshTelegramRow();
  loadTelegramState().catch(() => {});
}

/* ---------- Переключатели безопасности ---------- */

/**
 * Сохраняет переключатель и объясняет, что он делает.
 * @param {HTMLInputElement} input
 * @param {string} name
 */
function toggleSecurity(input, name) {
  const key = input.dataset.setting;
  setSettingValue(key, input.checked);

  if (key === 'account.2fa') {
    showToast(
      input.checked ? 'Дополнительная защита включена' : 'Дополнительная защита выключена',
      input.checked
        ? 'Код подтверждения спрашивается при входе на новом устройстве'
        : 'Вход снова будет в один шаг',
      'info'
    );
    return;
  }

  showToast(name, input.checked ? 'Включено и сохранено' : 'Выключено и сохранено', 'success');
}

/* ---------- Проверка соединения ---------- */

/** Реально проверяет доступность интернета и скорость отклика. */
async function checkConnection() {
  if (navigator.onLine === false) {
    showToast('Нет соединения', 'Браузер сообщает, что интернет отключён', 'error');
    return;
  }

  const started = performance.now();

  try {
    // Запрашиваем маленький файл с самого сайта — без внешних сервисов
    await fetch('manifest.json?ping=' + Date.now(), { method: 'GET', cache: 'no-store' });
    const ms = Math.round(performance.now() - started);

    showToast('Соединение в порядке', 'Отклик сервера — ' + ms + ' мс', 'success', {
      icon: 'bolt',
      duration: 3200
    });
  } catch (error) {
    showToast('Соединение нестабильно', 'Сайт не ответил на пробный запрос', 'error');
  }
}

/* ---------- Удаление аккаунта: подтверждение кодом с почты ---------- */

// Почта, на которую отправлен код, и признак «код уже отправлен»
let deleteCodeEmail = '';
let deleteCodeSent = false;

/** Шаг 1: окно с предупреждением и полем для кода. */
function deleteAccount() {
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;

  if (!user) {
    showToast('Нет активного аккаунта', 'Сначала войдите, чтобы удалить аккаунт', 'warning');
    return;
  }

  deleteCodeEmail = String(user.email || '').trim().toLowerCase();
  deleteCodeSent = false;

  openSettingsModal('Удалить аккаунт', `
    <p class="muted small">Аккаунт <b>${user.username}</b> будет удалён из этого браузера вместе с ником и почтой.
      Прогресс, слова и настройки останутся — их можно стереть отдельно кнопкой в политике cookies.</p>

    <div class="delete-confirm-note">
      <b>Нужно подтверждение почты.</b>
      <span>Мы отправим код на <b>${deleteCodeEmail || 'почту аккаунта'}</b>. Без кода аккаунт удалить нельзя —
        так его не удалят случайно с чужого устройства.</span>
    </div>

    <div class="field mt-16">
      <label for="deleteCode">Код из письма</label>
      <input class="input code-input" type="text" id="deleteCode" maxlength="10"
             placeholder="XXXXXXXXXX" autocomplete="one-time-code"
             data-action="upper-value">
      <div class="field-hint" id="deleteCodeHint">Код из 10 символов, действует 10 минут</div>
    </div>

    <div class="btn-row mt-20">
      <button class="btn btn-outline" id="deleteSendBtn" type="button" data-action="deleteAccountSendCode">Отправить код</button>
      <button class="btn btn-danger-outline" id="deleteConfirmBtn" type="button" data-action="deleteAccountConfirm" disabled>Удалить навсегда</button>
    </div>

    <div class="btn-row mt-12">
      <button class="btn btn-ghost btn-small" type="button" data-action="closeSettingsModal">Отмена</button>
    </div>
  `);
}

/** Шаг 2: отправляет код на почту аккаунта. */
async function deleteAccountSendCode() {
  if (typeof apiSendCode !== 'function') {
    showToast('Недоступно', 'Проверка кода не загрузилась. Обновите страницу', 'error');
    return;
  }

  if (!deleteCodeEmail) {
    showToast('Нет почты', 'У аккаунта не указана почта — подтверждение невозможно', 'error');
    return;
  }

  const btn = document.getElementById('deleteSendBtn');
  const confirmBtn = document.getElementById('deleteConfirmBtn');
  const hint = document.getElementById('deleteCodeHint');

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Отправляем...';
  }

  // purpose: код именно на удаление аккаунта
  const result = await apiSendCode(deleteCodeEmail, 'delete');

  if (btn) {
    btn.disabled = false;
    btn.textContent = deleteCodeSent ? 'Отправить ещё раз' : 'Отправить код';
  }

  if (!result.ok) {
    showToast('Не удалось отправить код', (result.data && result.data.message) || 'Попробуйте позже', 'error');
    return;
  }

  deleteCodeSent = true;
  if (confirmBtn) confirmBtn.disabled = false;

  // Демо-режим: письма нет, код показываем прямо в окне
  const demoCode = result.data && result.data.code;
  const codeInput = document.getElementById('deleteCode');

  if (demoCode) {
    if (codeInput) codeInput.value = demoCode;
    if (hint) hint.textContent = 'Демо-режим: письмо не отправляется, код — ' + demoCode;
    showToast('Ваш код: ' + demoCode, 'Демо-режим: письмо не отправляется, код действует 10 минут', 'success');
  } else {
    if (hint) hint.textContent = 'Код отправлен на ' + deleteCodeEmail;
    showToast('Код отправлен', 'Проверьте почту ' + deleteCodeEmail, 'success');
  }

  if (codeInput) codeInput.focus();
}

/** Шаг 3: проверяет код и удаляет аккаунт. */
async function deleteAccountConfirm() {
  const codeInput = document.getElementById('deleteCode');
  const code = codeInput ? String(codeInput.value || '').trim().toUpperCase() : '';
  const confirmBtn = document.getElementById('deleteConfirmBtn');

  if (!deleteCodeSent) {
    showToast('Сначала код', 'Нажмите «Отправить код» — без него удаление недоступно', 'warning');
    return;
  }

  if (code.length !== 10) {
    showToast('Код неполный', 'Код состоит из 10 символов', 'warning');
    if (codeInput) codeInput.focus();
    return;
  }

  if (typeof apiVerifyCode !== 'function' || typeof apiDeleteAccount !== 'function') {
    showToast('Недоступно', 'Проверка кода не загрузилась. Обновите страницу', 'error');
    return;
  }

  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Проверяем...';
  }

  const verify = await apiVerifyCode(deleteCodeEmail, code);

  if (!verify.ok) {
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = 'Удалить навсегда';
    }
    showToast('Код неверный', (verify.data && verify.data.message) || 'Проверьте код и попробуйте снова', 'error');
    if (codeInput) codeInput.focus();
    return;
  }

  // Код передаём на сервер: там он проверяется ещё раз.
  // Без этого удаление можно было вызвать напрямую, минуя окно
  const result = await apiDeleteAccount('', code);
  closeSettingsModal();

  deleteCodeEmail = '';
  deleteCodeSent = false;

  if (!result.ok) {
    showToast('Не удалось удалить', (result.data && result.data.message) || 'Попробуй позже', 'error');
    return;
  }

  showToast('Аккаунт удалён', 'Спасибо, что был с нами. Возвращайся!', 'info', { icon: 'heart' });

  setTimeout(() => {
    window.location.href = './';
  }, 1400);
}

/** Обратная совместимость: старые ссылки вели сразу на удаление. */
function confirmDeleteAccount() {
  return deleteAccountConfirm();
}

/* ---------- Маленькая модалка для настроек ---------- */

/** Открывает служебное окно настроек. */
function openSettingsModal(title, bodyHtml) {
  closeSettingsModal();

  const modal = document.createElement('div');
  modal.className = 'modal-overlay settings-modal-overlay';
  modal.id = 'settingsModal';
  modal.innerHTML = `
    <div class="modal">
      <button class="modal-close" data-action="closeSettingsModal" aria-label="Закрыть">✕</button>
      <h3>${title}</h3>
      ${bodyHtml}
    </div>
  `;

  modal.addEventListener('click', event => {
    if (event.target === modal) closeSettingsModal();
  });

  document.body.appendChild(modal);
  requestAnimationFrame(() => modal.classList.add('open'));
}

/** Закрывает служебное окно. */
function closeSettingsModal() {
  if (typeof stopTelegramPolling === 'function') stopTelegramPolling();

  const modal = document.getElementById('settingsModal');
  if (!modal) return;

  modal.classList.remove('open');
  setTimeout(() => modal.remove(), 260);
}

/* ---------- Совместимость ---------- */

/** Старое имя оставлено, чтобы не падали внешние ссылки. */
function stubAction(name) {
  if (name === 'Удаление аккаунта') return deleteAccount();
  if (name === 'Проверка соединения') return checkConnection();
  if (name === 'Telegram') return connectTelegram();
}

/** Старое имя переключателя. */
function stubToggle(input, name) {
  toggleSecurity(input, name);
}


/* ---------- Смена пароля ---------- */

/** Меняет пароль: старый → новый. */
async function changePassword() {
  const oldInput = document.getElementById('oldPassword');
  const newInput = document.getElementById('newPassword');
  const repeatInput = document.getElementById('repeatPassword');
  if (!oldInput || !newInput || !repeatInput) return;

  const oldPassword = oldInput.value;
  const newPassword = newInput.value;
  const repeatPassword = repeatInput.value;

  if (!oldPassword) {
    showToast('Пароль не изменён', 'Введите текущий пароль', 'warning');
    oldInput.focus();
    return;
  }

  if (newPassword.length < 10) {
    showToast('Пароль не изменён', 'Новый пароль должен быть не короче 10 символов', 'warning');
    newInput.focus();
    return;
  }

  if (newPassword !== repeatPassword) {
    showToast('Пароль не изменён', 'Новые пароли не совпадают', 'warning');
    repeatInput.focus();
    return;
  }

  if (newPassword === oldPassword) {
    showToast('Пароль не изменён', 'Новый пароль должен отличаться от старого', 'warning');
    return;
  }

  const result = await apiChangePassword(oldPassword, newPassword);

  if (!result.ok) {
    showToast('Ошибка', result.data.message || 'Не удалось сменить пароль', 'error');
    return;
  }

  oldInput.value = '';
  newInput.value = '';
  repeatInput.value = '';

  showToast('Пароль изменён', 'Используйте новый пароль при следующем входе', 'success');
}

/* ---------- Смена ника ---------- */

/** Меняет ник (не чаще раза в 30 дней). */
async function changeNickname() {
  const input = document.getElementById('newNickname');
  if (!input) return;

  const nickname = input.value.trim();
  const daysLeft = nicknameCooldownDays();

  if (daysLeft > 0) {
    showToast('Пока нельзя', 'Ник можно менять раз в 30 дней. Осталось ' + daysLeft + ' дн.', 'error');
    return;
  }

  if (!/^[A-Za-zА-Яа-яЁё0-9_-]{3,20}$/.test(nickname)) {
    showToast('Ник не подходит', '3–20 символов: буквы, цифры, дефис или подчёркивание', 'warning');
    input.focus();
    return;
  }

  const current = getCurrentUser();
  if (current && nickname === current.username) {
    showToast('Ничего не изменилось', 'Это ваш текущий ник', 'info');
    return;
  }

  const button = document.getElementById('nicknameBtn');
  if (button) {
    button.disabled = true;
    button.textContent = 'Меняем...';
  }

  const result = await apiChangeNickname(nickname);

  if (button) {
    button.disabled = false;
    button.textContent = 'Сменить ник';
  }

  if (!result.ok) {
    showToast('Ошибка', result.data.message || 'Не удалось сменить ник', 'error');
    return;
  }

  // Ник в аккаунте уже обновлён внутри apiChangeNickname,
  // остаётся запомнить дату смены
  localStorage.setItem(NICK_CHANGED_KEY, String(Date.now()));

  input.value = '';
  fillAccountInfo();
  updateHeaderAuth();

  showToast('Ник изменён', 'Теперь вы — ' + nickname, 'success');
}

/* ---------- Смена почты ---------- */

/** Шаг 1: запрашивает код на новую почту. */
async function changeEmailRequest() {
  const input = document.getElementById('newEmail');
  const button = document.getElementById('emailRequestBtn');
  if (!input) return;

  const email = input.value.trim().toLowerCase();
  const passInput = document.getElementById('emailPassword');
  const password = passInput ? String(passInput.value || '') : '';

  if (!/^[^\s@]+@[^\s@]+\.[a-zA-Zа-яА-Я]{2,}$/.test(email)) {
    showToast('Проверьте почту', 'Введите корректный адрес', 'warning');
    input.focus();
    return;
  }

  if (!password) {
    showToast('Нужен пароль', 'Введите текущий пароль — без него почту не сменить', 'warning');
    if (passInput) passInput.focus();
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = 'Отправляем...';
  }

  const result = await apiChangeEmailRequest(email, password);

  if (button) {
    button.disabled = false;
    button.textContent = 'Отправить код';
  }

  if (!result.ok) {
    showToast('Ошибка', result.data.message || 'Не удалось отправить код', 'error');
    return;
  }

  // Запоминаем почту и показываем блок с кодом
  localStorage.setItem('pendingNewEmail', email);

  const block = document.getElementById('emailConfirmBlock');
  const confirmBtn = document.getElementById('emailConfirmBtn');
  if (block) block.classList.remove('hidden');
  if (confirmBtn) confirmBtn.classList.remove('hidden');

  const demoCode = result.data && result.data.code;
  const code = document.getElementById('emailCode');

  if (demoCode) {
    showToast('Ваш код: ' + demoCode, 'Демо-режим: письмо не отправляется, код действует 10 минут', 'success');
    if (code) code.value = demoCode;
  } else {
    showToast('Код отправлен', 'Проверьте ' + email, 'success');
  }

  if (code) code.focus();
}

/** Шаг 2: подтверждает новую почту кодом. */
async function changeEmailConfirm() {
  const codeInput = document.getElementById('emailCode');
  const button = document.getElementById('emailConfirmBtn');
  if (!codeInput) return;

  const code = codeInput.value.trim().toUpperCase();
  const email = localStorage.getItem('pendingNewEmail') || '';

  if (code.length !== 10) {
    showToast('Код неполный', 'Код состоит из 10 символов', 'warning');
    codeInput.focus();
    return;
  }

  if (!email) {
    showToast('Ошибка', 'Сначала запросите код на новую почту', 'error');
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = 'Проверяем...';
  }

  const result = await apiChangeEmailConfirm(email, code);

  if (button) {
    button.disabled = false;
    button.textContent = 'Подтвердить почту';
  }

  if (!result.ok) {
    showToast('Не удалось', result.data.message || 'Код неверный или истёк', 'error');
    return;
  }

  localStorage.removeItem('pendingNewEmail');
  codeInput.value = '';

  const block = document.getElementById('emailConfirmBlock');
  const confirmBtn = document.getElementById('emailConfirmBtn');
  const emailInput = document.getElementById('newEmail');
  if (block) block.classList.add('hidden');
  if (confirmBtn) confirmBtn.classList.add('hidden');
  if (emailInput) emailInput.value = '';

  showToast('Почта изменена', 'Новый адрес: ' + email, 'success');
}

/**
 * Ручной режим «лёгкая графика»: ставит класс light-graphics на <html>
 * и запоминает выбор. Перезагрузка не нужна — стили пересчитываются сразу.
 */
function toggleLightGraphics(input) {
  const on = Boolean(input && input.checked);

  document.documentElement.classList.toggle('light-graphics', on);

  try {
    // Ключ читает perf.js ещё до отрисовки, поэтому он остаётся отдельным,
    // а в общих настройках дублируем — так режим уедет и на другие устройства
    localStorage.setItem('anilingo_light_graphics', on ? 'off' : 'on');
  } catch (error) {
    // приватный режим — просто не запоминаем
  }

  if (typeof setSettingValue === 'function') {
    setSettingValue('interface.lightGraphics', Boolean(on));
  }

  // Тот же облегчённый набор правил, что и на телефоне
  document.documentElement.classList.toggle('perf-lite', on || document.documentElement.dataset.perf === 'lite');

  if (typeof showToast === 'function') {
    showToast(on ? 'Лёгкая графика включена' : 'Лёгкая графика выключена',
      on ? 'Эффектов меньше, страницы плавнее' : 'Вернули все эффекты', 'info', { duration: 2400 });
  }
}

/** Ставит переключатель в сохранённое положение. */
function syncLightGraphicsSwitch() {
  const box = document.getElementById('lightGraphicsSwitch');
  if (!box) return;

  let saved = 'on';
  try { saved = localStorage.getItem('anilingo_light_graphics') || 'on'; } catch (error) { /* пусто */ }

  box.checked = saved === 'off' || document.documentElement.classList.contains('perf-lite');
}

/* ---------- Инициализация ---------- */

document.addEventListener('DOMContentLoaded', () => {
  // settings.html — защищённая страница: без сессии уводим на регистрацию
  if (typeof isAuthorized === 'function' && !isAuthorized()) {
    window.location.href = 'register';
    return;
  }

  updateHeaderAuth();

  // Открываем вкладку из адреса (#sound) или последнюю сохранённую
  const hashTab = window.location.hash.replace('#', '');
  const savedTab = localStorage.getItem('settingsTab');
  const startTab = SETTINGS_CONTENT[hashTab] ? hashTab : (SETTINGS_CONTENT[savedTab] ? savedTab : 'account');

  showSettingsTab(startTab, document.querySelector('.menu-item[data-tab="' + startTab + '"]'));

  // Esc закрывает панель дизайна
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && typeof toggleDesignPanel === 'function') {
      const panel = document.getElementById('designPanel');
      if (panel && panel.classList.contains('open')) toggleDesignPanel();
    }
  });
});

/* Экспорт в глобальную область */
window.SETTINGS_CONTENT = SETTINGS_CONTENT;
window.showSettingsTab = showSettingsTab;
window.updateRangeValue = updateRangeValue;
window.applyInterfaceSetting = applyInterfaceSetting;
window.changePassword = changePassword;
window.changeNickname = changeNickname;
window.changeEmailRequest = changeEmailRequest;
window.changeEmailConfirm = changeEmailConfirm;
window.getSettings = getSettings;
window.getSettingValue = getSettingValue;
window.setSettingValue = setSettingValue;
window.connectTelegram = connectTelegram;
window.linkTelegram = requestTelegramLink;
window.unlinkTelegram = unlinkTelegramAccount;
window.toggleTelegramAlerts = toggleTelegramAlerts;
window.telegramLoginStub = telegramLoginStub;
window.loadTelegramState = loadTelegramState;
window.toggleSecurity = toggleSecurity;
window.checkConnection = checkConnection;
window.deleteAccount = deleteAccount;
window.confirmDeleteAccount = confirmDeleteAccount;
window.deleteAccountSendCode = deleteAccountSendCode;
window.renderAccentGrid = renderAccentGrid;
window.deleteAccountConfirm = deleteAccountConfirm;
window.openSettingsModal = openSettingsModal;
window.closeSettingsModal = closeSettingsModal;
window.stubAction = stubAction;
window.stubToggle = stubToggle;
window.nicknameCooldownDays = nicknameCooldownDays;
window.toggleLightGraphics = toggleLightGraphics;
window.openSettingsSheet = openSettingsSheet;
window.closeSettingsSheet = closeSettingsSheet;
window.syncSettingsSheet = syncSettingsSheet;
window.syncLightGraphicsSwitch = syncLightGraphicsSwitch;
