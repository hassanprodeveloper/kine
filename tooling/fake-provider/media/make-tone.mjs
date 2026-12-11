// Writes tone.wav (A-E5-11): 2.000 s, 48 kHz, mono, s16le; a 440 Hz sine at -6 dBFS for the first 1.000 s, then silence. No network.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RATE = 48000;
const SECONDS = 2;
const samples = RATE * SECONDS;
const amp = Math.round(32767 * 10 ** (-6 / 20));
const data = Buffer.alloc(samples * 2);
for (let i = 0; i < RATE; i++) data.writeInt16LE(Math.round(amp * Math.sin((2 * Math.PI * 440 * i) / RATE)), i * 2);

const head = Buffer.alloc(44);
head.write('RIFF', 0);
head.writeUInt32LE(36 + data.length, 4);
head.write('WAVEfmt ', 8);
head.writeUInt32LE(16, 16);
head.writeUInt16LE(1, 20); // PCM
head.writeUInt16LE(1, 22); // mono
head.writeUInt32LE(RATE, 24);
head.writeUInt32LE(RATE * 2, 28);
head.writeUInt16LE(2, 32);
head.writeUInt16LE(16, 34);
head.write('data', 36);
head.writeUInt32LE(data.length, 40);
writeFileSync(fileURLToPath(new URL('./tone.wav', import.meta.url)), Buffer.concat([head, data]));
