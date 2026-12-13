import { type TrackEvent, uid } from './track';

const SR = 44100;
const DUR = 28;
const BEAT = 0.5; // 120 bpm

function noiseBuffer(ctx: BaseAudioContext, len: number) {
  const b = ctx.createBuffer(1, Math.floor(SR * len), SR);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export async function synthDemo(): Promise<{ url: string; duration: number; events: TrackEvent[] }> {
  const ctx = new OfflineAudioContext(2, SR * DUR, SR);
  const master = ctx.createGain();
  master.gain.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  const noise = noiseBuffer(ctx, 1);

  const kick = (t: number, v = 1) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.4);
  };
  const hiss = (t: number, len: number, freq: number, v: number, type: BiquadFilterType = 'highpass') => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + len + 0.02);
  };
  const snare = (t: number) => {
    hiss(t, 0.18, 1800, 0.45, 'bandpass');
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 190;
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.12);
  };
  const tone = (
    t: number,
    len: number,
    midi: number,
    type: OscillatorType,
    v: number,
    cutoff: number,
    attack = 0.005,
    detune = 0,
  ) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz(midi);
    o.detune.value = detune;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + attack);
    g.gain.setValueAtTime(v, Math.max(t + attack, t + len - 0.08));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f).connect(g).connect(master);
    o.start(t);
    o.stop(t + len + 0.05);
  };

  // A minor progression: Am F C G (one chord per bar = 2s)
  const chords = [
    [57, 60, 64],
    [53, 57, 60],
    [48, 52, 55],
    [55, 59, 62],
  ];
  const roots = [33, 29, 36, 31];

  // Synth pad: 0-8 and 16-28
  const pad = (from: number, to: number, v: number) => {
    for (let t = from; t < to; t += 2) {
      const c = chords[Math.floor(t / 2) % 4];
      for (const n of c) {
        tone(t, 2.1, n + 12, 'sawtooth', v, 1400, 0.6, -7);
        tone(t, 2.1, n + 12, 'sawtooth', v, 1400, 0.6, 7);
      }
    }
  };
  pad(0, 8, 0.025);
  pad(16, 28, 0.03);

  // Piano chords: 4-28 (stabs on beats 1 and 2.5)
  for (let t = 4; t < 28; t += 2) {
    const c = chords[Math.floor(t / 2) % 4];
    for (const off of [0, 0.75, 1.5]) {
      if (t >= 12 && t < 16 && off > 0) continue;
      for (const n of c) {
        tone(t + off, 0.7, n, 'triangle', 0.09, 3200, 0.004);
        tone(t + off, 0.5, n + 12, 'sine', 0.03, 5000, 0.004);
      }
    }
  }

  // Drums: 4-12 groove, 12-16 build, 16-24 full, 24-26 kick only fade
  for (let t = 4; t < 26; t += BEAT) {
    const beat = Math.round((t - 4) / BEAT) % 4;
    if (t < 12 || (t >= 16 && t < 24)) {
      kick(t);
      if (beat === 1 || beat === 3) snare(t);
      hiss(t, 0.05, 7000, 0.12);
      hiss(t + BEAT / 2, 0.04, 8000, 0.07);
      if (t >= 16) hiss(t + BEAT / 4, 0.03, 9000, 0.05);
    } else if (t >= 12 && t < 16) {
      const step = t < 14 ? BEAT : BEAT / 2;
      for (let s = 0; s < BEAT; s += step / (t < 15 ? 1 : 2)) snare(t + s);
    } else if (t >= 24) {
      kick(t, 0.6);
    }
  }

  // Bass: 4-12 and 16-24
  const bass = (from: number, to: number) => {
    for (let t = from; t < to; t += BEAT) {
      const r = roots[Math.floor(t / 2) % 4];
      const oct = Math.round(t / BEAT) % 4 === 3 ? 12 : 0;
      tone(t, BEAT * 0.9, r + oct, 'sawtooth', 0.22, 420);
    }
  };
  bass(4, 12);
  bass(16, 24);

  // FX swell / riser 11-16 and impact at 16
  {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuffer(ctx, 5);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 4;
    f.frequency.setValueAtTime(300, 11);
    f.frequency.exponentialRampToValueAtTime(9000, 16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, 11);
    g.gain.exponentialRampToValueAtTime(0.5, 15.95);
    g.gain.linearRampToValueAtTime(0, 16);
    s.connect(f).connect(g).connect(master);
    s.start(11);
    s.stop(16);
    hiss(16, 1.6, 200, 0.5, 'lowpass');
  }
  // Intro shimmer
  for (let i = 0; i < 8; i++) tone(0.5 + i * 0.45, 0.4, 76 + (i % 4) * 3, 'sine', 0.04, 8000);

  const buf = await ctx.startRendering();
  const url = URL.createObjectURL(encodeWav(buf));

  const E = (name: string, category: TrackEvent['category'], s: number, e: number, notes = ''): TrackEvent => ({
    id: uid(),
    name,
    category,
    startTime: s,
    endTime: e,
    notes,
  });
  const events = [
    E('Intro', 'Structure', 0, 4, 'Pad and shimmer only, no rhythm section'),
    E('Verse', 'Structure', 4, 12, 'Am - F - C - G, one chord per bar'),
    E('Build', 'Structure', 12, 16, 'Snare roll doubles at 14s'),
    E('Drop', 'Structure', 16, 24, 'Full band, 16th hats added'),
    E('Outro', 'Structure', 24, 28, 'Kick fades out under piano'),
    E('Synth Pad', 'Synth/Pad', 0, 8, 'Detuned saws, slow attack'),
    E('Synth Pad', 'Synth/Pad', 16, 28, 'Returns brighter'),
    E('Shimmer', 'FX', 0.5, 4.1, 'High sine arpeggio'),
    E('Kick + Snare', 'Drums', 4, 12, 'Four on the floor, backbeat snare'),
    E('Snare Roll', 'Drums', 12, 16),
    E('Kick + Snare', 'Drums', 16, 24),
    E('Kick Fade', 'Drums', 24, 26),
    E('Bass', 'Bass', 4, 12, 'Root-octave saw, lowpassed'),
    E('Bass', 'Bass', 16, 24),
    E('Piano Chords', 'Piano', 4, 28, 'Triangle stabs, drops to whole notes in build'),
    E('Noise Riser', 'FX', 11, 16, 'Bandpass sweep 300 Hz to 9 kHz'),
    E('Impact', 'FX', 16, 16, 'Downbeat hit'),
    E('Drums Out', 'Other', 26, 26, 'Point marker'),
  ];
  return { url, duration: DUR, events };
}

function encodeWav(buf: AudioBuffer) {
  const ch = buf.numberOfChannels;
  const len = buf.length * ch * 2 + 44;
  const out = new DataView(new ArrayBuffer(len));
  const w = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  out.setUint32(4, len - 8, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true);
  out.setUint32(28, buf.sampleRate * ch * 2, true);
  out.setUint16(32, ch * 2, true);
  out.setUint16(34, 16, true);
  w(36, 'data');
  out.setUint32(40, len - 44, true);
  const data = [...Array(ch)].map((_, i) => buf.getChannelData(i));
  let o = 44;
  for (let i = 0; i < buf.length; i++)
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, data[c][i]));
      out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  return new Blob([out], { type: 'audio/wav' });
}
