// Eagle Gym — Zentraler State Store mit LocalStorage + Firebase Auth & Cloud Firestore Real-Time Sync

import { DEFAULT_PROFILE, DEFAULT_WORKOUT_TEMPLATES } from './types.js';
import { DEFAULT_FIREBASE_CONFIG } from './firebase-config.js';
import { getTodayStr } from './utils/calculations.js';

const STORAGE_KEYS = {
  STATE: 'eagle_gym_state_v1',
  FIREBASE_CFG: 'eagle_gym_firebase_config_v1',
  GEMINI_KEY: 'eagle_gym_gemini_key_v1',
  ACTIVE_WORKOUT: 'eagle_gym_active_workout_v1'
};

const FIREBASE_CDN = 'https://www.gstatic.com/firebasejs/11.4.0';

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('LocalStorage Fehler:', err);
  }
}

class EagleStore {
  constructor() {
    const saved = loadJson(STORAGE_KEYS.STATE, null);
    this.state = {
      profile: { ...DEFAULT_PROFILE, ...(saved?.profile || {}) },
      foodLogs: Array.isArray(saved?.foodLogs) ? saved.foodLogs : [],
      customFoods: Array.isArray(saved?.customFoods) ? saved.customFoods : [],
      workouts: Array.isArray(saved?.workouts) ? saved.workouts : [],
      workoutTemplates:
        Array.isArray(saved?.workoutTemplates) && saved.workoutTemplates.length > 0
          ? saved.workoutTemplates
          : structuredClone(DEFAULT_WORKOUT_TEMPLATES),
      calendarPlan: saved?.calendarPlan || {
        workoutsPerWeek: 4,
        days: {
          '1': [{ id: 's_mo', title: 'Push (Brust, Schulter, Trizeps)', type: 'strength', templateId: 'tpl-push', time: '18:00' }],
          '3': [{ id: 's_mi', title: 'Pull (Rücken, Bizeps)', type: 'strength', templateId: 'tpl-pull', time: '18:00' }],
          '5': [{ id: 's_fr', title: 'Beine & Core', type: 'strength', templateId: 'tpl-legs', time: '18:00' }],
          '6': [{ id: 's_sa', title: 'Joggen Zone 2', type: 'cardio', templateId: '', time: '10:00' }]
        }
      },
      calendarEntries: Array.isArray(saved?.calendarEntries) ? saved.calendarEntries : [],
      healthLogs: saved?.healthLogs && typeof saved.healthLogs === 'object' ? saved.healthLogs : {},
      coachMessages: Array.isArray(saved?.coachMessages) ? saved.coachMessages : [],
      activeWorkout: loadJson(STORAGE_KEYS.ACTIVE_WORKOUT, null),
      selectedDate: getTodayStr(),
      firebase: {
        configured: false,
        status: 'local', // 'local' | 'connecting' | 'signed_out' | 'synced' | 'error'
        user: null,
        error: null
      }
    };

    this.listeners = new Set();
    this._fb = null; // { app, auth, db, mods }
    this._unsubs = [];
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    this._persistLocal();
    for (const fn of this.listeners) {
      try {
        fn(this.state);
      } catch (e) {
        console.error('Store listener error:', e);
      }
    }
  }

  _persistLocal() {
    saveJson(STORAGE_KEYS.STATE, {
      profile: this.state.profile,
      foodLogs: this.state.foodLogs,
      customFoods: this.state.customFoods,
      workouts: this.state.workouts,
      workoutTemplates: this.state.workoutTemplates,
      calendarPlan: this.state.calendarPlan,
      calendarEntries: this.state.calendarEntries,
      healthLogs: this.state.healthLogs,
      coachMessages: this.state.coachMessages.slice(-40)
    });
    saveJson(STORAGE_KEYS.ACTIVE_WORKOUT, this.state.activeWorkout);
  }

  // ---- Gemini API Key ----
  getGeminiApiKey() {
    return localStorage.getItem(STORAGE_KEYS.GEMINI_KEY) || this.state.profile.geminiApiKey || '';
  }

  setGeminiApiKey(key, syncToCloud = false) {
    const clean = (key || '').trim();
    if (clean) localStorage.setItem(STORAGE_KEYS.GEMINI_KEY, clean);
    else localStorage.removeItem(STORAGE_KEYS.GEMINI_KEY);

    this.updateProfile({
      syncGeminiKey: Boolean(syncToCloud),
      geminiApiKey: syncToCloud ? clean : ''
    });
  }

  // ---- Firebase Config & Auth ----
  getFirebaseConfig() {
    return loadJson(STORAGE_KEYS.FIREBASE_CFG, null) || DEFAULT_FIREBASE_CONFIG || null;
  }

  saveFirebaseConfig(cfg) {
    if (!cfg || !cfg.apiKey || !cfg.projectId) {
      throw new Error('Ungültige Firebase-Konfiguration (apiKey und projectId werden benötigt).');
    }
    saveJson(STORAGE_KEYS.FIREBASE_CFG, cfg);
    return this.initFirebase();
  }

  clearFirebaseConfig() {
    localStorage.removeItem(STORAGE_KEYS.FIREBASE_CFG);
    this._detachSnapshots();
    this._fb = null;
    this.state.firebase = { configured: false, status: 'local', user: null, error: null };
    this.notify();
  }

  async initFirebase() {
    const cfg = this.getFirebaseConfig();
    if (!cfg || !cfg.apiKey || !cfg.projectId) {
      this.state.firebase = { configured: false, status: 'local', user: null, error: null };
      this.notify();
      return false;
    }

    this.state.firebase = { configured: true, status: 'connecting', user: null, error: null };
    this.notify();

    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${FIREBASE_CDN}/firebase-app.js`),
        import(`${FIREBASE_CDN}/firebase-auth.js`),
        import(`${FIREBASE_CDN}/firebase-firestore.js`)
      ]);

      const existing = appMod.getApps().find((a) => a.name === 'eagle-gym');
      if (existing) await appMod.deleteApp(existing);

      const app = appMod.initializeApp(cfg, 'eagle-gym');
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);

      this._fb = { app, auth, db, authMod, fsMod };

      authMod.onAuthStateChanged(auth, (user) => {
        this._detachSnapshots();
        if (user) {
          this.state.firebase = {
            configured: true,
            status: 'synced',
            user: {
              uid: user.uid,
              email: user.email,
              displayName: user.displayName,
              photoURL: user.photoURL
            },
            error: null
          };
          if (user.displayName && this.state.profile.displayName === 'Athlet') {
            this.state.profile.displayName = user.displayName.split(' ')[0];
          }
          this._attachSnapshots(user.uid);
          this.notify();
        } else {
          this.state.firebase = {
            configured: true,
            status: 'signed_out',
            user: null,
            error: null
          };
          this.notify();
        }
      });

      return true;
    } catch (err) {
      console.error('Firebase init failed:', err);
      this.state.firebase = {
        configured: true,
        status: 'error',
        user: null,
        error: err.message || 'Firebase-Verbindung fehlgeschlagen'
      };
      this.notify();
      return false;
    }
  }

  async signInWithGoogle() {
    if (!this._fb) {
      const ok = await this.initFirebase();
      if (!ok || !this._fb) throw new Error('Bitte zuerst Firebase-Konfiguration hinterlegen.');
    }
    const { auth, authMod } = this._fb;
    const provider = new authMod.GoogleAuthProvider();
    try {
      await authMod.signInWithPopup(auth, provider);
    } catch (err) {
      if (err.code === 'auth/popup-blocked' || err.code === 'auth/cancelled-popup-request') {
        await authMod.signInWithRedirect(auth, provider);
      } else {
        throw err;
      }
    }
  }

  async signOut() {
    if (this._fb) {
      this._detachSnapshots();
      await this._fb.authMod.signOut(this._fb.auth);
    }
  }

  _detachSnapshots() {
    for (const u of this._unsubs) {
      try { u(); } catch {}
    }
    this._unsubs = [];
  }

  _sanitizeProfileForCloud(profile) {
    const allowed = [
      'uid', 'displayName', 'email', 'photoURL',
      'age', 'heightCm', 'weightKg', 'targetWeightKg',
      'sex', 'goal', 'activityLevel',
      'calorieSurplus', 'targetCalories', 'targetProtein',
      'targetCarbs', 'targetFat', 'targetFiber', 'targetWaterMl',
      'theme', 'unitSystem', 'language',
      'supplementsList', 'geminiApiKey', 'updatedAt'
    ];
    const clean = {};
    for (const k of allowed) {
      if (profile[k] !== undefined && profile[k] !== null) {
        clean[k] = k === 'activityLevel' ? String(profile[k]) : profile[k];
      }
    }
    return clean;
  }

  _sanitizeHealthForCloud(entry) {
    const { id, ...rest } = entry;
    const clean = {};
    for (const [k, v] of Object.entries(rest)) {
      if (v !== undefined && v !== null && v !== '') clean[k] = v;
    }
    return clean;
  }

  _normalizeCustomFood(cf) {
    // Unterstützt flaches Firestore-Schema (caloriesPer100g) & per100g-Helfer
    const cals = Number(cf.caloriesPer100g ?? cf.per100g?.calories ?? 0);
    const prot = Number(cf.proteinPer100g ?? cf.per100g?.protein ?? 0);
    const carbs = Number(cf.carbsPer100g ?? cf.per100g?.carbs ?? 0);
    const fat = Number(cf.fatPer100g ?? cf.per100g?.fat ?? 0);
    const fiber = Number(cf.fiberPer100g ?? cf.per100g?.fiber ?? 0);
    const micros = cf.micros || cf.per100g?.micros || {};
    return {
      id: cf.id || generateId('cfood'),
      name: cf.name || 'Eigenes Lebensmittel',
      brand: cf.brand || '',
      category: cf.category || 'Eigene',
      caloriesPer100g: cals,
      proteinPer100g: prot,
      carbsPer100g: carbs,
      fatPer100g: fat,
      fiberPer100g: fiber,
      portionLabel: cf.portionLabel || cf.defaultPortionLabel || '1 Portion (100g)',
      defaultGrams: Number(cf.defaultGrams || cf.defaultPortionGrams || 100),
      micros,
      updatedAt: cf.updatedAt || new Date().toISOString()
    };
  }

  _attachSnapshots(uid) {
    const { db, fsMod } = this._fb;
    const userRef = fsMod.doc(db, 'users', uid);

    // 1. Profile doc
    this._unsubs.push(
      fsMod.onSnapshot(userRef, (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          this.state.profile = { ...DEFAULT_PROFILE, ...this.state.profile, ...data };
          if (data.geminiApiKey && !localStorage.getItem(STORAGE_KEYS.GEMINI_KEY)) {
            localStorage.setItem(STORAGE_KEYS.GEMINI_KEY, data.geminiApiKey);
          }
          this.notify();
        } else {
          this._cloudWrite(() => fsMod.setDoc(userRef, this._sanitizeProfileForCloud({ ...this.state.profile, updatedAt: new Date().toISOString() }), { merge: true }));
        }
      })
    );

    // 2. Subcollections
    const bindCollection = (name, onData) => {
      const colRef = fsMod.collection(db, 'users', uid, name);
      this._unsubs.push(
        fsMod.onSnapshot(colRef, (snap) => {
          const items = [];
          snap.forEach((docSnap) => items.push({ id: docSnap.id, ...docSnap.data() }));
          onData(items);
          this.notify();
        })
      );
    };

    bindCollection('foodLogs', (items) => {
      this.state.foodLogs = items.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    });
    bindCollection('customFoods', (items) => {
      this.state.customFoods = items;
    });
    bindCollection('workouts', (items) => {
      this.state.workouts = items.sort((a, b) => (b.startedAt || b.date || '').localeCompare(a.startedAt || a.date || ''));
    });
    bindCollection('workoutTemplates', (items) => {
      if (items.length > 0) this.state.workoutTemplates = items;
    });
    bindCollection('calendarEvents', (items) => {
      const planDoc = items.find((i) => i.id === 'weekly_plan' || i.kind === 'weekly_plan');
      if (planDoc && planDoc.days) {
        this.state.calendarPlan = {
          workoutsPerWeek: planDoc.workoutsPerWeek || 4,
          days: planDoc.days
        };
      }
      this.state.calendarEntries = items.filter((i) => i.id !== 'weekly_plan' && i.kind !== 'weekly_plan');
    });
    bindCollection('healthLogs', (items) => {
      const map = {};
      for (const item of items) {
        const key = item.date || item.id;
        map[key] = { ...item, date: key };
      }
      this.state.healthLogs = map;
    });
    bindCollection('coachMessages', (items) => {
      this.state.coachMessages = items.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)).slice(-40);
    });
  }

  async syncLocalDataToCloud() {
    if (!this._isCloudReady()) throw new Error('Nicht bei Firebase angemeldet.');
    const { db, fsMod } = this._fb;
    const uid = this.state.firebase.user.uid;

    await fsMod.setDoc(fsMod.doc(db, 'users', uid), this._sanitizeProfileForCloud({ ...this.state.profile, updatedAt: new Date().toISOString() }), { merge: true });

    const ops = [];
    for (const f of this.state.foodLogs) ops.push(fsMod.setDoc(fsMod.doc(db, 'users', uid, 'foodLogs', f.id), f, { merge: true }));
    for (const cf of this.state.customFoods) {
      const cleanCf = this._normalizeCustomFood(cf);
      ops.push(fsMod.setDoc(fsMod.doc(db, 'users', uid, 'customFoods', cleanCf.id), cleanCf, { merge: true }));
    }
    for (const w of this.state.workouts) ops.push(fsMod.setDoc(fsMod.doc(db, 'users', uid, 'workouts', w.id), w, { merge: true }));
    for (const t of this.state.workoutTemplates) ops.push(fsMod.setDoc(fsMod.doc(db, 'users', uid, 'workoutTemplates', t.id), t, { merge: true }));
    if (this.state.calendarPlan) {
      ops.push(fsMod.setDoc(fsMod.doc(db, 'users', uid, 'calendarEvents', 'weekly_plan'), { kind: 'weekly_plan', ...this.state.calendarPlan, updatedAt: new Date().toISOString() }, { merge: true }));
    }
    for (const ce of this.state.calendarEntries || []) {
      ops.push(fsMod.setDoc(fsMod.doc(db, 'users', uid, 'calendarEvents', ce.id), ce, { merge: true }));
    }
    for (const [dateStr, h] of Object.entries(this.state.healthLogs)) {
      ops.push(fsMod.setDoc(fsMod.doc(db, 'users', uid, 'healthLogs', dateStr), this._sanitizeHealthForCloud({ ...h, date: dateStr }), { merge: true }));
    }
    await Promise.all(ops);
    return ops.length;
  }

  _isCloudReady() {
    return Boolean(this._fb && this.state.firebase.status === 'synced' && this.state.firebase.user?.uid);
  }

  _cloudWrite(fn) {
    if (!this._isCloudReady()) return;
    fn().catch((err) => console.error('Cloud-Sync Schreibfehler:', err));
  }

  // ---- Domain Mutations ----
  setSelectedDate(dateStr) {
    this.state.selectedDate = dateStr;
    this.notify();
  }

  updateProfile(patch) {
    this.state.profile = { ...this.state.profile, ...patch, updatedAt: new Date().toISOString() };
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.setDoc(fsMod.doc(db, 'users', uid), this._sanitizeProfileForCloud(this.state.profile), { merge: true }));
    }
  }

  // Food Logs
  addFoodLog(entry) {
    const item = {
      id: entry.id || generateId('food'),
      date: entry.date || this.state.selectedDate || getTodayStr(),
      timestamp: entry.timestamp || Date.now(),
      mealType: entry.mealType || 'lunch',
      name: entry.name || 'Mahlzeit',
      brand: entry.brand || '',
      grams: Number(entry.grams) || 100,
      portionLabel: entry.portionLabel || '',
      source: entry.source || 'manual',
      barcode: entry.barcode || '',
      calories: Math.round(Number(entry.calories) || 0),
      protein: Math.round((Number(entry.protein) || 0) * 10) / 10,
      carbs: Math.round((Number(entry.carbs) || 0) * 10) / 10,
      fat: Math.round((Number(entry.fat) || 0) * 10) / 10,
      fiber: Math.round((Number(entry.fiber) || 0) * 10) / 10,
      micros: entry.micros || {}
    };
    this.state.foodLogs = [item, ...this.state.foodLogs];
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.setDoc(fsMod.doc(db, 'users', uid, 'foodLogs', item.id), item));
    }
    return item;
  }

  deleteFoodLog(id) {
    this.state.foodLogs = this.state.foodLogs.filter((f) => f.id !== id);
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.deleteDoc(fsMod.doc(db, 'users', uid, 'foodLogs', id)));
    }
  }

  addCustomFood(food) {
    const item = this._normalizeCustomFood(food);
    this.state.customFoods = [item, ...this.state.customFoods.filter((c) => c.id !== item.id)];
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.setDoc(fsMod.doc(db, 'users', uid, 'customFoods', item.id), item));
    }
    return item;
  }

  // Workouts
  setActiveWorkout(workoutObj) {
    this.state.activeWorkout = workoutObj;
    this.notify();
  }

  saveWorkout(workout) {
    const item = {
      id: workout.id || generateId('wk'),
      date: workout.date || getTodayStr(),
      startedAt: workout.startedAt || new Date().toISOString(),
      endedAt: workout.endedAt || new Date().toISOString(),
      durationMin: Math.max(1, Math.round(Number(workout.durationMin) || 45)),
      type: workout.type || 'strength',
      title: workout.title || (workout.type === 'cardio' ? 'Cardio-Einheit' : 'Krafttraining'),
      notes: workout.notes || '',
      exercises: workout.exercises || [],
      cardio: workout.cardio || null,
      caloriesBurned: Math.round(Number(workout.caloriesBurned) || 0),
      source: workout.source || 'eagle_gym'
    };
    this.state.workouts = [item, ...this.state.workouts.filter((w) => w.id !== item.id)].sort((a, b) =>
      (b.startedAt || b.date || '').localeCompare(a.startedAt || a.date || '')
    );
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.setDoc(fsMod.doc(db, 'users', uid, 'workouts', item.id), item));
    }
    return item;
  }

  deleteWorkout(id) {
    this.state.workouts = this.state.workouts.filter((w) => w.id !== id);
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.deleteDoc(fsMod.doc(db, 'users', uid, 'workouts', id)));
    }
  }

  saveWorkoutTemplate(tpl) {
    const item = {
      id: tpl.id || generateId('tpl'),
      name: tpl.name || 'Neuer Plan',
      color: tpl.color || '#F5A623',
      exercises: tpl.exercises || [],
      updatedAt: new Date().toISOString()
    };
    this.state.workoutTemplates = [...this.state.workoutTemplates.filter((t) => t.id !== item.id), item];
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.setDoc(fsMod.doc(db, 'users', uid, 'workoutTemplates', item.id), item));
    }
    return item;
  }

  deleteWorkoutTemplate(id) {
    this.state.workoutTemplates = this.state.workoutTemplates.filter((t) => t.id !== id);
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.deleteDoc(fsMod.doc(db, 'users', uid, 'workoutTemplates', id)));
    }
  }

  // Calendar Plan & Entries
  saveCalendarPlan(plan) {
    const clean = {
      workoutsPerWeek: Number(plan.workoutsPerWeek) || 4,
      days: plan.days || {}
    };
    this.state.calendarPlan = clean;
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() =>
        fsMod.setDoc(fsMod.doc(db, 'users', uid, 'calendarEvents', 'weekly_plan'), { kind: 'weekly_plan', ...clean, updatedAt: new Date().toISOString() }, { merge: true })
      );
    }
  }

  upsertCalendarEntry(entry) {
    const item = {
      id: entry.id || generateId('cal'),
      kind: entry.kind || 'manual',
      date: entry.date,
      sourceDate: entry.sourceDate || undefined,
      slotId: entry.slotId || undefined,
      title: entry.title || '',
      type: entry.type || 'strength',
      templateId: entry.templateId || '',
      time: entry.time || '18:00',
      done: Boolean(entry.done),
      skipped: Boolean(entry.skipped),
      updatedAt: new Date().toISOString()
    };
    // Undefined-Felder entfernen (Firestore erlaubt kein undefined)
    Object.keys(item).forEach((k) => { if (item[k] === undefined) delete item[k]; });
    this.state.calendarEntries = [...this.state.calendarEntries.filter((e) => e.id !== item.id), item];
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.setDoc(fsMod.doc(db, 'users', uid, 'calendarEvents', item.id), item, { merge: true }));
    }
    return item;
  }

  deleteCalendarEntry(id) {
    this.state.calendarEntries = this.state.calendarEntries.filter((e) => e.id !== id);
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.deleteDoc(fsMod.doc(db, 'users', uid, 'calendarEvents', id)));
    }
  }

  // Health & Body Logs
  upsertHealthLog(dateStr, patch) {
    const key = dateStr || getTodayStr();
    const existing = this.state.healthLogs[key] || { date: key };
    const merged = {
      ...existing,
      ...patch,
      date: key,
      measurements: patch.measurements
        ? { ...(existing.measurements || {}), ...patch.measurements }
        : existing.measurements || {},
      supplements: patch.supplements
        ? { ...(existing.supplements || {}), ...patch.supplements }
        : existing.supplements || {},
      updatedAt: new Date().toISOString()
    };
    this.state.healthLogs = { ...this.state.healthLogs, [key]: merged };
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.setDoc(fsMod.doc(db, 'users', uid, 'healthLogs', key), this._sanitizeHealthForCloud(merged), { merge: true }));
    }
    return merged;
  }

  addWater(dateStr, deltaMl) {
    const key = dateStr || getTodayStr();
    const current = Number(this.state.healthLogs[key]?.waterMl) || 0;
    const next = Math.max(0, current + deltaMl);
    return this.upsertHealthLog(key, { waterMl: next });
  }

  toggleSupplement(dateStr, suppName) {
    const key = dateStr || getTodayStr();
    const current = Boolean(this.state.healthLogs[key]?.supplements?.[suppName]);
    return this.upsertHealthLog(key, { supplements: { [suppName]: !current } });
  }

  // AI Coach Chat
  addCoachMessage(role, content) {
    const msg = { id: generateId('msg'), role, content, timestamp: Date.now() };
    this.state.coachMessages = [...this.state.coachMessages, msg].slice(-40);
    this.notify();
    if (this._isCloudReady()) {
      const { db, fsMod } = this._fb;
      const uid = this.state.firebase.user.uid;
      this._cloudWrite(() => fsMod.setDoc(fsMod.doc(db, 'users', uid, 'coachMessages', msg.id), msg));
    }
    return msg;
  }

  clearCoachMessages() {
    this.state.coachMessages = [];
    this.notify();
  }

  // Export & Import JSON Backup
  exportAllData() {
    return JSON.stringify(
      {
        app: 'Eagle Gym',
        exportedAt: new Date().toISOString(),
        profile: { ...this.state.profile, geminiApiKey: '' },
        foodLogs: this.state.foodLogs,
        customFoods: this.state.customFoods,
        workouts: this.state.workouts,
        workoutTemplates: this.state.workoutTemplates,
        healthLogs: this.state.healthLogs
      },
      null,
      2
    );
  }

  importAllData(jsonStr) {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object') throw new Error('Ungültige Backup-Datei.');
    if (parsed.profile) this.state.profile = { ...DEFAULT_PROFILE, ...parsed.profile };
    if (Array.isArray(parsed.foodLogs)) this.state.foodLogs = parsed.foodLogs;
    if (Array.isArray(parsed.customFoods)) this.state.customFoods = parsed.customFoods;
    if (Array.isArray(parsed.workouts)) this.state.workouts = parsed.workouts;
    if (Array.isArray(parsed.workoutTemplates) && parsed.workoutTemplates.length) this.state.workoutTemplates = parsed.workoutTemplates;
    if (parsed.healthLogs && typeof parsed.healthLogs === 'object') this.state.healthLogs = parsed.healthLogs;
    this.notify();
  }

  // Optionale Beispieldaten (nur auf ausdrücklichen Klick)
  loadSampleDemoData() {
    const today = new Date();
    const dStr = (offset) => {
      const d = new Date(today);
      d.setDate(d.getDate() - offset);
      return getTodayStr(d);
    };

    const sampleHealth = {};
    const weights = [77.8, 78.0, 77.9, 78.2, 78.1, 78.4, 78.5];
    for (let i = 6; i >= 0; i--) {
      const ds = dStr(i);
      sampleHealth[ds] = {
        date: ds,
        weightKg: weights[6 - i],
        sleepHours: i % 2 === 0 ? 7.8 : 7.2,
        sleepQuality: i % 2 === 0 ? 4 : 3,
        energy: 4,
        mood: 4,
        soreness: i === 1 ? 3 : 2,
        steps: 8400 + i * 450,
        restingHr: 56 - Math.floor((6 - i) / 3),
        waterMl: i === 0 ? 1750 : 2800,
        vo2max: i === 6 ? 46.5 : i === 0 ? 47.8 : undefined,
        bodyFatPct: i === 0 ? 15.4 : undefined,
        measurements: i === 0 ? { bicepsCm: 37.5, chestCm: 102, waistCm: 81.5, thighCm: 58.0 } : {},
        supplements: i === 0 ? { 'Kreatin (5g)': true, 'Vitamin D3 + K2': true } : { 'Kreatin (5g)': true, 'Vitamin D3 + K2': true, 'Omega-3': true }
      };
    }
    this.state.healthLogs = { ...this.state.healthLogs, ...sampleHealth };

    const sampleWorkouts = [
      {
        id: 'demo_wk_1',
        date: dStr(4),
        startedAt: `${dStr(4)}T17:30:00.000Z`,
        durationMin: 58,
        type: 'strength',
        title: 'Push (Brust, Schulter, Trizeps)',
        caloriesBurned: 340,
        exercises: [
          { name: 'Bankdrücken (Langhantel)', sets: [{ weightKg: 75, reps: 8, done: true }, { weightKg: 75, reps: 8, done: true }, { weightKg: 77.5, reps: 6, done: true }] },
          { name: 'Schulterdrücken', sets: [{ weightKg: 45, reps: 10, done: true }, { weightKg: 45, reps: 9, done: true }, { weightKg: 45, reps: 8, done: true }] },
          { name: 'Seitheben', sets: [{ weightKg: 10, reps: 14, done: true }, { weightKg: 10, reps: 13, done: true }, { weightKg: 10, reps: 12, done: true }] }
        ]
      },
      {
        id: 'demo_wk_2',
        date: dStr(2),
        startedAt: `${dStr(2)}T07:45:00.000Z`,
        durationMin: 36,
        type: 'cardio',
        title: 'Morgenlauf Zone 2',
        caloriesBurned: 445,
        cardio: { sport: 'running', distanceKm: 6.2, durationMin: 36, paceMinPerKm: 5.81, customCalories: false }
      },
      {
        id: 'demo_wk_3',
        date: dStr(1),
        startedAt: `${dStr(1)}T18:10:00.000Z`,
        durationMin: 62,
        type: 'strength',
        title: 'Push (Brust, Schulter, Trizeps)',
        caloriesBurned: 365,
        exercises: [
          { name: 'Bankdrücken (Langhantel)', sets: [{ weightKg: 77.5, reps: 8, done: true }, { weightKg: 77.5, reps: 8, done: true }, { weightKg: 80, reps: 6, done: true }] },
          { name: 'Schulterdrücken', sets: [{ weightKg: 47.5, reps: 9, done: true }, { weightKg: 47.5, reps: 9, done: true }, { weightKg: 47.5, reps: 8, done: true }] },
          { name: 'Seitheben', sets: [{ weightKg: 12, reps: 12, done: true }, { weightKg: 12, reps: 12, done: true }] }
        ]
      }
    ];
    this.state.workouts = [...sampleWorkouts, ...this.state.workouts.filter((w) => !w.id.startsWith('demo_'))];

    const todayStr = dStr(0);
    const sampleFood = [
      {
        id: 'demo_food_1', date: todayStr, timestamp: Date.now() - 18000000, mealType: 'breakfast',
        name: 'Haferflocken mit Skyr & Banane', grams: 350, portionLabel: '1 Bowl (350g)', source: 'manual',
        calories: 515, protein: 31.5, carbs: 81.2, fat: 6.4, fiber: 11.1,
        micros: { vitaminD: 0.1, vitaminB12: 1.1, vitaminC: 10.5, iron: 4.1, magnesium: 162, zinc: 3.8, calcium: 222, potassium: 965, sodium: 70, omega3: 0.15 }
      },
      {
        id: 'demo_food_2', date: todayStr, timestamp: Date.now() - 7200000, mealType: 'lunch',
        name: 'Hähnchenbrust mit einer Handvoll Spätzle & Brokkoli', grams: 390, portionLabel: '1 Teller (390g)', source: 'ai_text',
        calories: 438, protein: 58.6, carbs: 32.8, fat: 8.0, fiber: 6.1,
        micros: { vitaminD: 0.6, vitaminB12: 0.9, vitaminC: 98, iron: 3.3, magnesium: 93, zinc: 2.8, calcium: 102, potassium: 925, sodium: 350, omega3: 0.3 }
      }
    ];
    this.state.foodLogs = [...sampleFood, ...this.state.foodLogs.filter((f) => !f.id.startsWith('demo_'))];
    this.notify();
  }
}

export const store = new EagleStore();
