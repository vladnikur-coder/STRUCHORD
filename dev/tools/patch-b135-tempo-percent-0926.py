#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""B-135 / 0.926: процент темпа у BPM (кнопка «100%» рядом с полем BPM).

Решение владельца на R8 (`final=yes`): процент — сессионный множитель поверх
базового BPM (поле всегда показывает базу, не пишется в песню, не попадает
в Undo, сброс на 100% при открытии другой песни); диапазон 50–150% (пресеты
100/90/80/75/60/50 + свой ввод, колесо ±1%); применяется ко всем темпам
(база, секции, темп от точек синхронизации; точки в записи не трогаем);
запись при %≠100 играет элементом <audio> с preservesPitch (высота
сохраняется), на 100% — прежний буферный путь «одни часы».

Применение: один раз к 0.925. Трогает STRUCHORD.html и sw.js (-> v926).
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent


def sub_once(text, old, new, label):
    n = text.count(old)
    if n != 1:
        sys.exit(f'FAIL [{label}]: ожидалось ровно 1 вхождение old, найдено {n}')
    return text.replace(old, new, 1)


html_path = ROOT / 'STRUCHORD.html'
sw_path = ROOT / 'sw.js'
html = html_path.read_text(encoding='utf-8')

# --- версия ---
html = sub_once(html, 'ver 0.925', 'ver 0.926', 'version')

# --- разметка: кнопка процента после поля BPM ---
html = sub_once(
    html,
    """        <button
          class="mode-toggle-btn"
          id="btnModeToggle\"""",
    """        <!-- B-135 / 0.926: процент темпа поверх BPM кнопкой рядом с полем.
             Сессионный множитель: в песню не пишется, поле BPM — всегда база. -->
        <span class="tempo-percent-wrap">
          <button
            type="button"
            class="tempo-percent-btn"
            id="tempoPercentBtn"
            title="Процент темпа к BPM. Клик — пресеты, колесо — ±1% (с Shift ±5%)"
          >
            100%
          </button>
          <div class="tempo-percent-menu" id="tempoPercentMenu" hidden>
            <button type="button" data-percent="100">100%</button>
            <button type="button" data-percent="90">90%</button>
            <button type="button" data-percent="80">80%</button>
            <button type="button" data-percent="75">75%</button>
            <button type="button" data-percent="60">60%</button>
            <button type="button" data-percent="50">50%</button>
            <label class="tempo-percent-custom"
              >Свой
              <input type="number" id="tempoPercentCustom" min="50" max="150" step="1" />
            </label>
          </div>
        </span>
        <button
          class="mode-toggle-btn"
          id="btnModeToggle\"""",
    'markup percent button',
)

# --- CSS кнопки и меню (та же пилюля, что у поля BPM) ---
html = sub_once(
    html,
    """.bpm-input.is-spinning {
  border-color: var(--color-brand);
}""",
    """.bpm-input.is-spinning {
  border-color: var(--color-brand);
}
/* B-135 / 0.926: кнопка процента темпа — та же пилюля, что у поля BPM;
   активного процента (≠100%) подсвечиваем рамкой и цветом бренда. */
.tempo-percent-wrap {
  position: relative;
  display: inline-block;
}
.tempo-percent-btn {
  font-size: 0.875rem;
  font-weight: 500;
  padding: 0.5rem 0.6rem;
  border: 0.0625rem solid var(--color-border-medium);
  border-radius: var(--border-radius-pill);
  background: var(--color-surface);
  color: inherit;
  outline: none;
  cursor: pointer;
  font-family: var(--font-sans);
}
.tempo-percent-btn.is-active {
  border-color: var(--color-brand);
  color: var(--color-brand);
  font-weight: 600;
}
.tempo-percent-menu {
  position: absolute;
  top: calc(100% + 0.375rem);
  left: 50%;
  transform: translateX(-50%);
  z-index: 70;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 8.5rem;
  padding: 0.5rem;
  border: 0.0625rem solid var(--color-border-medium);
  border-radius: 1rem;
  background: var(--color-surface);
  box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.18);
}
.tempo-percent-menu[hidden] {
  display: none;
}
.tempo-percent-menu button {
  font: inherit;
  font-size: 0.875rem;
  text-align: left;
  padding: 0.3rem 0.6rem;
  border: 0;
  border-radius: var(--border-radius-pill);
  background: transparent;
  cursor: pointer;
  color: inherit;
}
.tempo-percent-menu button:hover {
  background: rgba(127, 127, 127, 0.14);
}
.tempo-percent-custom {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.875rem;
  padding: 0.3rem 0.6rem;
}
.tempo-percent-custom input {
  width: 4rem;
  font: inherit;
}""",
    'css percent button',
)

# --- единый источник темпа: getEffectiveBpm умножается на процент ---
html = sub_once(
    html,
    """function getEffectiveBpm(section) {
  return (section && section.bpm) || parseInt(DOM.bpmInput.value) || CONFIG.DEFAULT_BPM;
}""",
    """// B-135 / 0.926: процент темпа — сессионный множитель поверх базового BPM
// (поле BPM всегда показывает базу; процент в песню не пишется и в Undo
// не попадает). getEffectiveBpm — единый источник темпа планировщика,
// поэтому умножение здесь действует на всё: длительности событий, метроном,
// отсчёт, рисунки аккомпанемента и превью.
let tempoPercent = 100;
function tempoFactor() {
  const p = Number(tempoPercent);
  return Number.isFinite(p) ? Math.min(1.5, Math.max(0.5, p / 100)) : 1;
}
function getEffectiveBpm(section) {
  const base = (section && section.bpm) || parseInt(DOM.bpmInput.value) || CONFIG.DEFAULT_BPM;
  return Math.round(base * tempoFactor() * 100) / 100;
}""",
    'getEffectiveBpm multiplier',
)

# --- сетка записи остаётся в базовом темпе (время файла не зависит от %) ---
html = sub_once(
    html,
    """    const tempoSegments = boundaries.map(boundary => {
      const bpm = Number(getEffectiveBpm(boundary.section)) || Number(DOM.bpmInput.value) || CONFIG.DEFAULT_BPM;""",
    """    const tempoSegments = boundaries.map(boundary => {
      // B-135: сегменты считаем в БАЗОВОМ темпе — это время файла (точки
      // синхронизации); процент делится один раз при планировании событий.
      const bpm = Number((boundary.section && boundary.section.bpm) || parseInt(DOM.bpmInput.value) || CONFIG.DEFAULT_BPM);""",
    'tempoSegments base bpm',
)
html = sub_once(
    html,
    """    const tailBpm = Number(getEffectiveBpm(tailSection)) || Number(DOM.bpmInput.value) || CONFIG.DEFAULT_BPM;""",
    """    const tailBpm = Number((tailSection && tailSection.bpm) || parseInt(DOM.bpmInput.value) || CONFIG.DEFAULT_BPM);""",
    'tailBpm base',
)

# --- сброс процента при новой/открытой песне ---
html = sub_once(
    html,
    """    DOM.bpmInput.value = CONFIG.DEFAULT_BPM;""",
    """    DOM.bpmInput.value = CONFIG.DEFAULT_BPM;
    resetTempoPercent();""",
    'reset percent on new song',
)
html = sub_once(
    html,
    """    DOM.bpmInput.value = song.bpm || CONFIG.DEFAULT_BPM;""",
    """    DOM.bpmInput.value = song.bpm || CONFIG.DEFAULT_BPM;
    resetTempoPercent();""",
    'reset percent on load song',
)

# --- логика процента перед applyBpmChange ---
html = sub_once(
    html,
    """function applyBpmChange() {""",
    """// ---------- B-135 / 0.926: процент темпа у BPM ----------
// Кнопка «100%» рядом с полем BPM: клик — меню пресетов и свой ввод,
// колесо — ±1% (с Shift ±5%). Смена процента во время игры вступает со
// следующего аккорда, как и смена самого BPM (0.775): звучащая ячейка не
// обрывается. Тяжёлая часть (перегенерация рисунков под новый эффективный
// темп у ВСЕХ секций) — тем же путём, что applyBpmChange; при колесе она
// отложена на 250 мс после последнего шага (как барабан BPM).
let tempoPercentHeavyTimer = 0;
function updateTempoPercentBtn() {
  const btn = document.getElementById('tempoPercentBtn');
  if (!btn) return;
  btn.textContent = `${tempoPercent}%`;
  btn.classList.toggle('is-active', tempoPercent !== 100);
  const base = parseInt(DOM.bpmInput && DOM.bpmInput.value, 10) || CONFIG.DEFAULT_BPM;
  btn.title = `Процент темпа: ${tempoPercent}% (эффективно ${Math.round(base * tempoFactor())} BPM при базе ${base}). Клик — пресеты, колесо — ±1%.`;
}
function setTempoPercent(v, opts) {
  const nv = Math.min(150, Math.max(50, Math.round(Number(v) || 100)));
  if (nv === tempoPercent) return;
  tempoPercent = nv;
  updateTempoPercentBtn();
  clearTimeout(tempoPercentHeavyTimer);
  if (opts && opts.defer) tempoPercentHeavyTimer = setTimeout(applyTempoPercentChange, 250);
  else applyTempoPercentChange();
}
function regenerateAllManagedForPercent() {
  if (!window.StruChordNoteCandidate || !window.StruChordTracks) return;
  const T = window.StruChordTracks;
  const list = typeof T.allAutoAccomps === 'function' ? T.allAutoAccomps() : [T.state().autoAccomp].filter(Boolean);
  if (!list.some((cfg) => cfg && cfg.engine === 'notes-v1')) return;
  // В отличие от regenerateManagedAccompaniment (только секции без своего
  // BPM), процент меняет эффективный темп у всех секций сразу.
  songStore.dispatch('b39/auto-tempo', () =>
    sections.forEach((sec) => window.StruChordNoteCandidate.refreshManaged(sec)));
}
function applyTempoPercentChange() {
  regenerateAllManagedForPercent();
  if (window.StruChordBackingTrack && typeof window.StruChordBackingTrack.invalidateGrid === 'function') window.StruChordBackingTrack.invalidateGrid();
  if (playbackState.isPlaying) {
    reanchorMetronomeForTempo();
    // Плейбек: на 100% — буфер; при %≠100 — элемент с preservesPitch
    // (высоту сохраняем по решению владельца). Переключение/скорость —
    // существующий restartBackingForSpeed модуля плейбека.
    if (window.StruChordBackingTrack && typeof window.StruChordBackingTrack.applyTempoPercent === 'function') window.StruChordBackingTrack.applyTempoPercent();
    const base = parseInt(DOM.bpmInput.value) || CONFIG.DEFAULT_BPM;
    showToast(tempoPercent === 100 ? 'Темп 100% — как в песне' : `Темп ${tempoPercent}% (эффективно ${Math.round(base * tempoFactor())} BPM): новый процент со следующего аккорда`);
  }
}
function resetTempoPercent() {
  tempoPercent = 100;
  clearTimeout(tempoPercentHeavyTimer);
  const menu = document.getElementById('tempoPercentMenu');
  if (menu) menu.hidden = true;
  updateTempoPercentBtn();
}
const tempoPercentBtnEl = document.getElementById('tempoPercentBtn');
const tempoPercentMenuEl = document.getElementById('tempoPercentMenu');
function closeTempoPercentMenu() {
  if (tempoPercentMenuEl) tempoPercentMenuEl.hidden = true;
}
if (tempoPercentBtnEl) {
  tempoPercentBtnEl.addEventListener('click', () => {
    if (tempoPercentMenuEl) tempoPercentMenuEl.hidden = !tempoPercentMenuEl.hidden;
  });
  tempoPercentBtnEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const step = (e.shiftKey ? 5 : 1) * (e.deltaY < 0 ? 1 : -1);
    setTempoPercent(tempoPercent + step, { defer: true });
  }, { passive: false });
}
if (tempoPercentMenuEl) {
  tempoPercentMenuEl.querySelectorAll('[data-percent]').forEach((b) => {
    b.addEventListener('click', () => {
      setTempoPercent(Number(b.dataset.percent));
      closeTempoPercentMenu();
    });
  });
  const tempoPercentCustomEl = tempoPercentMenuEl.querySelector('#tempoPercentCustom');
  if (tempoPercentCustomEl) {
    tempoPercentCustomEl.addEventListener('change', () => {
      setTempoPercent(parseInt(tempoPercentCustomEl.value, 10) || 100);
      closeTempoPercentMenu();
    });
  }
}
document.addEventListener('pointerdown', (e) => {
  const wrap = tempoPercentBtnEl && tempoPercentBtnEl.closest('.tempo-percent-wrap');
  if (wrap && !wrap.contains(e.target)) closeTempoPercentMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeTempoPercentMenu();
});
updateTempoPercentBtn();

function applyBpmChange() {""",
    'percent ui logic',
)

# --- плейбек: скорость = процент темпа (буфер на 100%, элемент с
#     preservesPitch при %≠100; вся машинерия 0.823 уже параметризована) ---
html = sub_once(
    html,
    """  function driftPlaybackRate(drift,base){const error=Number(drift)||0,speed=clamp(Number(base)||1,.5,1.5);if(Math.abs(error)<=.09)return speed;return clamp(speed*(1+(error>0?.008:-.008)),.5,1.5);}""",
    """  // B-135 / 0.926: скорость плейбека = сессионный процент темпа (состояние
  // живёт в главном коде). На 100% — буферный путь, при %≠100 — элемент
  // с preservesPitch: высоту сохраняем по решению владельца.
  function btTempoFactor(){const p=(typeof tempoPercent==='number'&&Number.isFinite(tempoPercent))?tempoPercent:100;return clamp(p/100,.5,1.5);}
  function driftPlaybackRate(drift,base){const error=Number(drift)||0,speed=clamp(Number(base)||1,.5,1.5);if(Math.abs(error)<=.09)return speed;return clamp(speed*(1+(error>0?.008:-.008)),.5,1.5);}""",
    'btTempoFactor def',
)
html = sub_once(
    html,
    """    const speed = clamp(Number(1) || 1, .5, 1.5);""",
    """    const speed = btTempoFactor();""",
    'point tempo speed',
)
html = sub_once(
    html,
    """      const speed = Number(1) || 1;
      const pos = Number(audio.currentTime) || 0;""",
    """      const speed = btTempoFactor();
      const pos = Number(audio.currentTime) || 0;""",
    'probe anchor speed',
)
html = sub_once(
    html,
    """      const speed = Number(1) || 1;
      const expected = Math.max(0, (ctx.currentTime - audioZeroCtxTime) * speed);""",
    """      const speed = btTempoFactor();
      const expected = Math.max(0, (ctx.currentTime - audioZeroCtxTime) * speed);""",
    'drift speed',
)
html = sub_once(
    html,
    """    const speed = Number(1) || 1;
    const wantBuffer = Math.abs(speed - 1) < 0.001;""",
    """    const speed = btTempoFactor();
    const wantBuffer = Math.abs(speed - 1) < 0.001;""",
    'restartBackingForSpeed speed',
)
html = sub_once(
    html,
    """    if(audio&&playbackPath!=='buffer')audio.playbackRate=1;""",
    """    if(audio&&playbackPath!=='buffer'){audio.playbackRate=btTempoFactor();rateApplied=audio.playbackRate;}""",
    'drawer render rate',
)
html = sub_once(
    html,
    """    const speed=Number(meta&&1)||1;""",
    """    const speed=btTempoFactor();""",
    'scheduleAudio speed',
)
html = sub_once(
    html,
    """const audioT=tAtQ(q), countIn=Math.max(0,songStart-launchBase), pickup=audioT-countIn*1;const audioStart=pickup>=0?launchBase:launchBase+Math.max(0,countIn-audioT/1);""",
    """const audioT=tAtQ(q), countIn=Math.max(0,songStart-launchBase), pickup=audioT-countIn*btTempoFactor();const audioStart=pickup>=0?launchBase:launchBase+Math.max(0,countIn-audioT/btTempoFactor());""",
    'preparePlaybackStart factor',
)
html = sub_once(
    html,
    """    const native=expectedEnd-expectedStart, dur=native/1;""",
    """    const native=expectedEnd-expectedStart, dur=native/btTempoFactor();""",
    'resolveScheduledEvent dur',
)
html = sub_once(
    html,
    """      audioPath:playbackPath, speed:1""",
    """      audioPath:playbackPath, speed:btTempoFactor()""",
    'resolveScheduledEvent log speed',
)
html = sub_once(
    html,
    """    path:playbackPath, speed:meta?1:null,""",
    """    path:playbackPath, speed:meta?btTempoFactor():null,""",
    'diagnostics speed',
)
html = sub_once(
    html,
    """function getCountInBpm(state){if(!meta)return 0;return bpmAtQ(eventQuarter(state.currentSectionIndex,state.currentSquareIndex,state.currentEventIndex,(state._sectionRepeatCount||{})['sec_'+state.currentSectionIndex],(state._squareRepeatCount||{})['sq_'+state.currentSectionIndex+'_'+state.currentSquareIndex]),1)*1;}""",
    """function getCountInBpm(state){if(!meta)return 0;return bpmAtQ(eventQuarter(state.currentSectionIndex,state.currentSquareIndex,state.currentEventIndex,(state._sectionRepeatCount||{})['sec_'+state.currentSectionIndex],(state._squareRepeatCount||{})['sq_'+state.currentSectionIndex+'_'+state.currentSquareIndex]),1)*btTempoFactor();}""",
    'getCountInBpm factor',
)
html = sub_once(
    html,
    """getBpmForBar,getFirstPassBpmForBar,getBpmForEvent""",
    """applyTempoPercent:()=>restartBackingForSpeed(),tempoFactor:btTempoFactor,getBpmForBar,getFirstPassBpmForBar,getBpmForEvent""",
    'bt api tempo percent',
)

# --- тест b39-metronome-sync: статический контракт под новую расстановку
#     (блок процента теперь стоит между reanchor и applyBpmChange) ---
tpath = ROOT / 'dev/tests/b39-metronome-sync-0784.js'
t = tpath.read_text(encoding='utf-8')
old_t = "assert(HTML.includes('  metronomeGridKey = null;\\n}\\nfunction applyBpmChange()'),"
new_t = "assert(HTML.includes('  metronomeGridKey = null;\\n}\\n// ---------- B-135 / 0.926: процент темпа у BPM ----------'),"
if old_t in t:
    t = sub_once(t, old_t, new_t, 'b39-metronome-sync contract')
    tpath.write_text(t, encoding='utf-8')
elif new_t not in t:
    sys.exit('FAIL [b39-metronome-sync contract]: якорь не найден')

# --- тест b39-chord-on-click-0785: песочнице не хватало двух стабов
#     (metronomeScheduledOscillators, PLAYBACK_SCHEDULER_LOOKAHEAD_MS) —
#     тест падал одинаково и на HEAD до волны; те же стабы есть в 0784 ---
spath = ROOT / 'dev/tests/b39-chord-on-click-0785.js'
st = spath.read_text(encoding='utf-8')
old_s = "globalTimeSig: '4/4', ctx, metronomeFrameId: null,\n      requestAnimationFrame(fn) { pending = fn; return ++frameId; },"
new_s = "globalTimeSig: '4/4', ctx, metronomeFrameId: null, metronomeScheduledOscillators: new Set(), PLAYBACK_SCHEDULER_LOOKAHEAD_MS: 500,\n      requestAnimationFrame(fn) { pending = fn; return ++frameId; },"
if old_s in st:
    st = sub_once(st, old_s, new_s, 'b39-chord-on-click-0785 sandbox stubs')
    spath.write_text(st, encoding='utf-8')
elif new_s not in st:
    sys.exit('FAIL [b39-chord-on-click-0785 sandbox stubs]: якорь не найден')

# --- sw.js ---
sw = sw_path.read_text(encoding='utf-8')
sw = sub_once(sw, "const CACHE_NAME = 'struchord-v925';", "const CACHE_NAME = 'struchord-v926';", 'sw version')

html_path.write_text(html, encoding='utf-8')
sw_path.write_text(sw, encoding='utf-8')
print('OK: волна B-135 пропатчена (версия 0.926).')
