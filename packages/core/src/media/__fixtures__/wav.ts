// Test fixture: a WAV of silence (voice ref tests).
/** A mono 48 kHz pcm_s16le WAV of `sec` seconds of silence. */
export const wavOf = (sec: number): Buffer => {
  const data = Buffer.alloc(Math.round(sec * 96_000));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii'); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8, 'ascii');
  h.write('fmt ', 12, 'ascii'); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(48_000, 24); h.writeUInt32LE(96_000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36, 'ascii'); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
};
