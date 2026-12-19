# Silben mit Lehrbuch-Tönen

`public/syl/*.mp3` enthält jede Grundsilbe des Kurses in allen vier Tönen (z. B. `ma3.mp3`, `lv4.mp3` für lǜ).
Sie werden in Ton-Übungen und Erklärkarten verwendet, weil Sprachsynthese einzelne Silben oft
„umgangssprachlich“ ausspricht (3. Ton ohne Anstieg, 2. Ton mit Delle).

Erzeugung (einmalig, Ergebnis ist eingecheckt):

1. Stimme laden: `../../desktop/fetch-voice.sh`, dann `voice/` hierher als `matcha-icefall-zh-baker/` + `vocos-22khz-univ.onnx` kopieren; `npm i sherpa-onnx-node`, `pip install praat-parselmouth`
2. `node make-map.js ../..` – Silbe → Zeichen (aus dem Lexikon der Stimme)
3. `node synsyl.js` – Rohaufnahmen nach `raw/`
4. `python3 reshape.py` – Tonhöhe per PSOLA (Praat) auf die Standardverläufe 55 / 35 / 214 / 51 setzen, Dauer leicht dehnen → `syl/`
5. `python3 verify.py raw syl` – automatische Tonerkennung: roh ≈ 44 %, bearbeitet ≈ 99,9 % richtig
6. `for f in syl/*.wav; do ffmpeg -i $f -ac 1 -ar 22050 -b:a 40k ../../public/syl/$(basename $f .wav).mp3; done`
7. Liste aktualisieren: `ls ../../public/syl | sed 's/.mp3//' | jq -R . | jq -s 'sort' > ../../src/data/syl-audio.json`
