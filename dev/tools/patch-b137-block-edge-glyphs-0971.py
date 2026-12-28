#!/usr/bin/env python3
"""0.971 (B-137, шаг 2): «резиновая лента» левого края блока не
двигала глифы alphaTab в трансформированных группах: пауза
(U+E4E4) лежит в g[transform=translate(x y)] без атрибута x —
ремап пропускал её (NaN), и она оставалась обрезанной у левого
бордера (карточка владельца: rest на -3.9 px). Цифры/штили при
этом двигались — глиф отставал от своего такта.

Фикс в tabThumbRemapSvgX, только под флагом remap.ancestorTx
(его ставит tabThumbBlockEdgeRemap; перераспределение тактов
ячеек флага не имеет — поведение байт-в-байт прежнее):
- ancTx(el): сумма translate-x предков до корня svg (scale/
  rotate/matrix у предка — откат к прежнему поведению);
- сдвиг ригидных элементов (shiftEl) считается от глобального
  центра: placementCx + ancTx;
- координатные ветви (path/text/rect/line/circle/points) гонят
  локальные координаты через FT(v) = F(v + Tx) - Tx;
- текст без x в группе: x = FT(0) (глиф на месте группы).

Применять сразу после patch-b137-block-edge-0971.py, одним
запуском. Версию не трогает (уже 0.971).
"""
import pathlib
import sys

HTML = pathlib.Path('STRUCHORD.html')


def rep(text, old, new, label):
    n = text.count(old)
    if n != 1:
        print(f'FAIL {label}: найдено {n} (нужно 1)')
        sys.exit(1)
    print(f'ok {label}')
    return text.replace(old, new)


t = HTML.read_text(encoding='utf-8')

# 1) Флаг ancestorTx в tabThumbBlockEdgeRemap.
t = rep(t,
"""  return {
    off: 0,
    apply: (v) => (v <= x0 ? v + du : v >= a2 ? v : v + (du * (a2 - v)) / (a2 - x0)),
  };""",
"""  return {
    off: 0,
    ancestorTx: true,
    apply: (v) => (v <= x0 ? v + du : v >= a2 ? v : v + (du * (a2 - v)) / (a2 - x0)),
  };""",
'edge remap ancestorTx flag')

# 2) ancTx + глобальный центр в shiftEl.
t = rep(t,
"""  const F = (v) => off + remap.apply(v - off);
  const shiftEl = (el, localCx) => {
    const cx = tabThumbSvgPlacementCx(el, localCx);""",
"""  const F = (v) => off + remap.apply(v - off);
  // 0.971: глифы alphaTab лежат в g[transform=translate(...)] с
  // локальными координатами (у текста паузы атрибута x нет).
  // Только ремап с флагом ancestorTx (левый край блока) считает
  // сдвиг в глобальных координатах; у тактового перераспределения
  // ячеек флага нет — прежнее поведение.
  const useTx = remap.ancestorTx === true;
  const ancTx = (el) => {
    if (!useTx) return 0;
    let tx = 0;
    let n = el.parentNode;
    while (n && n !== clone) {
      const t = n.getAttribute ? n.getAttribute('transform') : '';
      if (t) {
        if (/scale|rotate|matrix|skew/.test(t)) return 0;
        const m = t.match(/translate\\(\\s*(-?[\\d.]+)/);
        if (m) tx += parseFloat(m[1]);
      }
      n = n.parentNode;
    }
    return tx;
  };
  const shiftEl = (el, localCx) => {
    const cx = tabThumbSvgPlacementCx(el, localCx) + ancTx(el);""",
'remap ancTx helper')

# 3) FT в цикле элементов.
t = rep(t,
"""      const num = (name) => parseFloat(el.getAttribute(name));
      if (tag === 'path') {""",
"""      const num = (name) => parseFloat(el.getAttribute(name));
      const Tx = ancTx(el);
      const FT = Tx ? (v) => F(v + Tx) - Tx : F;
      if (tag === 'path') {""",
'remap FT in loop')

# 4) Пути: ремап в глобальных координатах.
t = rep(t,
"""        const nd = tabThumbRemapPathD(dAttr, F);""",
"""        const nd = tabThumbRemapPathD(dAttr, FT);""",
'path FT')

# 5) Тексты: без x в группе — x = FT(0).
t = rep(t,
"""        const x = num('x');
        if (Number.isFinite(x)) el.setAttribute('x', fmt(F(x)));
      } else if (tag === 'rect') {""",
"""        const x = num('x');
        if (Number.isFinite(x)) el.setAttribute('x', fmt(FT(x)));
        else if (Tx) el.setAttribute('x', fmt(FT(0)));
      } else if (tag === 'rect') {""",
'text FT')

# 6) Прямоугольники.
t = rep(t,
"""          el.setAttribute('x', fmt(F(x)));
          if (Number.isFinite(w) && w >= 0) el.setAttribute('width', fmt(Math.max(0, F(x + w) - F(x))));""",
"""          el.setAttribute('x', fmt(FT(x)));
          if (Number.isFinite(w) && w >= 0) el.setAttribute('width', fmt(Math.max(0, FT(x + w) - FT(x))));""",
'rect FT')

# 7) Линии.
t = rep(t,
"""        if (Number.isFinite(x1)) el.setAttribute('x1', fmt(F(x1)));
        if (Number.isFinite(x2)) el.setAttribute('x2', fmt(F(x2)));""",
"""        if (Number.isFinite(x1)) el.setAttribute('x1', fmt(FT(x1)));
        if (Number.isFinite(x2)) el.setAttribute('x2', fmt(FT(x2)));""",
'line FT')

# 8) Окружности.
t = rep(t,
"""        if (Number.isFinite(cx)) el.setAttribute('cx', fmt(F(cx)));""",
"""        if (Number.isFinite(cx)) el.setAttribute('cx', fmt(FT(cx)));""",
'circle FT')

# 9) Полигоны.
t = rep(t,
"""        el.setAttribute('points', nums.map((tok, i) => (i % 2 === 0 ? fmt(F(parseFloat(tok))) : tok)).join(' '));""",
"""        el.setAttribute('points', nums.map((tok, i) => (i % 2 === 0 ? fmt(FT(parseFloat(tok))) : tok)).join(' '));""",
'polygon FT')

HTML.write_text(t, encoding='utf-8')
print('done')
