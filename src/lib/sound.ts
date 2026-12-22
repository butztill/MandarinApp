import { getState } from './store';
import { openedAudioContext } from './tts';

let ctx: AudioContext | null = null;

function ac() {
  ctx ||= openedAudioContext();
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.15) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t = c.currentTime + start;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export function playSound(kind: 'correct' | 'wrong' | 'complete' | 'tap' | 'match') {
  if (!getState().settings.sounds) return;
  try {
    switch (kind) {
      case 'correct':
        tone(660, 0, 0.12, 'triangle');
        tone(990, 0.09, 0.22, 'triangle');
        break;
      case 'wrong':
        tone(220, 0, 0.18, 'sawtooth', 0.08);
        tone(180, 0.12, 0.25, 'sawtooth', 0.08);
        break;
      case 'complete':
        [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, 'triangle', 0.13));
        break;
      case 'match':
        tone(880, 0, 0.1, 'sine', 0.1);
        break;
      case 'tap':
        tone(500, 0, 0.05, 'sine', 0.05);
        break;
    }
  } catch {
    /* Audio nicht verfügbar */
  }
}

export function vibrate(ms: number | number[]) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* */
  }
}
