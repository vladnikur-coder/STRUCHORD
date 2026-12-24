#!/usr/bin/env node
'use strict';

/**
 * B-97 — проверки контракта раннера:
 *  - разбор флагов и режимов (по умолчанию движок — affected, обёртки проверяются интеграционно);
 *  - INFRA строго про запуск Chromium; таймаут, AssertionError и ненайденный элемент — FAIL;
 *  - коды выхода: 0 — только полностью чистый прогон; 2 — FLAKY/INFRA без FAIL; 1 — FAIL/UNCOVERED/прерывание;
 *  - схема result.json для принятия базы (uncommitted строго false, mode=full, exitCode=0, без FLAKY/INFRA/FAIL);
 *  - набор full — плоский список dev/tests/*.js (без подпапки helpers и внешних файлов корня).
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  parseCliArgs, classifyChildOutcome, isChromiumLaunchError, computeOutcome,
  validateResultShapeForBase, listTestCorpus, computeTestKinds, DEFAULT_TIMEOUT_MS,
  QUICK_FILES, resolveBaseBranch, checkTestDependencies,
} = require('../run-tests.js');

const ROOT = path.resolve(__dirname, '..', '..');
let passed = 0;
let failed = 0;

function t(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok    ${name}`);
  } catch (err) {
    failed++;
    console.log(`  FAIL  ${name}\n        ${(err && err.message) || err}`);
  }
}

function expectThrow(fn) {
  let threw = false;
  try { fn(); } catch (_) { threw = true; }
  assert(threw, 'ожидалось исключение, но его не было');
}

console.log('=== B-97: контракт раннера (режимы, INFRA/FAIL, коды выхода, result.json, корпус) ===');

t('Разбор аргументов: режимы quick/affected/full, --base, --jobs, --timeout, --only, --accept-uncovered, --accept-result', () => {
  const p1 = parseCliArgs(['quick']);
  assert.strictEqual(p1.mode, 'quick');
  const p2 = parseCliArgs(['affected', '--base', 'HEAD~2', '--jobs', '3', '--timeout', '5']);
  assert.strictEqual(p2.mode, 'affected');
  assert.strictEqual(p2.baseRef, 'HEAD~2');
  assert.strictEqual(p2.jobs, 3);
  assert.strictEqual(p2.timeoutMs, 5000);

  const p3 = parseCliArgs(['full', '--only', 'a-one.js', 'b-two.js', '--only=c-third.js']);
  assert.strictEqual(p3.mode, 'full');
  assert.deepStrictEqual(p3.only, ['a-one.js', 'b-two.js', 'c-third.js']);

  const p4 = parseCliArgs(['affected', '--accept-uncovered', '--accept-result', 'result.json']);
  assert.strictEqual(p4.acceptUncovered, true);
  assert.strictEqual(p4.acceptResultPath, 'result.json');

  const pDef = parseCliArgs([]);
  assert.strictEqual(pDef.mode, 'affected');
  assert.strictEqual(DEFAULT_TIMEOUT_MS, 120000, 'таймаут по умолчанию 120 секунд');

  expectThrow(() => parseCliArgs(['quick', 'full']));
  expectThrow(() => parseCliArgs(['--jobs', '0']));
  expectThrow(() => parseCliArgs(['--timeout', '-3']));
  expectThrow(() => parseCliArgs(['--unknown-flag']));
  expectThrow(() => parseCliArgs(['--only']));
  assert.strictEqual(parseCliArgs(['--doctor']).doctor, true, 'флаг --doctor должен разбираться');

  const pb = parseCliArgs(['--accept-result', 'result.json', '--base-branch', 'owner/base-branch']);
  assert.strictEqual(pb.baseBranch, 'owner/base-branch', '--base-branch должен задавать ветку базы');
  expectThrow(() => parseCliArgs(['--base-branch']));
  expectThrow(() => parseCliArgs(['--base-branch=']));
});

t('INFRA строго про запуск Chromium; таймаут, AssertionError и ненайденный элемент — всегда FAIL', () => {
  // (1) Chromium не найден — в куче браузерного теста реальный сбой запуска:
  assert.strictEqual(classifyChildOutcome({ isBrowser: true, code: 1, signal: null, timedOut: false, timeoutMs: 120000, output: 'Error: Could not find Chrome (ver. 123). Browser is required!' }).status, 'INFRA');
  // (2) Chromium не запустился:
  assert.strictEqual(classifyChildOutcome({ isBrowser: true, code: 1, signal: null, timedOut: false, timeoutMs: 120000, output: 'Error: Failed to launch the browser process! spawn /usr/bin/chromium ENOENT' }).status, 'INFRA');
  assert.strictEqual(isChromiumLaunchError('error while loading shared libraries: libnss3.so: cannot open shared object file: No such file or directory'), true);
  // Не браузерный тест с теми же словами — не INFRA:
  assert.strictEqual(classifyChildOutcome({ isBrowser: false, code: 1, signal: null, timedOut: false, timeoutMs: 120000, output: 'Error: Could not find Chrome' }).status, 'FAIL');

  // AssertionError в браузерном тесте — НЕ INFRA:
  const assertFail = classifyChildOutcome({ isBrowser: true, code: 1, signal: null, timedOut: false, timeoutMs: 120000, output: 'AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n  2 !== 3' });
  assert.strictEqual(assertFail.status, 'FAIL');

  // Ненайденный элемент DOM в браузерном тесте — НЕ INFRA:
  const nullEl = classifyChildOutcome({ isBrowser: true, code: 1, signal: null, timedOut: false, timeoutMs: 120000, output: "TypeError: Cannot read properties of null (reading 'click') at #myMissingButton" });
  assert.strictEqual(nullEl.status, 'FAIL');

  // Таймаут — ВСЕГДА FAIL, даже если в логе есть слова про запуск браузера:
  const to = classifyChildOutcome({ isBrowser: true, code: null, signal: 'SIGKILL', timedOut: true, timeoutMs: 120000, output: 'Puppeteer launch... Failed to launch the browser process (timeout)' });
  assert.strictEqual(to.status, 'FAIL');
  assert(to.reason.includes('Таймаут'));
});

t('Коды выхода: 0 — ТОЛЬКО чистый прогон; FLAKY/INFRA без FAIL -> 2; FAIL/UNCOVERED/прерывание -> 1', () => {
  const clean = [{ file: 'a', status: 'PASS', started: true }, { file: 'b', status: 'PASS', started: true }];
  const r0 = computeOutcome({ statuses: clean });
  assert.strictEqual(r0.exitCode, 0);
  assert.strictEqual(r0.ok, true);
  assert.strictEqual(r0.counts.selected, 2);
  assert.strictEqual(r0.counts.passed, 2);
  // Сумма категорий сходится с selected:
  const c = r0.counts;
  assert.strictEqual(c.passed + c.failed + c.flaky + c.infra + c.skipped, c.selected);

  const rFlaky = computeOutcome({ statuses: [{ file: 'a', status: 'FLAKY', started: true }] });
  assert.strictEqual(rFlaky.exitCode, 2);
  assert.strictEqual(rFlaky.ok, false);

  const rInfra = computeOutcome({ statuses: [{ file: 'b', status: 'INFRA', started: false }] });
  assert.strictEqual(rInfra.exitCode, 2);
  assert.strictEqual(rInfra.counts.started, 0);

  // FLAKY + FAIL -> 1 (не 2):
  const rBoth = computeOutcome({ statuses: [{ file: 'a', status: 'FLAKY', started: true }, { file: 'b', status: 'FAIL', started: true }] });
  assert.strictEqual(rBoth.exitCode, 1);

  // UNCOVERED -> 1 и база не двигается, пока не передан acceptUncovered:
  const uc = [{ file: 'STRUCHORD.html', label: 'Функция x' }];
  const rUc = computeOutcome({ statuses: clean, uncovered: uc, acceptUncovered: false });
  assert.strictEqual(rUc.exitCode, 1);
  assert.strictEqual(rUc.uncovered.length, 1);
  assert.strictEqual(rUc.acceptedUncovered.length, 0);

  const rUcOk = computeOutcome({ statuses: clean, uncovered: uc, acceptUncovered: true });
  assert.strictEqual(rUcOk.exitCode, 0, 'принятый явно --accept-uncovered список не даёт exit 1');
  assert.strictEqual(rUcOk.acceptedUncovered.length, 1);

  // Прерывание — 1 даже без упавших:
  const rInt = computeOutcome({ statuses: clean, interrupted: true });
  assert.strictEqual(rInt.exitCode, 1);
});

t('validateResultShapeForBase: строго mode=full, uncommitted=false, чистые счётчики и exitCode 0, валидный commit', () => {
  const good = {
    mode: 'full', uncommitted: false, exitCode: 0, ok: true, clean: true, commit: '1234567890abcdef1234567890abcdef12345678',
    counts: { selected: 3, started: 3, passed: 3, failed: 0, flaky: 0, infra: 0, skipped: 0 },
    failed: [], flaky: [], infra: [], uncovered: [],
  };
  assert.strictEqual(validateResultShapeForBase(good).ok, true);

  const badVariants = [
    { ...good, uncommitted: true },
    { ...good, uncommitted: undefined },
    { ...good, mode: 'affected' },
    { ...good, mode: 'quick' },
    { ...good, exitCode: 2, ok: false, clean: false, counts: { ...good.counts, flaky: 1 } },
    { ...good, counts: { ...good.counts, failed: 1 } },
    { ...good, failed: [{ file: 'x' }] },
    { ...good, flaky: [{ file: 'x' }] },
    { ...good, commit: 'HEAD' },
  ];
  for (const b of badVariants) {
    assert.strictEqual(validateResultShapeForBase(b).ok, false, `ожидалось отклонение для ${JSON.stringify(b).slice(0, 80)}`);
  }
  // Ветка базы не зашита константой: явная настройка и STRUCHORD_BASE_BRANCH переопределяют её.
  assert.strictEqual(typeof resolveBaseBranch, 'function');
  assert.deepStrictEqual(resolveBaseBranch(ROOT, { baseBranch: 'owner/custom-branch' }), { ok: true, branch: 'owner/custom-branch', source: 'option' });
  assert.strictEqual(resolveBaseBranch(ROOT, { baseBranch: 'HEAD' }).ok, false, '«HEAD» (detached) не должен приниматься как ветка');
  const savedEnvBranch = process.env.STRUCHORD_BASE_BRANCH;
  try {
    process.env.STRUCHORD_BASE_BRANCH = 'owner/env-branch';
    assert.strictEqual(resolveBaseBranch(ROOT).branch, 'owner/env-branch');
    assert.strictEqual(resolveBaseBranch(ROOT, { baseBranch: 'owner/explicit-branch' }).branch, 'owner/explicit-branch');
    process.env.STRUCHORD_BASE_BRANCH = 'HEAD';
    assert.strictEqual(resolveBaseBranch(ROOT).ok, false, 'STRUCHORD_BASE_BRANCH=HEAD тоже отклоняется');
  } finally {
    if (savedEnvBranch === undefined) delete process.env.STRUCHORD_BASE_BRANCH;
    else process.env.STRUCHORD_BASE_BRANCH = savedEnvBranch;
  }
});

t('Корпус full — ровно плоские файлы dev/tests/*.js (не подпапки и не корень репо), quick входит в корпус целиком', () => {
  const expected = fs.readdirSync(path.join(ROOT, 'dev', 'tests'))
    .filter((n) => n.endsWith('.js') && fs.statSync(path.join(ROOT, 'dev', 'tests', n)).isFile())
    .map((n) => `dev/tests/${n}`)
    .sort();
  const list = listTestCorpus(ROOT);
  assert.deepStrictEqual(list, expected);
  assert(list.every((r) => /^dev\/tests\/[^/]+\.js$/.test(r)), 'только плоские файлы');
  assert(!list.includes('dev/tests/helpers/export-oracle.js'));
  for (const q of QUICK_FILES) assert(list.includes(q), `quick-файл ${q} должен входить в full`);
});

t('Классификация браузерных по тексту кода: .launch( и транзитивные обёртки child_process; наши test-runner-* — не браузерные', () => {
  const kinds = computeTestKinds(ROOT);
  assert.strictEqual(kinds.get('dev/tests/b39-auto-controls-0762.js').browser, true,
    'b39-auto-controls-0762.js должен быть признан браузерным по запуску браузерных детей');
  for (const selfTest of listTestCorpus(ROOT).filter((r) => /^dev\/tests\/test-runner-[^/]*\.js$/.test(r))) {
    assert.strictEqual(kinds.get(selfTest).browser, false, `${selfTest} НЕ должен требовать браузер`);
    assert(!selfTest.includes('launch'), 'самотесты не должны содержать маркер запуска браузера');
  }
  for (const rel of QUICK_FILES) {
    assert.strictEqual(kinds.get(rel).browser, false, `quick-файл ${rel} не должен быть браузерным`);
  }
});

t('Маркеры запуска браузера: Executable doesn\'t exist / spawn ENOENT — INFRA, файловый ENOENT приложения — FAIL', () => {
  assert(isChromiumLaunchError("Error: Executable doesn't exist at /cache/chrome-linux/chrome"), "puppeteer 'Executable doesn't exist' должно ловиться");
  assert(isChromiumLaunchError("Error: Failed to launch the browser process! spawn /usr/bin/chromium ENOENT"), 'spawn chromium ENOENT должен ловиться');
  assert(!isChromiumLaunchError("Error: ENOENT: no such file or directory, open 'uploads/song.struchord'"), 'обычная ошибка открытия файла в тесте не должна считаться сбоем браузера');
});

t('checkTestDependencies: находит недостающие пакеты тестов в node_modules через .resolve, не исполняя их код', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b97-contract-deps-'));
  try {
    fs.mkdirSync(path.join(dir, 'dev', 'tests'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', dependencies: { jsdom: '^20.0.0' } }));
    fs.writeFileSync(path.join(dir, 'dev', 'tests', 'use-jsdom.js'), "const { JSDOM } = require('jsdom');\n");
    fs.writeFileSync(path.join(dir, 'dev', 'tests', 'use-midi.js'), "const mf = require('midi-file');\n");
    fs.writeFileSync(path.join(dir, 'dev', 'tests', 'pure-node.js'), "const assert = require('assert');\n");
    const files = ['dev/tests/use-jsdom.js', 'dev/tests/use-midi.js', 'dev/tests/pure-node.js'];

    // 1) node_modules нет совсем — jsdom и midi-file отмечены как недостающие, чистый node-файл не требует пакетов.
    const d1 = checkTestDependencies(dir, files, { names: ['jsdom', 'midi-file'] });
    assert.strictEqual(d1.ok, false);
    assert.deepStrictEqual(d1.missing.map((m) => m.name), ['jsdom', 'midi-file']);
    assert.deepStrictEqual(d1.missing.find((m) => m.name === 'jsdom').files, ['dev/tests/use-jsdom.js']);
    assert.deepStrictEqual(d1.missing.find((m) => m.name === 'midi-file').files, ['dev/tests/use-midi.js']);

    // 2) Подкладываем jsdom с бросающим index.js: resolve должен найти пакет по package.json и НЕ исполнить index.js!
    const nmJsdom = path.join(dir, 'node_modules', 'jsdom');
    fs.mkdirSync(nmJsdom, { recursive: true });
    fs.writeFileSync(path.join(nmJsdom, 'package.json'), JSON.stringify({ name: 'jsdom', version: '0.0.0', main: 'index.js' }));
    fs.writeFileSync(path.join(nmJsdom, 'index.js'), "throw new Error('PACKAGE CODE MUST NOT BE EXECUTED BY PREFLIGHT');\n");

    const d2 = checkTestDependencies(dir, files, { names: ['jsdom', 'midi-file'] });
    assert.strictEqual(d2.ok, false);
    assert.deepStrictEqual(d2.missing.map((m) => m.name), ['midi-file'], 'после появления jsdom не хватает только midi-file');

    // 3) Подкладываем и midi-file — теперь для выбранных файлов всё найдено.
    const nmMidi = path.join(dir, 'node_modules', 'midi-file');
    fs.mkdirSync(nmMidi, { recursive: true });
    fs.writeFileSync(path.join(nmMidi, 'package.json'), JSON.stringify({ name: 'midi-file', version: '0.0.0', main: 'index.js' }));
    fs.writeFileSync(path.join(nmMidi, 'index.js'), "module.exports = {};\n");
    const d3 = checkTestDependencies(dir, files, { names: ['jsdom', 'midi-file'] });
    assert.strictEqual(d3.ok, true, 'когда все нужные пакеты в node_modules есть — ok: true');
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  }
});

console.log(`\nИтого test-runner-contract: ${passed} ok, ${failed} FAIL`);
if (failed) process.exit(1);
