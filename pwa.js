'use strict';

/* ============================================================
   pwa.js — офлайн-режим УДАЛЁН по решению владельца.

   Service worker больше не регистрируется. Осталась только
   уборка: снимаем старые регистрации и чистим их кеши, чтобы
   браузер всегда ходил в сеть, а не в устаревший кеш.
   ============================================================ */

/** Снимает все service worker и чистит их кеши. */
function purgeServiceWorkers() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(registrations => {
      registrations.forEach(registration => {
        registration.unregister().catch(() => {});
      });
    }).catch(() => {});
  }

  if ('caches' in window) {
    caches.keys().then(keys => {
      keys.forEach(key => caches.delete(key).catch(() => {}));
    }).catch(() => {});
  }

  // Старый класс офлайн-режима, если остался от прошлой сессии
  if (document.body) document.body.classList.remove('is-offline');
}

document.addEventListener('DOMContentLoaded', purgeServiceWorkers);

/* Экспорт в глобальную область */
window.purgeServiceWorkers = purgeServiceWorkers;
