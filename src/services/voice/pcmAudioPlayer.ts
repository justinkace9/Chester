/**
 * Pure helper converting headerless 16-bit signed little-endian PCM bytes into normalized Float32 samples.
 * Exported directly so automated unit tests can verify stream chunk decoding and odd-byte carryover.
 */
export function decodePcm16LeChunk(
  incoming: Uint8Array,
  carryByte: Uint8Array | null = null
): { samples: Float32Array; remainder: Uint8Array | null } {
  let merged = incoming;
  if (carryByte && carryByte.length > 0) {
    merged = new Uint8Array(carryByte.length + incoming.length);
    merged.set(carryByte, 0);
    merged.set(incoming, carryByte.length);
  }

  const usableLength = merged.length - (merged.length % 2);
  const remainder = usableLength < merged.length ? merged.slice(usableLength) : null;
  const sampleCount = usableLength / 2;
  const samples = new Float32Array(sampleCount);
  const view = new DataView(merged.buffer, merged.byteOffset, usableLength);

  for (let i = 0; i < sampleCount; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }

  return { samples, remainder };
}

/**
 * Low-latency Web Audio API player supporting:
 * 1) Instant playback of decoded AudioBuffers (prefetched / cached WAV clips)
 * 2) Gapless progressive playback of streamed 24kHz Int16 PCM chunks
 */
export class PcmAudioPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private volume = 1.0;
  private paused = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.volume;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode) {
      this.gainNode.gain.value = this.volume;
    }
  }

  async decodeWav(arrayBuffer: ArrayBuffer): Promise<AudioBuffer | null> {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    try {
      // Clone buffer so decodeAudioData never detaches shared memory
      return await ctx.decodeAudioData(arrayBuffer.slice(0));
    } catch {
      return null;
    }
  }

  playBuffer(
    buffer: AudioBuffer,
    opts: { rate?: number; volume?: number; onStart?: () => void } = {}
  ): Promise<void> {
    this.stop();
    const ctx = this.ensureContext();
    if (!ctx || !this.gainNode) return Promise.resolve();

    if (typeof opts.volume === 'number') this.setVolume(opts.volume);
    const rate = Math.max(0.65, Math.min(1.8, opts.rate ?? 1.0));

    return new Promise<void>((resolve) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      source.connect(this.gainNode!);
      this.activeSources.add(source);

      source.onended = () => {
        this.activeSources.delete(source);
        resolve();
      };

      opts.onStart?.();
      try {
        source.start(0);
      } catch {
        this.activeSources.delete(source);
        resolve();
      }
    });
  }

  resetStreamClock(): void {
    this.stop();
    const ctx = this.ensureContext();
    if (ctx) {
      this.nextStartTime = ctx.currentTime + 0.03;
    }
  }

  schedulePcmSamples(
    samples: Float32Array,
    sampleRate = 24000,
    rate = 1.0,
    volume = 1.0
  ): AudioBufferSourceNode | null {
    if (samples.length === 0) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.gainNode) return null;

    this.setVolume(volume);
    const safeRate = Math.max(0.65, Math.min(1.8, rate));
    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = safeRate;
    source.connect(this.gainNode);

    const startAt = Math.max(ctx.currentTime + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration / safeRate;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
    };

    try {
      source.start(startAt);
      return source;
    } catch {
      this.activeSources.delete(source);
      return null;
    }
  }

  getRemainingStreamMs(): number {
    if (!this.ctx) return 0;
    return Math.max(0, (this.nextStartTime - this.ctx.currentTime) * 1000);
  }

  /** Creates a single AudioBuffer from all collected Float32 chunks so streamed audio gets cached locally. */
  buildCachedBuffer(chunks: Float32Array[], sampleRate = 24000): AudioBuffer | null {
    if (chunks.length === 0) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    const total = chunks.reduce((sum, c) => sum + c.length, 0);
    if (total === 0) return null;
    const merged = ctx.createBuffer(1, total, sampleRate);
    const target = merged.getChannelData(0);
    let offset = 0;
    for (const chunk of chunks) {
      target.set(chunk, offset);
      offset += chunk.length;
    }
    return merged;
  }

  pause(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.paused = true;
    this.ctx.suspend().catch(() => undefined);
  }

  resume(): void {
    if (!this.ctx) return;
    this.paused = false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
  }

  isPaused(): boolean {
    return this.paused;
  }

  stop(): void {
    this.paused = false;
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop(0);
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => undefined);
      }
      this.nextStartTime = this.ctx.currentTime;
    }
  }
}

export const pcmAudioPlayer = new PcmAudioPlayer();
