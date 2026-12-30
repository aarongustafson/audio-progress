import { mkdir, writeFile } from 'node:fs/promises';

const sampleRate = 16000;
const samples = sampleRate * 8;
const bytes = Buffer.alloc(44 + samples * 2);
bytes.write('RIFF', 0);
bytes.writeUInt32LE(bytes.length - 8, 4);
bytes.write('WAVEfmt ', 8);
bytes.writeUInt32LE(16, 16);
bytes.writeUInt16LE(1, 20);
bytes.writeUInt16LE(1, 22);
bytes.writeUInt32LE(sampleRate, 24);
bytes.writeUInt32LE(sampleRate * 2, 28);
bytes.writeUInt16LE(2, 32);
bytes.writeUInt16LE(16, 34);
bytes.write('data', 36);
bytes.writeUInt32LE(samples * 2, 40);
const notes = [220, 261.63, 329.63, 293.66, 220, 196, 261.63, 220];
for (let index = 0; index < samples; index++) {
	const time = index / sampleRate;
	const phase = time % 1;
	const envelope =
		Math.min(1, phase * 25) *
		Math.max(0, 1 - phase) *
		(0.25 + 0.06 * Math.floor(time));
	const tone = Math.sin(2 * Math.PI * notes[Math.floor(time)] * time);
	bytes.writeInt16LE(Math.round(tone * envelope * 16000), 44 + index * 2);
}
const destination = new URL('../examples/media/', import.meta.url);
await mkdir(destination, { recursive: true });
await writeFile(new URL('sample.wav', destination), bytes);
