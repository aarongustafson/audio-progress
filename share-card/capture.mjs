import { readFile, writeFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { captureCard } from './capture-core.mjs';
import { assertPlayedBoundary } from './assert-playback.mjs';

if (!process.argv[2])
	throw new Error('Usage: node share-card/capture.mjs http://127.0.0.1:PORT');
const track = await readFile(
	new URL('../examples/media/sample.wav', import.meta.url),
);
if (
	track.toString('ascii', 0, 4) !== 'RIFF' ||
	track.toString('ascii', 8, 16) !== 'WAVEfmt ' ||
	track.readUInt16LE(20) !== 1 ||
	track.readUInt16LE(22) !== 1 ||
	track.readUInt16LE(34) !== 16 ||
	track.toString('ascii', 36, 40) !== 'data'
)
	throw new Error(
		'The capture fixture needs the original mono PCM16 demo WAV.',
	);
let peak = 0;
for (let index = 44; index < track.length; index += 2)
	peak = Math.max(peak, Math.abs(track.readInt16LE(index)));
if (!peak) throw new Error('The capture audio must not be silent.');
for (let index = 44; index < track.length; index += 2)
	track.writeInt16LE(
		Math.round((track.readInt16LE(index) / peak) * 30000),
		index,
	);
await writeFile(new URL('./track.wav', import.meta.url), track);

console.log(
	await captureCard({
		baseURL: process.argv[2],
		outputDirectory: new URL('./', import.meta.url),
		altText: 'Audio playback paused at 40%, shown across a waveform.',
		fonts: [],
		async setup(page) {
			const waveform = page.locator('audio-progress');
			await expect
				.poll(() =>
					waveform.evaluate((element) => element.waveformReady),
				)
				.toBe(true);
			const audio = page.locator('audio');
			await expect
				.poll(() => audio.evaluate((element) => element.readyState))
				.toBeGreaterThanOrEqual(2);
			expect(await audio.evaluate((element) => element.duration)).toBe(8);
			await audio.evaluate((element) => {
				element.currentTime = 3.2;
			});
			const progress = page.getByRole('progressbar', {
				name: 'Playback position',
			});
			await expect
				.poll(() => progress.evaluate((element) => element.position))
				.toBeCloseTo(0.4);
			await expect
				.poll(() => audio.evaluate((element) => element.seeking))
				.toBe(false);
			expect(await audio.evaluate((element) => element.paused)).toBe(
				true,
			);
			await expect(audio).toBeHidden();
			await expect(progress).toHaveCSS('clip-path', 'inset(50%)');
			await expect(waveform.locator('canvas').first()).toBeVisible();
			await assertPlayedBoundary(waveform);
			const colors = await waveform
				.locator('canvas')
				.evaluateAll((canvases) => {
					let played = 0;
					let unplayed = 0;
					for (const canvas of canvases) {
						const pixels = canvas
							.getContext('2d')
							.getImageData(
								0,
								0,
								canvas.width,
								canvas.height,
							).data;
						for (let index = 0; index < pixels.length; index += 4) {
							if (
								pixels[index] === 25 &&
								pixels[index + 1] === 71 &&
								pixels[index + 2] === 102
							)
								played++;
							if (
								pixels[index] === 117 &&
								pixels[index + 1] === 144 &&
								pixels[index + 2] === 157
							)
								unplayed++;
						}
					}
					return { played, unplayed };
				});
			expect(colors.played).toBeGreaterThan(1000);
			expect(colors.unplayed).toBeGreaterThan(1000);
		},
	}),
);
