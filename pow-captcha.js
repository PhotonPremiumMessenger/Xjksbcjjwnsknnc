/* ============================================================
   pow-captcha.js — резервная проверка «я не робот» без
   внешних сервисов (proof-of-work)

   Зачем: основной виджет — Cloudflare Turnstile, но у части
   посетителей он не может работать (сеть до
   challenges.cloudflare.com нестабильна, резидентный IP
   помечен как подозрительный, строгий браузер). Тогда вместо
   виджета сайт сам выдаёт маленькую задачку: подобрать число
   (nonce), чтобы sha256(challenge:nonce) начинался с
   нескольких нулей. Человек ждёт 1–3 секунды, бот платит
   процессором за каждую попытку — массовый перебор паролей
   становится бессмысленным. Вместе с лимитами по IP и
   fail2ban этого достаточно, чтобы формы не превратились
   в дверь без замка.

   Файл работает и в браузере (window.powCaptcha), и в Node
   (module.exports) — так тесты на сервере проверяют и
   sha256, и решатель ровно тем кодом, что видит гость.
   ============================================================ */

(function (root, factory) {
  'use strict';

  var api = factory();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.powCaptcha = api;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  /* ---------------- SHA-256 для ASCII-строк ----------------
     Компактная классическая реализация (правые ротации,
     раундовые константы — первые 32 бита дробной части кубов
     простых чисел). Вход у нас всегда ASCII: hex-челлендж,
     двоеточие и десятичный nonce — поэтому UTF-8-кодировку
     опускаем сознательно, ради простоты и скорости. */

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  /** SHA-256 от ASCII-строки, ответ — hex в нижнем регистре. */
  function sha256Hex(ascii) {
    var length = ascii.length;
    var bitLength = length * 8;

    // Сообщение с дополнением: байты + 0x80 + нули + 64 бита длины
    var paddedLength = (((length + 8) >> 6) + 1) << 6;
    var bytes = new Array(paddedLength);

    var i;

    for (i = 0; i < paddedLength; i += 1) bytes[i] = 0;
    for (i = 0; i < length; i += 1) bytes[i] = ascii.charCodeAt(i) & 0xff;
    bytes[length] = 0x80;

    // Длина в битах — big-endian в последние 8 байт (старшие 4 у нас всегда нули)
    bytes[paddedLength - 1] = bitLength & 0xff;
    bytes[paddedLength - 2] = (bitLength >>> 8) & 0xff;
    bytes[paddedLength - 3] = (bitLength >>> 16) & 0xff;
    bytes[paddedLength - 4] = (bitLength >>> 24) & 0xff;
    bytes[paddedLength - 5] = Math.floor(bitLength / 0x100000000) & 0xff;

    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

    var w = new Array(64);

    for (var block = 0; block < paddedLength; block += 64) {
      for (i = 0; i < 16; i += 1) {
        var j = block + i * 4;
        w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) | 0;
      }

      for (i = 16; i < 64; i += 1) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }

      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;

      for (i = 0; i < 64; i += 1) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + K[i] + w[i]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;

        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }

      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }

    var hex = '';
    var parts = [h0, h1, h2, h3, h4, h5, h6, h7];

    for (i = 0; i < 8; i += 1) {
      var word = parts[i];

      for (var shift = 28; shift >= 0; shift -= 4) {
        hex += '0123456789abcdef'[(word >>> shift) & 0xf];
      }
    }

    return hex;
  }

  /* ---------------- Решатель proof-of-work ---------------- */

  var DEFAULT_BATCH_MS = 48; // считаем порциями, чтобы страница не подвисала

  /**
   * Подбор nonce: sha256(challenge + ':' + nonce) должен
   * начинаться с difficulty шестнадцатеричных нулей.
   *
   * @param {string} challenge — hex-строка от сервера
   * @param {number} difficulty — сколько нулей в начале хэша
   * @param {function} [onTick] — зовётся между порциями
   *   с (провереноВсего, прошлоМс) — для индикатора в слоте
   * @returns {Promise<string>} — nonce десятичной строкой
   */
  function solve(challenge, difficulty, onTick) {
    return new Promise(function (resolve, reject) {
      var prefix = String(challenge) + ':';
      var target = '';
      var nonce = 0;
      var started = Date.now();

      for (var i = 0; i < difficulty; i += 1) target += '0';

      function chunk() {
        var deadline = Date.now() + DEFAULT_BATCH_MS;

        while (Date.now() < deadline) {
          var digest = sha256Hex(prefix + nonce);

          if (digest.slice(0, difficulty) === target) {
            resolve(String(nonce));
            return;
          }

          nonce += 1;

          if (nonce > 999999999999) {
            reject(new Error('nonce overflow'));
            return;
          }
        }

        if (typeof onTick === 'function') {
          try { onTick(nonce, Date.now() - started); } catch (error) { /* индикатор не важен */ }
        }

        setTimeout(chunk, 0);
      }

      chunk();
    });
  }

  /** Просим у сервера свежую задачку. */
  function fetchChallenge() {
    return fetch('/api/auth/captcha/pow', { credentials: 'same-origin' })
      .then(function (response) { return response.json(); })
      .then(function (data) {
        if (!data || !data.ok || !data.pow || !data.pow.challenge) {
          throw new Error('pow challenge unavailable');
        }

        return data.pow;
      });
  }

  /**
   * Полный цикл: задачка → подбор → готовый токен вида
   * pow.<challenge>.<issuedAt>.<expiresAt>.<difficulty>.<signature>.<nonce>
   * (поведенческие сигналы прикрепляет js/captcha.js)
   */
  function fetchAndSolve(onTick) {
    return fetchChallenge().then(function (pow) {
      return solve(pow.challenge, pow.difficulty, onTick).then(function (nonce) {
        return 'pow.' + pow.challenge + '.' + pow.issuedAt + '.' + pow.expiresAt + '.' +
          pow.difficulty + '.' + pow.signature + '.' + nonce;
      });
    });
  }

  return {
    sha256Hex: sha256Hex,
    solve: solve,
    fetchChallenge: fetchChallenge,
    fetchAndSolve: fetchAndSolve
  };
});
