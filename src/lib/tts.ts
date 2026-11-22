import { getState } from './store';

let voices: SpeechSynthesisVoice[] = [];
const voiceListeners = new Set<() => void>();

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

function refreshVoices() {
  if (!ttsSupported) return;
  voices = window.speechSynthesis.getVoices();
  voiceListeners.forEach((l) => l());
}

if (ttsSupported) {
  refreshVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  // manche Browser liefern die Liste verzögert
  setTimeout(refreshVoices, 500);
  setTimeout(refreshVoices, 2000);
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
  const synth = window.speechSynthesis;
  synth.cancel();
  const id = ++speakingId;
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    const v = currentVoice();
    if (v) u.voice = v;
    u.lang = v?.lang || 'zh-CN';
    const base = opts.rate ?? getState().settings.rate;
    u.rate = opts.slow ? Math.max(0.4, base * 0.6) : base;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (id === speakingId) speakListeners.forEach((l) => l(false, text));
      resolve();
    };
    u.onend = finish;
    u.onerror = finish;
    speakListeners.forEach((l) => l(true, text));
    // Sicherheitsnetz, falls onend nie kommt (manche Android-Versionen)
    setTimeout(finish, 1500 + text.length * 600);
    // Chrome-Bug: direkt nach cancel() geht speak manchmal verloren
    setTimeout(() => synth.speak(u), 30);
  });
}

export function stopSpeaking() {
  if (ttsSupported) window.speechSynthesis.cancel();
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
