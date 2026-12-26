// Eagle Gym — Zentrale Definitionen, Nährstoff-Profil, Lebensmittel-Basis, Trainingsvorlagen & Cardio-METs

export const MICRO_DEFINITIONS = [
  { key: 'vitaminD', label: 'Vitamin D', unit: 'µg', target: 20, color: '#F5A623', tip: 'Sonne, Lachs, Eier oder Supplement (v. a. Okt–Apr).' },
  { key: 'vitaminB12', label: 'Vitamin B12', unit: 'µg', target: 4.0, color: '#A855F7', tip: 'Wichtig für Nerven & Blutbildung (Fleisch, Fisch, Milch, Eier).' },
  { key: 'vitaminC', label: 'Vitamin C', unit: 'mg', target: 110, color: '#FB923C', tip: 'Immunsystem & Kollagen (Paprika, Beeren, Zitrus, Brokkoli).' },
  { key: 'iron', label: 'Eisen', unit: 'mg', target: 12, color: '#EF4444', tip: 'Sauerstofftransport & Ausdauer (Hafer, Linsen, Rind, Kürbiskerne).' },
  { key: 'magnesium', label: 'Magnesium', unit: 'mg', target: 350, color: '#22C55E', tip: 'Muskelregeneration & Schlaf (Nüsse, Vollkorn, Kakao, Bananen).' },
  { key: 'zinc', label: 'Zink', unit: 'mg', target: 14, color: '#38BDF8', tip: 'Testosteron, Immunsystem & Proteinsynthese (Hafer, Käse, Rind, Kerne).' },
  { key: 'calcium', label: 'Kalzium', unit: 'mg', target: 1000, color: '#E2E8F0', tip: 'Knochen & Muskelkontraktion (Quark, Milch, Käse, Mineralwasser, Brokkoli).' },
  { key: 'potassium', label: 'Kalium', unit: 'mg', target: 4000, color: '#14B8A6', tip: 'Blutdruck & Elektrolyte (Kartoffeln, Banane, Spinat, Linsen).' },
  { key: 'sodium', label: 'Natrium', unit: 'mg', target: 2000, maxWarn: 2800, color: '#94A3B8', tip: 'Elektrolyt-Balance beim Schwitzen, moderat halten.' },
  { key: 'omega3', label: 'Omega-3', unit: 'g', target: 2.0, color: '#0EA5E9', tip: 'Entzündungshemmend & Herzgesundheit (Lachs, Leinöl, Walnüsse, Algenöl).' }
];

export const DEFAULT_PROFILE = {
  displayName: 'Athlet',
  age: 26,
  heightCm: 180,
  sex: 'male', // 'male' | 'female' | 'other'
  activityLevel: 1.55, // 1.2 - 1.9
  goal: 'muscle_gain', // 'muscle_gain' | 'maintain' | 'fat_loss'
  calorieSurplus: 250,
  targetCalories: 2850,
  targetProtein: 165,
  targetCarbs: 340,
  targetFat: 85,
  targetFiber: 32,
  targetWaterMl: 3000,
  theme: 'dark',
  supplementsList: ['Kreatin (5g)', 'Vitamin D3 + K2', 'Omega-3', 'Magnesium'],
  syncGeminiKey: false,
  profileCompleted: false
};

export const MEAL_TYPES = [
  { id: 'breakfast', label: 'Frühstück', icon: 'sunrise' },
  { id: 'lunch', label: 'Mittagessen', icon: 'sun' },
  { id: 'dinner', label: 'Abendessen', icon: 'moon' },
  { id: 'snack', label: 'Snack / Shake', icon: 'zap' }
];

export const PORTION_PRESETS = [
  { label: '1 Handvoll (~60g)', grams: 60 },
  { label: '1 kleine Portion (~120g)', grams: 120 },
  { label: '1 mittlere Portion (~200g)', grams: 200 },
  { label: '1 große Portion (~300g)', grams: 300 },
  { label: '1 Esslöffel (~15g)', grams: 15 },
  { label: '1 Scoop / Löffel (~30g)', grams: 30 },
  { label: '1 Stück (~100g)', grams: 100 }
];

// Kuratierte deutsche Basis-Lebensmittel (pro 100g) inkl. realistischer Mikronährstoffe & Haushaltsportionen
export const BUILTIN_FOODS = [
  {
    id: 'builtin-spaetzle',
    name: 'Spätzle (gekocht)',
    category: 'Beilagen',
    defaultPortionLabel: '1 Handvoll (ca. 75g)',
    defaultPortionGrams: 75,
    per100g: { calories: 145, protein: 5.2, carbs: 26.8, fat: 1.8, fiber: 1.3, micros: { vitaminD: 0.3, vitaminB12: 0.2, vitaminC: 0, iron: 0.8, magnesium: 18, zinc: 0.6, calcium: 20, potassium: 85, sodium: 220, omega3: 0.05 } }
  },
  {
    id: 'builtin-haehnchen',
    name: 'Hähnchenbrustfilet (gegart)',
    category: 'Protein',
    defaultPortionLabel: '1 Filet (ca. 160g)',
    defaultPortionGrams: 160,
    per100g: { calories: 165, protein: 31.0, carbs: 0, fat: 3.6, fiber: 0, micros: { vitaminD: 0.2, vitaminB12: 0.4, vitaminC: 0, iron: 1.0, magnesium: 29, zinc: 1.0, calcium: 15, potassium: 256, sodium: 74, omega3: 0.07 } }
  },
  {
    id: 'builtin-magerquark',
    name: 'Magerquark',
    category: 'Protein',
    defaultPortionLabel: '1/2 Packung (250g)',
    defaultPortionGrams: 250,
    per100g: { calories: 67, protein: 12.0, carbs: 4.1, fat: 0.3, fiber: 0, micros: { vitaminD: 0.05, vitaminB12: 0.8, vitaminC: 0, iron: 0.2, magnesium: 11, zinc: 0.5, calcium: 92, potassium: 120, sodium: 40, omega3: 0.01 } }
  },
  {
    id: 'builtin-haferflocken',
    name: 'Haferflocken (zart)',
    category: 'Kohlenhydrate',
    defaultPortionLabel: '1 Schüssel (80g)',
    defaultPortionGrams: 80,
    per100g: { calories: 372, protein: 13.5, carbs: 58.7, fat: 7.0, fiber: 10.0, micros: { vitaminD: 0, vitaminB12: 0, vitaminC: 0, iron: 4.6, magnesium: 139, zinc: 3.6, calcium: 54, potassium: 397, sodium: 7, omega3: 0.11 } }
  },
  {
    id: 'builtin-whey',
    name: 'Whey Protein Pulver',
    category: 'Protein',
    defaultPortionLabel: '1 Scoop (30g)',
    defaultPortionGrams: 30,
    per100g: { calories: 385, protein: 78.0, carbs: 6.5, fat: 5.0, fiber: 1.0, micros: { vitaminD: 0, vitaminB12: 1.5, vitaminC: 0, iron: 0.8, magnesium: 60, zinc: 1.5, calcium: 480, potassium: 520, sodium: 250, omega3: 0.05 } }
  },
  {
    id: 'builtin-reis-gekocht',
    name: 'Basmatireis (gekocht)',
    category: 'Beilagen',
    defaultPortionLabel: '1 Portion (200g)',
    defaultPortionGrams: 200,
    per100g: { calories: 130, protein: 2.7, carbs: 28.0, fat: 0.3, fiber: 0.4, micros: { vitaminD: 0, vitaminB12: 0, vitaminC: 0, iron: 0.4, magnesium: 12, zinc: 0.5, calcium: 10, potassium: 35, sodium: 1, omega3: 0.01 } }
  },
  {
    id: 'builtin-eier',
    name: 'Hühnerei (Größe M/L)',
    category: 'Protein',
    defaultPortionLabel: '3 Eier (180g)',
    defaultPortionGrams: 180,
    per100g: { calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, fiber: 0, micros: { vitaminD: 2.9, vitaminB12: 1.9, vitaminC: 0, iron: 1.8, magnesium: 12, zinc: 1.3, calcium: 56, potassium: 138, sodium: 142, omega3: 0.14 } }
  },
  {
    id: 'builtin-lachs',
    name: 'Lachsfilet (gegart)',
    category: 'Protein & Fette',
    defaultPortionLabel: '1 Filet (150g)',
    defaultPortionGrams: 150,
    per100g: { calories: 206, protein: 22.1, carbs: 0, fat: 12.4, fiber: 0, micros: { vitaminD: 13.1, vitaminB12: 3.2, vitaminC: 0, iron: 0.5, magnesium: 30, zinc: 0.6, calcium: 13, potassium: 384, sodium: 59, omega3: 2.2 } }
  },
  {
    id: 'builtin-banane',
    name: 'Banane',
    category: 'Obst',
    defaultPortionLabel: '1 Stück (120g)',
    defaultPortionGrams: 120,
    per100g: { calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3, fiber: 2.6, micros: { vitaminD: 0, vitaminB12: 0, vitaminC: 8.7, iron: 0.3, magnesium: 27, zinc: 0.2, calcium: 5, potassium: 358, sodium: 1, omega3: 0.03 } }
  },
  {
    id: 'builtin-brokkoli',
    name: 'Brokkoli (gedämpft)',
    category: 'Gemüse',
    defaultPortionLabel: '1 Portion (150g)',
    defaultPortionGrams: 150,
    per100g: { calories: 35, protein: 2.4, carbs: 7.2, fat: 0.4, fiber: 3.3, micros: { vitaminD: 0, vitaminB12: 0, vitaminC: 65, iron: 0.7, magnesium: 21, zinc: 0.4, calcium: 40, potassium: 293, sodium: 41, omega3: 0.1 } }
  },
  {
    id: 'builtin-vollkornbrot',
    name: 'Vollkornbrot',
    category: 'Kohlenhydrate',
    defaultPortionLabel: '2 Scheiben (100g)',
    defaultPortionGrams: 100,
    per100g: { calories: 215, protein: 7.8, carbs: 39.5, fat: 1.5, fiber: 7.4, micros: { vitaminD: 0, vitaminB12: 0, vitaminC: 0, iron: 2.2, magnesium: 58, zinc: 1.5, calcium: 35, potassium: 225, sodium: 440, omega3: 0.05 } }
  },
  {
    id: 'builtin-walnuesse',
    name: 'Walnüsse',
    category: 'Gesunde Fette',
    defaultPortionLabel: '1 Handvoll (30g)',
    defaultPortionGrams: 30,
    per100g: { calories: 654, protein: 15.2, carbs: 13.7, fat: 65.2, fiber: 6.7, micros: { vitaminD: 0, vitaminB12: 0, vitaminC: 1.3, iron: 2.9, magnesium: 158, zinc: 3.1, calcium: 98, potassium: 441, sodium: 2, omega3: 9.0 } }
  },
  {
    id: 'builtin-skyr',
    name: 'Skyr Natur',
    category: 'Protein',
    defaultPortionLabel: '1 Becher (150g)',
    defaultPortionGrams: 150,
    per100g: { calories: 63, protein: 11.0, carbs: 4.0, fat: 0.2, fiber: 0, micros: { vitaminD: 0.05, vitaminB12: 0.7, vitaminC: 0, iron: 0.1, magnesium: 12, zinc: 0.5, calcium: 115, potassium: 145, sodium: 42, omega3: 0.01 } }
  },
  {
    id: 'builtin-kartoffeln',
    name: 'Kartoffeln (gekocht)',
    category: 'Beilagen',
    defaultPortionLabel: '1 Portion (250g)',
    defaultPortionGrams: 250,
    per100g: { calories: 77, protein: 2.0, carbs: 17.0, fat: 0.1, fiber: 2.2, micros: { vitaminD: 0, vitaminB12: 0, vitaminC: 13, iron: 0.8, magnesium: 23, zinc: 0.3, calcium: 12, potassium: 421, sodium: 6, omega3: 0.01 } }
  },
  {
    id: 'builtin-rinderhack',
    name: 'Rinderhackfleisch mager (gebraten)',
    category: 'Protein',
    defaultPortionLabel: '1 Portion (150g)',
    defaultPortionGrams: 150,
    per100g: { calories: 196, protein: 26.5, carbs: 0, fat: 9.5, fiber: 0, micros: { vitaminD: 0.2, vitaminB12: 2.6, vitaminC: 0, iron: 2.7, magnesium: 23, zinc: 6.2, calcium: 14, potassium: 340, sodium: 72, omega3: 0.06 } }
  },
  {
    id: 'builtin-paprika',
    name: 'Paprika (rot)',
    category: 'Gemüse',
    defaultPortionLabel: '1 Stück (150g)',
    defaultPortionGrams: 150,
    per100g: { calories: 31, protein: 1.0, carbs: 6.0, fat: 0.3, fiber: 2.1, micros: { vitaminD: 0, vitaminB12: 0, vitaminC: 128, iron: 0.4, magnesium: 12, zinc: 0.3, calcium: 7, potassium: 211, sodium: 4, omega3: 0.04 } }
  }
];

export const DEFAULT_EXERCISES = [
  'Bankdrücken (Langhantel)', 'Schrägbankdrücken (Kurzhantel)', 'Schulterdrücken', 'Seitheben', 'Dips', 'Trizepsdrücken am Kabel',
  'Klimmzüge', 'Latzug', 'Langhantelrudern', 'Kabelrudern', 'Face Pulls', 'Bizeps Curls', 'Hammer Curls',
  'Kniebeugen (Langhantel)', 'Beinpresse', 'Rumänisches Kreuzheben', 'Beinstrecker', 'Beinbeuger', 'Wadenheben',
  'Kreuzheben', 'Ausfallschritte', 'Plank', 'Hanging Leg Raises'
];

export const DEFAULT_WORKOUT_TEMPLATES = [
  {
    id: 'tpl-push',
    name: 'Push (Brust, Schulter, Trizeps)',
    color: '#F5A623',
    exercises: [
      { name: 'Bankdrücken (Langhantel)', defaultSets: 4, targetReps: '6-8' },
      { name: 'Schrägbankdrücken (Kurzhantel)', defaultSets: 3, targetReps: '8-10' },
      { name: 'Schulterdrücken', defaultSets: 3, targetReps: '8-10' },
      { name: 'Seitheben', defaultSets: 4, targetReps: '12-15' },
      { name: 'Trizepsdrücken am Kabel', defaultSets: 3, targetReps: '10-12' }
    ]
  },
  {
    id: 'tpl-pull',
    name: 'Pull (Rücken, Bizeps)',
    color: '#38BDF8',
    exercises: [
      { name: 'Klimmzüge', defaultSets: 4, targetReps: '6-10' },
      { name: 'Langhantelrudern', defaultSets: 4, targetReps: '8-10' },
      { name: 'Kabelrudern', defaultSets: 3, targetReps: '10-12' },
      { name: 'Face Pulls', defaultSets: 3, targetReps: '15' },
      { name: 'Bizeps Curls', defaultSets: 3, targetReps: '10-12' }
    ]
  },
  {
    id: 'tpl-legs',
    name: 'Beine & Core',
    color: '#22C55E',
    exercises: [
      { name: 'Kniebeugen (Langhantel)', defaultSets: 4, targetReps: '6-8' },
      { name: 'Rumänisches Kreuzheben', defaultSets: 3, targetReps: '8-10' },
      { name: 'Beinpresse', defaultSets: 3, targetReps: '10-12' },
      { name: 'Beinbeuger', defaultSets: 3, targetReps: '10-12' },
      { name: 'Wadenheben', defaultSets: 4, targetReps: '12-15' }
    ]
  },
  {
    id: 'tpl-fullbody',
    name: 'Ganzkörper Kraft',
    color: '#F97316',
    exercises: [
      { name: 'Kniebeugen (Langhantel)', defaultSets: 3, targetReps: '6-8' },
      { name: 'Bankdrücken (Langhantel)', defaultSets: 3, targetReps: '6-8' },
      { name: 'Langhantelrudern', defaultSets: 3, targetReps: '8-10' },
      { name: 'Schulterdrücken', defaultSets: 3, targetReps: '8-10' },
      { name: 'Rumänisches Kreuzheben', defaultSets: 3, targetReps: '8-10' }
    ]
  }
];

export const CARDIO_SPORTS = [
  { id: 'running', label: 'Joggen / Laufen', unit: 'min/km', hasPace: true, baseMet: 9.8 },
  { id: 'cycling', label: 'Radfahren', unit: 'km/h', hasPace: true, baseMet: 7.5 },
  { id: 'walking', label: 'Schnelles Gehen / Wandern', unit: 'min/km', hasPace: true, baseMet: 4.5 },
  { id: 'swimming', label: 'Schwimmen', unit: 'min/100m', hasPace: false, baseMet: 8.0 },
  { id: 'rowing', label: 'Rudern', unit: 'min/500m', hasPace: false, baseMet: 8.5 },
  { id: 'hiit', label: 'HIIT / Intervall', unit: '', hasPace: false, baseMet: 10.5 }
];
