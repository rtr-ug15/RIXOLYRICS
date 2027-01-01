import {NewspaperSound} from './newspaperRenderer';

let noiseBufferCache: AudioBuffer | null = null;

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) {
    return noiseBufferCache;
  }
  const len = Math.floor(ctx.sampleRate * 0.18);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache = buffer;
  return buffer;
}

/**
 * Synthesizes authentic short percussive SFX per page flip directly via Web Audio API.
 * Works identically for live preview (dest = ctx.destination) and video export (MediaStreamDestination).
 */
export function playNewspaperSfx(
  ctx: AudioContext,
  dest: AudioNode,
  kind: NewspaperSound,
  whenSec?: number,
): void {
  if (kind === 'none') return;
  const now = whenSec ?? ctx.currentTime;

  if (kind === 'paper') {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400 + Math.random() * 900, now);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + 0.075);
    return;
  }

  if (kind === 'shutter') {
    // Tight mechanical double-snap camera shutter
    for (const offset of [0, 0.022]) {
      const t = now + offset;
      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(ctx);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(offset === 0 ? 2200 : 1800, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(offset === 0 ? 0.22 : 0.14, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(dest);
      src.start(t);
      src.stop(t + 0.032);
    }
    return;
  }

  if (kind === 'click') {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150 + Math.random() * 200, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.024);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.032);
    return;
  }

  if (kind === 'pop') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const f0 = 360 + Math.random() * 140;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 2.1, now + 0.045);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.065);
    return;
  }

  if (kind === 'whoosh') {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(320, now);
    bp.frequency.exponentialRampToValueAtTime(2100, now + 0.06);
    bp.Q.setValueAtTime(2.0, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + 0.09);
  }
}
