/* ============================================================
   faq.js — аккордеон частых вопросов на странице «О нас»

   Раньше этот код лежал прямо в about.html. Вынесен, чтобы CSP
   могла запретить инлайн-скрипты (script-src 'self').
   ============================================================ */
function toggleFaq(button) {
  const item = button.closest('.faq-item');
  const answer = item.querySelector('.faq-answer');
  const isOpen = item.classList.contains('open');

  // Сначала закрываем все открытые вопросы
  document.querySelectorAll('.faq-item.open').forEach(openItem => {
    openItem.classList.remove('open');
    openItem.querySelector('.faq-answer').style.maxHeight = '0px';
    openItem.querySelector('.faq-question').setAttribute('aria-expanded', 'false');
  });

  // Если нажали на закрытый — открываем его
  if (!isOpen) {
    item.classList.add('open');
    // scrollHeight может быть нулевым до первой отрисовки — берём запас
    answer.style.maxHeight = (answer.scrollHeight || 600) + 'px';
    button.setAttribute('aria-expanded', 'true');
  }
}
