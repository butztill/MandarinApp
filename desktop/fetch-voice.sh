#!/usr/bin/env bash
# Lädt die Offline-Stimme (Matcha-TTS, chinesische Sprecherin „baker“) von den sherpa-onnx-Releases.
#
#   desktop/fetch-voice.sh            → volle Qualität (~140 MB): Originalmodell + Vocos-Vocoder
#   desktop/fetch-voice.sh kompakt    → kompakt (~55 MB): Modell auf int8 verkleinert + HiFi-GAN-v2-Vocoder,
#                                       klingt etwas rauer, braucht Python 3 zum Verkleinern
#
# Ziel ist desktop/voice/ (oder VOICE_DIR). Die Desktop-App erkennt die Variante an den Dateinamen.
set -euo pipefail
cd "$(dirname "$0")"
VARIANT="${1:-voll}"
OUT="${VOICE_DIR:-voice}"
REL=https://github.com/k2-fsa/sherpa-onnx/releases/download

if [ "$VARIANT" = voll ]; then
  [ -f "$OUT/model-steps-3.onnx" ] && [ -f "$OUT/vocos-22khz-univ.onnx" ] && exit 0
elif [ "$VARIANT" = kompakt ]; then
  [ -f "$OUT/model-steps-3.int8.onnx" ] && [ -f "$OUT/hifigan_v2.onnx" ] && exit 0
else
  echo "Unbekannte Variante: $VARIANT (voll oder kompakt)" >&2
  exit 1
fi

rm -rf "$OUT" && mkdir -p "$OUT"
curl -fsSL "$REL/tts-models/matcha-icefall-zh-baker.tar.bz2" | tar xj -C "$OUT" --strip-components=1

if [ "$VARIANT" = voll ]; then
  curl -fsSL -o "$OUT/vocos-22khz-univ.onnx" "$REL/vocoder-models/vocos-22khz-univ.onnx"
else
  curl -fsSL -o "$OUT/hifigan_v2.onnx" "$REL/vocoder-models/hifigan_v2.onnx"
  # Gewichte auf 8 Bit verkleinern (dynamische Quantisierung, in einer eigenen Python-Umgebung)
  TMP="$(mktemp -d)"
  PY="$(command -v python3 || command -v python)"
  "$PY" -m venv "$TMP/venv"
  VPY="$TMP/venv/bin/python"
  [ -x "$VPY" ] || VPY="$TMP/venv/Scripts/python.exe"
  "$VPY" -m pip install -q --disable-pip-version-check onnx onnxruntime
  "$VPY" -c "
from onnxruntime.quantization import quantize_dynamic, QuantType
quantize_dynamic('$OUT/model-steps-3.onnx', '$OUT/model-steps-3.int8.onnx', weight_type=QuantType.QInt8)
"
  rm -f "$OUT/model-steps-3.onnx"
  rm -rf "$TMP"
fi
ls -la "$OUT"
du -sh "$OUT"
