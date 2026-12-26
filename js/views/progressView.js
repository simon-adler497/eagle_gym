// Eagle Gym — Fortschritts-Charts & Kompakte Coaching-Insights (Chart.js)

import { store } from '../store.js';
import { MICRO_DEFINITIONS } from '../types.js';
import {
  aggregateNutritionForDate,
  computeAllExerciseStats,
  computeWeightStats,
  evaluateVO2max,
  formatDateDE,
  formatDE,
  getTodayStr
} from '../utils/calculations.js';

let activeCharts = [];
let selectedExercise = '';

export function destroyProgressCharts() {
  for (const ch of activeCharts) {
    try { ch.destroy(); } catch {}
  }
  activeCharts = [];
}

export function renderProgressView(container, ctx) {
  destroyProgressCharts();

  const { state } = store;
  const profile = state.profile;
  const weightStats = computeWeightStats(state.healthLogs);

  // Detaillierte Geräte- & Übungs-Statistiken
  const allExStats = computeAllExerciseStats(state.workouts);
  const exerciseNames = allExStats.map((e) => e.name);
  if (!selectedExercise || !exerciseNames.includes(selectedExercise)) {
    selectedExercise = exerciseNames[0] || '';
  }
  const activeExStat = allExStats.find((e) => e.name === selectedExercise) || null;

  // Letzte 7 Tage Ernährungs-Aggregation
  const last7Dates = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7Dates.push(getTodayStr(d));
  }

  const dailyNut = last7Dates.map((ds) => ({ date: ds, ...aggregateNutritionForDate(state.foodLogs, ds) }));
  const trackedDays = dailyNut.filter((d) => d.dayLogs.length > 0);
  const avgKcal = trackedDays.length ? Math.round(trackedDays.reduce((s, d) => s + d.totals.calories, 0) / trackedDays.length) : 0;
  const avgProt = trackedDays.length ? Math.round(trackedDays.reduce((s, d) => s + d.totals.protein, 0) / trackedDays.length) : 0;

  // Mikronährstoff-Wochenschnitt
  const microCoverage = MICRO_DEFINITIONS.map((m) => {
    const avg = trackedDays.length
      ? trackedDays.reduce((s, d) => s + (d.totals.micros[m.key] || 0), 0) / trackedDays.length
      : 0;
    const pct = Math.min(130, Math.round((avg / m.target) * 100));
    return { ...m, avg, pct };
  });

  // VO2max Verlauf
  const vo2Entries = Object.values(state.healthLogs || {})
    .filter((h) => Number(h.vo2max) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latestVo2 = vo2Entries.at(-1);
  const vo2Eval = latestVo2 ? evaluateVO2max(latestVo2.vo2max, profile.age, profile.sex) : null;

  // Kompakte automatische Coaching-Hinweise
  const insights = buildCompactInsights(profile, weightStats, avgProt, avgKcal, trackedDays.length, vo2Eval, microCoverage);

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Analysen & Muskelaufbau-Fortschritt</div>
        <h1 class="page-title">Fortschritt & Trends</h1>
        <p class="page-subtitle">Deine Entwicklung bei Gewicht, Kraft, Makros, Mikronährstoffen und VO2max auf einen Blick.</p>
      </div>
    </div>

    <div class="stack-lg">
      <!-- Kompakte Coaching-Insights -->
      <section class="grid-3">
        ${insights.map((ins) => `
          <div class="card card-compact stack-sm" style="border-left: 3px solid ${ins.color};">
            <div class="row" style="gap:8px;">
              <i data-lucide="${ins.icon}" style="width:17px;height:17px;color:${ins.color};"></i>
              <strong style="font-size:14px;">${ins.title}</strong>
            </div>
            <div style="font-size:13px; color:var(--text-muted); line-height:1.45;">${ins.text}</div>
          </div>
        `).join('')}
      </section>

      <!-- Dedizierte Geräte- & Übungs-Statistiken (Steigerung pro Gerät) -->
      <section class="card stack-md">
        <div class="row-between" style="flex-wrap:wrap; gap:10px;">
          <div>
            <h2 class="card-title"><i data-lucide="dumbbell"></i> Geräte- & Übungs-Statistiken (Steigerung)</h2>
            <p style="font-size:13px; color:var(--text-muted); margin:3px 0 0;">
              Wähle ein Gerät oder eine Übung, um deine genaue Steigerung (kg & %), deinen Bestwert (PR) und den Verlauf zu sehen.
            </p>
          </div>
          ${exerciseNames.length ? `
            <select id="prog-ex-select" class="select" style="width:auto; min-width:210px; padding:8px 12px; font-size:13.5px; font-weight:600;">
              ${exerciseNames.map((n) => `<option value="${escapeHtml(n)}" ${n === selectedExercise ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}
            </select>
          ` : ''}
        </div>

        ${activeExStat ? `
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:10px;">
            <div class="stat-tile">
              <div class="stat-label">Steigerung (e1RM)</div>
              <div class="stat-value" style="font-size:20px; color:${activeExStat.deltaE1RM >= 0 ? 'var(--emerald)' : 'var(--coral)'};">
                ${activeExStat.sessions >= 2
                  ? `${activeExStat.deltaE1RM > 0 ? '+' : ''}${formatDE(activeExStat.deltaE1RM, 1)} kg`
                  : '1. Einheit'}
              </div>
              <div class="stat-sub">
                ${activeExStat.sessions >= 2
                  ? `${activeExStat.deltaPct > 0 ? '+' : ''}${formatDE(activeExStat.deltaPct, 1)} % seit Start (${formatDateDE(activeExStat.first.date)})`
                  : 'Ab der 2. Einheit wird deine Steigerung berechnet'}
              </div>
            </div>

            <div class="stat-tile">
              <div class="stat-label">Max-Gewicht (PR)</div>
              <div class="stat-value" style="font-size:20px; color:var(--gold);">${formatDE(activeExStat.prWeight, 1)} kg</div>
              <div class="stat-sub">
                ${activeExStat.sessions >= 2
                  ? `${activeExStat.deltaMaxW >= 0 ? '+' : ''}${formatDE(activeExStat.deltaMaxW, 1)} kg · am ${formatDateDE(activeExStat.prWeightDate)}`
                  : `am ${formatDateDE(activeExStat.prWeightDate)}`}
              </div>
            </div>

            <div class="stat-tile">
              <div class="stat-label">Bestes e1RM</div>
              <div class="stat-value" style="font-size:20px;">${formatDE(activeExStat.best1RM, 1)} kg</div>
              <div class="stat-sub">Bester Satz: ${formatDE(activeExStat.bestSet.weightKg, null)} kg × ${activeExStat.bestSet.reps}</div>
            </div>

            <div class="stat-tile">
              <div class="stat-label">Einheiten & Volumen</div>
              <div class="stat-value" style="font-size:20px;">${activeExStat.sessions}×</div>
              <div class="stat-sub">Max-Volumen: ${activeExStat.bestVolume} kg</div>
            </div>
          </div>

          <div class="chart-container"><canvas id="chart-strength"></canvas></div>

          <!-- Alle Geräte & Übungen auf einen Blick -->
          <div class="divider" style="margin:4px 0;"></div>
          <div style="font-size:13px; font-weight:700; color:var(--text-muted);">Alle deine Geräte & Übungen (${allExStats.length}) — antippen für Details</div>
          <div class="stack-sm" style="max-height:280px; overflow-y:auto;">
            ${allExStats.map((ex) => {
              const isSel = ex.name === selectedExercise;
              return `
                <button type="button" class="food-item-row" data-pick-ex-stat="${escapeHtml(ex.name)}" style="width:100%; text-align:left; border-color:${isSel ? 'var(--gold-border)' : 'var(--border)'}; background:${isSel ? 'var(--gold-soft)' : 'var(--surface-elevated)'};">
                  <div>
                    <div style="font-weight:700; font-size:14px;">${escapeHtml(ex.name)}</div>
                    <div class="mono" style="font-size:12px; color:var(--text-muted);">
                      ${ex.sessions}× trainiert · PR ${formatDE(ex.prWeight, 1)} kg · e1RM ${formatDE(ex.first.est1RM, 1)} → ${formatDE(ex.latest.est1RM, 1)} kg
                    </div>
                  </div>
                  <span class="badge ${ex.sessions < 2 ? 'badge-muted' : ex.deltaE1RM >= 0 ? 'badge-emerald' : 'badge-coral'} mono">
                    ${ex.sessions >= 2
                      ? `${ex.deltaE1RM > 0 ? '+' : ''}${formatDE(ex.deltaE1RM, 1)} kg (${ex.deltaPct > 0 ? '+' : ''}${formatDE(ex.deltaPct, 1)}%)`
                      : 'Basis'}
                  </span>
                </button>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="empty-state">Logge Kraft-Workouts (oder importiere aus Hevy), um für jedes Gerät deine Steigerung in kg & % zu sehen.</div>
        `}
      </section>

      <!-- Charts Zeile 1: Gewicht & Kalorien/Protein -->
      <section class="grid-2">
        <div class="card stack-sm">
          <div class="row-between">
            <h2 class="card-title"><i data-lucide="scale"></i> Gewicht & 7-Tage-Trend</h2>
            <span class="mono" style="font-size:12.5px; color:var(--gold);">${weightStats.avg7 ? 'Ø ' + formatDE(weightStats.avg7, 2) + ' kg' : 'Keine Daten'}</span>
          </div>
          ${weightStats.entries.length >= 2
            ? `<div class="chart-container"><canvas id="chart-weight"></canvas></div>`
            : `<div class="empty-state">Mindestens 2 Gewichtseinträge nötig für die Trendkurve.</div>`}
        </div>

        <div class="card stack-sm">
          <div class="row-between">
            <h2 class="card-title"><i data-lucide="flame"></i> Kalorien & Protein (7 Tage)</h2>
            <span class="mono" style="font-size:12px; color:var(--emerald);">Ø ${avgKcal} kcal · ${avgProt}g P</span>
          </div>
          <div class="chart-container"><canvas id="chart-nutrition"></canvas></div>
        </div>
      </section>

      <!-- Charts Zeile 2: VO2max -->
      <section class="card stack-sm">
        <div class="row-between">
          <h2 class="card-title"><i data-lucide="heart-pulse" style="color:var(--cyan);"></i> VO2max & Ausdauer-Trend</h2>
          <span class="badge badge-cyan mono">${vo2Eval ? formatDE(vo2Eval.value, 1) + ' · ' + vo2Eval.level.split('/')[0].trim() : 'Offen'}</span>
        </div>
        ${vo2Entries.length >= 1
          ? `<div class="chart-container"><canvas id="chart-vo2"></canvas></div>`
          : `<div class="empty-state">Trag deinen VO2max-Wert unter <strong>Körper & Health</strong> ein, um deine Entwicklung zu verfolgen.</div>`}
      </section>

      <!-- Mikronährstoff-Wochenbilanz -->
      <section class="card stack-md">
        <div class="row-between" style="flex-wrap:wrap; gap:8px;">
          <h2 class="card-title"><i data-lucide="atom"></i> Mikronährstoff-Wochenbilanz (Ø pro getracktem Tag)</h2>
          <span class="badge badge-muted mono">${trackedDays.length}/7 Tage erfasst</span>
        </div>
        <div class="micro-grid">
          ${microCoverage.map((m) => `
            <div class="micro-card">
              <div class="row-between" style="font-size:12.5px; margin-bottom:5px;">
                <span style="font-weight:600;">${m.label}</span>
                <span class="mono" style="color:${m.pct >= 80 ? 'var(--emerald)' : m.pct >= 50 ? 'var(--gold)' : 'var(--coral)'};">${m.pct}%</span>
              </div>
              <div class="progress-bar" style="height:6px;">
                <div class="progress-fill" style="width:${Math.min(100, m.pct)}%; background:${m.color};"></div>
              </div>
              <div class="mono" style="font-size:11px; color:var(--text-dim); margin-top:4px;">
                Ø ${m.target < 25 ? formatDE(m.avg, 1) : Math.round(m.avg)} / ${m.target < 25 ? formatDE(m.target, 1) : m.target} ${m.unit}
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    </div>
  `;

  container.querySelector('#prog-ex-select')?.addEventListener('change', (e) => {
    selectedExercise = e.target.value;
    ctx.rerender();
  });
  container.querySelectorAll('[data-pick-ex-stat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedExercise = btn.dataset.pickExStat;
      ctx.rerender();
    });
  });

  if (typeof window.Chart !== 'undefined') {
    mountCharts(weightStats, state.workouts, selectedExercise, dailyNut, vo2Entries, profile);
  }
}

function buildCompactInsights(profile, weightStats, avgProt, avgKcal, trackedDays, vo2Eval, microCoverage) {
  const list = [];

  // 1. Gewichtstrend Muskelaufbau
  if (weightStats.weeklyDelta !== null) {
    const d = weightStats.weeklyDelta;
    const dFmt = (d > 0 ? '+' : '') + formatDE(d, 2);
    const text =
      d >= 0.1 && d <= 0.45
        ? `Optimaler Muskelaufbau-Korridor (${dFmt} kg/Woche). Kalorienzufuhr genau halten!`
        : d < 0.1
          ? `Trend bei ${dFmt} kg/Woche. Für Muskelaufbau ggf. +150–200 kcal pro Tag ergänzen.`
          : `Trend bei ${dFmt} kg/Woche (recht schnell). Leicht reduzieren (~150 kcal), um lean aufzubauen.`;
    list.push({ title: 'Muskelaufbau-Trend', icon: 'trending-up', color: 'var(--gold)', text });
  } else {
    list.push({ title: 'Gewichtstrend', icon: 'scale', color: 'var(--gold)', text: 'Wiege dich 3–5× diese Woche, dann zeigt dir Eagle Gym automatisch deinen sauberen 7-Tage-Trend.' });
  }

  // 2. Protein & Mikros
  if (trackedDays > 0) {
    const protGap = profile.targetProtein - avgProt;
    const lowMicro = microCoverage.filter((m) => m.key !== 'sodium' && m.pct < 60).slice(0, 2).map((m) => m.label);
    const text =
      protGap <= 10
        ? `Starkes Protein-Level (Ø ${avgProt}g/Tag). ${lowMicro.length ? 'Achte diese Woche noch etwas auf: ' + lowMicro.join(' & ') + '.' : 'Auch deine Mikros sehen gut aus!'}`
        : `Im Schnitt fehlen ~${protGap}g Protein pro Tag (aktuell ${avgProt}g vs. ${profile.targetProtein}g Ziel). Ein Shake oder 250g Magerquark schließt die Lücke.`;
    list.push({ title: 'Protein & Mikros', icon: 'utensils', color: 'var(--emerald)', text });
  } else {
    list.push({ title: 'Protein-Ziel', icon: 'utensils', color: 'var(--emerald)', text: `Dein Ziel liegt bei ${profile.targetProtein}g Protein & ${profile.targetCalories} kcal täglich. Scanne oder logge dein erstes Essen!` });
  }

  // 3. VO2max
  if (vo2Eval) {
    list.push({ title: `VO2max (${formatDE(vo2Eval.value, 1)})`, icon: 'heart-pulse', color: 'var(--cyan)', text: vo2Eval.protocol[0] });
  } else {
    list.push({ title: 'VO2max-Potenzial', icon: 'heart-pulse', color: 'var(--cyan)', text: 'Trag deinen VO2max-Wert unter Körper & Health ein — du bekommst sofort persönliche Zone-2 & Intervall-Tipps.' });
  }

  return list;
}

function mountCharts(weightStats, workouts, exName, dailyNut, vo2Entries, profile) {
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  const gridColor = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.07)';
  const tickColor = isLight ? '#52596e' : '#8b93a8';

  const baseOpts = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { labels: { color: tickColor, boxWidth: 12, font: { family: 'Plus Jakarta Sans', size: 12 } } } },
    scales: {
      x: { grid: { display: false }, ticks: { color: tickColor, font: { family: 'JetBrains Mono', size: 11 } } },
      y: { grid: { color: gridColor }, ticks: { color: tickColor, font: { family: 'JetBrains Mono', size: 11 } } }
    }
  };

  // 1. Weight Chart
  const wCanvas = document.getElementById('chart-weight');
  if (wCanvas && weightStats.entries.length >= 2) {
    const entries = weightStats.entries.slice(-30);
    const ma7 = entries.map((_, idx) => {
      const slice = entries.slice(Math.max(0, idx - 6), idx + 1);
      return Number((slice.reduce((s, e) => s + e.weightKg, 0) / slice.length).toFixed(2));
    });
    activeCharts.push(
      new window.Chart(wCanvas, {
        type: 'line',
        data: {
          labels: entries.map((e) => formatDateDE(e.date)),
          datasets: [
            { label: 'Tagesgewicht (kg)', data: entries.map((e) => e.weightKg), borderColor: 'rgba(245,166,35,0.45)', backgroundColor: 'rgba(245,166,35,0.1)', pointRadius: 3, tension: 0.25 },
            { label: '7-Tage-Schnitt', data: ma7, borderColor: '#F5A623', borderWidth: 2.5, pointRadius: 0, tension: 0.35 }
          ]
        },
        options: baseOpts
      })
    );
  }

  // 2. Strength Chart
  const sCanvas = document.getElementById('chart-strength');
  if (sCanvas && exName) {
    const points = workouts
      .filter((w) => w.type === 'strength')
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((w) => {
        const match = (w.exercises || []).find((e) => e.name === exName);
        if (!match || !match.sets?.length) return null;
        let maxW = 0, best1rm = 0;
        for (const s of match.sets) {
          const wKg = Number(s.weightKg) || 0;
          const reps = Number(s.reps) || 0;
          if (wKg > maxW) maxW = wKg;
          const e1 = wKg * (1 + reps / 30);
          if (e1 > best1rm) best1rm = e1;
        }
        return { date: formatDateDE(w.date), maxW, best1rm: Math.round(best1rm * 10) / 10 };
      })
      .filter(Boolean);

    activeCharts.push(
      new window.Chart(sCanvas, {
        type: 'line',
        data: {
          labels: points.map((p) => p.date),
          datasets: [
            { label: 'Geschätztes 1RM (kg)', data: points.map((p) => p.best1rm), borderColor: '#22C55E', backgroundColor: 'rgba(34,197,94,0.12)', fill: true, tension: 0.3 },
            { label: 'Max Gewicht (kg)', data: points.map((p) => p.maxW), borderColor: '#F5A623', borderDash: [4, 4], tension: 0.2 }
          ]
        },
        options: baseOpts
      })
    );
  }

  // 3. Nutrition 7-Day Bar Chart
  const nCanvas = document.getElementById('chart-nutrition');
  if (nCanvas) {
    activeCharts.push(
      new window.Chart(nCanvas, {
        type: 'bar',
        data: {
          labels: dailyNut.map((d) => formatDateDE(d.date).split(',')[0]),
          datasets: [
            { label: 'Kalorien (kcal)', data: dailyNut.map((d) => Math.round(d.totals.calories)), backgroundColor: 'rgba(245,166,35,0.75)', borderRadius: 6, yAxisID: 'y' },
            { label: 'Protein (g)', data: dailyNut.map((d) => Math.round(d.totals.protein)), type: 'line', borderColor: '#22C55E', backgroundColor: '#22C55E', borderWidth: 2.5, tension: 0.3, yAxisID: 'y1' }
          ]
        },
        options: {
          ...baseOpts,
          scales: {
            x: baseOpts.scales.x,
            y: { ...baseOpts.scales.y, position: 'left' },
            y1: { position: 'right', grid: { display: false }, ticks: { color: '#22C55E', font: { family: 'JetBrains Mono', size: 11 } } }
          }
        }
      })
    );
  }

  // 4. VO2max Chart
  const vCanvas = document.getElementById('chart-vo2');
  if (vCanvas && vo2Entries.length >= 1) {
    activeCharts.push(
      new window.Chart(vCanvas, {
        type: 'line',
        data: {
          labels: vo2Entries.map((v) => formatDateDE(v.date)),
          datasets: [
            { label: 'VO2max (ml/kg/min)', data: vo2Entries.map((v) => v.vo2max), borderColor: '#38BDF8', backgroundColor: 'rgba(56,189,248,0.14)', fill: true, tension: 0.3, pointRadius: 4 }
          ]
        },
        options: baseOpts
      })
    );
  }
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
