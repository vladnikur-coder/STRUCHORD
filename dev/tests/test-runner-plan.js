#!/usr/bin/env node
'use strict';

/**
 * B-97 — проверки планировщика affected (`planAffectedFromDiff`) и индексатора
 * имён функций/методов/стрелочных функций и CSS-селекторов (`buildCodeIndex`).
 * Работает чисто в памяти (без git, без процессов, без браузера и jsdom).
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  QUICK_PURE, QUICK_JSDOM, QUICK_FILES, STOP_WORDS, planAffectedFromDiff, buildCodeIndex,
  extractCssSelectorTerms, computeTestKinds, listTestCorpus,
} = require('../run-tests.js');

const ROOT = path.resolve(__dirname, '..', '..');
let passed = 0;
let failed = 0;
const failures = [];

function t(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok    ${name}`);
  } catch (err) {
    failed++;
    const msg = (err && err.stack) || String(err);
    failures.push({ name, msg });
    console.log(`  FAIL  ${name}\n        ${String(err.message || err).split('\n')[0]}`);
  }
}

console.log('=== B-97: тесты планировщика affected и индексатора ===');

// --- 1. Состав постоянного quick ---
t('QUICK_FILES: 6 чистых Node + 5 jsdom = 11 фиксированных файлов, все существуют, без жёсткой версии 0.909', () => {
  assert.strictEqual(QUICK_PURE.length, 6, 'должно быть 6 чистых Node тестов');
  assert.strictEqual(QUICK_JSDOM.length, 5, 'должно быть 5 jsdom тестов');
  assert.strictEqual(QUICK_FILES.length, 11);
  assert.strictEqual(new Set(QUICK_FILES).size, 11, 'без дублей в quick');
  for (const rel of QUICK_PURE) {
    assert(!QUICK_JSDOM.includes(rel));
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert(!/require\s*\(\s*['"]jsdom['"]\s*\)/.test(src), `${rel} не должен подключать jsdom`);
    assert(!src.includes('JSD' + 'OM'), `${rel} не должен содержать JSDOM (загрузка всего приложения в jsdom)`);
    assert(!/puppeteer|\.launch\s*\(/.test(src), `${rel} не должен использовать Chromium/puppeteer`);
    assert(/process\.exit\s*\(\s*1\s*\)/.test(src) || /process\.exit\s*\(fail\s*\?\s*1\s*:\s*0\s*\)/.test(src), `${rel} должен честно падать через process.exit(1)`);
  }
  for (const rel of QUICK_JSDOM) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert(/require\s*\(\s*['"]jsdom['"]\s*\)/.test(src), `${rel} должен быть jsdom-тестом`);
    assert(/runScripts\s*:\s*['"]dangerously['"]/.test(src), `${rel} должен исполнять скрипты приложения (runScripts:'dangerously')`);
    assert(!src.includes("'ver 0.909'") && !src.includes('struchord-v909'), `${rel} не должен жёстко зашивать версию 0.909`);
  }
  for (const rel of QUICK_FILES) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert(!src.includes('ver 0.909') && !src.includes('struchord-v909'), `${rel} не должен жёстко проверять версию 0.909/v909`);
  }
});

// --- 2. Индексатор на HTML с ловушками (строка <style>, комментарии, arrow, метод класса) ---
const sampleHtml = [
  '<!DOCTYPE html>',
  '<html><head>',
  '<style>',
  '.b97-alpha-card,',
  '.b97-beta-card {',
  '  border-radius: 7px;',
  '  color: #123456;',
  '}',
  '@media (max-width: 600px) {',
  '  .b97-mobile-panel {',
  '    padding: 4px;',
  '  }',
  '}',
  '</style>',
  '<script>',
  '// В комментарии упоминается <style> и даже fakeTagName — это НЕ тег стилей!',
  'const markupHint = "<style>.trap-selector { color: red; }</style>";',
  'function applyB97ChordAccent(chordName, beatIndex) {',
  '  const stepAmount = computeB97Offset(beatIndex);',
  '  return { chordName, stepAmount };',
  '}',
  'function computeB97Offset(b) {',
  '  return b * 12;',
  '}',
  'const onB97TapButton = (btnId) => {',
  '  const listenerToken = "b97ListenerUniqueToken";',
  '  return btnId + listenerToken;',
  '};',
  'class ShapeTableAdapter {',
  '  selectB97Voicing(shapeId) {',
  '    return this.activeId === shapeId;',
  '  }',
  '}',
  '</script>',
  '<body>',
  '  <div class="b97-alpha-card" id="b97SpecialWidgetX">Привет</div>',
  '</body></html>',
].join('\n');

const sampleLines = sampleHtml.split('\n');
const lineOf = (needle) => sampleLines.findIndex((l) => l.includes(needle)) + 1;

t('buildCodeIndex на HTML: настоящие функции/стрелки/методы, CSS-селекторы, <style> в JS-строке не портит код', () => {
  const idx = buildCodeIndex('STRUCHORD.html', sampleHtml);

  const uFn = idx.findUnitAt(lineOf('const stepAmount = computeB97Offset'));
  assert(uFn, 'строка внутри applyB97ChordAccent должна давать функцию');
  assert.strictEqual(uFn.kind, 'function');
  assert.strictEqual(uFn.name, 'applyB97ChordAccent');

  const uCss = idx.findUnitAt(lineOf('border-radius: 7px'));
  assert(uCss && uCss.kind === 'css', 'строка в <style> должна иметь kind css');
  assert(uCss.name.includes('.b97-alpha-card') && uCss.name.includes('.b97-beta-card'), `селектор должен быть обоих классов: ${uCss.name}`);

  const uMedia = idx.findUnitAt(lineOf('padding: 4px'));
  assert(uMedia && uMedia.kind === 'css', 'строка внутри @media в <style> должна быть CSS');
  assert.strictEqual(uMedia.name, '.b97-mobile-panel', 'для .b97-mobile-panel внутри @media выбирается конкретное правило, а не @media');

  // Строка JS с "<style>.trap-selector..." — снова JS-функция, а не CSS!
  const uAfterTrap = idx.findUnitAt(lineOf('return { chordName, stepAmount }'));
  assert(uAfterTrap && uAfterTrap.kind === 'function' && uAfterTrap.name === 'applyB97ChordAccent',
    'строки после JS-строки с текстом <style> всё равно принадлежат функции');

  const uArrow = idx.findUnitAt(lineOf('const listenerToken ='));
  assert(uArrow && uArrow.name === 'onB97TapButton', `ожидалась стрелочная onB97TapButton, получено ${uArrow && uArrow.name}`);

  const uMethod = idx.findUnitAt(lineOf('return this.activeId === shapeId'));
  assert(uMethod && uMethod.name === 'selectB97Voicing', `ожидался метод selectB97Voicing, получено ${uMethod && uMethod.name}`);

  // Разметка body вне функций и вне <style>: правка маркируется блоком и даёт ближайший id.
  const uBody = idx.findUnitAt(lineOf('Привет'));
  assert(!uBody || uBody.kind !== 'css', 'HTML-разметка <body> не должна считаться CSS');
  assert(idx.findNearestIdAbove(lineOf('Привет'), 10) === 'b97SpecialWidgetX');
});

t('extractCssSelectorTerms: чистые классы/id, без hex-цветов и CSS-свойств', () => {
  const terms = extractCssSelectorTerms('.b97-alpha-card');
  assert(terms.includes('.b97-alpha-card'));
  const all = extractCssSelectorTerms('.foo-x, #barY');
  assert(all.includes('.foo-x') && all.includes('#barY'));
  const none = extractCssSelectorTerms('color: #fff;');
  assert(!none.includes('#fff'), 'hex #fff не должен попадать в термины селектора');
});

// --- 3. Планировщик affected ---
t('affected: всегда включает всё quick-ядро, пустой diff — только quick (с флагами diffEmpty/quickOnlyByEmptyDiff)', () => {
  const corpusSources = {};
  for (const q of QUICK_FILES) corpusSources[q] = '// quick test';
  corpusSources['dev/tests/extra-other.js'] = '// should not be picked';
  const plan = planAffectedFromDiff({ diffByFile: {}, fileContents: {}, corpusSources });
  assert.strictEqual(plan.diffEmpty, true);
  assert.strictEqual(plan.quickOnlyByEmptyDiff, true);
  assert.deepStrictEqual([...plan.runFiles].sort(), [...QUICK_FILES].sort());
  assert.deepStrictEqual(plan.diffOnly, []);
  assert.strictEqual(plan.uncovered.length, 0);
});

t('affected: правка внутри функции ищет тесты по имени этой функции (с границами слова), правка одной функции не тянет чужую', () => {
  const htmlSrc = [
    '<html><head><script>',
    'function uniqueCoreFnAlpha() {',
    '  const readyMarkerValue = 1;',
    '  return readyMarkerValue;',
    '}',
    'function totallyUnrelatedOtherFn() {',
    '  return 42;',
    '}',
    '</script></head></html>',
  ].join('\n');
  const corpusSources = Object.fromEntries(QUICK_FILES.map((q) => [q, '// quick']));
  corpusSources['dev/tests/test-hits-alpha.js'] = 'const w = {}; w.uniqueCoreFnAlpha();';
  corpusSources['dev/tests/test-hits-alpha-substr.js'] = 'const w = {}; superUniqueCoreFnAlphaHelper();';
  corpusSources['dev/tests/test-hits-other.js'] = 'totallyUnrelatedOtherFn();';

  const plan = planAffectedFromDiff({
    diffByFile: { 'STRUCHORD.html': { status: 'modified', exists: true, hunks: [{ start: 3, end: 3, addedLines: ['  const readyMarkerValue = 99;'], removedLines: [] }] } },
    fileContents: { 'STRUCHORD.html': htmlSrc },
    corpusSources,
  });
  const names = plan.diffOnly.map((s) => path.basename(s));
  assert(names.includes('test-hits-alpha.js'), `ожидался test-hits-alpha.js, получено ${names.join(', ')}`);
  assert(!names.includes('test-hits-alpha-substr.js'), 'частичное совпадение слова без границ не должно выбираться');
  assert(!names.includes('test-hits-other.js'), 'тест на чужую функцию не должен попадать');
  assert.strictEqual(plan.uncovered.length, 0);
  assert(Array.isArray(plan.selectedByName['uniqueCoreFnAlpha']));
  assert(plan.selectedByName['uniqueCoreFnAlpha'].includes('dev/tests/test-hits-alpha.js'));
});

t('affected: CSS-правка ищет по селектору (.b97-alpha-card), печатает label CSS', () => {
  const htmlSrc = ['<style>', '.b97-alpha-card {', '  color: red;', '}', '</style>'].join('\n');
  const corpusSources = Object.fromEntries(QUICK_FILES.map((q) => [q, '// quick']));
  corpusSources['dev/tests/test-css-check.js'] = "const el = document.querySelector('.b97-alpha-card');";
  const plan = planAffectedFromDiff({
    diffByFile: { 'STRUCHORD.html': { status: 'modified', exists: true, hunks: [{ start: 3, end: 3, addedLines: ['  color: blue;'], removedLines: ['  color: red;'] }] } },
    fileContents: { 'STRUCHORD.html': htmlSrc },
    corpusSources,
  });
  assert(plan.diffOnly.includes('dev/tests/test-css-check.js'));
  assert(plan.labelDetails.some((d) => d.kind === 'css' && d.label.includes('.b97-alpha-card')));
});

t('affected: UNCOVERED на правку без единого найденного теста (со списком искавшихся терминов и label)', () => {
  const htmlSrc = 'function zqxNeverTestedFnWXYZ() {\n  return "unMatchedTokenQQ987";\n}\n';
  const corpusSources = Object.fromEntries(QUICK_FILES.map((q) => [q, '// quick']));
  const plan = planAffectedFromDiff({
    diffByFile: { 'STRUCHORD.html': { status: 'modified', exists: true, hunks: [{ start: 2, end: 2, addedLines: ['  return "unMatchedTokenQQ987";'] }] } },
    fileContents: { 'STRUCHORD.html': htmlSrc },
    corpusSources,
  });
  assert.strictEqual(plan.uncovered.length, 1);
  assert.strictEqual(plan.uncovered[0].file, 'STRUCHORD.html');
  assert(Array.isArray(plan.uncovered[0].searchedTerms) && plan.uncovered[0].searchedTerms.length > 0);
  assert(plan.labelDetails[0].label.length > 0);
});

t('affected: имена с >25 тестами помечаются в broadTerms (счётчиком), но НИЧЕГО не убирают из выборки', () => {
  const htmlSrc = '<script>\nfunction oneWideFuncB97() {\n  const x = 1;\n  return x;\n}\n</script>\n';
  const corpusSources = Object.fromEntries(QUICK_FILES.map((q) => [q, '// quick']));
  for (let i = 0; i < 30; i++) {
    corpusSources[`dev/tests/t-wide-${i}.js`] = 'oneWideFuncB97();';
  }
  const plan = planAffectedFromDiff({
    diffByFile: { 'STRUCHORD.html': { status: 'modified', exists: true, hunks: [{ start: 3, end: 3, addedLines: ['  const x = 99;'] }] } },
    fileContents: { 'STRUCHORD.html': htmlSrc },
    corpusSources,
  });
  assert.strictEqual(plan.broadTerms.length >= 1, true, 'должен быть хотя бы один широкий термин (>25)');
  const bt = plan.broadTerms.find((b) => b.term === 'oneWideFuncB97');
  assert(bt && bt.count === 30, 'широкий термин oneWideFuncB97 должен иметь count=30');
  assert.strictEqual(plan.diffOnly.length, 30, 'все 30 тестов должны остаться в выборке — ничего не вырезается молча');
});

t('affected: изменённые тестовые файлы идут целиком; документация и .gitignore не создают UNCOVERED; удалённые не запускаются', () => {
  const corpusSources = Object.fromEntries(QUICK_FILES.map((q) => [q, '// quick']));
  corpusSources['dev/tests/test-edit-me.js'] = 'one tiny test';
  const plan = planAffectedFromDiff({
    diffByFile: {
      'dev/tests/test-edit-me.js': { status: 'modified', exists: true, hunks: [{ start: 1, end: 1, addedLines: ['one tiny test!'] }] },
      'dev/tests/new-test-not-in-corpus-yet.js': { status: 'untracked', exists: true, hunks: [{ start: 1, end: 1, addedLines: ['x'] }] },
      'README.md': { status: 'modified', exists: true, hunks: [{ start: 5, end: 5, addedLines: ['Текст изменён'] }] },
      'ROADMAP.md': { status: 'modified', exists: true, hunks: [{ start: 40, end: 40, addedLines: ['Очередь'] }] },
      'dev/specs/b97-test-runner.md': { status: 'modified', exists: true, hunks: [{ start: 3, end: 3, addedLines: ['Спека'] }] },
      '.gitignore': { status: 'modified', exists: true, hunks: [{ start: 1, end: 1, addedLines: ['foo/'] }] },
      'dev/tests/deleted-old.js': { status: 'deleted', exists: false, hunks: [] },
    },
    fileContents: {
      'dev/tests/test-edit-me.js': 'one tiny test!\n',
      'dev/tests/new-test-not-in-corpus-yet.js': 'x\n',
      'README.md': 'Текст изменён',
      'ROADMAP.md': 'Очередь',
      'dev/specs/b97-test-runner.md': 'Спека',
      '.gitignore': 'foo/',
    },
    corpusSources: { ...corpusSources, 'dev/tests/new-test-not-in-corpus-yet.js': 'x' },
  });
  assert(plan.diffOnly.includes('dev/tests/test-edit-me.js'));
  assert(plan.diffOnly.includes('dev/tests/new-test-not-in-corpus-yet.js'));
  assert(!plan.runFiles.includes('dev/tests/deleted-old.js'));
  assert.deepStrictEqual(plan.deletedFiles, ['dev/tests/deleted-old.js']);
  assert.strictEqual(plan.uncovered.length, 0, 'документация и изменённые тестовые файлы не должны давать UNCOVERED');
  for (const f of ['README.md', 'ROADMAP.md', 'dev/specs/b97-test-runner.md', '.gitignore']) {
    assert(plan.nonCodeChanges.includes(f), `${f} должен быть отнесён к nonCodeChanges`);
  }
});

t('affected: правки самого раннера (run-tests.js, run-tests.sh, test.sh, package.json) идут на dev/tests/test-runner-*.js', () => {
  const corpusSources = Object.fromEntries(QUICK_FILES.map((q) => [q, '// quick']));
  corpusSources['dev/tests/test-runner-plan.js'] = 'self test';
  corpusSources['dev/tests/b122-something-browser.js'] = 'mentions run-tests.sh in comment';
  const plan = planAffectedFromDiff({
    diffByFile: {
      'dev/run-tests.js': { status: 'modified', exists: true, hunks: [{ start: 10, end: 10, addedLines: ['const x = 1;'] }] },
      'dev/run-tests.sh': { status: 'modified', exists: true, hunks: [{ start: 10, end: 10, addedLines: ['echo ok'] }] },
      'dev/test.sh': { status: 'modified', exists: true, hunks: [{ start: 5, end: 5, addedLines: ['echo'] }] },
      'package.json': { status: 'modified', exists: true, hunks: [{ start: 7, end: 7, addedLines: ['"test": "bash dev/test.sh"'] }] },
    },
    fileContents: {
      'dev/run-tests.js': 'const x = 1;\n',
      'dev/run-tests.sh': 'echo ok\n',
      'dev/test.sh': 'echo\n',
      'package.json': '{"scripts": {"test": "bash dev/test.sh"}}',
    },
    corpusSources,
  });
  assert(plan.diffOnly.includes('dev/tests/test-runner-plan.js'));
  assert(!plan.diffOnly.includes('dev/tests/b122-something-browser.js'), 'посторонний тест со словом run-tests.sh в комментарии не должен выбираться по правке package.json');
  assert.strictEqual(plan.uncovered.length, 0);
});

t('Отдельные .js файлы тоже разбираются по функциям (buildCodeIndex на обычном .js)', () => {
  const js = 'function handleKeyboardSamplePlay(note, vel) {\n  const resultGain = note * vel;\n  return resultGain;\n}\n';
  const idx = buildCodeIndex('keyboard-audio.js', js);
  const u = idx.findUnitAt(2);
  assert(u && u.kind === 'function' && u.name === 'handleKeyboardSamplePlay');
});

t('STRUCHORD_BENCH_OUT: ни один файл в dev/tests/*.js не ссылается на папку dev/bench/results в исполняемом коде без учёта STRUCHORD_BENCH_OUT', () => {
  const dir = path.join(ROOT, 'dev', 'tests');
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.js') && fs.statSync(path.join(dir, n)).isFile());
  for (const n of names) {
    const src = fs.readFileSync(path.join(dir, n), 'utf8');
    let hasCodePath = false;
    for (const line of src.split('\n')) {
      const ls = line.trim();
      if (ls.startsWith('//') || ls.startsWith('*')) continue;
      if (/['"]bench['"]\s*,\s*['"]results['"]/.test(line) || line.includes("'../bench/results'") || line.includes('dev/' + 'bench' + '/results')) {
        hasCodePath = true;
        break;
      }
    }
    if (hasCodePath) {
      assert(src.includes('STRUCHORD_BENCH_OUT'),
        `${n}: использует папку dev/bench/results, но не проверяет process.env.STRUCHORD_BENCH_OUT — прогон раннера должен писать в .test-results/bench/`);
    }
  }
  // Проверяем 30 исходных тестов, у которых объявление OUT/OUT_DIR указывало на dev/bench/results:
  // ровно 30 объявлений, и в каждом присутствует (process.env.STRUCHORD_BENCH_OUT || ...), сохраняющий старый путь.
  const benchDeclFiles = [];
  for (const n of names) {
    const src = fs.readFileSync(path.join(dir, n), 'utf8');
    const m = src.match(/const\s+(?:OUT_DIR|OUT)\s*=\s*[^;]*(?:bench['"]\s*,\s*['"]results|\.\.\/bench\/results)[^;]*;/);
    if (m) benchDeclFiles.push({ n, decl: m[0] });
  }
  assert.strictEqual(benchDeclFiles.length, 30, `ожидается ровно 30 объявлений OUT/OUT_DIR в dev/bench/results, найдено ${benchDeclFiles.length}`);
  for (const { n, decl } of benchDeclFiles) {
    assert(decl.includes('process.env.STRUCHORD_BENCH_OUT ||') && decl.includes('STRUCHORD_BENCH_OUT'), `${n}: в OUT/OUT_DIR нет process.env.STRUCHORD_BENCH_OUT ||: ${decl}`);
  }
});

t('Путь к браузеру: тесты со @sparticuz/chromium не передают в executablePath Linux-бинарь в обход env раннера', () => {
  const dir = path.join(ROOT, 'dev', 'tests');
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.js'));
  const directWithoutEnv = /\bexecutablePath\s*:\s*await\s+(?:sparticuz|chromium)\.executablePath\s*\(|\b(?:const|let|var)\s+executablePath\s*=\s*await\s+(?:sparticuz|chromium)\.executablePath\s*\(/;
  const offenders = [];
  for (const n of names) {
    const src = fs.readFileSync(path.join(dir, n), 'utf8');
    if (!src.includes('@sparticuz/chromium')) continue;
    for (const line of src.split('\n')) {
      const ls = line.trim();
      if (ls.startsWith('//') || ls.startsWith('*')) continue;
      if (directWithoutEnv.test(line)) offenders.push(n + ': ' + ls.slice(0, 120));
    }
  }
  assert.deepStrictEqual(offenders, [], 'executablePath из @sparticuz/chromium без process.env.PUPPETEER_EXECUTABLE_PATH (на macOS это Linux ELF): ' + offenders.join('; '));
});

console.log(`\nИтого test-runner-plan: ${passed} ok, ${failed} FAIL`);
if (failed) process.exit(1);
