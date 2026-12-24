#!/usr/bin/env node
'use strict';

/**
 * B-97 — единый тестовый раннер STRUCHORD (`quick` / `affected` / `full`).
 *
 * Правила и подтверждённое R8-резюме — в dev/specs/b97-test-runner.md.
 *
 * Главные гарантии:
 *  - режим quick — фиксированный список чистых Node-тестов ядра (без Chromium и без
 *    загрузки STRUCHORD.html в jsdom) + 5 быстрых проверенных jsdom-тестов на
 *    загрузку приложения, добавление аккорда и сохранение/открытие песни;
 *  - affected — всегда quick-ядро + тесты изменённых файлов и тесты, найденные по
 *    именам функций/методов/стрелочных функций, CSS-селекторам и конкретным именам
 *    из изменённых строк и их окружения; без карты подсистем;
 *  - правка без найденных тестов — UNCOVERED (exit 1, база не двигается), пока её
 *    не закроет чистый full или владелец явно не согласует команду
 *    `bash dev/run-tests.sh affected --accept-uncovered`;
 *  - браузерные тесты получают свой сервер и STRUCHORD_URL, идут параллельно
 *    (но одновременно запущенных Chromium — не больше 3), пишут раздельные логи;
 *  - после основного прогона упавшие FAIL один раз перезапускаются строго по
 *    одному; прошедший при повторе — FLAKY (exit 2, не «обычный успех», база не двигается);
 *  - 0 означает только полностью чистый прогон (0 FAIL, 0 INFRA, 0 FLAKY, 0 непринятых
 *    UNCOVERED, без прерывания); INFRA строго про запуск Chromium.
 *
 * Важно про сервер и child_process:
 * HTTP-сервер живёт в процессе этого раннера. Поэтому все синхронные вызовы git
 * делаются ДО запуска сервера (фаза планирования) и НЕ вызываются во время жизни
 * сервера. Запуск тестов — только асинхронный spawn с отдельной группой процессов.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT_DEFAULT = path.resolve(__dirname, '..');
const DEFAULT_TIMEOUT_MS = 120000;       // 120 с — таймаут одного теста по умолчанию
const QUICK_BUDGET_MS = 60000;           // 60 с — мягкий бюджет quick (отчёт, без молчаливого удаления)
const TOO_MANY_TERM_TESTS = 25;          // порог «одно имя тянет слишком много тестов»
const MAX_BROWSERS_PARALLEL = 3;         // одновременно запущенных браузерных тестов (и их Chromium)
const BASE_FILE_NAME = 'struchord-test-base.json';
const LOG_CAP_CHARS = 4 * 1024 * 1024;    // максимум хвоста вывода в памяти на один запуск

/**
 * Постоянное ядро quick — фиксированный явный список.
 * Чистые Node-тесты: без jsdom, без Chromium, проверяют реальные срезы логики
 * приложения (часы/клик по аккорду, ноты звучащего аккорда на клавишах, переходы
 * pad, структура повторов/вольт/D.C./D.S., ZIP-рантайм, разбор SMF MIDI).
 */
const QUICK_PURE = [
  'dev/tests/b12-gpx-container.js',
  'dev/tests/b39-key-highlight-0786.js',
  'dev/tests/b39-pad-glide-0782.js',
  'dev/tests/b39-pad-structure-0783.js',
  'dev/tests/b12-gp78-zip.js',
  'dev/tests/b12-midi-container.js',
];

/**
 * 5 быстрых jsdom-тестов — все из 13 прошедших в разрешённом замере на 0.909
 * (разовый замер кандидатов, выполнен вне Git) и завершившихся
 * кодом 0 за 5,04–9,85 с. Список постоянный: тесты не «выбывают» из списка при
 * нестабильности (FLAKY только сообщается и не двигает базу).
 *  - загрузка приложения без ошибок: b662-dev-palette-runtime.js (runScripts:'dangerously',
 *    слушатель window 'error' + повторный бросок ошибки при проверке, реальный клик по
 *    devPanelTrigger и открытие панели диагностики с версией), page-integrity.js (исполняет
 *    скрипты в jsdom runScripts:'dangerously', чистота DOM на load, парс всех <script>,
 *    синхронность версии и CACHE_NAME по динамическому чтению версии из HTML);
 *  - аккорд добавляется: b23-minus-full-record.js (после addChordAfter из одного события
 *    реально возникают две ячейки и проверяется звучание обеих — soundingText(0) и soundingText(1)),
 *    b24-store.js (addChordAfter проходит через Store как команда cell/add, а addSquare —
 *    как square/add — именно добавление квадрата/клетки, а не замена готового events);
 *  - песня сохраняется и открывается: b74-barre-off.js (изменение песни, saveCurrentSong(),
 *    loadSong(idx) из localStorage и проверка сохранившихся данных).
 * Ни один из этих тестов не сверяет захардкоженный номер версии.
 */
const QUICK_JSDOM = [
  'dev/tests/b662-dev-palette-runtime.js',
  'dev/tests/page-integrity.js',
  'dev/tests/b23-minus-full-record.js',
  'dev/tests/b24-store.js',
  'dev/tests/b74-barre-off.js',
];

const QUICK_FILES = Object.freeze([...QUICK_PURE, ...QUICK_JSDOM]);

const QUICK_GROUP_TITLES = {
  pure: 'Чистые Node-тесты ядра (без jsdom и Chromium)',
  jsdomLoad: 'jsdom: приложение грузится без ошибок / целостно',
  jsdomChord: 'jsdom: аккорд добавляется',
  jsdomSaveOpen: 'jsdom: песня сохраняется и открывается',
};

const QUICK_FILE_GROUP = {
  'dev/tests/b12-gpx-container.js': 'pure',
  'dev/tests/b39-key-highlight-0786.js': 'pure',
  'dev/tests/b39-pad-glide-0782.js': 'pure',
  'dev/tests/b39-pad-structure-0783.js': 'pure',
  'dev/tests/b12-gp78-zip.js': 'pure',
  'dev/tests/b12-midi-container.js': 'pure',
  'dev/tests/b662-dev-palette-runtime.js': 'jsdomLoad',
  'dev/tests/page-integrity.js': 'jsdomLoad',
  'dev/tests/b23-minus-full-record.js': 'jsdomChord',
  'dev/tests/b24-store.js': 'jsdomChord',
  'dev/tests/b74-barre-off.js': 'jsdomSaveOpen',
};

// Общие слова, которые сами по себе не показывают, какой тест запускать.
const STOP_WORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'async', 'await', 'true', 'false', 'null',
  'undefined', 'this', 'window', 'document', 'Math', 'JSON', 'Object', 'Array', 'String', 'Number',
  'Boolean', 'Promise', 'length', 'push', 'slice', 'splice', 'concat', 'includes', 'indexOf', 'forEach',
  'filter', 'reduce', 'find', 'findIndex', 'some', 'every', 'map', 'join', 'split', 'replace',
  'match', 'test', 'toString', 'parseInt', 'parseFloat', 'isNaN', 'assign', 'entries', 'keys', 'values',
  'fromEntries', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'console', 'error', 'warn',
  'log', 'info', 'catch', 'throw', 'Error', 'new', 'export', 'module', 'require', 'default',
  'class', 'extends', 'static', 'super', 'yield', 'else', 'switch', 'case', 'break', 'continue',
  'typeof', 'instanceof', 'delete', 'void', 'in', 'of', 'for', 'while', 'do', 'style',
  'width', 'height', 'left', 'right', 'top', 'bottom', 'margin', 'padding', 'color', 'display',
  'position', 'overflow', 'zIndex', 'opacity', 'transform', 'transition', 'background', 'border', 'className', 'classList',
  'add', 'remove', 'toggle', 'contains', 'dataset', 'children', 'childNodes', 'parentElement', 'parentNode', 'appendChild',
  'removeChild', 'createElement', 'createTextNode', 'getElementById', 'querySelector', 'querySelectorAll', 'getAttribute', 'setAttribute', 'removeAttribute', 'addEventListener',
  'removeEventListener', 'dispatchEvent', 'preventDefault', 'stopPropagation', 'value', 'text', 'textContent', 'innerHTML', 'innerText', 'html',
  'body', 'head', 'id', 'data', 'item', 'items', 'list', 'node', 'elem', 'element',
  'event', 'target', 'currentTarget', 'options', 'params', 'args', 'argv', 'opts', 'props', 'ctx',
  'context', 'res', 'req', 'response', 'request', 'render', 'update', 'refresh', 'draw', 'show',
  'hide', 'open', 'close', 'start', 'stop', 'active', 'visible', 'selected', 'hidden', 'disabled',
  'enabled', 'checked', 'state', 'status', 'type', 'mode', 'kind', 'name', 'label', 'title',
  'size', 'count', 'total', 'index', 'idx', 'num', 'prev', 'next', 'cur', 'curr',
  'val', 'vals', 'str', 'str2', 'arr', 'obj', 'key', 'sections', 'section', 'squares',
  'square', 'events', 'playback', 'playing', 'paused', 'path', 'file', 'dir', 'filename', 'filepath',
  'existsSync', 'readFileSync', 'writeFileSync', 'statSync', 'resolve', 'dirname', 'basename', 'execFileSync', 'spawnSync', 'spawn',
  'execFile', 'process', 'timeout', 'interval', 'timer', 'delay', 'wait', 'sleep', 'assert', 'strict',
  'equal', 'deepEqual', 'check', 'expect', 'should', 'must', 'then', 'done', 'finish', 'ready',
  'init', 'setup', 'cleanup', 'wrapper', 'overlay', 'modal', 'button', 'btn', 'panel', 'container',
  'block', 'row', 'col', 'ok', 'okCount', 'bad', 'fail', 'failed', 'pass', 'passed',
  'tests', 'suite', 'span', 'div', 'input', 'select', 'option', 'textarea', 'form', 'table',
  'tr', 'td', 'th', 'range', 'inline', 'flex', 'grid', 'none', 'auto', 'solid',
  'bold', 'center', 'middle', 'normal', 'round', 'ceil', 'floor', 'abs', 'min', 'max',
  'pow', 'sqrt', 'random', 'sin', 'cos', 'tan', 'atan2', 'parse', 'stringify', 'string',
  'number', 'array', 'object', 'trim', 'trimStart', 'trimEnd', 'toLowerCase', 'toUpperCase', 'toFixed', 'toPrecision',
  'padStart', 'padEnd', 'repeat', 'startsWith', 'endsWith', 'charAt', 'charCodeAt', 'codePointAt', 'fromCharCode', 'localeCompare',
  'substr', 'substring', 'subarray', 'fill', 'copyWithin', 'reverse', 'sort', 'flat', 'flatMap', 'from',
  'isArray', 'isInteger', 'isFinite', 'setProperty', 'getPropertyValue', 'removeProperty', 'getComputedStyle', 'getBoundingClientRect', 'createElementNS', 'getElementsByClassName',
  'insertBefore', 'replaceChild', 'cloneNode', 'closest', 'matches', 'focus', 'blur', 'click', 'submit', 'dispatch',
  'emit', 'oninput', 'onchange', 'onclick', 'onkeydown', 'onkeyup', 'onmousedown', 'onmouseup', 'mousemove', 'mousedown',
  'mouseup', 'keydown', 'keyup', 'keypress', 'keyCode', 'which', 'shiftKey', 'ctrlKey', 'altKey', 'metaKey',
  'confirm', 'alert', 'prompt', 'localStorage', 'sessionStorage', 'getItem', 'setItem', 'removeItem', 'clear', 'Date',
  'now', 'getTime', 'performance', 'Set', 'Map', 'WeakMap', 'WeakSet', 'RegExp', 'TypeError', 'navigator',
  'location', 'history', 'URL', 'Blob', 'File', 'AudioContext', 'OfflineAudioContext', 'webkitAudioContext', 'createOscillator', 'createGain',
  'createBufferSource', 'connect', 'disconnect', 'frequency', 'gain', 'currentTime', 'destination', 'red', 'green', 'blue',
  'white', 'black', 'transparent', 'inherit', 'initial', 'important', 'pointer', 'cursor', 'relative', 'absolute',
  'fixed', 'sticky', 'inline-block', 'radius', 'shadow', 'outline', 'dashed', 'dotted', 'gap', 'flexDirection',
  'alignItems', 'justifyContent', 'flexWrap', 'gridTemplateColumns', 'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'letterSpacing', 'textAlign',
  'whiteSpace', 'textOverflow', 'userSelect', 'touchAction', 'pointerEvents', 'NaN', 'Infinity', 'self', 'parent', 'frame',
  'frames', 'src', 'href', 'rel', 'lang', 'role', 'aria', 'tabindex', 'alt', 'svg',
  'viewBox', 'stroke', 'strokeWidth', 'd', 'x', 'y', 'cx', 'cy', 'r', 'rx',
  'ry', 'points', 'step', 'readonly', 'placeholder', 'required', 'autofocus', 'chord', 'note', 'notes',
  'beat', 'bar', 'bars', 'sec', 'track', 'tracks', 'time', 'pos',
]);

// Имена методов-колбэков: правка внутри их колбэка должна подниматься выше к своей функции.
const CALLBACK_NAMES = new Set([
  'forEach', 'map', 'filter', 'reduce', 'reduceRight', 'some', 'every', 'find', 'findIndex',
  'then', 'catch', 'finally', 'setTimeout', 'setInterval', 'requestAnimationFrame',
  'addEventListener', 'removeEventListener', 'subscribe', 'on', 'once', 'callback', 'cb',
]);

const NON_FUNCTION_KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'with', 'return', 'do', 'else', 'try']);

const DOC_META_FILES = new Set([
  'README.md', 'ROADMAP.md', 'CHANGELOG.md', '.gitignore', '.gitattributes', '.editorconfig',
  'package-lock.json', 'LICENSE', 'LICENSE.md',
]);

function toPosix(p) {
  return String(p).replace(/\\/g, '/');
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatSec(ms) {
  return (ms / 1000).toFixed(2) + ' с';
}

// ---------------------------------------------------------------------------
// Git (только синхронно ДО старта HTTP-сервера — серверу нужен цикл событий Node!)
// ---------------------------------------------------------------------------

function runGit(rootDir, args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (err) {
    if (allowFail) return null;
    const stderr = err && err.stderr ? String(err.stderr).trim() : '';
    throw new Error(`git ${args.join(' ')}: ${stderr || (err && err.message) || 'ошибка'}`);
  }
}

function resolveCommit(rootDir, ref) {
  const out = runGit(rootDir, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { allowFail: true });
  return out ? out.trim() : null;
}

function gitDirAbs(rootDir) {
  const out = runGit(rootDir, ['rev-parse', '--absolute-git-dir'], { allowFail: true });
  return out ? out.trim() : path.join(rootDir, '.git');
}

function baseFilePath(rootDir) {
  return path.join(gitDirAbs(rootDir), BASE_FILE_NAME);
}

function readBaseFile(rootDir) {
  try {
    const raw = fs.readFileSync(baseFilePath(rootDir), 'utf8');
    const data = JSON.parse(raw);
    return data && typeof data.commit === 'string' ? data : null;
  } catch (_) {
    return null;
  }
}

function writeBaseFile(rootDir, info) {
  const file = baseFilePath(rootDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify({
    commit: info.commit,
    setAt: new Date().toISOString(),
    source: info.source || 'run',
    mode: info.mode || null,
  }, null, 2) + '\n');
  fs.renameSync(tmp, file);
  return file;
}

function getHeadAndDirty(rootDir) {
  const commit = resolveCommit(rootDir, 'HEAD');
  const status = commit === null
    ? ''
    : runGit(rootDir, ['status', '--porcelain', '--untracked-files=normal'], { allowFail: true }) || '';
  const branchOut = runGit(rootDir, ['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true });
  return {
    commit,
    uncommitted: commit === null ? true : status.trim().length > 0,
    branch: branchOut ? branchOut.trim() : '',
  };
}

function resolveBaseForAffected(rootDir, baseArg) {
  if (baseArg) {
    const commit = resolveCommit(rootDir, baseArg);
    if (!commit) throw new Error(`Некорректный ref для --base: «${baseArg}» (коммит не найден)`);
    return { commit, source: 'cli', note: `задана вручную через --base ${baseArg}` };
  }
  const stored = readBaseFile(rootDir);
  if (stored && resolveCommit(rootDir, stored.commit)) {
    const commit = resolveCommit(rootDir, stored.commit);
    return { commit, source: 'file', note: `из локального файла .git/${BASE_FILE_NAME}` };
  }
  const parent = resolveCommit(rootDir, 'HEAD~1');
  if (parent) {
    const why = !stored
      ? 'файла локальной базы ещё нет'
      : 'коммит из локального файла базы отсутствует в этом репозитории';
    return { commit: parent, source: 'head~1', note: `${why} — взята HEAD~1` };
  }
  const head = resolveCommit(rootDir, 'HEAD');
  if (head) {
    return { commit: head, source: 'head', note: 'файла базы нет и HEAD~1 недоступен — взята HEAD' };
  }
  // Репозиторий вообще без коммитов: сравниваем с пустым деревом Git.
  return { commit: '4b825dc642cb6eb9a060e54bf8d69288fbee4904', source: 'empty-tree', note: 'в репозитории нет коммитов — diff от пустого дерева' };
}

/**
 * Снимок изменений относительно базы: `git diff <база>` (база против рабочего дерева,
 * включая staged и unstaged изменения) + untracked-файлы через `git ls-files --others`.
 */
function computeChangedSnapshot(rootDir, baseCommit) {
  const diffOut = runGit(rootDir, ['diff', '--name-only', '-z', baseCommit, '--']) || '';
  const untrackedOut = runGit(rootDir, ['ls-files', '--others', '--exclude-standard', '-z']) || '';
  const untrackedSet = new Set(untrackedOut.split('\0').filter(Boolean).map(toPosix));
  const changedSet = new Set();
  for (const raw of diffOut.split('\0').filter(Boolean)) changedSet.add(toPosix(raw));
  for (const u of untrackedSet) changedSet.add(u);

  const diffByFile = {};
  const fileContents = {};
  for (const rel of [...changedSet].sort()) {
    if (rel.startsWith('.test-results/') || rel.startsWith('node_modules/')) continue;
    const abs = path.join(rootDir, rel);
    const exists = fs.existsSync(abs);
    const isFile = exists ? fs.statSync(abs).isFile() : false;
    let status = untrackedSet.has(rel) ? 'untracked' : (exists ? 'modified' : 'deleted');
    const hunks = [];
    if (status === 'untracked' && isFile) {
      const content = readTextSafe(abs);
      fileContents[rel] = content;
      const lineCount = content ? content.split('\n').length : 1;
      hunks.push({ start: 1, end: Math.max(1, lineCount), addedLines: content ? content.split('\n') : [], removedLines: [], fullFile: true });
    } else if (status !== 'deleted' && isFile) {
      fileContents[rel] = readTextSafe(abs);
      const rawDiff = runGit(rootDir, ['diff', '--no-color', '--no-ext-diff', '--unified=0', baseCommit, '--', rel]) || '';
      hunks.push(...parseUnifiedZeroDiff(rawDiff));
    }
    diffByFile[rel] = { status, exists: exists && isFile, hunks };
  }
  return { diffByFile, fileContents, changedFiles: Object.keys(diffByFile).sort() };
}

function readTextSafe(abs) {
  try {
    const buf = fs.readFileSync(abs);
    // Не пытаемся парсить бинарники как текст: если много NUL в начале — это бинарник.
    const head = buf.subarray(0, Math.min(buf.length, 8000));
    if (head.includes(0)) return null;
    return buf.toString('utf8');
  } catch (_) {
    return null;
  }
}

function parseUnifiedZeroDiff(raw) {
  const hunks = [];
  let current = null;
  for (const line of raw.split('\n')) {
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (m) {
      const newStart = parseInt(m[1], 10);
      const countNew = m[2] === undefined ? 1 : parseInt(m[2], 10);
      current = {
        start: countNew > 0 ? newStart : Math.max(1, newStart),
        end: countNew > 0 ? newStart + countNew - 1 : Math.max(1, newStart + 1),
        addedLines: [],
        removedLines: [],
        fullFile: false,
      };
      hunks.push(current);
      continue;
    }
    if (!current || line.startsWith('diff --git') || line.startsWith('--- ') || line.startsWith('+++ ')) {
      if (line.startsWith('diff --git')) current = null;
      continue;
    }
    if (line.startsWith('+')) current.addedLines.push(line.slice(1));
    else if (line.startsWith('-')) current.removedLines.push(line.slice(1));
  }
  return hunks;
}

// ---------------------------------------------------------------------------
// Поиск корпуса тестов и классификация браузерных / jsdom / чистого Node
// ---------------------------------------------------------------------------

function listTestCorpus(rootDir) {
  const dir = path.join(rootDir, 'dev', 'tests');
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (_) {
    return [];
  }
  return names
    .filter((name) => name.endsWith('.js') && fs.statSync(path.join(dir, name)).isFile())
    .sort()
    .map((name) => `dev/tests/${name}`);
}

/**
 * Признак прямого запуска браузера в исходнике теста (без привязки к имени файла:
 * некоторые *-browser.js грузят puppeteer не прямым require('puppeteer'), но все
 * запускают его через .launch(...)).
 */
/**
 * Признак прямого запуска браузера в исходнике теста: вызов идентификатор.launch(
 * (puppeteer.launch(, pp.launch( — у минифицированных в один вызов тестов тоже).
 * Важно: перед точкой стоит непосредственно идентификатор, а не пробел после двоеточия —
 * поэтому текстовые упоминания «.launch(» в описаниях самотестов не считаются запуском Chromium.
 */
function isBrowserSourceText(src) {
  return /\b[A-Za-z_$][\w$]*\.launch\s*\(/.test(String(src || ''));
}

/**
 * Типы всех тестов корпуса. Учитывает и транзитивный случай: например,
 * b39-auto-controls-0762.js не содержит вызова .launch сам, но через child_process
 * запускает другие браузерные тесты.
 */
function computeTestKinds(rootDir, relPaths = null) {
  const list = relPaths || listTestCorpus(rootDir);
  const sources = {};
  for (const rel of list) {
    try { sources[rel] = fs.readFileSync(path.join(rootDir, rel), 'utf8'); } catch (_) { sources[rel] = ''; }
  }
  const browser = new Set(list.filter((rel) => isBrowserSourceText(sources[rel])));
  const jsdom = new Set(list.filter((rel) => !browser.has(rel) && /\brequire\s*\(\s*['"]jsdom['"]\s*\)/.test(sources[rel])));

  const usesChildProcess = (txt) => /require\s*\(\s*['"](?:node:)?child_process['"]\s*\)|from\s+['"](?:node:)?child_process['"]/.test(txt);
  // Транзитивная зависимость через child_process на конкретные dev/tests/*.js (имена файлов-детей в литералах).
  for (const rel of list) {
    if (!usesChildProcess(sources[rel])) continue;
    const deps = new Set();
    const re = /['"]([\w.-]+\.js)['"]/g;
    let m;
    while ((m = re.exec(sources[rel])) !== null) {
      const candidate = `dev/tests/${m[1]}`;
      if (Object.prototype.hasOwnProperty.call(sources, candidate)) deps.add(candidate);
    }
    for (const dep of deps) {
      if (browser.has(dep)) browser.add(rel);
    }
  }
  // Повторный проход на цепочки обёрток (порядок детерминирован).
  let grew = true;
  while (grew) {
    grew = false;
    for (const rel of list) {
      if (browser.has(rel)) continue;
      if (!usesChildProcess(sources[rel])) continue;
      const re = /['"]([\w.-]+\.js)['"]/g;
      let m;
      while ((m = re.exec(sources[rel])) !== null) {
        const dep = `dev/tests/${m[1]}`;
        if (browser.has(dep)) { browser.add(rel); grew = true; }
      }
    }
  }

  const kinds = new Map();
  for (const rel of list) {
    const kind = browser.has(rel) ? 'browser' : (jsdom.has(rel) ? 'jsdom' : 'node');
    kinds.set(rel, { browser: browser.has(rel), kind });
  }
  return kinds;
}

function isDocMetaPath(rel) {
  const p = toPosix(rel);
  if (DOC_META_FILES.has(p)) return true;
  if (p.startsWith('dev/specs/') && p.endsWith('.md')) return true;
  if (p.endsWith('.md') && !p.startsWith('dev/tests/')) return true;
  return false;
}

function isChangedTestFile(rel) {
  return /^dev\/tests\/[^/]+\.js$/.test(toPosix(rel));
}

// ---------------------------------------------------------------------------
// Индекс функций, методов, стрелочных функций и CSS-правил файла (без зависимостей)
// ---------------------------------------------------------------------------

function computeLineOffsets(text) {
  const offsets = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) offsets.push(i + 1);
  }
  return offsets;
}

function posToLine(offsets, pos) {
  let lo = 0, hi = offsets.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (offsets[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1; // 1-based
}

function extractFnNameFromHeader(headerRaw) {
  const h = headerRaw.replace(/\s+/g, ' ').trim();
  if (!h || h.startsWith('<!--')) return null;

  // class Foo {
  const classM = /\bclass\s+([A-Za-z_$][\w$]*)\s*(?:extends\s+[^\s{]+)?\s*$/.exec(h);
  if (classM) return { name: classM[1], kind: 'class' };

  // function foo(...) / async function* foo(...)
  const fnM = /(?:^|[^\w$])(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*$/.exec(h);
  if (fnM) return { name: fnM[1], kind: 'function' };

  // const foo = (...) =>  /  let foo = async x =>
  const arrowM = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*$/.exec(h);
  if (arrowM) return { name: arrowM[1], kind: 'arrow' };

  // obj.method = function(...) или foo = function(...) / foo: function(...) в объекте
  const exprFnM = /(?:^|[,{;\s])(?:[A-Za-z_$][\w$]*\.)*([A-Za-z_$][\w$]*)\s*[:=]\s*(?:async\s+)?function\s*\*?\s*(?:[A-Za-z_$][\w$]*)?\s*\([^)]*\)\s*$/.exec(h);
  if (exprFnM && !CALLBACK_NAMES.has(exprFnM[1])) return { name: exprFnM[1], kind: 'function' };
  const plainAssignFn = /(?:^|[,{;\s])function\s*\([^)]*\)\s*$/.exec(h);

  // метод класса или объекта: foo(...) { / async foo(...) { / get foo() { (но НЕ if/for/while)
  const methM = /(?:^|[,{;\n]\s*|\s)(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*$/.exec(h);
  if (methM) {
    const name = methM[1];
    if (!NON_FUNCTION_KEYWORDS.has(name) && !CALLBACK_NAMES.has(name) && name !== 'function') {
      // Убедимся, что это объявление метода, а не просто вызов `foo(...) {` (редкость) внутри строки.
      return { name, kind: plainAssignFn ? 'function' : 'method' };
    }
  }
  return null;
}

/**
 * Потокенный сканер HTML-элементов <script> и <style> (как в браузере):
 *  - пропускает HTML-комментарии <!-- ... -->;
 *  - <script ...> ищет закрывающий </script> целиком на HTML-уровне (допустим даже
 *    на той же строке, как <script src="./keyboard-audio.js"></script>);
 *  - <style ...> ищет </style>; слова «<style» в JS-строках и комментариях внутри
 *    <script> никогда не попадаются, потому что мы в них вообще не заглядываем.
 */
function scanHtmlElements(text) {
  const els = [];
  const n = text.length;
  let i = 0;
  function isTagBoundary(ch) { return ch === '>' || ch === '/' || ch === undefined || /\s/.test(ch); }
  function findOpenTagEnd(pos) {
    let q = null;
    for (let k = pos; k < n; k++) {
      const c = text[k];
      if (q) { if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      if (c === '>') return k;
    }
    return n - 1;
  }

  while (i < n) {
    const lt = text.indexOf('<', i);
    if (lt === -1) break;
    i = lt;
    if (text.startsWith('<!--', i)) {
      const ce = text.indexOf('-->', i + 4);
      i = ce === -1 ? n : ce + 3;
      continue;
    }
    const nextChar = text[i + 7]; // '<script' — 7 символов, следующий символ text[i+7] должен быть '>', '/' или пробелом
    if (text.startsWith('<script', i) && isTagBoundary(nextChar)) {
      const openEnd = findOpenTagEnd(i);
      const attrs = text.slice(i + 7, openEnd);
      const closeRe = /<\/script\s*>/ig;
      closeRe.lastIndex = openEnd + 1;
      const cm = closeRe.exec(text);
      const closeStart = cm ? cm.index : n;
      const closeEnd = cm ? cm.index + cm[0].length : n;
      els.push({ kind: 'script', attrs, openStart: i, contentStart: openEnd + 1, contentEnd: closeStart, closeEnd, end: closeEnd });
      i = closeEnd;
      continue;
    }
    const nextStyleChar = text[i + 6]; // '<style' — 6 символов
    if (text.startsWith('<style', i) && isTagBoundary(nextStyleChar)) {
      const openEnd = findOpenTagEnd(i);
      const attrs = text.slice(i + 6, openEnd);
      const closeRe = /<\/style\s*>/ig;
      closeRe.lastIndex = openEnd + 1;
      const cm = closeRe.exec(text);
      const closeStart = cm ? cm.index : n;
      const closeEnd = cm ? cm.index + cm[0].length : n;
      els.push({ kind: 'style', attrs, openStart: i, contentStart: openEnd + 1, contentEnd: closeStart, closeEnd, end: closeEnd });
      i = closeEnd;
      continue;
    }
    i += 1;
  }
  return els;
}

function isJsScriptEl(el) {
  if (!el || el.kind !== 'script') return false;
  const attrs = el.attrs || '';
  if (/\bsrc\s*=/i.test(attrs)) return false;
  const typeM = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs);
  const type = typeM ? typeM[1].toLowerCase() : '';
  if (!type) return true; // классический <script>
  if (type === 'module' || type === 'text/javascript' || type === 'application/javascript') return true;
  // Блоки типа type="text/plain" — это встроенные модули (gp78ZipRuntime, midiRuntime, gp5WriterRuntime...).
  if (type === 'text/plain') {
    if (/\bid\s*=\s*["']?bravuraWoff2Data/i.test(attrs)) return false; // шрифт base64, не JS-код
    return true;
  }
  return false;
}

/**
 * Строит пары скобок `{ ... }` для конкретного фрагмента кода (с учётом строк,
 * шаблонных литералов и комментариев JS либо правил CSS), ограниченного смещениями
 * [baseOffset .. endOffset).
 */
/**
 * Локальный сканер пар скобок внутри фрагмента (один script-блок или один style-блок).
 * Возвращает пары с АБСОЛЮТНЫМИ позициями в исходном файле и массив начал строк фрагмента.
 */
function scanFragmentBraces(fullText, contentStart, contentEnd, defaultIsCss) {
  const pairs = [];
  const stack = [];
  // Смещения строк считаем один раз на весь фрагмент через массив позиций '\n'.
  const nlPositions = [];
  for (let k = contentStart; k < contentEnd; k++) {
    if (fullText.charCodeAt(k) === 10) nlPositions.push(k);
  }

  function posToAbsLine(pos) {
    let lo = 0, hi = nlPositions.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (nlPositions[mid] < pos) lo = mid + 1;
      else hi = mid - 1;
    }
    // Сколько '\n' строго левее позиции = lo; номер строки внутри фрагмента начинается с 1.
    return lo;
  }

  function headerBefore(openPos) {
    const from = Math.max(contentStart, openPos - 800);
    const origSlice = fullText.slice(from, openPos);
    // Маскируем комментарии пробелами ТОЙ ЖЕ длины — смещения startPos не сдвигаются.
    let masked = origSlice
      .replace(/\/\*[\s\S]*?\*\//g, (m) => ' '.repeat(m.length))
      .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
    let cut = 0;
    for (const ch of [';', '}', '{']) {
      const idx = masked.lastIndexOf(ch);
      if (idx > cut) cut = idx + 1;
    }
    let headPos = from + cut;
    if (defaultIsCss) {
      // Для CSS-селектора обрезаем лишние пустые строки и '@...' правила над ним.
      const cssPart = masked.slice(cut);
      const lastSemi = cssPart.lastIndexOf(';');
      if (lastSemi !== -1) headPos = from + cut + lastSemi + 1;
    } else {
      const fnPart = masked.slice(cut);
      const kwRe = /\b(function|class)\b/g;
      let m, lastKw = null;
      while ((m = kwRe.exec(fnPart)) !== null) lastKw = m;
      if (lastKw) headPos = from + cut + lastKw.index;
      else {
        const arrowIdx = fnPart.lastIndexOf('=>');
        if (arrowIdx !== -1) {
          // Ищем const/let/var или начало выражения стрелки в строке
          const preArrow = fnPart.slice(0, arrowIdx);
          const declRe = /(?:const|let|var)\s+[A-Za-z_$][\w$]*|\b([A-Za-z_$][\w$]*)\s*[:=]\s*(?:async\s*)?/g;
          let dm, lastDm = null;
          while ((dm = declRe.exec(preArrow)) !== null) lastDm = dm;
          if (lastDm) headPos = from + cut + lastDm.index;
        }
      }
    }
    const header = fullText.slice(headPos, openPos)
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/\s+/g, ' ')
      .trim();
    return { text: header, startPos: headPos };
  }

  let i = contentStart;
  while (i < contentEnd) {
    const ch = fullText[i];
    const next = fullText[i + 1];
    if (!defaultIsCss && ch === '/' && next === '/') {
      const nl = fullText.indexOf('\n', i + 2);
      i = (nl === -1 || nl > contentEnd) ? contentEnd : nl + 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = fullText.indexOf('*/', i + 2);
      i = (end === -1 || end > contentEnd) ? contentEnd : end + 2;
      continue;
    }
    if (ch === "'" || ch === '"' || (!defaultIsCss && ch === '`')) {
      const quote = ch;
      i++;
      while (i < contentEnd) {
        if (fullText[i] === '\\') { i += 2; continue; }
        if (fullText[i] === quote) { i++; break; }
        i++;
      }
      continue;
    }
    // Регулярные выражения JS вида /...{/ — очень редки со скобкой без экранирования, но отсекаем очевидные /.../ литералы.
    if (!defaultIsCss && ch === '/') {
      // Если предыдущий непробельный символ — оператор/открывающая скобка/запятая/двоеточие/равенство, это может быть regex.
      let prevIdx = i - 1;
      while (prevIdx >= contentStart && /\s/.test(fullText[prevIdx])) prevIdx--;
      const pc = prevIdx >= contentStart ? fullText[prevIdx] : '(';
      if ('=(,:!&|?[{;>~'.includes(pc) || prevIdx < contentStart) {
        let j = i + 1, inClass = false, closed = false;
        while (j < contentEnd && j < i + 500) {
          const c = fullText[j];
          if (c === '\\') { j += 2; continue; }
          if (c === '\n') break;
          if (c === '[') inClass = true;
          else if (c === ']') inClass = false;
          else if (c === '/' && !inClass) { closed = true; j++; break; }
          j++;
        }
        if (closed) { i = j; continue; }
      }
    }
    if (ch === '{') {
      const openPos = i;
      const hb = headerBefore(openPos);
      const header = hb.text;
      const pair = {
        openPos,
        closePos: contentEnd,
        headPos: hb.startPos,
        header,
        isCss: defaultIsCss,
        isStyleBlockPos: true,
        fnName: null,
        fnKind: null,
        cssName: null,
        keyframeStep: false,
      };
      if (defaultIsCss) {
        const clean = header.replace(/\s+/g, ' ').trim();
        pair.keyframeStep = /^(\d+(?:\.\d+)?%|from|to)\b/.test(clean);
        pair.cssName = clean || null;
      } else {
        const fn = extractFnNameFromHeader(header);
        if (fn) { pair.fnName = fn.name; pair.fnKind = fn.kind; }
      }
      stack.push(pair);
    } else if (ch === '}') {
      const top = stack.pop();
      if (top) {
        top.closePos = i;
        pairs.push(top);
      }
    }
    i++;
  }
  for (const p of stack) {
    p.closePos = contentEnd;
    pairs.push(p);
  }

  // Добавляем абсолютный старт фрагмента, чтобы лениво вычислять line offset через общий индекс строк файла.
  for (const p of pairs) {
    p.contentStartAbs = contentStart;
    p.fragmentStartOffset = contentStart;
  }
  return { pairs, fragmentStartOffset: contentStart, fragmentStartLineRel: 0 };
}

/**
 * Унифицированный индекс функций и CSS-правил любого файла (.js, .html, .css).
 * Позиции пар сравниваются по СИМВОЛЬНЫМ смещениям (openPos/closePos), а перевод
 * позиции в номер строки выполняется через единый для файла массив смещений строк —
 * это исключает любые рассинхронизации строк между <style>, <script> и телом HTML.
 */
function buildCodeIndex(relPath, content) {
  const text = content || '';
  const isHtml = relPath.endsWith('.html');
  const isCss = relPath.endsWith('.css');
  const lineOffsets = computeLineOffsets(text);

  const els = isHtml ? scanHtmlElements(text) : [];
  // Ленивый кэш разобранных фрагментов: fragment { kind, contentStart, contentEnd, startLine, endLine, attrs, scanned }
  const fragments = [];
  for (const el of els) {
    const startLine = posToLine(lineOffsets, el.contentStart);
    const endLine = posToLine(lineOffsets, el.contentEnd);
    if (el.kind === 'style') {
      fragments.push({ kind: 'css', contentStart: el.contentStart, contentEnd: el.contentEnd, startLine, endLine, attrs: el.attrs, scanned: null });
    } else if (el.kind === 'script' && isJsScriptEl(el)) {
      fragments.push({ kind: 'js', contentStart: el.contentStart, contentEnd: el.contentEnd, startLine, endLine, attrs: el.attrs, scanned: null });
    }
  }
  if (isCss) {
    fragments.push({ kind: 'css', contentStart: 0, contentEnd: text.length, startLine: 1, endLine: lineOffsets.length, attrs: '', scanned: null });
  } else if (!isHtml) {
    // Отдельные JS-файлы (.js/.mjs/.cjs и .sh) разбираем целиком как один JS-фрагмент.
    fragments.push({ kind: 'js', contentStart: 0, contentEnd: text.length, startLine: 1, endLine: lineOffsets.length, attrs: '', scanned: null });
  }

  function ensureFragmentScanned(f) {
    if (f.scanned) return f.scanned;
    const scanned = scanFragmentBraces(text, f.contentStart, f.contentEnd, f.kind === 'css');
    for (const p of scanned.pairs) {
      p.openLine = posToLine(lineOffsets, p.openPos);
      p.headLine = posToLine(lineOffsets, p.headPos || p.openPos);
      p.closeLine = posToLine(lineOffsets, p.closePos);
    }
    // Мелкие пары первыми (наиболее глубокая вложенность — для листовых CSS или внутренних функций, но именованная функция важнее внешней классовой).
    f.scanned = { pairs: scanned.pairs, start: f.contentStart, end: f.contentEnd };
    return f.scanned;
  }

  // Позиции пары определяем строго через openPos/closePos — так вложенные пары и соседние корректно определяются на одной строке.
  function containingPairsInFragment(f, line) {
    const sc = ensureFragmentScanned(f);
    return sc.pairs.filter((p) => p.headLine <= line && p.closeLine >= line);
  }

  function fragmentsCoveringLine(line) {
    return fragments.filter((f) => f.startLine <= line && line <= f.endLine);
  }

  function findCssUnitAt(line) {
    if (!isCss && !isHtml) return null;
    for (const f of fragmentsCoveringLine(line)) {
      if (f.kind !== 'css') continue;
      const containing = containingPairsInFragment(f, line).filter((p) => p.isCss && p.cssName);
      const concrete = containing.filter((p) => !p.keyframeStep && !p.cssName.startsWith('@'));
      if (concrete.length) {
        concrete.sort((a, b) => (a.closePos - a.openPos) - (b.closePos - b.openPos));
        const p = concrete[0];
        return { kind: 'css', name: p.cssName, label: `CSS ${p.cssName}`, startLine: p.headLine, endLine: p.closeLine };
      }
      if (containing.length) {
        const kf = containing.filter((p) => p.cssName && p.cssName.startsWith('@keyframes'));
        if (kf.length) {
          const kp = kf[0];
          return { kind: 'css', name: kp.cssName, label: `${kp.cssName} (шаг @keyframes)`, startLine: kp.headLine, endLine: kp.closeLine };
        }
        containing.sort((a, b) => (a.closePos - a.openPos) - (b.closePos - b.openPos));
        const p = containing[0];
        const clean = p.cssName || '@media';
        return { kind: 'css', name: clean, label: `CSS-блок ${clean}`, startLine: p.headLine, endLine: p.closeLine };
      }
      return { kind: 'css', name: null, label: `CSS в <style> (строка ${line})`, startLine: line, endLine: line };
    }
    return null;
  }

  function findNamedFunctionAt(line) {
    for (const f of fragmentsCoveringLine(line)) {
      if (f.kind !== 'js') continue;
      const candidates = containingPairsInFragment(f, line)
        .filter((p) => !p.isCss && p.fnName && !CALLBACK_NAMES.has(p.fnName));
      if (!candidates.length) continue;
      candidates.sort((a, b) => {
        const aClass = a.fnKind === 'class' ? 1 : 0;
        const bClass = b.fnKind === 'class' ? 1 : 0;
        if (aClass !== bClass) return aClass - bClass;
        return (a.closePos - a.openPos) - (b.closePos - b.openPos);
      });
      const fn = candidates[0];
      return { kind: fn.fnKind === 'class' ? 'class' : 'function', fnKind: fn.fnKind, name: fn.fnName, startLine: fn.headLine, endLine: fn.closeLine };
    }
    return null;
  }

  function findUnitAt(line) {
    const cssUnit = findCssUnitAt(line);
    if (cssUnit) return cssUnit;
    const fn = findNamedFunctionAt(line);
    if (fn) {
      const kindWord = fn.fnKind === 'arrow' ? 'Стрелочная функция' : (fn.fnKind === 'method' ? 'Метод' : (fn.fnKind === 'class' ? 'Класс' : 'Функция'));
      return { kind: fn.kind, name: fn.name, label: `${kindWord} ${fn.name}`, startLine: fn.startLine, endLine: fn.endLine };
    }
    return null;
  }

  function findSectionLabelAt(line) {
    const lines = text.split('\n');
    const from = Math.max(0, line - 120);
    for (let idx = Math.min(line - 1, lines.length - 1); idx >= from; idx--) {
      const l = lines[idx];
      const sec = /^\s*\/\/\s*(={3,}.*|Название.*)|^\/\/\s*B-\d/.test(l);
      if (sec) {
        const cleaned = l.replace(/^\s*\/\/\s*/, '').replace(/[=\-]{3,}/g, '').trim().replace(/\s+/g, ' ');
        if (cleaned) return `секция «${cleaned.slice(0, 80)}»`;
      }
      const idHtml = /<[a-zA-Z][\w-]*\b[^>]*\bid\s*=\s*["']([^"']+)["']/.exec(l);
      if (idHtml && idx < line - 1) {
        // Ближайший HTML-элемент с id выше по разметке (не закрытая JS-строка).
        return `HTML-разметка рядом с #${idHtml[1]} (строка ${line})`;
      }
    }
    for (const el of els) {
      const sl = posToLine(lineOffsets, el.openStart);
      const elCloseLine = posToLine(lineOffsets, el.closeEnd);
      if (line >= sl && line <= elCloseLine && el.kind === 'script') {
        const idm = /id=["']([^"']+)["']/.exec(el.attrs || '');
        return idm ? `<script id="${idm[1]}">` : `<script> (строки ${sl}–${elCloseLine})`;
      }
    }
    return 'верхнеуровневый блок';
  }

  const allLinesCache = { lines: null };
  function findNearestIdAbove(line, maxDist = 80) {
    if (!allLinesCache.lines) allLinesCache.lines = text.split('\n');
    const arr = allLinesCache.lines;
    const from = Math.max(0, line - maxDist - 1);
    for (let idx = Math.min(line - 1, arr.length - 1); idx >= from; idx--) {
      const l = arr[idx];
      if (l.includes('function ') && idx < line - 4) continue;
      const m = /\bid\s*=\s*["']([A-Za-z_$][\w-]*)["']/.exec(l);
      if (m) return m[1];
    }
    return null;
  }

  return { findUnitAt, findNamedFunctionAt, findCssUnitAt, findSectionLabelAt, findNearestIdAbove };
}

function extractIdentifiers(text) {
  if (!text) return [];
  const out = new Set();
  // Существительные в кавычках/путях вида run-tests.js, имена файлов и id HTML.
  const idAttr = /\bid\s*=\s*["']([A-Za-z_$][\w$-]*)["']/g;
  let m;
  while ((m = idAttr.exec(text)) !== null) out.add(m[1]);
  const jsFileName = /\b([A-Za-z][\w-]*(?:\.[A-Za-z0-9_-]+)*\.js)\b/g;
  while ((m = jsFileName.exec(text)) !== null) out.add(m[1]);

  const re = /[A-Za-z_$][A-Za-z0-9_$]*/g;
  while ((m = re.exec(text)) !== null) {
    const token = m[0];
    if (token.length < 4) continue;
    if (STOP_WORDS.has(token)) continue;
    // Пропускаем hex-цвета вида FFFFFF и тому подобное.
    if (/^[0-9A-Fa-f]+$/.test(token) && /\d/.test(token)) continue;
    out.add(token);
  }
  return [...out];
}

function extractCssSelectorTerms(selectorText) {
  const terms = new Set();
  if (!selectorText) return [];
  const cleanAll = String(selectorText).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ').trim();
  const cssWords = new Set(['active', 'show', 'hide', 'open', 'hover', 'focus', 'is-active', 'is-open', 'selected', 'disabled', 'hidden']);
  const isHex = (t) => /^#[0-9a-fA-F]{3,8}$/.test(t);

  // Индивидуальные .class и #id-токены — везде, где встретились (и в CSS-строках, и в теле правила, но только слова с буквой в начале после ./#).
  const tokRe = /[.#][A-Za-z_-][\w-]*/g;
  let tm;
  while ((tm = tokRe.exec(cleanAll)) !== null) {
    const tok = tm[0];
    if (isHex(tok)) continue;
    terms.add(tok);
    const bare = tok.slice(1);
    if (tok[0] === '.' && bare.length >= 6 && !cssWords.has(bare) && !bare.startsWith('is-') && bare.includes('-')) {
      terms.add(bare);
    }
  }

  // Целые селекторы (не разбирая тела свойств вида color: red;) — только строки/части, похожие на CSS-селектор.
  const oneLine = !selectorText.includes('\n');
  if (oneLine) {
    for (const partRaw of cleanAll.split(',')) {
      const part = partRaw.trim();
      if (!part || part.startsWith('@') || isHex(part) || part.length > 90 || /^\d/.test(part)) continue;
      if (/[{};]|\b(?:color|background|margin|padding|width|height|border|opacity|display|transform|font)\s*:/.test(part)) continue;
      if (/[.#:\s]/.test(part) || part.length >= 5) terms.add(part);
    }
  }
  return [...terms];
}

const CODE_ANALYSIS_EXT = new Set(['.html', '.js', '.mjs', '.cjs', '.css', '.sh']);

/**
 * Чистая функция построения плана affected без git и без запуска процессов.
 * Проста для точного юнит-тестирования.
 *
 * diffByFile[rel] = { status: 'modified'|'added'|'untracked'|'deleted', hunks: [{ start, end, addedLines, removedLines, fullFile? }] }
 * fileContents[rel] = текущий текст файла (string или null для бинарного/удалённого)
 * corpusSources = { 'dev/tests/x.js': исходник теста, ... } — весь корпус тестов по именам файлов
 */
function planAffectedFromDiff({ diffByFile, fileContents = {}, corpusSources = {}, quickFiles = QUICK_FILES }) {
  const corpusNames = Object.keys(corpusSources).sort();
  const quickCore = [...quickFiles];
  const quickSet = new Set(quickCore);
  const diffMatched = new Set();
  const changedTests = [];
  const nonCodeChanges = [];
  const deletedFiles = [];
  const uncovered = [];
  const labelDetails = [];
  const selectedByName = {};      // имя термина -> какие тесты оно вытянуло
  const termSources = {};         // термин -> откуда (какая функция/CSS/файл)
  const broadTerms = [];
  const notes = [];

  // Кэш RegExp для точного совпадения идентификатора без разбора границ вручную.
  const regexCache = new Map();
  function countMatches(term) {
    if (regexCache.has(term)) return regexCache.get(term);
    let matches;
    if (term.startsWith('.') || term.startsWith('#') || /[^\w$]/.test(term)) {
      matches = corpusNames.filter((name) => corpusSources[name].includes(term));
    } else {
      const re = new RegExp(`(?<![A-Za-z0-9_$])${escapeRegExp(term)}(?![A-Za-z0-9_$])`, '');
      matches = corpusNames.filter((name) => re.test(corpusSources[name]));
    }
    regexCache.set(term, matches);
    return matches;
  }

  function addSelectedFromTerms(label, file, kind, terms, startLine, endLine) {
    const cleanTerms = [...new Set(terms.filter(Boolean))].slice(0, 40);
    const unitTests = new Set();
    const matchedTermHits = [];
    for (const term of cleanTerms) {
      const found = countMatches(term);
      for (const t of found) unitTests.add(t);
      if (found.length > 0) {
        if (!selectedByName[term]) selectedByName[term] = [];
        for (const t of found) {
          if (!selectedByName[term].includes(t)) selectedByName[term].push(t);
        }
        if (!termSources[term]) termSources[term] = [];
        if (!termSources[term].includes(label) && termSources[term].length < 3) termSources[term].push(label);
      }
      if (found.length > TOO_MANY_TERM_TESTS) {
        if (!broadTerms.some((b) => b.term === term)) broadTerms.push({ term, count: found.length, from: label });
      }
      matchedTermHits.push({ term, count: found.length });
    }
    const sortedTests = [...unitTests].sort();
    labelDetails.push({
      label, file, kind,
      lines: [startLine || null, endLine || null],
      terms: cleanTerms,
      tests: sortedTests,
      matchedCount: sortedTests.length,
    });
    for (const t of sortedTests) diffMatched.add(t);
    return { sortedTests, cleanTerms, matchedTermHits };
  }

  const sortedFiles = Object.keys(diffByFile || {}).sort();
  for (const rel of sortedFiles) {
    const info = diffByFile[rel];
    if (!info) continue;
    if (info.status === 'deleted' || info.exists === false) {
      deletedFiles.push(rel);
      continue;
    }

    const relPosix = toPosix(rel);
    if (relPosix === 'dev/run-tests.js' || relPosix === 'dev/test.sh' || relPosix === 'dev/run-tests.sh' || relPosix === 'package.json') {
      const runnerTests = corpusNames.filter((n) => /^dev\/tests\/test-runner-[^/]*\.js$/.test(n));
      labelDetails.push({
        label: `Инфраструктура тестового раннера (${relPosix}) → dev/tests/test-runner-*.js`,
        file: relPosix,
        kind: 'runner-infra',
        lines: null,
        terms: ['test-runner-*'],
        tests: runnerTests,
        matchedCount: runnerTests.length,
      });
      for (const t of runnerTests) diffMatched.add(t);
      if (!runnerTests.length) {
        uncovered.push({ file: relPosix, kind: 'runner-infra', label: `${relPosix} (тесты dev/tests/test-runner-*.js не найдены в корпусе)`, lines: [null, null], searchedTerms: ['test-runner-*'] });
      }
      continue;
    }

    if (isChangedTestFile(rel)) {
      // Изменённые файлы тестов в dev/tests/ (существующие на диске) идут в прогон целиком.
      // Для untracked/новых файлов вызывающий уже проверил их существование в fileContents/snapshot.
      if (fileContents[rel] != null || rel in corpusSources || info.status === 'modified') {
        changedTests.push(rel);
        diffMatched.add(rel);
        labelDetails.push({
          label: `Изменён тестовый файл ${rel}`, file: rel, kind: 'test-file',
          lines: null, terms: [], tests: [rel], matchedCount: 1,
        });
      }
      continue;
    }

    if (isDocMetaPath(rel)) {
      nonCodeChanges.push(rel);
      continue;
    }

    const content = fileContents[rel] != null ? fileContents[rel] : '';
    const ext = path.extname(rel).toLowerCase();

    // Ресурсы/изображения/фикстуры (не анализируем как код) — ищем по имени файла в тестах.
    if (content === '' && fileContents[rel] === null) {
      const base = path.basename(rel);
      addSelectedFromTerms(`Файл ресурса ${rel} (по имени файла)`, rel, 'asset', [base], null, null);
      // Если тесты по имени файла не найдены — честно фиксируем UNCOVERED.
      const last = labelDetails[labelDetails.length - 1];
      if (last.matchedCount === 0) {
        uncovered.push({ file: rel, kind: 'asset', label: `ресурс ${rel} (тесты, упоминающие имя файла, не найдены)`, lines: [null, null], searchedTerms: [base] });
      }
      continue;
    }

    if (!CODE_ANALYSIS_EXT.has(ext)) {
      // Например package.json или manifest.json: конкретные строки из правок + имя файла с расширением.
      const base = path.basename(rel);
      for (const h of info.hunks || []) {
        const changedText = [...(h.addedLines || []), ...(h.removedLines || [])].join('\n');
        const extraStrings = [];
        const quotedRe = /["']([A-Za-z0-9_./:-]{5,60})["']/g;
        let m;
        while ((m = quotedRe.exec(changedText)) !== null) {
          const v = m[1];
          if (v.includes('/') || v.includes(':') || v.endsWith('.js')) {
            if (!STOP_WORDS.has(v)) extraStrings.push(v);
          }
        }
        const terms = [...new Set([base, ...extractIdentifiers(changedText), ...extraStrings])].filter((t) => t.length >= 4);
        const res = addSelectedFromTerms(`Файл ${rel} (строки ${h.start}–${h.end})`, rel, 'config', terms, h.start, h.end);
        if (res.sortedTests.length === 0) {
          uncovered.push({ file: rel, kind: 'config', label: `${rel}: строки ${h.start}–${h.end}`, lines: [h.start, h.end], searchedTerms: res.cleanTerms });
        }
      }
      continue;
    }

    const index = buildCodeIndex(rel, content);
    const lines = content.split('\n');
    function nearIdLabel(ix, ln) {
      const near = ix.findNearestIdAbove ? ix.findNearestIdAbove(ln, 80) : null;
      const sec = ix.findSectionLabelAt(ln);
      return near ? `#${near} (${sec})` : sec;
    }
    // unitMap группирует соседние ханки, попавшие в ОДНУ функцию или ОДНО CSS-правило.
    const unitMap = new Map();

    for (const h of info.hunks || []) {
      const hunkChangedText = [...(h.addedLines || []), ...(h.removedLines || [])].join('\n');
      const spanStart = Math.max(1, h.start);
      const spanEnd = Math.min(Math.max(spanStart, lines.length), Math.max(spanStart, h.end));

      const step = Math.max(1, Math.floor((spanEnd - spanStart + 1) / 1500));
      const touchedKeys = new Set();

      for (let ln = spanStart; ln <= spanEnd; ln += step) {
        const u = index.findUnitAt(ln);
        const key = u
          ? `${u.kind}:${u.label}:${u.startLine}:${u.endLine}`
          : `block:${rel}:${spanStart}-${spanEnd}`;
        if (!unitMap.has(key)) {
          unitMap.set(key, {
            key,
            kind: u ? u.kind : 'block',
            name: u ? u.name : null,
            label: u ? `${u.label} (${rel})` : `${rel}: правка вне именованной функции — ${nearIdLabel(index, spanStart)} (строки ${spanStart}–${spanEnd})`,
            startLine: u ? u.startLine : spanStart,
            endLine: u ? u.endLine : spanEnd,
            changedText: '',
            rawUnitHeaderTerms: [],
          });
        }
        // Сохраняем фактические изменённые строки ТОЛЬКО текущего hunk (а не все строки всей большой функции).
        const newLinesInHunk = h.fullFile
          ? lines.slice(spanStart - 1, spanEnd)
          : (h.addedLines && h.addedLines.length ? h.addedLines : lines.slice(spanStart - 1, spanEnd));
        const removedInHunk = h.removedLines || [];
        unitMap.get(key).changedText += '\n' + [...newLinesInHunk, ...removedInHunk].join('\n');
        touchedKeys.add(key);
      }

      if (touchedKeys.size === 0) {
        const k0 = `block:${rel}:${spanStart}-${spanEnd}`;
        unitMap.set(k0, {
          key: k0, kind: 'block', name: null,
          label: `${rel}: правка (строки ${spanStart}–${spanEnd})`,
          startLine: spanStart, endLine: spanEnd, changedText: '', rawUnitHeaderTerms: [],
        });
        unitMap.get(k0).changedText += '\n' + hunkChangedText;
      }

      for (const m of hunkChangedText.matchAll(/\bfunction\s+([A-Za-z_$][\w$]*)/g)) {
        const fnName = m[1];
        for (const k of touchedKeys) unitMap.get(k).rawUnitHeaderTerms.push(fnName);
      }
    }

    // Отдельно добавим явно удалённые именованные функции как самостоятельную единицу проверки, если она не пересеклась по имени с существующей.
    for (const u of unitMap.values()) {
      const primaryTerms = [];
      if (u.kind === 'css') {
        primaryTerms.push(...extractCssSelectorTerms(u.name));
        // Только строки из изменённых строк, которые похожи на начало CSS-селектора (с '{' либо начинаются с . или #):
        for (const cl of u.changedText.split('\n')) {
          if (/[{}]/.test(cl) || /^\s*[.#][\w-]/.test(cl)) primaryTerms.push(...extractCssSelectorTerms(cl));
        }
        if (u.name && u.name.startsWith('@keyframes')) {
          const km = /@keyframes\s+([^\s{]+)/.exec(u.name);
          if (km) primaryTerms.push(km[1]);
        }
      } else if (u.name) {
        primaryTerms.push(u.name);
      }
      // Конкретные имена из изменённых строк hunk: берём только достаточно специфичные — camelCase (setTempo, btSpeed),
      // дефисные имена классов/CSS-идентификаторов (chord-input, b39-keys), имена с цифрами (b39Track, v2...) и id длиной >= 6.
      // Общие слова вроде chord/input/range/round сюда не попадают и не раздувают выборку до сотен тестов.
      const fromLines = extractIdentifiers(u.changedText).filter((t) => {
        if (STOP_WORDS.has(t) || t.length < 4) return false;
        if (/^[0-9A-Fa-f]{4,8}$/.test(t)) return false; // hex-цвета
        if (t.includes('-')) return t.length >= 5;
        if (/\d/.test(t)) return t.length >= 5;      // имена с номерами блоков/волн/шагов (b39... и т.п.)
        if (/[A-Z]/.test(t.slice(1))) return true;    // camelCase / PascalCase
        return false;                                 // остальные общие слова — не поисковые маркеры
      });
      // Пути/действия в кавычках вроде 'cell/chord' или 'track/add' — тоже конкретные маркеры.
      const slashTerms = [];
      const slRe = /['"]([a-z][a-z0-9-]{1,30}\/[a-z0-9-]{1,30})['"]/g;
      let sm;
      while ((sm = slRe.exec(u.changedText)) !== null) slashTerms.push(sm[1]);
      if (!u.name && index.findNearestIdAbove) {
        const nearId = index.findNearestIdAbove(u.startLine, 40);
        if (nearId) primaryTerms.push(nearId);
      }

      const terms = [...new Set([
        ...primaryTerms.filter((t) => t && !(typeof t === 'string' && STOP_WORDS.has(t))),
        ...u.rawUnitHeaderTerms,
        ...fromLines,
        ...slashTerms,
      ])].filter(Boolean);

      const res = addSelectedFromTerms(u.label, rel, u.kind, terms, u.startLine, u.endLine);
      if (res.sortedTests.length === 0) {
        uncovered.push({
          file: rel,
          kind: u.kind,
          label: u.label,
          lines: [u.startLine, u.endLine],
          searchedTerms: res.cleanTerms,
        });
      }
    }

    // Если в файле были ханки, но не создалось ни одной единицы (например пустой файл) — единица на файл.
    if (!(info.hunks || []).length && !unitMap.size) {
      const terms = ext === '.html' || ext === '.css' ? [path.basename(rel)] : extractIdentifiers(content).slice(0, 12);
      const res = addSelectedFromTerms(`${rel} (изменён)`, rel, 'block', terms, 1, lines.length);
      if (res.sortedTests.length === 0) {
        uncovered.push({ file: rel, kind: 'block', label: `${rel} (изменён, без hunks — правка модельное имя)`, lines: [1, lines.length], searchedTerms: terms });
      }
    }
  }

  // Итоговый список без дублей: quick-ядро всегда внутри affected, затем остальные найденные по diff.
  const diffOnly = [...diffMatched].filter((t) => !quickSet.has(t)).sort();
  const runFilesUnordered = [...quickCore, ...diffOnly];

  // Упорядочиваем для скорости: сначала jsdom и браузерные (самые долгие стартуют раньше), затем лёгкие node.
  const kindOf = (rel) => {
    if (/^dev\/tests\/[^/]+$/.test(rel)) {
      // В real-repo вызывающий передаёт порядок через options, но pure planner не обязан читать файлы:
      // здесь определим по наличию в quickCore (его состав нам известен) — jsdom известны по QUICK_JSDOM.
      if (QUICK_JSDOM.includes(rel)) return 0;
    }
    return 1;
  };
  // Стабильная сортировка: крупные jsdom из quick вперёд, остальное в детерминированном порядке.
  const runFiles = runFilesUnordered
    .map((f, idx) => ({ f, idx }))
    .sort((a, b) => (kindOf(a.f) - kindOf(b.f)) || (a.idx - b.idx))
    .map((x) => x.f);

  const diffEmpty = sortedFiles.length === 0;
  const quickOnlyByEmptyDiff = diffEmpty;

  // Упорядочим selectedByName по ключам детерминированно и отсортируем списки.
  const cleanSelectedByName = {};
  for (const term of Object.keys(selectedByName).sort()) {
    cleanSelectedByName[term] = [...selectedByName[term]].sort();
  }

  return {
    quickCore,
    diffOnly,
    runFiles,
    diffEmpty,
    quickOnlyByEmptyDiff,
    changedTests,
    nonCodeChanges,
    deletedFiles,
    uncovered,
    labelDetails,
    selectedByName: cleanSelectedByName,
    termSources,
    broadTerms,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Разбор аргументов, ошибки/INFRA, коды выхода, проверка result.json владельца
// ---------------------------------------------------------------------------

function defaultJobsCount() {
  let cpus = os.cpus() ? os.cpus().length : 4;
  try {
    if (typeof os.availableParallelism === 'function') cpus = os.availableParallelism();
  } catch (_) {}
  if (!cpus || cpus < 1) cpus = 4;
  // По ядрам CPU: примерно 4–6 на типовых машинах (не больше 8 по документации),
  // --jobs всегда может переопределить вручную.
  return Math.max(1, Math.min(6, cpus));
}

function parseCliArgs(argv) {
  const args = argv.slice();
  const out = {
    mode: null,
    baseRef: null,
    only: null,
    jobs: null,
    timeoutMs: null,
    acceptUncovered: false,
    acceptResultPath: null,
    baseBranch: null,
    rootDir: null,
    help: false,
    doctor: false,
  };

  const readVal = (i, flag) => {
    const v = args[i + 1];
    if (v === undefined || (v.startsWith('--') && v !== '-')) throw new Error(`Ожидалось значение после ${flag}`);
    return v;
  };

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === 'quick' || a === 'affected' || a === 'full') {
      if (out.mode && out.mode !== a) throw new Error(`Указаны два разных режима: ${out.mode} и ${a}`);
      out.mode = a;
    } else if (a === '--help' || a === '-h') {
      out.help = true;
    } else if (a === '--doctor') {
      out.doctor = true;
    } else if (a === '--accept-uncovered') {
      out.acceptUncovered = true;
    } else if (a === '--base-branch' || a.startsWith('--base-branch=')) {
      out.baseBranch = a.includes('=') ? a.slice('--base-branch='.length) : readVal(i++, a);
      out.baseBranch = out.baseBranch.trim();
      if (!out.baseBranch) throw new Error('Пустое значение --base-branch');
    } else if (a === '--base' || a.startsWith('--base=')) {
      out.baseRef = a.includes('=') ? a.slice('--base='.length) : readVal(i++, a);
      if (!out.baseRef) throw new Error('Пустое значение --base');
    } else if (a === '--root' || a.startsWith('--root=')) {
      out.rootDir = a.includes('=') ? a.slice('--root='.length) : readVal(i++, a);
      if (!out.rootDir) throw new Error('Пустое значение --root');
    } else if (a === '--accept-result' || a.startsWith('--accept-result=')) {
      out.acceptResultPath = a.includes('=') ? a.slice('--accept-result='.length) : readVal(i++, a);
      if (!out.acceptResultPath) throw new Error('Пустой путь --accept-result');
    } else if (a === '--jobs' || a.startsWith('--jobs=')) {
      const raw = a.includes('=') ? a.slice('--jobs='.length) : readVal(i++, a);
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 1 || Math.floor(n) !== n) throw new Error(`--jobs должен быть целым числом ≥ 1, получено «${raw}»`);
      out.jobs = n;
    } else if (a === '--timeout' || a.startsWith('--timeout=')) {
      const raw = a.includes('=') ? a.slice('--timeout='.length) : readVal(i++, a);
      const sec = Number(raw);
      if (!Number.isFinite(sec) || sec <= 0) throw new Error(`--timeout должен быть числом секунд > 0, получено «${raw}»`);
      out.timeoutMs = Math.max(50, Math.round(sec * 1000));
    } else if (a === '--only' || a.startsWith('--only=')) {
      if (!out.only) out.only = [];
      if (a.startsWith('--only=')) {
        for (const part of a.slice('--only='.length).split(',')) if (part.trim()) out.only.push(part.trim());
      } else {
        let consumed = 0;
        while (i + 1 < args.length && !args[i + 1].startsWith('-') && !['quick', 'affected', 'full'].includes(args[i + 1])) {
          const val = args[++i];
          for (const part of val.split(',')) if (part.trim()) out.only.push(part.trim());
          consumed++;
        }
        if (consumed === 0) throw new Error('После --only укажите хотя бы один файл теста');
      }
    } else {
      throw new Error(`Неизвестный аргумент раннера: «${a}» (подсказка: node dev/run-tests.js --help)`);
    }
  }

  if (!out.mode) out.mode = 'affected'; // движок по умолчанию в affected; run-tests.sh без аргументов вызывает full.
  return out;
}

function helpText() {
  return [
    'B-97 — тестовый раннер STRUCHORD',
    '',
    'Команды проекта:',
    '  bash dev/test.sh [флаги]            короткий affected (quick-ядро + тесты изменённого по git diff)',
    '  npm test                            то же самое (affected)',
    '  bash dev/run-tests.sh quick         быстрый quick (6 чистых Node-тестов ядра + 5 jsdom-тестов; базу не двигает)',
    '  npm run test:quick                  то же самое',
    '  bash dev/run-tests.sh               полный full (все dev/tests/*.js, параллельно) — перед релизом у владельца',
    '  bash dev/run-tests.sh full          то же самое',
    '  node dev/run-tests.js [режим]       движок напрямую (без указания режима — affected)',
    '  bash dev/run-tests.sh --doctor      диагностика окружения без запуска тестов (пакеты, git status, путь к браузеру и 1 пробный запуск Chromium)',
    '',
    'Флаги:',
    '  --doctor                 проверить окружение (node_modules/jsdom/puppeteer, git status и запуск браузера) и выйти без запуска тестов',
    '  --base <ref>             diff affected считать от этого коммита/ref (при --base файл локальной базы не перезаписывается)',
    '  --only <файлы...>        запустить только указанные dev/tests/*.js (можно через запятую и повторять; базу и UNCOVERED не проверяет, базу не двигает)',
    '  --jobs <N>               число параллельных процессов тестов (браузерных всегда не больше 3)',
    '  --timeout <сек>          таймаут одного теста (по умолчанию 120); таймаут — это FAIL, не INFRA',
    '  --accept-uncovered       принять непокрытые правки affected — выполняется ТОЛЬКО с явного согласия владельца',
    '  --accept-result <файл>   записать базу из result.json владельца (без прогона тестов): нужен чистый full, uncommitted:false,',
    '                           коммит в ветке базы (текущей ветке репозитория либо заданной через --base-branch / STRUCHORD_BASE_BRANCH) и новее текущей базы',
    '  --base-branch <ветка>    ветка базы для --accept-result (по умолчанию — текущая ветка репозитория rootDir; также STRUCHORD_BASE_BRANCH)',
    '  --root <путь>            явно указать корень репозитория (используется изолированными самотестами раннера)',
    '',
    'Окружение тестов в раннере: локальный HTTP-сервер на 127.0.0.1 (передаётся в STRUCHORD_URL и BASE_URL),', 
    'файл — STRUCHORD_HTML; артефакты (скриншоты/отчёты) — STRUCHORD_BENCH_OUT (.test-results/bench/<тест>),', 
    'поэтому отслеживаемая в Git папка dev/bench/results не затрагивается (LD_LIBRARY_PATH не меняется).',
    '',
    'Коды выхода: 0 — только полностью чистый прогон; 2 — есть INFRA и/или FLAKY (но нет FAIL/UNCOVERED/прерывания); 1 — FAIL, UNCOVERED, прерывание или ошибка раннера.',
    'Итог каждого прогона: .test-results/result.json (один перезаписываемый файл); логи: .test-results/logs/<тест>.log.',
  ].join('\n');
}

function extractErrorHead(text, { maxLines = 10, maxChars = 1200 } = {}) {
  if (!text) return 'вывода нет (процесс завершился с ошибкой без текста)';
  const clean = String(text).replace(/\u001b\[[0-9;]*m/g, '');
  const lines = clean.split('\n');
  const errRe = /(AssertionError|TypeError|ReferenceError|RangeError|DOMException|ОШИБКА|ОШИБКА:|\bПРОВАЛ|\bFAIL\b|\bFAIL |\bError:|RuntimeError|Uncaught)/i;
  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (errRe.test(lines[i])) { startIdx = i; break; }
  }
  let slice;
  if (startIdx !== -1) slice = lines.slice(startIdx, startIdx + maxLines);
  else {
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    slice = nonEmpty.slice(-Math.min(maxLines, 6));
  }
  const joined = slice.join('\n').trim();
  return (joined || clean.trim() || 'пустой вывод').slice(0, maxChars);
}

/**
 * INFRA строго узко:
 *  (1) Chromium не найден;
 *  (2) Chromium не запустился (preflight или явный сбой запуска браузера в начале процесса);
 *  (3) Chromium упал/не смог стартовать ДО загрузки приложения и начала проверок
 *      (ошибки динамического загрузчика/песочницы при старте процесса браузера).
 * Таймаут или AssertionError/ошибка проверки приложения — ВСЕГДА FAIL.
 */
const CHROMIUM_STARTUP_ERROR_RE = new RegExp([
  'Failed to launch the browser process',
  'Failed to launch (?:chrome|chromium|the browser)',
  'Browser failed to launch',
  'Could not find (?:Chrome|Chromium)',
  'Could not find a browser',
  'Executable doesn\'?t exist',
  'error while loading shared libraries',
  'cannot open shared object file',
  'cannot execute binary file',
  'Exec format error',
  'The SUID sandbox helper binary',
  'Failed to move to new namespace',
  'No usable sandbox!',
  'spawn [^\\n]* ENOENT',
  'The input directory [^\\n]* does not exist',
  'waiting for the WS endpoint URL to appear',
  'Old Headless mode has been removed',
  'posix_spawnp failed',
].join('|'), 'i');

function isChromiumLaunchError(text) {
  return CHROMIUM_STARTUP_ERROR_RE.test(String(text || ''));
}

function classifyChildOutcome({ isBrowser, code, signal, timedOut, timeoutMs, output }) {
  if (timedOut) {
    return { status: 'FAIL', reason: `Таймаут ${Math.round(timeoutMs / 1000)} с (процесс с деревом остановлен принудительно)` };
  }
  if (code === 0 && !signal) {
    return { status: 'PASS', reason: '' };
  }
  if (isBrowser && code !== 0 && isChromiumLaunchError(output)) {
    return { status: 'INFRA', reason: 'Chromium не запустился / упал при запуске браузера до проверок приложения' };
  }
  const via = signal ? `сигнал ${signal}` : `код выхода ${code}`;
  return { status: 'FAIL', reason: `Тест завершился с ошибкой (${via})` };
}

/**
 * Итоговый статус, exit-код и принятые UNCOVERED.
 *  0 — ТОЛЬКО полностью чистый прогон;
 *  2 — FLAKY и/или INFRA (но без FAIL, без непринятых UNCOVERED и без прерывания);
 *  1 — есть FAIL, или непринятые UNCOVERED, или прерывание.
 */
function computeOutcome({ statuses, uncovered = [], acceptUncovered = false, interrupted = false }) {
  const counts = { selected: statuses.length, started: 0, passed: 0, failed: 0, flaky: 0, infra: 0, skipped: 0 };
  for (const s of statuses) {
    if (s.started) counts.started++;
    if (s.status === 'PASS') counts.passed++;
    else if (s.status === 'FAIL') counts.failed++;
    else if (s.status === 'FLAKY') counts.flaky++;
    else if (s.status === 'INFRA') counts.infra++;
    else if (s.status === 'SKIPPED') counts.skipped++;
  }

  const acceptedUncovered = acceptUncovered ? uncovered.slice() : [];
  const remainingUncovered = acceptUncovered ? [] : uncovered.slice();

  let exitCode = 0;
  if (counts.failed > 0 || remainingUncovered.length > 0 || interrupted) exitCode = 1;
  else if (counts.infra > 0 || counts.flaky > 0) exitCode = 2;

  return {
    ok: exitCode === 0,
    exitCode,
    counts,
    uncovered: remainingUncovered,
    acceptedUncovered,
    interrupted: !!interrupted,
  };
}

/**
 * Проверка result.json владельца (амендменты 1–2 + резюме).
 * Принимается только чистый full, uncommitted строго false, exitCode 0, без FLAKY/INFRA/FAIL.
 * Git-принадлежность коммита ветке и сравнение «новее текущей базы» — в acceptResultFromFile.
 */
function validateResultShapeForBase(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, reason: 'Файл не похож на JSON-объект result.json' };
  }
  if (data.mode !== 'full') {
    return { ok: false, reason: `Базу из файла можно принимать только после полного прогона (mode=full), а в файле mode=${JSON.stringify(data.mode)}` };
  }
  if (data.uncommitted !== false) {
    return { ok: false, reason: `Поле uncommitted должно быть строго false (в файле: ${JSON.stringify(data.uncommitted)}) — незакоммиченные правки могли повлиять на результат` };
  }
  if (data.exitCode !== 0 || data.ok !== true) {
    return { ok: false, reason: `Прогон в файле не чистый (ok=${JSON.stringify(data.ok)}, exitCode=${JSON.stringify(data.exitCode)})` };
  }
  if (data.interrupted) {
    return { ok: false, reason: 'Прогон в файле был прерван (interrupted: true)' };
  }
  const c = data.counts || {};
  if (c.failed !== 0 || c.infra !== 0 || c.flaky !== 0) {
    return { ok: false, reason: `В прогоне были падения/INFRA/FLAKY (failed=${c.failed}, infra=${c.infra}, flaky=${c.flaky})` };
  }
  if ((Array.isArray(data.failed) && data.failed.length > 0)
      || (Array.isArray(data.flaky) && data.flaky.length > 0)
      || (Array.isArray(data.infra) && data.infra.length > 0)) {
    return { ok: false, reason: 'Массивы failed/flaky/infra в файле не пустые' };
  }
  if (data.clean !== undefined && data.clean !== true) {
    return { ok: false, reason: `Поле clean должно быть true (в файле: ${JSON.stringify(data.clean)})` };
  }
  if (typeof data.commit !== 'string' || !/^[0-9a-f]{7,40}$/i.test(data.commit)) {
    return { ok: false, reason: 'В result.json отсутствует корректный хеш коммита (commit)' };
  }
  return { ok: true, commit: data.commit };
}

/**
 * Ветка базы для --accept-result. Приоритет:
 *   1) явная настройка opts.baseBranch (её же передаёт CLI-флаг --base-branch);
 *   2) переменная окружения STRUCHORD_BASE_BRANCH;
 *   3) текущая ветка репозитория rootDir (git rev-parse --abbrev-ref HEAD).
 * Возвращает { ok: true, branch, source } либо { ok: false, reason }.
 * Имя «HEAD» (detached HEAD) веткой не считается — отказ с объяснением.
 */
function resolveBaseBranch(rootDir = ROOT_DEFAULT, opts = {}) {
  const clean = (v) => (typeof v === 'string' ? v.trim() : '');
  const fromOpt = clean(opts && opts.baseBranch);
  if (fromOpt) {
    if (fromOpt === 'HEAD') return { ok: false, branch: null, reason: 'В качестве ветки базы нельзя указать «HEAD» (состояние detached HEAD, а не ветка)' };
    return { ok: true, branch: fromOpt, source: 'option' };
  }
  const fromEnv = clean(process.env.STRUCHORD_BASE_BRANCH);
  if (fromEnv) {
    if (fromEnv === 'HEAD') return { ok: false, branch: null, reason: 'STRUCHORD_BASE_BRANCH не должен быть равен «HEAD» (состояние detached HEAD, а не ветка)' };
    return { ok: true, branch: fromEnv, source: 'env:STRUCHORD_BASE_BRANCH' };
  }
  const dir = rootDir || ROOT_DEFAULT;
  const cur = runGit(dir, ['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true });
  const name = clean(cur);
  if (!name) {
    return { ok: false, branch: null, reason: `Не удалось определить текущую ветку git в ${dir} (укажите --base-branch или STRUCHORD_BASE_BRANCH)` };
  }
  if (name === 'HEAD') {
    return { ok: false, branch: null, reason: 'Репозиторий находится в состоянии detached HEAD — укажите ветку базы явно (--base-branch или STRUCHORD_BASE_BRANCH)' };
  }
  return { ok: true, branch: name, source: 'current-branch' };
}

function getBranchRefs(rootDir, branchName) {
  const name = String(branchName || '').trim();
  if (!name || name === 'HEAD') return [];
  const candidates = [`refs/heads/${name}`, `refs/remotes/origin/${name}`];
  const found = [];
  for (const ref of candidates) {
    const sha = runGit(rootDir, ['rev-parse', '--verify', '--quiet', ref], { allowFail: true });
    if (sha && sha.trim()) found.push({ ref, sha: sha.trim() });
  }
  return found;
}

function resolveBranchRef(rootDir, branchName) {
  const refs = getBranchRefs(rootDir, branchName);
  return refs.length ? refs[0] : null;
}

function isAncestor(rootDir, olderCommit, newerCommit) {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', olderCommit, newerCommit], {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return true;
  } catch (err) {
    if (err && err.status === 1) return false;
    throw new Error(`Не удалось сравнить коммиты через git merge-base: ${err.message}`);
  }
}

/**
 * Записать базу из файла владельца. Никаких тестов не запускает.
 * Синхронный git безопасен: HTTP-сервер в этой команде вообще не поднимается.
 */
function acceptResultFromFile({ rootDir = ROOT_DEFAULT, filePath, baseBranch }) {
  const absPath = path.resolve(rootDir, filePath);
  if (!fs.existsSync(absPath)) {
    return { ok: false, reason: `Файл итога не найден: ${absPath}` };
  }
  let data;
  try { data = JSON.parse(fs.readFileSync(absPath, 'utf8')); }
  catch (err) { return { ok: false, reason: `Не удалось прочитать JSON из ${absPath}: ${err.message}` }; }

  const shape = validateResultShapeForBase(data);
  if (!shape.ok) return { ok: false, reason: shape.reason };

  const commitC = resolveCommit(rootDir, shape.commit);
  if (!commitC) {
    return { ok: false, reason: `Коммит C=${shape.commit} из результата отсутствует в этом локальном репозитории (сначала git fetch)` };
  }

  const baseBr = resolveBaseBranch(rootDir, { baseBranch });
  if (!baseBr.ok) {
    return { ok: false, reason: `Ветка базы не определена: ${baseBr.reason}` };
  }
  const branchName = baseBr.branch;
  const branchRefs = getBranchRefs(rootDir, branchName);
  if (!branchRefs.length) {
    return { ok: false, reason: `Локально не найдена ветка базы ${branchName} (текущая ветка репозитория определяется автоматически; сделайте git fetch origin ${branchName} или задайте --base-branch / STRUCHORD_BASE_BRANCH)` };
  }
  // Коммит C должен входить в определённую выше ветку базы — в локальную ветку или в её синхронизированную
  // origin-ссылку (не в чужую main, не в стороннюю ветку). Достаточно любой из существующих ссылок этой ветки.
  const inBranch = branchRefs.some((br) => isAncestor(rootDir, commitC, br.sha));
  if (!inBranch) {
    const refsList = branchRefs.map((b) => `${b.ref} (${b.sha})`).join(', ');
    return { ok: false, reason: `Коммит ${commitC} не входит в историю ветки базы ${branchName} (${refsList})` };
  }

  const stored = readBaseFile(rootDir);
  if (stored && stored.commit) {
    const baseCommit = resolveCommit(rootDir, stored.commit);
    if (baseCommit) {
      if (baseCommit === commitC) {
        return { ok: false, reason: `Коммит ${commitC} совпадает с текущей базой — база должна стать новее, сдвига нет` };
      }
      if (!isAncestor(rootDir, baseCommit, commitC)) {
        return { ok: false, reason: `Текущая база ${baseCommit} не является предком коммита ${commitC} — движение базы назад/вбок запрещено` };
      }
    }
  }

  writeBaseFile(rootDir, { commit: commitC, source: `owner-result:${path.basename(absPath)}`, mode: 'full' });
  return {
    ok: true,
    commit: commitC,
    path: baseFilePath(rootDir),
    reason: `База принята из прогона владельца: ${commitC} (ветка базы ${branchName}, uncommitted: false) → .git/${BASE_FILE_NAME}`,
  };
}

// ---------------------------------------------------------------------------
// Статический HTTP-сервер репозитория для браузерных тестов
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Поднимает HTTP-сервер корпуса на 127.0.0.1 (главный — строго на свободном порту 0).
 * Дополнительно, если порт 8000 свободен, вешает второй такой же сервер на :8000 —
 * без этого править старые тесты с захардкоженным :8000 не пришлось. Если :8000 занят,
 * всё равно работаем штатно через главный свободный порт и STRUCHORD_URL.
 *
 * Свежесть: Cache-Control: no-store, чтение с диска при каждом запросе.
 * Совместимость: `/STRUCHORD.html/STRUCHORD.html` → `STRUCHORD.html` (2 теста трактуют
 * STRUCHORD_URL как origin и сами дописывают `/STRUCHORD.html`), Range для аудио, `/` → `STRUCHORD.html`.
 */
function startStaticServer(rootDir, { withPort8000Alias = true } = {}) {
  const rootAbs = path.resolve(rootDir);

  const handler = (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }
      const rawUrl = req.url || '/';
      let pathname;
      try {
        pathname = decodeURIComponent(rawUrl.split('?')[0].split('#')[0]);
      } catch (_) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }
      pathname = pathname.replace(/\\/g, '/');
      if (pathname === '/favicon.ico') {
        res.writeHead(204, { 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      // Схлопываем /STRUCHORD.html/STRUCHORD.html/... в один путь к приложению.
      pathname = pathname.replace(/(?:\/STRUCHORD\.html)+$/i, '/STRUCHORD.html');
      let rel = pathname.replace(/^\/+/, '');
      if (!rel) rel = 'STRUCHORD.html';

      let abs = path.resolve(rootAbs, rel);
      if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      fs.stat(abs, (err, st) => {
        if (err || !st.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end('Not Found');
          return;
        }
        const type = MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream';
        const headers = {
          'Content-Type': type,
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'Pragma': 'no-cache',
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*',
        };
        const range = req.headers.range;
        let start = 0;
        let end = st.size - 1;
        let statusCode = 200;

        if (range && /^bytes=/i.test(range)) {
          const spec = range.slice(6).split(',')[0].trim();
          const rm = /^(\d*)-(\d*)$/.exec(spec);
          if (!rm || (rm[1] === '' && rm[2] === '')) {
            res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
            res.end();
            return;
          }
          if (rm[1] === '') {
            const suffixLen = Math.min(st.size, parseInt(rm[2], 10) || 0);
            start = Math.max(0, st.size - suffixLen);
          } else {
            start = parseInt(rm[1], 10);
            if (rm[2] !== '') end = Math.min(end, parseInt(rm[2], 10));
          }
          if (start >= st.size || end < start) {
            res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
            res.end();
            return;
          }
          statusCode = 206;
          headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
        }
        const length = end - start + 1;
        headers['Content-Length'] = String(length);
        res.writeHead(statusCode, headers);
        if (req.method === 'HEAD') { res.end(); return; }
        const stream = fs.createReadStream(abs, { start, end });
        stream.on('error', () => { try { res.destroy(); } catch (_) {} });
        stream.pipe(res);
      });
    } catch (err) {
      try {
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error');
      } catch (_) {}
    }
  };

  function listenOn(port) {
    return new Promise((resolve) => {
      const srv = http.createServer(handler);
      let settled = false;
      srv.on('error', () => {
        if (settled) return;
        settled = true;
        resolve(null); // занят или недоступен — не мешаем основному прогону
      });
      srv.listen(port, '127.0.0.1', () => {
        if (settled) return;
        settled = true;
        resolve(srv);
      });
    });
  }

  return (async () => {
    const mainSrv = await listenOn(0); // всегда свободный эфемерный порт
    if (!mainSrv) throw new Error('Не удалось поднять локальный HTTP-сервер 127.0.0.1 для тестов');
    const mainPort = mainSrv.address().port;
    const servers = [mainSrv];
    if (withPort8000Alias) {
      const srv8000 = await listenOn(8000);
      if (srv8000) servers.push(srv8000);
    }
    const origin = `http://127.0.0.1:${mainPort}`;
    const url = `${origin}/STRUCHORD.html`;

    async function close() {
      await Promise.all(servers.map((srv) => new Promise((resolve) => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        try {
          srv.close(finish);
          if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
          setTimeout(finish, 1500).unref();
        } catch (_) { finish(); }
      })));
    }

    return { origin, url, servers, port: mainPort, close };
  })();
}

// ---------------------------------------------------------------------------
// Chromium: поиск и preflight запуска (только асинхронно, при работающем сервере)
// ---------------------------------------------------------------------------

function findOnPath(names) {
  const pathEnv = process.env.PATH || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const p = path.join(dir, name);
      try {
        if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
      } catch (_) {}
    }
  }
  return null;
}

async function findChromiumExecutable(rootDir) {
  const notes = [];
  // 1. Существующие переменные окружения (только если путь реально существует на диске).
  for (const k of ['PUPPETEER_EXECUTABLE_PATH', 'CHROMIUM_BIN', 'CHROMIUM_PATH', 'CHROME_PATH']) {
    const v = process.env[k];
    if (!v) continue;
    if (fs.existsSync(v)) return { path: v, source: `env ${k}` };
    notes.push(`${k}=${v} — файла не существует`);
  }

  // 2. Системные пути браузера (PATH, macOS Applications, Windows Program Files).
  const sysNames = process.platform === 'win32'
    ? ['chrome.exe', 'chromium.exe', 'msedge.exe']
    : ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome'];
  const onPath = findOnPath(sysNames);
  if (onPath) return { path: onPath, source: 'системный браузер в PATH' };

  const extraPaths = [];
  if (process.platform === 'darwin') {
    extraPaths.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    );
  } else if (process.platform === 'win32') {
    for (const base of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env['LOCALAPPDATA']].filter(Boolean)) {
      extraPaths.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    }
  }
  for (const p of extraPaths) {
    if (fs.existsSync(p)) return { path: p, source: 'системный браузер в стандартной папке' };
  }

  // 3. await puppeteer.executablePath() — в кэше Puppeteer (только проверка наличия файла, без скачивания).
  try {
    const pp = loadPuppeteerFrom(rootDir, { optional: true });
    if (pp && typeof pp.executablePath === 'function') {
      const cached = await Promise.resolve(pp.executablePath());
      if (cached && fs.existsSync(cached)) return { path: cached, source: 'браузер из кэша puppeteer' };
      notes.push(cached ? `браузер кэша puppeteer не найден по пути ${cached}` : 'puppeteer вернул пустой путь кэша');
    }
  } catch (err) {
    notes.push(`puppeteer executablePath: ${String((err && err.message) || err).split('\n')[0]}`);
  }

  return { path: null, source: 'Chromium не найден', notes };
}

function loadPuppeteerFrom(rootDir, { optional = false } = {}) {
  const candidates = ['puppeteer', 'puppeteer-core'];
  for (const mod of candidates) {
    try {
      return require(require.resolve(mod, { paths: [rootDir, __dirname] }));
    } catch (_) {}
  }
  for (const mod of ['puppeteer', 'puppeteer-core']) {
    const p = path.join(rootDir, 'node_modules', mod);
    if (fs.existsSync(p)) {
      try { return require(p); } catch (_) {}
    }
  }
  if (optional) return null;
  throw new Error('Не найден модуль puppeteer или puppeteer-core (проверьте npm install)');
}

function buildChildEnv(srv, chromiumPath, rootDir = ROOT_DEFAULT, testRel = null) {
  const env = { ...process.env };
  // LD_LIBRARY_PATH намеренно НЕ трогаем: он наследуется от вызывающего раннер окружения без затира́ния и замены.
  if (srv) {
    env.STRUCHORD_URL = srv.url;                                  // http://127.0.0.1:<свободный порт>/STRUCHORD.html
    env.STRUCHORD_ORIGIN = srv.origin;                            // http://127.0.0.1:<порт>
    env.BASE_URL = srv.origin;                                    // origin для тестов, которые дописывают /STRUCHORD.html сами
    env.STRUCHORD_HTML = path.join(rootDir || (srv && srv.rootDir) || ROOT_DEFAULT, 'STRUCHORD.html');
  }
  // Артефакты скриншотов и отчётов тестов — внутри игнорируемого .test-results/bench/<тест>
  // (у каждого дочернего теста своя подпапка — никаких коллизий между параллельными прогонами
  // и полная изоляция от отслеживаемой в Git папки dev/bench/results).
  const baseRoot = rootDir || (srv && srv.rootDir) || ROOT_DEFAULT;
  const benchRoot = path.join(baseRoot, '.test-results', 'bench');
  if (!testRel) {
    env.STRUCHORD_BENCH_OUT = benchRoot;
  } else {
    const slug = toPosix(testRel).replace(/^dev\/tests\//, '').replace(/\.js$/, '').replace(/[^A-Za-z0-9._-]/g, '_');
    env.STRUCHORD_BENCH_OUT = path.join(benchRoot, slug);
  }
  if (chromiumPath) {
    env.PUPPETEER_EXECUTABLE_PATH = chromiumPath;
    env.CHROMIUM_BIN = chromiumPath;
    env.CHROMIUM_PATH = chromiumPath;
    env.CHROME_PATH = chromiumPath;
  }
  return env;
}

async function preflightChromium({ rootDir, chromiumPath, timeoutMs = 25000, log = () => {} }) {
  let puppeteer;
  try {
    puppeteer = loadPuppeteerFrom(rootDir);
  } catch (err) {
    return { ok: false, reason: `Не найден модуль puppeteer для запуска браузерных тестов: ${err.message}`, path: chromiumPath || null };
  }

  if (!chromiumPath) {
    // Проверим, есть ли у puppeteer свой браузер; без него — строго INFRA (не пытаемся качать с сети).
    try {
      const p = await Promise.resolve(puppeteer.executablePath());
      if (p && fs.existsSync(p)) {
        chromiumPath = p;
      } else {
        return { ok: false, reason: 'Chromium не найден (переменные CHROMIUM_BIN/PUPPETEER_EXECUTABLE_PATH пусты, системный браузер и кэш puppeteer не найдены)', path: null };
      }
    } catch (_) {
      return { ok: false, reason: 'Chromium не найден (ни CHROMIUM_BIN/PUPPETEER_EXECUTABLE_PATH, ни системного браузера, ни кэша puppeteer)', path: null };
    }
  }

  const env = buildChildEnv(null, chromiumPath, rootDir);

  let browser = null;
  const launchTimeout = Math.max(8000, Math.min(timeoutMs, 30000));
  try {
    browser = await puppeteer.launch({
      executablePath: chromiumPath,
      headless: true,
      timeout: launchTimeout,
      protocolTimeout: launchTimeout,
      env,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
    await browser.version(); // проверяем живой ответ браузера по протоколу, а не только запуск процесса
    try { await browser.close(); } catch (_) { killBrowserHard(browser); }
    return { ok: true, reason: '', path: chromiumPath };
  } catch (err) {
    killBrowserHard(browser);
    const raw = String((err && err.message) || err || 'неизвестная ошибка').split('\n').filter(Boolean).slice(0, 3).join(' | ');
    log(`  preflight Chromium не прошёл: ${raw.slice(0, 300)}`);
    return { ok: false, reason: `Chromium не запускается или упал при запуске (${chromiumPath}): ${raw}`, path: chromiumPath || null };
  }
}

function killBrowserHard(browser) {
  try {
    if (browser && browser.process && browser.process()) browser.process().kill('SIGKILL');
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// Запуск одного теста как дочернего процесса со своей группой процессов
// ---------------------------------------------------------------------------

function spawnTestProcess({ rootDir, relPath, env, timeoutMs }) {
  const scriptPath = path.isAbsolute(relPath) ? relPath : path.join(rootDir, relPath);
  const isWin = process.platform === 'win32';
  // Изоляция артефактов (скриншотов/отчётов): каждый тест получает СВОЮ папку внутри
  // игнорируемого .test-results/bench/<имя-теста> (и STRUCHORD_URL/STRUCHORD_HTML наследуются).
  const benchRoot = path.join(rootDir || ROOT_DEFAULT, '.test-results', 'bench');
  const slug = toPosix(relPath || 'test').replace(/^dev\/tests\//, '').replace(/\.js$/, '').replace(/[^A-Za-z0-9._-]/g, '_');
  const childEnv = { ...env, STRUCHORD_BENCH_OUT: path.join(benchRoot, slug || 'test') };
  try { fs.mkdirSync(childEnv.STRUCHORD_BENCH_OUT, { recursive: true }); } catch (_) {}
  const child = spawn(process.execPath, [scriptPath], {
    cwd: rootDir,
    env: childEnv,
    detached: !isWin,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  let timedOut = false;
  let settled = false;

  const append = (chunk) => {
    output += chunk.toString('utf8');
    if (output.length > LOG_CAP_CHARS) output = output.slice(-Math.floor(LOG_CAP_CHARS / 2));
  };
  if (child.stdout) child.stdout.on('data', append);
  if (child.stderr) child.stderr.on('data', append);

  const start = Date.now();

  function killTree(sig) {
    try {
      if (!isWin && child.pid) {
        try { process.kill(-child.pid, sig); } catch (_) { child.kill(sig); }
      } else if (isWin && child.pid && sig === 'SIGKILL') {
        try { spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }).unref(); } catch (_) { try { child.kill(); } catch (__) {} }
      } else {
        child.kill(sig);
      }
    } catch (_) {}
  }

  return {
    pid: child.pid,
    killTree,
    done: new Promise((resolve) => {
      let graceTimer = null;
      const timer = setTimeout(() => {
        timedOut = true;
        killTree('SIGTERM');
        graceTimer = setTimeout(() => {
          killTree('SIGKILL');
          // Страховка от «осиротевшего» grandchild, который держит pipe и не даёт событию close наступить:
          // через 1.5 с после SIGKILL разрушаем потоки и фиксируем результат.
          try { if (child.stdout) child.stdout.destroy(); } catch (_) {}
          try { if (child.stderr) child.stderr.destroy(); } catch (_) {}
          try { child.kill('SIGKILL'); } catch (_) {}
          setTimeout(() => finish('SIGKILL'), 300).unref();
        }, 1000);
      }, timeoutMs);

      function finish(sig) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (graceTimer) clearTimeout(graceTimer);
        resolve({ code: null, signal: sig || null, timedOut, durationMs: Date.now() - start, output });
      }

      child.on('error', (err) => {
        append(`\n[runner spawn error] ${err.message}\n`);
        if (!settled) {
          clearTimeout(timer);
          // spawn error обычно приходит до close; отдадим close шанс закрыться, но ограничим ожидание.
          setTimeout(() => { if (!settled) { settled = true; resolve({ code: -1, signal: null, timedOut, spawnError: err.message, durationMs: Date.now() - start, output }); } }, 300).unref();
        }
      });

      child.on('close', (code, signal) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (graceTimer) clearTimeout(graceTimer);
        resolve({ code, signal, timedOut, durationMs: Date.now() - start, output });
      });
    }),
  };
}

function makeLogPath(rootDir, relPath, isRetry) {
  const base = path.basename(relPath);
  return path.join(rootDir, '.test-results', 'logs', isRetry ? `${base}.retry.log` : `${base}.log`);
}

function formatErrorBlock(text) {
  return extractErrorHead(text, { maxLines: 6, maxChars: 800 }).split('\n').map((l) => `        ${l}`).join('\n');
}

// ---------------------------------------------------------------------------
// Прогон тестов: параллельно (браузеров ≤3), затем упавшие по одному (FLAKY)
// ---------------------------------------------------------------------------

async function executePlan({
  rootDir, runFiles, kinds, env, jobs, timeoutMs, log, isInterrupted,
  preflightResult, preflightFn, runQuickBudgetCheck, quickFilesForBudget, onStarted, priorityFirstFiles,
}) {
  const records = new Map(); // rel -> запись о тесте
  for (const rel of runFiles) {
    records.set(rel, {
      file: rel,
      browser: !!(kinds.get(rel) && kinds.get(rel).browser),
      status: null, // PASS | FAIL | FLAKY | INFRA | SKIPPED
      started: false,
      retried: false,
      reason: '',
      errorHead: '',
      durationMs: 0,
      firstDurationMs: null,
      logRel: toPosix(path.relative(rootDir, makeLogPath(rootDir, rel, false))),
    });
  }

  // Отслеживаем живые дочерние группы процессов, чтобы по Ctrl+C/SIGTERM убить всё дерево сразу.
  const activeProcs = new Set();
  function killAllActive() {
    for (const p of activeProcs) {
      try { p.killTree('SIGKILL'); } catch (_) {}
    }
  }
  if (typeof onStarted === 'function') onStarted({ killAllActive });

  const order = orderFilesForRun(runFiles, kinds, priorityFirstFiles || []);

  // Разделяем прогон на browser и остальные через семафор браузера: общая параллельность = jobs,
  // а одновременно браузерных тестов ≤ min(3, jobs).
  const browserSlotsMax = Math.min(MAX_BROWSERS_PARALLEL, Math.max(1, jobs));
  let browserSlotsFree = browserSlotsMax;
  const browserWaiters = [];
  async function acquireBrowser() {
    if (browserSlotsFree > 0) { browserSlotsFree--; return; }
    await new Promise((resolve) => browserWaiters.push(resolve));
  }
  function releaseBrowser() {
    const next = browserWaiters.shift();
    if (next) next();
    else browserSlotsFree++;
  }

  const queue = [];
  let queuePos = 0;
  for (const rel of order) {
    const rec = records.get(rel);
    // Браузерные тесты, которые нельзя запускать из-за INFRA preflight, сразу отмечаем INFRA, не спауним.
    if (rec.browser && preflightResult && preflightResult.skipBrowser) {
      rec.status = 'INFRA';
      rec.started = false;
      rec.reason = preflightResult.reason;
      log(`  INFRA  ${rel} — не запущен: ${preflightResult.reason}`);
      continue;
    }
    queue.push(rel);
  }

  const totalPlannedRun = queue.length;

  async function runOneNormal(rel) {
    if (isInterrupted()) {
      const rec = records.get(rel);
      rec.status = 'SKIPPED';
      rec.reason = 'Прогон прерван до старта этого теста';
      return;
    }
    const rec = records.get(rel);
    rec.started = true;
    if (rec.browser) await acquireBrowser();
    if (isInterrupted()) {
      if (rec.browser) releaseBrowser();
      rec.status = 'SKIPPED';
      rec.reason = 'Прогон прерван до запуска теста';
      return;
    }

    let proc = null;
    const t0 = Date.now();
    rec._startAt = t0;
    try {
      proc = spawnTestProcess({ rootDir, relPath: rel, env, timeoutMs });
      activeProcs.add(proc);
      const r = await proc.done;
      rec.durationMs = r.durationMs;
      rec.firstDurationMs = r.durationMs;
      rec._endAt = Date.now();
      try {
        const logPath = makeLogPath(rootDir, rel, false);
        fs.writeFileSync(logPath, `Файл: ${rel}\nКод: ${r.code}, сигнал: ${r.signal}, таймаут: ${r.timedOut}, время: ${r.durationMs} мс\n\n${r.output}`);
      } catch (e) {
        log(`  Предупреждение: не удалось записать лог ${rel}: ${e.message}`);
      }

      const c = classifyChildOutcome({ isBrowser: rec.browser, code: r.code, signal: r.signal, timedOut: r.timedOut, timeoutMs, output: r.output });
      rec.status = c.status;
      rec.reason = c.reason;
      if (c.status === 'PASS') {
        log(`  ok    ${rel} (${formatSec(r.durationMs)})`);
      } else {
        rec.errorHead = extractErrorHead(r.output);
        log(`  ${c.status === 'INFRA' ? 'INFRA' : 'FAIL'}  ${rel} (${formatSec(r.durationMs)}) — ${c.reason} [лог: ${rec.logRel}]`);
        if (c.status === 'FAIL') {
          const firstLines = rec.errorHead.split('\n').slice(0, 3).join(' | ');
          log(`        ${firstLines}`);
        }
      }
    } catch (err) {
      rec.status = 'FAIL';
      rec.reason = `Внутренняя ошибка запуска теста: ${err.message}`;
      rec.errorHead = rec.reason;
      log(`  FAIL  ${rel} — ${rec.reason}`);
    } finally {
      if (proc) activeProcs.delete(proc);
      if (rec.browser) releaseBrowser();
    }
  }

  const workerCount = Math.max(1, Math.min(jobs, Math.max(1, totalPlannedRun || 1)));
  async function worker() {
    while (queuePos < queue.length && !isInterrupted()) {
      const rel = queue[queuePos++];
      await runOneNormal(rel);
    }
  }
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  // Любые тесты, которые не стартовали из-за прерывания, помечаем SKIPPED (не «успех»).
  for (const rel of runFiles) {
    const rec = records.get(rel);
    if (!rec.status) {
      rec.status = 'SKIPPED';
      rec.reason = 'Не запущен из-за прерывания прогона';
    }
  }

  // После основного прогона упавшие FAIL — один раз перезапускаются СТРОГО ПО ОДНОМУ.
  const failedToRetry = runFiles.map((r) => records.get(r)).filter((r) => r.status === 'FAIL');
  let retryCount = 0;
  if (failedToRetry.length && !isInterrupted()) {
    log('');
    log(`Перезапуск упавших тестов по одному (всего упало в основном прогоне: ${failedToRetry.length}):`);
  }
  for (const rec of failedToRetry) {
    if (isInterrupted()) break;
    retryCount++;
    rec.retried = true;
    rec.started = true;
    let proc = null;
    if (rec.browser) await acquireBrowser();
    try {
      proc = spawnTestProcess({ rootDir, relPath: rec.file, env, timeoutMs });
      activeProcs.add(proc);
      const r = await proc.done;
      try {
        const retryLog = makeLogPath(rootDir, rec.file, true);
        fs.writeFileSync(retryLog, `Повтор (одиночный) файла: ${rec.file}\nКод: ${r.code}, сигнал: ${r.signal}, таймаут: ${r.timedOut}, время: ${r.durationMs} мс\n\n${r.output}`);
      } catch (_) {}
      rec.retryDurationMs = r.durationMs;
      if (!r.timedOut && r.code === 0 && !r.signal) {
        rec.status = 'FLAKY';
        rec.reason = `Прошёл только при одиночном повторе (в основном прогоне падал: ${rec.reason})`;
        rec.retryLogRel = toPosix(path.relative(rootDir, makeLogPath(rootDir, rec.file, true)));
        log(`  FLAKY ${rec.file} — прошёл со 2-й попытки (${formatSec(r.durationMs)}); не считается чистым успехом, базу не двигаем`);
      } else {
        // FAIL остаётся FAIL — базу не двигаем. Первый errorHead сохраняем, дополняем кратким итогом повтора.
        rec.reason = `${rec.reason}; повтор тоже не прошёл (${r.timedOut ? 'таймаут' : `код ${r.code}`})`;
        rec.retryLogRel = toPosix(path.relative(rootDir, makeLogPath(rootDir, rec.file, true)));
        log(`  FAIL  ${rec.file} — повтор тоже не прошёл`);
      }
    } catch (err) {
      rec.reason = `${rec.reason}; ошибка при повторе: ${err.message}`;
    } finally {
      if (proc) activeProcs.delete(proc);
      if (rec.browser) releaseBrowser();
    }
  }

  // Если прерывание случилось во время одиночных повторов — не даём остальным зависнуть.
  if (isInterrupted()) killAllActive();

  const orderedRecords = runFiles.map((r) => records.get(r));

  // Измерение бюджета quick-ядра (окно от первого старта до последнего финиша тестов quick в этом прогоне).
  let quickSpanMs = null;
  if (runQuickBudgetCheck) {
    const setQ = new Set(quickFilesForBudget || []);
    const ends = [];
    // В time stamps берём реальные моменты окончания минус durationMs: сохраним по records.endTime
    const qRecords = orderedRecords.filter((r) => setQ.has(r.file) && r.started);
    for (const qr of qRecords) {
      if (typeof qr._startAt === 'number') ends.push(qr._startAt);
      if (typeof qr._endAt === 'number') ends.push(qr._endAt);
      else if (typeof qr._startAt === 'number') ends.push(qr._startAt + (qr.durationMs || 0));
    }
    if (ends.length >= 2) quickSpanMs = Math.max(...ends) - Math.min(...ends);
    else quickSpanMs = orderedRecords.reduce((acc, r) => acc + (setQ.has(r.file) ? (r.durationMs || 0) : 0), 0);
  }

  return {
    records: orderedRecords,
    retryCount,
    killAllActive,
    quickSpanMs,
  };
}

function orderFilesForRun(runFiles, kinds, priorityFirstFiles = []) {
  // Блок priorityFirstFiles (постоянное quick-ядро в quick и affected) идёт первым цельной группой:
  // раньше отрабатывает контракт быстрой обратной связи, и время окна quick не размывается чужими тестами.
  const prioSet = new Set(priorityFirstFiles);
  const prioOrder = new Map(priorityFirstFiles.map((f, idx) => [f, idx]));
  const prio = (rel) => {
    const k = kinds.get(rel);
    if (k && k.browser) return 0;  // браузерные стартуют раньше (долгие и с браузером — до 3 параллельно)
    if (k && k.kind === 'jsdom') return 1; // jsdom следом
    return 2;                        // чистый Node в конце (очень быстрые)
  };
  return runFiles
    .map((f, i) => ({ f, i }))
    .sort((a, b) => {
      const ap = prioSet.has(a.f) ? 0 : 1;
      const bp = prioSet.has(b.f) ? 0 : 1;
      if (ap !== bp) return ap - bp;
      if (ap === 0) return prioOrder.get(a.f) - prioOrder.get(b.f);
      return (prio(a.f) - prio(b.f)) || (a.i - b.i);
    })
    .map((x) => x.f);
}

// ---------------------------------------------------------------------------
// Основной прогон runSuite (используется и CLI, и изолированными самотестами)
// ---------------------------------------------------------------------------

function findOnlyFiles(rootDir, allCorpus, onlyList) {
  const corpusSet = new Set(allCorpus);
  const byBase = new Map();
  for (const rel of allCorpus) byBase.set(path.basename(rel), rel);
  const resolved = [];
  const missing = [];
  for (const item of onlyList) {
    let p = toPosix(String(item).trim()).replace(/^\.\//, '');
    if (!p) continue;
    let candidate = null;
    if (corpusSet.has(p)) candidate = p;
    else if (corpusSet.has(`dev/tests/${p}`)) candidate = `dev/tests/${p}`;
    else if (byBase.has(p)) candidate = byBase.get(p);
    else if (byBase.has(`${p}.js`)) candidate = byBase.get(`${p}.js`);
    else if (fs.existsSync(path.resolve(rootDir, p)) && path.extname(p) === '.js') candidate = p;

    if (candidate) {
      if (!resolved.includes(candidate)) resolved.push(candidate);
    } else {
      missing.push(item);
    }
  }
  return { resolved, missing };
}

/**
 * Список внешних пакетов из package.json (dependencies + devDependencies) — по ним и проверяем
 * наличие node_modules, чтобы случайные строки вида require('...') в тексте самих тестов
 * или самотестах раннера не давали ложного «не установлен пакет».
 */
function declaredPackageNames(rootDir) {
  const names = new Set();
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    for (const grp of ['dependencies', 'devDependencies', 'peerDependencies']) {
      const obj = pkg && pkg[grp];
      if (obj && typeof obj === 'object') for (const k of Object.keys(obj)) names.add(k);
    }
  } catch (_) {}
  for (const must of ['jsdom', 'puppeteer', 'puppeteer-core', 'pngjs', 'midi-file']) names.add(must);
  return names;
}

function requireRegexForPackage(pkgName) {
  const esc = pkgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('\\brequire\\s*\\(\\s*[\'"]' + esc + '(?:/[^\'"]*)?[\'"]\\s*\\)');
}

/**
 * Проверка наличия npm-пакетов (через .resolve — путь ищется в node_modules этой папки,
 * код самих пакетов НЕ исполняется!), которые реально требуют через require(...) выбранные тесты.
 * По умолчанию проверяет jsdom (обязательная DOM-библиотека 170 тестов корпуса и quick); какие ещё пакеты
 * проверить — можно задать через opts.names. Браузерные пакеты (puppeteer и т.п.) здесь намеренно не проверяются:
 * для них в B-97 предусмотрен штатный механизм preflightChromium → INFRA с выполнением остальных тестов.
 * Чистая файловая проверка: без child_process, без сети и без запуска тестов и кода самих пакетов.
 */
function checkTestDependencies(rootDir, files, opts = {}) {
  const { createRequire } = require('module');
  const req = createRequire(path.join(rootDir, 'dev', 'tests', '__runner_deps_probe__.js'));
  const candidates = new Set(opts.names ? opts.names : ['jsdom']);
  const wanted = new Map(); // pkg -> Set of test rel paths
  for (const rel of files || []) {
    let src = '';
    try { src = fs.readFileSync(path.isAbsolute(rel) ? rel : path.join(rootDir, rel), 'utf8'); } catch (_) { continue; }
    for (const pkgName of candidates) {
      if (!requireRegexForPackage(pkgName).test(src)) continue;
      if (!wanted.has(pkgName)) wanted.set(pkgName, []);
      wanted.get(pkgName).push(rel);
    }
  }
  const available = [];
  const missing = [];
  for (const [name, fileList] of [...wanted.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    let resolved = null;
    try { resolved = req.resolve(name); } catch (_) { resolved = null; }
    if (resolved) available.push({ name, files: fileList, resolved });
    else missing.push({ name, files: fileList });
  }
  return { ok: missing.length === 0, needed: wanted.size, available, missing };
}

/**
 * --doctor: проверка окружения БЕЗ запуска тестов, без записи result.json и без изменения базы.
 * Проверяет папку проекта, package.json, Node, пакеты node_modules для реального корпуса тестов,
 * git-ветку/HEAD/uncommitted (и первые строки git status --short — чтобы было видно, что «мусорит»),
 * путь к браузеру и (если checkChromium !== false) один пробный запуск Chromium через preflightChromium.
 */
async function runDoctor({ rootDir = ROOT_DEFAULT, checkChromium = true, log = console.log } = {}) {
  const { createRequire } = require('module');
  const outLog = (...args) => log(args.join(' '));
  const root = path.resolve(rootDir);
  outLog('=== B-97: диагностика окружения (--doctor, тестовые файлы не запускаются) ===');
  const pkgJsonPath = path.join(root, 'package.json');
  const htmlPath = path.join(root, 'STRUCHORD.html');
  outLog(`Папка проекта (rootDir): ${root}`);
  outLog(`Файлы папки: package.json — ${fs.existsSync(pkgJsonPath) ? 'есть' : 'НЕТ'}, STRUCHORD.html — ${fs.existsSync(htmlPath) ? 'есть' : 'НЕТ'}, package-lock.json — ${fs.existsSync(path.join(root, 'package-lock.json')) ? 'есть' : 'нет'}`);
  const nmDir = path.join(root, 'node_modules');
  outLog(`node_modules в этой папке: ${fs.existsSync(nmDir) ? 'есть' : 'ОТСУТСТВУЕТ'} (${nmDir})`);
  outLog(`Node: ${process.version}, ОС: ${process.platform} (${process.arch})`);

  outLog('\nПакеты из package.json (поиск node_modules, код пакетов не исполняется):');
  const req = createRequire(path.join(root, 'dev', 'tests', '__doctor_probe__.js'));
  const pkgNames = [...declaredPackageNames(root)].sort();
  const packageStatus = {};
  for (const name of pkgNames) {
    let found = null;
    try { found = req.resolve(name); } catch (_) {}
    packageStatus[name] = found;
    outLog(`  ${found ? 'ok' : 'НЕТ '}   ${name}${found ? '' : ' — не найден в node_modules'}`);
  }

  let corpus = [];
  try { corpus = listTestCorpus(root); } catch (_) { corpus = []; }
  const deps = checkTestDependencies(root, corpus);
  const jsdomEntry = deps.available.concat(deps.missing).find((m) => m.name === 'jsdom');
  const jsdomFileCount = jsdomEntry ? jsdomEntry.files.length : 0;
  outLog(`\nПакет jsdom для jsdom-тестов корпуса (dev/tests/*.js — всего ${corpus.length} шт., файлов с require('jsdom'): ${jsdomFileCount}; разных пакетов проверяется: ${deps.needed}):`);
  outLog(`  jsdom в node_modules этой папки: ${deps.ok ? 'найден (OK)' : 'НЕ НАЙДЕН'}; браузерные пакеты и запуск браузера проверяются блоком ниже.`);
  for (const m of deps.missing) {
    outLog(`  НЕ ХВАТАЕТ: ${m.name} — требуется в ${m.files.length} тестовых файлах (например: ${m.files.slice(0, 4).join(', ')})`);
  }

  let gitInfo = null;
  let dirtyLines = [];
  outLog('\nGit:');
  try {
    gitInfo = getHeadAndDirty(root);
    outLog(`  ветка: ${gitInfo.branch || '(нет ветки)'}, HEAD: ${gitInfo.commit || '(нет коммита)'}, uncommitted: ${gitInfo.uncommitted}`);
    const st = runGit(root, ['status', '--short', '--untracked-files=normal'], { allowFail: true }) || '';
    dirtyLines = st.split('\n').filter((l) => l.trim());
    if (dirtyLines.length) {
      outLog('  Файлы, из-за которых git считает дерево грязным (uncommitted: true — при таком флаге база на HEAD не двигается и --accept-result не принимает):');
      for (const l of dirtyLines.slice(0, 20)) outLog(`    ${l}`);
      if (dirtyLines.length > 20) outLog(`    ... и ещё ${dirtyLines.length - 20} строк (полный список: git status --short)`);
    } else {
      outLog('  Рабочее дерево чистое по git status (для движения базы нужен uncommitted: false).');
    }
  } catch (err) {
    outLog(`  git не ответил: ${String((err && err.message) || err).split('\n')[0]}`);
  }

  let chromiumResult = { checked: false, ok: null };
  if (checkChromium) {
    outLog('\nБраузер Chromium / Chrome:');
    const found = await findChromiumExecutable(root);
    if (found.path) {
      outLog(`  Найден исполняемый файл: ${found.path} (источник: ${found.source})`);
    } else {
      outLog(`  Путь к браузеру не найден (${found.source}).`);
      for (const n of found.notes || []) outLog(`    заметка: ${n}`);
    }
    const pf = await preflightChromium({
      rootDir: root,
      chromiumPath: found.path || null,
      timeoutMs: 25000,
      log: (m) => outLog(`  [preflight] ${m}`),
    });
    chromiumResult = { checked: true, ok: pf.ok, path: pf.path || null, reason: pf.reason };
    if (pf.ok) {
      outLog(`  ok — пробный запуск Chromium прошёл (${pf.path}).`);
    } else {
      outLog(`  ПРОБЛЕМА — Chromium не стартовал: ${pf.reason}`);
      outLog('  На macOS, если установлен Google Chrome, можно явно указать путь к нему:');
      outLog('  PUPPETEER_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" bash dev/run-tests.sh');
    }
  } else {
    outLog('\nБраузер в этом режиме диагностики не проверялся (checkChromium: false).');
  }

  const ok = deps.ok && (!checkChromium || chromiumResult.ok === true);
  outLog('\nИтог диагностики:');
  outLog(`  node_modules/тестовые пакеты: ${deps.ok ? 'OK' : 'НУЖНО УСТАНОВИТЬ'}`);
  if (checkChromium) outLog(`  браузер запускается: ${chromiumResult.ok ? 'ДА' : 'НЕТ'}`);
  if (!ok) {
    if (!deps.ok) {
      outLog('\nЧтобы поставить пакеты в ЭТУ папку проекта (папка node_modules не хранится в Git!):');
      outLog(`  cd "${root}"`);
      outLog('  npm install');
      outLog('(либо npm ci — по package-lock.json; для пакета puppeteer нужна загрузка его Chrome при установке, или укажите системный Google Chrome через PUPPETEER_EXECUTABLE_PATH).');
    }
    outLog('После установки можно сначала проверить только quick (11 файлов, без браузера, ~15–30 с): bash dev/run-tests.sh quick');
  } else {
    outLog('  Окружение готово: пакеты на месте и браузер стартует. Теперь можно запускать quick / affected / full.');
  }

  return {
    ok,
    exitCode: ok ? 0 : 1,
    rootDir: root,
    nodeModulesExists: fs.existsSync(nmDir),
    depsCheck: deps,
    missingPackages: deps.missing.map((m) => m.name),
    packageStatus,
    git: gitInfo,
    dirtyLinesCount: dirtyLines.length,
    chromium: chromiumResult,
  };
}

async function runSuite(opts = {}) {
  const rootDir = path.resolve(opts.rootDir || ROOT_DEFAULT);
  const mode = opts.mode || 'affected'; // quick | affected | full
  if (!['quick', 'affected', 'full'].includes(mode)) {
    throw new Error(`Неизвестный режим «${mode}» (допустимо: quick, affected, full)`);
  }

  const silent = !!opts.silent;
  const sink = opts.log || console.log;
  const log = (...args) => {
    if (!silent) sink(args.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' '));
  };

  const onlyList = opts.only && opts.only.length ? opts.only : null;
  const baseArg = opts.baseRef || opts.base || null;
  const acceptUncoveredFlag = !!opts.acceptUncovered;
  const timeoutMs = opts.timeoutMs != null ? opts.timeoutMs : (opts.timeoutSec != null ? opts.timeoutSec * 1000 : DEFAULT_TIMEOUT_MS);
  const jobs = opts.jobs != null ? opts.jobs : defaultJobsCount();
  const quickFiles = opts.quickFiles ? [...opts.quickFiles] : [...QUICK_FILES];

  // --- ФАЗА A (HTTP-сервера ещё НЕТ): можно синхронно обращаться к git ---
  const headInfo = getHeadAndDirty(rootDir);
  const allCorpus = listTestCorpus(rootDir);
  const corpusTotal = allCorpus.length;

  let baseInfo = null;
  let plan = null;
  let selectedPlanFiles = [];
  let diffByFileForResult = null;

  if (mode === 'full') {
    selectedPlanFiles = allCorpus.slice();
  } else if (mode === 'quick') {
    selectedPlanFiles = [...quickFiles];
  } else {
    baseInfo = resolveBaseForAffected(rootDir, baseArg);
    const snap = computeChangedSnapshot(rootDir, baseInfo.commit);
    const corpusSources = {};
    for (const rel of allCorpus) {
      try { corpusSources[rel] = fs.readFileSync(path.join(rootDir, rel), 'utf8'); } catch (_) { corpusSources[rel] = ''; }
    }
    plan = planAffectedFromDiff({
      diffByFile: snap.diffByFile,
      fileContents: snap.fileContents,
      corpusSources,
      quickFiles,
    });
    diffByFileForResult = snap.diffByFile;
    selectedPlanFiles = plan.runFiles;
  }

  // --only — явный список тестов: запускаем ТОЛЬКО их (не двигает базу и не штрафует UNCOVERED).
  let onlyMissing = [];
  if (onlyList) {
    const { resolved, missing } = findOnlyFiles(rootDir, allCorpus, onlyList);
    selectedPlanFiles = resolved;
    onlyMissing = missing;
  }

  // Проверяем существование выбранных файлов на диске (quick список фиксирован — проверка полезна и для него).
  const runFiles = [];
  const missingSelected = [];
  for (const rel of selectedPlanFiles) {
    const abs = path.join(rootDir, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      if (!runFiles.includes(rel)) runFiles.push(rel);
    } else {
      missingSelected.push(rel);
    }
  }

  // --- Печатаем ПЕРВУЮ строку вывода — Режим (до любых сообщений и логов сервера!) ---
  log(`Режим: ${mode.toUpperCase()}`);

  if (mode === 'affected') {
    log(`База affected: ${baseInfo.commit} (${baseInfo.note})`);
    if (plan) {
      if (plan.diffEmpty) {
        log('Изменений после базы нет — запускается только quick (постоянное ядро affected).');
      } else {
        log(`Изменённых файлов относительно базы (включая незакоммиченные и untracked): ${Object.keys(diffByFileForResult || {}).length}; quick-ядро входит всегда: ${plan.quickCore.length} файлов.`);
      }
      if (plan.nonCodeChanges.length) {
        log(`Правки только документации/метаданных (не требуют поиска тестов по именам; проверяются quick-ядром): ${plan.nonCodeChanges.join(', ')}`);
      }
      if (plan.deletedFiles.length) {
        log(`Удалённые файлы (не запускаются): ${plan.deletedFiles.join(', ')}`);
      }
    }
  } else if (mode === 'quick') {
    log(`Постоянный список quick: ${quickFiles.length} файлов (чистый Node без jsdom и Chromium + ${QUICK_JSDOM.filter((f) => quickFiles.includes(f)).length || 5} проверенных jsdom-тестов из списка).`);
  } else {
    log(`Полный прогон full: все файлы dev/tests/*.js (${corpusTotal} найдено).`);
  }

  if (onlyList) {
    log(`--only: запускаются ТОЛЬКО явно указанные файлы (${runFiles.length} найдено из корпуса). UNCOVERED при --only не применяется, база НЕ двигается.`);
  }
  if (onlyMissing.length || missingSelected.length) {
    const allMiss = [...onlyMissing, ...missingSelected.filter((m) => !onlyMissing.includes(m))];
    log(`ОШИБКА: указанные тестовые файлы не найдены в проекте: ${allMiss.join(', ')}`);
    // Пишем короткий result.json и выходим с кодом 1 (базу не трогаем).
    fs.mkdirSync(path.join(rootDir, '.test-results'), { recursive: true });
    const errResult = {
      commit: headInfo.commit, uncommitted: headInfo.uncommitted, mode, ok: false, exitCode: 1,
      interrupted: false, error: `Файлы тестов не найдены: ${allMiss.join(', ')}`,
      counts: { selected: runFiles.length, started: 0, passed: 0, failed: 0, flaky: 0, infra: 0, skipped: runFiles.length },
      failed: allMiss.map((f) => ({ file: f, errorHead: 'Файл теста не найден', reason: 'не найден на диске' })),
      flaky: [], infra: [], durations: {}, base: null, clean: false,
      browserNotRun: runFiles.length, browserNotRunReasons: ['не найдены файлы тестов'],
      uncovered: [], acceptedUncovered: [], slowest: [],
    };
    const outPath = path.join(rootDir, '.test-results', 'result.json');
    fs.writeFileSync(outPath, JSON.stringify(errResult) + '\n');
    log(`Итог: найдено ${runFiles.length}, запущено 0, упало 0, пропущено ${runFiles.length} (прерывание до старта из-за отсутствующих файлов).`);
    log(`Код выхода: 1. База НЕ обновлена.`);
    log(`Файл итога (прислать агенту): ${outPath}`);
    return { ...errResult, resultPath: outPath };
  }

  // Барьер зависимостей до старта HTTP-сервера и тестов: если выбранные тесты импортируют пакеты
  // из package.json (jsdom, midi-file и т.п.), а в node_modules этой папки их нет, запускать их бессмысленно —
  // иначе получаем сотни мгновенных FAIL «Cannot find module» с холостыми повторами вместо одной ясной подсказки.
  if (opts.checkDependencies !== false) {
    const depsPre = checkTestDependencies(rootDir, runFiles);
    if (!depsPre.ok) {
      const missDesc = depsPre.missing.map((m) => `${m.name} (требуется в ${m.files.length} из ${runFiles.length} выбранных файлов)`).join(', ');
      log(`\nОШИБКА ОКРУЖЕНИЯ — тесты НЕ запускались (0 из ${runFiles.length}).`);
      log(`Не найдены установленные npm-пакеты, которые импортируют выбранные тесты: ${missDesc}.`);
      log(`Папка проекта: ${rootDir}`);
      log(`Папка node_modules не хранится в Git: при клонировании репозитория или в новой вложенной папке (например STRUCHORD/STRUCHORD) пакеты нужно один раз установить через npm.`);
      log(`Что сделать:`);
      log(`  cd "${rootDir}"`);
      log(`  npm install`);
      log(`Диагностика окружения без запуска тестов: bash dev/run-tests.sh --doctor`);
      log(`После установки пакетов сначала можно проверить только quick (11 файлов, без браузера): bash dev/run-tests.sh quick`);
      fs.mkdirSync(path.join(rootDir, '.test-results'), { recursive: true });
      const errResult = {
        mode, commit: headInfo.commit, head: headInfo.commit, base: baseInfo ? baseInfo.commit : null,
        uncommitted: headInfo.uncommitted, clean: false, ok: false, exitCode: 1, interrupted: false,
        environmentError: 'missing-deps',
        depsMissing: depsPre.missing.map((m) => ({ name: m.name, files: m.files.length, filesList: m.files })),
        error: `Не установлены npm-пакеты в папке ${rootDir} (node_modules): ${depsPre.missing.map((m) => m.name).join(', ')} — выполните там npm install и повторите`,
        counts: { selected: runFiles.length, started: 0, passed: 0, failed: 0, flaky: 0, infra: 0, skipped: runFiles.length },
        failed: [], flaky: [], infra: [], durations: {},
        baseMoved: false,
        baseNotMovedReason: 'База: НЕ обновлена (тесты не запускались — не установлены npm-зависимости в node_modules)',
        browserNotRun: 0, browserNotRunReason: null, browserNotRunReasons: [],
        uncovered: [], acceptedUncovered: [], slowest: [],
      };
      const outPath = path.join(rootDir, '.test-results', 'result.json');
      fs.writeFileSync(outPath, JSON.stringify(errResult, null, 2) + '\n');
      log(errResult.baseNotMovedReason);
      log('Код выхода: 1 (при отсутствии пакетов это ошибка окружения, а не 175 багов приложения).');
      log(`Файл итога: ${outPath}`);
      return { ...errResult, resultPath: outPath };
    }
  }

  // --- ФАЗА B: HTTP-сервер и тесты (внутри — НИКАКИХ синхронных вызовов git или child_process!) ---
  const resultsDir = path.join(rootDir, '.test-results');
  const logsDir = path.join(resultsDir, 'logs');
  fs.mkdirSync(resultsDir, { recursive: true });
  try { fs.rmSync(logsDir, { recursive: true, force: true }); } catch (_) {}
  fs.mkdirSync(logsDir, { recursive: true });

  let srv = null;
  let interruptedFlag = false;
  let execResult = null;
  let killAllActiveRef = null;
  let preflightInfo = null;
  const onSignal = (sig) => {
    if (interruptedFlag) return;
    interruptedFlag = true;
    log(`\nПОЛУЧЕН СИГНАЛ ${sig}: останавливаем текущие тесты и дерево их процессов, базу не двигаем...`);
    if (typeof killAllActiveRef === 'function') killAllActiveRef();
  };
  const sigintHandler = () => onSignal('SIGINT');
  const sigtermHandler = () => onSignal('SIGTERM');
  process.on('SIGINT', sigintHandler);
  process.on('SIGTERM', sigtermHandler);

  const startedAtIso = new Date().toISOString();
  const totalWallStart = Date.now();

  try {
    // Сервер поднимается ДО любого spawn тестов; :8000 алиас опрашивается асинхронно (не мешает, если занят).
    srv = await startStaticServer(rootDir, { withPort8000Alias: mode !== 'quick' });
    srv.rootDir = rootDir;

    // Типы всех тестов корпуса (чтобы транзитивные браузерные обёртки вроде b39-auto-controls-0762.js
    // классифицировались как браузерные даже при запуске через --only).
    const corpusKinds = computeTestKinds(rootDir, allCorpus);
    const kinds = new Map();
    for (const rel of runFiles) {
      if (corpusKinds.has(rel)) kinds.set(rel, corpusKinds.get(rel));
      else {
        let src = '';
        try { src = fs.readFileSync(path.join(rootDir, rel), 'utf8'); } catch (_) {}
        const b = isBrowserSourceText(src);
        kinds.set(rel, { browser: b, kind: b ? 'browser' : (src.includes('JSDOM') ? 'jsdom' : 'node') });
      }
    }
    // Внутренний тестовый seam для изолированных самотестов B-97 (не CLI): явно заданные «браузерные» фиктивные файлы.
    if (opts.browserFilesOverride && Array.isArray(opts.browserFilesOverride)) {
      const setB = new Set(opts.browserFilesOverride);
      for (const rel of runFiles) {
        kinds.set(rel, { browser: setB.has(rel), kind: setB.has(rel) ? 'browser' : (kinds.get(rel) ? kinds.get(rel).kind : 'node') });
      }
    }

    const browserFilesSelected = runFiles.filter((rel) => kinds.get(rel).browser);

    let chromiumResolved = { path: null, source: null };
    if (browserFilesSelected.length > 0) {
      chromiumResolved = await findChromiumExecutable(rootDir);
    }

    let preflightOutcome = { skipBrowser: false, ok: true, reason: '' };
    if (browserFilesSelected.length > 0) {
      const runnerPf = opts.preflightFn || preflightChromium;
      log(`Браузерных тестов в прогоне: ${browserFilesSelected.length} (одновременно запускается не больше ${Math.min(MAX_BROWSERS_PARALLEL, jobs)}); проверяем запуск Chromium...`);
      const pf = await runnerPf({
        rootDir,
        chromiumPath: chromiumResolved.path,
        timeoutMs: Math.min(timeoutMs, 25000),
        log,
      });
      preflightInfo = pf;
      if (pf && pf.path && !chromiumResolved.path) chromiumResolved = { path: pf.path, source: 'preflight' };
      if (!pf || !pf.ok) {
        preflightOutcome = {
          skipBrowser: true,
          ok: false,
          reason: (pf && pf.reason) || 'Chromium недоступен или не запускается',
        };
        log(`INFRA: браузерные тесты не будут запущены (${browserFilesSelected.length} шт.): ${preflightOutcome.reason}`);
        log('Причина: INFRA означает недоступный/незапускающийся Chromium; это НЕ успех — база НЕ двигается.');
      } else {
        log(`Chromium готов: ${pf.path || chromiumResolved.path || 'стандартный для puppeteer'} (${chromiumResolved.source || 'preflight'}).`);
      }
    }

    const env = buildChildEnv(srv, chromiumResolved.path || (preflightInfo && preflightInfo.path) || null, rootDir);

    log('');
    log(`Запуск: выбрано к выполнению ${runFiles.length} из ${corpusTotal} файлов в dev/tests/ (параллельно до ${jobs}, таймаут ${Math.round(timeoutMs / 1000)} с).`);

    const res = await executePlan({
      rootDir,
      runFiles,
      kinds,
      env,
      jobs,
      timeoutMs,
      log,
      isInterrupted: () => interruptedFlag,
      preflightResult: preflightOutcome,
      preflightFn: opts.preflightFn || null,
      runQuickBudgetCheck: mode === 'quick' || (mode === 'affected'),
      quickFilesForBudget: quickFiles.filter((f) => runFiles.includes(f)),
      priorityFirstFiles: (mode === 'quick' || (mode === 'affected' && !onlyList))
        ? [
            ...quickFiles.filter((f) => QUICK_JSDOM.includes(f) && runFiles.includes(f)),
            ...quickFiles.filter((f) => !QUICK_JSDOM.includes(f) && runFiles.includes(f)),
          ]
        : [],
      onStarted: (ctrl) => { killAllActiveRef = ctrl.killAllActive; },
    });
    killAllActiveRef = res.killAllActive;
    execResult = res;
  } catch (err) {
    log(`ОШИБКА РАННЕРА во время прогона: ${(err && err.stack) || err}`);
    interruptedFlag = true;
  } finally {
    if (srv) {
      try { await srv.close(); } catch (_) {}
      log('Локальный HTTP-сервер остановлен.');
    }
    process.removeListener('SIGINT', sigintHandler);
    process.removeListener('SIGTERM', sigtermHandler);
  }

  // --- ФАЗА C (сервер закрыт): git уже не нужен для тестов, считаем итоги и пишем result.json ---
  let statuses = [];
  let retryCount = 0;
  let quickSpanMs = null;
  if (execResult && execResult.records) {
    statuses = execResult.records;
    retryCount = execResult.retryCount || 0;
    quickSpanMs = execResult.quickSpanMs || null;
  } else {
    statuses = runFiles.map((f) => ({ file: f, browser: false, status: interruptedFlag ? 'SKIPPED' : 'FAIL', started: false, reason: interruptedFlag ? 'Прервано' : 'Прогон не выполнен из-за ошибки раннера', errorHead: 'Прогон не выполнен', durationMs: 0, logRel: null }));
  }

  // Для тестов, отмеченных как браузерные и не получивших статус (защита), считаем браузерность из records.
  const uncoveredList = (mode === 'affected' && !onlyList && plan) ? plan.uncovered : [];
  const outcome = computeOutcome({
    statuses,
    uncovered: uncoveredList,
    acceptUncovered: acceptUncoveredFlag && !onlyList && mode === 'affected',
    interrupted: interruptedFlag,
  });

  // Проверка бюджета quick ≤ 60 с — показать и предложить, молча НИЧЕГО не убирать.
  const quickRecords = statuses.filter((r) => quickFiles.includes(r.file));
  let quickBudgetMsVal = quickSpanMs;
  if (quickBudgetMsVal == null && quickRecords.length) {
    quickBudgetMsVal = quickRecords.reduce((acc, r) => acc + (r.durationMs || 0), 0);
  }
  const quickBudgetExceeded = quickFiles.length > 0 && quickRecords.length > 0 && quickBudgetMsVal > QUICK_BUDGET_MS;

  // Браузерные тесты, которые не были выполнены (INFRA или SKIPPED до запуска — и preflight-запуск Chromium не считаем «тестом»).
  // Отдельно считаем браузерные тесты по предикату kinds — соберём их признак из statuses (поле browser).
  const browserNotRunStatuses = statuses.filter((s) => s.browser && (s.status === 'INFRA' || (s.status === 'SKIPPED' && !s.started)));
  const browserNotRun = browserNotRunStatuses.length;
  const browserNotRunReasons = [];
  if (browserNotRun > 0) {
    const grouped = new Map();
    for (const s of browserNotRunStatuses) {
      const key = s.reason || (s.status === 'INFRA' ? 'INFRA' : 'не запущен');
      grouped.set(key, (grouped.get(key) || 0) + 1);
    }
    for (const [reason, n] of grouped.entries()) {
      browserNotRunReasons.push(`${reason}${n > 1 ? ` (${n} тестов)` : ''}`);
    }
  }

  // Обновление локальной базы (.git/struchord-test-base.json).
  // Двигаем базу ТОЛЬКО при полностью чистом (exit 0) `full` или `affected` без --only и без --base.
  // Чистый full закрывает любые UNCOVERED; `--accept-uncovered` переводит принятые владельцем правки в acceptedUncovered
  // (и только такой clean affected после согласия владельца тоже закрывает их).
  let baseAction = { updated: false, message: '' };
  const baseEligibleMode = (mode === 'full' || mode === 'affected') && !onlyList && !baseArg;
  if (!baseEligibleMode) {
    const why = mode === 'quick' ? 'прямой quick базу не двигает'
      : (onlyList ? 'запуск с --only покрывает не весь diff' : 'задана --base вручную (файл локальной базы при --base не перезаписывается)');
    baseAction = { updated: false, message: `База: НЕ обновлена — ${why}` };
  } else if (outcome.exitCode !== 0) {
    const whyParts = [];
    if (outcome.counts.failed > 0) whyParts.push(`FAIL: ${outcome.counts.failed}`);
    if (outcome.counts.infra > 0) whyParts.push(`INFRA: ${outcome.counts.infra}`);
    if (outcome.counts.flaky > 0) whyParts.push(`FLAKY: ${outcome.counts.flaky}`);
    if (outcome.uncovered.length > 0) whyParts.push(`непокрытые правки UNCOVERED: ${outcome.uncovered.length}`);
    if (outcome.interrupted) whyParts.push('прерывание');
    baseAction = { updated: false, message: `База: НЕ обновлена (${whyParts.join(', ') || 'нечистый результат'})` };
  } else if (!headInfo.commit) {
    baseAction = { updated: false, message: 'База: НЕ обновлена (в репозитории нет HEAD-коммита)' };
  } else if (headInfo.uncommitted) {
    baseAction = { updated: false, message: `База: НЕ обновлена (прогон прошёл чисто, но рабочее дерево на момент старта грязное — uncommitted: true; коммиту HEAD ${headInfo.commit} не приписываются непроверенные незакоммиченные правки). Для сдвига базы закоммитьте изменения и повторите affected/full.` };
  } else {
    writeBaseFile(rootDir, { commit: headInfo.commit, source: `clean-${mode}`, mode });
    const ucNote = outcome.acceptedUncovered.length ? ` (непокрытые правки приняты по --accept-uncovered: ${outcome.acceptedUncovered.length})` : '';
    baseAction = { updated: true, commit: headInfo.commit, message: `База: обновлена до ${headInfo.commit} (${mode} прошёл чисто${ucNote}) → .git/${BASE_FILE_NAME}` };
  }

  const slowest = statuses
    .filter((s) => s.started)
    .map((s) => ({ file: s.file, durationMs: s.durationMs || 0 }))
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, 15);

  const durations = {};
  for (const st of statuses) durations[st.file] = Math.round(st.durationMs || 0);

  const resultObj = {
    mode,
    commit: headInfo.commit,
    head: headInfo.commit,
    base: baseInfo ? baseInfo.commit : null,
    uncommitted: headInfo.uncommitted,
    clean: outcome.ok,
    ok: outcome.ok,
    exitCode: outcome.exitCode,
    interrupted: outcome.interrupted,
    startedAt: startedAtIso,
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - totalWallStart,
    corpusTotal,
    counts: outcome.counts,
    browserNotRun,
    browserNotRunReason: browserNotRunReasons.length ? browserNotRunReasons.join('; ') : null,
    browserNotRunReasons,
    baseMoved: baseAction.updated,
    baseNotMovedReason: baseAction.updated ? null : baseAction.message,
    acceptUncovered: !!(acceptUncoveredFlag && mode === 'affected' && !onlyList),
    uncoveredAccepted: outcome.acceptedUncovered.length > 0,
    quickBudgetExceeded,
    quickSpanMs: quickBudgetMsVal != null ? Math.round(quickBudgetMsVal) : null,
    ...(quickBudgetMsVal != null ? { quickTimeMs: Math.round(quickBudgetMsVal) } : {}),
    failed: statuses.filter((s) => s.status === 'FAIL').map((s) => ({
      file: s.file, reason: s.reason, errorHead: s.errorHead || s.reason, log: s.logRel || null,
    })),
    flaky: statuses.filter((s) => s.status === 'FLAKY').map((s) => ({
      file: s.file, reason: s.reason || 'прошёл со 2-й попытки', errorHead: s.errorHead || '',
    })),
    infra: statuses.filter((s) => s.status === 'INFRA').map((s) => ({
      file: s.file, reason: s.reason || 'INFRA',
    })),
    durations,
    slowest,
    uncovered: outcome.uncovered.map((u) => ({ file: u.file, kind: u.kind, label: u.label, lines: u.lines, searchedTerms: u.searchedTerms })),
    acceptedUncovered: outcome.acceptedUncovered.map((u) => ({ file: u.file, kind: u.kind, label: u.label, lines: u.lines })),
    ...(mode === 'affected' ? { selectedByName: plan ? plan.selectedByName : {} } : {}),
  };
  // Убираем undefined ключи для аккуратного JSON.
  for (const k of Object.keys(resultObj)) if (resultObj[k] === undefined) delete resultObj[k];

  const resultPath = path.join(resultsDir, 'result.json');
  fs.writeFileSync(resultPath, JSON.stringify(resultObj) + '\n');

  const failures = resultObj.failed;
  const flakyTests = resultObj.flaky;
  const infraTests = resultObj.infra;

  // --- Итоговый вывод в консоль ---
  log('');
  // Первая строка итога — сколько браузерных тестов не выполнено и почему (или 0).
  if (browserNotRun === 0) {
    log('Браузерных тестов не выполнено: 0');
  } else {
    log(`Браузерных тестов не выполнено: ${browserNotRun} — ${browserNotRunReasons.join('; ') || 'INFRA / прерывание'}`);
  }

  const c = outcome.counts;
  log(`Найдено (выбрано): ${c.selected} | Запущено: ${c.started} | Прошло чисто: ${c.passed} | Упало (FAIL): ${c.failed} | Пропущено (SKIPPED, не стартовало по не-INFRA причине): ${c.skipped} | Нестабильные (FLAKY): ${c.flaky} | INFRA: ${c.infra}`);
  if (c.infra > 0 || c.skipped > 0 || c.flaky > 0) {
    const infraNotStarted = statuses.filter((s) => s.status === 'INFRA' && !s.started).length;
    log(`  Пояснение к числам: passed+failed+flaky+infra+skipped = ${c.selected}; в INFRA (${c.infra}) входят браузерные тесты, не запущенные из-за недоступного Chromium (${infraNotStarted}), и упавшие при старте Chromium. Повторов одиночных: ${retryCount}.`);
  } else {
    log(`  Контроль суммы: ${c.passed} + ${c.failed} + ${c.flaky} + ${c.infra} + ${c.skipped} = ${c.selected}; повторов одиночных: ${retryCount}.`);
  }
  log(`Хеш HEAD: ${headInfo.commit || '(нет коммитов)'} | uncommitted: ${headInfo.uncommitted}`);
  log(`Статус: ${outcome.ok ? 'ЧИСТО' : (outcome.interrupted ? 'ПРЕРВАНО' : 'НЕЧИСТО')} (код выхода ${outcome.exitCode})`);

  if (failures.length) {
    log('');
    log(`Упавшие тесты (FAIL) — ${failures.length}:`);
    for (const f of failures) {
      log(`  - ${f.file} — ${f.reason}`);
      if (f.errorHead) log(formatErrorBlock(f.errorHead));
      if (f.log) log(`      полный лог: ${f.log}`);
    }
  }
  if (flakyTests.length) {
    log('');
    log(`Нестабильные тесты (FLAKY — прошли только при одиночном повторе; это НЕ чистый прогон, база не двигается) — ${flakyTests.length}:`);
    for (const f of flakyTests) log(`  - ${f.file} — ${f.reason}`);
  }
  if (infraTests.length) {
    log('');
    log(`Инфраструктурные сбои браузера (INFRA — не проверка приложения, база не двигается) — ${infraTests.length}:`);
    for (const f of infraTests.slice(0, 60)) log(`  - ${f.file} — ${f.reason}`);
    if (infraTests.length > 60) log(`  ... и ещё ${infraTests.length - 60} (полный список в result.json)`);
  }

  if (outcome.uncovered.length) {
    log('');
    log(`НЕПОКРЫТЫЕ правки (UNCOVERED) — ${outcome.uncovered.length}: правки без найденных тестов НЕ считаются успехом!`);
    for (const u of outcome.uncovered) {
      const loc = (u.lines && u.lines[0]) ? ` (строки ${u.lines[0]}${u.lines[1] && u.lines[1] !== u.lines[0] ? '–' + u.lines[1] : ''})` : '';
      log(`  - [${u.kind}] ${u.label || u.file}${loc}${u.searchedTerms && u.searchedTerms.length ? `; искали имена: ${u.searchedTerms.slice(0, 10).join(', ')}` : ''}`);
    }
    log('Как закрыть непокрытые правки и двигать базу:');
    log('  1) Полный прогон (закрывает любые непокрытые правки): bash dev/run-tests.sh');
    log('  2) Точечно указать нужные тесты (сам прогон с --only не двигает базу): bash dev/run-tests.sh full --only <dev/tests/имя.js,...>');
    log('  3) Принять эти непокрытые правки явно — КОМАНДА ДЛЯ АГЕНТА ТОЛЬКО ПОСЛЕ ВАШЕГО СОГЛАСИЯ:');
    log('       bash dev/run-tests.sh affected --accept-uncovered');
  } else if (outcome.acceptedUncovered.length) {
    log('');
    log(`Принятые непокрытые правки (по явной команде --accept-uncovered с согласия владельца) — ${outcome.acceptedUncovered.length}:`);
    for (const u of outcome.acceptedUncovered) log(`  - ${u.label || u.file}`);
  }

  if (mode === 'affected' && plan && !onlyList) {
    log('');
    log('Выбранные тесты и по каким именам они выбраны (какое имя какие тесты вытянуло, помимо постоянного quick-ядра):');
    const byName = plan.selectedByName || {};
    const names = Object.keys(byName);
    if (!names.length) {
      log('  Дополнительно по именам тесты не выбирались (только quick-ядро и/или изменённые тестовые файлы).');
    } else {
      for (const name of names) {
        const files = byName[name];
        const from = plan.termSources && plan.termSources[name] ? ` [из: ${plan.termSources[name].join('; ')}]` : '';
        const flag = files.length > TOO_MANY_TERM_TESTS ? ` ⚠ ШИРОКОЕ СОВПАДЕНИЕ (> ${TOO_MANY_TERM_TESTS} тестов, ничего молча не убрано)` : '';
        log(`  имя «${name}»${from} → ${files.length} тестов:${flag}`);
        // Печатаем списком компактными строками по 4 пути, чтобы перечисление читалось целиком.
        for (let i = 0; i < files.length; i += 4) {
          log(`      ${files.slice(i, i + 4).join(', ')}`);
        }
      }
    }
    if (plan.broadTerms && plan.broadTerms.length) {
      log('Имена с большим числом совпадений (>25, список этих тестов всё равно выбран): ' + plan.broadTerms.map((b) => `«${b.term}» → ${b.count}`).join(', '));
    }
    if (plan.changedTests.length) {
      log(`Изменённые тестовые файлы, включённые целиком (${plan.changedTests.length}): ${plan.changedTests.join(', ')}`);
    }
    log(`Постоянное quick-ядро (${plan.quickCore.length} файлов, входит в affected всегда): ${plan.quickCore.join(', ')}`);
  }

  if (slowest.length) {
    log('');
    log('Топ-15 самых медленных тестов:');
    slowest.forEach((s, idx) => {
      log(`  ${String(idx + 1).padStart(2)}. ${formatSec(s.durationMs).padStart(9)} — ${s.file}`);
    });
  }

  if (quickRecords.length) {
    log('');
    if (!quickBudgetExceeded) {
      log(`Бюджет quick: время quick-ядра ${formatSec(Math.round(quickBudgetMsVal || 0))} из 60 с — укладывается.`);
    } else {
      log(`Бюджет quick (≤60 с) ПРЕВЫШЕН: quick-ядро шло ${formatSec(Math.round(quickBudgetMsVal || 0))}. Молча ничего не убрано — список quick неизменен!`);
      log('Время КАЖДОГО теста quick (от медленных к быстрым):');
      const sortedQ = quickRecords.slice().sort((a, b) => (b.durationMs || 0) - (a.durationMs || 0));
      for (const q of sortedQ) {
        const grp = QUICK_FILE_GROUP[q.file] ? ` (${QUICK_GROUP_TITLES[QUICK_FILE_GROUP[q.file]]})` : '';
        log(`  - ${formatSec(q.durationMs || 0).padStart(9)} — ${q.file}${grp}`);
      }
      const slowestQ = sortedQ.slice(0, 3).map((q) => q.file);
      log(`Предложение, что стоит рассмотреть для замены или сокращения (самые медленные тесты ядра; решение — только с владельцем): ${slowestQ.join(', ')}`);
    }
  }

  log('');
  log(baseAction.message);
  log(`Код выхода: ${outcome.exitCode}`);
  log(`Файл итога (один перезаписываемый JSON — его можно прислать агенту): ${resultPath}`);

  return { ...resultObj, resultPath, baseAction, statuses };
}

async function main(argv = process.argv.slice(2)) {
  let parsed;
  try {
    parsed = parseCliArgs(argv);
  } catch (err) {
    console.error(`Ошибка аргументов раннера: ${err.message}`);
    console.error('Справка: node dev/run-tests.js --help');
    return 1;
  }

  if (parsed.help) {
    console.log(helpText());
    return 0;
  }

  const rootDir = path.resolve(parsed.rootDir || ROOT_DEFAULT);

  // Диагностика окружения без запуска тестов, без сервера и без движения базы.
  if (parsed.doctor) {
    const res = await runDoctor({ rootDir, checkChromium: true });
    return res.exitCode;
  }

  // Команда принятия базы из присланного владельцем result.json (без прогона тестов).
  if (parsed.acceptResultPath) {
    // Первая строка всё равно информирует о действии, тесты здесь не идут — это служебная команда базы.
    const res = acceptResultFromFile({ rootDir, filePath: parsed.acceptResultPath, baseBranch: parsed.baseBranch });
    if (res.ok) {
      console.log(res.reason);
      console.log(`Хеш базы: ${res.commit}; непокрытые/незакоммиченные проверены (uncommitted: false).`);
      return 0;
    }
    console.error(`База НЕ принята: ${res.reason}`);
    console.error(`База осталась прежней (.git/${BASE_FILE_NAME} не изменялся).`);
    return 1;
  }

  try {
    const res = await runSuite({
      rootDir,
      mode: parsed.mode,
      baseRef: parsed.baseRef,
      only: parsed.only,
      jobs: parsed.jobs,
      timeoutMs: parsed.timeoutMs,
      acceptUncovered: parsed.acceptUncovered,
    });
    return res.exitCode;
  } catch (err) {
    console.error(`Неожиданная ошибка тестового раннера: ${(err && err.stack) || err}`);
    return 1;
  }
}

module.exports = {
  ROOT_DEFAULT,
  QUICK_PURE,
  QUICK_JSDOM,
  QUICK_FILES,
  QUICK_GROUP_TITLES,
  QUICK_FILE_GROUP,
  QUICK_BUDGET_MS,
  DEFAULT_TIMEOUT_MS,
  TOO_MANY_TERM_TESTS,
  MAX_BROWSERS_PARALLEL,
  BASE_FILE_NAME,
  resolveBaseBranch,
  STOP_WORDS,
  listTestCorpus,
  isBrowserSourceText,
  computeTestKinds,
  isDocMetaPath,
  buildCodeIndex,
  scanHtmlElements,
  scanFragmentBraces,
  extractIdentifiers,
  extractCssSelectorTerms,
  planAffectedFromDiff,
  parseUnifiedZeroDiff,
  defaultJobsCount,
  parseCliArgs,
  helpText,
  extractErrorHead,
  isChromiumLaunchError,
  classifyChildOutcome,
  computeOutcome,
  validateResultShapeForBase,
  acceptResultFromFile,
  resolveBaseForAffected,
  readBaseFile,
  writeBaseFile,
  baseFilePath,
  computeChangedSnapshot,
  getHeadAndDirty,
  startStaticServer,
  checkTestDependencies,
  runDoctor,
  findChromiumExecutable,
  preflightChromium,
  runSuite,
  main,
};

if (require.main === module) {
  main().then(
    (code) => {
      process.exitCode = code;
      // Страховка от редких «хвостов» активных таймеров после закрытого сервера и убитых тестов.
      setTimeout(() => process.exit(code), 300).unref();
    },
    (err) => {
      console.error(`Фатальная ошибка раннера: ${(err && err.stack) || err}`);
      process.exit(1);
    },
  );
}
