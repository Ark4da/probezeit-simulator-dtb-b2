// Lightweight zero-asset Web Audio API synthesizer for Firma-OS game feel

let audioCtx: AudioContext | null = null;
let isMuted = false;

export function setSoundMuted(muted: boolean) {
  isMuted = muted;
}

function getCtx(): AudioContext | null {
  if (isMuted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delay = 0
) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playClick() {
  playTone(620, 0.04, 'triangle', 0.03);
}

export function playCorrect(combo = 1) {
  const boost = Math.min(combo - 1, 6) * 35;
  playTone(523.25 + boost, 0.14, 'sine', 0.075, 0);
  playTone(659.25 + boost, 0.2, 'sine', 0.08, 0.07);
}

export function playWrong() {
  playTone(210, 0.16, 'sawtooth', 0.045, 0);
  playTone(165, 0.22, 'triangle', 0.055, 0.09);
}

export function playSend() {
  playTone(440, 0.1, 'sine', 0.06, 0);
  playTone(587.33, 0.12, 'sine', 0.06, 0.06);
  playTone(880, 0.22, 'sine', 0.07, 0.13);
}

export function playLevelUp() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    playTone(n, 0.24, 'triangle', 0.075, idx * 0.08);
  });
}

export function playTick() {
  playTone(900, 0.03, 'sine', 0.025);
}
