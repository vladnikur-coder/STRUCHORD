#!/usr/bin/env python3
"""0.969 (B-137, дефект после 0.968 в Safari): во время пинч-зума
цифры ладов смещаются (при увеличении влево, при уменьшении
вправо, часть за краем), черты и штили стоят верно. Причина:
CSS transform + transform-box: fill-box + transform-origin:
center на SVG <text> в Safari не гарантируются (Chromium —
верно; в живом Chromium 0.968 замерено чисто).

Лечение (схема владельца): текст компенсируется атрибутным
transform — тем же приёмом, что вертикальные rect. В снимке,
до изменения картинки, для каждого text один раз запоминаются
центр cx = getBBox().x + width/2 (локальные единицы; при
собственном transform центр пересчитывается в пространство
родителя его матрицей) и исходный атрибут transform. В
UpdateOne: transform="translate(cx 0) scale(k 1)
translate(-cx 0)" поверх исходного. Teardown возвращает
исходный атрибут. CSS-путь текста (style.transform /
transformBox / transformOrigin) удалён полностью.

Попутно (приёмка «цифра над своим штилем»): крайние группы
раньше строились от крайнего tall-rect'а вообще; в ячейках без
левой тактовой черты в снимке крайним «краем» становился
первый штиль и якорился по отступу в px — первая цифра уезжала
от него при зуме. По схеме края — только черты (высота стана);
штильам якорь в центре. Дискриминатор: h >= 0.9 * maxTallH.

Применять к 0.968 одним запуском. Версия: 0.968 -> 0.969, sw -> struchord-v969.
"""
import pathlib
import sys

HTML = pathlib.Path('STRUCHORD.html')
SW = pathlib.Path('sw.js')


def rep(text, old, new, label):
    n = text.count(old)
    if n != 1:
        print(f'FAIL {label}: найдено {n} (нужно 1)')
        sys.exit(1)
    print(f'ok {label}')
    return text.replace(old, new)


t = HTML.read_text(encoding='utf-8')

t = rep(t,
"""// компенсируется scaleX(k) вокруг центра, вертикальные rect'ы —""",
"""// компенсируется атрибутным transform вокруг центра из getBBox
// (0.969: CSS transform/transform-box на SVG<text> в Safari
// ненадёжны — цифры уезжали от штилей), вертикальные rect'ы —""",
'header comment')

t = rep(t,
"""  const texts = Array.from(svg.querySelectorAll('text')).map((el) => ({ el }));""",
"""  // 0.969: центр каждого текста — один раз в снимке, до изменения
  // картинки. getBBox даёт локальные единицы текста (без его
  // собственного transform); свой transform пересчитывает центр
  // в пространство родителя через матрицу — компенсация в
  // UpdateOne встанет поверх исходного атрибута.
  const texts = Array.from(svg.querySelectorAll('text')).map((el) => {
    const origTransform = el.getAttribute ? el.getAttribute('transform') : null;
    let cx = NaN;
    try {
      const bb = el.getBBox();
      cx = bb.x + bb.width / 2;
      if (origTransform && el.transform && el.transform.baseVal && el.transform.baseVal.consolidate) {
        const cons = el.transform.baseVal.consolidate();
        const m = cons && cons.matrix;
        if (m) cx = m.a * cx + m.c * (bb.y + bb.height / 2) + m.e;
      }
    } catch (_) {}
    return { el, cx, origTransform };
  });""",
'snapshot texts via getBBox')

t = rep(t,
"""  texts.forEach((tx) => {
    if (!tx.el.style) return;
    tx.el.style.transformBox = 'fill-box';
    tx.el.style.transformOrigin = 'center';
  });""",
"""  // 0.969: CSS-трансформы текста здесь не ставим (Safari на SVG
  // <text> их не гарантирует) — только атрибут в UpdateOne.""",
'remove CSS text setup')

t = rep(t,
"""  rec.texts.forEach((tx) => { if (tx.el.style) tx.el.style.transform = 'scaleX(' + fmt(k) + ')'; });""",
"""  rec.texts.forEach((tx) => {
    if (!tx.el.setAttribute || !Number.isFinite(tx.cx)) return;
    const mine = 'translate(' + fmt(tx.cx) + ' 0) scale(' + fmt(k) + ' 1) translate(' + fmt(-tx.cx) + ' 0)';
    tx.el.setAttribute('transform', tx.origTransform ? mine + ' ' + tx.origTransform : mine);
  });""",
'update texts via attribute')

t = rep(t,
"""    rec.texts.forEach((tx) => {
      if (!tx.el.style) return;
      tx.el.style.transform = '';
      tx.el.style.transformOrigin = '';
      tx.el.style.transformBox = '';
    });""",
"""    rec.texts.forEach((tx) => {
      if (!tx.el.removeAttribute) return;
      if (tx.origTransform === null) tx.el.removeAttribute('transform');
      else tx.el.setAttribute('transform', tx.origTransform);
    });""",
'teardown texts via attribute')

t = rep(t,
"""    tall.push({ el: r, x: g.x, right: g.x + g.w, center, origTransform: r.getAttribute('transform') });""",
"""    tall.push({ el: r, x: g.x, right: g.x + g.w, center, h: g.h, origTransform: r.getAttribute('transform') });""",
'tall stores height')

t = rep(t,
"""  // Крайние группы: двойная черта (толстая + тонкая) — одна группа
  // с общими from/to; зазор внутри пары — единицы viewBox.
  let leftGroup = [], rightGroup = [];
  if (tall.length) {
    leftGroup = [tall[0]];
    for (let i = 1; i < tall.length; i++) {
      const prev = leftGroup[leftGroup.length - 1];
      if (tall[i].x - prev.right <= 7) leftGroup.push(tall[i]); else break;
    }
    rightGroup = [tall[tall.length - 1]];
    for (let i = tall.length - 2; i >= 0; i--) {
      const next = rightGroup[0];
      if (next.x - tall[i].right <= 7) rightGroup.unshift(tall[i]); else break;
    }""",
"""  // Крайние группы — только тактовые черты: двойная черта
  // (толстая + тонкая) — одна группа с общими from/to; зазор
  // внутри пары — единицы viewBox. У черты высота стана, у штиля
  // меньше (0.9 от максимума в снимке): иначе в ячейках без левой
  // черты крайним «краем» становился первый штиль, якорился по
  // отступу в px — и первая цифра уезжала от него при зуме.
  let leftGroup = [], rightGroup = [];
  if (tall.length) {
    const maxTallH = Math.max(...tall.map((tt) => tt.h));
    const isBar = (tt) => tt.h >= 0.9 * maxTallH;
    if (isBar(tall[0])) {
      leftGroup = [tall[0]];
      for (let i = 1; i < tall.length; i++) {
        const prev = leftGroup[leftGroup.length - 1];
        if (isBar(tall[i]) && tall[i].x - prev.right <= 7) leftGroup.push(tall[i]); else break;
      }
    }
    if (isBar(tall[tall.length - 1])) {
      rightGroup = [tall[tall.length - 1]];
      for (let i = tall.length - 2; i >= 0; i--) {
        const next = rightGroup[0];
        if (isBar(tall[i]) && next.x - tall[i].right <= 7) rightGroup.unshift(tall[i]); else break;
      }
    }""",
'edge groups barlines only')

t = rep(t, '· ver 0.968', '· ver 0.969', 'version marker')
HTML.write_text(t, encoding='utf-8')

s = SW.read_text(encoding='utf-8')
s = rep(s, 'struchord-v968', 'struchord-v969', 'sw cache')
SW.write_text(s, encoding='utf-8')
print('done')
