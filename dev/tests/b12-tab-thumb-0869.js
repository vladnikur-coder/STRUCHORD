'use strict';
// 0.869 · таб-миниатюра: все такты вставки + линейка долей по РЕАЛЬНЫМ
// координатам alphaTab. Чистый Node + vm (без зависимостей и без браузера).
//
// Падал на коде 0.868:
//   • миниатюра брала первый <svg> из нескольких (только первый такт);
//   • линейка считалась равномерно по ширине карточки, поэтому ключ TAB и
//     размер слева сдвигали числа на 1–3 доли от нот.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'STRUCHORD.html'), 'utf8');

const plain = (x) => JSON.parse(JSON.stringify(x));
let passed = 0;
function ok(msg) {
  passed++;
  console.log('  ok  ' + msg);
}

function sliceBetween(startMarker, endMarker, label) {
  const i0 = HTML.indexOf(startMarker);
  assert(i0 >= 0, `start marker not found (${label})`);
  const i1 = HTML.indexOf(endMarker, i0 + startMarker.length);
  assert(i1 > i0, `end marker not found (${label})`);
  return HTML.slice(i0, i1);
}

function extractFn(name) {
  const marker = '\nfunction ' + name + '(';
  const i0 = HTML.indexOf(marker);
  assert(i0 >= 0, `function ${name} not found`);
  const i1 = HTML.indexOf('\n}\n', i0);
  assert(i1 > i0, `end of function ${name} not found`);
  return HTML.slice(i0 + 1, i1 + 2);
}

// =====================================================================
// 1. Статические инварианты 0.871
// =====================================================================
{

  // А: все такты в одной строке, картинка выбирается по площади.
  assert(
    HTML.includes('tabThumbApi.settings.display.barsPerRow = built.barCount;'),
    'миниатюра печатает все такты в одной строке (barsPerRow)',
  );
  assert(
    HTML.includes('tabThumbApi.settings.display.barCountPerPartial = Math.max(10, built.barCount);'),
    'части рисунка не режутся на barCountPerPartial',
  );
  assert(HTML.includes('function tabThumbBigSvg(host)'), 'выбор главного рисунка alphaTab');
  assert(!/tabThumbHost\.querySelector\('svg'\)/.test(HTML), 'первый <svg> больше не берётся');

  // Б: линейка считается по visualBounds долей, а не по сетке карточки.
  assert(HTML.includes('function tabThumbBeatAnchors(built)'), 'якоря долей из boundsLookup');
  assert(HTML.includes('function tabThumbRulerMarks('), 'чистая арифметика линейки');
  assert(HTML.includes('function tabThumbRulerHtml('), 'сборка линейки');
  assert(
    HTML.includes("root.querySelector('[data-tab-counts]')"),
    'линейка накладывается на карточку вместе с картинкой',
  );
  assert(
    !HTML.includes('const fullRowRuler ='),
    'равномерная линейка buildInnerCounts у таба больше не рисуется',
  );
  // 0.877: линейка alphaTab осталась только там, где рисует alphaTab —
  // в Ленте. В редакторе песни стан свой («Только цифры»), и мелкой
  // линейки «1 1 и 2 2 та и та» в карточке больше нет.
  // 0.880: в клетке Ленты своя мини-линейка снята — счёт под вставкой
  // рисует общая линейка Ленты. Разметка под неё осталась там, где alphaTab
  // по-прежнему один: в окне редактора вставки (engine: 'alphatab').
  // 0.881: в Ленте стан тоже свой (режим «lenta»), поэтому мини-линейка
  // осталась только у alphaTab-картинки окна редактора вставки.
  assert(
    HTML.includes('const tabRuler = !inTimeline && thumbSpec'),
    'своя линейка карточки — у alphaTab-картинки везде, кроме Ленты (0.934)',
  );
  assert(
    HTML.includes('const inTimeline = !!(cellOpts && cellOpts.inTimeline);'),
    'разметка знает, что карточка в Ленте',
  );
  // 0.893: к флагу Ленты добавилось место вставки в такте (beatOffset) —
  // проверяем сам вызов, а не точную строку.
  assert(
    /renderTabInsertHtml\(sec, sq, parentTs, true, \{ isCell: true, ei, event: ev, inTimeline: true, beatOffset: tabBeatOffset \}\)/.test(HTML),
    'Лента по-прежнему помечает карточку как «в Ленте»',
  );
  assert(
    HTML.includes("(inTimeline ? ' tab-insert--lenta' : '')"),
    'карточка Ленты получает свой класс; стан рисует alphaTab (0.934)',
  );

  // 0.935: миниатюра печатается шире клетки — служебная зона (ключ TAB и
  // размер) съедала ширину тактов в раскладке, ноты в узкой клетке слипались.
  assert(
    HTML.includes('const renderWidth = Math.round(width) + Math.min(160, Math.max(88, Math.round(width * 0.15)));'),
    'миниатюра рендерится шире клетки (0.935)',
  );
  assert(
    HTML.includes('const alphaTab = tabThumbEnsureApi(renderWidth);'),
    'мастерская получает ширину рендера, а не клетки (0.935)',
  );

  // 0.936: глифы служебной зоны (ключ TAB и размер) срезаются из картинки
  // по onNotesX первой доли — в Ленте размер был виден на стане.
  assert(
    HTML.includes('onX: Number.isFinite(bb.onNotesX) ? bb.onNotesX : vb.x,'),
    'якоря долей несут onNotesX (0.936)',
  );
  assert(
    HTML.includes('x + tw / 2 < serviceRight - 6'),
    'тексты служебной зоны срезаются по центру глифа: первая «10» не удаляется (0.936/0.952)',
  );
  // 0.937/0.949: ритм миниатюр — по spec.dur: сетка с длительностями
  // alphaTab (ShowWithBeams) и без своей линейки; Лента и превью
  // редактора прежним путём (Hidden + линейка).
  assert(
    HTML.includes('? alphaTab.TabRhythmMode.ShowWithBars') && HTML.includes(': alphaTab.TabRhythmMode.Hidden;'),
    'ритм миниатюр гейтится spec.dur: сетка — балки ShowWithBars, прочие — Hidden (0.949/0.950)',
  );
  assert(HTML.includes('thumbSpecObj.dur = 1'), 'сетка ставит spec.dur рядом с nat (0.949)');
  assert(HTML.includes('!thumbSpecObj.dur'), 'в сетке разметки линейки счёта нет (0.949)');
  assert(HTML.includes('spec.dur ? 1 : 0'), 'nat/dur в ключе кэша миниатюр (0.949)');
  assert(
    HTML.includes('.tab-insert-body .tab-thumb svg { width: 100%; height: 100%; display: block; overflow: visible; }'),
    'балки у нижней кромки viewBox не режутся: overflow visible у картинки (0.951)',
  );
  assert(HTML.includes('spec && spec.dur ? 12 : 0'), 'сетке нижний запас системы под штили/балки (0.953)');
  assert(HTML.includes('serviceRight - 14'), 'кромка кадрирования — от центра первой ноты: «4/4» не остаётся в узкой клетке (0.954)');
  assert(HTML.includes('code === 57453') && HTML.includes('code >= 57472'), 'глифы ключа/размера удаляются группами g.at по кодам SMuFL левее первого бита (0.955/0.956)');

  // 0.938: тактовые черты — ровно на «1»: якоря несут barX, счёт кусочно-линеен
  // между чертами, Лента получает позиции черт в пейлоаде.
  assert(
    HTML.includes('barX: barBounds && barBounds.visualBounds'),
    'якоря несут левую кромку такта barX (0.938)',
  );
  assert(
    HTML.includes("tlCell.dataset.tabBars = JSON.stringify(payload.bars)"),
    'клетке Ленты отдаются позиции тактовых черт (0.938)',
  );
  assert(
    HTML.includes('let tabBarPts = null;'),
    'линейка Ленты ставит счёт по чертам стана (0.938)',
  );
  assert(
    HTML.includes('barRemap.timeX(m.node)') && HTML.includes('barRemap.timeX(p.startBeat)'),
    'счёт в сетке и Ленте — по общей функции времени timeX (0.942; точки Ленты — хелпер 0.945)',
  );
  assert(
    HTML.includes('const bars = tabThumbBarPoints(anchors, offB, spanB, barRemap);')
      && HTML.includes('fracOf(p.slotLeft + p.slotWidth)'),
    'пейлоад отдаёт Ленте границы тактов по timeX: «1» и конец (0.945)',
  );
  // Критерий владельца: глифы цифр только сдвигаются — конвейер миниатюры
  // не трогает кегль текста (глобальный страж transform="scale( — в
  // timeline-тесте).
  {
    const thumbRegion = HTML.slice(
      HTML.indexOf('function tabThumbSvgForCell('),
      HTML.indexOf('function tabThumbRulerHtml('),
    );
    assert(!thumbRegion.includes('font-size') && !thumbRegion.includes('fontSize'),
      'конвейер миниатюры не меняет кегль глифов (только сдвиг)');
  }
  assert(
    HTML.includes('tabThumbApi.settings.display.scale = 1.26;'),
    'миниатюры печатаются масштабом нотации 1.26 — цифры не меньше 12 px (0.943)',
  );

  assert(
    HTML.includes("tabThumbSvgForCell(svgEl, encodeURIComponent(JSON.stringify(outList)), offsetLeft, serviceRight, barRemap, firstBeatX0, !!(spec && spec.end), !!(spec && spec.cell), (spec && spec.rowL) || '', (Number(spec && spec.ar) || 0), Number(spec && spec.bp) || 0, width);"),
    'пейлоад передаёт границу служебной зоны, признак конца песни, выравнивание ячейки, левую черту ряда и аспект бокса в кадрирование (0.936/0.957/0.961/0.963)',
  );

  assert(
    HTML.includes('if (!songEnd && thick)') && HTML.includes('spec.end ? 1 : 0')
      && HTML.includes('function tabInsertEndsSong(')
      && HTML.includes('tabInsertEndsSong(sec, sq, isCell, ei)')
      && HTML.includes('по рядам линий, доходящим до правого края')
      && HTML.includes('thickRight - thinRight')
      && HTML.includes('thumbSpecObj.cell = 1')
      && HTML.includes("'xMaxYMid meet'"),
    'финальная черта убирается, только если таб не кончается песней; end/cell в ключе кэша; одинарная черта двигается к границе ячейки, картинка ячейки прижата вправо (0.957/0.959/0.960/0.961)',
  );

  // Ключ TAB и размер слева кадрируются — иначе первая нота уезжает под 2–3-ю долю.
  assert(HTML.includes('function tabThumbSvgForCell(svgEl, outFretList = \'\', offsetLeft = 0, serviceRight = 0, barRemap = null, firstBeatX0 = 0, songEnd = false, alignRight = false, leftBar = \'\', fitAspect = 0, blockPadPx = 0, thumbWPx = 0)'),
    'картинка кадрируется по offsetLeft и режет служебную зону (0.936/0.957/0.961/0.963)');

  // 0.963: логика «рядов-систем» по снимку владельца с копиями таба:
  // ряд сетки открывается/закрывается чертой, внутри ряда стыки
  // бесшовные, начало песни — открывающая зеркальная черта.
  assert(
    HTML.includes('function tabThumbMarkRows()')
      && HTML.includes("'.squares-list .square-inner'")
      && HTML.includes("'tab-row-first'")
      && HTML.includes("'tab-row-last'")
      && HTML.includes('function tabInsertStartsSong(')
      && HTML.includes('data-tab-start')
      && HTML.includes("leftBar === 'open'")
      && HTML.includes("'xMinYMid meet'")
      && HTML.includes('viewBoxExtraW')
      && HTML.includes('spec.ar')
      && HTML.includes('.tab-row-last') && HTML.includes('margin-right: 0'),
    'ряды-системы: разметка крайних ячеек, открывающая черта начала песни, расширение viewBox под аспект, CSS краёв ряда (0.963)',
  );

  // 0.964: масштаб стана един во всех сеточных ячейках: fitAspect
  // получают все сеточные миниатюры (spec.cell), расширение viewBox
  // работает в обе стороны (узкая ячейка — сужение до аспекта бокса).
  assert(
    HTML.includes('(rowL || spec.cell)')
      && HTML.includes('ext < -2')
      && HTML.includes('viewBoxExtraW = ext'),
    'единый масштаб: аспект бокса всем сеточным ячейкам, отрицательный ext сужает viewBox (0.964)',
  );

  // 0.966: открывающая черта блока не режется overflow квадрата:
  // svg блока растянут на падбокс (0.941), черту сдвигаем на
  // 0.625rem в единицах viewBox.
  assert(
    HTML.includes('blockPadPx')
      && HTML.includes('thumbWPx')
      && HTML.includes('spec.bp') && HTML.includes('0.625 * ((typeof getComputedStyle'),
    'открывающая черта блока: сдвиг на растяжение падбокса в единицах viewBox (0.966)',
  );

  // 0.972: перепечатки по зуму больше нет (0.967 отменён): сетка и
  // блоки печатаются по базовой ширине (tabThumbGridBase), растяжение
  // после жеста остаётся и снимается на 100%, ресайз окна
  // пересчитывает от базовой ширины. thumbRefH остался (аспект
  // блока в базовых единицах).
  assert(
    !HTML.includes('function scheduleTabThumbZoomRescan()')
      && !HTML.includes('function tabThumbZoomRescan()')
      && HTML.includes('function tabThumbGridBase(spec, measuredRaw)')
      && HTML.includes("addEventListener('resize', tabThumbOnResize)")
      && HTML.includes('thumbRefH'),
    'зум без перепечатки: печать по базовой ширине, растяжение оседает, ресайз пересчитывает от базы (0.972)',
  );

  // 0.968: на время жеста зума сеточные картинки растягиваются
  // только по горизонтали (высота зафиксирована, none, текст и
  // вертикали компенсируются k).
  // 0.969: текст компенсируется только атрибутным transform
  // вокруг центра из getBBox — без CSS transform/transform-box
  // (Safari на SVG <text> их не гарантирует, цифры уезжали).
  // 0.970: разрывы струн пересчитываются по сегментам, концы балок
  // на краях штилей — через tabThumbRemapPathD (z срезается).
  // 0.972: после жеста растяжение оседает (цикл сам останавливается,
  // атрибуты не снимаются); снятие — только на 100%.
  const stretchSrc = HTML.slice(
    HTML.indexOf('function tabThumbStretchSnapshot'),
    HTML.indexOf('function tabThumbZoomFactor'),
  );
  assert(
    HTML.includes('function ensureTabThumbZoomStretch()')
      && HTML.includes("'.squares-list .tab-thumb svg'")
      && HTML.includes("setAttribute('preserveAspectRatio', 'none')")
      && stretchSrc.includes('getBBox()')
      && stretchSrc.includes("setAttribute('transform'")
      && stretchSrc.includes('tabThumbRemapPathD')
      && stretchSrc.includes('hGroups')
      && stretchSrc.includes("setAttribute('d'")
      && !stretchSrc.includes('transformBox')
      && !stretchSrc.includes('style.transform')
      && !stretchSrc.includes('scaleX(')
      && HTML.includes('function teardownTabThumbZoomStretch()')
      && stretchSrc.includes('const gesturing =')
      && HTML.includes('tabThumbStretchAfterPrint'),
    'жест зума: горизонтальное растяжение картинок сетки с компенсацией текста и вертикалей; после жеста оседает, снятие на 100% (0.968/0.969/0.970/0.972)',
  );

  // 0.880: таб-клетка БОЛЬШЕ НЕ пропускает общий счёт — наоборот, счёт под
  // вставкой теперь приходит из общей линейки (дробление — по самой мелкой
  // ноте вставки, см. tabTimelineRulerSteps).
  assert(
    !/renderRhythmTrack[\s\S]{0,8000}if \(ev\.isTab\) return;/.test(HTML),
    'общий счёт Ленты доходит до таб-клетки (0.880)',
  );
  assert(
    HTML.includes('? tabTimelineRulerSteps(sq, ev)'),
    'дробление счёта под вставкой берётся из её нот',
  );
  ok('Статические инварианты 0.871: версия, SW, все такты, линейка по координатам, кадрирование, лента');
}

// =====================================================================
// 2. Арифметика линейки: позиции чисел равны позициям долей alphaTab
// =====================================================================
const rulerCode = [
  extractFn('tabThumbRulerMarks'),
  extractFn('tabThumbRulerGradient'),
  extractFn('tabThumbRulerSteps'),
  extractFn('tabThumbBarRemap'),
  extractFn('tabThumbBarPoints'),
  extractFn('tabThumbRemapPathD'),
  extractFn('tabThumbPathXs'),
  extractFn('tabThumbPathCenterX'),
  extractFn('tabThumbSvgPlacementCx'),
  extractFn('tabThumbRulerHtml'),
  extractFn('tabThumbBlockEdgeRemap'),
].join('\n');

function makeRuler(anchorsOverride) {
  const sandbox = {
    console,
    Math,
    Number,
    String,
    Array,
    Map,
    Object,
    parseFloat,
    tabInsertNoteDuration: (n) => n.dur * (n.dots === 1 ? 1.5 : 1) * (n.triplet === true ? 2 / 3 : 1),
    getGridUnitsPerBar: () => 4,
    globalTimeSig: '4/4',
    countLabelFor: (absBeat, subIndex, stepsPerBeat, beatsPerBar) => {
      if (subIndex === 0) {
        if (Math.abs(absBeat - Math.round(absBeat)) > 1e-6) return '';
        return String(Math.round(absBeat) % beatsPerBar + 1);
      }
      if (stepsPerBeat === 2) return subIndex === 1 ? 'и' : '';
      if (stepsPerBeat === 3) return ['', 'та', 'ти'][subIndex] || '';
      if (stepsPerBeat === 4) return ['', 'та', 'и', 'та'][subIndex] || '';
      return '';
    },
    tabThumbBeatAnchors: () => anchorsOverride,
  };
  vm.createContext(sandbox);
  vm.runInContext(
    rulerCode + '\nglobalThis.__api = { tabThumbRulerMarks, tabThumbRulerSteps, tabThumbRulerHtml, tabThumbBarRemap, tabThumbBarPoints, tabThumbRemapPathD, tabThumbPathXs, tabThumbPathCenterX, tabThumbSvgPlacementCx, tabThumbBlockEdgeRemap };',
    sandbox,
  );
  return sandbox.__api;
}

// Один такт 4/4 при ширине 320: ключ TAB и размер съедают 65 px, доли стоят
// там, где их нарисовал alphaTab (последняя шире — место под тактовую черту).
const oneBar = [
  { start: 0, dur: 1, x0: 67.1, x1: 126.4, bar: 0, placeholder: false },
  { start: 1, dur: 1, x0: 126.4, x1: 185.7, bar: 0, placeholder: false },
  { start: 2, dur: 1, x0: 185.7, x1: 245.0, bar: 0, placeholder: false },
  { start: 3, dur: 1, x0: 245.0, x1: 308.4, bar: 0, placeholder: false },
];
{
  const api = makeRuler(oneBar);
  const marks = api.tabThumbRulerMarks(oneBar, 4, 1, 4);
  assert.strictEqual(marks.length, 4, 'четыре доли — четыре числа');
  assert.deepStrictEqual(plain(marks.map((m) => m.label)), ['1', '2', '3', '4'], 'номера долей 1–4');
  // 0.946 (модель GP): счёт — на естественных местах долей alphaTab
  // (якоря x0), без равномерной сетки такта.
  const fixed1 = [67.1, 126.4, 185.7, 245.0];
  assert.deepStrictEqual(
    plain(marks.map((m) => Math.round(m.x * 10) / 10)),
    plain(fixed1),
    'числа стоят на естественных якорях долей (0.946)',
  );
  // Старое поведение (равномерно по ширине) дало бы 0/80/160/240: первая нота
  // стояла на нуле, а звучала под второй-третьей долей. Новая линейка сдвинута
  // на 67 px вправо — ровно на ширину ключа TAB и размера.
  const uniform = [0, 80, 160, 240];
  assert(
    Math.abs(marks[0].x - uniform[0]) > 40,
    'первая доля сдвинута на 67 px от края — это и была «нота под 2–3-й долей»',
  );
  assert(
    Math.abs(marks[0].x - 67.1) < 1e-6,
    'сетка начинается у первой доли (67.1), а не у края карточки',
  );
  ok('Один такт: числа ровно на якорях долей alphaTab (67.1/126.4/185.7/245.0)');
}

// Три такта: второй такт начинается своей долей, а не посередине карточки.
{
  const threeBars = oneBar.map((a) => ({ ...a, x0: a.x0 - 67.1 + 2, x1: a.x1 - 67.1 + 2 })).concat([
    { start: 4, dur: 1, x0: 171.6, x1: 194.1, bar: 1, placeholder: false },
    { start: 5, dur: 1, x0: 194.1, x1: 216.6, bar: 1, placeholder: false },
    { start: 6, dur: 1, x0: 216.6, x1: 239.1, bar: 1, placeholder: false },
    { start: 7, dur: 1, x0: 239.1, x1: 265.7, bar: 1, placeholder: false },
    { start: 8, dur: 4, x0: 276.2, x1: 308.5, bar: 2, placeholder: true },
  ]);
  const api = makeRuler(threeBars);
  const marks = api.tabThumbRulerMarks(threeBars, 12, 1, 4);
  assert.strictEqual(marks.length, 8, 'восемь записанных долей из трёх тактов — восемь чисел');
  assert.deepStrictEqual(
    plain(marks.map((m) => m.label)),
    ['1', '2', '3', '4', '1', '2', '3', '4'],
    'счёт перезапускается на каждом такте',
  );
  const barOne = marks.filter((m) => m.node < 8);
  // 0.938: стыки тактов — на реальных чертах стана: второй такт начинается
  // на 171.6 (его barX), внутри такта узлы — равномерно между чертами.
  assert(
    Math.abs(barOne[0].x - 2) < 1e-6 && Math.abs(barOne[4].x - 171.6) < 1e-6,
    '«1» второго такта ровно на его тактовой черте (171.6)',
  );
  assert(
    Math.abs(barOne[5].x - 194.1) < 1e-6,
    'вторая доля второго такта — на своей цифре alphaTab (194.1, 0.946)',
  );
  assert(
    marks.every((m) => Math.abs(m.x - 276.2) > 1e-6),
    'полностью пустой хвостовой такт не подписывается (целая пауза-заглушка узкая)',
  );
  ok('Три такта: числа на естественных местах долей, хвост без цифр (0.946)');

// 0.939: первый такт якорится на первую цифру (onX), а не на barX в
// обрезанной служебной зоне; второй такт — по-прежнему на черте (barX).
{
  const firstGap = [
    { start: 0, dur: 1, x0: 40, x1: 100, onX: 110, barX: 40, bar: 0, placeholder: false },
    { start: 1, dur: 1, x0: 100, x1: 160, onX: 170, barX: 40, bar: 0, placeholder: false },
    { start: 2, dur: 1, x0: 160, x1: 220, onX: 230, barX: 40, bar: 0, placeholder: false },
    { start: 3, dur: 1, x0: 220, x1: 280, onX: 290, barX: 40, bar: 0, placeholder: false },
    { start: 4, dur: 1, x0: 290, x1: 350, onX: 360, barX: 280, bar: 1, placeholder: false },
  ];
  const api = makeRuler(firstGap);
  const marks = api.tabThumbRulerMarks(firstGap, 8, 1, 4);
  assert(Math.abs(marks[0].x - 110) < 1e-6,
    '«1» первого такта — под первой цифрой (onX=110), не на кромке в обрезанной зоне (barX=40)');
  assert(Math.abs(marks[1].x - 170) < 1e-6,
    'вторая доля — ровно на своей цифре (onX=170, 0.946)');
  assert(Math.abs(marks[4].x - 360) < 1e-6,
    '«1» второго такта — под его первой цифрой (onX=360), не на черте (0.946)');
  ok('Первый такт: «1» под первой цифрой; каждая доля — на своей цифре каждая доля — на своей цифре (0.946)');
}
}

// Долгая нота: узлы внутри неё интерполируются, но не теряются.
{
  const half = [{ start: 0, dur: 2, x0: 30, x1: 130, bar: 0, placeholder: false }];
  const api = makeRuler(half);
  const marks = api.tabThumbRulerMarks(half, 2, 1, 4);
  assert.deepStrictEqual(plain(marks.map((m) => m.label)), ['1', '2'], 'половинная подписана и на второй доле');
  assert(Math.abs(marks[1].x - 80) < 1e-6, 'вторая доля — середина половинной');
  ok('Половинная нота: вторая доля стоит на своём месте внутри неё');
}

// Восьмые: счёт «1 и 2 и», шаг дробится.
{
  const eighths = [];
  for (let i = 0; i < 8; i++) eighths.push({ start: i / 2, dur: 0.5, x0: 40 + i * 30, x1: 70 + i * 30, bar: 0, placeholder: false });
  const api = makeRuler(eighths);
  assert.strictEqual(api.tabThumbRulerSteps(eighths), 2, 'восьмые дают шаг 1/2');
  const marks = api.tabThumbRulerMarks(eighths, 4, 2, 4);
  assert.deepStrictEqual(
    plain(marks.map((m) => m.label)),
    ['1', 'и', '2', 'и', '3', 'и', '4', 'и'],
    'счёт восьмыми: 1 и 2 и 3 и 4 и',
  );
  ok('Восьмые: счёт «1 и 2 и 3 и 4 и» на своих узлах');
}

// =====================================================================
// 3. Сборка линейки: проценты от обрезанной картинки
// =====================================================================
{
  const api = makeRuler(oneBar);
  const noCrop = api.tabThumbRulerHtml({}, { b: 4, t: '4/4' }, 320, 0);
  const lefts = [...noCrop.counts.matchAll(/left:([\d.]+)%/g)].map((m) => Number(m[1]));
  assert.deepStrictEqual(
    plain(lefts.map((v) => Math.round((v / 100) * 320 * 10) / 10)),
    plain([12, 80, 160, 240]),
    'без кадрирования доли стоят по функции времени: четверти пролёта, первая прижата на 12 px (0.944)',
  );
  const cropped = api.tabThumbRulerHtml({}, { b: 4, t: '4/4' }, 320, 61.076);
  const cropLefts = [...cropped.counts.matchAll(/left:([\d.]+)%/g)].map((m) => Number(m[1]));
  assert(
    Math.abs(cropLefts[1] - lefts[1]) < 0.01 && Math.abs(cropLefts[2] - lefts[2]) < 0.01 && Math.abs(cropLefts[3] - lefts[3]) < 0.01,
    'кадрирование не двигает четверти: позиции — доли пролёта viewBox (0.944)',
  );
  assert(cropLefts[0] > lefts[0], 'первая подпись в обрезанном пролёте прижата сильнее (12 px от кромки)');
  assert(
    Math.round((cropLefts[0] / 100) * 320 * 10) / 10 === 14.8,
    'крайняя-левая подпись вжата на 12 px от кромки (0.939; было 7.4 — резалась скруглением)',
  );
  assert(/is-edge/.test(cropped.counts), 'крайняя левая цифра прижата к кромке, а не центрирована');
  assert(/is-downbeat/.test(cropped.counts), '«1» выделена как сильная доля');
  assert(cropped.ticks.includes('--color-tick-line'), 'засечки долей окрашены токеном темы');
  assert(cropped.subticks === '', 'при целых долях подсетка не рисуется');
  const eighthHtml = api.tabThumbRulerHtml({}, { b: 4, t: '4/4' }, 320, 0);
  assert(eighthHtml.subticks === '', 'шаг 1 не даёт подсетки');
  ok('Сборка: проценты считаются от обрезанной картинки, «1» у кромки, засечки из токена темы');
}


// 3b. 0.946 (модель GP): сетка (spec.nat) — линейка по естественным
// якорям alphaTab, без перераспределения и без timeX-четвертей.
{
  const apiNat = makeRuler(oneBar);
  const nat = apiNat.tabThumbRulerHtml({}, { b: 4, t: '4/4', nat: 1 }, 320, 0);
  const natLefts = [...nat.counts.matchAll(/left:([\d.]+)%/g)].map((m) => Number(m[1]));
  assert.deepStrictEqual(
    plain(natLefts.map((v) => Math.round((v / 100) * 320 * 10) / 10)),
    plain([67.1, 126.4, 185.7, 245.0]),
    'spec.nat: числа ровно на якорях долей (0.946)',
  );
  assert(HTML.includes('thumbSpecObj.nat = 1'), 'сетка ставит spec.nat (0.946)');
  assert.strictEqual(
    HTML.split('spec && spec.nat ? null : tabThumbBarRemap').length - 1, 2,
    'nat отключает remap в пейлоаде и линейке (0.946)',
  );
  ok('Сетка (spec.nat): линейка по естественным местам alphaTab');
}

// =====================================================================
// 4. 0.940: такты перераспределяются по слотам карточки (границы ховера)
// =====================================================================
{
  // alphaTab разложил такты неравномерно: barX на 30 / 210 / 410 при
  // off=20 и ширине картинки 450. Слоты по долям: границы на 0, 1/3, 2/3
  // пролёта [0, 410] обрезанной картинки.
  const anchors940 = [
    { start: 0, dur: 1, x0: 90, x1: 120, onX: 90, barX: 30, bar: 0, placeholder: false },
    { start: 1, dur: 1, x0: 120, x1: 150, onX: 120, barX: 30, bar: 0, placeholder: false },
    { start: 2, dur: 1, x0: 150, x1: 180, onX: 150, barX: 30, bar: 0, placeholder: false },
    { start: 3, dur: 1, x0: 180, x1: 210, onX: 180, barX: 30, bar: 0, placeholder: false },
    { start: 4, dur: 1, x0: 210, x1: 260, onX: 210, barX: 210, bar: 1, placeholder: false },
    { start: 5, dur: 1, x0: 260, x1: 310, onX: 260, barX: 210, bar: 1, placeholder: false },
    { start: 6, dur: 1, x0: 310, x1: 360, onX: 310, barX: 210, bar: 1, placeholder: false },
    { start: 7, dur: 1, x0: 360, x1: 410, onX: 360, barX: 210, bar: 1, placeholder: false },
    { start: 8, dur: 1, x0: 410, x1: 415, onX: 410, barX: 410, bar: 2, placeholder: false },
    { start: 9, dur: 1, x0: 415, x1: 420, onX: 415, barX: 410, bar: 2, placeholder: false },
    { start: 10, dur: 1, x0: 420, x1: 425, onX: 420, barX: 410, bar: 2, placeholder: false },
    { start: 11, dur: 1, x0: 425, x1: 430, onX: 425, barX: 410, bar: 2, placeholder: false },
  ];
  const api = makeRuler(anchors940);
  const remap = api.tabThumbBarRemap(anchors940, 20, 12);
  assert(remap, 'отображение тактов построено для трёх тактов');
  assert(Math.abs(remap.apply(10)) < 1e-9, 'начало пролёта остаётся на месте (0)');
  assert(Math.abs(remap.apply(190) - 410 / 3) < 1e-6, 'черта второго такта переехала на слот 1/3');
  assert(Math.abs(remap.apply(390) - (2 * 410) / 3) < 1e-6, 'черта третьего такта переехала на слот 2/3');
  assert(Math.abs(remap.apply(410) - 410) < 1e-9, 'конец пролёта остаётся на месте');
  // 0.944: один такт идёт по той же функции времени (Лента без этого не
  // сходилась); null остался только для таба без настоящих нот.
  assert(
    api.tabThumbBarRemap([{ start: 0, dur: 1, x0: 0, x1: 10, bar: 0, placeholder: true }], 0, 4) === null,
    'пустой (только placeholder) таб не перераспределяется',
  );
  {
    const anchors1 = [
      { start: 0, dur: 1, x0: 70, x1: 100, onX: 80, barX: 10, bar: 0, placeholder: false },
      { start: 1, dur: 1, x0: 100, x1: 150, onX: 110, barX: 10, bar: 0, placeholder: false },
      { start: 2, dur: 1, x0: 150, x1: 210, onX: 170, barX: 10, bar: 0, placeholder: false },
      { start: 3, dur: 1, x0: 210, x1: 290, onX: 240, barX: 10, bar: 0, placeholder: false },
    ];
    const remap1 = api.tabThumbBarRemap(anchors1, 0, 4, 290);
    assert(remap1 && Math.abs(remap1.dRatio - 0.25) < 1e-9, 'один такт: d — inset единственного такта');
    assert(Math.abs(remap1.timeX(0) - 72.5) < 1e-6, 'один такт: «1» на отступе d от левого края');
    assert(Math.abs(remap1.apply(80) - 72.5) < 1e-6, 'один такт: первая цифра едет ровно в timeX(0)');
    assert(Math.abs(remap1.apply(10)) < 1e-9, 'один такт: черта — на левой границе');
  }

  // 0.945: точки Ленты — «1» И конец каждого такта. Интерполятор
  // renderRhythmTrack тянет между точками прямую: со старым набором
  // (только «1»-точки) шаг внутри такта был slotWidth/4, а у цифр —
  // (slotWidth-d)/4, и счёт отставал к концу такта на d. Проверяем
  // симуляцией интерполятора на якорях с ненулевым d.
  {
    const anchorsD = anchors940.map((a) => ({ ...a }));
    anchorsD[4].onX = 240; // первая цифра 2-го такта: inset 30 от черты 210
    anchorsD[8].onX = 440; // первая цифра 3-го такта: inset 30 от черты 410
    const remapD = api.tabThumbBarRemap(anchorsD, 20, 12);
    assert(remapD && remapD.dRatio > 0.1, 'контрольный случай с ненулевым d');
    const pts = api.tabThumbBarPoints(anchorsD, 20, 410, remapD);
    assert.strictEqual(pts.length, 6, 'по две точки на такт: «1» и конец');
    assert.deepStrictEqual(plain(pts.map((p) => p.start)), plain([0, 4, 4, 8, 8, 12]), 'дубли стыков на своих местах');
    const endFracs = pts.filter((p, i) => i % 2 === 1).map((p) => p.frac * 410);
    assert(
      Math.abs(endFracs[0] - 410 / 3) < 1e-3 && Math.abs(endFracs[1] - (2 * 410) / 3) < 1e-3 && Math.abs(endFracs[2] - 410) < 1e-3,
      'концы тактов — на границах слотов',
    );
    const track = pts.map((p) => ({ node: p.start, x: p.frac * 410 }));
    track.push({ node: 12, x: 410 }); // финальная точка renderRhythmTrack
    const interp = (beatPos) => {
      let pi = track.length - 2;
      while (pi > 0 && beatPos < track[pi].node - 1e-9) pi -= 1;
      const p0 = track[pi], p1 = track[pi + 1];
      if (!(p1.node > p0.node)) return p0.x;
      const f = Math.min(1, Math.max(0, (beatPos - p0.node) / (p1.node - p0.node)));
      return p0.x + f * (p1.x - p0.x);
    };
    for (let tt = 0; tt <= 11.5; tt += 0.5) {
      assert(Math.abs(interp(tt) - remapD.timeX(tt)) < 1e-3, `линейка Ленты = timeX в точке ${tt}`);
    }
    assert(Math.abs(interp(4) - remapD.timeX(4)) < 1e-3, 'на стыке — «1» второго такта');
    assert(Math.abs(interp(8) - remapD.timeX(8)) < 1e-3, 'на стыке — «1» третьего такта');
    const fb = api.tabThumbBarPoints(anchorsD, 20, 410, null);
    assert.strictEqual(fb.length, 3, 'без отображения — прежние точки по тактам (0.938)');
  }

  const html = api.tabThumbRulerHtml({}, { b: 12, t: '4/4' }, 450, 20);
  const lefts = [...html.counts.matchAll(/left:([\d.]+)%/g)].map((m) => Number(m[1]));
  assert(lefts.length === 12, 'подписи всех 12 долей на месте');
  assert(Math.abs(lefts[0] - 2.7907) < 0.01, '«1» первого такта при d=0 прижата на 12 px от кромки (0.942)');
  assert(Math.abs(lefts[4] - 33.3333) < 0.01, '«1» второго такта — на границе слота 1/3 пролёта viewBox (0.941)');
  assert(Math.abs(lefts[8] - 66.6667) < 0.01, '«1» третьего такта — на границе слота 2/3 пролёта viewBox (0.941)');

  // 0.941: целевой пролёт — ширина viewBox: границы строго на третях span.
  const remapW = api.tabThumbBarRemap(anchors940, 20, 12, 430);
  assert(remapW && Math.abs(remapW.apply(190) - 430 / 3) < 1e-6, 'spanW: черта второго такта на 1/3 пролёта viewBox');
  assert(Math.abs(remapW.apply(410) - 430) < 1e-9, 'spanW: конец пролёта — правый край viewBox');
  // 0.941: дуга связки (относительный путь) сдвигается по центру из точек
  // пути, а не по пустому getBBox() отцепленного клона.
  assert(Math.abs(api.tabThumbPathCenterX('M100 50c10-20 30-20 40 0') - 120) < 1e-9,
    'центр относительной дуги считается по точкам пути');
  assert(api.tabThumbSvgPlacementCx({ getAttribute: () => 'translate(100 20) scale(2)' }, 10) === 120,
    'placement локальной координаты учитывает translate+scale элемента');
  assert(HTML.includes('.tab-insert:not(.tab-insert--cell):not(.tab-insert--lenta) .tab-thumb svg'),
    'блок в сетке: картинка во всю ширину падбокса карточки (0.941)');
  assert(HTML.includes('width: calc(100% + 1.25rem);') && HTML.includes('margin-left: -0.625rem;'),
    'поля карточки компенсированы отрицательными отступами (0.941)');

  const F = (v) => 20 + remap.apply(v - 20);
  // 0.942: единая функция времени. Отступ d — медиана «первая цифра −
  // черта» по тактам, кроме первого; якорь доли (onX) отображается
  // ровно в timeX(старт доли), черта — на границе слота.
  const anchorsD = [
    { start: 0, dur: 1, x0: 30, x1: 60, onX: 30, barX: 0, bar: 0, placeholder: false },
    { start: 1, dur: 1, x0: 60, x1: 90, onX: 60, barX: 0, bar: 0, placeholder: false },
    { start: 2, dur: 1, x0: 90, x1: 120, onX: 90, barX: 0, bar: 0, placeholder: false },
    { start: 3, dur: 1, x0: 120, x1: 150, onX: 120, barX: 0, bar: 0, placeholder: false },
    { start: 4, dur: 1, x0: 170, x1: 220, onX: 170, barX: 150, bar: 1, placeholder: false },
    { start: 5, dur: 1, x0: 220, x1: 270, onX: 220, barX: 150, bar: 1, placeholder: false },
    { start: 6, dur: 1, x0: 270, x1: 320, onX: 270, barX: 150, bar: 1, placeholder: false },
    { start: 7, dur: 1, x0: 320, x1: 370, onX: 320, barX: 150, bar: 1, placeholder: false },
  ];
  const remapD = api.tabThumbBarRemap(anchorsD, 0, 8, 370);
  assert(remapD && Math.abs(remapD.dRatio - 20 / 220) < 1e-9, 'd — доля слота от inset такта (кроме первого)');
  assert(Math.abs(remapD.timeX(0) - 185 * (20 / 220)) < 1e-6, '«1» первого такта на отступе d от левого края');
  assert(Math.abs(remapD.timeX(4) - (185 + 185 * (20 / 220))) < 1e-6, '«1» второго такта на отступе d от его черты');
  assert(Math.abs(remapD.timeX(2) - (185 * (20 / 220) + 0.5 * (185 - 185 * (20 / 220)))) < 1e-6, 'середина такта — по линейной функции времени');
  assert(Math.abs(remapD.apply(170) - remapD.timeX(4)) < 1e-6, 'цифра первой доли едет ровно в timeX своей доли');
  assert(Math.abs(remapD.apply(150) - 185) < 1e-9, 'черта второго такта — на границе слота, а не на timeX');

  assert(
    api.tabThumbRemapPathD('M30 5L210 5H410V430', F) === 'M 20 5 L 156.67 5 H 293.33 V 430',
    'путь черты и линии стана переписывается по точкам через отображение',
  );
  assert(api.tabThumbRemapPathD('m10 5l20 0', F) === null, 'относительный путь не переписывается (сдвиг целиком)');
  ok('0.940/0.941/0.942: черты на границах слотов; цифры, счёт и засечки — по одной функции времени');
}

// =====================================================================
// 5. 0.947: гонка ширины печати — без раскладки не печатаем по запасу,
// готовую картинку с чужой шириной печати перепечатываем.
// =====================================================================
{
  const scanCode = [extractFn('tabThumbScan'), extractFn('tabThumbApply'), extractFn('tabThumbZoomFactor'), extractFn('tabThumbGridBase')].join('\n');
  const mkEl = (clientWidth, extra) => Object.assign({
    dataset: { tabThumb: encodeURIComponent(JSON.stringify({ n: [{ fret: 1 }], b: 4, t: '4/4', th: 'light' })) },
    clientWidth,
    parentElement: null,
    isConnected: true,
    hasAttribute: () => false,
    closest: () => null,
    querySelector: () => null,
    classList: { add() {} },
    innerHTML: '',
  }, extra || {});
  const sandbox = {
    console,
    TAB_THUMB_QUEUE: [],
    TAB_THUMB_PENDING: new Map(),
    TAB_THUMB_CACHE: new Map(),
    tabThumbFlush: () => {},
  };
  vm.createContext(sandbox);
  vm.runInContext(scanCode + '\nglobalThis.__scan = { tabThumbScan, tabThumbApply };', sandbox);
  const { tabThumbScan, tabThumbApply } = sandbox.__scan;

  const hidden = mkEl(0);
  tabThumbScan({ querySelectorAll: () => [hidden] });
  assert.strictEqual(sandbox.TAB_THUMB_QUEUE.length, 0, 'без раскладки (clientWidth 0): печать отложена');
  assert(!hidden.dataset.thumbDone, 'без раскладки: метки нет — следующий скан подберёт');
  assert.strictEqual(hidden.dataset.thumbWait, '1', 'без раскладки: счётчик повторов скана растёт (0.948)');

  const live = mkEl(800);
  tabThumbScan({ querySelectorAll: () => [live] });
  assert.strictEqual(sandbox.TAB_THUMB_QUEUE.length, 1, 'живая ширина: задание в очереди');
  assert.strictEqual(sandbox.TAB_THUMB_QUEUE[0].width, 800, 'ширина задания — живая (800)');

  const done = mkEl(820, { dataset: { tabThumb: live.dataset.tabThumb, thumbDone: '1', thumbW: '800' } });
  tabThumbScan({ querySelectorAll: () => [done] });
  assert.strictEqual(done.dataset.thumbDone, '1', 'совпадающая ширина: готовая картинка остаётся');
  assert.strictEqual(sandbox.TAB_THUMB_QUEUE.length, 1, 'совпадающая ширина: новой печати нет');

  const stale = mkEl(800, { dataset: { tabThumb: live.dataset.tabThumb, thumbDone: '1', thumbW: '320' } });
  tabThumbScan({ querySelectorAll: () => [stale] });
  assert(!stale.dataset.thumbDone, 'чужая ширина печати (320 при живой 800): метка снята');
  assert(
    [...sandbox.TAB_THUMB_PENDING.values()].some((j) => j.els.includes(stale)),
    'чужая ширина печати: элемент в задании на перепечать',
  );

  const narrow = mkEl(102);
  tabThumbScan({ querySelectorAll: () => [narrow] });
  assert(
    sandbox.TAB_THUMB_QUEUE.some((j) => j.els.includes(narrow) && j.width === 120),
    'узкая живая клетка (102 px): печатается с минимальных 120, а не висит на заглушке (0.948)',
  );

  const applied = mkEl(800);
  applied.dataset.thumbWait = '7';
  applied.parentElement = { querySelector: () => null };
  tabThumbApply(applied, { svg: '<svg></svg>', w: 800, bars: [], ticks: '', subticks: '', counts: '' });
  assert.strictEqual(applied.dataset.thumbW, '800', 'apply запоминает ширину печати на элементе');
  assert.strictEqual(applied.dataset.thumbWait, undefined, 'apply сбрасывает счётчик повторов');
  ok('Гонка ширины печати: без раскладки — отложить, с чужой шириной — перепечатать (0.947/0.948)');
}

// =====================================================================
// 6. 0.972: зум без перепечатки — печать по базовой ширине, растяжение
// остаётся после жеста, снимается на 100%; ресайз окна пересчитывает
// от базовой ширины.
// =====================================================================
{
  const scanCode972 = [
    extractFn('tabThumbScan'),
    extractFn('tabThumbApply'),
    extractFn('tabThumbZoomFactor'),
    extractFn('tabThumbGridBase'),
  ].join('\n');
  const mkEl972 = (clientWidth, specObj, extra) => Object.assign({
    dataset: { tabThumb: encodeURIComponent(JSON.stringify(specObj)) },
    clientWidth,
    parentElement: null,
    isConnected: true,
    hasAttribute: () => false,
    closest: () => null,
    querySelector: () => null,
    classList: { add() {} },
    innerHTML: '',
  }, extra || {});
  const blockSpec = { n: [{ fret: 1 }], b: 4, t: '4/4', th: 'light', nat: 1, dur: 1 };
  const cellSpec = { n: [{ fret: 1 }], b: 4, t: '4/4', th: 'light', nat: 1, dur: 1, cell: 1 };
  const lentaSpec = { n: [{ fret: 1 }], b: 4, t: '4/4', th: 'light' };
  const sandbox972 = {
    console,
    squareZoom: 2.5,
    TAB_THUMB_QUEUE: [],
    TAB_THUMB_PENDING: new Map(),
    TAB_THUMB_CACHE: new Map(),
    tabThumbFlush: () => {},
  };
  vm.createContext(sandbox972);
  vm.runInContext(scanCode972 + '\nglobalThis.__scan972 = { tabThumbScan, tabThumbGridBase, tabThumbZoomFactor };', sandbox972);
  const api972 = sandbox972.__scan972;

  assert.strictEqual(api972.tabThumbZoomFactor(), 2.5, '0.972: фактор зума из squareZoom');
  assert.strictEqual(api972.tabThumbGridBase(blockSpec, 2000), 800, '0.972: блок при 250% печатается по базовой 800');
  assert.strictEqual(api972.tabThumbGridBase(cellSpec, 2000), 800, '0.972: ячейка при 250% — базовая 800');
  assert.strictEqual(api972.tabThumbGridBase(lentaSpec, 2000), 2000, '0.972: Лента — живая ширина без деления');
  assert.strictEqual(api972.tabThumbGridBase(null, 2000), 2000, '0.972: без спеки — живая ширина');

  const blk = mkEl972(2000, blockSpec);
  api972.tabThumbScan({ querySelectorAll: () => [blk] });
  assert(
    sandbox972.TAB_THUMB_QUEUE.some((j) => j.els.includes(blk) && j.width === 800),
    '0.972: задание блока в очереди с базовой шириной 800 (живая 2000 при 250%)',
  );
  const cel = mkEl972(2000, cellSpec);
  api972.tabThumbScan({ querySelectorAll: () => [cel] });
  assert(
    sandbox972.TAB_THUMB_QUEUE.some((j) => j.els.includes(cel) && j.width === 800),
    '0.972: задание ячейки — базовая 800',
  );
  const len = mkEl972(2000, lentaSpec);
  api972.tabThumbScan({ querySelectorAll: () => [len] });
  assert(
    sandbox972.TAB_THUMB_QUEUE.some((j) => j.els.includes(len) && j.width === 2000),
    '0.972: Лента печатается по живой ширине 2000 (без изменений)',
  );

  const doneBlk = mkEl972(2000, blockSpec, { dataset: { tabThumb: encodeURIComponent(JSON.stringify(blockSpec)), thumbDone: '1', thumbW: '800' } });
  const jobsBefore = sandbox972.TAB_THUMB_QUEUE.length;
  api972.tabThumbScan({ querySelectorAll: () => [doneBlk] });
  assert.strictEqual(doneBlk.dataset.thumbDone, '1', '0.972: зум вырос, базовая та же — готовая картинка не протухает');
  assert.strictEqual(sandbox972.TAB_THUMB_QUEUE.length, jobsBefore, '0.972: перепечатки по зуму нет');

  const staleBlk = mkEl972(4000, blockSpec, { dataset: { tabThumb: encodeURIComponent(JSON.stringify(blockSpec)), thumbDone: '1', thumbW: '800' } });
  api972.tabThumbScan({ querySelectorAll: () => [staleBlk] });
  assert(!staleBlk.dataset.thumbDone, '0.972: базовая ширина ушла (800->1600) — метка снята, перепечатка по новой базе');
  assert(
    sandbox972.TAB_THUMB_QUEUE.some((j) => j.els.includes(staleBlk) && j.width === 1600),
    '0.972: перепечатка по новой базовой ширине 1600',
  );

  sandbox972.squareZoom = 1;
  assert.strictEqual(api972.tabThumbZoomFactor(), 1, '0.972: фактор на 100% — единица');
  assert.strictEqual(api972.tabThumbGridBase(blockSpec, 800), 800, '0.972: на 100% базовая равна живой');
  const blk1 = mkEl972(800, blockSpec);
  api972.tabThumbScan({ querySelectorAll: () => [blk1] });
  assert(
    sandbox972.TAB_THUMB_QUEUE.some((j) => j.els.includes(blk1) && j.width === 800),
    '0.972: на 100% блок печатается по живой 800',
  );

  assert(!HTML.includes('tabThumbZoomRescan'), '0.972: перепечатки по зуму в коде нет');
  assert(!HTML.includes('scheduleTabThumbZoomRescan'), '0.972: планировщика перепечатки по зуму нет');
  const afterPrintSrc = sliceBetween('function tabThumbStretchAfterPrint(el)', '\nfunction tabThumbZoomFactor', 'afterPrint 0.972');
  assert(afterPrintSrc.includes('tabThumbZoomFactor() <= 1.001'), '0.972: новая печать при зуме растягивается сразу (AfterPrint по факту зума)');
  ok('Зум без перепечатки: печать по базовой ширине, протухания по зуму нет, Лента без изменений (0.972)');
}

// =====================================================================
// 7. 0.968/0.969/0.970: растяжение по горизонтали на время жеста — снимок,
// компенсация при растяжении и сжатии, полное снятие; текст —
// атрибутным transform вокруг центра из getBBox, без CSS путей;
// разрывы струн — от исходных отрезков; концы балок на краях штилей
// — через tabThumbRemapPathD со срезом z (лиги/бенды не трогаем).
// =====================================================================
{
  const stretchCode = [
    extractFn('tabThumbStretchSnapshot'),
    extractFn('tabThumbStretchUpdateOne'),
    extractFn('teardownTabThumbZoomStretch'),
    extractFn('tabThumbStretchAfterPrint'),
    extractFn('tabThumbZoomFactor'),
    extractFn('tabThumbRemapPathD'),
    extractFn('tabThumbPathOwnTx'),
  ].join('\n');
  const mkRect = (x, w, h) => {
    const attrs = { x: String(x), y: '10', width: String(w), height: String(h) };
    return {
      getAttribute: (n) => (n in attrs ? attrs[n] : null),
      setAttribute: (n, v) => { attrs[n] = String(v); },
      removeAttribute: (n) => { delete attrs[n]; },
    };
  };
  // viewBox x=76 w=200 h=131; слева пара (тонкий 76+2, толстый 82+6),
  // штиль в середине, справа пара (260+2, 266+6, край 272);
  // служебный rect левее viewBox и горизонтальная балка — мимо.
  const rects = [mkRect(10, 3, 100), mkRect(76, 2, 100), mkRect(82, 6, 100), mkRect(150, 2, 80), mkRect(260, 2, 100), mkRect(266, 6, 100), mkRect(100, 40, 4)];
  // 0.969: тексты с getBBox и атрибутом transform; второй несёт
  // собственный transform translate(3 0) (матрица e=3).
  const mkText = (bb, orig, mtx) => {
    const attrs = {};
    if (orig !== null) attrs.transform = orig;
    const t = {
      style: {},
      textContent: '3',
      getAttribute: (n) => (n in attrs ? attrs[n] : null),
      setAttribute: (n, v) => { attrs[n] = String(v); },
      removeAttribute: (n) => { delete attrs[n]; },
      getBBox: () => ({ x: bb.x, y: bb.y, width: bb.width, height: bb.height }),
    };
    if (mtx) t.transform = { baseVal: { consolidate: () => ({ matrix: mtx }) } };
    return t;
  };
  const texts = [
    mkText({ x: 148, y: 20, width: 14, height: 22 }, null, null),
    mkText({ x: 100, y: 20, width: 20, height: 22 }, 'translate(3 0)', { a: 1, b: 0, c: 0, d: 1, e: 3, f: 0 }),
  ];
  const svg = {
    viewBox: { baseVal: { x: 76, y: 0, width: 200, height: 131 } },
    clientWidth: 200, clientHeight: 131,
    style: { height: '' },
    isConnected: true,
    _par: 'xMaxYMid meet',
    getAttribute(n) { return n === 'preserveAspectRatio' ? this._par : null; },
    setAttribute(n, v) { if (n === 'preserveAspectRatio') this._par = v; },
    removeAttribute(n) { if (n === 'preserveAspectRatio') this._par = null; },
    querySelectorAll(sel) { return sel === 'rect' ? rects : sel === 'text' ? texts : []; },
    closest() { return {}; },
  };
  const sandbox = { console };
  vm.createContext(sandbox);
  vm.runInContext(
    'let tabThumbStretchActive = false; let tabThumbStretchRecords = []; let tabThumbStretchRAF = 0;\n'
    + stretchCode
    + '\nglobalThis.__api = { tabThumbStretchSnapshot, tabThumbStretchUpdateOne, teardownTabThumbZoomStretch, tabThumbStretchAfterPrint,'
    + ' setRecs: (r) => { tabThumbStretchRecords = r; tabThumbStretchActive = true; }, getActive: () => tabThumbStretchActive };',
    sandbox,
  );
  const api = sandbox.__api;
  const rec = api.tabThumbStretchSnapshot(svg);
  assert(rec, 'снимок сделан');
  assert.strictEqual(svg.style.height, '131px', 'высота зафиксирована в px снимка');
  assert.strictEqual(svg._par, 'none', 'preserveAspectRatio=none на время жеста');
  assert.strictEqual(rec.rects.length, 5, 'вертикали внутри viewBox: пара слева, штиль, пара справа; служебный и балка исключены');
  assert.strictEqual(rec.rects.map((r) => r.side).join(','), 'left,left,mid,right,right', 'группы крайних черт и середина');
  assert.strictEqual(rec.leftInsetPx, 0, 'левая черта у края svg: отступ 0');
  assert.strictEqual(rec.rightInsetPx, 4, 'правая группа: отступ от края 272 при vb=76..276 -> 4px');
  assert.strictEqual(rec.texts[0].cx, 155, 'текст: центр из getBBox в снимке (148+14/2)');
  assert.strictEqual(rec.texts[1].cx, 113, 'текст со своим transform: центр в пространстве родителя (110+3)');
  assert.strictEqual(rec.texts[1].origTransform, 'translate(3 0)', 'текст: исходный transform запомнен в снимке');

  svg.clientWidth = 400; // зум x2: sx=2, sy=1, k=0.5
  api.tabThumbStretchUpdateOne(rec);
  assert.strictEqual(texts[0].getAttribute('transform'), 'translate(155 0) scale(0.5 1) translate(-155 0)', 'цифра: атрибутный transform вокруг своего центра при растяжении вдвое');
  assert.strictEqual(texts[1].getAttribute('transform'), 'translate(113 0) scale(0.5 1) translate(-113 0) translate(3 0)', 'цифра со своим transform: компенсация поверх исходного');
  assert.strictEqual(texts[0].style.transform, undefined, 'цифра: CSS transform не используется (0.969)');
  assert.strictEqual(texts[0].style.transformBox, undefined, 'цифра: CSS transform-box не используется (0.969)');
  assert.strictEqual(rects[1].getAttribute('transform'), 'translate(76 0) scale(0.5 1) translate(-76 0)', 'левая черта держит отступ 0');
  assert.strictEqual(rects[3].getAttribute('transform'), 'translate(151 0) scale(0.5 1) translate(-151 0)', 'средний штиль: якорь в центре');
  assert.strictEqual(rects[5].getAttribute('transform'), 'translate(274 0) scale(0.5 1) translate(-272 0)', 'правая черта держит отступ 4px: to=274 при sx=2');

  svg.clientWidth = 100; // сжатие x0.5: sx=0.5, k=2
  api.tabThumbStretchUpdateOne(rec);
  assert.strictEqual(texts[0].getAttribute('transform'), 'translate(155 0) scale(2 1) translate(-155 0)', 'цифра: атрибутный transform при сжатии вдвое');
  assert.strictEqual(rects[5].getAttribute('transform'), 'translate(268 0) scale(2 1) translate(-272 0)', 'правая черта при сжатии: отступ 4px/sx=8');

  api.setRecs([rec]);
  api.teardownTabThumbZoomStretch();
  assert.strictEqual(svg._par, 'xMaxYMid meet', 'снятие: исходный preserveAspectRatio возвращён');
  assert.strictEqual(svg.style.height, '', 'снятие: высота отпущена');
  assert.strictEqual(texts[0].getAttribute('transform'), null, 'снятие: атрибут цифры убран');
  assert.strictEqual(texts[1].getAttribute('transform'), 'translate(3 0)', 'снятие: исходный transform цифры возвращён');
  assert.strictEqual(rects[1].getAttribute('transform'), null, 'снятие: трансформ черты убран');
  assert.strictEqual(api.getActive(), false, 'снятие: растяжение неактивно');

  // 0.969: крайними группами бывают только тактовые черты (высота
  // стана); штиль у края без черты — середина с якорем в центре,
  // иначе первая цифра уезжает от своего штиля при зуме.
  const svg2 = {
    viewBox: { baseVal: { x: 0, y: 0, width: 200, height: 131 } },
    clientWidth: 200, clientHeight: 131,
    style: { height: '' },
    isConnected: true,
    _par: 'xMinYMid meet',
    getAttribute(n) { return n === 'preserveAspectRatio' ? this._par : null; },
    setAttribute(n, v) { if (n === 'preserveAspectRatio') this._par = v; },
    removeAttribute(n) { if (n === 'preserveAspectRatio') this._par = null; },
    querySelectorAll(sel) {
      if (sel === 'rect') return [mkRect(20, 1.4, 56), mkRect(100, 1.4, 56), mkRect(198, 1.8, 83)];
      return [];
    },
    closest() { return {}; },
  };
  const rec2 = api.tabThumbStretchSnapshot(svg2);
  assert.strictEqual(rec2.rects.map((r) => r.side).join(','), 'mid,mid,right', 'без левой черты первый штиль не край, а середина');

  // 0.970: компактные фейки для сценариев разрывов и балок.
  const mkSvgFake = (rectsArr, textsArr, pathsArr) => ({
    viewBox: { baseVal: { x: 0, y: 0, width: 200, height: 131 } },
    clientWidth: 200, clientHeight: 131,
    style: { height: '' },
    isConnected: true,
    _par: 'xMinYMid meet',
    getAttribute(n) { return n === 'preserveAspectRatio' ? this._par : null; },
    setAttribute(n, v) { if (n === 'preserveAspectRatio') this._par = v; },
    removeAttribute(n) { if (n === 'preserveAspectRatio') this._par = null; },
    querySelectorAll(sel) { return sel === 'rect' ? rectsArr : sel === 'text' ? textsArr : sel === 'path' ? pathsArr : []; },
    closest() { return {}; },
  });
  const mkSeg = (x, w, y) => {
    const attrs = { x: String(x), y: String(y), width: String(w), height: '1.5' };
    return {
      getAttribute: (n) => (n in attrs ? attrs[n] : null),
      setAttribute: (n, v) => { attrs[n] = String(v); },
      removeAttribute: (n) => { delete attrs[n]; },
    };
  };
  const mkPath = (d, tr) => {
    const attrs = { d };
    if (tr) attrs.transform = tr;
    return {
      getAttribute: (n) => (n in attrs ? attrs[n] : null),
      setAttribute: (n, v) => { attrs[n] = String(v); },
      removeAttribute: (n) => { delete attrs[n]; },
    };
  };

  // 0.970: разрывы струн — от исходных отрезков одной строки:
  // [0..50] [70..120] [130..170], разрывы 50..70 (m=60) и 120..130 (m=125).
  const segs = [mkSeg(0, 50, 20), mkSeg(70, 50, 20), mkSeg(130, 40, 20)];
  const svg3 = mkSvgFake(segs, [], []);
  const rec3 = api.tabThumbStretchSnapshot(svg3);
  assert.strictEqual(rec3.hGroups.length, 1, 'разрывы: одна строка');
  assert.strictEqual(rec3.hGroups[0].length, 3, 'разрывы: три сегмента в строке');
  svg3.clientWidth = 100; // sx=0.5, k=2
  api.tabThumbStretchUpdateOne(rec3);
  assert.strictEqual(segs[0].getAttribute('width'), '40', 'разрыв k=2: левый отрезок ужат (55->40 граница)');
  assert.strictEqual(segs[1].getAttribute('x'), '80', 'разрыв k=2: начало после середины +half*k');
  assert.strictEqual(segs[1].getAttribute('width'), '35', 'разрыв k=2: средний между двумя разрывами');
  assert.strictEqual(segs[2].getAttribute('x'), '135', 'разрыв k=2: начало правого отрезка');
  assert.strictEqual(segs[2].getAttribute('width'), '35', 'разрыв k=2: правый отрезок');
  svg3.clientWidth = 400; // k=0.5 — всегда от исходных, не от кадра k=2
  api.tabThumbStretchUpdateOne(rec3);
  assert.strictEqual(segs[0].getAttribute('width'), '55', 'разрыв k=0.5: левый отрезок от исходных');
  assert.strictEqual(segs[1].getAttribute('x'), '65', 'разрыв k=0.5: начало правого');
  assert.strictEqual(segs[1].getAttribute('width'), '57.5', 'разрыв k=0.5: средний');
  assert.strictEqual(segs[2].getAttribute('x'), '127.5', 'разрыв k=0.5: правый');
  svg3.clientWidth = 20; // k=10 — кламп ширины в 0
  api.tabThumbStretchUpdateOne(rec3);
  assert.strictEqual(segs[0].getAttribute('width'), '0', 'разрыв k=10: ширина не меньше 0 (левый)');
  assert.strictEqual(segs[1].getAttribute('width'), '0', 'разрыв k=10: ширина не меньше 0 (средний)');
  assert.strictEqual(segs[2].getAttribute('width'), '0', 'разрыв k=10: ширина не меньше 0 (правый)');
  api.setRecs([rec3]);
  api.teardownTabThumbZoomStretch();
  assert.strictEqual(segs[1].getAttribute('x'), '70', 'снятие: исходный x отрезка возвращён');
  assert.strictEqual(segs[1].getAttribute('width'), '50', 'снятие: исходная width отрезка возвращена');

  // 0.970: балки — концы на краях штилей к center ∓ (w/2)*k; z срезан
  // перед переписью и возвращён как Z; лига без z и стрелка бенда
  // в 0.36 от края не тронуты; путь с относительной командой — null.
  const beamPath = mkPath('M 11.36 100 L 111.36 100 L 111.36 104 L 11.36 104 z');
  // 0.984: балка с собственным translate — d локальный (эффективные
  // концы те же 11.36/111.36), концы уезжают вместе со штилями.
  const beamTxPath = mkPath('M 111.36 100 L 211.36 100 L 211.36 104 L 111.36 104 z', 'translate(-100 0)');
  const tiePath = mkPath('M 11.36 50 C 20 55, 30 55, 40 50');
  const tieZPath = mkPath('M 11.36 50 C 20 55, 30 55, 40 50 z');
  const arrowPath = mkPath('M 174.41 10 L 164.07 20 L 174.41 20 z');
  const relPath = mkPath('M 11.36 100 l 5 0 z');
  const svg4 = mkSvgFake(
    [mkRect(0, 1.8, 83), mkRect(10, 1.36, 56), mkRect(110, 1.36, 56), mkRect(172.69, 1.36, 56), mkRect(198, 1.8, 83)],
    [], [beamPath, beamTxPath, tiePath, tieZPath, arrowPath, relPath],
  );
  const rec4 = api.tabThumbStretchSnapshot(svg4);
  svg4.clientWidth = 100; // k=2
  api.tabThumbStretchUpdateOne(rec4);
  assert.strictEqual(beamPath.getAttribute('d'), 'M 12.04 100 L 112.04 100 L 112.04 104 L 12.04 104 Z', 'балка: концы на center+(w/2)*k, z возвращён как Z');
  assert.strictEqual(tiePath.getAttribute('d'), 'M 11.36 50 C 20 55, 30 55, 40 50', 'лига без z не тронута');
  assert.strictEqual(tieZPath.getAttribute('d'), 'M 11.36 50 C 20 55, 30 55, 40 50 z', 'замкнутая лига с кривыми не тронута');
  assert.ok(arrowPath.getAttribute('d').includes('174.41') && !arrowPath.getAttribute('d').includes('174.73'), 'стрелка бенда в 0.36 от края штиля не двинута');
  assert.strictEqual(relPath.getAttribute('d'), 'M 11.36 100 l 5 0 z', 'относительная команда: null в d не записан');
  assert.strictEqual(beamTxPath.getAttribute('d'), 'M 112.04 100 L 212.04 100 L 212.04 104 L 112.04 104 Z', '0.984: балка с translate — концы в эффективной координате, d локальный');
  api.setRecs([rec4]);
  api.teardownTabThumbZoomStretch();
  assert.strictEqual(beamPath.getAttribute('d'), 'M 11.36 100 L 111.36 100 L 111.36 104 L 11.36 104 z', 'снятие: исходный d балки возвращён');
  assert.strictEqual(beamTxPath.getAttribute('d'), 'M 111.36 100 L 211.36 100 L 211.36 104 L 111.36 104 z', '0.984: снятие возвращает локальный d балки с translate');
  ok('Жест зума: снимок, компенсация текста/вертикалей при растяжении и сжатии, полное снятие (0.968/0.969/0.970)');
}

{
  // 0.971: «резиновая лента» левого края блока — полный сдвиг у кромки
  // viewBox, ноль к концу первого такта и правее; без сдвига (ячейки,
  // Лента, окно редактора) ремапа нет. Гейт bp в скане — только nat без cell.
  const api = makeRuler(oneBar);
  const edge = api.tabThumbBlockEdgeRemap;
  assert.strictEqual(typeof edge, 'function', '0.971: tabThumbBlockEdgeRemap есть');
  assert.strictEqual(edge(76, 200, 0), null, '0.971: du=0 — ремапа нет');
  assert.strictEqual(edge(76, 80, 10), null, '0.971: слишком короткий первый такт — ремапа нет');
  const r = edge(76, 200, 12);
  assert.strictEqual(r.off, 0, '0.971: off=0 (абсолютные координаты)');
  assert.strictEqual(r.ancestorTx, true, '0.971: лента помечает ancestorTx (глифы в g[translate])');
  assert(
    HTML.includes('remap.ancestorTx === true'),
    '0.971: tabThumbRemapSvgX учитывает translate предков только с флагом ленты',
  );
  assert(Math.abs(r.apply(76) - 88) < 1e-9, '0.971: у левого края сдвиг полный');
  assert(Math.abs(r.apply(60) - 72) < 1e-9, '0.971: левее кромки сдвиг полный');
  assert(Math.abs(r.apply(138) - 144) < 1e-9, '0.971: середина ленты — половина сдвига');
  assert(Math.abs(r.apply(200) - 200) < 1e-9, '0.971: конец ленты — без сдвига');
  assert(Math.abs(r.apply(500) - 500) < 1e-9, '0.971: правее ленты — без сдвига');
  assert(
    HTML.includes('if (!spec.cell && spec.nat && !spec.tape) spec.bp'),
    '0.971/0.985: bp в скане только сеточным блокам (nat без cell и без tape); Лента и окно редактора без падбокса',
  );
  assert(
    HTML.includes("r.setAttribute('class', 'tab-open-bar')"),
    '0.971: синтетическая черта помечена для снятия на время ремапа',
  );
  ok('Левый край блока: резиновая лента (полный сдвиг у кромки, ноль к концу такта) (0.971)');
}

{
  // 0.975: длинный блок печатается сразу в вычисленную ширину
  // (offsetLeft + ar*H, вверх до 8), чтобы alphaTab сам распределил
  // ноты и расширение viewBox стало ~0. Только nat без cell; ячейка,
  // Лента и окно редактора — прежний путь. Вычисленная ширина (rw) —
  // часть ключа кэша (TAB_THUMB_RW + суффикс '|rw<w>').
  const wideCode = extractFn('tabThumbWidePrintWidth');
  const sandboxW = {};
  vm.createContext(sandboxW);
  vm.runInContext(wideCode + '\nglobalThis.__w = { tabThumbWidePrintWidth };', sandboxW);
  const wideW = sandboxW.__w.tabThumbWidePrintWidth;
  assert.strictEqual(typeof wideW, 'function', '0.975: tabThumbWidePrintWidth есть');
  assert.strictEqual(
    wideW({ nat: 1, ar: 8.218 }, 1064, 153, 82), 1344,
    '0.975: соло — обрезка слева + ar*H вверх до 8 (82 + 8.218*153 -> 1344)',
  );
  assert.strictEqual(wideW({ nat: 1, ar: 1 }, 500, 100, 50), 0, '0.975: содержимому хватает напечатанного — второй печати нет');
  assert.strictEqual(wideW({ nat: 1, ar: 4.58 }, 500, 100, 50), 0, '0.975: недобор ровно в шаг округления (8) — без перепечатки');
  assert.strictEqual(wideW({ nat: 1, ar: 4.59 }, 500, 100, 50), 512, '0.975: недобор больше шага — ширина по формуле вверх до 8');
  assert.strictEqual(wideW({ nat: 1, cell: 1, ar: 8 }, 1064, 153, 82), 0, '0.975: ячейка — без широкой печати');
  assert.strictEqual(wideW({ ar: 8 }, 1064, 153, 82), 0, '0.975: без nat (Лента/редактор) — без широкой печати');
  assert.strictEqual(wideW({ nat: 1 }, 1064, 153, 82), 0, '0.975: без аспекта — без широкой печати');
  assert.strictEqual(wideW(null, 1064, 153, 82), 0, '0.975: без спеки — 0');
  assert.strictEqual(wideW({ nat: 1, ar: 2 }, 100, 50, 999), 176, '0.975: обрезка слева клампится в ширину картинки');
  assert(
    HTML.includes('const wideW = tabThumbWidePrintWidth(spec, svgW0, svgH0, offsetLeft);')
      && HTML.includes('tabThumbEnsureApi(wideW);')
      && HTML.includes('rw: widePrintW || 0'),
    '0.975: пейлоад перепечатывает в вычисленную ширину и отдаёт rw',
  );
  assert(
    HTML.includes('const TAB_THUMB_RW = new Map();')
      && HTML.includes("TAB_THUMB_CACHE.set(job.key + '|rw' + rwPrint, payload);")
      && HTML.includes('TAB_THUMB_RW.set(job.key, rwPrint)')
      && HTML.includes('TAB_THUMB_RW.get(baseKey)')
      && HTML.includes("baseKey + '|rw' + rwKnown"),
    '0.975: вычисленная ширина в ключе кэша (TAB_THUMB_RW + суффикс |rw<w>)',
  );
  // Поведенчески: скан находит каноническую запись '|rw<w>' по реестру.
  const scanCode975 = [
    extractFn('tabThumbScan'),
    extractFn('tabThumbApply'),
    extractFn('tabThumbZoomFactor'),
    extractFn('tabThumbGridBase'),
  ].join('\n');
  const mkEl975 = (clientWidth) => ({
    dataset: { tabThumb: encodeURIComponent(JSON.stringify({ n: [{ fret: 1 }], b: 16, t: '4/4', th: 'light', nat: 1, dur: 1 })) },
    clientWidth,
    clientHeight: 110,
    parentElement: null,
    isConnected: true,
    hasAttribute: () => false,
    closest: () => null,
    querySelector: () => null,
    classList: { add() {} },
    innerHTML: '',
  });
  const sandbox975 = {
    console,
    squareZoom: 1,
    TAB_THUMB_QUEUE: [],
    TAB_THUMB_PENDING: new Map(),
    TAB_THUMB_CACHE: new Map(),
    TAB_THUMB_RW: new Map(),
    tabThumbFlush: () => {},
  };
  vm.createContext(sandbox975);
  vm.runInContext(scanCode975 + '\nglobalThis.__scan975 = { tabThumbScan };', sandbox975);
  const scan975 = sandbox975.__scan975.tabThumbScan;
  const elFirst = mkEl975(776);
  scan975({ querySelectorAll: () => [elFirst] });
  assert.strictEqual(sandbox975.TAB_THUMB_QUEUE.length, 1, '0.975: первое попадание — задание в очереди');
  const baseKey975 = sandbox975.TAB_THUMB_QUEUE[0].key;
  sandbox975.TAB_THUMB_QUEUE.length = 0;
  sandbox975.TAB_THUMB_PENDING.clear();
  const payload975 = { svg: '<svg data-rw="1344"></svg>', w: 776, rw: 1344, bars: [], ticks: '', subticks: '', counts: '' };
  sandbox975.TAB_THUMB_CACHE.set(baseKey975 + '|rw1344', payload975);
  sandbox975.TAB_THUMB_RW.set(baseKey975, 1344);
  const elSecond = mkEl975(776);
  scan975({ querySelectorAll: () => [elSecond] });
  assert.strictEqual(elSecond.dataset.thumbDone, '1', '0.975: скан по реестру rw находит картинку под ключом |rw<w>');
  assert.strictEqual(sandbox975.TAB_THUMB_QUEUE.length, 0, '0.975: попадания по |rw<w> не создают задание');
  ok('Широкая печать длинного блока: вычисленная ширина, только блоки, rw в ключе кэша (0.975)');
}

console.log('\nитого: ' + passed + ' групп OK');
