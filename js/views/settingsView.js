// Eagle Gym — Einstellungen (Profil & Ziel-Rechner, Firebase Google Cloud Sync, Gemini API-Key, Supplements & Backup)

import { store } from '../store.js';
import { calculateRecommendedTargets, computeWeightStats, formatDE } from '../utils/calculations.js';

function parseFirebaseConfigSnippet(raw) {
  const txt = String(raw || '').trim();
  if (!txt) throw new Error('Bitte deine Firebase-Konfiguration einfügen.');
  // Erlaubt sowohl reines JSON als auch den JS-Snippet direkt aus der Firebase Console (`const firebaseConfig = { apiKey: "..." };`)
  const start = txt.indexOf('{');
  const end = txt.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('Kein Konfigurations-Objekt `{ ... }` gefunden.');
  let objStr = txt.slice(start, end + 1);
  // Falls JS-Keys ohne Anführungszeichen vorkommen, sauber in JSON verwandeln
  objStr = objStr
    .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
    .replace(/'/g, '"')
    .replace(/,\s*}/g, '}');
  return JSON.parse(objStr);
}

export function renderSettingsView(container, ctx) {
  const { state } = store;
  const p = state.profile;
  const fb = state.firebase;
  const existingFbCfg = store.getFirebaseConfig();
  const geminiKey = store.getGeminiApiKey();
  const weightStats = computeWeightStats(state.healthLogs);
  const currentWeight = weightStats.latest?.weightKg || 78;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Profil, Cloud & KI</div>
        <h1 class="page-title">Einstellungen</h1>
        <p class="page-subtitle">Personalisiere deine Muskelaufbau-Ziele, verbinde deine private Firebase-Cloud (Google-Login) und richte optional Gemini ein.</p>
      </div>
    </div>

    <div class="stack-lg">
      <!-- 1. PRIVATE CLOUD SYNC (FIREBASE + GOOGLE LOGIN) -->
      <section class="card stack-md" style="border-color: ${fb.status === 'synced' ? 'rgba(34,197,94,0.4)' : 'var(--gold-border)'};">
        <div class="row-between" style="flex-wrap:wrap; gap:10px;">
          <div>
            <h2 class="card-title"><i data-lucide="cloud"></i> Private Cloud-Synchronisation (Firebase & Google-Login)</h2>
            <p style="font-size:13px; color:var(--text-muted); margin:3px 0 0;">
              Synchronisiert deine Daten privat und verschlüsselt zwischen Handy & PC über dein eigenes Google-Konto.
            </p>
          </div>
          <span class="badge ${fb.status === 'synced' ? 'badge-emerald' : fb.status === 'error' ? 'badge-coral' : 'badge-gold'}">
            ${fb.status === 'synced' ? 'Verbunden & Live-Sync' : fb.status === 'signed_out' ? 'Bereit zum Login' : fb.status === 'error' ? 'Fehler' : 'Lokal (noch nicht verbunden)'}
          </span>
        </div>

        ${fb.status === 'synced' && fb.user ? `
          <div class="stat-tile row-between" style="flex-wrap:wrap; gap:12px;">
            <div class="row">
              ${fb.user.photoURL ? `<img src="${fb.user.photoURL}" alt="" style="width:38px;height:38px;border-radius:50%;" />` : ''}
              <div>
                <div style="font-weight:700;">${escapeHtml(fb.user.displayName || 'Angemeldet')}</div>
                <div style="font-size:12.5px; color:var(--text-muted);">${escapeHtml(fb.user.email || '')}</div>
              </div>
            </div>
            <div class="row-wrap">
              <button class="btn btn-secondary btn-sm" id="btn-fb-push-local"><i data-lucide="upload-cloud"></i> Lokale Daten hochladen</button>
              <button class="btn btn-ghost btn-sm" id="btn-fb-signout">Abmelden</button>
            </div>
          </div>
        ` : fb.configured ? `
          <div class="row-wrap">
            <button class="btn btn-primary" id="btn-fb-signin"><i data-lucide="log-in"></i> Mit Google anmelden</button>
            <button class="btn btn-ghost btn-sm" id="btn-fb-reset">Konfiguration ändern</button>
          </div>
          ${fb.error ? `<div style="font-size:12.5px; color:var(--rose);">${escapeHtml(fb.error)}</div>` : ''}
        ` : `
          <div class="stack-sm">
            <div style="font-size:13px; color:var(--text-muted); line-height:1.55;">
              <strong>So verbindest du deine private Google-Cloud (ca. 3 Minuten, 100 % kostenlos):</strong><br/>
              1. Öffne <a href="https://console.firebase.google.com/" target="_blank" rel="noopener" style="color:var(--gold);">console.firebase.google.com</a> → Projekt erstellen (z. B. <em>eagle-gym</em>).<br/>
              2. Aktiviere <strong>Authentication → Google</strong> und <strong>Firestore Database</strong> (Regeln aus <code>firestore.rules</code> einfügen).<br/>
              3. Unter <em>Projekteinstellungen → Web-App hinzufügen</em> das <code>firebaseConfig</code>-Objekt kopieren und hier einfügen:
            </div>
            <textarea id="fb-config-input" class="textarea mono" style="font-size:12.5px;" placeholder='const firebaseConfig = { apiKey: "...", authDomain: "...", projectId: "...", appId: "..." };'>${existingFbCfg ? JSON.stringify(existingFbCfg, null, 2) : ''}</textarea>
            <div class="row">
              <button class="btn btn-primary btn-sm" id="btn-fb-save-cfg"><i data-lucide="save"></i> Firebase verbinden</button>
            </div>
          </div>
        `}
      </section>

      <!-- 2. GEMINI API-KEY (FREITEXT, FOTO-KI & DEZENTER COACH) -->
      <section class="card stack-md">
        <div class="row-between" style="flex-wrap:wrap; gap:8px;">
          <div>
            <h2 class="card-title"><i data-lucide="sparkles"></i> Gemini KI-Setup (Foto-Schätzung, Freitext & Coach)</h2>
            <p style="font-size:13px; color:var(--text-muted); margin:3px 0 0;">
              Kostenlosen Key in 30 Sekunden bei <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:var(--gold);">Google AI Studio</a> erstellen und hier einfügen.
            </p>
          </div>
          <span class="badge ${geminiKey ? 'badge-emerald' : 'badge-muted'}">${geminiKey ? 'KI aktiv' : 'Optional'}</span>
        </div>

        <div class="row" style="flex-wrap:wrap;">
          <input type="password" id="gemini-key-input" class="input mono" style="flex:1; min-width:220px;" value="${escapeHtml(geminiKey)}" placeholder="AIza..." />
          <button class="btn btn-primary btn-sm" id="btn-save-gemini">Speichern</button>
        </div>

        <label class="row" style="font-size:13px; color:var(--text-muted); cursor:pointer;">
          <input type="checkbox" id="gemini-sync-toggle" ${p.syncGeminiKey ? 'checked' : ''} />
          Key privat in meinem Firebase-Account mitsynchronisieren (damit Handy & PC ihn beide direkt haben; nur für deinen Account lesbar)
        </label>
      </section>

      <!-- 3. PERSÖNLICHES PROFIL & MUSKELAUFBAU-ZIELE -->
      <section class="card stack-md">
        <div class="row-between" style="flex-wrap:wrap; gap:10px;">
          <h2 class="card-title"><i data-lucide="user"></i> Profil & Tagesziele</h2>
          <button class="btn btn-secondary btn-sm" id="btn-auto-calc">
            <i data-lucide="calculator"></i> Ziele aus Profil berechnen (${formatDE(currentWeight, 1)} kg)
          </button>
        </div>

        <form id="profile-form" class="stack-md">
          <div class="grid-3" style="gap:12px;">
            <div class="field"><label>Name</label><input id="p-name" class="input" value="${escapeHtml(p.displayName)}" /></div>
            <div class="field"><label>Alter</label><input type="number" id="p-age" class="input mono" value="${p.age}" /></div>
            <div class="field"><label>Größe (cm)</label><input type="number" id="p-height" class="input mono" value="${p.heightCm}" /></div>
            <div class="field">
              <label>Geschlecht (für BMR & VO2max)</label>
              <select id="p-sex" class="select">
                <option value="male" ${p.sex === 'male' ? 'selected' : ''}>Männlich</option>
                <option value="female" ${p.sex === 'female' ? 'selected' : ''}>Weiblich</option>
                <option value="other" ${p.sex === 'other' ? 'selected' : ''}>Divers</option>
              </select>
            </div>
            <div class="field">
              <label>Aktivitätslevel</label>
              <select id="p-act" class="select">
                <option value="1.35" ${String(p.activityLevel) === '1.35' ? 'selected' : ''}>Wenig aktiv (Büro, 1–2× Sport)</option>
                <option value="1.55" ${String(p.activityLevel) === '1.55' ? 'selected' : ''}>Aktiv (3–5× Sport/Woche)</option>
                <option value="1.72" ${String(p.activityLevel) === '1.72' ? 'selected' : ''}>Sehr aktiv (6× Sport / körperliche Arbeit)</option>
              </select>
            </div>
            <div class="field">
              <label>Ziel</label>
              <select id="p-goal" class="select">
                <option value="muscle_gain" ${p.goal === 'muscle_gain' ? 'selected' : ''}>Muskelaufbau (Überschuss)</option>
                <option value="maintain" ${p.goal === 'maintain' ? 'selected' : ''}>Gewicht halten / Recomp</option>
                <option value="fat_loss" ${p.goal === 'fat_loss' ? 'selected' : ''}>Fettabbau (Defizit)</option>
              </select>
            </div>
          </div>

          <div class="divider" style="margin:4px 0;"></div>

          <div class="grid-3" style="gap:12px;">
            <div class="field"><label>Kalorienziel (kcal)</label><input type="number" id="p-kcal" class="input mono" value="${p.targetCalories}" /></div>
            <div class="field"><label>Proteinziel (g)</label><input type="number" id="p-prot" class="input mono" value="${p.targetProtein}" /></div>
            <div class="field"><label>Kohlenhydrate (g)</label><input type="number" id="p-carbs" class="input mono" value="${p.targetCarbs}" /></div>
            <div class="field"><label>Fett (g)</label><input type="number" id="p-fat" class="input mono" value="${p.targetFat}" /></div>
            <div class="field"><label>Überschuss (+kcal)</label><input type="number" id="p-surplus" class="input mono" value="${p.calorieSurplus}" /></div>
            <div class="field"><label>Wasserziel (ml)</label><input type="number" step="100" id="p-water" class="input mono" value="${p.targetWaterMl}" /></div>
          </div>

          <div class="field">
            <label>Meine Supplements (kommagetrennt)</label>
            <input id="p-supps" class="input" value="${escapeHtml((p.supplementsList || []).join(', '))}" />
          </div>

          <div class="row" style="justify-content:flex-end;">
            <button type="submit" class="btn btn-primary"><i data-lucide="save"></i> Profil & Ziele speichern</button>
          </div>
        </form>
      </section>

      <!-- 4. DARSTELLUNG & BACKUP -->
      <section class="card stack-md">
        <h2 class="card-title"><i data-lucide="database"></i> Darstellung & Datensicherung</h2>
        <div class="row-wrap">
          <button class="btn btn-secondary btn-sm" id="btn-set-theme">
            <i data-lucide="${p.theme === 'dark' ? 'sun' : 'moon'}"></i>
            Auf ${p.theme === 'dark' ? 'Hell-Modus' : 'Dark-Modus'} wechseln
          </button>
          <button class="btn btn-secondary btn-sm" id="btn-export-json"><i data-lucide="download"></i> Backup exportieren (JSON)</button>
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            <i data-lucide="upload"></i> Backup importieren
            <input type="file" id="import-json-input" accept=".json,application/json" class="hidden" />
          </label>
          <button class="btn btn-ghost btn-sm" id="btn-load-demo-settings"><i data-lucide="sparkles"></i> Demo-Daten laden</button>
        </div>
      </section>
    </div>
  `;

  // Firebase handlers
  container.querySelector('#btn-fb-save-cfg')?.addEventListener('click', async () => {
    try {
      const cfg = parseFirebaseConfigSnippet(container.querySelector('#fb-config-input').value);
      await store.saveFirebaseConfig(cfg);
      ctx.toast('Firebase verbunden! Melde dich jetzt mit Google an.', 'success');
    } catch (err) {
      ctx.toast(err.message, 'error');
    }
  });
  container.querySelector('#btn-fb-signin')?.addEventListener('click', async () => {
    try {
      await store.signInWithGoogle();
      ctx.toast('Erfolgreich mit Google angemeldet!', 'success');
    } catch (err) {
      ctx.toast(err.message || 'Anmeldung fehlgeschlagen', 'error');
    }
  });
  container.querySelector('#btn-fb-signout')?.addEventListener('click', async () => {
    await store.signOut();
    ctx.toast('Abgemeldet');
  });
  container.querySelector('#btn-fb-reset')?.addEventListener('click', () => {
    store.clearFirebaseConfig();
    ctx.toast('Firebase-Konfiguration zurückgesetzt');
  });
  container.querySelector('#btn-fb-push-local')?.addEventListener('click', async () => {
    try {
      const count = await store.syncLocalDataToCloud();
      ctx.toast(`${count} Einträge in deine private Cloud übertragen!`, 'success');
    } catch (err) {
      ctx.toast(err.message, 'error');
    }
  });

  // Gemini Key
  container.querySelector('#btn-save-gemini')?.addEventListener('click', () => {
    const key = container.querySelector('#gemini-key-input').value.trim();
    const sync = container.querySelector('#gemini-sync-toggle').checked;
    store.setGeminiApiKey(key, sync);
    ctx.toast(key ? 'Gemini API-Key gespeichert!' : 'Gemini API-Key entfernt.', 'success');
  });

  // Auto-calculate targets
  container.querySelector('#btn-auto-calc')?.addEventListener('click', () => {
    const draft = {
      age: Number(container.querySelector('#p-age').value) || 26,
      heightCm: Number(container.querySelector('#p-height').value) || 180,
      sex: container.querySelector('#p-sex').value,
      activityLevel: Number(container.querySelector('#p-act').value) || 1.55,
      goal: container.querySelector('#p-goal').value,
      calorieSurplus: Number(container.querySelector('#p-surplus').value) || 250
    };
    const rec = calculateRecommendedTargets(draft, currentWeight);
    container.querySelector('#p-kcal').value = rec.targetCalories;
    container.querySelector('#p-prot').value = rec.targetProtein;
    container.querySelector('#p-carbs').value = rec.targetCarbs;
    container.querySelector('#p-fat').value = rec.targetFat;
    container.querySelector('#p-water').value = rec.targetWaterMl;
    ctx.toast(`Berechnet: ${rec.targetCalories} kcal · ${rec.targetProtein}g Protein (Grundumsatz ${rec.bmr} kcal)`, 'success');
  });

  // Save profile
  container.querySelector('#profile-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const supps = container.querySelector('#p-supps').value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    store.updateProfile({
      displayName: container.querySelector('#p-name').value.trim() || 'Athlet',
      age: Number(container.querySelector('#p-age').value) || 26,
      heightCm: Number(container.querySelector('#p-height').value) || 180,
      sex: container.querySelector('#p-sex').value,
      activityLevel: container.querySelector('#p-act').value,
      goal: container.querySelector('#p-goal').value,
      calorieSurplus: Number(container.querySelector('#p-surplus').value) || 250,
      targetCalories: Number(container.querySelector('#p-kcal').value) || 2800,
      targetProtein: Number(container.querySelector('#p-prot').value) || 160,
      targetCarbs: Number(container.querySelector('#p-carbs').value) || 330,
      targetFat: Number(container.querySelector('#p-fat').value) || 85,
      targetWaterMl: Number(container.querySelector('#p-water').value) || 3000,
      supplementsList: supps
    });
    ctx.toast('Profil & Ziele gespeichert!', 'success');
  });

  // Theme & Backup
  container.querySelector('#btn-set-theme')?.addEventListener('click', () => ctx.toggleTheme());
  container.querySelector('#btn-export-json')?.addEventListener('click', () => {
    const blob = new Blob([store.exportAllData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eagle-gym-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    ctx.toast('Backup heruntergeladen!', 'success');
  });
  container.querySelector('#import-json-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        store.importAllData(reader.result);
        ctx.toast('Backup erfolgreich importiert!', 'success');
      } catch (err) {
        ctx.toast(err.message, 'error');
      }
    };
    reader.readAsText(file);
  });
  container.querySelector('#btn-load-demo-settings')?.addEventListener('click', () => {
    store.loadSampleDemoData();
    ctx.toast('Demo-Daten geladen!', 'success');
  });
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
