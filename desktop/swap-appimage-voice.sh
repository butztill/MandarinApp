#!/usr/bin/env bash
# Macht aus dem zuletzt gebauten AppImage ein zweites mit anderer Stimme, ohne alles neu zu bauen:
#
#   desktop/swap-appimage-voice.sh voice-kompakt release/HanziWeg-kompakt.AppImage
#
# Tauri lässt den fertigen Ordner (AppDir) mit Programm und Bibliotheken liegen. Darin wird nur die Stimme getauscht
# und mit demselben Werkzeug wieder gepackt. Das Ergebnis hat denselben Inhalt wie ein kompletter zweiter Bau.
set -euo pipefail
cd "$(dirname "$0")"
VOICE="$1"
OUT="$(realpath -m "$2")"

APPDIR="$(realpath src-tauri/target/release/bundle/appimage/*.AppDir)"
PLUGIN="$(ls "$HOME"/.cache/tauri/linuxdeploy-plugin-appimage*/*.AppImage)"
OLD="$(find "$APPDIR/usr/lib" -maxdepth 2 -type d -name voice)"
[ -d "$OLD" ] && [ -d "$VOICE" ] && [ -x "$PLUGIN" ]

rm -rf "$OLD"
cp -r "$VOICE" "$OLD"
rm -f "$OUT"
APPIMAGE_EXTRACT_AND_RUN=1 ARCH=x86_64 LDAI_OUTPUT="$OUT" OUTPUT="$OUT" "$PLUGIN" --appdir "$APPDIR"
[ -s "$OUT" ] && chmod +x "$OUT"
