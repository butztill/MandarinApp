#!/usr/bin/env bash
# Lädt die Offline-Stimme (Matcha-TTS, chinesische Sprecherin „baker“) + Vocoder von den sherpa-onnx-Releases.
set -euo pipefail
cd "$(dirname "$0")"
[ -f voice/model-steps-3.onnx ] && [ -f voice/vocos-22khz-univ.onnx ] && exit 0
rm -rf voice && mkdir -p voice
curl -fsSL https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/matcha-icefall-zh-baker.tar.bz2 | tar xj -C voice --strip-components=1
curl -fsSL -o voice/vocos-22khz-univ.onnx https://github.com/k2-fsa/sherpa-onnx/releases/download/vocoder-models/vocos-22khz-univ.onnx
ls -la voice
