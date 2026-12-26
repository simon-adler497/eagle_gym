# Eagle Gym — Setup-Anleitung (GitHub Pages, Private Cloud & KI)

Deine **Eagle Gym** Web-App ist eine Zero-Build-PWA: Sie funktioniert **sofort lokal auf deinem PC**, lässt sich **1:1 kostenlos über GitHub Pages** hosten und direkt auf dem **Handy-Homescreen** installieren.

---

## 1. Lokal auf dem PC starten (sofort testen)
1. Öffne den Ordner `eagle-gym`.
2. Mache einen Doppelklick auf **`start-local.bat`**.
3. Dein Browser öffnet automatisch **`http://localhost:8080`**.

---

## 2. Auf GitHub online stellen (für Handy & PC überall)
Da auf diesem PC aktuell noch kein Git installiert ist, hast du zwei einfache Wege:
- **Weg A (ohne Installation, 1 Minute):**
  1. Erstelle auf [github.com](https://github.com/new) ein neues Repository namens `eagle-gym` (Public für kostenloses GitHub Pages — **deine persönlichen Fitnessdaten liegen NICHT in GitHub**, sondern privat in Firebase!).
  2. Klicke auf **„uploading an existing file“** und ziehe den gesamten Inhalt des Ordners `eagle-gym` hinein → **Commit changes**.
  3. Gehe im Repo auf **Settings → Pages → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
  4. Nach ~30 Sekunden ist deine App unter `https://<dein-name>.github.io/eagle-gym/` live!
  5. Öffne die URL am Handy → **„Zum Startbildschirm hinzufügen“** → Eagle Gym erscheint mit deinem goldenen Adler-Icon wie eine echte App!
- **Weg B (mit Git / GitHub Desktop):**
  Installiere [GitHub Desktop](https://desktop.github.com/) oder Git (`winget install Git.Git`), initialisiere im Ordner `eagle-gym` mit `git init` und pushe auf dein Repo.

---

## 3. Private Cloud-Datenbank einrichten (Firebase + Google-Login, ca. 3 Min.)
Damit deine Daten auf Handy & PC automatisch synchron und **nur für dich privat** sind:

1. Öffne [console.firebase.google.com](https://console.firebase.google.com/) (mit deinem Google-Konto) → **Projekt hinzufügen** (z. B. `eagle-gym`, Google Analytics kannst du deaktivieren).
2. **Google-Login aktivieren:**
   - Links auf **Build → Authentication → Erste Schritte → Google** klicken → Aktivieren → Speichern.
   - Wichtig für GitHub Pages: Unter **Authentication → Einstellungen → Autorisierte Domains** deine Domain `<dein-name>.github.io` hinzufügen (`localhost` ist schon drin!).
3. **Firestore-Datenbank aktivieren:**
   - Links auf **Build → Firestore Database → Datenbank erstellen** → Standort `eur3 (europe-west)` → **Im Produktionsmodus starten**.
   - Öffne den Tab **Regeln (Rules)**, kopiere den kompletten Inhalt der Datei **`firestore.rules`** aus diesem Ordner hinein und klicke auf **Veröffentlichen**.
   - *(Optional für maximale Exklusivität: In `firestore.rules` findest du den vorbereiteten Kommentar, um den Zugriff zusätzlich fest an genau deine Gmail-Adresse zu binden.)*
4. **Konfiguration in Eagle Gym einfügen:**
   - Klicke links auf das Zahnrad → **Projekteinstellungen** → ganz unten auf **`</>` (Web-App hinzufügen)** → Namen `Eagle Gym` vergeben → das angezeigte `firebaseConfig = { ... }` kopieren.
   - Öffne Eagle Gym → **Einstellungen → Private Cloud-Synchronisation** → Snippet einfügen → **Firebase verbinden** → **Mit Google anmelden**. Fertig!

---

## 4. Kostenlosen Gemini API-Key für Freitext-, Foto-KI & KI-Coach (ca. 30 Sek.)
1. Öffne [aistudio.google.com/apikey](https://aistudio.google.com/apikey) mit deinem Google-Konto.
2. Klicke auf **Create API Key** und kopiere den Key (`AIza...`).
3. Füge ihn in Eagle Gym unter **Einstellungen → Gemini KI-Setup** ein.
4. Wenn du den Haken **„Key privat in meinem Firebase-Account mitsynchronisieren“** setzt, funktioniert die KI nach dem Google-Login automatisch auf deinem Handy UND PC!
