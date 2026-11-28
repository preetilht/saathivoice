// Small PCM helpers. They wrap raw ESP32 frames as WAV (for Wispr Flow) and synthesise
// alert chimes the bedside node can play without any TTS engine on the server.

export const SAMPLE_RATE = 16_000;

/** Wraps 16-bit little-endian mono PCM in a 44-byte RIFF/WAVE header. */
export function pcm16ToWav(pcm: Buffer, sampleRate = SAMPLE_RATE): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // audio format = PCM
  header.writeUInt16LE(1, 22); // channels
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Renders a sequence of [frequencyHz, durationMs] tones as 16-bit PCM with short fades (no clicks). */
export function renderTones(tones: Array<[number, number]>, volume = 0.35, sampleRate = SAMPLE_RATE): Buffer {
  const total = tones.reduce((n, [, ms]) => n + Math.round((ms / 1000) * sampleRate), 0);
  const out = Buffer.alloc(total * 2);
  let offset = 0;
  for (const [freq, ms] of tones) {
    const n = Math.round((ms / 1000) * sampleRate);
    const fade = Math.min(160, n / 4);
    for (let i = 0; i < n; i++) {
      const env = Math.min(1, i / fade, (n - i) / fade);
      const s = freq > 0 ? Math.sin((2 * Math.PI * freq * i) / sampleRate) * volume * env : 0;
      out.writeInt16LE(Math.round(s * 32767), (offset + i) * 2);
    }
    offset += n;
  }
  return out;
}

export const CHIMES = {
  sos: () => renderTones([[880, 220], [0, 80], [660, 220], [0, 80], [880, 220], [0, 80], [660, 320]], 0.5),
  page: () => renderTones([[523, 160], [659, 160], [784, 260]], 0.3),
  confirm: () => renderTones([[660, 140]], 0.25),
};
