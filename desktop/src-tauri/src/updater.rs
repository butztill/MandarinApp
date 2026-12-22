//! Updater: sucht auf Wunsch nach einer neuen Version und installiert sie erst auf Knopfdruck.
//!
//! Jedes Release enthält `update.json`: Versionsnummer, Dateinamen, Größen und SHA-256-Summen, unterschrieben
//! mit dem Signierschlüssel der Android-App (siehe scripts/SignUpdate.java). Geladen wird nur, was in einer
//! gültig unterschriebenen, neueren Liste steht, und zwar dieselbe Paketart und Stimme wie installiert.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use ring::digest::{Context, SHA256};
use ring::signature::{UnparsedPublicKey, RSA_PKCS1_2048_8192_SHA256};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

const RELEASES: &str = "https://github.com/butztill/MandarinApp/releases";
/// Öffentlicher Schlüssel (PKCS#1), passend zum Zertifikat der APK
const PUBLIC_KEY: &[u8] = include_bytes!("../update-key.der");
const APP_ID: &str = "de.hanziweg.app";

#[derive(Deserialize)]
struct Envelope {
    /// JSON als Text, damit genau die unterschriebenen Bytes geprüft werden
    payload: String,
    sig: String,
}

#[derive(Deserialize, Clone)]
struct Manifest {
    app: String,
    version: String,
    build: u64,
    files: HashMap<String, Entry>,
}

#[derive(Deserialize, Clone)]
struct Entry {
    file: String,
    size: u64,
    sha256: String,
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Kind {
    Arch,
    AppImage,
    Windows,
    Portable,
}

#[derive(Clone, PartialEq, Debug)]
struct Target {
    kind: Kind,
    compact: bool,
}

impl Target {
    /// Schlüssel in `update.json`
    fn key(&self) -> String {
        let base = match self.kind {
            Kind::Arch => "arch",
            Kind::AppImage => "appimage",
            Kind::Windows => "windows",
            Kind::Portable => "portable",
        };
        if self.compact { format!("{base}-kompakt") } else { base.into() }
    }
}

#[derive(Serialize)]
pub struct Info {
    build: u64,
    version: String,
    /// Paketart mit Stimme; `null`, wenn sich diese Installation nicht selbst erneuern kann
    target: Option<String>,
}

#[derive(Serialize)]
pub struct Update {
    build: u64,
    version: String,
    size: u64,
}

/// Geladene und geprüfte Datei, die auf „Installieren“ wartet
struct Ready {
    path: PathBuf,
    entry: Entry,
}

#[derive(Default)]
pub struct State(Mutex<Option<Ready>>);

type Res<T> = Result<T, String>;

pub fn init(app: &AppHandle) {
    app.manage(State::default());
    // Reste vom letzten Update: geladen, aber nie installiert, oder gerade eben installiert
    if let Some(part) = std::env::current_exe().ok().and_then(|e| appimage_path(&e)).map(|i| part_path(&i)) {
        let _ = fs::remove_file(part);
    }
    if let Ok(cache) = app.path().app_cache_dir() {
        let _ = fs::remove_dir_all(cache.join("update"));
    }
    #[cfg(windows)]
    if let Some(dir) = std::env::current_exe().ok().and_then(|e| e.parent().map(Path::to_path_buf)) {
        if !dir.join("uninstall.exe").is_file() {
            std::thread::spawn(move || portable::clean(&dir));
        }
    }
}

/// Nur in Entwicklungs-Builds: Adresse, Schlüssel und Versionsnummer zum Testen austauschen
fn dev_env(name: &str) -> Option<String> {
    if cfg!(debug_assertions) { std::env::var(name).ok() } else { None }
}

fn base_url() -> String {
    dev_env("HANZI_WEG_UPDATE_URL").unwrap_or_else(|| RELEASES.into())
}

fn public_key() -> Vec<u8> {
    dev_env("HANZI_WEG_UPDATE_KEY").and_then(|p| fs::read(p).ok()).unwrap_or_else(|| PUBLIC_KEY.to_vec())
}

/// Build-Nummer aus der Version 1.<Nummer>.0; 0 bei selbst gebauten Versionen
fn current_build(app: &AppHandle) -> u64 {
    dev_env("HANZI_WEG_BUILD").and_then(|b| b.parse().ok()).unwrap_or(app.package_info().version.minor)
}

fn detect(app: &AppHandle) -> Option<Target> {
    let exe = std::env::current_exe().ok()?;
    if cfg!(windows) {
        let installed = exe.parent()?.join("uninstall.exe").is_file();
        let kind = if installed { Kind::Windows } else { Kind::Portable };
        return Some(Target { kind, compact: crate::compact_voice(app) });
    }
    if appimage_path(&exe).is_some() {
        return Some(Target { kind: Kind::AppImage, compact: crate::compact_voice(app) });
    }
    let out = std::process::Command::new("pacman").arg("-Qoq").arg(&exe).output().ok()?;
    if !out.status.success() {
        return None;
    }
    arch_target(&String::from_utf8_lossy(&out.stdout))
}

fn arch_target(owner: &str) -> Option<Target> {
    match owner.trim() {
        "hanzi-weg" => Some(Target { kind: Kind::Arch, compact: false }),
        "hanzi-weg-kompakt" => Some(Target { kind: Kind::Arch, compact: true }),
        _ => None,
    }
}

/// Pfad der laufenden AppImage-Datei. Die Variablen erbt auch ein Programm, das aus einem anderen
/// AppImage gestartet wurde, deshalb muss das eigene Programm im eingehängten Ordner liegen.
fn appimage_path(exe: &Path) -> Option<PathBuf> {
    let image = PathBuf::from(std::env::var_os("APPIMAGE")?);
    let dir = PathBuf::from(std::env::var_os("APPDIR")?).canonicalize().ok()?;
    (exe.starts_with(dir) && image.is_file()).then_some(image)
}

/// Zwischenablage für das neue AppImage, versteckt neben dem alten
fn part_path(image: &Path) -> PathBuf {
    let name = image.file_name().unwrap_or_default().to_string_lossy();
    image.with_file_name(format!(".{name}.part"))
}

// ---------- Liste laden und prüfen ----------

fn unhex(s: &str) -> Option<Vec<u8>> {
    if s.len() % 2 != 0 || !s.is_ascii() {
        return None;
    }
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).ok()).collect()
}

fn parse_manifest(raw: &[u8], key: &[u8]) -> Res<Manifest> {
    let bad = || "Die Update-Liste ist beschädigt.".to_string();
    let env: Envelope = serde_json::from_slice(raw).map_err(|_| bad())?;
    let sig = unhex(&env.sig).ok_or_else(bad)?;
    UnparsedPublicKey::new(&RSA_PKCS1_2048_8192_SHA256, key)
        .verify(env.payload.as_bytes(), &sig)
        .map_err(|_| "Die Signatur der Update-Liste stimmt nicht. Es wurde nichts geladen.".to_string())?;
    let m: Manifest = serde_json::from_str(&env.payload).map_err(|_| bad())?;
    let version_ok = !m.version.is_empty() && m.version.chars().all(|c| c.is_ascii_digit() || c == '.');
    let files_ok = m.files.values().all(|e| {
        !e.file.starts_with('.') && e.file.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    });
    if m.app != APP_ID || !version_ok || !files_ok {
        return Err(bad());
    }
    Ok(m)
}

fn get(url: &str) -> Result<ureq::Response, ureq::Error> {
    ureq::AgentBuilder::new()
        .https_only(!cfg!(debug_assertions))
        .try_proxy_from_env(true)
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(30))
        .build()
        .get(url)
        .call()
}

/// Neueste Liste, falls sie neuer ist als die laufende Version
fn newer(app: &AppHandle) -> Res<Option<Manifest>> {
    let current = current_build(app);
    let res = match get(&format!("{}/latest/download/update.json", base_url())) {
        Ok(r) => r,
        // Release ohne Update-Liste
        Err(ureq::Error::Status(404, _)) => return Ok(None),
        Err(ureq::Error::Status(code, _)) => return Err(format!("GitHub antwortet mit Fehler {code}.")),
        Err(_) => return Err("Keine Verbindung zu GitHub.".into()),
    };
    let mut raw = Vec::new();
    res.into_reader().take(256 * 1024).read_to_end(&mut raw).map_err(|_| "Verbindung abgebrochen.".to_string())?;
    let m = parse_manifest(&raw, &public_key())?;
    Ok((current > 0 && m.build > current).then_some(m))
}

// ---------- Datei laden und prüfen ----------

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Liest `src` bis zum Ende, schreibt nach `out` und vergleicht Größe und Prüfsumme
fn copy_checked(src: &mut dyn Read, out: &mut dyn Write, entry: &Entry, mut progress: impl FnMut(u64)) -> Res<()> {
    let mut ctx = Context::new(&SHA256);
    let mut buf = vec![0u8; 128 * 1024];
    let mut done = 0u64;
    loop {
        let n = src.read(&mut buf).map_err(|_| "Verbindung beim Laden abgebrochen.".to_string())?;
        if n == 0 {
            break;
        }
        done += n as u64;
        if done > entry.size {
            break;
        }
        ctx.update(&buf[..n]);
        out.write_all(&buf[..n]).map_err(|e| format!("Speichern fehlgeschlagen: {e}"))?;
        progress(done);
    }
    if done != entry.size || !hex(ctx.finish().as_ref()).eq_ignore_ascii_case(&entry.sha256) {
        return Err("Die Prüfsumme stimmt nicht. Die Datei wurde verworfen.".into());
    }
    Ok(())
}

/// Eigener Ordner im Cache, nur für den angemeldeten Benutzer zugänglich
fn update_dir(app: &AppHandle) -> Res<PathBuf> {
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("update");
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).map_err(|e| format!("Ordner für das Update fehlt: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?;
    }
    Ok(dir)
}

fn send_progress(app: &AppHandle, share: f64) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval(format!("window.dispatchEvent(new CustomEvent('hanzi-update-progress', {{ detail: {share:.3} }}))"));
    }
}

fn download(app: &AppHandle) -> Res<Update> {
    let state = app.state::<State>();
    let mut slot = state.0.try_lock().map_err(|_| "Das Update läuft schon.".to_string())?;
    let target = detect(app).ok_or("Diese Installation kann sich nicht selbst erneuern.")?;
    // Die Liste hier noch einmal holen und prüfen, statt sich auf die Oberfläche zu verlassen
    let m = newer(app)?.ok_or("Du hast schon die neueste Version.")?;
    let entry = m.files.get(&target.key()).cloned().ok_or("Für deine Paketart gibt es noch keine neue Datei.")?;

    // Das AppImage wird am Ende durch Umbenennen ersetzt, das geht nur im selben Ordner
    let path = match target.kind {
        Kind::AppImage => {
            let image = std::env::current_exe().ok().and_then(|e| appimage_path(&e)).ok_or("AppImage nicht gefunden.")?;
            part_path(&image)
        }
        _ => update_dir(app)?.join(&entry.file),
    };
    let res = get(&format!("{}/download/v{}/{}", base_url(), m.version, entry.file)).map_err(|e| match e {
        ureq::Error::Status(code, _) => format!("GitHub antwortet mit Fehler {code}."),
        _ => "Keine Verbindung zu GitHub.".into(),
    })?;
    let mut out = File::create(&path).map_err(|e| format!("Im Ordner der App lässt sich nichts speichern: {e}"))?;
    let mut last = 0;
    let result = copy_checked(&mut res.into_reader(), &mut out, &entry, |done| {
        let percent = done * 100 / entry.size.max(1);
        if percent != last {
            last = percent;
            send_progress(app, percent as f64 / 100.0);
        }
    })
    .and_then(|_| out.sync_all().map_err(|e| e.to_string()));
    drop(out);
    if let Err(e) = result {
        let _ = fs::remove_file(&path);
        return Err(e);
    }
    let update = Update { build: m.build, version: m.version, size: entry.size };
    *slot = Some(Ready { path, entry });
    Ok(update)
}

// ---------- Installieren ----------

fn install(app: &AppHandle) -> Res<()> {
    let state = app.state::<State>();
    let slot = state.0.try_lock().map_err(|_| "Das Update läuft schon.".to_string())?;
    let ready = slot.as_ref().ok_or("Das Update muss zuerst geladen werden.")?;
    // Zwischen Laden und Installieren kann Zeit vergehen: noch einmal prüfen
    let mut f = File::open(&ready.path).map_err(|_| "Die geladene Datei fehlt. Bitte noch einmal laden.".to_string())?;
    copy_checked(&mut f, &mut std::io::sink(), &ready.entry, |_| {})?;
    drop(f);

    match detect(app).ok_or("Diese Installation kann sich nicht selbst erneuern.")?.kind {
        Kind::AppImage => {
            let image = std::env::current_exe().ok().and_then(|e| appimage_path(&e)).ok_or("AppImage nicht gefunden.")?;
            replace_appimage(&ready.path, &image)?;
            app.request_restart();
        }
        Kind::Arch => {
            pacman_install(&ready.path)?;
            app.request_restart();
        }
        Kind::Windows => {
            // Wie der offizielle Tauri-Updater: Fortschritt zeigen, nichts fragen, danach die App starten
            std::process::Command::new(&ready.path)
                .args(["/P", "/R", "/UPDATE"])
                .spawn()
                .map_err(|e| format!("Der Installer startet nicht: {e}"))?;
            app.exit(0);
        }
        Kind::Portable => {
            #[cfg(windows)]
            {
                let exe = std::env::current_exe().map_err(|e| e.to_string())?;
                portable::replace(&ready.path, exe.parent().ok_or("Ordner der App nicht gefunden.")?)?;
                app.request_restart();
            }
        }
    }
    Ok(())
}

/// Neue Datei an die Stelle der alten setzen. Der Name bleibt, damit Verknüpfungen weiter funktionieren.
fn replace_appimage(new: &Path, image: &Path) -> Res<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(new, fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
    }
    fs::rename(new, image).map_err(|e| format!("Das AppImage lässt sich nicht ersetzen: {e}"))
}

/// Das Arch-Paket gehört pacman, also installiert auch pacman. Das Passwort fragt das System ab (polkit).
fn pacman_install(package: &Path) -> Res<()> {
    let manual = format!("sudo pacman -U '{}'", package.display());
    let out = std::process::Command::new("pkexec")
        .args(["pacman", "-U", "--noconfirm", "--"])
        .arg(package)
        .output()
        .map_err(|_| format!("Die Passwortabfrage (polkit) fehlt. Die geprüfte Datei installierst du im Terminal mit: {manual}"))?;
    match out.status.code() {
        Some(0) => Ok(()),
        Some(126) => Err("Abgebrochen. Es wurde nichts verändert.".into()),
        Some(127) => Err(format!("Die Anmeldung hat nicht geklappt. Im Terminal geht es mit: {manual}")),
        _ => {
            let err = String::from_utf8_lossy(&out.stderr);
            let line = err.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("unbekannter Fehler");
            Err(format!("pacman meldet: {line}. Im Terminal geht es mit: {manual}"))
        }
    }
}

/// Portable Windows-Version: Dateien im laufenden Ordner austauschen
#[cfg(any(windows, test))]
mod portable {
    use super::*;

    const OLD: &str = "hanzi-alt";
    const STAGE: &str = ".hanzi-update";

    fn old_name(p: &Path) -> PathBuf {
        let mut n = p.as_os_str().to_owned();
        n.push(".");
        n.push(OLD);
        n.into()
    }

    fn same(a: &Path, b: &Path) -> bool {
        let digest = |p: &Path| -> Option<Vec<u8>> {
            let mut f = File::open(p).ok()?;
            let mut ctx = Context::new(&SHA256);
            let mut buf = vec![0u8; 128 * 1024];
            loop {
                match f.read(&mut buf).ok()? {
                    0 => return Some(ctx.finish().as_ref().to_vec()),
                    n => ctx.update(&buf[..n]),
                }
            }
        };
        let len = |p: &Path| fs::metadata(p).ok().map(|m| m.len());
        len(a).is_some() && len(a) == len(b) && digest(a).is_some_and(|d| Some(d) == digest(b))
    }

    /// Erst alles auspacken, dann tauschen. Laufende Programme kann Windows nicht überschreiben, aber umbenennen.
    /// Geht etwas schief, kommen die alten Dateien zurück.
    pub fn replace(zip: &Path, dir: &Path) -> Res<()> {
        let stage = dir.join(STAGE);
        let result = unpack(zip, &stage).and_then(|files| swap(&files, &stage, dir));
        let _ = fs::remove_dir_all(&stage);
        result
    }

    fn unpack(zip: &Path, stage: &Path) -> Res<Vec<PathBuf>> {
        let bad = |e: &dyn std::fmt::Display| format!("Das Update lässt sich nicht auspacken: {e}");
        let _ = fs::remove_dir_all(stage);
        let mut archive = zip::ZipArchive::new(File::open(zip).map_err(|e| bad(&e))?).map_err(|e| bad(&e))?;
        let mut files = Vec::new();
        for i in 0..archive.len() {
            let mut item = archive.by_index(i).map_err(|e| bad(&e))?;
            if item.is_dir() {
                continue;
            }
            let full = item.enclosed_name().ok_or_else(|| bad(&"ungültiger Pfad"))?;
            // In der ZIP liegt alles in einem Ordner „HanziWeg“
            let rel: PathBuf = full.components().skip(1).collect();
            let to = stage.join(&rel);
            fs::create_dir_all(to.parent().unwrap_or(stage)).map_err(|e| bad(&e))?;
            let mut out = File::create(&to).map_err(|e| bad(&e))?;
            std::io::copy(&mut item, &mut out).map_err(|e| bad(&e))?;
            files.push(rel);
        }
        if !files.iter().any(|f| f == Path::new("hanzi-weg.exe")) {
            return Err(bad(&"hanzi-weg.exe fehlt"));
        }
        Ok(files)
    }

    fn swap(files: &[PathBuf], stage: &Path, dir: &Path) -> Res<()> {
        let mut done: Vec<&PathBuf> = Vec::new();
        for rel in files {
            let (new, target) = (stage.join(rel), dir.join(rel));
            // Die Stimme ändert sich selten und ist gerade geladen: gleiche Dateien nicht anfassen
            if same(&new, &target) {
                continue;
            }
            if let Err(e) = swap_one(&new, &target) {
                for r in done.into_iter().rev() {
                    let _ = fs::remove_file(dir.join(r));
                    let _ = fs::rename(old_name(&dir.join(r)), dir.join(r));
                }
                return Err(format!("Dateien lassen sich nicht ersetzen, die alte Version bleibt: {e}"));
            }
            done.push(rel);
        }
        Ok(())
    }

    fn swap_one(new: &Path, target: &Path) -> std::io::Result<()> {
        if let Some(p) = target.parent() {
            fs::create_dir_all(p)?;
        }
        let old = old_name(target);
        let existed = target.exists();
        if existed {
            let _ = fs::remove_file(&old);
            fs::rename(target, &old)?;
        }
        fs::rename(new, target).inspect_err(|_| {
            if existed {
                let _ = fs::rename(&old, target);
            }
        })
    }

    /// Alte Dateien vom letzten Update löschen (beim nächsten Start, dann laufen sie nicht mehr)
    pub fn clean(dir: &Path) {
        let Ok(items) = fs::read_dir(dir) else { return };
        for p in items.flatten().map(|i| i.path()) {
            if p.is_dir() && p.file_name().is_some_and(|n| n == "voice" || n == "dict") {
                clean(&p);
            } else if p.extension().is_some_and(|e| e == OLD) {
                let _ = fs::remove_file(&p);
            }
        }
    }
}

// ---------- Befehle für die Web-App ----------

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Res<T> + Send + 'static) -> Res<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn update_info(app: AppHandle) -> Res<Info> {
    blocking(move || {
        let build = current_build(&app);
        Ok(Info { build, version: format!("1.{build}"), target: detect(&app).map(|t| t.key()) })
    })
    .await
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Res<Option<Update>> {
    blocking(move || {
        let Some(m) = newer(&app)? else { return Ok(None) };
        let size = match detect(&app) {
            // Für diese Paketart (noch) keine Datei: nichts melden
            Some(t) => match m.files.get(&t.key()) {
                Some(e) => e.size,
                None => return Ok(None),
            },
            None => 0,
        };
        Ok(Some(Update { build: m.build, version: m.version, size }))
    })
    .await
}

#[tauri::command]
pub async fn update_download(app: AppHandle) -> Res<Update> {
    blocking(move || download(&app)).await
}

#[tauri::command]
pub async fn update_install(app: AppHandle) -> Res<()> {
    blocking(move || install(&app)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    // Mit einem Wegwerf-Schlüssel erzeugt: scripts/SignUpdate.java, siehe tests/fixtures/update
    const KEY: &[u8] = include_bytes!("../../../tests/fixtures/update/key.der");
    const SIGNED: &str = include_str!("../../../tests/fixtures/update/update.json");

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("hanzi-weg-test-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn entry(data: &[u8]) -> Entry {
        let sha256 = hex(ring::digest::digest(&SHA256, data).as_ref());
        Entry { file: "x".into(), size: data.len() as u64, sha256 }
    }

    #[test]
    fn echte_signatur_gilt() {
        let m = parse_manifest(SIGNED.as_bytes(), KEY).unwrap();
        assert_eq!((m.version.as_str(), m.build), ("1.99", 99));
        for kind in [Kind::Arch, Kind::AppImage, Kind::Windows, Kind::Portable] {
            for compact in [false, true] {
                let key = Target { kind, compact }.key();
                assert!(m.files.contains_key(&key), "{key} fehlt");
                assert_eq!(m.files[&key].file.contains("kompakt"), compact, "{key}");
            }
        }
    }

    #[test]
    fn veraenderte_liste_faellt_durch() {
        assert!(parse_manifest(SIGNED.replace("1.99", "1.98").as_bytes(), KEY).is_err());
        // anderer Schlüssel
        assert!(parse_manifest(SIGNED.as_bytes(), PUBLIC_KEY).is_err());
        assert!(parse_manifest(b"{}", KEY).is_err());
    }

    #[test]
    fn pruefsumme() {
        let e = entry(b"hallo");
        let mut out = Vec::new();
        assert!(copy_checked(&mut &b"hallo"[..], &mut out, &e, |_| {}).is_ok());
        assert_eq!(out, b"hallo");
        for wrong in [&b"hallO"[..], b"hall", b"hallo!", b""] {
            assert!(copy_checked(&mut &wrong[..], &mut std::io::sink(), &e, |_| {}).is_err());
        }
    }

    #[test]
    fn arch_paket_behaelt_die_stimme() {
        assert_eq!(arch_target("hanzi-weg\n").unwrap().key(), "arch");
        assert_eq!(arch_target("hanzi-weg-kompakt\n").unwrap().key(), "arch-kompakt");
        assert!(arch_target("bash\n").is_none());
    }

    fn zip_with(path: &Path, files: &[(&str, &str)]) {
        let mut z = zip::ZipWriter::new(File::create(path).unwrap());
        for (name, data) in files {
            z.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(data.as_bytes()).unwrap();
        }
        z.finish().unwrap();
    }

    #[test]
    fn portable_tauscht_dateien() {
        let d = temp("portable");
        let app = d.join("app");
        fs::create_dir_all(app.join("voice")).unwrap();
        fs::write(app.join("hanzi-weg.exe"), "alt").unwrap();
        fs::write(app.join("voice/modell"), "gleich").unwrap();
        fs::write(app.join("notiz.txt"), "bleibt").unwrap();
        let z = d.join("neu.zip");
        zip_with(&z, &[("HanziWeg/hanzi-weg.exe", "neu"), ("HanziWeg/voice/modell", "gleich"), ("HanziWeg/voice/extra", "dazu")]);
        // Die geladene Stimme ist geöffnet und darf nicht stören
        let _open = File::open(app.join("voice/modell")).unwrap();
        portable::replace(&z, &app).unwrap();
        let read = |f: &str| fs::read_to_string(app.join(f)).unwrap();
        assert_eq!((read("hanzi-weg.exe"), read("voice/extra"), read("notiz.txt")), ("neu".into(), "dazu".into(), "bleibt".into()));
        assert!(app.join("hanzi-weg.exe.hanzi-alt").exists());
        assert!(!app.join("voice/modell.hanzi-alt").exists());
        portable::clean(&app);
        assert!(!app.join("hanzi-weg.exe.hanzi-alt").exists());
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn portable_macht_fehler_rueckgaengig() {
        let d = temp("zurueck");
        let app = d.join("app");
        fs::create_dir_all(&app).unwrap();
        fs::write(app.join("hanzi-weg.exe"), "alt").unwrap();
        // „voice“ ist hier eine Datei, der Ordner lässt sich also nicht anlegen
        fs::write(app.join("voice"), "im Weg").unwrap();
        let z = d.join("neu.zip");
        zip_with(&z, &[("HanziWeg/hanzi-weg.exe", "neu"), ("HanziWeg/voice/modell", "x")]);
        assert!(portable::replace(&z, &app).is_err());
        assert_eq!(fs::read_to_string(app.join("hanzi-weg.exe")).unwrap(), "alt");
        zip_with(&z, &[("HanziWeg/../../boese", "x"), ("HanziWeg/hanzi-weg.exe", "neu")]);
        assert!(portable::replace(&z, &app).is_err());
        assert_eq!(fs::read_to_string(app.join("hanzi-weg.exe")).unwrap(), "alt");
        fs::remove_dir_all(d).unwrap();
    }
}
