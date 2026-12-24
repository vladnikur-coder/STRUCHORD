'use strict';

/**
 * Общие настройки запуска браузера для браузерных тестов корпуса `dev/tests/*.js`.
 *
 * - macOS (`darwin`): обычный десктопный Google Chrome (не Linux-сборка
 *   `@sparticuz/chromium`, не `/tmp/chromium`). Модуль `@sparticuz/chromium` здесь
 *   вообще не загружается и не вызывается. Нет `sparticuz.args` (`--headless='shell'`),
 *   нет `headless: 'shell'`, из `env` браузера убраны `LD_LIBRARY_PATH`, `FONTCONFIG_PATH`
 *   и фейковый `AWS_EXECUTION_ENV`. Путь берётся из `PUPPETEER_EXECUTABLE_PATH` /
 *   `CHROME_PATH` (их ставит и `dev/run-tests.js` из своего `findChromiumExecutable`),
 *   затем из стандартных папок Google Chrome, затем из кэша `puppeteer`; `/tmp/chromium`
 *   на macOS не используется ни при каком условии.
 * - Linux: сохранён рабочий запуск Chromium — путь из `PUPPETEER_EXECUTABLE_PATH` /
 *   `CHROMIUM_BIN` / `CHROMIUM_PATH` / `CHROME_PATH` или `/tmp/chromium`, а при их
 *   отсутствии — распаковка через `@sparticuz/chromium` (ленивый `require` только в
 *   Linux-ветке); для Lambda-сборки `/tmp/chromium` добавляется `LD_LIBRARY_PATH`
 *   `/tmp/al2023/lib`, если этот каталог есть на диске.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const BASE_ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'];

function isExistingFile(p) {
  if (!p || typeof p !== 'string') return false;
  try { return fs.existsSync(p); } catch (_) { return false; }
}

function isExistingDir(p) {
  if (!p || typeof p !== 'string') return false;
  try { return fs.statSync(p).isDirectory(); } catch (_) { return false; }
}

function isTmpChromium(p) {
  if (!p || typeof p !== 'string') return false;
  return p.replace(/\\/g, '/').replace(/\/+$/, '') === '/tmp/chromium';
}

function isHeadlessFlag(arg) {
  return typeof arg === 'string' && /^--headless(?:=|$)/i.test(arg);
}

function mergeArgs(extraArgs) {
  const result = [];
  const seen = new Set();
  const pushList = (list) => {
    for (const item of list || []) {
      if (typeof item !== 'string' || !item) continue;
      if (isHeadlessFlag(item)) continue;
      const key = item.startsWith('--') ? item.split('=')[0] : item;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(item);
    }
  };
  pushList(extraArgs);
  pushList(BASE_ARGS);
  return result;
}

function cleanMacBrowserEnv(extraEnv) {
  const env = { ...process.env, ...(extraEnv && typeof extraEnv === 'object' ? extraEnv : {}) };
  delete env.LD_LIBRARY_PATH;
  delete env.FONTCONFIG_PATH;
  delete env.AWS_EXECUTION_ENV;
  return env;
}

async function resolveMacChromePath() {
  for (const candidate of [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
  ]) {
    if (!candidate || isTmpChromium(candidate)) continue;
    if (isExistingFile(candidate)) return candidate;
  }
  try {
    const puppeteer = require('puppeteer');
    const cached = await Promise.resolve(puppeteer.executablePath());
    if (cached && !isTmpChromium(cached) && !String(cached).includes('chrome-headless-shell') && isExistingFile(cached)) {
      return cached;
    }
  } catch (_) {}
  throw new Error(
    'macOS: не найден Google Chrome для браузерных тестов. Установите Google Chrome в /Applications ' +
    'или задайте PUPPETEER_EXECUTABLE_PATH путём к бинарю Google Chrome.'
  );
}

async function resolveLinuxChromiumPath(overrides) {
  const fromEnv = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROMIUM_BIN,
    process.env.CHROMIUM_PATH,
    process.env.CHROME_PATH,
  ];
  for (const candidate of fromEnv) {
    if (isExistingFile(candidate)) return { path: candidate, fromSparticuz: false };
  }
  if (overrides && isExistingFile(overrides.executablePath)) {
    return { path: overrides.executablePath, fromSparticuz: false };
  }
  if (isExistingFile('/tmp/chromium')) return { path: '/tmp/chromium', fromSparticuz: true };
  // Ленивая загрузка только на Linux: на macOS этот модуль никогда не require-ится.
  const mod = require('@sparticuz/chromium');
  const sp = mod.default || mod;
  const p = await sp.executablePath();
  return { path: p, fromSparticuz: true };
}

async function chromeOptions(overrides = {}) {
  const src = overrides && typeof overrides === 'object' ? overrides : {};
  const extraArgs = Array.isArray(src.args) ? src.args : [];
  const rest = { ...src };
  delete rest.executablePath;
  delete rest.headless;
  delete rest.args;
  delete rest.env;

  if (process.platform === 'darwin') {
    const executablePath = await resolveMacChromePath();
    return {
      ...rest,
      executablePath,
      headless: true, // в Puppeteer 25 соответствует --headless=new (не shell)
      args: mergeArgs(extraArgs),
      env: cleanMacBrowserEnv(src.env),
    };
  }

  const resolved = await resolveLinuxChromiumPath(src);
  const env = { ...process.env };
  // Только Linux: Lambda-сборка /tmp/chromium слинкована с библиотеками из /tmp/al2023/lib.
  // На macOS (ветка выше) LD_LIBRARY_PATH не добавляется и намеренно удаляется.
  const libsDir = '/tmp/al2023/lib';
  if (resolved.path && (resolved.fromSparticuz || isTmpChromium(resolved.path) || resolved.path.startsWith('/tmp/'))) {
    if (isExistingDir(libsDir)) {
      const cur = String(env.LD_LIBRARY_PATH || '').split(':').filter(Boolean);
      env.LD_LIBRARY_PATH = [libsDir, ...cur.filter((p) => p !== libsDir)].join(':');
    }
  }
  return {
    ...rest,
    executablePath: resolved.path,
    headless: src.headless === false ? false : true,
    args: mergeArgs(extraArgs),
    env,
  };
}

module.exports = { chromeOptions };
