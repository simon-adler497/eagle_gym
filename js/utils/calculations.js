// Eagle Gym — Wissenschaftliche Berechnungen (Makro-Ziele, MET-Cardio, VO2max, 7-Tage-Trend, Progressive Overload, Rhythmus-Hinweise)

import { MICRO_DEFINITIONS } from '../types.js';

export function getTodayStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Deutsche Zahlenformatierung (Komma statt Punkt) & fehlertolerantes Parsen
export function formatDE(val, decimals = 1) {
  if (val === null || val === undefined || val === '' || isNaN(Number(val))) return '–';
  const num = Number(val);
  if (decimals === null) return String(num).replace('.', ',');
  return num.toFixed(decimals).replace('.', ',');
}

export function formatInputDE(val) {
  if (val === null || val === undefined || val === '') return '';
  return String(val).replace('.', ',');
}

export function parseDecimalDE(val) {
  if (val === null || val === undefined) return NaN;
  const cleaned = String(val).trim().replace(/\s/g, '').replace(',', '.');
  if (!cleaned) return NaN;
  return parseFloat(cleaned);
}

export function splitMinutesToHM(totalMinutes) {
  const m = Math.max(0, Math.round(Number(totalMinutes) || 0));
  return { hours: Math.floor(m / 60), minutes: m % 60 };
}

export function formatDurationHM(totalMinutes) {
  const { hours, minutes } = splitMinutesToHM(totalMinutes);
  if (hours > 0 && minutes > 0) return `${hours} Std. ${minutes} Min.`;
  if (hours > 0) return `${hours} Std.`;
  return `${minutes} Min.`;
}

// Herzfrequenz-Zonen (Zone 1–5) anhand Alter (& optional Ruhepuls nach Karvonen)
export function getHeartRateZones(age = 26, restingHr = null) {
  const maxHr = Math.round(220 - (Number(age) || 26));
  const rhr = Number(restingHr) >= 35 && Number(restingHr) <= 100 ? Number(restingHr) : null;
  const calcBpm = (pct) => (rhr ? Math.round(rhr + (maxHr - rhr) * pct) : Math.round(maxHr * pct));

  return {
    maxHr,
    usesKarvonen: Boolean(rhr),
    zones: [
      { id: 1, name: 'Zone 1', label: 'Regeneration', min: calcBpm(0.50), max: calcBpm(0.60), color: '#94A3B8', desc: 'Sehr locker, aktive Erholung' },
      { id: 2, name: 'Zone 2', label: 'Grundlage', min: calcBpm(0.60), max: calcBpm(0.70), color: '#22C55E', desc: 'Ausdauer-Basis & Fettstoffwechsel' },
      { id: 3, name: 'Zone 3', label: 'Aerob / Tempo', min: calcBpm(0.70), max: calcBpm(0.80), color: '#38BDF8', desc: 'Zügiges Tempo, mittlere Belastung' },
      { id: 4, name: 'Zone 4', label: 'Schwelle', min: calcBpm(0.80), max: calcBpm(0.90), color: '#F5A623', desc: 'Laktatschwelle, intensives Tempo' },
      { id: 5, name: 'Zone 5', label: 'VO2max', min: calcBpm(0.90), max: maxHr, color: '#F43F5E', desc: 'Maximal-Intervalle (z. B. 4×4 Min)' }
    ]
  };
}

export function detectHrZone(avgHr, age = 26, restingHr = null) {
  const hr = Number(avgHr);
  if (!hr || hr < 50) return null;
  const { zones } = getHeartRateZones(age, restingHr);
  for (let i = zones.length - 1; i >= 0; i--) {
    if (hr >= zones[i].min) return zones[i];
  }
  return zones[0];
}

export function formatDateDE(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: 'short' });
}

export function daysBetween(dateStrA, dateStrB) {
  const a = new Date(dateStrA + 'T00:00:00');
  const b = new Date(dateStrB + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}

// Mifflin-St Jeor + Muskelaufbau-Makros
export function calculateRecommendedTargets(profile, latestWeightKg = 78) {
  const weight = Number(latestWeightKg) || 78;
  const height = Number(profile.heightCm) || 180;
  const age = Number(profile.age) || 26;
  const activity = Number(profile.activityLevel) || 1.55;

  let bmr = 10 * weight + 6.25 * height - 5 * age;
  if (profile.sex === 'female') bmr -= 161;
  else if (profile.sex === 'other') bmr -= 78;
  else bmr += 5;

  const tdee = bmr * activity;
  let adjustment = 0;
  if (profile.goal === 'muscle_gain') adjustment = Number(profile.calorieSurplus ?? 250);
  else if (profile.goal === 'fat_loss') adjustment = -400;

  const targetCalories = Math.round((tdee + adjustment) / 10) * 10;
  // Muskelaufbau: ~2.0 g Protein/kg, ~0.9 g Fett/kg, Rest Kohlenhydrate
  const proteinPerKg = profile.goal === 'fat_loss' ? 2.2 : 2.0;
  const targetProtein = Math.round(weight * proteinPerKg);
  const targetFat = Math.round(weight * 0.95);
  const remainingKcal = Math.max(200, targetCalories - targetProtein * 4 - targetFat * 9);
  const targetCarbs = Math.round(remainingKcal / 4);
  const targetWaterMl = Math.round((weight * 38) / 100) * 100;

  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    targetCalories,
    targetProtein,
    targetCarbs,
    targetFat,
    targetFiber: Math.max(28, Math.round(targetCalories / 90)),
    targetWaterMl
  };
}

// Cardio MET-Kalorienberechnung anhand Sportart, Pace/Geschwindigkeit, Dauer & Körpergewicht
export function estimateCardioCalories({ sport, durationMin, distanceKm, paceMinPerKm, weightKg = 78 }) {
  const dur = Number(durationMin) || 0;
  const dist = Number(distanceKm) || 0;
  const weight = Number(weightKg) || 78;
  if (dur <= 0) return 0;

  let met = 7.5;
  const speedKmh = dist > 0 ? (dist / (dur / 60)) : (paceMinPerKm > 0 ? 60 / paceMinPerKm : 0);

  if (sport === 'running') {
    if (speedKmh > 0) {
      // Präzise MET-Skala nach Laufgeschwindigkeit
      if (speedKmh < 7.5) met = 7.0;
      else if (speedKmh < 8.8) met = 8.3;
      else if (speedKmh < 10.0) met = 9.8;
      else if (speedKmh < 11.2) met = 11.0;
      else if (speedKmh < 12.5) met = 11.8;
      else if (speedKmh < 14.0) met = 12.8;
      else met = 14.5;
    } else {
      met = 9.8;
    }
  } else if (sport === 'cycling') {
    if (speedKmh > 0) {
      if (speedKmh < 16) met = 5.5;
      else if (speedKmh < 20) met = 6.8;
      else if (speedKmh < 24) met = 8.5;
      else if (speedKmh < 28) met = 10.5;
      else met = 12.5;
    } else {
      met = 7.5;
    }
  } else if (sport === 'walking') {
    met = speedKmh >= 6 ? 5.0 : 4.0;
  } else if (sport === 'swimming') {
    met = 8.3;
  } else if (sport === 'rowing') {
    met = 8.5;
  } else if (sport === 'hiit') {
    met = 10.5;
  }

  // Formel: kcal = MET * 3.5 * weightKg / 200 * durationMin
  return Math.round((met * 3.5 * weight / 200) * dur);
}

export function formatPace(minPerKm) {
  if (!minPerKm || !isFinite(minPerKm) || minPerKm <= 0) return '–';
  const mins = Math.floor(minPerKm);
  const secs = Math.round((minPerKm - mins) * 60);
  if (secs === 60) return `${mins + 1}:00`;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function parsePaceInput(str) {
  if (!str) return null;
  const clean = String(str).trim().replace(',', '.');
  if (clean.includes(':')) {
    const [m, s] = clean.split(':').map(Number);
    if (!isNaN(m) && !isNaN(s)) return m + s / 60;
  }
  const num = parseFloat(clean);
  return isNaN(num) ? null : num;
}

// VO2max Bewertung (nach ACSM / Cooper alters- & geschlechtsspezifisch) + konkrete Verbesserungstipps
export function evaluateVO2max(vo2, age = 26, sex = 'male') {
  if (!vo2 || vo2 <= 0) return null;
  const val = Number(vo2);
  const isFemale = sex === 'female';
  // Alterskorrektur (~0.4 ml/kg/min pro Jahr ab 25)
  const ageOffset = Math.max(0, (Number(age) - 25) * 0.35);

  const thresholds = isFemale
    ? { excellent: 46 - ageOffset, good: 39 - ageOffset, average: 33 - ageOffset, fair: 28 - ageOffset }
    : { excellent: 52 - ageOffset, good: 45 - ageOffset, average: 39 - ageOffset, fair: 33 - ageOffset };

  let level, color, percentile, summary, protocol;
  if (val >= thresholds.excellent) {
    level = 'Exzellent / Athlet';
    color = '#22C55E';
    percentile = Math.min(99, Math.round(85 + ((val - thresholds.excellent) / 12) * 14));
    summary = 'Starkes Herz-Kreislauf-System – Top-15 % deiner Altersgruppe!';
    protocol = [
      '80/20-Regel halten: 80 % lockere Zone-2-Einheiten (65–75 % Max-HF) + 20 % hochintensive Reize.',
      '1× pro Woche Norwegisches 4×4-Protokoll (4 Min bei 85–95 % Max-HF, 3 Min locker traben) hält & pusht das Maximum.',
      'Schlaf (7,5–9 h) & Eisen/Vitamin-B12 im Blick behalten, um die Sauerstoffbindung optimal zu nutzen.'
    ];
  } else if (val >= thresholds.good) {
    level = 'Gut / Überdurchschnittlich';
    color = '#38BDF8';
    percentile = Math.round(65 + ((val - thresholds.good) / Math.max(1, thresholds.excellent - thresholds.good)) * 20);
    summary = 'Solide Fitness-Basis – mit gezielten Intervallen springst du ins Top-Level.';
    protocol = [
      '2× pro Woche 35–50 Min lockeres Zone-2-Cardio (Du kannst noch ganze Sätze sprechen) baut Mitochondrien auf.',
      '1× pro Woche 4×4-Minuten-Intervalle (hart, aber kontrolliert) sind der stärkste Hebel für +3 bis +5 VO2max-Punkte in 8 Wochen.',
      'Krafttraining & Cardio idealerweise 6+ Stunden trennen oder an getrennten Tagen legen.'
    ];
  } else if (val >= thresholds.average) {
    level = 'Solide / Durchschnitt';
    color = '#F5A623';
    percentile = Math.round(40 + ((val - thresholds.average) / Math.max(1, thresholds.good - thresholds.average)) * 25);
    summary = 'Guter Ausgangspunkt – hier sind schnelle, sichtbare Fortschritte möglich!';
    protocol = [
      'Starte mit 2–3× pro Woche 30–40 Min lockerem Ausdauertraining (Joggen, Radfahren oder zügiges Steigungs-Gehen in Zone 2).',
      'Baue 1× pro Woche kurze Tempo-Wechsel ein (z. B. 6× 2 Min zügig / 2 Min locker).',
      'Regelmäßigkeit schlägt Härte: Schon +60 Min Zone-2 pro Woche hebt VO2max in 4–6 Wochen spürbar.'
    ];
  } else {
    level = 'Ausbaufähig';
    color = '#F97316';
    percentile = Math.max(10, Math.round(15 + (val / Math.max(1, thresholds.average)) * 25));
    summary = 'Riesiges Potenzial – deine Herz-Kreislauf-Kapazität reagiert jetzt besonders schnell!';
    protocol = [
      'Fokus zuerst auf Grundlagen: 3× pro Woche 25–35 Min lockeres Radfahren, zügiges Gehen oder Lauf-Geh-Intervalle.',
      'Ziel: 150 aktive Minuten pro Woche erreichen, bevor du harte Intervalle einbaust.',
      'Alltagsschritte schrittweise auf 8.000+ steigern – verbessert gleichzeitig Regeneration fürs Krafttraining.'
    ];
  }

  return { value: val, level, color, percentile, summary, protocol };
}

// 7-Tage-Gewichtstrend & Muskelaufbau-Rate
export function computeWeightStats(healthLogs) {
  const entries = Object.values(healthLogs || {})
    .filter((l) => l && typeof l.weightKg === 'number' && l.weightKg > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (entries.length === 0) return { latest: null, avg7: null, prevAvg7: null, weeklyDelta: null, entries: [] };

  const latest = entries[entries.length - 1];
  const last7 = entries.slice(-7);
  const avg7 = last7.reduce((s, e) => s + e.weightKg, 0) / last7.length;

  const prevSlice = entries.length > 7 ? entries.slice(-14, -7) : entries.slice(0, Math.max(1, Math.floor(entries.length / 2)));
  const prevAvg7 = prevSlice.length ? prevSlice.reduce((s, e) => s + e.weightKg, 0) / prevSlice.length : null;
  const weeklyDelta = prevAvg7 !== null && entries.length >= 2 ? Number((avg7 - prevAvg7).toFixed(2)) : null;

  return {
    latest,
    avg7: Number(avg7.toFixed(2)),
    prevAvg7: prevAvg7 !== null ? Number(prevAvg7.toFixed(2)) : null,
    weeklyDelta,
    entries
  };
}

// Tages-Nährwerte aggregieren
export function aggregateNutritionForDate(foodLogs, dateStr) {
  const dayLogs = (foodLogs || []).filter((f) => f.date === dateStr);
  const totals = {
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
    micros: {}
  };
  for (const m of MICRO_DEFINITIONS) totals.micros[m.key] = 0;

  for (const item of dayLogs) {
    totals.calories += Number(item.calories) || 0;
    totals.protein += Number(item.protein) || 0;
    totals.carbs += Number(item.carbs) || 0;
    totals.fat += Number(item.fat) || 0;
    totals.fiber += Number(item.fiber) || 0;
    if (item.micros) {
      for (const m of MICRO_DEFINITIONS) {
        totals.micros[m.key] += Number(item.micros[m.key]) || 0;
      }
    }
  }
  return { dayLogs, totals };
}

// Progressive Overload: Letzte Leistung für eine Übung finden
export function getLastExercisePerformance(workouts, exerciseName, excludeWorkoutId = null) {
  const target = (exerciseName || '').trim().toLowerCase();
  if (!target) return null;

  const sorted = [...(workouts || [])]
    .filter((w) => w.type === 'strength' && w.id !== excludeWorkoutId)
    .sort((a, b) => (b.startedAt || b.date || '').localeCompare(a.startedAt || a.date || ''));

  for (const w of sorted) {
    const match = (w.exercises || []).find((ex) => (ex.name || '').trim().toLowerCase() === target);
    if (match && match.sets && match.sets.length > 0) {
      const doneSets = match.sets.filter((s) => Number(s.reps) > 0);
      if (doneSets.length === 0) continue;
      // Bester Satz nach geschätztem 1RM (Epley)
      let bestSet = doneSets[0];
      let best1RM = 0;
      for (const s of doneSets) {
        const wKg = Number(s.weightKg) || 0;
        const r = Number(s.reps) || 0;
        const e1rm = wKg * (1 + r / 30);
        if (e1rm >= best1RM) {
          best1RM = e1rm;
          bestSet = s;
        }
      }
      const totalVolume = doneSets.reduce((sum, s) => sum + (Number(s.weightKg) || 0) * (Number(s.reps) || 0), 0);
      return {
        date: w.date,
        bestSet,
        sets: doneSets,
        est1RM: Math.round(best1RM * 10) / 10,
        totalVolume: Math.round(totalVolume)
      };
    }
  }
  return null;
}

// Detaillierte Geräte- & Übungs-Statistiken (Steigerung in kg & %, PR, e1RM, Volumen, Verlauf)
export function computeAllExerciseStats(workouts) {
  const byName = new Map();
  const sorted = [...(workouts || [])]
    .filter((w) => w.type === 'strength')
    .sort((a, b) => (a.startedAt || a.date || '').localeCompare(b.startedAt || b.date || ''));

  for (const w of sorted) {
    for (const ex of w.exercises || []) {
      const name = (ex.name || '').trim();
      if (!name) continue;
      const doneSets = (ex.sets || []).filter((s) => Number(s.reps) > 0);
      if (!doneSets.length) continue;

      let sessionMaxW = 0;
      let sessionBest1RM = 0;
      let sessionBestSet = doneSets[0];
      let sessionVol = 0;

      for (const s of doneSets) {
        const wKg = Number(s.weightKg) || 0;
        const r = Number(s.reps) || 0;
        sessionVol += wKg * r;
        if (wKg > sessionMaxW) sessionMaxW = wKg;
        const e1 = wKg * (1 + r / 30);
        if (e1 >= sessionBest1RM) {
          sessionBest1RM = e1;
          sessionBestSet = { weightKg: wKg, reps: r };
        }
      }

      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push({
        date: w.date,
        maxWeightKg: sessionMaxW,
        est1RM: Math.round(sessionBest1RM * 10) / 10,
        bestSet: sessionBestSet,
        volume: Math.round(sessionVol),
        setsCount: doneSets.length
      });
    }
  }

  const results = [];
  for (const [name, history] of byName.entries()) {
    const first = history[0];
    const latest = history[history.length - 1];
    let prWeight = first.maxWeightKg;
    let prWeightDate = first.date;
    let best1RM = first.est1RM;
    let bestSet = first.bestSet;
    let bestVolume = first.volume;

    for (const h of history) {
      if (h.maxWeightKg >= prWeight) {
        prWeight = h.maxWeightKg;
        prWeightDate = h.date;
      }
      if (h.est1RM >= best1RM) {
        best1RM = h.est1RM;
        bestSet = h.bestSet;
      }
      if (h.volume > bestVolume) bestVolume = h.volume;
    }

    const deltaE1RM = history.length >= 2 ? Math.round((latest.est1RM - first.est1RM) * 10) / 10 : 0;
    const deltaPct = history.length >= 2 && first.est1RM > 0
      ? Math.round(((latest.est1RM - first.est1RM) / first.est1RM) * 1000) / 10
      : 0;
    const deltaMaxW = history.length >= 2 ? Math.round((latest.maxWeightKg - first.maxWeightKg) * 10) / 10 : 0;

    results.push({
      name,
      sessions: history.length,
      first,
      latest,
      prWeight,
      prWeightDate,
      best1RM,
      bestSet,
      bestVolume,
      deltaE1RM,
      deltaPct,
      deltaMaxW,
      history
    });
  }

  return results.sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name, 'de'));
}

// Smarte, unaufdringliche Rhythmus-Empfehlungen (KEIN Zwang!)
export function getSmartRhythmHints(healthLogs, workouts, todayStr = getTodayStr()) {
  const hints = [];
  const allHealth = Object.values(healthLogs || {}).sort((a, b) => b.date.localeCompare(a.date));

  const lastWeight = allHealth.find((h) => typeof h.weightKg === 'number' && h.weightKg > 0);
  if (!lastWeight) {
    hints.push({ id: 'weight', icon: 'scale', label: 'Start-Gewicht eintragen', sub: 'Empfohlen: 3–7× pro Woche morgens', action: 'health:weight', tone: 'gold' });
  } else {
    const gap = daysBetween(lastWeight.date, todayStr);
    if (gap >= 2) {
      hints.push({ id: 'weight', icon: 'scale', label: `Gewicht zuletzt vor ${gap} Tagen`, sub: 'Für sauberen 7-Tage-Trend optional heute wiegen', action: 'health:weight', tone: 'gold' });
    }
  }

  const lastMeasurements = allHealth.find((h) => h.measurements && Object.values(h.measurements).some((v) => Number(v) > 0));
  if (!lastMeasurements) {
    hints.push({ id: 'measure', icon: 'ruler', label: 'Körpermaße optional festhalten', sub: 'Empfohlen: alle 2–4 Wochen', action: 'health:measurements', tone: 'muted' });
  } else {
    const gap = daysBetween(lastMeasurements.date, todayStr);
    if (gap >= 14) {
      hints.push({ id: 'measure', icon: 'ruler', label: `Maße zuletzt vor ${gap} Tagen`, sub: 'Ideal alle 2–4 Wochen zum Muskelaufbau-Check', action: 'health:measurements', tone: 'muted' });
    }
  }

  const lastVo2 = allHealth.find((h) => typeof h.vo2max === 'number' && h.vo2max > 0);
  if (!lastVo2) {
    hints.push({ id: 'vo2', icon: 'heart-pulse', label: 'VO2max eintragen & Tipps erhalten', sub: 'Empfohlen: 1× im Monat', action: 'health:vo2max', tone: 'cyan' });
  } else {
    const gap = daysBetween(lastVo2.date, todayStr);
    if (gap >= 30) {
      hints.push({ id: 'vo2', icon: 'heart-pulse', label: `VO2max-Update (vor ${gap} Tagen)`, sub: 'Monatlicher Ausdauer-Check', action: 'health:vo2max', tone: 'cyan' });
    }
  }

  const todayHealth = healthLogs?.[todayStr];
  const hour = new Date().getHours();
  if (!todayHealth?.sleepHours && hour >= 6 && hour <= 13) {
    hints.push({ id: 'sleep', icon: 'moon', label: 'Schlaf von letzter Nacht?', sub: 'Optional – hilft bei Regenerations-Tipps', action: 'health:sleep', tone: 'muted' });
  }

  return hints.slice(0, 3);
}
