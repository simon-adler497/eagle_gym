// Eagle Gym — Gemini API Client (Freitext-Mahlzeiten, Foto-Schätzung & dezenter KI-Gesundheits-Coach)

import { MICRO_DEFINITIONS } from '../types.js';
import { aggregateNutritionForDate, computeWeightStats, evaluateVO2max, getTodayStr } from '../utils/calculations.js';

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-2.5-flash'];

function buildEndpoint(apiKey, model) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

async function callGemini(apiKey, payload) {
  if (!apiKey) {
    throw new Error('Kein Gemini API-Key hinterlegt. Du kannst ihn kostenlos unter Einstellungen → KI-Setup eintragen.');
  }

  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    const res = await fetch(buildEndpoint(apiKey, model), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
      if (!text) throw new Error('Leere Antwort von Gemini erhalten.');
      return text;
    }

    const msg = data?.error?.message || `Gemini API Fehler (${res.status})`;
    lastErr = new Error(msg);
    // Nur bei Modell-nicht-verfügbar / 404 auf das nächste Modell zurückfallen
    if (res.status !== 404 && !/no longer available|not found/i.test(msg)) {
      throw lastErr;
    }
  }
  throw lastErr || new Error('Gemini API nicht erreichbar.');
}

const NUTRITION_JSON_SCHEMA_PROMPT = `
Antworte AUSSCHLIESSLICH als valides JSON-Objekt ohne Markdown-Codeblöcke in genau diesem Format:
{
  "summary": "Kurze deutsche Beschreibung der geschätzten Mahlzeit",
  "confidence": "hoch" | "mittel" | "niedrig",
  "items": [
    {
      "name": "Lebensmittelname (Deutsch)",
      "portionLabel": "z.B. 1 Handvoll (ca. 75g)",
      "grams": 75,
      "calories": 110,
      "protein": 4.0,
      "carbs": 20.0,
      "fat": 1.4,
      "fiber": 1.0,
      "micros": {
        "vitaminD": 0.2,
        "vitaminB12": 0.2,
        "vitaminC": 0,
        "iron": 0.6,
        "magnesium": 14,
        "zinc": 0.5,
        "calcium": 15,
        "potassium": 65,
        "sodium": 165,
        "omega3": 0.04
      }
    }
  ]
}
Einheiten für micros: vitaminD (µg), vitaminB12 (µg), vitaminC (mg), iron (mg), magnesium (mg), zinc (mg), calcium (mg), potassium (mg), sodium (mg), omega3 (g).
Schätze realistisch für deutsche Portionen und Standard-Nährwerte (BLS / USDA). Alle Zahlen als positive Numbers.
`;

function parseJsonResponse(rawText) {
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('KI-Antwort konnte nicht als JSON gelesen werden.');
  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function analyzeFoodText(apiKey, description) {
  const text = await callGemini(apiKey, {
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Du bist ein präziser deutscher Ernährungs- & Sportwissenschafts-Assistent in der App "Eagle Gym".
Zerlege folgende Essensbeschreibung in einzelne Lebensmittel mit realistischer Gramm-Schätzung (auch bei Angaben wie "eine Handvoll Spätzle", "2 Scheiben Brot", "ein großer Teller"), Makros und den 10 Mikronährstoffen.
Eingabe: "${description}"
${NUTRITION_JSON_SCHEMA_PROMPT}`
          }
        ]
      }
    ],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
  });
  return parseJsonResponse(text);
}

export async function analyzeFoodPhoto(apiKey, base64Data, mimeType = 'image/jpeg', userHint = '') {
  const text = await callGemini(apiKey, {
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Du bist ein präziser deutscher Ernährungs- & Sportwissenschafts-Assistent in der App "Eagle Gym".
Analysiere das Foto dieser Mahlzeit. Identifiziere alle sichtbaren Lebensmittel/Komponenten (inkl. Soßen/Öl falls erkennbar), schätze realistische Grammzahlen, Makros und die 10 Mikronährstoffe.
${userHint ? `Zusätzlicher Hinweis des Nutzers: "${userHint}"` : ''}
${NUTRITION_JSON_SCHEMA_PROMPT}`
          },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Data
            }
          }
        ]
      }
    ],
    generationConfig: { temperature: 0.25, responseMimeType: 'application/json' }
  });
  return parseJsonResponse(text);
}

// Kompaktes Daten-Briefing der letzten 7 Tage für den dezenten KI-Gesundheitscheck
export function buildHealthContextSummary(state) {
  const today = getTodayStr();
  const p = state.profile;
  const weightStats = computeWeightStats(state.healthLogs);

  // Letzte 7 Tage Makros & Mikros
  const last7Dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7Dates.push(getTodayStr(d));
  }

  let trackedDays = 0;
  let sumKcal = 0, sumProt = 0, sumFiber = 0;
  const microSums = {};
  for (const m of MICRO_DEFINITIONS) microSums[m.key] = 0;

  for (const ds of last7Dates) {
    const { dayLogs, totals } = aggregateNutritionForDate(state.foodLogs, ds);
    if (dayLogs.length > 0) {
      trackedDays++;
      sumKcal += totals.calories;
      sumProt += totals.protein;
      sumFiber += totals.fiber;
      for (const m of MICRO_DEFINITIONS) microSums[m.key] += totals.micros[m.key] || 0;
    }
  }

  const recentWorkouts = (state.workouts || []).filter((w) => last7Dates.includes(w.date));
  const recentHealth = last7Dates.map((d) => state.healthLogs[d]).filter(Boolean);
  const sleepEntries = recentHealth.filter((h) => Number(h.sleepHours) > 0);
  const avgSleep = sleepEntries.length ? (sleepEntries.reduce((s, h) => s + Number(h.sleepHours), 0) / sleepEntries.length).toFixed(1) : 'k.A.';

  const latestVo2Entry = Object.values(state.healthLogs || {})
    .filter((h) => Number(h.vo2max) > 0)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const vo2Eval = latestVo2Entry ? evaluateVO2max(latestVo2Entry.vo2max, p.age, p.sex) : null;

  const lowMicros = trackedDays > 0
    ? MICRO_DEFINITIONS.filter((m) => (microSums[m.key] / trackedDays) < m.target * 0.65).map((m) => m.label)
    : [];

  return `
NUTZER-KONTEXT (Stand ${today}):
- Name: ${p.displayName}, Alter: ${p.age}, Größe: ${p.heightCm} cm, Ziel: ${p.goal === 'muscle_gain' ? 'Muskelaufbau (+' + p.calorieSurplus + ' kcal)' : p.goal}
- Tagesziele: ${p.targetCalories} kcal | ${p.targetProtein}g Protein | ${p.targetCarbs}g Carbs | ${p.targetFat}g Fett
- Gewicht: Aktuell ${weightStats.latest ? weightStats.latest.weightKg + ' kg' : 'noch nicht eingetragen'}, 7-Tage-Schnitt: ${weightStats.avg7 ?? 'k.A.'} kg, Wochen-Trend: ${weightStats.weeklyDelta !== null ? (weightStats.weeklyDelta > 0 ? '+' : '') + weightStats.weeklyDelta + ' kg' : 'k.A.'}
- Ernährung (letzte 7 Tage, ${trackedDays} Tage getrackt): Ø ${trackedDays ? Math.round(sumKcal / trackedDays) : 0} kcal/Tag, Ø ${trackedDays ? Math.round(sumProt / trackedDays) : 0}g Protein/Tag, Ø ${trackedDays ? Math.round(sumFiber / trackedDays) : 0}g Ballaststoffe. Auffällig niedrige Mikros: ${lowMicros.length ? lowMicros.join(', ') : 'keine / zu wenig Daten'}
- Workouts (letzte 7 Tage): ${recentWorkouts.length} Einheiten (${recentWorkouts.map((w) => `${w.date}: ${w.title} (${w.type}, ${w.durationMin} Min)`).join('; ') || 'keine'})
- Schlaf Ø: ${avgSleep} h | VO2max: ${vo2Eval ? `${vo2Eval.value} (${vo2Eval.level})` : 'nicht eingetragen'}
`.trim();
}

export async function askAiHealthCoach(apiKey, state, userPrompt, history = []) {
  const context = buildHealthContextSummary(state);
  const systemInstruction = `Du bist der persönliche, ruhige und kompetente Fitness- & Gesundheitscoach in der App "Eagle Gym".
Du analysierst die echten Daten des Nutzers (Muskelaufbau, Makros, Mikronährstoffe, Kraft, Cardio, Schlaf, VO2max) und gibst präzise, motivierende, wissenschaftlich fundierte Tipps auf Deutsch.
Halte Antworten kompakt, klar strukturiert (kurze Bulletpoints, kein Roman) und nenne konkrete nächste Schritte. Stelle keine medizinischen Diagnosen.

${context}`;

  const contents = [
    ...history.slice(-8).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    })),
    { role: 'user', parts: [{ text: userPrompt }] }
  ];

  return callGemini(apiKey, {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: { temperature: 0.55 }
  });
}

// Hilfsfunktion: Bilddatei clientseitig verkleinern (schneller Upload + geringerer Verbrauch)
export function compressImageToBase64(file, maxDim = 1024) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Ungültiges Bildformat.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve({
          previewUrl: dataUrl,
          base64: dataUrl.split(',')[1],
          mimeType: 'image/jpeg'
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
