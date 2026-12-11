/* ============================================================
   phrase-builder.js — конструктор фраз для js/anime.js

   Внутренний инструмент: вставляешь японскую фразу и перевод,
   а он делает остальное — ромадзи, разбор на слова, проверку
   дублей и готовый кусок кода.

   Зачем: фраз к открытию нужно 100–150, и каждая — это jp,
   romaji, перевод, 2–4 слова, тайтл, уровень. Руками это часы
   копипаста и опечаток в ромадзи. Здесь ошибиться в ромадзи
   нельзя: оно считается из каны по таблице, а не печатается.

   Страница ничего не отправляет на сервер: это чистая
   «печатная машинка» в браузере.
   ============================================================ */

'use strict';

/* ---------- Кана → ромадзи ---------- */

// Базовые слоги. Ключи — хирагана, катакана приводится к ней.
const KANA_ROMAJI = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'wo', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
  ゔ: 'vu', ゐ: 'i', ゑ: 'e', ゎ: 'wa',
  ゃ: 'ya', ゅ: 'yu', ょ: 'yo', っ: '', ー: 'ー'
};

// Двухсложные сочетания: きゃ = kya, しゃ = sha, ふぁ = fa…
const KANA_COMBOS = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho', しぇ: 'she',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', ちぇ: 'che',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo', じぇ: 'je',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
  てぃ: 'ti', でぃ: 'di', とぅ: 'tu', どぅ: 'du',
  うぃ: 'wi', うぇ: 'we', うぉ: 'wo',
  つぁ: 'tsa', つぃ: 'tsi', つぇ: 'tse', つぉ: 'tso',
  ゔぁ: 'va', ゔぃ: 'vi', ゔぇ: 've', ゔぉ: 'vo'
};

/** Катакана → хирагана: код катаканы сдвинут на 0x60 вперёд. */
function toHiragana(text) {
  return String(text || '').replace(/[\u30A1-\u30F6]/g, char =>
    String.fromCharCode(char.charCodeAt(0) - 0x60)
  );
}

/** Кана в ромадзи. Кана, а не иероглифы: иероглифы берутся из словаря. */
function kanaToRomaji(text) {
  const kana = toHiragana(text);
  let out = '';
  let geminate = false;

  for (let i = 0; i < kana.length; i += 1) {
    const two = kana.slice(i, i + 2);
    const char = kana[i];

    // っ — удвоение следующей согласной: ちょっと → chotto
    if (char === 'っ') {
      geminate = true;
      continue;
    }

    let romaji = KANA_COMBOS[two];

    if (romaji !== undefined) {
      i += 1;
    } else if (KANA_ROMAJI[char] !== undefined) {
      romaji = KANA_ROMAJI[char];
    } else {
      // Не кана: точка, пробел, иероглиф — оставляем как есть
      out += char;
      geminate = false;
      continue;
    }

    // Долгая гласная катаканы (ー) повторяет предыдущую
    if (romaji === 'ー') {
      const last = out.match(/[aeiou]$/);
      out += last ? last[0] : '';
      geminate = false;
      continue;
    }

    if (geminate && romaji) {
      // っ перед ち даёт tcha → в хэпбёрне это «ccha»: まっちゃ → matcha
      romaji = (romaji[0] === 'c' ? 't' : romaji[0]) + romaji;
      geminate = false;
    }

    out += romaji;
  }

  return out;
}

/* ---------- Что уже есть на сайте ---------- */

const state = {
  romajiTouched: false, // ромадзи поправили руками — не перетираем
  words: new Map(),     // слово → { romaji, ru }
  phrases: [],          // все фразы каталога: для проверки дублей
  titles: [],           // тайтлы: id и название
  ready: false
};

/** Достаёт из текста файла все пары jp/romaji, где есть перевод. */
function parseWordPairs(text) {
  const found = [];

  // Одна строка вида { jp: '心臓', romaji: 'shinzou', ru: 'сердце', ... }
  const pattern = /jp:\s*'([^']+)'[^}]*?romaji:\s*'([^']*)'[^}]*?ru:\s*'([^']*)'/g;
  let match = pattern.exec(text);

  while (match) {
    found.push({ jp: match[1], romaji: match[2], ru: match[3] });
    match = pattern.exec(text);
  }

  return found;
}

/** Достаёт из js/anime.js фразы каталога, чтобы ловить дубли. */
function parsePhrases(text) {
  const found = [];
  const phrasePattern = /phrase:\s*\{\s*jp:\s*'([^']+)',\s*ru:\s*'([^']*)'/g;
  const extraPattern = /jp:\s*'([^']+)',\s*ru:\s*'([^']*)'/g;

  let match = phrasePattern.exec(text);
  while (match) {
    found.push({ jp: match[1], ru: match[2] });
    match = phrasePattern.exec(text);
  }

  match = extraPattern.exec(text);
  while (match) {
    found.push({ jp: match[1], ru: match[2] });
    match = extraPattern.exec(text);
  }

  // Один и тот же текст ловят оба шаблона: оставляем по одной записи
  const seen = new Set();

  return found.filter(item => {
    const key = normalize(item.jp);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Скачивает файлы сайта и наполняет словарь и список дублей. */
async function loadSiteData() {
  const files = ['js/anime.js', 'js/dictionary.js', 'js/lessons-data.js'];
  const texts = await Promise.all(files.map(async file => {
    try {
      const response = await fetch('../' + file, { cache: 'no-store' });
      return response.ok ? await response.text() : '';
    } catch (error) {
      return '';
    }
  }));

  texts.forEach(text => {
    parseWordPairs(text).forEach(pair => {
      if (!state.words.has(pair.jp)) state.words.set(pair.jp, { romaji: pair.romaji, ru: pair.ru });
    });
  });

  state.phrases = parsePhrases(texts[0]);

  // Тайтлы — из каталога: id и русское название
  try {
    const catalog = await fetch('../js/anime.js', { cache: 'no-store' }).then(r => r.text());
    const itemPattern = /id:\s*'([^']+)',\s*title:\s*'([^']+)'/g;
    let match = itemPattern.exec(catalog);

    while (match) {
      state.titles.push({ id: match[1], title: match[2] });
      match = itemPattern.exec(catalog);
    }
  } catch (error) {
    // без списка тайтлов инструмент всё равно работает
  }

  state.ready = true;
}

/* ---------- Разбор фразы ---------- */

const KANJI = /[\u3400-\u4DBF\u4E00-\u9FFF々]/;

// Частицы и связки: в разборе словами они лишние — новичку они и так
// знакомы, а место в карточке занимают
const PARTICLES = new Set(['を', 'は', 'が', 'に', 'で', 'と', 'も', 'へ', 'の', 'や', 'か', 'ね', 'よ', 'ぞ', 'さ']);

const isParticle = token => PARTICLES.has(token.jp);

const isKana = char => /[\u3041-\u309F\u30A1-\u30FFー]/.test(char);

/**
 * Режет фразу на слова.
 * Сначала ищем самое длинное слово из словаря (心臓 раньше 心),
 * иначе собираем кану в слог, а незнакомые иероглифы — в «дырку».
 */
function splitPhrase(phrase) {
  const tokens = [];
  let i = 0;

  while (i < phrase.length) {
    const char = phrase[i];

    // Пунктуация и пробелы: сбрасываем накопленное, сами не в слова
    if (!isKana(char) && !KANJI.test(char)) {
      tokens.push({ jp: char, kind: 'punct' });
      i += 1;
      continue;
    }

    // Самое длинное совпадение со словарём, от 4 знаков к 1
    let matched = null;

    for (let size = Math.min(6, phrase.length - i); size >= 1; size -= 1) {
      const piece = phrase.slice(i, i + size);
      if (state.words.has(piece)) {
        matched = piece;
        break;
      }
    }

    if (matched) {
      const info = state.words.get(matched);
      tokens.push({ jp: matched, kind: 'word', romaji: info.romaji, ru: info.ru });
      i += matched.length;
      continue;
    }

    // Знакомой каны нет — отдаём слог как есть, ромадзи посчитаем по таблице
    if (isKana(char)) {
      tokens.push({ jp: char, kind: 'kana', romaji: kanaToRomaji(char) });
      i += 1;
      continue;
    }

    // Незнакомый иероглиф: тянем всю цепочку, чтобы автор её заметил
    let unknown = '';
    while (i < phrase.length && KANJI.test(phrase[i]) && !state.words.has(unknown + phrase[i])) {
      unknown += phrase[i];
      i += 1;

      if (state.words.has(unknown)) break;
    }

    tokens.push({ jp: unknown, kind: 'unknown' });
  }

  return tokens;
}

/** Ромадзи всей фразы: слова через пробел, пунктуация липнет к слову. */
function phraseRomaji(tokens) {
  return tokens
    .filter(token => token.kind !== 'punct')
    .map(token => token.romaji || '')
    .filter(Boolean)
    .join(' ');
}

/** Ищет слово словаря, которое начинается с этого иероглифа. */
function findWordStartingWith(piece) {
  if (!piece) return null;

  let best = null;

  state.words.forEach((info, jp) => {
    if (!jp.startsWith(piece)) return;
    if (jp.length > piece.length + 3) return;
    if (!best || jp.length < best.jp.length) best = { jp: jp, romaji: info.romaji, ru: info.ru };
  });

  return best;
}

/** Убирает всё, кроме каны и иероглифов: так сравниваем дубли. */
const normalize = text => String(text || '')
  .replace(/[\s。、！？!?.,…「」『』()（）ー~〜\-—]/g, '')
  .toLowerCase();

/* ---------- Проверки ---------- */

function buildChecks(phrase, ru, tokens) {
  const checks = [];
  const add = (level, text) => checks.push({ level: level, text: text });

  if (!phrase.trim()) add('bad', 'Пустая фраза');
  if (!ru.trim()) add('bad', 'Нет перевода');

  const bare = normalize(phrase);

  if (bare.length > 18) add('warn', 'Длинновато: ' + bare.length + ' знаков. Для карточки лучше до 18');
  if (bare.length && bare.length < 3) add('warn', 'Слишком коротко — непонятно без контекста');
  if (/[A-Za-z]/.test(phrase)) add('warn', 'В японской части латиница — так точно задумано?');

  const duplicate = state.phrases.find(item => normalize(item.jp) === bare);
  if (duplicate) add('bad', 'Такая фраза уже есть: «' + duplicate.jp + '» — ' + duplicate.ru);

  const words = tokens.filter(token => token.kind === 'word');
  if (!words.length && bare.length > 2) add('warn', 'Ни одного слова из словаря: разбор не получится');
  if (words.length < 2 && bare.length > 6) add('warn', 'Меньше двух слов в разборе — добавь слова вручную');

  tokens.filter(token => token.kind === 'unknown').forEach(token => {
    // 捧げよ — это 捧げる в другой форме: подсказываем слово целиком,
    // иначе автор ищет его по одному иероглифу и бросает
    const guess = findWordStartingWith(token.jp);

    add('warn', guess
      ? 'Нет в словаре: ' + token.jp + ' — похоже на ' + guess.jp + ' (' + guess.romaji + '), ру: ' + guess.ru
      : 'Нет в словаре: ' + token.jp + ' — посчитай ромадзи сам и добавь слово');
  });

  if (!checks.length) add('ok', 'Проверки пройдены');
  return checks;
}

/* ---------- Вывод ---------- */

const esc = text => String(text == null ? '' : text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const quote = text => "'" + String(text || '').replace(/'/g, "\\'") + "'";

function animeSnippet(phrase, ru, context, tokens) {
  const words = tokens
    .filter(token => token.kind === 'word' && !isParticle(token))
    .slice(0, 4)
    .map(token => '      { jp: ' + quote(token.jp) + ', romaji: ' + quote(token.romaji)
      + ', ru: ' + quote(token.ru) + ' }')
    .join(',\n');

  return '    phrase: { jp: ' + quote(phrase) + ', ru: ' + quote(ru) + ' },\n'
    + '    context: ' + quote(context) + ',\n'
    + '    words: [\n' + words + '\n    ]';
}

/** Строка для карты ANIME_ROMAJI: '心臓を捧げよ': 'Shinzou o sasageyo', */
function romajiSnippet(phrase, romaji) {
  const pretty = romaji ? romaji[0].toUpperCase() + romaji.slice(1) : '';
  return '  ' + quote(phrase) + ': ' + quote(pretty) + ',';
}

function dictionarySnippet(tokens, level, tag) {
  return tokens
    .filter(token => (token.kind === 'word' && !isParticle(token)) || token.kind === 'unknown')
    .map(token => '  { jp: ' + quote(token.jp) + ', romaji: ' + quote(token.romaji || '')
      + ', ru: ' + quote(token.ru || '') + ', level: ' + quote(level) + ', tag: ' + quote(tag) + ' },')
    .join('\n');
}

/* ---------- Интерфейс ---------- */

function el(id) {
  return document.getElementById(id);
}

function copyButton(text, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pb-copy';
  button.textContent = label || 'Скопировать';

  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Скопировано ✓';
      setTimeout(() => { button.textContent = label || 'Скопировать'; }, 1500);
    } catch (error) {
      // Буфер обмена запрещён (http, старый браузер) — выделяем текст
      const area = button.parentElement.querySelector('textarea, pre');
      if (area) {
        const range = document.createRange();
        range.selectNodeContents(area.tagName === 'TEXTAREA' ? area : area);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      button.textContent = 'Выделено — Ctrl+C';
    }
  });

  return button;
}

function render() {
  if (!state.ready) return;

  const phrase = el('pbJp').value;
  const ru = el('pbRu').value;
  const context = el('pbContext').value;
  const level = el('pbLevel').value;
  const tag = el('pbTag').value || 'Аниме';

  const tokens = splitPhrase(phrase);
  const romaji = phraseRomaji(tokens);

  // Разбор словами: что нашлось и как звучит
  const wordList = el('pbWords');
  wordList.innerHTML = tokens.map(token => {
    if (token.kind === 'punct') return '';

    const cls = token.kind === 'unknown' ? 'pb-token is-unknown'
      : token.kind === 'kana' ? 'pb-token is-kana'
        : 'pb-token';

    return '<span class="' + cls + '">'
      + '<b>' + esc(token.jp) + '</b>'
      + '<i>' + esc(token.romaji || '—') + '</i>'
      + '<s>' + esc(token.ru || (token.kind === 'unknown' ? 'нет в словаре' : '')) + '</s>'
      + '</span>';
  }).join('');

  // Ромадзи считается само, но если в фразе есть слово не из словаря,
  // автору придётся дописать чтение руками — поэтому поле не readonly
  if (!state.romajiTouched) el('pbRomaji').value = romaji;

  const checks = buildChecks(phrase, ru, tokens);
  el('pbChecks').innerHTML = checks.map(check =>
    '<li class="pb-check is-' + check.level + '">' + esc(check.text) + '</li>'
  ).join('');

  // Готовые куски
  const anime = animeSnippet(phrase, ru, context, tokens);
  const dict = dictionarySnippet(tokens, level, tag);
  const romajiLine = phrase ? romajiSnippet(phrase, el('pbRomaji').value) : '';

  fillOutput('pbOutAnime', anime);
  fillOutput('pbOutDict', dict);
  fillOutput('pbOutRomaji', romajiLine);
}

/** Кладёт текст в поле вывода и обновляет кнопку «Скопировать». */
function fillOutput(id, text) {
  const box = el(id);
  box.value = text;

  const holder = box.parentElement.querySelector('.pb-copy-holder');
  if (!holder) return;

  holder.innerHTML = '';
  holder.appendChild(copyButton(text));
}

/** Собирает список тайтлов в выпадающий список. */
function fillTitles() {
  const select = el('pbTitle');
  if (!select) return;

  select.innerHTML = '<option value="">— выбери тайтл —</option>'
    + state.titles.map(item => '<option value="' + esc(item.id) + '">' + esc(item.title) + '</option>').join('');
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadSiteData();

  fillTitles();
  render();

  ['pbRu', 'pbContext', 'pbLevel', 'pbTag'].forEach(id => {
    const field = el(id);
    if (field) field.addEventListener('input', render);
  });

  el('pbJp').addEventListener('input', () => {
    state.romajiTouched = false;
    render();
  });

  el('pbRomaji').addEventListener('input', () => {
    state.romajiTouched = true;
    render();
  });

  el('pbTitle').addEventListener('change', () => {
    const id = el('pbTitle').value;
    const found = state.titles.find(item => item.id === id);
    if (found) el('pbTag').value = 'Аниме · ' + found.title;
  });

  // Открыть каталог рядом: удобно смотреть, какие фразы уже есть
  el('pbOpenCatalog').addEventListener('click', () => {
    window.open('../anime.html', '_blank', 'noopener');
  });
});

window.phraseBuilder = { kanaToRomaji: kanaToRomaji, splitPhrase: splitPhrase, normalize: normalize };
