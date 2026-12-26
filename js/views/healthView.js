// Eagle Gym — Körper & Gesundheit (Komplett freiwillig mit smarten Rhythmus-Empfehlungen + VO2max-Labor)

import { store } from '../store.js';
import {
  computeWeightStats,
  daysBetween,
  evaluateVO2max,
  formatDateDE,
  formatDE,
  formatInputDE,
  getTodayStr,
  parseDecimalDE
} from '../utils/calculations.js';

export function renderHealthView(container, ctx) {
  const { state } = store;
  const dateStr = state.selectedDate || getTodayStr();
  const entry = state.healthLogs[dateStr] || { date: dateStr, measurements: {} };
  const m = entry.measurements || {};
  const weightStats = computeWeightStats(state.healthLogs);

  const allEntries = Object.values(state.healthLogs || {}).sort((a, b) => b.date.localeCompare(a.date));
  const lastMeasEntry = allEntries.find((h) => h.measurements && Object.values(h.measurements).some((v) => Number(v) > 0));
  const lastVo2Entry = allEntries.find((h) => Number(h.vo2max) > 0);
  const displayVo2 = Number(entry.vo2max) > 0 ? Number(entry.vo2max) : (lastVo2Entry ? Number(lastVo2Entry.vo2max) : null);
  const vo2Eval = displayVo2 ? evaluateVO2max(displayVo2, state.profile.age, state.profile.sex) : null;

  const todayStr = getTodayStr();
  const measGap = lastMeasEntry ? daysBetween(lastMeasEntry.date, todayStr) : null;
  const vo2Gap = lastVo2Entry ? daysBetween(lastVo2Entry.date, todayStr) : null;

  const sleepTotalMin = typeof entry.sleepHours === 'number' ? Math.round(entry.sleepHours * 60) : null;
  const sleepH = sleepTotalMin !== null ? Math.floor(sleepTotalMin / 60) : '';
  const sleepM = sleepTotalMin !== null ? sleepTotalMin % 60 : '';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Körper, Regeneration & Ausdauer</div>
        <h1 class="page-title">Körper & Gesundheit</h1>
        <p class="page-subtitle">Alles ist freiwillig — trag einfach ein, was du heute messen möchtest. Die Badges zeigen dir nur sinnvolle Rhythmen.</p>
      </div>
      <div class="row">
        <button class="icon-btn" id="health-prev-day" title="Vorheriger Tag"><i data-lucide="chevron-left"></i></button>
        <input type="date" id="health-date" class="input mono" style="width:auto; padding:8px 11px;" value="${dateStr}" />
        <button class="icon-btn" id="health-next-day" title="Nächster Tag"><i data-lucide="chevron-right"></i></button>
      </div>
    </div>

    <div class="stack-lg">
      <!-- Zeile 1: Gewicht & Schlaf/Check-in -->
      <div class="grid-2">
        <!-- Körpergewicht -->
        <section class="card stack-md" id="section-weight">
          <div class="row-between" style="flex-wrap:wrap; gap:8px;">
            <h2 class="card-title"><i data-lucide="scale"></i> Körpergewicht</h2>
            <span class="badge badge-gold">Empfehlung: 3–7× / Woche morgens</span>
          </div>

          <div class="grid-2" style="gap:10px;">
            <div class="field">
              <label for="h-weight">Gewicht am ${formatDateDE(dateStr)} (kg)</label>
              <input type="text" inputmode="decimal" id="h-weight" class="input mono" style="font-size:18px; font-weight:700;" value="${formatInputDE(entry.weightKg)}" placeholder="${weightStats.latest ? formatDE(weightStats.latest.weightKg, 1) : 'z. B. 78,5'}" />
            </div>
            <div class="field">
              <label for="h-bf">Körperfettanteil % (optional)</label>
              <input type="text" inputmode="decimal" id="h-bf" class="input mono" style="font-size:18px;" value="${formatInputDE(entry.bodyFatPct)}" placeholder="z. B. 15,5" />
            </div>
          </div>

          <div class="stat-tile">
            <div class="row-between">
              <span style="font-size:12.5px; color:var(--text-muted);">7-Tage-Durchschnitt</span>
              <strong class="mono">${weightStats.avg7 ? formatDE(weightStats.avg7, 2) + ' kg' : '–'}</strong>
            </div>
            <div style="font-size:12px; color:var(--text-dim); margin-top:4px;">
              ${weightStats.weeklyDelta !== null
                ? `Trend vs. Vorwoche: <strong class="mono" style="color:${weightStats.weeklyDelta >= 0 && weightStats.weeklyDelta <= 0.45 ? 'var(--emerald)' : 'var(--gold)'}">${weightStats.weeklyDelta > 0 ? '+' : ''}${formatDE(weightStats.weeklyDelta, 2)} kg/Woche</strong> · Ideal für sauberen Muskelaufbau: +0,15 bis +0,35 kg/Woche.`
                : 'Tipp: Morgens nüchtern wiegen liefert den stabilsten 7-Tage-Trend.'}
            </div>
          </div>

          <button class="btn btn-primary btn-sm" id="btn-save-weight" style="align-self:flex-start;">
            <i data-lucide="check"></i> Gewicht speichern
          </button>
        </section>

        <!-- Schlaf & Tagesgefühl -->
        <section class="card stack-md" id="section-sleep">
          <div class="row-between" style="flex-wrap:wrap; gap:8px;">
            <h2 class="card-title"><i data-lucide="moon"></i> Schlaf & Tagesgefühl</h2>
            <span class="badge badge-muted">Optional · ideal morgens</span>
          </div>

          <div class="grid-2" style="gap:10px;">
            <div class="field">
              <label>Schlafdauer (Std. & Min.)</label>
              <div class="row" style="gap:6px;">
                <input type="number" min="0" max="20" id="h-sleep-h" class="input mono" value="${sleepH}" placeholder="7" style="width:72px;" />
                <span style="font-size:12px; color:var(--text-dim);">Std.</span>
                <input type="number" min="0" max="59" id="h-sleep-m" class="input mono" value="${sleepM}" placeholder="30" style="width:72px;" />
                <span style="font-size:12px; color:var(--text-dim);">Min.</span>
              </div>
            </div>
            <div class="field">
              <label>Schlafqualität (1–5)</label>
              ${renderScalePills('sleepQuality', entry.sleepQuality)}
            </div>
          </div>

          <div class="stack-sm">
            <div class="field">
              <label>Energie (1–5)</label>
              ${renderScalePills('energy', entry.energy)}
            </div>
            <div class="field">
              <label>Stimmung (1–5)</label>
              ${renderScalePills('mood', entry.mood)}
            </div>
            <div class="field">
              <label>Muskelkater (1–5)</label>
              ${renderScalePills('soreness', entry.soreness)}
            </div>
          </div>

          <button class="btn btn-secondary btn-sm" id="btn-save-sleep" style="align-self:flex-start;">
            <i data-lucide="check"></i> Check-in speichern
          </button>
        </section>
      </div>

      <!-- Zeile 2: VO2max Labor & Tipps -->
      <section class="card stack-md" id="section-vo2max" style="border-color: rgba(56, 189, 248, 0.25);">
        <div class="row-between" style="flex-wrap:wrap; gap:10px;">
          <div>
            <h2 class="card-title"><i data-lucide="heart-pulse" style="color:var(--cyan);"></i> VO2max & Herz-Kreislauf-Labor</h2>
            <p style="font-size:13px; color:var(--text-muted); margin:3px 0 0;">
              Maximale Sauerstoffaufnahme (ml/kg/min) — einer der stärksten Marker für Ausdauer & langfristige Gesundheit.
            </p>
          </div>
          <span class="badge badge-cyan">
            Empfehlung: 1× im Monat ${vo2Gap !== null ? `· zuletzt vor ${vo2Gap} T.` : ''}
          </span>
        </div>

        <div class="grid-2" style="gap:16px; align-items:start;">
          <div class="stack-md">
            <div class="grid-3" style="gap:10px;">
              <div class="field">
                <label for="h-vo2">VO2max (ml/kg/min)</label>
                <input type="text" inputmode="decimal" id="h-vo2" class="input mono" style="font-size:17px; font-weight:700;" value="${formatInputDE(entry.vo2max)}" placeholder="${lastVo2Entry ? formatDE(lastVo2Entry.vo2max, 1) : 'z. B. 48,0'}" />
              </div>
              <div class="field">
                <label for="h-rhr">Ruhepuls (bpm)</label>
                <input type="number" step="1" min="30" max="130" id="h-rhr" class="input mono" value="${entry.restingHr ?? ''}" placeholder="z. B. 55" />
              </div>
              <div class="field">
                <label for="h-steps">Schritte heute</label>
                <input type="number" step="100" min="0" max="100000" id="h-steps" class="input mono" value="${entry.steps ?? ''}" placeholder="z. B. 8500" />
              </div>
            </div>
            <button class="btn btn-primary btn-sm" id="btn-save-vitals" style="align-self:flex-start;">
              <i data-lucide="check"></i> VO2max & Vitalwerte speichern
            </button>
          </div>

          <!-- Auswertung & Konkrete VO2max-Verbesserungstipps -->
          <div class="stat-tile stack-sm">
            ${vo2Eval ? `
              <div class="row-between">
                <div>
                  <div style="font-size:11.5px; color:var(--text-dim); text-transform:uppercase; font-weight:700;">Deine Einordnung (Alter ${state.profile.age})</div>
                  <div style="font-size:18px; font-weight:800; color:${vo2Eval.color};">${formatDE(vo2Eval.value, 1)} · ${vo2Eval.level}</div>
                </div>
                <span class="badge badge-cyan mono">Top ${100 - vo2Eval.percentile}%</span>
              </div>
              <div class="progress-bar" style="height:8px;">
                <div class="progress-fill" style="width:${vo2Eval.percentile}%; background: linear-gradient(90deg, var(--gold), var(--cyan), var(--emerald));"></div>
              </div>
              <div style="font-size:13px; color:var(--text-muted);">${vo2Eval.summary}</div>
              <div style="font-size:12.5px; font-weight:700; color:var(--text); margin-top:4px;">So steigerst du deine VO2max gezielt:</div>
              <ul style="margin:0; padding-left:18px; font-size:12.5px; color:var(--text-muted); display:flex; flex-direction:column; gap:5px;">
                ${vo2Eval.protocol.map((tip) => `<li>${tip}</li>`).join('')}
              </ul>
            ` : `
              <div style="font-size:13.5px; color:var(--text-muted);">
                <strong>Noch kein VO2max-Wert eingetragen.</strong><br/>
                Trag links deinen aktuellen Wert ein (z. B. aus deiner Sportuhr, Google Fit oder einem 12-Minuten-Cooper-Lauf), und Eagle Gym ordnet ihn altersgerecht ein und gibt dir ein konkretes Trainingsprotokoll (Zone 2 + 4×4 Intervalle).
              </div>
            `}
          </div>
        </div>
      </section>

      <!-- Zeile 3: Körpermaße (alle 2-4 Wochen) -->
      <section class="card stack-md" id="section-measurements">
        <div class="row-between" style="flex-wrap:wrap; gap:8px;">
          <div>
            <h2 class="card-title"><i data-lucide="ruler"></i> Körpermaße (cm)</h2>
            <p style="font-size:13px; color:var(--text-muted); margin:3px 0 0;">
              Perfekt für den Muskelaufbau — oft wächst der Bizeps oder die Brust, selbst wenn die Waage kurz stagniert.
            </p>
          </div>
          <span class="badge badge-muted">
            Empfehlung: alle 2–4 Wochen ${measGap !== null ? `· zuletzt vor ${measGap} T.` : ''}
          </span>
        </div>

        <div class="grid-3" style="gap:10px;">
          <div class="field"><label>Bizeps angespannt (cm)</label><input type="text" inputmode="decimal" id="m-biceps" class="input mono" value="${formatInputDE(m.bicepsCm)}" placeholder="${lastMeasEntry?.measurements?.bicepsCm ? formatDE(lastMeasEntry.measurements.bicepsCm, 1) : 'z. B. 37,5'}" /></div>
          <div class="field"><label>Brustumfang (cm)</label><input type="text" inputmode="decimal" id="m-chest" class="input mono" value="${formatInputDE(m.chestCm)}" placeholder="${lastMeasEntry?.measurements?.chestCm ? formatDE(lastMeasEntry.measurements.chestCm, 1) : 'z. B. 102,0'}" /></div>
          <div class="field"><label>Taille / Bauch (cm)</label><input type="text" inputmode="decimal" id="m-waist" class="input mono" value="${formatInputDE(m.waistCm)}" placeholder="${lastMeasEntry?.measurements?.waistCm ? formatDE(lastMeasEntry.measurements.waistCm, 1) : 'z. B. 82,0'}" /></div>
          <div class="field"><label>Schultern (cm)</label><input type="text" inputmode="decimal" id="m-shoulders" class="input mono" value="${formatInputDE(m.shouldersCm)}" placeholder="${lastMeasEntry?.measurements?.shouldersCm ? formatDE(lastMeasEntry.measurements.shouldersCm, 1) : 'z. B. 118,0'}" /></div>
          <div class="field"><label>Oberschenkel (cm)</label><input type="text" inputmode="decimal" id="m-thigh" class="input mono" value="${formatInputDE(m.thighCm)}" placeholder="${lastMeasEntry?.measurements?.thighCm ? formatDE(lastMeasEntry.measurements.thighCm, 1) : 'z. B. 58,0'}" /></div>
          <div class="field"><label>Hüfte (cm)</label><input type="text" inputmode="decimal" id="m-hips" class="input mono" value="${formatInputDE(m.hipsCm)}" placeholder="${lastMeasEntry?.measurements?.hipsCm ? formatDE(lastMeasEntry.measurements.hipsCm, 1) : 'z. B. 96,0'}" /></div>
        </div>

        <button class="btn btn-secondary btn-sm" id="btn-save-measurements" style="align-self:flex-start;">
          <i data-lucide="check"></i> Körpermaße speichern
        </button>
      </section>
    </div>
  `;

  // Smooth scroll to requested section from rhythm hint
  if (ctx.focusSection) {
    const target = container.querySelector(`#section-${ctx.focusSection}`);
    if (target) setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  }

  // Date navigation
  const shiftDay = (delta) => {
    const dt = new Date(dateStr + 'T12:00:00');
    dt.setDate(dt.getDate() + delta);
    store.setSelectedDate(getTodayStr(dt));
  };
  container.querySelector('#health-prev-day')?.addEventListener('click', () => shiftDay(-1));
  container.querySelector('#health-next-day')?.addEventListener('click', () => shiftDay(1));
  container.querySelector('#health-date')?.addEventListener('change', (e) => {
    if (e.target.value) store.setSelectedDate(e.target.value);
  });

  // Scale Pills (immediate save for zero-friction)
  container.querySelectorAll('[data-scale-field]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const field = btn.dataset.scaleField;
      const val = Number(btn.dataset.scaleVal);
      store.upsertHealthLog(dateStr, { [field]: val });
    });
  });

  // Save Weight
  container.querySelector('#btn-save-weight')?.addEventListener('click', () => {
    const patch = {};
    const w = parseDecimalDE(container.querySelector('#h-weight').value);
    const bf = parseDecimalDE(container.querySelector('#h-bf').value);
    if (!isNaN(w) && w >= 20) patch.weightKg = w;
    if (!isNaN(bf) && bf >= 1) patch.bodyFatPct = bf;
    if (Object.keys(patch).length === 0) return ctx.toast('Bitte Gewicht oder KFA eingeben.', 'error');
    store.upsertHealthLog(dateStr, patch);
    ctx.toast('Körpergewicht gespeichert!', 'success');
  });

  // Save Sleep (Stunden & Minuten)
  container.querySelector('#btn-save-sleep')?.addEventListener('click', () => {
    const hRaw = container.querySelector('#h-sleep-h').value;
    const mRaw = container.querySelector('#h-sleep-m').value;
    const patch = {};
    if (hRaw !== '' || mRaw !== '') {
      const hrs = Math.max(0, parseInt(hRaw, 10) || 0);
      const mins = Math.max(0, parseInt(mRaw, 10) || 0);
      patch.sleepHours = Math.round((hrs + mins / 60) * 100) / 100;
    }
    store.upsertHealthLog(dateStr, patch);
    ctx.toast('Schlaf & Tagesgefühl gespeichert!', 'success');
  });

  // Save Vitals & VO2max
  container.querySelector('#btn-save-vitals')?.addEventListener('click', () => {
    const patch = {};
    const vo2 = parseDecimalDE(container.querySelector('#h-vo2').value);
    const rhr = parseInt(container.querySelector('#h-rhr').value, 10);
    const steps = parseInt(container.querySelector('#h-steps').value, 10);
    if (!isNaN(vo2) && vo2 >= 10) patch.vo2max = vo2;
    if (!isNaN(rhr) && rhr >= 20) patch.restingHr = rhr;
    if (!isNaN(steps) && steps >= 0) patch.steps = steps;
    if (Object.keys(patch).length === 0) return ctx.toast('Bitte mindestens einen Wert eingeben.', 'error');
    store.upsertHealthLog(dateStr, patch);
    ctx.toast('VO2max & Vitalwerte gespeichert!', 'success');
  });

  // Save Measurements
  container.querySelector('#btn-save-measurements')?.addEventListener('click', () => {
    const meas = {};
    const fields = [
      ['bicepsCm', '#m-biceps'],
      ['chestCm', '#m-chest'],
      ['waistCm', '#m-waist'],
      ['shouldersCm', '#m-shoulders'],
      ['thighCm', '#m-thigh'],
      ['hipsCm', '#m-hips']
    ];
    for (const [k, sel] of fields) {
      const val = parseDecimalDE(container.querySelector(sel).value);
      if (!isNaN(val) && val > 0) meas[k] = val;
    }
    if (Object.keys(meas).length === 0) return ctx.toast('Bitte mindestens ein Maß eingeben.', 'error');
    store.upsertHealthLog(dateStr, { measurements: meas });
    ctx.toast('Körpermaße aktualisiert!', 'success');
  });
}

function renderScalePills(field, currentVal) {
  return `
    <div class="rating-pills">
      ${[1, 2, 3, 4, 5].map((n) => `
        <button type="button" class="rating-pill ${Number(currentVal) === n ? 'active' : ''}" data-scale-field="${field}" data-scale-val="${n}">${n}</button>
      `).join('')}
    </div>
  `;
}
