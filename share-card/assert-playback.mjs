import { expect } from '@playwright/test';

export async function assertPlayedBoundary(waveform) {
	const playhead = waveform.locator('[data-audio-progress-playhead]');
	await expect(playhead).toBeVisible();
	await expect(playhead).toHaveCSS(
		'clip-path',
		/^inset\(0px [\d.]+% 0px 0px\)$/,
	);
	await expect
		.poll(async () => {
			const clip = await playhead.evaluate(
				(element) => getComputedStyle(element).clipPath,
			);
			return Math.abs(Number.parseFloat(clip.split(' ')[1]) - 60);
		})
		.toBeLessThan(1);
}
