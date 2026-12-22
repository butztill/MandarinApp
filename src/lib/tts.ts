import { getState } from './store';
import { stripTones, toneOf } from './pinyin';
import { timeStretch } from './stretch';
import SYL_AUDIO from '../data/syl-audio.json';
import { WORDS, CHARS } from '../data';
import { Capacitor } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

/** Läuft die App als installierte Android-App? */
export const isNative = Capacitor.isNativePlatform();

/** Desktop-App (Tauri) mit eingebauter Offline-Stimme */
interface DesktopBridge {
  platform: string;
  tts(text: string, speed: number): Promise<{ samples: Float32Array; sampleRate: number } | null>;
  ttsAvailable(): Promise<boolean>;
}
export const desktop: DesktopBridge | undefined = typeof window !== 'undefined' ? (window as unknown as { hanziDesktop?: DesktopBridge }).hanziDesktop : undefined;
export const isDesktop = !!desktop;

let audioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
const audioCache = new Map<string, AudioBuffer>();

async function desktopBuffer(text: string, speed: number): Promise<AudioBuffer | null> {
  const key = `${speed.toFixed(2)}|${text}`;
  const hit = audioCache.get(key);
  if (hit) return hit;
  const r = await desktop!.tts(text, speed);
  if (!r) return null;
  audioCtx ||= new AudioContext();
  const samples = new Float32Array(r.samples);
  const buf = audioCtx.createBuffer(1, samples.length, r.sampleRate);
  buf.copyToChannel(samples, 0);
  if (audioCache.size > 300) audioCache.delete(audioCache.keys().next().value as string);
  audioCache.set(key, buf);
  return buf;
}

/**
 * Unter Linux öffnet WebKitGTK das Audiogerät erst beim ersten echten Ton und verschluckt alles, was in dieser
 * Zeit (rund 1 s) gespielt wird. Die Uhr des AudioContext steht so lange und springt dann vor.
 * Deshalb öffnet ein unhörbar leiser Ton das Gerät, und das Wort kommt erst, wenn die Uhr gleichmäßig läuft.
 */
let audioReady: Promise<void> | null = null;
function openAudio(): Promise<void> {
  audioCtx ||= new AudioContext();
  const ctx = audioCtx;
  void ctx.resume();
  if (desktop?.platform !== 'linux') return Promise.resolve();
  return (audioReady ||= (async () => {
    const buf = ctx.createBuffer(1, ctx.sampleRate / 10, ctx.sampleRate);
    // nicht ganz null: reine Stille öffnet das Gerät nicht
    buf.getChannelData(0).forEach((_, i, d) => (d[i] = i % 2 ? 1e-5 : -1e-5));
    const opener = ctx.createBufferSource();
    opener.buffer = buf;
    opener.loop = true;
    opener.connect(ctx.destination);
    opener.start();
    const deadline = performance.now() + 4000;
    let last = ctx.currentTime;
    let lastWall = performance.now();
    for (let steady = 0; steady < 6 && lastWall < deadline; ) {
      await new Promise((res) => setTimeout(res, 50));
      const wall = performance.now();
      const pace = ((ctx.currentTime - last) / (wall - lastWall)) * 1000;
      last = ctx.currentTime;
      lastWall = wall;
      // steht: Gerät öffnet noch; schneller als die echte Zeit: Uhr holt auf
      steady = pace > 0.5 && pace < 1.6 ? steady + 1 : 0;
    }
    opener.stop();
  })());
}
/** Linux-Desktop-App: gemeinsamer, schon geöffneter AudioContext (auch für die Effekttöne), sonst null */
export function openedAudioContext(): AudioContext | null {
  return desktop?.platform === 'linux' ? audioCtx : null;
}
// Gerät schon beim Start öffnen, damit das erste Wort nicht warten muss
if (desktop?.platform === 'linux') void openAudio();

/** Puffer abspielen; `onEnd` kommt am Ende oder beim Abbrechen */
function playBuffer(buf: AudioBuffer, onEnd: () => void) {
  const src = audioCtx!.createBufferSource();
  src.buffer = buf;
  src.connect(audioCtx!.destination);
  src.onended = onEnd;
  currentSource = src;
  src.start();
}

let voices: SpeechSynthesisVoice[] = [];
/** Original-Reihenfolge der nativen Stimmen (Index wird an das Plugin übergeben) */
let nativeVoices: SpeechSynthesisVoice[] = [];
const voiceListeners = new Set<() => void>();

/** Sprachausgabe des Browsers; fehlt z. B. im WebKitGTK der Linux-Desktop-App */
const webSpeech = typeof window !== 'undefined' && !!window.speechSynthesis;
export const ttsSupported = isNative || isDesktop || webSpeech;

function refreshVoices() {
  if (isDesktop) return;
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
  if (!webSpeech) return;
  voices = window.speechSynthesis.getVoices();
  voiceListeners.forEach((l) => l());
}

if (isNative || webSpeech) {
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

  if (isDesktop && [...text].length === 1) {
    const syl = singleSyllable(text);
    if (syl && hasSyllable(syl)) return speakSyllable(syl, { slow: opts.slow, fallbackText: text });
  }
  if (isDesktop) {
    stopDesktop();
    return new Promise((resolve) => {
      speakListeners.forEach((l) => l(true, text));
      // Matcha-Stimme: speed 1 = normal; die App-Rate (0.85 Standard) entspricht etwas langsamer
      desktopBuffer(text, rate / 0.85)
        .then(async (buf) => {
          await openAudio();
          if (!buf || id !== speakingId) return finish(resolve);
          playBuffer(buf, () => finish(resolve));
        })
        .catch(() => finish(resolve));
    });
  }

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

  if (!webSpeech) return Promise.resolve();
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

function stopDesktop() {
  try {
    currentSource?.stop();
  } catch {
    /* schon beendet */
  }
  currentSource = null;
}

export function stopSpeaking() {
  if (currentSyl) {
    currentSyl.pause();
    currentSyl = null;
  }
  if (isDesktop) stopDesktop();
  else if (isNative) void TextToSpeech.stop().catch(() => undefined);
  else if (webSpeech) window.speechSynthesis.cancel();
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
  // Die Web-Fenster der Desktop-App bieten keine Spracherkennung
  if (isDesktop) return null;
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

// ---------- Silben mit Lehrbuch-Tonverlauf ----------
// Vorab erzeugt (scripts/syllables): Stimme „baker“, Tonhöhe per Praat auf die
// Standardverläufe gebracht (1 hoch-gleich, 2 steigend, 3 tief mit Anstieg, 4 fallend).
const SYL_SET = new Set<string>(SYL_AUDIO as string[]);
const sylAudio = new Map<string, HTMLAudioElement>();
let currentSyl: HTMLAudioElement | null = null;

/**
 * WebKitGTK (Linux-Desktop-App) kann <audio> nicht aus dem App-eigenen tauri://-Protokoll laden und bleibt stumm.
 * Dort die Silbe per fetch holen und über WebAudio abspielen.
 */
const sylViaWebAudio = desktop?.platform === 'linux';

async function syllableBuffer(key: string, rate: number): Promise<AudioBuffer> {
  const cacheKey = `syl|${rate}|${key}`;
  const hit = audioCache.get(cacheKey);
  if (hit) return hit;
  const res = await fetch(`syl/${key}.mp3`);
  if (!res.ok) throw new Error(`syl/${key}.mp3: ${res.status}`);
  audioCtx ||= new AudioContext();
  let buf = await audioCtx.decodeAudioData(await res.arrayBuffer());
  if (rate !== 1) {
    const slow = timeStretch(buf.getChannelData(0), buf.sampleRate, rate);
    buf = audioCtx.createBuffer(1, slow.length, buf.sampleRate);
    buf.getChannelData(0).set(slow);
  }
  if (audioCache.size > 300) audioCache.delete(audioCache.keys().next().value as string);
  audioCache.set(cacheKey, buf);
  return buf;
}

/** Schlüssel einer Pinyin-Silbe, z. B. „lǜ“ → „lv4“; null bei neutralem Ton / unbekannt */
export function syllableKey(syl: string, tone?: number): string | null {
  const t = tone ?? toneOf(syl);
  if (t < 1 || t > 4) return null;
  const base = stripTones(syl.toLowerCase()).replace(/ü/g, 'v').replace(/[^a-z]/g, '');
  const k = base + t;
  return SYL_SET.has(k) ? k : null;
}

export function hasSyllable(syl: string, tone?: number) {
  return syllableKey(syl, tone) !== null;
}

/** Eine einzelne Silbe im Lehrbuch-Ton abspielen (fällt sonst auf normales Vorlesen zurück) */
export function speakSyllable(syl: string, opts: { tone?: number; slow?: boolean; fallbackText?: string } = {}): Promise<void> {
  const key = syllableKey(syl, opts.tone);
  if (!key) return opts.fallbackText ? speak(opts.fallbackText, { slow: opts.slow }) : Promise.resolve();
  stopSpeaking();
  const id = ++speakingId;
  const label = opts.fallbackText || syl;
  const rate = opts.slow ? 0.7 : 1;
  if (sylViaWebAudio) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (id === speakingId) speakListeners.forEach((l) => l(false, label));
        resolve();
      };
      speakListeners.forEach((l) => l(true, label));
      syllableBuffer(key, rate)
        .then(async (buf) => {
          await openAudio();
          if (id !== speakingId) return finish();
          playBuffer(buf, finish);
        })
        .catch((e) => {
          console.error('Silbe konnte nicht abgespielt werden', e);
          finish();
        });
      setTimeout(finish, 6000);
    });
  }
  let a = sylAudio.get(key);
  if (!a) {
    a = new Audio(`syl/${key}.mp3`);
    a.preload = 'auto';
    sylAudio.set(key, a);
  }
  const audio = a;
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (id === speakingId) speakListeners.forEach((l) => l(false, label));
      resolve();
    };
    audio.onended = finish;
    audio.onerror = finish;
    audio.playbackRate = rate;
    (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    audio.currentTime = 0;
    currentSyl = audio;
    speakListeners.forEach((l) => l(true, label));
    audio.play().catch(finish);
    setTimeout(finish, 3000);
  });
}

/** Lesung eines einzelnen Zeichens: als Wort, sonst Hauptlesung */
function singleSyllable(ch: string): string | null {
  return WORDS[ch]?.s?.[0] || CHARS[ch]?.p?.[0] || null;
}
