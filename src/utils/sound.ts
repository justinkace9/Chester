let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

function playTone(params: {
  freq: number;
  endFreq?: number;
  duration: number;
  volume?: number;
  type?: OscillatorType;
  delay?: number;
}): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + (params.delay ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = params.type ?? 'triangle';
  osc.frequency.setValueAtTime(params.freq, now);
  if (params.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(params.endFreq, now + params.duration);
  }

  const vol = params.volume ?? 0.08;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(vol, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + params.duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + params.duration + 0.02);
}

export function playChessSound(
  kind: 'move' | 'capture' | 'check' | 'win' | 'illegal' | 'success',
  enabled: boolean
): void {
  if (!enabled) return;
  try {
    switch (kind) {
      case 'move':
        playTone({ freq: 210, endFreq: 115, duration: 0.075, volume: 0.1, type: 'triangle' });
        break;
      case 'capture':
        playTone({ freq: 300, endFreq: 100, duration: 0.11, volume: 0.12, type: 'sawtooth' });
        break;
      case 'check':
        playTone({ freq: 520, duration: 0.12, volume: 0.07, type: 'sine' });
        playTone({ freq: 660, duration: 0.18, volume: 0.07, type: 'sine', delay: 0.08 });
        break;
      case 'illegal':
        playTone({ freq: 145, endFreq: 110, duration: 0.14, volume: 0.07, type: 'sine' });
        break;
      case 'success':
        playTone({ freq: 440, duration: 0.12, volume: 0.06, type: 'sine' });
        playTone({ freq: 554, duration: 0.16, volume: 0.06, type: 'sine', delay: 0.09 });
        break;
      case 'win':
        playTone({ freq: 392, duration: 0.16, volume: 0.07, type: 'triangle' });
        playTone({ freq: 494, duration: 0.16, volume: 0.07, type: 'triangle', delay: 0.12 });
        playTone({ freq: 587, duration: 0.3, volume: 0.08, type: 'triangle', delay: 0.24 });
        break;
    }
  } catch {
    // Audio playback is optional
  }
}
