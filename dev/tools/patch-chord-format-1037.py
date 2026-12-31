#!/usr/bin/env python3
"""0.1037: запись диаграммы аккорда в GP5 по спецификации (исправление 0.1036).

Владелец: «скачал проклятый старый дом — вообще не открывается». Песня
«Проклятый старый дом» (Король и Шут), экспортированная в GP5, не открывалась
в Guitar Pro. Причина найдена сравнением с настоящими файлами и независимым
ридером pyguitarpro (спецификационная реализация GP3/GP4/GP5):

- Первый ридер по спецификации (и настоящий Guitar Pro) ветвит чтение
  диаграммы аккорда по первому байту: 1 — новая форма GP4/GP5, 0 — старая
  короткая GP3. Наш писатель 0.1036 писал 0 и все поля нулями → читатель
  уходил в старую ветку и рассинхронизировался на первом же аккордном бите
  (pyguitarpro: «track 1, measure 1, beat 1: unpack requires 4 bytes»).
  alphaTab для GP5 пропускает 17 байт безусловно, поэтому тесты его не ловили.
- Настоящие GP5-файлы: байт формата 1, sharp, корень питч-классом (A=9),
  тип (major=0, minor=4), расширение, бас i32, имя — поле 22 байта.

Правка писателя (inert gp5WriterRuntime): writeBeatChord пишет новую форму
по спецификации целиком (107 байт, длина не меняется); корень/тип/
расширение/бас/add разбираются из имени аккорда (F#m/A → корень 6 sharp,
minor, бас 9; Gmaj7 → majorSeventh; Gadd9 → major + ninth + add).
Верификатор dev/tools/gp5-verify.js приведён к тому же ветвлению и
возвращает разобранные диаграммы (chordDiagrams) для проверок.

Версия: ver 0.1037 + struchord-v1037.
"""
HTML = 'STRUCHORD.html'
SW = 'sw.js'


def rep(text, old, new, label):
    c = text.count(old)
    assert c == 1, f'{label}: якорь найден {c} раз (нужен ровно 1)'
    return text.replace(old, new, 1)


OLD_BLOCK = """  // Подпись аккорда над битом (GP5, заголовок бита 0x02): 17 служебных байт,
  // имя (байт длины + поле 21 байт в cp1251), 4 служебных, firstFret i32,
  // семь i32 ладов по струнам, байт числа барре + 5 байт, 26 служебных.
  // Раскладка — как читает импортёр alphaTab (GP5, ia>=500).
  function writeBeatChord(writer, source) {
    for (let i = 0; i < 17; i++) writer.u8(0);
    const nameBytes = cp1251Encode(String(source.chordName || '')).bytes.slice(0, 21);
    writer.u8(nameBytes.length);
    for (let i = 0; i < 21; i++) writer.u8(nameBytes[i] || 0);
    for (let i = 0; i < 4; i++) writer.u8(0);
    writer.i32(Number(source.chordFirstFret) || 0);
    const frets = Array.isArray(source.chordFrets) ? source.chordFrets : [];
    for (let i = 0; i < 7; i++) writer.i32(Number.isFinite(frets[i]) ? frets[i] : -1);
    writer.u8(0);
    for (let i = 0; i < 5; i++) writer.u8(0);
    for (let i = 0; i < 26; i++) writer.u8(0);
  }"""

NEW_BLOCK = """  // Поля диаграммы аккорда из его имени: корень (питч-класс 0–11 с учётом
  // альтерации), тип, расширение, бас. Коды — спецификация формата GP4/GP5
  // (ChordType): 0 major, 1 seventh, 2 majorSeventh, 3 sixth, 4 minor,
  // 5 minorSeventh, 6 minorMajor, 7 minorSixth, 8 sus2, 9 sus4, 10 7sus2,
  // 11 7sus4, 12 diminished, 13 augmented, 14 power. Расширения
  // (ChordExtension): 0 none, 1 ninth, 2 eleventh, 3 thirteenth.
  const CHORD_LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function chordPitchClass(token) {
    const m = /^([A-Ga-g])(##|#|bb|b|x)?/.exec(String(token || ''));
    if (!m) return null;
    const a = m[2] || '';
    const acc = a === '#' ? 1 : a === '##' || a === 'x' ? 2 : a === 'b' ? -1 : a === 'bb' ? -2 : 0;
    const pc = (CHORD_LETTER_PC[m[1].toUpperCase()] + acc) % 12;
    return { pc: pc < 0 ? pc + 12 : pc, acc };
  }
  function chordDiagramFields(rawName) {
    const name = String(rawName || '').trim();
    let head = name;
    let bassPc = null;
    const slash = head.lastIndexOf('/');
    if (slash > 0) {
      const b = chordPitchClass(head.slice(slash + 1));
      if (b) { bassPc = b.pc; head = head.slice(0, slash); }
    }
    const root = chordPitchClass(head);
    if (!root) return { sharp: 0, rootPc: 0, type: 0, ext: 0, bassPc: 0, add: 0 };
    let suffix = head.replace(/^[A-Ga-g](##|#|bb|b|x)?/, '');
    let add = 0;
    if (suffix.indexOf('add') >= 0) { add = 1; suffix = suffix.replace('add', ''); }
    let ext = 0;
    const extMatch = /(11|13|9)$/.exec(suffix);
    if (extMatch) {
      ext = extMatch[1] === '9' ? 1 : extMatch[1] === '11' ? 2 : 3;
      suffix = suffix.slice(0, suffix.length - extMatch[1].length);
    }
    const exact = {
      '': add ? 0 : (ext ? 1 : 0),
      '7': 1, maj7: 2, M7: 2, ma7: 2, maj: 2,
      '6': 3, m6: 7, min6: 7,
      m: 4, min: 4, '-': 4, m7: 5, min7: 5, '-7': 5,
      mmaj7: 6, mM7: 6, minmaj7: 6,
      sus2: 8, sus4: 9, sus: 9, '7sus2': 10, '7sus4': 11,
      dim: 12, dim7: 12, '°': 12, o: 12,
      aug: 13, '+': 13, '5': 14,
    };
    let type = null;
    if (Object.prototype.hasOwnProperty.call(exact, suffix)) type = exact[suffix];
    else if (Object.prototype.hasOwnProperty.call(exact, suffix.toLowerCase())) type = exact[suffix.toLowerCase()];
    else type = suffix.toLowerCase().charAt(0) === 'm' ? 4 : 0;
    if (!add && ext === 1 && type === 4) type = 5; // m9 = minor7 + ninth
    return {
      sharp: root.acc > 0 ? 1 : 0,
      rootPc: root.pc,
      type,
      ext,
      bassPc: bassPc == null ? root.pc : bassPc,
      add,
    };
  }

  // Подпись аккорда над битом (GP5, заголовок бита 0x02) в НОВОЙ форме
  // диаграммы: байт формата 1 (ридеры Guitar Pro ветвятся по нему: при нуле
  // читают старую короткую GP3-форму и рассинхронизируются), sharp, 3
  // резервных, root u8, type u8, extension u8, bass i32, tonality i32, add,
  // имя (байт длины + поле 22 байта в cp1251), fifth/ninth/eleventh u8,
  // firstFret i32, 7×i32 ладов, число баррэ u8, 15 байт баррэ,
  // 7 omissions, резерв, 7×i8 fingerings (0xFF — без пальцев, как пишет
  // Guitar Pro), show. Итого 107 байт — как в настоящих GP5-файлах.
  // Раскладка и коды сверены со спецификацией GP4/GP5, настоящими файлами
  // и независимым ридером pyguitarpro (0.1036 писал нули и байт формата 0 —
  // Guitar Pro такой файл не открывал, alphaTab пропускал безусловно).
  function writeBeatChord(writer, source) {
    const fields = chordDiagramFields(source.chordName);
    writer.u8(1);
    writer.u8(fields.sharp);
    for (let i = 0; i < 3; i++) writer.u8(0);
    writer.u8(fields.rootPc);
    writer.u8(fields.type);
    writer.u8(fields.ext);
    writer.i32(fields.bassPc);
    writer.i32(0);
    writer.u8(fields.add);
    const nameBytes = cp1251Encode(String(source.chordName || '')).bytes.slice(0, 22);
    writer.u8(nameBytes.length);
    for (let i = 0; i < 22; i++) writer.u8(nameBytes[i] || 0);
    writer.u8(0); writer.u8(0); writer.u8(0);
    writer.i32(Number(source.chordFirstFret) || 0);
    const frets = Array.isArray(source.chordFrets) ? source.chordFrets : [];
    for (let i = 0; i < 7; i++) writer.i32(Number.isFinite(frets[i]) ? frets[i] : -1);
    writer.u8(0);
    for (let i = 0; i < 15; i++) writer.u8(0);
    for (let i = 0; i < 7; i++) writer.u8(0);
    writer.u8(0);
    for (let i = 0; i < 7; i++) writer.i8(-1);
    writer.u8(0);
  }"""


def main():
    html = open(HTML, encoding='utf-8').read()
    sw = open(SW, encoding='utf-8').read()

    html = rep(html, OLD_BLOCK, NEW_BLOCK, 'A writeBeatChord spec')
    html = rep(html, 'ver 0.1036', 'ver 0.1037', 'B html ver')
    sw = rep(sw, 'struchord-v1036', 'struchord-v1037', 'B sw ver')

    assert html.count('function chordDiagramFields') == 1
    assert html.count('writer.u8(1);\n    writer.u8(fields.sharp);') == 1
    assert 'ver 0.1036' not in html and 'struchord-v1036' not in sw

    open(HTML, 'w', encoding='utf-8').write(html)
    open(SW, 'w', encoding='utf-8').write(sw)
    print('OK: диаграмма аккорда по спецификации GP5; версия 0.1037')


if __name__ == '__main__':
    main()
