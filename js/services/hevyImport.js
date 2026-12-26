// Eagle Gym — Hevy CSV Importer (Standard Hevy Export Format)

function parseCsvLine(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

function parseHevyDate(raw) {
  if (!raw) return { date: new Date().toISOString().slice(0, 10), iso: new Date().toISOString() };
  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return { date: `${y}-${m}-${d}`, iso: parsed.toISOString(), ms: parsed.getTime() };
  }
  return { date: new Date().toISOString().slice(0, 10), iso: new Date().toISOString(), ms: Date.now() };
}

export function parseHevyCsv(csvText) {
  const lines = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    throw new Error('Die CSV-Datei enthält keine Workout-Zeilen.');
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const idx = (names) => {
    for (const n of names) {
      const pos = headers.indexOf(n);
      if (pos !== -1) return pos;
    }
    return -1;
  };

  const titleCol = idx(['title', 'workout_title']);
  const startCol = idx(['start_time', 'date']);
  const endCol = idx(['end_time']);
  const exCol = idx(['exercise_title', 'exercise']);
  const weightCol = idx(['weight_kg', 'weight']);
  const repsCol = idx(['reps']);
  const notesCol = idx(['workout_notes', 'description']);

  if (exCol === -1) {
    throw new Error('Konnte keine "exercise_title"-Spalte finden. Bitte exportiere direkt aus Hevy (Einstellungen → Daten exportieren).');
  }

  const groups = new Map();

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const title = (titleCol !== -1 ? cols[titleCol] : '') || 'Hevy Workout';
    const startRaw = startCol !== -1 ? cols[startCol] : '';
    const endRaw = endCol !== -1 ? cols[endCol] : '';
    const exName = (cols[exCol] || '').trim();
    if (!exName) continue;

    const groupKey = `${title}__${startRaw}`;
    if (!groups.has(groupKey)) {
      const startInfo = parseHevyDate(startRaw);
      const endInfo = endRaw ? parseHevyDate(endRaw) : null;
      const dur = endInfo && startInfo.ms ? Math.max(10, Math.round((endInfo.ms - startInfo.ms) / 60000)) : 50;

      groups.set(groupKey, {
        id: `hevy_${Math.abs(hashCode(groupKey))}`,
        date: startInfo.date,
        startedAt: startInfo.iso,
        endedAt: endInfo ? endInfo.iso : startInfo.iso,
        durationMin: dur,
        type: 'strength',
        title,
        notes: notesCol !== -1 ? cols[notesCol] || '' : '',
        caloriesBurned: Math.round(dur * 5.8),
        source: 'hevy_csv',
        exercisesMap: new Map()
      });
    }

    const wk = groups.get(groupKey);
    if (!wk.exercisesMap.has(exName)) {
      wk.exercisesMap.set(exName, []);
    }

    const weightKg = weightCol !== -1 ? parseFloat(cols[weightCol]) || 0 : 0;
    const reps = repsCol !== -1 ? parseInt(cols[repsCol], 10) || 0 : 0;
    if (reps > 0 || weightKg > 0) {
      wk.exercisesMap.get(exName).push({ weightKg, reps, done: true });
    }
  }

  return Array.from(groups.values()).map((wk) => {
    const exercises = Array.from(wk.exercisesMap.entries()).map(([name, sets]) => ({ name, sets }));
    delete wk.exercisesMap;
    return { ...wk, exercises };
  });
}

function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return h;
}
