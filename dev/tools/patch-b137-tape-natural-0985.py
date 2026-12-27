#!/usr/bin/env python3
# 0.985 · B-137: Лента на естественной модели сетки (полоса Ленты).
#
# До правки Лента жила на слотовой геометрии 0.940–0.945: печать
# таб-клеток шла через tabThumbBarRemap (такты насильно по равным
# слотам карточки, цифры — по timeX с отступом d), а счёт общей
# линейки Ленты — по точкам timeX из пейлоада. Замер «как было»
# (живой Chromium, sq8 w=1040): тактовые черты стоят на равных
# слотах 0/259/519/779/1040, но «1» линейки — на +16.6 px правее
# черт (отступ d). Сетка с 0.946 идёт естественной моделью GP
# (spec.nat, без перераспределения) — Лента приводится к той же.
#
# Что меняется: spec Ленты (inTimeline) получает nat=1 — печать
# естественная (barRemap=null), точки tabBars пейлоада — настоящие
# тактовые черты картинки (tabThumbBarPoints без barRemap: первая
# «1» под первой цифрой (onX, 0.939), прочие ровно на чертах),
# интерполятор renderRhythmTrack не меняется (между точками —
# прямая, как в сеточной равномерной сетке внутри такта).
# dur у Ленты остаётся 0: ритм читается линейкой под Лентой, не
# штилями (решение 0.937 не отменяем).
#
# Флаг tape держит Ленту вне сеточных гейтов nat, иначе она
# уехала бы: tabThumbGridBase делил бы ширину на масштаб зума
# квадратов, широкая печать 0.975 и падбокс bp 0.966/0.971
# применились бы к клеткам Ленты, аспект ar считался бы по чужой
# высоте. Слотовый путь 0.940 остаётся только превью окна
# редактора вставки (spec без nat) — вне этой правки.
import io

HTML_PATH = 'STRUCHORD.html'
SW_PATH = 'sw.js'

src = io.open(HTML_PATH, encoding='utf-8').read()


def rep(old, new, name):
    global src
    n = src.count(old)
    assert n == 1, f'{name}: occurrences={n}'
    src = src.replace(old, new)
    print('ok', name)


rep("""  const thumbSpecObj = tabThumbSpecFrom(notes, beats, effTs, domain);
  if (!inTimeline && !editorEngine) { thumbSpecObj.nat = 1; thumbSpecObj.dur = 1; }""",
    """  const thumbSpecObj = tabThumbSpecFrom(notes, beats, effTs, domain);
  if (!inTimeline && !editorEngine) { thumbSpecObj.nat = 1; thumbSpecObj.dur = 1; }
  // 0.985: Лента — та же естественная модель, что сетка (0.946):
  // печать без слотового перераспределения 0.940 (barRemap=null при
  // nat), счёт общей линейки — по настоящим тактовым чертам
  // картинки (точки tabBars без timeX). dur у Ленты остаётся 0:
  // ритм Ленты читается линейкой, не штилями (0.937). Флаг tape
  // держит Ленту вне сеточных гейтов nat (базовая ширина при зуме,
  // широкая печать, падбокс bp, аспект ar).
  if (inTimeline) { thumbSpecObj.nat = 1; thumbSpecObj.tape = 1; }""",
    'tape-spec-nat')

rep("""  // 0.946 (модель GP, решение владельца): сетке — естественная раскладка
  // alphaTab без перераспределения (spec.nat); Лента и окно редактора
  // пока идут прежними путями (полоса Ленты — следующий шаг).""",
    """  // 0.946 (модель GP, решение владельца): сетке — естественная раскладка
  // alphaTab без перераспределения (spec.nat). 0.985: Лента — та же
  // модель (nat+tape, без dur); прежним слотовым путём осталось только
  // окно редактора вставки.""",
    'body-comment')

rep("""// 0.972: сетка и блоки печатаются по БАЗОВОЙ (100%-й) ширине — вид
// при любом масштабе = эта печать + горизонтальное растяжение
// (tabThumbStretch*), перепечатки по зуму больше нет. Лента и окно
// редактора масштаба квадратов не имеют: живой замер как есть.
function tabThumbGridBase(spec, measuredRaw) {
  if (!spec || !(spec.cell || spec.nat)) return measuredRaw;""",
    """// 0.972: сетка и блоки печатаются по БАЗОВОЙ (100%-й) ширине — вид
// при любом масштабе = эта печать + горизонтальное растяжение
// (tabThumbStretch*), перепечатки по зуму больше нет. Лента и окно
// редактора масштаба квадратов не имеют: живой замер как есть.
// 0.985: у Ленты spec.nat=1 (естественная печать), но базовой
// ширины у неё нет — флаг tape держит её на живом замере.
function tabThumbGridBase(spec, measuredRaw) {
  if (!spec || spec.tape || !(spec.cell || spec.nat)) return measuredRaw;""",
    'gridbase-tape-gate')

rep("""  if (!spec || !spec.nat || spec.cell) return 0;""",
    """  if (!spec || !spec.nat || spec.cell || spec.tape) return 0;""",
    'wideprint-tape-gate')

rep("""    if ((rowL || spec.cell) && el.clientHeight) {""",
    """    if (!spec.tape && (rowL || spec.cell) && el.clientHeight) {""",
    'ar-tape-gate')

rep("""    if (!spec.cell && spec.nat) spec.bp =""",
    """    if (!spec.cell && spec.nat && !spec.tape) spec.bp =""",
    'bp-tape-gate')

rep("""  // 0.940: перераспределение тактов по слотам карточки (см. tabThumbBarRemap).
  // 0.946: сетке (spec.nat) перераспределения больше нет — ноты стоят на
  // дефолтных местах alphaTab, карточка вписывает картинку целиком.""",
    """  // 0.940: перераспределение тактов по слотам карточки (см. tabThumbBarRemap).
  // 0.946: сетке (spec.nat) перераспределения больше нет — ноты стоят на
  // дефолтных местах alphaTab, карточка вписывает картинку целиком.
  // 0.985: Лента (spec.tape, тоже nat) — по той же естественной модели;
  // слотовая перераспределёнка 0.940 осталась только превью окна
  // редактора вставки.""",
    'payload-comment')

rep("""<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.984</span>""",
    """<span id="devPanelTrigger" title="Открыть панель разработчика">· ver 0.985</span>""",
    'version-html')

io.open(HTML_PATH, 'w', encoding='utf-8').write(src)
print('html written', len(src.encode('utf-8')))

sw = io.open(SW_PATH, encoding='utf-8').read()
assert sw.count("const CACHE_NAME = 'struchord-v984';") == 1, 'sw version occurrences'
sw = sw.replace("const CACHE_NAME = 'struchord-v984';", "const CACHE_NAME = 'struchord-v985';")
io.open(SW_PATH, 'w', encoding='utf-8').write(sw)
print('sw.js written')
