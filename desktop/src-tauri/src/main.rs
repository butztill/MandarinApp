// Hànzì Weg – Desktop-Hülle (Tauri) mit eingebauter Offline-Stimme.
// Die Oberfläche ist dieselbe Web-App wie im Browser und auf Android; die Hülle liefert nur
// das Fenster und `window.hanziDesktop` (Sprachausgabe über sherpa-onnx, Matcha-TTS).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod updater;

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use sherpa_onnx::{GenerationConfig, OfflineTts, OfflineTtsConfig, OfflineTtsMatchaModelConfig, OfflineTtsModelConfig};
use tauri::ipc::Response;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// Brücke für die Web-App, wie sie früher Electron bereitgestellt hat (siehe src/lib/tts.ts)
const BRIDGE: &str = r#"
(() => {
  const invoke = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
  window.hanziDesktop = {
    platform: navigator.userAgent.includes('Windows') ? 'win32' : 'linux',
    ttsAvailable: () => invoke('tts_available'),
    saveFile: (name, content) => invoke('save_file', { name, content }),
    openUrl: (url) => invoke('open_url', { url }),
    update: {
      info: () => invoke('update_info'),
      check: () => invoke('update_check'),
      download: () => invoke('update_download'),
      install: () => invoke('update_install'),
    },
    tts: async (text, speed) => {
      const buf = await invoke('tts', { text, speed });
      if (!buf || buf.byteLength < 8) return null;
      const sampleRate = new DataView(buf).getUint32(0, true);
      return { sampleRate, samples: new Float32Array(buf.slice(4)) };
    },
  };
})();
"#;

static TTS: OnceLock<Option<OfflineTts>> = OnceLock::new();

/// Ordner mit der Stimme: im Paket bei den Ressourcen, beim Arch-Paket unter /usr/share
fn voice_dir(app: &AppHandle) -> Option<PathBuf> {
    let mut cands: Vec<PathBuf> = Vec::new();
    if let Ok(p) = std::env::var("HANZI_WEG_VOICE") {
        cands.push(PathBuf::from(p));
    }
    if let Ok(r) = app.path().resource_dir() {
        cands.push(r.join("voice"));
    }
    cands.push(PathBuf::from("/usr/share/hanzi-weg/voice"));
    cands.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../voice"));
    cands.into_iter().find(|d| first_file(d, ACOUSTIC).is_some())
}

/// Ist die kompakte Stimme eingebaut? Der Updater bleibt dann bei dieser Variante.
fn compact_voice(app: &AppHandle) -> bool {
    voice_dir(app).is_some_and(|d| !d.join(ACOUSTIC[0]).is_file())
}

/// Volle Qualität oder kompakt (desktop/fetch-voice.sh kompakt): erkannt an den Dateinamen
const ACOUSTIC: &[&str] = &["model-steps-3.onnx", "model-steps-3.int8.onnx"];
const VOCODER: &[&str] = &["vocos-22khz-univ.onnx", "hifigan_v2.onnx"];

fn first_file(dir: &Path, names: &[&str]) -> Option<String> {
    names.iter().map(|n| dir.join(n)).find(|p| p.is_file()).map(|p| p.to_string_lossy().into_owned())
}

fn voice(app: &AppHandle) -> Option<&'static OfflineTts> {
    TTS.get_or_init(|| load_voice(&voice_dir(app)?)).as_ref()
}

fn load_voice(dir: &Path) -> Option<OfflineTts> {
    let v = |f: &str| Some(dir.join(f).to_string_lossy().into_owned());
    let fsts: Vec<String> = ["phone.fst", "date.fst", "number.fst"]
        .iter()
        .map(|f| dir.join(f))
        .filter(|p| p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    let config = OfflineTtsConfig {
        model: OfflineTtsModelConfig {
            matcha: OfflineTtsMatchaModelConfig {
                acoustic_model: first_file(dir, ACOUSTIC),
                vocoder: first_file(dir, VOCODER),
                lexicon: v("lexicon.txt"),
                tokens: v("tokens.txt"),
                dict_dir: v("dict"),
                ..Default::default()
            },
            num_threads: 2,
            ..Default::default()
        },
        rule_fsts: if fsts.is_empty() { None } else { Some(fsts.join(",")) },
        max_num_sentences: 1,
        ..Default::default()
    };
    let t = OfflineTts::create(&config);
    if t.is_none() {
        eprintln!("Offline-Stimme konnte nicht geladen werden ({})", dir.display());
    }
    t
}

/// Text sprechen: 4 Byte Abtastrate, danach die Samples als f32 (little endian)
fn synth(t: &OfflineTts, text: &str, speed: f32) -> Option<Vec<u8>> {
    let text: String = text.replace('\0', "").chars().take(500).collect();
    if text.trim().is_empty() {
        return None;
    }
    let speed = if speed.is_finite() { speed.clamp(0.3, 2.0) } else { 1.0 };
    let cfg = GenerationConfig { speed, sid: 0, ..Default::default() };
    let audio = t.generate_with_config(&text, &cfg, None::<fn(&[f32], f32) -> bool>)?;
    let samples = audio.samples();
    let mut bytes = Vec::with_capacity(4 + samples.len() * 4);
    bytes.extend_from_slice(&(audio.sample_rate() as u32).to_le_bytes());
    for s in samples {
        bytes.extend_from_slice(&s.to_le_bytes());
    }
    Some(bytes)
}

#[tauri::command]
async fn tts_available(app: AppHandle) -> bool {
    tauri::async_runtime::spawn_blocking(move || voice(&app).is_some()).await.unwrap_or(false)
}

/// Antwort als Bytes statt JSON (viel kleiner und schneller)
#[tauri::command]
async fn tts(app: AppHandle, text: String, speed: f32) -> Response {
    let out = tauri::async_runtime::spawn_blocking(move || synth(voice(&app)?, &text, speed))
    .await
    .ok()
    .flatten();
    Response::new(out.unwrap_or_default())
}

/** Sicherungsdatei in den Download-Ordner schreiben; vorhandene Dateien werden nicht überschrieben */
#[tauri::command]
fn save_file(app: AppHandle, name: String, content: String) -> Result<String, String> {
    let safe: String = name.chars().filter(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | '.')).collect();
    let safe = if safe.is_empty() || safe.starts_with('.') { "hanzi-weg-sicherung.json".to_string() } else { safe };
    let dir = app.path().download_dir().or_else(|_| app.path().home_dir()).map_err(|e| e.to_string())?;
    let (stem, ext) = match safe.rsplit_once('.') {
        Some((a, b)) => (a.to_string(), format!(".{b}")),
        None => (safe.clone(), String::new()),
    };
    let mut path = dir.join(&safe);
    let mut n = 1;
    while path.exists() {
        path = dir.join(format!("{stem}-{n}{ext}"));
        n += 1;
    }
    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

/** Nur Web-Links im Standardbrowser öffnen */
#[tauri::command]
fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("nur http(s)".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Schalter von WebKitGTK für die Bildausgabe. Ist einer davon gesetzt, entscheidet der Nutzer.
#[cfg(target_os = "linux")]
const GRAPHICS_VARS: &[&str] = &[
    "WEBKIT_DISABLE_DMABUF_RENDERER",
    "WEBKIT_DMABUF_RENDERER_FORCE_SHM",
    "WEBKIT_FORCE_DMABUF_RENDERER",
    "WEBKIT_DISABLE_COMPOSITING_MODE",
];

/// Der direkte Weg der Bilder ins Fenster (DMA-BUF) bleibt mit NVIDIA unter Wayland oft leer, und im AppImage passen
/// die mitgelieferten Bibliotheken nicht zu jedem Grafiktreiber. Dort gehen die fertigen Bilder über den
/// Arbeitsspeicher; gezeichnet wird trotzdem auf der Grafikkarte.
/// Nicht WEBKIT_DISABLE_DMABUF_RENDERER nehmen: Das schaltet die Grafikkarte ganz ab, und der Himmel ruckelt.
#[cfg(target_os = "linux")]
fn graphics_env(user_set: bool, nvidia: bool, appimage: bool) -> &'static [(&'static str, &'static str)] {
    if user_set || !(nvidia || appimage) {
        return &[];
    }
    &[
        ("WEBKIT_DMABUF_RENDERER_FORCE_SHM", "1"),
        // Das WebKitGTK von Ubuntu (steckt im AppImage) schaltet bei NVIDIA sonst von sich aus auf den Prozessor um
        ("WEBKIT_FORCE_DMABUF_RENDERER", "1"),
    ]
}

#[cfg(target_os = "linux")]
fn setup_graphics() {
    let user_set = GRAPHICS_VARS.iter().any(|v| std::env::var_os(v).is_some());
    let nvidia = Path::new("/proc/driver/nvidia/version").exists();
    let appimage = std::env::var_os("APPIMAGE").is_some();
    for (name, value) in graphics_env(user_set, nvidia, appimage) {
        std::env::set_var(name, value);
    }
}

fn main() {
    #[cfg(target_os = "linux")]
    setup_graphics();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            tts,
            tts_available,
            save_file,
            open_url,
            updater::update_info,
            updater::update_check,
            updater::update_download,
            updater::update_install
        ])
        .setup(|app| {
            updater::init(app.handle());
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Hànzì Weg")
                .inner_size(1100.0, 820.0)
                .min_inner_size(360.0, 500.0)
                .initialization_script(BRIDGE)
                // Links nach außen (z. B. GitHub-Token erstellen) im Standardbrowser öffnen
                .on_navigation(move |url| {
                    let internal = matches!(url.scheme(), "tauri" | "asset")
                        || url.host_str() == Some("tauri.localhost")
                        || (cfg!(debug_assertions) && url.host_str() == Some("localhost"));
                    if !internal && matches!(url.scheme(), "http" | "https") {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                        return false;
                    }
                    internal
                })
                .build()?;
            // Stimme im Hintergrund vorladen, damit das erste Wort sofort kommt
            let h = app.handle().clone();
            std::thread::spawn(move || {
                voice(&h);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Hànzì Weg konnte nicht starten");
}

#[cfg(test)]
mod tests {
    #[cfg(target_os = "linux")]
    #[test]
    fn grafik_bleibt_auf_der_grafikkarte() {
        use super::graphics_env;
        for (nvidia, appimage) in [(true, false), (false, true), (true, true)] {
            let env = graphics_env(false, nvidia, appimage);
            assert!(env.contains(&("WEBKIT_DMABUF_RENDERER_FORCE_SHM", "1")));
            assert!(env.contains(&("WEBKIT_FORCE_DMABUF_RENDERER", "1")));
            assert!(env.iter().all(|(name, _)| *name != "WEBKIT_DISABLE_DMABUF_RENDERER"));
        }
        assert!(graphics_env(false, false, false).is_empty());
        assert!(graphics_env(true, true, true).is_empty());
    }

    /// `cargo test -- --ignored` mit geladener Stimme (desktop/fetch-voice.sh; andere Variante über HANZI_WEG_VOICE)
    #[test]
    #[ignore]
    fn spricht() {
        let dir = std::env::var("HANZI_WEG_VOICE")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|_| std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../voice"));
        let t = super::load_voice(&dir).expect("Stimme");
        let b = super::synth(&t, "你好，我们去吃饭吧。", 1.0).expect("Audio");
        let rate = u32::from_le_bytes([b[0], b[1], b[2], b[3]]);
        let secs = (b.len() - 4) as f32 / 4.0 / rate as f32;
        println!("Abtastrate {rate}, {secs:.2} s");
        assert!(rate > 8000 && secs > 0.5 && secs < 10.0);
        assert!(super::synth(&t, "\0 ", 1.0).is_none());
    }
}
