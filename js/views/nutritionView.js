// Eagle Gym — Ernährungs-Tracker (Barcode-Scanner, Manuell/Portionen/Suche, Freitext-KI, Foto-KI, Makros, 10 Mikros, Wasser & Supplements)

import { store } from '../store.js';
import { BUILTIN_FOODS, MEAL_TYPES, MICRO_DEFINITIONS, PORTION_PRESETS } from '../types.js';
import { aggregateNutritionForDate, formatDateDE, formatDE, formatInputDE, getTodayStr, parseDecimalDE } from '../utils/calculations.js';
import { lookupBarcode, searchOpenFoodFacts, startBarcodeCamera, stopBarcodeCamera } from '../services/openfoodfacts.js';
import { analyzeFoodPhoto, analyzeFoodText, compressImageToBase64 } from '../services/gemini.js';

let uiState = {
  tab: 'manual', // 'barcode' | 'manual' | 'ai_text' | 'ai_photo'
  mealType: getDefaultMealType(),
  searchQuery: '',
  offResults: [],
  offLoading: false,
  selectedFood: null, // { name, brand, barcode, per100g, defaultPortionGrams, defaultPortionLabel }
  grams: 100,
  barcodeLoading: false,
  cameraActive: false,
  aiLoading: false,
  aiDraft: null, // { summary, confidence, source, items: [...] }
  photoPreview: null,
  photoBase64: null,
  photoMime: 'image/jpeg',
  showCreateCustom: false,
  showMicrosExpanded: true
};

function getDefaultMealType() {
  const h = new Date().getHours();
  if (h < 11) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 21) return 'dinner';
  return 'snack';
}

function scaleNutrition(per100g, grams) {
  const f = (Number(grams) || 0) / 100;
  const micros = {};
  for (const m of MICRO_DEFINITIONS) {
    micros[m.key] = Math.round(((Number(per100g?.micros?.[m.key]) || 0) * f) * 100) / 100;
  }
  return {
    calories: Math.round((Number(per100g?.calories) || 0) * f),
    protein: Math.round((Number(per100g?.protein) || 0) * f * 10) / 10,
    carbs: Math.round((Number(per100g?.carbs) || 0) * f * 10) / 10,
    fat: Math.round((Number(per100g?.fat) || 0) * f * 10) / 10,
    fiber: Math.round((Number(per100g?.fiber) || 0) * f * 10) / 10,
    micros
  };
}

function normalizeCustomFoodToView(cf) {
  return {
    id: cf.id,
    name: cf.name,
    brand: cf.brand || '',
    category: cf.category || 'Eigene',
    defaultPortionLabel: cf.portionLabel || cf.defaultPortionLabel || '1 Portion',
    defaultPortionGrams: Number(cf.defaultGrams || cf.defaultPortionGrams || 100),
    per100g: {
      calories: Number(cf.caloriesPer100g ?? cf.per100g?.calories ?? 0),
      protein: Number(cf.proteinPer100g ?? cf.per100g?.protein ?? 0),
      carbs: Number(cf.carbsPer100g ?? cf.per100g?.carbs ?? 0),
      fat: Number(cf.fatPer100g ?? cf.per100g?.fat ?? 0),
      fiber: Number(cf.fiberPer100g ?? cf.per100g?.fiber ?? 0),
      micros: cf.micros || cf.per100g?.micros || {}
    }
  };
}

export function cleanupNutritionView() {
  uiState.cameraActive = false;
  stopBarcodeCamera();
}

export function renderNutritionView(container, ctx) {
  let shouldAutoStartCamera = false;
  let shouldAutoOpenPhoto = false;
  if (ctx.initialTab) {
    uiState.tab = ctx.initialTab;
    ctx.initialTab = null;
  }
  if (ctx.autoStartCamera) {
    shouldAutoStartCamera = true;
    ctx.autoStartCamera = false;
    uiState.tab = 'barcode';
    uiState.cameraActive = true;
  }
  if (ctx.autoOpenPhoto) {
    shouldAutoOpenPhoto = true;
    ctx.autoOpenPhoto = false;
    uiState.tab = 'ai_photo';
  }
  const { state } = store;
  const dateStr = state.selectedDate || getTodayStr();
  const profile = state.profile;
  const { dayLogs, totals } = aggregateNutritionForDate(state.foodLogs, dateStr);
  const healthDay = state.healthLogs[dateStr] || {};
  const waterMl = Number(healthDay.waterMl) || 0;
  const hasGeminiKey = Boolean(store.getGeminiApiKey());

  const allLocalFoods = [
    ...state.customFoods.map(normalizeCustomFoodToView),
    ...BUILTIN_FOODS
  ];

  const q = uiState.searchQuery.trim().toLowerCase();
  const filteredLocal = q
    ? allLocalFoods.filter((f) => f.name.toLowerCase().includes(q) || (f.category || '').toLowerCase().includes(q))
    : allLocalFoods.slice(0, 10);

  const selectedScaled = uiState.selectedFood ? scaleNutrition(uiState.selectedFood.per100g, uiState.grams) : null;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Ernährung & Mikronährstoffe</div>
        <h1 class="page-title">Essen tracken</h1>
        <p class="page-subtitle">Barcode scannen, Gramm & Portionen wählen oder per KI (Text & Foto) schätzen.</p>
      </div>
      <div class="row">
        <button class="icon-btn" id="nut-prev-day" title="Vorheriger Tag"><i data-lucide="chevron-left"></i></button>
        <input type="date" id="nut-date" class="input mono" style="width:auto; padding:8px 11px;" value="${dateStr}" />
        <button class="icon-btn" id="nut-next-day" title="Nächster Tag"><i data-lucide="chevron-right"></i></button>
      </div>
    </div>

    <!-- Tages-Makro-Leiste -->
    <section class="card stack-md" style="margin-bottom:18px;">
      <div class="row-between" style="flex-wrap:wrap; gap:12px;">
        <div>
          <span style="font-size:12px; color:var(--text-dim); text-transform:uppercase; font-weight:700;">${formatDateDE(dateStr)}</span>
          <div style="font-size:24px; font-weight:800;" class="mono">
            ${Math.round(totals.calories)} <span style="font-size:14px; color:var(--text-muted); font-weight:500;">/ ${profile.targetCalories} kcal</span>
          </div>
        </div>
        <div class="row-wrap">
          <span class="badge badge-emerald mono">P: ${Math.round(totals.protein)}/${profile.targetProtein}g</span>
          <span class="badge badge-gold mono">KH: ${Math.round(totals.carbs)}/${profile.targetCarbs}g</span>
          <span class="badge badge-coral mono">F: ${Math.round(totals.fat)}/${profile.targetFat}g</span>
          <span class="badge badge-muted mono">Ballast.: ${Math.round(totals.fiber)}/${profile.targetFiber || 30}g</span>
        </div>
      </div>

      <div class="grid-3" style="gap:10px;">
        ${renderMiniBar('Protein', totals.protein, profile.targetProtein, 'g', 'var(--emerald)')}
        ${renderMiniBar('Kohlenhydrate', totals.carbs, profile.targetCarbs, 'g', 'var(--gold)')}
        ${renderMiniBar('Fett', totals.fat, profile.targetFat, 'g', 'var(--coral)')}
      </div>

      <div class="row-between" style="flex-wrap:wrap; gap:10px; padding-top:6px; border-top:1px solid var(--border);">
        <div class="row" style="gap:8px;">
          <i data-lucide="droplets" style="width:16px;height:16px;color:var(--cyan);"></i>
          <span style="font-size:13px;">Wasser: <strong class="mono">${formatDE(waterMl / 1000, 2)} L</strong> / ${formatDE(profile.targetWaterMl / 1000, 1)} L</span>
        </div>
        <div class="row" style="gap:6px;">
          <button class="btn btn-secondary btn-xs" id="nut-water-minus">-250</button>
          <button class="btn btn-secondary btn-xs" id="nut-water-250">+250 ml</button>
          <button class="btn btn-secondary btn-xs" id="nut-water-500">+500 ml</button>
        </div>
      </div>
    </section>

    <!-- 4-Wege Erfassungs-Studio -->
    <section class="card stack-md" style="margin-bottom:18px;">
      <div class="row-between" style="flex-wrap:wrap; gap:12px;">
        <div class="tabs" role="tablist">
          <button class="tab-btn ${uiState.tab === 'barcode' ? 'active' : ''}" data-nut-tab="barcode">
            <i data-lucide="scan-barcode"></i> Strichcode
          </button>
          <button class="tab-btn ${uiState.tab === 'manual' ? 'active' : ''}" data-nut-tab="manual">
            <i data-lucide="search"></i> Suche & Gramm
          </button>
          <button class="tab-btn ${uiState.tab === 'ai_text' ? 'active' : ''}" data-nut-tab="ai_text">
            <i data-lucide="sparkles"></i> Freitext-KI
          </button>
          <button class="tab-btn ${uiState.tab === 'ai_photo' ? 'active' : ''}" data-nut-tab="ai_photo">
            <i data-lucide="camera"></i> Foto-KI
          </button>
        </div>

        <select id="nut-meal-type" class="select" style="width:auto; padding:8px 12px; font-size:13.5px;">
          ${MEAL_TYPES.map((m) => `<option value="${m.id}" ${uiState.mealType === m.id ? 'selected' : ''}>${m.label}</option>`).join('')}
        </select>
      </div>

      <!-- TAB 1: BARCODE SCANNER -->
      ${uiState.tab === 'barcode' ? `
        <div class="stack-md">
          <div class="row-between" style="flex-wrap:wrap; gap:10px;">
            <p style="margin:0; font-size:13.5px; color:var(--text-muted);">
              Scanne den EAN-Strichcode auf einer Verpackung über deine Handy-Kamera (OpenFoodFacts) und tippe danach die Grammzahl ein.
            </p>
            <div class="row">
              ${!uiState.cameraActive ? `
                <button class="btn btn-primary btn-sm" id="btn-start-camera"><i data-lucide="camera"></i> Kamera-Scanner starten</button>
              ` : `
                <button class="btn btn-danger btn-sm" id="btn-stop-camera"><i data-lucide="x"></i> Kamera stoppen</button>
              `}
            </div>
          </div>

          <div id="barcode-reader" class="scanner-box ${uiState.cameraActive ? '' : 'hidden'}"></div>

          <form id="barcode-manual-form" class="row" style="flex-wrap:wrap;">
            <input type="text" id="barcode-input" class="input mono" style="flex:1; min-width:200px;" placeholder="Oder EAN-Code manuell eingeben (z. B. 4000417025005)" inputmode="numeric" />
            <button type="submit" class="btn btn-secondary" ${uiState.barcodeLoading ? 'disabled' : ''}>
              <i data-lucide="search"></i> ${uiState.barcodeLoading ? 'Suche...' : 'Produkt abrufen'}
            </button>
          </form>
        </div>
      ` : ''}

      <!-- TAB 2: SUCHE, GRAMM & PORTIONEN -->
      ${uiState.tab === 'manual' ? `
        <div class="stack-md">
          <div class="row" style="flex-wrap:wrap;">
            <input type="text" id="food-search-input" class="input" style="flex:1; min-width:200px;" placeholder="Lebensmittel suchen (z. B. Spätzle, Magerquark, Hähnchen, Hafer...)" value="${escapeHtml(uiState.searchQuery)}" />
            <button class="btn btn-secondary btn-sm" id="btn-search-off" ${uiState.offLoading ? 'disabled' : ''}>
              <i data-lucide="globe"></i> ${uiState.offLoading ? 'Suche...' : 'Online suchen'}
            </button>
            <button class="btn btn-ghost btn-sm" id="btn-toggle-custom-food">
              <i data-lucide="plus"></i> Eigenes anlegen
            </button>
          </div>

          ${uiState.showCreateCustom ? renderCustomFoodForm() : ''}

          <div class="stack-sm" style="max-height:260px; overflow-y:auto;">
            ${filteredLocal.map((f, idx) => `
              <button class="food-item-row" style="width:100%; text-align:left;" data-pick-local="${idx}">
                <div>
                  <div style="font-weight:600; font-size:14px;">${escapeHtml(f.name)}</div>
                  <div style="font-size:12px; color:var(--text-dim);">
                    ${escapeHtml(f.category || '')} · ${f.defaultPortionLabel || '100g'} ·
                    <span class="mono">${f.per100g.calories} kcal / 100g</span>
                  </div>
                </div>
                <span class="badge badge-emerald mono">${formatDE(f.per100g.protein, 1)}g P</span>
              </button>
            `).join('')}

            ${uiState.offResults.length ? `
              <div style="font-size:12px; font-weight:700; color:var(--gold); margin-top:8px;">OpenFoodFacts Online-Treffer</div>
              ${uiState.offResults.map((f, idx) => `
                <button class="food-item-row" style="width:100%; text-align:left;" data-pick-off="${idx}">
                  <div>
                    <div style="font-weight:600; font-size:14px;">${escapeHtml(f.name)} ${f.brand ? `<span style="color:var(--text-dim); font-weight:400;">(${escapeHtml(f.brand)})</span>` : ''}</div>
                    <div style="font-size:12px; color:var(--text-dim);" class="mono">${f.per100g.calories} kcal · P ${formatDE(f.per100g.protein, 1)}g · KH ${formatDE(f.per100g.carbs, 1)}g · F ${formatDE(f.per100g.fat, 1)}g (pro 100g)</div>
                  </div>
                  <span class="badge badge-cyan">Auswählen</span>
                </button>
              `).join('')}
            ` : ''}
          </div>
        </div>
      ` : ''}

      <!-- TAB 3: FREITEXT-KI -->
      ${uiState.tab === 'ai_text' ? `
        <div class="stack-md">
          ${!hasGeminiKey ? renderMissingGeminiBanner() : ''}
          <div class="field">
            <label for="ai-food-text">Beschreibe einfach, was du gegessen hast (Gramm oder normale Portionen):</label>
            <textarea id="ai-food-text" class="textarea" placeholder="z. B. Eine Handvoll Spätzle mit Rahmsoße, 180g Hähnchenbrust und eine große Portion Brokkoli"></textarea>
          </div>
          <div class="row-between" style="flex-wrap:wrap; gap:10px;">
            <div class="row-wrap">
              <button class="btn btn-secondary btn-xs" data-ai-example="Eine Handvoll Spätzle mit etwas Soße und 150g Hähnchenbrust">Beispiel: Spätzle</button>
              <button class="btn btn-secondary btn-xs" data-ai-example="250g Magerquark mit einer Banane, 50g Haferflocken und einer Handvoll Walnüssen">Beispiel: Quark-Bowl</button>
            </div>
            <button class="btn btn-primary" id="btn-run-ai-text" ${uiState.aiLoading ? 'disabled' : ''}>
              <i data-lucide="sparkles"></i> ${uiState.aiLoading ? 'KI schätzt Nährwerte...' : 'Mit KI schätzen'}
            </button>
          </div>
        </div>
      ` : ''}

      <!-- TAB 4: FOTO-KI -->
      ${uiState.tab === 'ai_photo' ? `
        <div class="stack-md">
          ${!hasGeminiKey ? renderMissingGeminiBanner() : ''}
          <div class="grid-2">
            <div class="stack-sm">
              <div class="field">
                <label>Mahlzeit fotografieren oder aus Galerie wählen</label>
                <div class="row-wrap" style="gap:8px;">
                  <label class="btn btn-secondary btn-sm" style="cursor:pointer; flex:1;">
                    <i data-lucide="camera"></i> Kamera
                    <input type="file" id="ai-photo-camera" accept="image/*" capture="environment" class="hidden" />
                  </label>
                  <label class="btn btn-secondary btn-sm" style="cursor:pointer; flex:1;">
                    <i data-lucide="image"></i> Aus Galerie
                    <input type="file" id="ai-photo-gallery" accept="image/*" class="hidden" />
                  </label>
                </div>
              </div>
              <div class="field">
                <label for="ai-photo-hint">Optionaler Hinweis (macht die Schätzung noch genauer)</label>
                <input type="text" id="ai-photo-hint" class="input" placeholder="z. B. ca. 180g Hähnchen, mit 1 EL Olivenöl gebraten" />
              </div>
              <button class="btn btn-primary" id="btn-run-ai-photo" ${(!uiState.photoBase64 || uiState.aiLoading) ? 'disabled' : ''}>
                <i data-lucide="sparkles"></i> ${uiState.aiLoading ? 'Analysiere Teller...' : 'Foto analysieren'}
              </button>
            </div>
            <div class="stat-tile" style="display:flex; align-items:center; justify-content:center; min-height:170px; overflow:hidden;">
              ${uiState.photoPreview
                ? `<img src="${uiState.photoPreview}" alt="Mahlzeit Vorschau" style="max-height:210px; max-width:100%; border-radius:10px; object-fit:cover;" />`
                : `<div style="text-align:center; color:var(--text-dim); font-size:13px;"><i data-lucide="image" style="width:28px;height:28px;margin-bottom:6px;"></i><br/>Noch kein Foto gewählt</div>`}
            </div>
          </div>
        </div>
      ` : ''}

      <!-- AUSGEWÄHLTES PRODUKT (Barcode / Manuell): GRAMM & PORTION WÄHLEN -->
      ${uiState.selectedFood && (uiState.tab === 'barcode' || uiState.tab === 'manual') ? `
        <div class="divider"></div>
        <div class="card-compact" style="background:var(--surface-elevated); border:1px solid var(--gold-border);">
          <div class="row-between" style="margin-bottom:12px; flex-wrap:wrap; gap:8px;">
            <div>
              <div class="badge badge-gold" style="margin-bottom:5px;">Ausgewähltes Lebensmittel</div>
              <h3 style="font-size:17px;">${escapeHtml(uiState.selectedFood.name)} ${uiState.selectedFood.brand ? `<span style="color:var(--text-muted); font-weight:400;">· ${escapeHtml(uiState.selectedFood.brand)}</span>` : ''}</h3>
            </div>
            <button class="btn btn-ghost btn-xs" id="btn-clear-selected">Schließen</button>
          </div>

          <div class="row-wrap" style="margin-bottom:12px;">
            <div class="field" style="width:140px;">
              <label for="selected-grams">Menge (Gramm)</label>
              <input type="number" id="selected-grams" class="input mono" min="1" max="5000" step="1" value="${uiState.grams}" />
              <div class="grams-stepper-row">
                <button type="button" class="stepper-btn" data-step-grams="-50">-50</button>
                <button type="button" class="stepper-btn" data-step-grams="-10">-10</button>
                <button type="button" class="stepper-btn" data-step-grams="10">+10</button>
                <button type="button" class="stepper-btn" data-step-grams="50">+50</button>
              </div>
            </div>
            <div class="field" style="flex:1; min-width:200px;">
              <label>Schnelle Portionen</label>
              <div class="row-wrap">
                ${uiState.selectedFood.defaultPortionGrams ? `
                  <button class="btn btn-secondary btn-xs" data-set-grams="${uiState.selectedFood.defaultPortionGrams}">${escapeHtml(uiState.selectedFood.defaultPortionLabel || uiState.selectedFood.defaultPortionGrams + 'g')}</button>
                ` : ''}
                ${PORTION_PRESETS.slice(0, 4).map((p) => `
                  <button class="btn btn-secondary btn-xs" data-set-grams="${p.grams}">${p.label}</button>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="row-between" style="flex-wrap:wrap; gap:12px;">
            <div class="row-wrap mono" style="font-size:13.5px;">
              <span><strong>${selectedScaled.calories}</strong> kcal</span>
              <span style="color:var(--emerald);">P: <strong>${formatDE(selectedScaled.protein, 1)}g</strong></span>
              <span style="color:var(--gold);">KH: <strong>${formatDE(selectedScaled.carbs, 1)}g</strong></span>
              <span style="color:var(--coral);">F: <strong>${formatDE(selectedScaled.fat, 1)}g</strong></span>
              <span style="color:var(--text-muted);">Ballast.: ${formatDE(selectedScaled.fiber, 1)}g</span>
            </div>
            <div class="row">
              <button class="btn btn-secondary btn-sm" id="btn-save-as-fav" title="Für später merken">
                <i data-lucide="bookmark"></i> Merken
              </button>
              <button class="btn btn-primary btn-sm" id="btn-confirm-selected-food">
                <i data-lucide="plus"></i> Eintragen
              </button>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- EDITIERBARE KI-VORSCHAU -->
      ${uiState.aiDraft ? renderAiDraftEditor(uiState.aiDraft) : ''}
    </section>

    <!-- 10 FOKUS-MIKRONÄHRSTOFFE & SUPPLEMENTS -->
    <section class="card stack-md" style="margin-bottom:18px;">
      <div class="card-header" style="margin-bottom:0;">
        <h2 class="card-title"><i data-lucide="atom"></i> Mikronährstoffe & Supplements</h2>
        <button class="btn btn-ghost btn-xs" id="btn-toggle-micros">${uiState.showMicrosExpanded ? 'Einklappen' : 'Aufklappen'}</button>
      </div>

      ${uiState.showMicrosExpanded ? `
        <div class="micro-grid">
          ${MICRO_DEFINITIONS.map((m) => {
            const val = totals.micros[m.key] || 0;
            const pct = Math.min(100, Math.round((val / m.target) * 100));
            const displayVal = m.unit === 'g' || m.target < 25 ? formatDE(val, 1) : Math.round(val);
            const displayTarget = m.unit === 'g' || m.target < 25 ? formatDE(m.target, 1) : m.target;
            return `
              <div class="micro-card" title="${escapeHtml(m.tip)}">
                <div class="row-between" style="font-size:12.5px; margin-bottom:5px;">
                  <span style="font-weight:600;">${m.label}</span>
                  <span class="mono" style="font-size:11.5px; color:var(--text-muted);">${displayVal}/${displayTarget} ${m.unit}</span>
                </div>
                <div class="progress-bar" style="height:6px;">
                  <div class="progress-fill" style="width:${pct}%; background:${m.color};"></div>
                </div>
                <div style="font-size:11px; color:var(--text-dim); margin-top:4px;">${pct}% · ${m.tip.split('(')[0].trim()}</div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="divider" style="margin:6px 0;"></div>
        <div>
          <div style="font-size:12.5px; font-weight:600; color:var(--text-muted); margin-bottom:8px;">Tägliche Supplements abhaken</div>
          <div class="row-wrap">
            ${(profile.supplementsList || []).map((supp) => {
              const checked = Boolean(healthDay.supplements?.[supp]);
              return `
                <button class="supp-chip ${checked ? 'checked' : ''}" data-nut-supp="${escapeHtml(supp)}">
                  <i data-lucide="${checked ? 'check-circle-2' : 'circle'}" style="width:15px;height:15px;"></i>
                  <span>${escapeHtml(supp)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    </section>

    <!-- TAGES-PROTOKOLL (Nach Mahlzeiten gruppiert) -->
    <section class="card stack-md">
      <div class="card-header" style="margin-bottom:0;">
        <h2 class="card-title"><i data-lucide="list"></i> Heutiges Essens-Protokoll</h2>
        <span class="badge badge-muted mono">${dayLogs.length} Einträge</span>
      </div>

      ${dayLogs.length === 0 ? `
        <div class="empty-state">Für ${formatDateDE(dateStr)} noch keine Mahlzeiten eingetragen.</div>
      ` : MEAL_TYPES.map((mt) => {
        const items = dayLogs.filter((l) => l.mealType === mt.id);
        if (!items.length) return '';
        const mealKcal = Math.round(items.reduce((s, i) => s + (i.calories || 0), 0));
        const mealProt = Math.round(items.reduce((s, i) => s + (i.protein || 0), 0));
        return `
          <div class="stack-sm">
            <div class="row-between">
              <span style="font-weight:700; font-size:14px; color:var(--gold);">${mt.label}</span>
              <span class="mono" style="font-size:12px; color:var(--text-muted);">${mealKcal} kcal · ${mealProt}g Protein</span>
            </div>
            ${items.map((item) => `
              <div class="food-item-row">
                <div>
                  <div style="font-weight:600; font-size:14px;">
                    ${escapeHtml(item.name)}
                    <span class="mono" style="font-size:12px; color:var(--text-dim); font-weight:400;">(${item.grams}g${item.portionLabel ? ' · ' + escapeHtml(item.portionLabel) : ''})</span>
                  </div>
                  <div class="mono" style="font-size:12px; color:var(--text-muted);">
                    ${Math.round(item.calories)} kcal · P ${formatDE(item.protein, 1)}g · KH ${formatDE(item.carbs, 1)}g · F ${formatDE(item.fat, 1)}g
                  </div>
                </div>
                <button class="icon-btn" style="width:32px;height:32px;" data-del-food="${item.id}" title="Löschen">
                  <i data-lucide="trash-2" style="width:15px;height:15px;"></i>
                </button>
              </div>
            `).join('')}
          </div>
        `;
      }).join('')}
    </section>
  `;

  bindNutritionEvents(container, ctx, dateStr, filteredLocal, shouldAutoStartCamera, shouldAutoOpenPhoto);
}

function renderMiniBar(label, val, target, unit, color) {
  const pct = Math.min(100, Math.round((val / Math.max(1, target)) * 100));
  return `
    <div>
      <div class="row-between" style="font-size:12px; margin-bottom:4px;">
        <span style="color:var(--text-muted);">${label}</span>
        <span class="mono">${Math.round(val)} / ${target}${unit}</span>
      </div>
      <div class="progress-bar" style="height:6px;">
        <div class="progress-fill" style="width:${pct}%; background:${color};"></div>
      </div>
    </div>
  `;
}

function renderMissingGeminiBanner() {
  return `
    <div class="stat-tile" style="border-color: var(--gold-border); background: var(--gold-soft);">
      <div class="row-between" style="flex-wrap:wrap; gap:8px;">
        <span style="font-size:13px;">Für Freitext- & Foto-KI brauchst du einmalig deinen kostenlosen <strong>Gemini API-Key</strong>.</span>
        <button class="btn btn-primary btn-xs" data-nav="settings">Jetzt in Einstellungen eintragen</button>
      </div>
    </div>
  `;
}

function renderCustomFoodForm() {
  return `
    <form id="custom-food-form" class="card-compact stack-sm" style="background:var(--surface-elevated); border:1px solid var(--border-strong);">
      <div style="font-weight:700; font-size:14px;">Eigenes Lebensmittel / Rezept speichern (Werte pro 100g)</div>
      <div class="grid-2" style="gap:10px;">
        <div class="field"><label>Name</label><input required id="cf-name" class="input" placeholder="z. B. Hausgemachte Spätzle" /></div>
        <div class="field"><label>Standard-Portion (g)</label><input type="number" id="cf-grams" class="input mono" value="100" /></div>
      </div>
      <div class="grid-2" style="gap:10px;">
        <div class="field"><label>Kalorien (kcal / 100g)</label><input required type="number" id="cf-kcal" class="input mono" placeholder="145" /></div>
        <div class="field"><label>Protein (g / 100g)</label><input required type="text" inputmode="decimal" id="cf-prot" class="input mono" placeholder="5,2" /></div>
        <div class="field"><label>Kohlenhydrate (g / 100g)</label><input type="text" inputmode="decimal" id="cf-carbs" class="input mono" value="0" /></div>
        <div class="field"><label>Fett (g / 100g)</label><input type="text" inputmode="decimal" id="cf-fat" class="input mono" value="0" /></div>
      </div>
      <div class="row" style="justify-content:flex-end;">
        <button type="button" class="btn btn-ghost btn-sm" id="cf-cancel">Abbrechen</button>
        <button type="submit" class="btn btn-primary btn-sm">Speichern & Auswählen</button>
      </div>
    </form>
  `;
}

function renderAiDraftEditor(draft) {
  const totalKcal = Math.round((draft.items || []).reduce((s, i) => s + (Number(i.calories) || 0), 0));
  const totalProt = Math.round((draft.items || []).reduce((s, i) => s + (Number(i.protein) || 0), 0));
  return `
    <div class="divider"></div>
    <div class="card-compact stack-sm" style="background:var(--surface-elevated); border:1px solid var(--gold-border);">
      <div class="row-between" style="flex-wrap:wrap; gap:8px;">
        <div>
          <span class="badge badge-gold">KI-Schätzung · Konfidenz: ${escapeHtml(draft.confidence || 'mittel')}</span>
          <div style="font-size:13.5px; color:var(--text-muted); margin-top:4px;">${escapeHtml(draft.summary || 'Werte vor dem Speichern frei anpassbar:')}</div>
        </div>
        <button class="btn btn-ghost btn-xs" id="btn-discard-ai">Verwerfen</button>
      </div>

      ${(draft.items || []).map((item, idx) => `
        <div class="food-item-row" style="flex-wrap:wrap; gap:8px;">
          <div style="flex:1; min-width:170px;">
            <input type="text" class="input" style="padding:6px 9px; font-size:13.5px; font-weight:600;" data-ai-field="name" data-ai-idx="${idx}" value="${escapeHtml(item.name)}" />
          </div>
          <div class="row" style="gap:6px;">
            <input type="number" class="input mono" style="width:74px; padding:6px 8px; font-size:13px;" data-ai-field="grams" data-ai-idx="${idx}" value="${Math.round(item.grams || 100)}" title="Gramm" />
            <span style="font-size:12px; color:var(--text-dim);">g</span>
            <input type="number" class="input mono" style="width:76px; padding:6px 8px; font-size:13px;" data-ai-field="calories" data-ai-idx="${idx}" value="${Math.round(item.calories || 0)}" title="kcal" />
            <span style="font-size:12px; color:var(--text-dim);">kcal</span>
            <input type="text" inputmode="decimal" class="input mono" style="width:68px; padding:6px 8px; font-size:13px;" data-ai-field="protein" data-ai-idx="${idx}" value="${formatInputDE(item.protein || 0)}" title="Protein g" />
            <span style="font-size:12px; color:var(--emerald);">g P</span>
          </div>
        </div>
      `).join('')}

      <div class="row-between" style="margin-top:6px;">
        <span class="mono" style="font-size:13.5px;">Gesamt: <strong>${totalKcal} kcal</strong> · <strong style="color:var(--emerald);">${totalProt}g Protein</strong></span>
        <button class="btn btn-primary btn-sm" id="btn-save-ai-draft"><i data-lucide="check"></i> Alle eintragen</button>
      </div>
    </div>
  `;
}

function bindNutritionEvents(container, ctx, dateStr, filteredLocal, shouldAutoStartCamera = false, shouldAutoOpenPhoto = false) {
  const shiftDay = (delta) => {
    const dt = new Date(dateStr + 'T12:00:00');
    dt.setDate(dt.getDate() + delta);
    store.setSelectedDate(getTodayStr(dt));
  };
  container.querySelector('#nut-prev-day')?.addEventListener('click', () => shiftDay(-1));
  container.querySelector('#nut-next-day')?.addEventListener('click', () => shiftDay(1));
  container.querySelector('#nut-date')?.addEventListener('change', (e) => {
    if (e.target.value) store.setSelectedDate(e.target.value);
  });

  // Water & Supplements
  container.querySelector('#nut-water-minus')?.addEventListener('click', () => store.addWater(dateStr, -250));
  container.querySelector('#nut-water-250')?.addEventListener('click', () => { store.addWater(dateStr, 250); ctx.toast('+250 ml Wasser', 'success'); });
  container.querySelector('#nut-water-500')?.addEventListener('click', () => { store.addWater(dateStr, 500); ctx.toast('+500 ml Wasser', 'success'); });
  container.querySelectorAll('[data-nut-supp]').forEach((b) =>
    b.addEventListener('click', () => store.toggleSupplement(dateStr, b.dataset.nutSupp))
  );
  container.querySelector('#btn-toggle-micros')?.addEventListener('click', () => {
    uiState.showMicrosExpanded = !uiState.showMicrosExpanded;
    ctx.rerender();
  });

  // Tabs & Meal Type
  container.querySelectorAll('[data-nut-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (uiState.cameraActive) cleanupNutritionView();
      uiState.tab = btn.dataset.nutTab;
      ctx.rerender();
    });
  });
  container.querySelector('#nut-meal-type')?.addEventListener('change', (e) => {
    uiState.mealType = e.target.value;
  });

  // Barcode Camera
  const launchScanner = async () => {
    try {
      await startBarcodeCamera(
        'barcode-reader',
        async (code) => {
          uiState.cameraActive = false;
          ctx.toast(`Strichcode erkannt: ${code}`, 'success');
          await handleBarcodeLookup(code, ctx);
        },
        () => {
          uiState.cameraActive = false;
          ctx.toast('Kamera-Zugriff nicht möglich (bitte Kamera erlauben oder EAN unten eintippen).', 'error');
          ctx.rerender();
        }
      );
    } catch {
      uiState.cameraActive = false;
      ctx.rerender();
    }
  };

  if (shouldAutoStartCamera) {
    launchScanner();
  }

  container.querySelector('#btn-start-camera')?.addEventListener('click', async () => {
    uiState.cameraActive = true;
    ctx.rerender();
    await launchScanner();
  });
  container.querySelector('#btn-stop-camera')?.addEventListener('click', async () => {
    await stopBarcodeCamera();
    uiState.cameraActive = false;
    ctx.rerender();
  });

  container.querySelector('#barcode-manual-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = container.querySelector('#barcode-input')?.value?.trim();
    if (code) await handleBarcodeLookup(code, ctx);
  });

  // Manual Search
  const searchInput = container.querySelector('#food-search-input');
  searchInput?.addEventListener('input', (e) => {
    uiState.searchQuery = e.target.value;
    ctx.rerender();
    const nextInput = document.querySelector('#food-search-input');
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
    }
  });

  container.querySelector('#btn-search-off')?.addEventListener('click', async () => {
    if (!uiState.searchQuery.trim()) {
      ctx.toast('Bitte zuerst einen Suchbegriff eingeben.', 'error');
      return;
    }
    uiState.offLoading = true;
    ctx.rerender();
    try {
      uiState.offResults = await searchOpenFoodFacts(uiState.searchQuery);
      if (uiState.offResults.length === 0) ctx.toast('Keine Online-Treffer gefunden.', 'error');
    } catch (err) {
      ctx.toast(err.message, 'error');
    } finally {
      uiState.offLoading = false;
      ctx.rerender();
    }
  });

  container.querySelectorAll('[data-pick-local]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = filteredLocal[Number(btn.dataset.pickLocal)];
      if (f) {
        uiState.selectedFood = f;
        uiState.grams = f.defaultPortionGrams || 100;
        ctx.rerender();
      }
    });
  });

  container.querySelectorAll('[data-pick-off]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = uiState.offResults[Number(btn.dataset.pickOff)];
      if (f) {
        uiState.selectedFood = {
          name: f.name,
          brand: f.brand,
          barcode: f.barcode,
          defaultPortionLabel: f.servingSize || `${f.servingGrams || 100}g`,
          defaultPortionGrams: f.servingGrams || 100,
          per100g: f.per100g
        };
        uiState.grams = f.servingGrams || 100;
        ctx.rerender();
      }
    });
  });

  // Custom Food Form
  container.querySelector('#btn-toggle-custom-food')?.addEventListener('click', () => {
    uiState.showCreateCustom = !uiState.showCreateCustom;
    ctx.rerender();
  });
  container.querySelector('#cf-cancel')?.addEventListener('click', () => {
    uiState.showCreateCustom = false;
    ctx.rerender();
  });
  container.querySelector('#custom-food-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const cf = store.addCustomFood({
      name: container.querySelector('#cf-name').value.trim(),
      defaultGrams: Number(container.querySelector('#cf-grams').value) || 100,
      portionLabel: `1 Portion (${Number(container.querySelector('#cf-grams').value) || 100}g)`,
      caloriesPer100g: Number(container.querySelector('#cf-kcal').value) || 0,
      proteinPer100g: parseDecimalDE(container.querySelector('#cf-prot').value) || 0,
      carbsPer100g: parseDecimalDE(container.querySelector('#cf-carbs').value) || 0,
      fatPer100g: parseDecimalDE(container.querySelector('#cf-fat').value) || 0
    });
    uiState.showCreateCustom = false;
    uiState.selectedFood = normalizeCustomFoodToView(cf);
    uiState.grams = cf.defaultGrams;
    ctx.toast(`"${cf.name}" gespeichert!`, 'success');
    ctx.rerender();
  });

  // Selected Food Grams & Confirm
  container.querySelector('#selected-grams')?.addEventListener('input', (e) => {
    uiState.grams = Math.max(1, Number(e.target.value) || 0);
    ctx.rerender();
    const el = document.querySelector('#selected-grams');
    if (el) el.focus();
  });
  container.querySelectorAll('[data-set-grams]').forEach((b) => {
    b.addEventListener('click', () => {
      uiState.grams = Number(b.dataset.setGrams);
      ctx.rerender();
    });
  });
  container.querySelectorAll('[data-step-grams]').forEach((b) => {
    b.addEventListener('click', () => {
      uiState.grams = Math.max(1, (Number(uiState.grams) || 0) + Number(b.dataset.stepGrams));
      ctx.rerender();
    });
  });
  container.querySelector('#btn-clear-selected')?.addEventListener('click', () => {
    uiState.selectedFood = null;
    ctx.rerender();
  });
  container.querySelector('#btn-save-as-fav')?.addEventListener('click', () => {
    if (!uiState.selectedFood) return;
    store.addCustomFood({
      name: uiState.selectedFood.name,
      brand: uiState.selectedFood.brand || '',
      caloriesPer100g: uiState.selectedFood.per100g.calories,
      proteinPer100g: uiState.selectedFood.per100g.protein,
      carbsPer100g: uiState.selectedFood.per100g.carbs,
      fatPer100g: uiState.selectedFood.per100g.fat,
      fiberPer100g: uiState.selectedFood.per100g.fiber,
      micros: uiState.selectedFood.per100g.micros,
      defaultGrams: uiState.grams,
      portionLabel: `${uiState.grams}g`
    });
    ctx.toast('Als eigenes Lebensmittel gespeichert!', 'success');
  });
  container.querySelector('#btn-confirm-selected-food')?.addEventListener('click', () => {
    if (!uiState.selectedFood) return;
    const scaled = scaleNutrition(uiState.selectedFood.per100g, uiState.grams);
    store.addFoodLog({
      date: dateStr,
      mealType: uiState.mealType,
      name: uiState.selectedFood.name,
      brand: uiState.selectedFood.brand || '',
      barcode: uiState.selectedFood.barcode || '',
      grams: uiState.grams,
      source: uiState.tab === 'barcode' ? 'barcode' : 'manual',
      ...scaled
    });
    ctx.toast(`${uiState.selectedFood.name} (${uiState.grams}g) eingetragen!`, 'success');
    uiState.selectedFood = null;
    ctx.rerender();
  });

  // AI Text
  container.querySelectorAll('[data-ai-example]').forEach((b) => {
    b.addEventListener('click', () => {
      const ta = container.querySelector('#ai-food-text');
      if (ta) ta.value = b.dataset.aiExample;
    });
  });
  container.querySelector('#btn-run-ai-text')?.addEventListener('click', async () => {
    const desc = container.querySelector('#ai-food-text')?.value?.trim();
    if (!desc) return ctx.toast('Bitte beschreibe kurz dein Essen.', 'error');
    uiState.aiLoading = true;
    ctx.rerender();
    try {
      const res = await analyzeFoodText(store.getGeminiApiKey(), desc);
      uiState.aiDraft = { ...res, source: 'ai_text' };
    } catch (err) {
      ctx.toast(err.message, 'error');
    } finally {
      uiState.aiLoading = false;
      ctx.rerender();
    }
  });

  // AI Photo (Kamera + Galerie)
  const handlePhotoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { previewUrl, base64, mimeType } = await compressImageToBase64(file);
      uiState.photoPreview = previewUrl;
      uiState.photoBase64 = base64;
      uiState.photoMime = mimeType;
      ctx.rerender();
    } catch (err) {
      ctx.toast(err.message, 'error');
    }
  };
  container.querySelector('#ai-photo-camera')?.addEventListener('change', handlePhotoFile);
  container.querySelector('#ai-photo-gallery')?.addEventListener('change', handlePhotoFile);
  container.querySelector('#btn-run-ai-photo')?.addEventListener('click', async () => {
    if (!uiState.photoBase64) return;
    const hint = container.querySelector('#ai-photo-hint')?.value?.trim() || '';
    uiState.aiLoading = true;
    ctx.rerender();
    try {
      const res = await analyzeFoodPhoto(store.getGeminiApiKey(), uiState.photoBase64, uiState.photoMime, hint);
      uiState.aiDraft = { ...res, source: 'ai_photo' };
    } catch (err) {
      ctx.toast(err.message, 'error');
    } finally {
      uiState.aiLoading = false;
      ctx.rerender();
    }
  });

  // AI Draft Editing & Save
  container.querySelectorAll('[data-ai-field]').forEach((inp) => {
    inp.addEventListener('change', (e) => {
      const idx = Number(inp.dataset.aiIdx);
      const field = inp.dataset.aiField;
      if (!uiState.aiDraft?.items?.[idx]) return;
      uiState.aiDraft.items[idx][field] = field === 'name' ? e.target.value : (parseDecimalDE(e.target.value) || 0);
    });
  });
  container.querySelector('#btn-discard-ai')?.addEventListener('click', () => {
    uiState.aiDraft = null;
    ctx.rerender();
  });
  container.querySelector('#btn-save-ai-draft')?.addEventListener('click', () => {
    if (!uiState.aiDraft?.items?.length) return;
    for (const item of uiState.aiDraft.items) {
      store.addFoodLog({
        date: dateStr,
        mealType: uiState.mealType,
        name: item.name,
        portionLabel: item.portionLabel || '',
        grams: Number(item.grams) || 100,
        calories: Number(item.calories) || 0,
        protein: Number(item.protein) || 0,
        carbs: Number(item.carbs) || 0,
        fat: Number(item.fat) || 0,
        fiber: Number(item.fiber) || 0,
        micros: item.micros || {},
        source: uiState.aiDraft.source || 'ai_text'
      });
    }
    ctx.toast(`${uiState.aiDraft.items.length} Komponente(n) gespeichert!`, 'success');
    uiState.aiDraft = null;
    ctx.rerender();
  });

  // Delete log item
  container.querySelectorAll('[data-del-food]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.deleteFoodLog(btn.dataset.delFood);
      ctx.toast('Eintrag gelöscht');
    });
  });
}

async function handleBarcodeLookup(code, ctx) {
  uiState.barcodeLoading = true;
  ctx.rerender();
  try {
    const product = await lookupBarcode(code);
    uiState.selectedFood = {
      name: product.name,
      brand: product.brand,
      barcode: product.barcode,
      defaultPortionLabel: product.servingSize || `${product.servingGrams || 100}g`,
      defaultPortionGrams: product.servingGrams || 100,
      per100g: product.per100g
    };
    uiState.grams = product.servingGrams || 100;
    ctx.toast(`Produkt gefunden: ${product.name}`, 'success');
  } catch (err) {
    ctx.toast(err.message, 'error');
  } finally {
    uiState.barcodeLoading = false;
    ctx.rerender();
  }
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
