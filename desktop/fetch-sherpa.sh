#!/usr/bin/env bash
# Lädt die fertige sherpa-onnx-Bibliothek nach desktop/sherpa/lib, passend zur Version in Cargo.lock.
# Nur für die CI: Mit SHERPA_ONNX_LIB_DIR auf diesen Ordner lädt der Bau sie nicht jedes Mal selbst, und sie liegt
# außerhalb von target/, das rust-cache beim Aufräumen halb leert. Lokal geht es auch ohne dieses Skript.
set -euo pipefail
cd "$(dirname "$0")"
[ -d sherpa/lib ] && exit 0

VERSION="$(tr -d '\r' < src-tauri/Cargo.lock | grep -A1 '^name = "sherpa-onnx-sys"$' | sed -n 's/^version = "\(.*\)"$/\1/p')"
[ -n "$VERSION" ] || { echo "sherpa-onnx-sys fehlt in Cargo.lock" >&2; exit 1; }
case "$(uname -s)" in
  Linux) NAME="sherpa-onnx-v$VERSION-linux-x64-static-lib" ;;
  *) NAME="sherpa-onnx-v$VERSION-win-x64-static-MT-Release-lib" ;;
esac

rm -rf sherpa sherpa.tmp && mkdir sherpa.tmp
curl -fsSL --retry 3 "https://github.com/k2-fsa/sherpa-onnx/releases/download/v$VERSION/$NAME.tar.bz2" | tar xj -C sherpa.tmp --strip-components=1
[ -d sherpa.tmp/lib ]
mv sherpa.tmp sherpa
du -sh sherpa/lib
