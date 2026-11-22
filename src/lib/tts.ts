import { getState } from './store';
import { Capacitor } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

/** Läuft die App als installierte Android-App? */
export const isNative = Capacitor.isNativePlatform();

let voices: SpeechSynthesisVoice[] = [];
/** Original-Reihenfolge der nativen Stimmen (Index wird an das Plugin übergeben) */
let nativeVoices: SpeechSynthesisVoice[] = [];
const voiceListeners = new Set<() => void>();

export const ttsSupported = isNative || (typeof window !== 'undefined' && 'speechSynthesis' in window);

function refreshVoices() {
  if (isNative) {
    TextToSpeech.getSupportedVoices()
      .then((r) => {
        nativeVoices = r.voices || [];
        voices = nativeVoices.slice();
        voiceListeners.forEach((l) => l());
      })
      .catch(() => undefined);
    return;
  }
  if (!ttsSupported) return;
  voices = window.speechSynthesis.getVoices();
  voiceListeners.forEach((l) => l());
}

if (ttsSupported) {
  refreshVoices();
  if (!isNative) window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  // manche Systeme liefern die Liste verzögert
  setTimeout(refreshVoices, 500);
  setTimeout(refreshVoices, 2500);
}

/** Erneut nach Stimmen suchen (z. B. nach der Installation einer Stimme) */
export function reloadVoices() {
  refreshVoices();
}

/** Android: Dialog zum Installieren von Sprachdaten öffnen */
export async function openVoiceInstall() {
  if (isNative) await TextToSpeech.openInstall().catch(() => undefined);
}

/** Android: Ist Chinesisch in der TTS-Engine verfügbar? */
export async function nativeChineseSupported(): Promise<boolean | null> {
  if (!isNative) return null;
  try {
    const r = await TextToSpeech.isLanguageSupported({ lang: 'zh-CN' });
    return r.supported;
  } catch {
    return null;
  }
}

const isChinese = (v: SpeechSynthesisVoice) => /^(zh|cmn)([-_](CN|Hans|SG)|$)/i.test(v.lang) || /^zh[-_]?CN/i.test(v.lang);
const isAnyChinese = (v: SpeechSynthesisVoice) => /^(zh|cmn)/i.test(v.lang);

export function chineseVoices(): SpeechSynthesisVoice[] {
  const list = voices.filter(isAnyChinese);
  // Festland-Stimmen zuerst, lokale (offline) zuerst
  return list.sort((a, b) => {
    const sa = (isChinese(a) ? 0 : 2) + (a.localService ? 0 : 1);
    const sb = (isChinese(b) ? 0 : 2) + (b.localService ? 0 : 1);
    return sa - sb;
  });
}

export function onVoicesChanged(l: () => void) {
  voiceListeners.add(l);
  return () => {
    voiceListeners.delete(l);
  };
}

export function currentVoice(): SpeechSynthesisVoice | undefined {
  const uri = getState().settings.voiceURI;
  const list = chineseVoices();
  return list.find((v) => v.voiceURI === uri) || list[0];
}

let speakingId = 0;
const speakListeners = new Set<(speaking: boolean, text: string) => void>();
export function onSpeaking(l: (speaking: boolean, text: string) => void) {
  speakListeners.add(l);
  return () => {
    speakListeners.delete(l);
  };
}

/** Text auf Chinesisch vorlesen. Gibt ein Promise zurück, das am Ende erfüllt wird. */
export function speak(text: string, opts: { rate?: number; slow?: boolean } = {}): Promise<void> {
  if (!ttsSupported || !text) return Promise.resolve();
  const id = ++speakingId;
  const base = opts.rate ?? getState().settings.rate;
  const rate = opts.slow ? Math.max(0.4, base * 0.6) : base;
  const v = currentVoice();
  let done = false;
  const finish = (resolve: () => void) => {
    if (done) return;
    done = true;
    if (id === speakingId) speakListeners.forEach((l) => l(false, text));
    resolve();
  };

  if (isNative) {
    return new Promise((resolve) => {
      speakListeners.forEach((l) => l(true, text));
      const idx = v ? nativeVoices.indexOf(v) : -1;
      TextToSpeech.speak({
        text,
        lang: v?.lang || 'zh-CN',
        rate,
        pitch: 1,
        volume: 1,
        ...(idx >= 0 ? { voice: idx } : {}),
        category: 'playback',
      })
        .catch(() => undefined)
        .finally(() => finish(resolve));
      setTimeout(() => finish(resolve), 3000 + text.length * 700);
    });
  }

  const synth = window.speechSynthesis;
  synth.cancel();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    if (v) u.voice = v;
    u.lang = v?.lang || 'zh-CN';
    u.rate = rate;
    u.onend = () => finish(resolve);
    u.onerror = () => finish(resolve);
    speakListeners.forEach((l) => l(true, text));
    // Sicherheitsnetz, falls onend nie kommt (manche Android-Versionen)
    setTimeout(() => finish(resolve), 1500 + text.length * 600);
    // Chrome-Bug: direkt nach cancel() geht speak manchmal verloren
    setTimeout(() => synth.speak(u), 30);
  });
}

export function stopSpeaking() {
  if (isNative) void TextToSpeech.stop().catch(() => undefined);
  else if (ttsSupported) window.speechSynthesis.cancel();
  speakingId++;
}

export async function speakSequence(texts: string[], onIndex?: (i: number) => void, cancelled?: () => boolean) {
  for (let i = 0; i < texts.length; i++) {
    if (cancelled?.()) return;
    onIndex?.(i);
    await speak(texts[i]);
    await new Promise((r) => setTimeout(r, 350));
  }
  onIndex?.(-1);
}

// ---------- Spracherkennung (optional, oft nur online) ----------
type RecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export function getRecognition(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function recognizeOnce(timeoutMs = 7000): Promise<string[]> {
  const Ctor = getRecognition();
  if (!Ctor) return Promise.reject(new Error('unsupported'));
  return new Promise((resolve, reject) => {
    const r = new Ctor();
    r.lang = 'zh-CN';
    r.interimResults = false;
    r.maxAlternatives = 5;
    let settled = false;
    const timer = setTimeout(() => {
      try { r.stop(); } catch { /* */ }
    }, timeoutMs);
    r.onresult = (e) => {
      settled = true;
      clearTimeout(timer);
      const alts: string[] = [];
      const res = e.results[0];
      for (let i = 0; i < res.length; i++) alts.push(res[i].transcript);
      resolve(alts);
    };
    r.onerror = (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(e.error));
    };
    r.onend = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve([]);
      }
    };
    r.start();
  });
}
