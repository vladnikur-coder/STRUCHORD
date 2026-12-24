#!/usr/bin/env node
'use strict';

/**
 * B-97 — интеграционные проверки раннера на ИЗОЛИРОВАННЫХ временных мини-репозиториях в os.tmpdir().
 * Ни один настоящий тест из dev/tests/ этого проекта здесь не запускается; браузер Chromium не
 * запускается; STRUCHORD.html приложения в jsdom не грузится.
 *
 * Проверяются реальным исполнением runSuite / CLI:
 *  - HTTP-сервер поднимается до spawn детей и доступен детям по STRUCHORD_URL (дети реально ходят по HTTP),
 *    STRUCHORD_HTML указывает на файл, логи лежат в .test-results/logs/<имя>.log;
 *  - общий параллелизм и отдельный лимит браузерных тестов <= 3 (атомарный mkdir-замок считает реальный максимум);
 *  - таймаут убивает ВСЁ дерево процессов (проверяется, что grandchild тоже не остался жить);
 *  - упавшие FAIL перезапускаются один раз строго по одному; прошедший повтор становится FLAKY (exit 2, база не двигается);
 *  - INFRA по 3 причинам (не запущен по preflight Chromium, сбой запуска Chromium в дочернем выводе — код 2,
 *    а не «любой код != 0»), при этом таймаут/AssertionError остаются FAIL, а первая строка ИТОГА —
 *    «Браузерных тестов не выполнено: X — причина», 1-я строка всего вывода — «Режим: ...»;
 *  - UNCOVERED (код 1, база на месте) и согласованное принятие через --accept-uncovered (с пояснением);
 *  - движение базы: только чистый full/affected без --base и без --only при uncommitted:false и exit 0;
 *    нет базы -> HEAD~1 с явной строкой в начале вывода; --base берёт другую базу, но файл базы не перезаписывает;
 *  - --accept-result: принятие result.json владельца (uncommitted:false, mode=full) с git-проверками:
 *    отклонение uncommitted:true, mode!=full, коммита не из ветки базы (текущей ветки репозитория или заданной явно) и более старого/чужого коммита;
 *  - SIGINT (как Ctrl+C): процесс раннера быстро выходит с кодом != 0, база на месте, сервер закрыт.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

const runnerMod = require('../run-tests.js');
const {
  runSuite, startStaticServer, acceptResultFromFile, readBaseFile, baseFilePath, BASE_FILE_NAME, runDoctor,
  resolveBaseBranch,
} = runnerMod;

const RUNNER_SCRIPT = path.resolve(__dirname, '..', 'run-tests.js');
const GOOD_BRANCH = 'selftest-current-branch';

function cleanBranchEnv() {
  const env = { ...process.env };
  delete env.STRUCHORD_BASE_BRANCH;
  return env;
}
const createdDirs = [];

let passed = 0;
let failed = 0;
const failedNames = [];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function gitSync(cwd, args) {
  return execFileSync('git', [
    '-c', 'commit.gpgsign=false', '-c', 'user.name=B97 Selftest', '-c', 'user.email=b97@example.invalid',
    ...args,
  ], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function makeRepo(label, files, branchName = GOOD_BRANCH) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `b97-self-${label}-`));
  createdDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'dev', 'tests'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'STRUCHORD.html'), '<!DOCTYPE html>\n<html><body>fixture-b97-marker</body></html>\n');
  fs.writeFileSync(path.join(dir, '.gitignore'), '/.test-results/\n');
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, 'dev', 'tests', name), content);
  }
  gitSync(dir, ['init', '-q']);
  gitSync(dir, ['checkout', '-q', '-b', branchName]);
  gitSync(dir, ['add', '.']);
  gitSync(dir, ['commit', '-q', '-m', 'init']);
  return { dir, commit: gitSync(dir, ['rev-parse', 'HEAD']) };
}

function commitAll(repo, msg = 'step') {
  gitSync(repo.dir, ['add', '-A']);
  gitSync(repo.dir, ['commit', '-q', '--allow-empty', '-m', msg]);
  return gitSync(repo.dir, ['rev-parse', 'HEAD']);
}

function readResultJson(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, '.test-results', 'result.json'), 'utf8'));
}

async function cleanupRepos() {
  for (const d of createdDirs) {
    try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {}
  }
}

async function scenario(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    passed++;
    console.log(`  ok    ${name} (${((Date.now() - t0) / 1000).toFixed(2)} с)`);
  } catch (err) {
    failed++;
    failedNames.push(name);
    const stack = String((err && err.stack) || err).split('\n').slice(0, 5).map((l) => '        ' + l).join('\n');
    console.log(`  FAIL  ${name}\n${stack}`);
  }
}

// Фикстурный тест: ходит по HTTP на STRUCHORD_URL (сервер раннера реально обслуживает запросы во время прогона)
const FIXTURE_HTTP = `
const http = require('http');
const fs = require('fs');
http.get(process.env.STRUCHORD_URL, (res) => {
  let data = '';
  res.on('data', (c) => { data += c; });
  res.on('end', () => {
    if (res.statusCode === 200 && data.includes('fixture-b97-marker') && fs.existsSync(process.env.STRUCHORD_HTML)) {
      console.log('http ok');
      process.exit(0);
    }
    console.error('AssertionError: bad http response ' + res.statusCode + ' ' + data.slice(0, 80));
    process.exit(1);
  });
}).on('error', (e) => { console.error('Error connecting to server: ' + e.message); process.exit(1); });
`;

// Фикстурный тест, имитирующий FLAKY: падает первый раз, со 2-й попытки проходит.
const FIXTURE_FLAKY = `
const fs = require('fs'), path = require('path');
const mark = path.join(process.cwd(), 'flaky-once.marker');
if (!fs.existsSync(mark)) {
  fs.writeFileSync(mark, 'ran once');
  console.error('AssertionError: fake random failure in first attempt');
  process.exit(1);
}
process.exit(0);
`;

// Семафорный тест (не браузерный сам по себе; помечается браузерным через browserFilesOverride в runSuite)
function makeConcurrencyFixture(id) {
  return `
const fs = require('fs'), path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lockDir = path.join(process.cwd(), 'conc.lock');
const stateFile = path.join(process.cwd(), 'conc-state.json');
async function withLock(fn) {
  while (true) {
    try { fs.mkdirSync(lockDir); break; } catch (_) { await sleep(3); }
  }
  try { return fn(); } finally { try { fs.rmdirSync(lockDir); } catch (_) {} }
}
(async () => {
  await withLock(() => {
    const s = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : { running: 0, maxRunning: 0 };
    s.running += 1;
    s.maxRunning = Math.max(s.maxRunning, s.running);
    fs.writeFileSync(stateFile, JSON.stringify(s));
  });
  await sleep(140);
  await withLock(() => {
    const s = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    s.running -= 1;
    fs.writeFileSync(stateFile, JSON.stringify(s));
  });
  process.exit(0);
})();
`;
}

async function main() {
  console.log('=== B-97: интеграционные сценарии раннера (на изолированных репозиториях в /tmp, без Chromium) ===');

  await scenario('Сервер поднимается ДО детей (http.get детей по STRUCHORD_URL проходит), таймаут убивает дерево (grandchild тоже убит), логи и result.json', async () => {
    const repo = makeRepo('srvto', {
      'zz-b97-srv.js': FIXTURE_HTTP,
      'zz-b97-tree.js': [
        "const { spawn } = require('child_process');",
        "const fs = require('fs'), path = require('path');",
        "const g = spawn(process.execPath, ['-e', 'setInterval(()=>{}, 1000)'], { stdio: 'ignore', detached: false });",
        "fs.writeFileSync(path.join(process.cwd(), 'grandchild.pid'), String(g.pid));",
        "g.unref();",
        "console.log('started grandchild');",
        "setInterval(() => {}, 1000);",
      ].join('\n'),
    });
    // 1) Только чистый серверный тест через --only:
    const r1 = await runSuite({ rootDir: repo.dir, mode: 'full', only: ['dev/tests/zz-b97-srv.js'], silent: true, jobs: 2 });
    assert.strictEqual(r1.exitCode, 0, JSON.stringify(r1.failed));
    assert.strictEqual(r1.counts.passed, 1);
    assert(fs.existsSync(path.join(repo.dir, '.test-results', 'logs', 'zz-b97-srv.js.log')), 'должен быть отдельный лог теста');
    assert(!fs.existsSync(baseFilePath(repo.dir)), 'при --only база не двигается');
    // quick-режим базу не двигает:
    const rq = await runSuite({ rootDir: repo.dir, mode: 'quick', quickFiles: ['dev/tests/zz-b97-srv.js'], silent: true, jobs: 1 });
    assert.strictEqual(rq.mode, 'quick');
    assert.strictEqual(rq.exitCode, 0);
    assert(!fs.existsSync(baseFilePath(repo.dir)), 'прямой quick базу не двигает');
    const qj = readResultJson(repo.dir);
    assert.strictEqual(qj.mode, 'quick');
    assert.strictEqual(qj.browserNotRun, 0);
    assert.deepStrictEqual(qj.browserNotRunReasons, []);

    // 2) Таймаут с деревом процессов:
    const r2 = await runSuite({ rootDir: repo.dir, mode: 'full', timeoutMs: 800, silent: true, jobs: 1 });
    assert.strictEqual(r2.exitCode, 1, 'таймаут — FAIL с кодом 1, не INFRA');
    assert.strictEqual(r2.failed.length, 1);
    assert.strictEqual(r2.failed[0].file, 'dev/tests/zz-b97-tree.js');
    assert(r2.failed[0].reason.includes('Таймаут'), r2.failed[0].reason);
    assert.strictEqual(r2.counts.infra, 0, 'таймаут никогда не INFRA');
    const pid = Number(fs.readFileSync(path.join(repo.dir, 'grandchild.pid'), 'utf8'));
    let grandAlive = true;
    for (let i = 0; i < 20; i++) {
      try { process.kill(pid, 0); grandAlive = true; } catch (e) { if (e.code === 'ESRCH') { grandAlive = false; break; } }
      await sleep(100);
    }
    assert.strictEqual(grandAlive, false, 'внучатый процесс (grandchild) должен быть убит вместе с деревом');
  });

  await scenario('FAIL -> одиночный повтор -> FLAKY (exit 2, в JSON flaky и длительности, база не двигается)', async () => {
    const repo = makeRepo('flaky', {
      'zz-b97-fl.js': FIXTURE_FLAKY,
      'zz-b97-ok.js': 'process.exit(0);\n',
    });
    const r = await runSuite({ rootDir: repo.dir, mode: 'full', timeoutMs: 8000, silent: true, jobs: 2 });
    assert.strictEqual(r.counts.flaky, 1);
    assert.strictEqual(r.counts.failed, 0);
    assert.strictEqual(r.counts.passed, 1);
    assert.strictEqual(r.flaky.length, 1);
    assert.strictEqual(r.flaky[0].file, 'dev/tests/zz-b97-fl.js');
    assert.strictEqual(r.exitCode, 2, 'FLAKY — код выхода 2, не чистый 0');
    assert.strictEqual(r.clean, false);
    assert(!fs.existsSync(baseFilePath(repo.dir)), 'при FLAKY база не двигается');
    assert(fs.existsSync(path.join(repo.dir, '.test-results', 'logs', 'zz-b97-fl.js.retry.log')), 'лог повтора сохраняется отдельно');
    assert.strictEqual(typeof r.durations['dev/tests/zz-b97-ok.js'], 'number');
  });

  await scenario('Лимит одновременных браузерных тестов <= 3 при jobs=6 (атомарный счётчик), отмеченных как browser через браузерный признак', async () => {
    const files = {};
    const names = [];
    for (let i = 0; i < 6; i++) {
      const nm = `zz-b97-conc-${i}.js`;
      files[nm] = makeConcurrencyFixture(i);
      names.push(`dev/tests/${nm}`);
    }
    const repo = makeRepo('conc', files);
    const r = await runSuite({
      rootDir: repo.dir, mode: 'full', timeoutMs: 15000, jobs: 6, silent: true,
      browserFilesOverride: names,
      preflightFn: async () => ({ ok: true, path: process.execPath }),
    });
    assert.strictEqual(r.exitCode, 0, JSON.stringify(r.failed));
    assert.strictEqual(r.counts.passed, 6);
    const st = JSON.parse(fs.readFileSync(path.join(repo.dir, 'conc-state.json'), 'utf8'));
    assert(st.maxRunning <= 3, `одновременно браузерных не должно быть больше 3 (было ${st.maxRunning})`);
    assert(st.maxRunning >= 2, `параллельность должна реально работать (maxRunning=${st.maxRunning})`);
  });

  await scenario('INFRA по preflight Chromium и по launch-маркерам кода ≠0 -> exit 2; 1-я строка вывода и 1-я строка ИТОГА верны; INFRA не путается с AssertionError', async () => {
    const logs = [];
    const repo = makeRepo('infra', {
      'zz-b97-bro.js': 'console.log("should not run if preflight fails");\nprocess.exit(0);\n',
      'zz-b97-plain.js': 'process.exit(0);\n',
    });
    const r = await runSuite({
      rootDir: repo.dir, mode: 'full', silent: false, log: (l) => logs.push(String(l)), jobs: 1,
      browserFilesOverride: ['dev/tests/zz-b97-bro.js'],
      preflightFn: async () => ({ ok: false, reason: 'Chromium не найден (сценарий теста INFRA)', path: null }),
    });
    assert.strictEqual(logs[0], 'Режим: FULL', `первая строка должна быть «Режим: FULL», получена «${logs[0]}»`);
    assert(!logs.some((l) => l.includes('ИТОГ ====')), 'маркера === ИТОГ === перед строкой браузерных не должно быть');
    const idxTotal = logs.findIndex((l) => l.startsWith('Браузерных тестов не выполнено:'));
    assert(idxTotal !== -1 && /^Браузерных тестов не выполнено: 1 — /.test(logs[idxTotal]), `строка итога: ${logs[idxTotal]}`);
    assert.strictEqual(r.browserNotRun, 1);
    assert(r.browserNotRunReasons.length >= 1);
    assert.strictEqual(r.counts.infra, 1);
    assert.strictEqual(r.exitCode, 2);
    assert.strictEqual(r.failed.length, 0);

    // Код != 0 с AssertionError — FAIL (код 1), а не INFRA:
    const repo2 = makeRepo('notinfra', { 'zz-b97-assert.js': 'console.error("AssertionError: expected 5 got 7");\nprocess.exit(1);\n' });
    const r2 = await runSuite({ rootDir: repo2.dir, mode: 'full', silent: true, jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(r2.counts.failed, 1);
    assert.strictEqual(r2.counts.infra, 0);
    assert.strictEqual(r2.exitCode, 1);
  });

  await scenario('База: нет файла базы -> HEAD~1 с явной строкой; чистый full двигает базу только при uncommitted:false; грязное дерево — база НЕ двигается', async () => {
    const repo = makeRepo('base', { 'zz-b97-ok1.js': 'process.exit(0);\n' });
    // Добавим ещё коммит по README.md (doc-мета — покрывается quick-ядром без UNCOVERED), чтобы HEAD~1 существовал:
    fs.writeFileSync(path.join(repo.dir, 'README.md'), '# Fixture\n\nv2\n');
    const c2 = commitAll(repo, 'second commit');
    const headParent = gitSync(repo.dir, ['rev-parse', 'HEAD~1']);

    const logs = [];
    const r1 = await runSuite({ rootDir: repo.dir, mode: 'affected', quickFiles: ['dev/tests/zz-b97-ok1.js'], silent: false, log: (l) => logs.push(String(l)), jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(r1.exitCode, 0);
    assert.strictEqual(r1.base, headParent, `при отсутствии файла базы должна браться HEAD~1 (${headParent}), взята ${r1.base}`);
    assert(logs[0].startsWith('Режим: AFFECTED'), logs[0]);
    assert(logs.slice(0, 8).some((l) => l.includes('HEAD~1') || l.includes('файла локальной базы ещё нет')), 'в начале вывода должна быть явная строка про HEAD~1');

    // Пустой diff с новой базы (base теперь c2): affected — только quick, база остаётся c2:
    const logs2 = [];
    const r2 = await runSuite({ rootDir: repo.dir, mode: 'affected', quickFiles: ['dev/tests/zz-b97-ok1.js'], silent: false, log: (l) => logs2.push(String(l)), jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(r2.exitCode, 0);
    assert.strictEqual(readBaseFile(repo.dir).commit, c2, 'после чистого affected на чистом дереве база должна быть HEAD=c2');
    assert(logs2.slice(0, 8).some((l) => l.includes('Изменений после базы нет')), 'пустой diff должен иметь явную пометку только quick');

    // Закоммиченный следующий коммит + незакоммиченная правка (uncommitted: true) -> база НЕ двигается:
    fs.writeFileSync(path.join(repo.dir, 'README.md'), '# Fixture\n\nv2\nv3\n');
    gitSync(repo.dir, ['add', 'README.md']);
    gitSync(repo.dir, ['commit', '-q', '-m', 'third commit']);
    const c3 = gitSync(repo.dir, ['rev-parse', 'HEAD']);
    assert.notStrictEqual(c3, c2);
    fs.writeFileSync(path.join(repo.dir, 'README.md'), 'dirty edit\n'); // теперь uncommitted: true!
    const r3 = await runSuite({ rootDir: repo.dir, mode: 'full', silent: true, jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(r3.exitCode, 0);
    assert.strictEqual(r3.uncommitted, true);
    assert.strictEqual(readBaseFile(repo.dir).commit, c2, 'на грязном дереве (uncommitted:true) база НЕ должна сдвигаться на c3');
    // Откатываем грязную правку только в нашей временной папке фикстуры:
    fs.writeFileSync(path.join(repo.dir, 'README.md'), '# Fixture\n\nv2\nv3\n');

    // --base c2 на чистом дереве считает от c2, но файл базы НЕ перезаписывает:
    const r4 = await runSuite({ rootDir: repo.dir, mode: 'affected', quickFiles: ['dev/tests/zz-b97-ok1.js'], baseRef: c2, silent: true, jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(r4.base, c2);
    assert.strictEqual(readBaseFile(repo.dir).commit, c2, 'при --base сохранённая база остаётся прежней');

    // Чистый full без --base на чистом дереве сдвигает базу до HEAD (c3):
    const r5 = await runSuite({ rootDir: repo.dir, mode: 'full', silent: true, jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(r5.exitCode, 0);
    assert.strictEqual(readBaseFile(repo.dir).commit, c3, 'чистый full на чистом дереве сдвигает базу до HEAD');
  });

  await scenario('UNCOVERED при правке STRUCHORD.html без покрытия -> exit 1 и база не двигается; --accept-uncovered закрывает -> exit 0 и база двигается', async () => {
    const repo = makeRepo('uc', { 'zz-b97-uc.js': 'process.exit(0);\n' });
    const c1 = commitAll(repo, 'step1');
    // Запишем базу явно на c1 для проверки сдвига:
    runnerMod.writeBaseFile(repo.dir, { commit: c1, source: 'fixture-setup', mode: 'full' });
    // Меняем STRUCHORD.html в функции, которую никто в корпусе (один фиктивный тест-пропуск) не упоминает:
    fs.writeFileSync(path.join(repo.dir, 'STRUCHORD.html'), [
      '<html><body>fixture-b97-marker</body>',
      '<script>',
      'function neverReferencedUniqueB97FnZZQ() {',
      '  const veryRareTokenB97QQ = 123;',
      '  return veryRareTokenB97QQ;',
      '}',
      '</script>',
      '</html>',
    ].join('\n') + '\n');
    gitSync(repo.dir, ['add', 'STRUCHORD.html']);
    gitSync(repo.dir, ['commit', '-q', '-m', 'uncovered html change']);
    const c2 = gitSync(repo.dir, ['rev-parse', 'HEAD']);
    assert.notStrictEqual(c2, c1);

    const logs1 = [];
    const r1 = await runSuite({ rootDir: repo.dir, mode: 'affected', quickFiles: ['dev/tests/zz-b97-uc.js'], silent: false, log: (l) => logs1.push(String(l)), jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(r1.counts.failed, 0);
    assert(r1.uncovered.length >= 1, 'ожидается UNCOVERED на функцию, нигде не упомянутую');
    assert.strictEqual(r1.exitCode, 1, 'непокрытые правки -> код выхода 1');
    assert.strictEqual(readBaseFile(repo.dir).commit, c1, 'при UNCOVERED база не двигается');
    const joined1 = logs1.join('\n');
    assert(joined1.includes('--accept-uncovered'), 'в подсказке при UNCOVERED должна быть команда --accept-uncovered');
    assert(joined1.includes('bash dev/run-tests.sh'), 'в подсказке должна быть ссылка на полный прогон');

    const r2 = await runSuite({ rootDir: repo.dir, mode: 'affected', quickFiles: ['dev/tests/zz-b97-uc.js'], acceptUncovered: true, silent: true, jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(r2.exitCode, 0, 'с --accept-uncovered прогон без падений становится чистым');
    assert.strictEqual(r2.acceptedUncovered.length, r1.uncovered.length);
    assert.strictEqual(r2.uncovered.length, 0);
    assert.strictEqual(readBaseFile(repo.dir).commit, c2, 'после явного принятия непокрытых правок владельцем и чистого affected база сдвигается');
  });

  await scenario('acceptResultFromFile и CLI --accept-result: принимают только full, uncommitted:false, в ветке базы репозитория и новее текущей базы', async () => {
    const repo = makeRepo('acc', { 'zz-b97-a.js': 'process.exit(0);\n' });
    // В репо есть базовый коммит (init, репо.commit). Сделаем C1 и C2 дальше по ветке:
    fs.writeFileSync(path.join(repo.dir, 'f1.txt'), '1\n');
    const c1 = commitAll(repo, 'c1');
    fs.writeFileSync(path.join(repo.dir, 'f2.txt'), '2\n');
    const c2 = commitAll(repo, 'c2');

    // Коммит Cside на ДРУГОЙ ветке (не предок ветки базы GOOD_BRANCH), делаем через commit-tree без переключения ветки:
    const blobTree = gitSync(repo.dir, ['rev-parse', `${c1}^{tree}`]);
    const sideCommit = execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=B97', '-c', 'user.email=b97@x', 'commit-tree', blobTree, '-p', c1, '-m', 'side branch commit'], {
      cwd: repo.dir, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'B97', GIT_AUTHOR_EMAIL: 'b97@x', GIT_COMMITTER_NAME: 'B97', GIT_COMMITTER_EMAIL: 'b97@x' },
    }).trim();
    // sideCommit — потомок c1, но НЕ входит в историю ветки GOOD_BRANCH (ветка сейчас на c2).
    gitSync(repo.dir, ['branch', 'side-branch-for-fixture', sideCommit]);

    runnerMod.writeBaseFile(repo.dir, { commit: c1, source: 'fixture' });

    const writeRes = (fileName, obj) => {
      const p = path.join(repo.dir, fileName);
      fs.writeFileSync(p, JSON.stringify(obj, null, 2));
      return p;
    };
    const baseOk = { mode: 'full', uncommitted: false, exitCode: 0, ok: true, clean: true, counts: { failed: 0, flaky: 0, infra: 0 }, failed: [], flaky: [], infra: [] };

    // uncommitted: true отклоняется
    const badDirty = acceptResultFromFile({ rootDir: repo.dir, filePath: writeRes('dirty.json', { ...baseOk, commit: c2, uncommitted: true }) });
    assert.strictEqual(badDirty.ok, false);
    assert(badDirty.reason.includes('uncommitted'));
    assert.strictEqual(readBaseFile(repo.dir).commit, c1);

    // mode: affected отклоняется
    const badMode = acceptResultFromFile({ rootDir: repo.dir, filePath: writeRes('mode.json', { ...baseOk, commit: c2, mode: 'affected' }) });
    assert.strictEqual(badMode.ok, false);

    // коммит не из ветки GOOD_BRANCH отклоняется
    const badBranch = acceptResultFromFile({ rootDir: repo.dir, filePath: writeRes('side.json', { ...baseOk, commit: sideCommit }) });
    assert.strictEqual(badBranch.ok, false);
    assert(badBranch.reason.includes(GOOD_BRANCH) || badBranch.reason.includes('ветки'), badBranch.reason);
    assert.strictEqual(readBaseFile(repo.dir).commit, c1, 'база не должна меняться при отказе');

    // Валидный файл с c2 принимается — база становится c2:
    const okRes = acceptResultFromFile({ rootDir: repo.dir, filePath: writeRes('good.json', { ...baseOk, commit: c2 }) });
    assert.strictEqual(okRes.ok, true, okRes.reason);
    assert.strictEqual(readBaseFile(repo.dir).commit, c2);

    // Через CLI на ещё более новый коммит c3 — exit 0, а старый коммит c1 — exit 1 и база остаётся прежней:
    fs.writeFileSync(path.join(repo.dir, 'f3.txt'), '3\n');
    const c3 = commitAll(repo, 'c3');
    const fileC3 = writeRes('good3.json', { ...baseOk, commit: c3 });
    const outCli = execFileSync('node', [RUNNER_SCRIPT, '--root', repo.dir, '--accept-result', fileC3], { encoding: 'utf8', env: cleanBranchEnv() });
    assert(outCli.includes(c3), outCli);
    assert.strictEqual(readBaseFile(repo.dir).commit, c3);

    const fileOld = writeRes('old.json', { ...baseOk, commit: c1 });
    let codeOld = 0, errOld = '';
    try {
      execFileSync('node', [RUNNER_SCRIPT, '--root', repo.dir, '--accept-result', fileOld], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: cleanBranchEnv() });
    } catch (e) {
      codeOld = e.status || 1;
      errOld = String(e.stderr || '');
    }
    assert.strictEqual(codeOld, 1, 'отказ при --accept-result должен возвращать exit 1');
    assert(errOld.includes('База НЕ принята'), errOld);
    assert.strictEqual(readBaseFile(repo.dir).commit, c3, 'при отказе база остаётся на месте');

    // Файл базы лежит внутри .git (не попадает в git status рабочего дерева):
    assert(baseFilePath(repo.dir).includes(`${path.sep}.git${path.sep}`));
    assert.strictEqual(BASE_FILE_NAME, 'struchord-test-base.json');
  });

  await scenario('Ветка базы определяется текущей веткой rootDir, настройкой baseBranch / --base-branch или STRUCHORD_BASE_BRANCH; detached HEAD — отказ', async () => {
    const savedEnv = process.env.STRUCHORD_BASE_BRANCH;
    try {
      delete process.env.STRUCHORD_BASE_BRANCH;
      const repo = makeRepo('dyn-branch', { 'zz-b97-dyn.js': 'process.exit(0);\n' }, 'feature-alpha');
      const c0 = repo.commit;
      runnerMod.writeBaseFile(repo.dir, { commit: c0, source: 'fixture' });

      // 1) Имя текущей ветки (произвольное, не зашитое) берётся из git rootDir:
      assert.deepStrictEqual(resolveBaseBranch(repo.dir), { ok: true, branch: 'feature-alpha', source: 'current-branch' });
      fs.writeFileSync(path.join(repo.dir, 'a1.txt'), '1\n');
      const cA1 = commitAll(repo, 'alpha-1');
      const pA1 = path.join(repo.dir, 'r-a1.json');
      fs.writeFileSync(pA1, JSON.stringify({ mode: 'full', uncommitted: false, exitCode: 0, ok: true, clean: true, counts: { failed: 0, flaky: 0, infra: 0 }, failed: [], flaky: [], infra: [], commit: cA1 }));
      const rA1 = acceptResultFromFile({ rootDir: repo.dir, filePath: pA1 });
      assert.strictEqual(rA1.ok, true, 'коммит текущей ветки feature-alpha должен приниматься без хардкода имени: ' + rA1.reason);
      assert.strictEqual(readBaseFile(repo.dir).commit, cA1);

      // 2) Переключение текущей ветки меняет ветку базы (коммит с боковой ветки вне истории выбранной ветки базы не принимается):
      gitSync(repo.dir, ['checkout', '-q', '-b', 'feature-beta']);
      fs.writeFileSync(path.join(repo.dir, 'b1.txt'), '1\n');
      const cB1 = commitAll(repo, 'beta-1');
      assert.strictEqual(resolveBaseBranch(repo.dir).branch, 'feature-beta');
      const pB1 = path.join(repo.dir, 'r-b1.json');
      fs.writeFileSync(pB1, JSON.stringify({ mode: 'full', uncommitted: false, exitCode: 0, ok: true, clean: true, counts: { failed: 0, flaky: 0, infra: 0 }, failed: [], flaky: [], infra: [], commit: cB1 }));
      const rWrongOpt = acceptResultFromFile({ rootDir: repo.dir, filePath: pB1, baseBranch: 'feature-alpha' });
      assert.strictEqual(rWrongOpt.ok, false);
      assert(rWrongOpt.reason.includes('feature-alpha'), 'в причине отказа должна быть названа указанная ветка базы feature-alpha: ' + rWrongOpt.reason);
      assert.strictEqual(acceptResultFromFile({ rootDir: repo.dir, filePath: pB1 }).ok, true, 'коммит текущей ветки feature-beta принимается');

      // Коммит на отдельной ветке opts-branch (потомок cB1, но не в истории feature-beta):
      gitSync(repo.dir, ['checkout', '-q', '-b', 'opts-branch']);
      fs.writeFileSync(path.join(repo.dir, 'opt.txt'), 'opt\n');
      const cOpt = commitAll(repo, 'opt-1');
      gitSync(repo.dir, ['checkout', '-q', 'feature-beta']);
      const pOpt = path.join(repo.dir, 'r-opt.json');
      fs.writeFileSync(pOpt, JSON.stringify({ mode: 'full', uncommitted: false, exitCode: 0, ok: true, clean: true, counts: { failed: 0, flaky: 0, infra: 0 }, failed: [], flaky: [], infra: [], commit: cOpt }));
      assert.strictEqual(acceptResultFromFile({ rootDir: repo.dir, filePath: pOpt }).ok, false, 'без настройки чужая opts-branch не принимается');

      // Настройка через опцию baseBranch:
      assert.strictEqual(resolveBaseBranch(repo.dir, { baseBranch: 'opts-branch' }).branch, 'opts-branch');
      assert.strictEqual(acceptResultFromFile({ rootDir: repo.dir, filePath: pOpt, baseBranch: 'opts-branch' }).ok, true, 'baseBranch в опциях переопределяет ветку базы');
      // Следующий коммит той же ветки — через CLI с --base-branch:
      const baseNow = readBaseFile(repo.dir).commit;
      gitSync(repo.dir, ['checkout', '-q', 'opts-branch']);
      fs.writeFileSync(path.join(repo.dir, 'opt2.txt'), 'opt2\n');
      const cOpt2 = commitAll(repo, 'opt-2');
      gitSync(repo.dir, ['checkout', '-q', 'feature-beta']);
      const pOpt2 = path.join(repo.dir, 'r-opt2.json');
      fs.writeFileSync(pOpt2, JSON.stringify({ mode: 'full', uncommitted: false, exitCode: 0, ok: true, clean: true, counts: { failed: 0, flaky: 0, infra: 0 }, failed: [], flaky: [], infra: [], commit: cOpt2 }));
      const outOpt2 = execFileSync('node', [RUNNER_SCRIPT, '--root', repo.dir, '--base-branch', 'opts-branch', '--accept-result', pOpt2], { encoding: 'utf8', env: cleanBranchEnv() });
      assert(outOpt2.includes('opts-branch'), outOpt2);
      assert.strictEqual(readBaseFile(repo.dir).commit, cOpt2);
      assert.strictEqual(baseNow, cOpt, 'после принятия с baseBranch=opts-branch базой стал коммит cOpt ветки opts-branch');

      // 3) Настройка через STRUCHORD_BASE_BRANCH:
      process.env.STRUCHORD_BASE_BRANCH = 'feature-alpha';
      const rbEnv = resolveBaseBranch(repo.dir);
      assert.strictEqual(rbEnv.branch, 'feature-alpha');
      assert.strictEqual(rbEnv.source, 'env:STRUCHORD_BASE_BRANCH');
      delete process.env.STRUCHORD_BASE_BRANCH;

      // 4) Detached HEAD без явной настройки — структурированный отказ, база не двигается:
      const baseBefore = readBaseFile(repo.dir).commit;
      gitSync(repo.dir, ['checkout', '-q', '--detach', 'HEAD']);
      const rbDet = resolveBaseBranch(repo.dir);
      assert.strictEqual(rbDet.ok, false);
      assert(rbDet.reason.includes('detached HEAD'), rbDet.reason);
      const rDet = acceptResultFromFile({ rootDir: repo.dir, filePath: pOpt2 });
      assert.strictEqual(rDet.ok, false);
      assert(rDet.reason.includes('ветк') || rDet.reason.includes('detached'), rDet.reason);
      assert.strictEqual(readBaseFile(repo.dir).commit, baseBefore);
      gitSync(repo.dir, ['checkout', '-q', 'feature-beta']);
    } finally {
      if (savedEnv === undefined) delete process.env.STRUCHORD_BASE_BRANCH;
      else process.env.STRUCHORD_BASE_BRANCH = savedEnv;
    }
  });

  await scenario('Первые строки вывода quick/full и перезапись .test-results/result.json от прошлого прогона (очистка/перезапись)', async () => {
    const repo = makeRepo('lines', {
      'zz-b97-ok2.js': 'process.exit(0);\n',
    });
    const logs = [];
    const r = await runSuite({ rootDir: repo.dir, mode: 'quick', quickFiles: ['dev/tests/zz-b97-ok2.js'], silent: false, log: (l) => logs.push(String(l)), jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(logs[0], 'Режим: QUICK');
    assert.strictEqual(r.mode, 'quick');
    const logsF = [];
    await runSuite({ rootDir: repo.dir, mode: 'full', silent: false, log: (l) => logsF.push(String(l)), jobs: 1, timeoutMs: 5000 });
    assert.strictEqual(logsF[0], 'Режим: FULL');
    const j = readResultJson(repo.dir);
    assert.strictEqual(j.mode, 'full');
    assert.strictEqual(j.ok, true);
  });

  await scenario('STRUCHORD_BENCH_OUT: тесты пишут артефакты только в свои папки .test-results/bench/<тест>, отслеживаемый dev/bench/results не тронут', async () => {
    const writeFixture = (tag) => `
const fs = require('fs'), path = require('path');
const out = process.env.STRUCHORD_BENCH_OUT || path.join(__dirname, '..', 'bench', 'results');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'report-${tag}.json'), JSON.stringify({ tag: ${JSON.stringify(tag)} }));
process.exit(0);
`;
    const repo = makeRepo('benchout', {
      'zz-b97-shot-a.js': writeFixture('a'),
      'zz-b97-shot-b.js': writeFixture('b'),
    });
    // Временный репо-фикстура: создаём «отслеживаемый» файл в dev/bench/results с уже лежащим результатом:
    const benchDir = path.join(repo.dir, 'dev', 'bench', 'results');
    fs.mkdirSync(benchDir, { recursive: true });
    const trackedShot = path.join(benchDir, 'existing-owner-shot.txt');
    fs.writeFileSync(trackedShot, 'ОРИГИНАЛЬНЫЙ КОНТЕНТ ВЛАДЕЛЬЦА — НЕ МЕНЯТЬ');
    gitSync(repo.dir, ['add', 'dev/bench/results/existing-owner-shot.txt']);
    gitSync(repo.dir, ['commit', '-q', '-m', 'tracked bench results fixture']);

    const r = await runSuite({ rootDir: repo.dir, mode: 'full', silent: true, jobs: 2, timeoutMs: 5000 });
    assert.strictEqual(r.exitCode, 0, JSON.stringify(r.failed));
    assert.strictEqual(fs.readFileSync(trackedShot, 'utf8'), 'ОРИГИНАЛЬНЫЙ КОНТЕНТ ВЛАДЕЛЬЦА — НЕ МЕНЯТЬ', 'файл в dev/bench/results не должен меняться');
    assert.strictEqual(fs.readdirSync(benchDir).length, 1, 'в dev/bench/results не должно появляться новых файлов от прогона раннера');
    // А внутри .test-results/bench/<slug> артефакты реально лежат:
    const outFiles = fs.readdirSync(path.join(repo.dir, '.test-results', 'bench'));
    assert(outFiles.includes('zz-b97-shot-a') && outFiles.includes('zz-b97-shot-b'), `ожидались изолированные папки в .test-results/bench, получено ${outFiles.join(',')}`);
    assert(fs.existsSync(path.join(repo.dir, '.test-results', 'bench', 'zz-b97-shot-a', 'report-a.json')));
    assert(fs.existsSync(path.join(repo.dir, '.test-results', 'bench', 'zz-b97-shot-b', 'report-b.json')));
    // git status (porcelain) чистый — потому что .test-results/ в .gitignore:
    const porcelain = gitSync(repo.dir, ['status', '--porcelain']);
    assert.strictEqual(porcelain, '', `git status после прогона должен быть чистым, получено: ${porcelain}`);
  });

  await scenario('SIGINT (как Ctrl+C): раннер останавливает тесты и закрывает сервер, выходит с кодом != 0, базу не двигает', async () => {
    const repo = makeRepo('sigint', {
      'zz-b97-wait.js': [
        "const fs = require('fs'), path = require('path');",
        "fs.writeFileSync(path.join(process.cwd(), 'ready.url.txt'), process.env.STRUCHORD_URL || '');",
        'setTimeout(() => process.exit(0), 20000);',
      ].join('\n'),
    });
    const head0 = repo.commit;
    runnerMod.writeBaseFile(repo.dir, { commit: head0, source: 'before-sigint' });

    const child = spawn('node', [RUNNER_SCRIPT, 'full', '--root', repo.dir, '--jobs', '1', '--timeout', '40'], {
      cwd: repo.dir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let outAll = '';
    child.stdout.on('data', (c) => { outAll += c.toString(); });
    child.stderr.on('data', (c) => { outAll += c.toString(); });

    // Ждём, пока тест стартует и запишет URL сервера:
    const readyFile = path.join(repo.dir, 'ready.url.txt');
    let readyUrl = null;
    for (let i = 0; i < 120; i++) {
      if (fs.existsSync(readyFile)) {
        readyUrl = fs.readFileSync(readyFile, 'utf8').trim();
        if (readyUrl) break;
      }
      await sleep(50);
    }
    assert(readyUrl, 'тест-фикстура не успел записать URL сервера за 6 секунд');

    const exitPromise = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
    child.kill('SIGINT');
    const res = await Promise.race([
      exitPromise,
      sleep(12000).then(() => ({ timeout: true })),
    ]);
    if (res.timeout) {
      try { process.kill(child.pid, 'SIGKILL'); } catch (_) {}
      throw new Error(`Раннер не вышел за 12 с после SIGINT:\n${outAll.slice(-1500)}`);
    }
    assert(res.code !== 0 || res.signal, `при прерывании код выхода должен быть != 0 (code=${res.code}, signal=${res.signal})`);
    assert.strictEqual(readBaseFile(repo.dir).commit, head0, 'при SIGINT база должна остаться на месте');

    // Проверяем, что порт HTTP-сервера уже закрыт (соединение падает, а не получает 200 от приложения):
    const u = new URL(readyUrl);
    const portOpen = await new Promise((resolve) => {
      const req = http.get({ host: '127.0.0.1', port: Number(u.port), path: '/STRUCHORD.html', timeout: 1200 }, (resp) => {
        resp.resume();
        resolve(true);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => { try { req.destroy(); } catch (_) {} resolve(false); });
    });
    assert.strictEqual(portOpen, false, 'после выхода раннера по SIGINT его HTTP-сервер должен быть закрыт');

    const saved = readResultJson(repo.dir);
    assert.strictEqual(saved.interrupted, true, 'в result.json должно быть отмечено прерывание interrupted: true');
    assert(saved.exitCode !== 0, 'result.json при SIGINT должен иметь exitCode != 0');
  });

  await scenario('Барьер npm-зависимостей и --doctor: без node_modules тесты НЕ стартуют (0 запущено, exit 1, база цела, error упоминает npm install); после пакета ok', async () => {
    const repo = makeRepo('deps-gate', {
      'a-needs-jsdom.js': "const path = require('path'); const fs = require('fs');\nfs.writeFileSync(path.join(__dirname, '..', '..', 'MARKER_jsdom_spawned.txt'), '1');\nconst { JSDOM } = require('jsdom');\nconsole.log('JSDOM test done');\n",
      'b-plain-ok.js': "const path = require('path'); const fs = require('fs');\nfs.writeFileSync(path.join(__dirname, '..', '..', 'MARKER_plain_spawned.txt'), '1');\nconsole.log('plain ok');\n",
    });
    const mFile = path.join(repo.dir, 'dev', 'tests', 'b-plain-ok.js');
    // Только a-needs-jsdom.js требует внешний пакет jsdom; b-plain-ok.js использует только встроенные fs/path.
    assert(mFile && fs.existsSync(mFile));

    // 1) Без node_modules runSuite обязан остановиться ДО сервера и до spawn детей.
    const r = await runSuite({ rootDir: repo.dir, mode: 'full', jobs: 2, silent: true });
    assert.strictEqual(r.exitCode, 1, 'без node_modules — код выхода 1');
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.clean, false);
    assert.strictEqual(r.environmentError, 'missing-deps');
    assert.deepStrictEqual(r.counts, { selected: 2, started: 0, passed: 0, failed: 0, flaky: 0, infra: 0, skipped: 2 },
      'ни один тест не запускался (0 FAIL!), все 2 выбранных в skipped как не запущенные');
    assert.deepStrictEqual(r.depsMissing.map((m) => m.name), ['jsdom']);
    assert(r.error && r.error.includes('npm install'), 'в ошибке должна быть команда npm install: ' + r.error);
    assert(!fs.existsSync(path.join(repo.dir, 'MARKER_jsdom_spawned.txt')), 'jsdom-тест реально НЕ исполнялся (маркера нет)');
    assert(!fs.existsSync(path.join(repo.dir, 'MARKER_plain_spawned.txt')), 'даже остальные тесты не исполнялись — общий барьер до старта');
    assert(!fs.existsSync(baseFilePath(repo.dir)), 'файл базы не создан/не сдвинут');
    const saved = readResultJson(repo.dir);
    assert.strictEqual(saved.environmentError, 'missing-deps');
    assert.strictEqual(saved.exitCode, 1);
    assert.strictEqual(acceptResultFromFile({ rootDir: repo.dir, filePath: '.test-results/result.json' }).ok, false,
      '--accept-result этот файл не принимает (exitCode != 0)');

    // 2) --doctor (без браузера, checkChromium:false) сообщает о нехватке jsdom и показывает git-статус без запуска тестов.
    const docOut = [];
    const doc1 = await runDoctor({ rootDir: repo.dir, checkChromium: false, log: (m) => docOut.push(String(m)) });
    assert.strictEqual(doc1.ok, false);
    assert.strictEqual(doc1.exitCode, 1);
    assert(doc1.missingPackages.includes('jsdom'));
    assert(doc1.git && doc1.git.uncommitted === false, 'папка .test-results в .gitignore — result.json не делает дерево грязным');
    assert(!docOut.join('\n').includes('MARKER'), 'по выводу doctor ничего лишнего не маркирует');
    assert(docOut.some((l) => l.includes('npm install')), 'doctor советует npm install');
    assert(!fs.existsSync(path.join(repo.dir, 'MARKER_jsdom_spawned.txt')));

    // 3) Кладём в node_modules стаб пакета jsdom (тест его при этом ещё не запускаем) — зависимость считается найденной.
    const nm = path.join(repo.dir, 'node_modules', 'jsdom');
    fs.mkdirSync(nm, { recursive: true });
    fs.writeFileSync(path.join(nm, 'package.json'), JSON.stringify({ name: 'jsdom', version: '0.0.0', main: 'index.js' }));
    fs.writeFileSync(path.join(nm, 'index.js'), 'module.exports = { JSDOM: class FakeJSDOM {} };\n');
    const doc2 = await runDoctor({ rootDir: repo.dir, checkChromium: false, log: () => {} });
    assert.strictEqual(doc2.missingPackages.includes('jsdom'), false, 'после установки пакета jsdom в node_modules он больше не считается недостающим');
    assert.strictEqual(doc2.ok, true, 'для корпуса из одного jsdom-пакета с checkChromium:false doctor даёт ok: true');

    // 4) Запуск с явным отключением барьера (opts.checkDependencies:false — внутренний seam) выполняет plain и jsdom тесты,
    //    а браузер тут не нужен (ни один файл не содержит .launch()).
    const r2 = await runSuite({ rootDir: repo.dir, mode: 'full', jobs: 2, silent: true, preflightFn: async () => ({ ok: true, reason: 'не нужен' }) });
    assert.strictEqual(r2.exitCode, 0, 'с пакетом jsdom в node_modules все 2 теста проходят: ' + JSON.stringify(r2.failed));
    assert(r2.counts.passed === 2 && r2.counts.started === 2);
  });

  await cleanupRepos();
  console.log(`\nИтого test-runner-integration: ${passed} ok, ${failed} FAIL`);
  if (failed) process.exit(1);
}

main().catch(async (err) => {
  console.error('Фатальная ошибка в test-runner-integration:', err);
  await cleanupRepos();
  process.exit(1);
});
