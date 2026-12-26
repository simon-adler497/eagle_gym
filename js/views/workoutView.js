// Eagle Gym — Workout-Tracker (Live-Krafttraining mit Pausentimer & Progressive Overload, Nachträglich, Cardio mit Pace & MET-Kalorien, Hevy-CSV-Import)

import { store } from '../store.js';
import { CARDIO_SPORTS, DEFAULT_EXERCISES } from '../types.js';
import {
  computeWeightStats,
  detectHrZone,
  estimateCardioCalories,
  formatDateDE,
  formatDE,
  formatDurationHM,
  formatInputDE,
  formatPace,
  getHeartRateZones,
  getLastExercisePerformance,
  getTodayStr,
  parseDecimalDE,
  parsePaceInput
} from '../utils/calculations.js';
import { parseHevyCsv } from '../services/hevyImport.js';

let wkUi = {
  tab: 'live', // 'live' | 'manual' | 'cardio' | 'history'
  restSecondsLeft: 0,
  restDefaultSec: 90,
  restInterval: null,
  liveTickInterval: null,
  manualDraft: createEmptyManualDraft(),
  cardioDraft: {
    date: getTodayStr(),
    sport: 'running',
    title: 'Lauftraining',
    distanceKm: '5,0',
    durationHours: '0',
    durationMinutes: '30',
    paceStr: '6:00',
    avgHr: '',
    maxHr: '',
    hrZone: 2,
    useCustomCalories: false,
    customCalories: '',
    notes: ''
  },
  hevyPreview: null,
  editingTemplate: null // { id, name, color, exercises: [{ name, defaultSets, targetReps }] }
};

const TEMPLATE_COLORS = ['#F5A623', '#38BDF8', '#22C55E', '#F97316', '#A855F7', '#F43F5E'];

function createEmptyManualDraft() {
  return {
    date: getTodayStr(),
    title: 'Krafttraining',
    durationHours: 0,
    durationMinutes: 50,
    notes: '',
    exercises: [
      { name: 'Bankdrücken (Langhantel)', sets: [{ weightKg: 60, reps: 8, done: true }, { weightKg: 60, reps: 8, done: true }, { weightKg: 60, reps: 8, done: true }] }
    ]
  };
}

function getCardioTotalMinutes(c) {
  return (parseInt(c.durationHours, 10) || 0) * 60 + (parseInt(c.durationMinutes, 10) || 0);
}

function playRestDoneBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ac = new AudioCtx();
    [0, 0.18].forEach((delay) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.value = delay === 0 ? 740 : 980;
      gain.gain.setValueAtTime(0.12, ac.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + delay + 0.16);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(ac.currentTime + delay);
      osc.stop(ac.currentTime + delay + 0.17);
    });
  } catch {}
}

function startRestTimer(seconds, onUpdate) {
  stopRestTimer();
  wkUi.restSecondsLeft = seconds;
  onUpdate();
  wkUi.restInterval = setInterval(() => {
    wkUi.restSecondsLeft = Math.max(0, wkUi.restSecondsLeft - 1);
    onUpdate();
    if (wkUi.restSecondsLeft === 0) {
      stopRestTimer();
      playRestDoneBeep();
    }
  }, 1000);
}

function stopRestTimer() {
  if (wkUi.restInterval) {
    clearInterval(wkUi.restInterval);
    wkUi.restInterval = null;
  }
}

export function formatStopwatch(startIso) {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(startIso).getTime()) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function renderWorkoutView(container, ctx) {
  if (ctx.initialTab) {
    wkUi.tab = ctx.initialTab;
  }
  if (ctx.startTemplateId) {
    const tpl = (store.state.workoutTemplates || []).find((t) => t.id === ctx.startTemplateId);
    if (tpl && !store.state.activeWorkout) {
      const initialized = tpl.exercises.map((ex) => {
        const last = getLastExercisePerformance(store.state.workouts, ex.name);
        const numSets = ex.defaultSets || 3;
        return {
          name: ex.name,
          sets: Array.from({ length: numSets }, (_, i) => ({
            weightKg: last?.sets?.[i]?.weightKg ?? last?.bestSet?.weightKg ?? '',
            reps: last?.sets?.[i]?.reps ?? last?.bestSet?.reps ?? '',
            done: false
          }))
        };
      });
      store.setActiveWorkout({ title: tpl.name, startedAt: new Date().toISOString(), exercises: initialized });
      wkUi.tab = 'live';
    }
  }
  const { state } = store;
  const active = state.activeWorkout;
  const weightStats = computeWeightStats(state.healthLogs);
  const userWeight = weightStats.latest?.weightKg || 78;

  if (active && wkUi.tab !== 'live' && ctx.forceLive) {
    wkUi.tab = 'live';
  }

  const latestRestingHr = Object.values(state.healthLogs || {})
    .filter((h) => Number(h.restingHr) >= 35)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.restingHr || null;
  const hrZonesInfo = getHeartRateZones(state.profile.age, latestRestingHr);

  const cardioDurMin = getCardioTotalMinutes(wkUi.cardioDraft);
  const autoCardioKcal = estimateCardioCalories({
    sport: wkUi.cardioDraft.sport,
    durationMin: cardioDurMin,
    distanceKm: parseDecimalDE(wkUi.cardioDraft.distanceKm) || 0,
    paceMinPerKm: parsePaceInput(wkUi.cardioDraft.paceStr),
    weightKg: userWeight
  });

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Training & Progressive Overload</div>
        <h1 class="page-title">Workout Studio</h1>
        <p class="page-subtitle">Live trainieren mit Pausentimer, nachträglich loggen oder Cardio inkl. Pace & Kalorien erfassen.</p>
      </div>
      <div class="tabs" role="tablist">
        <button class="tab-btn ${wkUi.tab === 'live' ? 'active' : ''}" data-wk-tab="live">
          <i data-lucide="play"></i> Live ${active ? '<span class="pulse-dot" style="width:7px;height:7px;"></span>' : ''}
        </button>
        <button class="tab-btn ${wkUi.tab === 'manual' ? 'active' : ''}" data-wk-tab="manual">
          <i data-lucide="clipboard-edit"></i> Nachträglich
        </button>
        <button class="tab-btn ${wkUi.tab === 'cardio' ? 'active' : ''}" data-wk-tab="cardio">
          <i data-lucide="footprints"></i> Cardio & Pace
        </button>
        <button class="tab-btn ${wkUi.tab === 'history' ? 'active' : ''}" data-wk-tab="history">
          <i data-lucide="history"></i> Verlauf & Hevy
        </button>
        <button class="tab-btn" data-nav="calendar">
          <i data-lucide="calendar-days"></i> Kalender
        </button>
      </div>
    </div>

    <datalist id="exercise-datalist">
      ${DEFAULT_EXERCISES.map((ex) => `<option value="${escapeHtml(ex)}"></option>`).join('')}
    </datalist>

    <!-- TAB 1: LIVE KRAFTTRAINING -->
    ${wkUi.tab === 'live' ? (active ? renderActiveLiveWorkout(active, state.workouts) : renderLiveStarter(state.workoutTemplates)) : ''}

    <!-- TAB 2: NACHTRÄGLICH KRAFTTRAINING -->
    ${wkUi.tab === 'manual' ? renderManualStrengthForm(wkUi.manualDraft, state.workouts) : ''}

    <!-- TAB 3: CARDIO & PACE -->
    ${wkUi.tab === 'cardio' ? renderCardioForm(wkUi.cardioDraft, autoCardioKcal, userWeight, hrZonesInfo) : ''}

    <!-- TAB 4: VERLAUF & HEVY CSV IMPORT -->
    ${wkUi.tab === 'history' ? renderHistoryAndHevy(state.workouts) : ''}
  `;

  bindWorkoutEvents(container, ctx, userWeight, autoCardioKcal);
}

function renderLiveStarter(templates) {
  return `
    <div class="stack-lg">
      <div class="card">
        <div class="row-between" style="flex-wrap:wrap; gap:12px;">
          <div>
            <h2 class="card-title" style="font-size:19px;"><i data-lucide="zap"></i> Neues Live-Workout starten</h2>
            <p style="font-size:13.5px; color:var(--text-muted); margin:4px 0 0;">
              Wähle eine Vorlage (mit automatischem „Letztes Mal“-Vergleich), bearbeite deine Pläne oder starte frei.
            </p>
          </div>
          <div class="row-wrap">
            <button class="btn btn-secondary btn-sm" id="btn-new-template">
              <i data-lucide="folder-plus"></i> Neue Vorlage
            </button>
            <button class="btn btn-primary btn-sm" id="btn-start-empty-live">
              <i data-lucide="plus"></i> Freies Workout
            </button>
          </div>
        </div>
      </div>

      ${wkUi.editingTemplate ? renderTemplateEditor(wkUi.editingTemplate) : ''}

      <div class="grid-2">
        ${templates.map((tpl) => `
          <div class="card stack-sm" style="border-top: 3px solid ${tpl.color || 'var(--gold)'};">
            <div class="row-between" style="gap:8px;">
              <h3 style="font-size:17px;">${escapeHtml(tpl.name)}</h3>
              <span class="badge badge-muted mono">${tpl.exercises.length} Übungen</span>
            </div>
            <div style="font-size:13px; color:var(--text-muted); line-height:1.6;">
              ${tpl.exercises.map((e) => `${escapeHtml(e.name)} <span class="mono" style="color:var(--text-dim);">(${e.defaultSets || 3}×${e.targetReps || '8-10'})</span>`).join(' · ')}
            </div>
            <div class="row-between" style="margin-top:8px; flex-wrap:wrap; gap:8px;">
              <button class="btn btn-primary btn-sm" data-start-tpl="${tpl.id}">
                <i data-lucide="play"></i> Live starten
              </button>
              <div class="row" style="gap:4px;">
                <button class="btn btn-secondary btn-xs" data-edit-tpl="${tpl.id}" title="Vorlage & Geräte bearbeiten">
                  <i data-lucide="pencil" style="width:13px;height:13px;"></i> Bearbeiten
                </button>
                <button class="btn btn-ghost btn-xs" data-load-tpl-manual="${tpl.id}">Nachträglich</button>
                <button class="btn btn-ghost btn-xs" style="padding:5px;" data-del-tpl="${tpl.id}" title="Vorlage löschen">
                  <i data-lucide="trash-2" style="width:14px;height:14px;"></i>
                </button>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderTemplateEditor(tpl) {
  return `
    <div class="card stack-md" style="border-color: var(--gold-border);">
      <div class="row-between" style="flex-wrap:wrap; gap:8px;">
        <h3 class="card-title"><i data-lucide="pencil"></i> ${tpl.isNew ? 'Neue Workout-Vorlage erstellen' : 'Workout-Vorlage bearbeiten'}</h3>
        <button class="btn btn-ghost btn-xs" id="btn-tpl-cancel">Schließen</button>
      </div>

      <div class="grid-2" style="gap:12px;">
        <div class="field">
          <label for="tpl-edit-name">Plan-Name</label>
          <input type="text" id="tpl-edit-name" class="input" value="${escapeHtml(tpl.name)}" placeholder="z. B. Oberkörper A / Push Gym" />
        </div>
        <div class="field">
          <label>Akzentfarbe</label>
          <div class="row-wrap" style="padding-top:4px;">
            ${TEMPLATE_COLORS.map((col) => `
              <button type="button" data-tpl-color="${col}" style="width:28px;height:28px;border-radius:8px;background:${col};border:2px solid ${tpl.color === col ? '#fff' : 'transparent'};box-shadow:${tpl.color === col ? '0 0 0 2px ' + col : 'none'};"></button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="stack-sm">
        <label style="font-size:12.5px; font-weight:600; color:var(--text-muted);">Übungen / Geräte in dieser Vorlage</label>
        ${tpl.exercises.map((ex, idx) => `
          <div class="food-item-row" style="flex-wrap:wrap; gap:8px;">
            <input type="text" list="exercise-datalist" class="input" style="flex:1; min-width:170px; padding:7px 10px;" data-tpl-ex-field="name" data-tpl-ex-idx="${idx}" value="${escapeHtml(ex.name)}" placeholder="Gerät / Übungsname (z. B. Brustpresse)" />
            <div class="row" style="gap:6px;">
              <input type="number" min="1" max="15" class="input mono" style="width:62px; padding:7px 8px;" data-tpl-ex-field="defaultSets" data-tpl-ex-idx="${idx}" value="${ex.defaultSets || 3}" title="Sätze" />
              <span style="font-size:12px; color:var(--text-dim);">×</span>
              <input type="text" class="input mono" style="width:74px; padding:7px 8px;" data-tpl-ex-field="targetReps" data-tpl-ex-idx="${idx}" value="${escapeHtml(ex.targetReps || '8-10')}" placeholder="8-10" title="Ziel-Wdh" />
              <button type="button" class="icon-btn" style="width:30px;height:30px;" data-tpl-ex-move="${idx}:-1" title="Nach oben" ${idx === 0 ? 'disabled' : ''}><i data-lucide="chevron-up" style="width:14px;height:14px;"></i></button>
              <button type="button" class="icon-btn" style="width:30px;height:30px;" data-tpl-ex-move="${idx}:1" title="Nach unten" ${idx === tpl.exercises.length - 1 ? 'disabled' : ''}><i data-lucide="chevron-down" style="width:14px;height:14px;"></i></button>
              <button type="button" class="icon-btn" style="width:30px;height:30px;" data-tpl-ex-del="${idx}" title="Entfernen"><i data-lucide="x" style="width:14px;height:14px;"></i></button>
            </div>
          </div>
        `).join('')}
      </div>

      <div class="row-between" style="flex-wrap:wrap; gap:10px;">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-tpl-add-ex">
          <i data-lucide="plus"></i> Übung / Gerät hinzufügen
        </button>
        <div class="row">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-tpl-cancel-2">Abbrechen</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-tpl-save">
            <i data-lucide="save"></i> Vorlage speichern
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderActiveLiveWorkout(active, allWorkouts) {
  const totalDoneSets = active.exercises.reduce((s, ex) => s + ex.sets.filter((st) => st.done).length, 0);
  const totalVolume = active.exercises.reduce(
    (s, ex) => s + ex.sets.filter((st) => st.done).reduce((v, st) => v + (Number(st.weightKg) || 0) * (Number(st.reps) || 0), 0),
    0
  );

  return `
    <div class="stack-md">
      <!-- Live Control Header -->
      <div class="card stack-sm" style="border-color: var(--gold-border);">
        <div class="row-between" style="flex-wrap:wrap; gap:12px;">
          <div style="flex:1; min-width:200px;">
            <div class="row" style="gap:8px; margin-bottom:4px;">
              <span class="pulse-dot"></span>
              <span style="font-size:12px; font-weight:700; color:var(--gold); text-transform:uppercase;">Live-Workout läuft</span>
            </div>
            <input type="text" id="live-wk-title" class="input" style="font-weight:700; font-size:16px;" value="${escapeHtml(active.title)}" />
          </div>
          <div class="row" style="gap:16px;">
            <div style="text-align:right;">
              <div style="font-size:11px; color:var(--text-dim); text-transform:uppercase;">Zeit</div>
              <div id="live-stopwatch" class="mono" style="font-size:24px; font-weight:800; color:var(--gold);">${formatStopwatch(active.startedAt)}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11px; color:var(--text-dim); text-transform:uppercase;">Volumen</div>
              <div class="mono" style="font-size:18px; font-weight:700;">${Math.round(totalVolume)} kg</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Sticky Rest Timer Bar (am Handy beim Scrollen immer oben griffbereit) -->
      <div class="rest-timer-bar live-sticky-timer">
        <div class="row" style="gap:10px;">
          <i data-lucide="timer" style="width:18px;height:18px;color:var(--gold);"></i>
          <span style="font-size:13.5px; font-weight:600;">Pause:</span>
          <span id="rest-timer-display" class="mono" style="font-size:18px; font-weight:800; color:var(--gold-bright);">
            ${wkUi.restSecondsLeft > 0 ? `${Math.floor(wkUi.restSecondsLeft / 60)}:${String(wkUi.restSecondsLeft % 60).padStart(2, '0')}` : 'Bereit'}
          </span>
        </div>
        <div class="row-wrap">
          ${[60, 90, 120, 180].map((sec) => `
            <button class="btn ${wkUi.restDefaultSec === sec ? 'btn-primary' : 'btn-secondary'} btn-xs mono" data-start-rest="${sec}">${sec}s</button>
          `).join('')}
          ${wkUi.restSecondsLeft > 0 ? `<button class="btn btn-ghost btn-xs" id="btn-stop-rest">Stopp</button>` : ''}
        </div>
      </div>

      <!-- Exercises -->
      ${active.exercises.map((ex, exIdx) => {
        const lastPerf = getLastExercisePerformance(allWorkouts, ex.name);
        return `
          <div class="card stack-sm">
            <div class="row-between" style="flex-wrap:wrap; gap:8px;">
              <div>
                <h3 style="font-size:16.5px;">${escapeHtml(ex.name)}</h3>
                ${lastPerf ? `
                  <div style="font-size:12px; color:var(--cyan); margin-top:2px;">
                    Letztes Mal (${formatDateDE(lastPerf.date)}):
                    <strong class="mono">${formatDE(lastPerf.bestSet.weightKg, null)} kg × ${lastPerf.bestSet.reps}</strong>
                    · e1RM <span class="mono">${formatDE(lastPerf.est1RM, 1)} kg</span>
                  </div>
                ` : `<div style="font-size:12px; color:var(--text-dim);">Erste Aufzeichnung dieser Übung</div>`}
              </div>
              <button class="btn btn-ghost btn-xs" data-live-del-ex="${exIdx}" title="Übung entfernen">
                <i data-lucide="trash-2" style="width:14px;height:14px;"></i>
              </button>
            </div>

            <div class="set-row set-row-header">
              <span>Satz</span><span>Gewicht (kg)</span><span>Wdh.</span><span>OK</span><span></span>
            </div>
            ${ex.sets.map((s, sIdx) => `
              <div class="set-row">
                <div class="set-num mono">${sIdx + 1}</div>
                <input type="text" inputmode="decimal" class="input mono" style="padding:7px 10px;" data-live-set="weightKg" data-ex="${exIdx}" data-set="${sIdx}" value="${formatInputDE(s.weightKg)}" placeholder="kg" />
                <input type="number" step="1" min="0" class="input mono" style="padding:7px 10px;" data-live-set="reps" data-ex="${exIdx}" data-set="${sIdx}" value="${s.reps ?? ''}" placeholder="Wdh" />
                <button class="set-done-btn ${s.done ? 'done' : ''}" data-live-toggle-done="${exIdx}:${sIdx}" title="Satz abhaken & Pause starten">
                  <i data-lucide="check" style="width:17px;height:17px;"></i>
                </button>
                <button class="btn btn-ghost btn-xs" style="padding:4px;" data-live-del-set="${exIdx}:${sIdx}" title="Satz löschen">
                  <i data-lucide="x" style="width:14px;height:14px;"></i>
                </button>
              </div>
              <div class="stepper-row">
                <div class="stepper-group">
                  <button type="button" class="stepper-btn" data-live-step="weightKg" data-delta="-2.5" data-ex="${exIdx}" data-set="${sIdx}">-2,5</button>
                  <button type="button" class="stepper-btn" data-live-step="weightKg" data-delta="2.5" data-ex="${exIdx}" data-set="${sIdx}">+2,5</button>
                </div>
                <div class="stepper-group">
                  <button type="button" class="stepper-btn" data-live-step="reps" data-delta="-1" data-ex="${exIdx}" data-set="${sIdx}">-1</button>
                  <button type="button" class="stepper-btn" data-live-step="reps" data-delta="1" data-ex="${exIdx}" data-set="${sIdx}">+1</button>
                </div>
              </div>
            `).join('')}

            <button class="btn btn-secondary btn-xs" style="align-self:flex-start;" data-live-add-set="${exIdx}">
              <i data-lucide="plus"></i> Satz hinzufügen
            </button>
          </div>
        `;
      }).join('')}

      <!-- Add Exercise & Finish -->
      <div class="card stack-md">
        <form id="live-add-ex-form" class="row" style="flex-wrap:wrap;">
          <input type="text" id="live-new-ex-name" list="exercise-datalist" class="input" style="flex:1; min-width:200px;" placeholder="Übung hinzufügen (z. B. Klimmzüge, Seitheben...)" />
          <button type="submit" class="btn btn-secondary"><i data-lucide="plus"></i> Übung</button>
        </form>

        <div class="divider" style="margin:4px 0;"></div>
        <div class="row-between" style="flex-wrap:wrap; gap:10px;">
          <button class="btn btn-danger btn-sm" id="btn-cancel-live">Abbrechen</button>
          <button class="btn btn-emerald" id="btn-finish-live">
            <i data-lucide="check-circle-2"></i> Workout abschließen (${totalDoneSets} Sätze)
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderManualStrengthForm(draft, allWorkouts) {
  return `
    <div class="card stack-md">
      <div class="grid-3" style="gap:12px;">
        <div class="field">
          <label>Titel</label>
          <input type="text" id="man-title" class="input" value="${escapeHtml(draft.title)}" />
        </div>
        <div class="field">
          <label>Datum</label>
          <input type="date" id="man-date" class="input mono" value="${draft.date}" />
        </div>
        <div class="field">
          <label>Dauer (Std. & Min.)</label>
          <div class="row" style="gap:6px;">
            <input type="number" id="man-dur-h" class="input mono" min="0" max="24" value="${draft.durationHours ?? 0}" style="width:72px;" />
            <span style="font-size:12px; color:var(--text-dim);">Std.</span>
            <input type="number" id="man-dur-m" class="input mono" min="0" max="59" value="${draft.durationMinutes ?? 50}" style="width:72px;" />
            <span style="font-size:12px; color:var(--text-dim);">Min.</span>
          </div>
        </div>
      </div>

      <div class="stack-md">
        ${draft.exercises.map((ex, exIdx) => {
          const lastPerf = getLastExercisePerformance(allWorkouts, ex.name);
          return `
            <div class="card-compact stack-sm" style="background:var(--surface-elevated); border:1px solid var(--border);">
              <div class="row-between" style="gap:8px;">
                <input type="text" list="exercise-datalist" class="input" style="font-weight:600; flex:1;" data-man-ex-name="${exIdx}" value="${escapeHtml(ex.name)}" placeholder="Übungsname" />
                <button class="btn btn-ghost btn-xs" data-man-del-ex="${exIdx}"><i data-lucide="trash-2" style="width:14px;height:14px;"></i></button>
              </div>
              ${lastPerf ? `<div style="font-size:12px; color:var(--cyan);">Letztes Mal: <span class="mono">${formatDE(lastPerf.bestSet.weightKg, null)} kg × ${lastPerf.bestSet.reps}</span></div>` : ''}

              ${ex.sets.map((s, sIdx) => `
                <div class="row" style="gap:8px;">
                  <span class="set-num mono">${sIdx + 1}</span>
                  <input type="text" inputmode="decimal" class="input mono" style="padding:7px 10px;" data-man-set="weightKg" data-ex="${exIdx}" data-set="${sIdx}" value="${formatInputDE(s.weightKg)}" placeholder="kg" />
                  <span style="font-size:12px; color:var(--text-dim);">kg ×</span>
                  <input type="number" class="input mono" style="padding:7px 10px;" data-man-set="reps" data-ex="${exIdx}" data-set="${sIdx}" value="${s.reps}" placeholder="Wdh" />
                  <span style="font-size:12px; color:var(--text-dim);">Wdh</span>
                  <button class="btn btn-ghost btn-xs" data-man-del-set="${exIdx}:${sIdx}"><i data-lucide="x" style="width:14px;height:14px;"></i></button>
                </div>
              `).join('')}

              <button class="btn btn-secondary btn-xs" style="align-self:flex-start;" data-man-add-set="${exIdx}"><i data-lucide="plus"></i> Satz</button>
            </div>
          `;
        }).join('')}
      </div>

      <div class="row-between" style="flex-wrap:wrap; gap:10px;">
        <button class="btn btn-secondary btn-sm" id="btn-man-add-ex"><i data-lucide="plus"></i> Übung hinzufügen</button>
        <button class="btn btn-primary" id="btn-man-save"><i data-lucide="save"></i> Kraft-Workout speichern</button>
      </div>
    </div>
  `;
}

function renderCardioForm(c, autoKcal, userWeight, hrZonesInfo) {
  const sportMeta = CARDIO_SPORTS.find((s) => s.id === c.sport) || CARDIO_SPORTS[0];
  const distVal = parseDecimalDE(c.distanceKm);
  const totalMin = getCardioTotalMinutes(c);
  const speedKmh = (distVal > 0 && totalMin > 0)
    ? formatDE(distVal / (totalMin / 60), 1)
    : '–';
  const activeZone = hrZonesInfo.zones.find((z) => z.id === Number(c.hrZone)) || null;

  return `
    <div class="card stack-md">
      <div class="row-between" style="flex-wrap:wrap; gap:8px;">
        <div>
          <h2 class="card-title"><i data-lucide="footprints"></i> Cardio, Joggen & Radfahren</h2>
          <p style="font-size:13px; color:var(--text-muted); margin:3px 0 0;">
            Gib Distanz, Dauer (Std. & Min.), Pace und Puls/Zone ein — Eagle Gym berechnet deine Kalorien automatisch anhand deines Gewichts (<span class="mono">${formatDE(userWeight, 1)} kg</span>) oder übernimmt deinen Wert aus Google Fit / Uhr.
          </p>
        </div>
      </div>

      <div class="grid-3" style="gap:12px;">
        <div class="field">
          <label>Sportart</label>
          <select id="cardio-sport" class="select">
            ${CARDIO_SPORTS.map((s) => `<option value="${s.id}" ${c.sport === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Titel</label>
          <input type="text" id="cardio-title" class="input" value="${escapeHtml(c.title)}" />
        </div>
        <div class="field">
          <label>Datum</label>
          <input type="date" id="cardio-date" class="input mono" value="${c.date}" />
        </div>
      </div>

      <div class="grid-3" style="gap:12px;">
        <div class="field">
          <label>Distanz (km)</label>
          <input type="text" inputmode="decimal" id="cardio-dist" class="input mono" value="${escapeHtml(c.distanceKm)}" placeholder="z. B. 5,5" />
        </div>
        <div class="field">
          <label>Dauer (Std. & Min.)</label>
          <div class="row" style="gap:6px;">
            <input type="number" min="0" max="24" id="cardio-dur-h" class="input mono" value="${c.durationHours}" placeholder="0" style="width:74px;" />
            <span style="font-size:12px; color:var(--text-dim);">Std.</span>
            <input type="number" min="0" max="59" id="cardio-dur-m" class="input mono" value="${c.durationMinutes}" placeholder="30" style="width:74px;" />
            <span style="font-size:12px; color:var(--text-dim);">Min.</span>
          </div>
        </div>
        <div class="field">
          <label>Pace (min/km) ${c.sport === 'cycling' ? `· Ø ${speedKmh} km/h` : ''}</label>
          <input type="text" id="cardio-pace" class="input mono" value="${escapeHtml(c.paceStr)}" placeholder="z. B. 5:45" />
        </div>
      </div>

      <!-- Puls & Herzfrequenz-Zonen (Zone 1-5) -->
      <div class="card-compact stack-sm" style="background:var(--surface-elevated); border:1px solid var(--border-strong);">
        <div class="row-between" style="flex-wrap:wrap; gap:8px;">
          <div style="font-weight:700; font-size:14px; display:flex; align-items:center; gap:7px;">
            <i data-lucide="heart-pulse" style="width:16px;height:16px;color:var(--rose);"></i>
            Puls & Herzfrequenz-Zonen
          </div>
          <span class="mono" style="font-size:11.5px; color:var(--text-dim);">
            Max-HF ~${hrZonesInfo.maxHr} bpm ${hrZonesInfo.usesKarvonen ? '(Karvonen inkl. Ruhepuls)' : '(altersbasiert)'}
          </span>
        </div>

        <div class="grid-2" style="gap:10px;">
          <div class="field">
            <label for="cardio-avg-hr">Ø Puls (bpm)</label>
            <input type="number" min="50" max="230" id="cardio-avg-hr" class="input mono" value="${escapeHtml(c.avgHr)}" placeholder="z. B. 142 (erkennt Zone automatisch)" />
          </div>
          <div class="field">
            <label for="cardio-max-hr">Max-Puls (bpm, optional)</label>
            <input type="number" min="60" max="235" id="cardio-max-hr" class="input mono" value="${escapeHtml(c.maxHr)}" placeholder="z. B. 168" />
          </div>
        </div>

        <div class="field">
          <label>Trainingszone wählen (oder automatisch über Ø Puls)</label>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(125px, 1fr)); gap:8px;">
            ${hrZonesInfo.zones.map((z) => {
              const selected = Number(c.hrZone) === z.id;
              return `
                <button type="button" data-pick-zone="${z.id}" style="text-align:left; padding:9px 11px; border-radius:10px; background:${selected ? 'var(--surface)' : 'var(--surface-hover)'}; border:1px solid ${selected ? z.color : 'var(--border)'}; box-shadow:${selected ? '0 0 0 1px ' + z.color : 'none'}; transition:all 0.15s;">
                  <div class="row-between" style="margin-bottom:2px;">
                    <strong style="font-size:12.5px; color:${z.color};">${z.name}</strong>
                    <span class="mono" style="font-size:11px; color:var(--text-muted);">${z.min}–${z.max}</span>
                  </div>
                  <div style="font-size:11.5px; color:var(--text-muted);">${z.label}</div>
                </button>
              `;
            }).join('')}
          </div>
          ${activeZone ? `<div style="font-size:12px; color:var(--text-dim); margin-top:4px;"><strong style="color:${activeZone.color};">${activeZone.name} (${activeZone.label}):</strong> ${activeZone.min}–${activeZone.max} bpm · ${activeZone.desc}</div>` : ''}
        </div>
      </div>

      <!-- Kalorien-Box: Auto MET vs. Manuell (Google Fit / Uhr) -->
      <div class="card-compact" style="background:var(--surface-elevated); border:1px solid var(--border-strong);">
        <div class="row-between" style="flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-size:12px; color:var(--text-dim); text-transform:uppercase; font-weight:700;">Verbrannte Kalorien</div>
            <div class="mono" style="font-size:26px; font-weight:800; color:var(--cyan);">
              ${c.useCustomCalories ? (Number(c.customCalories) || 0) : autoKcal} kcal
            </div>
            <div style="font-size:12px; color:var(--text-muted);">
              ${c.useCustomCalories ? 'Eigene Angabe (z. B. Google Fit / Uhr)' : `Automatisch berechnet (MET für ${sportMeta.label}, ${formatDE(userWeight, 1)} kg)`}
            </div>
          </div>
          <div class="stack-sm" style="align-items:flex-end;">
            <label class="row" style="font-size:13px; cursor:pointer;">
              <input type="checkbox" id="cardio-custom-kcal-toggle" ${c.useCustomCalories ? 'checked' : ''} />
              Eigene Kalorien eintragen (Google Fit / Uhr)
            </label>
            ${c.useCustomCalories ? `
              <input type="number" id="cardio-custom-kcal" class="input mono" style="width:150px;" value="${c.customCalories || autoKcal}" placeholder="kcal" />
            ` : ''}
          </div>
        </div>
      </div>

      <div class="field">
        <label>Notizen (z. B. Zone 2, 4×4 Intervalle, Gefühl)</label>
        <input type="text" id="cardio-notes" class="input" value="${escapeHtml(c.notes)}" placeholder="Lockerer Grundlagenlauf, Puls gut im Griff" />
      </div>

      <div class="row" style="justify-content:flex-end;">
        <button class="btn btn-primary" id="btn-save-cardio"><i data-lucide="check"></i> Cardio-Einheit speichern</button>
      </div>
    </div>
  `;
}

function renderHistoryAndHevy(workouts) {
  return `
    <div class="stack-lg">
      <!-- Hevy CSV Import -->
      <div class="card stack-sm">
        <div class="row-between" style="flex-wrap:wrap; gap:10px;">
          <div>
            <h2 class="card-title"><i data-lucide="upload"></i> Hevy Workouts importieren (CSV)</h2>
            <p style="font-size:13px; color:var(--text-muted); margin:4px 0 0;">
              Exportiere in der Hevy-App unter <em>Einstellungen → Daten exportieren</em> deine CSV-Datei und lade sie hier hoch.
            </p>
          </div>
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            <i data-lucide="file-spreadsheet"></i> Hevy CSV wählen
            <input type="file" id="hevy-csv-input" accept=".csv,text/csv" class="hidden" />
          </label>
        </div>

        ${wkUi.hevyPreview ? `
          <div class="stat-tile" style="border-color: var(--gold-border);">
            <div class="row-between" style="flex-wrap:wrap; gap:10px;">
              <div>
                <strong>${wkUi.hevyPreview.length} Workouts aus Hevy erkannt!</strong>
                <div style="font-size:12px; color:var(--text-muted);">
                  Zeitraum: ${wkUi.hevyPreview[wkUi.hevyPreview.length - 1]?.date || ''} bis ${wkUi.hevyPreview[0]?.date || ''}
                </div>
              </div>
              <div class="row">
                <button class="btn btn-ghost btn-xs" id="btn-hevy-cancel">Abbrechen</button>
                <button class="btn btn-primary btn-sm" id="btn-hevy-confirm">Jetzt importieren</button>
              </div>
            </div>
          </div>
        ` : ''}
      </div>

      <!-- Workout Verlauf -->
      <div class="card stack-md">
        <div class="card-header" style="margin-bottom:0;">
          <h2 class="card-title"><i data-lucide="history"></i> Gespeicherte Workouts</h2>
          <span class="badge badge-muted mono">${workouts.length} Einheiten</span>
        </div>

        ${workouts.length === 0 ? `
          <div class="empty-state">Noch keine Workouts gespeichert. Starte oben dein erstes Live-Workout oder logge Cardio!</div>
        ` : `
          <div class="stack-sm">
            ${workouts.map((w) => {
              const setsCount = (w.exercises || []).reduce((s, e) => s + (e.sets?.length || 0), 0);
              const vol = (w.exercises || []).reduce((s, e) => s + (e.sets || []).reduce((v, st) => v + (Number(st.weightKg) || 0) * (Number(st.reps) || 0), 0), 0);
              return `
                <div class="food-item-row" style="align-items:flex-start;">
                  <div style="flex:1;">
                    <div class="row-wrap" style="gap:6px; margin-bottom:4px;">
                      <span class="badge ${w.type === 'cardio' ? 'badge-cyan' : 'badge-gold'}">${w.type === 'cardio' ? 'Cardio' : 'Kraft'}</span>
                      <strong style="font-size:15px;">${escapeHtml(w.title)}</strong>
                      <span style="font-size:12px; color:var(--text-dim);">${formatDateDE(w.date)}</span>
                      ${w.source === 'hevy_csv' ? `<span class="badge badge-muted">Hevy</span>` : ''}
                    </div>
                    <div class="mono" style="font-size:12.5px; color:var(--text-muted);">
                      ${formatDurationHM(w.durationMin)} · ~${w.caloriesBurned || 0} kcal
                      ${w.type === 'cardio' && w.cardio
                        ? `${w.cardio.distanceKm ? ' · ' + formatDE(w.cardio.distanceKm, 1) + ' km' : ''}${w.cardio.paceMinPerKm ? ' · Pace ' + formatPace(w.cardio.paceMinPerKm) + '/km' : ''}${w.cardio.avgHr ? ' · Ø ' + w.cardio.avgHr + ' bpm' : ''}${w.cardio.hrZone ? ' · Zone ' + w.cardio.hrZone : ''}`
                        : ` · ${setsCount} Sätze · ${Math.round(vol)} kg Volumen`}
                    </div>
                    ${w.type === 'strength' && w.exercises?.length ? `
                      <div style="font-size:12px; color:var(--text-dim); margin-top:4px;">
                        ${w.exercises.map((e) => `${escapeHtml(e.name)} (${e.sets?.length || 0}×)`).join(' · ')}
                      </div>
                    ` : ''}
                  </div>
                  <button class="icon-btn" style="width:32px;height:32px;" data-del-wk="${w.id}" title="Löschen">
                    <i data-lucide="trash-2" style="width:15px;height:15px;"></i>
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    </div>
  `;
}

function bindWorkoutEvents(container, ctx, userWeight, autoCardioKcal) {
  // Tabs
  container.querySelectorAll('[data-wk-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      wkUi.tab = b.dataset.wkTab;
      ctx.rerender();
    });
  });

  // Start Live Workout
  const startLive = (title, exercises) => {
    const initialized = exercises.map((ex) => {
      const last = getLastExercisePerformance(store.state.workouts, ex.name);
      const numSets = ex.defaultSets || 3;
      const sets = Array.from({ length: numSets }, (_, i) => ({
        weightKg: last?.sets?.[i]?.weightKg ?? last?.bestSet?.weightKg ?? '',
        reps: last?.sets?.[i]?.reps ?? last?.bestSet?.reps ?? '',
        done: false
      }));
      return { name: ex.name, sets };
    });
    store.setActiveWorkout({
      title,
      startedAt: new Date().toISOString(),
      exercises: initialized
    });
    wkUi.tab = 'live';
    ctx.toast(`Live-Workout "${title}" gestartet!`, 'success');
  };

  container.querySelector('#btn-start-empty-live')?.addEventListener('click', () => {
    startLive('Freies Krafttraining', [{ name: 'Bankdrücken (Langhantel)', defaultSets: 3 }]);
  });

  // Template Create / Edit / Delete
  container.querySelector('#btn-new-template')?.addEventListener('click', () => {
    wkUi.editingTemplate = {
      id: '',
      isNew: true,
      name: 'Mein neuer Plan',
      color: '#F5A623',
      exercises: [
        { name: 'Bankdrücken (Langhantel)', defaultSets: 3, targetReps: '8-10' },
        { name: 'Latzug', defaultSets: 3, targetReps: '8-12' }
      ]
    };
    ctx.rerender();
  });

  container.querySelectorAll('[data-edit-tpl]').forEach((b) => {
    b.addEventListener('click', () => {
      const tpl = store.state.workoutTemplates.find((t) => t.id === b.dataset.editTpl);
      if (tpl) {
        wkUi.editingTemplate = structuredClone(tpl);
        ctx.rerender();
      }
    });
  });

  container.querySelectorAll('[data-del-tpl]').forEach((b) => {
    b.addEventListener('click', () => {
      const tpl = store.state.workoutTemplates.find((t) => t.id === b.dataset.delTpl);
      if (tpl) {
        store.deleteWorkoutTemplate(tpl.id);
        if (wkUi.editingTemplate?.id === tpl.id) wkUi.editingTemplate = null;
        ctx.toast(`Vorlage "${tpl.name}" gelöscht.`);
      }
    });
  });

  if (wkUi.editingTemplate) {
    const closeEditor = () => {
      wkUi.editingTemplate = null;
      ctx.rerender();
    };
    container.querySelector('#btn-tpl-cancel')?.addEventListener('click', closeEditor);
    container.querySelector('#btn-tpl-cancel-2')?.addEventListener('click', closeEditor);
    container.querySelector('#tpl-edit-name')?.addEventListener('input', (e) => {
      wkUi.editingTemplate.name = e.target.value;
    });
    container.querySelectorAll('[data-tpl-color]').forEach((b) => {
      b.addEventListener('click', () => {
        wkUi.editingTemplate.color = b.dataset.tplColor;
        ctx.rerender();
      });
    });
    container.querySelectorAll('[data-tpl-ex-field]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = Number(inp.dataset.tplExIdx);
        const field = inp.dataset.tplExField;
        wkUi.editingTemplate.exercises[idx][field] = field === 'defaultSets' ? Math.max(1, parseInt(e.target.value, 10) || 1) : e.target.value;
      });
    });
    container.querySelectorAll('[data-tpl-ex-move]').forEach((b) => {
      b.addEventListener('click', () => {
        const [idx, dir] = b.dataset.tplExMove.split(':').map(Number);
        const target = idx + dir;
        const arr = wkUi.editingTemplate.exercises;
        if (target >= 0 && target < arr.length) {
          [arr[idx], arr[target]] = [arr[target], arr[idx]];
          ctx.rerender();
        }
      });
    });
    container.querySelectorAll('[data-tpl-ex-del]').forEach((b) => {
      b.addEventListener('click', () => {
        wkUi.editingTemplate.exercises.splice(Number(b.dataset.tplExDel), 1);
        ctx.rerender();
      });
    });
    container.querySelector('#btn-tpl-add-ex')?.addEventListener('click', () => {
      wkUi.editingTemplate.exercises.push({ name: '', defaultSets: 3, targetReps: '8-12' });
      ctx.rerender();
    });
    container.querySelector('#btn-tpl-save')?.addEventListener('click', () => {
      const cleanName = (wkUi.editingTemplate.name || '').trim();
      const cleanEx = wkUi.editingTemplate.exercises
        .map((e) => ({ name: (e.name || '').trim(), defaultSets: Math.max(1, Number(e.defaultSets) || 3), targetReps: (e.targetReps || '8-10').trim() }))
        .filter((e) => e.name.length > 0);
      if (!cleanName) return ctx.toast('Bitte einen Plan-Namen eingeben.', 'error');
      if (!cleanEx.length) return ctx.toast('Bitte mindestens eine Übung / ein Gerät hinzufügen.', 'error');
      store.saveWorkoutTemplate({
        id: wkUi.editingTemplate.id || undefined,
        name: cleanName,
        color: wkUi.editingTemplate.color || '#F5A623',
        exercises: cleanEx
      });
      wkUi.editingTemplate = null;
      ctx.toast(`Vorlage "${cleanName}" gespeichert!`, 'success');
      ctx.rerender();
    });
  }

  container.querySelectorAll('[data-start-tpl]').forEach((b) => {
    b.addEventListener('click', () => {
      const tpl = store.state.workoutTemplates.find((t) => t.id === b.dataset.startTpl);
      if (tpl) startLive(tpl.name, tpl.exercises);
    });
  });

  container.querySelectorAll('[data-load-tpl-manual]').forEach((b) => {
    b.addEventListener('click', () => {
      const tpl = store.state.workoutTemplates.find((t) => t.id === b.dataset.loadTplManual);
      if (tpl) {
        wkUi.manualDraft = {
          date: getTodayStr(),
          title: tpl.name,
          durationHours: 0,
          durationMinutes: 55,
          notes: '',
          exercises: tpl.exercises.map((e) => ({
            name: e.name,
            sets: Array.from({ length: e.defaultSets || 3 }, () => ({ weightKg: 40, reps: 8, done: true }))
          }))
        };
        wkUi.tab = 'manual';
        ctx.rerender();
      }
    });
  });

  // Active Live Workout Controls
  const active = store.state.activeWorkout;
  if (active && wkUi.tab === 'live') {
    if (wkUi.liveTickInterval) clearInterval(wkUi.liveTickInterval);
    wkUi.liveTickInterval = setInterval(() => {
      const el = document.querySelector('#live-stopwatch');
      if (el && store.state.activeWorkout) {
        el.textContent = formatStopwatch(store.state.activeWorkout.startedAt);
      } else {
        clearInterval(wkUi.liveTickInterval);
      }
    }, 1000);

    container.querySelector('#live-wk-title')?.addEventListener('change', (e) => {
      store.setActiveWorkout({ ...active, title: e.target.value });
    });

    container.querySelectorAll('[data-start-rest]').forEach((b) => {
      b.addEventListener('click', () => {
        const sec = Number(b.dataset.startRest);
        wkUi.restDefaultSec = sec;
        startRestTimer(sec, () => {
          const el = document.querySelector('#rest-timer-display');
          if (el) {
            el.textContent = wkUi.restSecondsLeft > 0
              ? `${Math.floor(wkUi.restSecondsLeft / 60)}:${String(wkUi.restSecondsLeft % 60).padStart(2, '0')}`
              : 'Los geht\'s!';
          }
        });
        ctx.rerender();
      });
    });

    container.querySelector('#btn-stop-rest')?.addEventListener('click', () => {
      stopRestTimer();
      wkUi.restSecondsLeft = 0;
      ctx.rerender();
    });

    container.querySelectorAll('[data-live-set]').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const exIdx = Number(inp.dataset.ex);
        const sIdx = Number(inp.dataset.set);
        const next = structuredClone(store.state.activeWorkout);
        const parsed = parseDecimalDE(e.target.value);
        next.exercises[exIdx].sets[sIdx][inp.dataset.liveSet] = isNaN(parsed) ? '' : parsed;
        store.setActiveWorkout(next);
      });
    });

    container.querySelectorAll('[data-live-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const exIdx = Number(btn.dataset.ex);
        const sIdx = Number(btn.dataset.set);
        const field = btn.dataset.liveStep;
        const delta = Number(btn.dataset.delta);
        const next = structuredClone(store.state.activeWorkout);
        const cur = Number(next.exercises[exIdx].sets[sIdx][field]) || 0;
        next.exercises[exIdx].sets[sIdx][field] = Math.max(0, Math.round((cur + delta) * 10) / 10);
        store.setActiveWorkout(next);
      });
    });

    container.querySelectorAll('[data-live-toggle-done]').forEach((b) => {
      b.addEventListener('click', () => {
        const [exIdx, sIdx] = b.dataset.liveToggleDone.split(':').map(Number);
        const next = structuredClone(store.state.activeWorkout);
        const nowDone = !next.exercises[exIdx].sets[sIdx].done;
        next.exercises[exIdx].sets[sIdx].done = nowDone;
        store.setActiveWorkout(next);
        if (nowDone) {
          startRestTimer(wkUi.restDefaultSec, () => {
            const el = document.querySelector('#rest-timer-display');
            if (el) {
              el.textContent = wkUi.restSecondsLeft > 0
                ? `${Math.floor(wkUi.restSecondsLeft / 60)}:${String(wkUi.restSecondsLeft % 60).padStart(2, '0')}`
                : 'Los geht\'s!';
            }
          });
        }
      });
    });

    container.querySelectorAll('[data-live-add-set]').forEach((b) => {
      b.addEventListener('click', () => {
        const exIdx = Number(b.dataset.liveAddSet);
        const next = structuredClone(store.state.activeWorkout);
        const prev = next.exercises[exIdx].sets.at(-1) || { weightKg: '', reps: '' };
        next.exercises[exIdx].sets.push({ weightKg: prev.weightKg, reps: prev.reps, done: false });
        store.setActiveWorkout(next);
      });
    });

    container.querySelectorAll('[data-live-del-set]').forEach((b) => {
      b.addEventListener('click', () => {
        const [exIdx, sIdx] = b.dataset.liveDelSet.split(':').map(Number);
        const next = structuredClone(store.state.activeWorkout);
        next.exercises[exIdx].sets.splice(sIdx, 1);
        store.setActiveWorkout(next);
      });
    });

    container.querySelectorAll('[data-live-del-ex]').forEach((b) => {
      b.addEventListener('click', () => {
        const next = structuredClone(store.state.activeWorkout);
        next.exercises.splice(Number(b.dataset.liveDelEx), 1);
        store.setActiveWorkout(next);
      });
    });

    container.querySelector('#live-add-ex-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = container.querySelector('#live-new-ex-name')?.value?.trim();
      if (!name) return;
      const next = structuredClone(store.state.activeWorkout);
      const last = getLastExercisePerformance(store.state.workouts, name);
      next.exercises.push({
        name,
        sets: [
          { weightKg: last?.bestSet?.weightKg ?? '', reps: last?.bestSet?.reps ?? '', done: false },
          { weightKg: last?.bestSet?.weightKg ?? '', reps: last?.bestSet?.reps ?? '', done: false },
          { weightKg: last?.bestSet?.weightKg ?? '', reps: last?.bestSet?.reps ?? '', done: false }
        ]
      });
      store.setActiveWorkout(next);
    });

    container.querySelector('#btn-cancel-live')?.addEventListener('click', () => {
      stopRestTimer();
      wkUi.restSecondsLeft = 0;
      store.setActiveWorkout(null);
      ctx.toast('Live-Workout verworfen.');
    });

    container.querySelector('#btn-finish-live')?.addEventListener('click', () => {
      stopRestTimer();
      wkUi.restSecondsLeft = 0;
      const durMin = Math.max(5, Math.round((Date.now() - new Date(active.startedAt).getTime()) / 60000));
      const cleanExercises = active.exercises
        .map((ex) => ({
          name: ex.name,
          sets: ex.sets
            .filter((s) => Number(s.reps) > 0)
            .map((s) => ({ weightKg: Number(s.weightKg) || 0, reps: Number(s.reps) || 0, done: true }))
        }))
        .filter((ex) => ex.sets.length > 0);

      store.saveWorkout({
        date: getTodayStr(),
        startedAt: active.startedAt,
        endedAt: new Date().toISOString(),
        durationMin: durMin,
        type: 'strength',
        title: active.title || 'Krafttraining',
        exercises: cleanExercises,
        caloriesBurned: Math.round(durMin * (userWeight * 0.075))
      });
      store.setActiveWorkout(null);
      wkUi.tab = 'history';
      ctx.toast('Starkes Workout! Gespeichert & im Fortschritt sichtbar.', 'success');
      ctx.rerender();
    });
  }

  // Manual Strength Form
  if (wkUi.tab === 'manual') {
    container.querySelector('#man-title')?.addEventListener('input', (e) => { wkUi.manualDraft.title = e.target.value; });
    container.querySelector('#man-date')?.addEventListener('change', (e) => { wkUi.manualDraft.date = e.target.value; });
    container.querySelector('#man-dur-h')?.addEventListener('input', (e) => { wkUi.manualDraft.durationHours = Math.max(0, parseInt(e.target.value, 10) || 0); });
    container.querySelector('#man-dur-m')?.addEventListener('input', (e) => { wkUi.manualDraft.durationMinutes = Math.max(0, parseInt(e.target.value, 10) || 0); });

    container.querySelectorAll('[data-man-ex-name]').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        wkUi.manualDraft.exercises[Number(inp.dataset.manExName)].name = e.target.value;
        ctx.rerender();
      });
    });
    container.querySelectorAll('[data-man-set]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const parsed = parseDecimalDE(e.target.value);
        wkUi.manualDraft.exercises[Number(inp.dataset.ex)].sets[Number(inp.dataset.set)][inp.dataset.manSet] = isNaN(parsed) ? 0 : parsed;
      });
    });
    container.querySelectorAll('[data-man-add-set]').forEach((b) => {
      b.addEventListener('click', () => {
        const ex = wkUi.manualDraft.exercises[Number(b.dataset.manAddSet)];
        const prev = ex.sets.at(-1) || { weightKg: 40, reps: 8 };
        ex.sets.push({ weightKg: prev.weightKg, reps: prev.reps, done: true });
        ctx.rerender();
      });
    });
    container.querySelectorAll('[data-man-del-set]').forEach((b) => {
      b.addEventListener('click', () => {
        const [exIdx, sIdx] = b.dataset.manDelSet.split(':').map(Number);
        wkUi.manualDraft.exercises[exIdx].sets.splice(sIdx, 1);
        ctx.rerender();
      });
    });
    container.querySelectorAll('[data-man-del-ex]').forEach((b) => {
      b.addEventListener('click', () => {
        wkUi.manualDraft.exercises.splice(Number(b.dataset.manDelEx), 1);
        ctx.rerender();
      });
    });
    container.querySelector('#btn-man-add-ex')?.addEventListener('click', () => {
      wkUi.manualDraft.exercises.push({ name: 'Klimmzüge', sets: [{ weightKg: 0, reps: 8, done: true }, { weightKg: 0, reps: 8, done: true }] });
      ctx.rerender();
    });
    container.querySelector('#btn-man-save')?.addEventListener('click', () => {
      const validEx = wkUi.manualDraft.exercises.filter((e) => e.name.trim() && e.sets.length > 0);
      if (!validEx.length) return ctx.toast('Bitte mindestens eine Übung eintragen.', 'error');
      const dur = Math.max(1, (parseInt(wkUi.manualDraft.durationHours, 10) || 0) * 60 + (parseInt(wkUi.manualDraft.durationMinutes, 10) || 0));
      store.saveWorkout({
        date: wkUi.manualDraft.date || getTodayStr(),
        startedAt: `${wkUi.manualDraft.date || getTodayStr()}T12:00:00.000Z`,
        durationMin: dur,
        type: 'strength',
        title: wkUi.manualDraft.title || 'Krafttraining',
        exercises: validEx,
        caloriesBurned: Math.round(dur * (userWeight * 0.075))
      });
      wkUi.manualDraft = createEmptyManualDraft();
      wkUi.tab = 'history';
      ctx.toast('Kraft-Workout nachträglich gespeichert!', 'success');
      ctx.rerender();
    });
  }

  // Cardio Form with Pace <-> Dist <-> Dur (Std & Min) + Puls & Zones
  if (wkUi.tab === 'cardio') {
    const syncPace = () => {
      const dist = parseDecimalDE(wkUi.cardioDraft.distanceKm);
      const dur = getCardioTotalMinutes(wkUi.cardioDraft);
      if (dist > 0 && dur > 0) wkUi.cardioDraft.paceStr = formatPace(dur / dist);
    };

    const latestRestingHr = Object.values(store.state.healthLogs || {})
      .filter((h) => Number(h.restingHr) >= 35)
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.restingHr || null;

    container.querySelector('#cardio-sport')?.addEventListener('change', (e) => {
      wkUi.cardioDraft.sport = e.target.value;
      const meta = CARDIO_SPORTS.find((s) => s.id === e.target.value);
      if (meta) wkUi.cardioDraft.title = meta.label;
      ctx.rerender();
    });
    container.querySelector('#cardio-title')?.addEventListener('input', (e) => { wkUi.cardioDraft.title = e.target.value; });
    container.querySelector('#cardio-date')?.addEventListener('change', (e) => { wkUi.cardioDraft.date = e.target.value; });
    container.querySelector('#cardio-dist')?.addEventListener('change', (e) => {
      wkUi.cardioDraft.distanceKm = e.target.value.replace('.', ',');
      syncPace();
      ctx.rerender();
    });
    container.querySelector('#cardio-dur-h')?.addEventListener('change', (e) => {
      wkUi.cardioDraft.durationHours = String(Math.max(0, parseInt(e.target.value, 10) || 0));
      syncPace();
      ctx.rerender();
    });
    container.querySelector('#cardio-dur-m')?.addEventListener('change', (e) => {
      const mins = Math.max(0, parseInt(e.target.value, 10) || 0);
      if (mins >= 60) {
        const extraH = Math.floor(mins / 60);
        wkUi.cardioDraft.durationHours = String((parseInt(wkUi.cardioDraft.durationHours, 10) || 0) + extraH);
        wkUi.cardioDraft.durationMinutes = String(mins % 60);
      } else {
        wkUi.cardioDraft.durationMinutes = String(mins);
      }
      syncPace();
      ctx.rerender();
    });
    container.querySelector('#cardio-pace')?.addEventListener('change', (e) => {
      wkUi.cardioDraft.paceStr = e.target.value;
      const paceVal = parsePaceInput(e.target.value);
      const dist = parseDecimalDE(wkUi.cardioDraft.distanceKm);
      if (paceVal > 0 && dist > 0) {
        const tot = Math.round(paceVal * dist);
        wkUi.cardioDraft.durationHours = String(Math.floor(tot / 60));
        wkUi.cardioDraft.durationMinutes = String(tot % 60);
      }
      ctx.rerender();
    });
    container.querySelector('#cardio-avg-hr')?.addEventListener('change', (e) => {
      wkUi.cardioDraft.avgHr = e.target.value;
      const detected = detectHrZone(parseInt(e.target.value, 10), store.state.profile.age, latestRestingHr);
      if (detected) wkUi.cardioDraft.hrZone = detected.id;
      ctx.rerender();
    });
    container.querySelector('#cardio-max-hr')?.addEventListener('input', (e) => {
      wkUi.cardioDraft.maxHr = e.target.value;
    });
    container.querySelectorAll('[data-pick-zone]').forEach((b) => {
      b.addEventListener('click', () => {
        wkUi.cardioDraft.hrZone = Number(b.dataset.pickZone);
        ctx.rerender();
      });
    });
    container.querySelector('#cardio-custom-kcal-toggle')?.addEventListener('change', (e) => {
      wkUi.cardioDraft.useCustomCalories = e.target.checked;
      if (e.target.checked && !wkUi.cardioDraft.customCalories) wkUi.cardioDraft.customCalories = String(autoCardioKcal);
      ctx.rerender();
    });
    container.querySelector('#cardio-custom-kcal')?.addEventListener('input', (e) => {
      wkUi.cardioDraft.customCalories = e.target.value;
    });
    container.querySelector('#cardio-notes')?.addEventListener('input', (e) => { wkUi.cardioDraft.notes = e.target.value; });

    container.querySelector('#btn-save-cardio')?.addEventListener('click', () => {
      const dur = getCardioTotalMinutes(wkUi.cardioDraft);
      if (dur <= 0) return ctx.toast('Bitte eine gültige Dauer (Std. oder Min.) eingeben.', 'error');
      const finalKcal = wkUi.cardioDraft.useCustomCalories ? Number(wkUi.cardioDraft.customCalories) || autoCardioKcal : autoCardioKcal;
      const avgHrVal = parseInt(wkUi.cardioDraft.avgHr, 10);
      const maxHrVal = parseInt(wkUi.cardioDraft.maxHr, 10);
      const cardioObj = {
        sport: wkUi.cardioDraft.sport,
        distanceKm: parseDecimalDE(wkUi.cardioDraft.distanceKm) || 0,
        durationMin: dur,
        paceMinPerKm: parsePaceInput(wkUi.cardioDraft.paceStr) || 0,
        hrZone: Number(wkUi.cardioDraft.hrZone) || null,
        customCalories: Boolean(wkUi.cardioDraft.useCustomCalories)
      };
      if (!isNaN(avgHrVal) && avgHrVal > 0) cardioObj.avgHr = avgHrVal;
      if (!isNaN(maxHrVal) && maxHrVal > 0) cardioObj.maxHr = maxHrVal;

      store.saveWorkout({
        date: wkUi.cardioDraft.date || getTodayStr(),
        startedAt: `${wkUi.cardioDraft.date || getTodayStr()}T12:00:00.000Z`,
        durationMin: dur,
        type: 'cardio',
        title: wkUi.cardioDraft.title || 'Cardio',
        notes: wkUi.cardioDraft.notes || '',
        caloriesBurned: finalKcal,
        cardio: cardioObj
      });
      wkUi.tab = 'history';
      ctx.toast(`Cardio gespeichert (${finalKcal} kcal · Zone ${cardioObj.hrZone || '–'})!`, 'success');
      ctx.rerender();
    });
  }

  // History & Hevy Import
  container.querySelector('#hevy-csv-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        wkUi.hevyPreview = parseHevyCsv(reader.result);
        ctx.rerender();
      } catch (err) {
        ctx.toast(err.message, 'error');
      }
    };
    reader.readAsText(file);
  });
  container.querySelector('#btn-hevy-cancel')?.addEventListener('click', () => {
    wkUi.hevyPreview = null;
    ctx.rerender();
  });
  container.querySelector('#btn-hevy-confirm')?.addEventListener('click', () => {
    if (!wkUi.hevyPreview?.length) return;
    for (const wk of wkUi.hevyPreview) store.saveWorkout(wk);
    ctx.toast(`${wkUi.hevyPreview.length} Hevy-Workouts importiert!`, 'success');
    wkUi.hevyPreview = null;
    ctx.rerender();
  });

  container.querySelectorAll('[data-del-wk]').forEach((b) => {
    b.addEventListener('click', () => {
      store.deleteWorkout(b.dataset.delWk);
      ctx.toast('Workout gelöscht');
    });
  });
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
