# Hànzì Weg – Chinesisch lernen (HSK 1–4, A1 → B1)

Eine vollständige, **offline-fähige** Lern-App für Mandarin-Chinesisch im Stil von Duolingo/HelloChinese – komplett auf Deutsch.
Sie läuft als installierbare Web-App (PWA) auf Android, iPhone, Tablet und PC.

## Inhalte

| Stufe | Niveau | Einheiten | Wörter |
|---|---|---|---|
| HSK 1 | Einstieg, ca. A1 | 10 | 163 |
| HSK 2 | Grundlagen, A1+ | 10 | 142 |
| HSK 3 | Alltag, A2 | 12 | 299 |
| HSK 4 | Selbstständig, B1 | 16 | 598 |

* **1202 Wörter** – die komplette HSK‑1‑bis‑4‑Wortliste plus nützliche Zusatzwörter, alle mit deutscher Bedeutung, Pinyin (mit Tonfarben) und Strichfolge
* **48 thematische Einheiten** mit 213 Lektionen, Grammatik-Lektion, Dialog und Einheitentest
* **≈ 1400 Beispielsätze und Dialogzeilen** mit Übersetzung, Pinyin (inkl. Tonänderungen bei 不/一) und Vorlesefunktion
* **12 Geschichten** (je 3 pro HSK-Stufe) mit Vorlesefunktion und Verständnisfragen
* **1114 Schriftzeichen** mit Strichfolge, Strichzahl, Radikal und allen Wörtern, in denen sie vorkommen
* **331 Nomen mit Zählwort** (一本书, 一只猫 …) für das Zählwort-Training
* **156 Grammatikerklärungen** auf Deutsch (是‑Sätze, Zählwörter, 了, 把, 被, Ergänzungen, Konnektoren …)

## Funktionen

* **Kurs mit Lernpfad**: Lektionen → Grammatik → Dialog → Einheitentest; Einstufungstest zum Überspringen
* **10 Übungstypen**: neue Wörter, Bedeutung wählen, Zeichen wählen, Hörverständnis, Pinyin/Töne erkennen, Paare zuordnen, Sätze bauen (Chinesisch & Deutsch), Diktat, Lückentext, Übersetzung, Pinyin tippen, **Zeichen mit dem Finger schreiben**, **Sprechen** (Aufnahme & Vergleich, Spracherkennung wenn verfügbar)
* **Vorlesen** aller Wörter und Sätze (normal & langsam) über die Sprachausgabe des Geräts
* **Spaced Repetition** (SM‑2): Wiederholungen genau dann, wenn du sie brauchst, plus klassische Karteikarten
* **Trainingsmodi**: Hören, Satzbau, Töne, Schreiben, Pinyin, Sprechen, Zählwörter, schwache Wörter
* **HSK-Prüfungssimulation** für jede Stufe: Hören, Lesen, Schreiben mit Zeitmessung, Auswertung pro Prüfungsteil und Liste der Fehler
* **Merkliste** (★) für eigene Wörter und **Fehlerheft**, das falsch beantwortete Sätze automatisch sammelt
* **Tagesplan** auf der Startseite: Wiederholen, neue Lektion, Geschichte lesen
* **Pinyin-Kurs**: die vier Töne, An- und Auslaute mit deutschen Ausspracheregeln, komplette Silbentabelle zum Anhören, Ton-Drills
* **Lesen**: Geschichten, alle Dialoge und Sätze, Wörter antippen → Bedeutung, „Alles anhören“, Übersetzung ein-/ausblenden
* **Wörterbuch**: Suche nach Zeichen, Pinyin (mit/ohne Töne) oder Deutsch; Wortdetails mit Strichfolgen-Animation und Schreibübung; Zeichen-Übersicht mit Radikalen
* **Motivation**: XP, Tagesziel, Serie (Streak), 24 Erfolge, Aktivitätskalender, Niveau-Fortschritt
* **Einstellungen**: Stimme, Geschwindigkeit, Pinyin an/aus, Übungstypen, Dunkelmodus, Sicherung exportieren/importieren

## Installation aufs Handy

1. App im Browser öffnen (siehe „Veröffentlichen“ unten).
2. **Android (Chrome):** Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
   **iPhone (Safari):** Teilen-Symbol → „Zum Home-Bildschirm“.
3. Einmal öffnen, bis die Meldung „Die App ist jetzt offline verfügbar“ erscheint – danach funktioniert alles ohne Internet.

### Vorlesen offline

Die App nutzt die eingebaute Sprachausgabe deines Geräts. Damit sie **ohne Internet** funktioniert, muss eine chinesische Stimme installiert sein:

* **Android:** Einstellungen → System → Sprache & Eingabe → Text-in-Sprache-Ausgabe → Google (Zahnrad) → *Sprachdaten installieren* → **Chinesisch (China)**
* **iPhone/iPad:** Einstellungen → Bedienungshilfen → Gesprochene Inhalte → Stimmen → **Chinesisch (China)** → Stimme laden
* **Windows:** Einstellungen → Zeit & Sprache → Sprache → Chinesisch (vereinfacht) hinzufügen (inkl. Sprachausgabe)
* **macOS:** Systemeinstellungen → Bedienungshilfen → Gesprochene Inhalte → Systemstimme → Chinesisch

In der App unter *Profil → Einstellungen → Sprachausgabe* kannst du die Stimme wählen und testen (Stimmen mit „offline“ funktionieren ohne Netz).
Die automatische Spracherkennung in Sprechübungen benötigt meist Internet – offline gibt es stattdessen „Aufnehmen & vergleichen“.

## Veröffentlichen (GitHub Pages)

1. Diesen Branch nach `main` mergen.
2. Im Repository: **Settings → Pages → Build and deployment → Source: „GitHub Actions“**.
3. Der Workflow `.github/workflows/deploy.yml` baut die App und veröffentlicht sie unter
   `https://<dein-name>.github.io/MandarinApp/`.

Die App verwendet relative Pfade und Hash-Routing und funktioniert daher auf jedem statischen Webspace.

## Entwicklung

```bash
npm install
npm run dev       # Entwicklungsserver
npm run build     # Daten erzeugen + Typprüfung + Produktions-Build nach dist/
npm run preview   # Build lokal testen
```

### Kursinhalte bearbeiten

Alle Inhalte stehen als gut lesbare Textdateien in `content/hsk1.txt` … `content/hsk4.txt`:

```
@unit h1u1 | Hallo! | Begrüßen und sich vorstellen | 👋
W 你 | du                      ← Lernwort (Pinyin kommt automatisch aus der HSK-Liste)
W 你们 [nǐ men] | ihr           ← Zusatzwort mit eigener Pinyin-Angabe
X 安娜 [Ān nà] | Anna (Name)    ← nur Glossar (Namen, Vorgriffe)
S 你 好 ！ = Hallo!             ← Beispielsatz, Wörter durch Leerzeichen getrennt
S 我 家 有 一 只{zhī} 猫 。 = …   ← {…} überschreibt das Pinyin eines Wortes
G Titel der Grammatik
> Erklärung mit **Fettdruck**
> ~ 我 是 学生 。 = Ich bin Student.
> | Tabelle | Zeile |
D Dialogtitel | A=Wang Ming | B=Anna
A: 你 好 ！ = Hallo!
```

Geschichten stehen in `content/stories.txt` (`@story id | Stufe | Titel | Icon | Einheit`, dazu `S`-Sätze und `Q Frage | richtig | falsch | falsch`).

`npm run data` (läuft automatisch bei `dev`/`build`) prüft alle Sätze (unbekannte Wörter, Reihenfolge), erzeugt Pinyin mit Tonsandhi, bildet die Lektionen und bündelt die Strichfolgen-Daten.

## Lizenzen der Daten

* HSK-Wortliste, Zählwörter und Radikale: [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (MIT) – siehe `vendor/`
* Strichfolgen: [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) / Make Me a Hanzi (Arphic Public License) – siehe `public/strokes/LICENSE-ARPHICPL.txt`
* Pinyin-Hilfe beim Build: [pinyin-pro](https://github.com/zh-lx/pinyin-pro) (MIT)
* Deutsche Übersetzungen, Sätze, Dialoge und Grammatik: für dieses Projekt erstellt
