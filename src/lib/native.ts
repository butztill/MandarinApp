import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isNativeApp = Capacitor.isNativePlatform();

/** Desktop-App (Tauri): Dateien und Links gehen über die Hülle, weil das Web-Fenster dort keine Downloads oder neuen Fenster kennt */
const desktopShell = typeof window !== 'undefined'
  ? (window as unknown as { hanziDesktop?: { saveFile?: (name: string, content: string) => Promise<string>; openUrl?: (url: string) => Promise<void> } }).hanziDesktop
  : undefined;

/** Android-Zurück-Taste: im Verlauf zurück, auf der Startseite die App schließen */
export function setupNative() {
  if (!isNativeApp) return;
  void App.addListener('backButton', () => {
    const popover = document.querySelector('.popover-backdrop, .modal-backdrop') as HTMLElement | null;
    if (popover) {
      popover.click();
      return;
    }
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash || hash === '/') void App.exitApp();
    else if (/^\/(practice|read|dict|profile)$/.test(hash)) window.location.hash = '/';
    else window.history.back();
  });
}

/** Sicherungsdatei speichern: im Browser als Download, in der App über „Teilen“ */
export async function saveTextFile(name: string, content: string): Promise<string> {
  if (isNativeApp) {
    const res = await Filesystem.writeFile({ path: name, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, text: 'Hànzì Weg – Sicherung', url: res.uri, dialogTitle: 'Sicherung speichern oder senden' });
    return 'Wähle im Teilen-Menü z. B. „In Drive speichern“ oder „Dateien“.';
  }
  if (desktopShell?.saveFile) return `Gespeichert unter ${await desktopShell.saveFile(name, content)}`;
  const blob = new Blob([content], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return 'Sicherung heruntergeladen.';
}

/** Bild speichern: im Browser als PNG-Download, in der Android-App über „Teilen“, am Desktop als SVG-Datei */
export async function saveSvgImage(name: string, svg: string, width: number, height: number): Promise<string> {
  // Die Desktop-Hülle kann nur Textdateien ablegen
  if (desktopShell?.saveFile) return `Gespeichert unter ${await desktopShell.saveFile(`${name}.svg`, svg)}`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/png');
  if (isNativeApp) {
    const res = await Filesystem.writeFile({ path: `${name}.png`, data: url.split(',')[1], directory: Directory.Cache });
    await Share.share({ title: name, url: res.uri, dialogTitle: 'Urkunde speichern oder senden' });
    return '';
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.png`;
  a.click();
  return 'Bild heruntergeladen.';
}

/** Link im System-Browser öffnen (Android: externer Browser, Desktop: Standardbrowser) */
export function openExternal(url: string) {
  if (isNativeApp) window.location.href = url;
  else if (desktopShell?.openUrl) void desktopShell.openUrl(url);
  else window.open(url, '_blank', 'noopener');
}
