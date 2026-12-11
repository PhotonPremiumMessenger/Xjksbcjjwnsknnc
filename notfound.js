/* ============================================================
   notfound.js — подсказка для адреса без .html

   GitHub Pages не умеет отдавать /lessons вместо /lessons.html,
   поэтому запрос попадает на 404. Если страница существует — молча
   уходим на файл, boot.js затем убирает .html из адресной строки.
   На своём сервере (nginx, Express) эта ветка не срабатывает.

   Раньше код лежал прямо в 404.html — вынесен ради строгой CSP.
   ============================================================ */
/*
  GitHub Pages не умеет отдавать /lessons вместо /lessons.html,
  поэтому адрес без .html здесь попадает на эту страницу.
  Если спрашивали существующую страницу — молча уходим на файл,
  а boot.js затем убирает .html из адресной строки обратно.
  На своём сервере (nginx, Express) эта ветка не срабатывает.
*/
(function () {
  var PAGES = ['lessons', 'lesson', 'anime', 'tests', 'grammar', 'dictionary',
    'video', 'profile', 'rating', 'shop', 'settings', 'about', 'exam',
    'flashcards', 'match', 'listening', 'speed', 'game', 'weakspots',
    'favorites', 'search', 'updates', 'promo', 'register', 'privacy', 'terms',
    'complete-profile'];

  var path = window.location.pathname;
  var name = path.slice(path.lastIndexOf('/') + 1).replace(/\.html$/, '');

  if (PAGES.indexOf(name) !== -1) {
    window.location.replace(name + '.html' + window.location.search + window.location.hash);
  }
})();
