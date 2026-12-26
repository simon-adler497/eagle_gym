// Eagle Gym — Smart-Startscreen (3 Quick-Action Hero Cards + Freiwillige Rhythmus-Hinweise + Heutiger Stand)

import { store } from '../store.js';
import { getCalendarItemsForDate, getChecklistWorkoutItem } from './calendarView.js';
import {
  aggregateNutritionForDate,
  computeWeightStats,
  evaluateVO2max,
  formatDateDE,
  formatDE,
  formatDurationHM,
  getSmartRhythmHints,
  getTodayStr
} from '../utils/calculations.js';

export function renderHomeView(container, ctx) {
  const { state } = store;
  const todayStr = getTodayStr();
  const profile = state.profile;
  const { totals } = aggregateNutritionForDate(state.foodLogs, todayStr);
  const todayHealth = state.healthLogs[todayStr] || {};
  const weightStats = computeWeightStats(state.healthLogs);
  const todayWorkouts = state.workouts.filter((w) => w.date === todayStr);
  const todayPlanned = getCalendarItemsForDate(state, todayStr);
  const checklistWorkout = getChecklistWorkoutItem(state, todayStr);
  const hints = getSmartRhythmHints(state.healthLogs, state.workouts, todayStr);

  // Tages-Checkliste: Auto-Erkennung + manuelles Abhaken (über calendarEvents checkoffs synchronisiert)
  const calEntries = state.calendarEntries || [];
  const calGoalOverride = calEntries.find((e) => e.id === `chk_${todayStr}_goal_calories`);
  const protGoalOverride = calEntries.find((e) => e.id === `chk_${todayStr}_goal_protein`);
  const autoCalReached = totals.calories >= profile.targetCalories * 0.95;
  const autoProtReached = totals.protein >= profile.targetProtein * 0.95;
  const calGoalDone = calGoalOverride ? Boolean(calGoalOverride.done) : autoCalReached;
  const protGoalDone = protGoalOverride ? Boolean(protGoalOverride.done) : autoProtReached;

  const hour = new Date().getHours();
  const greeting = hour < 11 ? 'Guten Morgen' : hour < 17 ? 'Hallo' : 'Guten Abend';

  const kcalPct = Math.min(100, Math.round((totals.calories / Math.max(1, profile.targetCalories)) * 100));
  const kcalRemaining = Math.max(0, Math.round(profile.targetCalories - totals.calories));
  const circumference = 2 * Math.PI * 58;
  const dashOffset = circumference - (kcalPct / 100) * circumference;

  const protPct = Math.min(100, Math.round((totals.protein / Math.max(1, profile.targetProtein)) * 100));
  const carbPct = Math.min(100, Math.round((totals.carbs / Math.max(1, profile.targetCarbs)) * 100));
  const fatPct = Math.min(100, Math.round((totals.fat / Math.max(1, profile.targetFat)) * 100));
  const waterMl = Number(todayHealth.waterMl) || 0;
  const waterPct = Math.min(100, Math.round((waterMl / Math.max(1, profile.targetWaterMl)) * 100));

  const latestVo2Entry = Object.values(state.healthLogs || {})
    .filter((h) => Number(h.vo2max) > 0)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const vo2Eval = latestVo2Entry ? evaluateVO2max(latestVo2Entry.vo2max, profile.age, profile.sex) : null;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">${formatDateDE(todayStr)} · Eagle Gym</div>
        <h1 class="page-title">${greeting}, ${escapeHtml(profile.displayName || 'Athlet')}</h1>
        <p class="page-subtitle">Was möchtest du gerade festhalten?</p>
      </div>
      <div class="row-wrap">
        ${!state.firebase.configured ? `
          <button class="badge badge-gold" data-nav="settings">
            <i data-lucide="cloud" style="width:13px;height:13px"></i>
            Firebase Cloud verbinden
          </button>
        ` : ''}
        ${state.workouts.length === 0 && state.foodLogs.length === 0 ? `
          <button class="btn btn-secondary btn-sm" id="home-load-demo">
            <i data-lucide="sparkles"></i> Demo-Daten ansehen
          </button>
        ` : ''}
      </div>
    </div>

    <!-- 3 Hero Quick-Actions -->
    <section class="hero-actions-grid" aria-label="Schnellstart">
      <button class="hero-action-card tone-gold" id="qa-workout">
        <div class="row-between">
          <div class="hero-icon-box"><i data-lucide="dumbbell"></i></div>
          ${state.activeWorkout ? `<span class="badge badge-gold">Live läuft</span>` : `<span class="badge badge-muted">Kraft & Cardio</span>`}
        </div>
        <div>
          <div class="hero-action-title">${state.activeWorkout ? 'Live-Workout fortsetzen' : 'Workout erfassen'}</div>
          <div class="hero-action-desc">Live mit Pausentimer trainieren, nachträglich loggen oder Joggen/Radfahren mit Pace & Kalorien.</div>
        </div>
        <div class="hero-action-cta">Los geht's <i data-lucide="arrow-right" style="width:15px;height:15px"></i></div>
      </button>

      <div class="hero-action-card tone-emerald" id="qa-nutrition" role="button" tabindex="0">
        <div class="row-between">
          <div class="hero-icon-box"><i data-lucide="scan-barcode"></i></div>
          <span class="badge badge-emerald mono">${Math.round(totals.calories)} kcal</span>
        </div>
        <div>
          <div class="hero-action-title">Essen & Scanner</div>
          <div class="hero-action-desc">Strichcode scannen, Teller abfotografieren (Foto-KI) oder Gramm & Portionen eintragen.</div>
        </div>
        <div class="row-wrap" style="gap:6px;">
          <button type="button" class="btn btn-secondary btn-xs" id="qa-barcode-inline" title="Strichcode-Scanner starten" style="padding:5px 8px; flex:1;">
            <i data-lucide="scan-barcode" style="width:13px;height:13px;"></i> Barcode
          </button>
          <button type="button" class="btn btn-secondary btn-xs" id="qa-photo-ai-inline" title="Teller abfotografieren & KI schätzen lassen" style="padding:5px 8px; flex:1; border-color:var(--gold-border); color:var(--gold-bright);">
            <i data-lucide="camera" style="width:13px;height:13px;"></i> Foto-KI
          </button>
        </div>
      </div>

      <button class="hero-action-card tone-violet" id="qa-calendar">
        <div class="row-between">
          <div class="hero-icon-box"><i data-lucide="calendar-days"></i></div>
          <span class="badge badge-muted">${todayPlanned.length ? (todayPlanned.every((i) => i.done) ? 'Erledigt ✓' : todayPlanned.length + ' heute') : 'Wochenplan'}</span>
        </div>
        <div>
          <div class="hero-action-title">Kalender</div>
          <div class="hero-action-desc">${todayPlanned.length ? `Heute geplant: ${escapeHtml(todayPlanned[0].title)}` : 'Wöchentliche Workouts planen, verschieben & abhaken.'}</div>
        </div>
        <div class="hero-action-cta">Plan öffnen <i data-lucide="arrow-right" style="width:15px;height:15px"></i></div>
      </button>

      <button class="hero-action-card tone-cyan" id="qa-health">
        <div class="row-between">
          <div class="hero-icon-box"><i data-lucide="scale"></i></div>
          <span class="badge badge-cyan mono">${weightStats.latest ? formatDE(weightStats.latest.weightKg, 1) + ' kg' : 'Check-in'}</span>
        </div>
        <div>
          <div class="hero-action-title">Gewicht & Gesundheit</div>
          <div class="hero-action-desc">Gewicht, Körpermaße, Schlaf, Energie, Ruhepuls & VO2max – alles komplett freiwillig.</div>
        </div>
        <div class="hero-action-cta">Werte aktualisieren <i data-lucide="arrow-right" style="width:15px;height:15px"></i></div>
      </button>
    </section>

    <!-- Tages-Checkliste (To-Do zum Abhaken: Nächstes Workout aus Kalender + Kalorien-/Proteinziel) -->
    <section class="card stack-sm" style="margin-bottom:18px;" aria-label="Tages-Checkliste">
      <div class="row-between" style="margin-bottom:2px;">
        <h2 class="card-title" style="font-size:15.5px;"><i data-lucide="list-checks"></i> Heute abhaken</h2>
        <button class="btn btn-ghost btn-xs" data-nav="calendar">Kalender →</button>
      </div>

      <div class="todo-list">
        <!-- 1. Nächstes / fälliges Workout aus dem Kalender -->
        ${checklistWorkout ? `
          <div class="todo-row ${checklistWorkout.done ? 'done' : ''} ${checklistWorkout.status === 'overdue' ? 'overdue' : ''}">
            <button type="button" class="todo-check ${checklistWorkout.done ? 'done' : ''}" id="todo-toggle-workout" title="Workout abhaken">
              <i data-lucide="check" style="width:16px;height:16px;"></i>
            </button>
            <div class="todo-body">
              <div class="todo-title">${escapeHtml(checklistWorkout.title)}</div>
              <div class="todo-sub ${checklistWorkout.status === 'overdue' ? 'text-overdue' : ''}">
                ${escapeHtml(checklistWorkout.subLabel)}
              </div>
            </div>
            ${!checklistWorkout.done ? `
              <button type="button" class="btn btn-primary btn-xs" id="todo-start-workout" style="padding:5px 10px;">
                <i data-lucide="play" style="width:12px;height:12px;"></i> Start
              </button>
            ` : `<span class="badge badge-emerald" style="font-size:11px;">Erledigt</span>`}
          </div>
        ` : `
          <div class="todo-row">
            <div class="todo-body">
              <div class="todo-title" style="color:var(--text-muted);">Kein Workout im Kalender geplant</div>
              <div class="todo-sub">Im Kalender Wochenplan (3–5×/Woche) anlegen</div>
            </div>
            <button type="button" class="btn btn-secondary btn-xs" data-nav="calendar">Planen</button>
          </div>
        `}

        <!-- 2. Kalorienziel erreicht (Auto + manuell abhakbar) -->
        <div class="todo-row ${calGoalDone ? 'done' : ''}">
          <button type="button" class="todo-check ${calGoalDone ? 'done' : ''}" id="todo-toggle-calories" title="Kalorienziel abhaken">
            <i data-lucide="check" style="width:16px;height:16px;"></i>
          </button>
          <div class="todo-body">
            <div class="todo-title">Kalorienziel erreicht</div>
            <div class="todo-sub mono">
              ${Math.round(totals.calories)} / ${profile.targetCalories} kcal
              ${autoCalReached ? ' · Automatisch erkannt ✓' : (calGoalDone ? ' · Manuell abgehakt' : ` · noch ${kcalRemaining} kcal`)}
            </div>
          </div>
          ${autoCalReached ? `<span class="badge badge-emerald" style="font-size:10.5px;">Auto ✓</span>` : ''}
        </div>

        <!-- 3. Proteinziel erreicht (Auto + manuell abhakbar) -->
        <div class="todo-row ${protGoalDone ? 'done' : ''}">
          <button type="button" class="todo-check ${protGoalDone ? 'done' : ''}" id="todo-toggle-protein" title="Proteinziel abhaken">
            <i data-lucide="check" style="width:16px;height:16px;"></i>
          </button>
          <div class="todo-body">
            <div class="todo-title">Proteinziel für Muskelaufbau</div>
            <div class="todo-sub mono">
              ${Math.round(totals.protein)}g / ${profile.targetProtein}g
              ${autoProtReached ? ' · Automatisch erkannt ✓' : (protGoalDone ? ' · Manuell abgehakt' : '')}
            </div>
          </div>
          ${autoProtReached ? `<span class="badge badge-emerald" style="font-size:10.5px;">Auto ✓</span>` : ''}
        </div>
      </div>
    </section>

    <!-- Dezente, freiwillige Rhythmus-Hinweise -->
    ${hints.length ? `
      <section class="rhythm-strip" aria-label="Optionale Empfehlungen">
        ${hints.map((h) => `
          <button class="rhythm-chip tone-${h.tone}" data-hint-action="${h.action}">
            <i data-lucide="${h.icon}"></i>
            <div>
              <div class="rhythm-chip-title">${h.label}</div>
              <div class="rhythm-chip-sub">${h.sub}</div>
            </div>
          </button>
        `).join('')}
      </section>
    ` : ''}

    <!-- Heutiger Stand (Kompakte Übersicht) -->
    <section class="grid-2">
      <!-- Ernährung & Makros Heute -->
      <div class="card">
        <div class="card-header">
          <h2 class="card-title"><i data-lucide="flame"></i> Ernährung heute</h2>
          <button class="btn btn-ghost btn-xs" data-nav="nutrition">Details →</button>
        </div>

        <div class="row" style="gap: 20px; flex-wrap: wrap;">
          <div class="ring-wrapper">
            <svg class="ring-svg" viewBox="0 0 140 140">
              <circle class="ring-track" cx="70" cy="70" r="58"></circle>
              <circle class="ring-fill" cx="70" cy="70" r="58"
                stroke-dasharray="${circumference.toFixed(1)}"
                stroke-dashoffset="${dashOffset.toFixed(1)}"></circle>
            </svg>
            <div class="ring-center">
              <div class="ring-value">${Math.round(totals.calories)}</div>
              <div class="ring-label">von ${profile.targetCalories} kcal</div>
            </div>
          </div>

          <div class="stack-sm" style="flex: 1; min-width: 190px;">
            <div>
              <div class="row-between" style="font-size:13px; margin-bottom:4px;">
                <span>Protein</span>
                <span class="mono"><strong>${Math.round(totals.protein)}g</strong> / ${profile.targetProtein}g</span>
              </div>
              <div class="progress-bar"><div class="progress-fill" style="width:${protPct}%; background: var(--emerald);"></div></div>
            </div>
            <div>
              <div class="row-between" style="font-size:13px; margin-bottom:4px;">
                <span>Kohlenhydrate</span>
                <span class="mono"><strong>${Math.round(totals.carbs)}g</strong> / ${profile.targetCarbs}g</span>
              </div>
              <div class="progress-bar"><div class="progress-fill" style="width:${carbPct}%; background: var(--gold);"></div></div>
            </div>
            <div>
              <div class="row-between" style="font-size:13px; margin-bottom:4px;">
                <span>Fett</span>
                <span class="mono"><strong>${Math.round(totals.fat)}g</strong> / ${profile.targetFat}g</span>
              </div>
              <div class="progress-bar"><div class="progress-fill" style="width:${fatPct}%; background: var(--coral);"></div></div>
            </div>
            <div style="font-size:12px; color: var(--text-dim); margin-top:2px;">
              Noch <strong class="mono" style="color:var(--text);">${kcalRemaining} kcal</strong> bis zum Tagesziel (${profile.goal === 'muscle_gain' ? 'Muskelaufbau' : 'Ziel'}).
            </div>
          </div>
        </div>

        <div class="divider"></div>
        <!-- Quick Wasser & Supplements -->
        <div class="row-between" style="flex-wrap:wrap; gap:10px;">
          <div class="row" style="gap:8px;">
            <i data-lucide="droplets" style="width:16px;height:16px;color:var(--cyan);"></i>
            <span style="font-size:13px;">Wasser: <strong class="mono">${formatDE(waterMl / 1000, 2)} L</strong> <span style="color:var(--text-dim);">(${waterPct}%)</span></span>
          </div>
          <div class="row" style="gap:6px;">
            <button class="btn btn-secondary btn-xs" id="home-water-250">+250 ml</button>
            <button class="btn btn-secondary btn-xs" id="home-water-500">+500 ml</button>
          </div>
        </div>
      </div>

      <!-- Training, Gewicht & Gesundheit Heute -->
      <div class="card stack-md">
        <div class="card-header" style="margin-bottom:0;">
          <h2 class="card-title"><i data-lucide="activity"></i> Körper & Training</h2>
          <button class="btn btn-ghost btn-xs" data-nav="progress">Charts →</button>
        </div>

        <div class="grid-2" style="gap:10px;">
          <div class="stat-tile">
            <div class="stat-label">Gewicht (7T-Schnitt)</div>
            <div class="stat-value">${weightStats.avg7 ? formatDE(weightStats.avg7, 1) + ' kg' : '–'}</div>
            <div class="stat-sub">
              ${weightStats.weeklyDelta !== null
                ? `<span style="color:${weightStats.weeklyDelta >= 0 ? 'var(--emerald)' : 'var(--coral)'}">${weightStats.weeklyDelta > 0 ? '+' : ''}${formatDE(weightStats.weeklyDelta, 2)} kg</span> vs. Vorwoche`
                : 'Startwert unter Körper eintragen'}
            </div>
          </div>

          <div class="stat-tile">
            <div class="stat-label">VO2max Status</div>
            <div class="stat-value" style="color:${vo2Eval ? vo2Eval.color : 'inherit'};">${vo2Eval ? formatDE(vo2Eval.value, 1) : '–'}</div>
            <div class="stat-sub">${vo2Eval ? vo2Eval.level : 'Optional eintragen für Tipps'}</div>
          </div>
        </div>

        <div>
          <div class="row-between" style="margin-bottom:8px;">
            <span style="font-size:13px; font-weight:600; color:var(--text-muted);">Heutige Workouts</span>
            <span class="mono" style="font-size:12px; color:var(--text-dim);">${todayWorkouts.length} Einheit(en)</span>
          </div>
          ${todayWorkouts.length ? `
            <div class="stack-sm">
              ${todayWorkouts.map((w) => `
                <div class="food-item-row">
                  <div>
                    <div style="font-weight:600; font-size:14px;">${escapeHtml(w.title)}</div>
                    <div style="font-size:12px; color:var(--text-dim);">
                      ${w.type === 'cardio' ? 'Cardio' : 'Kraft'} · ${formatDurationHM(w.durationMin)} · ~${w.caloriesBurned || 0} kcal${w.cardio?.hrZone ? ' · Zone ' + w.cardio.hrZone : ''}
                    </div>
                  </div>
                  <span class="badge ${w.type === 'cardio' ? 'badge-cyan' : 'badge-gold'}">${w.type === 'cardio' ? 'Cardio' : 'Kraft'}</span>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="stat-tile" style="text-align:center; padding:16px;">
              <div style="font-size:13px; color:var(--text-muted); margin-bottom:8px;">Heute noch kein Workout eingetragen.</div>
              <button class="btn btn-primary btn-sm" id="home-start-wk"><i data-lucide="play"></i> Workout starten</button>
            </div>
          `}
        </div>

        <!-- Supplements Heute -->
        <div>
          <div style="font-size:12.5px; font-weight:600; color:var(--text-muted); margin-bottom:8px;">Supplements heute (optional)</div>
          <div class="row-wrap">
            ${(profile.supplementsList || []).map((supp) => {
              const checked = Boolean(todayHealth.supplements?.[supp]);
              return `
                <button class="supp-chip ${checked ? 'checked' : ''}" data-toggle-supp="${escapeHtml(supp)}">
                  <i data-lucide="${checked ? 'check-circle-2' : 'circle'}" style="width:15px;height:15px;"></i>
                  <span>${escapeHtml(supp)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    </section>
  `;

  // Event Bindings
  container.querySelector('#qa-workout')?.addEventListener('click', () => ctx.navigate('workout'));
  container.querySelector('#home-start-wk')?.addEventListener('click', () => ctx.navigate('workout'));
  container.querySelector('#qa-nutrition')?.addEventListener('click', () => ctx.navigate('nutrition'));
  container.querySelector('#qa-barcode-inline')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ctx.navigate('nutrition', { initialTab: 'barcode', autoStartCamera: true });
  });
  container.querySelector('#qa-photo-ai-inline')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ctx.navigate('nutrition', { initialTab: 'ai_photo', autoOpenPhoto: true });
  });
  container.querySelector('#qa-calendar')?.addEventListener('click', () => ctx.navigate('calendar'));
  container.querySelector('#qa-health')?.addEventListener('click', () => ctx.navigate('health'));

  // Tages-Checkliste Events
  container.querySelector('#todo-toggle-workout')?.addEventListener('click', () => {
    if (!checklistWorkout) return;
    store.upsertCalendarEntry({
      id: checklistWorkout.id,
      kind: checklistWorkout.isRecurring ? 'checkoff' : 'manual',
      date: checklistWorkout.date,
      slotId: checklistWorkout.slotId || '',
      title: checklistWorkout.title,
      type: checklistWorkout.type,
      templateId: checklistWorkout.templateId || '',
      time: checklistWorkout.time || '18:00',
      done: !checklistWorkout.done
    });
    ctx.toast(!checklistWorkout.done ? `"${checklistWorkout.title}" abgehakt! 💪` : 'Workout wieder offen', !checklistWorkout.done ? 'success' : 'info');
  });

  container.querySelector('#todo-start-workout')?.addEventListener('click', () => {
    if (!checklistWorkout) return;
    if (checklistWorkout.type === 'cardio') {
      ctx.navigate('workout', { initialTab: 'cardio' });
    } else {
      ctx.navigate('workout', { startTemplateId: checklistWorkout.templateId || null, initialTab: 'live' });
    }
  });

  container.querySelector('#todo-toggle-calories')?.addEventListener('click', () => {
    const nextDone = !calGoalDone;
    store.upsertCalendarEntry({
      id: `chk_${todayStr}_goal_calories`,
      kind: 'checkoff',
      date: todayStr,
      slotId: 'goal_calories',
      title: 'Kalorienziel erreicht',
      done: nextDone
    });
    ctx.toast(nextDone ? 'Kalorienziel abgehakt! 🔥' : 'Kalorienziel wieder offen', nextDone ? 'success' : 'info');
  });

  container.querySelector('#todo-toggle-protein')?.addEventListener('click', () => {
    const nextDone = !protGoalDone;
    store.upsertCalendarEntry({
      id: `chk_${todayStr}_goal_protein`,
      kind: 'checkoff',
      date: todayStr,
      slotId: 'goal_protein',
      title: 'Proteinziel erreicht',
      done: nextDone
    });
    ctx.toast(nextDone ? 'Proteinziel abgehakt! 💪' : 'Proteinziel wieder offen', nextDone ? 'success' : 'info');
  });

  container.querySelector('#home-water-250')?.addEventListener('click', () => {
    store.addWater(todayStr, 250);
    ctx.toast('+250 ml Wasser geloggt', 'success');
  });
  container.querySelector('#home-water-500')?.addEventListener('click', () => {
    store.addWater(todayStr, 500);
    ctx.toast('+500 ml Wasser geloggt', 'success');
  });

  container.querySelector('#home-load-demo')?.addEventListener('click', () => {
    store.loadSampleDemoData();
    ctx.toast('Demo-Daten geladen — schau dich in allen Tabs um!', 'success');
  });

  container.querySelectorAll('[data-toggle-supp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.toggleSupplement(todayStr, btn.dataset.toggleSupp);
    });
  });

  container.querySelectorAll('[data-hint-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [view, section] = btn.dataset.hintAction.split(':');
      ctx.navigate(view, { focusSection: section });
    });
  });
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
