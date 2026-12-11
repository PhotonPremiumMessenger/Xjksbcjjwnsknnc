/* ============================================================
   profile-cover.js — фон за аватаркой в профиле

   Своя картинка или видео на обложке карточки игрока.

   Как хранится:
   • вошёл в аккаунт и сервер доступен — файл уезжает на сервер
     (server/uploads/covers). Тогда обложку видят все: и на другом
     устройстве, и в чужой визитке по ссылке;
   • гостю или без сервера — файл остаётся в браузере (картинка в
     localStorage, ролик в IndexedDB), чтобы оформление работало
     и без сети.

   Ограничения: фото до 10 МБ, видео до 25 МБ.
   ============================================================ */

'use strict';

const PROFILE_COVER_KEY = 'anilingo_profile_cover';       // data URL картинки
const PROFILE_COVER_KIND = 'anilingo_profile_cover_kind'; // image | video

// Адрес обложки, которую принял сервер. Храним отдельно от профиля:
// даже если кэш аккаунта устарел, фон не пропадёт с экрана.
const PROFILE_COVER_URL_KEY = 'anilingo_profile_cover_url';

const COVER_DB_NAME = 'anilingo_cover';
const COVER_DB_STORE = 'cover';
const COVER_VIDEO_KEY = 'video';

const COVER_IMAGE_LIMIT = 10 * 1024 * 1024;
const COVER_VIDEO_LIMIT = 25 * 1024 * 1024;

// Картинку ужимаем: обложка на экране небольшая
const COVER_MAX_SIDE = 1280;
const COVER_QUALITY = 0.82;

/* ---------- Хранилище браузера ---------- */

/** Открывает базу для видео-фона профиля. */
function coverDbOpen() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Браузер не умеет хранить видео'));
      return;
    }

    const request = indexedDB.open(COVER_DB_NAME, 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(COVER_DB_STORE)) db.createObjectStore(COVER_DB_STORE);
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Не открылась память браузера'));
  });
}

/** Кладёт ролик в IndexedDB. */
async function coverSaveVideo(file) {
  const db = await coverDbOpen();

  await new Promise((resolve, reject) => {
    const tx = db.transaction(COVER_DB_STORE, 'readwrite');
    tx.objectStore(COVER_DB_STORE).put(file, COVER_VIDEO_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Видео не сохранилось'));
  });

  db.close();
}

/** Достаёт ролик из IndexedDB. */
async function coverLoadVideo() {
  try {
    const db = await coverDbOpen();

    const file = await new Promise((resolve, reject) => {
      const tx = db.transaction(COVER_DB_STORE, 'readonly');
      const request = tx.objectStore(COVER_DB_STORE).get(COVER_VIDEO_KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });

    db.close();
    return file;
  } catch (error) {
    return null;
  }
}

/** Удаляет ролик. */
async function coverRemoveVideo() {
  try {
    const db = await coverDbOpen();

    await new Promise(resolve => {
      const tx = db.transaction(COVER_DB_STORE, 'readwrite');
      tx.objectStore(COVER_DB_STORE).delete(COVER_VIDEO_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });

    db.close();
  } catch (error) {
    // базы нет — и удалять нечего
  }
}

/* ---------- Отрисовка ---------- */

let coverVideoUrl = '';
let coverPlaybackCleanup = null;
let coverVideoGeneration = 0;

/** Видео продолжает идти при прокрутке, не теряя загруженный кадр.
 * В скрытой вкладке ставим на паузу, а при возвращении запускаем снова. */
function watchCoverPlayback(video) {
  const sync = () => {
    if (document.hidden) {
      video.pause();
      return;
    }
    try {
      const playing = video.play();
      if (playing && typeof playing.catch === 'function') playing.catch(() => {});
    } catch (error) { /* автозапуск может быть запрещён браузером */ }
  };
  document.addEventListener('visibilitychange', sync);
  sync();
  coverPlaybackCleanup = () => {
    document.removeEventListener('visibilitychange', sync);
  };
}

/** Убирает видео с обложки. */
function removeCoverVideo() {
  coverVideoGeneration += 1;
  if (coverPlaybackCleanup) {
    coverPlaybackCleanup();
    coverPlaybackCleanup = null;
  }
  const cover = document.getElementById('profileCover');
  const video = cover && cover.querySelector('video');
  if (video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
  }

  if (coverVideoUrl) {
    URL.revokeObjectURL(coverVideoUrl);
    coverVideoUrl = '';
  }
}

/** Показывает ролик на обложке. */
async function paintCoverVideo() {
  const cover = document.getElementById('profileCover');
  if (!cover) return;

  if (coverVideoUrl && cover.querySelector('video.profile-cover-video')) return;
  const generation = coverVideoGeneration;
  const file = await coverLoadVideo();
  if (generation !== coverVideoGeneration) return;
  if (!file) {
    localStorage.setItem(PROFILE_COVER_KIND, 'image');
    paintCoverImage();
    return;
  }

  removeCoverVideo();
  cover.style.backgroundImage = '';
  cover.classList.add('has-video');
  cover.classList.add('has-custom-cover');

  coverVideoUrl = URL.createObjectURL(file);

  const video = document.createElement('video');
  video.className = 'profile-cover-video';
  video.src = coverVideoUrl;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  video.preload = 'metadata';

  cover.appendChild(video);
  watchCoverPlayback(video);
}

/**
 * Красит обложку адресом картинки.
 *
 * Красим сразу, не дожидаясь загрузки: баннер не должен пустовать
 * ни одного кадра. Отдельная проверка потом говорит, живой ли файл,
 * — если сервер его потерял, возвращаем тёплый градиент.
 */
function paintCoverUrl(url, remember) {
  const cover = document.getElementById('profileCover');
  if (!cover || !url) return;

  removeCoverVideo();
  cover.classList.remove('has-video');

  cover.style.setProperty('background-image', 'url("' + url + '")', 'important');
  cover.style.setProperty('background-size', 'cover', 'important');
  cover.style.setProperty('background-position', 'center 32%', 'important');
  cover.classList.add('has-custom-cover');

  if (remember) {
    try { localStorage.setItem(PROFILE_COVER_URL_KEY, url); } catch (error) { /* пусто */ }
  }

  // Проверяем, жив ли файл. Сеть могла просто мигнуть — поэтому
  // ничего не стираем и не сбрасываем: не загрузившийся фон сам
  // покажет градиент, а при следующем заходе картинка поднимется.
  // Удаление на сервере и так доезжает через /api/auth/me.
  const probe = new Image();

  probe.onerror = () => {
    // Один повтор через несколько секунд — вдруг сервер был занят
    setTimeout(() => {
      const retry = new Image();
      retry.src = url;
    }, 4000);
  };

  probe.src = url;
}

/** Показывает картинку на обложке. */
function paintCoverImage() {
  const cover = document.getElementById('profileCover');
  if (!cover) return;

  // Сервер важнее браузера: его обложку видят все
  const remote = serverCover();
  let image = '';

  if (remote && remote.cover) {
    image = remote.cover;
  } else {
    try {
      image = localStorage.getItem(PROFILE_COVER_URL_KEY)
        || localStorage.getItem(PROFILE_COVER_KEY)
        || '';
    } catch (error) {
      image = '';
    }
  }

  removeCoverVideo();
  cover.classList.remove('has-video');

  if (!image) {
    cover.style.backgroundImage = '';
    cover.classList.remove('has-custom-cover');
    return;
  }

  paintCoverUrl(image, false);
}

/** Ролик прямо с сервера: адрес постоянный, хранить файл не нужно. */
function paintCoverVideoFromServer(url) {
  const cover = document.getElementById('profileCover');
  if (!cover) return;
  const existing = cover.querySelector('video.profile-cover-video');
  if (existing && existing.dataset.coverSource === url) return;

  removeCoverVideo();
  cover.style.backgroundImage = '';
  cover.classList.add('has-video', 'has-custom-cover');

  const video = document.createElement('video');
  video.className = 'profile-cover-video';
  video.src = url;
  video.dataset.coverSource = url;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  video.preload = 'metadata';

  cover.appendChild(video);
  watchCoverPlayback(video);
}

/** Применяет сохранённый фон профиля. */
function applyProfileCover() {
  if (!document.getElementById('profileCover')) return;

  // 1) Фон с сервера — он общий для всех устройств
  const remote = serverCover();
  if (remote) {
    if (remote.kind === 'video') paintCoverVideoFromServer(remote.cover);
    else paintCoverImage();
    return;
  }

  // 2) Личный фон этого браузера
  let kind = 'image';
  try {
    kind = localStorage.getItem(PROFILE_COVER_KIND) || 'image';
  } catch (error) {
    kind = 'image';
  }

  if (kind === 'video') paintCoverVideo();
  else paintCoverImage();
}

/* ---------- Загрузка файла ---------- */

/**
 * Сжимает картинку под обложку.
 * Тот же приём, что у фона сайта: canvas и JPEG.
 */
function coverShrinkImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));

    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Это не похоже на картинку'));

      img.onload = () => {
        try {
          const scale = Math.min(1, COVER_MAX_SIDE / Math.max(img.width, img.height));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);

          resolve(canvas.toDataURL('image/jpeg', COVER_QUALITY));
        } catch (error) {
          reject(error);
        }
      };

      img.src = String(reader.result);
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Ужимает картинку под обложку и отдаёт Blob (JPEG).
 * Нужен для отправки на сервер: фото с телефона весят 5-10 МБ,
 * а сервер принимает до 5 МБ — без сжатия обложка отклонялась
 * и оставалась только в этом браузере (на ПК её не было).
 */
function coverShrinkImageToBlob(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));

    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Это не похоже на картинку'));

      img.onload = () => {
        try {
          const scale = Math.min(1, COVER_MAX_SIDE / Math.max(img.width, img.height));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);

          canvas.toBlob(blob => {
            if (blob) resolve(blob);
            else reject(new Error('Браузер не смог сжать картинку'));
          }, 'image/jpeg', COVER_QUALITY);
        } catch (error) {
          reject(error);
        }
      };

      img.src = String(reader.result);
    };

    reader.readAsDataURL(file);
  });
}

/** Blob → data URL (для локального хранения картинки). */
function coverBlobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
}

/* ---------- Мини-бар загрузки ---------- */

/**
 * Создаёт (один раз) и возвращает полоску загрузки внизу обложки.
 * Работает и на телефоне, и на ПК: элемент живёт внутри .pf-cover,
 * поэтому подстраивается под ширину карточки сам.
 */
function coverProgressBar() {
  const cover = document.getElementById('profileCover');
  if (!cover) return null;

  let bar = cover.querySelector('.cover-upload');

  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'cover-upload';
    bar.setAttribute('role', 'status');
    bar.innerHTML = '' +
      '<div class="cover-upload-row">' +
        '<span class="cover-upload-label">Загружаем фон…</span>' +
        '<span class="cover-upload-pct"></span>' +
      '</div>' +
      '<div class="cover-upload-track"><div class="cover-upload-fill"></div></div>';
    cover.appendChild(bar);
  }

  return bar;
}

/**
 * Показывает/двигает полоску.
 * fraction — настоящая доля отправленных байт (0..1),
 * null — фаза без процента (подготовка, обработка на сервере).
 */
function coverProgressShow(fraction, label) {
  const bar = coverProgressBar();
  if (!bar) return;

  const pct = bar.querySelector('.cover-upload-pct');
  const fill = bar.querySelector('.cover-upload-fill');
  const text = bar.querySelector('.cover-upload-label');

  if (label) text.textContent = label;

  if (fraction === null || fraction === undefined) {
    bar.classList.add('is-processing');
    pct.textContent = '';
  } else {
    bar.classList.remove('is-processing');
    const value = Math.max(0, Math.min(100, Math.round(fraction * 100)));
    fill.style.width = value + '%';
    pct.textContent = value + '%';
  }

  bar.classList.add('is-visible');
}

/** Прячет полоску (с плавным уходом). */
function coverProgressHide() {
  const cover = document.getElementById('profileCover');
  const bar = cover ? cover.querySelector('.cover-upload') : null;
  if (!bar) return;

  bar.classList.remove('is-visible');
  setTimeout(() => {
    if (!bar.classList.contains('is-visible')) bar.remove();
  }, 400);
}

/** Меню выбора: картинка, видео или убрать. */
function openProfileCoverPicker() {
  const wrap = document.createElement('div');
  wrap.className = 'cover-picker';

  wrap.innerHTML = '' +
    '<div class="cover-picker-card" role="dialog" aria-modal="true" aria-label="Фон профиля">' +
      '<h3>Фон за аватаркой</h3>' +
      '<p class="cover-picker-note">Картинка до 10 МБ или видео до 25 МБ. ' +
      'Файл сохраняется на сервере, поэтому фон видно всем — и на других устройствах.</p>' +
      '<div class="cover-picker-actions">' +
        '<label class="btn btn-primary btn-small">Картинка' +
          '<input type="file" accept="image/*" hidden data-cover-file="image">' +
        '</label>' +
        '<label class="btn btn-outline btn-small">Видео' +
          '<input type="file" accept="video/mp4,video/webm,video/*" hidden data-cover-file="video">' +
        '</label>' +
        '<button class="btn btn-ghost btn-small" type="button" data-cover-remove>Убрать</button>' +
      '</div>' +
      '<button class="btn btn-ghost btn-small cover-picker-close" type="button" data-cover-close>Закрыть</button>' +
    '</div>';

  document.body.appendChild(wrap);
  document.documentElement.classList.add('cover-picker-open');

  const close = () => {
    wrap.remove();
    document.documentElement.classList.remove('cover-picker-open');
    document.removeEventListener('keydown', onKey);
  };

  const onKey = event => {
    if (event.key === 'Escape') close();
  };

  wrap.addEventListener('click', event => {
    if (event.target === wrap) close();
  });

  document.addEventListener('keydown', onKey);

  wrap.querySelector('[data-cover-close]').addEventListener('click', close);

  wrap.querySelectorAll('[data-cover-file]').forEach(input => {
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;

      close();
      await pickProfileCover(file);
    });
  });

  wrap.querySelector('[data-cover-remove]').addEventListener('click', () => {
    close();
    clearProfileCover();
  });

  // Фокус в окно — чтобы работала клавиатура
  const first = wrap.querySelector('.cover-picker-actions .btn');
  if (first) first.focus();
}

/** Сохраняет выбранный файл и сразу показывает его. */
async function pickProfileCover(file) {
  const isVideo = /^video\//.test(file.type);
  const isImage = /^image\//.test(file.type);

  if (!isVideo && !isImage) {
    if (typeof showToast === 'function') {
      showToast('Нужна картинка или видео', 'Подойдут JPG, PNG, WebP, MP4 и WebM', 'error');
    }
    return;
  }

  // Картинку сначала ужимаем: фото с телефона весят 5-10 МБ и сервер
  // их отклонял — обложка оставалась только в этом браузере, а на
  // других устройствах не появлялась. После сжатия — 150-400 КБ.
  let uploadFile = file;
  let shrunkBlob = null;
  if (isImage) {
    coverProgressShow(null, 'Готовим картинку…');
    try {
      shrunkBlob = await coverShrinkImageToBlob(file);
      uploadFile = new File([shrunkBlob], 'cover.jpg', { type: 'image/jpeg' });
    } catch (error) {
      // Не читается браузером (HEIC и пр.) — отправим как есть
      shrunkBlob = null;
    }
  }

  const limit = isVideo ? COVER_VIDEO_LIMIT : COVER_IMAGE_LIMIT;
  if (uploadFile.size > limit) {
    coverProgressHide();
    if (typeof showToast === 'function') {
      showToast(
        'Файл слишком большой',
        (isVideo ? 'Видео' : 'Картинка') + ' до ' + Math.round(limit / (1024 * 1024)) + ' МБ. Ваш файл — ' +
          (uploadFile.size / (1024 * 1024)).toFixed(1) + ' МБ',
        'error',
        { duration: 5200 }
      );
    }
    return;
  }

  // Мгновенный отклик: картинка появляется сразу, ещё до ответа
  // сервера. Так человек видит, что файл выбран и он тот самый.
  if (isImage) {
    try {
      const preview = URL.createObjectURL(file);
      paintCoverUrl(preview, false);
      setTimeout(() => URL.revokeObjectURL(preview), 30000);
    } catch (error) {
      // браузер без createObjectURL — просто ждём загрузки
    }
  }

  // Дальше пробуем сервер: тогда обложку увидят другие игроки
  const uploaded = await uploadCoverToServer(uploadFile);
  if (uploaded) return;

  // Сервер недоступен или не принял — полоска больше не нужна
  coverProgressHide();

  try {
    if (isVideo) {
      await coverSaveVideo(file);
      // Уже показанный локальный ролик может быть прежним файлом.
      removeCoverVideo();
      localStorage.setItem(PROFILE_COVER_KIND, 'video');
      try { localStorage.removeItem(PROFILE_COVER_KEY); } catch (error) { /* пусто */ }

      // Файл уже сохранён: даже если браузер не смог показать ролик
      // сразу, фон появится после перезагрузки — ошибки не показываем
      try {
        await paintCoverVideo();
      } catch (error) {
        // рисование не удалось — не повод ругаться
      }

      if (typeof showToast === 'function') showToast('Фон профиля обновлён', 'Видео крутится за аватаркой', 'success', { icon: 'image' });
      return;
    }

    const dataUrl = shrunkBlob ? await coverBlobToDataUrl(shrunkBlob) : await coverShrinkImage(file);

    try { localStorage.removeItem(PROFILE_COVER_KEY); } catch (error) { /* пусто */ }
    localStorage.setItem(PROFILE_COVER_KEY, dataUrl);
    localStorage.setItem(PROFILE_COVER_KIND, 'image');

    await coverRemoveVideo();
    paintCoverImage();

    if (typeof showToast === 'function') showToast('Фон профиля обновлён', 'Теперь за аватаркой твоя картинка', 'success', { icon: 'image' });
  } catch (error) {
    if (typeof showToast === 'function') showToast('Не получилось', error.message || 'Попробуйте другой файл', 'error');
  }
}

/**
 * Отправляет файл на сервер.
 * Возвращает true, если всё получилось: тогда локальная копия
 * не нужна — обложка берётся с сервера и видна всем.
 */
async function uploadCoverToServer(file) {
  if (typeof apiUploadCover !== 'function') return false;
  if (typeof accountIsActive === 'function' && !accountIsActive()) return false;

  // Полоска с настоящим прогрессом: apiUploadCover шлёт файл через
  // XMLHttpRequest и докладывает, сколько байт уже ушло
  coverProgressShow(0, 'Загружаем фон…');

  let result;

  try {
    result = await apiUploadCover(file, fraction => {
      if (fraction >= 1) coverProgressShow(null, 'Обрабатываем…');
      else coverProgressShow(fraction);
    });
  } catch (error) {
    result = { ok: false, message: 'Сервер не ответил' };
  }

  coverProgressHide();

  if (!result.ok) {
    // Сервер не принял файл — работаем локально, но говорим почему
    if (typeof showToast === 'function') {
      showToast('Сервер не принял файл', (result.message || '') + ' · сохранили в этом браузере', 'warning', { duration: 5200 });
    }
    return false;
  }

  // Локальную копию убираем: теперь источник правды — сервер.
  // Адрес запоминаем, иначе обложка пропадёт, пока кэш профиля
  // не обновится с сервера.
  try {
    localStorage.removeItem(PROFILE_COVER_KEY);
    localStorage.removeItem(PROFILE_COVER_KIND);
  } catch (error) {
    // приватный режим — не критично
  }

  removeCoverVideo();
  coverRemoveVideo().catch(() => {});

  if (result.url) {
    paintCoverUrl(result.url, true);
  } else {
    applyProfileCover();
  }

  if (typeof showToast === 'function') {
    showToast('Фон профиля обновлён', 'Теперь его видно всем — и на других устройствах', 'success', { icon: 'image' });
  }

  return true;
}

/** Фон профиля с сервера для владельца: { cover, kind } или null. */
function serverCover() {
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;

  const toUrl = value => (typeof apiMediaUrl === 'function' ? apiMediaUrl(value) : value);

  if (user && user.cover) {
    return {
      cover: toUrl(user.cover),
      kind: user.coverKind === 'video' ? 'video' : 'image'
    };
  }

  // Кэш профиля мог не успеть обновиться — берём адрес, который
  // запомнили при загрузке. Он тот же самый и живёт на сервере.
  let saved = '';
  try { saved = localStorage.getItem(PROFILE_COVER_URL_KEY) || ''; } catch (error) { saved = ''; }

  if (!saved) return null;

  return { cover: saved, kind: 'image' };
}

/** Убирает свой фон — возвращается градиент. */
function clearProfileCover() {
  try {
    localStorage.removeItem(PROFILE_COVER_KEY);
    localStorage.removeItem(PROFILE_COVER_KIND);
    localStorage.removeItem(PROFILE_COVER_URL_KEY);
  } catch (error) {
    // приватный режим — просто не запоминаем
  }

  // На сервере тоже убираем: иначе обложка вернётся после входа
  if (typeof apiDeleteCover === 'function'
      && typeof accountIsActive === 'function' && accountIsActive()) {
    apiDeleteCover().catch(() => {});
  }

  removeCoverVideo();
  coverRemoveVideo().catch(() => {});

  const cover = document.getElementById('profileCover');
  if (cover) {
    cover.style.backgroundImage = '';
    cover.classList.remove('has-custom-cover', 'has-video');
  }

  if (typeof showToast === 'function') showToast('Фон убран', 'Вернули стандартную обложку профиля', 'info');
}

/**
 * Лечащая синхронизация: обложка застряла локально (гость при
 * загрузке, моргнула сеть, файл был больше 5 МБ до появления
 * сжатия) — молча отправляем её на сервер. После этого она
 * появляется и на других устройствах.
 */
async function pushLocalCoverToServer() {
  if (!document.getElementById('profileCover')) return;
  if (typeof accountIsActive !== 'function' || !accountIsActive()) return;
  if (typeof apiUploadCover !== 'function' || typeof apiModeNow !== 'function') return;

  // Серверная обложка уже есть — локальная не нужна
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  if (user && user.cover) return;

  const mode = await apiModeNow();
  if (mode !== 'remote') return;

  let kind = 'image';
  try { kind = localStorage.getItem(PROFILE_COVER_KIND) || 'image'; } catch (error) { /* пусто */ }

  let file = null;

  if (kind === 'video') {
    try { file = await coverLoadVideo(); } catch (error) { file = null; }
  } else {
    let dataUrl = '';
    try { dataUrl = localStorage.getItem(PROFILE_COVER_KEY) || ''; } catch (error) { /* пусто */ }
    if (dataUrl && dataUrl.indexOf('data:image/') === 0) {
      try {
        const blob = await (await fetch(dataUrl)).blob();
        file = new File([blob], 'cover.jpg', { type: blob.type || 'image/jpeg' });
      } catch (error) {
        file = null;
      }
    }
  }

  if (!file) return;

  const result = await apiUploadCover(file).catch(() => null);
  if (!result || !result.ok) return;

  // Источник правды — сервер: локальные копии больше не нужны
  try {
    localStorage.removeItem(PROFILE_COVER_KEY);
    localStorage.removeItem(PROFILE_COVER_KIND);
  } catch (error) { /* пусто */ }
  removeCoverVideo();
  coverRemoveVideo().catch(() => {});

  if (result.url) paintCoverUrl(result.url, true);
  else applyProfileCover();
}

/**
 * Свежая обложка с сервера.
 *
 * Кэш аккаунта обновляется при входе, но если фон поставили
 * на другом устройстве, здесь о нём ещё не знают. Один запрос
 * при открытии профиля — и обложка на месте.
 */
async function refreshCoverFromServer() {
  if (!document.getElementById('profileCover')) return;
  if (typeof accountIsActive !== 'function' || !accountIsActive()) return;
  if (typeof apiRequest !== 'function' || typeof apiModeNow !== 'function') return;

  const mode = await apiModeNow();
  if (mode !== 'remote') return;

  const response = await apiRequest('/api/auth/me');
  if (!response.ok || !response.data || !response.data.user) return;

  const fresh = response.data.user;
  const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
  if (!user) return;

  const sameCover = (user.cover || '') === (fresh.cover || '');
  const sameKind = (user.coverKind || '') === (fresh.coverKind || '');
  if (sameCover && sameKind) return;

  if (typeof updateUserRecord === 'function') {
    updateUserRecord(user.username, {
      cover: fresh.cover || '',
      coverKind: fresh.coverKind || ''
    });
  }

  try {
    if (fresh.cover && typeof apiMediaUrl === 'function') {
      localStorage.setItem(PROFILE_COVER_URL_KEY, apiMediaUrl(fresh.cover));
    } else {
      localStorage.removeItem(PROFILE_COVER_URL_KEY);
    }
  } catch (error) {
    // приватный режим — не критично
  }

  // Пришёл новый адрес — перерисовываем обложку
  applyProfileCover();
}

document.addEventListener('DOMContentLoaded', () => {
  applyProfileCover();
  pushLocalCoverToServer().catch(() => {});
  refreshCoverFromServer().catch(() => {});

  // Карточка профиля иногда дорисовывается уже после первого кадра:
  // проверяем ещё пару раз, чтобы фон не остался пустым
  [250, 900, 2000].forEach(delay => {
    setTimeout(() => {
      const cover = document.getElementById('profileCover');

      if (cover && !cover.classList.contains('has-custom-cover')
        && !cover.classList.contains('has-video')) {
        applyProfileCover();
      }
    }, delay);
  });

  // Первая проверка могла пройти в момент слабой сети или до того,
  // как режим API определился — спрашиваем сервер ещё несколько раз.
  // Когда обложка совпадает, запрос дешёвый и функция сразу выходит.
  [1500, 5000, 12000].forEach(delay => {
    setTimeout(() => refreshCoverFromServer().catch(() => {}), delay);
  });
});

window.addEventListener('load', () => {
  applyProfileCover();
  refreshCoverFromServer().catch(() => {});
});

/* Экспорт */
window.openProfileCoverPicker = openProfileCoverPicker;
window.pickProfileCover = pickProfileCover;
window.clearProfileCover = clearProfileCover;
window.applyProfileCover = applyProfileCover;
