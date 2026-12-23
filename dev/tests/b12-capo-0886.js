#!/usr/bin/env node
'use strict';
// 0.886 · Каподастр — кнопка «Капо» рядом со «Строй».
//
// Задача владельца: «нужна функция каподастр, кнопка рядом со "строй";
// условно, при каподастре на 4 ладу аккорд G#m будет обозначаться как Em».
// Ответы владельца на уточнения задали три вещи:
//   1) семантика — ПЕРЕПИСАТЬ запись (аккорды, аппликатуры, ступени,
//      тональность вниз на N), звук не меняется: капо поднимает строй обратно;
//   2) область — всё: имена аккордов, аппликатуры, подписи ступеней,
//      тональность в шапке, имена в колесе;
//   3) владелец — ДОРОЖКА: у каждой струнной дорожки своё капо, как строй.
//
// Прогон держит пять вещей:
//   1) СТАТИКА: плашка на месте рядом со строем, список 0…12 без окна,
//      скрытие на клавишах, одна атомарная запись истории.
//   2) МОДЕЛЬ: G#m → Em, C#m → Am, D# → B; тональность на N ниже; форма
//      сбрасывается (она принадлежит имени), запись возвращается при снятии.
//   3) ЗВУК: до и после — одни и те же частоты (сдвиг записи и подъём капо
//      взаимно сокращаются, двойного сдвига нет).
//   4) ДОРОЖКИ: у неглавной дорожки своё капо, она переписывается одна,
//      главная не тронута, ступени считаются в «песенном» мире.
//   5) ФАЙЛ И ИСТОРИЯ: поле `capo` дорожки пишется/читается, ноль — нет;
//      Ctrl+Z возвращает всё одним шагом.
//
// Запуск: node dev/tests/b12-capo-0886.js

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const ROADMAP = fs.readFileSync(path.join(ROOT, 'ROADMAP.md'), 'utf8');
const CHANGELOG = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');

let passed = 0;
function ok(msg) {
  passed++;
  console.log('  ok  ' + msg);
}

function ruleFrom(selectorStart, mustMatch) {
  const found = [];
  let from = 0;
  for (;;) {
    const i = HTML.indexOf(selectorStart, from);
    if (i < 0) break;
    const open = HTML.indexOf('{', i);
    const close = HTML.indexOf('}', open);
    const body = HTML.slice(open, close + 1);
    const head = HTML.slice(i, open);
    if (/^[\s,.#:\w\-\[\]="'*()>+~]*$/.test(head)) found.push({ head, text: body, at: i });
    from = i + selectorStart.length;
  }
  assert(found.length, `CSS-правило не найдено: ${selectorStart}`);
  if (!mustMatch) return found[0];
  const hit = found.find((r) => mustMatch.test(r.text));
  assert(hit, `у правила нет нужных свойств: ${selectorStart}`);
  return hit;
}

// =====================================================================
// 1. Статика
// =====================================================================
{
  // 0.909: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  // 0.910: синхронизация проверки текущей версии с релизом приложения (строгость и состав проверок сохранены).
  assert(HTML.includes('ver 0.912'), 'STRUCHORD.html header is ver 0.910');
  assert(SW.includes("const CACHE_NAME = 'struchord-v912';"), 'sw.js CACHE_NAME is struchord-v910');
  assert(README.includes('`0.912`'), 'README header is 0.909');
  assert(ROADMAP.includes('**0.912**'), 'ROADMAP header is 0.909');
  assert(CHANGELOG.includes('## 0.908'), 'CHANGELOG has 0.907 entry');

  // А. Плашка стоит рядом со строем, в одной панели песни-свойств.
  const tuningPillAt = HTML.indexOf('id="tuningPill"');
  const capoPillAt = HTML.indexOf('id="capoPill"');
  assert(tuningPillAt > 0 && capoPillAt > tuningPillAt, 'плашка «Капо» стоит после «Строя»');
  assert(capoPillAt - tuningPillAt < 1200, 'и в той же панели, а не в чужом окне');
  // 0.887 (решение владельца): своей подписи у плашки нет — надпись И ЕСТЬ
  // кнопка и сама говорит, что стоит.
  assert(!HTML.includes('id="capoPillLabel"'), 'отдельной подписи «Капо» больше нет');
  assert(HTML.includes('<span id="capoPillName">без каподастра</span>'), 'по умолчанию на кнопке — «без каподастра»');
  assert(HTML.includes("nameEl.textContent = value ? `каподастр на ${value} ладу` : 'без каподастра';"),
    'при выбранном ладе надпись — «каподастр на N ладу»');
  assert(HTML.includes('onclick="toggleCapoPicker()"'), 'клик разворачивает список выбора');
  assert(HTML.includes('id="capoPickerList"'), 'список ладов — выпадающий, в разметке');
  assert(/role="listbox" aria-label="Каподастр"/.test(HTML), 'список объявлен как listbox');

  // Б. Никакого окна поверх: выбор ставится прямо в списке.
  assert(HTML.includes('function toggleCapoPicker(force)'), 'список открывается/закрывается той же функцией');
  assert(/for \(let n = 0; n <= CAPO_PILL_MAX; n\+\+\)/.test(HTML), 'в списке лады 0…12');
  assert(HTML.includes('setActiveTrackCapo(n);'), 'пункт списка сразу ставит капо');
  assert(!/partsCapo|openCapoDialog/.test(HTML.slice(HTML.indexOf('function toggleCapoPicker'), HTML.indexOf('function toggleCapoPicker') + 3000)),
    'каподастр новой плашки не открывает окно 0.631');

  // В. Клавишная дорожка — капо не бывает: скрыт тем же правилом, что строй.
  const keysRule = ruleFrom('html.b39-keys-mode #capoPill');
  assert(/display\s*:\s*none/.test(keysRule.text) && /#capoPickerList/.test(keysRule.head),
    'на клавишах скрыты подпись, плашка и список');
  assert(HTML.includes("showToast('Каподастр бывает только у струнных дорожек')"),
    'если позвать на клавишах — тихий отказ, а не поломка');

  // Г. История: одна запись на включение/выключение.
  assert(HTML.includes("songStore.dispatch('capo/set', () => {"), 'смена капо — одна команда capo/set');
  assert((HTML.match(/'capo\/set'/g) || []).length === 2,
    'одна и та же команда на обе ветки (главная дорожка / своя) — по одной на правку');
  assert(/\}, \{ quiet: true, history: 'atomic' \}\);/.test(HTML.slice(HTML.indexOf("songStore.dispatch('capo/set'") - 100, HTML.indexOf("songStore.dispatch('capo/set'") + 900)),
    'внутри — quiet + history: atomic (один шаг отмены)');

  // Д. Модель: капо у дорожки, у главной — песенное значение.
  assert(HTML.includes('capo: trackCapo, setCapo: setCapo, activeCapo: activeTrackCapoRaw,'),
    'модуль дорожек отдаёт capo/setCapo/activeCapo');
  assert(/function setCapo\(id, value\)/.test(HTML), 'и живую модель правит командой, а не правкой клона');
  assert(HTML.includes('window.struchordSongCapo = function ()'), 'главная дорожка читает капо песни через хук');
  assert(HTML.includes('window.struchordAdoptSongCapo = function (value)'), 'и пишет его тем же хуком');
  assert(/\.\.\.\(out\.length && b39IsStringInst\(inst\) && cleanTrackCapo\(raw\.capo\) \? \{capo:cleanTrackCapo\(raw\.capo\)\} : \{\}\),/.test(HTML),
    'в файл пишется необязательное поле capo — только у неглавных струнных и только ненулевое');
  assert(HTML.includes('if (want) t.capo = want; else delete t.capo;'), 'ноль хранится как отсутствие поля');

  // Е. Двойного сдвига нет: звук считает капо, запись опускается на столько же.
  assert(/const capo = (?:typeof activeCapoFactor === 'function' \? )?activeCapoFactor\(\)/.test(HTML),
    'аккомпанемент поднимается на капо активной дорожки');
  assert(HTML.includes('function activeCapoFactor()') && HTML.includes('Math.pow(2, activeTrackCapo() / 12)'),
    'множитель ровно 2^(N/12)');
  assert(!/function songStringFreqs\(\)[\s\S]{0,400}songCapoFactor\(\)/.test(HTML),
    'старый песенный множитель в аккомпанементе больше не применяется — иначе сдвиг был бы двойным');
  assert(HTML.includes('const delta = cur - want;'), 'запись опускается на delta = прежний − новый');

  // Ж. Форма принадлежит имени, запись ступеней — «песенному» миру.
  assert(/delete ev\.fingering;[\s\S]{0,120}delete ev\.fingers;/.test(HTML.slice(HTML.indexOf('function transposeSongNotation'))),
    'при переписывании формы старых имён сбрасываются');
  assert(HTML.includes('dropPreferredFingeringsAt(s.id, sq.id, ei)'), 'и запомненный хват на ячейке тоже');
  assert(HTML.includes('getCellDegreeLabel(analysis, capoDegreeChord(chord), key)'),
    'подпись ступени считается по аккорду в «песенной» записи');
  assert(HTML.includes('function activeCapoNotationShift()'), 'разница капо дорожки и песни считается отдельно');
  assert(HTML.includes("const deg = getCellDegreeLabel(analysis, capoDegreeChord(chord), key);")
    || HTML.includes('getCellDegreeLabel(analysis, capoDegreeChord(chord), key)'),
    'и применяется в единственном месте подписей редактора');

  // З. Вид: включённый капо виден по плашке, список узкий.
  assert(ruleFrom('.capo-pill.is-on', /color:\s*var\(--color-accent\)/), 'включённый капо — акцентная плашка');
  const listRule = ruleFrom('.tuning-pill-list.capo-pill-list', /grid-template-columns/);
  assert(/grid-template-columns:\s*1fr 1fr/.test(listRule.text), 'лады идут сеткой в две колонки');
  assert(/min-width:\s*10\.5rem/.test(listRule.text), 'и список уже списка строёв — панель не переполняется');

  // И. Плашка обновляется из той же точки, что и строй.
  assert(/notesEl\.textContent = isStandard \? '' : notes\.map[\s\S]{0,400}renderCapoPill\(\)/.test(HTML),
    'renderTuningPill обновляет и плашку капо');
  assert(HTML.includes('if (typeof renderCapoPill === \'function\') renderCapoPill();'), 'и зовётся безопасно');
  ok('Статика 0.886: плашка рядом со строем, свойство дорожки, одна запись истории');
}

// =====================================================================
// 2. Живой стенд
// =====================================================================
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function boot() {
  let raw = HTML;
  for (const f of ['keyboard-audio.js', 'keyboard-accompaniment.js']) {
    const tag = `<script src="./${f}"></script>`;
    if (raw.includes(tag)) {
      raw = raw.replace(tag, () => `<script>${fs.readFileSync(path.join(ROOT, f), 'utf8')}</script>`);
    }
  }
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => {
    if (!/Could not parse CSS|Not implemented/.test(e.message)) errors.push(e.message);
  });
  const dom = new JSDOM(raw, {
    url: 'http://127.0.0.1:8080/STRUCHORD.html',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(win) {
      win.matchMedia = () => ({
        matches: false, addListener() {}, removeListener() {},
        addEventListener() {}, removeEventListener() {},
      });
      win.HTMLCanvasElement.prototype.getContext = () => ({
        font: '', measureText: () => ({ width: 8 }),
        clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
        moveTo() {}, lineTo() {}, closePath() {}, save() {}, restore() {},
        translate() {}, rotate() {}, fillText() {}, strokeText() {},
        setTransform() {}, scale() {},
        createLinearGradient: () => ({ addColorStop() {} }),
      });
      Object.defineProperty(win.HTMLElement.prototype, 'offsetWidth', {
        get() { return parseFloat(this.style && this.style.width) || 100; },
      });
      win.Element.prototype.getBoundingClientRect = function () {
        return { x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 80, width: 200, height: 80 };
      };
    },
  });
  return { w: dom.window, doc: dom.window.document, errors };
}

async function runLive() {
  const { w, doc, errors } = boot();
  await sleep(1300);
  assert(!errors.length, 'стенд поднялся без ошибок: ' + errors.join(' | '));

  const chords = () => JSON.parse(w.eval('JSON.stringify(sections[0].squares[0].events.map(e => e.chord))'));
  const key = () => w.eval('globalKey');
  const pillName = () => doc.getElementById('capoPillName').textContent;
  // Частоты аккомпанемента для конкретного события: то, что реально звучит.
  const freqsOf = (ei) => JSON.parse(w.eval(`(function(){
    var ev = sections[0].squares[0].events[${ei}];
    var sh = resolveFingeringShape(ev.chord, globalKey, null, ev);
    if (!sh) return JSON.stringify([]);
    return JSON.stringify(shapeToPluckNotes(sh).map(function(n){ return Math.round(n.freq * 1000) / 1000; }));
  })()`));
  const shapeOf = (ei) => w.eval(`(function(){
    var ev = sections[0].squares[0].events[${ei}];
    var sh = resolveFingeringShape(ev.chord, globalKey, null, ev);
    return sh ? sh.join(',') : '';
  })()`);

  // Песня владельца: G#m | C#m | D# — при капо 4 это Em | Am | B.
  w.eval(`
    startNewSongFromHome();
    sections = [{ id: 1, type: 'Verse', repeat: 1, key: 'G#m', shift: null, timeSig: null, bpm: null, strumPattern: null, squares: [
      { id: 101, repeat: 1, customBeats: null, events: [
        { chord: 'G#m', span: 2, timeSig: null },
        { chord: 'C#m', span: 2, timeSig: null },
        { chord: 'D#', span: 1, timeSig: null },
        { chord: '', span: 1, timeSig: null }
      ] }
    ] }];
    if (window.StruChordTracks) { window.StruChordTracks.resetToEmpty(); window.StruChordTracks.addTrack('guitar'); }
    render();
    resetHistory();
  `);
  await sleep(200);
  assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'исходная запись: G#m | C#m | D#');
  assert.strictEqual(key(), 'G#m', 'тональность песни — G#m');
  assert.strictEqual(pillName(), 'без каподастра', 'плашка капо говорит «без каподастра»');
  const freqsBefore = freqsOf(0);
  const shapeBefore = shapeOf(0);
  assert(freqsBefore.length === 6, 'звук G#m считается по форме (6 струн)');
  assert.strictEqual(shapeBefore, '4,6,6,4,4,4', 'до капо G#m играется формой G#m (баррэ на 4-м ладу)');

  // --- 1. Плашка: список ладов, выбор мышью --------------------------------
  {
    doc.getElementById('capoPill').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const list = doc.getElementById('capoPickerList');
    assert(!list.hidden, 'клик по плашке разворачивает список ладов');
    const items = [...list.querySelectorAll('[data-capo]')];
    assert(items.length === 13, 'в списке 13 пунктов: «нет» + 1…12');
    assert(items[0].textContent === 'нет' && items[12].textContent === '12', 'первый пункт — «нет», последний — 12');
    assert(list.querySelector('.tuner-tuning-group').textContent === 'Лад', 'у списка есть заголовок «Лад»');
    assert(items[0].classList.contains('is-current'), 'текущее значение подсвечено');
    items[4].dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await sleep(250);
    assert(list.hidden, 'после выбора список закрывается');
    assert.strictEqual(pillName(), 'каподастр на 4 ладу', 'плашка называет лад: «каподастр на 4 ладу»');
    assert(doc.getElementById('capoPill').classList.contains('is-on'), 'и подсвечена как включённая');
    ok('Плашка рядом со строем: список ладов 0…12 без окна, клик ставит капо');
  }

  // --- 2. Модель: запись переписана вниз, тональность тоже ------------------
  {
    assert.deepStrictEqual(chords(), ['Em', 'Am', 'B', ''],
      'капо 4: G#m → Em, C#m → Am, D# → B (пример владельца)');
    assert.strictEqual(key(), 'Em', 'тональность шапки ушла на те же 4 полутона');
    assert.strictEqual(w.eval('songCapo'), 4, 'у главной дорожки капо живёт в песне');
    const inputs = JSON.parse(w.eval(`JSON.stringify([...document.querySelectorAll('#sectionsContainer .chord-input')].map(i => i.value))`));
    assert.deepStrictEqual(inputs.slice(0, 3), ['Em', 'Am', 'B'], 'в клетках сетки стоят новые имена');
    assert.strictEqual(w.eval(`sections[0].squares[0].events[0].fingering || ''`), '',
      'форма G#m сброшена: она принадлежала прежнему имени');
    const shapeAfter = shapeOf(0);
    assert.strictEqual(shapeAfter, '0,2,2,0,0,0', 'под новое имя подобрана форма Em');
    ok('Модель: запись опущена на 4 полутона, тональность и формы — вместе с ней');
  }

  // --- 3. Звук не изменился: сдвиг записи и подъём капо сокращаются --------
  {
    const freqsAfter = freqsOf(0);
    assert.deepStrictEqual(freqsAfter, freqsBefore,
      'частоты аккомпанемента до и после капо 4 совпадают до третьего знака');
    const ratio = w.eval(`songStringFreqs()[0] / noteToFrequency(b39GuitarTuningNotes()[0])`);
    assert(Math.abs(ratio - Math.pow(2, 4 / 12)) < 1e-6, 'строй поднят ровно на 2^(4/12) — без двойного сдвига');
    ok('Звук тот же: форма Em на капо 4 звучит как форма G#m без капо');
  }

  // --- 4. История: один шаг на включение, один на выключение ---------------
  {
    w.eval('undoEdit()');
    await sleep(200);
    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'Ctrl+Z вернул запись одним шагом');
    assert.strictEqual(key(), 'G#m', 'и тональность');
    assert.strictEqual(w.eval('songCapo'), 0, 'и сам каподастр');
    assert.strictEqual(pillName(), 'без каподастра', 'плашка снова «без каподастра»');
    w.eval('redoEdit()');
    await sleep(200);
    assert.deepStrictEqual(chords(), ['Em', 'Am', 'B', ''], 'Ctrl+Y вернул капо 4 целиком');
    ok('История: включение и выключение капо — по одному шагу отмены');
  }

  // --- 5. Выключение капо возвращает запись --------------------------------
  {
    w.eval('setActiveTrackCapo(0)');
    await sleep(200);
    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'снятие капо вернуло запись на 4 вверх');
    assert.strictEqual(key(), 'G#m', 'и тональность');
    assert.strictEqual(pillName(), 'без каподастра', 'плашка снова «без каподастра»');
    assert.deepStrictEqual(freqsOf(0), freqsBefore, 'и звук снова тот же');
    ok('Выключение капо: запись и тональность вернулись как были');
  }

  // --- 6. Свой капо у неглавной дорожки ------------------------------------
  {
    const ukeId = w.eval(`window.StruChordTracks.addTrack('ukulele')`);
    w.eval(`window.StruChordTracks.setTrackChord(${ukeId}, '1:101:0', 'G#m'); window.StruChordTracks.setActive(${ukeId}); render(); resetHistory();`);
    await sleep(250);
    assert.strictEqual(pillName(), 'без каподастра', 'у новой дорожки капо своё и пока пустое');
    w.eval('setActiveTrackCapo(4)');
    await sleep(250);
    assert.strictEqual(w.eval(`window.StruChordTracks.capo(${ukeId})`), 4, 'капо записано в саму дорожку');
    assert.strictEqual(w.eval('songCapo'), 0, 'капо песни (главной дорожки) не тронуто');
    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'запись главной дорожки не переписана');
    assert.strictEqual(key(), 'G#m', 'тональность песни тоже');
    const ukeChords = JSON.parse(w.eval(`JSON.stringify(window.StruChordTracks.track(${ukeId}).chords)`));
    assert.strictEqual(ukeChords['1:101:0'], 'Em', 'переписалась только карта аккордов этой дорожки: G#m → Em');
    assert.strictEqual(pillName(), 'каподастр на 4 ладу', 'плашка показывает капо активной дорожки');
    const ratio = w.eval(`songStringFreqs()[0] / noteToFrequency(b39GuitarTuningNotes()[0])`);
    assert(Math.abs(ratio - Math.pow(2, 4 / 12)) < 1e-6, 'звук активной дорожки поднят на её капо');
    assert.strictEqual(w.eval('activeCapoNotationShift()'), 4, 'запись дорожки отличается от песенной на 4');
    assert.strictEqual(w.eval(`capoDegreeChord('Em')`), 'G#m',
      'ступень считается по аккорду, возвращённому в «песенную» запись');
    const exported = JSON.parse(w.eval('JSON.stringify(window.StruChordTracks.exportForSave())'));
    const savedUke = exported.tracks.find((t) => t.id === ukeId);
    assert.strictEqual(savedUke.capo, 4, 'в файле у дорожки есть поле capo');
    assert(!exported.tracks[0].capo, 'а у главной дорожки поля нет — её значение живёт в song.capo');
    w.eval('undoEdit()');
    await sleep(200);
    assert.strictEqual(JSON.parse(w.eval(`JSON.stringify(window.StruChordTracks.track(${ukeId}).chords)`))['1:101:0'], 'G#m',
      'Ctrl+Z вернул карту дорожки');
    assert.strictEqual(w.eval(`window.StruChordTracks.capo(${ukeId})`), 0, 'и её капо');
    ok('Дорожки: у неглавной своё капо, главная не тронута, ступени в «песенном» мире, поле capo в файле');
  }

  // --- 7. Клавиши: капо не бывает и плашка скрыта --------------------------
  {
    const keysId = w.eval(`window.StruChordTracks.addTrack('keys')`);
    w.eval(`window.StruChordTracks.setActive(${keysId}); render();`);
    await sleep(200);
    assert(doc.documentElement.classList.contains('b39-keys-mode'), 'клавишная дорожка включает режим клавиш');
    assert.strictEqual(w.eval('activeTrackCapo()'), 0, 'у клавиш капо нулевое');
    w.eval('setActiveTrackCapo(3)');
    await sleep(150);
    assert.strictEqual(w.eval(`window.StruChordTracks.capo(${keysId})`), 0, 'и поставить его нельзя — модель не меняется');
    assert(!w.eval(`!!window.StruChordTracks.track(${keysId}).capo`), 'в дорожке поля capo не появилось');
    ok('Клавиши: капо нет ни в модели, ни в плашке');
  }

  // --- 8. Микшер и API: из интерфейса — то же значение, что и плашка -----
  {
    const guitarId = w.eval(`window.StruChordTracks.state().tracks[0].id`);
    w.eval(`window.StruChordTracks.setActive(${guitarId}); render(); resetHistory();`);
    await sleep(200);
    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'перед проверкой запись исходная');
    w.eval('setSongCapoFromUi(2)');
    await sleep(250);
    assert.strictEqual(w.eval('songCapo'), 2, 'выбор в микшере ставит капо песни');
    assert.deepStrictEqual(chords(), ['F#m', 'Bm', 'C#', ''],
      'и переписывает запись так же, как плашка: G#m → F#m, C#m → Bm, D# → C#');
    assert.strictEqual(key(), 'F#m', 'тональность тоже поехала на 2');
    w.eval('undoEdit()');
    await sleep(200);
    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''], 'одна отмена возвращает всё');
    assert.strictEqual(w.eval('songCapo'), 0, 'и капо песни');
    w.eval('setSongCapo(2)');
    await sleep(250);
    assert.deepStrictEqual(chords(), ['G#m', 'C#m', 'D#', ''],
      'программный setSongCapo (0.631) по-прежнему только поднимает звук');
    assert(Math.abs(w.eval('songStringFreqs()[0] / noteToFrequency(b39GuitarTuningNotes()[0])') - Math.pow(2, 2 / 12)) < 1e-6,
      'и его звук считается от капо песни');
    w.eval('setSongCapo(0)');
    await sleep(150);
    ok('Микшер и API: интерфейс меняет запись, программный setSongCapo 0.631 не тронут');
  }

  assert(!errors.length, 'по ходу прогона ошибок нет: ' + errors.join(' | '));
}

runLive()
  .then(() => {
    console.log('\nитого: ' + passed + ' ok, 0 FAIL');
    process.exit(0);
  })
  .catch((e) => {
    console.error('\nFAIL: ' + (e && e.message ? e.message : e));
    console.error(e && e.stack ? e.stack.split('\n').slice(0, 6).join('\n') : '');
    console.error('\nитого: ' + passed + ' ok, 1 FAIL');
    process.exit(1);
  });
