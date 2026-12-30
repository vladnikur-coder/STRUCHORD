#!/usr/bin/env python3
"""0.1029 — ремонт кривой гашения: гаснущая нота больше не «играет заново».

Диагноз владельца (подтверждён замерами): dampRingingVoicesAt и релиз в
pluckString делали cancelScheduledValues(t) + setValueAtTime(val, t).
Отмена сносит и decay-рампу голоса (её конец позже t) — громкость после
этого висит на последнем оставшемся якоре (пике после атаки) до самого t,
а потом скачком падает к val. Итог: затухающая нота перед повторным щипком
(или перед своим релизом) успевает «заново» прозвучать в полную силу —
ровно тот артефакт, что слышал владелец на переборах. Плюс val считался
«средней» экспонентой computeEnvValueAt, которая для фазы атаки и
fadeIn/fadeOut даёт чужое значение, а для уже гасящихся/релизящихся
голосов — кривую не того конца (decayEnd в реестре укорочен).

Фикс (кривую гашения не меняем — те же времена, пороги и правила выбора
голосов; меняется только восстановление прежней кривой до момента гашения):
1) voiceEnvValueAt(voice, t) — истинная громкость по реальной кривой
   голоса: линейная атака/fadeIn, экспоненциальный decay, fadeOut-сегмент
   от якоря valueAt(from), уже идущее гашение (поля damped*), естественный
   конец envDecayEnd. computeEnvValueAt делегирует в неё же.
2) dampRingingVoicesAt: после cancel прежняя кривая восстанавливается
   рампой к voiceEnvValueAt(voice, startAt) — экспонентой от якоря атаки/
   fadeOut/предыдущего гашения (лежит на той же кривой), а в фазе атаки и
   fadeIn (якорь — нуль в startTime) — линейной. cancelAndHoldAtTime не
   используется. Повторное гашение считает громкость по рампе гашения.
3) ta же схема в релизе pluckString (releaseAt): cut по voiceEnvValueAt,
   восстановление рампой (экспонента; линейная в атаке/fadeIn).
4) Реестр голоса дополнен полями envDecayEnd/fadeInEnd/fadeOutFrom/
   fadeOutTarget — форма кривой для п.1-3 (старые записи без полей
   считаются обычной атака+decay).

Темп, длительности, тембр, fade/jitter и правила «какие голоса гасить»
не изменены.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HTML = ROOT / 'STRUCHORD.html'
SW = ROOT / 'sw.js'

html = HTML.read_text(encoding='utf-8')
sw = SW.read_text(encoding='utf-8')


def rep(old, new, label, text, count=1):
    found = text.count(old)
    assert found == count, f'{label}: expected {count} occurrence(s), found {found}'
    return text.replace(old, new, count)


html = rep(
    "function computeEnvValueAt(voice, t) {\n"
    "  if (t <= voice.attackEnd) return voice.peakGain;\n"
    "  if (t >= voice.decayEnd) return voice.floorGain;\n"
    "  const ratio = (t - voice.attackEnd) / (voice.decayEnd - voice.attackEnd);\n"
    "  return voice.peakGain * Math.pow(voice.floorGain / voice.peakGain, ratio);\n"
    "}",
    "// 0.1029: истинная громкость голоса в момент t по его реальной кривой\n"
    "// (линейная атака/fadeIn, экспоненциальный decay, fadeOut-сегмент от\n"
    "// якоря valueAt(from) и уже начатое гашение) — в отличие от прежней\n"
    "// «средней» экспоненты, которая для фазы атаки и fadeIn/fadeOut давала\n"
    "// чужое значение. Поля — из записи голоса в ringingVoices: envDecayEnd\n"
    "// — естественный конец огибающей (decayEnd там может быть укорочен\n"
    "// релизом или гашением); у записей без полей кривая — обычная.\n"
    "function voiceEnvValueAt(voice, t) {\n"
    "  const peak = voice.peakGain || 0;\n"
    "  if (!(peak > 0)) return 0;\n"
    "  const floor = voice.floorGain || 0.0006;\n"
    "  if (voice.dampedAt != null && t >= voice.dampedAt) {\n"
    "    if (t >= voice.dampedEnd) return voice.dampedTarget;\n"
    "    const r = (t - voice.dampedAt) / Math.max(1e-6, voice.dampedEnd - voice.dampedAt);\n"
    "    return voice.dampedFrom * Math.pow(Math.max(voice.dampedTarget, 1e-9) / Math.max(voice.dampedFrom, 1e-9), r);\n"
    "  }\n"
    "  const start = voice.startTime;\n"
    "  const fadeInEnd = voice.fadeInEnd || 0;\n"
    "  const introEnd = fadeInEnd > 0 ? fadeInEnd : voice.attackEnd;\n"
    "  if (t <= introEnd) {\n"
    "    if (t <= start) return 0;\n"
    "    return peak * (t - start) / Math.max(1e-6, introEnd - start);\n"
    "  }\n"
    "  const naturalEnd = voice.envDecayEnd || voice.decayEnd;\n"
    "  const outFrom = voice.fadeOutFrom || 0;\n"
    "  if (outFrom > 0 && t > outFrom) {\n"
    "    const outTarget = voice.fadeOutTarget || Math.max(0.0004, peak * 0.02);\n"
    "    if (t >= naturalEnd) return outTarget;\n"
    "    const fromVal = peak * Math.pow(floor / peak, (outFrom - voice.attackEnd) / Math.max(1e-6, naturalEnd - voice.attackEnd));\n"
    "    const r = (t - outFrom) / Math.max(1e-6, naturalEnd - outFrom);\n"
    "    return fromVal * Math.pow(outTarget / Math.max(fromVal, 1e-9), r);\n"
    "  }\n"
    "  if (t >= naturalEnd) return floor;\n"
    "  const ratio = (t - introEnd) / Math.max(1e-6, naturalEnd - introEnd);\n"
    "  return peak * Math.pow(floor / peak, ratio);\n"
    "}\n"
    "\n"
    "function computeEnvValueAt(voice, t) {\n"
    "  return voiceEnvValueAt(voice, t);\n"
    "}",
    'voiceEnvValueAt + delegate',
    text=html,
)

html = rep(
    "    const val = computeEnvValueAt(voice, t);\n"
    "    // Голос и так уже практически неслышен (естественно затух) — трогать\n"
    "    // не нужно, иначе именно принудительный \"подъём\" таких тихих хвостов\n"
    "    // перед обрывом и создавал слышимый синхронный провал громкости.\n"
    "    if (val < voice.peakGain * 0.03) return;\n"
    "    // 0.924: замена голоса — точно в момент нового щипка и ровно fadeTime,\n"
    "    // без джиттера граничного глушения (иначе до 20 мс старый голос звучал\n"
    "    // бы в полную силу поверх нового).\n"
    "    const jitter = stringKey != null ? 0 : Math.random() * 0.02;\n"
    "    const localFade = stringKey != null ? fadeTime : fadeTime * (0.85 + Math.random() * 0.3);\n"
    "    const startAt = t + jitter;\n"
    "    try {\n"
    "      voice.env.gain.cancelScheduledValues(startAt);\n"
    "      voice.env.gain.setValueAtTime(val, startAt);\n"
    "      voice.env.gain.exponentialRampToValueAtTime(Math.max(val * 0.05, 0.0004), startAt + localFade);\n"
    "    } catch (e) {}\n"
    "    try {\n"
    "      voice.src.stop(startAt + localFade + 0.02);\n"
    "    } catch (e) {}\n"
    "    voice.decayEnd = startAt + localFade;",
    "    const val = voiceEnvValueAt(voice, t);\n"
    "    // Голос и так уже практически неслышен (естественно затух) — трогать\n"
    "    // не нужно, иначе именно принудительный \"подъём\" таких тихих хвостов\n"
    "    // перед обрывом и создавал слышимый синхронный провал громкости.\n"
    "    if (val < voice.peakGain * 0.03) return;\n"
    "    // 0.924: замена голоса — точно в момент нового щипка и ровно fadeTime,\n"
    "    // без джиттера граничного глушения (иначе до 20 мс старый голос звучал\n"
    "    // бы в полную силу поверх нового).\n"
    "    const jitter = stringKey != null ? 0 : Math.random() * 0.02;\n"
    "    const localFade = stringKey != null ? fadeTime : fadeTime * (0.85 + Math.random() * 0.3);\n"
    "    const startAt = t + jitter;\n"
    "    // 0.1029: cancelScheduledValues(startAt) сносит и decay-рампу голоса\n"
    "    // (её конец позже startAt) — после отмены громкость висит на\n"
    "    // последнем якоре (пике после атаки), и прежний setValueAtTime(val,\n"
    "    // startAt) давал скачок вниз ровно в startAt: гаснущая нота перед\n"
    "    // повторным щипком успевала «заново» прозвучать в полную силу.\n"
    "    // Прежнюю кривую до startAt восстанавливаем рампой к истинному\n"
    "    // значению в startAt: экспонента от якоря атаки/fadeOut/предыдущего\n"
    "    // гашения лежит на той же кривой; в фазе атаки и fadeIn якорь — нуль\n"
    "    // в startTime, там рампа линейная. cancelAndHoldAtTime не используем\n"
    "    // (есть не во всех браузерах).\n"
    "    const intoVal = voiceEnvValueAt(voice, startAt);\n"
    "    const fadeInEnd = voice.fadeInEnd || 0;\n"
    "    const linearIntro = voice.dampedAt == null\n"
    "      && (startAt <= voice.attackEnd || (fadeInEnd > 0 && startAt < fadeInEnd));\n"
    "    const dampTarget = Math.max(intoVal * 0.05, 0.0004);\n"
    "    try {\n"
    "      voice.env.gain.cancelScheduledValues(startAt);\n"
    "      if (linearIntro) voice.env.gain.linearRampToValueAtTime(Math.max(intoVal, 0), startAt);\n"
    "      else voice.env.gain.exponentialRampToValueAtTime(Math.max(intoVal, 0.0004), startAt);\n"
    "      voice.env.gain.exponentialRampToValueAtTime(dampTarget, startAt + localFade);\n"
    "    } catch (e) {}\n"
    "    try {\n"
    "      voice.src.stop(startAt + localFade + 0.02);\n"
    "    } catch (e) {}\n"
    "    voice.decayEnd = startAt + localFade;\n"
    "    voice.dampedAt = startAt;\n"
    "    voice.dampedFrom = intoVal;\n"
    "    voice.dampedTarget = dampTarget;\n"
    "    voice.dampedEnd = startAt + localFade;",
    'damp curve reconstruction',
    text=html,
)

html = rep(
    "  if (releaseAt > startTime && releaseAt < decayEnd) {\n"
    "    const rel = Math.max(0.01, releaseTime);\n"
    "    const cut = valueAt(releaseAt);\n"
    "    env.gain.cancelScheduledValues(releaseAt);\n"
    "    env.gain.setValueAtTime(cut, releaseAt);\n"
    "    env.gain.exponentialRampToValueAtTime(Math.max(cut * 0.05, 0.0004), releaseAt + rel);\n"
    "    stopAt = releaseAt + rel + 0.02;\n"
    "  }",
    "  if (releaseAt > startTime && releaseAt < decayEnd) {\n"
    "    const rel = Math.max(0.01, releaseTime);\n"
    "    // 0.1029: та же отмена, что в dampRingingVoicesAt: cancel сносит\n"
    "    // decay-рампу, и без восстановления кривой громкость висела бы на\n"
    "    // пике до releaseAt. cut — по истинной кривой (атака/fadeIn/fadeOut),\n"
    "    // рампа к нему восстанавливает прежний спад (в атаке/fadeIn — линейная).\n"
    "    const fadeInEndT = fadeIn ? startTime + Math.min(0.3, Math.max(0.05, duration * 0.6)) : 0;\n"
    "    const cut = voiceEnvValueAt({\n"
    "      startTime, attackEnd, peakGain: gain, floorGain, envDecayEnd: decayEnd,\n"
    "      fadeInEnd: fadeInEndT,\n"
    "      fadeOutFrom: fadeOut ? startTime + Math.max(0.02, duration * 0.45) : 0,\n"
    "      fadeOutTarget: fadeOut ? Math.max(0.0004, gain * 0.02) : 0,\n"
    "    }, releaseAt);\n"
    "    env.gain.cancelScheduledValues(releaseAt);\n"
    "    if (releaseAt <= attackEnd || (fadeInEndT > 0 && releaseAt < fadeInEndT)) {\n"
    "      env.gain.linearRampToValueAtTime(Math.max(cut, 0), releaseAt);\n"
    "    } else {\n"
    "      env.gain.exponentialRampToValueAtTime(Math.max(cut, 0.0004), releaseAt);\n"
    "    }\n"
    "    env.gain.exponentialRampToValueAtTime(Math.max(cut * 0.05, 0.0004), releaseAt + rel);\n"
    "    stopAt = releaseAt + rel + 0.02;\n"
    "  }",
    'pluckString release reconstruction',
    text=html,
)

html = rep(
    "    // Оборванный голос «живёт» до своего обрыва: иначе глушение ладонью\n"
    "    // считало бы его ещё звучащим и тянуло бы из него громкость впустую.\n"
    "    decayEnd: releaseAt > startTime && releaseAt < decayEnd ? releaseAt : decayEnd,\n"
    "  });",
    "    // Оборванный голос «живёт» до своего обрыва: иначе глушение ладонью\n"
    "    // считало бы его ещё звучащим и тянуло бы из него громкость впустую.\n"
    "    decayEnd: releaseAt > startTime && releaseAt < decayEnd ? releaseAt : decayEnd,\n"
    "    // 0.1029: естественный конец огибающей и форма кривой для\n"
    "    // voiceEnvValueAt (decayEnd выше может быть укорочен релизом).\n"
    "    envDecayEnd: decayEnd,\n"
    "    fadeInEnd: fadeIn ? startTime + Math.min(0.3, Math.max(0.05, duration * 0.6)) : 0,\n"
    "    fadeOutFrom: fadeOut ? startTime + Math.max(0.02, duration * 0.45) : 0,\n"
    "    fadeOutTarget: fadeOut ? Math.max(0.0004, gain * 0.02) : 0,\n"
    "  });",
    'registry curve fields',
    text=html,
)

html = rep("· ver 0.1028</span>", "· ver 0.1029</span>", 'html version', text=html)

sw = rep("'struchord-v1028'", "'struchord-v1029'", 'sw version', text=sw)

HTML.write_text(html, encoding='utf-8')
SW.write_text(sw, encoding='utf-8')
print('patch-damp-curve-1029: OK', HTML.stat().st_size, SW.stat().st_size)
