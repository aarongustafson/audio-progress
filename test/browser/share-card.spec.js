import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { serveDemo } from './demo-fixture.js';
import { assertPlayedBoundary } from '../../share-card/assert-playback.mjs';

test('share card renders real waveform progress without player chrome', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 640 });
	await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
	await serveDemo(page);
	const track = await readFile(
		new URL('../../share-card/track.wav', import.meta.url),
	);
	await page.route('**/share-card/track.wav', async (route) => {
		const range = route.request().headers().range;
		if (!range)
			return route.fulfill({
				contentType: 'audio/wav',
				body: track,
			});
		const match = range.match(/^bytes=(\d+)-(\d*)$/);
		expect(
			match,
			'The fixture supports ordinary byte-range requests.',
		).not.toBeNull();
		const start = Number(match[1]);
		const end = match[2] ? Number(match[2]) : track.length - 1;
		return route.fulfill({
			status: 206,
			contentType: 'audio/wav',
			headers: {
				'accept-ranges': 'bytes',
				'content-range': `bytes ${start}-${end}/${track.length}`,
			},
			body: track.subarray(start, end + 1),
		});
	});
	await page.goto('http://code-demo.test/share-card/index.html');
	const waveform = page.locator('audio-progress');
	await expect
		.poll(() => waveform.evaluate((element) => element.waveformReady))
		.toBe(true);
	await expect
		.poll(() => page.locator('audio').evaluate((audio) => audio.readyState))
		.toBeGreaterThanOrEqual(2);
	await page.locator('audio').evaluate((audio) => {
		audio.currentTime = 3.2;
	});
	const progress = page.getByRole('progressbar', {
		name: 'Playback position',
	});
	await expect
		.poll(() => progress.evaluate((element) => element.position))
		.toBeCloseTo(0.4);
	await expect(page.locator('audio')).toBeHidden();
	await expect(progress).toHaveCSS('clip-path', 'inset(50%)');
	await expect(page.locator('canvas').first()).toBeVisible();
	await assertPlayedBoundary(waveform);
	const playhead = waveform.locator('[data-audio-progress-playhead]');
	const originalStyle = await playhead.getAttribute('style');
	for (const brokenStyle of [
		'clip-path:inset(0 100% 0 0)',
		'clip-path:inset(0 0% 0 0)',
		'display:none',
	]) {
		await playhead.evaluate(
			(element, style) => element.setAttribute('style', style),
			brokenStyle,
		);
		await expect(assertPlayedBoundary(waveform)).rejects.toThrow();
	}
	await playhead.evaluate(
		(element, style) => element.setAttribute('style', style),
		originalStyle,
	);
	await assertPlayedBoundary(waveform);
	const colors = await page.locator('canvas').evaluateAll((canvases) => {
		let played = 0;
		let unplayed = 0;
		for (const canvas of canvases) {
			const pixels = canvas
				.getContext('2d')
				.getImageData(0, 0, canvas.width, canvas.height).data;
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
	expect(
		await page.evaluate(() => ({
			width: document.documentElement.scrollWidth,
			height: document.documentElement.scrollHeight,
		})),
	).toEqual({ width: 1280, height: 640 });
});
