/* Общая шкала уровней: одни и те же пороги в браузере и на сервере.
   Опытом можно открыть только уровни 1–999; 1000 — отдельное решение
   владельца и никогда не вычисляется из присланного клиентом XP. */
(function (root, factory) {
  const levels = factory();
  if (typeof module === 'object' && module.exports) module.exports = levels;
  if (root) root.AniLingoLevels = levels;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_EARNED_LEVEL = 999;
  const HONOR_LEVEL = 1000;
  const LEGACY_LAST_LEVEL = 100;
  const POST_100_STEP = 5050;

  function normaliseXp(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  }

  /** Сохраняем все старые пороги, чтобы не отобрать заработанный уровень. */
  function threshold(level) {
    const number = Number(level);
    if (!Number.isInteger(number) || number < 1 || number > MAX_EARNED_LEVEL) {
      throw new RangeError('Уровень опыта должен быть от 1 до 999');
    }
    const n = Math.min(number, LEGACY_LAST_LEVEL) - 1;
    const legacy = 100 * n + (50 * n * (n - 1)) / 2;
    return legacy + Math.max(0, number - LEGACY_LAST_LEVEL) * POST_100_STEP;
  }

  /** Не доверяет параметру level из запроса и не может выдать 1000. */
  function earnedLevel(xpValue) {
    const xp = normaliseXp(xpValue);
    let low = 1;
    let high = MAX_EARNED_LEVEL;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (xp >= threshold(mid)) low = mid;
      else high = mid - 1;
    }
    return low;
  }

  return Object.freeze({ MAX_EARNED_LEVEL, HONOR_LEVEL, threshold, earnedLevel, normaliseXp });
});
