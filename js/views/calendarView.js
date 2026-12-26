// Eagle Gym — Trainings-Kalender (Wöchentliche Wiederholung 3–5×/Woche, Manuelles Eintragen, Verschieben & Abhaken)

import { store } from '../store.js';
import { formatDateDE, getTodayStr } from '../utils/calculations.js';

const WEEKDAYS = [
  { num: 1, short: 'Mo', full: 'Montag' },
  { num: 2, short: 'Di', full: 'Dienstag' },
  { num: 3, short: 'Mi', full: 'Mittwoch' },
  { num: 4, short: 'Do', full: 'Donnerstag' },
  { num: 5, short: 'Fr', full: 'Freitag' },
  { num: 6, short: 'Sa', full: 'Samstag' },
  { num: 7, short: 'So', full: 'Sonntag' }
];

const MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
];

let calUi = {
  viewYear: new Date().getFullYear(),
  viewMonth: new Date().getMonth(), // 0-11
  selectedDate: getTodayStr(),
  showPlanEditor: false,
  showAddModal: false,
  movingItem: null // { id, slotId, date, title, type, templateId, time, isRecurring }
};

function getIsoWeekday(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  const day = d.getDay(); // 0=Sun..6=Sat
  return day === 0 ? 7 : day;
}

function addDays(dateStr, delta) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + delta);
  return getTodayStr(d);
}

// Alle geplanten & erledigten Einträge für ein bestimmtes Datum berechnen
export function getCalendarItemsForDate(state, dateStr) {
  const weekdayKey = String(getIsoWeekday(dateStr));
  const planDays = state.calendarPlan?.days || {};
  const recurringSlots = Array.isArray(planDays[weekdayKey]) ? planDays[weekdayKey] : [];
  const entries = Array.isArray(state.calendarEntries) ? state.calendarEntries : [];
  const dayWorkouts = (state.workouts || []).filter((w) => w.date === dateStr);

  const items = [];

  // 1. Wiederkehrende Wochenplan-Einheiten für diesen Wochentag
  for (const slot of recurringSlots) {
    const checkoffId = `chk_${dateStr}_${slot.id}`;
    const override = entries.find(
      (e) =>
        e.id === checkoffId ||
        (e.slotId === slot.id && (e.date === dateStr || e.sourceDate === dateStr))
    );

    // Falls diese Instanz verschoben (sourceDate === dateStr && date !== dateStr) oder übersprungen wurde -> hier ausblenden
    if (override && override.skipped && override.date === dateStr) continue;
    if (override && override.sourceDate === dateStr && override.date !== dateStr) continue;

    // Automatisch als erledigt erkennen, wenn heute ein passendes Workout geloggt wurde
    const autoDone = dayWorkouts.some(
      (w) =>
        w.type === (slot.type || 'strength') &&
        (w.title.toLowerCase().includes((slot.title || '').toLowerCase().split(' ')[0]) || dayWorkouts.length > 0)
    );

    items.push({
      id: checkoffId,
      slotId: slot.id,
      date: dateStr,
      title: slot.title,
      type: slot.type || 'strength',
      templateId: slot.templateId || '',
      time: slot.time || '18:00',
      done: override?.done !== undefined ? Boolean(override.done) : autoDone,
      isRecurring: true
    });
  }

  // 2. Manuelle Einträge & auf diesen Tag verschobene Termine
  const manualOrMoved = entries.filter(
    (e) => e.date === dateStr && !e.skipped && (e.kind === 'manual' || (e.kind === 'override' && e.sourceDate && e.sourceDate !== dateStr))
  );
  for (const ev of manualOrMoved) {
    items.push({
      id: ev.id,
      slotId: ev.slotId || '',
      date: dateStr,
      title: ev.title || 'Workout',
      type: ev.type || 'strength',
      templateId: ev.templateId || '',
      time: ev.time || '18:00',
      done: Boolean(ev.done),
      isRecurring: false,
      movedFrom: ev.sourceDate || ''
    });
  }

  return items.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

// Findet das fällige / überfällige / nächste geplante Workout für die Startseiten-Checkliste
export function getChecklistWorkoutItem(state, todayStr = getTodayStr()) {
  // 1. Heute geplant?
  const todayItems = getCalendarItemsForDate(state, todayStr);
  const todayPending = todayItems.find((i) => !i.done);
  if (todayPending) {
    return {
      ...todayPending,
      status: 'today',
      subLabel: `Heute · ${todayPending.time || '18:00'} Uhr`
    };
  }

  // 2. Überfällige (nicht abgehakte) Einheit aus den letzten 7 Tagen?
  for (let offset = 1; offset <= 7; offset++) {
    const pastDate = addDays(todayStr, -offset);
    const pastItems = getCalendarItemsForDate(state, pastDate);
    const missed = pastItems.find((i) => !i.done);
    if (missed) {
      return {
        ...missed,
        status: 'overdue',
        daysLate: offset,
        subLabel: `${offset === 1 ? '1 Tag' : offset + ' Tage'} zu spät · ${formatDateDE(pastDate)}`
      };
    }
  }

  // 3. Wenn heute bereits erledigt, zeige es als abgehakt an
  if (todayItems.length > 0 && todayItems.every((i) => i.done)) {
    const firstDone = todayItems[0];
    return {
      ...firstDone,
      status: 'done_today',
      subLabel: `Heute erledigt · ${formatDateDE(todayStr)}`
    };
  }

  // 4. Sonst nächste anstehende Einheit in den kommenden 14 Tagen suchen
  for (let offset = 1; offset <= 14; offset++) {
    const futureDate = addDays(todayStr, offset);
    const futureItems = getCalendarItemsForDate(state, futureDate);
    const nextItem = futureItems.find((i) => !i.done);
    if (nextItem) {
      const whenPrefix = offset === 1 ? 'Morgen' : `In ${offset} Tagen`;
      return {
        ...nextItem,
        status: 'upcoming',
        subLabel: `${whenPrefix} · ${formatDateDE(futureDate)} · ${nextItem.time || '18:00'} Uhr`
      };
    }
  }

  return null;
}

export function renderCalendarView(container, ctx) {
  const { state } = store;
  const todayStr = getTodayStr();
  const plan = state.calendarPlan || { workoutsPerWeek: 4, days: {} };
  const templates = state.workoutTemplates || [];

  const year = calUi.viewYear;
  const month = calUi.viewMonth;
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startOffset = (firstOfMonth.getDay() + 6) % 7; // Mo=0 .. So=6

  // Monatszellen bauen
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const ds = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const items = getCalendarItemsForDate(state, ds);
    const logged = (state.workouts || []).filter((w) => w.date === ds);
    cells.push({ day, dateStr: ds, items, loggedCount: logged.length });
  }

  const selectedItems = getCalendarItemsForDate(state, calUi.selectedDate);
  const selectedLogged = (state.workouts || []).filter((w) => w.date === calUi.selectedDate);
  const weeklyCount = Object.values(plan.days || {}).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0);

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Trainingsplan & Rhythmus</div>
        <h1 class="page-title">Trainings-Kalender</h1>
        <p class="page-subtitle">Plane deine wöchentlichen Workouts (automatische Wiederholung), verschiebe Termine flexibel und hake erledigte Einheiten ab.</p>
      </div>
      <div class="row-wrap">
        <button class="btn ${calUi.showPlanEditor ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btn-toggle-weekly-plan">
          <i data-lucide="repeat"></i> Wochenplan (${weeklyCount}×/Woche)
        </button>
        <button class="btn btn-primary btn-sm" id="btn-open-add-event">
          <i data-lucide="plus"></i> Termin eintragen
        </button>
      </div>
    </div>

    <div class="stack-lg">
      <!-- Wöchentlicher Wiederholungs-Plan (Presets 3x / 4x / 5x + eigener Editor) -->
      ${calUi.showPlanEditor ? renderWeeklyPlanEditor(plan, templates) : ''}

      <!-- Termin manuell hinzufügen -->
      ${calUi.showAddModal ? renderAddEventCard(calUi.selectedDate, templates) : ''}

      <!-- Termin verschieben -->
      ${calUi.movingItem ? renderMoveEventCard(calUi.movingItem) : ''}

      <!-- Hauptbereich: Monats-Kalender + Tagesdetails -->
      <div class="cal-layout">
        <!-- Monatskalender -->
        <section class="card stack-md">
          <div class="row-between">
            <button class="icon-btn" id="cal-prev-month" title="Vorheriger Monat"><i data-lucide="chevron-left"></i></button>
            <div style="text-align:center;">
              <h2 style="font-size:18px;">${MONTH_NAMES[month]} ${year}</h2>
            </div>
            <div class="row" style="gap:6px;">
              <button class="btn btn-ghost btn-xs" id="cal-goto-today">Heute</button>
              <button class="icon-btn" id="cal-next-month" title="Nächster Monat"><i data-lucide="chevron-right"></i></button>
            </div>
          </div>

          <div class="cal-weekdays">
            ${WEEKDAYS.map((w) => `<div>${w.short}</div>`).join('')}
          </div>

          <div class="cal-grid">
            ${cells.map((c) => {
              if (!c) return `<div class="cal-cell empty"></div>`;
              const isToday = c.dateStr === todayStr;
              const isSelected = c.dateStr === calUi.selectedDate;
              const allDone = c.items.length > 0 && c.items.every((it) => it.done);
              return `
                <button type="button" class="cal-cell ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${allDone ? 'all-done' : ''}" data-cal-day="${c.dateStr}">
                  <span class="cal-day-num mono">${c.day}</span>
                  <div class="cal-dots">
                    ${c.items.slice(0, 3).map((it) => `
                      <span class="cal-dot ${it.done ? 'done' : it.type === 'cardio' ? 'cardio' : 'strength'}" title="${escapeHtml(it.title)}"></span>
                    `).join('')}
                    ${c.items.length === 0 && c.loggedCount > 0 ? `<span class="cal-dot done"></span>` : ''}
                  </div>
                </button>
              `;
            }).join('')}
          </div>

          <div class="row-wrap" style="font-size:11.5px; color:var(--text-dim); padding-top:6px; border-top:1px solid var(--border);">
            <span class="row" style="gap:5px;"><span class="cal-dot strength"></span> Geplant (Kraft)</span>
            <span class="row" style="gap:5px;"><span class="cal-dot cardio"></span> Geplant (Cardio)</span>
            <span class="row" style="gap:5px;"><span class="cal-dot done"></span> Erledigt</span>
          </div>
        </section>

        <!-- Ausgewählter Tag: Workouts abhaken, verschieben & direkt starten -->
        <section class="card stack-md">
          <div class="row-between" style="flex-wrap:wrap; gap:8px;">
            <div>
              <div style="font-size:11.5px; color:var(--gold); font-weight:700; text-transform:uppercase;">Ausgewählter Tag</div>
              <h2 style="font-size:19px;">${formatDateDE(calUi.selectedDate)}</h2>
            </div>
            <button class="btn btn-secondary btn-xs" id="btn-add-for-day">
              <i data-lucide="plus"></i> Hinzufügen
            </button>
          </div>

          ${selectedItems.length === 0 ? `
            <div class="empty-state" style="padding:20px 10px;">
              Ruhetag — für diesen Tag ist noch kein Workout geplant.<br/>
              <span style="font-size:12px;">Tippe oben auf <strong>„Wochenplan“</strong>, um deine festen Trainingstage (z. B. 3–5×/Woche) vorzubereiten.</span>
            </div>
          ` : `
            <div class="stack-sm">
              ${selectedItems.map((it) => `
                <div class="card-compact stack-sm" style="background:var(--surface-elevated); border:1px solid ${it.done ? 'rgba(34,197,94,0.45)' : 'var(--border-strong)'};">
                  <div class="row-between" style="gap:10px;">
                    <div class="row" style="gap:10px; min-width:0; flex:1;">
                      <button type="button" class="set-done-btn ${it.done ? 'done' : ''}" style="width:36px;height:36px;flex-shrink:0;" data-cal-toggle="${escapeHtml(it.id)}" data-cal-slot="${escapeHtml(it.slotId)}" data-cal-recurring="${it.isRecurring ? '1' : '0'}" title="Als erledigt abhaken">
                        <i data-lucide="check" style="width:17px;height:17px;"></i>
                      </button>
                      <div style="min-width:0;">
                        <div style="font-weight:700; font-size:14.5px; ${it.done ? 'text-decoration:line-through; color:var(--text-muted);' : ''}">
                          ${escapeHtml(it.title)}
                        </div>
                        <div class="row-wrap" style="gap:6px; margin-top:2px;">
                          <span class="mono" style="font-size:11.5px; color:var(--text-dim);">${escapeHtml(it.time || '18:00')} Uhr</span>
                          <span class="badge ${it.type === 'cardio' ? 'badge-cyan' : 'badge-gold'}" style="padding:2px 7px; font-size:10.5px;">${it.type === 'cardio' ? 'Cardio' : 'Kraft'}</span>
                          ${it.isRecurring ? `<span class="badge badge-muted" style="padding:2px 7px; font-size:10.5px;">Wöchentlich</span>` : ''}
                          ${it.movedFrom ? `<span class="badge badge-muted" style="padding:2px 7px; font-size:10.5px;">Verschoben</span>` : ''}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div class="row-wrap" style="justify-content:flex-end; gap:6px;">
                    <button type="button" class="btn btn-primary btn-xs" data-cal-start="${escapeHtml(it.templateId || '')}" data-cal-type="${it.type}" data-cal-title="${escapeHtml(it.title)}">
                      <i data-lucide="play" style="width:12px;height:12px;"></i> Starten
                    </button>
                    <button type="button" class="btn btn-secondary btn-xs" data-cal-move="${escapeHtml(it.id)}">
                      <i data-lucide="calendar-arrow-up" style="width:12px;height:12px;"></i> Verschieben
                    </button>
                    <button type="button" class="btn btn-ghost btn-xs" data-cal-remove="${escapeHtml(it.id)}" data-cal-slot="${escapeHtml(it.slotId)}" data-cal-recurring="${it.isRecurring ? '1' : '0'}" title="Für diesen Tag entfernen">
                      <i data-lucide="trash-2" style="width:13px;height:13px;"></i>
                    </button>
                  </div>
                </div>
              `).join('')}
            </div>
          `}

          ${selectedLogged.length ? `
            <div class="divider" style="margin:6px 0;"></div>
            <div>
              <div style="font-size:12px; font-weight:700; color:var(--emerald); margin-bottom:6px;">Geloggte Workouts am ${formatDateDE(calUi.selectedDate)}</div>
              <div class="stack-sm">
                ${selectedLogged.map((w) => `
                  <div class="food-item-row">
                    <div>
                      <div style="font-weight:600; font-size:13.5px;">${escapeHtml(w.title)}</div>
                      <div class="mono" style="font-size:11.5px; color:var(--text-dim);">${w.durationMin} Min · ~${w.caloriesBurned || 0} kcal</div>
                    </div>
                    <span class="badge badge-emerald">Geloggt</span>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </section>
      </div>
    </div>
  `;

  bindCalendarEvents(container, ctx, selectedItems);
}

function renderWeeklyPlanEditor(plan, templates) {
  const days = plan.days || {};
  return `
    <section class="card stack-md" style="border-color: var(--gold-border);">
      <div class="row-between" style="flex-wrap:wrap; gap:8px;">
        <div>
          <h2 class="card-title"><i data-lucide="repeat"></i> Wöchentlicher Trainingsplan (wiederholt sich automatisch)</h2>
          <p style="font-size:13px; color:var(--text-muted); margin:3px 0 0;">
            Wähle ein Schnell-Preset (3×, 4× oder 5×/Woche) oder stelle jeden Wochentag inkl. Uhrzeit selbst zusammen.
          </p>
        </div>
        <button class="btn btn-ghost btn-xs" id="btn-close-plan-editor">Schließen</button>
      </div>

      <!-- Schnell-Presets 3x / 4x / 5x -->
      <div class="row-wrap">
        <button type="button" class="btn btn-secondary btn-xs" data-plan-preset="3">Preset: 3×/Woche (Mo/Mi/Fr)</button>
        <button type="button" class="btn btn-secondary btn-xs" data-plan-preset="4">Preset: 4×/Woche (Kraft + Cardio)</button>
        <button type="button" class="btn btn-secondary btn-xs" data-plan-preset="5">Preset: 5×/Woche (PPL + 2× Cardio)</button>
      </div>

      <!-- Wochentage Mo-So -->
      <div class="stack-sm">
        ${WEEKDAYS.map((wd) => {
          const slots = Array.isArray(days[String(wd.num)]) ? days[String(wd.num)] : [];
          return `
            <div class="food-item-row" style="flex-wrap:wrap; align-items:flex-start; gap:10px;">
              <div style="width:92px; font-weight:700; font-size:13.5px; padding-top:4px; color:${slots.length ? 'var(--gold)' : 'var(--text-dim)'};">
                ${wd.full}
              </div>
              <div class="stack-sm" style="flex:1; min-width:210px;">
                ${slots.length === 0 ? `<div style="font-size:12.5px; color:var(--text-dim); padding-top:4px;">Ruhetag</div>` : slots.map((s) => `
                  <div class="row-between" style="gap:8px; background:var(--surface); padding:6px 10px; border-radius:9px; border:1px solid var(--border);">
                    <div class="row-wrap" style="gap:6px;">
                      <span class="mono" style="font-size:12px; color:var(--gold);">${escapeHtml(s.time || '18:00')}</span>
                      <strong style="font-size:13px;">${escapeHtml(s.title)}</strong>
                      <span class="badge ${s.type === 'cardio' ? 'badge-cyan' : 'badge-gold'}" style="padding:1px 6px; font-size:10px;">${s.type === 'cardio' ? 'Cardio' : 'Kraft'}</span>
                    </div>
                    <button type="button" class="icon-btn" style="width:26px;height:26px;" data-del-slot="${wd.num}:${escapeHtml(s.id)}" title="Entfernen">
                      <i data-lucide="x" style="width:13px;height:13px;"></i>
                    </button>
                  </div>
                `).join('')}
              </div>
              <button type="button" class="btn btn-secondary btn-xs" data-quick-add-wd="${wd.num}">
                <i data-lucide="plus" style="width:12px;height:12px;"></i> Einheit
              </button>
            </div>
          `;
        }).join('')}
      </div>

      <!-- Formular um eine feste Einheit zu einem Wochentag hinzuzufügen -->
      <form id="plan-add-slot-form" class="card-compact stack-sm" style="background:var(--surface-elevated); border:1px solid var(--border-strong);">
        <div style="font-weight:700; font-size:13.5px;">Wöchentliche Einheit hinzufügen</div>
        <div class="grid-3" style="gap:10px;">
          <div class="field">
            <label>Wochentag</label>
            <select id="slot-wd" class="select">
              ${WEEKDAYS.map((w) => `<option value="${w.num}">${w.full}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Vorlage / Art</label>
            <select id="slot-source" class="select">
              ${templates.map((t) => `<option value="tpl:${t.id}">${escapeHtml(t.name)} (Kraft)</option>`).join('')}
              <option value="cardio:Joggen Zone 2">Joggen Zone 2 (Cardio)</option>
              <option value="cardio:4×4 VO2max Intervalle">4×4 VO2max Intervalle (Cardio)</option>
              <option value="cardio:Radfahren">Radfahren (Cardio)</option>
              <option value="custom:Freies Workout">Eigener Titel...</option>
            </select>
          </div>
          <div class="field">
            <label>Uhrzeit</label>
            <input type="time" id="slot-time" class="input mono" value="18:00" />
          </div>
        </div>
        <div class="row" style="justify-content:flex-end;">
          <button type="submit" class="btn btn-primary btn-sm"><i data-lucide="plus"></i> In Wochenplan aufnehmen</button>
        </div>
      </form>
    </section>
  `;
}

function renderAddEventCard(dateStr, templates) {
  return `
    <form id="cal-add-manual-form" class="card stack-md" style="border-color: var(--gold-border);">
      <div class="row-between">
        <h3 class="card-title"><i data-lucide="calendar-plus"></i> Workout am ${formatDateDE(dateStr)} eintragen</h3>
        <button type="button" class="btn btn-ghost btn-xs" id="btn-close-add-modal">Abbrechen</button>
      </div>
      <div class="grid-3" style="gap:10px;">
        <div class="field">
          <label>Datum</label>
          <input type="date" id="cal-ev-date" class="input mono" value="${dateStr}" required />
        </div>
        <div class="field">
          <label>Uhrzeit</label>
          <input type="time" id="cal-ev-time" class="input mono" value="18:00" />
        </div>
        <div class="field">
          <label>Art</label>
          <select id="cal-ev-type" class="select">
            <option value="strength">Krafttraining</option>
            <option value="cardio">Cardio</option>
          </select>
        </div>
      </div>
      <div class="grid-2" style="gap:10px;">
        <div class="field">
          <label>Vorlage wählen (optional)</label>
          <select id="cal-ev-tpl" class="select">
            <option value="">– Frei / Eigener Titel –</option>
            ${templates.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Titel</label>
          <input type="text" id="cal-ev-title" class="input" placeholder="z. B. Push, Joggen 6 km, Oberkörper..." required />
        </div>
      </div>
      <div class="row" style="justify-content:flex-end;">
        <button type="submit" class="btn btn-primary btn-sm"><i data-lucide="check"></i> In Kalender eintragen</button>
      </div>
    </form>
  `;
}

function renderMoveEventCard(item) {
  return `
    <div class="card stack-sm" style="border-color: var(--cyan);">
      <div class="row-between">
        <h3 class="card-title"><i data-lucide="calendar-arrow-up" style="color:var(--cyan);"></i> Termin verschieben: ${escapeHtml(item.title)}</h3>
        <button type="button" class="btn btn-ghost btn-xs" id="btn-close-move">Abbrechen</button>
      </div>
      <div class="row-wrap" style="gap:8px;">
        <button type="button" class="btn btn-secondary btn-xs" data-move-delta="-1">← 1 Tag früher</button>
        <button type="button" class="btn btn-secondary btn-xs" data-move-delta="1">1 Tag später →</button>
        <button type="button" class="btn btn-secondary btn-xs" data-move-delta="2">+2 Tage →</button>
        <input type="date" id="move-target-date" class="input mono" style="width:auto; padding:6px 10px;" value="${addDays(item.date, 1)}" />
        <button type="button" class="btn btn-primary btn-xs" id="btn-confirm-move">Auf dieses Datum schieben</button>
      </div>
    </div>
  `;
}

function bindCalendarEvents(container, ctx, selectedItems) {
  container.querySelector('#btn-toggle-weekly-plan')?.addEventListener('click', () => {
    calUi.showPlanEditor = !calUi.showPlanEditor;
    ctx.rerender();
  });
  container.querySelector('#btn-close-plan-editor')?.addEventListener('click', () => {
    calUi.showPlanEditor = false;
    ctx.rerender();
  });

  const openAdd = () => {
    calUi.showAddModal = true;
    calUi.movingItem = null;
    ctx.rerender();
  };
  container.querySelector('#btn-open-add-event')?.addEventListener('click', openAdd);
  container.querySelector('#btn-add-for-day')?.addEventListener('click', openAdd);
  container.querySelector('#btn-close-add-modal')?.addEventListener('click', () => {
    calUi.showAddModal = false;
    ctx.rerender();
  });

  // Month Navigation
  container.querySelector('#cal-prev-month')?.addEventListener('click', () => {
    calUi.viewMonth--;
    if (calUi.viewMonth < 0) { calUi.viewMonth = 11; calUi.viewYear--; }
    ctx.rerender();
  });
  container.querySelector('#cal-next-month')?.addEventListener('click', () => {
    calUi.viewMonth++;
    if (calUi.viewMonth > 11) { calUi.viewMonth = 0; calUi.viewYear++; }
    ctx.rerender();
  });
  container.querySelector('#cal-goto-today')?.addEventListener('click', () => {
    const now = new Date();
    calUi.viewYear = now.getFullYear();
    calUi.viewMonth = now.getMonth();
    calUi.selectedDate = getTodayStr(now);
    ctx.rerender();
  });

  // Day Selection
  container.querySelectorAll('[data-cal-day]').forEach((b) => {
    b.addEventListener('click', () => {
      calUi.selectedDate = b.dataset.calDay;
      calUi.movingItem = null;
      ctx.rerender();
    });
  });

  // Presets 3x / 4x / 5x pro Woche
  container.querySelectorAll('[data-plan-preset]').forEach((b) => {
    b.addEventListener('click', () => {
      const n = Number(b.dataset.planPreset);
      const tpls = store.state.workoutTemplates || [];
      const push = tpls[0] || { id: '', name: 'Push' };
      const pull = tpls[1] || { id: '', name: 'Pull' };
      const legs = tpls[2] || { id: '', name: 'Beine & Core' };
      const gk = tpls[3] || push;

      let days = {};
      if (n === 3) {
        days = {
          '1': [{ id: 's_mo', title: gk.name, type: 'strength', templateId: gk.id, time: '18:00' }],
          '3': [{ id: 's_mi', title: gk.name, type: 'strength', templateId: gk.id, time: '18:00' }],
          '5': [{ id: 's_fr', title: gk.name, type: 'strength', templateId: gk.id, time: '18:00' }]
        };
      } else if (n === 4) {
        days = {
          '1': [{ id: 's_mo', title: push.name, type: 'strength', templateId: push.id, time: '18:00' }],
          '3': [{ id: 's_mi', title: pull.name, type: 'strength', templateId: pull.id, time: '18:00' }],
          '5': [{ id: 's_fr', title: legs.name, type: 'strength', templateId: legs.id, time: '18:00' }],
          '6': [{ id: 's_sa', title: 'Joggen Zone 2', type: 'cardio', templateId: '', time: '10:00' }]
        };
      } else {
        days = {
          '1': [{ id: 's_mo', title: push.name, type: 'strength', templateId: push.id, time: '18:00' }],
          '2': [{ id: 's_di', title: 'Joggen Zone 2', type: 'cardio', templateId: '', time: '18:00' }],
          '3': [{ id: 's_mi', title: pull.name, type: 'strength', templateId: pull.id, time: '18:00' }],
          '5': [{ id: 's_fr', title: legs.name, type: 'strength', templateId: legs.id, time: '18:00' }],
          '6': [{ id: 's_sa', title: '4×4 VO2max Intervalle', type: 'cardio', templateId: '', time: '10:30' }]
        };
      }
      store.saveCalendarPlan({ workoutsPerWeek: n, days });
      ctx.toast(`Wochenplan (${n}×/Woche) aktiv — wiederholt sich jede Woche!`, 'success');
    });
  });

  // Delete recurring slot
  container.querySelectorAll('[data-del-slot]').forEach((b) => {
    b.addEventListener('click', () => {
      const [wd, slotId] = b.dataset.delSlot.split(':');
      const next = structuredClone(store.state.calendarPlan || { workoutsPerWeek: 4, days: {} });
      next.days[wd] = (next.days[wd] || []).filter((s) => s.id !== slotId);
      store.saveCalendarPlan(next);
    });
  });

  // Quick-select weekday in add-slot form
  container.querySelectorAll('[data-quick-add-wd]').forEach((b) => {
    b.addEventListener('click', () => {
      const sel = container.querySelector('#slot-wd');
      if (sel) {
        sel.value = b.dataset.quickAddWd;
        sel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  });

  // Add recurring slot
  container.querySelector('#plan-add-slot-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const wd = container.querySelector('#slot-wd').value;
    const src = container.querySelector('#slot-source').value;
    const time = container.querySelector('#slot-time').value || '18:00';
    const [kind, val] = src.split(':');

    let title = val;
    let type = 'strength';
    let templateId = '';
    if (kind === 'tpl') {
      const tpl = (store.state.workoutTemplates || []).find((t) => t.id === val);
      title = tpl ? tpl.name : 'Krafttraining';
      templateId = tpl ? tpl.id : '';
      type = 'strength';
    } else if (kind === 'cardio') {
      type = 'cardio';
    } else {
      title = prompt('Name der wöchentlichen Einheit:', 'Oberkörper Kraft') || '';
      if (!title.trim()) return;
    }

    const next = structuredClone(store.state.calendarPlan || { workoutsPerWeek: 4, days: {} });
    if (!Array.isArray(next.days[wd])) next.days[wd] = [];
    next.days[wd].push({ id: `slot_${Date.now().toString(36)}`, title, type, templateId, time });
    store.saveCalendarPlan(next);
    ctx.toast(`"${title}" für jeden ${WEEKDAYS.find((w) => String(w.num) === wd)?.full} gespeichert!`, 'success');
  });

  // Manual single event add
  const tplSelect = container.querySelector('#cal-ev-tpl');
  const titleInput = container.querySelector('#cal-ev-title');
  tplSelect?.addEventListener('change', (e) => {
    const tpl = (store.state.workoutTemplates || []).find((t) => t.id === e.target.value);
    if (tpl && titleInput) titleInput.value = tpl.name;
  });

  container.querySelector('#cal-add-manual-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const date = container.querySelector('#cal-ev-date').value || calUi.selectedDate;
    const time = container.querySelector('#cal-ev-time').value || '18:00';
    const type = container.querySelector('#cal-ev-type').value;
    const templateId = container.querySelector('#cal-ev-tpl').value;
    const title = container.querySelector('#cal-ev-title').value.trim();
    if (!title) return;

    store.upsertCalendarEntry({
      id: `cal_${Date.now().toString(36)}`,
      kind: 'manual',
      date,
      time,
      type,
      templateId,
      title,
      done: false
    });
    calUi.selectedDate = date;
    calUi.showAddModal = false;
    ctx.toast(`"${title}" am ${formatDateDE(date)} eingetragen!`, 'success');
  });

  // Toggle Done (Abhaken)
  container.querySelectorAll('[data-cal-toggle]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.dataset.calToggle;
      const item = selectedItems.find((i) => i.id === id);
      if (!item) return;
      store.upsertCalendarEntry({
        id: item.id,
        kind: item.isRecurring ? 'checkoff' : 'manual',
        date: item.date,
        slotId: item.slotId || '',
        title: item.title,
        type: item.type,
        templateId: item.templateId || '',
        time: item.time || '18:00',
        done: !item.done
      });
      ctx.toast(!item.done ? `"${item.title}" abgehakt! 💪` : 'Abhaken rückgängig gemacht', !item.done ? 'success' : 'info');
    });
  });

  // Direct Start Workout from Calendar
  container.querySelectorAll('[data-cal-start]').forEach((b) => {
    b.addEventListener('click', () => {
      const tplId = b.dataset.calStart;
      const type = b.dataset.calType;
      if (type === 'cardio') {
        ctx.navigate('workout', { initialTab: 'cardio' });
      } else {
        ctx.navigate('workout', { startTemplateId: tplId || null, initialTab: 'live' });
      }
    });
  });

  // Remove / Skip for this date
  container.querySelectorAll('[data-cal-remove]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.dataset.calRemove;
      const isRec = b.dataset.calRecurring === '1';
      const item = selectedItems.find((i) => i.id === id);
      if (isRec && item) {
        store.upsertCalendarEntry({
          id: item.id,
          kind: 'override',
          date: item.date,
          sourceDate: item.date,
          slotId: item.slotId,
          skipped: true
        });
        ctx.toast('Für diesen Tag ausgesetzt (nächste Woche bleibt erhalten).');
      } else {
        store.deleteCalendarEntry(id);
        ctx.toast('Termin entfernt.');
      }
    });
  });

  // Move Event
  container.querySelectorAll('[data-cal-move]').forEach((b) => {
    b.addEventListener('click', () => {
      const item = selectedItems.find((i) => i.id === b.dataset.calMove);
      if (item) {
        calUi.movingItem = item;
        calUi.showAddModal = false;
        ctx.rerender();
      }
    });
  });

  container.querySelector('#btn-close-move')?.addEventListener('click', () => {
    calUi.movingItem = null;
    ctx.rerender();
  });

  const executeMove = (targetDate) => {
    const item = calUi.movingItem;
    if (!item || !targetDate) return;
    if (item.isRecurring) {
      // Ursprungstag als verschoben markieren + am Zieltag als override eintragen
      store.upsertCalendarEntry({
        id: `ov_${item.date}_${item.slotId}`,
        kind: 'override',
        date: targetDate,
        sourceDate: item.date,
        slotId: item.slotId,
        title: item.title,
        type: item.type,
        templateId: item.templateId || '',
        time: item.time || '18:00',
        done: item.done
      });
    } else {
      store.upsertCalendarEntry({
        id: item.id,
        kind: 'manual',
        date: targetDate,
        sourceDate: item.date,
        title: item.title,
        type: item.type,
        templateId: item.templateId || '',
        time: item.time || '18:00',
        done: item.done
      });
    }
    calUi.selectedDate = targetDate;
    const d = new Date(targetDate + 'T12:00:00');
    calUi.viewYear = d.getFullYear();
    calUi.viewMonth = d.getMonth();
    calUi.movingItem = null;
    ctx.toast(`Verschoben auf ${formatDateDE(targetDate)}!`, 'success');
  };

  container.querySelectorAll('[data-move-delta]').forEach((b) => {
    b.addEventListener('click', () => {
      if (calUi.movingItem) executeMove(addDays(calUi.movingItem.date, Number(b.dataset.moveDelta)));
    });
  });
  container.querySelector('#btn-confirm-move')?.addEventListener('click', () => {
    const target = container.querySelector('#move-target-date')?.value;
    if (target) executeMove(target);
  });
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
