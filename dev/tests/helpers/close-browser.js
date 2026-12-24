'use strict';
/*
 * close-browser.js — закрытие браузера в браузерных тестах без зависания процесса.
 *
 * На macOS десктопный Chrome иногда не завершается по CDP Browser.close: в Puppeteer
 * closeBrowser() ждёт ни `hasClosed()` (событие exit процесса Chrome без своего лимита),
 * либо ответа Browser.close (protocolTimeout по умолчанию 180 с). Из-за этого тест,
 * уже напечатавший «— OK» и вошедший в `finally { await browser.close() }`, висел
 * до таймаута раннера (120 с) и записывался как FAIL «Таймаут».
 *
 * closeBrowser() не висит дольше timeoutMs + 1500 мс: если штатное закрытие не
 * уложилось в лимит, принудительно завершает процесс браузера (и его группу процессов,
 * включая Helper-процессы Chrome на macOS) и разрывает подключение Puppeteer.
 */

async function closeBrowser(browser, { timeoutMs = 2500 } = {}) {
  if (!browser) return;
  const proc = typeof browser.process === 'function' ? browser.process() : null;

  function killBrowser() {
    if (proc && proc.pid) {
      try { process.kill(-proc.pid, 'SIGKILL'); } catch (_) {}
      try { proc.kill('SIGKILL'); } catch (_) {}
    }
    try { if (typeof browser.disconnect === 'function') browser.disconnect(); } catch (_) {}
  }

  let limitTimer = null;
  const limit = new Promise((resolve) => {
    limitTimer = setTimeout(() => resolve('timeout'), timeoutMs);
  });

  try {
    const outcome = await Promise.race([
      Promise.resolve().then(() => browser.close()).then(() => 'closed', () => 'error'),
      limit,
    ]);
    if (outcome !== 'closed') killBrowser();

    if (proc && proc.exitCode === null && proc.signalCode === null) {
      let exitTimer = null;
      await Promise.race([
        new Promise((resolve) => {
          proc.once('exit', resolve);
          proc.once('close', resolve);
        }),
        new Promise((resolve) => { exitTimer = setTimeout(resolve, 1500); }),
      ]).finally(() => { if (exitTimer) clearTimeout(exitTimer); });
    }
  } catch (_) {
    killBrowser();
  } finally {
    if (limitTimer) clearTimeout(limitTimer);
  }
}

module.exports = { closeBrowser };
