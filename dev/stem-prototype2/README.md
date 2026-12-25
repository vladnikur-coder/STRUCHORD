# B-134 · Прототип 2 стем-сплиттера — BS-RoFormer-SW (6 стемов)

Второй исследовательский прототип после вердикта по HTDemucs
(см. `../stem-prototype/README.md` и `RESEARCH-SECOND-SEARCH-2026-12-24.md`).
**Не часть приложения STRUCHORD**: `STRUCHORD.html` и `sw.js` не меняются.

Требование владельца: обязательно 6 стемов. Единственный кандидат
прототипа — **BS-RoFormer-SW**: барабаны, бас, остальное, вокал, гитара,
пианино. Решение владельца по браузерам: Safari не обязателен —
основной путь Chrome/WebGPU, Safari/CPU — попытка без гарантии.

## Как запустить

Готовый однофайловый вариант: `stem-splitter-prototype2.html`
(сборка `node dev/stem-prototype2/build-single.mjs`). Открывать в Chrome.
Модель (~336 МБ) и ONNX Runtime скачиваются в браузере при первом запуске;
модель кэшируется в Cache Storage (`stem-models-v2`).

Многофайловый вариант для разработки:

```
python3 dev/stem-prototype2/serve.py 8765
```

## Что внутри

- `vendor/bsr/` — вендоренный конвейер elicwhite/bs-roformer-web (MIT,
  `LICENSE` рядом): `pipeline.js` (чанки, overlap-add, пул воркеров),
  `stft-worker.js` + `fft-radix2.js` (STFT/iSTFT в воркерах).
  Локальные изменения: параметр URL STFT-воркера (для Blob-сборки;
  blob-воркеры запускаются как классические), хук отмены `isCancelled`
  и проброс ошибок воркеров в отказ вместо зависания.
- `runner.js` — загрузка модели с кэшем и проверкой размера, сессия
  ORT (WebGPU в Chrome; WASM экономный режим — попытка для Safari),
  освобождение JS-копии модели и сессии после работы.
- `index.html` — страница первого прототипа (плеер всех стемов
  одновременно с громкостью и M/S, скачивание WAV, контроль суммы),
  модель одна — BS-RoFormer-SW.
- Модель: `elicwhite/bs-roformer-sw-6stem-onnx` →
  `bs_roformer_sw_6stem_fp16.onnx` (~336 МБ). Экспорт elicwhite хранит
  веса в fp16, считает в fp32 (Cast-узлы) — CPU-путь не страдает
  fp16-ловушкой, как крейнерская HTDemucs. **Лицензия весов неясна**
  (unblend маркирует их «unlicensed»): прототип только для
  прослушивания; встраивание — отдельным решением владельца.

## Проверка в песочнице

Настоящая модель из песочницы недоступна (Hugging Face вне allowlist),
поэтому `test-pipeline2.mjs` гоняет весь конвейер на фейковой ONNX-сессии
и синхронных фейковых воркерах: STFT→сессия→iSTFT→overlap-add, реконструкция
баса из тождественной маски, тишина остальных стемов, хук отмены.

```
node dev/stem-prototype2/test-pipeline2.mjs
node dev/stem-prototype2/build-single.mjs
```

Первый настоящий запуск — в браузере владельца (Chrome/WebGPU;
Safari — попытка на CPU).
